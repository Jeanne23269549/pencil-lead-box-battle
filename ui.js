/* ui.js ─ 選單與彈窗：改造車庫、拉霸機、學生證、補給包、收藏庫、登入畫面 */
'use strict';
/* ───────── 選單：選筆芯盒 / 改造 / 書桌 ───────── */
const UI={who:0,pane:'pick'};
const BODY=['','#2f7fe0','#e2483f','#f08322','#f2cf2e','#46ab5c','#26bcc0','#8b55c9','#ff6fae','#33363c','#f4f2ea'];
const label=i=>teams()||net()?plate(i):i&&G.mode==='ai'?'電腦':'P'+(i+1); // 【線上】
const bar=(n,v,base)=>`<div class="st"><span>${n}</span><div class="tr"><i style="width:${clamp(v,2,100)}%"></i>${base!==undefined?`<u style="left:${clamp(base,2,100)}%"></u>`:''}</div></div>`;
function bench(){
 const b=G.build[UI.who],K=LEAD_BOX_TYPES[b.k],S=statsOf(b),O=statsOf(blank(b.k)),fm=UI.pane==='fx';$('#bench').classList.toggle('fxm',fm);
 if(fm){const f=FXS[fxi(UI.fxv)];$('#bname').textContent=f.n;$('#bkind').textContent=G.fx[UI.who]===f.id?label(UI.who)+' 裝備中':G.own.includes(f.id)?'已擁有':f.c+' 金幣';$('#fxd').textContent=f.d+'。';return}
 $('#bname').textContent=K.n;{const n=b.p.reduce((a,v)=>a+v,0);$('#bkind').textContent=KINDS[K.g]+(n?`，改裝 ${n} 級`:'，原廠狀態')}
 const sl=m=>(1.75-m)/1.2*100;
 $('#stats').innerHTML=bar('重量',S.m/2.95*100,O.m/2.95*100)+bar('速度',S.v/1250*100,O.v/1250*100)+bar('反彈',S.e*100,O.e*100)+bar('結構',S.hp/185*100,O.hp/185*100)+bar('滑順',sl(S.mu),sl(O.mu));
 const s=SKILLS[K.skill];$('#bskill').innerHTML=`<b>${s.n}</b><u>SP ${s.cost}</u><em>${s.when==='now'?'立即生效':'下一次發射'}</em><p>${s.d}。</p>`;
}
/* ═════════【零件】改裝車庫 ═════════ */
const RADAR=['速度','重量','滑行','防護','反彈','操控'];
const radarOf=b=>{const S=statsOf(b),p=S.pt;return[S.v*p.pw/1420,S.m/2.1,(1.62-S.mu)/1.1,S.hp/p.def/p.kr**.5*(1+(p.eg-1)*.15)/178,(S.e+p.rt*1.6+p.shock*.5)/1.05,.34*p.mg*p.st*(1+p.shock)*(p.blade?1.25:1)+.12].map(v=>clamp(v,.06,1))};
/* 灰虛線＝原廠，藍＝現在，粉紅＝滑到（或點到）的那一級 */
function partRadar(next){
 const e=$('#rad');if(!e)return;const d=Math.min(devicePixelRatio||1,2),W=e.clientWidth,H=e.clientHeight;if(!W)return;e.width=W*d;e.height=H*d;const c=e.getContext('2d');c.scale(d,d);c.translate(W/2,H/2+2);const r=Math.min(W*.36,H*.37),P=(i,v)=>[Math.sin(i/6*TAU)*r*v,-Math.cos(i/6*TAU)*r*v],b=G.build[UI.who];
 c.lineJoin='round';for(const k of[1,.66,.33]){poly(c,RADAR.map((_,i)=>P(i,k)));if(k===1){c.fillStyle='#33231a';c.fill()}c.strokeStyle='#f3e6c640';c.lineWidth=1.4;c.stroke()}for(let i=0;i<6;i++)line(c,[0,0],P(i,1));
 const draw=(q,col,f,dash)=>{poly(c,radarOf(q).map((v,i)=>P(i,v)));if(f){c.fillStyle=f;c.fill()}c.setLineDash(dash||[]);c.strokeStyle=col;c.lineWidth=dash?2:3.2;c.stroke();c.setLineDash([])};
 draw({...b,p:[0,0,0,0,0]},'#a08c6a',0,[5,4]);draw(b,'#3f9cbd','#3f9cbd70');if(next)draw({...b,p:next},'#d8543f','#d8543f40');
 c.font=`${W<200?12:16}px "PLB Brush","PLB Kai",${SANS}`;c.textAlign='center';c.textBaseline='middle';RADAR.forEach((t,i)=>{const[x,y]=P(i,i%3?1.27:1.2);c.fillStyle='#2a180e';c.fillText(t,x,y)})}
function partPane(el){
 const b=G.build[UI.who];if(isBot(UI.who)){el.innerHTML='<h3>零件改造</h3><p class="botp">電腦會自己裝零件，總等級和你差不多，每場都不一樣。</p>';return}
 const S=partSave(b.k);
 el.innerHTML=`<div class="gar"><canvas id="rad" role="img" aria-label="能力雷達圖"></canvas><div><b class="gw">${ico('money')}$${SAVE.coins}</b><p>零用錢買零件，每款筆芯盒分開算。買過的可以隨時換。</p><p class="lg"><i></i>原廠<i class="n"></i>現在<i class="t"></i>換上之後</p></div></div>`+PARTS.map((P,i)=>`<div class="part"><h3>${P.n}</h3><div class="lvs">${P.lv.map((L,l)=>{const on=b.p[i]===l,own=l<=S.own[i],can=l===S.own[i]+1,poor=can&&SAVE.coins<PART_COST[l];
  return`<button data-part="${i}" data-lv="${l}" aria-pressed="${on}" ${on||!own&&(!can||poor)?'aria-disabled="true"':''} class="${own?'own':can&&!poor?'buy':'no'}"><u>Lv${l}</u><strong>${L.n}</strong><small>${L.d}</small><em>${on?'裝備中':own?'換上':can?(poor?`還差 $${PART_COST[l]-SAVE.coins}`:`$${PART_COST[l]} 升級`):'先升 Lv1'}</em></button>`}).join('')}</div></div>`).join('');partRadar()}
const partNext=t=>{const b=G.build[UI.who],p=[...b.p];p[+t.dataset.part]=+t.dataset.lv;return p};
for(const n of['pointerover','focusin'])$('#pane').addEventListener(n,e=>{const t=e.target.closest('[data-part]');if($('#rad'))partRadar(t&&t.getAttribute('aria-pressed')!=='true'?partNext(t):null)});
/* 按一下：沒買過就買，買過就換上。回傳有沒有真的改變 */
function partClick(d){
 const i=+d.part,l=+d.lv,b=G.build[UI.who],S=partSave(b.k);if(b.p[i]===l)return false;
 if(l>S.own[i]){if(l!==S.own[i]+1){toast('要先升到 Lv1');return false}if(SAVE.coins<PART_COST[l]){toast(`零用錢不夠，還差 $${PART_COST[l]-SAVE.coins}`);return false}cash(-PART_COST[l]);S.own[i]=l;snd.coin();toast(`${LEAD_BOX_TYPES[b.k].n}裝上「${PARTS[i].lv[l].n}」`)}
 b.p[i]=S.on[i]=l;writeSave();return true}
