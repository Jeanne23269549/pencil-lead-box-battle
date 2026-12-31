/* events.js ─ 換手時的事件：巨手與大肥鴿 */
'use strict';
/* ═════════【巨手】【鴿子】開始：換手時的事件 ═════════
 * 換手時先問 eventStart()：有事件就進入 phase 'event'，演完、大家都停好，才輪到下一位。
 * 全部用固定的物理步數（n）計時；連線時亂數由 OL.dice 產生，演完再和房主對一次答案。 */
const EV={k:null,n:0,left:3,plan:null,end:0};
/* 事件中的碰撞：有聲音和特效，但不扣血、不算連擊 */
const evLive={...live,out(b){keepOn(b)},shock(){},box(J,p){if(J>30){const k=clamp(J/1000,0,.5);snd.clack(k,false);burstAt(p,k)}},
 wall(b,o,J,p){if(o.kind==='pigeon'){if(J>20&&clock-(PG.say||-9)>.5){PG.say=clock;snd.pigeonCoo(0);pops.push({x:o.x,y:o.y,t:0,n:0,w:-1,s:'咕！',c:'#ffffff',f:'"PLB Brush","PLB Kai"',k:.62});spray(p.x,p.y,5,['#ffffff','#d8dde6'],120,{up:160})}}else if(J>40)live.wall(b,o,J*.6,p)}};
const alive=()=>G.b.filter(b=>!b.dead);
/* 每次換到下一個人 */
function passTurn(){G.turn=nextUp(G.turn);if(!eventStart())beginTurn()}
function eventReset(){
 EV.k=null;EV.end=0;const roll=()=>HAND.gap[0]+(R()*(HAND.gap[1]-HAND.gap[0]+1)|0);EV.left=FEAT.hand?net()?OL.dice(roll):roll():9;
 Object.assign(PG,{o:null,mode:'away',cd:PIGEON.land,walk:null,fly:null,land:null,m:null});
 if(FEAT.pigeon&&MAP.out){const o=PG.o=place('pigeon',-900,-900,0);o.fixed=1;PG.m=pigeonModel();stage.add(PG.m);if(net())OL.all.push(o)}}
function eventStart(){
 if(!FEAT.hand&&!FEAT.pigeon)return false;
 const ask=()=>{
  if(MAP.out){if(!FEAT.pigeon||!PG.o)return null;
   if(PG.mode==='away'){if(--PG.cd>0)return null;const s=pigeonSpot();if(s)return{k:'land',s};PG.cd=1;return null}
   const w=pigeonPath(false);return w?{k:'walk',w}:null}
  if(!FEAT.hand||--EV.left>0)return null;EV.left=HAND.gap[0]+(R()*(HAND.gap[1]-HAND.gap[0]+1)|0);return R()<HAND.rate?handPlan():null};
 const P=net()?OL.dice(ask):ask();if(!P)return false;
 if(net())OL.bump();G.phase='event';G.t=0;G.st=null;G.cast=0;acc=0;aim=ai=null;Object.assign(EV,{k:P.k,n:0,plan:P,end:0});
 if(P.k==='land'){PG.land={...P.s,t:0};snd.pigeonCoo(1);turnText('肥鴿來了！','牠會在桌上走來走去')}
 else if(P.k==='walk'){PG.walk=P.w;turnText('肥鴿散步中','被牠頂到會滑開')}
 else{banner('巨手來了！',{flick:'彈指神功：小心桌邊',slap:'隨手拍桌：抓好！',sweep:'撥弄文具：有東西要過來了'}[P.k],HAND.warn*1000+250);$('#banner').classList.add('warn');turnText('巨手來了！','等牠鬧完再繼續');snd.whoosh()}
 skillHud();return true}
