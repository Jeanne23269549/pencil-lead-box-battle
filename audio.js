/* audio.js ─ 所有聲音都用 Web Audio 即時合成，沒有音檔 */
'use strict';
const slideKind=()=>{for(const b of G.b)if(!b.dead&&b.zn&&b.zn.sound&&(b.vx||b.vy))return b.zn.sound;return MAP&&MAP.sound||'wood'};

/* ───────── 音效（Web Audio 合成） ───────── */
const snd={ctx:null,mute:false,
 init(){
  if(this.ctx){if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});return}
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  try{const c=this.ctx=new C();this.out=c.createGain();this.out.gain.value=this.mute?0:.8;
   const lim=c.createDynamicsCompressor();this.out.connect(lim).connect(c.destination);
   const n=this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate),d=n.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=R()*2-1;
   const s=c.createBufferSource(),f=c.createBiquadFilter(),g=this.slideG=c.createGain();s.buffer=n;s.loop=true;f.type='bandpass';f.Q.value=.8;f.frequency.value=1500;g.gain.value=0;this.slideF=f;s.connect(f).connect(g).connect(this.out);s.start();
  }catch(e){this.ctx=null}},
 setMute(m){this.mute=m;if(this.ctx)this.out.gain.setTargetAtTime(m?0:.8,this.ctx.currentTime,.02)},
 tone(f0,f1,t,vol,type='sine',at=0){const c=this.ctx;if(!c)return;const s=c.currentTime+at,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f0,s);o.frequency.exponentialRampToValueAtTime(Math.max(f1,20),s+t);
  g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(vol,s+.003);g.gain.exponentialRampToValueAtTime(.0001,s+t);o.connect(g).connect(this.out);o.start(s);o.stop(s+t+.03)},
 burst(freq,q,t,vol,at=0,type='bandpass',att=.001){const c=this.ctx;if(!c)return;const s=c.currentTime+at,b=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();b.buffer=this.noise;b.loop=true;f.type=type;f.frequency.value=freq;f.Q.value=q;
  g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(vol,s+att);g.gain.exponentialRampToValueAtTime(.0001,s+t);b.connect(f).connect(g).connect(this.out);b.start(s,R()*1.5);b.stop(s+t+.03)},
 slide(v,w){if(!this.ctx)return;const M=SLIDES[slideKind()]||SLIDES.wood,k=clamp((v+Math.abs(w)*28)/1200,0,1),t=this.ctx.currentTime;if(this.sm!==M){this.sm=M;this.slideF.type=M.t;this.slideF.Q.value=M.q}this.slideG.gain.setTargetAtTime(k*M.g*(1-M.j*R()),t,.03);this.slideF.frequency.setTargetAtTime(M.f+k*M.k,t,.04)},
 clack(k,metal){this.burst(2600+R()*700,1.4,.05,.25+.75*k);this.burst(5200,1,.025,.5*k+.1);this.tone(1750+R()*250,1200,.05,.1+.3*k,'triangle');this.tone(420,190,.09,.12+.5*k);
  for(let i=0;i<3+k*5;i++)this.burst(3800+R()*2600,5,.022,(.06+.22*k)*R(),.02+i*.017+R()*.01);
  if(metal){this.tone(2310,2290,.35,.06+.12*k);this.tone(3470,3440,.22,.04+.08*k)}},
 thud(k){this.tone(170,62,.17,.3+.6*k);this.burst(320,.8,.08,.25+.4*k,0,'lowpass')},
 cliff(){const c=this.ctx;if(!c)return;const s=c.currentTime,o=c.createOscillator(),l=c.createOscillator(),d=c.createGain(),g=c.createGain(),f=c.createBiquadFilter(); // 懸崖晃動：低沉的顫音＋心跳＋木頭嘎吱
  o.type='sawtooth';o.frequency.setValueAtTime(58,s);o.frequency.linearRampToValueAtTime(46,s+.85);l.frequency.value=7.5;d.gain.value=9;l.connect(d).connect(o.frequency);f.type='lowpass';f.frequency.value=240;
  g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(.62,s+.1);g.gain.setValueAtTime(.62,s+.6);g.gain.exponentialRampToValueAtTime(.0001,s+.95);o.connect(f).connect(g).connect(this.out);o.start(s);l.start(s);o.stop(s+1);l.stop(s+1);
  for(const t of[0,.4])this.tone(64,38,.2,.75,'sine',t);for(const t of[.12,.34,.58])this.tone(250+R()*60,170,.14,.07,'sawtooth',t)},
 redpen(n=3){for(let i=0;i<n;i++){const t=i*.085;this.burst(3400+R()*1400,1.6,.075,.34,t,'bandpass',.018);this.burst(6200,2.4,.05,.14,t+.01,'bandpass',.015)}this.tone(1500,900,.03,.12,'triangle',n*.085)}, // 紅筆批改：唰唰唰
 /*【鴿子】flap=1 拍翅膀飛走或降落，0 只有咕咕聲 */
 pigeonCoo(flap=0){if(flap){for(let i=0;i<9;i++)this.burst(520+R()*260,.8,.075,.5*(1-i*.07),i*.085,'bandpass',.012);this.burst(2400,.6,.5,.12,.02,'highpass',.1);return}
  for(const[at,f,t,v]of[[0,300,.16,.3],[.2,395,.34,.36]]){this.tone(f,f*.82,t,v,'triangle',at);this.tone(f*2.02,f*1.66,t*.8,v*.18,'sine',at);for(let i=0;i<4;i++)this.tone(f*1.06,f*.9,.05,v*.28,'triangle',at+.02+i*t*.22)}},
 /*【巨手】低沉巨響：整張桌子被拍下去 */
 giantHandSlam(){this.tone(96,26,.7,1);this.tone(58,22,.95,.9,'sine',.02);this.burst(180,.7,.34,1,0,'lowpass');this.burst(1300,.8,.09,.8);this.burst(420,.9,.26,.6,.05);for(let i=0;i<9;i++)this.burst(1800+R()*2600,5,.04,.3*(1-i*.08),.12+i*.05+R()*.03)},
 stamp(){this.tone(130,44,.26,1);this.burst(260,.8,.12,.9,0,'lowpass');this.burst(2100,.9,.05,.4);this.burst(700,1.2,.16,.2,.13)}, // 蓋印章
 creak(){this.tone(310,190,.22,.16,'sawtooth');this.tone(420,260,.16,.1,'sawtooth',.13);this.burst(900,5,.2,.22)}, // 掛在桌邊的嘎吱聲
 clang(k){for(const[f,t,v]of[[523,1.3,.2],[1318,1.1,.16],[2217,.8,.1],[3520,.5,.07]])this.tone(f,f*.995,t,v*(.4+.8*k));this.burst(4200,3,.05,.3+.4*k);this.tone(150,90,.12,.3*k+.1)}, // 黃銅砝碼「噹」
 /* 新場地的撞擊聲：k = 撞擊力道 0～1 */
 bottle(k){for(const[f,t,v]of[[1240,.5,.16],[2630,.38,.13],[4180,.24,.08],[6120,.12,.05]])this.tone(f*(.97+R()*.06),f*.96,t,v*(.4+.8*k));this.tone(330,240,.12,.22*k+.05);this.burst(5600,3,.05,.3+.4*k)}, // 酒瓶：清脆、帶一點瓶身共鳴
 can(k){this.tone(610,430,.13,.2+.25*k,'triangle');this.tone(1460,1180,.2,.1+.14*k,'square');this.tone(2890,2700,.24,.05+.09*k);for(let i=0;i<3+k*3;i++)this.burst(2400+R()*2200,7,.05,(.14+.3*k)*(1-i*.15),i*.022)}, // 鋁罐：空心、薄薄的金屬
 mic(k){this.tone(150,58,.2,.5+.5*k);this.burst(420,.8,.12,.5+.4*k,0,'lowpass');if(k>.22){this.tone(196,202,.75,.06+.1*k,'sine',.07);this.tone(392,408,.6,.03+.05*k,'sine',.12)}}, // 麥克風：悶響，撞大力時帶低沉迴授
 tile(k){this.tone(2050+R()*500,1500,.045,.2+.35*k,'triangle');this.burst(3100,3.2,.035,.4+.5*k);this.burst(1500,2,.05,.25+.3*k,.004);if(k>.15)this.burst(2700+R()*900,4,.03,.25*k+.08,.035+R()*.03)}, // 麻將牌：短、硬、喀喀聲
 keys(k){for(let i=0;i<4+k*5;i++){this.burst(2300+R()*1800,5,.022,.18+.3*k*R(),i*.017+R()*.01)}this.tone(140,80,.09,.2+.3*k)}, // 機械鍵盤
 china(k){for(const[f,t,v]of[[1760,.42,.14],[3080,.3,.1],[4700,.18,.06]])this.tone(f,f*.99,t,v*(.45+.8*k));this.burst(4300,2.5,.03,.3+.4*k)}, // 瓷器
 leather(k){this.tone(210,95,.15,.4+.4*k);this.burst(700,1.1,.07,.3+.3*k);this.tone(520,980,.1,.08+.1*k)}, // 皮革骰盅
 boing(k){this.tone(880,2350,.16,.12+.14*k);this.tone(3136,3120,.5,.05+.07*k)}, // 玻璃培養皿彈開
 ting(k){this.tone(1870,1850,.4,.05+.12*k);this.tone(2790,2770,.25,.03+.08*k)},
 whoosh(){this.burst(420,.9,.5,.5,.1,'bandpass',.3);this.burst(1500,.7,.35,.28,.16,'bandpass',.22);this.tone(70,38,.6,.7,'sine',.02)},
 hitBook(k=.6){this.tone(150,52,.17,.45+.5*k);this.tone(92,44,.22,.4*k+.15,'sine',.045);this.burst(260,.8,.12,.5+.4*k,0,'lowpass');this.burst(900,.9,.06,.22+.2*k,.012)}, // 撞課本：悶厚的「噗咚」
 paperScatter(){this.burst(2600,.7,.09,.7);for(let i=0;i<20;i++){const t=.02+Math.pow(R(),1.4)*.5;this.burst(2200+R()*4200,1.3,.045+R()*.05,(.34-.4*t)*(.5+R()*.6),t,'bandpass',.008)}this.burst(5200,.6,.42,.2,.05,'highpass',.06)}, // 紙張炸開：「嘩啦」
 combo(n=1){const f=523.25*Math.pow(2,(Math.min(n,25)-1)/12);this.tone(f,f,.2,.2,'square');this.tone(f*2,f*2,.26,.16,'triangle');this.tone(f*3,f*2.98,.12,.07);this.burst(5200,5,.03,.28)}, // 連擊：彈珠檯叮一聲，每多一下高半音
 awake(){this.tone(110,440,.42,.3,'sawtooth');this.tone(220,880,.4,.16,'square',.05);for(let i=0;i<7;i++)this.burst(3600+R()*3000,7,.025,.3,.02+i*.04)}, // 覺醒：斷芯聲＋往上衝
 rewind(){for(let i=0;i<7;i++)this.tone(900+i*190,1500+i*210,.035,.09,'square',i*.032);this.burst(2600,1.4,.26,.3,0,'bandpass',.06)}, // 倒帶
 beat(){this.tone(62,40,.2,.7);this.tone(58,38,.22,.5,'sine',.24)},
 /* 每手限時：n = 剩幾秒，最後一秒音調較高 */
 timerTick(n=3){const f=n<=1?1480:1050;this.tone(f,f,.09,.3,'square');this.tone(f*2,f*2,.06,.12,'sine');this.burst(4200,5,.015,.2)},
 whooshSteer(k=1){this.burst(1500+R()*500,.7,.2,.16*k,0,'bandpass',.05);this.burst(4200,.6,.14,.07*k,.02,'highpass',.04)}, // 微調方向：輕輕的噴氣
 timeoutBuzzer(){for(const[f,v]of[[146,.34],[149,.3],[73,.4]])this.tone(f,f*.93,.62,v,'sawtooth');this.burst(300,.8,.5,.22,0,'lowpass')}, // 嘟—！
 /* 福利社拉霸機 */
 slotPull(){this.burst(1500,2.4,.05,.7);this.tone(240,120,.12,.5,'square');for(let i=0;i<5;i++)this.burst(2600-i*170,6,.03,.42,.07+i*.038);this.tone(150,70,.16,.6,'sine',.27);this.burst(900,1.4,.07,.6,.27)}, // 拉桿：咔、噠噠噠、到底
 slotTick(p=0){const f=1750+p*420+R()*60;this.tone(f,f*.97,.028,.075,'square');this.burst(4300,6,.014,.09)}, // 轉輪滾動：高頻滴滴
 slotStop(i=0){this.tone(150-i*8,46,.24,.95);this.burst(240,.9,.11,.8,0,'lowpass');this.burst(1900,2.4,.035,.4);this.tone(520+i*120,500+i*120,.09,.12,'triangle',.012)}, // 單軸停下：咚
 slotJackpot(big=false){const N=big?[523,659,784,1047,1319,1568,2093]:[523,659,784,1047];N.forEach((f,i)=>{this.tone(f,f,.2,.15,'square',i*.085);this.tone(f*2,f*2,.16,.05,'triangle',i*.085)});
  const t=N.length*.085;for(const f of big?[1047,1319,1568,2093]:[784,1047,1319])this.tone(f,f,big?1.1:.6,.12,'triangle',t);for(let i=0;i<(big?14:6);i++)this.burst(5200+R()*3000,7,.07,.14,t+i*.055)}, // 中獎：往上爬的和弦
 /*【補給包】撕開紙袋：先悶悶一扯，再「唰——」一路撕開，最後亮晶晶 */
 openPack(){this.tone(190,70,.12,.5);this.burst(700,.9,.09,.6);for(let i=0;i<16;i++)this.burst(1500+i*230+R()*500,1.6,.035,.5*(.6+R()*.4),.04+i*.017,'bandpass',.004);this.burst(3000,.6,.34,.42,.05,'highpass',.03);[784,1047,1319,1568].forEach((f,i)=>{this.tone(f,f,.22,.13,'square',.36+i*.065);this.tone(f*2,f*2,.18,.05,'triangle',.36+i*.065)});for(let i=0;i<8;i++)this.burst(5400+R()*2600,7,.06,.13,.42+i*.05)},
 coin(){[988,1319,1760].forEach((f,i)=>this.tone(f,f,.16,.09,'square',.04+i*.07))},
 rain(on){const c=this.ctx;if(!c||!on&&!this.rg||on===this.ro)return;this.ro=on;if(!this.rg){const s=c.createBufferSource(),f=c.createBiquadFilter(),h=c.createBiquadFilter();s.buffer=this.noise;s.loop=true;f.type='lowpass';f.frequency.value=4200;h.type='highpass';h.frequency.value=700;this.rg=c.createGain();this.rg.gain.value=0;s.connect(f).connect(h).connect(this.rg).connect(this.out);s.start()}this.rg.gain.setTargetAtTime(on?.055:0,c.currentTime,.4)},