/* 換盒子時套用那一款上次的配置；沒買過的等級一律退回買到的 */
const partLoad=b=>{b.p=[...partSave(b.k).on]},partLegal=b=>{const o=partSave(b.k).own;b.p=b.p.map((v,i)=>Math.min(v,o[i]))};
/* 電腦的零件：總等級和玩家差不多（差 1 級以內），每場重抽 */
function botParts(){if(!FEAT.parts)return;for(let i=0;i<NB();i++){if(!isBot(i))continue;const b=G.build[i];b.p=[0,0,0,0,0];let n=clamp(G.build[0].p.reduce((a,v)=>a+v,0)+(R()*3|0)-1,0,10);while(n-->0){const L=b.p.map((v,k)=>v<2?k:-1).filter(k=>k>=0);b.p[pick(L)]++}}}
/* ═════════【零件】車庫結束 ═════════ */
function pane(){
 const el=$('#pane'),b=G.build[UI.who],top=el.scrollTop;
 document.querySelectorAll('.tabs button').forEach(t=>t.setAttribute('aria-pressed',t.dataset.p===UI.pane));
 document.querySelectorAll('.who button').forEach((t,i)=>{t.hidden=i>=NB();t.setAttribute('aria-pressed',i===UI.who);const e=t.querySelector('span');e.textContent=teams()?SEAT[i]:label(i);
  if(teams()){const s=document.createElement('small');s.textContent=G.mode==='team'?['你','電腦','隊友','電腦'][i]:i<2?'先鋒':'後衛';e.append(s);t.setAttribute('aria-label',`${SIDES[i%2]}${i<2?'先鋒':'後衛'}（${SEAT[i]} 號）`)}else t.removeAttribute('aria-label')});$('#menu').classList.toggle('q4',teams());
 drawCards([...document.querySelectorAll('.who canvas')].slice(0,NB()).map((c,i)=>[c,G.build[i],-.12,170]));
 document.querySelectorAll('.mode button').forEach(t=>t.setAttribute('aria-pressed',t.dataset.m===G.mode));
 $('#bench').dataset.who=UI.who%2;$('#bench').hidden=UI.pane==='map';$('#menu').classList.toggle('modp',UI.pane==='mod');$('#purse').lastChild.textContent=G.coins;walletShow();
 if(UI.pane==='pick'){
  const lk=k=>lockedFor(UI.who,k),LK='<span class="lock">'+ico('lock')+'福利社抽獎解鎖</span>',mini=k=>{const S=statsOf(blank(k));return[['重',S.m/1.6],['速',S.v/1230],['彈',S.e/.86],['命',S.hp/118]].map(([n,v])=>`<span>${n}</span><i style="--v:${clamp(v*100,4,100)|0}%"></i>`).join('')};
  el.innerHTML='<h3>技能首發</h3><div class="stars">'+LEAD_BOX_TYPES.map((K,k)=>{if(!K.star)return'';const s=SKILLS[K.skill];return`<button class="card2 star" style="--k:${['#7fe0f4','#ffe45c','#ffa24d','#ff86ad'][K.g]}" data-k="${k}" ${lk(k)?'disabled':''} aria-pressed="${b.k===k}"><canvas></canvas>${lk(k)?LK:''}<span class="tx"><strong>${K.n}</strong><span class="mini">${mini(k)}</span></span><span class="skl"><b>${s.n}</b><u>SP ${s.cost}</u><em>${s.when==='now'?'立即生效':'下一次發射'}</em><span>${s.d}</span></span></button>`}).join('')+'</div>'+KINDS.map((g,gi)=>`<h3>${g}</h3><div class="grid" style="--k:${['#7fe0f4','#ffe45c','#ffa24d','#ff86ad'][gi]}">`+LEAD_BOX_TYPES.map((K,k)=>K.g!==gi||K.star?'':`<button class="card" data-k="${k}" ${lk(k)?'disabled':''} aria-pressed="${b.k===k}"><canvas></canvas>${lk(k)?LK:''}${K.n}<small>${SKILLS[K.skill].n}</small></button>`).join('')+'</div>').join('');
  drawCards([...el.querySelectorAll('.card,.star')].map(t=>[t.firstChild,+t.dataset.k===b.k?b:blank(+t.dataset.k),-.2,166]));
 }else if(UI.pane==='fx')shopPane(el);
 else if(UI.pane==='mod')partPane(el);
 else if(UI.pane==='look'){
  const sw=(k,v)=>BODY.map((h,i)=>`<button class="sw" data-col="${k}" data-h="${h}" aria-pressed="${v===h}" aria-label="${h?'顏色 '+i:'原廠色'}" style="${h?'background:'+h:''}">${h?'':'原'}</button>`).join('');
  el.innerHTML=`<div class="pts"><b>外觀</b><button data-act="lucky">隨機外觀</button><button data-act="strip">恢復原廠外觀</button></div>
<div class="mod wide"><b>盒身顏色</b><div class="sws">${sw('body',b.body)}</div></div><div class="mod wide"><b>蓋子顏色</b><div class="sws">${sw('cap',b.cap)}</div></div>
<div class="mod wide"><b>貼紙</b><div class="sws">${STICKN.map((n,i)=>`<button class="sk" data-st="${i}" aria-pressed="${b.st===i}" ${stickOK(i)?`aria-label="${n}"`:`disabled aria-label="${n}（福利社抽獎解鎖）" title="福利社抽獎解鎖"`}>${i?'<canvas></canvas>':'無'}</button>`).join('')}</div></div>
<div class="mod"><div><label for="nm"><b>姓名貼</b></label><small>最多 5 個字</small></div><input id="nm" maxlength="5" autocomplete="off" placeholder="寫上名字"></div>`;
  $('#nm').value=b.name;
  el.querySelectorAll('.sk canvas').forEach((c,i)=>{c.width=c.height=72;const g=c.getContext('2d');g.drawImage(stickImg(i+1),0,0,72,72)});
 }else{
  const FC=f=>f<.75?'#1277c8':f<.96?'#1a8aa0':f<=1.05?'#2d7a3a':f<1.4?'#b8600c':'#c0243a';
  el.innerHTML=`<div class="fbar"><h3>${FEAT.swap?'第 1 局場地':'選擇場地'}</h3><button data-map="-1" aria-pressed="${G.map<0}">${FEAT.swap?'隨機開局':'每場隨機'}</button>${FEAT.swap?'<em>之後每局自動換一張沒打過的桌子</em>':''}<span class="arr"><button data-go="-1" aria-label="往左看">◀</button><button data-go="1" aria-label="往右看">▶</button></span></div><div class="frow">`+MAPS.map((M,i)=>`<button class="fmp" data-map="${i}" aria-pressed="${G.map===i}" style="--f:${FC(M.friction)}"><canvas width="400" height="258"></canvas><strong>${M.name}</strong><span class="tg">${M.big?'<i class="bg">大地圖</i>':''}<i>摩擦 ${M.friction.toFixed(M.friction*10%1?2:1)}x ${fricTag(M.friction)}</i><i>彈性 ${M.restitution}</i></span><p>${M.tip}</p><small>${M.gear}</small></button>`).join('')+'</div>';
  const row=el.querySelector('.frow'),pk=row.querySelector('[aria-pressed=true]');if(UI.mapX!==undefined)row.scrollLeft=UI.mapX;else if(pk)row.scrollLeft=pk.offsetLeft-row.offsetLeft-(row.clientWidth-pk.offsetWidth)/2;row.onscroll=()=>{UI.mapX=row.scrollLeft};
  row.onwheel=e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&row.scrollWidth>row.clientWidth){const m=row.scrollLeft;row.scrollLeft+=e.deltaY;if(row.scrollLeft!==m)e.preventDefault()}};
  const L=[...el.querySelectorAll('.fmp canvas')];let i=0;const go=()=>{if(!L[i]||!L[i].isConnected)return;L[i].getContext('2d').drawImage(thumb(i,400),0,0);i++;setTimeout(go,8)};setTimeout(go,20);
 }
 el.scrollTop=top;bench();
}
/* 結算封面：贏的那盒；2v2 是兩盒一起 */
function hero(w){const h=$('#hero');h.dataset.w=w;const d=Math.min(devicePixelRatio||1,2),W=h.clientWidth*d|0,H=h.clientHeight*d|0;if(!W||!H)return;h.width=W;h.height=H;let m=caseModel(G.build[w],0);if(teams()){const g=new THREE.Group(),n=caseModel(G.build[w+2],0);m.position.set(-26,0,-34);n.position.set(26,0,40);g.add(m,n);m=g}
 h.getContext('2d').drawImage(snap(m,W,H,.5,(W<H*1.25?178:205)*(teams()?1.32:1)),0,0);free3(m)}
function openMenu(){swapOff();/*【換桌】*/vsOff();/*【學生證】*/
 if(net()&&G.live){netWin('quit');return} // 【線上】比賽中不能暫停，只能選擇離開
 if(!G.live)clearDecals(); // 比賽還能「繼續」時不清空
 drop(false);G.paused=true;$('#over').hidden=true;$('#menu').hidden=false;$('#resume').hidden=!G.live;pane();dailyCheck()/*【補給包】*/}
function lucky(b){b.body=pick(BODY);b.cap=pick(BODY);b.st=pick(STICKN.map((_,i)=>i).filter(stickOK))}
const clone2=b=>({...b,p:[...b.p]});
$('#menu').addEventListener('click',e=>{const t=e.target.closest('button');if(!t||t.disabled)return;const d=t.dataset,b=G.build[UI.who];snd.init();
 if(net()){if(t.id==='start'){snd.tick(.5);OL.setReady(OL.ready[NET.me]?0:1);return}if(t.id==='online'||t.id==='slot'||t.id==='colb'||t.id==='resume'||d.m||t.parentNode.className==='who'||!NET.host&&(d.map!==undefined||d.p==='map'))return} // 【線上】只能改自己的盒子；場地由房主選
 else if(t.id==='online')return;
 if(t.id==='start'||t.id==='resume'){$('#menu').hidden=true;if(t.id==='start')newMatch();else G.paused=false;return}
 const was=JSON.stringify(b);
 if(t.id==='slot'){openGacha();return}if(t.id==='colb'){openCol('box');return} // 【收藏庫】
 if(d.m){if(d.m!==G.mode)G.live=false;G.mode=d.m;if(UI.who>=NB())UI.who=0;UI.fxv=null;legal()}
 else if(d.p){UI.pane=d.p;UI.fxv=null;$('#pane').scrollTop=0}
 else if(d.fxv||d.buy||d.eq)shopClick(d);
 else if(t.parentNode.className==='who'){UI.who=+d.i;UI.fxv=null}
 else if(d.go){const w=$('#pane .frow');w.scrollBy({left:+d.go*w.clientWidth*.75,behavior:calm?'auto':'smooth'});return}
 else if(d.map!==undefined){G.map=+d.map;bag=[]}
 else if(d.k!==undefined){if(!lockedFor(UI.who,+d.k)){b.k=+d.k;if(!isBot(UI.who))partLoad(b)}}
 else if(d.part!==undefined){if(!partClick(d))return}
 else if(d.col)b[d.col]=d.h;
 else if(d.st!==undefined)b.st=+d.st;
 else if(d.act==='strip')Object.assign(b,{body:'',cap:'',st:0});
 else if(d.act==='lucky')lucky(b);
 else return;
 if(JSON.stringify(b)!==was)G.live=false;
 const sel=t.id?'#'+t.id:Object.entries(d).map(([k,v])=>`[data-${k}="${v}"]`).join('');
 save();if(net()&&!d.p&&!d.fxv)OL.changed();snd.tick(.3);pane();$('#resume').hidden=!G.live;const f=sel&&$('#menu').querySelector(sel);if(f)f.focus({preventScroll:true})}); // 【線上】
