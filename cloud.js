/* cloud.js ─ 雲端帳號與存檔（Firebase Auth＋Firestore）【雲端】
 *
 * 只管「帳號」和「存檔放哪裡」，不碰遊戲規則；畫面（登入視窗、名片）寫在 game.js 的【雲端】區塊。
 *
 * 進度只放在記憶體的 currentSave（data.js），有變動就呼叫 saveToCloud()，0.5 秒內的連續變動合併成一次，
 * 寫進 Firestore 的 users/{uid}。這個檔案不會把進度寫進 localStorage。
 *
 *   register(email, password, nickname, avatarId)  註冊，並建立初始存檔
 *   login(email, password)                         登入，並讀回雲端存檔
 *   logout(force)                                  先存檔再登出；還有東西沒存到會回傳 false，force 才硬登出
 *   saveToCloud()                                  自動存檔（防抖 0.5 秒）
 *
 * 例外：claude.ai 線上版會擋掉 Firebase，所以在那裡不用登入，存檔留在瀏覽器（CLOUD.local）。
 */
'use strict';
/* ★ Firebase 專案 pencil-lead-box-battle 的設定；要換專案就改這裡（專案設定 → 一般 → 你的應用程式 → 設定）。
 *   這組設定本來就會公開在網頁裡，保護資料靠的是 firestore.rules。
 *   千萬不要把「服務帳戶金鑰（service account）」放進來。 */
const FIREBASE_CONFIG={
 apiKey:'AIzaSyAOxfWu5MzUq19uqeLGGVkoyaqY7zE35pY',
 authDomain:'pencil-lead-box-battle.firebaseapp.com',
 projectId:'pencil-lead-box-battle',
 storageBucket:'pencil-lead-box-battle.firebasestorage.app',
 messagingSenderId:'931122038348',
 appId:'1:931122038348:web:8cbe17b300d317eda9d6e9'
};
const FIREBASE_CDN='https://www.gstatic.com/firebasejs/10.14.1/'; // Firebase v10 的 ES Module
const CLOUD={
 local:!!window.claude||/(^|\.)(claude\.ai|claudeusercontent\.com)$/.test(location.hostname),
 debounce:500, // 幾毫秒內的變動合併成一次寫入
 slow:8000,    // 送出這麼久還沒回應，就顯示「連不上」
 user:null,state:'off', // off｜ok 已同步｜saving 儲存中｜offline 連不上（會自動重試）｜error 雲端拒絕
 wait:null, // 【加速】遊戲在背後準備好的訊號；登入結果等它好了才處理
 on(){},       // 事件：gate 要登入（附原因）｜in 登入好了｜state 同步狀態變了｜conflict 改用別的裝置的新進度
 fb:null,auth:null,db:null,hold:0,timer:0,job:null,again:false,last:'',rev:0,by:Math.random().toString(36).slice(2,12),tries:0};
const LOCAL_KEY='plb_save_v2',OLD_KEYS=[SAVE_KEY,'plb3'];

/* 舊版留在這台裝置上的進度；只在第一次註冊時帶進新帳號 */
function oldProgress(){
 try{const a=localStorage.getItem(OLD_KEYS[0]),b=localStorage.getItem(OLD_KEYS[1]);if(!a&&!b)return null;
  const parse=t=>{try{const o=JSON.parse(t);return o&&typeof o==='object'?o:{}}catch(e){return{}}};return readSave({...parse(a),game:parse(b)})}catch(e){return null}}
const dropOld=()=>{try{OLD_KEYS.forEach(k=>localStorage.removeItem(k))}catch(e){}};

