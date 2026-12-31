/* net.js ─ 線上好友對戰的「連線」：開房、加入、收發訊息、斷線偵測
 *
 * 這個檔案只管把訊息送到對面，不懂遊戲規則；遊戲怎麼同步寫在 game.js 的【線上對戰】區塊。
 *
 * 兩種連線方式，會自己選：
 *   下載版（電腦上直接打開、或放在自己的網站）→ PeerJS，兩台裝置用 WebRTC 直接相連
 *   claude.ai 線上版（那裡禁止 WebRTC）        → claude.ai 的即時房間功能
 *
 * 用法：NET.open() 開房、NET.join('8A3K') 加入、NET.send({type:…}) 傳訊息、NET.leave() 離開
 * 有事發生時呼叫 NET.on(事件, 內容)：
 *   wait 房號可以用了｜hold 房主還沒回來，正在等｜join 連上了｜msg 收到訊息｜away 對方切走或回來｜lost 斷線｜fail 沒連成（附原因）
 */
'use strict';
const NET_CFG={
 ver:5,                    // 同步規則的版本；雙方不同就不能一起玩。改了物理或數值請 +1
 prefix:'plb-box-battle-', // 房號前面加這串，才不會和別人的程式撞號
 letters:'23456789ABCDEFGHJKMNPQRSTUVWXYZ', // 去掉 0/O、1/I/L 這些容易看錯的字
 beat:2000,                // 每 2 秒報一次平安
 emote:2500,               // 【短語】兩句之間至少隔這麼久
 dead:15000,               // 15 秒沒消息就算斷線
 deadAway:90000,           // 對方只是切到別的畫面時，多等一下
 wait:20000,               // 加入房間最多等這麼久
 patient:90000,            // 從邀請連結進來時，房主可能還在聊天軟體裡，多等一下
 chunk:900,                // 一包最多幾個字（claude.ai 每則上限 4 KB）
 peer:window.PLB_PEER||{}  // 想改用自己架的 PeerJS 伺服器：{host,port,path,secure}
};
const NET={
 state:'off',  // off → opening → wait／joining → on
 host:false, me:0, code:'', on(){},
 link:null, tok:0, out:0, inn:0, buf:'', hold:new Map(), pend:[], heard:0, away:false, timers:[],

 /* ───────── 對外的動作 ───────── */
 /* 邀請連結：只有放在自己的網址上才有，格式是 網址#PEN-8A3K */
 canInvite(){return/^https?:$/.test(location.protocol)&&!(window.claude&&typeof window.claude.use==='function')},
 invite(){return location.href.split('#')[0]+'#'+this.show()},
 open(){this.reset();this.host=true;this.me=0;this.state='opening';this.code=this.newCode();this.start()},
 join(code,patient){this.reset();this.patient=patient?Date.now():0;this.host=false;this.me=1;this.state='joining';this.code=this.clean(code);
  if(this.code.length!==4){this.fail('房號是 4 個英文字母或數字，例如 8A3K');return}
  this.start();this.later(()=>{if(this.state==='joining')this.fail('連不上這個房間。請確認房號，也請朋友把房間開著再試一次')},patient?NET_CFG.patient+5000:NET_CFG.wait)},
 /* 把一則訊息切成小包、編號送出 */
 send(o){if(this.state!=='on')return;const s=JSON.stringify(o),L=NET_CFG.chunk;
  for(let i=0;i<s.length;i+=L){const f={s:++this.out,d:s.slice(i,i+L)};if(i+L>=s.length)f.e=1;if(this.link.sure)this.link.tx(f);else this.pend.push({f,t:0})}
  this.flush()},
 /* 【短語】送出一句；還在冷卻就回傳 false */
 emoteAt:0,
 emote(id){const n=Date.now();if(this.state!=='on'||n-this.emoteAt<NET_CFG.emote)return false;this.emoteAt=n;this.send({type:'EMOTE',id});return true},
 leave(){if(this.state==='on')this.raw({bye:1});const k=this.link;this.link=null;this.reset();if(k)setTimeout(()=>k.end(),250)}, // 留一點時間讓「我走了」送出去
 /* 顯示與輸入：不分大小寫，貼上 PEN-8A3K 也可以 */
 show(){return'PEN-'+this.code},
 clean(s){s=String(s||'').toUpperCase().replace(/[^0-9A-Z]/g,'');return(s.length===7&&s.startsWith('PEN')?s.slice(3):s).slice(0,4)},
 newCode(){const L=NET_CFG.letters,a=crypto.getRandomValues(new Uint32Array(4));return[...a].map(v=>L[v%L.length]).join('')},

 /* ───────── 內部 ───────── */
 reset(){this.tok++;this.timers.forEach(clearInterval);this.timers=[];if(this.link){const k=this.link;this.link=null;k.end()}
  Object.assign(this,{state:'off',out:0,inn:0,buf:'',pend:[],heard:0,away:false,greet:0});this.hold.clear()},
 later(f,ms){this.timers.push(setTimeout(f,ms))},
 every(f,ms){this.timers.push(setInterval(f,ms))},
 fail(why){this.reset();this.on('fail',why)},
 lost(){if(this.state!=='on')return;this.reset();this.on('lost')},
 raw(f){if(this.link)this.link.tx(f)},
 start(){const t=this.tok;(window.claude&&typeof window.claude.use==='function'?linkRoom:linkPeer)(()=>t===this.tok)},
 /* 房間準備好了：房主開始等人；加入的人開始打招呼，直到房主回應 */
 ready(){if(this.host){this.state='wait';this.on('wait',this.show())}else{const hi=()=>{if(this.state==='joining')this.raw({hi:NET_CFG.ver})};hi();this.every(hi,900)}},
 up(){this.state='on';this.heard=Date.now();let last=Date.now();
  this.every(()=>{const n=Date.now();if(n-last>6000)this.heard=n;last=n; // 自己的分頁剛睡醒，重新計時，不要誤判對方斷線
   this.raw({hb:1,h:document.hidden?1:0});if(n-this.heard>(this.away?NET_CFG.deadAway:NET_CFG.dead))this.lost()},NET_CFG.beat);
  this.every(()=>this.flush(),200);this.on('join')},
 flush(){const n=Date.now();for(const p of this.pend.slice(0,10))if(n-p.t>500){p.t=n;this.raw(p.f)}}, // 會漏訊息的連線：沒收到回條就重送
 /* 收到一包。回傳 false 代表這個人不該理他 */
 recv(f){
  if(!f||typeof f!=='object')return;this.heard=Date.now();
  if(f.hi!==undefined){if(!this.host)return;if(f.hi!==NET_CFG.ver){this.raw({old:1});return}this.raw({ok:1});if(this.state==='wait')this.up();return}
  if(!this.host&&this.state==='joining'){if(f.ok)this.up();else if(f.full)this.fail('這個房間已經有兩個人了');else if(f.old)this.fail('你和朋友的遊戲版本不同，請兩邊都用最新版');if(!f.ok)return;return}
  if(this.state!=='on')return;
  if(f.bye){this.lost();return}
  if(f.hb){const h=!!f.h;if(h!==this.away){this.away=h;this.on('away',h)}return}
  if(f.a!==undefined){this.pend=this.pend.filter(p=>p.f.s>f.a);this.flush();return}
  if(!Number.isInteger(f.s)||typeof f.d!=='string')return;
  if(f.s>this.inn&&f.s<this.inn+400)this.hold.set(f.s,f);
  while(this.hold.has(this.inn+1)){const p=this.hold.get(++this.inn);this.hold.delete(this.inn);this.buf+=p.d;if(this.buf.length>4e5){this.lost();return}
   if(p.e){const s=this.buf;this.buf='';let m=null;try{m=JSON.parse(s)}catch(e){}if(m&&typeof m.type==='string'){this.on('msg',m);if(this.state!=='on')return}}}
  if(this.link&&!this.link.sure&&!this.ackT)this.ackT=setTimeout(()=>{this.ackT=0;if(this.state==='on')this.raw({a:this.inn})},40)}
};
document.addEventListener('visibilitychange',()=>{if(NET.state==='on')NET.raw({hb:1,h:document.hidden?1:0})});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&NET.wake)NET.wake()}); // 房主從聊天軟體切回來，馬上把房間接回去
addEventListener('pagehide',()=>{if(NET.state==='on')NET.raw({bye:1})});