$('#menu').addEventListener('change',e=>{if(e.target.id==='rules'){G.rules=e.target.checked;snd.init();snd.tick(.3);save();if(net())OL.changed()}}); // 【線上】
$('#menu').addEventListener('input',e=>{if(e.target.id!=='nm')return;G.build[UI.who].name=[...e.target.value].slice(0,5).join('');G.live=false;$('#resume').hidden=true;save();if(net())OL.changed();bench()}); // 【線上】
$('#restart').onclick=openMenu;$('#tomenu').onclick=()=>{if(net()){NET.leave();OL.exit()}else openMenu()};$('#again').onclick=()=>{snd.init();if(net())OL.ask();else newMatch()}; // 【線上】再戰要雙方同意
$('#mute').onclick=()=>{snd.init();snd.setMute(!snd.mute);$('#mute').setAttribute('aria-pressed',snd.mute);save()};
$('#mute').setAttribute('aria-pressed',snd.mute);$('#rules').checked=G.rules;

/* ═════════ 福利社幸運拉霸機 ═════════ */
/* 電腦（含 2v2 的電腦隊友）不受解鎖限制，其他都要抽到才能用 */
const owned=k=>SAVE.unlockedBoxes.includes(LEAD_BOX_TYPES[k].id);
const lockedFor=(who,k)=>!isBot(who)&&!owned(k);
/* 把還沒解鎖的選擇換回一開始就有的款式 */
function legal(){[0,1,2,3].slice(0,NB()).forEach(i=>{const b=G.build[i];if(lockedFor(i,b.k))G.build[i]=blank(boxIndex(FREE_BOXES[i>>1^i&1]));else if(!stickOK(b.st))b.st=0;if(!isBot(i))partLegal(G.build[i])})} // 【零件】沒買過的等級裝不上
const cash=n=>{SAVE.coins=clamp(SAVE.coins+n,0,999999)};
/* 整場結束的零用錢：雙人模式共用錢包，一律算勝利 */
function allowance(lose){const base=lose?GACHA.lose:GACHA.win,n=G.marks,sum=base+n*GACHA.mark;cash(sum);writeSave();return{lose:!!lose,base,n,sum}}
function walletShow(){document.querySelectorAll('#menu .wa').forEach(e=>e.textContent='$'+SAVE.coins);meCard();/*【雲端】*/$('#colb .co').textContent=colNow()+'/'+colAll} // 【收藏庫】
/* 抽一次：先算保底，再照機率。獎品馬上進存檔，演出只是演出，中途關掉也不會不見 */
function rollOne(){
 const n=SAVE.pityCount+1;let u=R(),P=GACHA_POOL.find(p=>(u-=p.rate)<0)||GACHA_POOL[2];if(n>=GACHA.pity)P=GACHA_POOL[0];SAVE.pityCount=P.tier==='legend'?0:n;
 const o={tier:P.tier,name:P.name};
 if(P.boxes){o.box=pick(P.boxes);if(SAVE.unlockedBoxes.includes(o.box))cash(o.back=GACHA.dup[P.tier]);else SAVE.unlockedBoxes.push(o.box)}
 else if(R()<P.cash){let v=R()*P.coins.reduce((a,c)=>a+c[1],0);o.cash=P.coins.find(c=>(v-=c[1])<0)[0];cash(o.cash)}
 else{o.st=drawSticker(P.stickers,R);if(SAVE.stickers.includes(o.st))cash(o.back=GACHA.dup.sticker);else SAVE.stickers.push(o.st)}
 return o}
function buyDraws(n){const c=n===10?GACHA.ten:GACHA.cost*n;if(SAVE.coins<c)return null;cash(-c);const L=Array.from({length:n},rollOne);writeSave();return L}
/* 轉輪上的圖案：b=筆芯盒 s=貼紙 c=零用錢 */
const symOf=o=>o.box?'b'+o.box:o.st?'s'+o.st:'c'+o.cash, symImgs=new Map();
function symImg(k){
 if(symImgs.has(k))return symImgs.get(k);const id=k.slice(1),a=mk(240,150),c=a.getContext('2d');c.lineJoin=c.lineCap='round';
 if(k[0]==='b'){const m=caseModel(blank(boxIndex(id)),0);c.drawImage(snap(m,240,150,.42,168),0,0);free3(m)}
 else{c.translate(120,75);if(k[0]==='s'){c.drawImage(stickImg(stickOf(id)),-74,-74,148,148)}
  else{oval(c,4,6,57,57);c.fillStyle='#15091f';c.fill();oval(c,0,0,55,55);c.fillStyle='#ffc62e';c.fill();c.lineWidth=8;c.strokeStyle='#15091f';c.stroke();oval(c,0,0,41,41);c.lineWidth=4;c.strokeStyle='#b8700c';c.stroke();txt(c,'$'+id,0,4,'46px "PLB Num",Arial','#15091f')}}
 const s=a.toDataURL();symImgs.set(k,s);return s}
/* 打開機台後趁空檔一張一張先畫好，第一次拉才不會頓 */
function warmSyms(){const k=[...ALLSYM,'c15'].find(k=>!symImgs.has(k));if(k&&!$('#gacha').hidden)setTimeout(()=>{if(!GC.on)symImg(k);warmSyms()},12)}
const prizeName=o=>o.box?LEAD_BOX_TYPES[boxIndex(o.box)].n:o.st?`貼紙「${STICKN[stickOf(o.st)]}」`:`零用錢 $${o.cash}`;
const prizeNote=o=>o.cash?'放回錢包':o.back?`已擁有 → 轉換為 +$${o.back} 零用錢`:o.box?'新筆芯盒解鎖！':'新貼紙，到「改造」貼上去';
const GC={on:false,raf:0,L:null,held:0};
const ALLSYM=GACHA_POOL.flatMap(p=>p.boxes?p.boxes.map(b=>'b'+b):[...p.stickers.map(s=>'s'+s),'c5','c10']),LEG=GACHA_POOL[0].boxes.map(b=>'b'+b);
/* 決定三軸停在哪。稀有以上三個都一樣；普獎大多是雜的，偶爾前兩軸剛好都是傳說（跟真的中傳說差不多常見） */
function reelsOf(o){const s=symOf(o);if(o.box)return[s,s,s];if(R()<.07){const g=pick(LEG);return[g,g,s]}const a=pick(ALLSYM);let b;do b=pick(ALLSYM);while(b===a);return[a,b,s]}
function gachaShow(){
 const n=SAVE.pityCount,busy=GC.on;$('#gwal').textContent='$'+(GC.on?GC.held:SAVE.coins);$('#gcol').textContent=SAVE.unlockedBoxes.length-(GC.on?GC.hide:0)+'/'+LEAD_BOX_TYPES.length; // 【線上】
 const p=GC.on?GC.pity:n;$('#gpity b').textContent=`${p} / ${GACHA.pity}`;$('#gpity i').style.width=p/GACHA.pity*100+'%';$('#gpity small').textContent=p>=GACHA.pity-1?'下一抽必中傳說！':`最多再 ${GACHA.pity-p} 抽，必中傳說`; // 【線上】
 $('#g1').disabled=$('#glever').disabled=busy||SAVE.coins<GACHA.cost;$('#g10').disabled=busy||SAVE.coins<GACHA.ten;$('#gsay').classList.toggle('low',!busy&&SAVE.coins<GACHA.cost)}
const gachaSay=t=>{$('#gsay').textContent=t};
function openGacha(){
 $('#gacha').hidden=false;gachaPrize(null);if(!$('.reel div').childElementCount)[0,1,2].forEach(i=>reelSet(i,[LEG[i],LEG[i]]));
 warmSyms();gachaShow();gachaSay(SAVE.coins<GACHA.cost?'零用錢不夠了，打一場賺零用錢吧':'拉下拉桿，試試手氣');$('#gclose').focus({preventScroll:true})}