/* ── 教室環境音 ── kind：0 不播、1 只有電風扇、2 教室（電風扇＋偶爾的下課嬉鬧聲）；duck：目前剩幾成音量 */
 room(kind,duck=1){
  const c=this.ctx;if(!c||!kind&&!this.am)return;const t=c.currentTime,A=AMBIENCE;
  if(!this.am){
   const am=this.am=c.createGain(),fan=this.amFan=c.createGain(),src=c.createBufferSource(),lp=c.createBiquadFilter(),bp=c.createBiquadFilter(),blade=c.createGain(),lfo=c.createOscillator(),ld=c.createGain(),sway=c.createOscillator(),sd=c.createGain(),hum=c.createOscillator(),hg=c.createGain();
   am.gain.value=0;am.connect(this.out);fan.gain.value=A.fan;fan.connect(am);
   src.buffer=this.noise;src.loop=true;src.playbackRate.value=.7;lp.type='lowpass';lp.frequency.value=620;bp.type='peaking';bp.frequency.value=210;bp.Q.value=.8;bp.gain.value=9;blade.gain.value=.75;src.connect(lp).connect(bp).connect(blade).connect(fan); // 風聲
   lfo.frequency.value=5.2;ld.gain.value=.2;lfo.connect(ld).connect(blade.gain);sway.frequency.value=.09;sd.gain.value=150;sway.connect(sd).connect(lp.frequency); // 扇葉的節奏、擺頭時忽遠忽近
   hum.type='triangle';hum.frequency.value=118;hg.gain.value=.16;hum.connect(hg).connect(fan);for(const o of[src,lfo,sway,hum])o.start(); // 馬達嗡嗡聲
   this.kidAt=t+8+Math.random()*12}
  const v=kind?duck:0;if(v!==this.amV){this.amV=v;this.am.gain.setTargetAtTime(v,t,kind?.5:.15)}
  if(kind===2&&t>this.kidAt){this.kids();this.kidAt=t+A.gap[0]+Math.random()*(A.gap[1]-A.gap[0])}},
 /* 操場傳來的嬉鬧聲：好幾個模糊的童聲疊在一起，隔著窗戶悶悶的，聽不出內容 */
 kids(){
  const c=this.ctx;if(!c||!this.am)return 0;const r=Math.random,t0=c.currentTime+.05,L=5+r()*3.5,g=c.createGain(),wall=c.createBiquadFilter(),hp=c.createBiquadFilter(),dl=c.createDelay(.6),fb=c.createGain(),pan=c.createStereoPanner?c.createStereoPanner():null;
  g.gain.setValueAtTime(.0001,t0);g.gain.linearRampToValueAtTime(AMBIENCE.kids,t0+L*.35);g.gain.setValueAtTime(AMBIENCE.kids,t0+L*.6);g.gain.linearRampToValueAtTime(.0001,t0+L);
  wall.type='lowpass';wall.frequency.value=1250;hp.type='highpass';hp.frequency.value=320;dl.delayTime.value=.17;fb.gain.value=.36;hp.connect(wall);wall.connect(g);wall.connect(dl);dl.connect(fb).connect(dl);dl.connect(g);if(pan){pan.pan.value=r()*1.2-.6;g.connect(pan).connect(this.am)}else g.connect(this.am);
  for(let i=0;i<8;i++){const o=c.createOscillator(),f1=c.createBiquadFilter(),e=c.createGain(),b=300+r()*260;let t=t0+r()*1.6;o.type='sawtooth';f1.type='bandpass';f1.Q.value=3;e.gain.value=0;o.connect(f1).connect(e).connect(hp);o.frequency.setValueAtTime(b,t0);
   while(t<t0+L-.3){const n=1+(r()*5|0),up=r()<.25;for(let k=0;k<n&&t<t0+L-.3;k++){const d=.09+r()*.13,p=b*(up?1.5:1)*(.85+r()*.45);o.frequency.setTargetAtTime(p,t,.02);o.frequency.setTargetAtTime(p*(.8+r()*.35),t+d*.5,.04);f1.frequency.setTargetAtTime(600+r()*1100,t,.02);e.gain.setTargetAtTime(.22+r()*.4,t,.018);e.gain.setTargetAtTime(0,t+d,.03);t+=d+.04+r()*.07}t+=.25+r()*1.1}
   o.start(t0);o.stop(t0+L+.2)}
  setTimeout(()=>{try{g.disconnect();if(pan)pan.disconnect()}catch(_){}},(L+2)*1000);return L},
 tick(k){this.burst(3300,3,.035,.15+.5*k);this.tone(980,700,.06,.08+.2*k,'triangle')},
 over(k){this.tone(130+k*40,520+k*620,.2+k*.16,.26+k*.3,'sawtooth');this.burst(900+k*900,.8,.22+k*.16,.2+k*.5,0,'bandpass',.02);if(k)this.tone(90,42,.26,.5+k*.4)}, // 暴衝：引擎拉轉
 skid(k){this.burst(1900+R()*1300,11,.1,.09+.16*k)}, // 輪胎打滑
 flick(k){this.burst(1200+k*1500,.7,.13,.12+.3*k,0,'bandpass',.02);this.tone(300,900,.05,.08+.1*k,'triangle')},
 scatter(at=0){for(let i=0;i<34;i++)this.burst(4200+R()*4200,8,.02+R()*.02,.05+R()*.22,at+Math.pow(R(),1.7)*.9);this.tone(1400,500,.07,.35,'square',at);this.burst(2300,1.5,.09,.8,at)},
 fall(){this.tone(1150,130,.62,.24,'triangle');this.tone(110,42,.24,.95,'sine',.62);this.burst(500,.7,.13,.75,.62,'lowpass');this.burst(3000,2,.05,.4,.63)},
 cheer(big){const n=big?5:3;[523,659,784,1047,1319].slice(0,n).forEach((f,i)=>{this.tone(f,f,.24,.13,'square',.1+i*.11);this.tone(f*2,f*2,.18,.05,'triangle',.1+i*.11)});
  const L=big?2.3:1.2;this.burst(1050,.8,L,.34,.15,'bandpass',.25);this.burst(1900,1.1,L*.85,.2,.2,'bandpass',.3);
  for(let i=0;i<(big?16:7);i++)this.tone(rnd(300,520),rnd(520,820),rnd(.3,.65),.028,'sawtooth',.15+R()*L*.5);
  for(let i=0;i<(big?46:18);i++)this.burst(rnd(1400,2600),1.2,.03,.12*R(),.2+R()*L)}};
