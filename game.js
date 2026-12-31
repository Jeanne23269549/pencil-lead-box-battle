/* game.js ─ 對局流程與其他還沒拆出去的部分 */
'use strict';
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,coarse=matchMedia('(pointer:coarse)').matches;
const canUse=i=>{const b=G.b[i];return!!b&&!b.dead&&G.phase==='aim'&&G.turn===i&&!G.paused&&!b.sk&&G.sp[i]>=skillOf(b).cost};
/* ───────── 1v1／2v2 共用：編號、隊伍、找對手 ───────── */
const SEAT=[1,3,2,4], SIDES=['藍隊','紅隊']; // 內部編號 0～3 對應畫面上的 1、3、2、4 號
const teamOf=i=>i%2, isBot=i=>G.mode==='ai'?i===1:G.mode==='team'&&i>0;
const away=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
/* 最近的敵人（優先找還活著的）；1v1 永遠是另一個 */
const nearestFoe=b=>{const L=G.b.filter(o=>!allies(o,b)),A=L.filter(o=>!o.dead);return(A.length?A:L).reduce((p,q)=>away(q,b)<away(p,b)?q:p)};
/* 是誰把 b 打成這樣：出手的人；出手的人自己出事時，算在最近的敵人頭上 */
const hitter=b=>b.who!==G.turn?G.b[G.turn]:nearestFoe(b);
/* 下一個還在場上的人 */
const nextUp=i=>{for(let k=0;k<G.b.length;k++){i=(i+1)%G.b.length;if(!G.b[i].dead)break}return i};
const wiped=t=>G.b.every(b=>teamOf(b.who)!==t||b.dead);
const addSP=(i,n)=>{G.sp[i]=clamp(G.sp[i]+(n>0?Math.round(n*RULE.sp):n),0,SP.max)};
/* ───────── 每手限時：只管人類玩家，電腦不受限 ───────── */
const TURN_TIME_LIMIT=10.0; // 每手幾秒
const TIME_WARN=3;         // 剩幾秒開始警報；放完立即型技能後也至少留這麼多
const TIMEOUT_SHOW=.8;     // 超時紅字停幾秒才換手
/* 新的一手重新給滿；施放完立即型技能接著原本的秒數，每手只補一次 */
function timerReset(how){if(how!=='cast'){G.tl=TURN_TIME_LIMIT;G.tb=0;G.tp=1.1}else if(!G.tb){G.tb=1;G.tl=Math.max(G.tl,TIME_WARN)}}
/* 只有人類玩家在瞄準，而且沒有黑板公告、懸崖慢動作、擊殺特寫時才扣時間 */
const timerRuns=()=>G.phase==='aim'&&!isAI()&&!G.paused&&G.rd<0&&!(cliff.t>0)&&!CH.now&&!KO.now;
function timerStep(dt){
 if(!timerRuns())return;
 if(SF&&clock-SF.t0<1&&G.tp>0){G.tp-=dt;return} // 技能演出時暫停；每手最多停 1.1 秒，反覆開關技能不能拖時間
 const a=Math.ceil(G.tl);G.tl=Math.max(0,G.tl-dt);const b=Math.ceil(G.tl);if(b<a&&b>0&&b<=TIME_WARN&&!isFar(G.turn))snd.timerTick(b);if(G.tl<=0&&!isFar(G.turn))timeUp()} // 【線上】對方的超時由對方通知
/* 超時：放掉拖曳中的蓄力、收回待發射的技能（SP 不扣），顯示紅字後換手 */
function timeUp(){
 if(net())OL.act('TIMEOUT'); // 【線上】
 const b=G.b[G.turn];drop(false);aim=null;if(b.sk&&b.sk.when==='shot'&&!b.used)clearSkill(b);
 G.phase='late';G.t=0;snd.timeoutBuzzer();skillHud();turnText(say(G.turn,'超時'),teams()?'換下一位出手':'換對手出手');$('#late').hidden=false}
function timerShow(){
 const on=G.phase==='aim'&&!isAI(),e=$('#timer'),low=on&&G.tl<TIME_WARN;if(e.hidden===on)e.hidden=!on;$('#stage').classList.toggle('hurry',low);if(!on)return;
 const t=G.tl.toFixed(1);if(e.dataset.t!==t){e.dataset.t=t;e.querySelector('b').childNodes[1].data=t}e.querySelector('span i').style.transform=`scaleX(${G.tl/TURN_TIME_LIMIT})`}
/* ───────── 射出後微調（Aftertouch）：只有人類玩家，撞到對手前、速度夠快時 ───────── */
const AT={fuel:0,dir:0,ptr:null,x:0,drag:0,keys:new Set(),puff:0,say:0};
function steerOK(){const b=G.b[G.turn];return G.phase==='move'&&!G.paused&&!G.cast&&!isAI()&&AT.fuel>0&&!!b&&!b.dead&&!b.tip&&!KO.now&&(net()||!CH.now&&!(cliff.t>0))&&Math.hypot(b.vx,b.vy)>STEER.min} // 【線上】特寫和慢動作兩邊時間不同，不能拿來判斷能不能轉
function steerOff(){AT.fuel=0;AT.dir=AT.drag=0;AT.ptr=null}
/* 左右以盒子前進的方向為準：-1 左轉、1 右轉 */
function steerStep(dt){
 if(!steerOK()){AT.dir=0;return}
 const key=(AT.keys.has('R')?1:0)-(AT.keys.has('L')?1:0),want=net()?OL.want:key||AT.drag;AT.dir+=(want-AT.dir)*Math.min(1,dt*16);const d=AT.dir,k=Math.abs(d);if(k<.06)return; // 【線上】
 const b=G.b[G.turn],v=Math.hypot(b.vx,b.vy),nx=-b.vy/v,ny=b.vx/v,s=Math.sign(d);AT.fuel=Math.max(0,AT.fuel-dt*k/STEER.time);
 b.vx+=nx*d*STEER.turn*b.pt.st*dt;b.vy+=ny*d*STEER.turn*b.pt.st*dt;const q=v/Math.hypot(b.vx,b.vy);b.vx*=q;b.vy*=q;b.w+=d*STEER.spin*dt; // 只改方向，不加速
 AT.puff-=dt;AT.say-=dt;if(AT.say<=0){AT.say=.15;snd.whooshSteer(k)}
 if(AT.puff<=0){AT.puff=.022;const h=Math.min(b.hw,b.hh)+6,c=Math.cos(b.a),e=Math.sin(b.a),u=rnd(-.7,.7)*b.hw,x=b.x+c*u-nx*s*h,y=b.y+e*u-ny*s*h;for(let i=0;i<2;i++){const f=rnd(170,330)*k;sparks.push({x,y,z:rnd(6,20),vx:-nx*s*f+b.vx*.35+rnd(-40,40),vy:-ny*s*f+b.vy*.35+rnd(-40,40),vz:rnd(10,70),t:0,l:rnd(.22,.42),r:rnd(4,9),c:pick(['#ffffff','#eef7ff','#dcecf8'])})}}}
/* 盒子上方的小能量條 */
function steerDraw(c){
 if(!steerOK())return;const b=G.b[G.turn],p=toScreen(b.x,b.y,30),W=74,x=clamp(p.x-W/2,30,V.w-W-30),y=clamp(p.y-b.r*V.s*.8-50,64,V.h-20);c.save();c.lineJoin='miter';
 c.fillStyle='#15091f';c.fillRect(x-4,y-4,W+8,17);c.fillStyle='#4a3d58';c.fillRect(x,y,W,9);c.fillStyle=AT.fuel<.3?'#ff9a1f':'#fffaf0';c.fillRect(x,y,W*AT.fuel,9);
 for(const s of[-1,1]){const X=s<0?x-10:x+W+10,on=AT.dir*s>.1;poly(c,[[X+s*13,y+4.5],[X,y-5],[X,y+14]]);c.lineWidth=5;c.strokeStyle='#15091f';c.stroke();c.fillStyle=on?'#ffdf1f':'#fffaf0';c.fill()}c.restore()} // 【線上】
/* 發動技能；已經就緒的發射型技能再按一次就取消 */
/* 【線上】技能外面包一層：確定發動成功才通知對方，兩邊用同樣的亂數 */
function useSkill(i,far){
 if(!net())return useSkill0(i);if(!far&&isFar(i))return false;const ok=OL.dice(()=>useSkill0(i));if(ok)OL.act('SKILL');return ok} // 【線上】
function useSkill0(i){
 const b=G.b[i];if(!b||G.paused||G.phase!=='aim'||G.turn!==i)return false;
 if(b.sk){if(b.sk.when==='shot'&&!b.lotto){clearSkill(b);snd.tick(.3);skillHud();return true}return false}
 if(!canUse(i)){snd.tick(.15);return false}
 let s=skillOf(b);const own=s;
 if(s.pool){G.sp[i]-=s.cost;b.lotto=1;s=SKILLS[pick(s.pool)]} // 抽獎當場扣點，不能反悔重抽
 const mod=typeof s.mod==='function'?s.mod(b):s.mod;
 if(s.when==='shot'){setMods(b,mod);b.sk=s;skillShow(b,s,own);skillHud();return true}
 G.sp[i]-=s.cost;if(s.keep){setMods(b,mod);b.sk=s;b.keep=1}
 const moving=s.cast&&s.cast(b,nearestFoe(b));skillShow(b,s,own);
 if(moving){G.phase='move';G.t=0;G.cast=1;aim=null;drop(false)}hud();return true}
/* 發射時：扣點、記下這一手用了技能 */
function skillFire(b){if(b.sk&&b.sk.when==='shot'){if(!b.lotto)G.sp[b.who]-=b.sk.cost;b.lotto=0;b.used=1}b.hitN=0;G.hitSP=0}
/* 每次換手時：清掉到期的效果 */
function skillTurn(){const b=G.b[G.turn],rest=G.b.filter(o=>o!==b&&!o.gone);
 if(b.keep){b.keep=0;clearSkill(b)}if(b.used||b.sk&&b.sk.when==='shot'){b.used=0;clearSkill(b)}for(const o of rest)if(o.used){o.used=0;clearSkill(o)}
 for(const x of[b,...rest])if(!x.sk)setMods(x);else x.fr=1;addSP(G.turn,SP.turn)}
/* 電腦：至少各出過一手才會賭，快輸或僵持太久時比較敢 */
function overIdeas(me,yo,base){
 if(G.shots<G.b.length)return[];const t=teamOf(G.turn),lose=G.score[1-t]>G.score[t]||me.hp<yo.hp*.6||G.dull>2;
 return R()<(lose?.6:.25)?Array.from({length:7},()=>[{x:0,y:0},base+rnd(-.12,.12),rnd(1.15,1.8)]):[]}
const tryShot=c=>c[2]>1?(trial(...c)+trial(...c)+trial(...c)+trial(...c))/4+OVER.bias:trial(...c);
/* 桌上有洞的大地圖：看起來最好的那幾招，再試試手抖偏左、偏右會不會害自己掉進去 */
const sureShot=(c,best)=>{const v=tryShot(c);if(v<=best||!MAP.big||!MAP.pits||c[2]>1)return v;return v*.5+Math.min(v,trial(c[0],c[1]+.12,c[2]))*.25+Math.min(v,trial(c[0],c[1]-.12,c[2]))*.25};

/* 演出：出手瞬間、滑行途中 */
function overShow(b,pow){const k=overOf(pow);snd.over(k);shake=Math.max(shake,8+k*20);if(!calm)stop=Math.max(stop,.04+k*.05);ringFx(b,110+k*150);
 spray(b.x,b.y,14+k*34|0,['#c93b34','#f2c04b','#fffaf0'],260+k*380,{r0:4,r1:10,up:260,fire:true});pops.push({x:b.x,y:b.y,t:0,n:0,w:-1,s:'暴衝！',c:'#c93b34'})}
let ovT=0,ovS=0;
function overFx(dt){ovT-=dt;ovS-=dt;for(const b of G.b){if(!b.wild||b.dead)continue;const v=Math.hypot(b.vx,b.vy);if(v<170)continue;
 if(ovT<=0){ovT=.028;const x=b.x-b.vx/v*b.hw*.8,y=b.y-b.vy/v*b.hw*.8;spray(x,y,1+b.wild*3|0,['#c93b34','#f2c04b','#ff7a1f'],150,{fire:true,up:150,r0:3,r1:8,l:.5,w:26,h:26});spray(x,y,1,['#efe4d2','#d9cbb6'],70,{up:90,r0:9,r1:17,l:.7})}
 if(ovS<=0){ovS=.085;snd.skid(clamp(v/1600,.2,1)*(.5+b.wild*.5))}}}
/* 瞄準：看不到準確路線，只看得到可能飛去的範圍 */
function overFan(c,a,k,u){
 const b=a.b,S=OVER.skew*Math.pow(k,1.15)+.1+k*.16,L=300+k*170;
 if(!a.ov||clock-a.ov.t>(calm?1.2:.13)||Math.abs(a.ov.a-a.ang)>.06)a.ov={t:clock,a:a.ang,L:[0,1,2].map(()=>predict(a).pts)};
 const g=c.createRadialGradient(b.x,b.y,b.r*.4,b.x,b.y,L);g.addColorStop(0,'rgba(255,42,117,.62)');g.addColorStop(.7,'rgba(255,42,117,.3)');g.addColorStop(1,'rgba(255,42,117,0)');
 c.fillStyle=g;c.beginPath();c.moveTo(b.x,b.y);c.arc(b.x,b.y,L,a.ang-S,a.ang+S);c.closePath();c.fill();
 c.setLineDash([16*u,10*u]);for(const s of[-1,1]){const x=Math.cos(a.ang+S*s),y=Math.sin(a.ang+S*s);for(const[w,l]of[[7,'#15091f'],[3.4,'#ffdf1f']]){c.lineWidth=w*u;c.strokeStyle=l;c.beginPath();c.moveTo(b.x+x*b.r,b.y+y*b.r);c.lineTo(b.x+x*L*.86,b.y+y*L*.86);c.stroke()}}
 c.setLineDash([]);a.ov.L.forEach((P,i)=>{for(const[w,l]of[[6.5,'#15091f90'],[3,i?'#fffdf0a0':'#fffdf0']]){c.lineWidth=w*u;c.strokeStyle=l;c.beginPath();P.forEach((p,j)=>j?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.stroke()}
  const p=P[P.length-1];c.save();c.translate(p.x,p.y);c.rotate(p.a);shape(c,b,0);c.lineWidth=2.2*u;c.strokeStyle='rgba(255,253,240,.6)';c.stroke();c.restore()})}
const overJit=k=>calm?0:Math.sin(clock*61)*.05*k+Math.sin(clock*37)*.09*k;

/* ───────── 電腦什麼時候用技能 ───────── */
function aiView(me,yo){const d=Math.hypot(yo.x-me.x,yo.y-me.y);let pit=false;for(let i=1;i<20;i++){const x=me.x+(yo.x-me.x)*i/20,y=me.y+(yo.y-me.y)*i/20;if(!solid(x,y))pit=true}
 return{dist:d,edgeMe:look(DALL,me.x,me.y),edgeYo:look(DALL,yo.x,yo.y),hpMe:me.hp/me.max,hpYo:yo.hp/yo.max,open:openLine(me,yo),pitBetween:pit,dull:G.dull,sp:G.sp[me.who]}}
function aiSkill(){const i=G.turn;if(G.shots<G.b.length||G.aiCast||!canUse(i))return false;const c=aiView(G.b[i],nearestFoe(G.b[i])),w=skillOf(G.b[i]).ai(c)+(c.sp>=100?.12:0);if(w<=.5||R()>w+.1)return false;G.aiCast=1;return useSkill(i)}
const line=(c,...p)=>{c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()};
const poly=(c,p)=>{c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath()};
const oval=(c,x,y,a,b=a,r=0)=>{c.beginPath();c.ellipse(x,y,a,b,r,0,TAU)};
const txt=(c,t,x,y,f,col)=>{c.font=f;c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';c.fillText(t,x,y)};
const block=(c,w,h,r,f,s,l=1.4)=>{rr(c,-w/2,-h/2,w,h,r);c.fillStyle=f;c.fill();if(s){c.lineWidth=l;c.strokeStyle=s;c.stroke()}};
function sleeve(c,w,h,a,b,d,t){block(c,w,h,8,lin(c,0,-h/2,0,h/2,'#fff','#ebe6d9'));c.strokeStyle='#8d877a55';c.lineWidth=1.4;line(c,[-w/2+5,-10],[-w/2+14,-4]);line(c,[-w/2+4,3],[-w/2+13,10]);rr(c,-w/2+32,-h/2-1,w-32,h+2,4);c.fillStyle=lin(c,0,-h/2,0,h/2,a,b,d);c.fill();txt(c,t,16,1,'700 18px '+KAI,'#fff');c.fillStyle='#ffffff40';c.fillRect(-w/2+34,-h/2+2,w-38,4)}
const OD={
 eraser:c=>sleeve(c,112,50,'#3f7fdc','#1f55b4','#184594','橡皮擦'),
 eraserG:c=>sleeve(c,100,48,'#45b28c','#23805f','#17604a','軟橡皮'),
 ruler(c){const w=304,h=46;block(c,w,h,3,lin(c,0,-23,0,23,'#e6f8f7b8','#b5e0e468','#d9f3f3ac'),'#5d8f94c0');const u=(w-16)/150;c.strokeStyle='#17343a';for(let i=0;i<=150;i++){const x=-w/2+8+i*u;c.lineWidth=i%10?.5:.9;line(c,[x,-23],[x,-23+(i%10?i%5?5:8:11)]);if(i%10===0)txt(c,i/10,x+(i?0:3)-(i===150?3:0),-6,'700 9px Arial','#17343a')}txt(c,'15 cm 直尺',0,14,'700 9px '+SANS,'#17343a');c.fillStyle='#ffffff66';for(const[a,b]of[[-90,26],[50,10]]){poly(c,[[a,-23],[a+b,-23],[a+b-22,23],[a-22,23]]);c.fill()}},
 books(c){block(c,212,146,4,'#2d8a86','#15504e',2);c.save();c.translate(4,-6);c.rotate(-.05);block(c,196,132,4,lin(c,-98,-60,98,60,'#ecd9a6','#d8bf80'),'#7a6231',2);c.fillStyle='#7a623140';c.fillRect(-98,-66,12,132);rr(c,-46,-34,104,44,2);c.fillStyle='#fffdf2';c.fill();c.strokeStyle='#7a6231';c.lineWidth=1;c.stroke();txt(c,'數學習作',6,-18,'700 19px '+KAI,'#3a2d14');txt(c,'五年二班',6,1,'700 11px '+KAI,'#3a2d14');c.restore()},
 pball(c){const p=OB.pball.p[0];poly(c,p);c.fillStyle='#f7f5ee';c.fill();c.lineWidth=1.4;c.strokeStyle='#98917f';c.stroke();const m=[[-12,-9],[13,-13],[8,14],[-15,12],[0,0]];const col=['#d9d5c8','#fff','#e6e2d6','#cbc6b7','#f4f1e8'];p.forEach((q,i)=>{const r=p[(i+1)%p.length],k=m[i%4];poly(c,[q,r,k]);c.fillStyle=col[i%5];c.fill();c.strokeStyle='#a8a190';c.lineWidth=.9;c.stroke()});c.strokeStyle='#a8a190';m.slice(0,4).forEach(k=>line(c,k,m[4]))},
 tin(c){block(c,132,86,12,lin(c,-66,-43,66,43,'#f2f5f6','#a8afb5','#dce1e4','#8b9198'),'#5b6168',2);rr(c,-56,-33,112,66,8);c.strokeStyle='#ffffffa0';c.lineWidth=2;c.stroke();rr(c,-54,-31,108,62,7);c.strokeStyle='#6c737a80';c.lineWidth=1;c.stroke();c.strokeStyle='#ffffff90';line(c,[-30,-20],[-4,-26]);line(c,[10,18],[36,10])},
 tray(c){block(c,132,86,12,'#868d94','#4c5258',2);rr(c,-58,-35,116,70,8);c.fillStyle=lin(c,0,-35,0,35,'#5c6369','#a9b0b6');c.fill();c.strokeStyle='#3d4348';c.lineWidth=1.5;c.stroke();c.lineWidth=2;c.strokeStyle='#23252a';line(c,[-34,12],[8,22]);line(c,[10,-14],[40,-4]);oval(c,-22,-12,9);c.fillStyle='#c98a3a';c.fill()},
 tri(c){const p=OB.tri.p[0];poly(c,p);c.fillStyle='#f3c66ec8';c.fill();c.lineWidth=2;c.strokeStyle='#9a6a1c';c.stroke();poly(c,[[-56,-22],[28,40],[-56,40]]);c.fillStyle='#8a551c55';c.fill();c.strokeStyle='#9a6a1c';c.lineWidth=1.4;c.stroke();for(let i=0;i<=26;i++){c.lineWidth=i%5?.7:1.2;line(c,[-78+i*6,64],[-78+i*6,64-(i%5?6:11)])}},
 palette(c){oval(c,0,0,104,80);c.fillStyle=lin(c,-90,-60,90,60,'#ffffff','#d9dee2');c.fill();c.lineWidth=2;c.strokeStyle='#7c858c';c.stroke();oval(c,58,20,17,12,.3);c.fillStyle='#8b6a3c';c.fill();c.stroke();[['#e2382f',-62,-14],['#f39a24',-34,-46],['#f5d92c',8,-56],['#3aa655',50,-38],['#2f7ad8',-58,24],['#7d47c2',-26,48],['#fff',16,50]].forEach(([k,x,y])=>{oval(c,x,y,15,13);c.fillStyle=k;c.fill();c.lineWidth=1.2;c.strokeStyle='#0003';c.stroke();oval(c,x-4,y-4,5,3);c.fillStyle='#ffffff90';c.fill()})},
 brush(c){rr(c,-108,-6,140,12,6);c.fillStyle=lin(c,0,-6,0,6,'#d98a3f','#8f4a18');c.fill();rr(c,30,-8,34,16,2);c.fillStyle=lin(c,0,-8,0,8,'#eef1f3','#8a9097');c.fill();c.beginPath();c.moveTo(64,-8);c.quadraticCurveTo(92,-9,108,0);c.quadraticCurveTo(92,9,64,8);c.fillStyle='#4a2c17';c.fill();c.beginPath();c.moveTo(86,-6);c.quadraticCurveTo(98,-5,108,0);c.quadraticCurveTo(98,5,86,6);c.fillStyle='#2f7ad8';c.fill()},
 tape(c){oval(c,0,0,42);c.fillStyle='#efdca2';c.fill();c.lineWidth=2;c.strokeStyle='#a48640';c.stroke();c.lineWidth=1;c.strokeStyle='#a4864060';for(const r of[37,33,29]){oval(c,0,0,r);c.stroke()}oval(c,0,0,24);c.fillStyle='#c9b27a';c.fill();oval(c,0,0,19);c.fillStyle='#4a321a';c.fill()},
 flask(c){rr(c,40,-13,56,26,4);c.fillStyle='#d8f1f6b0';c.fill();c.lineWidth=2;c.strokeStyle='#e9fbff';c.stroke();oval(c,0,0,52);c.fillStyle='#cdeef5a0';c.fill();c.lineWidth=2.6;c.stroke();oval(c,0,0,41);c.fillStyle='#46b8c8b0';c.fill();c.beginPath();c.arc(0,0,45,3.5,4.5);c.lineWidth=6;c.strokeStyle='#ffffffb8';c.stroke();oval(c,14,12,5);c.fillStyle='#ffffff80';c.fill();oval(c,-6,20,3);c.fill()},
 compass(c){for(const s of[-1,1]){poly(c,OB.compass.p[s<0?0:1]);c.fillStyle=lin(c,-20,0,20,0,'#eef1f3','#8b9299','#d3d8dc');c.fill();c.lineWidth=1.5;c.strokeStyle='#454b51';c.stroke();c.lineWidth=3;c.strokeStyle='#2a2d31';line(c,[52*s,92],[55*s,104])}c.lineWidth=5;c.strokeStyle='#9aa1a7';c.beginPath();c.arc(0,-96,92,1.24,1.9);c.stroke();oval(c,0,-92,15);c.fillStyle='#c9ced2';c.fill();c.lineWidth=2;c.strokeStyle='#454b51';c.stroke();rr(c,-6,-122,12,22,3);c.fillStyle='#6d747b';c.fill()},
 chalk(c,o){const k=['#f7f4ee','#ffb9c6','#bfe0ff','#fff0a0'][Math.abs(Math.round(o.x))%4];block(c,96,20,5,lin(c,0,-10,0,10,'#fff',k),'#0002');c.fillStyle='#00000014';c.fillRect(-48,4,96,6)},
 cable(c){c.lineCap='round';for(let r=58;r>28;r-=7){oval(c,(r%3)-1,(r%4)-1,r);c.lineWidth=6.4;c.strokeStyle='#0c0d0f';c.stroke();c.lineWidth=3.6;c.strokeStyle='#4a5057';c.stroke()}rr(c,-14,-64,28,20,3);c.fillStyle='#2b2f34';c.fill();c.strokeStyle='#0c0d0f';c.lineWidth=1.5;c.stroke();rr(c,-9,-74,18,12,1);c.fillStyle='#c5cace';c.fill();c.stroke()},
 phone(c){block(c,124,64,9,'#20242a','#5c646d',2);rr(c,-54,-27,104,54,3);c.fillStyle=lin(c,-54,-27,50,27,'#2f5f8f','#12243a');c.fill();c.fillStyle='#ffffff26';poly(c,[[-54,27],[-20,-27],[4,-27],[-30,27]]);c.fill();oval(c,56,0,3);c.fillStyle='#777f88';c.fill()},
 redpen(c){rr(c,-88,-8,150,16,7);c.fillStyle=lin(c,0,-8,0,8,'#ff6a5c','#c81f18','#8c1512');c.fill();poly(c,[[60,-7],[84,-2],[88,0],[84,2],[60,7]]);c.fillStyle='#d8dcdf';c.fill();rr(c,-84,-12,46,5,2);c.fillStyle='#e8ebed';c.fill();rr(c,18,-9,8,18,2);c.fill()},
 clipbox(c){block(c,92,64,3,lin(c,0,-32,0,32,'#dcb67c','#bd935a'),'#7c5a2c',2);rr(c,-32,-19,64,38,2);c.fillStyle='#fff8e6';c.fill();txt(c,'釘書針',0,-5,'700 15px '+KAI,'#8c2a1c');txt(c,'1000 支',0,10,'700 9px '+SANS,'#5c3f1c')},
 pcase(c){block(c,230,92,20,lin(c,0,-46,0,46,'#b06a38','#8c4a22','#6d3617'),'#3f1d0b',2.4);rr(c,-105,-38,210,76,15);c.setLineDash([7,5]);c.strokeStyle='#f0c79480';c.lineWidth=1.6;c.stroke();c.setLineDash([]);c.beginPath();c.moveTo(-113,-20);c.quadraticCurveTo(0,64,113,-20);c.lineWidth=3;c.strokeStyle='#4a230d';c.stroke();oval(c,0,20,9);c.fillStyle='#e6c063';c.fill();c.lineWidth=1.5;c.strokeStyle='#6d4a12';c.stroke()},
 mark(c){block(c,168,38,3,lin(c,-84,0,84,0,'#f5dd8e','#c89a35','#f2d683','#b98a2a'),'#7c5c16',1.6);oval(c,68,0,5);c.fillStyle='#3a2208';c.fill();c.strokeStyle='#c4342c';c.lineWidth=3;line(c,[70,0],[92,-8],[104,4]);txt(c,'知識就是力量',-14,1,'700 15px '+KAI,'#5c400c')},
 note(c){block(c,78,78,2,'#ffe768','#b89f22');poly(c,[[39,16],[16,39],[39,39]]);c.fillStyle='#d9be3a';c.fill();txt(c,'安靜',-3,-10,'700 22px '+KAI,'#5c4c0c');txt(c,'謝謝',-3,14,'700 16px '+KAI,'#5c4c0c')},
 corr(c){oval(c,0,0,62,36);c.fillStyle=lin(c,0,-36,0,36,'#ffffff','#c5ced4');c.fill();c.lineWidth=2;c.strokeStyle='#7f8a91';c.stroke();oval(c,18,0,22);c.fillStyle='#7cc0e8a8';c.fill();c.stroke();oval(c,18,0,9);c.fillStyle='#fff';c.fill();c.stroke();oval(c,-26,0,12);c.fillStyle='#7cc0e8a8';c.fill();c.stroke()},
 clip(c){block(c,70,48,4,lin(c,0,-24,0,24,'#4a4e54','#17191c'),'#000');c.fillStyle='#ffffff30';c.fillRect(-31,-20,62,5);c.strokeStyle='#c9ced2';c.lineWidth=4;c.beginPath();c.moveTo(-16,24);c.quadraticCurveTo(-24,-6,0,-8);c.quadraticCurveTo(24,-6,16,24);c.stroke()},
 clock(c){block(c,78,78,12,lin(c,0,-39,0,39,'#f4f6f7','#b8c0c5'),'#6b7278',2);oval(c,0,0,30);c.fillStyle='#fff';c.fill();c.strokeStyle='#30353a';c.lineWidth=2;c.stroke();for(let i=0;i<12;i++){const a=i/12*TAU;line(c,[Math.cos(a)*25,Math.sin(a)*25],[Math.cos(a)*28,Math.sin(a)*28])}c.lineWidth=3;line(c,[0,0],[-12,9]);line(c,[0,0],[0,-20]);c.strokeStyle='#d8322c';c.lineWidth=1.4;line(c,[0,0],[16,14])},
 bigtin(c){oval(c,0,0,98);c.fillStyle=lin(c,-70,-70,70,70,'#fbe39a','#d9ab3a','#f3d274','#b98a24');c.fill();c.lineWidth=2.4;c.strokeStyle='#7c5a12';c.stroke();for(const[r,s]of[[86,'#fff3c480'],[82,'#8a651870']]){oval(c,0,0,r);c.strokeStyle=s;c.stroke()}oval(c,0,0,60);c.fillStyle='#1f4f8f';c.fill();c.strokeStyle='#fbe39a';c.lineWidth=3;c.stroke();txt(c,'奶酥',0,-14,'700 30px '+KAI,'#fbe39a');txt(c,'餅乾禮盒',0,18,'700 17px '+KAI,'#fff')},
 jar(c){rr(c,-54,-27,82,54,8);c.fillStyle='#f4ecd6b0';c.fill();c.lineWidth=2;c.strokeStyle='#b7a57a';c.stroke();c.strokeStyle='#c99a55';c.lineWidth=2.4;for(let i=0;i<9;i++)line(c,[-46,-20+i*5],[18,-21+i*5.2]);rr(c,24,-27,30,54,5);c.fillStyle=lin(c,0,-27,0,27,'#f2584c','#a81f18');c.fill();c.strokeStyle='#75120d';c.lineWidth=1.4;c.stroke()},
 peg(c){block(c,98,28,4,lin(c,0,-14,0,14,'#e2b878','#b9853f'),'#7d5220');c.strokeStyle='#7d5220';c.lineWidth=2;line(c,[-49,0],[49,0]);rr(c,-8,-17,14,34,3);c.fillStyle='#b9c0c5';c.fill();c.strokeStyle='#5f666c';c.lineWidth=1.4;c.stroke()},
 cap(c){c.beginPath();for(let i=0;i<=84;i++){const a=i/84*TAU,r=30+2.6*Math.cos(a*21);c.lineTo(Math.cos(a)*r,Math.sin(a)*r)}c.fillStyle=lin(c,-20,-20,20,20,'#ff6a55','#c4231a');c.fill();c.lineWidth=1.4;c.strokeStyle='#75120d';c.stroke();oval(c,0,0,21);c.strokeStyle='#ffffff90';c.stroke();txt(c,'汽水',0,1,'700 15px '+KAI,'#fff')},
 chop(c){poly(c,[[-134,-5.5],[134,-3],[134,3],[-134,5.5]]);c.fillStyle=lin(c,0,-5,0,5,'#f3d79c','#c79a55');c.fill();c.lineWidth=1;c.strokeStyle='#8a6230';c.stroke();c.fillStyle='#c4231a';c.fillRect(-128,-5,16,10)},
 milk(c){block(c,112,72,3,lin(c,0,-36,0,36,'#ffd6e2','#f49ab6'),'#b9547a',2);c.fillStyle='#fff';c.beginPath();c.moveTo(-56,8);c.quadraticCurveTo(-20,-12,10,10);c.quadraticCurveTo(34,26,56,2);c.lineTo(56,36);c.lineTo(-56,36);c.fill();txt(c,'草莓牛奶',0,-14,'700 18px '+KAI,'#a82450');oval(c,-34,22,8,9);c.fillStyle='#e23b52';c.fill();rr(c,42,-36,14,72,2);c.fillStyle='#ffffff70';c.fill()}};
const mapIndex=id=>MAPS.findIndex(m=>m.id===id);
const fricTag=f=>f<.75?'極滑':f<.92?'偏滑':f<=1.05?'標準':f<1.4?'偏澀':'極澀';
/* 電腦出力：澀的桌面多拉一點，滑的桌面收一點 */
const aiPow=w=>clamp(w*(MAP.big?1:Math.sqrt(MAP.friction*WET))/RULE.v,.2,1); // 大地圖距離遠，不打折

/* 畫面：掛在邊邊時往外傾斜、輕輕搖晃 */
let edT=0;const qTilt=new THREE.Quaternion();
function edgeFx(dt){edT-=dt;for(const b of G.b){
 const q=b.dead?0:hang(b);if(q){b.hx=HX;b.hy=HY}b.hv=(b.hv||0)+(q-(b.hv||0))*Math.min(1,dt*9);const v=Math.hypot(b.vx,b.vy);
 if(q>.06&&v>70&&G.phase==='move'&&edT<=0){edT=.045;const e=(.5-q)*(Math.abs(b.hx*Math.cos(b.a)+b.hy*Math.sin(b.a))*b.hw+Math.abs(b.hy*Math.cos(b.a)-b.hx*Math.sin(b.a))*b.hh)*2;spray(b.x+b.hx*e,b.y+b.hy*e,4,['#e0b070','#a8703c','#fff0cc'],190,{w:40,h:40,up:210,r0:3,r1:8});snd.burst(700+R()*500,2.4,.06,.22)}
 if(!b.dead&&v===0&&b.w===0)b.hung=q>.1?1:0;
 if(q>.14&&v===0&&b.w===0&&!b.dead){if(!b.safe&&G.phase!=='intro'){b.safe=1;snd.creak();pops.push({x:b.x,y:b.y,t:0,n:0,w:-1,s:'好險！',c:'#ffdf1f'})}}else if(q<.08)b.safe=0}}
/* 以桌緣為支點往外傾，盒子不會穿進桌面 */
function edgeTilt(o,b){
 const q=b.hv||0;if(q<.02||!b.hx&&!b.hy)return;
 const slow=!calm&&cliff.t>0&&cliff.b===b,c=Math.cos(b.a),s=Math.sin(b.a),ex=Math.abs(b.hx*c+b.hy*s)*b.hw+Math.abs(b.hy*c-b.hx*s)*b.hh;
 const sway=calm?0:slow?.075*Math.sin(clock*15):.05*Math.min(1,q/.5)*Math.sin(clock*3.4),th=.36*Math.min(1,q/.5)+sway+(b.tip?Math.min(.8,b.air*2.2):0);
 qTilt.setFromAxisAngle(V3(b.hy,0,-b.hx),th);o.quaternion.premultiply(qTilt);if(slow)o.rotateY(.055*Math.sin(clock*11));
 o.position.y+=Math.sin(th)*(.5-q)*ex*2}

/* ───────── 懸崖慢動作：差一點掉下去的那一刻 ───────── */
const cliff={t:0,b:null,P:null,L:null,at:-9};
function cliffEnd(){cliff.t=0;$('#stage').classList.remove('cliff')}
function cliffWatch(){
 if(cliff.t>0){if(cliff.b.dead||G.phase!=='move')cliffEnd();return}
 if(G.phase!=='move'||CH.now||KO.now)return;
 for(const b of G.b){if(b.dead)continue;const v=Math.hypot(b.vx,b.vy),slowing=v<(b.pv||0);b.pv=v;if(b.warned||!(slowing||b.tip)||v>CLIFF.speed||hang(b)<CLIFF.hang)continue;
  b.warned=1;cliff.b=b;cliff.t=CLIFF.time;snd.cliff();$('#stage').classList.add('cliff');return}}
/* 鏡頭往桌邊推近，結束時退回原位 */
function cliffCam(){
 if(cliff.t<=0||G.paused)return;const b=cliff.b,p=1-cliff.t/CLIFF.time,u=clamp(p/.28,0,1),o=clamp((1-p)/.2,0,1),k=(calm?.5:.9)*u*u*(3-2*u)*o*o*(3-2*o),A=world(b.x,b.y,14),D=pose.pos.clone().sub(A);D.y*=.62;D.setLength(V.port?520:430);
 const P=pose.pos.clone().lerp(A.clone().add(D),k),L=pose.t.clone().lerp(A,Math.min(1,k*1.1));cam.near=20;cam.updateProjectionMatrix();cam.position.copy(P);cam.lookAt(L);if(!calm)cam.rotateZ(.045*k*Math.sin(clock*4));cam.updateMatrixWorld();V.cam=cam.clone();vKey='';cliff.P=P;cliff.L=L;cliff.at=clock}

/* 慢動作時，靠近盒子的那段桌緣閃黃黑／紅虛線 */
function cliffLine(c){
 if(!(cliff.t>0)||KO.now||CH.now)return;const b=cliff.b;if(!hang(b))return;const nx=HX,ny=HY,L=[];
 for(let s=-96;s<=96;s+=12){const x=b.x-ny*s,y=b.y+nx*s;let k=-90;while(k<110&&!solid(x+nx*k,y+ny*k))k+=6;if(k>=110)continue;while(k<130&&solid(x+nx*k,y+ny*k))k+=2;if(k<130)L.push(toScreen(x+nx*(k-2),y+ny*(k-2),3))}
 if(L.length<3)return;const on=calm||Math.floor((CLIFF.time-cliff.t)/CLIFF.time*8)%2===0,u=clamp(V.s*1.5,.8,2.4);c.save();c.lineCap='butt';c.lineJoin='round';
 const go=()=>{c.beginPath();L.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.stroke()};
 c.globalAlpha=.62;c.strokeStyle='#15091f';c.lineWidth=9*u;go();c.globalAlpha=.85;c.setLineDash([13*u,10*u]);c.strokeStyle=on?'#ffd21f':'#ff2338';c.lineWidth=5.5*u;go();c.restore()} // 【線上】

/* ───────── 紅筆批改：華麗操作的評語，每次加 SP ───────── */
const shotInfo=()=>({wall:0,w:0,hit:0,n:0,big:0,win:0,mate:0,direct:0,hung:0,as:0,combo:0,touch:new Map(),tHit:-1}); // combo 連擊數、touch 每個東西上次碰到的時間、tHit 撞到敵人的時間（重播用）； // 後四個給 2v2：撞過哪些隊友、直接撞過哪些敵人、出手前誰懸空、助攻算過沒
const human=()=>!isBot(G.turn)&&!isFar(G.turn); // 【線上】
const rated=()=>human()||net()||G.mode==='team'&&teamOf(G.turn)===0; // 電腦隊友也會得到評語，但不算進零用錢 // 【線上】
const RING='<svg viewBox="0 0 200 90" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M152 12C92 -4 14 10 8 46c-5 34 74 42 122 36 46-6 70-28 60-50C182 14 128 4 78 12"/></svg>',LINE='<svg class="ln" viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M4 10C62 2 138 4 196 7C140 9 70 13 16 23C80 17 134 17 180 20"/></svg>';
function redPen(text,p){
 const s=toScreen(p.x,p.y,46),e=document.createElement('div'),b=document.createElement('b'),m=document.createElement('small'),ring=STYLE.bank.includes(text);e.className='mark'+(ring?' ring':'');b.textContent=text;m.textContent=`+${STYLE.sp} SP`;e.append(b,m);e.insertAdjacentHTML('beforeend',ring?RING:LINE);
 $('#stage').append(e);const w=Math.min(e.offsetWidth/2+14,V.w/2);e.style.left=clamp(s.x,w,V.w-w)+'px';e.style.top=clamp(s.y-104,V.port?165:150,V.h-130)+[0,-72,72][G.st.n%3]+'px'; // 不超出畫面，也避開傷害數字
 setTimeout(()=>e.remove(),1500);
 G.st.n++;if(human())G.marks++;snd.redpen(ring?4:3);addSP(G.turn,STYLE.sp);skillHud()}
/* 撞到對手的那一刻：反彈、甩尾、重擊各判斷一次 */
function judge(J,p,n,d){
 const t=G.st;if(!t||G.cast||J<70||!rated())return;const A=G.b[G.turn];
 if(!t.hit){t.hit=1;if(t.wall)redPen(pick(STYLE.bank),p);
  if(Math.abs(t.w)>=STYLE.spin&&Math.abs(t.w)*Math.hypot(p.x-A.x,p.y-A.y)>STYLE.sweep)redPen(STYLE.whip,p)}
 if(d>STYLE.dmg&&!t.big){t.big=1;redPen(STYLE.heavy,p)}}
function winStamp(){const e=document.createElement('div');e.className='stamp';e.setAttribute('role','status');e.append(...[...STYLE.win].map(c=>{const i=document.createElement('i');i.textContent=c;return i}));$('#stage').append(e);setTimeout(()=>{snd.stamp();shake=Math.max(shake,16)},calm?0:170);setTimeout(()=>e.remove(),2300);addSP(G.turn,STYLE.sp);skillHud()}
/* 2v2：出手前記下懸空的隊友；全部停下後，被我方撞過而且回到安全區就是「神救援」 */
const matesOf=b=>G.b.filter(o=>o!==b&&allies(o,b)&&!o.dead);
function rescueMark(b){for(const o of matesOf(b))if(hang(o)>STYLE.hang)G.st.hung|=1<<o.who}
function rescueCheck(){const t=G.st;if(!t||!t.hung||G.cast||!rated())return;for(const o of matesOf(G.b[G.turn]))if(t.hung&t.mate&1<<o.who&&hang(o)<STYLE.safe)redPen(STYLE.rescue,o);t.hung=0}
const clearMarks=()=>document.querySelectorAll('.mark,.stamp').forEach(e=>e.remove());

/* ───────── 地形提示與掉落的文具 ───────── */
let znT=0;const drops=[];
const zoneGlow=b=>!b.dead&&!!b.zn&&b.zn.fx!=='mat'&&G.phase==='move'&&Math.hypot(b.vx,b.vy)>40;
function propFx(dt){znT-=dt;
 for(const o of STATICS)if(OB[o.kind].roll&&o.g){const s=o.rs||(o.rs={x:o.x,y:o.y,r:0}),n=-(o.x-s.x)*Math.sin(o.a)+(o.y-s.y)*Math.cos(o.a);s.r+=n/8;s.x=o.x;s.y=o.y;o.g.userData.pv.rotation.x=s.r} // 筆身轉的角度跟著滾的距離
 for(const b of G.b)if(zoneGlow(b)&&znT<=0){znT=.04;if(b.zn.fx==='groove'||b.zn.fx==='slow')spray(b.x,b.y,3,['#5a2f10','#e0b070','#a8703c'],130,{w:b.hw*1.6,h:b.hh*1.8,up:150,r0:3,r1:8,l:.5});else spray(b.x,b.y,3,['#ffffff','#a8f0ff','#5fe0ff'],110,{w:b.hw*2,h:b.hh*2.2,up:170,r0:2.5,r1:6,l:.5,fire:1})}
 for(const f of lifts){f.t+=dt;f.g.visible=f.t<.9;f.g.position.set(f.x,900*f.t*f.t,f.y);f.g.rotation.z=f.t*.5}if(lifts.length&&lifts[0].t>1)lifts.shift();
 for(const d of drops){if(d.t>1.6)continue;d.t+=dt;d.vz-=1500*dt;d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;d.g.position.set(d.x,d.z,d.y);d.g.rotation.x+=dt*2.4;d.g.rotation.z+=dt*1.7;if(d.t>1.6)d.g.visible=false}}
const ZTXT={groove:['卡！','#ffb35c'],slip:['滑～','#8ff0ff'],slow:['澀！','#ffd08a'],spin:['轉～','#b8ff8f']};
const zoneHit=(b,z)=>{if(z.fx==='mat')return;if(z.fx==='groove'||z.fx==='slow'){snd.thud(.5);snd.burst(500,1.2,.09,.5);ringFx(b,95);spray(b.x,b.y,12,['#5a2f10','#e0b070','#fff0cc'],210,{w:60,h:60,up:230,r0:3,r1:9});shake=Math.max(shake,4)}
 else{snd.burst(5200,4,.16,.35);snd.tone(1900,2900,.14,.09);ringFx(b,120);spray(b.x,b.y,12,['#ffffff','#a8f0ff','#5fe0ff'],220,{w:60,h:60,up:240,r0:3,r1:7,fire:1})}
 pops.push({x:b.x,y:b.y,t:0,n:0,w:-1,s:ZTXT[z.fx][0],c:ZTXT[z.fx][1]})};
const propDrop=o=>{if(!o.g)return;snd.burst(2400,.8,.3,.3,0,'bandpass',.05);drops.push({g:o.g,x:o.x,y:o.y,z:0,vx:o.vx*.6,vy:o.vy*.6,vz:60,t:0})};

/* ───────── 繪圖工具與筆芯盒外觀 ───────── */
const rr=(c,x,y,w,h,r)=>{c.beginPath();if(c.roundRect)c.roundRect(x,y,w,h,r);else{r=Math.min(typeof r==='number'?r:r[0],w/2,h/2);c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}};
const lin=(c,x0,y0,x1,y1,...s)=>{const g=c.createLinearGradient(x0,y0,x1,y1);s.forEach((v,i)=>g.addColorStop(i/(s.length-1),v));return g};
function seeded(n){return()=>{n=(n*1664525+1013904223)>>>0;return n/4294967296}}
const KAI='"PLB Desk","PLB Kai","DFKai-SB","BiauKai","Kaiti TC","標楷體",serif', SANS='"PingFang TC","Microsoft JhengHei","Noto Sans TC","Noto Sans CJK TC",sans-serif';
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(a,b,t)=>{const A=hex(a),B=hex(b);return'#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('')};
const lite=(h,t)=>mix(h,'#ffffff',t), dark=(h,t)=>mix(h,'#000000',t);
/* 外形路徑（以盒子幾何中心為原點） */
function outline(c,K,g=0){const w=K.w/2+g,h=K.h/2+g;if(K.s==='pen'){c.beginPath();c.moveTo(-w,-h);c.lineTo(w-44,-h);c.lineTo(w,-3-g*.4);c.lineTo(w,3+g*.4);c.lineTo(w-44,h);c.lineTo(-w,h);c.closePath()}else rr(c,-w,-h,w*2,h*2,K.s==='cap'?h*.86:6+Math.max(g,0))}
function leadRows(c,x0,x1,y0,y1,n,ld,sd,lw=1.7){const q=seeded(sd);for(let i=0;i<n;i++){const y=y0+(y1-y0)*(i+.5)/n+(q()-.5)*1.1,j=q()*7;c.lineWidth=lw;c.strokeStyle=Array.isArray(ld)?ld[i*ld.length/n|0]:ld;c.beginPath();c.moveTo(x0+j,y);c.lineTo(x1-q()*6,y+(q()-.5)*1.2);c.stroke();c.lineWidth=.5;c.strokeStyle='#d4dae480';c.beginPath();c.moveTo(x0+j,y-lw*.3);c.lineTo(x1-6,y-lw*.3);c.stroke()}}
/* 透明塑膠盒本體 */
function shell(c,x,y,w,h,col,cap,o){
 const cw=o.cw||w*.27,ld=o.ld||'#1e2026';
 rr(c,x,y,w,h,6);c.fillStyle=lin(c,0,y,0,y+h,lite(col,.55)+(o.a||'d0'),col+(o.b||'8c'),dark(col,.3)+(o.a||'b8'));c.fill();
 rr(c,x+6,y+5,w-cw-8,h-10,3);c.fillStyle='#ffffff4a';c.fill();c.lineWidth=1;c.strokeStyle=dark(col,.35)+'80';c.stroke();
 if(!o.open)leadRows(c,x+9,x+w-cw-5,y+7,y+h-7,o.n||Math.round(h/3.4),ld,o.sd||7);
 if(!o.open&&!o.nocap){rr(c,x+w-cw,y,cw,h,6);const ca=o.ca||'';c.fillStyle=lin(c,0,y,0,y+h,lite(cap,.45)+ca,cap+ca,dark(cap,.3)+ca);c.fill();
  for(let i=0;i<4;i++){c.fillStyle=dark(cap,.35)+'90';c.fillRect(x+w-cw+7+i*5,y+8,2,h-16);c.fillStyle='#ffffff60';c.fillRect(x+w-cw+9+i*5,y+8,1,h-16)}}
}
function tag(c,x,y,w,h,t,o={}){rr(c,x,y,w,h,2);c.fillStyle=o.bg||'#fffef8';c.fill();if(o.line){c.strokeStyle=o.line;c.lineWidth=1;c.stroke()}const tw=w*.5;
 c.fillStyle=o.top||'#1c1d21';c.fillRect(x+w-tw,y,tw,h*.5);txt(c,'0.5',x+w-tw/2,y+h*.27,`800 ${h*.36}px Arial`,o.tc||'#fff');txt(c,t,x+(w-tw)/2+1,y+h*.52,`900 ${h*.5}px Arial`,o.ink||'#1d1a17');txt(c,'筆芯',x+w-tw/2,y+h*.76,`700 ${h*.25}px ${SANS}`,o.ink||'#1d1a17')}
const PAINT={
 clear(c,K,B,o){const x=-K.w/2,y=-K.h/2;shell(c,x,y,K.w,K.h,B.body,B.cap,o);if(K.lab===0){txt(c,'0.5',-6,-7,'italic 900 17px Arial',B.cap);txt(c,'2B',-8,10,'italic 900 19px Arial',B.cap)}else{const w=K.w<100?34:46;tag(c,K.w<100?-18:-20,y+6,w,K.h-12,K.t)}},
 frost(c,K,B,o){shell(c,-K.w/2,-K.h/2,K.w,K.h,B.body,B.cap,{...o,a:'ea',b:'d0',ld:'#8b9198'});rr(c,-K.w/2+3,-K.h/2+3,K.w-40,K.h-6,4);c.fillStyle='#ffffff66';c.fill()},
 budget(c,K,B,o){const x=-K.w/2,y=-K.h/2;shell(c,x,y,K.w-10,K.h,B.body,B.cap,{...o,nocap:1,cw:36});rr(c,-34,y+7,46,K.h-14,8);c.strokeStyle='#c8302a';c.lineWidth=2;c.stroke();txt(c,'福利社',-11,-4,'700 12px '+KAI,'#c8302a');txt(c,'10 元',-11,8,'700 9px '+SANS,'#c8302a');if(!o.open){c.save();c.translate(K.w/2-15,0);c.rotate(.07);rr(c,-15,y+1,30,K.h-2,5);c.fillStyle=lin(c,0,y,0,-y,lite(B.cap,.4),B.cap,dark(B.cap,.35));c.fill();c.strokeStyle=dark(B.cap,.5);c.lineWidth=1.2;c.stroke();c.restore()}},
 double(c,K,B,o){for(const s of[-1,1]){const y=s<0?-K.h/2:1;shell(c,-K.w/2,y,K.w,K.h/2-1,B.body,B.cap,{...o,n:9,sd:s+9});tag(c,2,y+5,38,K.h/2-11,K.t)}rr(c,-26,-K.h/2-1,26,K.h+2,2);c.fillStyle='#eef4f6b8';c.fill();c.fillStyle='#ffffff80';c.fillRect(-22,-K.h/2,4,K.h);txt(c,'段考必勝',-13,0,'700 9px '+KAI,'#b0302a')},
 stream(c,K,B,o){outline(c,K);c.fillStyle=lin(c,0,-24,0,24,lite(B.body,.5)+'e0',B.body+'b0',dark(B.body,.3)+'d0');c.fill();rr(c,-56,-13,84,26,13);c.fillStyle='#ffffff50';c.fill();if(!o.open){leadRows(c,-48,26,-11,11,8,'#1e2026',4);rr(c,22,-24,47,48,[8,22,22,8]);c.fillStyle=lin(c,0,-24,0,24,'#ffffff',B.cap,dark(B.cap,.18));c.fill();c.strokeStyle='#9aa3a9';c.lineWidth=1;c.stroke();rr(c,30,-9,22,18,9);c.fillStyle='#00000012';c.fill();c.stroke()}txt(c,'STREAM',-14,0,'italic 800 10px Arial','#ffffffd0')},
 pen(c,K,B,o){outline(c,K);c.fillStyle=lin(c,0,-14,0,14,lite(B.body,.6)+'e8',B.body+'c0',dark(B.body,.35)+'e0');c.fill();if(!o.open)leadRows(c,-44,34,-9,9,7,K.ld,2,1.1);poly(c,[[K.w/2-44,-K.h/2],[K.w/2,-3],[K.w/2,3],[K.w/2-44,K.h/2]]);c.fillStyle=lin(c,0,-14,0,14,'#eef4f8',lite(B.body,.3),dark(B.body,.4));c.fill();if(!o.open){rr(c,-K.w/2,-K.h/2,34,K.h,4);c.fillStyle=lin(c,0,-14,0,14,lite(B.cap,.4),B.cap,dark(B.cap,.4));c.fill()}rr(c,-22,-9,46,18,2);c.fillStyle='#fffef8';c.fill();txt(c,'0.3mm',1,1,'900 13px Arial','#1f3f78')},
 skate(c,K,B,o){oval(c,-20,14,48,15);c.fillStyle=lin(c,0,0,0,30,'#ffffff','#c2ccd2');c.fill();c.strokeStyle='#7f8a91';c.lineWidth=1.4;c.stroke();for(const x of[-52,10]){oval(c,x,16,10);c.fillStyle='#eef3f5';c.fill();c.stroke();oval(c,x,16,4);c.fillStyle='#7cc0e8';c.fill()}shell(c,-K.w/2,-K.h/2,K.w,42,B.body,B.cap,{...o,n:11});tag(c,-14,-K.h/2+6,44,30,K.t)},
 metal(c,K,B){const x=-K.w/2,y=-K.h/2,b=B.body;outline(c,K);c.fillStyle=lin(c,x,y,-x,-y,lite(b,.75),b,lite(b,.5),dark(b,.2),lite(b,.2));c.fill();c.save();c.clip();const q=seeded(5);for(let i=0;i<110;i++){c.strokeStyle=q()<.5?'#ffffff48':'#0000001a';c.lineWidth=.6;const yy=y+q()*K.h,xx=x+q()*K.w;line(c,[xx,yy],[xx+20+q()*60,yy])}c.restore()},
 steel(c,K,B,o){PAINT.metal(c,K,B);const x=-K.w/2,y=-K.h/2;rr(c,x+5,y+5,K.w-10,K.h-10,3);c.strokeStyle='#ffffffa0';c.lineWidth=1;c.stroke();if(!o.open){c.strokeStyle=dark(B.body,.5);c.lineWidth=1.6;line(c,[30,y+1],[30,-y-1]);rr(c,31,y+1,-x-32,K.h-2,4);c.fillStyle=B.cap+'60';c.fill()}else{rr(c,20,y+8,40,K.h-16,3);c.fillStyle='#2f343a';c.fill()}txt(c,'2B 0.5',-20,1,'800 17px Arial',dark(B.body,.45)+'c0');for(const[a,b]of[[x+8,y+8],[x+8,-y-8],[-x-8,y+8],[-x-8,-y-8]]){oval(c,a,b,3);c.fillStyle=dark(B.body,.5);c.fill();oval(c,a-.6,b-.6,1.7);c.fillStyle='#fff';c.fill()}},
 tube(c,K,B,o){const r=K.h/2;outline(c,K);c.fillStyle=lin(c,0,-r,0,r,dark(B.body,.35),lite(B.body,.55),B.body,dark(B.body,.6));c.fill();rr(c,-56,-12,60,24,6);c.fillStyle='#0b0d1070';c.fill();if(!o.open){leadRows(c,-52,2,-10,10,4,'#07080a',3,4.2);rr(c,34,-r-.5,37,r*2+1,[4,14,14,4]);c.fillStyle=lin(c,0,-r,0,r,dark(B.cap,.3),lite(B.cap,.5),B.cap,dark(B.cap,.5));c.fill();c.strokeStyle=dark(B.cap,.45);c.lineWidth=1;for(let i=0;i<9;i++)line(c,[38+i*3.2,-r+3],[38+i*3.2,r-3])}rr(c,6,-r,25,r*2,1);c.fillStyle=B.cap;c.fill();c.save();c.translate(18.5,0);c.rotate(-Math.PI/2);txt(c,'2.0',0,1,'900 14px Arial','#1b1b1e');c.restore()},
 twist(c,K,B,o){outline(c,K);c.fillStyle=lin(c,0,-25,0,25,lite(B.body,.42),B.body,dark(B.body,.6));c.fill();rr(c,-60,-17,70,34,4);c.strokeStyle='#ffffff30';c.lineWidth=1.2;c.stroke();txt(c,'極硬 2B',-25,-3,'700 16px '+KAI,'#e9c25c');txt(c,'HEAVY DUTY',-25,11,'700 7px Arial','#e9c25cc0');rr(c,20,-25,9,50,1);c.fillStyle=lin(c,0,-25,0,25,'#fff0b8','#d8a634','#8a6110');c.fill();if(!o.open){rr(c,30,-25,40,50,5);c.fillStyle=lin(c,0,-25,0,25,lite(B.cap,.4),B.cap,'#000');c.fill();c.strokeStyle='#ffffff30';for(let i=0;i<8;i++)line(c,[35+i*4.2,-20],[35+i*4.2,20])}},
 armor(c,K,B,o){shell(c,-K.w/2,-K.h/2,K.w,42,B.body,B.cap,{...o,n:11});tag(c,-16,-K.h/2+6,42,29,K.t);c.save();c.translate(-8,19);block(c,92,29,5,lin(c,0,-15,0,15,'#fff','#e6e1d4'),'#a9a28f',1);rr(c,-20,-15,66,30,3);c.fillStyle=lin(c,0,-15,0,15,'#3f7fdc','#184594');c.fill();txt(c,'橡皮擦',13,1,'700 13px '+KAI,'#fff');c.restore();for(const x of[-38,22]){c.strokeStyle='#7a4a16';c.lineWidth=4.4;line(c,[x,-K.h/2],[x+4,K.h/2]);c.strokeStyle='#d59a4a';c.lineWidth=2.6;line(c,[x,-K.h/2],[x+4,K.h/2])}},
 bulk(c,K,B,o){shell(c,-K.w/2,-K.h/2,K.w,K.h,B.body,B.cap,{...o,n:20,cw:34,ca:'a0'});c.strokeStyle=dark(B.body,.4)+'80';c.lineWidth=1.4;line(c,[-K.w/2+6,0],[32,0]);rr(c,-34,-19,62,38,3);c.fillStyle='#fffef8e8';c.fill();txt(c,'100',-3,-4,'italic 900 24px Arial','#274a78');txt(c,'支入超值包',-3,13,'700 8px '+SANS,'#274a78')},
 rainbow(c,K,B,o){shell(c,-K.w/2,-K.h/2,K.w,K.h,B.body,B.cap,{...o,ld:K.ld,n:12,ca:'b0'});rr(c,-20,-K.h/2+8,40,K.h-16,3);c.fillStyle='#ffffffd8';c.fill();txt(c,'彩虹',0,-5,'700 15px '+KAI,'#8a4fd0');txt(c,'12 色',0,9,'700 9px '+SANS,'#e23b3b')},
 worn(c,K,B,o){shell(c,-K.w/2,-K.h/2,K.w,K.h,B.body,B.cap,{...o,sd:21});tag(c,-14,-K.h/2+8,42,K.h-16,'2B',{bg:'#e9e2cc'});for(const[x,a]of[[-34,.5],[-30,-.42],[34,.1]]){c.save();c.translate(x,0);c.rotate(a);rr(c,-9,-34,18,68,1);c.save();c.globalCompositeOperation='source-atop';c.fillStyle='#d8bd86c4';c.fill();c.strokeStyle='#8d744470';c.lineWidth=1;c.stroke();c.restore();c.restore()}c.strokeStyle='#40505cb0';c.lineWidth=1;line(c,[-60,-16],[-48,-6],[-52,4]);line(c,[56,20],[48,10],[52,2])},
 fan(c,K,B,o){outline(c,K);c.fillStyle=lin(c,0,-25,0,25,lite(B.body,.5),B.body,dark(B.body,.12));c.fill();c.strokeStyle=dark(B.body,.3);c.lineWidth=1.2;if(!o.open)line(c,[44,-24],[44,24]);rr(c,-30,-17,60,30,3);c.fillStyle='#fff';c.fill();c.strokeStyle='#4aa0d8';c.stroke();txt(c,'三年二班',0,-9,'700 9px '+KAI,'#2a5f8a');txt(c,B.name||'王小明',0,4,'700 14px '+KAI,'#1c1c20');for(const[x,y,k]of[[-48,-6,'#ffcf5a'],[54,8,'#ff9ab0']]){oval(c,x,y,10);c.fillStyle=k;c.fill();c.strokeStyle='#5a4326';c.lineWidth=1.2;c.stroke();oval(c,x-3.5,y-1,1.4);c.fillStyle='#3a2a14';c.fill();oval(c,x+3.5,y-1,1.4);c.fill();c.beginPath();c.arc(x,y+1,4,.4,2.7);c.stroke()}for(const[x,y,k]of[[-54,14,'#7cc0e8'],[-38,16,'#ff7ac0'],[52,-14,'#8fd06a'],[38,17,'#f2b63a']]){star(c,x,y,5);c.fillStyle=k;c.fill()}},
 rust(c,K,B,o){PAINT.metal(c,K,B);const q=seeded(77);c.save();outline(c,K);c.clip();for(let i=0;i<46;i++){const e=q()<.65,x=e?(q()<.5?-1:1)*(K.w/2-q()*14):(q()-.5)*K.w,y=e?(q()-.5)*K.h:(q()<.5?-1:1)*(K.h/2-q()*9);oval(c,x,y,2+q()*8,2+q()*5,q()*3);c.fillStyle=['#8c4a22b0','#a85c2690','#5f2f14a0'][q()*3|0];c.fill()}c.restore();rr(c,-K.w/2+7,-K.h/2+7,K.w-14,K.h-14,6);c.strokeStyle='#e8d9b080';c.lineWidth=1.4;c.stroke();c.save();c.rotate(-.06);txt(c,'鉛筆芯',0,-6,'700 25px '+KAI,'#c23a26');txt(c,'民國六十年 特級',0,15,'700 9px '+KAI,'#f0e2bd');c.restore();if(o.open){rr(c,24,-20,34,40,4);c.fillStyle='#1c1512';c.fill()}},
 gold(c,K,B,o){PAINT.metal(c,K,B);if(!o.open){c.strokeStyle=dark(B.body,.45);c.lineWidth=1.5;line(c,[36,-22],[36,22]);line(c,[42,-13],[42,13]);line(c,[47,-13],[47,13])}rr(c,-56,-16,84,32,3);c.strokeStyle=dark(B.body,.4);c.lineWidth=1.2;c.stroke();txt(c,'2B',-34,1,'900 21px Georgia,serif',dark(B.body,.55));txt(c,'0.5',4,-5,'800 13px Arial',dark(B.body,.55));txt(c,'限量黃金',4,8,'700 9px '+KAI,dark(B.body,.5))}};
/* 貼紙 */
function star(c,x,y,r){c.beginPath();for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,q=i%2?r*.45:r;c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}c.closePath()}
/* 【收藏庫】F1 填色＋描邊、F0 只填色、burst9 漫畫爆炸框 */
const F1=(c,k)=>{c.fillStyle=k;c.fill();c.stroke()},F0=(c,k)=>{c.fillStyle=k;c.fill()},burst9=(c,R0,r0)=>{c.beginPath();for(let i=0;i<20;i++){const a=i*Math.PI/10-.1,q=i%2?r0:R0*(i%4?.92:1.04);c.lineTo(Math.cos(a)*q,Math.sin(a)*q*.92)}c.closePath()};
const STICK=[null,
 c=>{star(c,0,0,12);c.fillStyle='#ffd53d';c.fill();c.stroke()},
 c=>{poly(c,[[3,-13],[-8,2],[-1,2],[-4,13],[8,-3],[1,-3]]);c.fillStyle='#ffe23d';c.fill();c.stroke()},
 c=>{c.beginPath();c.moveTo(0,11);c.bezierCurveTo(-18,-2,-9,-15,0,-5);c.bezierCurveTo(9,-15,18,-2,0,11);c.fillStyle='#ff4a68';c.fill();c.stroke()},
 c=>{c.beginPath();c.moveTo(0,-13);c.bezierCurveTo(4,-5,11,-2,9,6);c.bezierCurveTo(7,13,-7,13,-9,6);c.bezierCurveTo(-10,1,-5,-1,-5,-6);c.bezierCurveTo(-2,-4,-1,-8,0,-13);c.fillStyle='#ff6a1f';c.fill();c.stroke();oval(c,0,6,3.6,4.6);c.fillStyle='#ffe04a';c.fill()},
 c=>{poly(c,[[-11,-12],[-5,-7],[5,-7],[11,-12],[11,3],[6,10],[-6,10],[-11,3]]);c.fillStyle='#3a3d44';c.fill();c.stroke();for(const x of[-4.5,4.5]){oval(c,x,-1,2.3,2.8);c.fillStyle='#ffe04a';c.fill()}c.strokeStyle='#fff';line(c,[-2,5],[0,6.5],[2,5])},
 c=>{oval(c,0,0,12);c.fillStyle='#fff';c.fill();c.strokeStyle='#d8322c';c.lineWidth=2;c.stroke();txt(c,'100',0,1,'italic 900 11px Arial','#d8322c')},
 c=>{oval(c,0,0,12);c.fillStyle='#ffd53d';c.fill();c.stroke();c.lineWidth=2;line(c,[-7,-5],[-2,-2]);line(c,[7,-5],[2,-2]);c.beginPath();c.arc(0,8,5,3.6,5.8);c.stroke()},
 /* 以下是福利社拉霸機的限定貼紙 */
 c=>{poly(c,[[-12,9],[-13,-7],[-5,1],[0,-12],[5,1],[13,-7],[12,9]]);c.fillStyle='#ffd02e';c.fill();c.stroke();c.fillStyle='#ff3d7a';oval(c,0,4,2.4,2.4);c.fill();for(const x of[-7,7]){c.fillStyle='#35c8ff';oval(c,x,5,1.8,1.8);c.fill()}},
 c=>{line(c,[3,-14],[1,-5]);poly(c,[[-9,-6],[9,-6],[6,12],[-6,12]]);c.fillStyle='#d9a26a';c.fill();c.stroke();poly(c,[[-10,-9],[10,-9],[9,-5],[-9,-5]]);c.fillStyle='#fff';c.fill();c.stroke();c.fillStyle='#3a1c10';for(const[x,y]of[[-3,9],[1,8],[4,9.4],[-1,5],[3,5]]){oval(c,x,y,1.6,1.6);c.fill()}},
 c=>{poly(c,[[-13,-1],[13,-11],[3,11],[-1,3]]);c.fillStyle='#f6fbff';c.fill();c.stroke();poly(c,[[13,-11],[-1,3],[-3,11]]);c.fillStyle='#a9cfe8';c.fill();c.stroke();line(c,[-13,-1],[-1,3])},
 c=>{c.save();c.lineWidth+=1.4;line(c,[0,3],[0,14]);c.restore();oval(c,0,-3,9.6,9.6);c.fillStyle='#ff5f9a';c.fill();c.stroke();c.save();c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();for(let i=0;i<34;i++){const a=i*.36,q=i*.21;c.lineTo(Math.cos(a)*q,-3+Math.sin(a)*q)}c.stroke();c.restore()},
 c=>{c.fillStyle='#ff9db8';oval(c,0,5,7.6,6);c.fill();c.stroke();for(const[x,y]of[[-9,-2],[-3.6,-8],[3.6,-8],[9,-2]]){oval(c,x,y,2.9,3.7);c.fill();c.stroke()}},
 c=>{c.beginPath();c.moveTo(-10,11);c.lineTo(-10,-2);c.bezierCurveTo(-10,-16,10,-16,10,-2);c.lineTo(10,11);c.lineTo(5,7);c.lineTo(0,12);c.lineTo(-5,7);c.closePath();c.fillStyle='#fdfbff';c.fill();c.stroke();c.fillStyle='#1c1c20';for(const x of[-3.6,3.6]){oval(c,x,-3,1.7,2.5);c.fill()}oval(c,0,3,2,1.5);c.fill()},
 /* ═════════【收藏庫】開始：新的 37 款，順序和 data.js 的 STICKERS 一樣 ═════════ */
 /* 短鉛筆 */c=>{c.save();c.rotate(.75);poly(c,[[-4.5,-9],[4.5,-9],[4.5,6],[0,14],[-4.5,6]]);F1(c,'#ffd21a');poly(c,[[-4.5,6],[4.5,6],[0,14]]);F1(c,'#ffe0b0');poly(c,[[-1.6,11],[1.6,11],[0,14]]);F0(c,'#1c1c20');rr(c,-4.5,-13,9,4.6,1.5);F1(c,'#ff7a9c');line(c,[0,-8.500],[0,5.500]);c.restore()},
 /* 橡皮擦 */c=>{c.save();c.rotate(-.35);rr(c,-12,-7,24,14,3);F1(c,'#fff');rr(c,-3,-7,15,14,2);F1(c,'#2465d8');c.fillStyle='#19d3f0';c.fillRect(-1,-1.500,11,3);c.restore()},
 /* 三角板 */c=>{poly(c,[[-12,11],[12,11],[-12,-12]]);F1(c,'#7fe6f5');poly(c,[[-7,6.500],[1,6.500],[-7,-1.500]]);F1(c,'#fff');for(const x of[-6,-1,4])line(c,[x,11],[x,8.500])},
 /* 粉筆 */c=>{for(const[y,k,a]of[[-6,'#ff8fb4',-.18],[1,'#ffe45c',.1],[8,'#8fe0ff',-.06]]){c.save();c.translate(0,y);c.rotate(a);rr(c,-12,-3,24,6,3);F1(c,k);line(c,[8,-3],[8,3]);c.restore()}},
 /* 肉包 */c=>{c.beginPath();c.moveTo(-13,7);c.bezierCurveTo(-14,-5,-6,-9,0,-12);c.bezierCurveTo(6,-9,14,-5,13,7);c.bezierCurveTo(8,12,-8,12,-13,7);F1(c,'#fff4dc');for(const x of[-6,0,6])line(c,[0,-11],[x*.8,-4]);c.fillStyle='#ff9ab0';for(const x of[-8,8]){oval(c,x,4,2.2,1.5);F0(c,'#ff9ab0')}for(const x of[-4,4]){oval(c,x,1.500,1.2,1.7);F0(c,'#1c1c20')}c.beginPath();c.arc(0,4,2.500,.3,2.8);c.stroke()},
 /* 保久乳 */c=>{line(c,[3,-12],[7,-15]);rr(c,-8,-9,16,21,1.500);F1(c,'#fff');c.fillStyle='#2f7de0';c.fillRect(-7.300,-1,14.600,7);poly(c,[[-8,-9],[-5,-13],[8,-13],[8,-9]]);F1(c,'#cfe6ff');line(c,[4,-11],[7,-15]);txt(c,'牛奶',0,2.800,'700 6px '+SANS,'#fff')},
 /* 羽毛球 */c=>{c.save();c.rotate(.6);poly(c,[[-9,-12],[-4,-10],[0,-13],[4,-10],[9,-12],[4,5],[-4,5]]);F1(c,'#fff');line(c,[-5,-9],[-2,5]);line(c,[5,-9],[2,5]);line(c,[-6.500,-3],[6.500,-3]);c.beginPath();c.arc(0,6,5,-.1,3.24);c.closePath();F1(c,'#e8242f');c.restore()},
 /* 彈珠 */c=>{oval(c,0,0,12,12);F1(c,'#8fe6ff');c.beginPath();c.moveTo(-7,-7);c.bezierCurveTo(8,-6,-6,6,8,7);c.bezierCurveTo(-2,11,4,-2,-7,-7);F1(c,'#ff4a97');c.beginPath();c.moveTo(2,-9);c.bezierCurveTo(10,-4,2,1,9,4);c.stroke();oval(c,-5,-6.500,2.400,1.500,-.7);F0(c,'#fff')},
 /* 陀螺 */c=>{c.save();c.rotate(.22);rr(c,-1.800,-14,3.600,7,1);F1(c,'#d9a26a');poly(c,[[-12,-5],[12,-5],[9,2],[0,13],[-9,2]]);F1(c,'#e8242f');poly(c,[[-11,-1.500],[11,-1.500],[9,2],[-9,2]]);F1(c,'#ffdf1f');oval(c,0,-6,12,2.800);F1(c,'#ff6a5a');c.restore()},
 /* 躲避球 */c=>{oval(c,0,0,12,12);F1(c,'#ff9326');c.beginPath();c.moveTo(-12,0);c.bezierCurveTo(-4,-5,4,-5,12,0);c.moveTo(0,-12);c.bezierCurveTo(-5,-4,-5,4,0,12);c.moveTo(-8,-9);c.bezierCurveTo(0,-2,2,4,2,12);c.stroke();oval(c,5,-6.500,2.500,1.600,.6);F0(c,'#ffe0b0')},
 /* 哨子 */c=>{poly(c,[[-13,-8],[5,-8],[5,-2],[-13,-2]]);F1(c,'#ffc21a');oval(c,3,3,9,9);F1(c,'#ffc21a');oval(c,3,3,3.600,3.600);F1(c,'#1c1c20');rr(c,-7,-10,5,4,.5);F1(c,'#1c1c20');line(c,[11,-8],[14,-12]);line(c,[7,-10],[8,-14])},
 /* 下課鐘 */c=>{oval(c,0,10,3,3);F1(c,'#e8242f');c.beginPath();c.moveTo(-11,8);c.bezierCurveTo(-7,4,-9,-11,0,-11);c.bezierCurveTo(9,-11,7,4,11,8);c.closePath();F1(c,'#ffd02e');oval(c,0,-12,2,2);F1(c,'#ffd02e');line(c,[-7,4],[7,4]);for(const s of[-1,1]){c.beginPath();c.arc(s*8,-4,6,s>0?-.8:2.340,s>0?.8:3.940);c.stroke()}},
 /* 雨傘 */c=>{c.beginPath();c.moveTo(0,-2);c.lineTo(0,9);c.arc(3,9,3,Math.PI,.2,true);c.stroke();c.beginPath();c.moveTo(-13,1);c.bezierCurveTo(-12,-15,12,-15,13,1);c.quadraticCurveTo(8.700,-3,4.300,1);c.quadraticCurveTo(0,-3,-4.300,1);c.quadraticCurveTo(-8.700,-3,-13,1);F1(c,'#5a6cf0');c.beginPath();c.moveTo(-4.300,1);c.quadraticCurveTo(-4,-9,0,-11);c.quadraticCurveTo(4,-9,4.300,1);c.quadraticCurveTo(0,-3,-4.300,1);F1(c,'#ffdf1f')},
 /* 藍白拖 */c=>{c.save();c.rotate(.42);c.beginPath();c.moveTo(-6,-9);c.bezierCurveTo(-4,-16,7,-15,7,-7);c.bezierCurveTo(7,-1,4,2,5.500,8);c.bezierCurveTo(5,14,-5,14,-5.500,8);c.bezierCurveTo(-4,2,-8,-3,-6,-9);F1(c,'#fff');poly(c,[[-8,-4],[0,-11],[8.500,-4],[7,2],[0,-4],[-6,2]]);F1(c,'#2465d8');c.restore()},
 /* 蝸牛 */c=>{c.beginPath();c.moveTo(-13,11);c.bezierCurveTo(-13,5,-9,8,-9,0);c.bezierCurveTo(-9,-4,-14,-3,-13,1);c.lineTo(-12,7);c.bezierCurveTo(-13,11,-13,11,-13,11);c.lineTo(13,11);c.quadraticCurveTo(10,7,5,7);F1(c,'#c8e06a');line(c,[-12,-2],[-13,-8]);line(c,[-9.500,-2],[-8,-8]);oval(c,2,0,9.500,9.500);F1(c,'#d98a3a');c.beginPath();for(let i=0;i<26;i++){const a=i*.42,q=i*.31;c.lineTo(2+Math.cos(a)*q,Math.sin(a)*q)}c.stroke()},
 /* 骰子 */c=>{poly(c,[[0,-13],[12,-6],[0,1],[-12,-6]]);F1(c,'#fff');poly(c,[[-12,-6],[0,1],[0,13],[-12,6]]);F1(c,'#eee7da');poly(c,[[12,-6],[0,1],[0,13],[12,6]]);F1(c,'#cfc6d8');oval(c,0,-6,3.200,2);F0(c,'#e8242f');for(const[x,y]of[[-9,-1],[-3,9],[-6,4]]){oval(c,x,y,1.400,1.800);F0(c,'#1c1c20')}for(const[x,y]of[[9,-1],[3,9]]){oval(c,x,y,1.400,1.800);F0(c,'#1c1c20')}},
 /* 西瓜 */c=>{c.save();c.rotate(-.25);c.beginPath();c.arc(0,-6,14,.05,Math.PI-.05);c.closePath();F1(c,'#2f9a4a');c.beginPath();c.arc(0,-6,11,.05,Math.PI-.05);c.closePath();F1(c,'#ff4a5c');for(const[x,y]of[[-5,-2],[0,1],[5,-2],[-2,-4],[2.500,-4]]){oval(c,x,y,.9,1.500);F0(c,'#1c1c20')}c.restore()},
 /* 荷包蛋 */c=>{c.beginPath();c.moveTo(-12,1);c.bezierCurveTo(-14,-9,-5,-8,-2,-11);c.bezierCurveTo(3,-15,8,-9,10,-5);c.bezierCurveTo(16,1,10,5,8,8);c.bezierCurveTo(3,14,-3,9,-6,10);c.bezierCurveTo(-13,10,-11,5,-12,1);F1(c,'#fff');oval(c,0,-1,5.800,5.800);F1(c,'#ffb51a');oval(c,-2,-3,1.700,1.100,-.6);F0(c,'#fff')},
 /* 碰！ */c=>{burst9(c,14.500,9);F1(c,'#e8242f');burst9(c,11.500,7.600);F1(c,'#ffdf1f');txt(c,'碰！',.6,.4,'11px "PLB Tag",'+SANS,'#1c1c20')},
 /* 酷 */c=>{c.beginPath();c.moveTo(-13,-3);c.bezierCurveTo(-13,-14,13,-14,13,-3);c.bezierCurveTo(13,6,4,7,0,7);c.lineTo(-7,13);c.lineTo(-5.500,6);c.bezierCurveTo(-11,4,-13,1,-13,-3);F1(c,'#19d3f0');txt(c,'酷',1,-2,'14px "PLB Tag",'+SANS,'#ff2a75');txt(c,'酷',0,-3,'14px "PLB Tag",'+SANS,'#15091f')},
 /* 噴漆罐 */c=>{c.save();c.rotate(.16);rr(c,-6,-4,12,17,1.500);F1(c,'#ff2a75');c.fillStyle='#19d3f0';c.fillRect(-5.300,2,10.600,5);poly(c,[[-6,-4],[-3.500,-8],[3.500,-8],[6,-4]]);F1(c,'#d8d2de');rr(c,-2.200,-12,4.400,4,.6);F1(c,'#fff');c.restore();for(const[x,y,r,k]of[[-6,-11,1.700,'#ffdf1f'],[-10,-13,1.300,'#ff2a75'],[-10,-8.500,1.500,'#19d3f0'],[-13,-10.500,1,'#ffdf1f']]){oval(c,x,y,r,r);F0(c,k)}},
 /* 耳機 */c=>{c.save();c.lineWidth+=4;c.beginPath();c.arc(0,0,10,Math.PI,0);c.stroke();c.restore();c.save();c.strokeStyle='#5a2bd0';c.lineWidth=2.200;c.beginPath();c.arc(0,0,10,Math.PI,0);c.stroke();c.restore();for(const x of[-10,10]){rr(c,x-3.500,-2,7,12,3);F1(c,x<0?'#19d3f0':'#ff2a75')}},
 /* 手提音響 */c=>{c.beginPath();c.moveTo(-8,-6);c.lineTo(-8,-12);c.lineTo(8,-12);c.lineTo(8,-6);c.stroke();rr(c,-14,-7,28,17,2);F1(c,'#5a2bd0');for(const x of[-7.500,7.500]){oval(c,x,2.500,5,5);F1(c,'#d8d2de');oval(c,x,2.500,2,2);F1(c,'#ff2a75')}rr(c,-4,-5.500,8,3.600,.5);F1(c,'#ffdf1f')},
 /* 球鞋 */c=>{c.beginPath();c.moveTo(-12,-7);c.lineTo(-3,-9);c.lineTo(2,-2);c.bezierCurveTo(8,0,14,1,13,7);c.lineTo(-13,7);c.closePath();F1(c,'#e8242f');rr(c,-14,5,28,5,2);F1(c,'#fff');line(c,[-1,-5],[-4,-3]);line(c,[1.500,-2.500],[-1.500,0]);poly(c,[[-10,3],[-3,-1],[-1,2],[-7,5]]);F1(c,'#fff');line(c,[-12,-7],[-14,-11])},
 /* 公車 */c=>{rr(c,-14,-9,28,17,2.500);F1(c,'#2f9ae0');c.fillStyle='#fff';c.fillRect(-13.300,1,26.600,3);for(const x of[-11,-4.500,2]){rr(c,x,-6,5,5,.6);F1(c,'#d8f8ff')}rr(c,8.500,-6,4,13,.6);F1(c,'#d8f8ff');for(const x of[-7,5]){oval(c,x,9,3,3);F1(c,'#1c1c20');oval(c,x,9,1,1);F0(c,'#fff')}},
 /* 天燈 */c=>{c.beginPath();c.moveTo(-6,8);c.lineTo(-10,-5);c.bezierCurveTo(-10,-15,10,-15,10,-5);c.lineTo(6,8);c.closePath();F1(c,'#ff7a2e');c.beginPath();c.moveTo(-2.500,8);c.lineTo(-4,-12);c.moveTo(2.500,8);c.lineTo(4,-12);c.stroke();rr(c,-6,7,12,3,.6);F1(c,'#d9a26a');txt(c,'福',0,-3,'8px "PLB Tag",'+SANS,'#7a1020');c.beginPath();c.moveTo(0,10);c.quadraticCurveTo(-3,13,0,14.500);c.quadraticCurveTo(3,13,0,10);F1(c,'#ffdf1f')},
 /* 雞排 */c=>{c.beginPath();c.moveTo(-11,3);c.bezierCurveTo(-15,-3,-9,-9,-8,-13);c.bezierCurveTo(-2,-16,2,-11,7,-14);c.bezierCurveTo(13,-10,9,-5,13,-1);c.bezierCurveTo(12,4,9,8,5,9);c.lineTo(-6,9);c.closePath();F1(c,'#e0912e');for(const[x,y]of[[-7,-7],[-2,-10],[4,-9],[8,-3],[1,-4],[-5,-1]]){oval(c,x,y,1.600,1,.6);F0(c,'#a85c16')}poly(c,[[-12,1],[-4,5],[3,1],[10,4],[8,14],[-9,14]]);F1(c,'#fff');line(c,[-7,6],[-6,11.500]);line(c,[5.500,5.500],[5,11.500]);txt(c,'雞',-.5,9.500,'7px "PLB Tag",'+SANS,'#e8242f')},
 /* 錯位眼 */c=>{const e=(x,y,k)=>{c.beginPath();c.moveTo(-13+x,y);c.quadraticCurveTo(x,-13+y,13+x,y);c.quadraticCurveTo(x,13+y,-13+x,y);F0(c,k)};e(-2,-1.500,'#19d3f0');e(2,1.500,'#ff2a75');e(0,0,'#fff');c.stroke();oval(c,0,0,5,5);F1(c,'#5a2bd0');oval(c,0,0,2.200,2.200);F0(c,'#1c1c20');oval(c,-1.800,-1.800,1.300,1.300);F0(c,'#fff');for(const x of[-7,0,7])line(c,[x,-7.500-(x?0:1.500)],[x*1.250,-11-(x?0:2)])},
 /* 肥鴿 */c=>{line(c,[-1,10],[-1,14]);line(c,[4,10],[4,14]);poly(c,[[9,3],[14,-1],[13,6]]);F1(c,'#5d6b7c');c.beginPath();c.moveTo(-9,-3);c.bezierCurveTo(-10,-14,2,-15,3,-6);c.bezierCurveTo(12,-5,13,11,1,11);c.bezierCurveTo(-12,11,-11,3,-9,-3);F1(c,'#a9b6c4');c.beginPath();c.moveTo(-9.500,-1);c.quadraticCurveTo(-3,3,3.500,-3);c.lineTo(3,-6);c.quadraticCurveTo(-3,-1,-9,-4);F1(c,'#3aa890');poly(c,[[-9,-8],[-14,-5.500],[-8.500,-5]]);F1(c,'#ffb51a');oval(c,-4,-8.500,1.900,1.900);F1(c,'#ff7a2e')},
 /* 飛碟 */c=>{poly(c,[[-5,4],[5,4],[10,14],[-10,14]]);F0(c,'#ffef9a');c.beginPath();c.arc(0,-3,6.500,Math.PI,0);c.closePath();F1(c,'#bff4ff');oval(c,0,-8,0,0);oval(c,0,0,14,5);F1(c,'#8a78c8');for(const[x,k]of[[-8,'#ffdf1f'],[0,'#ff2a75'],[8,'#19d3f0']]){oval(c,x,1,1.700,1.300);F0(c,k)}},
 /* 彩虹星 */c=>{for(const[r,k]of[[14.500,'#e8242f'],[11.800,'#ff9326'],[9.200,'#ffdf1f'],[6.600,'#4ac85a'],[4,'#2f7de0']]){star(c,0,1,r);c.fillStyle=k;c.fill();if(r>14)c.stroke()}for(const[x,y]of[[-10,-10],[11,-9]]){star(c,x,y,3);F1(c,'#fff')}},
 /* 黃金筆芯 */c=>{c.save();c.rotate(-.7);for(const y of[-6,0,6]){rr(c,-13+Math.abs(y)*.4,y-1.900,26-Math.abs(y)*.8,3.800,1.900);F1(c,'#ffc62e');c.fillStyle='#fff6c8';c.fillRect(-7,y-1,10,.9)}c.restore();for(const[x,y,r]of[[-9,-9,3.400],[10,8,3],[9,-11,2]]){star(c,x,y,r);F0(c,'#fff')}},
 /* 次元黑洞 */c=>{for(const[r,k,x,y]of[[13.500,'#19d3f0',-1.500,-1],[13.500,'#ff2a75',1.500,1],[12,'#15091f',0,0]]){c.beginPath();for(let i=0;i<=26;i++){const a=i/26*TAU,q=r+(i%2?-1.300:.7);c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}c.closePath();F0(c,k)}c.save();c.lineWidth=1.500;for(const[r,k,s]of[[9,'#ff2a75',0],[6.400,'#ffdf1f',2],[3.800,'#19d3f0',4]]){c.strokeStyle=k;c.beginPath();c.arc(0,0,r,s,s+4.600);c.stroke()}c.restore();oval(c,0,0,1.600,1.600);F0(c,'#fff')},
 /* 畢業勳章 */c=>{poly(c,[[-9,-14],[-2,-14],[3,-1],[-3,1]]);F1(c,'#e8242f');poly(c,[[9,-14],[2,-14],[-3,-1],[3,1]]);F1(c,'#2465d8');oval(c,0,5,8.500,8.500);F1(c,'#ffc62e');star(c,0,5.200,5.200);F1(c,'#fff6c8')},
 /* 火箭鉛筆 */c=>{c.save();c.rotate(.7);c.beginPath();c.moveTo(-4,8);c.quadraticCurveTo(-5,13,0,16);c.quadraticCurveTo(5,13,4,8);F1(c,'#ff6a1f');c.beginPath();c.moveTo(-1.800,8);c.quadraticCurveTo(-2,11,0,13);c.quadraticCurveTo(2,11,1.800,8);F0(c,'#ffef5a');poly(c,[[-4.500,3],[-9.500,9],[-4.500,8]]);F1(c,'#e8242f');poly(c,[[4.500,3],[9.500,9],[4.500,8]]);F1(c,'#e8242f');poly(c,[[-4.500,8],[-4.500,-6],[0,-15],[4.500,-6],[4.500,8]]);F1(c,'#19d3f0');poly(c,[[-4.500,-6],[0,-15],[4.500,-6]]);F1(c,'#ffe0b0');poly(c,[[-1.500,-12],[0,-15],[1.500,-12]]);F0(c,'#1c1c20');oval(c,0,-1,2.300,2.300);F1(c,'#fff');c.restore()},
 /* 鑽石 */c=>{poly(c,[[-13,-3],[-7,-10],[7,-10],[13,-3],[0,12]]);F1(c,'#6fe6ff');poly(c,[[-13,-3],[-7,-10],[-4,-3]]);F1(c,'#c8f8ff');poly(c,[[13,-3],[7,-10],[4,-3]]);F1(c,'#2fb8e8');poly(c,[[-4,-3],[0,-10],[4,-3]]);F1(c,'#fff');poly(c,[[-4,-3],[4,-3],[0,12]]);F1(c,'#a4f0ff');star(c,-10,-11,3);F0(c,'#fff')},
 /* 優等印章 */c=>{c.save();c.rotate(-.12);oval(c,0,0,13,13);F1(c,'#d21f35');oval(c,0,0,10.600,10.600);c.save();c.strokeStyle='#fff';c.lineWidth=1;c.stroke();c.restore();txt(c,'優',0,.5,'14px "PLB Tag",'+SANS,'#fff');c.restore()}];
/* ═════════【收藏庫】貼紙圖案結束 ═════════ */
/* 【手繪】刷好的貼紙，畫過一次就留著 */
const stickArt=[];const stickImg=(i,S=256)=>stickArt[i]||(stickArt[i]=PT.art(STICK[i],S,{seed:i*13+5}));
const STICKN=['無',...STICKERS.map(s=>s.name)]; // 【收藏庫】
const STICK0=FREE_STICKERS+1,stickOf=id=>stickerIndex(id)+1,stickOK=i=>i<STICK0||!!STICKERS[i-1]&&SAVE.stickers.includes(STICKERS[i-1].id);
const colorsOf=b=>{const K=LEAD_BOX_TYPES[b.k];return{body:b.body||K.body,cap:b.cap||K.cap,name:b.name}};
/* 頂面：本體 + 改造零件；open=蓋子已彈開 */
function paintCase(c,b,open){
 const K=LEAD_BOX_TYPES[b.k],B=colorsOf(b),W=K.w,H=K.h;c.lineCap='round';c.lineJoin='round';
 PAINT[K.p](c,K,B,{open});
 outline(c,K,-.8);c.lineWidth=1.6;c.strokeStyle=dark(B.body,K.op?.55:.35);c.stroke();
 if(K.s!=='pen'){rr(c,-W/2+6,-H/2+2.4,W-12-(K.s==='cap'?16:0),4,2);c.fillStyle='#ffffff80';c.fill()}
 const s=Math.min(1,H/40);
 if(b.st){c.save();c.translate(-W*.36,H>60?-H*.18:0);c.rotate(-.12);c.scale(s,s);c.drawImage(stickImg(b.st),-17.5,-17.5,35,35);c.restore()}
 if(b.name&&K.p!=='fan'){c.font='700 10px '+KAI;const w=c.measureText(b.name).width+8;rr(c,-W/2+5,H/2-13,w,11,1);c.fillStyle='#fffef4';c.fill();c.strokeStyle='#4aa0d8';c.lineWidth=.8;c.stroke();c.fillStyle='#1c1c20';c.textAlign='center';c.textBaseline='middle';c.fillText(b.name,-W/2+5+w/2,H/2-7)}
}
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
const LX=-.5,LY=.86; // 陰影方向（光從右上來）
const shape=(c,b,g)=>{c.translate(-b.com,0);if(b.sz!==1)c.scale(b.sz,b.sz);outline(c,LEAD_BOX_TYPES[b.k],g)};
/* ───────── 桌面材質、地板、塗鴉與光線 ───────── */
function wood(c,[x,y,w,h],q,d,P){
 c.fillStyle=lin(c,x,y,x+w,y+h,P[0],P[1],P[2]);c.fillRect(x,y,w,h);const n=Math.max(2,Math.round(h/148)),ph=h/n;
 for(let p=0;p<n;p++){
  const y0=y+p*ph;c.save();c.beginPath();c.rect(x,y0,w,ph);c.clip();c.fillStyle=q()<.5?'#ffffff12':'#0000001a';c.fillRect(x,y0,w,ph);
  const kx=x+q()*w,ky=y0+ph*(.3+q()*.4),ks=q()<.75?1:0,f=.003+q()*.003,ff=q()*9,N=Math.round(62*d);
  for(let i=0;i<N;i++){const yy=y0+(i+q())*ph/N;c.beginPath();
   for(let u=-10;u<=w+20;u+=22){const X=x+u;let Y=yy+Math.sin(X*f+ff)*7+Math.sin(X*f*3.1+ff*2+i*.05)*2;if(ks){const t=(X-kx)/70,g=Math.exp(-t*t);Y+=(yy>ky?1:-1)*g*22*Math.exp(-Math.abs(yy-ky)/30)}u<0?c.moveTo(X,Y):c.lineTo(X,Y)}
   c.lineWidth=(.5+q()*1.7)/Math.sqrt(d);c.strokeStyle=q()<.68?`rgba(${P[3]},${.07+q()*.2})`:`rgba(${P[4]},${.08+q()*.16})`;c.stroke()}
  if(ks)for(let i=6;i>0;i--){oval(c,kx,ky,i*3.4,i*2);c.fillStyle=`rgba(${P[3]},${.12+.03*(6-i)})`;c.fill()}
  c.restore();if(p){c.fillStyle=`rgba(${P[3]},.6)`;c.fillRect(x,y0-1,w,2);c.fillStyle=`rgba(${P[4]},.3)`;c.fillRect(x,y0+1,w,1)}
 }
}
const flecks=(c,[x,y,w,h],q,n,cols,s)=>{for(let i=0;i<n;i++){c.fillStyle=cols[q()*cols.length|0];c.fillRect(x+q()*w,y+q()*h,s*(.6+q()),s*(.4+q()*.6))}};
const bookTop=(c,[x,y,w,h],a,b,t)=>{c.fillStyle=lin(c,x,y,x+w,y+h,a,b);c.fillRect(x,y,w,h);c.strokeStyle='#ffe3a0b0';c.lineWidth=2;c.strokeRect(x+7,y+7,w-14,h-14);c.fillStyle='#0003';c.fillRect(x,y,10,h);c.save();c.translate(x+w/2,y+h/2);if(h>w)c.rotate(Math.PI/2);txt(c,t,0,2,`700 ${Math.min(w,h)*.42}px ${KAI}`,'#ffe9b8');c.restore()};
const SURF={
 pine:(c,s,q,d)=>wood(c,s,q,d,['#dfa863','#d39a55','#c98c47','110,56,14','255,226,166']),
 old:(c,s,q,d)=>wood(c,s,q,d,['#a8703c','#935c2c','#7f4b20','52,24,6','230,180,120']),
 old2:(c,s,q,d)=>wood(c,s,q,d,['#b98350','#a8703c','#935f30','60,28,8','240,196,140']),
 art:(c,s,q,d)=>{wood(c,s,q,d*.8,['#ecd8b2','#e4cca0','#dbbf8e','150,104,52','255,246,220'])},
 walnut:(c,s,q,d)=>wood(c,s,q,d,['#7c4426','#6b3719','#572a10','28,10,2','196,126,76']),
 black(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#3b4147','#2c3136','#23272b');c.fillRect(x,y,w,h);flecks(c,s,q,900,['#ffffff10','#00000030','#8fa0ac18'],3);c.strokeStyle='#ffffff10';c.lineWidth=14;c.lineCap='round';for(let i=0;i<9;i++){const a=x+q()*w,b=y+q()*h;line(c,[a,b],[a+80+q()*160,b-30+q()*60])}},
 /* 耐酸鹼石材：深灰黑、細白點 */
 stone(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#3a4148','#262b31','#1a1e23');c.fillRect(x,y,w,h);flecks(c,s,q,1500,['#ffffff14','#00000040','#9fb4c222'],2.6)},
 /* 布質滑鼠墊：深藍灰編織紋 */
 mat(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#354358','#2a3547','#222b3b');c.fillRect(x,y,w,h);c.lineWidth=1.5;for(let i=x;i<x+w;i+=7){c.strokeStyle=(i/7|0)%2?'#ffffff12':'#00000026';line(c,[i,y],[i,y+h])}for(let j=y;j<y+h;j+=7){c.strokeStyle=(j/7|0)%2?'#ffffff12':'#00000026';line(c,[x,j],[x+w,j])}flecks(c,s,q,2600,['#8fb0dc26','#00000030'],3)},
 lam(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#e4e7e8','#d3d8da','#c6ccce');c.fillRect(x,y,w,h);flecks(c,s,q,w*h/420,['#9aa4aa40','#ffffff70','#7b878e38'],2.4)},
 steel(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#c3c9cd','#a4acb1','#b4bbc0');c.fillRect(x,y,w,h);flecks(c,s,q,500,['#ffffff30','#0000000c'],3)},
 white(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#fbf9f2','#f0ece0','#e9e4d5');c.fillRect(x,y,w,h);flecks(c,s,q,w*h/900,['#b9ae9430','#ffffff'],2)},
 /* 網咖：深黑桌面、髮絲紋 */
 cafe(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#1d1e24','#131419','#0c0d11');c.fillRect(x,y,w,h);flecks(c,s,q,900,['#ffffff10','#00000040','#7a6cff18'],3)},
 /* 酒吧：拋光深胡桃木 */
 bar(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x,y+h,'#5c2b12','#4a200c','#38170a');c.fillRect(x,y,w,h);for(let i=0;i<150;i++){const b=y+q()*h,a=x+q()*w,l=160+q()*520;c.strokeStyle=['#2a1006','#7a3f1c','#1f0b04','#925025'][q()*4|0]+'60';c.lineWidth=1.5+q()*5;c.beginPath();c.moveTo(a,b);c.bezierCurveTo(a+l*.3,b+(q()-.5)*20,a+l*.7,b+(q()-.5)*20,a+l,b+(q()-.5)*12);c.stroke()}},
 /* 餐廳：懷舊紅白塑膠桌布 */
 plastic(c,s,q){const[x,y,w,h]=s,g=47;c.fillStyle='#fbf3e8';c.fillRect(x,y,w,h);c.fillStyle='#d5302c8c';for(let i=x;i<x+w;i+=g*2)c.fillRect(i,y,g,h);for(let j=y;j<y+h;j+=g*2)c.fillRect(x,j,w,g);c.strokeStyle='#ffffff70';c.lineWidth=2;for(let i=x;i<x+w;i+=g)line(c,[i,y],[i,y+h]);for(let j=y;j<y+h;j+=g)line(c,[x,j],[x+w,j]);c.fillStyle='#ffffff30';for(let i=0;i<9;i++){const a=x+q()*w,b=y+q()*h;poly(c,[[a,b],[a+90,b-34],[a+116,b-22],[a+20,b+16]]);c.fill()}},
 /* 麻將桌：墨綠絨布 */
 felt(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#1f6b48','#17583a','#11472e');c.fillRect(x,y,w,h);flecks(c,s,q,5200,['#ffffff12','#00000026','#8fe0b01c','#0a2a1a40'],3.4)},
 /* KTV：全黑強化玻璃 */
 ktv(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#1c1a26','#0f0e16','#08080d');c.fillRect(x,y,w,h);flecks(c,s,q,300,['#ffffff14','#b48cff1c'],2.4)},
 cloth(c,s){const[x,y,w,h]=s,g=44;c.fillStyle='#fdf6ea';c.fillRect(x,y,w,h);c.fillStyle='#d2413a70';for(let i=x;i<x+w;i+=g*2)c.fillRect(i,y,g,h);for(let j=y;j<y+h;j+=g*2)c.fillRect(x,j,w,g);c.strokeStyle='#ffffff50';c.lineWidth=1;for(let i=x;i<x+w;i+=g)line(c,[i,y],[i,y+h]);for(let j=y;j<y+h;j+=g)line(c,[x,j],[x+w,j]);c.fillStyle='#d2413a14';for(let j=y;j<y+h;j+=4)c.fillRect(x,j,w,1.4)},
 /* 公園：洗石子圓石桌 */
 granite(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#c9ccc4','#b3b8b0','#9ca39c');c.fillRect(x,y,w,h);flecks(c,s,q,4200,['#6f766f60','#ffffff70','#4a524c50','#d9c9a860'],4.6)},
 /* 看台：上了漆的木板長椅 */
 plank(c,s,q,d){const[x,y,w,h]=s,n=3,g=h/n;for(let i=0;i<n;i++){c.fillStyle=lin(c,x,y+i*g,x,y+i*g+g,'#4f9fd0','#3f8abf','#3478ab');c.fillRect(x,y+i*g,w,g);c.save();c.beginPath();c.rect(x,y+i*g,w,g);c.clip();for(let k=0;k<26*d;k++){c.strokeStyle=q()<.5?'#ffffff1c':'#123a5a26';c.lineWidth=1+q()*3;const b=y+i*g+q()*g,a=x+q()*w;line(c,[a,b],[a+120+q()*420,b+(q()-.5)*4])}for(let k=0;k<9;k++){c.fillStyle='#d9b98aa0';oval(c,x+q()*w,y+i*g+q()*g,8+q()*26,2+q()*4,(q()-.5)*.3);c.fill()}c.restore();c.fillStyle='#0f2c44b0';if(i)c.fillRect(x,y+i*g-2,w,4)}},
 red(c,s,q){const[x,y,w,h]=s;c.fillStyle=lin(c,x,y,x+w,y+h,'#e24a37','#cf3425','#b9281b');c.fillRect(x,y,w,h);flecks(c,s,q,900,['#ffffff16','#5c0a0424'],3);c.strokeStyle='#ffffff22';c.lineWidth=1.3;for(let i=0;i<50;i++){const a=x+q()*w,b=y+q()*h,t=q()*TAU,l=16+q()*70;line(c,[a,b],[a+Math.cos(t)*l,b+Math.sin(t)*l])}},
 book:(c,s)=>bookTop(c,s,'#7d1f22','#4f0f13','百科全書'),
 book2:(c,s)=>bookTop(c,s,'#1f6a8c','#0f3f58','參考書')};
const pens=c=>{const w=(t,x,y,s,a=0)=>{c.save();c.translate(x,y);c.rotate(a);c.font=`700 ${s}px ${KAI}`;c.textAlign='center';c.textBaseline='middle';c.fillText(t,0,0);c.restore()};
 return{wr:w,pen(col,l,f){c.save();c.strokeStyle=c.fillStyle=col;c.lineWidth=l;c.lineCap=c.lineJoin='round';f();c.restore()},carve(p,w=2.2){for(const[o,s]of[[1.1,'#ffe7b390'],[0,'#3a1c06c0']]){c.strokeStyle=s;c.lineWidth=w;c.lineCap=c.lineJoin='round';line(c,...p.map(([x,y])=>[x+o,y+o]))}},x(X,Y,s){line(c,[X-s,Y-s],[X+s,Y+s]);line(c,[X+s,Y-s],[X-s,Y+s+1])},
 spiral(X,Y,k){c.beginPath();for(let a=0;a<26;a+=.2){const r=a*k;c.lineTo(X+Math.cos(a)*r,Y+Math.sin(a)*r*.8)}c.stroke()},scrawl(X,Y){c.beginPath();for(let i=0;i<60;i++)c.lineTo(X+i*2.6,Y+Math.sin(i*1.7)*13+(i%3)*3);c.stroke()},
 blob(X,Y,r,q){c.beginPath();for(let k=0;k<=12;k++){const a=k/12*TAU,d=r*(.75+q()*.5);c.lineTo(X+Math.cos(a)*d*1.5,Y+Math.sin(a)*d*.8)}c.closePath();c.fill()},ring(X,Y,r,col,l){c.strokeStyle=col;c.lineWidth=l;oval(c,X,Y,r);c.stroke();oval(c,X+1,Y+2,r*.96);c.stroke()}}};
const scratches=(p,q,n)=>{for(let i=0;i<n;i++){let x,y,k=0;do{x=q()*TW;y=q()*TH}while(!solid(x,y)&&k++<9);const a=q()*TAU,l=14+q()*50;if(solid(x+Math.cos(a)*l,y+Math.sin(a)*l))p.carve([[x,y],[x+Math.cos(a)*l,y+Math.sin(a)*l]],.7+q()*1.1)}};
/* 每張桌子自己的塗鴉與痕跡（MAPS 的 background 會來這裡找） */
/* 水槽四周的黃黑警戒框 */
function hazard(c){
 const[x,y,w,h]=MAP.pits[0],e=26;c.save();c.beginPath();c.rect(x-e,y-e,w+e*2,h+e*2);c.rect(x+w,y,-w,h);c.clip();c.fillStyle='#ffcf1f';c.fillRect(x-e,y-e,w+e*2,h+e*2);c.fillStyle='#15091f';for(let i=-h;i<w+h+e*2;i+=44){poly(c,[[x-e+i,y-e],[x-e+i+22,y-e],[x-e+i+22-h-e*2,y+h+e],[x-e+i-h-e*2,y+h+e]]);c.fill()}c.restore();c.lineWidth=4;c.strokeStyle='#15091f';c.strokeRect(x-e,y-e,w+e*2,h+e*2);}
const MAP_ART={
 row4:(c,p,q)=>{scratches(p,q,150);for(const[t,x,y,s,a]of[['一號桌',90,60,30,-.04],['二號桌',690,60,30,.03],['三號桌',1290,1050,30,-.03],['四號桌',1890,1050,30,.04],['好無聊',350,480,28,-.1],['借過',560,700,24,-1.57],['不准越界',1240,330,24,1.57],['下課幾點？',880,1010,26,.05],['小美最大',1560,90,26,-.06],['我要回家',2130,560,30,.08],['值日生：阿明',2000,240,24,-.04]])p.pen(q()<.6?'#1b3f9ab0':'#b7262099',1.9,()=>p.wr(t,x,y,s,a));p.pen('#1b2a5a90',1.7,()=>{p.spiral(200,200,1.4);p.spiral(1650,900,1.3);p.scrawl(1380,520);p.scrawl(300,1040);p.x(700,500,9);p.x(1720,640,9)});
  p.carve([[2180,120],[2204,152],[2232,116]],3);p.carve([[1000,90],[1030,60],[1060,90],[1090,60]],3.2);c.fillStyle='#fbf8eec8';for(const[x,y,r]of[[520,1000,14],[1130,140,11],[1960,820,15],[80,640,10]])p.blob(x,y,r,q)},
 sciL:(c,p,q)=>{ // 刻度、粉筆字
  c.strokeStyle='#ffffff3c';c.lineWidth=2;for(let i=0;i<=TW;i+=50)line(c,[i,26],[i,i%250?36:48]);for(let i=0;i<=TW;i+=50)line(c,[i,TH-26],[i,TH-(i%250?36:48)]);
  p.pen('#dff4ffa8',2,()=>{p.wr('危險！水槽很深',1200,340,27,0);p.wr('第三組',210,120,30,-.05);p.wr('第五組',2190,990,30,.05);p.wr('H₂O',560,560,40,-.08);p.wr('pH 7',1830,560,36,.07);p.wr('記得戴護目鏡',1760,1010,25,-.03);p.wr('加速帶 →',470,140,25,0);p.wr('← 加速帶',1930,970,25,0)});for(const[a,b,r]of[[380,320,34],[1900,300,30],[720,960,38],[1650,780,28]])p.ring(a,b,r,'#a8d8e840',4)},
 cafe:(c,p,q)=>{const G=(x0,y0,x1,y1,a,b)=>{const g=c.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,a);g.addColorStop(1,b);c.fillStyle=g;c.fillRect(0,0,TW,TH)}; // 邊緣 RGB 光暈
  G(0,0,0,120,'rgba(70,130,255,.95)','rgba(70,130,255,0)');G(0,TH,0,TH-120,'rgba(190,70,255,.95)','rgba(190,70,255,0)');G(0,0,120,0,'rgba(90,90,255,.9)','rgba(90,90,255,0)');G(TW,0,TW-120,0,'rgba(235,70,255,.9)','rgba(235,70,255,0)');
  c.lineWidth=5;c.strokeStyle='#cfe0ff';rr(c,7,7,TW-14,TH-14,12);c.stroke();p.ring(1030,560,30,'#ffffff30',3);p.pen('#d8d2ffb0',2,()=>{p.wr('包台 5 小時 100 元',190,46,25,.01);p.wr('泡麵加蛋',990,58,24,-.03)});
  c.fillStyle='#ffffff26';for(let i=0;i<26;i++){oval(c,q()*TW,q()<.5?20+q()*90:TH-20-q()*90,1.5+q()*4,1+q()*3);c.fill()}},
 bar:(c,p,q)=>{for(const[x,w,a]of[[180,150,.2],[560,60,.14],[980,210,.17],[1330,50,.12]]){const g=c.createLinearGradient(0,0,0,TH);g.addColorStop(0,`rgba(255,206,130,${a*1.7})`);g.addColorStop(1,'rgba(255,170,80,0)');c.fillStyle=g;poly(c,[[x,0],[x+w,0],[x+w-150,TH],[x-150,TH]]);c.fill()} // 拋光反光
  for(const y of[20,TH-20]){c.lineWidth=9;c.strokeStyle='#c8963c';line(c,[24,y],[TW-24,y]);c.lineWidth=2.4;c.strokeStyle='#ffe9ae';line(c,[24,y-2.5],[TW-24,y-2.5])}
  for(const[x,y,k]of[[330,430,42],[620,150,38],[880,480,44],[1210,180,40],[1010,120,30]])p.ring(x,y,k,'#ffdca040',5);p.pen('#ffe2a8a8',2,()=>{p.wr('今天不醉不歸',700,560,28,-.03);p.wr('賒帳免談',1290,520,25,.05);p.wr('乾啦',240,120,30,-.08)})},
 feast:(c,p,q)=>{for(let i=0;i<12;i++){const a=i/12*TAU+.26,x=470+Math.cos(a)*330,y=470+Math.sin(a)*330;c.fillStyle='#8a3a10'+(i%3?'38':'60');p.blob(x,y,7+q()*12,q)}p.ring(300,790,40,'#8a4a1a44',4);p.ring(690,180,34,'#8a4a1a44',4);p.pen('#a81e1ab8',2,()=>{p.wr('恭喜',220,250,34,-.5);p.wr('發財',720,250,34,.5);p.wr('大吉大利',470,862,34,0)})},
 mahjong:(c,p,q)=>{rr(c,17,17,TW-34,TH-34,16);c.lineWidth=36;c.strokeStyle='#52270f';c.stroke();c.lineWidth=3;c.strokeStyle='#c98a4a';rr(c,37,37,TW-74,TH-74,10);c.stroke();c.strokeStyle='#2a1006';rr(c,4,4,TW-8,TH-8,12);c.stroke();
  c.strokeStyle='#d9c06a90';c.lineWidth=3;rr(c,220,200,TW-440,TH-400,14);c.stroke();rr(c,232,212,TW-464,TH-424,9);c.lineWidth=1.4;c.stroke();for(const[t,x,y,a]of[['東',430,696,0],['南',756,400,-Math.PI/2],['西',430,104,Math.PI],['北',104,400,Math.PI/2]]){c.save();c.translate(x,y);c.rotate(a);txt(c,t,0,4,'700 74px '+KAI,'#d9c06aa0');c.restore()}
  c.save();c.translate(430,400);for(let i=0;i<4;i++){c.save();c.rotate(i*Math.PI/2+.785);c.beginPath();c.ellipse(0,-62,30,58,0,0,TAU);c.strokeStyle='#d9c06a80';c.lineWidth=3;c.stroke();c.restore()}c.restore();p.pen('#f2e6b060',2,()=>p.wr('放槍的請客',640,650,26,-.06))},
 ktv:(c,p,q)=>{for(const[x,w,a]of[[260,90,.26],[420,34,.2],[860,150,.22],[1080,30,.16]]){const g=c.createLinearGradient(0,0,0,TH);g.addColorStop(0,`rgba(255,190,240,${a})`);g.addColorStop(.7,`rgba(150,170,255,${a*.4})`);g.addColorStop(1,'rgba(150,170,255,0)');c.fillStyle=g;poly(c,[[x,0],[x+w,0],[x+w-260,TH],[x-260,TH]]);c.fill()}
  rr(c,9,9,TW-18,TH-18,12);c.lineWidth=6;c.strokeStyle='#8a5cff90';c.stroke();c.lineWidth=1.8;c.strokeStyle='#f0e6ff';c.stroke();for(const[x,y,k]of[[340,510,40],[960,190,36],[700,560,30],[220,200,28]]){p.ring(x,y,k,'#d9ccff50',4);p.ring(x+2,y+1,k*.84,'#d9ccff24',2)}
  p.pen('#ffd0f2b0',2.2,()=>{p.wr('下一首是誰點的',300,640,28,-.03);p.wr('麥霸專用',1000,84,28,.03);p.wr('♪',620,110,46,.2);p.wr('♫',700,600,46,-.2);p.wr('安可！',1130,560,30,-.08)})},
 wood:(c,p,q)=>{scratches(p,q,26);p.carve([[1010,96],[1034,128],[1062,92]],3);p.carve([[1036,126],[1036,152]],3);p.carve([[1078,96],[1078,150],[1110,150]],3);p.pen('#1b3f9ab0',1.7,()=>{[[250,106,9],[276,114,7],[925,640,9],[952,650,8]].forEach(a=>p.x(...a));p.spiral(1090,560,1.5);p.scrawl(690,94);p.wr('好無聊',480,90,25,-.08);p.wr('幾點下課？',250,672,23,.05);line(c,[140,150],[143,232]);line(c,[168,148],[170,234]);line(c,[116,176],[196,174]);line(c,[117,204],[197,203]);oval(c,155,190,9);c.stroke();p.x(128,162,6);p.x(183,218,7)});p.pen('#b7262090',1.6,()=>{c.beginPath();c.moveTo(948,250);c.quadraticCurveTo(985,196,1022,250);c.closePath();c.stroke();line(c,[985,214],[985,306]);p.wr('小明',967,276,17);p.wr('小美',1004,276,17);p.wr('正正下',330,560,27,-.06)});c.fillStyle='#fbf8eec8';p.blob(1118,682,15,q);p.blob(1088,694,8,q);p.blob(60,70,11,q);c.strokeStyle='#fbf8eeb0';c.lineWidth=6;c.lineCap='round';c.beginPath();c.moveTo(700,700);c.quadraticCurveTo(760,680,800,702);c.quadraticCurveTo(840,718,876,694);c.stroke()},
 twin:(c,p,q)=>{scratches(p,q,70);p.carve([[90,120],[120,80],[150,120],[180,80]],3.4);p.carve([[1050,640],[1050,700],[1096,700]],3.4);p.carve([[1120,640],[1140,700],[1160,640]],3.4);p.pen('#1b2a5ab0',1.8,()=>{p.wr('超過線就是我的',578,250,21,-Math.PI/2);p.wr('不准過來',664,560,21,Math.PI/2);p.wr('早起的鳥兒',300,690,22,-.04);p.spiral(200,420,1.2);p.scrawl(860,110)});p.pen('#b7262099',1.8,()=>{p.wr('忍',1000,330,46,.05);p.wr('畢業快樂',900,700,24,-.05)});c.fillStyle='#fbf8eec0';p.blob(420,60,13,q);p.wr('某某到此一遊',1010,60,22);p.blob(1180,400,9,q)},
 lab:function(c,p,q){
   /* 亮面反光：斜斜的窗影 */
   c.save();c.beginPath();c.rect(0,0,TW,TH);c.clip();for(const[x,w,a]of[[250,130,.2],[410,46,.15],[820,190,.17],[1050,40,.13]]){const g=c.createLinearGradient(0,0,0,TH);g.addColorStop(0,`rgba(214,238,250,${a*1.5})`);g.addColorStop(.75,`rgba(170,205,225,${a*.55})`);g.addColorStop(1,'rgba(170,205,225,0)');c.fillStyle=g;poly(c,[[x,0],[x+w,0],[x+w-230,TH],[x-230,TH]]);c.fill()}c.restore();
   /* 白色刻度線 */
   c.strokeStyle='#e8f0f2b0';for(let i=0;i<=108;i++){const x=60+i*10,l=i%10?i%5?9:15:24;c.lineWidth=i%10?1.4:2.4;line(c,[x,26],[x,26+l]);line(c,[x,TH-26],[x,TH-26-l]);if(i%10===0&&i<101)for(const y of[63,TH-61])txt(c,String(i/10),x,y,'700 17px Arial','#e8f0f2b0')}
   for(let i=0;i<=58;i++){const y=65+i*10,l=i%10?i%5?9:15:24;c.lineWidth=i%10?1.4:2.4;line(c,[26,y],[26+l,y]);line(c,[TW-26,y],[TW-26-l,y])}
   p.pen('#f2f4f29c',2,()=>{p.wr('E = mc²',250,150,30,-.04);p.wr('H₂O',960,560,32,.06);p.wr('2H₂ + O₂ → 2H₂O',420,590,23,-.03);p.wr('實驗後請洗手',880,140,22)});
   /* 試管與燒杯留下的水漬 */
   for(const[x,y,r]of[[330,235,46],[392,268,24],[860,470,54],[930,420,22],[560,120,28],[660,610,34],[200,470,30]]){p.ring(x,y,r,'#cfeef652',4);p.ring(x+2,y+1,r*.82,'#cfeef624',2)}
   c.fillStyle='#d9f3fa2c';for(let i=0;i<26;i++){oval(c,120+q()*960,90+q()*530,2+q()*7,2+q()*5);c.fill()}},
 pc:function(c,p,q){
   /* 光學滑鼠的反光線條 */
   for(const[y0,k,col]of[[190,-60,'#5fe0ff'],[214,-60,'#5f8cff'],[560,70,'#ff5fb0'],[584,70,'#8a6bff']]){c.lineCap='round';for(const[w,a]of[[13,'20'],[5,'50'],[1.8,'c0']]){c.lineWidth=w;c.strokeStyle=col+a;c.beginPath();c.moveTo(60,y0);c.bezierCurveTo(360,y0+k,520,y0-k,760,y0);c.bezierCurveTo(900,y0+k*.6,1040,y0+k*.5,1160,y0-k*.3);c.stroke()}}
   /* 縫線邊框 */
   rr(c,17,17,TW-34,TH-34,20);c.lineWidth=17;c.strokeStyle='#10151d';c.stroke();c.lineWidth=2.2;c.strokeStyle='#8fb4e6';c.setLineDash([10,7]);for(const g of[12,23]){rr(c,g,g,TW-g*2,TH-g*2,20);c.stroke()}c.setLineDash([]);
   for(const[x,y]of[[70,70],[1150,70],[70,700],[1150,700]]){c.strokeStyle='#5fe0ff70';c.lineWidth=3;const a=x<600?1:-1,b=y<400?1:-1;line(c,[x-14*a,y+34*b],[x-14*a,y-14*b],[x+34*a,y-14*b])}
   c.globalAlpha=.6;txt(c,'電腦教室',610,150,'700 40px '+KAI,'#9fc4f5');txt(c,'不要在桌上吃東西',610,640,'700 22px '+KAI,'#9fc4f5');c.globalAlpha=1},
 art:(c,p,q)=>{const C=['#e2483f','#f0a02c','#46ab5c','#3b82da','#8b55c9','#f2d637'];for(let i=0;i<90;i++){const x=q()*TW,y=q()*TH;if(solid(x,y)){oval(c,x,y,1.5+q()*5);c.fillStyle=C[i%6]+'90';c.fill()}}for(let i=0;i<4;i++)p.ring(140+i*310,i%2?660:80,26,C[i]+'70',4);p.pen('#3a3a4090',2,()=>{p.wr('水彩不要甩！',260,330,22,-.05);p.wr('素描三',980,690,22,.05)});c.lineCap='round';for(let i=0;i<6;i++){c.strokeStyle=C[i]+'66';c.lineWidth=13;const x=90+q()*380,y=60+i*105;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+60,y-24,x+110+q()*50,y+8);c.stroke()}},
 teacher:(c,p,q)=>{p.pen('#d8322cc0',2.4,()=>{p.wr('訂正！',930,90,34,-.1);p.wr('罰抄十遍',1110,680,26,.06)});c.save();c.translate(1100,210);c.rotate(.06);block(c,150,190,3,'#fffef6','#c9c2ac');for(let i=0;i<5;i++)for(let j=0;j<6;j++){c.strokeStyle='#4b7a9a80';c.lineWidth=1;c.strokeRect(-65+i*26,-62+j*24,26,24);txt(c,['國','數','英','自','社','體','音'][(i*3+j*2)%7],-52+i*26,-49+j*24,'700 13px '+KAI,'#2c4a5e')}txt(c,'課表',0,-78,'700 16px '+KAI,'#b0302a');c.restore();c.save();c.translate(930,540);c.rotate(-.08);block(c,130,170,2,'#fffef6','#c9c2ac');for(let i=0;i<8;i++){c.strokeStyle='#7a869060';line(c,[-52,-50+i*16],[52-(i%3)*18,-50+i*16])}txt(c,'59',26,-62,'italic 900 34px Georgia','#d8322c');c.restore();p.ring(120,660,38,'#7a451c60',5)},
 library:(c,p,q)=>{scratches(p,q,8);for(const[x,y]of[[250,64],[990,716],[990,64],[250,716]]){c.save();c.translate(x,y);block(c,90,24,2,'#d8a634','#7c5a12');txt(c,'請保持肅靜',0,1,'700 13px '+KAI,'#3a2606');c.restore()}p.ring(1130,220,34,'#1c080050',5);p.pen('#f2dfb870',1.5,()=>{p.wr('借書證 No. 0726',610,690,18)})},
 cram:(c,p,q)=>{p.pen('#2c5fc8b8',2,()=>{p.wr('距離學測 17 天',210,60,25,-.03);p.wr('sin²θ + cos²θ = 1',1340,60,22,.03);p.wr('加油',1480,390,30,-.1);p.wr('想睡',430,400,26,.08);p.spiral(660,60,1)});p.pen('#d8322cb8',2,()=>{p.wr('必上！',980,62,32,-.1);p.wr('正正正',90,400,22)});for(const[x,y,w,k]of[[130,42,170,'#d6ff2e70'],[930,42,110,'#ff9ad070'],[1250,44,190,'#7ce0ff70']]){c.fillStyle=k;c.fillRect(x,y,w,30)}},
 grandma:(c,p,q)=>{for(const[x,y,r]of[[170,160,46],[880,690,60],[860,150,38],[200,690,34]])p.ring(x,y,r,'#8a5a2a50',5);c.fillStyle='#8a4a1a40';p.blob(520,90,16,q);p.blob(900,420,11,q);for(let i=0;i<40;i++){const x=q()*TW,y=q()*TH;oval(c,x,y,3.4,1.6,q()*3);c.fillStyle='#fffdf4';c.fill();c.strokeStyle='#c9b68a80';c.lineWidth=.6;c.stroke()}for(const[x,y]of[[70,70],[990,70],[70,770],[990,770]]){for(let k=0;k<5;k++){oval(c,x+Math.cos(k*TAU/5)*13,y+Math.sin(k*TAU/5)*13,9);c.fillStyle='#f28aa0c0';c.fill()}oval(c,x,y,8);c.fillStyle='#ffd53d';c.fill()}},
 park:(c,p,q)=>{const s=62,X=TW/2-4*s,Y=TH/2-4.5*s;c.fillStyle='#e9e3cf90';rr(c,X-34,Y-34,8*s+68,9*s+68,14);c.fill();c.strokeStyle='#3a3f3aa0';c.lineWidth=5;rr(c,X-20,Y-20,8*s+40,9*s+40,6);c.stroke();c.lineWidth=3;for(let i=0;i<10;i++)line(c,[X,Y+i*s],[X+8*s,Y+i*s]);for(let i=0;i<9;i++){line(c,[X+i*s,Y],[X+i*s,Y+4*s]);line(c,[X+i*s,Y+5*s],[X+i*s,Y+9*s])}for(const y of[Y,Y+7*s]){line(c,[X+3*s,y],[X+5*s,y+2*s]);line(c,[X+5*s,y],[X+3*s,y+2*s])}txt(c,'楚河',X+2*s,TH/2,'700 40px '+KAI,'#3a3f3ab0');txt(c,'漢界',X+6*s,TH/2,'700 40px '+KAI,'#3a3f3ab0');
  oval(c,TW/2,TH/2,TW/2-26);c.lineWidth=7;c.strokeStyle='#7f877f90';c.stroke();for(let i=0;i<16;i++){c.fillStyle='#4f8a3a26';oval(c,q()*TW,q()*TH,60+q()*110,40+q()*70,q()*3);c.fill()}p.pen('#4a524cb0',2,()=>{p.wr('觀棋不語',190,250,26,-.5);p.wr('阿伯專用',800,770,26,-.45)});p.ring(250,700,40,'#5a3a1a40',5)},
 stand:(c,p,q)=>{for(let i=0;i<8;i++)for(const[y,k]of[[262,'A'],[616,'B']]){const x=110+i*186;c.fillStyle='#ffffffd8';rr(c,x-34,y-19,68,36,5);c.fill();txt(c,k+(i+1),x,y,'900 24px Arial','#1f4f78')}c.fillStyle='#ffffffb0';c.fillRect(0,14,TW,7);c.fillRect(0,TH-21,TW,7);p.pen('#fffaf0c0',2.4,()=>{p.wr('五年二班加油',420,86,30,-.03);p.wr('大隊接力第一名',1080,560,28,.03);p.wr('小心鳥屎',760,150,22,.08)});for(let i=0;i<7;i++){const x=q()*TW,y=q()<.5?60+q()*190:410+q()*190;c.fillStyle='#fffffff0';oval(c,x,y,9+q()*7,7+q()*5,q()*3);c.fill();oval(c,x+12,y+6,4,3);c.fill();c.fillStyle='#5a6a5a';oval(c,x,y,3,2.4);c.fill()}},
 night:(c,p,q)=>{for(const s of MAP.slabs){c.strokeStyle='#d8dee2';c.lineWidth=13;rr(c,s[0]+6,s[1]+6,s[2]-12,s[3]-12,10);c.stroke();c.strokeStyle='#7c868c';c.lineWidth=1.5;rr(c,s[0]+13,s[1]+13,s[2]-26,s[3]-26,7);c.stroke()}p.pen('#fff4dcc0',2,()=>{p.wr('蚵仔煎 65',180,60,25,-.04);p.wr('大腸包小腸',1190,730,25,.04);p.wr('不要辣',560,520,22,.08);p.wr('內用低消一份',850,260,21,-.04)});for(const[x,y,r]of[[420,90,38],[930,690,44],[90,400,34]])p.ring(x,y,r,'#5c0a0450',5)},
};
function drawZone(c,z,q){
 c.save();c.translate(z.x,z.y);c.rotate(z.a);const w=z.hw,h=z.hh,blob=(s,col,st,l)=>{c.beginPath();const r=seeded(Math.abs(z.x*7+z.y*3|0)+1),N=22,a=Array.from({length:N},()=>.86+r()*.2);for(let i=0;i<=N;i++){const t=i/N*TAU,k=a[i%N]*s,t2=(i+1)/N*TAU,k2=a[(i+1)%N]*s,x=Math.cos(t)*w*k,y=Math.sin(t)*h*k,x2=Math.cos(t2)*w*k2,y2=Math.sin(t2)*h*k2;i?c.quadraticCurveTo(x,y,(x+x2)/2,(y+y2)/2):c.moveTo((x+x2)/2,(y+y2)/2)}c.fillStyle=col;c.fill();if(st){c.strokeStyle=st;c.lineWidth=l;c.stroke()}};
 const wet=(a,b,hi)=>{c.save();c.translate(3,4);blob(1.03,'#0003');c.restore();blob(1.04,a,hi,2.4);blob(.84,b);c.strokeStyle='#ffffffb8';c.lineWidth=5;c.lineCap='round';c.beginPath();c.ellipse(-w*.1,-h*.08,w*.62,h*.6,0,3.5,4.5);c.stroke();oval(c,w*.4,h*.35,w*.07,h*.06);c.fillStyle='#ffffff90';c.fill()};
 switch(z.k){
 case'mousepad':c.save();c.translate(5,8);rr(c,-w,-h,w*2,h*2,22);c.fillStyle='#0009';c.fill();c.restore();rr(c,-w,-h,w*2,h*2,22);c.fillStyle=lin(c,-w,-h,w,h,'#5a5d66','#474a53','#3a3d45');c.fill();c.save();c.clip();c.lineWidth=1.3;for(let i=-w;i<w;i+=7){c.strokeStyle=(i/7|0)%2?'#ffffff10':'#00000022';line(c,[i,-h],[i,h])}for(let j=-h;j<h;j+=7){c.strokeStyle=(j/7|0)%2?'#ffffff10':'#00000022';line(c,[-w,j],[w,j])}c.globalAlpha=.5;c.strokeStyle='#8a7dff';c.lineWidth=5;for(const k of[0,34,68]){c.beginPath();c.moveTo(w*.12+k,h);c.lineTo(w*.5+k,-h*.1);c.lineTo(w*.34+k,-h*.1);c.lineTo(w*.7+k,-h);c.stroke()}txt(c,'爆肝電競',-w*.5,h*.62,'italic 900 58px '+SANS,'#9c90ff');c.globalAlpha=1;c.restore();rr(c,-w+7,-h+7,w*2-14,h*2-14,17);c.setLineDash([10,7]);c.lineWidth=2.4;c.strokeStyle='#a99cff';c.stroke();c.setLineDash([]);break;
 case'wine':wet('#e0902c86','#b8641858','#ffe2a0c8');for(let i=0;i<6;i++){const t=i*1.1+z.x;oval(c,Math.cos(t)*w*1.26,Math.sin(t)*h*1.3,4+i%3*4);c.fillStyle='#d98a2ab0';c.fill();c.strokeStyle='#ffe2a0b0';c.lineWidth=1.4;c.stroke()}break;
 case'cork':c.translate(5,7);oval(c,0,0,w+2,h+2);c.fillStyle='#0009';c.fill();break;
 case'lazy':c.save();c.translate(7,11);oval(c,0,0,w+4,h+4);c.fillStyle='#3a100870';c.fill();c.restore();oval(c,0,0,w+3,h+3);c.fillStyle='#8fb4bc';c.fill();break;
 case'paint':wet(z.col+'e8',lite(z.col,.12)+'d0',dark(z.col,.25)+'c0');for(let i=0;i<5;i++){const t=i*1.3+z.x;oval(c,Math.cos(t)*w*1.28,Math.sin(t)*h*1.28,5+i%3*3);c.fillStyle=z.col+'d0';c.fill()}break;
 case'water':wet('#7cc8dcb0','#5fb4cc90','#c9f2fcd0');for(const[x,y,r]of[[1.16,.3,13],[-1.12,.5,10],[.5,1.2,8]]){oval(c,w*x,h*y,r*1.3,r);c.fillStyle='#7cc8dcb0';c.fill();c.strokeStyle='#c9f2fcb0';c.lineWidth=1.5;c.stroke()}break;
 case'leaves':{const L=['#c8862c','#d9a52e','#a4602a','#8a9a3a','#c8562c'],r=seeded(z.x*3+z.y|0);for(let i=0;i<34;i++){const a=r()*TAU,d=Math.sqrt(r()),x=Math.cos(a)*w*d,y=Math.sin(a)*h*d;c.save();c.translate(x,y);c.rotate(r()*TAU);c.fillStyle='#0003';oval(c,3,4,17,8);c.fill();c.fillStyle=L[r()*5|0];c.beginPath();c.moveTo(-18,0);c.quadraticCurveTo(0,-13,18,0);c.quadraticCurveTo(0,13,-18,0);c.fill();c.strokeStyle='#5a2a10a0';c.lineWidth=1.6;line(c,[-18,0],[16,0]);c.restore()}break}
 case'dust':blob(1.04,'#d9b98a90');blob(.8,'#e6cfa4a0');{const r=seeded(z.x|0);for(let i=0;i<90;i++){const a=r()*TAU,d=Math.sqrt(r());c.fillStyle=r()<.5?'#a8743c90':'#fff3d890';c.fillRect(Math.cos(a)*w*d,Math.sin(a)*h*d,2+r()*4,2+r()*3)}}break;
 case'soy':wet('#3a1006e0','#5c1c0ad0','#240802');for(let i=0;i<4;i++){const t=i*1.7+z.y;oval(c,Math.cos(t)*w*1.3,Math.sin(t)*h*1.3,5+i%2*4);c.fillStyle='#3a1006d0';c.fill()}break;
 case'folder':rr(c,-w+4,-h+7,w*2,h*2,12);c.fillStyle='#3c1a0440';c.fill();rr(c,-w,-h,w*2,h*2,12);c.fillStyle=lin(c,-w,-h,w,h,'#d9fff6b0','#8fe6dc80','#c3f7eea8');c.fill();c.save();c.clip();txt(c,'九九乘法表',0,-h+14,'700 13px '+SANS,'#0d5f63');for(let a=2;a<10;a++)for(let b=1;b<10;b++)txt(c,`${a}×${b}=${a*b}`,-w+20+(a-2)*37,-h+33+(b-1)*18.4,'600 9px Arial','#0d5f63c0');c.fillStyle='#ffffff48';for(const[x,k]of[[-60,40],[60,24]]){poly(c,[[x,-h],[x+k,-h],[x+k-80,h],[x-80,h]]);c.fill()}c.restore();c.lineWidth=2;c.strokeStyle='#ffffffc0';rr(c,-w,-h,w*2,h*2,12);c.stroke();c.lineWidth=1;c.strokeStyle='#2c8b87a0';rr(c,-w-1.5,-h-1.5,w*2+3,h*2+3,13);c.stroke();break;
 case'slot':rr(c,-w,-h,w*2,h*2,h);c.fillStyle=lin(c,0,-h,0,h,'#5a2f0ce0','#a86d34d0');c.fill();c.lineWidth=2;c.strokeStyle='#ffe0a090';c.stroke();break;
 case'coaster':c.save();c.translate(5,7);oval(c,0,0,w,h);c.fillStyle='#0006';c.fill();c.restore();oval(c,0,0,w,h);c.fillStyle=lin(c,-w,-h,w,h,'#d6f8ff','#7fd3ea','#b9efff');c.fill();c.lineWidth=5;c.strokeStyle='#f4feff';c.stroke();oval(c,0,0,w-13,h-13);c.lineWidth=2;c.strokeStyle='#3f9dbb90';c.stroke();c.beginPath();c.arc(0,0,w-25,3.4,4.7);c.lineWidth=9;c.lineCap='round';c.strokeStyle='#ffffffe0';c.stroke();txt(c,'杯墊',0,6,'700 25px '+KAI,'#2a7f9c90');break;
 case'groove':c.fillStyle=lin(c,-w,0,w,0,'#0000','#2a1002c8','#140700f0','#2a1002c8','#0000');c.fillRect(-w,-h,w*2,h*2);c.strokeStyle='#0d0400a0';c.lineWidth=1.4;for(let y=-h;y<h;y+=15)line(c,[-w*.6,y],[w*.6,y+11]);if(MAP.big){c.fillStyle='#050103';c.fillRect(-w*.34,-h,w*.68,h*2);c.lineWidth=3.4;c.strokeStyle='#ffd79ac0';line(c,[-w*.62,-h],[-w*.62,h]);line(c,[w*.62,-h],[w*.62,h])}break;
 case'rubber':c.save();c.translate(5,8);rr(c,-w,-h,w*2,h*2,20);c.fillStyle='#0008';c.fill();c.restore();rr(c,-w,-h,w*2,h*2,20);c.fillStyle=lin(c,-w,-h,w,h,'#b8452f','#96331f','#7e2817');c.fill();c.save();c.clip();c.fillStyle='#00000030';for(let i=-w+12;i<w;i+=22)for(let j=-h+12;j<h;j+=22){oval(c,i,j,5.4,5.4);c.fill()}c.restore();c.lineWidth=4;c.strokeStyle='#e88a6a';rr(c,-w+7,-h+7,w*2-14,h*2-14,15);c.stroke();txt(c,'止滑墊',-w+70,-h+30,'700 24px '+KAI,'#ffd9c8c0');if(MAP.pits){c.rotate(-z.a);c.translate(-z.x,-z.y);hazard(c)}break;
 case'tapeS':c.fillStyle='#d8f4ff4a';poly(c,[...Array.from({length:7},(_,i)=>[-w+(i%2?9:0),-h+i*h/3]),...Array.from({length:7},(_,i)=>[w-(i%2?9:0),h-i*h/3])]);c.fill();c.lineWidth=2.4;c.strokeStyle='#e6fbffb0';c.stroke();c.fillStyle='#ffffff40';for(const[x,k]of[[-420,70],[-120,26],[210,90],[470,30]]){poly(c,[[x,-h],[x+k,-h],[x+k-50,h],[x-50,h]]);c.fill()}c.lineCap=c.lineJoin='round';c.lineWidth=8;c.strokeStyle='#5fe0ff70';for(let x=-w+70;x<w-40;x+=130){const s=z.y<TH/2?1:-1;line(c,[x-s*10,-20],[x+s*12,0],[x-s*10,20])}break;
 case'seam':c.fillStyle='#0000002a';c.fillRect(-w,-h,w*2,h*2);break;
 case'pad':rr(c,-w+4,-h+6,w*2,h*2,14);c.fillStyle='#0004';c.fill();rr(c,-w,-h,w*2,h*2,14);c.fillStyle=lin(c,-w,-h,w,h,'#3a3f46','#23272c');c.fill();c.strokeStyle='#5fb0ff90';c.lineWidth=2.4;c.setLineDash([5,4]);rr(c,-w+5,-h+5,w*2-10,h*2-10,11);c.stroke();c.setLineDash([]);flecks(c,[-w+8,-h+8,w*2-16,h*2-16],q,300,['#ffffff14','#00000030'],3);txt(c,'電腦課',0,2,'700 24px '+KAI,'#8fc8ffa0');break;
 case'glass':rr(c,-w,-h,w*2,h*2,8);c.fillStyle=lin(c,-w,-h,w,h,'#d8f6f4a8','#a6dcda70','#d0f3f0a0');c.fill();c.save();c.clip();c.fillStyle='#ffffff50';for(const[x,k]of[[-60,60],[70,26],[180,80]]){poly(c,[[x,-h],[x+k,-h],[x+k-260,h],[x-260,h]]);c.fill()}c.restore();rr(c,-w,-h,w*2,h*2,8);c.lineWidth=3;c.strokeStyle='#f4fffee0';c.stroke();break;
 case'cutmat':rr(c,-w,-h,w*2,h*2,8);c.fillStyle=lin(c,-w,-h,w,h,'#2f8a62','#1f6f4c');c.fill();c.save();c.clip();for(let x=-w,i=0;x<=w;x+=26,i++){c.strokeStyle=i%5?'#ffffff24':'#ffffff58';c.lineWidth=1;line(c,[x,-h],[x,h])}for(let y=-h,i=0;y<=h;y+=26,i++){c.strokeStyle=i%5?'#ffffff24':'#ffffff58';line(c,[-w,y],[w,y])}c.restore();c.strokeStyle='#e4d86a';c.lineWidth=2;rr(c,-w+12,-h+12,w*2-24,h*2-24,3);c.stroke();break;
 case'papers':for(const[x,y,a]of[[8,7,.09],[-6,3,-.07],[3,-3,.03]]){c.save();c.translate(x,y);c.rotate(a);rr(c,-w+3,-h+4,w*2,h*2,2);c.fillStyle='#0003';c.fill();rr(c,-w,-h,w*2,h*2,2);c.fillStyle='#fffef6';c.fill();c.strokeStyle='#bdb59c';c.lineWidth=1;c.stroke();c.restore()}for(let i=0;i<9;i++){c.strokeStyle='#5c677080';c.lineWidth=2;line(c,[-w+18,-h+52+i*15],[w-20-(i*17)%40,-h+52+i*15])}txt(c,'期中考',-14,-h+24,'700 21px '+KAI,'#2c2c30');txt(c,'100',w-30,-h+26,'italic 900 23px Georgia','#d8322c');break;
 case'hilite':rr(c,-w,-h,w*2,h*2,5);c.fillStyle=z.col+'a8';c.fill();c.fillStyle=z.col+'70';c.fillRect(-w+12,-h+4,w*2-30,h);break;
 case'fold':for(const[o,s,l]of[[7,'#6b2a1c38',13],[0,'#ffffffc8',5],[-6,'#6b2a1c30',9]]){c.strokeStyle=s;c.lineWidth=l;c.lineCap='round';c.beginPath();c.moveTo(-w,o);c.bezierCurveTo(-w*.4,o-15,w*.3,o+15,w,o);c.stroke()}break}
 c.restore();
}
/* 光線：低解析度畫好再放大，邊緣自然柔化 */
function light(c,k,X,Y,W,H){
 const g=(x,y,r,a,b,m)=>{const t=c.createRadialGradient(x,y,r*.05,x,y,r);t.addColorStop(0,a);if(m)t.addColorStop(.5,m);t.addColorStop(1,b);c.fillStyle=t;c.fillRect(X,Y,W,H)};
 if(k==='sun'){const lt=mk(134,90),l=lt.getContext('2d');l.fillStyle='rgba(58,24,6,.36)';l.fillRect(0,0,134,90);l.globalCompositeOperation='destination-out';
  for(const x of[14,46,84,114])for(const[y0,y1]of[[-4,40],[44,94]]){const s=-.55,w=25;l.fillStyle=`rgba(0,0,0,${x===84||x===46?.92:.6})`;poly(l,[[x+30+s*y0,y0],[x+30+w+s*y0,y0],[x+30+w+s*y1,y1],[x+30+s*y1,y1]]);l.fill()}
  const sm=mk(48,32);sm.getContext('2d').drawImage(lt,0,0,48,32);c.imageSmoothingQuality='high';c.drawImage(sm,-70,-70,TW+140,TH+140);c.fillStyle='rgba(58,24,6,.36)';c.beginPath();c.rect(X,Y,W,H);c.rect(-70,-70,TW+140,TH+140);c.fill('evenodd');g(TW*.8,-40,1200,'rgba(255,196,84,.4)','rgba(70,24,4,.2)','rgba(255,170,60,.12)')}
 else if(k==='cool'){g(TW*.35,TH*.1,1100,'rgba(190,230,255,.2)','rgba(2,10,20,.4)')}
 else if(k==='screen'){g(TW/2,TH*.95,520,'rgba(70,150,255,.34)','rgba(70,150,255,0)');g(TW/2,TH*.3,1100,'rgba(255,255,255,.1)','rgba(6,18,46,.42)')}
 else if(k==='fluo'){c.save();c.globalAlpha=.16;for(const y of[TH*.26,TH*.74]){const s=mk(40,8),l=s.getContext('2d');l.fillStyle='#fff';l.fillRect(5,3,30,2);c.imageSmoothingQuality='high';c.drawImage(s,-60,y-90,TW+120,180)}c.restore();g(TW/2,TH/2,Math.max(TW,TH)*.75,'rgba(240,250,255,.1)','rgba(10,20,30,.3)')}
 else if(k==='lamp'){for(const[x,y]of[[TW*.25,TH*.24],[TW*.75,TH*.76]])g(x,y,430,'rgba(255,206,110,.5)','rgba(255,170,60,0)','rgba(255,186,84,.2)');g(TW/2,TH/2,900,'rgba(20,6,0,.05)','rgba(8,2,0,.62)','rgba(16,5,0,.2)')}
 else if(k==='lampS'){g(TW/2,TH/2,840,'rgba(255,222,150,.3)','rgba(60,20,0,.42)','rgba(255,190,110,.06)')}
 else if(k==='neon'){g(0,TH/2,430,'rgba(60,110,255,.3)','rgba(60,110,255,0)');g(TW,TH/2,430,'rgba(200,60,255,.3)','rgba(200,60,255,0)');g(TW/2,TH*.4,900,'rgba(255,255,255,.08)','rgba(8,4,30,.34)')}
 else if(k==='ktv'){g(TW*.2,TH*.2,560,'rgba(255,60,170,.26)','rgba(255,60,170,0)');g(TW*.82,TH*.8,560,'rgba(50,170,255,.26)','rgba(50,170,255,0)');g(TW/2,TH/2,900,'rgba(0,0,0,0)','rgba(4,0,16,.45)')}
 else if(k==='night'){for(const[x,y,a]of[[TW*.2,-20,.42],[TW*.62,TH*.12,.34],[TW*.95,TH*.6,.36],[TW*.3,TH,.3]])g(x,y,420,`rgba(255,190,86,${a})`,'rgba(255,150,40,0)');g(TW/2,TH/2,900,'rgba(10,4,30,0)','rgba(6,4,26,.55)','rgba(10,4,30,.1)')}
}
/* ───────── 手繪風：筆刷貼圖、油畫材質、墨線、後製 ───────── */
const lowEnd=matchMedia('(pointer:coarse)').matches;
/* 一筆刷痕＝好幾根平行的刷毛 */
function daub(c,x,y,a,l,w,col,al,q){
 const ca=Math.cos(a),sa=Math.sin(a),n=Math.max(3,w/3.2|0),b=(q()-.5)*l*.22;c.lineCap='round';
 for(let i=0;i<n;i++){const o=(i/(n-1)-.5)*w,s=-l/2+q()*l*.2,e=l/2-q()*l*.28;c.globalAlpha=al*(.45+q()*.75);c.lineWidth=w/n*(.8+q()*.9);c.strokeStyle=col(q);c.beginPath();c.moveTo(x+ca*s-sa*o,y+sa*s+ca*o);c.quadraticCurveTo(x-sa*(o+b),y+ca*(o+b),x+ca*e-sa*o,y+sa*e+ca*o);c.stroke()}
 c.globalAlpha=1}
const brushC=(()=>{const S=512,c=mk(S,S),g=c.getContext('2d'),q=seeded(4242);g.fillStyle='#808080';g.fillRect(0,0,S,S);
 for(let i=0;i<760;i++){const x=q()*S,y=q()*S,a=(q()-.5)*1.5+(q()<.16?1.5:0),l=60+q()*150,w=9+q()*34,R1=40+q()*175|0,G1=40+q()*175|0,B1=40+q()*175|0,col=r=>`rgb(${R1+(r()-.5)*46|0},${G1+(r()-.5)*46|0},${B1+(r()-.5)*46|0})`,sd=q()*1e6|0;
  for(const dx of[-S,0,S])for(const dy of[-S,0,S])if(x+dx>-160&&x+dx<S+160&&y+dy>-160&&y+dy<S+160)daub(g,x+dx,y+dy,a,l,w,col,.62,seeded(sd))}
 return c})();
const brushT=(()=>{const t=new THREE.CanvasTexture(brushC);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t})();
/* 油畫材質：筆觸改變顏色與明暗交界，暗部偏冷、亮部偏暖，邊緣有刷上去的亮邊 */
/* 清晰標記：遊戲物件在畫面的 alpha 寫 0，後製看到就少糊一點，字和筆芯才看得清楚 */
const DECAL_ALPHA=.72; // 戰場殘留疊到桌面上的透明度
const uCrisp={value:0},uBr={value:1};
/* 全場共用：時間、風、窗光（位移 xy、大小 z、強度 w）、光的斜度、桌面溼度 */
const uT={value:0},uWind={value:0},uGo={value:new THREE.Vector4(0,0,1500,0)},uSl={value:new THREE.Vector2()},uGoT={value:null},uWet={value:0},uSun={value:new THREE.Vector4(1,1,1,1)},uCool={value:new THREE.Vector3(0,0,.72)}; // uCool：冷光比例、深色桌面補光、樹影比例； uSun：大地圖的窗光集中在桌邊（半寬、半高、中央強度、桌邊強度）
const keep=m=>{if(m.transparent){m.blending=THREE.CustomBlending;m.blendSrc=THREE.SrcAlphaFactor;m.blendDst=THREE.OneMinusSrcAlphaFactor;m.blendSrcAlpha=THREE.ZeroFactor;m.blendDstAlpha=THREE.OneMinusSrcAlphaFactor;m.userData.cr=1}return m};
let stu=null;
const forStudio=(g,on,go)=>{uCrisp.value=on?1:0;if(on&&!go){stu=[uGo.value.w,uWet.value];uGo.value.w=uWet.value=0}else if(!on&&stu){[uGo.value.w,uWet.value]=stu;stu=null}g.traverse(o=>{const m=o.material;if(m&&m.userData.cr)m.blendSrcAlpha=on?THREE.OneFactor:THREE.ZeroFactor})}; // 【線上】
const toon=(o,b={})=>{
 const m=new THREE.MeshToonMaterial(o),C=b.c&&!o.transparent,S=(b.s||150).toFixed(1),K=(b.k===undefined?1:b.k).toFixed(2),P=lowEnd?'16.':'27.';
 m.onBeforeCompile=s=>{
  s.uniforms.brushT={value:brushT};s.uniforms.uCrisp=uCrisp;s.uniforms.uBr=uBr;Object.assign(s.uniforms,{uSun,uCool,uT,uWind,uGo,uSl,uGoT,uWet});if(b.decal)s.uniforms.uDecal=uDecal;
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vOP;varying vec3 vON;varying vec3 vWP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvOP=position;vON=normal;\n#ifdef USE_INSTANCING\nvWP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;\n#else\nvWP=(modelMatrix*vec4(position,1.)).xyz;\n#endif');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D brushT;uniform float uCrisp,uBr,uT,uWind,uWet;uniform vec3 uCool;uniform vec4 uGo,uSun;uniform vec2 uSl;uniform sampler2D uGoT;varying vec3 vOP;varying vec3 vON;varying vec3 vWP;vec3 gB=vec3(.5);'+(b.decal?'uniform sampler2D uDecal;float dA=0.;':''))
  .replace('#include <gradientmap_pars_fragment>',`vec3 getGradientIrradiance(vec3 n,vec3 l){
   float d=dot(n,l)+(gB.b-.5)*.8*${K}*uBr;
   float v=mix(.3,.68,smoothstep(-.1,.06,d));v=mix(v,1.,smoothstep(.34,.52,d));v+=.1*smoothstep(.82,.95,d);
   return v*mix(vec3(.74,.84,1.22),vec3(1.05,1.,.93),smoothstep(.3,.95,v));}`)
  .replace('#include <color_fragment>',`#include <color_fragment>
   ${b.decal?'{vec4 dc=texture2D(uDecal,vMapUv)*'+DECAL_ALPHA.toFixed(3)+';dA=dc.a;diffuseColor.rgb=pow(dc.rgb+pow(diffuseColor.rgb,vec3(1./2.2))*(1.-dc.a),vec3(2.2));}':''}
   {vec3 an=abs(vON);vec2 u=an.y>max(an.x,an.z)?vOP.xz:an.x>an.z?vOP.zy:vOP.xy;
   vec3 b1=texture2D(brushT,u/${S}).rgb,b2=texture2D(brushT,u.yx/${S}*2.3+.37).rgb;
   gB=clamp((mix(b1,b2,.3)-.5)*2.1+.5,0.,1.);
   float hB=dot(b1-texture2D(brushT,(u+${S}*.0075)/${S}).rgb,vec3(.4,.35,.25))*uBr;
   diffuseColor.rgb*=1.+((gB.r-.5)*.86+hB*1.05)*${K}*uBr;
   diffuseColor.rgb=max(diffuseColor.rgb+diffuseColor.rgb*(gB.g-.5)*vec3(.5,.02,-.55)*${K}*uBr,0.);
   if(uGo.w>.001){vec2 g=(vWP.xz-uSl*vWP.y+uGo.xy)/uGo.z+(gB.rg-.5)*.014;
    float wn=texture2D(uGoT,g).r,lf=texture2D(uGoT,g*1.35+vec2(sin(uT*1.1+vWP.z*.006),cos(uT*.8+vWP.x*.005))*(.004+.022*uWind)+vec2(uT*.0012,0.)).g;
    float lit=wn*mix(1.,lf,uCool.z),eg=mix(uSun.z,uSun.w,smoothstep(.3,.95,max(abs(vWP.x)/uSun.x,(abs(vWP.z)-vWP.z*.12)/uSun.y)));diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.5,.5,.74),mix(vec3(1.5,1.3,.9),vec3(1.3,1.4,1.36),uCool.x),lit),min(uGo.w*eg,1.05))+mix(vec3(1.,.82,.5),vec3(.8,.95,1.),uCool.x)*lit*uCool.y*max(eg-.45,0.);}
   ${b.wet?`if(uWet>0.){diffuseColor.rgb*=mix(1.,.62,uWet);}`:''}}`)
  .replace('#include <lights_fragment_begin>',THREE.ShaderChunk.lights_fragment_begin.replace('vDirectionalShadowCoord[ i ]',`(vDirectionalShadowCoord[ i ]+dFdx(vDirectionalShadowCoord[ i ])*(gB.r-.5)*${P}+dFdy(vDirectionalShadowCoord[ i ])*(gB.g-.5)*${P})`))
  .replace('#include <opaque_fragment>',`float rim=1.-saturate(dot(normal,normalize(vViewPosition)));outgoingLight+=diffuseColor.rgb*vec3(1.,.86,.62)*smoothstep(.62,.74,rim+(gB.b-.5)*.34)*.34*${K};
   ${b.wet?`if(uWet>0.){vec3 vd=normalize(cameraPosition-vWP);vec3 rn=normalize(vec3((texture2D(brushT,vWP.xz/210.+vec2(uT*.015,0.)).rg-.5)*.34,1.).xzy);vec3 rf=reflect(-vd,rn);
    float pud=smoothstep(.44,.6,texture2D(brushT,vWP.xz/1700.+.2).g+texture2D(brushT,vWP.xz/520.).b*.25-.1),az=atan(rf.x,-rf.z),el=rf.y;
    float bulbs=smoothstep(.55,1.,sin(az*13.))*smoothstep(.95,.35,el)*smoothstep(.02,.3,el),fr=pow(1.-saturate(vd.y),1.6);
    vec3 sky=mix(vec3(.16,.2,.46),vec3(1.25,.62,.2),bulbs)+vec3(1.2,.8,.35)*pow(bulbs,4.);
    outgoingLight=mix(outgoingLight,outgoingLight*.55+sky*.75,uWet*(.2+.62*pud)*clamp(.35+fr,0.,1.));}`:''}
   #include <opaque_fragment>${C?'\n   gl_FragColor.a=uCrisp;':b.a?`\n   gl_FragColor.a=max(uCrisp,${b.a});`:''}`)};
 m.customProgramCacheKey=()=>'paint'+S+K+!!C+(b.a||'')+(b.wet||'')+(b.decal||'');return b.c?keep(m):m};
/* 墨線：每個轉角粗細不同，線條會由粗漸細，還帶一點乾筆斷痕 */
const INK='#1d120c';
const inkMat=(t,cr,solid)=>new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{uCrisp:cr?uCrisp:{value:1},t:{value:t},c:{value:new THREE.Color(INK)},b:{value:brushT}},
 vertexShader:'attribute vec3 sn;uniform float t;varying vec3 p;void main(){p=position;float n=.5+.5*sin(p.x*.071+p.z*.053+p.y*.031+1.3)*cos(p.z*.037-p.x*.019+p.y*.11);float w=t*'+(solid?'(.8+.5*n)':'(.3+2.1*n*n)')+';gl_Position=projectionMatrix*modelViewMatrix*vec4(position+sn*w,1.);}',
 fragmentShader:'uniform vec3 c;uniform float uCrisp;uniform sampler2D b;varying vec3 p;void main(){float k=texture2D(b,(p.xz+p.y*vec2(.7,.4))/95.).g;'+(solid?'':'if(k<.24)discard;')+'gl_FragColor=vec4(c,uCrisp);\n#include <colorspace_fragment>\n}'});
/* 在畫好的貼圖上再刷一層：取原圖顏色，順著 dir 方向補筆觸 */
function repaint(c0,n,o={}){
 const W=c0.width,H=c0.height,k=8,s=mk(W/k,H/k),g=s.getContext('2d',{willReadFrequently:true});g.drawImage(c0,0,0,s.width,s.height);const D=g.getImageData(0,0,s.width,s.height).data,c=c0.getContext('2d'),q=seeded(o.seed||5),z=o.z||1;c.save();c.setTransform(1,0,0,1,0,0);
 for(let i=0;i<n;i++){const x=q()*W,y=q()*H,j=((y/k|0)*s.width+(x/k|0))*4;if(D[j+3]<200||o.skip&&o.skip(x,y))continue;const v=(q()-.5)*(o.v||44),h=(q()-.5)*20,R0=D[j]+v+h,G0=D[j+1]+v,B0=D[j+2]+v-h,col=r=>{const e=(r()-.5)*26;return`rgb(${clamp(R0+e,0,255)|0},${clamp(G0+e,0,255)|0},${clamp(B0+e,0,255)|0})`};
  daub(c,x,y,(o.a||0)+(q()-.5)*(o.sp||.35),(60+q()*190)*z,(7+q()*24)*z,col,o.al||.5,q)}
 c.restore()}
/* 後製：油畫濾鏡（電腦）、邊緣微抖、冷暖調色、暗角、畫布紋 */
const POST={rt:null,sc:new THREE.Scene(),cam:new THREE.OrthographicCamera(-1,1,1,-1,0,1),mat:null,
 init(){this.mat=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{t:{value:null},b:{value:brushT},r:{value:new THREE.Vector2()},d:{value:1},zm:{value:0},im:{value:0},fc:{value:new THREE.Vector2(.5,.5)}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`uniform sampler2D t,b;uniform vec2 r,fc;uniform float d,zm,im;varying vec2 u;
  vec3 S(vec2 p){return min(texture2D(t,p).rgb,vec3(1.6));}
  void main(){
   vec3 n=texture2D(b,gl_FragCoord.xy/(430.*d)).rgb-.5;float a=texture2D(t,u).a,f=mix(.07,1.,a);vec2 px=1./r;vec3 nb=texture2D(b,gl_FragCoord.xy/(620.*d)+.31).rgb-.5;vec2 p=u+(n.rg*1.6+nb.rg*13.)*px*d*f;vec3 c;
   ${lowEnd?'c=S(p);':`vec3 best=vec3(0.);float mv=1e9;
   for(int q=0;q<4;q++){vec2 g=vec2(q==0||q==2?-1.:1.,q<2?-1.:1.);vec3 m=vec3(0.),s=vec3(0.);
    for(int i=0;i<3;i++)for(int j=0;j<3;j++){vec3 k=S(p+g*vec2(float(i),float(j))*px*d*.95);m+=k;s+=k*k;}
    m/=9.;s=abs(s/9.-m*m);float v=s.r+s.g+s.b;if(v<mv){mv=v;best=m;}}
   c=mix(S(p),best,.82*f);`}
   if(zm>.002){vec2 dv=(fc-u)*zm;vec3 z=vec3(0.);for(int i=0;i<8;i++){float k=(float(i)+n.r*.8)/8.;z+=vec3(S(u+dv*k*1.12).r,S(u+dv*k).g,S(u+dv*k*.88).b);}c=mix(c,z/8.,smoothstep(.04,.34,length((u-fc)*vec2(r.x/r.y,1.))));}
   float l=dot(c,vec3(.3,.59,.11));
   c=mix(c*vec3(.84,.93,1.2),c*vec3(1.05,1.,.92),smoothstep(.02,.42,l));
   c=mix(vec3(l),c,1.1);
   vec2 q=(u-.5)*vec2(1.,.92);float e=smoothstep(.36,.82,length(q)+n.b*.12);c*=mix(vec3(1.),vec3(.4,.38,.52),e);
   float rl=dot(texture2D(b,(gl_FragCoord.xy+vec2(1.6,-1.6)*d)/(430.*d)).rgb-.5-n,vec3(.5));c*=1.+(n.b*.16+rl*.42)*mix(.25,1.,a);
   c=max(c,0.);c=mix(1.055*pow(c,vec3(1./2.4))-.055,c*12.92,vec3(lessThan(c,vec3(.0031308))));
   if(im>0.){float v=dot(c,vec3(.3,.59,.11))+(n.b*.3);vec3 k=v>.5?vec3(1.,.98,.94):v>.36?vec3(1.,.16,.46):vec3(.08,.035,.12);if(im>1.)k=v>.44?vec3(.08,.035,.12):vec3(1.,.87,.12);c=k;}
   gl_FragColor=vec4(c,1.);}`});this.sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.mat))},
 size(){const v=ren.getDrawingBufferSize(new THREE.Vector2());if(this.rt)this.rt.dispose();this.rt=new THREE.WebGLRenderTarget(v.x,v.y,{type:THREE.HalfFloatType,samples:lowEnd?2:4});this.mat.uniforms.t.value=this.rt.texture;this.mat.uniforms.r.value.copy(v);this.mat.uniforms.d.value=ren.getPixelRatio()},
 /* 小尺寸另算一張，給出局特寫用 */
 small(c,w,h){const m=this.mat.uniforms,q=ren.getPixelRatio();if(!this.r2||this.r2.width!==w||this.r2.height!==h){if(this.r2)this.r2.dispose();this.r2=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:lowEnd?0:4})}const r0=m.r.value.clone();m.t.value=this.r2.texture;m.r.value.set(w,h);ren.setRenderTarget(this.r2);ren.render(scene,c);ren.setRenderTarget(null);ren.setViewport(0,0,w/q,h/q);ren.render(this.sc,this.cam);ren.setViewport(0,0,V.w,V.h);m.t.value=this.rt.texture;m.r.value.copy(r0)},
 draw(){ren.setRenderTarget(this.rt);ren.render(scene,cam);ren.setRenderTarget(null);ren.render(this.sc,this.cam)}};
/* 蜘蛛人新宇宙式的漫畫印刷：背景三色漸層、主角飽和、網點、排線、錯版、墨線 */
POST.comicInit=function(){this.cm=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{t:{value:null},r:{value:new THREE.Vector2()},d:{value:1},A:{value:new THREE.Color().setStyle('#24105e',THREE.LinearSRGBColorSpace)},B:{value:new THREE.Color().setStyle('#ff2a75',THREE.LinearSRGBColorSpace)},C:{value:new THREE.Color().setStyle('#ffdf1f',THREE.LinearSRGBColorSpace)},ab:{value:1}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:`uniform sampler2D t;uniform vec2 r;uniform float d,ab;uniform vec3 A,B,C;varying vec2 u;
 const vec3 W=vec3(.3,.59,.11);
 vec3 G(vec3 c){return pow(max(c,0.),vec3(1./2.2));}
 float dt(vec2 fc,float an,float sz,float v){float s=sin(an),k=cos(an);vec2 q=mat2(k,-s,s,k)*fc/sz;float e=length(fract(q)-.5),w=1./sz;return 1.-smoothstep(v*.72-w,v*.72+w,e);}
 vec3 look(vec2 p,vec2 fc){vec4 s=texture2D(t,clamp(p,0.,1.));vec3 c=G(s.rgb);float l=clamp(dot(c,W),0.,1.);
  /* 背景 */
  float g=clamp(l*1.5-.12,0.,1.);vec3 bg=mix(A,B,smoothstep(.12,.42,g));bg=mix(bg,C,step(.62,g+(dt(fc,.5,9.*d,.55)-.5)*.34));bg=mix(bg,mix(A,B,.25),dt(fc,.5,9.*d,clamp(.62-g,0.,.6))*step(g,.5)*.75);
  /* 主角 */
  vec3 o=clamp(mix(vec3(l),c,1.6)*1.32+.03,0.,1.);float sh=1.-smoothstep(.1,.42,l);o=mix(o,o*vec3(.5,.36,.9),dt(fc,.9,7.*d,sh));o=mix(o,vec3(1.),step(.86,l));
  return mix(o,bg,smoothstep(.35,.65,s.a));}
 void main(){vec2 px=1./r,fc=gl_FragCoord.xy,q=u-.5;vec2 o=(vec2(3.6,1.)*px*d+q*.008)*ab;
  vec3 c=vec3(look(u+o,fc).r,look(u,fc).g,look(u-o,fc).b);
  float e=0.;vec2 k=px*d*1.5;vec4 a=texture2D(t,u);float al=a.a;
  vec3 gx=G(texture2D(t,u+vec2(k.x,0.)).rgb)-G(texture2D(t,u-vec2(k.x,0.)).rgb),gy=G(texture2D(t,u+vec2(0.,k.y)).rgb)-G(texture2D(t,u-vec2(0.,k.y)).rgb);
  e=smoothstep(.42,.7,sqrt(dot(gx,gx)+dot(gy,gy)));
  /* 主角外圍的白邊＋黑邊 */
  float m=0.,n=0.;for(int i=0;i<12;i++){float g=float(i)*.5236;vec2 v=vec2(cos(g),sin(g))*px*d;m=max(m,1.-texture2D(t,u+v*8.).a);n=max(n,1.-texture2D(t,u+v*4.).a);}
  float out1=step(.5,al);c=mix(c,vec3(.07,.04,.12),e*.92);c=mix(c,vec3(1.),step(.5,m)*out1);c=mix(c,vec3(.07,.04,.12),step(.5,n)*out1);
  gl_FragColor=vec4(c,1.);}`});this.cs=new THREE.Scene();this.cs.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.cm))};
POST.r4={};POST.comic=function(c,w,h,key='B'){if(!this.cm)this.comicInit();const m=this.cm.uniforms,q=ren.getPixelRatio();let R3=this.r4[key];if(!R3||R3.width!==w||R3.height!==h){if(R3)R3.dispose();R3=this.r4[key]=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,samples:lowEnd?0:4})}m.t.value=R3.texture;m.r.value.set(w,h);m.d.value=Math.max(1,w/760);uBr.value=.25;ren.setRenderTarget(R3);ren.render(scene,c);uBr.value=1;ren.setRenderTarget(null);ren.setViewport(0,0,w/q,h/q);ren.render(this.cs,this.cam);ren.setViewport(0,0,V.w,V.h)};
/* 筆刷形狀的特效貼圖 */
const fxTex=(w,h,f)=>{const c=mk(w,h);f(c.getContext('2d'),seeded(77));const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t};
const white=r=>`rgb(${235+r()*20|0},${235+r()*20|0},${235+r()*20|0})`;
const dabT=fxTex(128,128,(c,q)=>{for(let i=0;i<13;i++)daub(c,64+(q()-.5)*34,64+(q()-.5)*34,q()*3,40+q()*30,13+q()*12,white,.6,q)});
const ringT=fxTex(256,256,(c,q)=>{c.lineCap='butt';for(let i=0;i<34;i++){const r=88+i*1.05,a=q()*6;c.globalAlpha=.3+q()*.6;c.strokeStyle='#fff';c.lineWidth=1+q()*2;c.beginPath();c.arc(128,128,r,a,a+2.6+q()*3.4);c.stroke()}});
const swishT=fxTex(256,256,(c,q)=>{for(const o of[0,Math.PI])for(let i=0;i<22;i++){c.globalAlpha=.35+q()*.6;c.strokeStyle='#fff';c.lineWidth=.8+q()*1.8;c.beginPath();c.arc(128,128,100+i*1.05,o+.1+q()*.35,o+1.1+q()*.55);c.stroke()}});

/* ───────── 3D：建模工具（x=長、z=寬、y=高，桌面是 y=0） ───────── */
const FL=880; // 桌面到地板的高度
const V3=(x,y,z)=>new THREE.Vector3(x,y,z);
const M_VC=toon({vertexColors:true},{c:1}), M_TAB=toon({vertexColors:true},{s:430}), M_ENV=toon({vertexColors:true},{s:760,k:1.25}), M_LEAD=toon({color:'#ffffff'},{s:60,c:1});
const INKB=inkMat(3.7,1,1), INK1=inkMat(1.9,1), INK2=inkMat(2.7,1), INK3=inkMat(4.2), INK4=inkMat(8);
const rrect=(w,d,r)=>{const s=new THREE.Shape(),x=-w/2,y=-d/2;r=Math.min(r,w/2-.01,d/2-.01);s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+d-r);s.quadraticCurveTo(x+w,y+d,x+w-r,y+d);s.lineTo(x+r,y+d);s.quadraticCurveTo(x,y+d,x,y+d-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s};
const pshape=p=>{const s=new THREE.Shape();p.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();return s};
const extrude=(s,h,b=1.2,cs=4)=>{b=Math.min(b,h/2-.05);const g=new THREE.ExtrudeGeometry(s,{depth:h-2*b,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:1,curveSegments:cs});g.rotateX(Math.PI/2);g.translate(0,h-b,0);return g};
/* 零件收集器：把許多小零件合併成一個上色模型，並算好描邊用的平滑法線 */
class Kit{
 constructor(){this.L=[];this.m=new THREE.Matrix4()}
 at(x,y,z,ry,fn,rx=0,rz=0){const o=this.m.clone(),t=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz,'YXZ'));t.setPosition(x,y,z);this.m.multiply(t);fn();this.m.copy(o);return this}
 add(g,col){if(g.index)g=g.toNonIndexed();g.applyMatrix4(this.m);this.L.push([g,new THREE.Color(col)]);return this}
 box(w,h,d,col,x=0,y=0,z=0){const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y+h/2,z);return this.add(g,col)}
 rb(w,d,h,r,col,x=0,y=0,z=0,b=1.2,cs=4){const g=extrude(rrect(w,d,r),h,b,cs);g.translate(x,y,z);return this.add(g,col)}
 pr(p,h,col,x=0,y=0,z=0,b=1.2){const g=extrude(pshape(p),h,b);g.translate(x,y,z);return this.add(g,col)}
 cy(r0,r1,h,col,x=0,y=0,z=0,n=18){const g=new THREE.CylinderGeometry(r1,r0,h,n);g.translate(x,y+h/2,z);return this.add(g,col)}
 cx(r0,r1,l,col,x=0,y=0,z=0,n=14){const g=new THREE.CylinderGeometry(r1,r0,l,n);g.rotateZ(-Math.PI/2);g.translate(x,y,z);return this.add(g,col)}
 sp(r,col,x=0,y=0,z=0,sx=1,sy=1,sz=1,n=14){const g=new THREE.SphereGeometry(r,n,Math.ceil(n*.7));g.scale(sx,sy,sz);g.translate(x,y,z);return this.add(g,col)}
 tor(R,r,col,x=0,y=0,z=0,n=26,m=8){const g=new THREE.TorusGeometry(R,r,m,n);g.rotateX(Math.PI/2);g.translate(x,y,z);return this.add(g,col)}
 bar(a,b,r,col,n=8,r2=r){const A=V3(...a),B=V3(...b),l=A.distanceTo(B),g=new THREE.CylinderGeometry(r2,r,l,n);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0,1,0),B.clone().sub(A).normalize()));g.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);return this.add(g,col)}
 frame(p,h,r,col){const w=i=>r*(.5+1.15*Math.abs(Math.sin(i*2.7+p.length+h)));for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];this.bar([a[0],r,a[1]],[b[0],r,b[1]],w(i),col,5,w(i+3)).bar([a[0],h-r,a[1]],[b[0],h-r,b[1]],w(i+5),col,5,w(i+1)).bar([a[0],0,a[1]],[a[0],h,a[1]],w(i+2),col,5,w(i+7))}return this}
 build(mat=M_VC,ink=INK1,shadow=true){
  const G=new THREE.Group();if(!this.L.length)return G;let n=0;for(const[g]of this.L)n+=g.attributes.position.count;
  const P=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3),S=ink?new Float32Array(n*3):null;let o=0;
  for(const[g,c]of this.L){const p=g.attributes.position.array,q=g.attributes.normal.array,k=p.length/3;P.set(p,o*3);N.set(q,o*3);for(let i=0;i<k;i++){C[(o+i)*3]=c.r;C[(o+i)*3+1]=c.g;C[(o+i)*3+2]=c.b}
   if(ink){const m=new Map(),key=i=>(p[i*3]*20|0)+','+(p[i*3+1]*20|0)+','+(p[i*3+2]*20|0);for(let i=0;i<k;i++){const K=key(i);let e=m.get(K);if(!e)m.set(K,e=[[],[0,0,0]]);const nx=q[i*3],ny=q[i*3+1],nz=q[i*3+2];if(!e[0].some(v=>v[0]*nx+v[1]*ny+v[2]*nz>.98)){e[0].push([nx,ny,nz]);e[1][0]+=nx;e[1][1]+=ny;e[1][2]+=nz}}
    for(let i=0;i<k;i++){const e=m.get(key(i))[1],l=Math.hypot(...e)||1;for(let a=0;a<3;a++)S[(o+i)*3+a]=e[a]/l}}
   o+=k;g.dispose()}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('normal',new THREE.BufferAttribute(N,3));g.setAttribute('color',new THREE.BufferAttribute(C,3));if(S)g.setAttribute('sn',new THREE.BufferAttribute(S,3));
  const a=new THREE.Mesh(g,mat);a.castShadow=shadow;a.receiveShadow=true;G.add(a);if(ink)G.add(new THREE.Mesh(g,ink));this.L=[];return G}
}
/* 貼紙／標籤：用 2D 畫布畫好，貼在水平面上（ry=水平旋轉） */
function decal(w,d,x,y,z,draw,o={}){
 const s=Math.min(o.s||5,900/Math.max(w,d)),c=mk(w*s,d*s),g=c.getContext('2d');g.scale(c.width/w,c.height/d);g.translate(w/2,d/2);g.lineCap=g.lineJoin='round';draw(g);
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;const G=new THREE.PlaneGeometry(w,d);if(!o.up)G.rotateX(-Math.PI/2);
 const m=new THREE.Mesh(G,(o.basic?q=>new THREE.MeshBasicMaterial(q):q=>toon(q,{k:.45,c:1}))({map:t,transparent:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,depthWrite:false}));m.position.set(x,y,z);m.rotation.y=o.ry||0;m.renderOrder=o.ro||3;m.receiveShadow=true;m.userData.own=1;return m;
}
const glassMat=(col,op)=>{const m=toon({color:col,transparent:true,opacity:op,depthWrite:false},{c:1});m.userData.own=1;return m};
function shell3(geo,col,op,ro=2){const m=new THREE.Mesh(geo,glassMat(col,op));m.renderOrder=ro;m.castShadow=false;return m}
const free3=g=>g.traverse(o=>{if(o.geometry)o.geometry.dispose();const m=o.material;if(m&&(m.userData.own||o.userData.own)){if(m.map&&!m.userData.shared)m.map.dispose();m.dispose()}});

/* ───────── 筆芯盒立體模型 ───────── */
const THICK={double:22,bulk:30,armor:22,tube:40,skate:22,steel:20,rust:26,twist:30,stream:24,pen:22};
const hOf=b=>THICK[LEAD_BOX_TYPES[b.k].p]||22;
/* ═════════【戰損】外觀：裂痕、歪蓋、缺角、膠帶 ═════════
 * 只加在模型上，不影響任何物理數值。stage 1＝輕損、2＝重損；seed 決定裂痕長在哪裡。
 * o：{b,K,B,W,D,ph 頂面高度,open,edge 蓋子內緣,A,P 盒身零件,CA,CP 蓋子零件,lc 筆芯顏色}
 */
const TAPE_C='#f3dd8c';
function damageCase(G,stage,seed,o){
 const{K,B,W,D,ph,open,edge,A,P,CA,CP,lc}=o,q=seeded(seed*7919+101);for(let i=0;i<5;i++)q();const r=(a,b)=>a+q()*(b-a),pen=K.p==='pen',cyl=K.p==='tube'?20:pen?D/2-1:0,cz=K.p==='skate'?-9:0,zd=K.p==='skate'?40:cyl?cyl*1.86:D-2;
 let x0=-W/2+5,x1=W/2-6;if(pen)x1=W/2-48;if(edge!==null){if(pen)x0=edge+3;else x1=edge-3}const L=x1-x0;
 /* 蓋子：整顆轉歪、往外滑開 */
 const t1=r(4,6),t2=r(10,14),o1=r(2,3),sg=q()<.5?-1:1,ang=(stage===1?t1:t2)*(K.p==='rust'?.35:1)*sg*Math.PI/180,out=stage===1?o1:5;
 if(CA.L.length){let a=1e9,b=-1e9;for(const[g]of CA.L){g.computeBoundingBox();a=Math.min(a,g.boundingBox.min.x);b=Math.max(b,g.boundingBox.max.x)}
  const c=(a+b)/2,cap=new THREE.Group();for(const m of[CP.build(M_VC,null),CA.build(M_VC,INKB)]){m.position.x=-c;cap.add(m)}cap.position.set(c+(pen?-out:out),0,0);cap.rotation.y=ang;G.add(cap)}
 /* 圖層貼在盒面上；圓管就跟著彎 */
 const lay=(y,ro,draw)=>{const m=decal(W,zd,0,cyl?0:ph+y,cz,draw,{ro});if(cyl){m.geometry.dispose();const g=m.geometry=new THREE.PlaneGeometry(W,zd,1,16).rotateX(-Math.PI/2),p=g.attributes.position,R=cyl+y*.6;for(let i=0;i<p.count;i++)p.setY(i,cyl+Math.sqrt(Math.max(0,R*R-p.getZ(i)**2)));g.computeVertexNormals()}G.add(m)};
 const hz=zd/2,rgb=new THREE.Color(B.body),night=rgb.r*.3+rgb.g*.59+rgb.b*.11<.09,S=[];
 /* 一道折線：從 x,z 往 a 的方向走，越來越細 */
 const zig=(x,z,a,l,w,n=5)=>{const p=[[x,z]];for(let i=1;i<=n;i++){const k=l/n*r(.8,1.2),t=a+(i%2?1:-1)*r(.35,.75);x+=Math.cos(t)*k;z+=Math.sin(t)*k;p.push([x,z])}S.push([p,w])};
 const n=q()<.5?2:3;for(let i=0;i<n;i++){const s=(i+(seed&1))%2?-1:1;zig(x0+L*(i+r(.35,.65))/n,s*hz,-s*Math.PI/2+r(-.55,.55),zd*r(.62,.86),cyl?2.6:3.4)}
 const holes=[];
 if(stage===2){
  const mx=x0+L*r(.27,.33),mz=r(-.08,.08)*zd,rx=Math.min(L*.4,40),N=8,ray=[];
  for(let i=0;i<N;i++){const a=(i+r(-.25,.25))/N*TAU,k=r(.8,1.08),p=[[mx,mz]];for(const f of[.36,.7,1])p.push([mx+Math.cos(a+r(-.16,.16))*rx*f*k,mz+Math.sin(a+r(-.16,.16))*hz*.92*f*k]);ray.push(p);S.push([p,cyl?2.8:4,1])}
  for(const f of[1,2])for(let i=0;i<N;i++){if(q()<.14)continue;const a=ray[i][f],b=ray[(i+1)%N][f];S.push([[a,[(a[0]+b[0])/2*.93+mx*.07,(a[1]+b[1])/2*.93+mz*.07],b],f===1?3:2.4,1])}
  const two=q()<.65?2:1;for(let i=0;i<two;i++){const s=K.p==='skate'||(seed>>1&1)^i?-1:1;holes.push([clamp(x0+L*(i?r(.12,.26):r(.72,.86)),-W/2+16,W/2-16),s])}}
 const T=holes.map(([x,s])=>{const k=cyl?.72:1,z=s*(cyl?hz*.86:hz+1.5),d=(cyl?.5:.36)*Math.min(zd,46);return[[x-11*k,z],[x+10*k,z],[x+r(-3,4),z-s*d]]});
 lay(1.7,6,c=>{
  if(night){c.strokeStyle='#e9dfc8c0';for(const[p,w]of S){c.lineWidth=w+2;line(c,...p)}}
  c.strokeStyle='#120b10';for(const[p,w]of S)for(let i=1;i<p.length;i++){c.lineWidth=Math.max(1,w*(1-.72*(i-1)/(p.length-1)));line(c,p[i-1],p[i])}
  c.save();c.translate(1,1);c.strokeStyle='#ffffffd8';for(const[p,,web]of S){c.lineWidth=web?.5:.85;line(c,...p)}c.restore();
  if(edge!==null&&!open&&K.p!=='rust'){const d=pen?-1:1,s=Math.sin(ang)*hz;c.fillStyle='#120b10';poly(c,[[edge-d*1.5,-hz],[edge-d*1.5,hz],[edge+d*(out+2)+s,hz],[edge+d*(out+2)-s,-hz]]);c.fill()} // 蓋子滑開後露出的縫
  if(cyl)for(const t of T){poly(c,t);c.fillStyle='#120b10';c.fill();c.lineWidth=2.4;c.strokeStyle='#000';c.stroke()}});
 /* 缺角：深色破洞＋露出來的筆芯 */
 T.forEach((t,i)=>{const[x,s]=holes[i];if(!cyl)P.pr(t.map(([a,b])=>[a,b+cz]),ph+2.4,'#170d14',0,-.1,0,.3);
  for(let j=0,m=2+(q()<.5?1:0);j<m;j++){const c=lc(j+i),a=x-5+j*5+r(-1,1),z=cz+s*(hz-(cyl?4:10)),dx=r(-6,6);P.bar([a,cyl?ph*.86:ph+3.4,z-s*2],[a+dx,ph*r(.62,.95),cz+s*(D/2+r(8,16))],1.7,c==='#22242b'||c==='#111'?'#59606e':c,6)}
  holes[i]=[x,cz+s*D/2]});
 /* 快散架了，用膠帶黏住 */
 if(stage===2&&!open){const m=x0+L*r(.68,.74),a0=r(.36,.56),ts=q()<.75?[a0,-a0*r(.8,1.1)]:[a0];
  lay(2.9,8,c=>{for(const a of ts){c.save();c.translate(m,0);c.rotate(a);const h=hz/Math.cos(a)+9,w=cyl?5.5:7.5;poly(c,[[-w,-h],[w,-h],[w,h],[-w,h]]);c.fillStyle='#f6e39ac4';c.fill();c.lineWidth=2.1;c.strokeStyle='#4a3512d0';c.stroke();c.fillStyle='#ffffff70';c.fillRect(-w+2,-h,2.4,h*2);c.restore()}});
  if(!cyl)for(const a of ts)for(const s of[-1,1]){const g=new THREE.BoxGeometry(15.5/Math.cos(a),ph*.72,1.2);g.translate(m-Math.tan(a)*s*hz,ph*.64+2,cz+s*(zd/2+2));G.add(shell3(g,TAPE_C,.8,7))}}
 G.userData.holes=holes}
function caseModel(b,open,stage=0,seed=0){ // 【戰損】stage、seed
 const K=LEAD_BOX_TYPES[b.k],B=colorsOf(b),W=K.w,D=K.h,H=hOf(b),G=new THREE.Group(),A=new Kit(),P=new Kit(),CA=new Kit(),CP=new Kit()/*【戰損】蓋子另外收，才能單獨歪 */,ld=K.ld||'#22242b',lc=i=>Array.isArray(ld)?ld[i%ld.length]:ld;
 const rect=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
 /* 透明盒：外殼 + 稜邊 + 兩層筆芯 + 蓋子 */
 const clear=(x,z,w,d,h,o={})=>{
  const cw=o.cw||w*.27,ed=dark(B.body,.42),n=o.n||Math.max(4,Math.round(d/5.6));
  P.at(x,0,z,0,()=>P.frame(rect(0,0,w,d),h,.95,ed));
  const g=extrude(rrect(w,d,2),h,.4,2);g.translate(x+w/2,0,z+d/2);G.add(shell3(g,lite(B.body,.12),o.op||.46));
  const f=new THREE.BoxGeometry(w-3,1.2,d-3);f.translate(x+w/2,1.2,z+d/2);G.add(shell3(f,B.body,.5,1));
  if(!open){for(let l=0;l<2;l++)for(let i=0;i<n;i++)P.cx(1.35,1.35,w-cw-13-(i*7%5),lc(i),x+4+(w-cw-10)/2,4+l*(h-11)*.62,z+4+(d-8)*(i+.5)/n,5);
   if(!o.nocap){CA.rb(cw,d+1.8,h+1.8,3,B.cap,x+w-cw/2,-.2,z+d/2,1);for(let i=0;i<4;i++)CP.box(1.6,1.3,d-10,dark(B.cap,.32),x+w-cw+7+i*5,h+1.3,z+d/2)}}
 };
 const X=-W/2,Z=-D/2;let top=H+.5;
 const lab=(w,d,x,z,fn,o)=>G.add(decal(w,d,x,top+(o&&o.y||0),z,fn,o));
 const T2=(t,w=46,d=D-12,x=3,z=0,o={})=>lab(w,d,x,z,c=>tag(c,-w/2,-d/2,w,d,t,o));
 /* 不透明款：整面圖案貼在實心盒上 */
 const solidTop=(col,r=5,h=H)=>{if(K.s==='box')A.rb(W,D,h,r,col,0,0,0,1.6);else A.pr(verts(K),h,col,0,0,0,1.6);G.add(decal(W-1,D-1,0,h+.35,0,c=>{PAINT[K.p](c,K,B,{open})},{s:6}))};
 switch(K.p){
 case'clear':clear(X,Z,W,D,H);if(K.lab===0)lab(50,36,0,0,c=>{txt(c,'0.5',-2,-8,'italic 900 17px Arial',B.cap);txt(c,'2B',0,9,'italic 900 20px Arial',B.cap)});else T2(K.t,W<100?34:46);break;
 case'frost':clear(X,Z,W,D,H,{op:.8});break;
 case'budget':clear(X,Z,W-8,D,H,{nocap:1,cw:34});if(!open)CA.at(W/2-15,0,0,.09,()=>CA.rb(30,D+2,H+2,5,B.cap));lab(50,30,-12,0,c=>{rr(c,-23,-13,46,26,8);c.fillStyle='#fff8e4';c.fill();c.strokeStyle='#c8302a';c.lineWidth=2;c.stroke();txt(c,'福利社',0,-4,'700 12px '+KAI,'#c8302a');txt(c,'10 元',0,8,'700 9px '+SANS,'#c8302a')});break;
 case'double':clear(X,Z,W,D/2-1,H);clear(X,1,W,D/2-1,H);for(const s of[-1,1])T2(K.t,36,D/2-12,16,s*D/4);A.rb(24,D+3,H+3,2,'#e6eef0',-13,0,0);G.add(decal(22,D,-13,H+3.4,0,c=>{c.rotate(Math.PI/2);txt(c,'段考必勝',0,0,'700 14px '+KAI,'#b0302a')}));break;
 case'stream':{const s=rrect(W,D,D*.46),g=extrude(s,H,2.4,8);G.add(shell3(g,lite(B.body,.2),.55));const pts=s.getPoints(8).map(p=>[p.x*.985,p.y*.985]);pts.pop();P.frame(pts.filter((_,i)=>i%2===0),H,.9,dark(B.body,.45));if(!open){for(let l=0;l<2;l++)for(let i=0;i<5;i++)P.cx(1.35,1.35,70,lc(i),-20,6+l*8,-11+i*5.5,5);CA.at(W/2-24,0,0,0,()=>CA.rb(48,D+2,H+2,20,B.cap,0,0,0,2.6));CA.rb(24,18,3,8,dark(B.cap,.1),W/2-24,H+1,0)}lab(52,16,-26,0,c=>txt(c,'STREAM',0,1,'italic 800 12px Arial','#33383d'));break}
 case'pen':{const r=D/2-1,c0=-W/2,op=G;const g=new THREE.CylinderGeometry(r,r,W-78,6);g.rotateZ(-Math.PI/2);g.translate(-6,r,0);G.add(shell3(g,lite(B.body,.15),.55));for(let i=0;i<6;i++){const a=i/6*TAU;P.bar([-6-(W-78)/2,r+Math.cos(a)*r,Math.sin(a)*r],[-6+(W-78)/2,r+Math.cos(a)*r,Math.sin(a)*r],.8,dark(B.body,.45),5)}
  if(!open){for(let i=0;i<5;i++)P.cx(1,1,W-90,ld,-6,r-5+i%3*4,-6+i*3,5);CA.cx(r+1,r+1,36,B.cap,c0+18,r,0,12);for(let i=0;i<3;i++)CP.cx(r+1.6,r+1.6,2,dark(B.cap,.35),c0+10+i*7,r,0,12)}
  A.cx(r,3.2,34,lite(B.body,.35),W/2-28,r,0,6);A.cx(3,1.6,12,'#c5ccd1',W/2-6,r,0,8);top=r*2+.4;lab(50,15,-6,0,c=>{rr(c,-24,-7,48,14,2);c.fillStyle='#fffef8';c.fill();txt(c,'0.3mm',0,.5,'900 13px Arial','#1f3f78')},{s:7});break}
 case'skate':A.at(-18,0,17,0,()=>{A.rb(96,24,18,11,'#f2f5f6',0,0,0,2)});for(const x of[-50,12]){A.cy(10,10,4,'#7cc0e8',x,18,17,16);P.cy(4,4,5,'#ffffff',x,18,17,10)}P.L.length;clear(X,Z,W,42,H,{});T2(K.t,44,30,0,Z+21);break;
 case'armor':{clear(X,Z,W,40,H);T2(K.t,40,28,-1,Z+20);A.at(-8,0,D/2-15,0,()=>{A.rb(92,28,24,4,'#fbf8f0');A.rb(64,29.4,25.2,3,'#2760c4',14,-.4,0);});G.add(decal(60,24,6,25.4,D/2-15,c=>txt(c,'橡皮擦',0,1,'700 17px '+KAI,'#fff')));for(const x of[-38,24]){A.at(x,0,0,.05,()=>{A.box(3.6,2.6,D+3,'#d59a4a',0,24.6,0);A.box(3.6,25,2.4,'#d59a4a',0,0,D/2+.4);A.box(3.6,25,2.4,'#d59a4a',0,0,-D/2-.4)})}break}
 case'bulk':clear(X,Z,W,D,H,{cw:34,n:11});P.box(W-40,H-4,1.6,dark(B.body,.25),-16,2,0);lab(66,40,-4,0,c=>{rr(c,-32,-19,64,38,3);c.fillStyle='#fffef8';c.fill();c.strokeStyle='#274a78';c.lineWidth=1.4;c.stroke();txt(c,'100',0,-4,'italic 900 25px Arial','#274a78');txt(c,'支入超值包',0,13,'700 9px '+SANS,'#274a78')});break;
 case'rainbow':clear(X,Z,W,D,H,{n:12,op:.34});lab(42,32,0,0,c=>{rr(c,-20,-15,40,30,3);c.fillStyle='#fffffff0';c.fill();txt(c,'彩虹',0,-5,'700 16px '+KAI,'#8a4fd0');txt(c,'12 色',0,9,'700 9px '+SANS,'#e23b3b')});break;
 case'worn':clear(X,Z,W,D,H);T2('2B',42,D-16,6,0,{bg:'#e9e2cc'});for(const[x,a]of[[-34,.45],[-28,-.4],[36,.1]])A.at(x,0,0,a,()=>{const l=D/Math.cos(a)+2;A.box(17,1.8,l,'#d8bd86',0,H+1,0);A.box(17,H+1.5,1.6,'#c9ab70',0,0,l/2);A.box(17,H+1.5,1.6,'#c9ab70',0,0,-l/2)});break;
 case'tube':{const r=20;top=r*2+.3;A.cx(r,r,W-44,B.body,-20,r,0,20);A.sp(r,B.body,-W/2+22,r,0,.95,1,1,18);P.cx(r+.5,r+.5,22,B.cap,W/2-50,r,0,20);if(!open){CA.cx(r+2,r+2,37,B.cap,W/2-19,r,0,20);for(let i=0;i<12;i++){const a=i/12*TAU;CP.at(W/2-19,r+Math.cos(a)*(r+1.6),Math.sin(a)*(r+1.6),0,()=>CP.box(30,1.6,3,dark(B.cap,.3),0,-.8,0),a)}}else P.cx(r-3,r-3,3,'#0b0c0e',W/2-37,r,0,18);lab(22,20,W/2-50,0,c=>{c.rotate(-Math.PI/2);txt(c,'2.0',0,1,'900 13px Arial','#1b1b1e')},{y:.6});lab(54,16,-28,0,c=>txt(c,'重型工程',0,1,'700 13px '+KAI,'#f0c02c'));break}
 case'twist':solidTop(B.body,5);if(!open){CA.cx(D/2+1,D/2+1,38,B.cap,W/2-20,H/2+4,0,16);for(let i=0;i<14;i++){const a=i/14*TAU;CP.at(W/2-20,H/2+4+Math.cos(a)*(D/2+1.2),Math.sin(a)*(D/2+1.2),0,()=>CP.box(32,1.6,3,'#4a4d53',0,-.8,0),a)}}A.rb(9,D+2,H+2,4,'#d8a634',24,-.4,0);break;
 case'steel':solidTop(B.body,4);if(!open)CA.rb(36,D+.6,H+1.4,4,lite(B.cap,.1),W/2-18,-.2,0);for(const[x,z]of[[-1,-1],[-1,1],[1,-1],[1,1]]){(x>0&&!open?CP:P).cy(3.2,2.6,1.8,'#767d84',x*(W/2-8),H+(x>0&&!open?1.2:0),z*(D/2-8),8)}break;
 case'rust':solidTop(B.body,9);if(!open){CA.rb(W+2.4,D+2.4,9,10,dark(B.body,.12),0,H-11,0,1.4);}break;
 case'gold':solidTop(B.body,4);if(!open){CA.rb(34,D+1.4,H+1.6,3,B.cap,W/2-17,-.2,0);for(const x of[0,6,12])CP.box(1.8,1.4,D-18,dark(B.cap,.35),W/2-24+x,H+1.2,0)}break;
 default:solidTop(B.body,6);if(!open)CA.rb(22,D+1.2,H+1.4,5,B.cap,W/2-11,-.2,0)}
 /* 改造零件 */
 const by=K.p==='armor'?25:K.p==='double'?H+3:H;
 /*【零件】依照每個部位的等級畫出外觀 */
 let edge=null;if(stage)for(const[g]of CA.L){g.computeBoundingBox();const v=K.p==='pen'?g.boundingBox.max.x:g.boundingBox.min.x;edge=edge===null?v:K.p==='pen'?Math.max(edge,v):Math.min(edge,v)}if(K.p==='rust')edge=null; // 【戰損】蓋子內緣
 const CK=stage&&!open&&K.p!=='pen'?CA:A,ph=Math.max(top,by),[p0,p1,p2,p3,p4]=b.p,wrap=(x,w,col,side,t=1.8)=>{CK.box(w,t,D+3.4,col,x,ph+.2,0);for(const s of[-1,1])CK.box(w,ph+1,1.8,side||col,x,0,s*(D/2+1))};
 if(p0===1)for(const x of[W*.18,W*.27,W*.36])wrap(x,9,'#24262e','#17181f');
 if(p0===2){CK.rb(9,D+7,ph+5,3,'#d5dce1',W/2+2,-1,0,1.6);(CK===CA?CP:P).box(2,ph-6,D-10,'#ffffff',W/2+7,4,0);for(let i=0;i<4;i++)wrap(W/2-9-i*7,2.6,i%2?'#f4f7f9':'#aeb8bf','#c3ccd2',3)}
 if(p1){const e=p1===1?'#ffffff':'#a8743c',v=verts(K).map(([x,y])=>[x*(1+9/W),y*(1+9/D)]);A.pr(v,4,e,0,-.2,0,.6);if(p1===1)for(const s of[-1,1])P.box(W*.7,1.2,1.4,'#8fd0f0',0,1.4,s*(D/2+4));else{const q=seeded(3);for(let i=0;i<60;i++){const s=q()<.5?-1:1;P.box(1.7,2,1.7,i%3?'#5a3612':'#d9a868',(q()-.5)*(W+6),1.2+q()*1.6,s*(D/2+4.2))}}}
 if(p2===1){A.cx(4.4,4.4,W*.5,'#7f8a94',-W*.1,ph+4,0,6);for(const x of[-W*.35,W*.15])A.cx(6.6,6.6,6,'#d5dce1',x,ph+4,0,6);P.box(W*.44,.9,1.6,'#f2f6f8',-W*.1,ph+8,0)}
 if(p2===2){A.cx(4.6,4.6,W*.5,'#8fe6f6',-W*.1,ph+4,0,10);for(let i=0;i<4;i++)P.cy(1.9,1.9,.8,'#123a4a',-W*.28+i*W*.12,ph+8.4,0,10);for(const x of[-W*.35,W*.15])P.cx(5.4,5.4,2.4,'#2a7f98',x,ph+4,0,10)}
 if(p3)for(const x of[-1,1])for(const z of[-1,1]){if(p3===1)A.at(x*(W/2-3),0,z*(D/2-3),0,()=>{A.rb(18,18,ph+3,5,'#fbf8f0',0,-.2,0,2);A.rb(18.8,18.8,(ph+3)*.45,5,'#2a63cc',0,-.3,0,1)});
  else A.at(x*(W/2-4),0,z*(D/2-4),0,()=>{A.pr([[-x*13,z*5],[x*13,z*13],[x*5,-z*13]].sort(()=>0),ph+2.4,'#dfe6ea',0,-.2,0,.8);P.pr([[-x*8,z*4],[x*11,z*11],[x*3,-z*2]],.9,'#ffffff',0,ph+2.3,0,0)})}
 if(p4===1)for(const s of[-1,1]){A.at(-W/2-2,ph*.5,s*7,0,()=>{A.pr([[14,0],[-30,-s*2],[-20,s*24]],1.8,'#ffffff',0,0,0,.3);P.box(34,.8,1.2,'#9ec8e6',-9,2.2,s*2)},s*-.42,0);A.at(-W/2-6,ph*.5,s*3,0,()=>A.pr([[12,0],[-24,0],[-28,s*9]],1.8,'#d9ecf8',0,0,0,.3),s*1.1,0)}
 if(p4===2){for(const s of[-1,1]){A.bar([-W/2+8,ph*.6,s*(D*.36)],[-W/2-20,ph*.6+5,s*(D*.5+4)],3.6,'#33383e',7);A.cy(5,5,6,'#ffcf2e',-W/2-20,ph*.6+3,s*(D*.5+4),12)}A.bar([-W/2-20,ph*.6+6,-(D*.5+4)],[-W/2-20,ph*.6+6,D*.5+4],2.6,'#ff4a4a',7);for(const s of[-1,1])A.bar([-W/2-20,ph*.6+6,s*(D*.5+4)],[-W/2+4,ph*.6+4,0],2.2,'#ff7a5a',6)}
 const ty=ph+1;
 if(b.st)G.add(decal(32,32,-W*.36,ty+.4,K.p==='armor'?-D*.2:D>60?-D*.18:0,c=>{const s=Math.min(1,D/40);c.rotate(-.12);c.scale(s,s);c.drawImage(stickImg(b.st),-17.5,-17.5,35,35)},{ro:5}));
 if(b.name&&K.p!=='fan')G.add(decal(62,13,-W/2+34,ty+.3,D/2-8,c=>{c.font='700 11px '+KAI;const w=c.measureText(b.name).width+8;rr(c,-30,-6,w,12,1.5);c.fillStyle='#fffef4';c.fill();c.strokeStyle='#4aa0d8';c.lineWidth=1;c.stroke();c.fillStyle='#1c1c20';c.textAlign='left';c.textBaseline='middle';c.fillText(b.name,-26,.5)},{ro:5}));
 if(stage)damageCase(G,stage,seed,{K,B,W,D,ph,open,edge,A,P,CA,CP,lc});else{A.L.push(...CA.L);P.L.push(...CP.L)} // 【戰損】
 G.add(P.build(M_VC,null));G.add(A.build(M_VC,INKB));return G;
}

/* ───────── 障礙物立體模型 ───────── */
const H3={workbook:34,exam_stack:17,rollpen:16,eraserS:26,rulerS:5,binder:44,stack:11,dish:20,weight:58,lip:14,lipS:14,cord:18,usb:12,eraser:26,eraserG:26,ruler:5,books:54,pball:62,tin:24,tray:20,tri:5,palette:8,brush:14,tape:28,flask:74,compass:14,chalk:18,cable:26,phone:9,redpen:16,clipbox:32,pcase:44,mark:4,note:16,corr:26,clip:34,clock:44,bigtin:32,jar:48,peg:16,cap:12,chop:10,milk:48,pad:32,kboard:22,can:70,headset:30,whisky:108,beer:106,opener:10,nuts:26,plate:22,soup:30,soy:70,pepper:52,tissue:58,spoon:12,tile:24,dice:19,wind:10,chips:39,lipW:17,mic:44,remote:20,cup:66,bucket:72,lipK:12};
const O3={
 eraser(A,P,G,s){const g=s==='eraserG',w=g?100:112,d=g?48:50;A.rb(w,d,26,7,'#fbf8f0',0,0,0,2.4);A.rb(w-34,d+2,27.4,2,g?'#2a9168':'#2a63cc',17.5,-.4,0,.8);G.add(decal(w-36,d,17,27.4,0,c=>txt(c,g?'軟橡皮':'橡皮擦',0,1,'700 22px '+KAI,'#fff')))},
 ruler(A,P,G){const g=extrude(rrect(304,46,3),5,.8);G.add(shell3(g,'#c4ecec',.6));P.frame([[-152,-23],[152,-23],[152,23],[-152,23]],5,.9,'#4b8088');G.add(decal(304,46,0,5.4,0,OD.ruler))},
 tri(A,P,G){const v=OB.tri.p[0],s=pshape(v),h=new THREE.Path();[[-56,-22],[-56,40],[28,40]].forEach(([x,y],i)=>i?h.lineTo(x,y):h.moveTo(x,y));h.closePath();s.holes.push(h);G.add(shell3(extrude(s,5,.6),'#f6c86a',.72));P.frame(v,5,1,'#8a5f18');P.frame([[-56,-22],[28,40],[-56,40]],5,.8,'#8a5f18');G.add(decal(192,160,0,5.4,0,c=>{c.strokeStyle='#6a4610';for(let i=0;i<=26;i++){c.lineWidth=i%5?.9:1.5;line(c,[-78+i*6,64],[-78+i*6,64-(i%5?7:13)])}}))},
 books(A,P,G){const bk=(w,d,h,c,y,ry)=>A.at(0,y,0,ry,()=>{A.rb(w,d,3,3,c,0,0,0,.6);A.box(w-10,h-6,d-8,'#f4ecd4',2,3,0);for(let i=1;i<4;i++)P.at(0,0,0,ry,()=>{});A.rb(w,d,3,3,c,0,h-3,0,.6);A.box(5,h,d,dark(c,.12),-w/2+2,0,0)});bk(212,146,30,'#2d8a86',0,0);bk(196,132,24,'#e0c98c',30,.05);G.add(decal(110,50,4,54.6,-10,c=>{rr(c,-52,-22,104,44,2);c.fillStyle='#fffdf2';c.fill();c.strokeStyle='#7a6231';c.lineWidth=1.4;c.stroke();txt(c,'數學習作',0,-6,'700 20px '+KAI,'#3a2d14');txt(c,'五年二班',0,12,'700 11px '+KAI,'#3a2d14')},{ry:.05}))},
 pball(A){const g=new THREE.IcosahedronGeometry(36,2),p=g.attributes.position,m=new Map();for(let i=0;i<p.count;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(1)).join();if(!m.has(k))m.set(k,.8+seeded(k.length*97+i*31)()*.32);const s=m.get(k);p.setXYZ(i,p.getX(i)*s,p.getY(i)*s*.9,p.getZ(i)*s)}g.computeVertexNormals();g.translate(0,31,0);A.add(g,'#f7f5ee')},
 tin(A,P){A.rb(132,86,22,12,'#aab1b7',0,0,0,2.4);A.rb(134,88,10,13,'#c6ccd1',0,14,0,2);P.rb(106,60,1.6,8,'#dfe4e7',0,23.4,0,.6)},
 tray(A,P){A.rb(132,86,5,12,'#7f878e');for(const[w,d,x,z]of[[118,5,0,-40],[118,5,0,40],[5,66,-63,0],[5,66,63,0]])A.box(w,16,d,'#98a0a6',x,4,z);for(const x of[-61,61])for(const z of[-38,38])A.cy(5,5,16,'#98a0a6',x*.98,4,z*.98,10);P.box(112,1,70,'#59616a',0,5,0);P.cx(2.2,2.2,52,'#22242b',-12,8,14,6);P.cx(2.2,2.2,40,'#22242b',22,8,-10,6);A.cy(9,9,4,'#d6963e',-26,6,-14,14)},
 palette(A,P){const s=new THREE.Shape();s.absellipse(0,0,104,80,0,TAU);const h=new THREE.Path();h.absellipse(58,20,17,12,0,TAU);s.holes.push(h);A.add(extrude(s,8,1.6,20),'#f2f5f6');[['#e2382f',-62,-14],['#f39a24',-34,-46],['#f5d92c',8,-56],['#3aa655',50,-38],['#2f7ad8',-58,24],['#7d47c2',-26,48],['#ffffff',16,50]].forEach(([k,x,z],i)=>A.sp(14,k,x,8,z,1,.55,.86,12))},
 brush(A,P){A.cx(4.5,6.5,136,'#c0702c',-40,7,0,10);A.cx(7,7.5,32,'#cfd5d9',44,7.5,0,12);P.cx(8,8,2,'#7c848b',38,7.5,0,12);P.cx(8,8,2,'#7c848b',50,7.5,0,12);A.cx(7.5,2.4,34,'#4a2c17',77,7.5,0,10);A.cx(4.6,.6,20,'#2f7ad8',98,7.5,0,10)},
 tape(A,P){const s=new THREE.Shape();s.absarc(0,0,42,0,TAU);const h=new THREE.Path();h.absarc(0,0,25,0,TAU);s.holes.push(h);A.add(extrude(s,28,1,20),'#ecd796');const s2=new THREE.Shape();s2.absarc(0,0,26,0,TAU);const h2=new THREE.Path();h2.absarc(0,0,20,0,TAU);s2.holes.push(h2);A.add(extrude(s2,30,.6,16),'#b58c52');P.tor(33,.5,'#c2a55c',0,28.2,0);P.tor(38,.5,'#c2a55c',0,28.2,0)},
 flask(A,P,G){const b=new THREE.SphereGeometry(48,22,16);b.scale(1,.72,1);b.translate(0,35,0);const l=new THREE.SphereGeometry(43,22,10,0,TAU,Math.PI*.46,Math.PI*.54);l.scale(1,.7,1);l.translate(0,35,0);A.add(l,'#3fb4c6');P.cy(42,42,.6,'#7fd8e4',0,38,0,24);G.add(shell3(b,'#cfeff6',.4));P.tor(48.4,1,'#5e97a5',0,35,0);const n=new THREE.CylinderGeometry(13,13,58,16,1,true);n.rotateZ(-Math.PI/2);n.translate(68,38,0);G.add(shell3(n,'#cfeff6',.5));A.at(97,38,0,0,()=>A.tor(13,2.4,'#dff6fb',0,0,0,20,6),0,Math.PI/2)},
 compass(A,P){for(const s of[-1,1]){A.bar([0,8,-90],[52*s,6,84],6,'#c9cfd4',8);A.bar([52*s,6,84],[56*s,4,104],2,'#33373c',6);P.bar([26*s,14,-3],[40*s,13,42],1.4,'#eef1f3',6)}A.bar([-30,8,8],[30,8,8],2.4,'#8b9299',8);A.cy(15,15,16,'#aeb5ba',0,0,-92,18);A.cy(9,9,20,'#59616a',0,0,-92,14);A.bar([0,8,-104],[0,8,-124],6,'#6d747b',10)},
 chalk(A,P,G,s,o){A.cx(9.4,9,96,['#fbf8f2','#ffb0c2','#b4daff','#ffef9a'][Math.abs(Math.round(o.x))%4],0,9.4,0,12)},
 cable(A,P){for(let i=0;i<3;i++)for(let j=0;j<2;j++)A.tor(56-i*11-j*4,5,'#33383e',i*2-1,6+j*9,j*2-1,30,8);A.at(4,20,-52,.2,()=>{A.rb(30,18,12,3,'#1d2024');A.box(16,7,13,'#c5cace',22,2.5,0)})},
 phone(A,P,G){A.rb(124,64,9,9,'#23272d',0,0,0,2);G.add(decal(116,58,0,9.4,0,c=>{rr(c,-54,-27,104,54,3);c.fillStyle=lin(c,-54,-27,50,27,'#4f90cc','#17304d');c.fill();c.fillStyle='#ffffff30';poly(c,[[-54,27],[-20,-27],[4,-27],[-30,27]]);c.fill();txt(c,'16:00',0,-4,'700 20px Arial','#ffffffd8');oval(c,54,0,2.4);c.fillStyle='#8a939c';c.fill()}))},
 /* 國語習作堆、考卷疊：bad=1 是只剩 1 點的樣子（歪斜、裂痕、折角） */
 workbook(A,P,G,k,o,bad){
  const c=['#2f9e63','#2f74d0'],bk=(w,d,h,col,x,y,z,ry)=>A.at(x,y,z,ry,()=>{A.rb(w,d,2.4,2,col,0,0,0,.6);A.box(w-8,h-5,d-6,'#f7f1dc',1.5,2.4,0);A.rb(w,d,2.4,2,col,0,h-2.4,0,.6);A.box(4,h,d,dark(col,.25),-w/2+2,0,0)});
  bk(102,72,12,c[1],0,0,0,bad?.1:0);bk(100,70,11,c[0],bad?4:0,12,0,bad?-.13:.04);bk(98,68,11,c[Math.abs(Math.round(o.x))%2],bad?-5:0,23,bad?4:0,bad?.2:-.03);
  G.add(decal(96,66,bad?-5:0,34.8,bad?4:0,g=>{g.lineWidth=4;g.strokeStyle='#15091f';g.strokeRect(-45,-30,90,60);rr(g,-33,-19,66,31,2);g.fillStyle='#fffdf2';g.fill();g.lineWidth=2.4;g.stroke();txt(g,'國語習作',0,-6,'700 15px '+KAI,'#15091f');txt(g,'三年二班',0,7,'700 7.5px '+KAI,'#15091f');
   if(bad){g.strokeStyle='#15091f';g.lineWidth=3.4;line(g,[-45,-12],[-26,-4],[-30,6],[-8,12],[-12,22],[6,30]);g.lineWidth=2.2;line(g,[-26,-4],[-8,-10],[4,-24]);line(g,[-8,12],[14,8],[26,16]);poly(g,[[45,-30],[45,-8],[22,-30]]);g.fillStyle='#f7f1dc';g.fill();g.lineWidth=3;g.stroke()}},{ry:bad?.2:-.03}))},
 exam_stack(A,P,G,k,o){
  for(let i=0;i<6;i++)A.at((i*7%5)-2,i*2.7,(i*5%5)-2,(i%2?1:-1)*(.03+i*.012),()=>A.box(88,2.2,62,i%2?'#f3e6bd':'#e9d8a2'));
  G.add(decal(84,58,0,16.6,0,g=>{g.lineWidth=3.4;g.strokeStyle='#15091f';g.strokeRect(-40,-27,80,54);g.lineWidth=1;g.strokeStyle='#8a7a50a0';for(let i=0;i<5;i++)line(g,[-32,-14+i*8],[14-(i%2)*9,-14+i*8]);g.strokeStyle='#d8142a';g.lineCap='round';g.lineWidth=4;line(g,[-26,-10],[-6,14]);line(g,[-6,-10],[-26,14]);g.save();g.translate(21,-6);g.rotate(-.14);txt(g,o&&Math.round(o.x)%2?'59':'38',0,0,'italic 700 25px '+KAI,'#d8142a');g.lineWidth=2.4;line(g,[-13,14],[13,13]);line(g,[-11,18],[12,17]);g.restore()},{ry:.04}))},
 rollpen(A,P,G,k,o){const c=['#f2b92e','#3f8fe0','#46ab5c'][Math.abs(Math.round(o.x))%3];A.cx(7.6,7.6,104,c,-12,0,0,6);A.cx(7.8,7.8,8,'#d8dcdf',-67,0,0,12);A.cx(6,6,12,'#ff8fa3',-77,0,0,12);A.cx(7.6,2.2,24,'#efd3a0',52,0,0,12);A.cx(2.2,.6,18,'#2a2b30',73,0,0,8);A.box(60,1.6,5,'#fffaf0',-14,7,0)}, // 滾動時整支繞長軸轉
 redpen(A,P){A.cx(8,8,130,'#e23a2f',-20,8.4,0,12);A.cx(8,2.4,26,'#d8dcdf',58,8.4,0,12);A.cx(1.4,1,14,'#55595e',78,8.4,0,8);A.cx(8.8,8.8,8,'#eef1f3',30,8.4,0,12);A.box(50,3,5,'#dfe3e6',-56,16.6,0);A.cx(6,6,10,'#8c1512',-88,8.4,0,12)},
 pcase(A,P,G){A.rb(230,92,40,24,'#a45f30',0,0,0,9,6);A.rb(222,30,6,12,'#8a4a22',0,37,-16,2.4);G.add(decal(226,88,0,40.6,8,c=>{c.setLineDash([7,5]);rr(c,-96,-26,192,56,12);c.strokeStyle='#f3cfa0';c.lineWidth=2;c.stroke()}));A.cy(9,9,8,'#ecc45c',0,38,14,16)},
 corr(A,P,G){const s=new THREE.Shape();s.absellipse(0,0,62,36,0,TAU);A.add(extrude(s,26,3,16),'#f4f7f8');for(const[x,r]of[[18,21],[-26,12]]){A.cy(r,r,4,'#7cc0e8',x,24,0,20);A.cy(r*.42,r*.42,6,'#ffffff',x,24,0,14)}},
 clip(A){A.rb(70,40,28,3,'#26292e',0,0,0,2);for(const s of[-1,1]){A.bar([-16,26,s*19],[-9,30,s*42],2,'#cfd5d9');A.bar([16,26,s*19],[9,30,s*42],2,'#cfd5d9');A.bar([-9,30,s*42],[9,30,s*42],2,'#cfd5d9')}},
 clock(A,P,G){A.rb(78,78,40,12,'#e6eaec',0,0,0,3);A.cy(33,33,4,'#5b646b',0,39,0,24);G.add(decal(60,60,0,43.4,0,c=>{oval(c,0,0,29);c.fillStyle='#fff';c.fill();c.strokeStyle='#30353a';for(let i=0;i<12;i++){const a=i/12*TAU;c.lineWidth=i%3?1.6:3;line(c,[Math.cos(a)*22,Math.sin(a)*22],[Math.cos(a)*26,Math.sin(a)*26])}c.lineWidth=4;line(c,[0,0],[-12,9]);c.lineWidth=3;line(c,[0,0],[0,-20]);c.strokeStyle='#d8322c';c.lineWidth=1.6;line(c,[0,0],[16,14])}))},
 bigtin(A,P,G){A.cy(95,95,26,'#d2a43a',0,0,0,36);A.cy(98,98,16,'#efc65a',0,16,0,36);P.tor(88,1.4,'#fff0b8',0,32,0,40);G.add(decal(180,180,0,32.6,0,c=>{oval(c,0,0,78);c.strokeStyle='#8a6518';c.lineWidth=2.4;c.stroke();oval(c,0,0,62);c.fillStyle='#1f4f8f';c.fill();c.strokeStyle='#fbe39a';c.lineWidth=4;c.stroke();txt(c,'奶酥',0,-14,'700 34px '+KAI,'#fbe39a');txt(c,'餅乾禮盒',0,20,'700 18px '+KAI,'#fff')},{s:4}))},
 jar(A,P,G){const r=24,g=new THREE.CylinderGeometry(r,r,80,20);g.rotateZ(-Math.PI/2);g.translate(-13,r,0);for(let i=0;i<11;i++){const a=i*2.4,q=i%3*6+2;P.cx(1.3,1.3,70,'#d9ab63',-13,r-4+Math.sin(a)*q,Math.cos(a)*q,5)}G.add(shell3(g,'#fbf4e0',.45));A.cx(r+2,r+2,28,'#e2453a',40,r+1,0,20);P.cx(r+.6,r+.6,2,'#b7a57a',-52,r,0,20)},
 peg(A){for(const s of[-1,1])A.at(0,8,s*6.4,s*.035,()=>A.box(98,14,10,'#dcae69',0,-7,0));A.tor(6,2,'#aab1b7',-4,16,0,14,6)},
 cap(A,P,G){const s=new THREE.Shape();for(let i=0;i<=84;i++){const a=i/84*TAU,r=30+2.6*Math.cos(a*21);i?s.lineTo(Math.cos(a)*r,Math.sin(a)*r):s.moveTo(r,0)}A.add(extrude(s,7,.5),'#c62a1f');A.cy(28,24,6,'#ef4a3a',0,6,0,28);G.add(decal(46,46,0,12.4,0,c=>{oval(c,0,0,21);c.strokeStyle='#ffffffb0';c.lineWidth=2;c.stroke();txt(c,'汽水',0,1,'700 18px '+KAI,'#fff')}))},
 chop(A,P){A.cx(5.4,3.2,268,'#eccb8c',0,5.4,0,8);P.cx(5.7,5.6,18,'#c4231a',-122,5.4,0,8)},
 milk(A,P,G){A.rb(112,72,46,3,'#ffc4d6',0,0,0,1.6);A.box(12,46.6,72.6,'#f08fb0',50,-.2,0);G.add(decal(96,70,-6,46.4,0,c=>{c.fillStyle='#fff';c.beginPath();c.moveTo(-48,8);c.quadraticCurveTo(-20,-12,10,10);c.quadraticCurveTo(34,26,48,2);c.lineTo(48,35);c.lineTo(-48,35);c.fill();txt(c,'草莓牛奶',0,-14,'700 20px '+KAI,'#a82450');oval(c,-28,20,9,10);c.fillStyle='#e23b52';c.fill()}));A.cx(3,3,46,'#ffffff',30,49,-20,8)}};
O3.eraserG=O3.eraserS=O3.eraser;O3.rulerS=O3.ruler;
O3.binder=(A,P)=>{A.cy(31,26,26,'#2b2f35',0,0,0,24);P.tor(30,1.6,'#6d757d',0,4,0,28);A.cy(20,20,3,'#444b53',0,26,0,20);for(const s of[-1,1]){A.bar([-13,26,s*7],[-9,46,s*20],2.4,'#dfe4e8');A.bar([13,26,s*7],[9,46,s*20],2.4,'#dfe4e8');A.bar([-9,46,s*20],[9,46,s*20],2.4,'#dfe4e8')}};
O3.stack=(A,P,G)=>{[[.05,0,0],[-.04,2,-1],[.02,-1,1],[-.02,0,0]].forEach(([a,x,z],i)=>A.at(x,i*2.6,z,a,()=>A.rb(104,74,2,1.5,i%2?'#f4efdf':'#fffdf4',0,0,0,.3)));G.add(decal(100,70,0,10.9,0,c=>{c.strokeStyle='#7a869070';c.lineWidth=1.4;for(let i=0;i<6;i++)line(c,[-42,-8+i*7],[38-(i*13)%26,-8+i*7]);txt(c,'隨堂考',-20,-23,'700 14px '+KAI,'#2c2c30');txt(c,'87',34,-20,'italic 900 22px Georgia','#d8322c')},{ry:-.02}))};
O3.dish=(A,P,G,k,o)=>{const col=Math.round(o.x)%2?'#ffb3c4':'#bfe89a';P.cy(50,50,3,col,0,2,0,32);[[14,10,7],[-18,16,5],[8,-20,9],[-22,-12,6]].forEach(([x,z,q])=>P.cy(q,q,1.6,dark(col,.22),x,5,z,12));G.add(shell3(new THREE.CylinderGeometry(57,55,18,36,1,true).translate(0,9,0),'#dff6ff',.5));G.add(shell3(new THREE.CircleGeometry(57,36).rotateX(-Math.PI/2).translate(0,18.4,0),'#eafaff',.24));A.tor(56.5,1.7,'#f2fdff',0,18,0,40,6);A.tor(55,1.4,'#8fc4d4',0,1.4,0,40,6);G.add(decal(100,100,0,19.4,0,c=>{c.beginPath();c.arc(0,0,42,3.5,4.6);c.lineWidth=7;c.lineCap='round';c.strokeStyle='#ffffffd0';c.stroke()}))};
O3.weight=(A,P,G)=>{A.cy(31,31,32,'#d9a235',0,0,0,28);P.tor(31,1.3,'#ffe39a',0,29,0,32);P.tor(31,1.3,'#8a5f16',0,5,0,32);A.cy(11,11,9,'#b9831f',0,32,0,18);A.cy(18,20,13,'#e8b444',0,41,0,22);P.cy(12,12,.8,'#ffe9ae',0,54.2,0,18)};
O3.lip=O3.lipS=(A,P,G,k)=>{const w=k==='lip'?300:240;A.rb(w,14,13,4,'#7b8790',0,0,0,1.6);P.box(w-16,1,3,'#dfeaf0',0,14.4,-2)};
O3.cord=(A,P)=>{let l=null;for(let i=0;i<=232;i++){const x=-196+i*392/232,t=i*TAU/9,p=[x,9+Math.sin(t)*7,Math.cos(t)*8.5];if(l)A.bar(l,p,2.7,'#7a8591',5);l=p}for(const s of[-1,1]){A.bar([s*196,6,0],[s*214,6,0],3,'#2a2f36',6)}A.rb(20,13,9,3,'#22262c',-206,2,0)};
O3.usb=(A,P,G)=>{A.rb(52,30,11,6,'#d8323f',-12,0,0,1.8);A.box(24,8,20,'#d5dbdf',26,1.5,0);P.box(6,1,4,'#4a525a',25,9.6,-5);P.box(6,1,4,'#4a525a',25,9.6,5);G.add(decal(44,24,-12,12.6,0,c=>txt(c,'8GB',0,1,'700 15px Arial','#fff')))};
/* 圓柱身上的標籤：用 Canvas 畫一段，繞著瓶身重複 */
function band(r0,h,y,draw,rep=3){
 const w=TAU*r0/rep,c=mk(w*4,h*4),g=c.getContext('2d');g.scale(4,4);g.translate(w/2,h/2);draw(g,w,h);const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;t.repeat.x=rep;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
 const m=toon({map:t},{k:.45,c:1});m.userData.own=1;const e=new THREE.Mesh(new THREE.CylinderGeometry(r0,r0,h,30,1,true).rotateY(-Math.PI/rep).translate(0,y+h/2,0),m);e.receiveShadow=true;return e}
const pickAt=(o,L)=>L[Math.abs(Math.round(o.x*7+o.y*13+o.a*50))%L.length];
/* ── 網咖 ── */
O3.pad=(A,P,G)=>{A.rb(124,58,24,14,'#eceef2',0,0,-2,3,5);for(const s of[-1,1]){A.at(s*68,0,14,s*-.28,()=>{A.rb(40,92,25,18,'#d9dce4',0,0,0,4,5);P.box(10,.8,48,'#7a5cff',s*12,28,6)});P.box(26,8,8,'#3a3f4c',s*56,16,-34)}
 for(const[x,z]of[[-34,14],[34,14]]){A.cy(15,15,5,'#15171d',x,26,z,18);A.cy(8,10,8,'#3a3f4c',x,30,z,14);P.cy(8.5,8.5,1.4,'#5a6070',x,38,z,14)}A.box(26,4,9,'#23262f',-58,28,-8);A.box(9,4,26,'#23262f',-58,28,-8);
 for(const[x,z,c]of[[58,-19,'#ffd23d'],[58,3,'#46d07a'],[47,-8,'#4a9cff'],[69,-8,'#ff4f6a']])P.cy(6,6,5,c,x,28,z,14);P.cy(9,9,3,'#a99cff',0,28,-14,18);G.add(decal(20,20,0,31.4,-14,c=>txt(c,'P',0,1,'900 14px Arial','#1b1d24')))};
O3.kboard=(A,P,G)=>{A.rb(336,92,13,6,'#1b1d25',0,0,0,1.6);P.box(330,2,4,'#7a5cff',0,5,47);P.box(330,2,4,'#3fc8ff',0,5,-47);const C=['#ff5f8a','#ffb04a','#f6e65a','#5fe08a','#4ac8ff','#9a7cff'];for(let r0=0;r0<4;r0++)for(let i=0;i<15;i++){if(r0===3&&i>3&&i<10){if(i===4)A.rb(126,17,8,3,'#343846',-10,13,-33+r0*21.5,1);continue}const x=-150+i*21.4,z=-33+r0*21.5;A.rb(17.6,17,8,3,(i+r0)%7?'#343846':dark(C[(i+r0)%6],.12),x,13,z,1)}
 for(let i=0;i<8;i++)A.rb(24,13,12,3,'#2a2d38',-147+i*42,0,52,1);G.add(decal(336,92,0,22.6,0,c=>{const K='1234567890-=QWERTYUIOP[]ASDFGHJKL;';for(let r0=0,n=0;r0<3;r0++)for(let i=0;i<15;i++){if(i===0||i>12)continue;txt(c,K[n++%K.length],-150+i*21.4,-32+r0*21.5,'700 9px Arial','#dfe4ff')}}))};
O3.can=(A,P,G,k,o)=>{const[a,b,t]=pickAt(o,[['#1f7a4a','#c8ff4a','爆肝'],['#2342b8','#7fe0ff','不睡'],['#b0202c','#ffd23d','狂飆']]);A.cy(24,28,6,'#c9d0d6',0,0,0,26);A.cy(28,28,56,a,0,6,0,28);A.cy(28,23,7,'#d5dbe0',0,62,0,26);P.tor(23,1.6,'#f4f7f9',0,69,0,28,6);P.cy(21,21,1,'#aeb6bd',0,67,0,24);P.rb(9,17,1.6,4,'#e6ebee',0,69,3,.3);
 G.add(band(28.5,50,9,(c,w,h)=>{c.fillStyle=a;c.fillRect(-w/2,-h/2,w,h);c.fillStyle=b;poly(c,[[-w*.1,-h/2],[w*.16,-h/2],[0,-3],[w*.2,-3],[-w*.18,h/2],[-w*.02,4],[-w*.24,4]]);c.fill();c.lineWidth=4;c.strokeStyle='#0d1016';c.lineJoin='round';c.font='900 19px '+SANS;c.textAlign='center';c.textBaseline='middle';c.strokeText(t,0,10);c.fillStyle='#fff';c.fillText(t,0,10);c.fillStyle='#ffffff60';c.fillRect(-w/2+5,-h/2,5,h)}))};
O3.headset=(A,P,G)=>{let l=null;for(let i=0;i<=22;i++){const t=Math.PI*(1.03+.94*i/22),p=[Math.cos(t)*80,17,Math.sin(t)*80+8];if(l){A.bar(l,p,8.5,'#2a2d38',8);P.bar([l[0]*.97,25,l[2]*.97],[p[0]*.97,25,p[2]*.97],1.6,i%2?'#ff4f9e':'#4ac8ff',5)}l=p}
 for(const s of[-1,1]){A.cy(27,31,17,'#20232c',s*80,0,14,22);A.cy(25,22,8,'#343846',s*80,17,14,22);P.tor(17,2.4,s<0?'#4ac8ff':'#ff4f9e',s*80,25,14,24,6);P.cy(9,9,1.4,'#a99cff',s*80,25,14,16)}A.bar([-92,10,34],[-58,7,74],3,'#14161c',6);A.sp(6.5,'#14161c',-55,7,77)};
/* ── 酒吧 ── */
O3.whisky=(A,P,G)=>{A.cy(36,37,62,'#a4561a',0,0,0,28);A.cy(37,19,16,'#b8661f',0,62,0,28);A.cy(12,12,20,'#a4561a',0,78,0,18);A.cy(15,15,14,'#2a1a10',0,94,0,18);P.cy(15.5,15.5,3,'#e0b45a',0,95,0,18);P.at(0,0,0,.5,()=>P.box(4,50,2,'#ffd9a0',0,6,36));G.add(band(37.6,40,12,(c,w,h)=>{c.fillStyle='#f4e2b8';c.fillRect(-w/2,-h/2,w,h);c.fillStyle='#7a2a14';c.fillRect(-w/2,-h/2,w,5);c.fillRect(-w/2,h/2-5,w,5);txt(c,'老木桶',0,-5,'700 19px '+KAI,'#3a1408');txt(c,'WHISKY 12',0,11,'700 8.5px Arial','#7a2a14')}))};
O3.beer=(A,P,G,k,o)=>{const g=pickAt(o,['#3a7a36','#7a4414']);A.cy(29,29,58,g,0,0,0,26);A.cy(29,12,24,lite(g,.08),0,58,0,26);A.cy(12,10.5,20,g,0,82,0,16);A.cy(12.5,12.5,7,'#e8c24a',0,100,0,14);P.at(0,0,0,.6,()=>P.box(3.4,48,2,'#e6ffd8',0,6,28));G.add(band(29.6,34,12,(c,w,h)=>{c.fillStyle='#fffaf0';c.fillRect(-w/2,-h/2,w,h);c.fillStyle='#d2342e';c.fillRect(-w/2,-h/2,w,6);c.fillStyle='#e8b43a';c.fillRect(-w/2,h/2-5,w,5);txt(c,'島嶼',0,-2,'700 17px '+KAI,'#1f5a34');txt(c,'BEER',0,10,'900 8px Arial','#d2342e')}))};
O3.opener=(A,P,G)=>{A.rb(150,17,8,6,'#b9c2c8',0,0,0,1.4);A.tor(18,5.5,'#cfd6db',84,5,0,24,8);P.box(16,2,5,'#8e979e',84,7,8);P.rb(70,9,1.4,4,'#c8432e',-30,8.6,0,.3);G.add(decal(66,12,-30,10.4,0,c=>txt(c,'開瓶一時爽',0,0,'700 8px '+SANS,'#fff3d8')))};
O3.nuts=(A,P)=>{A.cy(27,41,20,'#a8622a',0,0,0,28);A.tor(39.5,2.6,'#c98444',0,20,0,30,6);P.cy(37,37,1,'#5c3012',0,18,0,26);const q=seeded(7);for(let i=0;i<26;i++){const a=q()*TAU,d=Math.sqrt(q())*31;P.sp(5.4,['#e6b878','#d49a54','#f0cc94'][i%3],Math.cos(a)*d,20+q()*5,Math.sin(a)*d,1.5,.9,1,7)}};
/* ── 餐廳 ── */
O3.plate=(A,P,G,k,o)=>{A.cy(44,72,9,'#eef3f5',0,0,0,40);P.tor(70,2.2,'#2f62b0',0,9,0,44,6);P.cy(52,52,.8,'#fbfeff',0,9,0,36);const f=pickAt(o,[0,1]);if(f){P.sp(30,'#e08a3a',-4,12,0,1.45,.45,.8,14);A.bar([28,13,0],[52,14,-12],6,'#c9702a',7,3);for(let i=0;i<4;i++)P.box(3,1.4,30,'#8a4414',-24+i*13,25,0);P.sp(6,'#3f9a4a',-18,14,30,2,.6,1);P.sp(6,'#e2453a',12,14,32,1.4,.8,1)}else for(const[x,z]of[[-24,-14],[6,-24],[26,2],[-2,8],[-28,20],[16,28]]){P.sp(15,'#fbf0dc',x,14,z,1.2,.62,.85,12);P.bar([x-12,20,z],[x+12,20,z],1.6,'#e6cfa4',5)}
 G.add(decal(150,150,0,9.8,0,c=>{oval(c,0,0,61);c.lineWidth=2.4;c.strokeStyle='#2f62b0';c.stroke();for(let i=0;i<14;i++){c.save();c.rotate(i/14*TAU);oval(c,0,-65,2.6,4.4);c.fillStyle='#2f62b0';c.fill();c.restore()}},{s:3}))};
O3.soup=(A,P,G)=>{A.cy(34,57,26,'#eef3f5',0,0,0,36);A.tor(56,2.8,'#ffffff',0,26,0,40,7);P.cy(53,53,1,'#d8862e',0,22,0,34);for(const[x,z,c,r0]of[[-18,-12,'#3f9a4a',8],[14,-20,'#fbf0dc',11],[20,14,'#e2453a',9],[-14,20,'#fbf0dc',12],[-32,8,'#3f9a4a',6],[2,2,'#f2c84a',8]])P.sp(r0,c,x,24,z,1.2,.45,1,10);G.add(band(52,9,13,(c,w,h)=>{c.fillStyle='#eef3f5';c.fillRect(-w/2,-h/2,w,h);c.lineWidth=2;c.strokeStyle='#d2342e';for(let x=-w/2;x<w/2;x+=11){c.strokeRect(x+1.5,-3,8,6);c.strokeRect(x+4,-1,3,2)}},4))};
O3.soy=(A,P,G)=>{A.cy(25,23,46,'#4a1a0a',0,0,0,22);A.cy(23,13,12,'#5c2410',0,46,0,22);A.cy(14,13,12,'#d2342e',0,58,0,16);P.box(5,6,12,'#d2342e',0,62,14);P.at(0,0,0,.6,()=>P.box(3,38,2,'#c9886a',0,5,23.5));G.add(band(25.4,26,9,(c,w,h)=>{c.fillStyle='#ffe9b0';c.fillRect(-w/2,-h/2,w,h);c.strokeStyle='#d2342e';c.lineWidth=2;c.strokeRect(-w/2+3,-h/2+2.5,w-6,h-5);txt(c,'醬油',0,1,'700 16px '+KAI,'#7a1c0c')}))};
O3.pepper=(A,P,G)=>{A.cy(20,17,34,'#f4f6f7',0,0,0,20);A.cy(18,18,9,'#aeb6bc',0,34,0,20);A.sp(17,'#c3cad0',0,43,0,1,.55,1,14);for(const[x,z]of[[0,0],[7,3],[-7,3],[0,-7]])P.cy(1.8,1.8,2,'#2a2d33',x,51,z,6);G.add(band(19.6,20,7,(c,w,h)=>{c.fillStyle='#3a3f46';c.fillRect(-w/2,-h/2,w,h);txt(c,'胡椒',0,1,'700 13px '+KAI,'#fff')}))};
O3.tissue=(A,P,G)=>{A.rb(120,68,34,5,'#e06a7a',0,0,0,2);P.rb(62,20,1.4,9,'#7a2432',0,34,0,.3);for(const[x,a,h]of[[-9,.3,26],[8,-.25,32],[0,.05,22]])A.at(x,33,0,a,()=>{A.pr([[-20,-4],[14,-6],[22,3],[-12,6]],h,'#ffffff',0,0,0,1)},.2,a*.6);G.add(decal(116,64,0,34.8,0,c=>{for(const[x,y]of[[-46,-22],[46,22],[-46,22],[46,-22]])for(let i=0;i<5;i++){const a=i/5*TAU;oval(c,x+Math.cos(a)*6,y+Math.sin(a)*6,4);c.fillStyle='#ffe3ea';c.fill()}txt(c,'抽取式',0,24,'700 11px '+KAI,'#fff3f5')}))};
O3.spoon=(A,P)=>{let l=null;for(let i=0;i<=14;i++){const t=Math.PI*(1.3+.4*i/14),p=[Math.cos(t)*150,5+Math.sin(i/14*Math.PI)*5,Math.sin(t)*150+135];if(l)A.bar(l,p,5.4,'#c9d1d7',7);l=p}A.sp(27,'#b4bdc4',103,5,30,1,.24,.7,18);P.sp(21,'#eef3f6',101,8,29,1,.14,.62,16);P.sp(6,'#ffffff',94,11,24,1.4,.3,.7)};
/* ── 麻將桌 ── */
O3.tile=(A,P,G,k,o)=>{const f=pickAt(o,[0,1,2,3,4,5,6,7,8]),up=f<6;A.rb(46,33,9,4,up?'#1f8a52':'#fffaf0',0,0,0,1.2);A.rb(46,33,14,4,up?'#fffaf0':'#1f8a52',0,9.4,0,1.6);
 G.add(decal(44,31,0,24.2,0,c=>{c.rotate(-Math.PI/2);if(up){const[t,cl]=[['中','#d2202c'],['發','#1f7a3a'],['東','#1a2f6a'],['萬','#d2202c'],['南','#1a2f6a'],['','#2f62b0']][f];if(t)txt(c,t,0,2,'700 25px '+KAI,cl);else{rr(c,-9,-14,18,28,3);c.lineWidth=2.4;c.strokeStyle=cl;c.stroke()}}else{c.strokeStyle='#8fe0b0a0';c.lineWidth=1.4;for(let i=-3;i<=3;i++){line(c,[i*5-10,-18],[i*5+10,18]);line(c,[i*5+10,-18],[i*5-10,18])}}}))};
O3.dice=(A,P,G,k,o)=>{A.rb(18,18,18,4,'#fffdf4',0,0,0,2);const n=pickAt(o,[1,4,5,6]);G.add(decal(18,18,0,18.5,0,c=>{const D={1:[[0,0]],4:[[-4,-4],[4,-4],[-4,4],[4,4]],5:[[-4,-4],[4,-4],[-4,4],[4,4],[0,0]],6:[[-4,-5],[4,-5],[-4,0],[4,0],[-4,5],[4,5]]}[n];for(const[x,y]of D){oval(c,x,y,n===1?3.6:1.9);c.fillStyle=n===1||n===4?'#d2202c':'#1a1c22';c.fill()}},{s:9}))};
O3.wind=(A,P,G)=>{A.cy(29,29,8,'#2464a8',0,0,0,30);P.tor(26,1.8,'#a9d4ff',0,8.4,0,30,6);G.add(decal(56,56,0,9.4,0,c=>{oval(c,0,0,21);c.fillStyle='#fff6d8';c.fill();txt(c,'東',0,2,'700 30px '+KAI,'#d2202c')}))};
O3.chips=(A,P,G,k,o)=>{const C=pickAt(o,[['#c8303c','#2a52b8','#2a8a4a'],['#2a2d38','#c8303c','#e0a82a']]);for(let i=0;i<5;i++){const c=C[i%3],x=[0,1.6,-1.2,.8,-.6][i];A.cy(25.4,25.4,7,c,x,i*7.6,0,26);for(let a=0;a<6;a++){const t=a/6*TAU+i*.4;P.at(x+Math.cos(t)*25,i*7.6+1.4,Math.sin(t)*25,-t,()=>P.box(1.6,4.4,7,'#fffaf0'))}}G.add(decal(50,50,-.6,38.2,0,c=>{oval(c,0,0,16);c.setLineDash([5,4]);c.lineWidth=2.4;c.strokeStyle='#fffaf0';c.stroke();c.setLineDash([]);txt(c,'100',0,1,'900 13px Arial','#fffaf0')}))};
O3.lipW=(A,P)=>{A.rb(190,15,16,4,'#7a3d18',0,0,0,1.8);P.box(172,1,3,'#c98a4a',0,16.2,-3)};
/* ── KTV ── */
O3.mic=(A,P,G,k,o)=>{const mc=pickAt(o,['#e0a83a','#e2488a','#3f9cf0']);A.cx(9,14,142,mc,26,14,0,18);P.cx(9.4,14.4,7,'#fff6e0',40,14,0,18);A.cx(14.5,16,16,'#f4f6f8',-46,15,0,18);A.sp(25,'#aeb7be',-74,20,0,1,.92,.92,18);for(let i=-2;i<=2;i++)P.at(-74,20,0,0,()=>P.tor(Math.sqrt(1-(i*.3)**2)*25.6,1,'#5c656d',0,i*7,0,26,5));P.at(-74,20,0,0,()=>P.tor(25.6,1.6,'#e6ebee',0,0,0,26,5),0,Math.PI/2);P.rb(16,7,2,3,'#46d07a',8,26,0,.4);P.cx(9.6,9.6,8,'#d2342e',98,14,0,14)};
O3.remote=(A,P,G)=>{A.rb(196,88,17,12,'#6a5cc0',0,0,0,2.4);P.rb(78,48,1.4,5,'#17323a',-50,17,-6,.3);G.add(decal(196,88,0,19.2,0,c=>{rr(c,-87,-28,74,44,4);c.fillStyle=lin(c,-87,-28,-13,16,'#8ff0d8','#3fb8a8');c.fill();txt(c,'點歌',-50,-15,'700 15px '+KAI,'#0d3a38');txt(c,'52013',-50,4,'700 17px monospace','#0d3a38');const L=['1','2','3','4','5','6','7','8','9','切','0','插'];L.forEach((t,i)=>{const x=16+i%3*27,y=-29+(i/3|0)*19;rr(c,x-11,y-7.5,22,15,4);c.fillStyle=i===9?'#d2342e':i===11?'#2f9a5a':'#565c6b';c.fill();txt(c,t,x,y+1,'700 10.5px '+SANS,'#fff')});txt(c,'點歌機',-50,30,'700 11px '+KAI,'#c9b8ff')}))};
O3.cup=(A,P,G)=>{A.cy(41,33,60,'#8a2a22',0,0,0,30);A.cy(34,34,5,'#a83a30',0,60,0,28);P.tor(40.5,2,'#e0b45a',0,5,0,32,6);P.tor(34.5,2,'#e0b45a',0,58,0,32,6);G.add(band(38.6,24,20,(c,w,h)=>{c.fillStyle='#8a2a22';c.fillRect(-w/2,-h/2,w,h);c.setLineDash([4,3]);c.lineWidth=1.6;c.strokeStyle='#e8c070';line(c,[-w/2,-h/2+3],[w/2,-h/2+3]);line(c,[-w/2,h/2-3],[w/2,h/2-3]);c.setLineDash([]);txt(c,'吹牛',0,1,'700 14px '+KAI,'#ffdf9a')}));G.add(decal(60,60,0,65.8,0,c=>{rr(c,-12,-12,24,24,5);c.fillStyle='#fff6e0';c.fill();for(const[x,y]of[[-5,-5],[5,5],[0,0],[5,-5],[-5,5]]){oval(c,x,y,2.4);c.fillStyle='#8a2a22';c.fill()}}))};
O3.bucket=(A,P,G)=>{A.cy(50,64,62,'#b9c3ca',0,0,0,36);A.tor(63,3.4,'#e6ecef',0,62,0,40,7);P.cy(58,58,1,'#5a7a88',0,55,0,32);P.tor(56,1.8,'#8a969e',0,18,0,36,6);for(const s of[-1,1])A.bar([s*63,48,-14],[s*63,48,14],4,'#e6ecef',7);const q=seeded(5);for(let i=0;i<13;i++){const a=q()*TAU,d=Math.sqrt(q())*42;A.at(Math.cos(a)*d,52+q()*7,Math.sin(a)*d,q()*3,()=>A.rb(21,21,19,4,i%3?'#dff4fc':'#b8e4f4',0,0,0,2),q()*.5,q()*.5)}P.at(0,0,0,.6,()=>P.box(7,44,2,'#ffffff',0,8,57))};
/* ── 公園石桌、操場看台 ── */
O3.xq=(A,P,G,k,o)=>{const[t,c]=pickAt(o,[['帥','#c4231a'],['將','#1c1c20'],['車','#c4231a'],['馬','#1c1c20'],['炮','#c4231a'],['卒','#1c1c20']]);A.cy(27,27,9,'#c08a45',0,0,0,26);A.cy(27,23,6,'#e7c98f',0,9,0,26);G.add(decal(48,48,0,15.5,0,g=>{oval(g,0,0,18);g.lineWidth=2.4;g.strokeStyle=c;g.stroke();txt(g,t,0,2,'700 26px '+KAI,c)}))};
O3.teapot=(A,P)=>{A.sp(30,'#8a3a22',0,24,0,1.05,.84,1.05,20);A.cy(19,17,5,'#a04a2e',0,45,0,20);A.sp(5.4,'#a04a2e',0,53,0,1,1,1,10);A.bar([24,20,0],[46,40,0],6.4,'#8a3a22',9,3.6);let l=null;for(let i=0;i<=8;i++){const t=1.9+i/8*2.5,p=[-30+Math.cos(t)*18,26+Math.sin(t)*17,0];if(l)A.bar(l,p,3.8,'#7a3018',7);l=p}P.tor(27,1.2,'#d98a5a',0,31,0,26,5)};
O3.rock=(A,P,G,k,o)=>{const g=new THREE.IcosahedronGeometry(32,1),p=g.attributes.position;for(let i=0;i<p.count;i++){const s=.84+.26*Math.abs(Math.sin(p.getX(i)*.21+p.getZ(i)*.17+p.getY(i)*.11));p.setXYZ(i,p.getX(i)*s*1.18,Math.max(-10,p.getY(i)*s*.62),p.getZ(i)*s*.92)}g.computeVertexNormals();g.translate(0,10,0);A.add(g,pickAt(o,['#9aa198','#8a8f94','#a89f8c']));P.sp(9,'#7fae4e',-10,26,6,1.6,.4,1.1,8)};
O3.ball=(A,P)=>{A.sp(29,'#fbf8ee',0,29,0,1,1,1,20);for(const s of[-1,1]){let l=null;for(let i=0;i<=16;i++){const t=-1.25+i/16*2.5,v=V3(Math.sin(t)*.78,Math.cos(t)*.86,s*(.36+.2*Math.cos(t*2))).normalize().multiplyScalar(29.4),p=[v.x,v.y+29,v.z];if(l)P.bar(l,p,1.5,'#d2342e',5);l=p}}};
O3.sbottle=(A,P,G)=>{A.cx(22,22,112,'#2f8ad0',-18,22,0,22);A.cx(22,15,14,'#2f8ad0',45,22,0,20);A.cx(16,16,18,'#f4f7f9',61,22,0,18);A.cx(7,6,14,'#ff7a2e',77,22,0,12);P.cx(22.6,22.6,8,'#ffffff',-58,22,0,22);P.cx(22.6,22.6,5,'#ffd23d',26,22,0,22);G.add(decal(70,24,-18,44.6,0,c=>txt(c,'加油！',0,1,'700 22px '+KAI,'#fff')))};
O3.towel=(A,P,G)=>{for(let i=0;i<3;i++)A.rb(118-i*3,78-i*2,8,7,i%2?'#ffd95e':'#f0c23a',i,i*7.4,0,2.4);P.box(8,1,76,'#ffffff',-42,22.4,0);P.box(8,1,76,'#ffffff',42,22.4,0);G.add(decal(64,40,0,23.4,0,c=>txt(c,'五年二班',0,1,'700 15px '+KAI,'#8a4a12')))};
O3.lipK=(A,P)=>{A.rb(290,13,11,4,'#3a3d48',0,0,0,1.4);P.box(276,1.2,3.4,'#ff6ad0',0,11.6,0)};
const coverLook=(g,hp)=>{const[a,b]=g.children;if(b){a.visible=hp>1;b.visible=hp<=1}}; // 剩 1 點時換成破損的樣子
function obstacleModel(o,bad){
 const k=o.kind;if(OB[k].brk&&bad===undefined){const W=new THREE.Group();W.add(obstacleModel(o,0));if(OBSTACLE_TYPES[k].hp>1)W.add(obstacleModel(o,1));coverLook(W,o.hp===undefined?9:o.hp);return W}
 const A=new Kit(),P=new Kit(),G=new THREE.Group();
 if(O3[k])O3[k](A,P,G,k,o,bad);
 else{const v=OB[k].p[0],[w,d]=bounds(k),h=H3[k];A.rb(w,d,h,3,lite(OB[k].c,k==='note'?.1:.12),0,0,0,1.4);G.add(decal(w,d,0,h+.4,0,c=>OD[k](c,o)))}
 G.add(P.build(M_VC,null));G.add(A.build(M_VC,INK2));if(OB[k].roll){const W=new THREE.Group();G.position.y=8;W.add(G);W.userData.pv=G;return W}return G;
}

/* ───────── 會動的場景：窗光、風、落葉、窗簾、燈籠、雨 ───────── */
const frozen=false; // 場景本來就很和緩，系統關掉動畫時也照樣會動
/* 窗光貼圖：紅＝窗格亮部，綠＝樹葉影子 */
const goboT={};
function gobo(kind){
 if(goboT[kind])return goboT[kind];const s=mk(128,128),c=s.getContext('2d',{willReadFrequently:true}),b=mk(128,128),l=b.getContext('2d',{willReadFrequently:true}),q=seeded(kind.length*31+7);c.fillStyle='#000';c.fillRect(0,0,128,128);c.fillStyle='#fff';
 if(kind==='win'||kind==='winL'){c.save();c.transform(1,0,-.38,1,20,0);for(const x of[10,78])for(const[y,h]of[[8,30],[43,44]])for(const dx of[0,22])c.fillRect(x+dx,y,19,h);c.restore()}
 else if(kind==='blind'){c.save();c.transform(1,0,-.25,1,12,0);for(let y=6;y<96;y+=8.2){c.fillRect(12,y,50,4.6);c.fillRect(72,y,44,4.6)}c.restore()}
 else{c.save();c.transform(1,0,-.3,1,14,0);for(const x of[14,62]){c.fillRect(x,30,30,66);c.beginPath();c.arc(x+15,30,15,Math.PI,0);c.fill()}c.fillStyle='#000';for(const x of[14,62]){c.fillRect(x+14,14,2.4,84);for(let y=36;y<96;y+=18)c.fillRect(x,y,30,2)}c.restore()}
 l.fillStyle='#fff';l.fillRect(0,0,128,128);l.fillStyle='#000';l.strokeStyle='#000';l.lineCap='round';
 for(let n=0;n<(kind==='blind'?5:9);n++){let x=q()*128,y=q()*128,a=q()*6.3;for(let k=0;k<13;k++){a+=(q()-.5)*.9;const nx=x+Math.cos(a)*6,ny=y+Math.sin(a)*6;for(const ox of[-128,0,128])for(const oy of[-128,0,128]){l.lineWidth=1.3;l.beginPath();l.moveTo(x+ox,y+oy);l.lineTo(nx+ox,ny+oy);l.stroke();for(const sd of[-1,1]){const u=a+sd*(1+q()*.02);l.beginPath();l.ellipse(nx+ox+Math.cos(u)*4,ny+oy+Math.sin(u)*4,4.6,1.9,u,0,TAU);l.fill()}}x=nx;y=ny}}
 const blur=(cv0,n)=>{const t=mk(n,n),g=t.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(cv0,0,0,n,n);const o=mk(256,256),h=o.getContext('2d',{willReadFrequently:true});h.imageSmoothingQuality='high';h.drawImage(t,0,0,256,256);return h.getImageData(0,0,256,256)},A=blur(s,kind==='winL'?128:72),B=blur(b,88),o=mk(256,256),h=o.getContext('2d');for(let i=0;i<A.data.length;i+=4){A.data[i+1]=B.data[i];A.data[i+2]=0;A.data[i+3]=255}h.putImageData(A,0,0);
 const t=new THREE.CanvasTexture(o);t.wrapS=t.wrapT=THREE.RepeatWrapping;return goboT[kind]=t}
const GOB={sun:['win',1,1500],cool:['win',.85,1700],screen:['blind',.7,1500],fluo:['blind',.62,1500],lamp:['arch',.8,1500],lampS:['win',.85,1500],night:['win',0,1500],day:['win',0,1500],neon:['blind',.3,1500],ktv:['win',0,1500]};
function setGobo(m){const g=GOB[MAP.light];uGoT.value=gobo(g[0]);uGo.value.set(300,990,g[2],g[1]);uSl.value.set(m.at[0]/m.at[1],m.at[2]/m.at[1]);uWet.value=RAIN?1:0;const b=FEAT.mood&&MAP.big;uSun.value.set(TW/2,TH/2,b?MOODFX.center:1,b?MOODFX.edge:1);if(b)uGoT.value=gobo('winL');uCool.value.set(b&&MAP.light==='cool'?1:0,b?MOODFX.glow[MAP.light==='cool'?1:0]:0,b?.4:.72)}
/* 太陽慢慢移動、雲飄過去；整個房間的光和影子一起動 */
function moveSun(t){
 const m=MOOD[MAP.light],g=GOB[MAP.light],k=frozen?0:1,night=MAP.light==='night',sx=Math.sin(t*.12)*k,sz=Math.sin(t*.083+1)*k;
 const cloud=frozen?1:clamp(.84+.26*Math.sin(t*.21+1)+.14*Math.sin(t*.47+2),.42,1.04),at=m.at,X=at[0]+sx*(night?60:330),Z=at[2]+sz*(night?40:210);
 LT.s.position.set(X,at[1],Z);uSl.value.set(X/at[1],Z/at[1]);uGo.value.x=300-sx*330;uGo.value.y=990-sz*210;uGo.value.w=g[1]*cloud;
 const fl=MAP.light==='lamp'||night?1+(frozen?0:.05*Math.sin(t*9.1)*Math.sin(t*3.7)+.03*Math.sin(t*23)):.86+.14*cloud;LT.s.intensity=m.si*.94*fl*(RAIN?.86:1);
 uT.value=frozen?0:t;uWind.value=wind;const beams=stage&&stage.userData.beams;if(beams)for(const b of beams)b.material.opacity=b.userData.op*(night?1:.35+.65*cloud)}
/* 風：平常微風，隔幾秒來一陣 */
let wind=0;const WD=[-.86,.5];
const gust=t=>frozen?0:RULE.wind||GUST?.62+.2*Math.sin(t*1.1):.1+.06*Math.sin(t*1.3)+.9*Math.pow(Math.max(0,Math.sin(t*.5+Math.sin(t*.17)*2)),5);
/* 會飄的布：上緣固定 */
function cloth(w,h,mat,ph,amp){const g=new THREE.PlaneGeometry(w,h,5,7);g.translate(0,-h/2,0);const m=new THREE.Mesh(g,mat),P=g.attributes.position,X=Float32Array.from(P.array);m.userData.own=1;
 return[m,(t,wd)=>{for(let i=0;i<P.count;i++){const x=X[i*3],y=X[i*3+1],k=Math.pow(-y/h,1.4);P.setZ(i,k*amp*(wd*1.1+(.25+wd)*.55*Math.sin(t*2.6+x*.011+y*.006+ph)));P.setX(i,x+k*amp*.25*wd*Math.sin(t*1.7+ph))}P.needsUpdate=true}]}
const leafTex=k=>{const c=mk(64,64),g=c.getContext('2d'),q=seeded(3);g.translate(32,32);if(k==='paper'){g.rotate(.1);g.fillStyle='#fffdf2';g.fillRect(-22,-17,44,34);g.strokeStyle='#8fa6b8';g.lineWidth=2;for(let y=-9;y<14;y+=8){g.beginPath();g.moveTo(-17,y);g.lineTo(17,y);g.stroke()}g.strokeStyle='#d2342c';g.lineWidth=3;g.beginPath();g.moveTo(6,-12);g.lineTo(11,-5);g.lineTo(19,-15);g.stroke()}
 else{g.fillStyle='#fff';g.beginPath();g.moveTo(-28,0);g.quadraticCurveTo(-6,-19,28,0);g.quadraticCurveTo(-6,19,-28,0);g.fill();g.strokeStyle='#0005';g.lineWidth=2.4;g.beginPath();g.moveTo(-28,0);g.lineTo(26,0);for(const x of[-12,0,11]){g.moveTo(x,0);g.lineTo(x-7,-8);g.moveTo(x,0);g.lineTo(x-7,8)}g.stroke()}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t};
function buildLive(C,i,S,D){
 const L=D.live=[],Xw=TW/2,Zw=TH/2,q=seeded(i*17+3),own=(o,b)=>{const m=toon(o,b);m.userData.own=1;return m};
 /* 窗簾 */
 for(const[x,z,col]of S.win)for(const s of[-1,1]){const[m,f]=cloth(230,1330,own({color:s<0?col:lite(col,.08),side:THREE.DoubleSide},{s:300}),x*.01+s,210);m.position.set(x+s*400,-FL+2140,z+30);S.gb.add(m);L.push(f)}
 /* 被風掀起來的筆記本 */
 if(i<2||i===7){const x1=Xw,z1=Zw,dx=x1+620,dz=z1+680,P=i<2?[[-dx,-60],[-720,-dz],[860,-dz],[dx+60,-dz],[560,dz+60],[dx,dz]].map(([x,z])=>[x-680*.12,z+10,.2]):[-z1-560,-z1-1150,z1+560].flatMap(z=>[-900,900].map(x=>[x-1700*.12,z+10,.2]));
  for(const[x,z,r]of P)for(let n=0;n<2;n++){const g=new THREE.PlaneGeometry(166,226,5,1);g.translate(83,0,0);g.rotateX(-Math.PI/2);const m=new THREE.Mesh(g,own({color:n?'#fbf4e0':'#fffef6',side:THREE.DoubleSide},{s:140,k:.5})),A=g.attributes.position,B=Float32Array.from(A.array),ph=q()*6;m.position.set(x,7+n*.8,z);m.rotation.y=r;S.gk.add(m);
   L.push((t,w)=>{const a=clamp((w-.18-n*.14)*2.6+.12*Math.sin(t*5+ph)*w*3,0,2.7);for(let v=0;v<A.count;v++){const s0=B[v*3],e=a*(.55+.45*s0/166);A.setX(v,Math.cos(e)*s0);A.setY(v,Math.sin(e)*s0)}A.needsUpdate=true})}}
 /* 落葉／紙片：陣風時飛過桌面 */
 if(i>=10){ // 新場地在室內：不飄落葉，改成燈球慢慢轉
  if(i===14){const m=new THREE.Mesh(new THREE.SphereGeometry(170,16,10),own({color:'#c8d4ea'},{s:60,k:.4}));m.position.set(0,-FL+2330,-Zw-950);C.add(m);L.push(t=>{m.rotation.y=t*.7})}
  return}
 const paper=i>=4&&i<=7,n=lowEnd?8:paper?10:16,lm=own({map:leafTex(paper?'paper':'leaf'),side:THREE.DoubleSide,transparent:true,alphaTest:.45},{s:40,k:.4,c:1}),lg=new THREE.PlaneGeometry(paper?44:30,paper?34:30);lg.rotateX(-Math.PI/2);const I=new THREE.InstancedMesh(lg,lm,n);I.frustumCulled=false;I.castShadow=true;I.userData.own=1;const cols=paper?['#ffffff','#fff3c4','#e6f0fa']:i===9?['#e0a03a','#c4602a','#8a9a3a']:['#7fae3a','#d9a52e','#c8662c','#a4c04a'],E=[];
 for(let k=0;k<n;k++){I.setColorAt(k,new THREE.Color(cols[k%cols.length]));E.push({x:(q()-.5)*2600,y:-FL,z:(q()-.5)*2200,vy:0,r:q()*6,a:0,b:0,w:(q()-.5)*8,g:1,th:.3+q()*.4})}C.add(I);
 const M=new THREE.Matrix4(),Qt=new THREE.Quaternion(),Er=new THREE.Euler(),One=V3(1,1,1),Ps=V3(0,0,0);
 L.push((t,w,dt)=>{for(let k=0;k<n;k++){const e=E[k],top=e.y>-12&&solid(e.x+Xw,e.z+Zw)?2.5:-FL+3;
   if(e.g){if(w>e.th&&R()<dt*3){e.g=0;e.vy=90+R()*(e.y<-100?1250:180)}}
   if(!e.g){const s=(260+e.th*420)*(.25+w);e.x+=(WD[0]*s+Math.sin(t*2+k)*70)*dt;e.z+=(WD[1]*s+Math.cos(t*1.7+k*2)*60)*dt;e.vy+=(-420+Math.sin(t*4+k)*180)*dt;e.vy=Math.max(e.vy,-120);e.y+=e.vy*dt;e.a+=e.w*dt*.6;e.b+=e.w*dt*.8;e.r+=e.w*dt*.25;if(e.y<=top&&e.vy<0){e.y=top;e.g=1;e.a=e.b=0;e.vy=0}}
   if(e.x<-1700||e.x>1700||e.z>1700||e.z<-1700){e.x=(1200+R()*300)*(WD[0]>0?-1:1);e.z=-700-R()*500;e.y=60+R()*260;e.vy=0;e.g=0}
   M.compose(Ps.set(e.x,e.y,e.z),Qt.setFromEuler(Er.set(e.a,e.r,e.b,'YXZ')),One);I.setMatrixAt(k,M)}I.instanceMatrix.needsUpdate=true});
 /* 夜市：燈籠搖晃、布條、攤車蒸氣 */
 if(i===9){
  for(const[x,y,z,c]of S.lamp){const g=new THREE.Group(),k=new Kit();k.sp(95,c,0,-190,0,1,1.15,1,14);k.cy(46,46,18,'#2b1a10',0,-92,0,12);k.cy(46,46,18,'#2b1a10',0,-310,0,12);k.bar([0,0,0],[0,-80,0],5,'#2b1a10',6);for(let s=0;s<5;s++)k.bar([-24+s*12,-310,0],[-24+s*12,-372,0],3,'#ffd23d',4);g.add(k.build(M_ENV,INK3,false));g.position.set(x,y,z);(z<-Zw-300?S.gb:S.gr).add(g);const ph=x*.01;L.push((t,w)=>{g.rotation.z=Math.sin(t*1.9+ph)*(.05+.16*w)+w*.16;g.rotation.x=Math.sin(t*1.5+ph)*(.04+.1*w)})}
  for(const[x,z,c,t2]of[[-1080,-900,'#e2453a','熱'],[-760,-900,'#ffd23d','鮮'],[420,-960,'#2f8ad0','香'],[740,-960,'#ff8a3a','燙']]){const cv0=mk(128,256),g=cv0.getContext('2d');g.fillStyle=c;g.fillRect(0,0,128,256);g.fillStyle='#fff6e0';g.fillRect(0,0,128,16);txt(g,t2,64,140,'700 92px '+KAI,'#fff6e0');const tx=new THREE.CanvasTexture(cv0);tx.colorSpace=THREE.SRGBColorSpace;const[m,f]=cloth(150,300,own({map:tx,side:THREE.DoubleSide},{s:200,k:.6}),x*.02,120);m.position.set(x-260,-FL+1400,-Zw+z+452);S.gb.add(m);L.push(f)}
  const st=[];for(let k=0;k<(lowEnd?5:12);k++){const m=new THREE.Mesh(new THREE.PlaneGeometry(260,260),new THREE.MeshBasicMaterial({map:dabT,color:'#ffe6c4',transparent:true,opacity:0,depthWrite:false,fog:false}));m.renderOrder=29;m.userData.p=[[-1200,-660],[-900,-660],[330,-700],[640,-700]][k%4];m.userData.k=q();C.add(m);st.push(m)}
  L.push(t=>{for(const m of st){const u=(t*.16+m.userData.k)%1,[x,z]=m.userData.p;m.position.set(x+WD[0]*u*u*260,-FL+760+u*520,-Zw+z+WD[1]*u*120);m.scale.setScalar(.5+u*1.2);m.quaternion.copy(cam.quaternion);m.material.opacity=.26*Math.sin(u*Math.PI)}});
  if(S.bulbs)L.push((t,w)=>{S.bulbs.position.y=Math.sin(t*1.3)*6;S.bulbs.rotation.x=Math.sin(t*1.1)*(.006+.02*w)});
  if(RAIN)rain(C,L)}
}
/* 雨：斜落的雨絲、桌面與地面的水花（位置都在顯示卡上算） */
function rain(C,L){
 const n=lowEnd?420:1100,mix4={transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor},ig=(g,k)=>{const o=new THREE.InstancedBufferGeometry();o.index=g.index;o.attributes={...g.attributes};o.instanceCount=k;return o};
 const G1=ig(new THREE.PlaneGeometry(1,1),n),a=new Float32Array(n*4);for(let i=0;i<n;i++)a.set([(R()-.5)*3600,R(),(R()-.5)*3200-100,R()],i*4);G1.setAttribute('o',new THREE.InstancedBufferAttribute(a,4));
 const m1=new THREE.ShaderMaterial({...mix4,side:THREE.DoubleSide,uniforms:{uT,uWind},vertexShader:`attribute vec4 o;uniform float uT,uWind;varying vec2 u;varying float k;void main(){u=uv;k=o.w;
  float sp=1.25+o.w*.5,h=fract(o.y-uT*sp);vec3 d=normalize(vec3(-.12-.3*uWind,-1.,.06+.14*uWind));vec3 p=vec3(o.x,-880.+h*2200.,o.z)-d*0.;p.xz+=d.xz*(1.-h)*2200.;
  float cd=distance(cameraPosition,p);k*=smoothstep(350.,900.,cd);vec3 s=normalize(cross(d,cameraPosition-p));p+=s*position.x*min(2.4+2.2*o.w,cd*.0026)+d*position.y*(90.+90.*o.w);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader:'varying vec2 u;varying float k;void main(){float a=smoothstep(0.,.5,u.y)*(1.-smoothstep(.85,1.,u.y))*(1.-abs(u.x-.5)*1.7);gl_FragColor=vec4(vec3(.66,.76,1.05)*(1.+k*.5),a*(.42*k+.1*step(.01,k)));}'});
 const A=new THREE.Mesh(G1,m1);A.frustumCulled=false;A.renderOrder=33;A.userData.own=m1.userData.own=1;C.add(A);
 const w=lowEnd?70:190,G2=ig(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),w),b=new Float32Array(w*4),b2=new Float32Array(w*2);for(let i=0;i<w;i++){const s=MAP.slabs[i%MAP.slabs.length],on=i%4<3;b.set(on?[s[0]-TW/2+18,s[1]-TH/2+18,s[2]-36,s[3]-36]:[-1700,-1500,3400,3000],i*4);b2.set([R(),on?1.2:-878],i*2)}G2.setAttribute('o',new THREE.InstancedBufferAttribute(b,4));G2.setAttribute('q',new THREE.InstancedBufferAttribute(b2,2)); // 【線上】
 const m2=new THREE.ShaderMaterial({...mix4,uniforms:{uT},vertexShader:`attribute vec4 o;attribute vec2 q;uniform float uT;varying vec2 u;varying float k;float H(float n){return fract(sin(n)*43758.5);}void main(){u=uv*2.-1.;float c=uT*(1.4+q.x*.7)+q.x*37.,f=floor(c);k=fract(c);float s=f*7.13+q.x*911.;
  vec3 p=vec3(o.x+H(s)*o.z,q.y,o.y+H(s+3.7)*o.w)+position*(q.y>0.?46.:90.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader:'varying vec2 u;varying float k;void main(){float r=length(u),e=.12+k*.8,a=smoothstep(.13,.02,abs(r-e))+.6*smoothstep(.1,.02,abs(r-e*.55))*step(.3,k);a+=smoothstep(.2,.0,r)*step(k,.22)*1.6;gl_FragColor=vec4(.86,.93,1.15,a*(1.-k)*.75);}'});
 const Bm=new THREE.Mesh(G2,m2);Bm.frustumCulled=false;Bm.renderOrder=5;Bm.userData.own=m2.userData.own=1;C.add(Bm)}
let liveT=0;
function liveStep(){const dt=Math.min(Math.max(clock-liveT,0),.05);liveT=clock;wind=gust(clock);moveSun(clock);if(!stage)return;const D=stage.userData;if(!frozen)for(const f of D.live||[])f(clock,wind,dt);
 if(D.lazy)D.lazy.rotation.y=-TURN.a;
 if(D.neon&&!calm)D.neon.forEach((e,i)=>e.material.color.setHSL(.72+.13*Math.sin(clock*.7+i*1.5),1,.62+.05*Math.sin(clock*2.1+i)));
 if(D.spots&&!calm)for(const e of D.spots){const u=e.userData;e.position.x=TW/2+(TW/2-u.r-6)*Math.sin(clock*.31+u.p*1.7);e.position.z=TH/2+(TH/2-u.r-6)*Math.sin(clock*.43+u.p*2.9)}
 if(D.chalk)chalkStep(D.chalk,dt);if(D.dust&&!frozen){const P=D.dust.geometry.attributes.position,X=TW*.6,Z=TH*.62;for(let i=0;i<P.count;i++){let x=P.getX(i)+(WD[0]*wind*170+Math.sin(clock*.6+i)*9)*dt,z=P.getZ(i)+(WD[1]*wind*170+Math.cos(clock*.5+i*2)*9)*dt,y=P.getY(i)+Math.sin(clock*.4+i*1.7)*10*dt;if(x<-X)x+=X*2;else if(WD[0]>0&&x>X)x-=X*2;if(z>Z)z-=Z*2;P.setXYZ(i,x,y,z)}P.needsUpdate=true}}

/* ───────── 立體書桌與環境 ───────── */
/* 桌面貼圖：木紋、塗鴉、地形、窗光都畫在同一張，再依座標貼到每塊桌板上 */
function topCanvas(d,res){
 const M=MAP,c0=mk(TW*res,TH*res),c=c0.getContext('2d'),q=seeded(20041+M.room*977),p=pens(c);c.scale(res,res);
 for(const s of M.deck||M.slabs){c.save();c.beginPath();c.rect(s[0]-3,s[1]-3,s[2]+6,s[3]+6);c.clip();SURF[s[4]](c,s,q,d);if(s[5])for(let i=0;i<6;i++){oval(c,s[0]+s[2]/2,s[1]+s[3]/2,s[2]/2-i*2.4);c.lineWidth=3;c.strokeStyle=`rgba(40,20,6,${.26-i*.04})`;c.stroke()}else if(!s[4].startsWith('book'))for(let i=0;i<6;i++){rr(c,s[0]+i*2.4,s[1]+i*2.4,s[2]-i*4.8,s[3]-i*4.8,11);c.lineWidth=3;c.strokeStyle=`rgba(40,20,6,${.24-i*.036})`;c.stroke()}c.restore()}
 const wd=!!LOOK[M.slabs[0][4]]&&LOOK[M.slabs[0][4]][2]==='wood',px=TW*TH*res*res;const cl=['cloth','mat','plastic','felt'].includes(M.slabs[0][4]),skip=(x,y)=>M.slabs.some(s=>s[4].startsWith('book')&&x>(s[0]-90)*res&&x<(s[0]+s[2]+90)*res&&y>(s[1]-20)*res&&y<(s[1]+s[3]+20)*res);repaint(c0,px/(d<1?1500:620)|0,{skip,z:res*(cl?.24:1),al:cl?.3:wd?.5:.42,sp:wd?.16:1.6,v:wd?52:30,seed:3+M.room});
 for(const s of M.slabs)if(s[4].startsWith('book'))SURF[s[4]](c,s,q,d);
 for(const z of ZONES)if(z.k==='cutmat'||z.k==='glass')drawZone(c,z,q);
 M.background(c,p,q);
 for(const z of ZONES)if(z.k!=='cutmat'&&z.k!=='glass')drawZone(c,z,q);
 const G1=M.light==='sun'||M.slabs[0][4]==='walnut'?['#ffecc4','#4a240a']:['#ffffff','#20262a'];for(let i=0;i<7000*d;i++){const x=q()*TW,y=q()*TH,e=look(DOUT,x,y);if(e>0&&e<RIM&&q()>e/RIM){c.globalAlpha=.14+q()*.22;c.fillStyle=G1[q()<.55?0:1];c.fillRect(x,y,1.4+q()*2.4,1.4+q()*2)}}
 repaint(c0,px/(d<1?6000:2600)|0,{skip,z:res*(cl?.3:.7),al:cl?.16:.34,sp:wd?.3:1.8,v:cl?26:46,seed:31});
 c.globalAlpha=.62;if(M.light==='sun'){const g=c.createRadialGradient(TW*.8,-40,60,TW*.8,-40,1300);g.addColorStop(0,'rgba(255,196,84,.34)');g.addColorStop(1,'rgba(70,24,4,.16)');c.fillStyle=g;c.fillRect(0,0,TW,TH)}else light(c,M.light,0,0,TW,TH);c.globalAlpha=1;
 if(M.pits){c.strokeStyle='#ffce3a';c.lineWidth=5;c.setLineDash([16,11]);for(const t of M.pits){if(t[3]>t[2]){line(c,[t[0]-7,t[1]+8],[t[0]-7,t[1]+t[3]-8]);line(c,[t[0]+t[2]+7,t[1]+8],[t[0]+t[2]+7,t[1]+t[3]-8])}else{line(c,[t[0]+8,t[1]-7],[t[0]+t[2]-8,t[1]-7]);line(c,[t[0]+8,t[1]+t[3]+7],[t[0]+t[2]-8,t[1]+t[3]+7])}}c.setLineDash([])}
 return c0;
}
const LOOK={ // 每張桌的桌體、地板、環境、光線
 pine:['#c98c47','#8a5526','wood'],old:['#8a5526','#5f3514','wood'],old2:['#a06a36','#6d411c','wood'],art:['#d9bd8b','#9c7a48','wood'],walnut:['#5e2f15','#3c1a08','wood'],mat:['#26303d','#8f999f','metal'],stone:['#22272c','#6d767c','metal'],black:['#2f353a','#6d767c','metal'],lam:['#c3cacd','#8f999f','metal'],steel:['#9aa3a8','#79838a','metal'],white:['#e6dfcd','#a8a190','metal'],cloth:['#f3dfd4','#8a5a2e','cloth'],red:['#aab2b7','#8b949a','fold'],granite:['#a9b0a8','#8f978f','stone'],plank:['#3478ab','#7f8a92','metal'],cafe:['#14151c','#2b2d38','metal'],bar:['#4a200c','#2a1208','wood'],plastic:['#f4e6da','#7a4a26','cloth'],felt:['#4a2410','#331606','wood'],ktv:['#101018','#4a4d58','metal']};
const MOOD={
 day:{bg:'#9fd6f0',haze:'#cfe9ee',sky:'#dcefff',gnd:'#8fa87a',hi:1.85,sun:'#fff0c4',si:3,at:[600,1500,-520]},
 sun:{bg:'#f3d79c',haze:'#e9c88e',sky:'#dcd9f2',gnd:'#a98e84',hi:1.75,sun:'#ffdfa6',si:2.9,at:[700,1500,-650]},
 cool:{bg:'#b9d2d2',sky:'#cfe2f4',gnd:'#6f8090',hi:1.85,sun:'#fff3d6',si:2.5,at:[-500,1500,-500]},
 screen:{bg:'#4d6a94',sky:'#b8c8f4',gnd:'#565f8c',hi:1.8,sun:'#ffe6c4',si:2.3,at:[400,1500,-600]},
 fluo:{bg:'#dfe0d2',sky:'#dde4f4',gnd:'#96998f',hi:1.75,sun:'#fff4da',si:2.3,at:[300,1700,-300]},
 lamp:{bg:'#3a1c10',haze:'#4a2418',sky:'#b9a4c4',gnd:'#5c3424',hi:1.95,sun:'#ffcb84',si:3.4,at:[500,1300,-500]},
 lampS:{bg:'#7a5236',sky:'#e2d8ea',gnd:'#a08070',hi:1.75,sun:'#ffe4b0',si:2.6,at:[250,1600,-400]},
 neon:{bg:'#2a2352',sky:'#c4c2f2',gnd:'#5a4a86',hi:1.8,sun:'#f2eeff',si:2.1,at:[400,1500,-600]},
 ktv:{bg:'#24143c',sky:'#b49af2',gnd:'#6a2f78',hi:1.75,sun:'#ffc8f0',si:2,at:[-400,1500,-500]},
 night:{bg:'#141a34',sky:'#8f9ae6',gnd:'#4a3f70',hi:1.8,sun:'#ffcc88',si:2.55,at:[-500,1300,-650]}};
const FLOOR3={terrazzo:'#cbb898',terrazzo2:'#c9a68c',tile:'#c9d0cd',tile2:'#aebbb6',wood:'#c08a52',carpet:'#5d7196',carpet2:'#7c3b31',asphalt:'#3e4252',grass:'#84b04e',track:'#c2583c'};
function floorTex(kind){ // 重複拼貼的動畫風地板
 const c=mk(512,512),g=c.getContext('2d'),q=seeded(9),b=FLOOR3[kind];g.fillStyle=b;g.fillRect(0,0,512,512);
 if(kind==='wood')for(let r=0;r<4;r++)for(let k=0;k<3;k++){const x=k*256-(r%2)*128,y=r*128;g.fillStyle=mix(b,q()<.5?'#ffffff':'#5a2f10',.05+q()*.1);g.fillRect(x,y,256,128);g.strokeStyle=dark(b,.35);g.lineWidth=3;g.strokeRect(x,y,256,128)}
 else if(kind.startsWith('tile')||kind.startsWith('terrazzo')){for(let i=0;i<2;i++)for(let j=0;j<2;j++){g.fillStyle=(i+j)%2?lite(b,.1):b;g.fillRect(i*256,j*256,256,256)}if(kind.startsWith('terrazzo'))for(let i=0;i<260;i++){g.fillStyle=[dark(b,.3),lite(b,.4),'#a86a4a','#7d7a6c'][i%4]+'90';oval(g,q()*512,q()*512,2+q()*5,2+q()*4,q()*3);g.fill()}g.strokeStyle=dark(b,.28);g.lineWidth=4;g.strokeRect(0,0,256,256);g.strokeRect(256,256,256,256);g.strokeRect(256,0,256,256);g.strokeRect(0,256,256,256)}
 else for(let i=0;i<700;i++){g.fillStyle=(q()<.5?lite(b,.16):dark(b,.22))+'a0';g.fillRect(q()*512,q()*512,3+q()*6,3+q()*4)}
 repaint(c,520,{al:.55,sp:2.4,v:58,z:1.5});const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(14,14);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}

/* 環境家具 */
const bookCol=['#b8463c','#2f7a6c','#d8a13c','#3a6aa8','#7a4a8c','#c9b98c','#4f8a4a'];
function desk3(k,x,z,ry,w,d,top,body,o={}){k.at(x,-FL,z,ry,()=>{const h=o.h||FL,m=o.metal;
 k.rb(w,d,34,14,top,0,h-34,0,4,3);
 if(!o.long)k.box(w-90,110,d-70,body,0,h-146,0);
 for(const a of[-1,1])for(const b of[-1,1])k.box(m?30:44,h-34,m?30:44,m||dark(body,.1),a*(w/2-46),0,b*(d/2-46));
 if(!m)for(const a of[-1,1])k.box(30,40,d-120,dark(body,.15),a*(w/2-46),180,0);
 if(o.note){k.at(-w*.12,h,10,.2,()=>{k.rb(170,230,6,4,'#fffdf2',-86,0,0,1);k.rb(170,230,6,4,'#f6f0dc',86,0,0,1);for(let i=0;i<6;i++){k.box(120,.8,4,'#8fa6b8',-86,6,-80+i*30);k.box(120,.8,4,'#8fa6b8',86,6,-80+i*30)}})}
 if(o.pcase)k.at(w*.3,h,-d*.16,-.3,()=>k.rb(230,84,56,26,o.pcase,0,0,0,10,4));
 if(o.books)for(let i=0;i<o.books;i++)k.at(w*.28,h+i*34,d*.12,i*.13-.1,()=>{k.box(200,30,150,bookCol[(i*3+(x|0)+99)%7]);k.box(190,22,152,'#f4ecd4',6,4,0)});
 if(o.bag)k.at(w/2+30,h-430,40,0,()=>{k.rb(90,250,300,30,o.bag,0,0,0,12,3);k.rb(60,170,130,20,dark(o.bag,.15),50,20,0,8,3);k.tor(40,8,dark(o.bag,.3),0,300,0,16,6)});
 if(o.pc){k.box(120,14,150,'#30363c',0,h,-60);k.box(20,120,20,'#30363c',0,h+10,-70);k.at(0,h+100,-60,0,()=>{k.rb(420,30,270,10,'#30363c',0,0,0,4);k.box(384,230,4,'#5fb0f0',0,20,15);k.box(384,40,5,'#2f6fb0',0,20,15);k.box(150,90,6,'#ffffff',-60,110,15)});k.rb(340,120,14,8,'#e6eaec',0,h,110,3);k.rb(60,90,20,28,'#e6eaec',230,h,110,6)}
 if(o.lamp){k.cy(50,46,12,'#3a2a18',0,h,0);k.bar([0,h+10,0],[0,h+190,0],7,'#c9a23c');k.cx(46,46,230,'#2f8a5a',0,h+200,0,18);k.box(200,10,70,'#fff2b8',0,h+150,0)}
})}
const chair3=(k,x,z,ry,seat,leg,o={})=>k.at(x,-FL,z,ry,()=>{const h=520;k.rb(400,380,30,30,seat,0,h-30,0,6,3);for(const a of[-1,1])for(const b of[-1,1])k.box(30,b<0?h+420:h-30,30,leg,a*165,0,b*150);k.at(0,h+190,-150,0,()=>k.rb(390,36,210,14,seat,0,0,0,6,3));k.box(300,24,20,leg,0,200,-150)});
const stool3=(k,x,z,c,h=470)=>k.at(x,-FL,z,.3,()=>{k.cy(170,150,36,c,0,h-36,0,20);for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;k.bar([Math.cos(a)*165,0,Math.sin(a)*165],[Math.cos(a)*110,h-30,Math.sin(a)*110],16,dark(c,.2),8)}k.tor(140,10,dark(c,.25),0,h*.4,0,20,6)});
const shelf3=(k,x,z,ry,w,rows,q,c='#8a5526')=>k.at(x,-FL,z,ry,()=>{const H=rows*330+60;k.box(w,H,40,dark(c,.35),0,0,-150);for(const s of[-1,1])k.box(40,H,320,c,s*(w/2),0,0);for(let r=0;r<=rows;r++)k.box(w,36,320,c,0,r*330,0);for(let r=0;r<rows;r++){let u=-w/2+30;while(u<w/2-70){const t=26+q()*34,h=180+q()*90;if(q()<.9)k.box(t,h,190,bookCol[q()*7|0],u+t/2,r*330+36,30);u+=t+2}}});
function wall3(S,g,o){ // 四面牆；鏡頭繞到牆外時，那一面會收起來
 const kb=S.b,k=S.r;
 const X=TW/2+o.dx,Z=-(TH/2+o.dz),H=2700,c=o.wall;
 const W=X*2+60,D=-Z*2+60;kb.box(W,H,40,c,0,-FL,Z-20);k.box(40,H,D,dark(c,.06),X+20,-FL,0);kb.box(W,170,50,o.skirt,0,-FL,Z-14);k.box(50,170,D,o.skirt,X+14,-FL,0);
 S.l.box(40,H,D,dark(c,.04),-X-20,-FL,0);S.l.box(50,170,D,o.skirt,-X-14,-FL,0);S.f.box(W,H,40,dark(c,.03),0,-FL,-Z+20);S.f.box(W,170,50,o.skirt,0,-FL,-Z+14);
 for(const z of[-900,900]){S.l.box(60,1500,760,'#9a6a3c',-X+6,-FL,z);S.l.box(66,1420,680,'#b98450',-X+8,-FL,z);S.l.box(70,420,440,'#dfe9e6',-X+9,-FL+860,z);S.l.sp(26,'#d9b04a',-X+52,-FL+700,z+280)}
 if(o.plain)return;
 S.f.box(1900,900,40,'#c79a5c',0,-FL+820,-Z-6);S.f.box(1800,800,46,'#7fa06a',0,-FL+870,-Z-10);for(let i=0;i<10;i++)S.f.box(230,170+i%3*60,52,['#fffaf0','#ffd9d0','#fff3b0','#d5ecf6'][i%4],-740+(i%5)*370,-FL+920+(i>4?390:0)-i%3*20,-Z-12);
 if(o.win)for(let i=-2;i<=2;i++){const x=i*1050,k=kb;if(Math.abs(x)>X-300)continue;S.win.push([x,Z+14,o.curtain||'#ecd596']);k.box(860,1300,50,'#e9e2d0',x,-FL+760,Z);k.box(780,1220,54,o.pane||'#fff6d6',x,-FL+800,Z);k.box(30,1220,60,'#cfc6b0',x,-FL+800,Z);k.box(780,26,60,'#cfc6b0',x,-FL+1380,Z);k.box(1060,26,60,'#8a6a44',x,-FL+2140,Z+30);k.box(940,40,130,'#d8cfb8',x,-FL+730,Z)}
 if(o.board){k.box(60,1040,2300,'#a06a34',X-10,-FL+780,-100);k.box(66,960,2220,o.board,X-14,-FL+820,-100);k.box(150,34,2200,'#c9a06a',X-60,-FL+770,-100)}
}
/* 圓椅背的餐椅、燈籠 */
const chair0=(k,c,leg)=>{k.cy(190,180,60,c,0,-FL+430,0,20);for(let a=0;a<4;a++){const t=a*Math.PI/2+.78;k.bar([Math.cos(t)*170,-FL,Math.sin(t)*170],[Math.cos(t)*150,-FL+440,Math.sin(t)*150],15,leg,6)}k.at(0,-FL+470,-170,0,()=>{k.rb(330,46,430,50,c,0,60,0,14,3);k.box(20,90,20,leg,-120,-10,0);k.box(20,90,20,leg,120,-10,0)},-.1)};
const lant3=(k,x,y,z,r0)=>{k.cy(7,7,700,'#8a5a2a',x,y+r0,z,6);k.sp(r0,'#f0402c',x,y,z,1.15,.92,1.15,16);for(const s of[-1,1])k.cy(r0*.5,r0*.5,r0*.2,'#ffcf4a',x,y+s*r0*.88-r0*.1,z,14);k.bar([x,y-r0,z],[x,y-r0*1.9,z],r0*.09,'#ffcf4a',6)};
/* 每張地圖的周遭環境 */
function env3(S,i,q){
 const k=S.k,sd=(x,z)=>Math.abs(z)-TH/2>Math.abs(x)-TW/2?(z<0?S.b:S.f):(x<0?S.l:S.r);
 const x1=TW/2,z1=TH/2,ring=f=>{const dx=x1+620,dz=z1+680;f(-dx,-60,0);f(dx,40,1);f(-720,-dz,2);f(60,-dz-40,3);f(860,-dz,4);f(-dx-40,-dz,5);f(dx+60,-dz,6);f(-520,dz+60,7);f(560,dz+60,8);f(-dx,dz,9);f(dx,dz,10)};
 const bags=['#3f6f9c','#4d7a50','#b86a3a','#6a4a86'],pc=['#d97a8a','#5a94b8','#e0a04c','#6aa86a'];
 const cls=(top,body,o={})=>ring((x,z,n)=>{desk3(k,x,z,(q()-.5)*.06,680,470,top,body,{note:n%2===0,pcase:n%3?pc[n%4]:0,books:n%4===1?3:0,bag:n%2?bags[n%4]:0,...o});chair3(k,x+(q()-.5)*50,z+390,Math.PI+(q()-.5)*.3,o.seat||top,o.leg||body)});
 if(i===15){ // 公園：大樹、矮灌木、小路、路燈
  const tree=(x,z,h,c)=>{const k=sd(x,z);k.at(x,-FL,z,q()*3,()=>{k.cy(74,50,h,'#7a5230',0,0,0,10);k.bar([0,h*.7,0],[150,h+80,60],26,'#7a5230',7,16);k.bar([0,h*.75,0],[-140,h+60,-70],24,'#7a5230',7,14);for(const[a,b,d,r]of[[0,150,0,330],[210,60,90,240],[-220,40,-60,250],[40,60,-220,240],[-60,70,220,230]])k.sp(r,c[(a+r)%2?0:1],a,h+b,d,1,.82,1,10)})};
  tree(-x1-760,-z1-620,1150,['#5f9a3a','#79b348']);tree(x1+820,-z1-520,1250,['#4f8a3a','#6aa644']);tree(-240,-z1-1250,1300,['#6aa644','#8cc052']);tree(1050,-z1-1350,1100,['#5f9a3a','#79b348']);tree(-x1-900,z1+420,1000,['#6aa644','#8cc052']);
  for(let a=0;a<13;a++){const x=-1900+a*320+q()*90,z=-z1-900-q()*160,k=sd(x,z);k.at(x,-FL,z,0,()=>{k.sp(150+q()*50,a%2?'#4f8a3a':'#5f9a44',0,80,0,1.2,.8,1,9);if(a%3===0)for(let n=0;n<5;n++)k.sp(16,['#ff7ab0','#ffd23d','#ffffff'][n%3],-90+n*44,170+q()*30,110,1,1,1,7)})}
  k.at(0,-FL,0,.24,()=>{k.box(5200,6,520,'#d9c49a',0,0,-z1-520);for(let a=0;a<14;a++)k.box(10,8,520,'#c2a878',-2500+a*380,0,-z1-520)});
  for(const x of[-x1-420,x1+520]){const z=-z1-300,k=sd(x,z);k.at(x,-FL,z,0,()=>{k.cy(26,18,1150,'#3f5a4a',0,0,0,10);k.sp(70,'#fff3c4',0,1190,0,1,1,1,12);k.cy(86,30,40,'#3f5a4a',0,1240,0,12)})}
  for(const[x,z,r]of[[x1+620,120,-1.2],[-x1-700,-60,1.3]]){const k=sd(x,z);k.at(x,-FL,z,r,()=>{for(const y of[330,470,590])k.box(720,24,y<400?210:90,'#b0713a',0,y,y<400?40:-60);for(const s of[-1,1]){k.box(26,340,210,'#4a5a52',s*290,0,40);k.box(26,620,26,'#4a5a52',s*290,0,-70)}})}
  return}
 if(i===16){ // 操場：跑道、草地、後排看台、計分板、國旗杆
  k.box(9000,5,1500,'#84b04e',0,-FL,-z1-2300);for(let a=0;a<6;a++)k.box(9000,7,16,'#fff6e8',0,-FL,-z1-560-a*190);
  for(let r=0;r<3;r++)for(const s of[1]){const z=z1+420+r*330,y=r*190;S.f.at(0,-FL+y,z,0,()=>{S.f.box(3800,FL*.55,320,'#c9cfd2',0,0,0);S.f.box(3700,26,150,['#3f8abf','#e0a02e','#3f8abf'][r],0,FL*.55+60,0)})}
  S.b.at(-900,-FL,-z1-1700,0,()=>{for(const s of[-1,1])S.b.box(50,1500,50,'#59636a',s*620,0,0);S.b.box(1500,760,60,'#1f3f33',0,900,0);S.b.box(1560,40,70,'#e8edf0',0,1660,0);S.b.box(1560,40,70,'#e8edf0',0,880,0)});
  S.b.at(900,-FL,-z1-1750,0,()=>{S.b.cy(22,14,2100,'#dfe5e9',0,0,0,10);S.b.sp(34,'#ffcf4a',0,2110,0,1,1,1,10);S.b.box(620,380,10,'#3f8abf',320,1640,0);S.b.box(620,120,14,'#ffffff',320,1770,0)});
  for(let a=0;a<9;a++)S.b.at(-2300+a*600,-FL,-z1-2700-q()*120,0,()=>{S.b.cy(50,36,520,'#7a5230',0,0,0,8);S.b.sp(290,a%2?'#5f9a3a':'#79b348',0,720,0,1,1,1,9)});
  for(const[x,z]of[[-x1-560,-120],[x1+600,40]]){const k=sd(x,z);k.at(x,-FL,z,.4,()=>{k.cy(170,150,420,'#e2602e',0,0,0,8);k.cy(120,120,8,'#ffffff',0,200,0,8)})}
  return}
 if(i===0||i===1){cls(i?'#a8703c':'#d9a25a',i?'#6d411c':'#96602c');wall3(S,0,{dx:1500,dz:1650,wall:'#f3e7c6',skirt:'#a8875a',win:1,board:'#2f6b50'})}
 else if(i===2){cls('#e6cfa0','#a88450',{bag:0,note:0});for(const[x,z]of[[-x1-560,-z1-300],[x1+640,-z1-260],[200,-z1-1100],[-700,-z1-1100]]){const k=sd(x,z);k.at(x,-FL,z,.3,()=>{for(const s of[-1,1])k.bar([s*190,0,120],[0,1250,-40],16,'#b07a3e');k.bar([0,0,-320],[0,1200,-60],16,'#b07a3e');k.box(620,760,26,'#fffaf0',0,430,40);k.box(240,220,30,['#e2483f','#3b82da','#46ab5c'][Math.abs(x|0)%3],-110,650,42);k.box(200,300,30,'#f2d637',130,520,42);k.box(660,30,90,'#8a5526',0,400,50)})};wall3(S,0,{dx:1500,dz:1650,wall:'#f6eddc',skirt:'#c9a876',win:1,board:'#e9d9b0'})}
 else if(i===3){for(const[x,z]of[[-x1-900,0],[x1+900,0],[-900,-z1-800],[700,-z1-800],[-500,z1+820],[900,z1+820]]){desk3(k,x,z,0,1150,560,'#3a4046','#59636a',{metal:'#8a949a'});for(const s of[-1,1])stool3(k,x+s*300,z+470,'#6d8a94');k.cy(70,70,14,'#dff3f6',x-300,0,-60+z);k.cy(66,22,150,'#7fd0dc',x-300,14,z-60);k.cy(22,22,90,'#dff3f6',x-300,164,z-60);k.cy(30,30,190,'#c06ab0',x-120,0,z);k.box(230,60,150,bookCol[(x+9999|0)%7],x+250,0,z)}wall3(S,0,{dx:1700,dz:1700,wall:'#dbe9e6',skirt:'#7f9a9a',win:1,pane:'#eafcff',curtain:'#a9cfd2',board:'#2f5f55'})}
 else if(i===4){ring((x,z,n)=>{desk3(k,x,z,0,760,480,'#e1e6e8','#a9b3b8',{metal:'#8f999f',pc:1});k.at(x,-FL,z+420,q()*.8,()=>{k.cy(170,170,60,'#3a5a8c',0,430,0,18);k.cy(22,22,420,'#59636a',0,20,0,10);for(let a=0;a<5;a++)k.bar([0,60,0],[Math.cos(a*1.257)*210,24,Math.sin(a*1.257)*210],16,'#59636a',6);k.rb(330,50,280,30,'#3a5a8c',0,520,170,10,3)})});wall3(S,0,{dx:1500,dz:1700,wall:'#b9c8dd',skirt:'#5d7196',win:0,board:'#f4f7f8'})}
 else if(i===5){ring((x,z,n)=>{desk3(k,x,z,0,860,520,'#aeb8bd','#8b979d',{metal:'#79838a',books:3+n%3,pc:n%2});chair3(k,x,z+430,Math.PI,'#3f7a5a','#6d777d')});for(let s=0,k=S.b;s<4;s++)k.at(-1500+s*900,-FL,-z1-1500,0,()=>{k.rb(700,340,1250,10,'#8fa39a',0,0,0,6);for(let r=0;r<4;r++){k.box(640,270,350,'#a3b5ac',0,30+r*300,2);k.box(130,24,366,'#5b6b64',0,170+r*300,2)}});wall3(S,0,{dx:1500,dz:1720,wall:'#e8ebdf',skirt:'#93a08f',win:0,board:'#f2efe2'})}
 else if(i===6){for(let s=-2;s<=2;s++){shelf3(S.b,s*1150,-z1-1150,0,1050,5,q);shelf3(S.f,s*1150,z1+1650,Math.PI,1050,5,q)}for(let s=-1;s<=1;s++){shelf3(S.r,x1+1300,s*1100-200,-Math.PI/2,1000,5,q);shelf3(S.l,-x1-1750,s*1100-200,Math.PI/2,1000,5,q)}for(const[x,z]of[[-x1-900,0],[-x1-900,z1+700],[500,z1+900]]){desk3(k,x,z,0,1200,560,'#7a4224','#4a200c',{lamp:1,books:2});for(const s of[-1,1])chair3(k,x+s*330,z+460,Math.PI,'#8a4a28','#4a200c')}for(const s of[-1,1]){chair3(k,s*420,-z1-330,0,'#8a4a28','#4a200c');chair3(k,s*420,z1+330,Math.PI,'#8a4a28','#4a200c')}}
 else if(i===7){for(const z of[-z1-560,-z1-1150,z1+560])for(const x of[-900,900]){desk3(k,x,z,0,1700,420,'#efe8d6','#c9c0a8',{metal:'#9aa3a8',long:1,note:1,books:2});for(const s of[-1,0,1])chair3(k,x+s*520,z+360,Math.PI,'#4a7ab8','#7c868c')}wall3(S,0,{dx:1300,dz:1650,wall:'#eef0e6',skirt:'#9aa593',win:0,board:'#fbfdfd'})}
 else if(i===8){for(const[x,z]of[[-x1-330,-160],[-x1-330,260],[x1+330,-160],[x1+330,260],[-260,-z1-330],[260,-z1-330],[-260,z1+330],[260,z1+330]])stool3(k,x,z,x*z>0?'#d8453a':'#e06a4a');{const k=S.b;k.at(-500,-FL,-z1-1250,0,()=>{k.rb(1300,420,620,20,'#8a5a2e',0,0,0,8);for(const s of[-1,1])k.box(560,440,440,'#a06a38',s*310,80,0);k.rb(760,360,520,40,'#3a3f45',0,620,0,14,3);k.box(600,390,366,'#7fb8c8',-50,680,0);k.cy(30,30,20,'#d9b04a',310,820,190)});k.at(900,-FL,-z1-1250,0,()=>{k.rb(720,620,1700,50,'#bfe0d2',0,0,0,18,4);k.box(730,10,630,'#7fa896',0,1050,0);k.box(30,260,40,'#e9f2ee',-290,1120,320);k.box(30,260,40,'#e9f2ee',-290,700,320);for(let s=0;s<4;s++)k.box(90,70,8,bookCol[s],-60+s*110,1250-(s%2)*130,314)})}{const k=S.r;k.at(x1+1150,-FL,-300,-Math.PI/2,()=>{k.box(1500,560,420,'#a06a38');k.cy(80,70,150,'#d8453a',-400,560,0);k.cy(110,50,120,'#f2efe2',0,560,0);k.cy(60,60,260,'#4f8a4a',400,560,0)})}wall3(S,0,{dx:1450,dz:1550,wall:'#f0dcc0',skirt:'#7fb0a0',win:1,pane:'#fff0c4',curtain:'#e39a8a'})}
 else if(i===10){ // 網咖：一排排電腦、電競椅、霓虹
  const rig=(x,z,n,w=1500)=>{desk3(k,x,z,0,w,520,'#22242e','#15161d',{metal:'#3a3d4a'});for(let s=0;s<3;s++)k.at(x+(s-1)*w/3.1,0,z,0,()=>{const c=['#4fb8ff','#c45cff','#46e0a8','#ff5f9a'][(n+s)%4];k.box(110,12,140,'#2c2f3a',0,0,-90);k.box(22,90,22,'#2c2f3a',0,10,-100);k.rb(390,34,250,10,'#15161d',0,80,-96,3);k.box(362,216,6,c,0,97,-78);k.box(362,60,7,dark(c,.5),0,97,-78);k.box(120,70,8,'#ffffff',-70+n*20%60,190,-78);k.rb(300,96,16,8,'#343846',0,0,70,2);k.box(290,3,5,c,0,8,120);k.rb(50,76,20,22,'#343846',196,0,76,4)})};
  const gc=(x,z,ry,c)=>k.at(x,-FL,z,ry,()=>{for(let a=0;a<5;a++)k.bar([0,60,0],[Math.cos(a*1.257)*200,24,Math.sin(a*1.257)*200],17,'#2a2d38',6);k.cy(24,24,360,'#4a4e5c',0,40,0,10);k.rb(390,380,70,50,'#1b1d26',0,400,0,14,3);k.rb(90,360,84,30,c,0,398,0,12,3);k.at(0,470,-170,0,()=>{k.rb(380,80,640,34,'#1b1d26',0,0,0,14,3);k.rb(120,90,630,20,c,0,4,4,10,3);k.rb(230,104,110,34,c,0,500,10,12,3)},-.13);for(const s of[-1,1])k.rb(60,250,30,16,'#343846',s*215,570,10,8,3)});
  for(const z of[-z1-1060,-z1-1900])for(const x of[-860,860]){rig(x,z,(x>0?1:0)+(z<-z1-1400?2:0));for(let s=-1;s<2;s++)gc(x+s*484,z+440,Math.PI+(q()-.5)*.6,['#d8344a','#3f7cff','#a04cff'][(s+4+(x>0))%3])}
  for(const x of[-900,900]){rig(x,z1+1500,1);for(let s=-1;s<2;s++)gc(x+s*484,z1+1960,Math.PI+(q()-.5)*.5,['#3f7cff','#d8344a','#a04cff'][s+1])}gc(-x1-520,60,Math.PI/2+.3,'#d8344a');gc(x1+520,-40,-Math.PI/2-.2,'#3f7cff');
  wall3(S,0,{dx:1500,dz:2600,wall:'#3d3568',skirt:'#1f1b3a',win:0,plain:1});for(const y of[500,1900]){S.b.box(TW+2900,34,30,'#5a9cff',0,-FL+y,-z1-2600+16);S.r.box(30,34,TH+4000,'#c45cff',x1+1484,-FL+y,0);S.l.box(30,34,TH+4000,'#c45cff',-x1-1484,-FL+y,0)}}
 else if(i===11){ // 酒吧：發亮的酒架、磚牆、高腳椅
  const hs=(x,z,c)=>k.at(x,-FL,z,0,()=>{k.cy(190,160,20,'#3a2a20',0,0,0,20);k.cy(24,24,560,'#b98a3c',0,20,0,10);k.tor(120,10,'#b98a3c',0,220,0,22,6);k.cy(170,160,60,c,0,570,0,22);k.tor(166,9,'#d9b04a',0,582,0,26,6)});
  for(let s=-2;s<=2;s++){hs(s*330,z1+330,'#8a2f22');if(s%2)hs(s*420,-z1-330,'#8a2f22')}hs(-x1-330,60,'#8a2f22');hs(x1+330,-60,'#8a2f22');
  {const k=S.b;k.at(0,-FL,-z1-1330,0,()=>{k.box(2900,900,460,'#4a200c');k.rb(3000,520,50,16,'#7a3f1c',0,900,0,6,3);k.box(2900,1500,60,'#2a1006',0,950,-200);for(let r=0;r<3;r++){k.box(2820,26,250,'#8a4a22',0,1130+r*400,-60);k.box(2800,12,16,'#ffc860',0,1118+r*400,62);for(let b=0;b<26;b++){const x=-1340+b*107,c=['#c4702a','#3f8a4a','#e0a83a','#a83a2a','#d8c8a0','#4a7a9a'][q()*6|0],h=150+q()*70;k.cy(34,34,h,c,x,1156+r*400,-50,10);k.cy(12,12,70,c,x,1156+r*400+h,-50,8);k.box(48,h*.4,6,'#fff0c8',x,1156+r*400+h*.25,-14)}}for(const x of[-1430,1430])k.box(70,1500,300,'#5c2b12',x,950,-60)});
   for(const x of[-1000,-330,330,1000]){k.cy(8,8,700,'#2a1a10',x,-FL+2000,-z1-760,6);k.cy(60,190,130,'#c8862e',x,-FL+1880,-z1-760,18);k.cy(150,150,10,'#fff0b0',x,-FL+1876,-z1-760,18)}}
  for(const[x,z]of[[-x1-1050,-300],[x1+1050,-300],[-900,z1+1150],[900,z1+1150]]){k.cy(380,380,40,'#6a3518',x,-40,z,26);k.cy(40,40,FL-40,'#2a1a10',x,-FL,z,10);k.cy(200,170,30,'#2a1a10',x,-FL,z,18);k.cy(36,36,60,'#ffd27a',x,0,z,12);for(const s of[-1,1])hs(x+s*560,z+60,'#5c3a22')}
  wall3(S,0,{dx:1600,dz:1800,wall:'#8a4630',skirt:'#4a200c',win:0,plain:1});for(let r=0;r<16;r++)for(let b=0;b<14;b++){const x=-2250+b*340+(r%2)*170;if(q()<.55&&Math.abs(x)>1500)S.b.box(310,120,14,['#9c5238','#7a3a26','#a85e42'][q()*3|0],x,-FL+190+r*150,-z1-1800+4)}}
 else if(i===12){ // 餐廳：圓桌、紅椅、燈籠、金魚缸
  for(let a=0;a<8;a++){const t=a/8*TAU+.39;k.at(Math.cos(t)*(x1+300),0,Math.sin(t)*(x1+300),-t-Math.PI/2,()=>chair0(k,'#c8332c','#d9a83a'))}
  const tb=(x,z,c)=>{k.cy(560,560,34,c,x,-34,z,34);k.cy(580,564,260,dark(c,.12),x,-290,z,34);k.cy(200,150,FL-290,'#8a5a2e',x,-FL,z,16);k.cy(250,250,16,'#cfe8ee',x,0,z,26);for(let a=0;a<6;a++){const t=a/6*TAU+.2;k.cy(80,60,12,'#fffdf6',x+Math.cos(t)*430,0,z+Math.sin(t)*430,16);k.at(x+Math.cos(t)*800,0,z+Math.sin(t)*800,-t-Math.PI/2,()=>chair0(k,'#c8332c','#d9a83a'))}k.cy(110,80,60,'#fffdf6',x,16,z,18);k.sp(84,'#e08a3a',x,70,z,1,.5,1)};
  tb(-1650,-z1-900,'#e8453a');tb(200,-z1-1250,'#f2d9b0');tb(1850,-z1-800,'#e8453a');tb(-1500,z1+1100,'#f2d9b0');tb(1500,z1+1100,'#e8453a');
  {const k=S.b;for(let s=-3;s<=3;s++)lant3(k,s*620,-FL+1960-Math.abs(s%2)*130,-z1-1500,150);k.at(-1500,-FL,-z1-2030,0,()=>{k.box(1000,640,360,'#7a2a18');k.box(940,520,300,'#7fd4e8',0,640,0);k.box(1000,40,360,'#7a2a18',0,1160,0);for(let f=0;f<7;f++)k.sp(46,'#ff7a2a',-380+f*125,760+(f%3)*130,152,1.5,.8,.4,10)})}
  wall3(S,0,{dx:2000,dz:2250,wall:'#f3d9b0',skirt:'#b0322a',win:0,plain:1})}
 else if(i===13){ // 過年的客廳：沙發、電視櫃、金桔、春聯
  for(const[x,z,r]of[[0,-z1-330,0],[0,z1+330,Math.PI],[-x1-330,0,Math.PI/2],[x1+330,0,-Math.PI/2]])chair3(k,x,z,r,'#c23a30','#8a4a22');
  const sofa=(k,x,z,ry,w,c)=>k.at(x,-FL,z,ry,()=>{k.rb(w,620,220,40,dark(c,.12),0,60,0,16,3);const n=w/560|0;for(let s=0;s<n;s++){const u=(s-(n-1)/2)*(w-180)/n;k.rb((w-200)/n,540,130,50,c,u,270,30,22,3);k.rb((w-200)/n,150,430,50,lite(c,.06),u,380,-220,22,3)}for(const s of[-1,1])k.rb(130,620,470,46,dark(c,.05),s*(w/2-40),60,0,22,3)});
  sofa(S.b,-300,-z1-1330,0,2300,'#a8683a');sofa(S.l,-x1-1250,300,Math.PI/2,1500,'#a8683a');for(const[x,c]of[[-1000,'#e2453a'],[-250,'#ffd23d'],[420,'#e2453a']])S.b.at(x,-FL+430,-z1-1330,.2,()=>S.b.rb(300,90,280,60,c,0,0,-40,26,3));
  S.r.at(x1+1230,-FL,-100,-Math.PI/2,()=>{const k=S.r;k.rb(1900,460,460,16,'#7a4424',0,0,0,8,3);k.box(860,330,12,'#5c3018',-460,60,232);k.box(860,330,12,'#5c3018',460,60,232);k.rb(1000,330,700,36,'#2a2622',0,470,0,14,3);k.box(860,540,14,'#6fb8d8',-40,560,168);k.box(860,170,15,'#d8453a',-40,560,168);k.cy(26,26,14,'#c9b89a',460,820,168,12);k.cy(120,80,200,'#e8b43a',-760,460,0,18);k.cy(120,80,200,'#e8b43a',760,460,0,18)});
  for(const x of[-1650,1500]){const k=S.b;k.at(x,-FL,-z1-1330,0,()=>{k.cy(210,150,330,'#c8332c',0,0,0,22);k.tor(206,18,'#e8b43a',0,320,0,26,6);k.cy(24,24,300,'#6a4424',0,320,0,8);for(let a=0;a<26;a++){const t=a*2.4,h=q();k.sp(120-h*40,'#4a8a3a',Math.cos(t)*(230-h*150),600+h*560,Math.sin(t)*(230-h*150),1,.85,1,8)}for(let a=0;a<30;a++){const t=a*1.9,h=q();k.sp(34,'#ff9a2a',Math.cos(t)*(330-h*190),570+h*600,Math.sin(t)*(330-h*190),1,1,1,8)}})}
  for(const s of[-1,1])lant3(S.b,s*1050,-FL+1900,-z1-1080,170);
  desk3(k,900,z1+1000,.1,1100,560,'#8a4a22','#5c3018',{books:2});desk3(k,-1000,z1+1000,-.1,900,560,'#8a4a22','#5c3018',{note:0});k.cy(150,90,60,'#e2453a',-1000,0,z1+1000,20);for(let a=0;a<7;a++)k.sp(52,'#ff9a2a',-1000+Math.cos(a)*70,74+(a===6?50:0),z1+1000+Math.sin(a)*70);
  wall3(S,0,{dx:1550,dz:1800,wall:'#f1dcb8',skirt:'#8a5a34',win:0,plain:1})}
 else if(i===14){ // KTV 包廂：U 型沙發、大螢幕、喇叭、矮凳
  const c='#7a2a6a',sofa=(k,x,z,ry,w)=>k.at(x,-FL,z,ry,()=>{k.box(w,190,600,'#241028',0,0,0);const n=Math.round(w/520);for(let s=0;s<n;s++){const u=(s-(n-1)/2)*w/n;k.rb(w/n-14,560,180,40,c,u,190,20,20,3);k.rb(w/n-14,170,560,50,lite(c,.07),u,330,-250,22,3);k.sp(20,'#e0b45a',u,640,-150)}k.box(w,16,20,'#ff6ad0',0,150,304)});
  sofa(S.b,0,-z1-820,0,2500);sofa(S.l,-x1-900,0,Math.PI/2,1700);sofa(S.r,x1+900,0,-Math.PI/2,1700);for(const x of[-700,0,700])k.at(x,-FL,z1+480,.2,()=>{k.cy(210,200,360,'#5a2a7a',0,0,0,24);k.cy(214,214,60,'#a04cc0',0,330,0,24)});
  {const k=S.b;for(const s of[-1,1]){k.at(s*1500,-FL,-z1-1380,-s*.3,()=>{k.rb(460,420,1500,20,'#17131f',0,0,0,8,3);for(const[y,r0]of[[330,170],[800,170],[1220,90]]){k.at(0,y,212,0,()=>{k.cy(r0,r0,14,'#3a3448',0,0,0,24);k.cy(r0*.6,r0*.8,20,'#8a5cff',0,6,0,24);k.sp(r0*.26,'#d8c8ff',0,20,0)},Math.PI/2)}})}k.box(1900,1080,50,'#0d0a14',0,-FL+980,-z1-1500);for(let s=0;s<4;s++)for(const m of[-1,1])k.box(44,1500,20,s%2?'#ff4fb0':'#4a9cff',m*(1150+s*150),-FL+700,-z1-1575)}
  wall3(S,0,{dx:1450,dz:1600,wall:'#4a2a62',skirt:'#1c1028',win:0,plain:1})}
 else{const stall=(x,z,ry,c,t)=>{const k=sd(x,z);k.at(x,-FL,z,ry,()=>{for(const a of[-1,1])for(const b of[-1,1])k.box(36,b<0?1750:1550,36,'#8b949a',a*640,0,b*300);k.box(1300,620,520,dark(c,.12),0,0,0);k.box(1240,300,530,'#fff3dc',0,150,0);for(let s=0;s<7;s++)k.box(60,40,540,c,-540+s*180,60,0);k.rb(1380,600,40,10,'#dfe4e7',0,620,0,6);for(let s=0;s<8;s++)k.at(-602+s*172,1640,0,0,()=>k.box(172,30,900,s%2?'#fff6e4':c,0,0,0),.22);for(let s=0;s<8;s++)k.box(172,120,14,s%2?c:'#fff6e4',-602+s*172,1420,440);for(let s=0;s<5;s++){k.cy(70,60,60,['#e0a04c','#c4452a','#f2d08a'][s%3],-480+s*240,660,60);k.cy(60,60,30,['#8a3a1c','#ffce6a','#4f8a4a'][s%3],-480+s*240,700,60)}k.rb(900,30,230,10,t,0,1180,-280,6)})};
  stall(-1080,-z1-900,0,'#e2453a','#ffd23d');stall(420,-z1-960,0,'#2f8ad0','#ff8a3a');stall(1900,-z1-900,0,'#e08a2a','#ffd23d');stall(x1+1100,-200,-Math.PI/2,'#46a05c','#ffd23d');stall(-x1-1650,-500,Math.PI/2,'#8a4ac0','#ffd23d');stall(-x1-1650,950,Math.PI/2,'#e2453a','#ffd23d');stall(-500,z1+1750,Math.PI,'#2f8ad0','#ffd23d');stall(1100,z1+1750,Math.PI,'#e08a2a','#ff8a3a');for(const[x,z,c]of[[-330,-z1-760,'#ff5a3a'],[1160,-z1-780,'#ffb02a'],[x1+900,560,'#ff5a3a']]){k.cy(12,12,960,'#59616a',x,-FL,z,8);k.bar([x,60,z],[x+70,60,z],8,'#59616a');S.lamp.push([x+70,60,z,c])}for(const[x,z]of[[-1500,z1+500],[900,-z1-420],[-700,-z1-430]])k.at(x,-FL,z,.4,()=>{k.rb(360,260,240,14,'#3a78c8',0,0,0,8);k.box(330,20,230,'#2a5a9c',0,240,0);for(let s=0;s<3;s++)k.cy(34,30,150,'#4f9a5a',-100+s*100,190,0,10)});
  for(const[x,z]of[[-x1-330,0],[-x1-330,-300],[x1+330,250],[x1+330,-120],[-300,z1+330],[360,z1+330]])stool3(k,x,z,x>0?'#3a78c8':'#e2453a',430);
  for(const[x,z]of[[-x1-1000,350],[1000,z1+900]]){desk3(k,x,z,.1,760,560,'#d8402f','#aab2b7',{metal:'#8b949a',long:1});for(const s of[-1,1])stool3(k,x+s*560,z,'#3a78c8',430)}
 }
}
let motes=null;
/* 大地圖：桌腳貼地的影子，順著陽光斜斜拉長 */
function legShade(G){
 const t=fxTex(128,64,c=>{const r=c.createRadialGradient(26,32,2,26,32,30);r.addColorStop(0,'#000');r.addColorStop(.5,'#000a');r.addColorStop(1,'#0000');c.fillStyle=r;c.fillRect(0,0,64,64);const l=c.createLinearGradient(20,0,126,0);l.addColorStop(0,'#000c');l.addColorStop(1,'#0000');c.fillStyle=l;poly(c,[[20,18],[126,6],[126,58],[20,46]]);c.fill()}),m=new THREE.MeshBasicMaterial({map:t,color:'#1a0c22',transparent:true,opacity:MOODFX.leg,depthWrite:false,fog:false}),at=MOOD[MAP.light].at,a=Math.atan2(at[2],-at[0]);m.userData.own=1;
 for(const[x,y,w,h]of MAP.deck||MAP.slabs)for(const i of[-1,1])for(const j of[-1,1]){const g=new THREE.PlaneGeometry(330,130).rotateX(-Math.PI/2);g.translate(118,0,0);const p=new THREE.Mesh(g,m);p.position.set(x+w/2+i*(w/2-56)-TW/2,-FL+3,y+h/2+j*(h/2-56)-TH/2);p.rotation.y=a;p.renderOrder=1;G.add(p)}}
/* 大地圖：窗戶斜斜投在桌邊的光，看得出一格一格的窗框；雲飄過時跟著變淡 */
function winPools(G,warm){
 const t=fxTex(512,384,c=>{c.translate(118,18);c.transform(1,0,-.3,1,0,0);c.fillStyle='#fff';for(let j=0;j<3;j++)for(let i=0;i<4;i++){const h=j?118:86,y=j?96+(j-1)*128:0;c.fillRect(i*88+(i>1?16:0),y,78,h)}}),soft=mk(512,384),h=soft.getContext('2d');h.filter='blur(3px)';h.drawImage(t.image,0,0);h.filter='none';h.globalCompositeOperation='destination-in';const f=h.createLinearGradient(0,0,0,384);f.addColorStop(0,'#000');f.addColorStop(.6,'#000c');f.addColorStop(1,'#0002');h.fillStyle=f;h.fillRect(0,0,512,384);const tx=new THREE.CanvasTexture(soft);tx.colorSpace=THREE.SRGBColorSpace;tx.anisotropy=4;t.dispose();
 for(const[x,z,w,o]of MOODFX.pools){const g=new THREE.PlaneGeometry(w,w*.75).rotateX(-Math.PI/2),m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:tx,color:warm?'#ffc765':'#a9d6ff',transparent:true,opacity:o*(warm?MOODFX.pool[0]:MOODFX.pool[1]),depthWrite:false,blending:THREE.AdditiveBlending,fog:false,polygonOffset:true,polygonOffsetFactor:-1}));
  m.position.set((x-.5)*TW,1.2,(z-.5)*TH);m.renderOrder=2;m.userData.own=m.material.userData.own=1;m.userData.op=m.material.opacity;(G.userData.beams||(G.userData.beams=[])).push(m);G.add(m)}}
/* 粉筆灰：幾粒比較大的，飄著飄著閃一下。直接畫在最上層的標示畫布，才不會被手繪濾鏡抹掉 */
function chalkDust(G,lk){
 if(!FEAT.mood||calm||!SCHOOL.includes(MAP.id)||lk==='lamp')return;const n=MOODFX.chalk[MAP.big?1:0]>>(lowEnd?1:0),q=seeded(77);
 G.userData.chalk=Array.from({length:n},(_,i)=>({x:q()*TW,y:q()*TH,z:50+q()*260,r:1.1+q()*1.5,w:.42+i%5*.07,p:i*2.39}))}
function chalkStep(L,dt){for(const m of L){m.x+=(WD[0]*wind*120+Math.sin(clock*.37+m.p)*13)*dt;m.y+=(WD[1]*wind*120+Math.cos(clock*.31+m.p*1.6)*11)*dt;m.z+=(Math.sin(clock*.5+m.p)*9-4)*dt;m.x=(m.x+TW)%TW;m.y=(m.y+TH)%TH;if(m.z<34)m.z=300}}
function chalkDraw(c){
 const L=stage&&stage.userData.chalk;if(!L||KO.now||CH.now||G.paused)return;c.save();c.globalCompositeOperation='lighter';
 for(const m of L){const v=Math.max(0,Math.sin(clock*m.w+m.p))**4;if(v<.03)continue;const e=Math.max(Math.abs(m.x/TW*2-1),Math.abs(m.y/TH*2-1)),p=toScreen(m.x,m.y,m.z),r=m.r*(V.port?.9:1.15),a=v*(.3+.4*e);c.fillStyle=`rgba(255,240,205,${a*.22})`;c.beginPath();c.arc(p.x,p.y,r*3.2,0,TAU);c.fill();c.fillStyle=`rgba(255,250,232,${a})`;c.beginPath();c.arc(p.x,p.y,r,0,TAU);c.fill()}c.restore()}
/* 發光的燈泡串（夜市）與黑板字等小貼圖 */
function extras(G,i,S){
 /* 窗光光束與灰塵：用刷痕畫出來的半透明光帶 */
 const lk=MAP.light,ray3=(x,z,w,h,tilt,yaw,op,col)=>{const t=fxTex(128,256,(c,q)=>{const g=c.createLinearGradient(0,0,0,256);g.addColorStop(0,'#fff');g.addColorStop(.75,'#ffffff70');g.addColorStop(1,'#fff0');for(let k=0;k<26;k++){c.globalAlpha=.05+q()*.11;c.fillStyle=g;const a=q()*96,b=6+q()*34;c.fillRect(a,0,b,256)}c.globalCompositeOperation='destination-in';const e=c.createLinearGradient(0,0,128,0);e.addColorStop(0,'#0000');e.addColorStop(.25,'#000');e.addColorStop(.75,'#000');e.addColorStop(1,'#0000');c.globalAlpha=1;c.fillStyle=e;c.fillRect(0,0,128,256)});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:t,color:col,transparent:true,opacity:op,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,fog:false}));m.userData.own=m.material.userData.own=1;m.geometry.translate(0,h/2,0);m.position.set(x,-60,z);m.rotation.set(tilt,yaw,0,'YXZ');m.renderOrder=30;m.userData.op=op;(G.userData.beams||(G.userData.beams=[])).push(m);G.add(m)};
 if(lk==='sun'){for(const[x,w,o]of[[-420,330,.6],[40,250,.5],[430,380,.62]])ray3(x,120,w,1700,-.95,-.55,o,'#ffdf9c')}
 if(FEAT.mood&&MAP.big){const wm=lk==='sun';for(const[x,z,w,o]of[[-1010,-250,360,.5],[930,-230,330,.46],[-560,-330,240,.34]])ray3(x,z,w,1750,-.95,wm?-.55:.5,o*(wm?1:.75),wm?'#ffdf9c':'#e4f6ee');legShade(G);winPools(G,wm)}
 chalkDust(G,lk);
 if(lk==='lamp')for(const[x,z]of[[-TW*.25,-TH*.26],[TW*.25,TH*.26]])ray3(x,z,520,900,-.5,0,.5,'#ffb35c');
 if(lk==='cool')ray3(-200,60,620,1600,-.9,.5,.36,'#e8f6e0');
 if(lk==='day')for(const[x,w,o]of[[-520,420,.34],[260,360,.3]])ray3(x,-80,w,1900,-.8,-.5,o,'#fff6d0');
 if(lk==='night')for(const x of[-520,420])ray3(x,-60,560,1100,-.7,0,.42,'#ffae4a');
 if(lk==='neon')for(const[x,c]of[[-560,'#4a8cff'],[560,'#c04cff']])ray3(x,-120,520,1000,-.6,0,.34,c);
 if(lk==='ktv')for(const[x,y,c]of[[-520,.5,'#ff4fb0'],[60,-.2,'#4ac8ff'],[560,-.5,'#a06cff']])ray3(x,-80,360,1300,-.6,y,.42,c);
 if(lk!=='fluo'){const n=lowEnd?40:90,p=new Float32Array(n*3),q=seeded(12);for(let k=0;k<n;k++){p[k*3]=(q()-.5)*TW*1.15;p[k*3+1]=40+q()*430;p[k*3+2]=(q()-.5)*TH*1.2}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));const D=new THREE.Points(g,new THREE.PointsMaterial({map:dabT,color:lk==='screen'?'#a9d0ff':'#ffe9b8',size:9,transparent:true,opacity:.6,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));D.material.userData.own=0;D.renderOrder=31;G.add(D);G.userData.dust=motes=D}else motes=null;
 const X=TW/2,Z=TH/2,basic=c=>{const m=new THREE.MeshBasicMaterial({color:c});m.userData.own=1;return m};
 if(i===9){const g=new THREE.SphereGeometry(26,10,8),m=basic('#ffe9a0'),n=36,I=new THREE.InstancedMesh(g,m,n*2),M=new THREE.Matrix4();for(let r=0;r<2;r++)for(let k=0;k<n;k++){const t=k/(n-1);M.setPosition(-1900+t*3800,560-Math.sin(t*Math.PI*4%Math.PI)*110,-Z-560-r*620);I.setMatrixAt(r*n+k,M)}S.gb.add(I);S.bulbs=I}
 if(i===9)for(const[x,z,t,ry]of[[-1080,-900,'蚵仔煎',0],[420,-960,'大腸包小腸',0],[1900,-900,'地瓜球',0],[X+1100,-200,'珍珠奶茶',-Math.PI/2]])for(const r of[ry!==0]){(r?S.gr:S.gb).add(decal(1000,250,r?x-270:x,-FL+300,r?z:-Z+z+270,c=>txt(c,t,0,6,'700 170px '+KAI,'#c42a1c'),{up:1,s:.6,ry,basic:1}))}
 const board=(t,col,s)=>{const p=decal(1500,700,X+(i===3?1700:i===7?1300:1500)-52,-FL+1300,-100,c=>{t.forEach(([w,x,y,z,a])=>{c.save();c.translate(x,y);c.rotate(a||0);txt(c,w,0,0,`700 ${z}px ${KAI}`,col);c.restore()})},{up:1,basic:1,s:.5,ry:-Math.PI/2});S.gr.add(p)};
 if(i<2)board([['值日生：小明、小美',0,-180,110],['下課十分鐘',0,60,200,-.03],['不要在教室奔跑',0,260,90]],'#f4f1e4');
 if(i===3)board([['酸鹼中和實驗',0,-120,170],['先戴護目鏡！',0,140,130,.03]],'#f4f1e4');
 if(i===16)S.gb.add(decal(1400,680,-900,-FL+1280,-Z-1662,c=>{txt(c,'校慶運動會',0,-150,'700 170px '+KAI,'#f4f1e4');txt(c,'紅隊 32   藍隊 32',0,60,'700 120px '+KAI,'#ffdf7a');txt(c,'最後一棒！',0,230,'700 110px '+KAI,'#f4f1e4')},{up:1,basic:1,s:.5}));
 /* 後牆上的招牌、螢幕（自己發亮，不受燈光影響） */
 const sign=(w,h,x,y,z,f)=>S.gb.add(decal(w,h,x,-FL+y,-Z+z,f,{up:1,basic:1,s:.5}));
 const glow=(c,t,x,y,z,col,f=SANS)=>{for(const[w,a]of[[46,'30'],[26,'50'],[12,'a0']]){c.lineWidth=w;c.lineJoin='round';c.strokeStyle=col+a;c.font=`900 ${z}px ${f}`;c.textAlign='center';c.textBaseline='middle';c.strokeText(t,x,y)}txt(c,t,x,y,`900 ${z}px ${f}`,'#fff')};
 if(i===10)sign(2600,760,0,1480,-2572,c=>{glow(c,'爆肝網咖',-120,-90,300,'#c04cff');glow(c,'24H 不打烊',120,210,170,'#3f9cff')});
 if(i===11)sign(1500,420,0,2230,-1500,c=>glow(c,'微醺酒吧',0,0,250,'#ff9a2a',KAI));
 if(i===12)sign(1900,1000,350,1350,-2222,c=>{c.fillStyle='#c42a22';c.fillRect(-900,-330,1800,660);c.lineWidth=26;c.strokeStyle='#ffcf4a';c.strokeRect(-870,-300,1740,600);txt(c,'福氣大酒樓',0,10,'700 300px '+KAI,'#ffdf7a')});
 if(i===13){sign(700,700,-300,1560,-1772,c=>{c.rotate(Math.PI/4);c.fillStyle='#d2261e';c.fillRect(-235,-235,470,470);c.lineWidth=14;c.strokeStyle='#ffcf4a';c.strokeRect(-215,-215,430,430);c.rotate(-Math.PI/4);txt(c,'春',0,14,'700 360px '+KAI,'#ffdf7a')});for(const[x,t]of[[-900,'恭喜發財'],[300,'歲歲平安']])sign(300,1300,x,1450,-1772,c=>{c.fillStyle='#d2261e';c.fillRect(-140,-640,280,1280);[...t].forEach((w,n)=>txt(c,w,0,-460+n*310,'700 230px '+KAI,'#2a120a'))})}
 if(i===14)sign(1820,1000,0,1520,-1470,c=>{c.fillStyle=lin(c,-900,-490,900,490,'#3a2a9c','#a03ab0','#ff7a5a');c.fillRect(-890,-480,1780,960);oval(c,470,-170,150);c.fillStyle='#ffe28a';c.fill();for(let n=0;n<6;n++){c.fillStyle=['#2a1f6acc','#1d1650cc'][n%2];poly(c,[[-890+n*300,480],[-700+n*300,110+n%3*70],[-470+n*300,480]]);c.fill()}c.font='900 150px '+SANS;c.textAlign='center';c.lineJoin='round';c.lineWidth=30;c.strokeStyle='#120a2c';c.strokeText('筆芯盒之歌',0,-120);c.fillStyle='#fff';c.fillText('筆芯盒之歌',0,-120);c.font='900 100px '+SANS;c.strokeText('彈出去就回不來～',0,330);c.fillStyle='#ffe23d';c.fillText('彈出去就回不來～',0,330)});
 if(i===7)board([['學測倒數 17 天',0,-120,190],['今日小考：第三章',0,140,120]],'#2c5fc8');
}
/* 軟木杯墊：薄薄一片，筆芯盒滑得過去 */
function cork3(z){const r0=z.hw,G=new THREE.Group(),K=new Kit(),q=seeded(z.x|0);K.cy(r0,r0,3,'#b07c42',0,0,0,36);G.add(K.build(M_VC,INK1));
 G.add(decal(r0*2,r0*2,0,3.4,0,c=>{oval(c,0,0,r0-1);c.fillStyle='#d9a868';c.fill();c.save();c.clip();for(let i=0;i<170;i++){c.fillStyle=['#8a5a2a','#f0cc96','#6a401a'][q()*3|0];oval(c,(q()*2-1)*r0,(q()*2-1)*r0,.9+q()*2.2,.7+q()*1.4,q()*3);c.fill()}c.restore();oval(c,0,0,r0-8);c.lineWidth=3;c.strokeStyle='#5c2a10';c.stroke();txt(c,'乾杯',0,3,'700 36px '+KAI,'#5c2a10')}));return G}
/* 餐廳的玻璃轉盤：畫在透明圓盤上，跟著 TURN.a 轉 */
function lazySusan(z){
 const R0=z.hw,G=new THREE.Group(),K=new Kit();G.add(decal(R0*2,R0*2,0,1.1,0,c=>{
  oval(c,0,0,R0-2);c.fillStyle=lin(c,-R0,-R0,R0,R0,'#d8f3f8c8','#9fd6e2b0','#c8eef6c0');c.fill();c.lineWidth=7;c.strokeStyle='#f4fdff';c.stroke();oval(c,0,0,R0-14);c.lineWidth=2;c.strokeStyle='#3f8ba0b0';c.stroke();
  c.strokeStyle='#ffffffd0';c.lineWidth=3;for(let i=0;i<12;i++){c.save();c.rotate(i/12*TAU);c.beginPath();c.ellipse(0,-R0*.68,16,R0*.2,0,0,TAU);c.stroke();oval(c,0,-R0*.9,5);c.fillStyle='#d5302cc0';c.fill();c.restore()}
  oval(c,0,0,R0*.36);c.lineWidth=5;c.strokeStyle='#d5302cb0';c.stroke();txt(c,'福',0,4,'700 86px '+KAI,'#d5302cc8');c.lineWidth=16;c.lineCap='round';c.strokeStyle='#ffffff90';c.beginPath();c.arc(0,0,R0*.82,3.6,4.35);c.stroke()}));
 K.tor(R0-2,2.4,'#eef8fb',0,1.4,0,60,6);G.add(K.build(M_VC,null));return G}
/* KTV 移動的炫彩光斑：只落在桌面範圍內 */
let spotT=null;
function partySpots(G){
 if(!spotT){const c=mk(128,128),g=c.getContext('2d'),q=g.createRadialGradient(64,64,4,64,64,63);q.addColorStop(0,'rgba(255,255,255,1)');q.addColorStop(.45,'rgba(255,255,255,.62)');q.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=q;g.fillRect(0,0,128,128);spotT=new THREE.CanvasTexture(c)}
 return Array.from({length:lowEnd?5:8},(_,i)=>{const m=new THREE.MeshBasicMaterial({map:spotT,color:['#ff3f9e','#35c8ff','#8a5cff','#ffd23d','#3dffb0','#ff6a3d','#4a7dff','#ff4fe0'][i],transparent:true,opacity:.42,depthWrite:false,fog:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor}),r0=62+i%3*22,e=new THREE.Mesh(new THREE.PlaneGeometry(r0*2,r0*1.7).rotateX(-Math.PI/2),m);e.renderOrder=2;e.userData={own:1,r:r0,p:i*2.4};m.userData.shared=1;e.position.set(r0+20+(i*337)%(TW-r0*2-40),1.6,r0+20+(i*211)%(TH-r0*2-40));G.add(e);return e})}
/* 中間挖洞的桌子：四塊桌板圍出水槽，槽壁是不鏽鋼，底下全黑 */
function sinkDesk(k,G,M,L){
 for(const[x,y,w,h]of M.slabs)k.box(w,33,h,L[0],x+w/2,-34,y+h/2);
 if(M.thru)return; // 看台的縫直接看得到地面
 for(const[x,y,w,h]of M.pits){const D=190,t=8,c='#aeb8be';k.box(w,D,t,c,x+w/2,-D-34,y-t/2);k.box(w,D,t,dark(c,.2),x+w/2,-D-34,y+h+t/2);k.box(t,D,h,dark(c,.1),x-t/2,-D-34,y+h/2);k.box(t,D,h,dark(c,.28),x+w+t/2,-D-34,y+h/2);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#05040a',fog:false}));m.userData.own=1;m.position.set(x+w/2,-D-20,y+h/2);G.add(m)}}
/* 組出整張桌子 */
function buildWorld(res,detail){
 const G=new THREE.Group(),i=MAP.room,M=MAP,tc=topCanvas(detail,res),tx=new THREE.CanvasTexture(tc);tx.colorSpace=THREE.SRGBColorSpace;tx.anisotropy=8;
 const own=detail===1,topM=toon({map:tx},{s:620,k:.62,a:own?'.38*(1.-dA*.92)':.38,wet:M.out?1:0,decal:own?1:0});if(own){readDesk(tc);if(!uDecal.value)clearDecals()}topM.userData.own=1;const k=new Kit(),O=new THREE.Group(),gl=[];
 G.position.set(-TW/2,0,-TH/2); // 內部直接用遊戲座標
 for(const s of M.deck||M.slabs){const[x,y,w,h,m]=s,bk=m.startsWith('book'),cx=x+w/2,cz=y+h/2,sh=s[5]?new THREE.Shape().absarc(0,0,w/2,0,TAU):rrect(w,h,bk?3:12);if(M.deck)for(const[a,b,u,v]of M.pits){const o=new THREE.Path();o.moveTo(a-cx,b-cz);o.lineTo(a-cx,b+v-cz);o.lineTo(a+u-cx,b+v-cz);o.lineTo(a+u-cx,b-cz);o.closePath();sh.holes.push(o)}const g=new THREE.ShapeGeometry(sh,s[5]?48:6);g.rotateX(Math.PI/2);const p=g.attributes.position,u=g.attributes.uv,idx=g.index.array;for(let a=0;a<idx.length;a+=3){const t=idx[a];idx[a]=idx[a+1];idx[a+1]=t}
  for(let a=0;a<p.count;a++)u.setXY(a,(p.getX(a)+cx)/TW,1-(p.getZ(a)+cz)/TH);const nn=g.attributes.normal;for(let a=0;a<nn.count;a++)nn.setXYZ(a,0,1,0);g.translate(cx,.15,cz);const t=new THREE.Mesh(g,topM);t.receiveShadow=true;G.add(t);if(RULE.gloss&&own)gl.push(g);
  if(bk){const c=m==='book'?'#7d1f22':'#1f6a8c';k.rb(w,h,5,3,c,cx,-5,cz,.8);k.box(w-8,24,h-8,'#f4ecd4',cx,-29,cz);k.rb(w,h,5,3,c,cx,-34,cz,.8);continue}
  if(s[5]&&m==='granite'){ // 公園石桌：厚石板、石墩、四張石椅
   k.cy(w/2-14,w/2,58,LOOK[m][0],cx,-58,cz,48);k.cy(150,190,FL-150,LOOK[m][1],cx,-FL,cz,20);k.cy(330,300,70,dark(LOOK[m][1],.12),cx,-FL,cz,28);for(let a=0;a<4;a++){const t=a*Math.PI/2+.78;k.cy(150,130,400,'#a3aaa2',cx+Math.cos(t)*(w/2+230),-FL,cz+Math.sin(t)*(w/2+230),20)}continue}
  if(s[5]){ // 圓桌：桌面圓盤、垂下來的桌布、中央桌腳
   k.cy(w/2,w/2,34,LOOK[m][0],cx,-34,cz,56);k.cy(w/2+22,w/2+4,150,'#f3e2d6',cx,-170,cz,56);k.cy(w/2+25,w/2+23,16,'#d2342e',cx,-172,cz,56);for(let a=0;a<44;a++){const t=a/44*TAU;k.at(cx+Math.cos(t)*(w/2+12),-166,cz+Math.sin(t)*(w/2+12),-t,()=>k.box(9,136,30,'#dd5a50'))}
   k.cy(70,56,FL-190,LOOK[m][1],cx,-FL,cz,18);k.cy(300,240,40,dark(LOOK[m][1],.15),cx,-FL,cz,26);continue}
  const L=LOOK[m],e=m==='cloth';if(M.deck)sinkDesk(k,G,M,L);else k.rb(w,h,34,13,L[0],cx,-34,cz,3,5);
  if(M.deck);else if(e){k.rb(w+8,h+8,190,14,'#f6e2d6',cx,-196,cz,3,5);k.rb(w+12,h+12,22,14,'#d2413a',cx,-206,cz,2,5);k.rb(w+11,h+11,44,14,'#ea9a90',cx,-118,cz,0,5);for(let u=22;u<w;u+=88)for(const s of[-1,1])k.box(44,184,3,'#e2766c',x+u,-198,cz+s*(h/2+5));for(let u=22;u<h;u+=88)for(const s of[-1,1])k.box(3,184,44,'#e2766c',cx+s*(w/2+5),-198,y+u)}
  else if(L[2]==='wood'){k.box(w-90,130,h-80,L[1],cx,-164,cz);k.box(w-190,84,24,dark(L[1],.5),cx,-150,y+h-34);let u=x+120,q=seeded(cx|0);while(i<10&&u<x+w-200){const t=60+q()*120;k.box(t,16+q()*46,14,bookCol[q()*7|0],u+t/2,-148,y+h-24);u+=t+14+q()*60}
   if(i<10)for(const a of[x+60,x+w-60])k.at(a,-150,y+h-36,0,()=>{k.box(26,70,8,'#aab2b7',0,20,4);k.tor(12,4,'#aab2b7',0,6,14,12,6)})}
  else if(L[2]==='metal')k.box(w-120,60,h-120,L[1],cx,-94,cz);
  else k.rb(w+4,h+4,16,14,'#cfd5d9',cx,-30,cz,2,5);
  const lg=L[2]==='metal'||L[2]==='fold'?30:52,lc=L[2]==='fold'?'#8b949a':dark(L[1],.08);
  if(L[2]==='fold'){for(const a of[-1,1])for(const b of[-1,1])k.bar([cx+a*(w/2-60),-34,cz+b*(h/2-70)],[cx+a*(w/2-60),-FL,cz-b*(h/2-120)],13,lc)}
  else for(const a of[-1,1])for(const b of[-1,1])k.box(lg,FL-34,lg,lc,cx+a*(w/2-56),-FL,cz+b*(h/2-56));
 }
 if(gl.length)G.add(...glassTop(gl));
 G.add(k.build(M_TAB,INK3));
 const C=new THREE.Group(),S={k:new Kit(),b:new Kit(),r:new Kit(),l:new Kit(),f:new Kit(),win:[],lamp:[]},envG=new THREE.Group();C.position.set(TW/2,0,TH/2);env3(S,i,seeded(i*31+5));
 G.userData.side=[];for(const n of['k','b','r','l','f']){const g=S['g'+n]=S[n].build(M_ENV,INK4,false);envG.add(g);if(n!=='k'&&g.children.length){const B=new THREE.Box3().setFromObject(g);G.userData.side.push([n,g,n==='b'?B.max.z:n==='f'?B.min.z:n==='r'?B.min.x:B.max.x])}}
 C.add(envG);G.userData.env=envG;G.userData.S=S;
 const fm=toon({map:floorTex(M.floor)},{s:900,k:.9,wet:M.out?1:0});fm.userData.own=1;const fg=new THREE.PlaneGeometry(9000,9000);fg.rotateX(-Math.PI/2);fg.translate(0,-FL,0);const f=new THREE.Mesh(fg,fm);f.receiveShadow=true;C.add(f);extras(C,i,S);G.userData.beams=C.userData.beams;G.userData.dust=C.userData.dust;G.userData.chalk=C.userData.chalk;if(detail===1)buildLive(C,i,S,G.userData);G.add(C);
 for(const z of ZONES)if(z.k==='cork'){const g=cork3(z);g.position.set(z.x,0,z.y);g.rotation.y=-(z.a||0);G.add(g)}else if(z.spin){const T=lazySusan(z);T.position.set(z.x,0,z.y);G.add(T);G.userData.lazy=T}
 if(M.light==='neon'){const B=G.userData.neon=[];for(const[x,z,w,d]of[[TW/2,-5,TW,7],[TW/2,TH+5,TW,7],[-5,TH/2,7,TH],[TW+5,TH/2,7,TH]]){const m=new THREE.MeshBasicMaterial({color:['#3f8cff','#b04cff','#5a5cff','#e04cff'][B.length],fog:false});m.userData.own=1;const e=new THREE.Mesh(new THREE.BoxGeometry(w,9,d),m);e.position.set(x,-14,z);G.add(e);B.push(e)}}
 if(M.light==='ktv')G.userData.spots=partySpots(G);
 for(const o of STATICS){const g=obstacleModel(o);g.position.set(o.x,0,o.y);g.rotation.y=-o.a;O.add(g);o.g=g}G.add(O);
 return G;
}
function setMood(sc,sun,hemi){const m=MOOD[MAP.light];setGobo(m);sc.background=new THREE.Color(m.bg);sc.fog=new THREE.Fog(m.haze||m.bg,2500,6600);hemi.color.set(m.sky);hemi.groundColor.set(m.gnd);hemi.intensity=m.hi*.84;sun.color.set(m.sun);sun.intensity=m.si*.94;sun.position.set(...m.at)}
function makeLights(sc,sm){const h=new THREE.HemisphereLight('#fff','#888',2),s=new THREE.DirectionalLight('#fff',2);sc.add(h,s,s.target);if(sm){s.castShadow=true;s.shadow.mapSize.set(sm,sm);const c=s.shadow.camera;c.left=c.bottom=-1150;c.right=c.top=1150;c.near=100;c.far=3600;s.shadow.bias=-.0006;s.shadow.normalBias=2.2}return{h,s}}

/* ───────── 3D 畫面：場景、鏡頭、座標換算 ───────── */
const cv=$('#cv'),cx=cv.getContext('2d'),gl=$('#gl'),V={s:1,port:false,dpr:1,w:0,h:0};
let ren,scene,cam,LT,stage=null,models=[],caseG=[]/*【戰損】*/,shadG=[],fallG=[],aimM,aimC,ringG,haloG=[],redG=[],sparkI,puffI,leadI,debrisI=[]/*【殘骸】*/,lidG=[],swoosh=[],burst=[];
const PICK=24; // 瞄準平面高度（盒子頂面）
function init3D(){
 ren=new THREE.WebGLRenderer({canvas:gl,antialias:true,powerPreference:'high-performance'});ren.shadowMap.enabled=true;ren.shadowMap.type=THREE.PCFShadowMap;
 POST.init();scene=new THREE.Scene();cam=new THREE.PerspectiveCamera(34,1,60,12000);LT=makeLights(scene,lowEnd?1024:2048);
 aimC=mk(8,8);const at=new THREE.CanvasTexture(aimC);at.colorSpace=THREE.SRGBColorSpace;at.generateMipmaps=false;at.minFilter=THREE.LinearFilter;aimM=new THREE.Mesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:at,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,fog:false}));aimM.renderOrder=50;aimM.visible=false;scene.add(aimM);
 const inst=(g,n,o)=>{const m=new THREE.InstancedMesh(g,new THREE.MeshBasicMaterial({fog:false,...o}),n);m.count=0;m.frustumCulled=false;m.setColorAt(0,new THREE.Color('#fff'));scene.add(m);return m};
 sparkI=inst(new THREE.OctahedronGeometry(.62),220,{});puffI=inst(new THREE.PlaneGeometry(2.6,2.6),160,{map:dabT,transparent:true,opacity:.85,depthWrite:false});puffI.renderOrder=21;
 const lg=new THREE.CylinderGeometry(1.7,1.7,1,5);lg.rotateZ(Math.PI/2);leadI=new THREE.InstancedMesh(lg,M_LEAD,320);leadI.count=0;leadI.castShadow=true;leadI.frustumCulled=false;leadI.setColorAt(0,new THREE.Color('#fff'));scene.add(leadI);
 debrisI=DEBRIS_SHAPE.map(q=>{const m=new THREE.InstancedMesh(extrude(pshape(q),1,0),M_LEAD,96);m.count=0;m.castShadow=true;m.frustumCulled=false;m.setColorAt(0,new THREE.Color('#fff'));scene.add(m);return m}); // 【殘骸】
 for(let i=0;i<4;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(2.1,2.1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:ringT,color:'#fff0c0',transparent:true,depthWrite:false,fog:false}));m.visible=false;m.renderOrder=20;scene.add(m);burst.push(m)}
 for(let i=0;i<4;i++){const g=new THREE.Group();{const m=new THREE.Mesh(new THREE.PlaneGeometry(2.3,2.3).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:swishT,color:'#fff4d8',transparent:true,depthWrite:false,side:THREE.DoubleSide,fog:false}));m.renderOrder=6;g.add(m)}g.visible=false;scene.add(g);swoosh.push(g)}
}
const world=(x,y,h=0)=>V3(x-TW/2,h,y-TH/2), tmp=V3(0,0,0), ray=new THREE.Raycaster(), plane=new THREE.Plane(V3(0,1,0),-PICK);
const toScreen=(x,y,h=PICK)=>{tmp.set(x-TW/2,h,y-TH/2).project(V.cam);return{x:(tmp.x+1)/2*V.w,y:(1-tmp.y)/2*V.h}};
const fromScreen=(x,y)=>{ray.setFromCamera(new THREE.Vector2(x/V.w*2-1,1-y/V.h*2),V.cam);const p=ray.ray.intersectPlane(plane,V3(0,0,0));return p?{x:p.x+TW/2,y:p.z+TH/2}:{x:0,y:0}};
/* 固定斜俯視：自動退到剛好看得到整張桌子；直式螢幕改從 P1 那端看過去 */
function fitCamera(c,w,h,port,top=.86,yaw=port?-Math.PI/2:0,pitch=port?.98:.86,area=MAP.deck||MAP.slabs){
 const dir=V3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)),m=26,P=[];c.aspect=w/h;c.updateProjectionMatrix();
 for(const s of area)for(const x of[s[0]-m,s[0]+s[2]+m])for(const y of[s[1]-m,s[1]+s[3]+m])for(const z of[-40,30])P.push(world(x,y,z));
 const t=V3(0,0,0),fw=V3(-Math.sin(yaw),0,-Math.cos(yaw)),rt=V3(Math.cos(yaw),0,-Math.sin(yaw));let d=2600;
 for(let i=0;i<14;i++){c.position.copy(t).addScaledVector(dir,d);c.lookAt(t);c.updateMatrixWorld();let a=9,b=-9,l=9,r=-9;for(const p of P){tmp.copy(p).project(c);a=Math.min(a,tmp.y);b=Math.max(b,tmp.y);l=Math.min(l,tmp.x);r=Math.max(r,tmp.x)}
  d*=1+(Math.max((r-l)/1.9,(b-a)/(top+.92))-1)*.9;const k=d*Math.tan(c.fov*Math.PI/360);t.addScaledVector(fw,((a+b)/2-(top-.92)/2)*k*.9);t.addScaledVector(rt,(l+r)/2*k*c.aspect*.9)}
 c.position.copy(t).addScaledVector(dir,d);c.lookAt(t);c.updateMatrixWorld();return{pos:c.position.clone(),t:t.clone(),d,dir};
}
/* 玩家調整的視角：y 轉向、p 俯仰、z 遠近、x/k 平移；T 是目標值，畫面慢慢跟上 */
const VW={y:0,p:0,z:1,x:0,k:0},VT={y:0,p:0,z:1,x:0,k:0},VIEW0={y:0,p:0,z:1,x:0,k:0};let vClock=0,vKey='';
const PMIN=.2,PMAX=1.5,pit0=()=>V.port?.98:.86,yaw0=()=>V.port?-Math.PI/2:0,viewMoved=()=>Math.abs(VT.y)>.02||Math.abs(VT.p)>.02||Math.abs(VT.z-1)>.02||Math.abs(VT.x)+Math.abs(VT.k)>4;
function setView(o){Object.assign(VT,o);if(MAP&&MAP.big)VT.x=VT.k=0;VT.p=clamp(VT.p,PMIN-pit0(),PMAX-pit0());VT.z=clamp(VT.z,.32,1.6);const m=clamp((1-VT.z)*1.5,0,1);VT.x=clamp(VT.x,-TW/2*m,TW/2*m);VT.k=clamp(VT.k,-TH/2*m,TH/2*m);const b=$('#vreset');if(b)b.hidden=!viewMoved()&&!(MAP&&MAP.big&&camera.free)}
/* ───────── 大地圖的跟隨鏡頭 ─────────
 * camera 是世界座標：x/y 看哪裡、zoom 1 = 一張標準桌填滿畫面。target 是目標，畫面平滑跟上。
 * free=1：玩家自己平移或點了雷達，鏡頭停在那裡，直到出手、換人或按「視角還原」 */
const camera={x:0,y:0,zoom:1,targetX:0,targetY:0,targetZoom:1,free:0}, PAN={id:null,x:0,y:0};
const camWhole=()=>Math.min(WORLD.deskW/TW,WORLD.deskH/TH)*(V.port?1.05:.97);
function camGo(x,y,zoom){camera.targetX=clamp(x,Math.min(330,TW/2),Math.max(TW-330,TW/2));camera.targetY=clamp(y,Math.min(240,TH/2),Math.max(TH-240,TH/2));if(zoom)camera.targetZoom=zoom}
function camReset(){camera.free=0;PAN.id=null;camGo(TW/2,TH/2,camWhole());camera.x=camera.targetX;camera.y=camera.targetY;camera.zoom=camera.targetZoom}
/* 滑行時看誰：出手的人；他停了但別人還在飛，就看最快的那個 */
function camHero(){
 const me=G.b[G.turn];if(G.phase!=='move')return me;const v=b=>b.dead?0:Math.hypot(b.vx,b.vy);if(me&&v(me)>45)return me;
 let f=null;for(const b of G.b)if(v(b)>45&&(!f||v(b)>v(f)))f=b;return f||(me&&!me.dead?me:null)}
function camStep(dt){
 if(ptr!==null||PAN.id!==null){camera.targetX=camera.x;camera.targetY=camera.y;camera.targetZoom=camera.zoom;return} // 正在拉弓或平移：鏡頭不動，才不會影響瞄準
 const mv=G.phase==='move';
 if(!G.live||G.phase==='intro'||G.phase==='menu')camGo(TW/2,TH/2,camWhole());
 else if((G.phase==='aim'||mv)&&!KO.now&&!CH.now){if(camera.free&&!mv)camera.targetZoom=CAMERA.aim;else{const b=camHero();if(b)camGo(b.x+(mv?b.vx*CAMERA.lead:0),b.y+(mv?b.vy*CAMERA.lead:0),mv?CAMERA.move:CAMERA.aim)}}
 const e=1-Math.exp(-dt*(mv?CAMERA.ease.move:CAMERA.ease.aim));camera.x+=(camera.targetX-camera.x)*e;camera.y+=(camera.targetY-camera.y)*e;camera.zoom+=(camera.targetZoom-camera.zoom)*e}
function viewSync(force){
 const dt=clamp(clock-vClock,0,.1);vClock=clock;const e=calm||force?1:1-Math.exp(-dt*13);for(const k in VT){VW[k]+=(VT[k]-VW[k])*e;if(Math.abs(VT[k]-VW[k])<1e-4)VW[k]=VT[k]}
 const big=!!MAP.big;if(big)camStep(dt);const key=[VW.y,VW.p,VW.z,VW.x,VW.k,V.w,V.h,TW,TH,...(big?[camera.x,camera.y,camera.zoom*9]:[])].map(v=>v.toFixed(4)).join();if(key===vKey&&!force)return;vKey=key;
 pose=fitCamera(cam,V.w,V.h,V.port,V.port?clamp(1-196/V.h,.48,.8):.86,yaw0()+VW.y,pit0()+VW.p,big?[[TW/2-WORLD.deskW/2,TH/2-WORLD.deskH/2,WORLD.deskW,WORLD.deskH]]:undefined);pose.yaw=yaw0()+VW.y;pose.pitch=pit0()+VW.p;const s=clamp((1-VW.z)*1.6,0,1);pose.t.multiplyScalar(1-s*.0);if(big){pose.t.multiplyScalar(1/camera.zoom);pose.t.x+=camera.x-TW/2;pose.t.z+=camera.y-TH/2;pose.d/=camera.zoom;if(scene.fog){scene.fog.near=Math.max(2500,pose.d*1.15);scene.fog.far=scene.fog.near+4100}}pose.t.x+=VW.x;pose.t.z+=VW.k;pose.d*=VW.z;pose.pos.copy(pose.t).addScaledVector(pose.dir,pose.d);
 cam.position.copy(pose.pos);cam.lookAt(pose.t);cam.updateMatrixWorld();V.cam=cam.clone();const X=big?camera.x:TW/2,Y=big?camera.y:TH/2,a=toScreen(X-50,Y),b=toScreen(X+50,Y),c=toScreen(X,Y-50),f=toScreen(X,Y+50);V.s=(Math.hypot(a.x-b.x,a.y-b.y)+Math.hypot(c.x-f.x,c.y-f.y))/200}
let pose,qual=0,slow=0,seen=0;const QUAL=[1,.8,.64,.5];
/* 裝置跑不動時，自動一級一級降低 3D 解析度（標示文字不受影響） */
function autoQuality(dt){if(G.paused||KO.now||CH.now||document.hidden||dt>3){slow=seen=0;return}if(++seen<8)return;slow=slow*(1-Math.min(.5,dt*2))+(dt>.027?Math.min(.5,dt*2):0);if(slow>.8&&qual<3){qual++;slow=seen=0;resize()}}
function resize(){
 const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h||!MAP)return;
 V.w=w;V.h=h;V.dpr=Math.min(devicePixelRatio||1,2);cv.width=Math.round(w*V.dpr);cv.height=Math.round(h*V.dpr);ren.setPixelRatio(Math.min(devicePixelRatio||1,lowEnd?1.5:1.75)*QUAL[qual]);ren.setSize(w,h,false);POST.size();
 V.port=h>w*1.05;viewSync(true);
}
function buildStage(){
 drops.length=0;lifts=[];if(stage){scene.remove(stage);free3(stage)}const big=Math.max(TW,TH);stage=buildWorld(Math.min(lowEnd?1.15:1.7,2560/big),1);scene.add(stage);setMood(scene,LT.s,LT.h);
 const m=130,r=Math.min(.8,(big>1800&&!lowEnd?1900:1200)/(big+m*2));{const c=LT.s.shadow.camera,k=MAP.big?1560:1150;if(c.right!==k){c.left=c.bottom=-k;c.right=c.top=k;c.updateProjectionMatrix()}}aimC.width=(TW+m*2)*r;aimC.height=(TH+m*2)*r;aimM.material.map.dispose();aimM.scale.set(TW+m*2,1,TH+m*2);aimM.position.set(0,PICK+2,0);aimM.userData={m,r};
 if(ren)ren.shadowMap.needsUpdate=true;vKey='';liveT=clock;
}
/* 筆芯盒貼在桌面上的加深陰影：桌面再亂，盒子也不會跟殘留混在一起 */
function boxShadow(w,h){
 const p=20,W=w+p*2,H=h+p*2,c=mk(W,H),g=c.getContext('2d');for(let i=0;i<9;i++){rr(g,p-14+i*2,p-14+i*2,w+28-i*4,h+28-i*4,20-i);g.fillStyle='rgba(14,5,12,.19)';g.fill()}
 const t=new THREE.CanvasTexture(c),m=new THREE.Mesh(new THREE.PlaneGeometry(W,H).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,fog:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor}));m.userData.own=m.material.userData.own=1;m.renderOrder=3;m.visible=false;return m}
/* 2v2：輪到的盒子四周一圈會呼吸的隊伍色光暈 */
function boxHalo(w,h,col,core='#fffdf0'){
 const p=46,W=w+p*2,H=h+p*2,c=mk(W,H),g=c.getContext('2d');g.lineJoin='round';g.shadowColor=col;
 for(const[l,b,s]of[[13,30,col],[9,14,col],[3.5,5,core]]){g.lineWidth=l;g.shadowBlur=b;g.strokeStyle=s;rr(g,p-15,p-15,w+30,h+30,19);g.stroke()}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(new THREE.PlaneGeometry(W,H).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,fog:false}));m.userData.own=m.material.userData.own=1;m.renderOrder=4;m.visible=false;return m}
/*【戰損】第 i 個盒子的模型：open 1＝散架，stage 0～2；用到才做，做過就留著 */
function caseAt(i,open,stage){
 const C=caseG[i][open];if(C[stage])return C[stage];const b=G.build[i],o=new THREE.Group(),g=caseModel(b,open,stage,b.k*31+i*7+G.round*13);g.position.set(-statsOf(b).com,0,0);o.add(g);o.scale.setScalar(RULE.size);o.visible=false;scene.add(o);return C[stage]=o}
/* 把畫面上的模型換成目前的戰損階段（重播時就是當時的階段） */
function caseLook(b,i){for(const o of b.dead?[1]:[0]){const m=caseAt(i,o,b.damageStage|0);if(models[i][o]!==m){models[i][o].visible=false;models[i][o]=m}}}
/* 每個盒子的立體模型（完整／散架）與腳下光圈 */
function buildSprites(){
 for(const g of caseG.flat(2))if(g){scene.remove(g);free3(g)}if(ringG)for(const g of ringG){scene.remove(g);g.geometry.dispose();g.material.dispose()}
 const crew=G.build.slice(0,NB());caseG=crew.map(()=>[[],[]]);models=crew.map((b,i)=>[caseAt(i,0,0),caseAt(i,1,0)]);
 ringG=crew.map((b,i)=>{const K=LEAD_BOX_TYPES[b.k],s=rrect(K.w+36,K.h+36,20),h=new THREE.Path();rrect(K.w+14,K.h+14,10).getPoints(6).forEach((p,k)=>k?h.lineTo(p.x,p.y):h.moveTo(p.x,p.y));s.holes.push(h);const g=new THREE.ShapeGeometry(s,6);g.rotateX(-Math.PI/2);g.translate(-statsOf(b).com,0,0);const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:lite(PCOL[i%2],.08),transparent:true,depthWrite:false,fog:false}));m.renderOrder=4;m.scale.set(RULE.size,1,RULE.size);m.visible=false;scene.add(m);return m});if(skTrails.length)buildAuras();
 for(const m of shadG){scene.remove(m);free3(m)}shadG=crew.map(b=>{const K=LEAD_BOX_TYPES[b.k],m=boxShadow(K.w*RULE.size,K.h*RULE.size);scene.add(m);return m});
 for(const m of haloG){scene.remove(m);free3(m)}haloG=teams()?crew.map((b,i)=>{const K=LEAD_BOX_TYPES[b.k],m=boxHalo(K.w*RULE.size,K.h*RULE.size,PCOL[i%2]);scene.add(m);return m}):[];
 for(const m of redG){scene.remove(m);free3(m)}redG=FEAT.awake?crew.map(b=>{const K=LEAD_BOX_TYPES[b.k],m=boxHalo(K.w*RULE.size,K.h*RULE.size,'#ff2338','#ffb0a0');scene.add(m);return m}):[];
}

/* ───────── 選單用的小型攝影棚：筆芯盒預覽與地圖縮圖 ───────── */
let mini=null;const art=new Map();
function studio(){if(mini)return mini;const r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true}),s=new THREE.Scene(),c=new THREE.PerspectiveCamera(26,2,10,12000),L=makeLights(s,0);r.setPixelRatio(1);L.h.color.set('#fff8ea');L.h.groundColor.set('#c9a784');L.h.intensity=2;L.s.color.set('#fff0d0');L.s.intensity=2.1;L.s.position.set(-300,700,350);return mini={r,s,c,L}}
function snap(m,w,h,ang,cam2){const S=studio();S.r.setSize(w,h,false);S.r.setClearColor(0,0);S.s.background=null;S.s.fog=null;S.s.add(m);m.rotation.y=ang;S.c.fov=26;S.c.aspect=w/h;const d=Math.max(cam2/(w/h),cam2*.49)*2.35;S.c.position.set(0,d*.74,d*.67);S.c.lookAt(0,8,0);S.c.updateProjectionMatrix();forStudio(m,1);S.r.render(S.s,S.c);forStudio(m,0);S.s.remove(m);return S.r.domElement}
function drawCard(c2,b,rot,fit,soft){
 const d=Math.min(devicePixelRatio||1,2),w=Math.max(40,c2.clientWidth)*d|0,h=Math.max(24,c2.clientHeight)*d|0,key=JSON.stringify([b,w,h,fit]);let a=art.get(key);if(!a&&soft)return false;c2.width=w;c2.height=h;
 if(!a){const m=caseModel(b,0);a=mk(w,h);a.getContext('2d').drawImage(snap(m,w,h,.42,fit),0,0);free3(m);if(art.size>140)art.clear();art.set(key,a)}c2.getContext('2d').drawImage(a,0,0);return true}
/* 【加速】一次要很多張時排隊，每格畫一點，選單不會卡住；畫過的直接貼上。
   登入畫面蓋著時慢慢先畫好，登入後選單一出來就有 */
let cardQ=[],cardOn=0;
const gated=()=>!$('#gate').hidden;
function drawCards(L,now){const has=new Set(L.map(q=>q[0]));cardQ=cardQ.filter(q=>q[0].isConnected&&!has.has(q[0]));L=L.filter(q=>!drawCard(...q,true));cardQ=now?[...L,...cardQ]:[...cardQ,...L];if(!cardOn&&cardQ.length){cardOn=1;requestAnimationFrame(cardStep)}}
function cardStep(){
 const g=gated(),t=performance.now();if(g&&$('#ggo').disabled){setTimeout(cardStep,150);return} // 正在連線：先讓路
 do{const q=cardQ.shift();if(q&&q[0].clientWidth)drawCard(...q)}while(!g&&cardQ.length&&performance.now()-t<12);
 if(!cardQ.length)cardOn=0;else if(g)setTimeout(cardStep,50);else requestAnimationFrame(cardStep)}
let spinM=null,spinK='';
function spinPreview(t){const c=$('#prev');if(!c.clientWidth)return;const b=G.build[UI.who],k=JSON.stringify(b);if(k!==spinK){if(spinM)free3(spinM);spinM=caseModel(b,0);spinK=k}const d=Math.min(devicePixelRatio||1,2),w=c.clientWidth*d|0,h=c.clientHeight*d|0;if(w<2||h<2)return;if(c.width!==w||c.height!==h){c.width=w;c.height=h}const g=c.getContext('2d');g.clearRect(0,0,w,h);if(UI.pane==='fx'){const dt=clamp(t-(spinPreview.t||t),0,.05);spinPreview.t=t;const p=calm&&demoT>.7&&demoK===(UI.fxv||'none')?demoPose(demoT):demoStep(calm?.02:dt,UI.fxv||'none',UI.who);g.drawImage(demoShot(spinM,p,w,h,440),0,0);return}g.drawImage(snap(spinM,w,h,calm?.42:.3+.6*Math.sin(t*.9),196),0,0)}
const thumbs=[];
function thumb(i,w){if(thumbs[i])return thumbs[i];const o=[MAP,TW,TH,ZONES,STATICS,START,RULE,FLIP],S=studio(),h=w/1.55|0;START=START.slice();RULE=CLASS_RULES[0];FLIP=0;useMap(i);ZONES=MAP.zones(()=>.5).map(prep);for(let k=0;k<400;k++)if(tryMap(MAP,MAP.props[k%MAP.props.length]))break;
 const g=buildWorld(.6,.3);S.s.add(g);const L=[S.L.h.color.clone(),S.L.h.groundColor.clone(),S.L.h.intensity,S.L.s.color.clone(),S.L.s.intensity,S.L.s.position.clone()];setMood(S.s,S.L.s,S.L.h);S.r.setSize(w,h,false);S.c.fov=34;fitCamera(S.c,w,h,false,.92);forStudio(g,1,1);S.r.render(S.s,S.c);forStudio(g,0);const t=mk(w,h);t.getContext('2d').drawImage(S.r.domElement,0,0);
 S.s.remove(g);free3(g);S.s.background=null;S.s.fog=null;S.L.h.color.copy(L[0]);S.L.h.groundColor.copy(L[1]);S.L.h.intensity=L[2];S.L.s.color.copy(L[3]);S.L.s.intensity=L[4];S.L.s.position.copy(L[5]);
 [MAP,TW,TH,ZONES,STATICS,START,RULE,FLIP]=o;if(MAP){buildFields();setGobo(MOOD[MAP.light])}return thumbs[i]=t}

/* ═════════ 戰場殘留圖層（Decal Layer） ═════════
 * 刮痕、橡皮擦屑、斷筆芯停下來後，都畫進同一張離屏畫布 decalCanvas，再貼在桌面上、文具底下。
 * 所以桌上再亂，都只是一張圖：不佔物件數量，也不會碰到物理。
 * 只有 clearDecals() 會清空。想調整的話改 DECAL 就好。
 */
const DECAL={
 speed:420,        // 滑行超過這個速度會留下刮痕
 spin:9,           // 或是旋轉超過這個角速度（甩尾）
 line:1.8,         // 刮痕粗細
 groove:2.3,       // 經過中央凹槽時粗幾倍
 crumbs:[6,12],    // 橡皮擦屑幾顆
 fly:.25,          // 擦屑彈跳幾秒後留在桌上
 hurt:10,          // 傷害多少以上會斷筆芯
 leads:[2,5],      // 每次斷幾根
 burst:[20,30],    // 散架時留下幾根
 len:[10,22],      // 斷筆芯長度
 max:180,          // 【殘骸】一小局最多印幾個戰損碎片
 every:lowEnd?.12:.07}; // 最快幾秒更新一次畫面
const decalCanvas=document.createElement('canvas'),decalCtx=decalCanvas.getContext('2d'),uDecal={value:null};
/* 用自己的亂數，不影響比賽其他部分 */
const dR=seeded(Date.now()%99991+1),dr=(a,b)=>a+dR()*(b-a),dInt=([a,b])=>Math.floor(dr(a,b+1));
let decalDirty=false,decalAt=-9,deskLum=null;
function clearDecals(){
 const k=Math.min(lowEnd?MAP.big?.6:.9:1.4,2048/Math.max(TW,TH)),w=Math.round(TW*k),h=Math.round(TH*k);
 if(!uDecal.value||decalCanvas.width!==w||decalCanvas.height!==h){decalCanvas.width=w;decalCanvas.height=h;if(uDecal.value)uDecal.value.dispose();
  const t=uDecal.value=new THREE.CanvasTexture(decalCanvas);t.premultiplyAlpha=true;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter}
 decalCtx.setTransform(1,0,0,1,0,0);decalStampCount=0;decalCtx.clearRect(0,0,w,h);decalCtx.setTransform(k,0,0,k,0,0);decalDirty=true}
/* 有變化才重新上傳，而且限制次數 */
function decalSync(){if(decalDirty&&(clock-decalAt>DECAL.every||clock<decalAt)){decalDirty=false;decalAt=clock;uDecal.value.needsUpdate=true}}
/* 桌面每一小塊的亮度：深色桌面的刮痕畫亮一點，白色桌面改用淺灰 */
function readDesk(c0){const W=60,H=38,c=mk(W,H).getContext('2d',{willReadFrequently:true});c.drawImage(c0,0,0,W,H);const D=c.getImageData(0,0,W,H).data;deskLum=(x,y)=>{const i=(clamp(y/TH*H|0,0,H-1)*W+clamp(x/TW*W|0,0,W-1))*4;return(D[i]*.3+D[i+1]*.59+D[i+2]*.11)/255}}

/* ── 1. 滑行刮痕：沿著四個角的軌跡，斷斷續續的細線 ── */
function scratchStep(){
 const c=decalCtx;for(const b of G.b){
  const v=Math.hypot(b.vx,b.vy);if(b.dead||!(v>DECAL.speed||Math.abs(b.w)>DECAL.spin)){b.sc=null;continue}
  const P=[[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j])=>toWorld(b,{x:i*b.hw*.96-b.com,y:j*b.hh*.94})),O=b.sc;b.sc=P;b.sg=b.sg||[0,0,0,0].map(()=>dr(-40,40));if(!O)continue;
  P.forEach((p,k)=>{const o=O[k],d=Math.hypot(p.x-o.x,p.y-o.y);
   /* sg 大於 0 正在刮，小於 0 是間隔 */
   const on=b.sg[k]>0;b.sg[k]+=on?-d:d;if(on&&b.sg[k]<=0)b.sg[k]=-dr(12,60);else if(!on&&b.sg[k]>=0)b.sg[k]=dr(30,130); // 【線上】
   if(!on||d>150||d<.5||!solid(p.x,p.y)||!solid(o.x,o.y))return;
   const L=deskLum?deskLum(p.x,p.y):.5,g=ZONES.some(z=>z.fx==='groove'&&inZone(z,(p.x+o.x)/2,(p.y+o.y)/2)),a=clamp(Math.max(v/1000,Math.abs(b.w)/22),.45,1)*dr(.65,1);
   c.lineCap='round';c.lineWidth=DECAL.line*dr(.7,1.25)*(g?DECAL.groove:1);c.strokeStyle=L<.32?`rgba(232,242,250,${.62*a})`:L<.72?`rgba(255,250,238,${.74*a})`:`rgba(112,117,126,${.42*a})`;
   c.beginPath();c.moveTo(o.x,o.y);c.lineTo(p.x,p.y);c.stroke();decalDirty=true})}}

/* ── 2. 橡皮擦屑：短短彈跳後留在桌上 ── */
const CRUMB=['#f6f3ec','#e4e1da','#cfccc6','#eceae6'];
function dropCrumbs(x,y,v=520){
 for(let i=0,n=dInt(DECAL.crumbs);i<n;i++){const a=dR()*TAU,s=dr(.25,1)*v;sparks.unshift({bit:1,x,y,z:6,h:dr(12,30),vx:Math.cos(a)*s,vy:Math.sin(a)*s,vz:0,t:0,l:DECAL.fly*dr(.85,1.1),r:dr(2.6,5.4),c:CRUMB[dR()*4|0]})}}
function stampCrumb(p){
 if(!solid(p.x,p.y))return;const c=decalCtx,n=5+(dR()*3|0),q=Array.from({length:n},(_,i)=>{const a=(i+dr(-.3,.3))/n*TAU,r=p.r*dr(.62,1.2);return[Math.cos(a)*r*1.35,Math.sin(a)*r*.8]});
 c.save();c.translate(p.x+1.4,p.y+1.9);const a=dR()*TAU;c.rotate(a);c.fillStyle='rgba(20,12,8,.3)';poly(c,q);c.fill();c.restore();
 c.save();c.translate(p.x,p.y);c.rotate(a);c.fillStyle=p.c;poly(c,q);c.fill();c.strokeStyle='rgba(120,114,108,.55)';c.lineWidth=.7;c.stroke();c.restore();decalDirty=true}

/* ═════════【殘骸】戰損碎片：停下來後永久印在桌上，只是畫，不參與任何碰撞或摩擦 ═════════
 * 形狀用 -0.5～0.5 的單位座標，飛的時候和印下去的是同一個輪廓：0 三角、1 梯形、2 貼紙屑 */
const DEBRIS_SHAPE=[[[-.62,.4],[.6,.3],[-.08,-.62]],[[-.62,.36],[.6,.42],[.34,-.42],[-.3,-.34]],[[-.5,-.5],[.5,-.44],[.42,.5],[-.46,.44]]];
let decalStampCount=0;
function stampDebrisToDecal(p){
 if(decalStampCount>=DECAL.max||!solid(p.x,p.y))return;decalStampCount++;decalDirty=true;
 const c=decalCtx,at=(dx,dy,f)=>{c.save();c.translate(p.x+dx,p.y+dy);c.rotate(p.a);f();c.restore()};c.save();c.lineJoin='round';c.lineCap='round';
 if(p.type==='brokenLead'){
  const h=p.l/2,q=[[-h,-1],[-h+1.3,-.1],[-h-.7,1],[h-.9,1],[h+.8,.1],[h-.5,-1]],night=(deskLum?deskLum(p.x,p.y):.5)<.32;
  if(p.smear)at(0,0,()=>{c.strokeStyle=night?'rgba(150,156,168,.16)':'rgba(24,24,30,.15)';for(let i=0;i<4;i++){const y=dr(2.5,7)*p.smear,x=dr(-h,h*.3);c.lineWidth=dr(1.2,2.6);line(c,[x,y],[x+dr(7,17),y+dr(-1.6,1.6)])}}); // 碳粉擦痕
  at(1.4,1.9,()=>{poly(c,q);c.fillStyle=c.strokeStyle='rgba(12,7,5,.34)';c.lineWidth=1.5;c.fill();c.stroke()});
  at(0,0,()=>{poly(c,q);c.lineWidth=1.5;c.strokeStyle='#111';c.stroke();c.fillStyle=p.c;c.fill();c.lineWidth=.6;c.strokeStyle=night?'rgba(214,222,234,.9)':'rgba(176,182,194,.75)';line(c,[-h+1.6,-.45],[h-1.8,-.45])});
 }else{
  const q=DEBRIS_SHAPE[p.sh].map(([x,y])=>[x*p.l,y*p.b]);
  at(1.9,2.5,()=>{poly(c,q);c.fillStyle='rgba(12,7,5,.36)';c.fill()});
  at(0,0,()=>{poly(c,q);c.fillStyle=p.c;c.fill();
   if(p.type==='plasticShard'){const m=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],g=[q.reduce((v,e)=>v+e[0],0)/q.length,q.reduce((v,e)=>v+e[1],0)/q.length],n=q.length-1;c.lineWidth=.8;c.strokeStyle='rgba(255,255,255,.92)';line(c,m(m(q[n],q[0],.22),g,.34),m(m(q[n],q[0],.78),g,.34))} // 細白高光
   else{const k=.46; // 捲起來的一角：露出微白背膠
    const u=[q[2][0]+(q[1][0]-q[2][0])*k,q[2][1]+(q[1][1]-q[2][1])*k],v=[q[2][0]+(q[3][0]-q[2][0])*k,q[2][1]+(q[3][1]-q[2][1])*k],w=[(u[0]+v[0])/2-(q[2][0]-(u[0]+v[0])/2)*.75,(u[1]+v[1])/2-(q[2][1]-(u[1]+v[1])/2)*.75];
    poly(c,q);c.lineWidth=1.5;c.strokeStyle='#111';c.stroke();poly(c,[u,v,w]);c.fillStyle='#fbf8ee';c.fill();c.lineWidth=1;c.stroke();return}
   poly(c,q);c.lineWidth=1.5;c.strokeStyle='#111';c.stroke()})}
 c.restore()}
/* ── 掩體炸開：小紙片與淡淡的紙痕，永久留在桌上 ── */
function stampPapers(o,vx,vy){
 const T=OBSTACLE_TYPES[o.kind],c=decalCtx,v=Math.hypot(vx,vy)||1,ux=vx/v,uy=vy/v,n=dInt(T.bits),ex=o.kind==='exam_stack';
 if(solid(o.x,o.y)){c.save();c.translate(o.x,o.y);c.rotate(o.a);for(let i=0;i<7;i++){c.fillStyle='rgba(250,244,222,.1)';c.fillRect(dr(-58,-34),dr(-42,-24),dr(74,108),dr(46,76))}c.restore()}
 for(let i=0,k=0;i<n&&k<60;k++){const a=dR()*TAU,s=dr(18,92),x=o.x+Math.cos(a)*s+ux*dr(0,70),y=o.y+Math.sin(a)*s+uy*dr(0,70);if(!solid(x,y)||look(DALL,x,y)<12)continue;i++;
  const w=dr(17,29),h=w*dr(.62,.8),t=[[-w/2,-h/2],[w*dr(.05,.3),-h/2+dr(-2,2)],[w/2,-h/2+dr(0,4)],[w/2+dr(-3,2),h/2],[-w*.1,h/2+dr(-3,3)],[-w/2+dr(-1,3),h/2]],r=dR()*TAU;
  c.save();c.translate(x+1.8,y+2.4);c.rotate(r);c.fillStyle='rgba(20,12,8,.32)';poly(c,t);c.fill();c.restore();
  c.save();c.translate(x,y);c.rotate(r);poly(c,t);c.fillStyle=ex?['#f0dfae','#e8d297','#f7ebc8'][i%3]:['#fffdf6','#f4f1e6','#fdf7e2'][i%3];c.fill();c.lineWidth=1.1;c.strokeStyle='rgba(40,28,24,.62)';c.stroke();c.lineWidth=.8;
  if(ex&&i%2){c.strokeStyle='#d8142a';c.lineWidth=1.7;line(c,[-w*.2,-h*.2],[w*.16,h*.22]);line(c,[w*.16,-h*.2],[-w*.2,h*.22])}else{c.strokeStyle='rgba(70,90,130,.5)';for(let j=-1;j<2;j++)line(c,[-w*.32,j*h*.22],[w*(.1+.2*dR()),j*h*.22])}c.restore()}
 decalDirty=true}

/* ── 3. 斷掉的 0.5mm 筆芯 ── */
function snapLeads(b,n=dInt(DECAL.leads)){
 const K=LEAD_BOX_TYPES[b.k].ld;b.snapT=clock;
 for(let i=0;i<n;i++){const a=dR()*TAU,s=dr(90,360),p=toWorld(b,{x:dr(-.8,.8)*b.hw,y:dr(-.8,.8)*b.hh});
  leads.push({stamp:1,x:p.x,y:p.y,z:18,c:Array.isArray(K)?K[dR()*K.length|0]:'#17181c',vx:Math.cos(a)*s+b.vx*.25,vy:Math.sin(a)*s+b.vy*.25,vz:dr(140,330),a:dR()*TAU,w:dr(-18,18),p:dr(-.8,.8),l:dr(...DECAL.len)})}
 if(leads.length>320)leads.splice(0,leads.length-320)}
function stampLead(p){
 const c=decalCtx,x=Math.cos(p.a)*p.l/2,y=Math.sin(p.a)*p.l/2,dark=(deskLum?deskLum(p.x,p.y):.5)<.32;if(!solid(p.x,p.y))return;
 c.lineCap='butt';for(const[ox,oy,w,col]of[[1.5,2.2,2.8,'rgba(10,6,4,.24)'],[0,0,2.5,p.c],[-.35,-.5,.7,dark?'rgba(196,206,220,.85)':'rgba(170,176,188,.5)']]){c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(p.x-x+ox,p.y-y+oy);c.lineTo(p.x+x+ox,p.y+y+oy);c.stroke()}decalDirty=true}
/* 散架時噴出的一大把筆芯裡，挑 20～30 根短的留在桌上 */
function keepLeads(){const L=leads.slice(-64);for(let i=0,n=Math.min(L.length,dInt(DECAL.burst));i<n;i++){const p=L[i];p.stamp=1;p.l=dr(...DECAL.len);p.vx*=.6;p.vy*=.6;if(!Array.isArray(p.c)&&p.c==='#22242b')p.c='#17181c'}}
/* 每格檢查：停下來的就印進圖層，然後從動態清單拿掉 */
function decalStep(dt){
 for(const p of sparks)if(p.bit){p.z=3+Math.abs(Math.sin(p.t/p.l*Math.PI*2))*p.h*Math.max(0,1-p.t/p.l);if(p.t>=p.l)stampCrumb(p)}
 /*【殘骸】快停下來或時間到：印上去；等貼圖更新好（out 秒）再從動態清單拿掉，中間不會閃一下。掉出桌外的直接拿掉 */
 let gone=0;for(const p of leads)if(p.persistOnDecal){p.life-=dt;if(p.out===undefined){const flat=p.z>-1&&p.z<1&&!p.vz;if(flat&&Math.hypot(p.vx,p.vy)<18||p.life<=0){if(p.z>-1)stampDebrisToDecal(p);p.rest=1;p.vx=p.vy=p.vz=p.w=p.p=0;p.out=p.z>-1?.16:0}}else p.out-=dt;if(p.out<=0)gone=1}
 if(gone)leads=leads.filter(p=>!(p.persistOnDecal&&p.out<=0));
 if(leads.some(p=>p.stamp&&p.rest))leads=leads.filter(p=>{if(!p.stamp||!p.rest)return true;if(p.z<-1){p.stamp=0;return true}stampLead(p);return false})}

/* ───────── 特效：火花、粉塵、噴散的筆芯與蓋子（都有真正的高度） ───────── */
let sparks=[],leads=[],lids=[],pops=[],shake=0,stop=0;
function burstAt(p,k){
 const c=Math.round(10+k*34);
 for(let i=0;i<c;i++){const a=R()*TAU,v=rnd(60,260+k*620),fire=R()<.6;sparks.push({x:p.x,y:p.y,z:16,vx:Math.cos(a)*v,vy:Math.sin(a)*v,vz:rnd(40,160+k*420),t:0,l:rnd(.2,.6),r:fire?rnd(2,4.4):rnd(4,10),fire,c:fire?['#fff6cf','#ffd257','#ff8a2e'][R()*3|0]:['#f3e2bc','#dcc294','#fffaf0'][R()*3|0]})}
 sparks.push({x:p.x,y:p.y,z:18,vx:0,vy:0,vz:0,t:0,l:.22,r:50+k*110,ring:1});
}
function spill(b,ix,iy,n=64,z=14){
 const c=Math.cos(b.a),s=Math.sin(b.a),K=LEAD_BOX_TYPES[b.k],ld=K.ld||'#22242b';
 for(let i=0;i<n;i++){const u=rnd(-.8,.8)*b.hw,v=rnd(-.8,.8)*b.hh,a=R()*TAU,sp=Math.pow(R(),.7)*430;
  leads.push({x:b.x+u*c-v*s,y:b.y+u*s+v*c,z:z+R()*10,c:Array.isArray(ld)?pick(ld):ld,vx:Math.cos(a)*sp+ix*rnd(.4,1.2),vy:Math.sin(a)*sp+iy*rnd(.4,1.2),vz:rnd(160,760),a:b.a+rnd(-.5,.5),w:rnd(-16,16),p:rnd(-1.2,1.2),l:R()<.55?rnd(46,76):rnd(12,36)})}
 if(leads.length>320)leads.splice(0,leads.length-320);
 if(z>=0){const h=b.hw*.75;lids.push({who:b.who,x:b.x+c*h,y:b.y+s*h,z:24,c:colorsOf(G.build[b.who]).cap,vx:c*260+ix*.9+rnd(-60,60),vy:s*260+iy*.9+rnd(-60,60),vz:900,a:b.a,w:rnd(8,17)*(R()<.5?-1:1),p:0,h:Math.min(56,b.hh*2)})}
}
function fx(dt){
 damageDust(dt); // 【戰損】
 const wd=RULE.wind?1:GUST*.7;if(wd){for(const p of sparks)if(!p.ring)p.vx+=(p.fire?2200:3600)*wd*dt;for(const p of leads.concat(lids))if(!p.rest&&p.z>2)p.vx+=2000*wd*dt} // 粒子和斷筆芯都順風飄
 for(const p of sparks){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z=(p.z===undefined?12:p.z);p.vz=(p.vz||0)-(p.fire?1100:260)*dt;p.z=Math.max(p.z+p.vz*dt,2);const k=Math.exp(-dt*(p.fire?4:7));p.vx*=k;p.vy*=k}decalStep(dt);sparks=sparks.filter(p=>p.t<p.l);
 for(const p of leads.concat(lids)){
  if(p.rest)continue;p.vz-=2600*dt;const z0=p.z;p.z+=p.vz*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.a+=p.w*dt;p.p+=p.w*.35*dt;
  const g=z0>-24&&solid(p.x,p.y)?0:-FL;
  if(p.z<=g){p.z=g;if(p.vz<-160){p.vz*=-.32;p.w*=.7}else p.vz=0;p.p*=.4}
  if(p.z===g){const v=Math.hypot(p.vx,p.vy),d=Math.max(0,v-900*dt);p.vx*=v?d/v:0;p.vy*=v?d/v:0;p.w*=Math.exp(-dt*5);if(!p.vz){p.p*=Math.exp(-dt*20);if(d<3){p.rest=1;p.p=0}}}}
 for(const p of pops)p.t+=dt;pops=pops.filter(p=>p.t<1);
 for(const o of STATICS)o.wob=Math.max(0,o.wob-dt);for(const b of G.b)b.kick=(b.kick||0)*Math.exp(-dt*7);
 shake*=Math.exp(-dt*8);if(shake<.15)shake=0;
}
/* 掉下桌：翻滾、撞地、彈一下 */
function tumble(b,dt){
 b.vz-=3600*dt;b.z+=b.vz*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.q.premultiply(new THREE.Quaternion().setFromAxisAngle(b.ax,b.tw*dt));
 if(b.z<-FL+16){b.z=-FL+16;if(!b.hitF){b.hitF=1;spill(b,0,0,26,-FL+20);shake=Math.max(shake,7)}if(b.vz<-300){b.vz*=-.26;b.tw*=.45;b.vx*=.5;b.vy*=.5}else{b.vz=0;b.tw=0;b.vx*=.8;b.vy*=.8;const e=new THREE.Euler().setFromQuaternion(b.q,'YXZ'),t=new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.round(e.x/Math.PI)*Math.PI,e.y,Math.round(e.z/Math.PI)*Math.PI,'YXZ'));b.q.slerp(t,.25)}}
}

/* ───────── 每格繪製 ───────── */
let clock=0;const mat4=new THREE.Matrix4(),Q=new THREE.Quaternion(),Qr=new THREE.Quaternion(),Zx=V3(0,0,1),Eu=new THREE.Euler(),S3=V3(1,1,1),col3=new THREE.Color();
function put(I,n,p,sx,sy,sz,c){mat4.compose(tmp,Q,S3.set(sx,sy,sz));I.setMatrixAt(n,mat4);I.setColorAt(n,col3.set(c))}
function render(){rpSwap();try{render3D()}finally{rpBack()}const h=CH.now,e=$('#replay'),on=!!(h&&h.rp&&h.T>REPLAY.flash&&!G.paused);if(e.hidden===on)e.hidden=!on}
function render3D(){
 if(!stage||!V.w||(V.w<=760&&!$('#menu').hidden))return; // 手機選單蓋滿畫面時不用畫背景
 /* 鏡頭：開場從教室高度滑進來，之後固定，只在撞擊時震動 */
 decalSync();liveStep();koBefore();viewSync();cam.fov=34;cam.near=60;cam.updateProjectionMatrix();cam.up.set(0,1,0);cam.position.copy(pose.pos);let t=pose.t;
 if(!G.paused&&G.phase==='intro'&&!calm){const k=clamp(G.t/1.35,0,1),e=1-Math.pow(1-k,3),p=.3+(pose.pitch-.3)*e,y=(1-e)*.75,d=pose.d*(1.25-.25*e),b=pose.yaw;cam.position.set(Math.sin(b+y)*Math.cos(p)*d,Math.sin(p)*d,Math.cos(b+y)*Math.cos(p)*d).add(t)}
 if(shake&&!calm){const k=shake*.9;cam.position.x+=(R()*2-1)*k;cam.position.y+=(R()*2-1)*k;cam.position.z+=(R()*2-1)*k}cam.lookAt(t);const ch=chCam();if(!ch)cliffCam();
 for(const[n,g,e]of stage.userData.side)g.visible=n==='b'?cam.position.z>e+90:n==='f'?cam.position.z<e-90:n==='r'?cam.position.x<e-90:cam.position.x>e+90;
 G.b.forEach((b,i)=>{const mo=models[i];if(!mo)return;if(b.gone){for(const m of[...mo,shadG[i],swoosh[i],ringG[i],haloG[i],redG[i]])if(m)m.visible=false;return}caseLook(b,i);/*【戰損】*/const o=mo[b.dead?1:0];mo[b.dead?0:1].visible=false;o.visible=true;
  if(b.dead==='fall'){o.position.set(b.x-TW/2,b.z,b.y-TH/2);o.quaternion.copy(b.q)}
  else{const k=Math.max(b.kick||0,aim&&aim.b===b?overOf(aim.pow)*.55:0)*(calm?0:1);o.position.set(b.x-TW/2,k*13*Math.abs(Math.sin(clock*30)),b.y-TH/2);o.rotation.set(Math.sin(clock*38)*k*.09,-b.a,Math.cos(clock*34)*k*.09,'YXZ');edgeTilt(o,b)}
  const sh=shadG[i];if(sh){const q=clamp(1-(b.hv||0)*2.4,0,1);sh.visible=b.dead!=='fall'&&!b.tip&&q>.02;if(sh.visible){const c=Math.cos(b.a),e=Math.sin(b.a),z=o.position.y;sh.position.set(b.x-c*b.com-TW/2+7+z*.3,.75,b.y-e*b.com-TH/2+11+z*.4);sh.rotation.y=-b.a;sh.material.opacity=q*clamp(1-z/90,.35,1)}} // 盒子掛出桌邊時淡掉，陰影不會浮在空中
  const w=swoosh[i],s=b.dead?0:clamp((Math.abs(b.w)-7)/16,0,1);w.visible=s>.02;if(s){w.position.set(b.x-TW/2,9,b.y-TH/2);w.scale.set(b.r*1.12,1,b.r*1.12);w.rotation.y=-b.a;w.children.forEach(m=>m.material.opacity=s*.75)}
  const go=G.phase==='aim'&&G.turn===i&&!b.dead,hg=haloG[i];if(hg){hg.visible=go;if(go){const u=calm?.5:.5+.5*Math.sin(clock*4.2),c=Math.cos(b.a),e=Math.sin(b.a);hg.position.set(b.x-c*b.com-TW/2,1.1,b.y-e*b.com-TH/2);hg.rotation.y=-b.a;hg.scale.set(1+.07*u,1,1+.16*u);hg.material.opacity=.55+.45*u}}
  const rg=redG[i];if(rg){rg.visible=!!b.awk&&!b.dead;if(rg.visible){const u=calm?.5:.5+.5*Math.sin(clock*7.5),c=Math.cos(b.a),e=Math.sin(b.a);rg.position.set(b.x-c*b.com-TW/2,1.4,b.y-e*b.com-TH/2);rg.rotation.y=-b.a;rg.scale.set(.95+.03*u,1,.9+.06*u);rg.material.opacity=.22+.5*u}}
  const r=ringG[i],on=go&&!hg||zoneGlow(b);r.visible=on;if(on){r.position.set(b.x-TW/2,.9,b.y-TH/2);r.rotation.y=-b.a;r.material.opacity=calm?.95:.78+.2*Math.sin(clock*4.5)}}); // 【線上】
 trails.forEach(t=>t.draw(cam.quaternion));skillFxDraw();
 for(const o of STATICS)if(o.g){const k=o.wob>0&&!calm?Math.sin(o.wob*70)*o.wob:0;const h=o.hop||0,q=h*h*(3-2*h),f=o.from;o.g.position.set((f?o.x+(f[0]-o.x)*q:o.x)+k*14,Math.sin(h*Math.PI)*(o.low?0:74),(f?o.y+(f[1]-o.y)*q:o.y)+k*20);o.g.rotation.set(k*.12+Math.sin(h*Math.PI)*.3,-(f?o.a+(f[2]-o.a)*q:o.a),0,'YXZ')}
 for(const c of G.cov)if(c.g){c.g.visible=STATICS.includes(c);coverLook(c.g,c.hp)}
 let a=0,b=0,r=0;for(const m of burst)m.visible=false;
 for(const p of sparks){const k=1-p.t/p.l;tmp.set(p.x-TW/2,p.z||12,p.y-TH/2);
  if(p.ring){const m=burst[r++];if(m){m.visible=true;m.position.copy(tmp);const s=p.r*(1.15-k*.85);m.scale.set(s,1,s);m.material.opacity=k*.9}}
  else if(p.fire){if(a<220){const sp=Math.hypot(p.vx,p.vy,p.vz);Q.setFromUnitVectors(V3(1,0,0),V3(p.vx,p.vz,p.vy).multiplyScalar(1/(sp||1)));put(sparkI,a++,p,clamp(sp*.05,4,34)*k+2,p.r*k+.6,p.r*k+.6,p.c)}}
  else if(b<160){Q.copy(cam.quaternion).multiply(Qr.setFromAxisAngle(Zx,p.r*7));const s=p.bit?p.r*1.15:p.r*(1.9-k*.8)*Math.min(1,k*2);put(puffI,b++,p,s,s,s,p.c)}}
 sparkI.count=a;puffI.count=b;for(const I of[sparkI,puffI]){I.instanceMatrix.needsUpdate=true;I.instanceColor.needsUpdate=true}
 let n=0;const dn=[0,0,0];for(const p of leads){if(p.sh!==undefined){const I=debrisI[p.sh],k=dn[p.sh];if(k>94)continue;Q.setFromEuler(Eu.set(0,-p.a,p.p,'YXZ'));tmp.set(p.x-TW/2,p.z+.5,p.y-TH/2);put(I,k,p,p.l+3.4,1.2,p.b+3.4,'#111111');tmp.y+=.5;put(I,k+1,p,p.l,1.7,p.b,p.c);dn[p.sh]+=2;continue}if(n>=320)break; // 【殘骸】黑色大一圈墊在下面當外框
  tmp.set(p.x-TW/2,p.z+1.9,p.y-TH/2);Q.setFromEuler(Eu.set(0,-p.a,p.p,'YXZ'));put(leadI,n++,p,p.l,1,1,p.c)}leadI.count=n;leadI.instanceMatrix.needsUpdate=true;leadI.instanceColor.needsUpdate=true;debrisI.forEach((I,i)=>{I.count=dn[i];I.instanceMatrix.needsUpdate=I.instanceColor.needsUpdate=true});
 while(lidG.length<lids.length){const k=new Kit(),p=lids[lidG.length];k.rb(34,p.h,22,4,p.c,0,-11,0);for(let i=0;i<4;i++)k.box(1.6,1.4,p.h-12,dark(p.c,.35),-9+i*6,11,0);const g=k.build();scene.add(g);lidG.push(g)}
 while(lidG.length>lids.length){const g=lidG.pop();scene.remove(g);free3(g)}
 lids.forEach((p,i)=>{lidG[i].position.set(p.x-TW/2,p.z+11.5,p.y-TH/2);lidG[i].rotation.set(p.p,-p.a,p.p*.7,'YXZ')});
 /* 瞄準提示：畫在盒子頂面高度的透明平面上 */
 aimM.visible=!!aim;if(aim){const u=aimM.userData,c=aimC.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,aimC.width,aimC.height);c.setTransform(u.r,0,0,u.r,u.m*u.r,u.m*u.r);drawAim(c,aim);aimM.material.map.needsUpdate=true}
 if(!koCover())POST.draw();
 /* 疊在 3D 上的名牌、傷害數字、力道條 */
 const c=cx;c.setTransform(V.dpr,0,0,V.dpr,0,0);c.clearRect(0,0,V.w,V.h);if(G.paused)return;chalkDraw(c);handDraw(c);if((RULE.wind||GUST)&&!KO.now&&!CH.now)windDraw(c,RULE.wind?1:GUST);c.textAlign='center';c.textBaseline='middle';
 if(!aim&&G.phase!=='intro'&&!KO.now&&!ch)for(const b of G.b)if(!b.dead){const p=toScreen(b.x,b.y,30),ext=Math.abs(Math.sin(b.a+pose.yaw))*b.hw+Math.abs(Math.cos(b.a+pose.yaw))*b.hh,y=Math.max(14,p.y-ext*V.s*.8-20),t=plate(b.who);c.font='19px "PLB Brush","PLB Kai",'+SANS;const w=c.measureText(t).width+30,I=plateImg[b.who%2]||(plateImg[b.who%2]=PT.swatch(b.who%2?'#b8352a':'#2f7f9e',220,84,{seed:9+b.who,z:.5,w:6,m:9,drop:4}));c.drawImage(I,p.x-w/2,y-20,w,40);c.lineJoin='round';c.lineWidth=3;c.strokeStyle='#1d110b80';c.strokeText(t,p.x,y+1);c.fillStyle='#fff3d6';c.fillText(t,p.x,y+1)}
 for(const p of pops){const s=toScreen(p.x,p.y,40);c.globalAlpha=clamp(2.4-p.t*2.4,0,1)*(CH.now?clamp((.55-CH.now.T)*6,0,1):1);c.font=`${58*(p.k||1)}px ${p.f||'"PLB Num"'},"PLB Tag",Arial,${SANS}`;c.lineWidth=p.lw||13;c.lineJoin='round';c.strokeStyle='#15091f';if(p.f){s.y=Math.max(s.y,150+(p.dy||0));const w=c.measureText(p.s).width/2+12;s.x=clamp(s.x,w,V.w-w)}const y=s.y-34-(p.dy||0)-46*(1-(1-Math.max(0,p.t))**3);c.strokeText(p.s,s.x,y);c.fillStyle=p.c;c.fillText(p.s,s.x,y)}c.globalAlpha=1;
 radarDraw();cliffLine(c);steerDraw(c);if(aim)drawGauge(c,aim);skillAfter(c);chAfter(c);koAfter(c);document.body.classList.toggle('cine',!!(KO.now||CH.now));
}
/* 電風扇：桌面上方幾條淡淡的風，跟著桌子的方向走，轉視角也不會指錯邊 */
function windDraw(c,dir=1){
 c.save();c.lineCap='butt';const N=V.w<=760?6:9,SG=48;
 for(let i=0;i<N;i++){const q=seeded(i*37+11);q();const y0=TH*(-.06+1.1*((i*.618+.1)%1)),z=34+q()*70,L=230+q()*190,sp=.2+q()*.12,u=calm?.25+.5*q():(clock*sp+q())%1,x0=-L*.6+u*(TW+L*1.2),loop=i%3===1,P=[];
  for(let k=0;k<=SG;k++){const s=k/SG,a=loop?clamp((s-.62)/.24,0,1)*TAU:0;const X=x0-L*(1-s)+Math.sin(a)*24,p=toScreen(dir>0?X:TW-X,y0+Math.sin(s*5+i+clock*1.4)*9-(1-Math.cos(a))*20,z);P.push(p)}
  const al=.72*Math.sin(Math.PI*u),tk=V.w<=760?.8:1;for(const[w,col]of[[8*tk,'40,50,90'],[4*tk,'255,255,255']]){for(let k=1;k<P.length;k++){const s=k/SG;c.globalAlpha=al*Math.sin(Math.PI*Math.min(1,s*.94+.03))*(col[0]==='4'?.28:1);c.strokeStyle=`rgb(${col})`;c.lineWidth=w*(.5+.6*s);c.beginPath();c.moveTo(P[k-1].x,P[k-1].y);c.lineTo(P[k].x,P[k].y);c.stroke()}}}
 c.restore()}
/* 玻璃桌面：整張桌子蓋一層極淡的斜向反光 */
function glassTop(geos){
 const c=mk(1024,Math.round(1024*TH/TW)),g=c.getContext('2d'),W=c.width,H=c.height;g.fillStyle='rgba(205,240,255,.05)';g.fillRect(0,0,W,H);
 for(const[x,w,a]of[[.06,.1,.2],[.19,.022,.26],[.43,.15,.17],[.61,.03,.24],[.8,.08,.2],[.92,.016,.24]]){const G=g.createLinearGradient(0,0,0,H);G.addColorStop(0,`rgba(255,255,255,${a})`);G.addColorStop(.6,`rgba(225,246,255,${a*.55})`);G.addColorStop(1,`rgba(225,246,255,${a*.2})`);g.fillStyle=G;poly(g,[[x*W+H*.35,0],[(x+w)*W+H*.35,0],[(x+w)*W-H*.35,H],[x*W-H*.35,H]]);g.fill()}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const m=new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor});m.userData.own=1;
 return geos.map(q=>{const e=new THREE.Mesh(q.clone().translate(0,.45,0),m);e.renderOrder=1;return e})}
const fxi=id=>Math.max(0,FXS.findIndex(f=>f.id===id));
/* 粒子圖集 4×4 */
const atlasT=(()=>{const S=128,c0=mk(512,512),c=c0.getContext('2d'),q=seeded(55),cell=(i,f)=>{c.save();c.translate(i%4*S+64,(i>>2)*S+64);c.beginPath();c.rect(-62,-62,124,124);c.clip();c.lineJoin=c.lineCap='round';f();c.restore()},W=white;
 cell(0,()=>{for(let i=0;i<12;i++)daub(c,(q()-.5)*30,(q()-.5)*26,Math.PI/2+(q()-.5)*.7,60+q()*30,12+q()*12,W,.62,q)});
 cell(1,()=>{for(let i=0;i<14;i++)daub(c,(q()-.5)*44,(q()-.5)*44,q()*3,44,20,W,.4,q)});
 cell(2,()=>{const P=[[8,-58],[-24,4],[-2,2],[-12,58],[28,-12],[4,-10],[22,-58]];poly(c,P);c.lineWidth=9;c.strokeStyle='#7fd8ff';c.stroke();c.fillStyle='#fff';c.fill()});
 const star=(n,a,b,r0=0)=>{const P=[];for(let i=0;i<n*2;i++){const r=i%2?b:a,t=r0+i*Math.PI/n-Math.PI/2;P.push([Math.cos(t)*r,Math.sin(t)*r])}return P};
 cell(3,()=>{poly(c,star(5,50,22));c.lineWidth=12;c.strokeStyle='#15091f';c.stroke();c.fillStyle='#fff';c.fill()});
 cell(4,()=>{poly(c,star(4,58,9));c.fillStyle='#fff';c.fill();const g=c.createRadialGradient(0,0,0,0,0,34);g.addColorStop(0,'#fff');g.addColorStop(1,'#fff0');c.fillStyle=g;c.fillRect(-60,-60,120,120)});
 cell(5,()=>{c.beginPath();c.moveTo(-50,0);c.bezierCurveTo(-30,-38,26,-40,46,-14);c.lineTo(34,0);c.lineTo(46,14);c.bezierCurveTo(26,40,-30,38,-50,0);c.fillStyle='#fff';c.fill();c.strokeStyle='#e0608f55';c.lineWidth=4;c.beginPath();c.moveTo(-44,0);c.lineTo(18,0);c.stroke()});
 cell(6,()=>{c.fillStyle='#fff';c.beginPath();for(let i=0;i<=26;i++){const t=i/26*TAU,r=30+q()*8+(i%4===0?14+q()*12:0);c.lineTo(Math.cos(t)*r,Math.sin(t)*r)}c.fill();for(let i=0;i<6;i++){oval(c,(q()-.5)*104,(q()-.5)*104,3+q()*6,3+q()*6);c.fill()}});
 cell(7,()=>{poly(c,star(9,58,31,.2));c.lineWidth=8;c.strokeStyle='#15091f';c.stroke();c.fillStyle='#fff';c.fill();poly(c,star(9,38,20,.4));c.fillStyle='#ff2a75';c.fill()});
 for(const[i,t]of[[8,'100'],[9,'甲上']])cell(i,()=>{c.rotate((i-8.5)*.12);c.fillStyle='#fffdf2';c.fillRect(-42,-54,84,108);c.strokeStyle='#8fa6b8';c.lineWidth=2.5;for(let y=0;y<50;y+=12){c.beginPath();c.moveTo(-34,y);c.lineTo(34,y);c.stroke()}txt(c,t,0,-26,'900 34px '+SANS,'#d2342c');c.strokeStyle='#d2342c';c.lineWidth=3;c.beginPath();c.moveTo(-28,-6);c.lineTo(30,-8);c.stroke()});
 cell(10,()=>{c.fillStyle='#fff';poly(c,[[-60,-3],[40,-9],[60,0],[40,9],[-60,3]]);c.fill()});
 cell(11,()=>{c.fillStyle='#fff';for(let i=0;i<5;i++)for(let j=0;j<5;j++){oval(c,(i-2)*22+(j%2?11:0),(j-2)*20,10-Math.hypot(i-2,j-2)*2.6,10-Math.hypot(i-2,j-2)*2.6);c.fill()}});
 const t=new THREE.CanvasTexture(c0);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t})();
const fxBlend={transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor};
const trailMat=()=>{const m=new THREE.ShaderMaterial({...fxBlend,side:THREE.DoubleSide,uniforms:{b:{value:brushT},t:uTR,k:{value:0},s:{value:0},cl:{value:new THREE.Color('#fff')}},
 vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform sampler2D b;uniform float t,s;uniform int k;uniform vec3 cl;varying vec2 u;
 float N(vec2 p){return texture2D(b,p).g;}
 vec3 L(vec3 c){return pow(c,vec3(2.2));}
 void main(){float a=u.x,v=u.y*2.-1.,e=1.-abs(v),al=0.;vec3 c=vec3(1.);float d=s*.0021+a*.35;
  if(k==1){float n=N(vec2(a*.6-t*1.1,u.y*.35))*.65+N(vec2(a*1.6-t*2.,u.y*.8+.4))*.35,h=e*1.5+n*1.15-a*1.55-.62;al=smoothstep(.0,.16,h);c=mix(vec3(.85,.09,.04),vec3(1.,.45,.05),smoothstep(.12,.4,h));c=mix(c,vec3(1.,.93,.45),smoothstep(.45,.72,h));c=L(c)*1.5;}
  else if(k==2){float n=N(vec2(a*.35-t*.35,u.y*1.4));al=smoothstep(.55,.72,n+e*.12)*(1.-a)*.8;c=L(vec3(1.,.72,.84))*1.15;}
  else if(k==3){float w=v+(N(vec2(a*.9,.3))-.5)*.16,i=floor((w*.5+.5)*6.);vec3 q=i<1.?vec3(.95,.2,.25):i<2.?vec3(1.,.55,.1):i<3.?vec3(1.,.87,.15):i<4.?vec3(.25,.78,.35):i<5.?vec3(.15,.6,.95):vec3(.6,.3,.88);c=L(q)*(1.1+.5*(N(vec2(a*.8,u.y*3.))-.5));al=smoothstep(0.,.12,e)*smoothstep(1.,.62,a+(N(vec2(u.y*2.,a*.4))-.5)*.5);}
  else if(k==4){float n=N(vec2(a*.8+.1,u.y*.5)),h=e*1.1+n*.9-a*.8-.52;al=smoothstep(.0,.05,h);float m=N(vec2(a*.5+.6,u.y*.3+.2));c=L(m<.42?vec3(.1,.72,.9):m<.56?vec3(1.,.82,.1):vec3(.96,.18,.48))*(1.+.35*(n-.5));}
  else if(k==5){float f=floor(t*22.);float g=1e3;for(int i=0;i<3;i++){float o=float(i)*.37+f*.173;float y=(N(vec2(a*1.1+o,o))-.5)*2.6*(.25+a)+(N(vec2(a*4.+o*2.,o+.3))-.5)*.6;g=min(g,abs(v-y*.62));}float cr=smoothstep(.075,.02,g),gl=exp(-g*7.);al=clamp(cr+gl*.75,0.,1.)*smoothstep(1.,.7,a);c=mix(L(vec3(.25,.45,1.))*1.7,vec3(1.5,1.6,1.7),cr);}
  else if(k==6){float n=N(vec2(a*.3-t*.4,u.y*2.));al=smoothstep(.6,.7,n)*(1.-a)*.65;c=vec3(1.,.97,.9);}
  else if(k==7){float n=N(vec2(a*.5-t*.05,u.y*.5)),m=N(vec2(a*1.3+.4,u.y*1.1+t*.03));c=mix(L(vec3(.12,.07,.36)),L(vec3(.45,.16,.72)),smoothstep(.4,.7,n));c=mix(c,L(vec3(.12,.55,.9)),smoothstep(.52,.75,m)*.8);vec2 g=vec2(a*26.,u.y*7.),i=floor(g),f=fract(g)-.5;float r=fract(sin(dot(i,vec2(12.9,78.2)))*43758.5);c+=step(.72,r)*smoothstep(.22,.0,length(f))*(1.+sin(t*9.+r*40.))*1.1;al=smoothstep(0.,.3,e+(n-.5)*.5)*smoothstep(1.,.55,a);c+=L(vec3(1.,.8,.5))*smoothstep(.82,1.,e)*(1.-a)*.8;}
  else if(k==8){vec2 g=vec2(a*17.,u.y*4.);g.x+=mod(floor(g.y),2.)*.5;float r=length(fract(g)-.5),z=(1.-a)*.62;float dot1=smoothstep(z,z-.09,r);c=L(mix(vec3(1.,.16,.46),vec3(1.,.87,.12),step(.0,v)));al=dot1*smoothstep(1.,.85,a);float ln=step(.9,fract(u.y*5.+.5))*step(a,.9);if(ln>.5){c=vec3(.02,.008,.03);al=1.;}if(e<.1){c=vec3(.02,.008,.03);al=step(a,.92);}}
  else if(k==9){float n=N(vec2(a*.45-t*.5,u.y*1.1)),m=N(vec2(a*.9-t*.9,u.y*2.6+.3)),w=smoothstep(.55,.68,m);al=clamp(e*1.7,0.,1.)*(1.-a)*(.45+n*.55)+w*(1.-a)*.8;c=mix(cl*1.25,vec3(1.45),w*.75+smoothstep(.75,1.,e)*(1.-a)*.4);}
  else if(k==10){float n=N(vec2(a*.7-t*.6,abs(v)*.5)),r=abs(fract(a*5.-abs(v)*.9+t*1.4)-.5);al=smoothstep(.16,.02,r)*(1.-a)*.85*smoothstep(0.,.2,e)+smoothstep(.58,.7,n)*(1.-a)*.4;c=vec3(1.1,1.16,1.24);}
  else if(k==11){float n=N(vec2(a*.4-t*.12,u.y*.6))*.6+N(vec2(a*1.1-t*.2,u.y*1.3))*.4;al=smoothstep(.4,.66,n+e*.2)*(1.-a)*.8*smoothstep(0.,.3,e);c=mix(cl,vec3(1.),.35);}
  else discard;
  if(al<.01)discard;gl_FragColor=vec4(c,al);
  #include <colorspace_fragment>
 }`});m.userData.cr=1;return m};
const uTR={value:0};
const partMat=()=>{const m=new THREE.ShaderMaterial({...fxBlend,side:THREE.DoubleSide,uniforms:{m:{value:atlasT}},vertexShader:'attribute vec4 pc;attribute float ce;varying vec2 u;varying vec4 c;void main(){c=pc;u=(uv+vec2(mod(ce,4.),3.-floor(ce/4.)))/4.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
 fragmentShader:'uniform sampler2D m;varying vec2 u;varying vec4 c;void main(){vec4 t=texture2D(m,u);float a=t.a*c.a;if(a<.02)discard;gl_FragColor=vec4(t.rgb*c.rgb,a);\n#include <colorspace_fragment>\n}'});m.userData.cr=1;return m};
class Trail{
 constructor(n=lowEnd?90:170){this.n=n;this.S=36;this.H=[];this.P=[];this.k=0;this.acc=0;this.len=0;this.group=new THREE.Group();
  const g=new THREE.BufferGeometry(),S=this.S,u=new Float32Array(S*4),ix=[];for(let i=0;i<S;i++){u.set([i/(S-1),0,i/(S-1),1],i*4);if(i<S-1)ix.push(i*2,i*2+1,i*2+2,i*2+2,i*2+1,i*2+3)}g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(S*6),3));g.setAttribute('uv',new THREE.BufferAttribute(u,2));g.setIndex(ix);
  this.r=new THREE.Mesh(g,trailMat());this.r.frustumCulled=false;this.r.renderOrder=7;
  const p=new THREE.PlaneGeometry(1,1);this.pc=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);this.ce=new THREE.InstancedBufferAttribute(new Float32Array(n),1);p.setAttribute('pc',this.pc);p.setAttribute('ce',this.ce);this.i=new THREE.InstancedMesh(p,partMat(),n);this.i.count=0;this.i.frustumCulled=false;this.i.renderOrder=22;this.group.add(this.r,this.i);this.r.visible=false}
 clear(){this.H=[];this.P=[];this.r.visible=false;this.i.count=0}
 add(o){if(this.P.length>=this.n)this.P.shift();this.P.push({t:0,vx:0,vy:0,vz:0,g:0,dr:2,rx:0,ry:0,rz:R()*6.3,wx:0,wy:0,wz:0,s:20,l:.6,ce:0,c:'#fff',a:1,f:0,...o})}
 /* b：{x,y(高度),z,vx,vz,hh,a}；沒在動就傳 null */
 step(dt,b,k){
  this.k=k;const sp=b?Math.hypot(b.vx,b.vz):0,on=k>0&&b&&sp>70;for(const h of this.H)h.t+=dt;const life=.5;while(this.H.length&&this.H[this.H.length-1].t>life)this.H.pop();
  if(on){const h=this.H[0];if(!h||Math.hypot(h.x-b.x,h.z-b.z)>7){const nx=b.vx/sp,nz=b.vz/sp,w=Math.abs(Math.sin(b.a-Math.atan2(nz,nx)))*b.hw+Math.abs(Math.cos(b.a-Math.atan2(nz,nx)))*b.hh;this.H.unshift({x:b.x,y:b.y,z:b.z,t:0,nx,nz,w:Math.min(w,58)})} // 【線上】
   this.acc+=sp*dt;const st=(calm?3:1)*({1:9,2:15,3:26,4:20,5:30,6:34,7:15,8:44,9:16,10:18,11:18}[k]||30);let n=0;while(this.acc>st&&n++<8){this.acc-=st;this.emit(k,b,sp)}}
  for(const p of this.P){p.t+=dt;const d=Math.exp(-p.dr*dt);p.vx*=d;p.vz*=d;p.vy=p.vy*d-p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;if(p.y<(p.fl||2)){p.y=p.fl||2;if(p.land){p.f=1;p.vx=p.vz=p.vy=p.g=0;p.wx=p.wy=p.wz=0;p.rx=-Math.PI/2;p.ry=0;if(p.land>1){p.land=0;p.l=p.t+5;p.s*=1.5}}else{p.vy=0;p.vx*=.8;p.vz*=.8}}p.rx+=p.wx*dt;p.ry+=p.wy*dt;p.rz+=p.wz*dt}
  this.P=this.P.filter(p=>p.t<p.l)}
 emit(k,b,sp){const nx=b.vx/sp,nz=b.vz/sp,s=(R()-.5)*2,w=b.hh+6,x=b.x-nx*b.hw*.6-nz*s*w,z=b.z-nz*b.hw*.6+nx*s*w,y=b.y+6,bx=-nx*sp,bz=-nz*sp,o={x,y,z};
  if(k===1){this.add({...o,vx:bx*.12+(R()-.5)*90,vz:bz*.12+(R()-.5)*90,vy:60+R()*150,s:26+R()*34,l:.25+R()*.35,ce:0,c:pick(['#ffdf5a','#ff9a24','#ff5a1a','#e0301a']),wz:3,shr:1});if(R()<.4)this.add({...o,vx:bx*.25+(R()-.5)*260,vz:bz*.25+(R()-.5)*260,vy:120+R()*260,g:500,s:7+R()*8,l:.5+R()*.4,ce:4,c:'#ffd25a'})}
  else if(k===2)this.add({...o,vx:-bx*.22+(R()-.5)*200,vz:-bz*.22+(R()-.5)*200,vy:70+R()*170,g:110,dr:1.6,s:17+R()*13,l:1.3+R()*.9,ce:5,c:pick(['#ffb3cd','#ff8fb5','#ffe0ea']),wx:(R()-.5)*9,wy:(R()-.5)*9,wz:(R()-.5)*7,rx:R()*3,free:1})
  else if(k===3)this.add({...o,vx:(R()-.5)*160,vz:(R()-.5)*160,vy:60+R()*160,g:200,s:12+R()*16,l:.5+R()*.4,ce:4,c:pick(['#ff5a6a','#ffd83a','#5ae08a','#5ab8ff','#c98aff'])})
  else if(k===4)this.add({...o,vx:bx*.05-nz*s*(120+R()*260),vz:bz*.05+nx*s*(120+R()*260),vy:120+R()*220,g:1100,dr:.6,s:12+R()*20,l:2,ce:6,c:pick(['#19c6e6','#ffd21f','#f22f7c','#7a4ad0','#ffffff']),land:2,fl:1.4+R()*.8})
  else if(k===5)this.add({...o,vx:(R()-.5)*300,vz:(R()-.5)*300,vy:30+R()*160,s:26+R()*40,l:.09+R()*.12,ce:2,c:pick(['#ffffff','#bfe6ff','#8fd0ff'])})
  else if(k===6)this.add({...o,vx:-bx*.3+(R()-.5)*260,vz:-bz*.3+(R()-.5)*260,vy:150+R()*220,g:330,dr:1.5,s:44+R()*18,l:1.4+R()*.8,ce:R()<.75?8:9,wx:(R()-.5)*10,wy:(R()-.5)*10,wz:(R()-.5)*4,rx:R()*3,free:1,land:1,fl:2+R()*2})
  else if(k===7){const big=R()<.2;this.add({...o,vx:bx*.06+(R()-.5)*120,vz:bz*.06+(R()-.5)*120,vy:30+R()*120,s:big?46+R()*24:14+R()*16,l:.5+R()*.6,ce:big?3:4,c:pick(['#fff4b0','#bfe0ff','#e8b8ff','#ffffff']),wz:big?4:0,shr:1})}
  else if(k===8){this.add({...o,x:x-nz*s*20,z:z+nx*s*20,vy:40,vx:bx*.05,vz:bz*.05,s:R()<.4?74:40,l:.28+R()*.14,ce:R()<.5?7:R()<.6?3:11,c:pick(['#ffdf1f','#ffffff','#19d3f0']),pop:1})}
  else if(k===9)this.add({...o,vx:bx*.1+(R()-.5)*160,vz:bz*.1+(R()-.5)*160,vy:40+R()*140,s:12+R()*20,l:.35+R()*.4,ce:R()<.7?4:10,c:R()<.5?this.col:'#ffffff',shr:1})
  else if(k===10)this.add({...o,x:b.x+(R()-.5)*w*2.6,z:b.z+(R()-.5)*w*2.6,vx:-nz*s*220,vz:nx*s*220,vy:30+R()*90,s:18+R()*26,l:.3+R()*.35,ce:R()<.6?10:1,c:'#ffffff',a:.8,wz:9})
  else if(k===11)this.add({...o,vx:(R()-.5)*90,vz:(R()-.5)*90,vy:20+R()*60,s:30+R()*34,l:.7+R()*.6,ce:1,c:this.col,a:.75})}
 draw(q){ // q：鏡頭方向，讓粒子面向鏡頭
  const H=this.H,A=this.r.geometry.attributes.position,S=this.S;this.r.visible=H.length>1&&this.k>0;
  if(this.r.visible){let L=0;const D=[0];for(let i=1;i<H.length;i++)D.push(L+=Math.hypot(H[i].x-H[i-1].x,H[i].z-H[i-1].z));const wide={1:1.35,3:1.05,4:1.2,5:1.7,7:1.3,8:1.25,9:1.25,10:1.9,11:1.5}[this.k]||1.1;let j=0;
   for(let i=0;i<S;i++){const d=L*i/(S-1);while(j<H.length-2&&D[j+1]<d)j++;const a=H[j],b=H[j+1],f=clamp((d-D[j])/((D[j+1]-D[j])||1),0,1),m=(p)=>a[p]+(b[p]-a[p])*f,w=m('w')*wide*(this.k===3||this.k===8?1-.25*i/S:this.k===5?1:1-.55*i/S),x=m('x'),y=m('y')+5,z=m('z'),nx=m('nx'),nz=m('nz');A.setXYZ(i*2,x-nz*w,y,z+nx*w);A.setXYZ(i*2+1,x+nz*w,y,z-nx*w)}
   A.needsUpdate=true;this.r.material.uniforms.k.value=this.k;if(this.col)this.r.material.uniforms.cl.value.set(this.col);this.r.material.uniforms.s.value=L}
  let n=0;for(const p of this.P){const u=p.t/p.l,s=p.s*(p.shr?1-u*.8:p.pop?Math.min(1,u*6)*(1-u*.35):p.land===0?1:Math.min(1,u*8));tmp.set(p.x,p.y,p.z);if(p.f)Q.setFromEuler(Eu.set(-Math.PI/2,0,p.rz,'YXZ'));else if(p.free)Q.setFromEuler(Eu.set(p.rx,p.ry,p.rz,'YXZ'));else Q.copy(q).multiply(Qr.setFromAxisAngle(Zx,p.rz));
   mat4.compose(tmp,Q,S3.set(s,s,s));this.i.setMatrixAt(n,mat4);col3.set(p.c);const k=p.ce===4||p.ce===0||p.ce===2?1.5:1.08;this.pc.setXYZW(n,col3.r*k,col3.g*k,col3.b*k,p.a*clamp((1-u)*(p.l>1.2?5:3),0,1));this.ce.setX(n,p.ce);n++}
  this.i.count=n;this.i.instanceMatrix.needsUpdate=this.pc.needsUpdate=this.ce.needsUpdate=true}
}
let trails=[];
/* 對局中：只有自己彈出去的那一手才有拖尾 */
function trailStep(dt){uTR.value+=dt;trails.forEach((t,i)=>{const b=G.b[i],go=b&&G.phase==='move'&&G.turn===i&&b.dead!=='break';t.step(dt,go?{x:b.x-TW/2,y:b.dead==='fall'?b.z:0,z:b.y-TH/2,vx:b.vx,vz:b.vy,hh:b.hh,hw:b.hw,a:b.a}:null,fxi(G.fx[i]))})}
/* 商店預覽：盒子在攝影棚裡繞一段弧線 */
let demo=null,demoK='',demoT=0;
function demoPose(t){const T=2.1,u=(t%T)/1.15;if(u>1)return null;const f=v=>[-250+500*v,Math.sin(v*2.6-.2)*-46+16],[x,z]=f(u),[x2,z2]=f(u+.01),vx=(x2-x)/.0115,vz=(z2-z)/.0115;return{x,y:0,z,vx,vz,a:Math.atan2(vz,vx)+Math.sin(u*3)*.12}}
function demoStep(dt,k,who){if(!demo)demo=new Trail(120);const b=G.build[who],K=LEAD_BOX_TYPES[b.k];if(demoK!==k){demo.clear();demoK=k;demoT=0}const t0=demoT;demoT+=dt;if(Math.floor(t0/2.1)!==Math.floor(demoT/2.1))demo.clear();uTR.value+=dt;const p=demoPose(demoT);demo.step(dt,p&&{...p,hh:K.h/2,hw:K.w/2},fxi(k));return p}
function demoShot(m,p,w,h,fit,ox=0){const S=studio(),q=S.c;S.r.setSize(w,h,false);S.r.setClearColor(0,0);S.s.background=null;S.s.fog=null;q.fov=26;q.aspect=w/h;const d=Math.max(fit/(w/h),fit*.42)*2.35;q.position.set(ox,d*.8,d*.6);q.lookAt(ox,0,0);q.updateProjectionMatrix();q.updateMatrixWorld();const g=new THREE.Group();g.add(demo.group);if(p){m.position.set(p.x,0,p.z);m.rotation.y=-p.a;g.add(m)}demo.draw(q.quaternion);S.s.add(g);forStudio(g,1);S.r.render(S.s,q);forStudio(g,0);S.s.remove(g);g.remove(m);m.position.set(0,0,0);return S.r.domElement}
const fxArt=new Map();
function fxCard(c2,id){const d=Math.min(devicePixelRatio||1,2),w=Math.max(60,c2.clientWidth)*d|0,h=Math.max(40,c2.clientHeight)*d|0,k=id+w+'x'+h+JSON.stringify(G.build[UI.who]);let a=fxArt.get(k);if(!a){const kk=demoK,tt=demoT,m=caseModel(G.build[UI.who],0);demoK='';let p;for(let i=0;i<46;i++)p=demoStep(1/60,id,UI.who);a=mk(w,h);a.getContext('2d').drawImage(demoShot(m,p,w,h,300,52),0,0);free3(m);demo.clear();demoK=kk;demoT=tt;if(fxArt.size>60)fxArt.clear();fxArt.set(k,a)}c2.width=w;c2.height=h;c2.getContext('2d').drawImage(a,0,0)}

/* ───────── 淘汰演出：漫畫跨頁（每一回合有人出局就播） ───────── */
const SPRAY='"PLB Spray","PLB Tag","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif', INKC='#15091f';
const KO={now:null,END:2.25}, koCam=new THREE.PerspectiveCamera(50,1.6,8,9000);
/* ───────── KO Replay：只錄畫面要用的座標，不重算物理 ───────── */
const REC={t:0,at:0,F:[]},RSTAT=['x','y','a','z','hv','hx','hy','air','tip','kick','dead','awk','w','vx','vy','damageStage'];
function recReset(){REC.t=REC.at=0;REC.F.length=0}
/* 每一手先錄一格靜止畫面當開頭，貼臉秒殺也有東西可以重播 */
function recWind(){recReset();if(!FEAT.replay)return;recPush();REC.t=REC.at=.3}
function recStep(dt){if(!FEAT.replay||dt<=0)return;REC.t+=dt;if(REC.t-REC.at>=1/61||!REC.F.length)recPush()}
function recPush(){
 REC.at=REC.t;const F=REC.F;let f=F.length&&REC.t-F[0].t>REPLAY.keep?F.shift():{};f.t=REC.t; // 超過 2.5 秒就重複使用最舊的那格
 f.b=G.b.map((b,i)=>{const o=f.b&&f.b[i]||{};for(const k of RSTAT)o[k]=b[k];o.q=b.dead==='fall'&&b.q?b.q.clone():null;return o});
 f.o=STATICS.filter(o=>o.im||o.brk||MAP.turn);f.p=f.o.map(o=>[o.x,o.y,o.a,o.hp]);f.all=STATICS;
 const snap=(L,n)=>L.slice(-n).map(p=>[p,p.x,p.y,p.z,p.t,p.a,p.p]);f.s=snap(sparks,70);f.l=snap(leads,90);f.c=snap(lids,4);F.push(f)}
/* 決勝的那一刻：從撞到之前一點點剪到現在 */
function recCut(){
 if(!FEAT.replay||!REC.F.length)return null;recPush();const F=REC.F,end=REC.t,h=G.st&&!G.cast?G.st.tHit:-1,L=clamp(h>=0?end-h+.18:REPLAY.lead[0],...REPLAY.lead),t0=Math.max(F[0].t,end-L),i=F.findIndex(f=>f.t>t0),C=F.slice(Math.max(0,i-1));return end-t0>.15?{F:C,t0,len:end-t0,hit:h}:null}
/* 畫這一格之前先換成錄影裡的位置，畫完馬上換回來，不影響遊戲本身 */
let rpKeep=null;
function rpSwap(){
 const h=CH.now;if(!h||!h.rp||h.fr===null)return;const F=h.rp.F,t=h.rp.t0+h.fr;let i=F.findIndex(f=>f.t>t);if(i<0)i=F.length-1;const B=F[i],A=F[Math.max(0,i-1)],k=B.t>A.t?clamp((t-A.t)/(B.t-A.t),0,1):0,mixv=(p,q)=>p+(q-p)*k;
 rpKeep={b:G.b.map(b=>{const o={q:b.q};for(const n of RSTAT)o[n]=b[n];return o}),st:STATICS,o:B.o.map(o=>[o,o.x,o.y,o.a,o.wob,o.hp]),sparks,leads,lids,pops,g:[...trails,...skTrails].map(t=>[t.group,t.group.visible]),dr:drops.map(d=>[d.g,d.g.position.clone()])};
 G.b.forEach((b,n)=>{const p=A.b[n],q=B.b[n];if(!p||!q||b.gone)return;for(const m of RSTAT)b[m]=q[m];if(!q.dead)for(const m of['x','y','a'])b[m]=mixv(p[m],q[m]);if(q.q)b.q=q.q});
 STATICS=B.all;B.o.forEach((o,n)=>{const q=B.p[n],m=A.o.indexOf(o),p=m<0?q:A.p[m];o.x=mixv(p[0],q[0]);o.y=mixv(p[1],q[1]);o.a=mixv(p[2],q[2]);o.wob=0;o.hp=q[3]});
 const un=L=>L.map(([p,x,y,z,t,a,pp])=>({...p,x,y,z,t,a,p:pp}));sparks=un(B.s);leads=un(B.l);lids=un(B.c);pops=[];for(const[g]of rpKeep.g)g.visible=false}
function rpBack(){
 const K=rpKeep;if(!K)return;rpKeep=null;G.b.forEach((b,i)=>Object.assign(b,K.b[i]));STATICS=K.st;for(const[o,x,y,a,w,hp]of K.o){o.x=x;o.y=y;o.a=a;o.wob=w;o.hp=hp}({sparks,leads,lids,pops}=K);for(const[g,v]of K.g)g.visible=v;for(const[g,p]of K.dr)g.position.copy(p)}
// 不管是誰、怎麼出局都會播；同一手只播一次
function closeUp(b){
 const fin=FEAT.replay&&!G.rp&&wiped(teamOf(b.who));if(KO.now||(CH.now||G.ko)&&!fin)return;const rp=fin?recCut():null;if((CH.now||G.ko)&&!rp)return;if(rp){G.rp=1;snd.rewind()}G.ko=1;const a=hitter(b); // 決定小局勝負的那一擊會重播
 let ox=b.ox||0,oy=b.oy||0;if(b.dead==='break'){const d=Math.hypot(b.x-a.x,b.y-a.y)||1;ox=(b.x-a.x)/d;oy=(b.y-a.y)/d}if(!ox&&!oy)oy=1;
 const far=[120,200].some(k=>solid(b.x+ox*k-oy*70,b.y+oy*k+ox*70)||solid(b.x+ox*k,b.y+oy*k)); // 旁邊還有桌子，改從上面拍
 const u={b,a,t:0,word:b.who===G.turn?'出局！':'淘汰！',x:b.x,y:b.y,ax:a.x,ay:a.y,aa:a.a,ox,oy,how:b.dead==='break'?'break':b.pit||far?'top':'low',sfx:b.dead==='break'?'散架！':b.pit?'掉！':'飛！',K:{},beat:-1,slam:0,seed:R()*1e4|0};
 CH.now={u,T:0,D:rp?REPLAY.flash+rp.len/REPLAY.rate+REPLAY.tail:G.score[1-teamOf(b.who)]>=1?1.75:1.45,az:null,rp,fr:null};if(clock-cliff.at<.12){CH.now.p0=cliff.P;CH.now.l0=cliff.L}cliffEnd();stop=.02;snd.whoosh()}
/* ───────── 追拍：打飛的瞬間放慢時間，鏡頭衝過去跟著盒子轉 ───────── */
const CH={now:null};
function chTick(dt){const h=CH.now;h.T+=dt;stop=0;if(h.T>=h.D){KO.now=h.u;CH.now=null;shake=0;return 0}if(h.rp){const s=(h.T-REPLAY.flash)*REPLAY.rate,L=h.rp;if(s<0){h.fr=null;return 0}if(s<L.len){const q=L.hit-L.t0;if(L.hit>=0&&h.fr!==null&&h.fr<q&&s>=q){snd.clack(1);snd.thud(1);shake=Math.max(shake,12)}h.fr=s;return 0}h.fr=null;return dt*REPLAY.rate}if(h.T>.62&&!h.b1){h.b1=1;snd.beat()}
 return dt*(h.T<.13?0:h.T<.3?.34:h.T<h.D-.22?.2:.5)}
/* 找一個不會被椅子、攤車擋住的方向 */
function chPick(h){const u=h.u,B=Math.atan2(u.ox,u.oy),pit=u.b.pit,L=pit||u.how==='top'?[25,-25,70,-70,160]:u.how==='break'?[50,-50,20,-20,110,-110]:[62,-62,95,-95,35,-35,130,-130,180];stage.updateMatrixWorld(true);let pick=null;
 for(const g of L){const az=B+g*Math.PI/180,el=pit?1.1:.55;let ok=true;for(const[f,z,d]of[[10,0,340],[70,-70,270]]){const A=world(u.x+u.ox*f,u.y+u.oy*f,z+8),P=V3(A.x+Math.sin(az)*Math.cos(el)*d,A.y+Math.sin(el)*d,A.z+Math.cos(az)*Math.cos(el)*d),v=A.clone().sub(P);ray.far=v.length()-20;ray.set(P,v.normalize());if(ray.intersectObject(stage.userData.env,true).length){ok=false;break}}ray.far=Infinity;if(ok){pick=[az,Math.sign(g)||1];break}}
 return pick||[B+1.05,1]}
function chCam(){
 const h=CH.now,m=POST.mat.uniforms;m.zm.value=0;m.im.value=0;if(!h||G.paused)return false;const u=h.u,b=u.b,T=h.T,pit=b.pit||u.how==='top',br=u.how==='break';if(!h.az)h.az=chPick(h);
 const x=clamp((T-.05)/.5,0,1),k=x*x*x*(x*(x*6-15)+10),q=clamp(T/h.D,0,1),out=clamp((T-h.D+.16)/.16,0,1),A=world(b.x,b.y,(b.dead==='fall'?Math.max(b.z||0,-420):6)+8),pf=V.port?1.35:1;
 h.A=h.A?h.A.lerp(A,.45):A.clone();const az=h.az[0]+h.az[1]*(1.15*q-.3),el=pit?1.18-.2*q:br?.62-.24*q:.62-.3*q,d=(pit?380-110*q:br?390-130*q:370-115*q)*pf*(1-.25*out),E=V3(h.A.x+Math.sin(az)*Math.cos(el)*d,h.A.y+Math.sin(el)*d,h.A.z+Math.cos(az)*Math.cos(el)*d);
 const P=(h.p0||pose.pos).clone().lerp(E,k),L=(h.l0||pose.t).clone().lerp(h.A,Math.min(1,k*1.25));if(!h.p0)P.y+=Math.sin(k*Math.PI)*120;if(T<.13&&!calm){const s=(.13-T)*190;P.x+=(R()-.5)*s;P.y+=(R()-.5)*s}
 cam.fov=34+10*k-6*out;cam.near=20;cam.updateProjectionMatrix();cam.position.copy(P);cam.lookAt(L);cam.rotateZ(.17*k*h.az[1]);cam.updateMatrixWorld();V.cam=cam.clone();vKey='';
 const s=toScreen(b.x,b.y,A.y);m.fc.value.set(clamp(s.x/V.w,.2,.8),clamp(1-s.y/V.h,.2,.8));m.zm.value=calm?0:clamp(Math.sin(x*Math.PI)*.34+.05+out*.5,0,.6);m.im.value=calm?0:T<.055?2:T<.11?1:0;return true}
function chAfter(c){
 const h=CH.now;if(!h||G.paused)return;const T=h.T,W=V.w,H=V.h,e=clamp((T-.08)/.22,0,1),k=1-Math.pow(1-e,3),bh=H*(V.port?.1:.115)*k,sl=H*.035,bt=Math.floor(T*14),s=toScreen(h.u.b.x,h.u.b.y,h.A?h.A.y:10);
 if(T<.16&&!calm)koRays(c,s.x,s.y,.09,80,h.u.seed+bt,1.7);else if(T<.62)koRays(c,s.x,s.y,.42,34,h.u.seed+bt,.8);
 for(const y of[0,1]){const f=v=>y?H-v:v,P=[[0,f(-9)],[W,f(-9)],[W,f(bh+(y?-sl:sl)*.5)],[0,f(bh-(y?-sl:sl)*.5)]];c.save();c.translate(0,y?-7:7);poly(c,P);c.fillStyle=y?'#ff2a75':'#19d3f0';if(k>.05)c.fill();c.restore();poly(c,P);c.fillStyle=INKC;c.fill()}
 if(h.rp){const g=c.createRadialGradient(W/2,H/2,Math.min(W,H)*.36,W/2,H/2,Math.hypot(W,H)*.56);g.addColorStop(0,'rgba(21,9,31,0)');g.addColorStop(1,`rgba(21,9,31,${T<REPLAY.flash?.95:.5})`);c.fillStyle=g;c.fillRect(0,0,W,H);
  if(T<REPLAY.flash){const f=clamp(W*.022,12,30);c.lineWidth=f*2;c.strokeStyle=INKC;c.strokeRect(0,0,W,H);c.lineWidth=f*.3;c.strokeStyle='#fff';c.strokeRect(f*1.25,f*1.25,W-f*2.5,H-f*2.5);if(!calm){c.globalAlpha=clamp(1-T/.09,0,1)*.85;c.fillStyle='#fff';c.fillRect(0,0,W,H);c.globalAlpha=1}}} // 定格：粗黑框、閃白、暗角
 if(T>h.D-.07){c.globalAlpha=clamp((T-h.D+.07)/.07,0,1);c.fillStyle='#fff';c.fillRect(0,0,W,H);c.globalAlpha=1}}
const koSkip=()=>{if(CH.now&&!G.paused){if(CH.now.T>.12){CH.now=null;vKey=''}return}const k=KO.now;if(k&&!G.paused&&k.t<KO.END-.2)k.t=KO.END-.2};
function koTick(dt){const k=KO.now;k.t+=dt;if(dt>.045)k.slow=1;if(!k.slam&&k.t>.6&&k.t<1.3){k.slam=1;snd.thud(1);snd.burst(1800,.7,.16,.5)}if(!k.pop&&k.t>.2){k.pop=1;snd.burst(900,.6,.12,.35)}if(k.t>=KO.END){KO.now=null;shake=0}}
/* 三格的形狀（畫面比例） */
const koPanels=()=>V.port?{A:[[0,0],[1,0],[1,.17],[0,.25]],B:[[0,.265],[1,.185],[1,.77],[0,.85]],C:[[0,.865],[1,.785],[1,1],[0,1]]}:{A:[[0,0],[.355,0],[.262,.4],[0,.47]],B:[[0,.5],[.283,.424],[.382,0],[1,0],[1,.7],[0,1.03]],C:[[1,.735],[1,1],[.225,1]]};
const koBox=P=>{const x=P.map(p=>p[0]*V.w),y=P.map(p=>p[1]*V.h);return[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]};
/* 擺好姿勢拍一格：鏡頭放在 b 的外側 out、側向 sd、上方 up */
function koGrab(key,p,out,sd,up,fov,roll,o,look){
 const B=koBox(koPanels()[key]),w=B[2]-B[0],h=B[3]-B[1],c=koCam,q=ren.getPixelRatio(),W=Math.max(8,Math.min(ren.domElement.width,w*q|0)),H=Math.max(8,Math.min(ren.domElement.height,h*q|0));
 c.position.set(p.x+o[0]*out-o[1]*sd,p.y+up,p.z+o[1]*out+o[0]*sd);c.up.set(0,1,0);if(Math.hypot(out,sd)<8)c.up.set(o[0],0,o[1]);c.lookAt(p.x+look[0],p.y+look[1],p.z+look[2]);c.rotateZ(roll);
 c.aspect=w/h;c.fov=c.aspect<1.25?clamp(2*Math.atan(Math.tan(fov*Math.PI/360)*1.35/c.aspect)*180/Math.PI,fov,88):fov;c.updateProjectionMatrix();c.updateMatrixWorld();
 return()=>{const im=KO.now.K[key]||(KO.now.K[key]=mk(8,8));POST.comic(c,W,H,key);if(im.width!==W||im.height!==H){im.width=W;im.height=H}im.getContext('2d').drawImage(ren.domElement,0,ren.domElement.height-H,W,H,0,0,W,H)}}
/* 噴散的筆芯：沿著盒子開口往外飛 */
function koLeads(p,dir,t,n,spread){const q=seeded(KO.now.seed+7);for(let i=0;i<n;i++){const a=q()*TAU,r=q()*spread,s=26+q()*95+t*46*(.4+q());tmp.set(p.x+dir.x*s+Math.cos(a)*r*(.4+s/110),p.y+dir.y*s+(q()-.4)*r,p.z+dir.z*s+Math.sin(a)*r*(.4+s/110));Q.setFromEuler(Eu.set(q()*6,q()*6+t*7*(q()-.5),q()*6));put(leadI,i,0,34+q()*20,1,1,'#33363c')}leadI.count=n;leadI.instanceMatrix.needsUpdate=leadI.instanceColor.needsUpdate=true}
const koKeep=(m,f)=>{const v=m.visible;m.visible=false;f.push(()=>m.visible=v)};
function koShoot(u,keys){
 const f=[],o=[u.ox,u.oy],{b,a}=u,D=models[b.who][1],At=models[a.who][a.dead?1:0],t=u.t,Y=V3(0,1,0),X0=V3(1,0,0),mix1=(p,q,k)=>p+(q-p)*k,ease=k=>1-Math.pow(1-clamp(k,0,1),3);
 models.forEach(m=>m.forEach(x=>{x.visible=false}));[...swoosh,...ringG,...haloG,...redG,...burst].forEach(m=>m.visible=false);aimM.visible=false;sparkI.count=puffI.count=0;debrisI.forEach(I=>I.count=0);
 koKeep(stage.userData.env,f);if(stage.userData.dust)koKeep(stage.userData.dust,f);[...trails,...skTrails].forEach(t=>koKeep(t.group,f));auras.forEach(a=>koKeep(a.g,f));ghosts.forEach(h=>h.m.visible=false);STATICS.forEach(s=>s.g&&koKeep(s.g,f));lidG.forEach(g=>koKeep(g,f));
 /* 以鏡頭為準擺盒子：開口朝上偏 s，標籤面朝鏡頭再歪一點，roll 是繞長軸翻滾 */
 const spin=(p0,s,tx,ty,roll)=>{const q=koCam.quaternion,R=V3(1,0,0).applyQuaternion(q),U=V3(0,1,0).applyQuaternion(q),N=V3(0,0,1).applyQuaternion(q).addScaledVector(R,tx).addScaledVector(U,ty).normalize(),X=U.multiplyScalar(Math.cos(s)).addScaledVector(R,Math.sin(s));X.addScaledVector(N,-X.dot(N)).normalize();
  D.position.copy(p0);D.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X,N,X.clone().cross(N))).multiply(Qr.setFromAxisAngle(X0,roll));return X};
 for(const key of keys){let p,g;leadI.count=0;
  if(key==='A'){ /* 左上：出手的盒子衝過來、煞車、彈兩下，鏡頭繞著推近 */
   const d=Math.hypot(u.x-u.ax,u.y-u.ay)||1,e=[(u.x-u.ax)/d,(u.y-u.ay)/d],k=ease((t-.1)/.5),q=clamp(t/2,0,1),r=Math.max(0,t-.4),hop=Math.abs(Math.sin(r*8.5))*26*Math.exp(-r*2.1),sl=(1-k)*-150;
   At.visible=true;At.position.set(u.ax-TW/2+e[0]*sl,hop,u.ay-TH/2+e[1]*sl);At.rotation.set(Math.sin(r*13)*.16*Math.exp(-r*1.7),-u.aa+(1-k)*1.6,Math.cos(r*11)*.12*Math.exp(-r*1.7),'YXZ');
   koGrab('A',world(u.ax,u.ay,20),mix1(262,176,q),mix1(-150,30,q),mix1(120,82,q),36,mix1(-.24,.06,q),e,[0,-2,0])();At.visible=false}
  else if(key==='B'){ /* 中間：對方在空中翻滾，鏡頭跟著繞，筆芯一直往外噴 */
   D.visible=true;const roll=2.7*(t-.95),q=clamp(t/2.1,0,1);
   if(u.how==='low'){p=world(u.x,u.y,-34-t*44+Math.sin(t*3)*8);g=koGrab('B',p,mix1(192,158,q),mix1(110,-40,q),mix1(-66,-44,q),58,mix1(.24,-.08,q),o,[-o[0]*30+34*Math.abs(o[1]),34,-o[1]*30+34*Math.abs(o[0])]);koLeads(p,spin(p,-1.05+t*1.35,.32,-.38,roll),t,40,34)}
   else if(u.how==='top'){p=world(u.x+o[0]*(b.pit?0:40),u.y+o[1]*(b.pit?0:40),b.pit?60-t*66:-30-t*60);g=koGrab('B',p,mix1(90,40,q),mix1(70,-50,q),b.pit?235:270,52,mix1(.35,-.05,q),o,[-o[0]*8,0,-o[1]*8]);koLeads(p,spin(p,1.2-t*1.3,.3,-.25,roll),t,38,34)}
   else{p=world(u.x,u.y,26+Math.sin(Math.min(t,2)*1.5)*46);g=koGrab('B',p,mix1(225,190,q),mix1(120,-30,q),mix1(130,100,q),56,mix1(-.22,.08,q),o,[0,22,0]);koLeads(p,spin(p,-.7+t*1.25,-.3,.3,roll),t*1.5,70,76)}
   g();D.visible=false}
  else{ /* 右下：掉下來、撞地、彈起來、筆芯散開 */
   const br=u.how==='break',T0=.72,r=t-T0,fall=r<0,h=fall?Math.min(420,1700*r*r*.9):Math.abs(Math.sin(r*7.4))*96*Math.exp(-r*3.1),st=Math.exp(-Math.max(r,0)*3.4),tw=fall?r*7:Math.sin(r*9)*.5*st;D.visible=true;
   p=br?world(u.x,u.y,10):world(u.x+o[0]*150,u.y+o[1]*150,-FL+16);D.position.set(p.x,p.y+h,p.z);D.quaternion.setFromAxisAngle(Y,.5+(V.port?.6:0)+(fall?r*2.4:1.1*(1-st))).multiply(Qr.setFromEuler(Eu.set(tw,0,fall?r*4:tw*.7)));
   const sh=!fall&&!calm?Math.exp(-r*9)*16*Math.sin(r*70):0;g=koGrab('C',p,mix1(186,140,clamp(t/2,0,1)),mix1(120,30,clamp(t/2,0,1)),(br?170:230)+sh,V.port?36:50,.12,o,[sh*.6,fall?26:8,0]);if(!fall){const w=ease(r/.9);koLeads(p,V3(Math.cos(.5),.04,-Math.sin(.5)),w*1.6,26,70+w*110)}g();D.visible=false}}
 leadI.count=0;f.forEach(x=>x());
}
function koBefore(){const u=KO.now;if(!u||G.paused||u.t<.03)return;const n=Math.floor(u.t*(lowEnd?15:24));if(n===u.beat||u.t>KO.END-.05)return;u.beat=n;u.n=(u.n||0)+1;
 /* 三格都是即時演出：中間每次都更新，左上與右下輪流；裝置慢的話兩側更新得少一點 */
 const K=u.K,k=!K.A?['A']:!K.B?['B']:!K.C?['B','C']:u.slow?['B',...(u.n%6===0?['A']:u.n%6===3?['C']:[])]:['B',u.n%2?'A':'C'];koShoot(u,k)}
const koCover=()=>{const u=KO.now;return!!u&&!G.paused&&u.t>.46&&u.t<KO.END-.2&&!!u.K.C};
/* 噴漆字：每個字大小角度不同，黑框、錯版色、滴流、噴點 */
function tagText(c,t,x,y,s,o={}){
 const q=seeded(t.length*17+3),L=[...t],cols=o.c||['#ffdf1f','#ffffff'],nr=g=>/[！!]/.test(g)?.5:.93;c.save();c.translate(x,y);c.rotate(o.a||0);c.scale(o.k||1,o.k||1);c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.lineCap='round';
 const P=L.map((g,i)=>({g,r:(i%2?1:-1)*(.05+q()*.08)+(o.j||0)*(i%2?1:-1),k:(i%2?.9:1.08)*(.95+q()*.12),dy:(q()-.5)*.14,f:cols[i%cols.length]}));let W=P.reduce((a,p)=>a+s*nr(p.g)*p.k,0),u=-W/2;for(const p of P){const w=s*nr(p.g)*p.k;p.x=u+w/2;u+=w}
 if(o.dots)for(let i=0;i<46;i++){const a=q()*TAU,r=.55+q()*q()*.6;c.fillStyle=i%3?'#ff2a75':'#19d3f0';oval(c,Math.cos(a)*W*.5*r*1.15,Math.sin(a)*s*r,s*(.006+q()*q()*.035));c.fill()}
 const each=f=>{for(const p of P){c.save();c.translate(p.x,p.dy*s);c.rotate(p.r);c.font=`400 ${s*p.k}px ${SPRAY}`;f(p);c.restore()}},dl=o.drip||0,drips=(w,col)=>{if(!dl)return;const z=seeded(5);for(const p of P)for(let k=0;k<2;k++){const dx=(z()-.5)*s*.62,l=s*(.1+z()*.3)*dl;c.strokeStyle=col;c.lineWidth=w+s*.018;c.beginPath();c.moveTo(p.x+dx,s*.3);c.lineTo(p.x+dx,s*.42+l);c.stroke()}};
 drips(s*.075,INKC);each(p=>{c.strokeStyle=INKC;c.lineWidth=s*.27;c.strokeText(p.g,s*.05,s*.06);c.strokeText(p.g,0,0)});each(p=>{c.fillStyle='#19d3f0';c.fillText(p.g,-s*.05,-s*.04);c.strokeStyle='#ff2a75';c.lineWidth=s*.1;c.strokeText(p.g,s*.035,s*.045)});each(p=>{c.strokeStyle=INKC;c.lineWidth=s*.075;c.strokeText(p.g,0,0);c.fillStyle=p.f;c.fillText(p.g,0,0)});drips(0,'#ff2a75');c.restore()}
/* 集中線 */
function koRays(c,cx,cy,r0,n,sd,w){const q=seeded(sd),R1=Math.hypot(V.w,V.h);for(let i=0;i<n;i++){const a=q()*TAU,h=(.004+q()*.013)*(w||1),r=R1*(r0+q()*.16);poly(c,[[cx+Math.cos(a)*r,cy+Math.sin(a)*r],[cx+Math.cos(a-h)*R1*1.2,cy+Math.sin(a-h)*R1*1.2],[cx+Math.cos(a+h)*R1*1.2,cy+Math.sin(a+h)*R1*1.2]]);c.fillStyle=i%4?INKC:i%8?'#fff':'#19d3f0';c.fill()}}
function koAfter(c){
 const u=KO.now;if(!u||G.paused)return;const W=V.w,H=V.h,t=u.t,p=V.port,g=clamp(W*.008,4.5,11),PN=koPanels(),bt=Math.floor(t*12),back=x=>{x=clamp(x,0,1);const s=1.4;return 1+(s+1)*Math.pow(x-1,3)+s*Math.pow(x-1,2)},out=clamp((t-(KO.END-.18))/.18,0,1),ex=out*out;
 if(t<.24&&!calm){const s=toScreen(u.x,u.y,10);koRays(c,s.x,s.y,.1,70,u.seed+bt,1.5)}
 c.save();
 if(koCover()){c.fillStyle='#fff';c.fillRect(0,0,W,H)}
 const jolt=!calm&&t>.6&&t<.78?(.78-t)*90:0;if(jolt)c.translate((bt%2?1:-1)*jolt,(bt%3?1:-1)*jolt*.6);
 const from=p?{A:[0,-.4,.12],B:[1.1,0,.2],C:[0,.4,.34]}:{A:[-.5,-.1,.12],B:[.9,0,.2],C:[.3,.5,.34]};
 for(const k of['A','B','C']){const im=u.K[k],[fx0,fy0,t0]=from[k],e=back((t-t0)/.13);if(!im||t<t0)continue;const P=PN[k].map(([x,y])=>[x*W,y*H]),[x0,y0,x1,y1]=koBox(PN[k]),s=Math.max((x1-x0)/im.width,(y1-y0)/im.height),r=(1-e)+ex*1.15;
  c.save();c.translate(fx0*W*r,fy0*H*r);if(!koCover()){const mx=(x0+x1)/2,my=(y0+y1)/2;c.save();c.translate(mx,my);c.scale(1+g*4/(x1-x0),1+g*4/(y1-y0));c.translate(-mx,-my);poly(c,P);c.fillStyle='#fff';c.fill();c.restore()}
  c.save();poly(c,P);c.clip();const zz=k==='C'&&!p?1.25:1,dx=zz>1?(x1-x0)*.2:0,dy=zz>1?(y1-y0)*.12:0,z=zz*(1.015+.03*t);c.drawImage(im,(x0+x1)/2+dx-im.width*s*z/2,(y0+y1)/2+dy-im.height*s*z/2,im.width*s*z,im.height*s*z);
  if(k==='B')koRays(c,W*(p?.5:.62),H*(p?.5:.4),p?.3:.33,64,u.seed+bt);if(k==='A')koRays(c,W*(p?.5:.15),H*(p?.1:.2),p?.2:.13,26,u.seed+3+(bt>>1));
  c.restore();poly(c,P);c.lineJoin='miter';c.lineWidth=g;c.strokeStyle=INKC;c.stroke();c.restore()}
 const jit=bt%2?.012:-.012,tx=(t0,big)=>t<t0?0:t<t0+.09?big+(1-big)*(t-t0)/.09:1;
 let k=tx(.44,.3);if(k)tagText(c,u.sfx,W*(p?.76:u.sfx.length>2?.86:.9),H*(p?.33:.14)-ex*H*.5,W*(p?.15:.085)*(u.sfx.length>2?.86:1),{a:.16+jit,c:['#ffffff'],k,drip:.8});
 k=tx(.52,2.6);if(k)tagText(c,u.word,W*(p?.46:.265)-ex*W*.9,H*(p?.735:.735),Math.min(W*(p?.31:.17),H*.3),{a:-.1-jit,k,j:jit,dots:t>.61,drip:clamp((t-.62)/.5,0,1)});
 c.restore()}
cv.addEventListener('pointerdown',koSkip);addEventListener('keydown',e=>{if((KO.now||CH.now)&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)koSkip()});

/* ───────── 對局流程 ───────── */
const G={mode:'ai',map:-1,build:[blank(0),blank(7),blank(3),blank(11)],score:[0,0],round:1,first:0,turn:0,phase:'menu',shots:0,dull:0,live:false,paused:true,t:0,b:[],coins:60,own:['none'],fx:['none','none','none','none'],sp:[50,50],cast:0,cov:[],aiCast:0,hitSP:0,hint:0,view0:null,rules:true,ruled:0,rd:-1,side:0,marks:0,tl:0,tb:0,tp:0};
const fix=o=>{const b=blank(LEAD_BOX_TYPES[o&&o.k]?o.k:0);if(!o)return b;b.st=clamp(o.st|0,0,STICKN.length-1);if(Array.isArray(o.p))b.p=b.p.map((_,i)=>clamp(o.p[i]|0,0,2));/*【零件】*/for(const k of['body','cap'])if(/^#[0-9a-f]{6}$/.test(o[k]))b[k]=o[k];b.name=typeof o.name==='string'?[...o.name].slice(0,5).join(''):'';return b};
/*【雲端】設定、配裝、金幣都在 SAVE.game。先回到初始值再套用，換帳號時才不會混到上一個人的東西 */
function loadGame(s){
 Object.assign(G,{mode:'ai',map:-1,build:[blank(0),blank(7),blank(3),blank(11)],coins:60,own:['none'],fx:['none','none','none','none'],hint:0,view0:null,rules:true});snd.mute=false;
 if(!s||typeof s!=='object')return;if(['ai','duo',...TEAM_MODES].includes(s.mode))G.mode=s.mode;if(Array.isArray(s.build))s.build.slice(0,4).forEach((b,i)=>G.build[i]=fix(b));if(s.mid!==undefined)G.map=mapIndex(s.mid);else if(OLDMAP[s.map])G.map=mapIndex(OLDMAP[s.map]);snd.mute=!!s.mute;G.rules=s.rules!==false;if(Number.isFinite(s.coins))G.coins=clamp(s.coins|0,0,99999);if(Array.isArray(s.own))G.own=FXS.map(f=>f.id).filter(k=>k==='none'||s.own.includes(k));if(Array.isArray(s.fx))G.fx=[0,1,2,3].map(i=>G.own.includes(s.fx[i])?s.fx[i]:'none');G.hint=s.hint?1:0;if(s.view&&['y','p','z','x','k'].every(k=>Number.isFinite(s.view[k])))G.view0=s.view}
loadGame(SAVE.game);
const save=()=>{OL.keep();const O=OL.bak||G;/*【線上】存的是本機設定 */SAVE.game={mode:O.mode,build:O.build,mid:O.map<0?'':MAPS[O.map].id,mute:snd.mute,rules:O.rules,coins:G.coins,own:G.own,fx:O.fx,hint:G.hint,view:G.view0&&!stage?G.view0:{...VT}};writeSave()}; // 【雲端】
const nameOf=i=>net()?(isFar(i)?'對手':'你'):G.mode==='team'?['你','電腦 3 號','隊友','電腦 4 號'][i]:teams()?'P'+SEAT[i]:i&&G.mode==='ai'?'電腦':'P'+(i+1), isAI=()=>isBot(G.turn); // 【線上】
const ico=n=>`<i class="ic" data-i="${n}" aria-hidden="true"></i>`; // 【手繪】小圖示
const plateImg=[]; // 【手繪】名牌底
const plate=i=>G.mode==='team'?SEAT[i]+' '+['你','電腦','隊友','電腦'][i]:net()?`P${i+1} ${nameOf(i)}`:nameOf(i), sideName=t=>teams()?SIDES[t]:nameOf(t); // 盒子上方的名牌、整隊的稱呼 // 【線上】
/*【頭像】血條旁的頭像和暱稱：自己用帳號的，線上用對方傳來的，電腦每場換一個 */
let botFace=Date.now()%10;
const cardOf=i=>net()&&isFar(i)?OL.card[i]||{av:'captain',nick:'對手'}:net()||!i?{av:SAVE.avatarId,nick:SAVE.nickname,rec:[SAVE.wins,SAVE.losses,SAVE.winStreak,SAVE.bestStreak],cls:CLOUD.mine&&{n:CLOUD.mine.name,t:CLOUD.mine.tier.id,c:CLOUD.mine.code}}:G.mode==='ai'?{av:AVATARS[botFace].id,nick:'電腦'}:{av:'captain',nick:'P2'};
const say=(i,t)=>nameOf(i)+(nameOf(i)==='你'||net()?'':' ')+t; // 【線上】
let aim=null,ai=null,bt=0;
const SPR=new Set("%0123456789:P一三下二五人備公再出利到勝北合喀四回國圖場墜夜大始室家實對小局市師平戰手打拿掉摺敗教散方書木架汰決淘準然獲班疊的盒第筆繼續美習老腦自芯落術補課贏輪這鏘長開阿雙電飛餐館驗！～"),tagged=(e,t)=>e.classList.toggle('tg',[...t].some(c=>c!==' '&&!SPR.has(c)));
function banner(t,s,ms=1100){const e=$('#banner');tagged(e,t);e.style.fontSize=t.length>7?`min(${Math.floor(84/t.length*10)/10}vw,${Math.floor(760/t.length)}px)`:'';e.textContent=t;if(s){const m=document.createElement('small');m.textContent=s;e.append(m)}e.classList.add('show');clearTimeout(bt);bt=setTimeout(()=>e.classList.remove('show'),ms)}
function turnText(a,b){ruleTag();const e=$('#turn');tagged(e,a);e.classList.toggle('longt',a.length>6);e.textContent=a;const s=document.createElement('small');s.textContent=b;e.append(s)}
/* 2v2 的精簡血條：每隊兩條，出局的變暗並蓋上 KO */
function hudTeams(){
 document.querySelectorAll('.tm .rw').forEach(e=>{const i=+e.dataset.i,b=G.b[i];if(!b)return;const c=e.querySelector('canvas'),k=JSON.stringify(G.build[i])+c.clientWidth;
  e.classList.toggle('ko',!!b.dead);e.classList.toggle('on',G.turn===i&&!b.dead&&G.phase!=='intro');e.querySelector('.num').textContent=Math.ceil(b.dead?0:b.hp);e.querySelector('.hp i').style.transform=`scaleX(${b.dead?0:Math.max(0,b.hp/b.max)})`;
  e.setAttribute('aria-label',`${nameOf(i)}：${b.dead?'出局':`結構 ${Math.ceil(b.hp)}／${b.max}`}`);if(c.clientWidth&&c.dataset.k!==k){c.dataset.k=k;drawCards([[c,G.build[i],0,150]],1)}});
 [0,1].forEach(t=>{const w=$('#t'+(t+1)+' .win');w.querySelectorAll('i').forEach((d,k)=>d.classList.toggle('on',G.score[t]>k));w.setAttribute('aria-label',`勝 ${G.score[t]} 回合`)})}
function hud(){
 $('#hud').classList.toggle('q',teams());if(teams()){hudTeams();skillHud();return}
 [0,1].forEach(i=>{const e=$('#p'+(i+1)),b=G.b[i];const C=cardOf(i);e.querySelector('b').textContent=C.nick;const av=e.querySelector('.hav');if(av.dataset.id!==C.av){av.dataset.id=C.av;av.innerHTML=avatarSVG(C.av)}/*【頭像】*/if(b){e.querySelector('.num').textContent=Math.ceil(b.hp)+(V.w<1100?'':' / '+b.max);e.querySelector('.hp i').style.transform=`scaleX(${Math.max(0,b.hp/b.max)})`} // 【線上】
  e.querySelectorAll('.win i').forEach((d,k)=>d.classList.toggle('on',G.score[i]>k));if(b){const f=e.querySelector('.face canvas'),K2=JSON.stringify(G.build[i])+f.clientWidth;if(f.dataset.k!==K2&&f.clientWidth){f.dataset.k=K2;drawCards([[f,G.build[i],0,150]],1)}}e.querySelector('.win').setAttribute('aria-label',`勝 ${G.score[i]} 回合`)});skillHud()}
/* ───────── 今日課堂規則：抽籤、黑板公告、常駐標籤 ───────── */
const ruleSay=o=>o.say.replace('{右}',V.port?'上':'右'); // 手機直式的桌子是轉 90 度顯示的
function drawRule(){
 if(net()&&!NET.host){const m=OL.round;RULE=CLASS_RULES.find(r=>r.id===m.rule);G.ruled=m.ruled?1:0;G.rd=G.ruled?0:-1;return} // 【線上】規則由房主抽
 G.ruled=G.rules?1:0;RULE=G.rules?pick(CLASS_RULES):CLASS_RULES[0];if(RULE.wind)G.side=R()*2|0;G.rd=G.rules?0:-1}
function ruleTag(){const e=$('#rule');e.hidden=!G.ruled&&!GUST||G.rd>=0&&G.rd<DRAW.spin;const w=RULE.wind?1:GUST,ar=w?' '+(V.port?w>0?'↑':'↓':w>0?'→':'←'):'';e.classList.toggle('gust',!!GUST);e.textContent=(G.ruled?'規則：'+RULE.name:'')+(GUST?(G.ruled?'　':'')+'微風':'')+ar}
/* 微風：每隔幾手吹一次，方向整場固定；和電風扇規則不疊加 */
function gustSet(){G.hand++;const on=FEAT.breeze&&!RULE.wind&&G.hand%BREEZE.every===0;GUST=on?G.gdir:0;if(on)snd.whooshSteer(1)} // 【線上】
function boardShow(o,done){const e=$('#board');e.classList.toggle('set',done);e.querySelector('i').dataset.i=o.icon;e.querySelector('strong').textContent=o.name;e.querySelector('p').textContent=done?ruleSay(o):''}
function boardOpen(){const e=$('#board');boardShow(CLASS_RULES[0],false);e.dataset.n=-1;e.querySelector('small').textContent=`第 ${G.round} 回合・${MAP.name}${RAIN?'・雨天':''}・${nameOf(G.first)}先攻${RULE.note?'・'+RULE.note:''}`;e.querySelector('small').style.visibility='hidden';e.hidden=false}
function boardStep(dt){
 if(G.rd<0)return;const e=$('#board'),t=G.rd+=dt;
 if(t<DRAW.spin){const u=t/DRAW.spin,n=Math.floor(15*(1-(1-u)**1.8));if(!calm&&n!==+e.dataset.n){e.dataset.n=n;boardShow(CLASS_RULES[n%CLASS_RULES.length],false);snd.tick(.35)}return}
 if(!e.classList.contains('set')){boardShow(RULE,true);e.querySelector('small').style.visibility='';snd.stamp();shake=Math.max(shake,8);ruleTag()}
 if(t>=DRAW.spin+DRAW.hold)boardOff()}
function boardOff(){G.rd=-1;$('#board').hidden=true;ruleTag()}
function newMatch(){botParts();botFace=(botFace+1+Date.now()%8)%10;/*【頭像】電腦每場換一個*/G.hand=0;if(FEAT.breeze)G.gdir=R()<.5?-1:1;$('#late').hidden=true;drawRule();G.marks=0;G.fresh=1;usedMapIds=[];swapOff();/*【換桌】*/G.score=[0,0];G.sp=Array(NB()).fill(SP.start);G.round=1;G.first=net()?OL.first:0;G.live=true;$('#over').hidden=true;newRound();if(net())vsShow()/*【學生證】賽前亮牌*/} // 【線上】
/* ═════════【換桌】每局換一張沒打過的桌子 ═════════
 * usedMapIds：這一場打過的地圖 id。第 1 局用玩家選的（或隨機），之後從沒用過的抽，全部用完才清空重洗。
 * 流程：endRound → swapStart（色塊滑入）→ 蓋住畫面後 newRound（重建桌面、文具、城牆、清空 decalCanvas）→ 滑出 → beginTurn
 * 線上時只有房主抽，用 {type:'NEXT_ROUND',mapId,…} 連同整張桌子傳給對手。 */
let usedMapIds=[];const SW={id:null,on:0};
function drawMapId(){
 let L=MAPS.filter(m=>!usedMapIds.includes(m.id));if(!L.length){usedMapIds=[];L=MAPS.filter(m=>m!==MAP)}
 const id=L[Math.min(L.length-1,R()*L.length|0)].id;usedMapIds.push(id);return id}
function swapStart(){
 if(!FEAT.swap){newRound();return}
 let id,n=G.round;if(net()&&!NET.host){if(!OL.round){G.phase='hold';G.t=0;return}id=OL.round.mapId;n=OL.num(OL.round.round,1,99,1)}else id=drawMapId();
 const M=MAPS[mapIndex(id)],e=$('#swap');SW.id=id;SW.on=1;e.querySelector('b').textContent='ROUND '+n;e.querySelector('strong').textContent=M.name;e.querySelector('p').textContent=M.hint;e.querySelector('small').textContent=G.tie?'平手，換桌重賽':'換桌！';
 e.classList.remove('off');e.hidden=false;$('#banner').classList.remove('show');G.phase='swap';G.t=0;snd.whooshSteer(1)}
/* 桌子換好了：補上先攻和天氣，並把開場時間接到轉場剩下的時間 */
function swapReady(){$('#swap small').textContent=`${G.tie?'平手重賽・':''}${nameOf(G.first)}先攻${RULE.wind?'・換邊':''}${RAIN?'・下雨了，桌面變滑':''}`;G.tie=0;G.t=1.6-(SWAP.show+SWAP.out-SWAP.in);snd.stamp()}
function swapStep(){if(SW.on&&G.phase==='intro'&&G.t>1.6-SWAP.out)$('#swap').classList.add('off')}
function swapOff(){SW.on=0;SW.id=null;$('#swap').hidden=true}
function newRound(){
 /*【線上】加入的人要等房主把桌子傳過來 */
 const far=net()&&!NET.host?OL.round:null;if(net()&&!NET.host){if(!far){G.phase='hold';G.t=0;return}Object.assign(G,{round:OL.num(far.round,1,99,1),first:far.firstTurn?1:0,side:(far.side|0)-1,gdir:far.gdir<0?-1:1,map:mapIndex(far.mapId)});if(Array.isArray(far.score))G.score=far.score.slice(0,2).map(v=>OL.num(v,0,2));OL.k=far.k|0} // 【線上】
 /* 【換桌】有抽好的桌子就用它；FEAT.swap 關掉時，選「隨機」＝整場同一張桌子。【殘骸】不管換不換桌，每小局都清空殘留 */
 GUST=0;recReset();const fresh=G.fresh,desk=MAP,want=G.map;G.fresh=0;G.side++;FLIP=RULE.wind?G.side%2:0;WD[0]=RULE.wind?1:-.86;WD[1]=RULE.wind?0:.5;if(SW.id!==null)G.map=mapIndex(SW.id);else if(want<0&&!fresh&&desk)G.map=MAPS.indexOf(desk);SW.id=null;/*【換桌】*/if(far){OL.loadDesk();OL.round=null}else newMap();if(net()){OL.all=STATICS.slice();OL.done=0;OL.fix=null;if(NET.host)OL.sendDesk(fresh)}G.map=want;if(!usedMapIds.includes(MAP.id))usedMapIds.push(MAP.id);/*【換桌】*/clearDecals(); // 【線上】
 buildSprites();buildStage();if(MAP.big)camReset();document.body.classList.toggle('big',!!MAP.big);resize();
 G.b=START.map((q,i)=>makeBody(i,q));G.cov=STATICS.filter(o=>o.brk);acc=0;eventReset();
 leads=[];lids=[];sparks=[];pops=[];KO.now=CH.now=null;G.ko=G.cast=G.aiCast=G.hitSP=0;G.st=null;cliffEnd();clearMarks();$('#banner').classList.remove('up');SF=null;moreTrails();skTrails.forEach(t=>t.clear());trails.forEach(t=>t.clear());aim=ai=null;G.turn=G.first;G.phase='intro';G.t=0;G.shots=G.dull=0;G.paused=false;hud();
 turnText(`第 ${G.round} 回合`,MAP.name+(RAIN?'・雨天':''));
 if(fresh&&G.rd>=0){G.t=1.6-DRAW.spin-DRAW.hold;$('#banner').classList.remove('show');boardOpen();ruleTag();return} // 公告收起來就直接開始
 boardOff();if(SW.on){swapReady();return} // 【換桌】轉場已經報過桌子了
 banner(MAP.name,`第 ${G.round} 回合，${nameOf(G.first)}先攻。${RULE.wind?'換邊！':''}${RAIN?'下雨了，整張桌子都變滑！':MAP.tip}`,RAIN?2100:1700);
}
function beginTurn(how){if(SW.on)swapOff();/*【換桌】*/timerReset(how);if(camera.free){camera.free=0;setView({})}G.ko=G.rp=0;recWind();if(!how)gustSet();if(!how&&lateOn()&&G.shots>=LATE.from){if(G.shots===LATE.from)banner('加時！','傷害越來越高，老師也開始收文具',1700);else if((G.shots-LATE.from)%LATE.tidy===0)tidyUp()}G.phase='aim';G.t=0;aim=ai=null;for(const b of G.b){b.lost=0;b.mv=0;b.eT=0}if(!how)skillTurn();if(how!=='cast')G.aiCast=0;skillHud();
 turnText('輪到'+(nameOf(G.turn)[0]==='P'?' ':'')+nameOf(G.turn),isFar(G.turn)?'對方思考中...':isAI()?'電腦瞄準中':how==='again'?'買一送一，再來一次':G.shots>1&&G.shots%4<2?'拉過 100% 會失控':'按住筆芯盒往後拉')} // 【線上】
/* 加時：老師把最擋路的一件文具收走（離「出手的人→最近敵人」這條線最近的那件） */
let lifts=[];
function tidyUp(){
 const A=G.b[G.turn],Z=nearestFoe(A),dx=Z.x-A.x,dy=Z.y-A.y,l=dx*dx+dy*dy||1;let best=null,s=1e9;
 for(const o of STATICS){if(/^lip|^rollpen|^pigeon/.test(o.kind))continue;const t=clamp(((o.x-A.x)*dx+(o.y-A.y)*dy)/l,0,1),d=Math.hypot(o.x-A.x-dx*t,o.y-A.y-dy*t)-o.r;if(d<s){s=d;best=o}}
 if(!best)return;STATICS=STATICS.filter(o=>o!==best);if(best.brk)best.gone=1;RT=null;if(best.g)lifts.push({g:best.g,x:best.x,y:best.y,t:0});snd.whooshSteer(-1);spray(best.x,best.y,12,['#ffffff','#fff3c4'],160,{w:70,h:50,up:120,r0:3,r1:8,l:.5});pops.push({x:best.x,y:best.y,t:-.4,n:0,w:-1,s:'老師收走！',c:'#ffffff',f:'"PLB Brush","PLB Kai"',k:.75})}
/* 大家都停下來了：一隊全部出局就結束這回合，否則清掉出局的盒子繼續打 */
function settle(){if(net()&&!OL.agree())return; /*【線上】先和房主對答案 */rescueCheck();if(wiped(0)||wiped(1)){endRound();return}for(const b of G.b)if(b.dead&&!b.gone)clearOut(b);nextTurn()}
/* 2v2：散架的盒子從桌上收走，只留下斷筆芯 */
function clearOut(b){
 if(b.dead==='break'){spray(b.x,b.y,30,['#fffaf0','#e4dcc8','#d9d2c4'],200,{w:b.hw*2,h:b.hh*2,r0:7,r1:17,up:180,l:.8});snd.burst(900,.8,.18,.3)}
 clearSkill(b);Object.assign(b,{gone:1,dead:'fall',used:0,keep:0,wild:0,vx:0,vy:0,w:0,eT:0,x:-9e3,y:-9e3});sync(b);lids=lids.filter(l=>l.who!==b.who)}
/* 施放技能後回到同一人、買一送一再出手，或換下一個還在場上的人 */
function nextTurn(){const b=G.b[G.turn];if(G.cast){G.cast=0;for(const o of G.b)o.flat=0;if(!b.dead){beginTurn('cast');return}}else if(b.extra&&!b.dead){b.used=0;clearSkill(b);for(const o of G.b)if(!o.sk)setMods(o);beginTurn('again');return}passTurn()}
function shoot(b,p,ang,pow){steerOff();if(!isAI())AT.fuel=1;G.st=shotInfo();rescueMark(b);recWind();if(net()){OL.dice(()=>launch(b,p,ang,pow));OL.act('LAUNCH',{angle:ang,power:pow,pivotOffset:[p.x,p.y],isSpecial:!!b.sk&&b.sk.when==='shot'})}else launch(b,p,ang,pow);b.rust=0;skillFire(b);G.st.pw=effPow(b,pow);G.phase='move';G.t=0;if(PG.mode==='on'){const f=()=>pigeonPath(true),w=net()?OL.dice(f):f();PG.walk=w?{...w,wait:.25}:null}/*【鴿子】滑行中牠也會走一小段 */G.shots++;G.dull++;aim=null;snd.flick(Math.min(pow,1));if(pow>1)overShow(b,pow);skillHud();turnText(say(G.turn,'出手'),b.used?`技能：${b.sk.n}`:pow>1?`暴衝 ${Math.round(effPow(b,pow)*100)}%，失控中`:isAI()||isFar(G.turn)?'等所有筆芯盒停下來':coarse?'左右滑動可以微調方向':'左右拖曳或 A、D 微調方向'); // 【線上】
 const q=toWorld(b,p);for(let i=0;i<8+pow*12;i++){const a=ang+Math.PI+rnd(-.6,.6),v=rnd(60,300)*pow;sparks.push({x:q.x,y:q.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,t:0,l:rnd(.2,.45),r:rnd(3,7),c:'#e9d3a8'})}}
/* ───────── 斷芯覺醒：血量低於 25% 時紅光、碎芯、蓄力與弧線加成 ───────── */
function awakeFx(dt){
 if(!FEAT.awake)return;let old=0;
 for(const b of G.b){const on=!b.dead&&b.hp>0&&b.hp<b.max*AWAKE.hp?1:0;
  if(on&&!b.awk){if(!b.awkOnce){b.awkOnce=1;G.sp[b.who]=clamp(G.sp[b.who]+AWAKE.sp,0,SP.max);snd.awake();ringFx(b,190);spray(b.x,b.y,22,['#ff2338','#ff8a5c','#2a2b30'],300,{fire:1,up:380});pops.push({x:b.x,y:b.y,t:-.35,n:0,w:-1,s:'斷芯覺醒！',c:'#ff4a4a',f:'"PLB Brush","PLB Kai"',dy:58,k:.8})}b.awk=1;skillHud()}else if(!on)b.awk=0; // 【線上】
  if(!on||dt<=0)continue;const v=Math.hypot(b.vx,b.vy);b.awT=(b.awT||0)-dt;if(b.awT>0)continue;b.awT=v>60?rnd(.05,.11):rnd(.4,1);
  for(let i=0;i<(v>60?1:2);i++){const a=R()*TAU,s=rnd(50,170);leads.push({bitty:rnd(.5,.9),x:b.x+rnd(-.7,.7)*b.hw,y:b.y+rnd(-.6,.6)*b.hh,z:20,c:R()<.3?'#ff4a4a':'#22242b',vx:Math.cos(a)*s-b.vx*.12,vy:Math.sin(a)*s-b.vy*.12,vz:rnd(150,330),a:R()*TAU,w:rnd(-16,16),p:rnd(-1,1),l:rnd(7,15)})}}
 for(const p of leads)if(p.bitty!==undefined&&(p.bitty-=dt)<=0)old=1;if(old)leads=leads.filter(p=>!(p.bitty<=0))} // 小碎芯很快就消失，不留在桌上
/* ───────── 反彈連擊：出手的盒子每撞一次障礙物或隊友就 +1 ───────── */
const comboMul=()=>FEAT.combo&&G.st&&!G.cast?1+Math.min(COMBO.max,COMBO.dmg*G.st.combo):1;
function comboHit(o,J,p){const s=G.st;if(!FEAT.combo||!s||G.cast)return;const t=net()?OL.n*STEP:G.t,last=s.touch.get(o);s.touch.set(o,t);if(J<COMBO.min||last!==undefined&&t-last<COMBO.gap)return; // 【線上】
 s.combo++;snd.combo(s.combo);if(s.combo<2)return;pops=pops.filter(q=>!q.cb);pops.push({cb:1,...{x:p.x,y:p.y,t:-.15,n:0,w:-1,s:`COMBO x${s.combo}!`,c:['#f2c04b','#eda033','#e2702e','#c93b34'][Math.min(3,s.combo-2)],f:'"PLB Brush","PLB Kai"',k:Math.min(1.3,.86+s.combo*.07)}});if(s.combo>2)shake=Math.max(shake,3+s.combo)}
/* ═════════【戰損】階段與噴射：只有畫面，用自己的亂數，不影響比賽 ═════════ */
const DAMAGE={light:.7,heavy:.3,shard:[[4,6],[6,8]],scrap:[[1,2],[2,3]],lead:[null,[8,12]]}; // 【殘骸】每種碎片幾個：[輕損, 重損]
const SCRAP_C=['#ff2f45','#ffd81f','#19e3ff'];
/* 依血量換階段；往更壞的階段換時才噴，每局每階段一次 */
function damageCheck(b){
 const r=b.hp/b.max,s=r>DAMAGE.light?0:r>DAMAGE.heavy?1:2;b.damageStage=s;if(b.hp<=0||b.dead||s<=b.dmgSeen)return;b.dmgSeen=s;
 const body=colorsOf(G.build[b.who]).body,ld=LEAD_BOX_TYPES[b.k].ld,big=s-1;
 const fly=(type,o)=>{const p=toWorld(b,{x:dr(-.8,.8)*b.hw,y:dr(-.85,.85)*b.hh}),a=Math.atan2(p.y-b.y,p.x-b.x)+dr(-.7,.7),v=big?dr(150,470):dr(110,320);
  leads.push({type,persistOnDecal:true,life:3,x:p.x,y:p.y,z:20,vx:Math.cos(a)*v+b.vx*.2,vy:Math.sin(a)*v+b.vy*.2,vz:big?dr(280,620):dr(220,440),a:dR()*TAU,w:dr(-15,15),p:dr(-1,1),...o})};
 for(let i=dInt(DAMAGE.shard[big]);i>0;i--){const l=big?dr(13,22):dr(11,17);fly('plasticShard',{sh:dR()<.5?0:1,l,b:l*dr(.65,1),c:i%3?body:i%2?lite(body,.28):dark(body,.22)})}
 for(let i=dInt(DAMAGE.scrap[big]);i>0;i--){const l=dr(12,16);fly('stickerScrap',{sh:2,l,b:l*dr(.75,1),c:SCRAP_C[dR()*3|0]})}
 if(big)for(let i=dInt(DAMAGE.lead[1]);i>0;i--)fly('brokenLead',{l:dr(8,16),c:Array.isArray(ld)?ld[dR()*ld.length|0]:dR()<.5?'#1c1d22':'#3a3d46',smear:dR()<.45?(dR()<.5?-1:1):0});
 if(leads.length>320)leads.splice(0,leads.length-320);
 const small=V.w<760||V.h<480,low=V.w<760&&toScreen(b.x,b.y,40).y<400; // 手機直向、盒子在最上面：字改跳在盒子下方，不被計時器擋到
 pops.push(s===1?{x:b.x,y:b.y,t:-.15,n:0,w:-1,s:'咔嚓!',c:'#ffdf1f',f:'"PLB Brush","PLB Kai"',k:.72,dy:low?-130:60}:{x:b.x,y:b.y,t:-.35,n:0,w:-1,s:'爆裂!!',c:'#ff5a2e',f:'"PLB Brush","PLB Kai"',k:small?.95:1.2,lw:22,dy:low?-140:118})}
/* 重損的盒子移動或蓄力時，偶爾從破洞飄出細屑；進入斷芯覺醒後只留覺醒的碎芯 */
function damageDust(dt){
 if(dt>0)G.b.forEach((b,i)=>{if(b.damageStage!==2||b.dead||b.gone||b.awk)return;const v=Math.hypot(b.vx,b.vy);if(v<60&&!(G.phase==='aim'&&G.turn===b.who&&(aim||ai)))return;b.dmT=(b.dmT||0)-dt;if(b.dmT>0)return;b.dmT=dr(.12,.32);
  const m=models[i]&&models[i][0],H=m&&m.children[0].userData.holes||[],h=H.length?H[dR()*H.length|0]:[0,0],p=toWorld(b,{x:h[0]*b.sz-b.com,y:h[1]*b.sz}),a=dR()*TAU,s=dr(20,80);
  leads.push({bitty:dr(.4,.7),x:p.x,y:p.y,z:16,c:dR()<.5?'#2a2b30':colorsOf(G.build[b.who]).body,vx:Math.cos(a)*s-b.vx*.1,vy:Math.sin(a)*s-b.vy*.1,vz:dr(90,200),a:dR()*TAU,w:dr(-12,12),p:0,l:dr(3,6)})})}
function hurt(b,d,k=1){d=Math.min(d*b.hurtIn*b.pt.def,52*k*Math.max(1,hitter(b).dmg)-b.lost);if(d<1||b.dead)return;b.lost+=d;b.hp=Math.max(0,b.hp-d);const pp=pops.find(p=>p.w===b.who&&p.t<.3);if(pp){pp.n+=d;pp.s='-'+Math.round(pp.n)}else pops.push({x:b.x,y:b.y,t:0,n:d,w:b.who,s:'-'+Math.round(d),c:PCOL[b.who%2]});
 if(b.hp>0&&d>=DECAL.hurt)snapLeads(b);
 damageCheck(b); // 【戰損】
 if(b.hp<=0){b.dead='break';b.deadT=0;b.tip=0; /* 正在桌邊傾斜時散架，也要能停下來 */spill(b,b.vx*.5,b.vy*.5);keepLeads();b.vx*=.45;b.vy*=.45;b.w*=.4;snd.scatter();shake=Math.max(shake,20);stop=.05;closeUp(b)}}
const tell=(b,t)=>pops.push({x:b.x,y:b.y,t:0,n:0,w:-1,s:t,c:b.sk?b.sk.col:'#ffdf1f'});
/* 飛舞的紙片：慢慢飄下來，時間到就淡出 */
const PAPER={workbook:['#ffffff','#fffaf0','#e9f3ff','#d7f0e0'],exam_stack:['#f7ebc8','#f0dfae','#fffaf0','#ffd9d2']};
function paperFx(o,p,n,vx,vy,k){for(let i=0;i<n;i++){const a=R()*TAU,s=rnd(60,420)*k;sparks.push({x:p.x+rnd(-34,34),y:p.y+rnd(-26,26),z:rnd(14,46),vx:Math.cos(a)*s+vx*.55,vy:Math.sin(a)*s+vy*.55,vz:rnd(60,330)*k,t:0,l:rnd(.45,1.15),r:rnd(5,12),c:pick(PAPER[o.kind])})}}
const live={
 /* 掩體扣 1 點：紙屑、歪斜 */
 dent(b,o,p,J){o.wob=.34;paperFx(o,p,7,0,0,.5);pops.push({x:o.x,y:o.y,t:0,n:0,w:-1,s:'剩一下！',c:'#ffdf1f',f:'"PLB Brush","PLB Kai"',k:.62});if(o.g)coverLook(o.g,o.hp)},
 /* 掩體爆開；thru=1 是直接貫穿 */
 smash(b,o,p,v,thru){
  snd.paperScatter();if(thru){snd.hitBook(1);if(b.who===G.turn)comboHit(o,v,p)}paperFx(o,o,lowEnd?OBSTACLE_TYPES[o.kind].papers>>1:OBSTACLE_TYPES[o.kind].papers,b.vx,b.vy,1);sparks.push({x:o.x,y:o.y,z:18,vx:0,vy:0,vz:0,t:0,l:.24,r:120,ring:1});
  stampPapers(o,b.vx,b.vy);stop=Math.max(stop,COVER.stop);shake=Math.max(shake,thru?11:7);if(thru&&!(b.who===G.turn&&G.st&&G.st.combo>1))pops.push({x:o.x,y:o.y,t:0,n:0,w:-1,s:'破牆！',c:'#ffffff',f:'"PLB Brush","PLB Kai"',k:.9,dy:60})},
 /*【零件】金屬彈簧蓋的衝擊波 */
 shock(me,yo){ringFx(yo,210);snd.clang(.35);spray(yo.x,yo.y,14,['#ffffff','#d5dce1','#5fb3cc'],340,{fire:1,up:240});tell(me,'彈簧衝擊！')},
 zone:zoneHit,drop:propDrop,
 dash(b){snd.skill('dash');SKFX.flow(b,b.sk);shake=Math.max(shake,8);tell(b,'再衝！')},
 echo(b,J){const me=G.b[b.eW];hurt(b,damageOf(J,me)*.8);snd.clack(.8);burstAt({x:b.x,y:b.y},.7);shake=Math.max(shake,14);stop=Math.max(stop,.05);tell(b,'餘震！');hud()},
 slam(b){snd.thud(1);snd.skill('press');ringFx(b,330);spray(b.x,b.y,50,['#fffaf0','#e4dcc8'],520,{r0:7,r1:16,up:320});shake=Math.max(shake,26)},
 guard(b){snd.clack(.9,true);snd.skill('metal');SKFX.shield(b,b.sk);shake=Math.max(shake,16);stop=Math.max(stop,.12);tell(b,'煞停！')},
 rim(b){snd.skill('boing');SKFX.spark(b,b.sk);tell(b,'彈回！')},
 thorn(b){SKFX.shield(b,b.sk);snd.clack(.8,true);tell(b,'反震！')},
 box(J,p,n,A,B){steerOff();const k=clamp(J/1000,0,1);
  if(J>45){snd.clack(k,[A,B].some(b=>LEAD_BOX_TYPES[b.k].metal));burstAt(p,k);for(const b of[A,B])b.kick=Math.max(b.kick||0,k);shake=Math.max(shake,3+k*19);if(J>220)stop=Math.max(stop,.03+.02*k)}
  const me=G.b[G.turn],st=G.cast?null:G.st;
  /* 友軍相撞：不扣血、不加 SP，只記下「撞過這個隊友」給助攻與救援用 */
  if(allies(A,B)){if(st&&(A===me||B===me)){const m=A===me?B:A;if(J>STYLE.tap)st.mate|=1<<m.who;comboHit(m,J,p)}return}
  const a=allies(A,me)?A:B,o=a===A?B:A,own=a===me; // a 我方、o 敵方；own＝出手的盒子親自撞到
  if(!G.cast&&!G.hitSP&&J>70){G.hitSP=1;addSP(G.turn,SP.hit);addSP(o.who,SP.taken);skillHud()}
  if(st&&J>45)st.tHit=REC.t;const lk=lateK(),l2=Math.min(2,lk),d0=damageOf(J*lk,a)*l2,mul=comboMul()*l2,d=d0*comboMul();if(own){judge(J,p,n,d);if(st)st.direct|=1<<o.who}
  else if(st&&!st.as&&d*o.hurtIn>=1&&st.mate>>a.who&1&&!(st.direct>>o.who&1)&&rated()){st.as=1;redPen(STYLE.assist,p)}
  if(d){G.dull=0;const big=G.st&&G.st.big===1;hurt(o,d,mul);if(own)hurt(me,d0*.3);if(big){G.st.big=2;if(!o.dead&&o.snapT!==clock)snapLeads(o)}hud()}},
 wall(b,o,J,p){if(b.who===G.turn)comboHit(o,J,p);if(o.kind==='pigeon')pigeonHit(b,o,J,p); /*【鴿子】*/if(J>40&&G.st&&!G.st.hit&&b.who===G.turn)G.st.wall=1;const k=clamp(J/1300,0,1);if(J<40)return;const D=OB[o.kind];if(o.kind.startsWith('eraser'))dropCrumbs(p.x,p.y);if(!D.snd)snd.thud(k);else if(typeof D.snd==='string')snd[D.snd](k);else if(D.snd===3){snd.clang(k);stop=Math.max(stop,.02+k*.03)}else{snd.tick(k);if(D.snd===2)snd.ting(k)}if(o.im)snd.burst(2600,.8,.12,.2+k*.3);if(o.e>1){snd.boing(k);ringFx(o,130);spray(p.x,p.y,10,['#ffffff','#bff4ff','#8fe0f4'],260,{up:240,r0:3,r1:7,fire:1});pops.push({x:o.x,y:o.y,t:0,n:0,w:-1,s:'超彈！',c:'#8ff0ff'})}o.wob=D.H>9?.1+.18*k:.05+.08*k;shake=Math.max(shake,k*7);
  for(let i=0;i<4+k*8;i++){const a=R()*TAU,v=rnd(40,220);sparks.push({x:p.x,y:p.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,t:0,l:rnd(.2,.4),r:rnd(2,5),c:lite(D.c,.6)})}},
 out(b){b.dead='fall';b.deadT=0;const q=nearest(b.x,b.y,0),d=Math.hypot(b.x-q.x,b.y-q.y)||1,nx=(b.x-q.x)/d,ny=(b.y-q.y)/d,pit=inPit(b.x,b.y)||!!MAP.pits&&look(DOUT,b.x,b.y)>20,sp=Math.hypot(b.vx,b.vy)||1,k=pit?.025:Math.max(sp,170)/sp*.6;b.vx=b.vx*k+nx*(pit?8:90);b.vy=b.vy*k+ny*(pit?8:90);b.w=b.w*.5+rnd(-3,3);b.pit=pit;b.ox=nx;b.oy=ny;closeUp(b);
  {const o=models[b.who][0];b.z=Math.min(0,o.position.y);b.q=o.quaternion.clone()}b.vz=b.tip?20:70;b.kick=0;if(!allies(b,G.b[G.turn])&&G.st)G.st.win=1;b.ax=V3(ny,0,-nx).normalize();if(!b.ax.lengthSq())b.ax.set(1,0,0);b.tw=pit?3.2:7;snd.fall();snd.scatter(.05);spill(b,-nx*380,-ny*380,56);shake=Math.max(shake,12);if(teams())hud()}};
/*【學生證】整場打完記一次勝敗 */
function record(win){seasonCheck();/*【段位】跨月先結算*/if(net())recordMatchResult(win).then(tierTell);/*【班級】只算線上對戰*/if(win){SAVE.wins++;SAVE.seasonWins++;SAVE.winStreak++;SAVE.bestStreak=Math.max(SAVE.bestStreak,SAVE.winStreak)}else{SAVE.losses++;SAVE.winStreak=0}}
function endRound(){
 skillHud();
 const d=[wiped(0),wiped(1)];
 if(d[0]&&d[1]){G.phase='over';G.t=0;G.tie=1;G.next=swapStart;/*【換桌】*/turnText('平手','本回合重賽');banner(teams()?'兩隊全出局':'雙方出局','本回合重賽',1900);return}
 const w=d[0]?1:0,on=net(),win=w===NET.me,sp=teams()||on?'':' ',how=teams()?'兩盒都出局了':'的筆芯盒'+(G.b[1-w].dead==='fall'?(G.b[1-w].pit?'掉進桌縫了':'掉下桌了'):'散架了');G.score[w]++;G.first=1-w;const seal=G.st&&G.st.win&&w===teamOf(G.turn)&&rated();$('#banner').classList.toggle('up',!!seal);if(seal)winStamp();hud(); // 【線上】
 const end=G.score[w]>=2,solo=G.mode==='ai'||G.mode==='team',got=on?(win?PAY.round+(G.turn===w?PAY.ko:0):0)+(end?win?PAY.win:PAY.lose:0):solo?(w===0?PAY.round+(teamOf(G.turn)===0?PAY.ko:0):0)+(end?w===0?PAY.win:PAY.lose:0):PAY.duo+(end?PAY.duoWin:0);if(got)earn(got);if(end)record(on?win:!w);/*【學生證】本機雙人算 1P、2v2 算 P1 那隊*/const pm=end?allowance(on?!win:solo&&w):null;if(end)flushCloud();/*【學生證】馬上寫進雲端*/snd.cheer(end);G.phase='over';G.t=0; // 【線上】
 turnText(sideName(w)+sp+'拿下這回合',`比數 ${G.score[0]} : ${G.score[1]}`);banner(sideName(w)+sp+'勝！',sideName(1-w)+how,2100);if(got){const m=$('#banner small'),c=document.createElement('i');c.className='coin';if(m)m.append(c,'+'+got)}
 G.next=()=>{if(!end){G.tie=0;G.round++;swapStart();return} // 【換桌】
  clearDecals();G.phase='done';G.live=false;$('#over').dataset.w=w;$('#over h2').textContent=sideName(w)+'勝利！';$('#over p').textContent=`比數 ${G.score[0]} : ${G.score[1]}，`+(solo||on?((on?!win:w)?'筆芯撿一撿，再來一場。':'下課鐘響前，課桌霸主就是你。'):'輸的人負責撿筆芯。');{const c=document.createElement('i');c.className='coin';$('#over p').append(c,String(G.coins));const m=document.createElement('span');m.className='allow';m.textContent=`獲得零用錢：+$${pm.sum}`;const n=document.createElement('small');n.textContent=`${pm.lose?'落敗':'勝利'} $${pm.base}${pm.n?`、紅筆批改 ${pm.n} 次 $${pm.n*GACHA.mark}`:''}，現在有 $${SAVE.coins}`;m.append(n);$('#over p').append(m)}$('#over').hidden=false;if(on)OL.askShow();hero(w);$('#again').focus({preventScroll:true})}; // 【線上】
}

/* ───────── 電腦對手：遠距離瞄中心直線撞，貼近時可能用邊角旋轉掃擊 ───────── */
/* 繞過空洞與障礙物的實際路程（電腦走 ㄇ 字桌、桌縫地圖時要用） */
let RT=null;
function buildRoute(t,strict){
 const S=20,w=Math.ceil(TW/S),h=Math.ceil(TH/S),D=new Float32Array(w*h).fill(3000),ok=new Uint8Array(w*h),pt=newP(4);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const x=(i+.5)*S,y=(j+.5)*S;if(look(DALL,x,y)<(strict?36:26))continue;const e=strict?36:24;setWorld(pt,[[-e,-e],[e,-e],[e,e],[-e,e]],x,y,0);if(!STATICS.some(o=>Math.hypot(o.x-x,o.y-y)<o.r+54&&o.parts.some(p=>gap(p,pt)<0)))ok[j*w+i]=1}
 const s=clamp(t.y/S|0,0,h-1)*w+clamp(t.x/S|0,0,w-1);D[s]=0;ok[s]=1;
 for(let n=0;n<8;n++){let ch=0;const go=(k,m,c)=>{if(D[m]+c<D[k]-.01){D[k]=D[m]+c;ch=1}};
  for(let j=1;j<h;j++)for(let i=1;i<w-1;i++){const k=j*w+i;if(ok[k]){go(k,k-1,20);go(k,k-w,20);go(k,k-w-1,28);go(k,k-w+1,28)}}
  for(let j=h-2;j>=0;j--)for(let i=w-2;i>0;i--){const k=j*w+i;if(ok[k]){go(k,k+1,20);go(k,k+w,20);go(k,k+w+1,28);go(k,k+w-1,28)}}if(!ch)break}
 RT={D,w,h,S,x:t.x,y:t.y,strict};
}
function route(me,yo){const d=Math.hypot(yo.x-me.x,yo.y-me.y);if(!RT||Math.hypot(RT.x-yo.x,RT.y-yo.y)>90)return d;const i=clamp(me.x/RT.S|0,1,RT.w-2),j=clamp(me.y/RT.S|0,1,RT.h-2);let v=3000;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)v=Math.min(v,RT.D[(j+a)*RT.w+i+b]);return v>2900&&!RT.strict?d:Math.max(d,v)}
function openLine(me,yo){const a=Math.atan2(yo.y-me.y,yo.x-me.x),b=clone(me);for(let k=0;k<150;k++){b.x+=Math.cos(a)*9;b.y+=Math.sin(a)*9;sync(b);if(hit(b,yo))return true;if(!supported(b)||STATICS.some(o=>hitO(b,o)))return false}return false}
function trial(p,ang,pow){if(teams())return trial4(p,ang,pow); // 每回合雙方的第一手，電腦不會挑能直接把人撞下桌的打法
 const back=holdProps(),b=G.b.map(clone),me=b[1],yo=b[0],r={d:0,s:0};launch(me,p,ang,pow);
 const ev={box(J){const d=damageOf(J,me);r.d=Math.min(52,r.d+d);r.s+=d*.3},wall(){},out(o){o.dead='fall'},echo(o,J){r.d+=damageOf(J,me)*.8}};
 for(let i=0;i<1500;i++){step(b,1/250,ev);if(b.every(o=>o.dead||still(o)))break}
 const edge=o=>look(DALL,o.x,o.y);
 back();return (yo.dead?(G.shots<2?-60:115):0)-(me.dead?170:0)+r.d+(r.d>=yo.hp?90:0)-r.s-(r.s>=me.hp?120:0)+(yo.dead?0:clamp(110-edge(yo),0,110)*.12)-(me.dead?0:clamp(75-edge(me),0,75)*.22)+(me.dead||yo.dead?0:-route(me,yo)*.04+(G.dull>3?(openLine(me,yo)?16:0)+R()*Math.min(G.dull,16):0));
}
/* 2v2 的評分：對兩個敵人分別算，也會珍惜隊友；目標選定的那個敵人比重較高 */
function trial4(p,ang,pow){
 const back=holdProps(),b=G.b.filter(o=>!o.dead).map(clone),me=b.find(o=>o.who===G.turn),D=[0,0,0,0],m0=[me.x,me.y];let self=0;launch(me,p,ang,pow);
 const add=(o,d)=>{D[o.who]=Math.min(52,D[o.who]+d*o.hurtIn)};
 const ev={box(J,q,n,A,B){if(allies(A,B))return;const a=allies(A,me)?A:B,o=a===A?B:A,lk=lateK(),d=damageOf(J*lk,a)*Math.min(2,lk);add(o,d);if(a===me)self+=d*.3},wall(){},out(o){o.dead='fall'},echo(o,J){add(o,damageOf(J,me)*.8)}};
 for(let i=0;i<1500;i++){step(b,1/250,ev);if(b.every(o=>o.dead||still(o)))break}
 const edge=o=>look(DALL,o.x,o.y),T=b.find(o=>o.who===ai4),early=G.shots<G.b.length;back();
 let v=(me.dead?-170:-clamp(75-edge(me),0,75)*.22)-self-(self>=me.hp?120:0);
 for(const o of b){if(o===me)continue;if(allies(o,me)){v-=o.dead?150:clamp(95-edge(o),0,95)*.35;continue}
  const f=o===T?1:.8;v+=f*((o.dead?early?-60:115:clamp(110-edge(o),0,110)*.12)+D[o.who]+(!o.dead&&D[o.who]>=o.hp?90:0))}
 const lk=lateK()-1;if(lk>0)v+=Math.min(60,Math.hypot(me.x-m0[0],me.y-m0[1])*.12)*Math.min(1,lk)+R()*14*Math.min(1,lk); // 加時：不再原地小力磨蹭，逼自己換位置
 if(!me.dead&&T&&!T.dead)v+=-route(me,T)*.04*(1+lk)+(G.dull>5?(openLine(me,T)?16:0)+R()*Math.min(G.dull/2,16):0);
 return v}
/* 2v2 要打誰：離桌緣最近的、或血量最低的敵人優先；太遠或被擋住的稍微扣分 */
let ai4=0;
function pickFoe(me){let best=null,s=1e9;for(const o of G.b){if(o.dead||allies(o,me))continue;const v=Math.min(clamp(look(DALL,o.x,o.y),0,220)/220,o.hp/o.max)+away(o,me)/4000+(openLine(me,o)?0:.12);if(v<s){s=v;best=o}}return best}
function planner(){
 const me=G.b[G.turn],yo=teams()?pickFoe(me):nearestFoe(me);ai4=yo.who;buildRoute(yo);const dist=Math.hypot(yo.x-me.x,yo.y-me.y),base=Math.atan2(yo.y-me.y,yo.x-me.x),near=dist<340;
 const straight=()=>{const L=[];for(let i=-6;i<=6;i++)for(const w of[.45,.7,.88,1])L.push([{x:0,y:0},base+i*.055,aiPow(w)]);for(let i=0;i<24;i++)L.push([{x:0,y:0},base+(i<12?-1:1)*(.42+(i%12)*.23),aiPow(i%3?.95:.6)]);return L};
 const sweep=()=>{const L=[];for(const sx of[-.88,.88])for(const sy of[-.75,.75])for(let i=-3;i<=3;i++)for(const w of[.45,.75,1])L.push([{x:sx*me.hw-me.com,y:sy*me.hh},base+i*.36,aiPow(w)]);return L};
 /* 沿著路線往對手推進的打法：過橋、轉角都靠它 */
 const go=[];if(!openLine(me,yo))for(const d of[130,230,340]){let bv=1e9,ba=0;for(let i=0;i<32;i++){const t=i/32*TAU,x=me.x+Math.cos(t)*d,y=me.y+Math.sin(t)*d;if(look(DALL,x,y)<45)continue;const v=RT.D[clamp(y/RT.S|0,0,RT.h-1)*RT.w+clamp(x/RT.S|0,0,RT.w-1)];if(v<bv){bv=v;ba=t}}if(bv<3000)for(const o of[-.12,0,.12])for(const f of[.8,1.05])go.push([{x:0,y:0},ba+o,clamp(Math.sqrt(2*GRAV*me.mu*MAP.friction*WET*d)/me.vmax*f,.2,1)])}
 /* 2v2：也看看另一個敵人；隊友懸空時試著把他撞回來 */
 const others=(me,yo)=>{const L=[];for(const o of G.b)if(o!==me&&o!==yo&&!o.dead&&(!allies(o,me)||hang(o)>STYLE.hang)){const t=Math.atan2(o.y-me.y,o.x-me.x);for(let i=-4;i<=4;i++)for(const w of[.55,.95])L.push([{x:0,y:0},t+i*.06,aiPow(w)])}return L};
 const kind=near&&R()<.6?'sweep':'straight',some=f=>()=>f().filter(()=>R()<.45);
 return{kind,list:some(kind==='sweep'?sweep:straight)().concat(go,overIdeas(me,yo,base),teams()?others(me,yo):[]),alt:some(kind==='sweep'?straight:sweep),i:0,best:null,score:-1e9,t:0};
}
/* 電腦額外的手抖：角度 ±ang 度、力道 ±pow，疊加在原本的誤差上。調大＝更容易失手 */
const AI_ERR={ang:5,pow:.10};
function think(dt){
 const s=performance.now();
 while(ai.i<ai.list.length&&performance.now()-s<9){const c=ai.list[ai.i++],v=sureShot(c,ai.score);if(v>ai.score){ai.score=v;ai.best=c}}
 if(ai.i<ai.list.length)return;
 if(ai.score<6&&ai.alt){ai.list=ai.alt();ai.alt=null;ai.i=0;return}
 ai.t+=dt;
 if(!ai.fire){const g=()=>(R()+R()+R()-1.5)/1.5;const j=()=>R()*2-1,da=j()*AI_ERR.ang*Math.PI/180,dp=1+j()*AI_ERR.pow;ai.fire=[ai.best[0],ai.best[1]+g()*.15+da,ai.best[2]>1?clamp(ai.best[2]*(1+g()*.1)*dp,1.05,OVER.max):clamp(ai.best[2]*(1+g()*.16)*dp,.2,1)]}
 const[p,a,w]=ai.fire,k=clamp((ai.t-.35)/.75,0,1),e=1-Math.pow(1-k,3);
 if(ai.t>.25)aim={b:G.b[G.turn],p,ang:a,pow:w*e,ghost:true};
 if(ai.t>1.4){ai=null;shoot(G.b[G.turn],p,a,w)}
}

/* ───────── 拖曳操作：施力點固定在按下的局部座標 ───────── */
/* 拉動距離(px)換成力道：先到 100%，有一小段停在 100%，再往外拉才超過。
   盒子貼近畫面邊緣時整段自動縮短，仍拉得到最大力道 */
function pull(o,q){
 const s=toScreen(o.x,o.y),t=toScreen(q.x,q.y),dx=t.x-s.x,dy=t.y-s.y,d=Math.hypot(dx,dy);if(d<1)return 0;
 const ux=dx/d,uy=dy/d,room=Math.min(ux>0?(V.w-s.x)/ux:ux<0?-s.x/ux:1e9,uy>0?(V.h-s.y)/uy:uy<0?-s.y/uy:1e9)-10;
 const F=Math.min(Math.max(210*V.s,92),Math.max(room*.52,34)),N=F*.14,X=clamp(room-F-N,20,F*.8);
 return d<=F?clamp((d-9)/(F-9),0,1):1+clamp((d-F-N)/X,0,1)*(OVER.max-1)}
let ptr=null;
const pos=e=>{const r=cv.getBoundingClientRect();return fromScreen(e.clientX-r.left,e.clientY-r.top)};
const mine=()=>G.phase==='aim'&&!G.paused&&!isAI()&&!isFar(G.turn)?G.b[G.turn]:null; // 【線上】
function grabPoint(b,q,touch){const l=toLocal(b,q),m=touch?20/V.s:4,x=l.x+b.com;if(Math.abs(x)>b.hw+m||Math.abs(l.y)>b.hh+m)return null;return{x:clamp(x,-b.hw,b.hw)-b.com,y:clamp(l.y,-b.hh,b.hh)}}
cv.addEventListener('pointerdown',e=>{snd.init();const b=mine();if(!b||ptr!==null||e.button>0)return;const p=grabPoint(b,pos(e),e.pointerType!=='mouse');if(!p)return;
 e.preventDefault();ptr=e.pointerId;try{cv.setPointerCapture(ptr)}catch(_){}aim={b,p,ang:0,pow:0,q:pos(e)};cv.classList.add('grabbing')});
cv.addEventListener('pointermove',e=>{
 if(ptr===e.pointerId&&aim){const q=pos(e),o=toWorld(aim.b,aim.p),dx=o.x-q.x,dy=o.y-q.y;aim.q=q;const p0=aim.pow;aim.pow=pull(o,q);if(p0<1&&aim.pow>=1||p0<OVER.max&&aim.pow>=OVER.max)snd.tick(.5);else if(p0<=1&&aim.pow>1)snd.over(0);if(dx||dy)aim.ang=Math.atan2(dy,dx)}
 else if(e.pointerType==='mouse'){const b=mine();cv.classList.toggle('grab',!!(b&&grabPoint(b,pos(e),false)))}});
const drop=fire=>{const a=aim;ptr=null;cv.classList.remove('grabbing','grab');if(!a||a.ghost)return;aim=null;if(fire&&a.pow>.03&&mine()===a.b)shoot(a.b,a.p,a.ang,a.pow)};
cv.addEventListener('pointerup',e=>{if(e.pointerId===ptr)drop(true)});
cv.addEventListener('pointercancel',e=>{if(e.pointerId===ptr)drop(false)});
addEventListener('keydown',e=>{if(e.key==='Escape'&&ptr!==null)drop(false)});
/* 大地圖：瞄準時按住空白處拖曳＝平移鏡頭（滑行時單指拖曳仍然是弧線微調） */
const panOK=()=>MAP.big&&G.phase==='aim'&&!G.paused&&!KO.now&&!CH.now;
cv.addEventListener('pointerdown',e=>{if(e.button>0||ptr!==null||PAN.id!==null||VG.T.size>1||!panOK())return;e.preventDefault();PAN.id=e.pointerId;PAN.x=e.clientX;PAN.y=e.clientY;PAN.mv=0;try{cv.setPointerCapture(e.pointerId)}catch(_){}});
cv.addEventListener('pointermove',e=>{if(e.pointerId!==PAN.id)return;if(!panOK()){PAN.id=null;return}const r=cv.getBoundingClientRect(),a=fromScreen(PAN.x-r.left,PAN.y-r.top),b=fromScreen(e.clientX-r.left,e.clientY-r.top);PAN.mv+=Math.abs(e.clientX-PAN.x)+Math.abs(e.clientY-PAN.y);PAN.x=e.clientX;PAN.y=e.clientY;if(PAN.mv<5)return;
 camGo(camera.x+clamp(a.x-b.x,-400,400),camera.y+clamp(a.y-b.y,-400,400));camera.x=camera.targetX;camera.y=camera.targetY;camera.free=1;setView({});viewSync()});
for(const n of['pointerup','pointercancel'])cv.addEventListener(n,e=>{if(e.pointerId===PAN.id)PAN.id=null});

/* ───────── 迷你雷達（大地圖） ───────── */
const radar=$('#radar');let radarT=-9;
/* 世界座標 ↔ 雷達座標；直式畫面整張轉 90 度，方向和主畫面一致 */
const radarBox=()=>{const w=radar.clientWidth,h=radar.clientHeight,p=7,s=V.port?Math.min((w-p*2)/TH,(h-p*2)/TW):Math.min((w-p*2)/TW,(h-p*2)/TH);return{w,h,s}};
function radarDraw(){
 const on=!!MAP.big&&G.live&&!G.paused&&!KO.now&&!CH.now&&G.phase!=='done'&&G.phase!=='menu';if(radar.hidden===on)radar.hidden=!on;if(!on||Math.abs(clock-radarT)<.07)return;radarT=clock;
 const{w,h,s}=radarBox(),d=Math.min(devicePixelRatio||1,2);if(!w)return;if(radar.width!==Math.round(w*d)||radar.height!==Math.round(h*d)){radar.width=Math.round(w*d);radar.height=Math.round(h*d)}
 const c=radar.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);c.translate(w/2,h/2);if(V.port)c.rotate(-Math.PI/2);c.scale(s,s);c.translate(-TW/2,-TH/2);const u=1/s;
 c.fillStyle=MAP.id==='sciL'?'#59656fd8':'#d99a50d8';for(const q of MAP.slabs)c.fillRect(q[0],q[1],q[2]+1,q[3]+1);
 for(const z of ZONES){c.fillStyle=z.fx==='groove'?'#2a1002':z.fx==='slip'?'#7fe6ffa0':'#c0503aa0';const k=z.fx==='groove'?Math.max(z.hw,1.5*u):z.hw;c.fillRect(z.x-k,z.y-z.hh,k*2,z.hh*2)}
 if(MAP.pits)for(const q of MAP.pits){c.fillStyle='#0a0410';c.fillRect(...q.slice(0,4));c.lineWidth=2.4*u;c.strokeStyle='#ff2a4a';c.strokeRect(...q.slice(0,4));c.beginPath();c.moveTo(q[0],q[1]);c.lineTo(q[0]+q[2],q[1]+q[3]);c.moveTo(q[0]+q[2],q[1]);c.lineTo(q[0],q[1]+q[3]);c.lineWidth=1.4*u;c.stroke()}
 c.lineWidth=3*u;c.strokeStyle='#15091f';c.strokeRect(0,0,TW,TH);
 for(const o of STATICS){if(/^lip/.test(o.kind))continue;c.save();c.translate(o.x,o.y);c.rotate(o.a);const[a,b]=bounds(o.kind);if(o.brk){const k=1.25;c.fillStyle=o.kind==='workbook'?'#36d27c':'#fff3c4';c.fillRect(-a*k/2,-b*k/2,a*k,b*k);c.lineWidth=1.8*u;c.strokeStyle='#15091f';c.strokeRect(-a*k/2,-b*k/2,a*k,b*k)}else{c.fillStyle='#15091f70';c.fillRect(-a/2,-b/2,a,Math.max(b,2*u))}c.restore()}
 const P=[[0,.08],[1,.08],[1,1],[0,1]].map(([x,y])=>fromScreen(x*V.w,y*V.h));c.save();c.beginPath();c.rect(0,0,TW,TH);c.clip();c.beginPath();P.forEach((q,i)=>i?c.lineTo(q.x,q.y):c.moveTo(q.x,q.y));c.closePath();c.lineWidth=2*u;c.strokeStyle='#ffffffd0';c.stroke();c.restore();
 for(const b of G.b){if(b.dead)continue;const me=b.who===G.turn&&(G.phase==='aim'||G.phase==='move'),t=me?(calm?.6:.5+.5*Math.sin(clock*7)):0;if(me){c.beginPath();c.arc(b.x,b.y,(6+4*t)*u,0,TAU);c.fillStyle='#ffffff';c.globalAlpha=.35+.55*t;c.fill();c.globalAlpha=1}c.beginPath();c.arc(b.x,b.y,4.6*u,0,TAU);c.fillStyle=PCOL[b.who%2];c.fill();c.lineWidth=1.8*u;c.strokeStyle='#15091f';c.stroke()}}
const radarGo=e=>{if(!panOK()||ptr!==null)return;const r=radar.getBoundingClientRect(),{w,h,s}=radarBox(),x=(e.clientX-r.left-w/2-radar.clientLeft)/s,y=(e.clientY-r.top-h/2-radar.clientTop)/s;V.port?camGo(TW/2-y,TH/2+x):camGo(TW/2+x,TH/2+y);camera.free=1;setView({})};
radar.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();radar.setPointerCapture(e.pointerId);radarGo(e)});
radar.addEventListener('pointermove',e=>{if(e.buttons&1)radarGo(e)});

/* 微調的操作：按住左右拖曳（以按下的位置為中心）、A／D、← → */
cv.addEventListener('pointerdown',e=>{if(e.button>0||AT.ptr!==null||ptr!==null||isFar(G.turn)||!steerOK())return;e.preventDefault();AT.ptr=e.pointerId;AT.x=e.clientX;AT.drag=0;try{cv.setPointerCapture(e.pointerId)}catch(_){}}); // 【線上】
cv.addEventListener('pointermove',e=>{if(e.pointerId!==AT.ptr)return;const d=e.clientX-AT.x,k=Math.abs(d);AT.drag=k<5?0:Math.sign(d)*Math.min(1,k/55)});
for(const n of['pointerup','pointercancel'])cv.addEventListener(n,e=>{if(e.pointerId===AT.ptr){AT.ptr=null;AT.drag=0}});
const STEERK={KeyA:'L',ArrowLeft:'L',KeyD:'R',ArrowRight:'R'};
addEventListener('keydown',e=>{const k=STEERK[e.code];if(!k||e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA/.test(e.target.tagName))return;AT.keys.add(k);if(!G.paused&&G.phase==='move')e.preventDefault()});
addEventListener('keyup',e=>{const k=STEERK[e.code];if(k)AT.keys.delete(k)});addEventListener('blur',()=>{AT.keys.clear();AT.ptr=null;AT.drag=0});
cv.addEventListener('contextmenu',e=>e.preventDefault());

/* ───────── 瞄準提示 ───────── */
const quiet={box(){this.x=1},wall(){this.x=1},out(){this.x=1}};
function predict(a){ // 用同一套物理預跑，畫到第一次碰撞，或至少前 0.7 秒的行程（含弧線）
 const back=holdProps(),b=clone(a.b),rest=G.b.filter(o=>o!==a.b&&!o.dead).map(clone);quiet.x=0;const ev=a.b.far?{box(){quiet.x=1},wall(){},out(){quiet.x=1}}:quiet;launch(b,a.p,a.ang,a.pow);const w0=b.w,pts=[{x:b.x,y:b.y,a:b.a}];let L=0,px=b.x,py=b.y;
 const max=a.b.far&&a.pow<=1?4000:140+a.pow*220;for(let i=1;i<(a.b.far?2600:900)&&!quiet.x&&(L<max||i<280);i++){step([b,...rest],1/400,ev);L+=Math.hypot(b.x-px,b.y-py);px=b.x;py=b.y;if(i%8===0)pts.push({x:b.x,y:b.y,a:b.a});if(still(b))break}
 back();pts.push({x:b.x,y:b.y,a:b.a,hit:quiet.x});return{pts,w0};
}
let powImg;const powCol=p=>p>1?'#c93b34':p<.5?'#ffe066':p<.8?'#ffa62b':'#ff4d2e';
function drawAim(c,a){
 const b=a.b,o=toWorld(b,a.p),ov=overOf(a.pow),A0=a.ang+overJit(ov),dx=Math.cos(A0),dy=Math.sin(A0),u=1/Math.max(V.s,.5),col=powCol(a.pow);c.save();c.lineCap='round';c.lineJoin='round';
 if(a.pow>.03){
  if(ov)overFan(c,a,ov,u);const{pts,w0}=ov?{pts:[b],w0:0}:predict(a);
  /* 預測虛線與沿途姿態 */
  c.setLineDash([3*u,11*u]);c.lineWidth=5*u;c.strokeStyle='#4a200680';c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.stroke();c.lineWidth=3.4*u;c.strokeStyle='#fffdf0';c.stroke();c.setLineDash([]);
  const n=Math.min(5,pts.length-1);for(let i=1;i<=n;i++){const p=pts[Math.round(i*(pts.length-1)/n)];c.save();c.translate(p.x,p.y);c.rotate(p.a);shape(c,b,0);c.lineWidth=1.8*u;c.strokeStyle=`rgba(255,253,240,${i===n?.8:.3})`;c.stroke();c.restore()}
  /* 旋轉方向預告：越粗越亮越長 = 轉越快 */
  const k=clamp(Math.abs(w0)/32,0,1);
  if(Math.abs(w0)>1.2){
   const s=Math.sign(w0),r=b.r+15*u,span=.6+k*1.9,W=(3+k*10)*u;
   for(const base of[a.ang+Math.PI/2,a.ang-Math.PI/2]){
    const a0=base-s*span/2,a1=base+s*span/2,al=.35+.6*k;
    for(const[wd,cl]of[[W+4*u,`rgba(70,25,0,${al*.45})`],[W,`rgba(255,${Math.round(214-120*k)},${Math.round(90-60*k)},${al})`]]){
     c.strokeStyle=c.fillStyle=cl;c.lineWidth=wd;c.beginPath();c.arc(b.x,b.y,r,a0,a1,s<0);c.stroke();
     const hx=b.x+Math.cos(a1)*r,hy=b.y+Math.sin(a1)*r,t=a1+s*Math.PI/2,h=W*1.1+9*u;c.beginPath();c.moveTo(hx+Math.cos(t)*h*1.3,hy+Math.sin(t)*h*1.3);c.lineTo(hx+Math.cos(a1)*h,hy+Math.sin(a1)*h);c.lineTo(hx-Math.cos(a1)*h,hy-Math.sin(a1)*h);c.closePath();c.fill()}}
  }
  /* 往後拉的橡皮筋 */
  if(a.q){c.lineWidth=3*u;c.strokeStyle='#fffdf0a0';c.setLineDash([7*u,6*u]);c.beginPath();c.moveTo(o.x,o.y);c.lineTo(a.q.x,a.q.y);c.stroke();c.setLineDash([]);c.beginPath();c.arc(a.q.x,a.q.y,9*u,0,TAU);c.stroke()}
  /* 蓄力箭頭：從施力點射出 */
  const L=46*u+Math.min(a.pow,1)*150+ov*60,e={x:o.x+dx*L,y:o.y+dy*L},H=(13+a.pow*9)*u,w=(5+a.pow*7)*u;
  for(const[g,cl]of[[4*u,'#3d1802b0'],[0,col]]){c.strokeStyle=c.fillStyle=cl;c.lineWidth=w+g;c.beginPath();c.moveTo(o.x,o.y);c.lineTo(e.x-dx*H*.6,e.y-dy*H*.6);c.stroke();c.beginPath();const hh=H+g*.6;c.moveTo(e.x+dx*hh,e.y+dy*hh);c.lineTo(e.x-dx*hh*.5-dy*hh,e.y-dy*hh*.5+dx*hh);c.lineTo(e.x-dx*hh*.5+dy*hh,e.y-dy*hh*.5-dx*hh);c.closePath();c.fill()}
  a.w0=w0;
 }
 /* 重心記號與力臂 */
 c.lineWidth=1.6*u;c.strokeStyle='#fff';c.setLineDash([3*u,3*u]);c.beginPath();c.moveTo(b.x,b.y);c.lineTo(o.x,o.y);c.stroke();c.setLineDash([]);
 c.beginPath();c.arc(b.x,b.y,5*u,0,TAU);c.fillStyle='#2a221bc0';c.fill();c.stroke();
 /* 發光施力點 */
 const g=c.createRadialGradient(o.x,o.y,0,o.x,o.y,24*u);g.addColorStop(0,'rgba(255,250,200,1)');g.addColorStop(.3,'rgba(255,214,70,.8)');g.addColorStop(1,'rgba(255,170,30,0)');c.fillStyle=g;c.beginPath();c.arc(o.x,o.y,24*u,0,TAU);c.fill();
 c.beginPath();c.arc(o.x,o.y,6*u,0,TAU);c.fillStyle='#fff';c.fill();c.lineWidth=2.4*u;c.strokeStyle='#e0561a';c.stroke();c.restore();
}
function drawGauge(c,a){ // 螢幕座標：力道條 + 旋轉文字
 const p=toScreen(a.b.x,a.b.y),q=toScreen(a.b.x+Math.cos(a.ang),a.b.y+Math.sin(a.ang)),up=q.y-p.y<-.3*V.s,R0=a.b.r*V.s+46,W=138,H=44;
 let x=clamp(p.x-W/2,8,V.w-W-8),y=up?p.y+R0-10:p.y-R0-H+10;if(y<6&&p.y+R0-10<V.h-H-6)y=p.y+R0-10;else if(y>V.h-H-6&&p.y-R0-H+10>6)y=p.y-R0-H+10;if(y<6||y>V.h-H-6){x=clamp(p.x>V.w/2?p.x-R0-W+16:p.x+R0-16,8,V.w-W-8);y=clamp(p.y-H/2,6,V.h-H-6)} // 上下放不下就移到側邊，不擋箭頭
 const ov=overOf(a.pow),at=.56;if(ov&&!calm){x+=Math.sin(clock*71)*2.6*ov;y+=Math.cos(clock*59)*2.6*ov}
 c.drawImage(powImg||(powImg=PT.swatch('#f6ebcd',300,112,{seed:19,m:9,z:.55,v:24,shd:.25,w:4.500,drop:5})),x-7,y-6,W+16,H+14); // 【手繪】紙條底
 const w=a.w0||0,s=Math.abs(w)<1.2?'直線':(w>0?'順時針':'逆時針')+(Math.abs(w)>13?'甩尾':'微轉');
 c.font='18px "PLB Brush","PLB Kai",'+SANS;c.textBaseline='middle';c.fillStyle=ov?'#b8281e':'#2a180e';c.textAlign='left';c.fillText(Math.round(effPow(a.b,a.pow)*100)+'%',x+9,y+14);c.textAlign='right';c.fillText(ov?'失控！':a.pow>.03?s:'放開取消',x+W-9,y+14);
 c.fillStyle='#1d110b';c.fillRect(x+8,y+25,W-16,12);{const B=W-20,m=x+10+B*at;c.fillStyle='#5c1f17';c.fillRect(m,y+27,B*(1-at),8);if(a.pow>.03){c.fillStyle=a.pow>.8&&!ov?'#e9ae2c':'#3f9cbd';c.fillRect(x+10,y+27,B*at*Math.min(a.pow,1),8);if(ov){c.fillStyle='#d8402f';c.fillRect(m,y+27,B*(1-at)*ov,8)}}c.fillStyle='#f6ebcd';c.fillRect(m-1.5,y+24,3,14)}
}

/* ───────── 技能特效：殘影、氣流圈、護盾、粒子 ───────── */
let SF=null,auras=[],skTrails=[],ghosts=[];
const FXK={flow:9,spark:9,wind:10,mist:11};
const auraMat=()=>new THREE.ShaderMaterial({...fxBlend,side:THREE.DoubleSide,uniforms:{t:uTR,k:{value:0},a:{value:0},c:{value:new THREE.Color()},b:{value:brushT}},vertexShader:'varying vec2 u;varying vec3 p;void main(){u=uv;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform float t,a;uniform int k;uniform vec3 c;uniform sampler2D b;varying vec2 u;varying vec3 p;void main(){float al=0.;vec3 o=c;
 if(k==1){float n=texture2D(b,vec2(u.x*.6+t*.05,u.y*.4)).g,s=smoothstep(.44,.5,fract(u.x*14.+u.y*1.4-t*.7)),e=smoothstep(.12,.0,u.y)+smoothstep(.8,1.,u.y)*1.2;al=clamp(.34+s*.3+e*.7+(n-.5)*.5,0.,1.);o=mix(c*.75,vec3(1.35),e*.7+smoothstep(.93,1.,sin(u.x*12.-t*5.))*.8);}
 else if(k==2){vec2 q=u*2.-1.;float r=length(q),g=atan(q.y,q.x),n=texture2D(b,vec2(g*.32+t*1.5,r*.55)).g,m=texture2D(b,vec2(g*.32+t*2.3,r*1.1+.4)).b;al=smoothstep(.5,.62,n*.6+m*.4)*smoothstep(.34,.55,r)*smoothstep(1.,.78,r)+smoothstep(.05,.0,abs(r-.9))*.5*smoothstep(.45,.6,m);o=c*1.25;}
 else{vec2 q=u*2.-1.;float r=length(q),n=texture2D(b,vec2(atan(q.y,q.x)*.3+t*.2,r*.4)).g;al=(smoothstep(.09,.0,abs(r-.8-.05*sin(t*6.)))+smoothstep(.95,.35,r)*.4)*(.6+n*.6);o=c*1.3;}
 al*=a;if(al<.01)discard;gl_FragColor=vec4(o,al);
 #include <colorspace_fragment>
 }`});
/* 沿著盒子外框立起來的一圈牆 */
function wallGeo(w,h,r,H){const P=rrect(w,h,r).getPoints(5),n=P.length,v=[],u=[],ix=[];let L=0;for(let i=0;i<=n;i++){const p=P[i%n],q=P[(i+n-1)%n];if(i)L+=Math.hypot(p.x-q.x,p.y-q.y);v.push(p.x,0,p.y,p.x,H,p.y);u.push(L,0,L,1);if(i<n)ix.push(i*2,i*2+1,i*2+2,i*2+2,i*2+1,i*2+3)}for(let i=0;i<u.length;i+=2)u[i]/=L;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(u,2));g.setIndex(ix);return g}
/* 拖尾：有幾個盒子就準備幾條 */
function moreTrails(){while(trails.length<NB()){const t=new Trail();scene.add(t.group);trails.push(t)}while(skTrails.length<NB()){const t=new Trail(lowEnd?60:110);scene.add(t.group);skTrails.push(t)}}
function initSkillFx(){moreTrails();for(let i=0;i<9;i++){const m=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({...fxBlend,color:'#fff',fog:false}));m.visible=false;m.renderOrder=6;scene.add(m);ghosts.push({m,t:9,s:null})}}
/* 換盒時重做貼合外形的護盾與殘影形狀 */
function buildAuras(){for(const a of auras){scene.remove(a.g);a.g.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});a.shape.dispose()}
 auras=G.build.slice(0,NB()).map(b=>{const K=LEAD_BOX_TYPES[b.k],com=statsOf(b).com,g=new THREE.Group(),wall=new THREE.Mesh(wallGeo(K.w+26,K.h+26,15,hOf(b)+20),auraMat()),disc=new THREE.Mesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),auraMat());wall.position.x=-com;wall.renderOrder=23;disc.renderOrder=5;disc.position.y=5;g.add(wall,disc);wall.scale.setScalar(RULE.size);wall.position.x*=RULE.size;g.visible=false;scene.add(g);const shape=new THREE.ShapeGeometry(rrect(K.w+6,K.h+6,8),4);shape.rotateX(-Math.PI/2);shape.translate(-com,0,0);return{g,wall,disc,shape,a:0,last:null}})}
function skillFxStep(dt){
 G.b.forEach((b,i)=>{const s=b.sk&&(b.used||b.keep)?b.sk:null,run=s&&G.phase==='move'&&!G.cast&&G.turn===i&&b.dead!=='break',k=run?FXK[s.fx]||0:0,T=skTrails[i];if(k)T.col=s.col;
  T.step(dt,k?{x:b.x-TW/2,y:b.dead==='fall'?b.z:0,z:b.y-TH/2,vx:b.vx,vz:b.vy,hh:b.hh+4,hw:b.hw,a:b.a}:null,k||T.k);
  const A=auras[i];if(k&&A&&Math.hypot(b.vx,b.vy)>90&&(!A.last||Math.hypot(b.x-A.last[0],b.y-A.last[1])>(s.fx==='flow'?30:54))){A.last=[b.x,b.y];const h=ghosts.reduce((p,q)=>q.t>p.t?q:p);h.t=0;h.m.geometry=A.shape;h.m.scale.setScalar(RULE.size);h.m.material.color.set(s.col);h.m.position.set(b.x-TW/2,8,b.y-TH/2);h.m.rotation.y=-b.a}
  /*【零件】橡皮筋蓄能器：紅、綠、藍錯開的殘影 */
  const rgb=!k&&b.pt.rgb&&G.phase==='move'&&!G.cast&&G.turn===i&&b.dead!=='break';if(rgb&&A&&Math.hypot(b.vx,b.vy)>120&&(!A.last||Math.hypot(b.x-A.last[0],b.y-A.last[1])>26)){A.last=[b.x,b.y];A.c=((A.c||0)+1)%3;const v=Math.hypot(b.vx,b.vy),e=(A.c-1)*9,h=ghosts.reduce((p,q)=>q.t>p.t?q:p);h.t=0;h.m.geometry=A.shape;h.m.scale.setScalar(RULE.size);h.m.material.color.set(['#ff1f4a','#2aff7a','#2a7cff'][A.c]);h.m.position.set(b.x-TW/2-b.vy/v*e,8,b.y-TH/2+b.vx/v*e);h.m.rotation.y=-b.a}
  if(!k&&!rgb&&A)A.last=null});
 for(const h of ghosts)h.t+=dt;for(const o of STATICS)if(o.hop)o.hop=Math.max(0,o.hop-dt/.44)}
function skillFxDraw(){
 G.b.forEach((b,i)=>{const A=auras[i];if(!A)return;const on=b.sk&&!b.dead&&!KO.now;A.a+=((on?1:0)-A.a)*.18;A.g.visible=A.a>.02;if(!A.g.visible)return;const s=b.sk||A.s;A.s=s;A.g.position.set(b.x-TW/2,Math.max(0,b.z||0),b.y-TH/2);A.g.rotation.y=-b.a;const sh=s.fx==='shield',wd=s.fx==='wind',W=A.wall,D=A.disc,ghost=b.ghost?.55:1; // 【線上】
  W.visible=sh;D.visible=!sh||true;const r=b.r*(wd?1.85:sh?1.5:1.55);D.scale.set(r,1,r);D.rotation.y=wd?0:b.a;for(const[m,k,a]of[[W,1,.95],[D,wd?2:3,sh?.5:wd?.9:.85*ghost]]){m.material.uniforms.k.value=k;m.material.uniforms.a.value=a*A.a;m.material.uniforms.c.value.set(s.col)}});
 for(const h of ghosts){const k=1-h.t/.42;h.m.visible=k>0&&!KO.now;if(k>0)h.m.material.opacity=k*.72}
 skTrails.forEach(t=>t.draw(cam.quaternion));
 G.b.forEach((b,i)=>{if(b.ghost&&!b.dead)models[i][0].position.y+=calm?6:6+4*Math.sin(clock*7)})} // 穿透中的盒子微微浮起
/* 一次噴一堆粒子：fire=亮點，其餘是粉塵 */
function spray(x,y,n,cols,v,o={}){for(let i=0;i<n;i++){const a=R()*TAU,s=v*(.25+R()*.75);sparks.push({x:x+(o.w?(R()-.5)*o.w:0),y:y+(o.h?(R()-.5)*o.h:0),z:o.z||8,vx:Math.cos(a)*s,vy:Math.sin(a)*s,vz:rnd(80,o.up||320),t:0,l:rnd(.3,o.l||.8),r:rnd(o.r0||2,o.r1||5),fire:!!o.fire,c:pick(cols)})}}
const ringFx=(b,r)=>sparks.push({x:b.x,y:b.y,z:12,vx:0,vy:0,vz:0,t:0,l:.34,r,ring:1});
const SKFX={
 flow(b,s){spray(b.x,b.y,34,[s.col,'#ffffff'],420,{fire:1,up:260});ringFx(b,190)},
 spark(b,s){spray(b.x,b.y,44,[s.col,'#ffffff','#ffdf1f'],460,{fire:1,up:420});ringFx(b,170)},
 wind(b){spray(b.x,b.y,30,['#ffffff','#dff4ff'],420,{r0:6,r1:13,up:160});ringFx(b,230)},
 mist(b,s){spray(b.x,b.y,40,[s.col,'#ffffff'],300,{r0:8,r1:17,up:200,l:1})},
 shield(b,s){spray(b.x,b.y,40,[s.col,'#ffffff','#ffd98a'],380,{fire:1,up:460});ringFx(b,200)},
 crumb(b,s){spray(b.x,b.y,46,['#ffffff','#7fb4f0','#ffb3c6',s.col],260,{fire:1,r0:3,r1:6,up:520,l:1.1})},
 leads(b,s,yo){const[x,y]=toward(b,yo),a=Math.atan2(y,x),K=LEAD_BOX_TYPES[b.k].ld||'#22242b';for(let i=0;i<46;i++){const t=a+rnd(-.24,.24),v=rnd(700,1500);leads.push({x:b.x+x*b.hw,y:b.y+y*b.hw,z:14+R()*12,c:Array.isArray(K)?pick(K):K,vx:Math.cos(t)*v,vy:Math.sin(t)*v,vz:rnd(40,330),a:t,w:rnd(-7,7),p:rnd(-.3,.3),l:rnd(34,70)})}if(leads.length>320)leads.splice(0,leads.length-320);spray(b.x+x*60,b.y+y*60,26,['#ffffff','#ffd98a'],420,{fire:1});shake=Math.max(shake,9)},
 pull(b,s,yo){for(let i=0;i<46;i++){const k=R(),[x,y,d]=toward(yo,b);sparks.push({x:yo.x+x*d*k+rnd(-30,30),y:yo.y+y*d*k+rnd(-30,30),z:rnd(8,40),vx:x*rnd(500,1100),vy:y*rnd(500,1100),vz:rnd(0,200),t:0,l:rnd(.3,.7),r:rnd(2,5),fire:1,c:pick([s.col,'#fff6b0'])})}ringFx(yo,170)},
 slap(b){dropCrumbs(...(solid(TW/2,TH/2)?[TW/2,TH/2]:[b.x,b.y]),1100);for(const q of MAP.slabs){const n=Math.round((lowEnd?46:110)*q[2]*q[3]/(TW*TH));spray(q[0]+q[2]/2,q[1]+q[3]/2,n,['#fffaf0','#f1ead8','#e4dcc8'],190,{w:q[2]*.94,h:q[3]*.94,r0:11,r1:30,up:560,l:1.15});spray(q[0]+q[2]/2,q[1]+q[3]/2,Math.round(n*.8),['#ffffff','#2f6fd0','#ffb3c6','#d9d2c4'],150,{w:q[2]*.94,h:q[3]*.94,fire:1,r0:2.5,r1:5.5,up:760,l:1.2})}
  sparks.push({x:TW/2,y:TH/2,z:14,vx:0,vy:0,vz:0,t:0,l:.5,r:Math.min(TW,TH)*.95,ring:1});shake=Math.max(shake,44);for(const b of G.b)b.kick=3.2;for(const o of STATICS)o.wob=.25}};
function skillShow(b,s,own){SF={b,s,own,t0:clock,big:s.fx==='slap'};stop=.17;snd.skill(s.snd);if(own!==s)snd.skill(own.snd);SKFX[s.fx](b,s,nearestFoe(b));if(s.fx!=='slap')shake=Math.max(shake,6)}
/* 疊在畫面上的演出：定格閃光、集中線、技能名稱／「碰！」大字 */
function skillAfter(c){
 if(!SF||KO.now||CH.now||G.paused)return;const t=clock-SF.t0,{b,s,own}=SF,W=V.w,H=V.h,p=toScreen(b.x,b.y),D=SF.big?1.05:1;if(t>D){SF=null;return}
 if(!calm){if(t<.09){c.globalAlpha=.72*(1-t/.09);c.fillStyle=s.col;c.fillRect(0,0,W,H);c.globalAlpha=1}if(t<.26)koRays(c,SF.big?W/2:p.x,SF.big?H/2:p.y,.13,44,Math.floor(t*16)+5,.9)}
 const e=clamp(t/.12,0,1),x=clamp((t-D+.16)/.16,0,1),k=1-Math.pow(1-e,3),bt=Math.floor(t*12);
 if(SF.big){const z=t<.1?2.7-17*t:1;c.save();c.globalAlpha=1-x;tagText(c,'碰！',W/2,H*.5,Math.min(W*.34,H*.52),{a:-.09+(calm?0:bt%2?.02:-.02),k:z,j:bt%2?.02:-.02,dots:t>.1,drip:clamp((t-.12)*2.4,0,1)});c.restore();return}
 /* 名稱橫條：從出手方那一側甩進來 */
 const L=teamOf(b.who)===0,h=clamp(H*.12,52,86),y=clamp(p.y+(p.y>H*.55?-1:1)*(b.r*V.s+h*1.1),h*.9,H-h*.9),dx=(1-k)*(L?-W:W)+x*x*(L?W:-W),n=(own!==s?own.n+'：':'')+s.n;c.save();c.translate(dx,y);c.rotate(-.035);
 poly(c,[[-60,-h/2+7],[W+60,-h/2+7],[W+60,h/2+9],[-60,h/2+9]]);c.fillStyle=s.col;c.fill();poly(c,[[-60,-h/2],[W+60,-h/2],[W+60,h/2],[-60,h/2]]);c.fillStyle='#15091f';c.fill();
 let f=h*.8;c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.font=`${f}px "PLB Brush","PLB Kai",${SANS}`;const w=c.measureText(n).width;if(w>W*.86){f*=W*.86/w;c.font=`${f}px "PLB Brush","PLB Kai",${SANS}`}const cx=clamp(p.x,w/2+20,W-w/2-20);const X=w>W*.86?W/2:cx;c.fillStyle='#1d110b';c.fillText(n,X+4,h*.04+4);c.fillStyle=s.col==='#2f8cff'||s.col==='#3b6bff'||s.col==='#5a6478'?'#fff':s.col;c.fillText(n,X,h*.04);c.restore()}

/* ───────── SP 條與技能按鈕 ───────── */
/* 左右兩顆技能按鈕各代表誰：1v1 就是 P1、P2；2v2 是該隊正要出手（或下一個出手）的人。
   和電腦搭檔時左邊固定是你，出局後才換成看隊友 */
function skillSlot(t){
 if(!teams())return t;if(G.mode==='team'&&t===0&&G.b[0]&&!G.b[0].dead)return 0;
 let i=G.turn;for(let k=0;k<4;k++,i=(i+1)%4)if(teamOf(i)===t&&G.b[i]&&!G.b[i].dead)return i;return t}
function spBar(e,i){const v=G.sp[i],cost=skillOf(G.b[i]).cost;e.querySelector('.sp i').style.transform=`scaleX(${v/SP.max})`;e.querySelector('.sp u').style.left=cost+'%';e.querySelector('.sp').classList.toggle('ok',v>=cost)}
function skillHud(){
 if(teams())document.querySelectorAll('.tm .rw').forEach(e=>{const i=+e.dataset.i;if(G.b[i])spBar(e,i);e.classList.toggle('on',G.turn===i&&!!G.b[i]&&!G.b[i].dead&&(G.phase==='aim'||G.phase==='move'))});
 [0,1].forEach(t=>{const i=skillSlot(t),b=G.b[i],q=$('#sk'+(t+1));if(!b)return;const s=skillOf(b),v=G.sp[i],ok=v>=s.cost;if(!teams())spBar($('#p'+(t+1)),i);q.dataset.i=i;const no=teams()?String(SEAT[i]):'';const nb=q.querySelector('b');if(nb.dataset.no!==no)nb.dataset.no=no;
  const mine=G.phase==='aim'&&G.turn===i&&!isBot(i)&&!isFar(i),arm=b.sk&&b.sk.when==='shot'&&!b.used,st=b.used&&b.sk?'use':b.keep?'keep':arm?'arm':ok?(mine?'go':'ok'):'no'; // 【線上】
  if(q.dataset.st!==st)q.dataset.st=st;q.disabled=!(mine&&(st==='go'||arm&&!b.lotto));
  q.querySelector('b').textContent=b.lotto&&b.sk?b.sk.n:s.n;q.querySelector('.pw').style.transform=`scaleX(${clamp(v/s.cost,0,1)})`;
  q.querySelector('small').textContent=st==='use'?'發動中':st==='keep'?'護身中':arm?(b.lotto?'就緒，發射吧':'就緒，再按取消'):ok?(mine?(TAP.matches?'點一下發動':'空白鍵發動'):'就緒'):`SP ${Math.floor(v)}／${s.cost}`})}
const TAP=matchMedia('(hover:none) and (pointer:coarse)');
for(const q of[$('#sk1'),$('#sk2')])q.onclick=()=>{snd.init();const i=+q.dataset.i||0;if(!isBot(i)&&!isFar(i))useSkill(i);q.blur()}; // 【線上】
addEventListener('keydown',e=>{if(e.code!=='Space'||e.repeat||G.paused||/INPUT|TEXTAREA/.test(e.target.tagName))return;e.preventDefault();if(KO.now||CH.now||isAI()||isFar(G.turn))return;snd.init();useSkill(G.turn)}); // 【線上】

/* ───────── 自由視角：滑鼠中鍵、滾輪、手機雙指 ───────── */
const VG={m:null,x:0,y:0,last:0,T:new Map(),d:0,on:false,tap:0,mv:0};
const hintOff=()=>{const h=$('#vhint');if(h&&!h.hidden){h.hidden=true;G.hint=1;save()}};
const turnView=(dx,dy)=>{const k=2.9/Math.min(V.w,V.h);setView({y:VT.y-dx*k,p:VT.p+dy*k*.8});hintOff()};
/* 縮放時朝游標指的位置靠過去 */
const zoomView=(f,sx,sy)=>{const z0=VT.z,z=clamp(z0*f,.32,1.6);if(z===z0)return;if(MAP.big){setView({z});hintOff();return}const q=fromScreen(sx,sy),k=1-z/z0;setView({z,x:VT.x+(q.x-TW/2-pose.t.x)*k,k:VT.k+(q.y-TH/2-pose.t.z)*k});hintOff()};
const resetView=()=>{camera.free=0;VT.y=VW.y=((VT.y+Math.PI)%TAU+TAU)%TAU-Math.PI;setView(VIEW0);save()};
cv.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()});cv.addEventListener('auxclick',e=>e.preventDefault());
cv.addEventListener('pointerdown',e=>{
 if(e.pointerType==='touch'){VG.T.set(e.pointerId,[e.clientX,e.clientY]);if(VG.T.size===2){PAN.id=null;if(ptr!==null)drop(false);AT.ptr=null;AT.drag=0;VG.on=true;VG.d=0;VG.mv=0}return}
 if(e.button!==1||ptr!==null)return;e.preventDefault();const n=performance.now();if(n-VG.last<320&&VG.mv<6){VG.last=0;resetView();return}VG.last=n;VG.m=e.pointerId;VG.x=e.clientX;VG.y=e.clientY;VG.mv=0;try{cv.setPointerCapture(e.pointerId)}catch(_){}cv.classList.add('grabbing')});
cv.addEventListener('pointermove',e=>{
 if(VG.m===e.pointerId){const dx=e.clientX-VG.x,dy=e.clientY-VG.y;VG.x=e.clientX;VG.y=e.clientY;VG.mv+=Math.abs(dx)+Math.abs(dy);turnView(dx,dy);return}
 const o=VG.T.get(e.pointerId);if(!o)return;if(VG.on&&VG.T.size===2){const L=[...VG.T.values()],c=()=>[(L[0][0]+L[1][0])/2,(L[0][1]+L[1][1])/2,Math.hypot(L[0][0]-L[1][0],L[0][1]-L[1][1])],a=c();o[0]=e.clientX;o[1]=e.clientY;const b=c(),r=cv.getBoundingClientRect();turnView(b[0]-a[0],b[1]-a[1]);if(a[2]>30&&b[2]>30)zoomView(a[2]/b[2],b[0]-r.left,b[1]-r.top)}else{o[0]=e.clientX;o[1]=e.clientY}});
const viewUp=e=>{if(VG.m===e.pointerId){VG.m=null;cv.classList.remove('grabbing');save()}if(VG.T.delete(e.pointerId)&&!VG.T.size){if(VG.on)save();VG.on=false}};
cv.addEventListener('pointerup',viewUp);cv.addEventListener('pointercancel',viewUp);
cv.addEventListener('wheel',e=>{e.preventDefault();if(ptr!==null||G.paused||e.ctrlKey&&0)return;const r=cv.getBoundingClientRect(),d=e.deltaMode===1?e.deltaY*18:e.deltaY;zoomView(Math.exp(clamp(d,-160,160)*.0016),e.clientX-r.left,e.clientY-r.top);clearTimeout(VG.w);VG.w=setTimeout(save,400)},{passive:false});
$('#vreset').onclick=resetView;
function earn(n){G.coins=Math.min(99999,G.coins+n);save();snd.coin();return n}
function toast(t,ms=1900){const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove('show'),ms)}

/* ═════════【線上對戰】開始 ═════════
 * 規則：房主說了算，平常只傳「誰做了什麼」，兩邊各自用同一套物理演出來。
 *   房主擺好整張桌子 → START_MATCH（第 1 局）／NEXT_ROUND（之後每局，帶新的 mapId）
 *   輪到的人出手     → SKILL（技能）、LAUNCH（發射）、AFTERTOUCH（滑行中轉向）、TIMEOUT（超時）
 *   全部停下         → 房主送 SYNC_STATE，加入的人照著校正後才換手
 * k 是這場比賽的第幾個動作，n 是這一手的第幾個物理步；兩邊用 k 算出同樣的亂數，所以暴衝和拍桌也會一樣歪 */
const net=()=>G.mode==='net', isFar=i=>G.mode==='net'&&i!==NET.me; // isFar：這個座位是對方在操作
const OL={k:0,n:0,seed:0,first:0,want:0,sentAt:0,q:[],ev:[],sync:new Map(),round:null,fix:null,done:0,all:[],bak:null,ready:[0,0],again:[0,0],got:0,tip:'',
 num:(v,a,b,d=0)=>Number.isFinite(v)?clamp(v,a,b):d,
 /* 用「這場的種子＋第幾個動作」當亂數，f 執行完就換回來 */
 dice(f){const o=RNG,s=seeded((this.seed^Math.imul(this.k+1,2654435761))>>>0);s();s();RNG=s;try{return f()}finally{RNG=o}},

 /* ── 選角 ── */
 pack(i){const b=G.build[i];return{type:'SELECT_BOX',boxId:LEAD_BOX_TYPES[b.k].id,stickers:b.st,parts:b.p,colors:[b.body,b.cap],name:b.name,fx:G.fx[i],avatarId:cardOf(i).av,nickname:cardOf(i).nick,record:cardOf(i).rec,cls:cardOf(i).cls||null}},
 unpack(m){const c=Array.isArray(m.colors)?m.colors:[];return fix({k:Math.max(0,boxIndex(m.boxId)),st:m.stickers,p:m.parts,body:c[0],cap:c[1],name:m.name})}, // 對方傳來的東西一律再檢查一次
 card:[null,null], // 【頭像】兩邊的頭像和暱稱
 put(i,m){if(i!==NET.me)this.card[i]={av:avatarOf(m.avatarId).id,nick:cleanNick(m.nickname)||'對手',rec:[0,1,2,3].map(j=>this.num(Array.isArray(m.record)?Math.floor(m.record[j]):0,0,999999))/*【學生證】勝、敗、連勝、最高*/,cls:m.cls&&cleanClass(m.cls.n)&&CLASS_TIERS.some(t=>t.id===m.cls.t)?{n:cleanClass(m.cls.n),t:m.cls.t,c:classCode(m.cls.c)}:null/*【班級】*/};G.build[i]=this.unpack(m);G.fx[i]=FXS.some(f=>f.id===m.fx)?m.fx:'none'},
 enter(){
  this.bak={mode:G.mode,build:G.build.map(clone2),map:G.map,rules:G.rules,fx:G.fx.slice()};const me=NET.me,b=clone2(G.build[0]),fx=G.fx[0];
  G.mode='net';G.live=false;G.build[me]=b;G.fx[me]=fx;G.build[1-me]=blank(boxIndex(FREE_BOXES[1-me]));G.fx[1-me]='none';this.card=[null,null];this.ready=[0,0];this.again=[0,0];this.got=0;this.q=[];this.ev=[];this.sync.clear();this.round=null;
  UI.who=me;UI.pane='pick';UI.fxv=null;legal1(me);netWin('');document.body.classList.add('online');document.body.classList.toggle('guest',!NET.host);$('#rules').disabled=!NET.host;$('#restart').lastChild.data='離開對戰';openMenu();NET.send(this.pack(me));this.lobby();snd.coin()},
 /* 離開線上模式，把原本的本機設定放回來 */
 exit(){
  const o=this.bak;if(!o)return;this.keep();this.bak=null;Object.assign(G,{mode:o.mode,build:o.build,map:o.map,rules:o.rules,fx:o.fx,live:false});this.q=[];this.ev=[];this.round=null;this.fix=null;UI.who=0;UI.fxv=null;
  document.body.classList.remove('online','guest');$('#rules').disabled=false;$('#rules').checked=G.rules;$('#restart').lastChild.data='重新開始';$('#again').disabled=false;$('#again').textContent='再戰一場';$('#tomenu').textContent='換盒改造';$('#late').hidden=true;netTip('');clearMarks();boardOff();KO.now=CH.now=null;document.body.classList.remove('cine');openMenu()},
 /* 線上時改的盒子也要記住，下次本機玩還在 */
 keep(){const o=this.bak;if(!o)return;o.build[0]=clone2(G.build[NET.me]);o.fx[0]=G.fx[NET.me];if(NET.host){o.map=G.map;o.rules=G.rules}},
 changed(){if(this.ready[NET.me])this.setReady(0);const s=this.pack(NET.me);NET.send(s);this.lobby()},
 setReady(v){this.ready[NET.me]=v;NET.send({type:'READY',on:v});this.lobby();this.tryStart()},
 lobby(){
  const me=NET.me,mi=this.ready[me],yo=this.ready[1-me];$('#lobby b').textContent=NET.show();$('#lobby span').textContent=`你是 ${me?'紅方 P2':'藍方 P1'}`;
  $('#lobby em').textContent=mi&&!yo?'等對手準備…':yo?(mi?'開打！':'對手準備好了，就等你'):'對手正在選盒子';$('#start').textContent=mi?'取消':'準備'},
 tryStart(){if(!NET.host||!this.ready[0]||!this.ready[1]||!this.got||G.live)return;this.go()},
 go(){this.ready=[0,0];this.again=[0,0];this.seed=crypto.getRandomValues(new Uint32Array(1))[0];this.k=0;this.first=R()<.5?0:1;this.q=[];this.ev=[];this.sync.clear();$('#menu').hidden=true;newMatch()},

 /* ── 桌子：房主擺好後整張傳過去 ── */
 sendDesk(fresh){
  NET.send({type:fresh?'START_MATCH':FEAT.swap?'NEXT_ROUND':'START_ROUND',mapId:MAP.id,firstTurn:G.first,seed:this.seed,k:this.k,rule:RULE.id,ruled:G.ruled,gdir:G.gdir||1,side:G.side,rain:RAIN?1:0,round:G.round,score:G.score,start:START.map(q=>[q.x,q.y,q.a]),
   obstacles:STATICS.map(o=>[o.kind,o.x,o.y,o.a,o.fixed?1:0]),zones:ZONES,boxes:fresh?[this.pack(0),this.pack(1)]:undefined})},
 readDesk(m){
  if(mapIndex(m.mapId)<0||!Array.isArray(m.start)||m.start.length!==2||!Array.isArray(m.obstacles)||m.obstacles.length>90||!Array.isArray(m.zones)||m.zones.length>40)return null;
  if(!CLASS_RULES.some(r=>r.id===m.rule)||!m.start.every(q=>Array.isArray(q)&&q.every(Number.isFinite))||!m.obstacles.every(o=>Array.isArray(o)&&Object.hasOwn(OB,o[0])&&o.slice(1).every(Number.isFinite)))return null;return m},
 loadDesk(){
  const m=this.round;useMap(mapIndex(m.mapId));RAIN=!!m.rain;WET=(RAIN?.7:1)*RULE.fric;STATICS=m.obstacles.map(o=>{const s=place(o[0],o[1],o[2],o[3]);if(o[4])s.fixed=1;return s});ZONES=m.zones;START=m.start.map(([x,y,a])=>({x,y,a}));G.fallback=false},
 begin(m){ // 加入的人：房主說開始
  if(!Array.isArray(m.boxes)||m.boxes.length!==2)return;this.ready=[0,0];this.again=[0,0];this.seed=m.seed>>>0;this.k=0;this.first=m.firstTurn?1:0;this.q=[];this.ev=[];this.sync.clear();this.round=m;[0,1].forEach(i=>this.put(i,m.boxes[i]));
  G.map=mapIndex(m.mapId);$('#menu').hidden=true;newMatch()},

 /* ── 每一手 ── */
 bump(){this.k++;this.n=0;this.want=0;this.ev=this.ev.filter(e=>e.k>=this.k)}, // 【巨手】【鴿子】事件也算一個動作，兩邊各自演、演完對答案
 act(type,o){this.bump();if(!isFar(G.turn))NET.send({type,k:this.k,...o})},
 /* 對方的回合：照順序執行收到的動作 */
 pump(){
  const m=this.q[0];if(!m)return;const b=G.b[G.turn],age=(performance.now()-m.at)/1000;if(m.k<=this.k){this.q.shift();return}
  if(m.type==='SKILL'){this.q.shift();this.k=m.k-1;useSkill(G.turn,1);return}
  if(m.type==='TIMEOUT'){this.q.shift();this.k=m.k-1;timeUp();return}
  /* 先演 0.35 秒的蓄力，也順便吸收網路忽快忽慢 */
  const o=Array.isArray(m.pivotOffset)?m.pivotOffset:[0,0],p={x:this.num(o[0],-b.hw-b.com,b.hw-b.com),y:this.num(o[1],-b.hh,b.hh)},a=this.num(m.angle,-99,99),w=this.num(m.power,.03,OVER.max,.03),u=clamp(age/.35,0,1);
  if(u<1){aim={b,p,ang:a,pow:w*(1-(1-u)**3),ghost:true};return}
  this.q.shift();this.k=m.k-1;if(!m.isSpecial&&b.sk&&b.sk.when==='shot'&&!b.lotto)clearSkill(b);shoot(b,p,a,w)},
 /* 自己的微調：方向有變才送，兩邊都從同一個物理步開始轉 */
 sample(){
  if(isFar(G.turn))return;const key=(AT.keys.has('R')?1:0)-(AT.keys.has('L')?1:0);let w=steerOK()&&!(cliff.t>0)?Math.round((key||AT.drag)*8)/8:0;if(w===this.want)return;
  const now=performance.now();if(w&&this.want&&Math.sign(w)===Math.sign(this.want)&&now-this.sentAt<60)return;this.sentAt=now;this.want=w;if(AT.fuel>0)NET.send({type:'AFTERTOUCH',k:this.k,n:this.n,dir:w})},
 /* 線上時每個物理步都做：轉向、收尾、覺醒，不受兩邊畫面張數不同影響 */
 step(){
  while(this.ev.length&&this.ev[0].k===this.k&&this.ev[0].n<=this.n)this.want=this.ev.shift().dir;
  steerStep(STEP);if(G.st&&!G.st.hit)G.st.w=G.b[G.turn].w;if(this.n%10===0&&this.n*STEP>7)slowDown(this.n*STEP);
  for(const b of G.b)if(!!b.awk!==(!b.dead&&b.hp>0&&b.hp<b.max*AWAKE.hp)){awakeFx(0);break}this.n++},

 /* ── 校正 ── */
 KEYS:['x','y','a','hp','air','tip','lost','used','keep','lotto','wild','mv','hitN','rust','awk','awkOnce','eT','safe','hung','m','I','im','ii',...Object.keys(MOD0)],
 sendState(){
  NET.send({type:'SYNC_STATE',k:this.k,turn:G.turn,sp:G.sp,dull:G.dull,shots:G.shots,hand:G.hand,win:G.st?G.st.win:0,event:[EV.left,PG.mode==='on'?1:0,PG.cd],table:[TURN.a,TURN.t,TURN.w],
   boxes:G.b.map(b=>({...Object.fromEntries(this.KEYS.map(k=>[k,b[k]===undefined?0:b[k]])),dead:b.dead,pit:b.pit?1:0,sk:b.sk?Object.keys(SKILLS).find(k=>SKILLS[k]===b.sk):''})),
   obstacles:STATICS.map(o=>[this.all.indexOf(o),o.x,o.y,o.a,o.hp===undefined?0:o.hp])})},
 /* 全部停下時呼叫；回傳 true 才可以換手 */
 agree(){
  if(NET.host){this.sendState();return true}
  const m=this.sync.get(this.k);if(!m)return false;
  if(!this.done){this.done=1;if(this.apply(m))return false} // 房主那邊有人出局、我這邊沒有：先把出局演完
  if(this.fix){const u=clamp((clock-this.fix.t)/.22,0,1),k=u*u*(3-2*u);for(const[b,x,y,a,X,Y,A]of this.fix.L){b.x=x+(X-x)*k;b.y=y+(Y-y)*k;b.a=a+(A-a)*k;if(u>=1){b.x=X;b.y=Y;b.a=A}sync(b)}if(u<1)return false;this.fix=null}
  this.done=0;this.sync.delete(this.k);return true},
 apply(m){
  let late=0;const L=[];if(!Array.isArray(m.boxes)||m.boxes.length!==2||!Array.isArray(m.obstacles))return 0;
  STATICS=[];for(const o of m.obstacles){const s=Array.isArray(o)&&this.all[o[0]];if(!s||!o.every(Number.isFinite))continue;s.x=o[1];s.y=o[2];s.a=o[3];s.vx=s.vy=s.w=0;s.gone=0;if(s.brk)s.hp=o[4];OB[s.kind].p.forEach((p,i)=>setWorld(s.parts[i],p,s.x,s.y,s.a));if(s.g)s.g.visible=true;STATICS.push(s)}
  for(const s of this.all)if(!STATICS.includes(s)){s.gone=1;if(s.g)s.g.visible=false}RT=null;
  if(Array.isArray(m.table)&&m.table.every(Number.isFinite))[TURN.a,TURN.t,TURN.w]=m.table;
  G.b.forEach((b,i)=>{const s=m.boxes[i]||{},x=b.x,y=b.y,a=b.a,d=['fall','break'].includes(s.dead)?s.dead:null;for(const k of this.KEYS)if(Number.isFinite(s[k]))b[k]=s[k];damageCheck(b);/*【戰損】*/b.sk=typeof s.sk==='string'&&Object.hasOwn(SKILLS,s.sk)?SKILLS[s.sk]:null;b.vx=b.vy=b.w=0;
   if(b.dead&&!d){b.dead=null;b.deadT=0;b.z=0;lids=lids.filter(l=>l.who!==i)}
   else if(d&&!b.dead){late=1;sync(b);if(d==='fall')live.out(b);else{b.dead='break';b.deadT=0;spill(b,0,0);snd.scatter();closeUp(b)}}
   else if(d&&d!==b.dead){b.dead=d;b.deadT=2;if(d==='fall'){b.z=-900;b.q=b.q||new THREE.Quaternion()}}
   b.pit=!!s.pit;sync(b);if(!d&&Math.hypot(b.x-x,b.y-y)>1.5)L.push([b,x,y,a,b.x,b.y,b.a])});
  if(L.length){this.fix={t:clock,L};for(const[b,x,y,a]of L){b.x=x;b.y=y;b.a=a;sync(b)}}
  if(Array.isArray(m.sp)&&m.sp.length===2)G.sp=m.sp.map(v=>this.num(v,0,SP.max));for(const k of['dull','shots','hand'])G[k]=this.num(m[k],0,9999,G[k]);if(G.st)G.st.win=m.win?1:0;if(Array.isArray(m.event)){EV.left=this.num(m.event[0],0,9,3);PG.cd=this.num(m.event[2],0,9,1);if(PG.o){const on=m.event[1]===1;if(on!==(PG.mode==='on')){PG.mode=on?'on':'away';PG.fly=PG.land=null}PG.walk=null}}/*【巨手】【鴿子】*/this.drift=L.reduce((p,l)=>Math.max(p,Math.hypot(l[1]-l[4],l[2]-l[5])),0);hud();return late},

 /* ── 再戰 ── */
 ask(){const me=NET.me;if(this.again[me])return;this.again[me]=1;NET.send({type:'REMATCH'});this.askShow();if(NET.host&&this.again[1-me])this.go()},
 askShow(){const me=this.again[NET.me],yo=this.again[1-NET.me],e=$('#again');e.disabled=!!me;e.textContent=me?'等對手同意…':yo?'對手想再戰，來吧！':'再戰一局';$('#tomenu').textContent='返回主選單'},

 /* ── 收到訊息 ── */
 on(m){
  const far=1-NET.me;
  if(m.type==='SELECT_BOX'){if(G.live)return;this.put(far,m);this.got=1;pane();this.lobby();this.tryStart()}
  else if(m.type==='READY'){this.ready[far]=m.on?1:0;this.lobby();if(m.on)snd.tick(.5);this.tryStart()}
  else if(m.type==='START_MATCH'){if(!NET.host&&this.readDesk(m))this.begin(m)}
  else if(m.type==='NEXT_ROUND'||m.type==='START_ROUND'){if(!NET.host&&this.readDesk(m))this.round=m}
  else if(m.type==='LAUNCH'||m.type==='SKILL'||m.type==='TIMEOUT'){if(Number.isInteger(m.k)&&this.q.length<40){m.at=performance.now();this.q.push(m)}}
  else if(m.type==='AFTERTOUCH'){if(Number.isInteger(m.k)&&Number.isInteger(m.n)&&this.ev.length<600&&m.k>=this.k)this.ev.push({k:m.k,n:m.n,dir:this.num(m.dir,-1,1)})}
  else if(m.type==='SYNC_STATE'){if(!NET.host&&Number.isInteger(m.k)){this.sync.set(m.k,m);if(this.sync.size>9)this.sync.delete(this.sync.keys().next().value)}}
  else if(m.type==='EMOTE')emoteGot(far,m.id); // 【短語】
  else if(m.type==='REMATCH'){this.again[far]=1;this.askShow();if(NET.host&&this.again[NET.me])this.go()}},
 /* 畫面下方的小提示：對方切走了、還在等同步 */
 idle(dt){const w=G.phase==='hold'||G.phase==='event'&&EV.end&&!NET.host||G.phase==='move'&&!NET.host&&G.t>1&&G.b.every(b=>still(b)||b.dead);this.stuck=w?(this.stuck||0)+dt:0;netTip(NET.away?'對手暫時離開畫面，等他回來…':this.stuck>1.2?'等待對手同步…':'')}
};
const legal1=i=>{const b=G.build[i];if(!owned(b.k))G.build[i]=blank(boxIndex(FREE_BOXES[0]));else if(!stickOK(b.st))b.st=0;partLegal(G.build[i])};
const netTip=t=>{if(OL.tip===t)return;OL.tip=t;const e=$('#nettip');e.textContent=t;e.hidden=!t};
/* 連線視窗：home 首頁、wait 等人、busy 連線中、fail 沒連成、lost 斷線、quit 確認離開 */
function netWin(v,t){const e=$('#net');e.hidden=!v;if(!v)return;e.dataset.now=v;e.querySelectorAll('[data-v]').forEach(d=>d.hidden=d.dataset.v!==v);if(t!==undefined)e.querySelector(`[data-v="${v}"] .say`).textContent=t;const f=e.querySelector(`[data-v="${v}"] :is(button,input)`);if(f&&!coarse)f.focus({preventScroll:true})}
NET.on=(ev,x)=>{
 if(ev==='wait'){$('#ncode').textContent=x;$('#ncode').classList.remove('long');$('#net').classList.toggle('inv',NET.canInvite());netWin('wait')}
 else if(ev==='hold')netWin('busy',`已找到邀請，等房主回到遊戲…（${NET.show()}）`);
 else if(ev==='join')OL.enter();
 else if(ev==='msg'){if(net())OL.on(x)}
 else if(ev==='fail')netWin('fail',x);
 else if(ev==='lost'){if(!net())return;drop(false);G.paused=true;netTip('');netWin('lost');snd.timeoutBuzzer()}};
$('#online').onclick=()=>{snd.init();snd.tick(.3);netWin('home')};
$('#net').addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const a=t.dataset.n;snd.init();snd.tick(.3);
 if(a==='open'){NET.open();netWin('busy','正在建立房間…')}
 else if(a==='copy'||a==='link'){const L=a==='link',s=L?NET.invite():NET.show(),w=L?'複製邀請連結':'複製房號',c=$('#ncode'),ok=()=>{t.textContent='已複製！';setTimeout(()=>t.textContent=w,1600)},no=()=>{if(L)c.textContent=s;c.classList.toggle('long',L);const g=getSelection(),r=document.createRange();r.selectNodeContents(c);g.removeAllRanges();g.addRange(r);t.textContent='請長按上面複製';setTimeout(()=>t.textContent=w,2600)};try{navigator.clipboard.writeText(s).then(ok,no)}catch(_){no()}}
 else if(a==='close'){NET.leave();netWin('')}
 else if(a==='back'){NET.leave();netWin('home')}
 else if(a==='stay')netWin('');
 else if(a==='leave'){NET.leave();netWin('');OL.exit()}});
$('#njoin').addEventListener('submit',e=>{e.preventDefault();snd.init();NET.join($('#nin').value);if(NET.state==='joining')netWin('busy','正在加入 '+NET.show()+'…')});
$('#lobby button').onclick=()=>netWin('quit');
addEventListener('keydown',e=>{const v=$('#net');if(e.key!=='Escape'||v.hidden)return;if(v.dataset.now==='quit')netWin('');else if(v.dataset.now!=='lost'){NET.leave();netWin('')}});
/* 從邀請連結進來：自動加入那個房間。先把網址上的房號拿掉，重新整理才不會又跑去加入 */
function fromInvite(){
 const m=/^#PEN-?([0-9A-Z]{4})$/i.exec(location.hash);if(!CLOUD.local&&!CLOUD.user)return;/*【雲端】先登入，登入後會再叫一次*/if(!m||!NET.canInvite()||net()&&G.live)return;try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
 if(net())return;$('#nin').value=m[1].toUpperCase();NET.join(m[1],1);if(NET.state==='joining')netWin('busy',`正在加入 ${NET.show()}…`)}
addEventListener('hashchange',fromInvite);
/* ═════════【短語】開始：場邊嘴砲 ═════════ */
$('#emol').innerHTML=Object.entries(EMOTES).map(([k,t])=>`<button data-e="${k}">${t}</button>`).join('');
const EMO={got:0,t:[0,0]};
const emoteMenu=on=>{$('#emol').hidden=!on;$('#emob').setAttribute('aria-expanded',on)};
/* i：0 藍方（左邊血條）、1 紅方（右邊血條）；停 2.2 秒再淡出 */
function emoteShow(i,id){
 const e=$('#say'+i);clearTimeout(EMO.t[i]);e.hidden=true;e.textContent=EMOTES[id];void e.offsetWidth;e.hidden=false;snd.stamp();EMO.t[i]=setTimeout(()=>e.hidden=true,2500)}
/* 對方傳來的：不認得的不理；太密也不理，避免被改過的程式洗版 */
function emoteGot(i,id){const n=Date.now();if(typeof id!=='string'||!Object.hasOwn(EMOTES,id)||!G.live||n-EMO.got<NET_CFG.emote*.6)return;EMO.got=n;emoteShow(i,id)}
$('#emob').onclick=()=>{snd.init();snd.tick(.3);emoteMenu($('#emol').hidden);$('#emob').blur()};
$('#emol').addEventListener('click',e=>{const id=e.target.dataset.e;if(!id)return;snd.init();e.target.blur();emoteMenu(false);if(!net()||!NET.emote(id))return;emoteShow(NET.me,id);
 const b=$('#emob');b.disabled=true;setTimeout(()=>b.disabled=false,NET_CFG.emote)});
cv.addEventListener('pointerdown',()=>emoteMenu(false));
/* ═════════【短語】結束 ═════════ */
/* ═════════【線上對戰】結束 ═════════ */