/* 錯誤代碼翻成看得懂的話 */
function cloudSay(e){
 const c=String(e&&e.code||'').replace(/^(auth|firestore)\//,'');
 return{'email-already-in-use':'這個 Email 已經註冊過了，請改用「登入」','invalid-email':'Email 的格式不對','weak-password':'密碼至少要 6 個字','missing-password':'請輸入密碼',
  'invalid-credential':'Email 或密碼不對','wrong-password':'Email 或密碼不對','user-not-found':'Email 或密碼不對','invalid-login-credentials':'Email 或密碼不對','user-disabled':'這個帳號已經被停用',
  'too-many-requests':'試太多次了，請等幾分鐘再試','network-request-failed':'網路不通，請檢查連線後再試一次','unavailable':'連不上雲端，請檢查網路後再試一次',
  'permission-denied':'雲端拒絕存取，請確認 firestore.rules 已經發布','not-found':'找不到資料庫，請確認已經建立 Firestore','failed-precondition':'資料庫還沒準備好，請確認已經建立 Firestore',
  'operation-not-allowed':'Firebase 還沒開啟「電子郵件／密碼」登入','configuration-not-found':'Firebase 還沒開啟 Authentication','api-key-not-valid.-please-pass-a-valid-api-key.':'FIREBASE_CONFIG 的 apiKey 不對','invalid-api-key':'FIREBASE_CONFIG 的 apiKey 不對',
  'no-config':'這個網站還沒設定 Firebase。請在 cloud.js 填好 FIREBASE_CONFIG','no-sdk':'載入 Firebase 失敗，請檢查網路後重新整理','nickname':'請輸入暱稱（最多 8 個字）'}[c]||`發生錯誤，請再試一次${c?`（${c}）`:''}`}
const cloudErr=code=>Object.assign(new Error(code),{code});
const cloudState=s=>{if(CLOUD.state!==s){CLOUD.state=s;CLOUD.on('state')}};
const inTime=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(cloudErr('unavailable')),ms))]);

/* 一開始：載入 Firebase，看看這個瀏覽器之前有沒有登入過（Firebase 只會留登入憑證，不含進度） */
async function cloudInit(){
 if(CLOUD.local)return;
 if(!FIREBASE_CONFIG.apiKey||!FIREBASE_CONFIG.projectId){CLOUD.on('gate',cloudErr('no-config'));return}
 try{
  const[A,U,F]=await Promise.all(['app','auth','firestore'].map(n=>import(FIREBASE_CDN+`firebase-${n}.js`)));
  const app=A.initializeApp(FIREBASE_CONFIG);CLOUD.auth=U.getAuth(app);CLOUD.db=F.getFirestore(app);CLOUD.fb={...U,...F};await CLOUD.wait;
 }catch(e){CLOUD.fb=null;CLOUD.on('gate',e&&e.code?e:cloudErr('no-sdk'));return}
 CLOUD.fb.onAuthStateChanged(CLOUD.auth,async u=>{
  if(CLOUD.hold)return;if(!u){leaveAccount();CLOUD.on('gate');return}if(CLOUD.user&&CLOUD.user.uid===u.uid)return;
  CLOUD.hold++;try{await enterAccount(u)}catch(e){CLOUD.on('gate',e)}finally{CLOUD.hold--}})}
const needSDK=()=>{if(!FIREBASE_CONFIG.apiKey||!FIREBASE_CONFIG.projectId)throw cloudErr('no-config');if(!CLOUD.fb)throw cloudErr('no-sdk')};
const saveRef=uid=>CLOUD.fb.doc(CLOUD.db,'users',uid);
const packSave=()=>JSON.parse(JSON.stringify(currentSave));
/* 把一份存檔放進記憶體；缺的、怪的欄位由 readSave 補正 */
function takeSave(d){const s=readSave(d);for(const k of Object.keys(currentSave))delete currentSave[k];Object.assign(currentSave,s)}
/* 讀回雲端存檔；沒有的話用 seed 建一份 */
async function enterAccount(u,seed){
 const F=CLOUD.fb,ref=saveRef(u.uid);let snap=await inTime(F.getDocFromServer(ref),15000),d;
 if(snap.exists())d=snap.data();
 else{d={...readSave(seed||{}),rev:1,by:CLOUD.by};await inTime(F.setDoc(ref,{...JSON.parse(JSON.stringify(d)),updatedAt:F.serverTimestamp()}),15000)}
 clearTimeout(CLOUD.timer);takeSave(d);Object.assign(CLOUD,{user:u,rev:d.rev|0,last:JSON.stringify(packSave()),again:false,timer:0,tries:0,state:'ok'});CLOUD.on('in')}