/* 巨手要做什麼：三選一，選不到合適的目標就改成拍桌 */
function handPlan(){
 const B=alive(),side=(x,y)=>{const d=[x,TW-x,y,TH-y],i=d.indexOf(Math.min(...d));return i},open=()=>{if(NB()>2)return true;buildRoute(G.b[1],true);const ok=route(G.b[0],G.b[1])<2900;RT=null;return ok},slap=()=>{const s=R()*4|0;return{k:'slap',side:s,x:[TW*.1,TW*.9,TW*rnd(.3,.7),TW*rnd(.3,.7)][s],y:[TH*rnd(.35,.65),TH*rnd(.35,.65),TH*.12,TH*.88][s]}},t=R()*3|0;
 if(t===0){ // 彈指神功：靠桌邊的掩體或筆芯盒
  const L=[...B,...STATICS.filter(o=>!o.fixed&&!OB[o.kind].roll)].sort((p,q)=>look(DALL,p.x,p.y)-look(DALL,q.x,q.y)),T=L[Math.min(R()*2|0,L.length-1)];if(!T)return slap();
  const a=Math.atan2(TH/2-T.y,TW/2-T.x)+rnd(-.9,.9),d=rnd(...HAND.flick),P={k:'flick',side:side(T.x,T.y),x:T.x,y:T.y,a,d,w:rnd(-9,9)};
  if(T.who!==undefined)return{...P,who:T.who};
  for(let k=0;k<14;k++){const l=d*(1-k*.06),t=place(T.kind,T.x+Math.cos(a+k*.2*(k%2?1:-1))*l,T.y+Math.sin(a+k*.2*(k%2?1:-1))*l,T.a+rnd(-1,1));if(!roomFor(t,T))continue;const o=[T.x,T.y,T.a,T.parts];T.x=t.x;T.y=t.y;T.a=t.a;T.parts=t.parts;const ok=open();[T.x,T.y,T.a,T.parts]=o;if(ok)return{...P,o:T,to:t}}
  return slap()}
 if(t===1)return slap();
 /* 撥弄文具：把橡皮擦或筆推向戰場中央；桌上沒有就從角落多推一塊橡皮擦進來 */
 const pen=STATICS.find(o=>OB[o.kind].roll),er=STATICS.filter(o=>/^eraser/.test(o.kind)&&!o.fixed);let T=pen&&(!er.length||R()<.5)?pen:er[R()*er.length|0],add=0;
 if(T===pen&&pen){const a=Math.atan2(TH/2-T.y,TW/2-T.x);if(Math.hypot(TH/2-T.y,TW/2-T.x)>120)return{k:'sweep',side:side(T.x,T.y),x:T.x,y:T.y,o:T,a,v:rnd(190,300)}}
 if(!T||T===pen){const x=R()<.5?70:TW-70,y=R()<.5?60:TH-60;T=place('eraserS',x,y,R()*TAU);add=1}
 for(let k=0;k<40;k++){const s=70+k*7,t=place(T.kind,TW/2+rnd(-s,s),TH/2+rnd(-s,s)*.7,T.a+rnd(-1.2,1.2));if(!roomFor(t,T))continue;STATICS.push(t);const ok=open();STATICS.pop();if(ok)return{k:'sweep',side:side(T.x,T.y),x:T.x,y:T.y,o:T,to:t,add}}
 return slap()}
/* 巨手真正碰到桌子的那一刻 */
function handHit(){
 const P=EV.plan,go=(b,a,d,w)=>{const v=slideV(b,d)/Math.sqrt(b.mass);b.vx+=Math.cos(a)*v;b.vy+=Math.sin(a)*v;b.w+=w;b.kick=1};
 if(P.k==='flick'){if(P.who!==undefined){const b=G.b[P.who];if(!b.dead)go(b,P.a,P.d,P.w)}else shiftTo(P.o,P.to);snd.clack(.9);snd.thud(.6);shake=Math.max(shake,12);spray(P.x,P.y,18,['#fffaf0','#ffdf1f'],320,{up:260});pops.push({x:P.x,y:P.y,t:0,n:0,w:-1,s:'彈！',c:'#ffdf1f',f:'"PLB Brush","PLB Kai"'})}
 else if(P.k==='slap'){const roll=()=>{jolt();return alive().map(b=>[b,R()*TAU,rnd(...HAND.slap),rnd(-5,5)])};for(const[b,a,d,w]of net()?OL.dice(roll):roll()){go(b,a,d,w);b.kick=2.4}
  snd.giantHandSlam();shake=Math.max(shake,40);ringFx({x:P.x,y:P.y},420);spray(P.x,P.y,46,['#fffaf0','#e4dcc8','#d9d2c4'],420,{r0:8,r1:20,up:520,l:1});pops.push({x:P.x,y:P.y,t:0,n:0,w:-1,s:'碰！',c:'#c93b34',f:'"PLB Brush","PLB Kai"',k:1.4});for(const o of STATICS)o.wob=.22}
 else{const o=P.o;if(P.add){STATICS.push(o);if(net())OL.all.push(o);o.g=obstacleModel(o);stage.add(o.g)}if(P.to)shiftTo(o,P.to,1);else{o.vx=Math.cos(P.a)*P.v;o.vy=Math.sin(P.a)*P.v}
  snd.burst(900,.7,.45,.5,0,'bandpass',.12);snd.thud(.5);shake=Math.max(shake,8);spray(P.x,P.y,16,['#fffaf0','#e4dcc8'],260,{up:180});pops.push({x:P.x,y:P.y,t:0,n:0,w:-1,s:'唰！',c:'#5fb3cc',f:'"PLB Brush","PLB Kai"'})}
 RT=null}
