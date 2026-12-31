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
function leaveAccount(){clearTimeout(CLOUD.timer);Object.assign(CLOUD,{user:null,rev:0,last:'',again:false,timer:0,job:null,state:'off',classes:{}});classWatch(null);takeSave({})}

/* ═════════【班級】開始：classes/{班級} 只有一個欄位 totalWins ═════════ */
CLOUD.classes={};let classStop=null;
const classTake=s=>{const o={};s.forEach(d=>{if(classOf(d.id))o[d.id]=Math.max(0,d.data().totalWins|0)});CLOUD.classes=o};
/* 登入時讀一次，學生證才知道誰是模範班 */
async function classLoad(){if(!CLOUD.user)return;try{classTake(await CLOUD.fb.getDocs(CLOUD.fb.collection(CLOUD.db,'classes')))}catch(e){}}
/* 面板開著才即時更新；f 傳 null 就停止 */
function classWatch(f,bad){
 if(classStop){classStop();classStop=null}if(!f||!CLOUD.user)return;
 classStop=CLOUD.fb.onSnapshot(CLOUD.fb.collection(CLOUD.db,'classes'),s=>{classTake(s);f()},e=>{classStop=null;bad(e)})}
/* 贏一場幫班上加 1 */
function classWin(){
 const id=SAVE.classId;if(!CLOUD.user||!id)return;CLOUD.classes[id]=(CLOUD.classes[id]||0)+1;
 CLOUD.fb.setDoc(CLOUD.fb.doc(CLOUD.db,'classes',id),{totalWins:CLOUD.fb.increment(1)},{merge:true}).catch(e=>console.warn('班級加分失敗：',e&&e.code))}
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