function leaveAccount(){clearTimeout(CLOUD.timer);Object.assign(CLOUD,{user:null,rev:0,last:'',again:false,timer:0,job:null,state:'off',mine:null,top:[],rank:0,mates:[]});classWatch(null);takeSave({})}

/* ═════════【班級】開始 ═════════
 * classes/{代碼}                {name 班名, owner 班長的 uid（沒有班長是空字串）, prefects 風紀股長的 uid, totalWins, totalLosses, tierId}
 * classes/{代碼}/members/{uid}  {nick, av, wins 幫這個班贏了幾場}
 * classNames/{班名}             {code}  保留班名，才不會重複
 * CLOUD.mine 自己的班、CLOUD.top 總勝場前 10 名、CLOUD.rank 總勝場名次、CLOUD.mates 同學、CLOUD.models 模範榜
 * tierId 只是紀錄；畫面一律用勝敗和模範榜現場算，資料庫沒辦法驗算「前 3 名」
 */
Object.assign(CLOUD,{mine:null,top:[],rank:0,mates:[],models:{at:0,list:[]}});let classStop=[],classRetry=[];
const classRef=c=>CLOUD.fb.doc(CLOUD.db,'classes',c),nameRef=n=>CLOUD.fb.doc(CLOUD.db,'classNames',n.toLowerCase()),mateRef=(c,u)=>CLOUD.fb.doc(CLOUD.db,'classes',c,'members',u);
const modelRank=code=>{const i=CLOUD.models.list.findIndex(c=>c.code===code);return i<0?null:i+1};
const classRow=(code,d)=>{const n=v=>Math.max(0,v|0);return{code,name:cleanClass(d.name)||'沒有名字',owner:typeof d.owner==='string'?d.owner:'',prefects:Array.isArray(d.prefects)?d.prefects.filter(u=>typeof u==='string').slice(0,2):[],w:n(d.totalWins),l:n(d.totalLosses),tierId:d.tierId,get tier(){return getClassTier(this.w,this.l,modelRank(this.code))}}};
const topQuery=()=>{const F=CLOUD.fb;return F.query(F.collection(CLOUD.db,'classes'),F.orderBy('totalWins','desc'),F.limit(10))};
const topTake=s=>{const L=[];s.forEach(d=>{if(classCode(d.id))L.push(classRow(d.id,d.data()))});CLOUD.top=L};
/* 模範榜：滿 1000 場、勝率 70% 以上的班，先比勝率再比總勝場。回傳前 3 名的代碼、整個榜和某個班的名次；10 秒內不重複查 */
async function getTopModelClasses(code=SAVE.classId,fresh=false){
 const F=CLOUD.fb,M=CLOUD.models;
 if(fresh||Date.now()-M.at>10000){const s=await F.getDocs(F.query(F.collection(CLOUD.db,'classes'),F.where('totalWins','>=',MODEL_WINS))),L=[];s.forEach(d=>{const c=classRow(d.id,d.data());if(classCode(c.code)&&classFit(c.w,c.l))L.push(c)});
  L.sort((a,b)=>classRate(b.w,b.l)-classRate(a.w,a.l)||b.w-a.w||(a.code<b.code?-1:1));CLOUD.models={at:Date.now(),list:L}}
 return{top:CLOUD.models.list.slice(0,CLASS_TIERS[0].top).map(c=>c.code),list:CLOUD.models.list,rank:modelRank(code)}}