function closeGacha(){cancelAnimationFrame(GC.raf);GC.on=false;$('#gacha').classList.remove('run');$('#glever').classList.remove('down');gachaPrize(null);$('#gacha').hidden=true;legal();pane();$('#slot').focus({preventScroll:true})}
/* 一條軸：由下往上排的圖案，最上面那格是結果 */
function reelSet(i,L){const e=document.querySelectorAll('.reel div')[i];e.innerHTML=L.map(k=>`<img alt="" src="${symImg(k)}" class="${LEG.includes(k)?'lg':k[0]==='b'?'ra':''}">`).join('');e.style.transform='';e.parentNode.classList.remove('stop','hot')}
function draw(n){
 if(GC.on)return;const before=SAVE.coins,pity=SAVE.pityCount,had=SAVE.unlockedBoxes.length,L=buyDraws(n);if(!L)return;snd.init();
 const rank=o=>o.tier==='legend'?2:o.tier==='rare'?1:0,best=L.reduce((a,o)=>rank(o)>rank(a)?o:a),end=reelsOf(best);
 Object.assign(GC,{on:true,L,held:before-(n===10?GACHA.ten:GACHA.cost),hide:SAVE.unlockedBoxes.length-had,pity});gachaPrize(null);gachaShow();gachaSay(n===10?'十連抽，轉！':'轉動中…');
 const hot=LEG.includes(end[0])&&end[0]===end[1],T=calm?[.15,.3,.45]:[GACHA.stop[0],GACHA.stop[1],hot?GACHA.slow:GACHA.stop[2]],N=T.map((t,i)=>Math.round(t*(i===2&&hot?17:20))+3);
 N.forEach((m,i)=>reelSet(i,[end[i],...Array.from({length:m},()=>pick(ALLSYM))]));
 $('#gacha').classList.add('run');$('#glever').classList.add('down');snd.slotPull();setTimeout(()=>$('#glever').classList.remove('down'),calm?100:380);
 const E=[...document.querySelectorAll('.reel div')],t0=performance.now(),done=[0,0,0],cell=[0,0,0];let beep=0;
 const go=now=>{const t=Math.max(0,(now-t0)/1000);
  for(let i=0;i<3;i++){if(done[i])continue;const u=Math.min(1,t/T[i]),a=i===2&&hot?.34:.72,v=2/(1+a),p=u<a?v*u:1-v*(1-u)**2/(2*(1-a)),y=p*N[i];E[i].style.transform=`translateY(${(y-N[i])/(N[i]+1)*100}%)`;
   if((y|0)!==cell[i]){cell[i]=y|0;if(now-beep>42){beep=now;snd.slotTick(i)}}
   if(u>=1){done[i]=1;E[i].style.transform='';E[i].parentNode.classList.add('stop');snd.slotStop(i);if(i===1&&hot){E[2].parentNode.classList.add('hot');gachaSay('等等…是傳說嗎？')}}}
  if(done[2]){GC.on=false;$('#gacha').classList.remove('run');gachaDone();return}GC.raf=requestAnimationFrame(go)};
 GC.raf=requestAnimationFrame(go)}
function gachaDone(){
 const L=GC.L,win=L.some(o=>o.box),big=L.some(o=>o.tier==='legend');gachaShow();if(win)snd.slotJackpot(big);else snd.coin();
 if(L.length===1){const o=L[0];gachaSay(o.box?`${o.name}：${prizeName(o)}`:`普獎：${prizeName(o)}${o.back?`（${prizeNote(o)}）`:o.st?'，到「改造」貼上去':''}`);if(win)gachaPrize(L)}
 else{const nw=L.filter(o=>o.box&&!o.back).length;gachaSay(`十連抽結束，${nw?`解鎖 ${nw} 款新筆芯盒`:'這次沒有新筆芯盒'}`);gachaPrize(L)}}
/* 中獎卡片／十連抽戰利品清單 */
function gachaPrize(L){
 const e=$('#gprize');e.hidden=!L;if(!L)return;const one=L.length===1,o=L[0],top=one?o.tier:L.some(q=>q.tier==='legend')?'legend':L.some(q=>q.box)?'rare':'common';e.dataset.t=top;
 const K=one&&LEAD_BOX_TYPES[boxIndex(o.box)];
 e.innerHTML=`<div class="pcard ${one?'':'ten'}"><h3>${top==='common'?'十連抽戰利品':ico('party')+'中獎！JACKPOT!'}</h3>`+(one?`<img alt="" src="${symImg(symOf(o))}"><b class="tier">${o.name}</b><strong>${K.n}</strong><p>${prizeNote(o)}</p>${o.back?'':`<small>技能「${SKILLS[K.skill].n}」：${SKILLS[K.skill].d}</small>`}`
  :`<ul>${L.map(q=>`<li data-t="${q.tier}"><img alt="" src="${symImg(symOf(q))}"><em>${q.name}</em><b>${prizeName(q)}</b><small>${q.back?`已擁有 → +$${q.back}`:q.cash?'':'NEW'}</small></li>`).join('')}</ul>`)+`<button id="gok">收下</button></div>`;
 $('#gok').focus({preventScroll:true})}
$('#gacha').addEventListener('click',e=>{const t=e.target.closest('button');if(e.target.id==='gacha'&&!GC.on)return closeGacha();if(!t||t.disabled)return;snd.init();
 if(t.id==='gclose')closeGacha();else if(t.id==='g1'||t.id==='glever')draw(1);else if(t.id==='g10')draw(10);else if(t.id==='gok'){gachaPrize(null);gachaShow();$('#gacha .gbtn:not(:disabled),#gclose').focus({preventScroll:true})}});
addEventListener('keydown',e=>{if(e.key!=='Escape'||$('#gacha').hidden)return;if(!$('#gprize').hidden)$('#gok').click();else closeGacha()});

function shopPane(el){
 const eq=G.fx[UI.who];if(!UI.fxv)UI.fxv=eq;
 el.innerHTML=`<div class="wal"><b><i class="coin"></i>${G.coins}</b><small>單人贏一回合 ${PAY.round}、親手淘汰電腦再加 ${PAY.ko}、贏整場 ${PAY.win}，輸了也有 ${PAY.lose}。雙人對戰也能賺。</small></div><div class="fxs">`+FXS.map(f=>{const own=G.own.includes(f.id),on=eq===f.id,no=!own&&G.coins<f.c;
  return`<div class="fx${on?' on':''}"><button data-fxv="${f.id}" aria-pressed="${UI.fxv===f.id}" aria-label="預覽${f.n}"><canvas></canvas><strong>${f.n}</strong></button><button class="act" data-${own?'eq':'buy'}="${f.id}" ${on||no?'disabled':''}>${on?'裝備中':own?'裝備':no?`還差 ${f.c-G.coins}`:`<i class="coin"></i>${f.c} 購買`}</button></div>`}).join('')+'</div>'; // 【線上】
 const L=[...el.querySelectorAll('.fx canvas')];let i=0;const go=()=>{if(!L[i]||!L[i].isConnected)return;fxCard(L[i],FXS[i].id);i++;setTimeout(go,4)};go()}
function shopClick(d){
 if(d.fxv)UI.fxv=d.fxv;
 else if(d.buy){const f=FXS[fxi(d.buy)];if(G.own.includes(f.id)||G.coins<f.c)return;G.coins-=f.c;G.own.push(f.id);G.fx[UI.who]=UI.fxv=f.id;snd.coin();toast(`買到「${f.n}」，已經幫 ${label(UI.who)} 裝上`)}
 else if(d.eq){G.fx[UI.who]=UI.fxv=d.eq}}
/* ═════════【雲端】【頭像】畫面：登入閘門、名片、更換頭像 ═════════ */
const SYNC={ok:'已同步',saving:'儲存中…',offline:'連不上，會自動重試',error:'雲端拒絕存檔',off:''};
function meCard(){
 const a=$('#mav');if(a.dataset.id!==SAVE.avatarId){a.dataset.id=SAVE.avatarId;a.innerHTML=avatarSVG(SAVE.avatarId)}$('#me b').textContent=SAVE.nickname;
 const s=$('#msync');s.dataset.s=CLOUD.state;s.textContent=s.title=CLOUD.local?'':SYNC[CLOUD.state];$('#mout').hidden=CLOUD.local}
const avGrid=(e,cur)=>{e.innerHTML=AVATARS.map(a=>`<button type="button" role="radio" data-av="${a.id}" aria-checked="${a.id===cur}" tabindex="${a.id===cur?0:-1}">${avatarSVG(a.id)}<span>${a.name}</span></button>`).join('')};
/* 10 宮格：點選或用方向鍵 */
function avBind(e,f){
 const set=b=>{e.querySelectorAll('button').forEach(q=>{const on=q===b;q.setAttribute('aria-checked',on);q.tabIndex=on?0:-1});f(b.dataset.av)};
 e.addEventListener('click',v=>{const b=v.target.closest('button');if(b)set(b)});
 e.addEventListener('keydown',v=>{const k={ArrowRight:1,ArrowDown:5,ArrowLeft:-1,ArrowUp:-5}[v.key];if(!k)return;v.preventDefault();const L=[...e.querySelectorAll('button')],b=L[(L.indexOf(document.activeElement)+k+10)%10];b.focus();set(b)})}