function eventTick(dt){
 const hand=EV.k!=='land'&&EV.k!=='walk',hit=Math.round(HAND.warn/STEP);
 if(!EV.end){acc=Math.min(acc+dt,.06);while(acc>=STEP&&!EV.end){acc-=STEP;EV.n++;
  if(hand&&EV.n===hit)handHit();
  if(EV.k==='land'&&EV.n===480){const s=EV.plan.s,o=PG.o;pigeonAt(s.x,s.y,s.a);o.gone=0;PG.mode='on';PG.land=null;STATICS=STATICS.concat(o);snd.thud(.25);spray(s.x,s.y,10,['#ffffff','#d8dde6'],150,{up:140})}
  pigeonStep(STEP,false);step(G.b,STEP,evLive);for(const b of G.b)if(b.vx||b.vy||b.w)keepOn(b);
  if(EV.n>2400){for(const b of G.b.concat(STATICS.filter(o=>o.im)))b.vx=b.vy=b.w=0;PG.walk=null}
  if(EV.n>(hand?hit+420:EV.k==='land'?620:60)&&!PG.walk&&!propsMoving()&&G.b.every(b=>b.dead||still(b)))EV.end=1}}
 if(!EV.end)return;if(net()&&!OL.agree())return;
 EV.k=EV.plan=null;EV.end=0;RT=null;$('#banner').classList.remove('warn');beginTurn()}

/* ── 鴿子：撞擊反應、受驚飛走 ── */
function pigeonHit(b,o,J,p){
 const s=G.st;if(s&&!G.cast&&b.who===G.turn&&s.pw>PIGEON.scare&&J>PIGEON.hit){
  PG.mode='away';PG.cd=PIGEON.cool+1;PG.walk=null;o.gone=1;STATICS=STATICS.filter(q=>q!==o);RT=null;PG.fly={x:o.x,y:o.y,a:o.a,t:0,d:Math.atan2(o.y-b.y,o.x-b.x)};
  snd.pigeonCoo(1);snd.pigeonCoo(0);shake=Math.max(shake,14);stop=Math.max(stop,.06);spray(o.x,o.y,lowEnd?30:64,['#ffffff','#f4f7ff','#dfe5ee'],420,{r0:5,r1:13,up:620,l:1.5});burstAt(p,.8);
  pops.push({x:o.x,y:o.y,t:-.35,n:0,w:-1,s:'咕哇!!',c:'#ffffff',f:'"PLB Brush","PLB Kai"',k:1.45,dy:50});return}
 if(clock-(PG.say||-9)>.35){PG.say=clock;snd.pigeonCoo(0);pops.push({x:o.x,y:o.y,t:0,n:0,w:-1,s:'咕？',c:'#dfe5ee',f:'"PLB Brush","PLB Kai"',k:.62})}}