/* 只有自己班或排行榜上有班級達標時才需要查，省讀取量 */
const modelNeed=()=>[CLOUD.mine,...CLOUD.top].some(c=>c&&classFit(c.w,c.l));
/* 總勝場名次：在前 10 名裡就直接數，不在才問雲端 */
async function classRank(){
 if(modelNeed())await getTopModelClasses();const m=CLOUD.mine;if(!m){CLOUD.rank=0;return}const i=CLOUD.top.findIndex(c=>c.code===m.code);if(i>=0){CLOUD.rank=CLOUD.top.filter(c=>c.w>m.w).length+1;return}
 const F=CLOUD.fb,q=await F.getCountFromServer(F.query(F.collection(CLOUD.db,'classes'),F.where('totalWins','>',m.w)));CLOUD.rank=q.data().count+1}
/* 登入時讀一次，學生證才有班級；班級已經不在就當作沒有班 */
async function classLoad(){
 const u=CLOUD.user,F=CLOUD.fb;if(!u)return;
 try{const c=SAVE.classId;if(c){const s=await F.getDocFromServer(classRef(c));if(CLOUD.user!==u||SAVE.classId!==c)return;if(s.exists())CLOUD.mine=classRow(c,s.data());else{SAVE.classId=null;SAVE.classSeen='';CLOUD.mine=null;saveToCloud()}}
  const t=await F.getDocs(topQuery());if(CLOUD.user!==u)return;topTake(t);await classRank()}catch(e){}}
/* 面板開著才即時更新；f 傳 null 就停止。f(true) 代表自己班的資料到了 */
function classWatch(f,bad){
 classStop.forEach(q=>q());classStop=[];if(!f||!CLOUD.user)return;const F=CLOUD.fb,c=SAVE.classId,no=e=>{classWatch(null);bad(e)},go=v=>classRank().then(()=>f(v),()=>f(false));
 classStop.push(F.onSnapshot(topQuery(),s=>{topTake(s);f();go()},no));
 if(c)classStop.push(F.onSnapshot(classRef(c),s=>{if(s.exists()&&SAVE.classId===c){CLOUD.mine=classRow(c,s.data());f();go(true)}},no))}
/* 同學名單：貢獻最多的 30 位 */
async function classMates(){
 const c=SAVE.classId,F=CLOUD.fb;if(!CLOUD.user||!c)return;await classMe();
 const s=await F.getDocs(F.query(F.collection(CLOUD.db,'classes',c,'members'),F.orderBy('wins','desc'),F.limit(30))),L=[];s.forEach(d=>{const v=d.data();L.push({uid:d.id,nick:cleanNick(v.nick)||'同學',av:avatarOf(v.av).id,wins:Math.max(0,v.wins|0)})});if(SAVE.classId===c)CLOUD.mates=L}
/* 把自己登記進名單；改了暱稱或頭像就更新 */
async function classMe(){
 const c=SAVE.classId,u=CLOUD.user,F=CLOUD.fb,r=mateRef(c,u.uid),s=await inTime(F.getDocFromServer(r),15000),d={nick:SAVE.nickname,av:SAVE.avatarId};
 if(!s.exists()){await classSync();await inTime(F.setDoc(r,{...d,wins:0}),15000)}else if(s.data().nick!==d.nick||s.data().av!==d.av)await inTime(F.updateDoc(r,d),15000)}
const classErr=t=>Object.assign(new Error(t),{say:t});
const classSay=e=>e&&e.say||(e&&/unavailable|offline|network/.test(e.code||e.message)?'連不上雲端，請檢查網路後再試一次':e&&e.code==='permission-denied'?'雲端沒有接受，請重新整理後再試一次':'發生錯誤，請再試一次');
/* 先把自己的存檔存好，規則才查得到你現在在哪一班 */
async function classSync(){await inTime(flushCloud(),15000);if(cloudDirty()&&CLOUD.state==='error')throw cloudErr('permission-denied')}
async function classEnter(code,d){
 SAVE.classId=code;CLOUD.mine=classRow(code,d);CLOUD.rank=0;CLOUD.mates=[];
 try{await classSync()}catch(e){if(CLOUD.state==='error'){SAVE.classId=null;CLOUD.mine=null;saveToCloud()}throw e} // 斷線就先留著，連上後會自己存好
 await classMe().catch(()=>{});if(classFit(CLOUD.mine.w,CLOUD.mine.l))await getTopModelClasses().catch(()=>{});SAVE.classSeen=CLOUD.mine.tier.id;saveToCloud()}