/* ───────── 連線方式一：PeerJS（WebRTC 直接相連） ───────── */
function linkPeer(live){
 if(typeof Peer==='undefined'){ // index.html 那行沒載到（例如剛剛沒有網路）就再試一次
  const s=document.createElement('script');s.src='https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  s.onload=()=>{if(live())linkPeer(live)};s.onerror=()=>{if(live())NET.fail('連線元件下載失敗，請檢查網路後再試一次')};document.head.append(s);return}
 const id=NET_CFG.prefix+NET.code.toLowerCase(),peer=NET.host?new Peer(id,{...NET_CFG.peer}):new Peer({...NET_CFG.peer});let con=null;
 NET.wake=()=>{if(live()&&NET.state==='wait'&&!peer.destroyed&&peer.disconnected)peer.reconnect()};
 NET.link={sure:true,tx(f){if(con&&con.open)try{con.send(f)}catch(e){}},end(){try{peer.destroy()}catch(e){}}};
 const use=c=>{con=c;c.on('data',f=>{if(live()&&con===c)NET.recv(f)});c.on('close',()=>{if(live()&&con===c){con=null;NET.lost()}})};
 const dial=()=>{if(!live()||peer.destroyed)return;if(peer.disconnected){peer.reconnect();return}const c=peer.connect(id,{reliable:true,serialization:'json'});use(c);c.on('open',()=>{if(live()&&con===c)NET.ready()})};
 peer.on('open',()=>{if(!live())return;if(!NET.host)dial();else if(NET.state==='opening')NET.ready()});
 peer.on('connection',c=>{if(!NET.host){c.close();return}
  c.on('open',()=>{if(live()&&!(con&&con.open)&&NET.state==='wait')use(c);else{try{c.send({full:1})}catch(e){}setTimeout(()=>c.close(),600)}})});
 peer.on('disconnected',()=>{if(live()&&NET.state==='wait')setTimeout(()=>{if(live()&&!peer.destroyed&&peer.disconnected)peer.reconnect()},1500)}); // 等人的時候和配對伺服器斷線，自己接回去
 peer.on('error',e=>{if(!live()||NET.state==='on')return;
  if(e.type==='unavailable-id'&&NET.host){peer.destroy();if(NET.state==='wait')setTimeout(()=>{if(live())linkPeer(live)},3000);else{NET.code=NET.newCode();linkPeer(live)}} // 房號已經給出去了就不能換，等伺服器放掉舊的再接回同一個
  else if(e.type==='peer-unavailable'&&NET.patient&&Date.now()-NET.patient<NET_CFG.patient){NET.on('hold');setTimeout(dial,2500)}
  else if(e.type==='peer-unavailable')NET.fail('找不到這個房間。請確認房號，也請朋友把房間開著');
  else if(e.type==='browser-incompatible')NET.fail('這個瀏覽器不支援連線對戰，請改用新版 Chrome、Edge、Safari 或 Firefox');
  else if(NET.state==='wait'&&/network|socket|server|disconnected/.test(e.type))return; // 上面會自己接回去
  else NET.fail(/webrtc/.test(e.type)?'兩邊的網路無法直接相連，請換個網路（例如手機熱點）再試':'連不到配對伺服器，請檢查網路後再試一次')});
}

/* ───────── 連線方式二：claude.ai 的即時房間 ─────────
 * 房間裡每個人都聽得到廣播，所以每包都寫上「誰給誰」，只收對手給我的 */
async function linkRoom(live){
 const no='這個網頁現在不能連線。請登入 Claude，並請作品的主人把你加為可參與的成員；或改用下載版';
 let room=null;try{room=await Promise.race([window.claude.use('room'),new Promise(r=>setTimeout(()=>r(null),NET_CFG.wait))])}catch(e){}
 if(!live())return;if(!room){NET.fail(no);return}
 let R=null;try{R=await room.join(NET_CFG.prefix+NET.code.toLowerCase())}catch(e){}
 if(!live()){if(R)R.leave().catch(()=>{});return}if(!R){NET.fail(no);return}
 const me=NET.newCode()+NET.newCode();let to='',peer='',gone=0;
 const bad=e=>{if(!live())return;const c=e&&e.code;if(c==='not_permitted')NET.fail('你目前只能觀看這個作品。請作品的主人在分享設定把你改成可參與的成員');else if(['revoked','not_granted','capability_disabled','capability_removed'].includes(c)){if(NET.state==='on')NET.lost();else NET.fail(no)}};
 const put=(f,t)=>R.emit('game',{fr:me,to:t,f}).catch(bad);
 NET.link={sure:false,tx(f){put(f,to||'*')},end(){R.leave().catch(()=>{})}};
 R.on('game',m=>{const d=m.data;if(!live()||m.sameTab||m.kind!=='viewer'||!d||typeof d!=='object'||typeof d.fr!=='string'||!d.f)return;
  if(NET.host){if(d.to!=='*'&&d.to!==me)return;if(!to){if(d.f.hi===undefined)return;if(d.f.hi===NET_CFG.ver){to=d.fr;peer=m.peer}else{put({old:1},d.fr);return}}else if(d.fr!==to||m.peer!==peer){if(d.f.hi!==undefined)put({full:1},d.fr);return}}
  else{if(d.to!==me)return;if(!to){if(d.f.ok){to=d.fr;peer=m.peer}}else if(d.fr!==to||m.peer!==peer)return}
  NET.recv(d.f)},bad);
 R.onPeers(c=>{if(!live()||!peer)return;if(c.joined.some(p=>p.peer===peer)){clearTimeout(gone);gone=0}if(c.left.some(p=>p.peer===peer)&&!gone)gone=setTimeout(()=>{if(live())NET.lost()},4000)},bad); // 短暫斷線 4 秒內回來就沒事
 NET.ready();
}