/* ═════════【學生證】開始 ═════════ */
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
/* C：{nick 暱稱, av 頭像, rec:[勝,敗,目前連勝,最高連勝], no 學號, coins 零用錢}；edit＝自己的，頭像可以點 */
function sidHTML(C,edit){
 const[w,l,s,b]=C.rec||[0,0,0,0],T=rankOf(w),top=C.cls&&C.cls.c&&C.cls.c===classTop(),pic=avatarSVG(C.av),row=(k,v)=>`<div><dt>${k}</dt><dd>${v}</dd></div>`;
 return`<article class="sid" aria-label="${esc(C.nick)}的學生證"><header><b>筆芯國中</b>${top?`<i class="best">${ico('cup')}全校第一</i>`:''}<strong>學生證</strong></header>
<div class="sidb">${edit?`<button type="button" class="sidp" aria-expanded="false" aria-label="更換頭像">${pic}<em>換頭像</em></button>`:`<div class="sidp">${pic}</div>`}<dl>${row('姓名',esc(C.nick))}${edit?row('學號',esc(C.no))+row('零用錢','$'+C.coins):row('頭像',avatarOf(C.av).name)}${C.cls?row('班級',`<span class="scl" data-t="${C.cls.t}">${ico(tierOf(C.cls.t).icon)}${esc(C.cls.n)}</span>`):''}</dl><i class="rank" data-r="${T.id}" aria-label="段位：${T.name}"><u></u>${T.name}</i><i class="seal"><span>筆芯國中</span><span>核發</span></i></div>
<footer><p class="r1">戰績：${w} 勝 ${l} 敗</p><p class="r2">勝率：${winRate({wins:w,losses:l})}</p><p class="r3">最高 ${b} 連勝／目前 <u>${s}</u> 連勝</p></footer></article>`}
const myCard=()=>({...{av:SAVE.avatarId,nick:SAVE.nickname,rec:[SAVE.wins,SAVE.losses,SAVE.winStreak,SAVE.bestStreak],cls:cardOf(0).cls},no:CLOUD.user?CLOUD.user.uid.slice(-6):'訪客',coins:SAVE.coins});
/* 名片彈窗和收藏庫共用：上面學生證，點頭像才展開 10 宮格 */
function sidFresh(){document.querySelectorAll('.sidbox').forEach(e=>{const h=e.querySelector('.sidh'),A=e.querySelector('.avs');h.innerHTML=sidHTML(myCard(),true);h.querySelector('.sidp').setAttribute('aria-expanded',!A.hidden)})}
function sidOpen(e,on){const A=e.querySelector('.avs');A.hidden=!on;if(on)avGrid(A,SAVE.avatarId);e.querySelector('.sidp').setAttribute('aria-expanded',on)}
document.querySelectorAll('.sidbox').forEach(e=>{
 avBind(e.querySelector('.avs'),id=>{if(id===SAVE.avatarId)return;SAVE.avatarId=id;snd.init();snd.coin();meChanged()});
 e.querySelector('.sidh').addEventListener('click',v=>{if(!v.target.closest('.sidp'))return;snd.init();snd.tick(.3);const A=e.querySelector('.avs');sidOpen(e,A.hidden);if(!A.hidden){const c=A.querySelector('[aria-checked=true]');c.focus({preventScroll:true});A.scrollIntoView({block:'nearest'})}})});
function avOpen(){const e=$('#avbox .sidbox');e.querySelector('.avs').hidden=true;sidFresh();$('#avnick').hidden=!CLOUD.local;$('#avnick input').value=SAVE.nickname;$('#avbox').hidden=false;e.querySelector('.sidp').focus({preventScroll:true})}
function avClose(){$('#avbox').hidden=true;$('#mav').focus({preventScroll:true})}
const meChanged=()=>{writeSave();meCard();sidFresh();hud();if(net())OL.changed()};
$('#mav').onclick=()=>{snd.init();avOpen()};$('#me>div').onclick=()=>$('#mav').click();$('#mout2').onclick=()=>{avClose();$('#mout').click()};$('#avok').onclick=avClose;$('#avbox').addEventListener('click',e=>{if(e.target.id==='avbox')avClose()});
$('#avbox').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')avClose()});
$('#avnick input').addEventListener('change',e=>{SAVE.nickname=cleanNick(e.target.value)||'同學';e.target.value=SAVE.nickname;meChanged()});
/* 線上開打前亮牌 1.5 秒；倒數在 tick 裡，兩邊各演各的，不影響同步 */
const VS={t:0};
function vsShow(){const e=$('#vs');VS.t=1.5;e.querySelectorAll('.vsc').forEach((c,i)=>{c.innerHTML=sidHTML(cardOf(i),false);c.classList.toggle('me',i===NET.me)});e.classList.remove('off');e.hidden=false;$('#banner').classList.remove('show');snd.stamp();setTimeout(()=>{if(VS.t>0)snd.stamp()},170)}
function vsOff(go){VS.t=0;$('#vs').hidden=true;if(go&&G.rd<0)banner(MAP.name,`第 ${G.round} 回合，${nameOf(G.first)}先攻。${MAP.tip}`,1700)}
/* ═════════【學生證】結束 ═════════ */