/* 創班：班名和班級一起建立，只要有一樣不行就都不建 */
async function createClass(text){
 const q=className(text);if(q.err)throw classErr(q.err);if(SAVE.classId)throw classErr('你已經有班級了');await classSync();
 const F=CLOUD.fb,code=newClassCode(),d={name:q.name,owner:CLOUD.user.uid,prefects:[],totalWins:0,totalLosses:0,tierId:'cow'};
 await inTime(F.runTransaction(CLOUD.db,async t=>{if((await t.get(nameRef(q.name))).exists())throw classErr('這個班名已經有人用了');if((await t.get(classRef(code))).exists())throw classErr('請再按一次');t.set(classRef(code),d);t.set(nameRef(q.name),{code})}),15000);
 await classEnter(code,d)}
async function joinClass(text){
 const code=classCode(text);if(!code)throw classErr('班級代碼是 6 個英文字母或數字');if(SAVE.classId)throw classErr('你已經有班級了');
 const s=await inTime(CLOUD.fb.getDocFromServer(classRef(code)),15000);if(!s.exists())throw classErr('找不到這個班級，請檢查代碼');await classEnter(code,s.data())}
const classCanLeave=()=>SAVE.classMove!==twMonth();
/* 離開：先交接職務（班長給最早指派的風紀股長）、從名單拿掉，再改自己的存檔 */
async function leaveClass(){
 if(!classCanLeave())throw classErr('這個月已經換過班了，下個月才能再換');const c=SAVE.classId,m=SAVE.classMove,n=SAVE.classSeen,o=CLOUD.mine,me=CLOUD.user.uid;
 await inTime(CLOUD.fb.runTransaction(CLOUD.db,async t=>{const s=await t.get(classRef(c)),q=await t.get(mateRef(c,me));if(s.exists()){const k=classRow(c,s.data());if(k.owner===me)t.update(classRef(c),{owner:k.prefects[0]||'',prefects:k.prefects.slice(1)});else if(k.prefects.includes(me))t.update(classRef(c),{prefects:k.prefects.filter(u=>u!==me)})}if(q.exists())t.delete(mateRef(c,me))}),15000);
 Object.assign(SAVE,{classId:null,classMove:twMonth(),classSeen:''});Object.assign(CLOUD,{mine:null,rank:0,mates:[]});
 try{await classSync()}catch(e){if(CLOUD.state==='error'){Object.assign(SAVE,{classId:c,classMove:m,classSeen:n});CLOUD.mine=o;saveToCloud()}throw e}}
/* 改班名：只有班長可以 */
async function renameClass(text){
 const q=className(text),m=CLOUD.mine;if(q.err)throw classErr(q.err);if(!m||m.owner!==CLOUD.user.uid)throw classErr('只有班長可以改名');if(q.name===m.name)return;const F=CLOUD.fb;
 await inTime(F.runTransaction(CLOUD.db,async t=>{const n=await t.get(nameRef(q.name)),c=await t.get(classRef(m.code));if(n.exists()&&n.data().code!==m.code)throw classErr('這個班名已經有人用了');
  const old=c.data().name;t.update(classRef(m.code),{name:q.name});if(!n.exists())t.set(nameRef(q.name),{code:m.code});if(old.toLowerCase()!==q.name.toLowerCase())t.delete(nameRef(old))}),15000);
 m.name=q.name}
/* 班長指派或解除風紀股長，最多 2 名 */
async function setPrefect(uid,on){
 const m=CLOUD.mine;if(!m||m.owner!==CLOUD.user.uid)throw classErr('只有班長可以指派風紀股長');
 await inTime(CLOUD.fb.runTransaction(CLOUD.db,async t=>{const k=classRow(m.code,(await t.get(classRef(m.code))).data()),L=k.prefects.filter(u=>u!==uid);if(on){if(L.length>=CLASS_ROLES[1].max)throw classErr('風紀股長最多 2 名，先解除一位吧');L.push(uid)}t.update(classRef(m.code),{prefects:L});m.prefects=L}),15000)}
