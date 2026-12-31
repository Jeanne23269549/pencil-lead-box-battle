/* main.js ─ 最後載入：每格更新、開機 */
'use strict';
let last=0,acc=0;
/* 教室環境音：校園桌有電風扇和下課聲，家裡和餐廳只有電風扇，酒吧／KTV／夜市／網咖不播 */
function roomTone(){const k=!FEAT.mood||!MAP?0:SCHOOL.includes(MAP.id)?2:AMBIENCE.fanOnly.includes(MAP.id)?1:0;snd.room(k,KO.now||CH.now||cliff.t>0?AMBIENCE.duck:1)}
document.addEventListener('visibilitychange',()=>{const c=snd.ctx;if(c)(document.hidden?c.suspend():c.resume()).catch(()=>{})}); // 切到別的分頁就整個靜音
/* 保險：一手拖太久時加速停下，12 秒一定停住，不會卡在這一手 */
function slowDown(t){for(const b of G.b.concat(STATICS.filter(o=>o.im))){b.vx*=.97;b.vy*=.97;b.w*=.95;if(t>9){b.spin=0;b.vx*=.8;b.vy*=.8;b.w*=.8}if(t>12&&(!b.tip||b.dead==='break'))b.vx=b.vy=b.w=0}} // 【線上】
function tick(dt){
 clock+=dt;pigeonDraw(dt);if(net()&&G.live&&!G.paused)OL.idle(dt); // 【線上】
 if(G.paused){snd.slide(0,0);snd.rain(false);snd.room(0);return}
 roomTone();
 if(KO.now){snd.slide(0,0);koTick(dt);return}
 snd.rain(RAIN);if(CH.now)dt=chTick(dt);else if(stop>0){stop-=dt;timerStep(dt);return}else if(cliff.t>0){cliff.t-=dt;if(cliff.t<=0)cliffEnd();dt*=CLIFF.scale}
 cliffWatch();if(G.phase==='move'&&G.st&&!G.st.hit)G.st.w=G.b[G.turn].w;
 awakeFx(dt);trailStep(dt);skillFxStep(dt);overFx(dt);propFx(dt);edgeFx(dt);
 G.t+=dt;fx(dt);
 for(const b of G.b)if(b.dead&&!b.gone){b.deadT+=dt;if(b.dead==='fall')tumble(b,dt)}
 if(G.phase==='swap'){if(SW.on&&G.t>=SWAP.in+.03)newRound()} // 【換桌】色塊蓋住畫面才換桌子
 else if(G.phase==='intro'&&VS.t>0){G.t-=dt;VS.t-=dt;if(VS.t<.2)$('#vs').classList.add('off');if(VS.t<=0)vsOff(1)} // 【學生證】亮牌時開場先等一下
 else if(G.phase==='intro'){boardStep(dt);swapStep();if(G.t>1.6&&G.rd<0)beginTurn()}
 else if(G.phase==='aim'){if(isAI()){if(ai)think(dt);else if(G.t>.5){if(aiSkill())G.t=-.55;else if(G.phase==='aim')ai=planner()}}else{if(isFar(G.turn))OL.pump();timerStep(dt)}} // 【線上】
 else if(G.phase==='late'){if(G.t>=TIMEOUT_SHOW){$('#late').hidden=true;passTurn()}}
 else if(G.phase==='event')eventTick(dt); // 【巨手】【鴿子】
 else if(G.phase==='hold'){if(OL.round){if(G.fresh)newRound();else swapStart()}} // 【線上】【換桌】桌子到了就開始
 else if(G.phase==='move'){const on=net();if(on)OL.sample();else steerStep(dt); // 【線上】
  acc=Math.min(acc+dt,.06);if(on&&OL.done)acc=0;while(acc>=STEP&&!(stop>0)){if(on)OL.step();pigeonStep(STEP,true);step(G.b,STEP,live);acc-=STEP} // 【線上】
  recStep(dt);
  scratchStep();
  if(G.t>7&&!net())slowDown(G.t); // 【線上】
  const L=G.b.filter(b=>!b.dead);snd.slide(Math.max(0,...L.map(b=>Math.hypot(b.vx,b.vy))),Math.max(0,...L.map(b=>Math.abs(b.w))));
  if(G.t>.3&&cliff.t<=0&&!PG.walk&&!propsMoving()&&G.b.every(b=>b.dead==='fall'?b.deadT>1:still(b)&&(!b.dead||b.deadT>1))){snd.slide(0,0);settle()}
 }else if(G.phase==='over'){if(G.t>2.3){const n=G.next;G.next=null;G.phase='wait';n&&n()}}
 timerShow();
}
/* 登入畫面蓋滿時，後面不用畫 */
function frame(t){if(gated()){last=t;requestAnimationFrame(frame);return}autoQuality((t-last)/1000);if(!$('#menu').hidden)spinPreview(t/1000);const dt=Math.min((t-last)/1000||0,.05);last=t;tick(dt);render();requestAnimationFrame(frame)}