/* 俯視看得清楚的肥鴿：身體、會點的頭、會拍的翅膀、會走的腳 */
function pigeonModel(){
 const G0=new THREE.Group(),part=(f,x,y,z)=>{const k=new Kit(),g=new THREE.Group();f(k);g.add(k.build(M_VC,INK2));g.position.set(x,y,z);G0.add(g);return g};
 const body=part(k=>{k.sp(27,'#98a2b3',-4,0,0,1.42,.98,1.12,18);k.sp(20,'#5fa08c',20,5,0,1.02,1.05,1.12,14);k.sp(14,'#8f6bb0',25,-3,0,.95,.9,1.15,12);k.at(-46,2,0,0,()=>k.rb(38,30,7,6,'#5c6676',0,-3,0,1.4),0,.12);k.at(-60,1,0,0,()=>k.box(7,7.6,30,'#2c323d',0,-3,0),0,.12)},0,34,0);
 const head=part(k=>{k.sp(13,'#717e94',0,0,0,1.08,1.02,1,14);k.bar([10,-1,0],[24,-5,0],3.4,'#3a3f4a',7,1.4);k.sp(3.6,'#ffffff',12,2.5,0,1.1,.7,1.2,8);for(const s of[-1,1]){k.sp(4.3,'#ff8a2a',5,3.5,s*10.4,1,1,.5,10);k.sp(2.1,'#15091f',5.6,3.5,s*12.2,1,1,.5,8)}},32,58,0);
 const wing=s=>part(k=>{k.sp(20,'#aeb7c6',-10,0,s*3,1.75,.3,.72,14);k.at(-14,5.4,s*4,0,()=>{k.box(9,2,25,'#2c323d',-2,0,0);k.box(8,2,22,'#2c323d',-19,0,0)});k.sp(9,'#dfe5ee',-38,-1,s*2,1.7,.3,.7,10)},2,42,s*24);
 const leg=s=>part(k=>{k.bar([0,0,0],[2,-20,0],2.6,'#e0604a',6);for(const a of[-.5,0,.5])k.bar([2,-20,0],[14*Math.cos(a),-21,14*Math.sin(a)],2,'#e0604a',5,1.2);k.bar([2,-20,0],[-6,-21,0],1.8,'#e0604a',5,1.2)},0,22,s*11);
 G0.userData={body,head,wl:wing(-1),wr:wing(1),ll:leg(-1),lr:leg(1)};G0.visible=false;return G0}
/* 每秒 12 格的頓挫動作：位置、點頭、腳步都卡在格子上 */
function pigeonDraw(dt){
 const m=PG.m;if(!m)return;const u=m.userData,q=Math.floor(clock*PIGEON.fps)/PIGEON.fps,o=PG.o;let y=0,flap=0,vis=true;
 if(PG.land){PG.land.t+=dt;const k=clamp(PG.land.t/.8,0,1),e=Math.floor(k*10)/10;m.position.set(PG.land.x-Math.cos(PG.land.a)*(1-e)*520,(1-e)**1.6*620,PG.land.y-Math.sin(PG.land.a)*(1-e)*520);m.rotation.y=-PG.land.a;flap=1}
 else if(PG.mode==='on'){if(PG.q!==q||!m.visible){PG.q=q;m.position.set(o.x,0,o.y);m.rotation.y=-o.a}}
 else if(PG.fly){const f=PG.fly;f.t+=dt;const e=Math.floor(f.t*PIGEON.fps)/PIGEON.fps;m.position.set(f.x+Math.cos(f.d)*e*560,e*e*620+e*140,f.y+Math.sin(f.d)*e*560);m.rotation.y=-f.d;flap=1;if(f.t<.5&&R()<.5)spray(f.x+Math.cos(f.d)*e*560,f.y+Math.sin(f.d)*e*560,1,['#ffffff'],80,{z:120,r0:5,r1:9,l:1.1});if(f.t>1.5)PG.fly=null}
 else vis=false;
 m.visible=vis;if(!vis)return;const w=!!PG.walk&&!(PG.walk.wait>0)&&!flap,g=Math.floor(q*PIGEON.fps),idle=!w&&!flap,pk=idle&&Math.sin(q*.9+2)>.35;
 u.wl.rotation.x=flap?(g%2?-1.05:.75):0;u.wr.rotation.x=flap?(g%2?1.05:-.75):0;u.wl.position.y=u.wr.position.y=flap?48:42;
 u.head.position.set(32+(w?(g%2?7:-3):0)+(pk&&g%3?9:0),58+(pk?(g%3?-34:0):0)+(w&&g%2?-2:0),0);u.head.rotation.z=pk&&g%3?-.9:0;u.head.rotation.y=idle&&!pk?[0,.55,.55,0,-.5,-.5][Math.floor(q*1.4)%6]:0;
 u.body.rotation.z=pk&&g%3?-.16:0;u.body.position.y=34+(w&&g%2?2.4:0);u.ll.rotation.z=w?(g%4<2?.6:-.5):flap?1:0;u.lr.rotation.z=w?(g%4<2?-.5:.6):flap?1:0}