/* 現在的階級和我上次看到的不一樣，就是升班或降班；每個同學各自看到一次。查不到名次時先不判斷，免得誤報 */
async function classTierCheck(fresh){
 const m=CLOUD.mine,none={tierChange:'NONE',oldTier:null,newTier:null,serverRank:null};if(!CLOUD.user||!m||m.code!==SAVE.classId)return none;
 if(classFit(m.w,m.l))await getTopModelClasses(m.code,fresh);if(CLOUD.mine!==m&&(!CLOUD.mine||CLOUD.mine.code!==m.code))return none;
 const c=CLOUD.mine,T=c.tier,old=CLASS_TIERS.find(t=>t.id===SAVE.classSeen),rank=modelRank(c.code);
 if(c.tierId!==T.id){c.tierId=T.id;CLOUD.fb.updateDoc(classRef(c.code),{tierId:T.id}).catch(()=>{})}
 if(old===T)return none;SAVE.classSeen=T.id;saveToCloud();if(!old)return none;
 return{tierChange:CLASS_TIERS.indexOf(T)<CLASS_TIERS.indexOf(old)?'UP':'DOWN',oldTier:old,newTier:T,serverRank:rank}}
/* 打完一場線上對戰：班級記一勝或一敗，贏了也記在自己的貢獻，再看有沒有升降班。斷線時先記著，連上再補 */
async function recordMatchResult(isWin,code=SAVE.classId){
 const none={tierChange:'NONE',oldTier:null,newTier:null,serverRank:null},u=CLOUD.user;if(!u||!code)return none;
 try{
  await CLOUD.fb.runTransaction(CLOUD.db,async t=>{
   const s=await t.get(classRef(code)),q=isWin?await t.get(mateRef(code,u.uid)):null;if(!s.exists())return;const o=classRow(code,s.data()),w=o.w+(isWin?1:0),l=o.l+(isWin?0:1),T=getClassTier(w,l,modelRank(code));
   t.update(classRef(code),{totalWins:w,totalLosses:l,tierId:T.id});if(q&&q.exists())t.update(mateRef(code,u.uid),{wins:(q.data().wins|0)+1});
   if(CLOUD.mine&&CLOUD.mine.code===code)Object.assign(CLOUD.mine,{w,l,tierId:T.id})})}
 catch(e){if(e&&/unavailable|offline|network|deadline/.test(e.code||e.message))classRetry.push([isWin,code,u.uid]);else console.warn('班級戰績沒記到：',e&&e.code);return none}
 try{return await classTierCheck(true)}catch(e){return none}}
addEventListener('online',()=>{const L=classRetry;classRetry=[];for(const[w,c,id]of L)if(CLOUD.user&&CLOUD.user.uid===id&&SAVE.classId===c)recordMatchResult(w,c)});
/* ═════════【班級】結束 ═════════ */

async function register(email,password,nickname,avatarId){
 needSDK();const nick=cleanNick(nickname);if(!nick)throw cloudErr('nickname');if(String(password).length<6)throw cloudErr('weak-password');email=String(email).trim();
 const old=oldProgress(),seed={...(old||newSave()),nickname:nick,avatarId};CLOUD.hold++;
 try{
  const now=CLOUD.auth.currentUser; // 上次帳號建好了、但存檔沒建成功：接著做就好
  const u=now&&now.email===email.toLowerCase()?now:(await CLOUD.fb.createUserWithEmailAndPassword(CLOUD.auth,email,password)).user;
  await enterAccount(u,seed);if(old)dropOld()
 }finally{CLOUD.hold--}}
async function login(email,password){
 needSDK();CLOUD.hold++;
 try{const c=await CLOUD.fb.signInWithEmailAndPassword(CLOUD.auth,String(email).trim(),password);await enterAccount(c.user)}finally{CLOUD.hold--}}