/* ═════════【加速】開機分成幾小步 ═════════
 * 登入畫面是 index.html 一打開就有的，遊戲在它後面一步一步準備，每一步之間讓瀏覽器喘口氣，打字不會卡。
 * 全部好了才呼叫 bootDone()，這時才處理登入結果（cloud.js 的 CLOUD.wait）。claude.ai 版沒有登入畫面，就一次做完。 */
let bootDone;CLOUD.wait=new Promise(r=>bootDone=r);
function boot(d){
 const S=[()=>{
  if(d&&Array.isArray(d.build)){d.build.slice(0,4).forEach((b,i)=>G.build[i]=fix(b));G.mode=d.mode;G.map=d.map}
  legal();
  try{init3D()}catch(e){$('#nogl').hidden=false;S.length=0;bootDone()}},
 newMap,buildSprites,buildStage,
 ()=>{resize();new ResizeObserver(()=>{resize();if(!$('#menu').hidden)pane();else if(!$('#over').hidden)hero(+$('#hero').dataset.w)}).observe($('#stage'))},
 ()=>{G.b=START.map((q,i)=>makeBody(i,q));initSkillFx();buildAuras();if(G.view0){setView(G.view0);Object.assign(VW,VT)}$('#vhint').hidden=!!G.hint;hud();pane()},
 ()=>{
  if(d&&d.live&&Array.isArray(d.score)){Object.assign(G,{score:d.score,round:d.round,first:d.first,live:true,sp:Array.isArray(d.sp)?d.sp.map(v=>clamp(+v||0,0,100)):Array(NB()).fill(50)});$('#menu').hidden=true;const o=CLASS_RULES.find(q=>q.id===d.rule);if(o){RULE=o;G.ruled=1}if(FEAT.swap&&Array.isArray(d.used)){usedMapIds=d.used.filter(q=>MAPS.some(M=>M.id===q));if(MAPS.some(M=>M.id===d.mid))SW.id=d.mid}newRound()}
  if(CLOUD.local){if(seasonCheck())writeSave();dailyCheck();seasonTell()} // 【補給包】有帳號的在登入後才檢查
  bootDone();fromInvite(); // 【線上】
  warm().then(start)}];
 const go=()=>{const f=S.shift();if(!f)return;f();if(CLOUD.local)go();else setTimeout(go,0)};go();
}
/* 等登入表單可以打字（或已經自動登入）之後，趁空檔把著色器在背後編好，再偷畫一張很小的，
   登入後第一個 3D 畫面才不會頓一下；編太久就不等了 */
const rest=ms=>new Promise(r=>setTimeout(r,ms));
async function warm(){
 while(gated()&&$('#ggo').disabled)await rest(60);if(gated())await rest(250);
 try{
  ren.setRenderTarget(POST.rt);ren.compile(scene,cam);ren.setRenderTarget(null);ren.compile(POST.sc,POST.cam);
  for(let n=0;n<125&&!ren.info.programs.every(p=>p.isReady());n++)await rest(20); // 不用 compileAsync：編到一半換桌子它會出錯
  if(gated()){const v=POST.rt.viewport,w=v.clone(),q=ren.getViewport(new THREE.Vector4());v.set(0,0,48,48);ren.setViewport(0,0,48,48);render();v.copy(w);ren.setViewport(q);await rest(60);spinPreview(0)}}catch(e){}}
function start(){
 later();
 requestAnimationFrame(frame);
}
/* 其餘的手繪圖和字型趁空檔先抓好，等到要用時就已經在了 */
function later(){
 try{for(const s of document.styleSheets)if(/paint-img/.test(s.href||''))for(const m of s.cssRules[0].cssText.matchAll(/url\("?([^")]*img\/[^")]+)/g))new Image().src=new URL(m[1],s.href).href}catch(e){}
 if(document.fonts&&document.fonts.load)['PLB Spray','PLB Tag','PLB Num','PLB Brush','PLB Kai'].forEach(n=>document.fonts.load('40px "'+n+'"','淘汰飛掉順P1').catch(()=>{}))}

if(CLOUD.local){$('#gate').hidden=true;document.body.classList.add('nocloud');meCard()}else{gateTab(false);gateShow();gateBusy('正在確認登入狀態…');cloudInit()}
const hot=window.claude&&window.claude.hot;
if(hot&&hot.snapshot)hot.snapshot(()=>({live:G.live&&!net(),mode:(OL.bak||G).mode,build:(OL.bak||G).build,map:(OL.bak||G).map,used:usedMapIds,mid:MAP.id,rule:G.ruled?RULE.id:'',score:G.score,round:G.round,first:G.first,sp:G.sp})); // 【線上】
/* 桌面塗鴉的楷書先到，教室才不用畫兩次；最多等 1.5 秒。先讓登入畫面露臉再開工 */
const inked=document.fonts&&document.fonts.load?Promise.race([document.fonts.load('700 20px "PLB Desk"','五年二班').catch(()=>{}),new Promise(r=>setTimeout(r,1500))]):Promise.resolve();
const kick=d=>inked.then(()=>CLOUD.local?boot(d):requestAnimationFrame(()=>setTimeout(()=>boot(d),0)));
if(hot&&hot.ready)hot.ready(kick);else kick(hot&&hot.data);