/* ── 巨手的畫面：半透明大手影子，粗黑外框＋網點 ── */
const handArt={};
function handPic(k){
 if(handArt[k])return handArt[k];const S=640,c=mk(S,S),g=c.getContext('2d');g.translate(S*.42,S/2);g.lineCap=g.lineJoin='round';
 /* 手指朝右：[起點, 關節, 指尖, 粗細] */
 const F={slap:[[[60,-96],[170,-128],[262,-138],54],[[84,-34],[210,-46],[316,-44],58],[[84,30],[206,38],[304,46],56],[[62,90],[166,116],[238,134],46],[[-30,-110],[36,-196],[104,-226],58]],
  flick:[[[60,-70],[190,-92],[318,-64],58],[[80,-6],[150,30],[80,58],58],[[70,48],[126,86],[56,104],54],[[40,92],[92,126],[26,136],46],[[-30,-104],[60,-150],[150,-104],56]],
  sweep:[[[60,-86],[176,-96],[280,-84],54],[[84,-28],[214,-28],[322,-18],58],[[84,32],[208,42],[306,54],56],[[62,90],[166,114],[240,132],46],[[-20,-100],[70,-150],[150,-146],54]]}[k];
 const draw=(grow,col)=>{g.strokeStyle=g.fillStyle=col;for(const[a,b,d,w]of F){g.lineWidth=w+grow*2;g.beginPath();g.moveTo(...a);g.quadraticCurveTo(...b,...d);g.stroke()}g.beginPath();g.ellipse(-10,0,118+grow,122+grow,0,0,TAU);g.fill();g.lineWidth=156+grow*2;g.beginPath();g.moveTo(-60,0);g.lineTo(-420,10);g.stroke()};
 g.save();g.translate(14,16);draw(16,'#0d050466');g.restore();draw(13,'#1d110b');draw(0,'#8a5a40');
 const d=mk(S,S),h=d.getContext('2d'),q=PT.rnd(3);for(let i=0;i<430;i++){const x=q()*S,y=q()*S,k=(x+y*1.300)/(S*2.300)+(q()-.5)*.35;PT.daub(h,x,y,(q()-.5)*.9,40+q()*90,8+q()*18,k<.38?[214,160,112]:k<.62?[150,98,72]:[78,44,48],.6,q)} // 【手繪】
 g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-atop';g.globalAlpha=.8;g.drawImage(d,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.translate(S*.42,S/2);g.strokeStyle='#1d110b';g.lineWidth=9;for(const y of[-62,0,60]){g.beginPath();g.moveTo(66,y);g.quadraticCurveTo(84,y+2,96,y-4);g.stroke()}
 return handArt[k]=c}
function handDraw(c){
 if(G.phase!=='event'||!EV.plan||EV.k==='land'||EV.k==='walk')return;const P=EV.plan,t=EV.n*STEP,W=HAND.warn,p=toScreen(P.x,P.y,30),o=toScreen(...[[-400,P.y],[TW+400,P.y],[P.x,-400],[P.x,TH+400]][P.side],30),d=Math.hypot(p.x-o.x,p.y-o.y)||1,ux=(p.x-o.x)/d,uy=(p.y-o.y)/d,S=clamp(Math.min(V.w,V.h)*.82,260,620);
 const q=calm?t:Math.floor(t*12)/12; // 手也用 12 格的頓挫感
 let in0=q<W?.62+.2*Math.min(1,q/W*1.6):1,off=0,rot=0;if(q>=W){const e=q-W;if(P.k==='sweep'){off=clamp(e/.35,0,1)*S*.7;rot=-.35+clamp(e/.35,0,1)*.9}if(e>.32)in0=1-clamp((e-.32)/.4,0,1)*1.1;if(P.k==='flick')rot=e<.1?.35:-.1}else if(P.k==='flick')rot=.25;
 if(in0<=0)return;const L=S*.72*(1-in0)*1.6,a=Math.atan2(uy,ux),tip=S*.46;c.save();c.globalAlpha=q<W?(calm?.5:Math.floor(t*8)%2?.62:.36):.86;c.translate(p.x-ux*(L+tip*.55)-uy*(P.k==='sweep'?off-S*.3:0),p.y-uy*(L+tip*.55)+ux*(P.k==='sweep'?off-S*.3:0));c.rotate(a+rot);const z=q<W?1.12:1;c.scale(z,z*(Math.abs(a)>Math.PI/2?-1:1));c.drawImage(handPic(P.k),-S*.42,-S/2,S,S);c.restore()}
/* ═════════【巨手】【鴿子】結束 ═════════ */