async function logout(force){
 if(!CLOUD.user)return true;
 if(!force){await Promise.race([flushCloud(),new Promise(r=>setTimeout(r,5000))]);if(cloudDirty())return false}
 CLOUD.hold++;try{leaveAccount();await CLOUD.fb.signOut(CLOUD.auth)}finally{CLOUD.hold--}CLOUD.on('gate');return true}

/* ───────── 自動存檔 ───────── */
const cloudDirty=()=>!!CLOUD.user&&(!!CLOUD.timer||!!CLOUD.job||JSON.stringify(packSave())!==CLOUD.last);
function saveToCloud(){
 if(CLOUD.local){try{localStorage.setItem(LOCAL_KEY,JSON.stringify(currentSave))}catch(e){}return}
 if(!CLOUD.user)return;clearTimeout(CLOUD.timer);CLOUD.timer=setTimeout(flushCloud,CLOUD.debounce)}
function flushCloud(){
 clearTimeout(CLOUD.timer);CLOUD.timer=0;if(!CLOUD.user)return Promise.resolve();
 if(CLOUD.job){CLOUD.again=true;return CLOUD.job} // 前一次還沒寫完，等它好了再寫最新的
 const u=CLOUD.user,d=packSave(),s=JSON.stringify(d);if(s===CLOUD.last){cloudState('ok');return Promise.resolve()}
 cloudState('saving');const slow=setTimeout(()=>{if(CLOUD.user===u)cloudState('offline')},CLOUD.slow); // 斷線時 Firestore 會自己等網路回來再送
 const job=(async()=>{
  let bad=null;try{await CLOUD.fb.setDoc(saveRef(u.uid),{...d,rev:CLOUD.rev+1,by:CLOUD.by,updatedAt:CLOUD.fb.serverTimestamp()})}catch(e){bad=e}
  clearTimeout(slow);if(CLOUD.user!==u)return;
  if(!bad){CLOUD.rev++;CLOUD.last=s;CLOUD.tries=0}else await cloudReject(u,bad);
  if(CLOUD.user!==u)return;CLOUD.job=null;
  if(CLOUD.again){CLOUD.again=false;return flushCloud()}if(!bad||CLOUD.state==='saving')cloudState('ok')})();
 return CLOUD.job=job}
/* 寫入被拒：rev 對不上，代表別的裝置存過更新的進度，改用雲端那份，避免舊進度蓋掉新進度 */
async function cloudReject(u,e){
 try{const q=await inTime(CLOUD.fb.getDocFromServer(saveRef(u.uid)),15000);if(CLOUD.user!==u)return;const d=q.exists()?q.data():null;
  if(d&&d.by!==CLOUD.by&&(d.rev|0)>CLOUD.rev){takeSave(d);Object.assign(CLOUD,{rev:d.rev|0,last:JSON.stringify(packSave()),again:false,state:'ok'});CLOUD.on('conflict');return}
  if(d&&d.by===CLOUD.by&&(d.rev|0)!==CLOUD.rev&&CLOUD.tries++<3){CLOUD.rev=d.rev|0;CLOUD.again=true;return}
 }catch(x){}
 CLOUD.again=false;cloudState('error');console.warn('雲端存檔失敗：',e&&e.code)}
addEventListener('visibilitychange',()=>{if(document.hidden&&cloudDirty())flushCloud()});
addEventListener('beforeunload',e=>{if(cloudDirty()){flushCloud();e.preventDefault();e.returnValue=''}}); // 還沒存到：瀏覽器會問要不要離開
addEventListener('online',()=>{if(cloudDirty())flushCloud()});

/* claude.ai 線上版：一載入就讀瀏覽器裡的存檔，也讀得懂舊版的 */
if(CLOUD.local){let s=null;try{s=JSON.parse(localStorage.getItem(LOCAL_KEY)||'null')}catch(e){}takeSave(s||oldProgress()||{})}