/* ───────── 技能音效（全部即時合成） ───────── */
const SKSND={
 press(s){s.tone(120,34,.7,.95);s.tone(60,30,.8,.7,'sawtooth');s.burst(160,.7,.6,.8,0,'lowpass',.02);s.burst(900,.6,.3,.2,.05)}, // 重壓低音轟鳴
 top(s){for(let i=0;i<9;i++)s.tone(620+i*150,760+i*170,.085,.11,'triangle',i*.055);s.tone(500,2100,.62,.16,'sawtooth');s.burst(3200,2.5,.6,.22,.05,'bandpass',.3)}, // 陀螺高頻旋轉
 metal(s){for(const[f,v]of[[196,.3],[523,.16],[1318,.14],[2093,.1],[2794,.06]])s.tone(f,f*.985,.95,v);s.tone(90,45,.3,.6);s.burst(5200,3,.12,.3)},
 slap(s){s.tone(150,38,.34,1);s.tone(74,30,.55,.95);s.burst(420,.6,.16,1,0,'lowpass');s.burst(1900,.8,.07,.9);for(let i=0;i<16;i++)s.burst(1400+R()*3600,4,.03,.12+R()*.2,.09+Math.pow(R(),1.5)*.7);s.tone(120,60,.2,.35,'sine',.24)}, // 拍桌＋桌上東西亂跳
 laser(s){s.tone(1900,320,.28,.22,'square');s.tone(2600,900,.16,.12,'sawtooth',.03)},
 ghost(s){s.tone(300,760,.6,.18);s.tone(306,744,.6,.18);s.burst(1100,3,.6,.2,0,'bandpass',.3)},
 cash(s){s.tone(1319,1319,.09,.2,'square');s.tone(1760,1760,.3,.2,'square',.09);s.burst(6000,2,.05,.4)},
 double(s){s.tone(180,60,.16,.7);s.tone(180,60,.16,.7,'sine',.15);s.burst(1500,1,.08,.4);s.burst(1500,1,.08,.4,.15)},
 dash(s){s.burst(700,.8,.42,.55,0,'bandpass',.16);s.tone(260,1100,.34,.2,'sawtooth')},
 boing(s){s.tone(180,720,.16,.4);s.tone(720,240,.22,.32,'sine',.15);s.tone(300,900,.14,.22,'sine',.34)},
 spray(s){s.burst(5200,.8,.55,.4,0,'highpass',.05);for(let i=0;i<4;i++)s.tone(900,700,.03,.12,'square',i*.05)},
 erase(s){for(let i=0;i<6;i++)s.burst(1500+i%2*700,1.6,.09,.34,i*.085,'bandpass',.03);s.tone(784,1175,.28,.14,'sine',.42)},
 burst(s){for(let i=0;i<26;i++)s.burst(3000+R()*4000,6,.03,.3*R()+.08,Math.pow(R(),1.4)*.32);s.tone(240,60,.22,.8);s.burst(1200,.6,.14,.7)},
 lotto(s){[523,659,784,988,1175,1319,1568].forEach((f,i)=>s.tone(f,f,.07,.15,'square',i*.055));s.tone(2093,2093,.3,.16,'square',.42)},
 grind(s){s.tone(140,90,.6,.35,'sawtooth');for(let i=0;i<8;i++)s.burst(700+R()*900,5,.07,.3,i*.065)},
 gold(s){s.tone(420,1260,.6,.2);s.tone(630,1890,.6,.14,'triangle');s.tone(70,130,.6,.5)}};
snd.skill=function(k){if(this.ctx&&SKSND[k])SKSND[k](this)};

/* ───────── 防爆音：同一種碰撞音 40 毫秒內只響一次，不同種類互不影響 ───────── */
const HIT_COOLDOWN=40; // 毫秒
for(const n of['clack','thud','tick','ting','clang','bottle','can','mic','tile','keys','china','leather','boing','skid','combo','hitBook','paperScatter']){
 const play=snd[n];let last=-1e9;snd[n]=function(...a){const t=performance.now();if(t-last<HIT_COOLDOWN)return;last=t;return play.apply(this,a)}}