/* ═════════【補給包】開始：每日登入禮包 ═════════ */
const PK={skip:'',on:0,raf:0};
const dailyDue=()=>(CLOUD.local||!!CLOUD.user)&&SAVE.lastLoginDate<twDate();
function dailyCheck(){
 if(!dailyDue()||PK.skip===twDate()||net()||NET.state!=='off'||/^#PEN/i.test(location.hash)||$('#menu').hidden||!$('#pack').hidden||!$('#gacha').hidden||!$('#col').hidden||!$('#cls').hidden)return;packShow()}
function packShow(){
 const e=$('#pack');PK.on=0;e.className='';e.hidden=false;$('#pkday').textContent=`連續登入第 ${dailyStreak()} 天`;$('#pkcard').innerHTML='';$('#bag').disabled=false;$('#bag').focus({preventScroll:true})}
const dailyStreak=()=>SAVE.lastLoginDate===twDate(1)?SAVE.loginStreak+1:1;
/* 開獎：先把獎品存好再演動畫，中途關掉也不會不見 */
function dailyRoll(){
 const n=dailyStreak();SAVE.lastLoginDate=twDate();SAVE.loginStreak=n;SAVE.bestLogin=Math.max(SAVE.bestLogin,n);
 const u=R(),r=DAILY.rate,box=LEAD_BOX_TYPES.map(K=>K.id).filter(k=>!SAVE.unlockedBoxes.includes(k)),st=STICKERS.slice(FREE_STICKERS).map(s=>s.id).filter(k=>!SAVE.stickers.includes(k));let o;
 if(u<r.box&&box.length){o={box:pick(box)};SAVE.unlockedBoxes.push(o.box)}
 else if(u>=r.box&&u<r.box+r.sticker&&st.length){o={st:drawSticker(st,R)};SAVE.stickers.push(o.st)}
 else{const[a,b]=DAILY.cash,m=(b-a)/DAILY.step;o={cash:a+DAILY.step*Math.min(m,R()*(m+1)|0)};cash(o.cash)}
 writeSave();flushCloud();return o}
function packOpen(){
 if(PK.on||!dailyDue())return;PK.on=1;const e=$('#pack'),o=dailyRoll();snd.init();$('#bag').disabled=true;
 const T=o.box?['新筆芯盒解鎖！',LEAD_BOX_TYPES[boxIndex(o.box)].n,'到「筆芯盒」就能選它出戰','legend']:o.st?[`${RARITY[STICKERS[stickerIndex(o.st)].r].n}貼紙`,STICKN[stickOf(o.st)],'到「外觀」貼上你的筆芯盒','rare']:['零用錢',`+$${o.cash}`,'放進錢包了','common'];
 $('#pkcard').innerHTML=`<div class="pkf" data-t="${T[3]}"><b>${T[0]}</b><img alt="" src="${symImg(symOf(o))}"><strong>${T[1]}</strong><p>${T[2]}</p><button class="gbtn" id="pkok">收下</button></div><div class="pkb" aria-hidden="true"><span>福利社</span></div>`;
 e.classList.add('tear');for(let i=0;i<4;i++)snd.burst(900+i*300,1.200,.07,.3,i*.11);
 setTimeout(()=>{if(e.hidden)return;e.classList.remove('tear');e.classList.add('open');snd.openPack();confetti();setTimeout(()=>{const b=$('#pkok');if(b)b.focus({preventScroll:true})},calm?50:750)},calm?80:500)}
function packClose(){PK.skip=twDate();cancelAnimationFrame(PK.raf);$('#pack').hidden=true;if(!$('#menu').hidden)pane();if(!$('#col').hidden)colShow();seasonTell()}
/* 彩帶：從紙袋口往上噴，再慢慢飄下來 */
function confetti(){
 if(calm)return;const v=$('#pkfx'),d=Math.min(devicePixelRatio||1,2),W=v.clientWidth,H=v.clientHeight,c=v.getContext('2d'),K=['#e9ae2c','#b8352a','#2f7f9e','#4b3a78','#f6ebcd'];v.width=W*d;v.height=H*d;
 const P=Array.from({length:lowEnd?70:130},(_,i)=>{const a=-Math.PI/2+(Math.random()-.5)*1.900,s=H*(.7+Math.random()*1.100);return{x:W/2+(Math.random()-.5)*90,y:H*.5,vx:Math.cos(a)*s*.8,vy:Math.sin(a)*s,a:Math.random()*7,w:(Math.random()-.5)*14,l:8+Math.random()*16,b:5+Math.random()*6,k:K[i%5],s:i%3}});let t0=performance.now(),last=t0;
 const go=now=>{const dt=Math.min(.04,(now-last)/1000),T=(now-t0)/1000;last=now;c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,W,H);if(T>3.200||$('#pack').hidden)return;c.globalAlpha=Math.min(1,(3.200-T)*1.500);c.strokeStyle='#15091f';c.lineWidth=2;
  for(const p of P){p.vy+=H*1.700*dt;p.vx*=1-1.500*dt;p.vy*=1-1.300*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.a+=p.w*dt;c.save();c.translate(p.x,p.y);c.rotate(p.a);c.scale(1,Math.max(.25,Math.abs(Math.cos(p.a*1.700))));c.fillStyle=p.k;c.beginPath();if(p.s)c.rect(-p.l/2,-p.b/2,p.l,p.b);else{c.moveTo(-p.l/2,p.b);c.lineTo(0,-p.b);c.lineTo(p.l/2,p.b);c.closePath()}c.fill();c.stroke();c.restore()}
  PK.raf=requestAnimationFrame(go)};PK.raf=requestAnimationFrame(go)}
$('#bag').onclick=packOpen;$('#pack').addEventListener('click',e=>{if(e.target.closest('#pkok'))packClose();else if(e.target.closest('#pklater'))packClose()});
$('#pack').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')packClose()});
/* ═════════【補給包】結束 ═════════ */

/* ═════════【收藏庫】開始：三頁籤圖鑑 ═════════ */
const colNow=()=>SAVE.unlockedBoxes.length+FREE_STICKERS+SAVE.stickers.length,colAll=LEAD_BOX_TYPES.length+STICKERS.length;
const COL={tab:'box',k:0,q:0};
function openCol(tab){COL.tab=tab;COL.k=G.build[0].k;$('#col').hidden=false;$('#colp').scrollTop=0;colShow();$('#colx').focus({preventScroll:true})}
function closeCol(back=true){$('#col').hidden=true;COL.q++;pane();if(back)$('#colb').focus({preventScroll:true})}
/* 圖一張一張補，開啟時不會頓 */
function colImgs(){const id=++COL.q,L=[...document.querySelectorAll('#colp aside img[data-sym]'),...document.querySelectorAll('#colp :not(.cbi)>img[data-sym]')];let i=0;const go=()=>{if(id!==COL.q)return;const t=performance.now();while(i<L.length&&performance.now()-t<9){L[i].src=symImg(L[i].dataset.sym);L[i++].classList.add('on')}if(i<L.length)setTimeout(go,8)};go()}
function colBox(){
 const k=COL.k,K=LEAD_BOX_TYPES[k],own=owned(k),S=partSave(k),on=G.build[0].k===k,s=SKILLS[K.skill];
 return`<div class="cbx"><div class="cbg">${LEAD_BOX_TYPES.map((K,i)=>{const o=owned(i),q=partSave(i).own;return`<button data-ck="${i}" aria-pressed="${i===k}" class="${o?'':'lk'}" aria-label="${o?K.n:'還沒解鎖的筆芯盒'}"><img alt="" data-sym="b${K.id}">${o?`<b>${K.n}</b><span class="pip">${q.map(v=>`<i data-v="${v}"></i>`).join('')}</span>`:'<u>?</u><b>？？？</b>'}${G.build[0].k===i?'<em>出戰中</em>':''}</button>`}).join('')}</div>
<aside class="${own?'':'lk'}"><div class="cbi"><img alt="" data-sym="b${K.id}">${own?'':'<u>?</u>'}</div><div class="cbt"><h3>${own?K.n:'？？？'}</h3>${own?`<p><b>${s.n}</b>${s.d}。</p><ul>${PARTS.map((P,i)=>`<li><span>${P.n}</span><b>${P.lv[S.own[i]].n}</b><em data-v="${S.own[i]}">Lv${S.own[i]}</em></li>`).join('')}</ul><div class="cba"><button class="gbtn" data-cgo="use" ${on?'disabled':''}>${on?'出戰中':'設為出戰'}</button><button class="gbtn b" data-cgo="mod">去改造</button></div>`:'<p>還沒解鎖。到福利社拉霸機抽獎，或每天開補給包碰碰運氣。</p><div class="cba"><button class="gbtn b" data-cgo="slot">去拉霸機</button></div>'}</div></aside></div>`}
const colSt=()=>`<p class="cnote">點一張已經拿到的貼紙，就會貼到你的筆芯盒上。</p><div class="cst">${STICKERS.map((s,i)=>{const o=stickOK(i+1);return`<button data-cs="${i+1}" data-r="${s.r}" class="${o?'':'lk'}" aria-label="${o?s.name:'還沒拿到的'+RARITY[s.r].n+'貼紙'}"><img alt="" data-sym="s${s.id}">${o?'':'<u>?</u>'}<b>${o?s.name:'？？？'}</b><em>${RARITY[s.r].n}</em>${G.build[0].st===i+1?'<i>使用中</i>':''}</button>`}).join('')}</div>`;
const BADGE_SAY={login:n=>`連續登入 ${n} 天`,win:n=>`贏 ${n} 場`,streak:n=>`連勝 ${n} 場`,box:n=>`收集 ${n} 款筆芯盒`,sticker:n=>`收集 ${n} 款貼紙`},BADGE_ICO={login:'cal',win:'cup',streak:'flame',box:'box',sticker:'spark'};
const colWall=()=>`<div class="cday"><b>連續登入 ${SAVE.loginStreak} 天</b><span>${dailyDue()?'今天的補給包還沒領':'今天的補給包領過了，明天再來'}</span>${dailyDue()?'<button class="gbtn" data-cgo="pack">領補給包</button>':''}</div><h3>成就牆</h3><div class="cbd">${BADGES.map(b=>{const v=Math.min(b.n,badgeNow(b,SAVE)),o=v>=b.n;return`<div class="${o?'on':''}">${ico(BADGE_ICO[b.t])}<b>${b.name}</b><small>${BADGE_SAY[b.t](b.n)}</small><span>${o?'達成':`${v} / ${b.n}`}</span></div>`}).join('')}</div>`;
function colShow(){
 const n=colNow(),p=$('#colp'),y=p.scrollTop,me=COL.tab==='me';document.querySelectorAll('#colt button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ct===COL.tab));
 $('#colbar b').textContent=`總收集 ${n} / ${colAll}`;$('#colbar i').style.width=n/colAll*100+'%';$('#colbar small').textContent=`筆芯盒 ${SAVE.unlockedBoxes.length}/${LEAD_BOX_TYPES.length}・貼紙 ${FREE_STICKERS+SAVE.stickers.length}/${STICKERS.length}`;
 $('#colid').hidden=!me;if(me){$('#colid .avs').hidden=true;sidFresh()}$('#colm').innerHTML=me?colWall():COL.tab==='box'?colBox():colSt();p.scrollTop=y;colImgs()}
$('#col').addEventListener('click',e=>{if(e.target.id==='col')return closeCol();const t=e.target.closest('button');if(!t||t.disabled||t.closest('.sidbox'))return;const d=t.dataset,b=G.build[0];snd.init();snd.tick(.3);
 if(t.id==='colx')closeCol();
 else if(d.ct){COL.tab=d.ct;$('#colp').scrollTop=0;colShow()}
 else if(d.ck!==undefined){COL.k=+d.ck;colShow();const f=$(`#col [data-ck="${d.ck}"]`);if(f)f.focus({preventScroll:true})}
 else if(d.cs!==undefined){if(t.classList.contains('lk')){toast('還沒拿到這張貼紙');return}b.st=+d.cs;colJump('look',`[data-st="${d.cs}"]`);toast(`貼上「${STICKN[+d.cs]}」了`)}
 else if(d.cgo==='use'){b.k=COL.k;partLoad(b);G.live=false;save();colShow();toast(`${LEAD_BOX_TYPES[b.k].n}出戰！`)}
 else if(d.cgo==='mod'){if(b.k!==COL.k){b.k=COL.k;partLoad(b)}colJump('mod')}
 else if(d.cgo==='slot'){closeCol(false);openGacha()}
 else if(d.cgo==='pack')packShow()});
/* 回到選單的某一頁，換的是 1P 的盒子 */
function colJump(p,sel){G.live=false;save();UI.who=0;UI.fxv=null;UI.pane=p;closeCol(false);$('#resume').hidden=true;$('#pane').scrollTop=0;const e=sel&&$('#pane '+sel);if(e){e.scrollIntoView({block:'center'});e.focus({preventScroll:true})}}
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#col').hidden&&$('#pack').hidden)closeCol()});
/* ═════════【收藏庫】結束 ═════════ */
/* ═════════【段位】賽季：跨月就結算上一季 ═════════ */
let seasonNote='';
/* 換月了：照上一季的勝場發零用錢、勝場歸零。回傳 true 代表存檔有變；裝置時間往回調不算 */
function seasonCheck(){
 const m=twMonth(),o=SAVE.seasonId;if(o>=m)return false;
 if(o){const T=rankOf(SAVE.seasonWins);if(T.pay){cash(T.pay);seasonNote=`${+o.slice(5)} 月賽季結算：${T.name}，獲得零用錢 +$${T.pay}`}}
 SAVE.seasonId=m;SAVE.seasonWins=0;return true}
/* 補給包開著就等它收起來再說 */
function seasonTell(){if(!seasonNote||!$('#pack').hidden)return;snd.coin();toast(seasonNote,5000);seasonNote='';walletShow()}

/* ═════════【班級】開始：自己創班、升降班 ═════════ */
const CLS={say:'',ask:'',busy:0,chk:0,mt:''};
const tierOf=id=>CLASS_TIERS.find(t=>t.id===id)||CLASS_TIERS[4];
/* 第一名；0 勝或同分就沒有 */
function classTop(){const[a,b]=CLOUD.top;return a&&a.w>(b?b.w:0)?a.code:null}
function clsWatch(){classWatch(own=>{CLS.say='';clsBars();sidFresh();if(own&&!CLS.chk){CLS.chk=1;classTierCheck().then(tierTell,()=>{})}},()=>{CLS.say='現在讀不到班級排行，請稍後再試';clsBars()})}
/* 同學名單 */
function clsMates(){if(!CLOUD.user||!SAVE.classId)return;CLS.mt=CLOUD.mates.length?'':'讀取同學名單中…';classMates().then(()=>{CLS.mt='';clsMem()},()=>{CLS.mt='現在讀不到同學名單';clsMem()})}
function openCls(){CLS.ask='';CLS.busy=CLS.chk=0;CLS.say=CLOUD.user?'讀取中…':'';$('#cls').hidden=false;clsShow();$('#clsx').focus({preventScroll:true});clsWatch();clsMates()}
function closeCls(){$('#cls').hidden=true;classWatch(null);$('#clsb').focus({preventScroll:true})}
const clsForm=(id,label,ph,max,btn,o='')=>`<form class="cfm" data-f="${id}"><label>${label}<input maxlength="${max}" placeholder="${ph}" autocomplete="off" spellcheck="false" ${o} required></label><button class="gbtn">${btn}</button></form>`;
/* 上半部：沒有班級就創班或加入；有班級就是門牌。輸入到一半不會被即時更新洗掉 */
function clsShow(){
 const has=!!SAVE.classId,own=has&&CLOUD.mine&&CLOUD.user&&CLOUD.mine.owner===CLOUD.user.uid,A=CLS.ask;
 $('#clsm').innerHTML=CLOUD.local?'<p>這個版本沒有連到雲端。請到遊戲網站登入帳號，就能創班或加入班級。</p>':
  (has?`<div id="cplate"></div>`+(A==='rename'?clsForm('rename','新的班名','2～8 個字',8,'改名')+'<button class="nback" data-c="no">取消</button>':
    A==='leave'?`<p class="cmy">確定要離開嗎？這個月就不能再換班了，之前的戰績會留在這個班。${own?(q=>q?`班長會交給${esc(q)}。`:'你是班長，還沒有風紀股長可以接任，離開後就沒有班長了。')(CLOUD.mine.prefects[0]&&((CLOUD.mates.find(v=>v.uid===CLOUD.mine.prefects[0])||{}).nick||'風紀股長')):''}</p><div class="cok"><button class="gbtn" data-c="leave">確定離開</button><button class="nback" data-c="no">再想想</button></div>`:
    `<div class="cac"><button class="gbtn" data-c="copy">複製班級代碼</button>${own?'<button class="gbtn b" data-c="rename">改班名</button>':''}<button class="nback" data-c="askleave">離開班級</button></div>`):
   `<div class="cnew">${clsForm('new','創一個新班級','幫班級取名字',8,'創建班級')}${clsForm('join','加入同學的班級','6 碼班級代碼',9,'加入','autocapitalize="characters"')}</div>`)+
  `<p id="clserr" role="alert"></p>${has&&!CLOUD.local?'<h3>同學名單</h3><div class="cmem" role="list"></div>':''}<h3>全校班級排行</h3><div class="crk" role="list"></div><p id="clsay" role="status"></p><details class="ctl"><summary>階級怎麼算</summary><ul>${CLASS_TIERS.map(t=>`<li><span class="scl" data-t="${t.id}">${ico(t.icon)}${t.name}</span>${t.total?`滿 ${t.total} 場、勝率 ${t.rate}% 以上${t.top?`，而且全服前 ${t.top} 名`:''}`:'剛創班，或還不到普通班'}</li>`).join('')}</ul><p>只算線上對戰。每打完一場都會重算，勝率掉下來，或模範班被擠出前 3 名，就會降班。</p></details><p class="cse">本月你贏了 ${SAVE.seasonWins} 場，月底以「${rankOf(SAVE.seasonWins).name}」結算可領 $${rankOf(SAVE.seasonWins).pay}</p>`;
 clsMem();clsBars()}
function clsMem(){
 const e=$('#clsm .cmem'),m=CLOUD.mine;if(!e||!m)return;const me=CLOUD.user&&CLOUD.user.uid,O=r=>CLASS_ROLES.indexOf(r)<2?CLASS_ROLES.indexOf(r):2,L=CLOUD.mates.map(v=>({...v,r:getClassRole(v.uid,v.wins,m)})).sort((a,b)=>O(a.r)-O(b.r)||b.wins-a.wins);
 e.innerHTML=L.map(v=>`<div role="listitem" class="${v.uid===me?'me':''}"><i class="cav">${avatarSVG(v.av)}</i><b>${esc(v.nick)}</b><span class="crl" data-r="${v.r.id}">${v.r.name}</span><em>貢獻 ${v.wins} 勝</em>${m.owner===me&&v.uid!==me?`<button data-p="${esc(v.uid)}" data-on="${v.r.id==='prefect'?0:1}">${v.r.id==='prefect'?'解除':'任命風紀'}</button>`:''}</div>`).join('')+(CLS.mt?`<p>${CLS.mt}</p>`:'')}
/* 門牌和排行：雲端一有變動就重畫 */
function clsBars(){
 const m=CLOUD.mine,P=$('#cplate'),R=$('#clsm .crk'),top=classTop();if(!R)return;
 if(P){const mr=m&&modelRank(m.code),k=m&&classRisk(m.w,m.l,mr),far=m&&classFit(m.w,m.l)&&mr>CLASS_TIERS[0].top;P.className=m?'tf':'';P.dataset.t=m?m.tier.id:'';P.innerHTML=m?`<div class="cpn"><i class="tic">${ico(m.tier.icon)}</i><div><b>${esc(m.name)}</b><em>${m.tier.name}</em></div></div>${far?`<p class="cfar">目前全服第 ${mr} 名（需擠進前 3 名才能晉升全校模範班！）</p>`:''}<p><span>${m.w} 勝 ${m.l} 敗</span><span>勝率 ${classRate(m.w,m.l)}%</span>${CLOUD.rank?`<span>總勝場第 ${CLOUD.rank} 名</span>`:''}${m.tier.id==='model'?`<span>全服第 ${mr} 名</span>`:''}</p><p class="cod">班級代碼 <code>${m.code}</code></p>`+(k?`<p class="crisk">${ico('warn')}保級警報：再輸幾場可能跌回【${k.name}】！</p>`:''):'<p>讀取班級中…</p>'}
 const L=CLOUD.top.slice();if(m&&!L.some(c=>c.code===m.code)&&CLOUD.rank)L.push(m);const mx=Math.max(1,...L.map(c=>c.w));
 R.innerHTML=L.map(c=>{const r=c.code===(m&&m.code)&&!CLOUD.top.some(q=>q.code===c.code)?CLOUD.rank:CLOUD.top.filter(q=>q.w>c.w).length+1;
  return`<div role="listitem" data-t="${c.tier.id}" class="${m&&m.code===c.code?'me':''}"><em>${r}</em><span class="cnm"><b>${esc(c.name)}</b><small>${ico(c.tier.icon)}${c.tier.name}</small></span><div><i style="width:${c.w/mx*100}%"></i></div><span>${c.code===top?ico('cup'):''}${c.w} 勝 ${c.l} 敗</span>${SAVE.classId||CLOUD.local?'':`<button data-j="${c.code}" aria-label="加入${esc(c.name)}">加入</button>`}</div>`}).join('');
 const S=$('#clsay');if(S)S.textContent=CLS.say||(L.length||CLOUD.local?'':'還沒有任何班級，來創第一個吧！')}
/* 雲端動作：按鈕先鎖住，做完重畫；失敗就把原因寫出來 */
async function clsDo(f,ok){
 if(CLS.busy)return;CLS.busy=1;const lock=v=>document.querySelectorAll('#clsm :is(button,input)').forEach(b=>b.disabled=v);lock(true);$('#clserr').textContent='';const u=CLOUD.user;
 try{await f();if(CLOUD.user!==u)return;CLS.busy=0;CLS.ask='';clsShow();clsWatch();clsMates();sidFresh();snd.coin();toast(ok(),2600)}
 catch(e){CLS.busy=0;lock(false);if($('#clserr'))$('#clserr').textContent=classSay(e);if(!e.say)console.warn('班級：',e&&(e.code||e.message))}}
$('#clsb').onclick=()=>{snd.init();snd.tick(.3);openCls()};
$('#cls').addEventListener('submit',e=>{e.preventDefault();snd.init();const v=e.target.querySelector('input').value,k=e.target.dataset.f;
 if(k==='new')clsDo(()=>createClass(v),()=>`「${CLOUD.mine.name}」成立了！把代碼傳給同學吧`);else if(k==='join')clsDo(()=>joinClass(v),()=>`加入「${CLOUD.mine.name}」了！`);else clsDo(()=>renameClass(v),()=>`班名改成「${CLOUD.mine.name}」了`)});
$('#cls').addEventListener('click',e=>{if(e.target.id==='cls')return closeCls();const t=e.target.closest('button');if(!t||t.closest('form'))return;const c=t.dataset.c;snd.init();snd.tick(.3);
 if(t.id==='clsx')return closeCls();if(CLS.busy)return;
 if(t.dataset.j)return clsDo(()=>joinClass(t.dataset.j),()=>`加入「${CLOUD.mine.name}」了！`);
 if(t.dataset.p){const on=t.dataset.on==='1',n=t.parentNode.querySelector('b').textContent;return clsDo(()=>setPrefect(t.dataset.p,on),()=>on?`${n} 當上風紀股長了！`:`解除了 ${n} 的風紀股長`)}
 if(c==='leave')return clsDo(leaveClass,()=>'已經離開班級');
 if(c==='copy'){const s=SAVE.classId,ok=()=>{t.textContent='已複製！';setTimeout(()=>t.textContent='複製班級代碼',1600)},no=()=>{const g=getSelection(),r=document.createRange();r.selectNodeContents($('#cplate code'));g.removeAllRanges();g.addRange(r);$('#clserr').textContent='請長按代碼複製'};try{navigator.clipboard.writeText(s).then(ok,no)}catch(x){no()}return}
 if(c==='askleave'&&!classCanLeave()){$('#clserr').textContent='這個月已經換過班了，下個月才能再換';return}
 if(c){CLS.ask=c==='askleave'?'leave':c==='rename'?'rename':'';clsShow();const f=$('#clsm input')||$('#clsm [data-c]');if(f)f.focus({preventScroll:true})}});
$('#cls').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')closeCls()});
/* 升班／降班橫幅：等整場結束的畫面出來才跳，點一下就收起來 */
let tierQ=null,tierT=0;
function tierTell(r){if(!r||r.tierChange==='NONE')return;tierQ=r;tierTry()}
function tierTry(){
 clearTimeout(tierT);if(!tierQ)return;if(!CLOUD.user){tierQ=null;return}if($('#over').hidden&&$('#menu').hidden||!$('#pack').hidden){tierT=setTimeout(tierTry,250);return}
 const r=tierQ,up=r.tierChange==='UP',e=$('#tierup'),top=r.newTier.id==='model',fall=r.oldTier.id==='model';tierQ=null;e.className=(up?'up':'down')+(top?' top':'')+(fall?' fall':'');
 e.innerHTML=`<div class="tub"><h2>${ico(top?'cup':up?'party':'warn')}${top?'登頂全校模範班！':fall?'跌出前 3<br>班級降級！':up?'恭喜升班！':'班級降級！'}</h2><p><span class="tf" data-t="${r.oldTier.id}">${ico(r.oldTier.icon)}${r.oldTier.name}</span><b aria-hidden="true">➜</b><span class="tf" data-t="${r.newTier.id}">${ico(r.newTier.icon)}${r.newTier.name}</span></p>${top?`<small>全服第 ${r.serverRank} 名</small>`:''}${up?'':`<small>${fall?`目前：${r.newTier.name}。`:''}快找班上同學一起打回來！</small><i class="tux" aria-hidden="true"></i>`}</div>`+(up&&!calm?Array.from({length:lowEnd?26:48},(_,i)=>`<i class="tuc" style="left:${50+(Math.random()-.5)*30}%;--x:${((Math.random()-.5)*90).toFixed(1)}vw;--y:${(-18-Math.random()*46).toFixed(1)}vh;--r:${(Math.random()*1400-700)|0}deg;--d:${(Math.random()*.25).toFixed(2)}s;background:${['#ffc93d','#e2402f','#19b8e0','#7a48b8','#fff6da'][i%5]}"></i>`).join(''):'');
 e.hidden=false;if(up)snd.cheer(1);else{snd.timeoutBuzzer();snd.redpen(4)}clearTimeout(tierT);tierT=setTimeout(tierOff,up?4200:4600)}
function tierOff(){clearTimeout(tierT);$('#tierup').hidden=true}
$('#tierup').onclick=tierOff;
/* ═════════【班級】結束 ═════════ */
/* 登出：先把進度存完；真的存不上去才問 */
$('#mout').onclick=async()=>{const b=$('#mout');if(net()){NET.leave();OL.exit()}b.disabled=true;b.textContent='存檔中';let ok=true;try{ok=await logout(b.dataset.sure==='1')}catch(e){ok=false}b.disabled=false;
 if(ok){b.textContent='登出';delete b.dataset.sure}else{b.dataset.sure='1';b.textContent='仍要登出';toast('還有進度沒存上雲端，現在登出會不見');setTimeout(()=>{b.textContent='登出';delete b.dataset.sure},6000)}};
/* 登入閘門 */
let gateAv='captain',gateUp=false;
const gateTab=up=>{gateUp=up;$('#gate').dataset.v=up?'up':'in';$('#gtin').setAttribute('aria-pressed',!up);$('#gtup').setAttribute('aria-pressed',up);$('#gpw').autocomplete=up?'new-password':'current-password';$('#ggo').textContent=up?'註冊並開始':'登入';$('#gerr').textContent='';$('#gold').hidden=!(up&&oldProgress())};
const gateBusy=t=>{$('#gform').inert=!!t;$('#ggo').disabled=!!t;$('#gate .gtabs').inert=!!t;$('#gwait').textContent=t||''};
function gateShow(e){
 drop(false);G.live=false;G.paused=true;$('#avbox').hidden=true;$('#gacha').hidden=true;$('#col').hidden=$('#pack').hidden=true;$('#cls').hidden=true;classWatch(null);$('#gate').hidden=false;$('#hud').inert=$('#stage').inert=true;gateBusy('');if(!$('#gavs').firstChild)avGrid($('#gavs'),gateAv);
 $('#gerr').textContent=e?cloudSay(e):'';if(matchMedia('(hover:hover)').matches)$('#gmail').focus({preventScroll:true})}
/* 換成剛登入（或雲端比較新）的那份存檔，畫面全部重來 */
function applySave(){
 $('#cls').hidden=true;$('#col').hidden=$('#pack').hidden=$('#avbox').hidden=true;PK.skip='';
 if(net()||NET.state!=='off'){NET.leave();if(net())OL.exit()}loadGame(SAVE.game);G.live=false;UI.who=0;UI.fxv=null;UI.pane='pick';legal();if(seasonCheck())writeSave();/*【段位】*/G.view0?setView(G.view0):setView(VIEW0);Object.assign(VW,VT);
 snd.setMute(snd.mute);$('#mute').setAttribute('aria-pressed',snd.mute);$('#rules').checked=G.rules;$('#vhint').hidden=!!G.hint;openMenu();hud();seasonTell()}
CLOUD.on=(ev,x)=>{
 if(ev==='state')meCard();
 else if(ev==='gate'){if(net()||NET.state!=='off'){NET.leave();if(net())OL.exit()}gateShow(x)}
 else if(ev==='in'){$('#gate').hidden=true;$('#gpw').value='';$('#hud').inert=$('#stage').inert=false;gateBusy('');applySave();classLoad().then(sidFresh);/*【班級】*/fromInvite()}
 else if(ev==='conflict'){applySave();toast('別的裝置有更新的進度，已經換成最新的')}};
$('#gtin').onclick=()=>gateTab(false);$('#gtup').onclick=()=>gateTab(true);avBind($('#gavs'),id=>{gateAv=id});
$('#gate').addEventListener('keydown',e=>e.stopPropagation());
$('#gform').addEventListener('submit',async e=>{e.preventDefault();$('#gerr').textContent='';const m=$('#gmail').value,p=$('#gpw').value;gateBusy(gateUp?'正在建立帳號…':'正在登入…');
 try{if(gateUp)await register(m,p,$('#gnick').value,gateAv);else await login(m,p)}catch(x){gateBusy('');$('#gerr').textContent=cloudSay(x)}});
/* ═════════【雲端】【頭像】結束 ═════════ */
