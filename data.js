/* data.js ─ 所有可以調的數值都在這裡。改完存檔，回瀏覽器重新整理就會生效。
 *
 * 想改什麼，用編輯器的搜尋（Ctrl+F）找這些名字：
 *   LEAD_BOX_TYPES  20 款筆芯盒的重量、速度、彈性、結構
 *   SKILLS          20 招技能的名稱、消耗、效果      SP     能量怎麼累積
 *   PARTS           五部位零件的效果與價錢            HAND／PIGEON  巨手與鴿子
 *   MAPS            19 張桌子的摩擦力、彈性、文具    OB     每種文具的彈性與重量
 *   EDGE            桌邊多容易掉下去                 CLIFF  懸崖慢動作
 *   STYLE           紅筆評語的文字與門檻             OVER   超過 100% 力道多會亂跑
 *
 * 小提醒：只改數字或引號裡的文字，逗號、括號、引號要留著。改之前先複製一份備份。
 */
'use strict';
const $=s=>document.querySelector(s), TAU=Math.PI*2;
let RNG=Math.random;const R=()=>RNG(); // 【線上對戰】亂數改成可以抽換，雙方才能擲出一樣的結果；本機仍是 Math.random
const clamp=(v,a,b)=>v<a?a:v>b?b:v, rnd=(a,b)=>a+R()*(b-a);

/* ───────── 筆芯盒圖鑑：20 款 ───────── */
const PCOL=['#2b8fb3','#c93b34'];
const GRAV=780, STEP=1/600;
/* 香蕉球彎度：順時針旋轉往右拐、逆時針往左拐。調大彎得更兇，0 = 只剩摩擦力造成的偏移 */
const MAGNUS_COEFF=.04;
/* 射出後微調：time 能量能撐幾秒、turn 轉向加速度、spin 額外自旋、min 低於這個速度就不能微調 */
const STEER={time:.6,turn:400,spin:9,min:190};
const KINDS=['平衡型','速度型','重坦型','特殊型'];
/* s=外形(box/cap/pen) w,h=尺寸 m=重量 v=最大初速 e=彈性 hp=結構 mu=底部摩擦 skill=專屬技能代號（內容在 SKILLS） star=選角最上方的首發款 */
const LEAD_BOX_TYPES=[
 {id:'classic_2b',n:'經典透明 2B',   g:0,s:'box',w:132,h:46,m:1,   v:950, e:.5, hp:110,mu:1,  p:'clear',body:'#2f7fe0',cap:'#1c58b8',t:'2B',skill:'press',star:1},
 {id:'classic_hb',n:'經典透明 HB',   g:0,s:'box',w:132,h:46,m:1.06,v:930, e:.48,hp:106,mu:1,  p:'clear',body:'#f08322',cap:'#d8640c',t:'HB',skill:'ruler'},
 {id:'frost_slim',n:'霧面極簡款',     g:0,s:'box',w:132,h:44,m:.95, v:970, e:.5, hp:107, mu:.97,p:'frost',body:'#dfe3e6',cap:'#f6f8f9',skill:'ghost'},
 {id:'coop_10',n:'福利社十元款',   g:0,s:'box',w:128,h:42,m:0.86, v:1010, e:.56,hp:102, mu:1,  p:'budget',body:'#d9c777',cap:'#d8322c',skill:'twice'},
 {id:'exam_double',n:'段考膠帶雙拼',   g:0,s:'box',w:130,h:80,m:1.32,v:800, e:.42,hp:112,mu:1,  p:'double',body:'#2f7fe0',cap:'#1c58b8',t:'2B',skill:'echo'},
 {id:'stream_slide',n:'圓角流線滑蓋',   g:1,s:'cap',w:138,h:48,m:0.9, v:1090,e:.6, hp:98, mu:.92,p:'stream',body:'#8d959c',cap:'#f3f5f6',skill:'dash'},
 {id:'sniper_03',n:'0.3 極細狙擊',   g:1,s:'pen',w:164,h:28,m:0.76, v:1230,e:.5, hp:92, mu:.95,p:'pen',body:'#6fb3ea',cap:'#1f56b0',ld:'#3a3d45',skill:'pierce'},
 {id:'candy_neon',n:'糖果螢光透明',   g:1,s:'box',w:130,h:44,m:0.86,  v:1110,e:.8, hp:104, mu:.97,p:'clear',body:'#ff4f9e',cap:'#9be23a',t:'2B',lab:0,skill:'candy'},
 {id:'mini_spin',n:'迷你攜帶短盒',   g:1,s:'box',w:90, h:42,m:0.72, v:1210,e:.72,hp:104, mu:.97,p:'clear',body:'#26bcc0',cap:'#f6cf2e',t:'2B',skill:'top',star:1},
 {id:'skate_tape',n:'立可帶滑板改',   g:1,s:'box',w:138,h:60,m:1,   v:1030,e:.5, hp:92, mu:.8, p:'skate',body:'#c9d6e0',cap:'#f4f6f7',t:'2B',skill:'slick'},
 {id:'steel_box',n:'銀灰拉絲鐵盒',   g:2,s:'box',w:136,h:54,m:1.4, v:750, e:.3, hp:118,mu:1.02,p:'steel',body:'#b9bfc4',cap:'#cdd2d6',op:1,metal:1,skill:'magnet',star:1},
 {id:'heavy_20',n:'2.0 工程重型管', g:2,s:'cap',w:142,h:42,m:1.32, v:810, e:.36,hp:112,mu:.94,p:'tube',body:'#4a5058',cap:'#f0c02c',op:1,ld:'#111',skill:'roller'},
 {id:'twist_shell',n:'厚殼旋轉高身',   g:2,s:'box',w:140,h:50,m:1.36, v:815, e:.4, hp:116,mu:1,  p:'twist',body:'#26282c',cap:'#17181b',op:1,skill:'thorn'},
 {id:'eraser_armor',n:'橡皮擦武裝盒',   g:2,s:'box',w:132,h:68,m:1.3,v:815, e:.86,hp:114,mu:1.05,p:'armor',body:'#b9c9d6',cap:'#2b2d31',t:'2B',skill:'erase'},
 {id:'bulk_double',n:'雙層加厚大包裝', g:2,s:'box',w:140,h:66,m:1.6,   v:710, e:.34,hp:118,mu:1,  p:'bulk',body:'#c4d2dc',cap:'#e6edf1',skill:'burst'},
 {id:'rainbow_lead',n:'彩虹彩色筆芯盒', g:3,s:'box',w:132,h:48,m:.96, v:980, e:.66,hp:98, mu:1,  p:'rainbow',body:'#d6cdf0',cap:'#a678e0',ld:['#e23b3b','#f29a2e','#f2d338','#3bae57','#3a78dc','#8a4fd0'],skill:'rainbow'},
 {id:'battle_worn',n:'膠帶纏繞戰損款', g:3,s:'box',w:130,h:48,m:1.12,v:895, e:.4, hp:118,mu:1,  p:'worn',body:'#a9bccb',cap:'#c6d3dd',skill:'revenge'},
 {id:'name_tag',n:'貼滿姓名貼的本命盒',   g:3,s:'box',w:134,h:50,m:1,   v:960, e:.56,hp:112,mu:1,  p:'fan',body:'#f3e6cf',cap:'#e7cfae',op:1,skill:'teacher',star:1},
 {id:'rust_box',n:'生鏽舊鐵盒',     g:3,s:'box',w:142,h:62,m:1.44, v:735, e:.26,hp:100,mu:1.1,p:'rust',body:'#6d7f7a',cap:'#7d8d87',op:1,metal:1,skill:'rust'},
 {id:'gold_2b',n:'黃金限定 2B',    g:3,s:'box',w:134,h:46,m:1.36,v:850, e:.45,hp:102,mu:1,  p:'gold',body:'#e5b52f',cap:'#f3cf5a',op:1,metal:1,skill:'gold'}];

/* ═════════【零件】開始：五部位改造 ═════════
 * 每款筆芯盒各有 5 個部位，每個部位 0 原廠、1 進階、2 終極，用零用錢升級，買過就能自由切換。
 * PART_COST 是升到第 1、2 級的價錢。fx 是效果：沒寫的項目＝不改變
 *   m 重量倍率      mu 底部摩擦倍率   v 蓄力速度倍率   mg 弧線倍率     pw 蓄力上限倍率
 *   def 受傷倍率    kr 被撞飛的倍率   eg 桌緣支撐倍率  st 滑行微調倍率
 *   rt 撞文具後多保留幾成速度         shock 撞到敵人時的額外衝擊波     blade 1＝對課本城牆傷害加倍、更容易貫穿
 *   rgb 1＝發射時有紅綠藍殘影 */
const PART_COST=[0,20,50];
const PART0={m:1,mu:1,v:1,mg:1,pw:1,def:1,kr:1,eg:1,st:1,rt:0,shock:0,blade:0,rgb:0};
const PARTS=[
 {id:'cap',n:'蓋子',lv:[{n:'原廠蓋',d:'沒有加成'},{n:'絕緣膠帶',d:'重量 +10%，受傷 -15%',fx:{m:1.1,def:.85}},{n:'金屬彈簧蓋',d:'撞到敵人多一道衝擊波',fx:{shock:.3}}]},
 {id:'chassis',n:'底盤',lv:[{n:'原廠塑膠',d:'沒有加成'},{n:'立可白塗層',d:'摩擦 -20%，滑更遠',fx:{mu:.8}},{n:'止滑砂紙',d:'摩擦 +30%，桌邊更撐得住',fx:{mu:1.3,eg:1.7}}]},
 {id:'core',n:'筆芯配重',lv:[{n:'標準 2B',d:'沒有加成'},{n:'鋼芯重裝',d:'重量 +25%，更難被撞飛',fx:{m:1.25,kr:.75}},{n:'輕量空芯',d:'蓄力速度 +15%，弧線 +25%',fx:{v:1.15,mg:1.25}}]},
 {id:'corners',n:'邊角護甲',lv:[{n:'圓角',d:'沒有加成'},{n:'橡皮擦緩衝角',d:'撞文具彈開時少掉速',fx:{rt:.14}},{n:'刀片尖角',d:'對課本城牆傷害加倍，更易貫穿',fx:{blade:1}}]},
 {id:'booster',n:'推進尾翼',lv:[{n:'無改裝',d:'沒有加成'},{n:'紙飛機折翼',d:'滑行微調力道 +40%',fx:{st:1.4}},{n:'橡皮筋蓄能器',d:'蓄力上限 +12%，RGB 殘影',fx:{pw:1.12,rgb:1}}]}];
/* 把裝上的零件換算成一組效果；關掉 FEAT.parts 就全部當原廠 */
const partsOf=b=>{const o={...PART0};if(FEAT.parts)PARTS.forEach((P,i)=>{const f=P.lv[b.p[i]].fx;for(const k in f)o[k]=PART0[k]?o[k]*f[k]:f[k]});return o};
/* ═════════【零件】結束 ═════════ */
/* 傷害：衝量換算，速度型的尖銳撞擊較痛，重坦型較鈍 */
const SHARP=[1,1.3,.86,1];

/* ═════════ 專屬技能 ═════════
 * 新增技能的方法：
 *   1. 在 SKILLS 加一個物件；2. 把它的代號填到 LEAD_BOX_TYPES 那款的 skill。
 *
 * n     技能名稱          d    簡介（選角介面會顯示）      cost  消耗 SP（0～100）
 * when  'shot' 下一次發射生效，發射前可取消／'now' 立即生效
 * keep  'now' 技能的加成留到什麼時候：'round' = 對手下一手結束為止（不寫就是沒有持續加成）
 * mod   套在自己身上的數值，可寫物件或 me=>物件；欄位見下方 MOD0
 * hit   (me,yo,J,n) 這一手第一次撞到對手時的額外效果。電腦預演也會跑，只能改物理數值，不能放音效或特效
 * cast  (me,yo) 立即技能的效果。會讓盒子動起來的話回傳 true，遊戲會等大家停下再繼續
 * ai    局勢=>想用的程度 0～1，超過 .5 電腦就會用。局勢欄位見 aiView()
 * col   代表色            fx   特效種類（見 SKFX）          snd  音效代號（見 SKSND）
 */
const MOD0={
 fr:1,      // 桌面摩擦倍率
 vk:1,      // 發射初速倍率
 wk:1,      // 發射角速度倍率
 spin:0,    // 停下前至少維持的角速度（rad/s）
 dmg:1,     // 造成傷害倍率
 kb:1,      // 造成擊退倍率
 str:0,     // 1 = 上面兩項只在直線衝撞時有效
 mass:1,    // 質量倍率
 kbIn:1,    // 受到擊退的倍率
 hurtIn:1,  // 受到傷害的倍率
 sweep:0,   // 碰到對手時，額外向外掃飛的速度
 guard:0,   // 快掉下桌時自動煞停的次數
 rim:0,     // 在桌緣反彈的次數
 candy:0,   // 撞到障礙物會加速的次數
 ghost:0,   // 1 = 穿過障礙物
 flat:0,    // 1 = 不受地形影響
 far:0,     // 1 = 顯示完整落點預測
 dash:0,    // 變慢時再衝刺一次（相對初速的比例）
 echo:0,    // 第一次撞擊後補一次餘震（比例）
 slam:0,    // 停下時的震波強度
 thorn:0,   // 被撞時反彈給對手的比例
 norec:0,   // 1 = 撞到對手後自己不會被彈回
 extra:0};  // 這一手結束後再出手一次
const SKILLS={
 /* ── 平衡型 ── */
 press:{n:'穩定重壓',d:'這一手桌面摩擦減半，直線衝撞的擊退和傷害 +35%',cost:60,when:'shot',mod:{fr:.5,dmg:1.35,kb:1.35,str:1},ai:c=>c.open?.9:.3,col:'#2f8cff',fx:'flow',snd:'press'},
 ruler:{n:'筆直落點',d:'無視所有地形，力道 100% 以內顯示完整落點，傷害 +20%',cost:65,when:'shot',mod:{flat:1,far:1,dmg:1.2,wk:.4},ai:c=>c.open?.7:.4,col:'#ff9a2e',fx:'flow',snd:'laser'},
 ghost:{n:'霧面隱形',d:'這一手直接穿過所有障礙物，初速 +15%',cost:60,when:'shot',mod:{ghost:1,vk:1.15},ai:c=>c.open?.2:.95,col:'#cfe3f2',fx:'mist',snd:'ghost'},
 twice:{n:'買一送一',d:'這一手結束後，馬上再出手一次',cost:90,when:'shot',mod:{extra:1},ai:c=>.8,col:'#ff5a4a',fx:'spark',snd:'cash'},
 echo:{n:'雙拼夾擊',d:'第一次撞到對手後，緊接著補一次 70% 力道的餘震',cost:80,when:'shot',mod:{echo:.7},ai:c=>c.open?.85:.2,col:'#4aa0ff',fx:'flow',snd:'double'},
 /* ── 速度型 ── */
 dash:{n:'滑蓋衝刺',d:'滑到一半變慢時，再衝刺一次',cost:60,when:'shot',mod:{dash:.9},ai:c=>c.dist>300?.85:.4,col:'#8fe8ff',fx:'flow',snd:'dash'},
 pierce:{n:'穿心狙擊',d:'初速 +20%、傷害 +50%，撞到後自己不會被彈回來',cost:85,when:'shot',mod:{vk:1.2,dmg:1.5,norec:1},ai:c=>c.open?.9:.1,col:'#3b6bff',fx:'flow',snd:'laser'},
 candy:{n:'彈力糖',d:'撞到東西越彈越快、越彈越痛，還能在桌緣反彈一次',cost:65,when:'shot',mod:{candy:4,rim:1,vk:1.05},ai:c=>c.edgeMe<120||!c.open?.8:.55,col:'#ff5ab0',fx:'spark',snd:'boing'},
 top:{n:'旋風陀螺',d:'旋轉速度加倍、停下前一直甩尾，碰到對手會把他往外掃飛',cost:65,when:'shot',mod:{wk:2,spin:15,sweep:165,dmg:1.1},ai:c=>c.dist<420?.9:.3,col:'#ffffff',fx:'wind',snd:'top'},
 slick:{n:'立可白打滑',d:'撞到對手時在他底下塗滿立可白，滑得比平常遠將近一倍',cost:75,when:'shot',mod:{},hit(me,yo){yo.fr=.56},ai:c=>c.open?.85:.2,col:'#f2f6ff',fx:'mist',snd:'spray'},
 /* ── 重坦型 ── */
 magnet:{n:'磁吸壓境',d:'立即生效到對手下一手結束：質量 2.5 倍、擊退大減，快掉下桌時自動煞停一次',cost:80,when:'now',keep:'round',mod:{mass:2.5,kbIn:.55,guard:1},ai:c=>c.edgeMe<150?.95:c.edgeYo<140&&c.dist<380?.7:.2,col:'#d4dde6',fx:'shield',snd:'metal'},
 roller:{n:'重錘落地',d:'停下的瞬間重重砸地，震波把附近的對手推開',cost:90,when:'shot',mod:{slam:1},ai:c=>c.dist<520?.8:.35,col:'#ffc21a',fx:'spark',snd:'press'},
 thorn:{n:'厚殼反震',d:'到對手下一手結束前，撞你的力道會彈回他身上，受到的傷害減四成',cost:75,when:'now',keep:'round',mod:{thorn:.95,hurtIn:.6},ai:c=>c.edgeMe<190||c.hpMe<.5?.8:.3,col:'#9a7bff',fx:'shield',snd:'metal'},
 erase:{n:'擦掉重來',d:'立刻回復 24 點結構，並清除身上的不良狀態',cost:90,when:'now',cast(me){me.hp=Math.min(me.max,me.hp+24);me.rust=0},ai:c=>c.hpMe<.62?.9:0,col:'#6fd08a',fx:'crumb',snd:'erase'},
 burst:{n:'筆芯霰彈',d:'立刻射出一整盒筆芯，把對手往後推並造成 10 點傷害，越近越痛',cost:90,when:'now',cast(me,yo){const[x,y,d]=toward(me,yo),v=slideV(yo,clamp(250-d*.17,70,230))/Math.sqrt(yo.mass);yo.vx+=x*v;yo.vy+=y*v;yo.w+=rnd(-5,5);hurt(yo,10);return true},ai:c=>c.edgeYo<190||c.dist<330?.85:.4,col:'#5a6478',fx:'leads',snd:'burst'},
 /* ── 特殊型 ── */
 rainbow:{n:'彩虹抽獎',d:'隨機抽到一招發射型技能，抽到什麼用什麼',cost:60,when:'shot',pool:['press','ghost','echo','dash','pierce','candy','top','slick','roller'],mod:{},ai:c=>.7,col:'#c98aff',fx:'spark',snd:'lotto'},
 revenge:{n:'絕地反擊',d:'結構越低，這一手的傷害和擊退越強，最多 1.8 倍',cost:70,when:'shot',mod:me=>{const k=1.1+.7*(1-me.hp/me.max);return{dmg:k,kb:k}},ai:c=>c.hpMe<.6&&c.open?.9:.25,col:'#ff4a3a',fx:'flow',snd:'press'},
 teacher:{n:'老師來了！',d:'用力拍桌！雙方和障礙物都往隨機方向跳動，誰都可能被震下桌',cost:100,when:'now',cast(me,yo){for(const b of G.b.length>2?G.b.filter(b=>!b.dead):[me,yo]){const a=R()*TAU,v=slideV(b,rnd(70,205))/Math.sqrt(b.mass);b.flat=1;b.vx+=Math.cos(a)*v;b.vy+=Math.sin(a)*v;b.w+=rnd(-13,13)}jolt();return true},ai:c=>c.edgeMe<105&&c.edgeYo>150||c.dull>3?.9:c.edgeYo<90?.7:.1,col:'#ffe9c4',fx:'slap',snd:'slap'},
 rust:{n:'鏽蝕接觸',d:'撞到對手後讓他生鏽，他的下一手初速剩六成五',cost:65,when:'shot',mod:{dmg:1.15},hit(me,yo){yo.rust=1},ai:c=>c.open?.8:.2,col:'#c9743a',fx:'mist',snd:'grind'},
 gold:{n:'黃金吸引力',d:'立刻把對手往自己拉近一半的距離，中間有桌縫就會掉下去',cost:75,when:'now',cast(me,yo){const[x,y,d]=toward(yo,me),v=slideV(yo,Math.min(d*.52,330))/Math.sqrt(yo.mass);yo.vx+=x*v;yo.vy+=y*v;yo.w+=rnd(-4,4);return true},ai:c=>c.pitBetween?.95:c.dist>400?.75:.2,col:'#ffd23d',fx:'pull',snd:'gold'}};

/* ───────── 技能引擎：SP、發動、取消、到期 ───────── */
const SP={max:100,start:50,turn:15,hit:30,taken:20};

/* ═════════ 暴衝：力道 100%～200% ═════════
 * 100% 以內完全照瞄準走；超過之後速度繼續變快，但出手方向會歪、途中會蛇行。
 * 想調整失控的程度，改 OVER 就好。
 */
const OVER={
 max:2,          // 最大力道（2 = 200%）
 skew:.62,       // 200% 時，出手方向最多歪多少（弧度，約 35 度）
 a1:2.7,f1:6.5,  // 大幅擺動：每秒轉向量、頻率
 a2:3.8,f2:14,   // 小幅甩動
 spin:13,        // 額外亂轉的角速度
 bias:8};        // 電腦願意賭的程度，越大越常用

/* ───────── 桌面物件圖鑑（固定不動的障礙物） ───────── */
const box=(w,h)=>[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
const disc=(rx,ry=rx,n=14)=>Array.from({length:n},(_,i)=>[Math.cos((i+.5)/n*TAU)*rx,Math.sin((i+.5)/n*TAU)*ry]);
const quad=(x0,y0,x1,y1,w)=>{const l=Math.hypot(x1-x0,y1-y0),nx=(y1-y0)/l*w/2,ny=-(x1-x0)/l*w/2;return[[x0+nx,y0+ny],[x1+nx,y1+ny],[x1-nx,y1-ny],[x0-nx,y0-ny]]};
/* 一段圓弧：r 半徑、從 a0 到 a1（弧度）、w 粗細、n 段 */
const arc=(r,a0,a1,w,n=7,oy=0)=>Array.from({length:n},(_,i)=>{const a=a0+(a1-a0)*i/n,b=a0+(a1-a0)*(i+1)/n;return quad(Math.cos(a)*r,Math.sin(a)*r+oy,Math.cos(b)*r,Math.sin(b)*r+oy,w)});
const at=(p,x,y)=>p.map(([a,b])=>[a+x,b+y]);
/* e=彈性（不寫就用地圖的 restitution） f=摩擦 H=高度 c=側面色 m=重量（寫了就推得動） sl=被推之後的滑行阻力倍率 wall=1 可以緊貼排成一排
 * snd=撞擊音色：0 悶 1 脆 2 金屬 3 噹 'bottle' 酒瓶 'can' 鋁罐 'mic' 麥克風 'tile' 麻將牌 'keys' 鍵盤 'china' 瓷器 'leather' 皮革 */
const OB={
 /* ── 網咖 ── */
 pad:{p:[box(118,58),[[-84,-24],[-52,-29],[-46,24],[-70,62],[-92,44]],[[52,-29],[84,-24],[92,44],[70,62],[46,24]]],e:.3,f:.4,H:24,c:'#23262e',snd:1},  // 雙握把手把
 kboard:{p:[box(336,92),...Array.from({length:8},(_,i)=>at(box(24,13),-147+i*42,52))],e:.1,f:.95,H:14,c:'#15171c',snd:'keys'},  // 鋸齒邊、吸震
 can:{p:[disc(28,28,14)],e:.98,f:.12,H:40,c:'#2f8f5a',snd:'can'},
 headset:{p:[...arc(80,Math.PI*1.03,Math.PI*1.97,17,8),disc(30,24,12).map(([x,y])=>[x-80,y+14]),disc(30,24,12).map(([x,y])=>[x+80,y+14])],e:.6,f:.03,H:20,c:'#1b1d24',snd:0},  // 半圓弧導軌
 /* ── 酒吧 ── */
 whisky:{p:[disc(37,37,16)],e:.42,f:.2,H:60,c:'#7a3d10',snd:'bottle'},
 beer:{p:[disc(29,29,14)],e:.5,f:.2,H:60,c:'#2c5a2a',snd:'bottle'},
 opener:{p:[box(150,18),at(disc(23,23,10),84,0)],e:.85,f:.06,H:8,c:'#8e979e',snd:2},  // 斜向反彈條
 nuts:{p:[disc(41,41,16)],e:.35,f:.3,H:18,c:'#7a4a22',snd:0,m:.42},
 /* ── 餐廳 ── */
 plate:{p:[disc(72,72,20)],e:1.08,f:.06,H:8,c:'#c9d2d6',snd:'china'},
 soup:{p:[disc(58,58,18)],e:.96,f:.08,H:20,c:'#c9d2d6',snd:'china'},
 soy:{p:[disc(25,25,12)],e:.45,f:.3,H:40,c:'#3a1408',snd:'bottle'},
 pepper:{p:[disc(20,20,12)],e:.45,f:.3,H:36,c:'#b9bfc4',snd:2},
 tissue:{p:[box(120,68)],e:.06,f:.8,H:26,c:'#b84a5a',snd:0,m:.5},  // 軟的、會被推走、吸震
 spoon:{p:[...arc(150,Math.PI*1.3,Math.PI*1.7,13,6,135),at(disc(27,19,12),103,30)],e:.6,f:.03,H:7,c:'#aab2b8',snd:2},  // 弧形導軌
 /* ── 麻將桌 ── */
 tile:{p:[box(46,33)],e:.42,f:.35,H:22,c:'#1f7a4a',snd:'tile',m:.12,sl:.35,wall:1},
 dice:{p:[box(18,18)],e:.95,f:.2,H:14,c:'#d9d4c4',snd:'tile',m:.05,sl:.8},
 wind:{p:[disc(29,29,16)],e:.7,f:.03,H:9,c:'#1c4f8c',snd:1,m:.16,sl:.3},  // 低摩擦小圓盤，一推就滑很遠
 chips:{p:[disc(26,26,14)],e:.3,f:.4,H:30,c:'#b52a35',snd:'tile'},
 lipW:{p:[box(190,15)],f:.2,H:14,c:'#4a2410',snd:1},
 /* ── KTV ── */
 mic:{p:[at(box(150,24),22,0),at(disc(25,25,12),-74,0)],f:.12,H:20,c:'#2a2d33',snd:'mic'},
 remote:{p:[box(196,88)],e:.5,f:.35,H:16,c:'#22252c',snd:1},
 cup:{p:[disc(41,41,16)],e:1.16,f:.2,H:46,c:'#5a1f1c',snd:'leather'},
 bucket:{p:[disc(64,64,20)],e:.55,f:.15,H:60,c:'#9aa5ad',snd:3},
 lipK:{p:[box(290,13)],f:.05,H:10,c:'#30333c',snd:1},
 eraserS:{p:[box(112,50)],e:.18,f:.95,H:18,c:'#143a80',snd:0},      // 吸震擋板
 rulerS:{p:[box(304,46)],f:.1,H:4,c:'#5d8f94',snd:1},               // 沒寫 e：用地圖的 restitution
 binder:{p:[disc(31,31,14)],e:.95,f:.15,H:22,c:'#2b2f35',snd:2},    // 高彈性反彈柱
 stack:{p:[box(106,76)],e:.12,f:.5,H:8,c:'#cfcabb',snd:0,m:.34},    // m = 重量，寫了就推得動
 dish:{p:[disc(57,57,18)],e:1.32,f:.05,H:12,c:'#9fd0dc',snd:2},     // e 超過 1 = 撞上去反而更快
 weight:{p:[disc(31,31,14)],e:.4,f:.3,H:26,c:'#a87822',snd:3},      // snd 3 = 金屬「噹」
 lip:{p:[box(300,14)],f:.08,H:12,c:'#59636a',snd:1},lipS:{p:[box(240,14)],f:.08,H:12,c:'#59636a',snd:1},
 cord:{p:[[[-206,-11],[206,-11],[214,-5],[214,5],[206,11],[-206,11],[-214,5],[-214,-5]]],e:.95,f:.03,H:16,c:'#17191c',snd:0},
 usb:{p:[box(76,30)],f:.3,H:10,c:'#7d1f28',snd:2},
 eraser:{p:[box(112,50)],e:.88,f:.8,H:18,c:'#143a80',snd:0},
 eraserG:{p:[box(100,48)],e:.88,f:.8,H:18,c:'#1d6a54',snd:0},
 ruler:{p:[box(304,46)],e:.8,f:.12,H:4,c:'#5d8f94',snd:1},
 books:{p:[box(212,146)],e:.35,f:.5,H:34,c:'#d8cfb8',snd:0},
 pball:{p:[disc(38,38,11)],e:.3,f:.6,H:20,c:'#b9b4a6',snd:0},
 tin:{p:[box(132,86)],e:.6,f:.2,H:16,c:'#6d747b',snd:2},
 tray:{p:[box(132,86)],e:.6,f:.2,H:14,c:'#5b6168',snd:2},
 tri:{p:[[[-84,-78],[96,64],[-84,64]]],e:.8,f:.12,H:4,c:'#a8762a',snd:1},
 palette:{p:[disc(104,80,16)],e:.7,f:.2,H:6,c:'#aeb4b8',snd:1},
 brush:{p:[box(216,16)],e:.55,f:.3,H:8,c:'#7a3d14',snd:1},
 tape:{p:[disc(42)],e:.6,f:.5,H:18,c:'#b39a5c',snd:0},
 flask:{p:[disc(52),box(52,26).map(([x,y])=>[x+70,y])],e:.7,f:.1,H:16,c:'#5e97a5',snd:2},
 compass:{p:[quad(0,-96,-52,92,15),quad(0,-96,52,92,15)],e:.6,f:.2,H:10,c:'#4d5359',snd:2},
 chalk:{p:[box(96,20)],e:.4,f:.6,H:14,c:'#b8b2ab',snd:1},
 cable:{p:[disc(62)],e:.45,f:.6,H:12,c:'#17191c',snd:0},
 phone:{p:[box(124,64)],e:.7,f:.2,H:8,c:'#0f1216',snd:1},
 workbook:{p:[box(104,74)],e:.42,f:.35,H:34,c:'#2f9e63',snd:'hitBook',brk:1},   // 國語習作堆
 exam_stack:{p:[box(92,66)],e:.3,f:.4,H:18,c:'#efe0b0',snd:'hitBook',brk:1}, // 考卷疊
 rollpen:{p:[box(168,16)],e:.5,f:.18,H:11,c:'#f2b92e',snd:1,m:.34,roll:1},  // 每小局一支，橫著推會滾
 redpen:{p:[box(176,18)],e:.6,f:.25,H:12,c:'#8c1512',snd:1},
 clipbox:{p:[box(92,64)],e:.5,f:.4,H:22,c:'#8a6a3e',snd:0},
 pcase:{p:[box(230,92)],e:.4,f:.6,H:26,c:'#5b2f16',snd:0},
 mark:{p:[box(168,38)],e:.65,f:.2,H:4,c:'#8c6c1e',snd:2},
 note:{p:[box(78,78)],e:.4,f:.5,H:14,c:'#c9b23a',snd:0},
 corr:{p:[disc(62,36,12)],e:.65,f:.3,H:16,c:'#9aa4ab',snd:1},
 clip:{p:[box(70,48)],e:.6,f:.3,H:18,c:'#0c0d0f',snd:2},
 clock:{p:[box(78,78)],e:.6,f:.2,H:22,c:'#7f868c',snd:1},
 bigtin:{p:[disc(98,98,18)],e:.78,f:.12,H:18,c:'#9a7624',snd:2},
 jar:{p:[box(108,54)],e:.6,f:.2,H:24,c:'#b7a57a',snd:1},
 peg:{p:[box(98,28)],e:.5,f:.4,H:14,c:'#7d5220',snd:1},
 cap:{p:[disc(32,32,12)],e:.75,f:.2,H:9,c:'#7d1510',snd:2},
 chop:{p:[box(268,11)],e:.5,f:.4,H:8,c:'#a87f43',snd:1},
 milk:{p:[box(112,72)],e:.45,f:.4,H:30,c:'#c86a8c',snd:0},
 /* ── 公園石桌、操場看台 ── */
 xq:{p:[disc(27,27,14)],e:.6,f:.3,H:15,c:'#d9b06a',snd:'tile',m:.35},
 teapot:{p:[disc(42,36,14)],e:.4,f:.3,H:40,c:'#8a3a22',snd:'china'},
 rock:{p:[disc(38,29,8)],e:.45,f:.5,H:22,c:'#8f958c',snd:0},
 ball:{p:[disc(30,30,16)],e:.8,f:.2,H:40,c:'#f4f1e6',snd:'leather',m:.4,sl:.4},
 sbottle:{p:[box(168,46)],e:.55,f:.3,H:34,c:'#2f8ad0',snd:'can'},
 towel:{p:[box(120,80)],e:.15,f:.7,H:22,c:'#f0c23a',snd:0},
 /* 【鴿子】只有 PG 會放到桌上 */
 pigeon:{p:[disc(46,32,12)],e:.6,f:.3,H:50,c:'#8d97a6',snd:0}};
for(const k in OB)OB[k].r=Math.max(...OB[k].p.flat().map(p=>Math.hypot(...p)));
/* ═════════ 書桌地圖 ═════════
 * 新增地圖的方法：在 MAPS 加一個物件就好，選單、隨機換桌、電腦、縮圖都會自動接上。
 *
 * id          代號（存檔用，不要重複）           name/tip/gear  名稱／特色／桌上文具（選單顯示）
 * friction    基礎摩擦力，1 = 標準木桌            restitution    障礙物與矮邊的基礎彈性（文具自己有設 e 就用文具的）
 * sound       滑行聲的材質（見 SLIDES）           rim            桌緣磨砂帶的摩擦倍率，不寫 = 2.6
 * W/H         桌面大小                             turn           轉盤：{w:每秒轉幾弧度, on:出手後轉幾秒}，搭配 zones 裡 spin:1 的圓形區域
 * slabs       桌板 [x,y,寬,高,材質,1=圓桌]，可以多張拼起來；pits = 會掉下去的縫 [x,y,寬,高]
 * background  (c,p,q)=>畫桌面塗鴉與痕跡。c 畫布、p 筆具（pens）、q 固定亂數
 * zones       q=>[特殊區域]。Z(樣式,x,y,半寬,半高,摩擦倍率,{…})；
 *             {friction:2.5} 直接指定摩擦力   {fx:'groove'} 斜著經過會偏一點   {fx:'slip'} 滑溜提示   {fx:'slow'} 煞車提示   {sound} 換滑行聲
 * props       每組 [擋在中間的文具, 其他文具]，每回合抽一組重排。文具圖鑑見 OB
 * rails       桌邊固定的文具 [種類,x,y,角度]，也可以寫成 q=>[…]
 * start       P1 起點範圍 x/y、雙方對稱方式 sym（pt 點對稱、mx 左右、my 上下）、face 固定朝向
 * cover       中央文具可能的中心點；coverAngle 固定角度；tilt 額外歪斜的範圍（弧度）
 * open        1 = 起手可以看到對手（桌面夠澀、滿力也滑不到對面時才用）
 * room/floor/light/side  教室佈景編號、地板、光線、桌側顏色
 * out         1 = 戶外（會有鴿子、不會有巨手）；rain 下雨的機率，不寫 = .6
 */
const Z=(k,x,y,hw,hh,mu,o={})=>({k,x,y,hw,hh,mu,a:0,...o});
/* ═════════ 大型戰場 ═════════
 * 每張桌子都有自己的世界座標（W×H）；大地圖用標準桌的 WORLD 倍。筆芯盒、文具、桌面殘留、雷達都吃同一組座標。
 * big:1 會打開跟隨鏡頭、雷達和加時；walls 城牆幾對（左右對稱）；deck 只管畫面：整片桌面一張皮，pits 的地方挖洞 */
const WORLD={deskW:1200,deskH:740,w:2,h:1.5};
/* ═════════ 氛圍收尾（只有畫面和聲音，不影響遊戲） ═════════ */
const SCHOOL=['wood','twin','lab','pc','art','teacher','library','cram','row4','sciL'];
/* sun 大地圖的窗光：center 桌面中央剩幾成、edge 桌邊幾成、glow 亮部補光 [暖光, 冷光]；chalk 粉筆灰數量 [一般教室桌, 大地圖]；leg 桌腳影子深淺；
   pools 投在桌邊的窗影 [左右 0～1, 前後 0～1, 寬, 比例]、pool 亮度 [暖光, 冷光] */
const MOODFX={center:.38, edge:1.3, glow:[.05,.08], pool:[.34,.3],
 pools:[[.13,.2,430,1],[.4,.17,400,.8],[.67,.19,420,.9],[.91,.24,400,1],[.1,.8,380,.65],[.9,.83,380,.6]], chalk:[14,34], leg:.5};
/* 環境音量（碰撞聲大約 0.3～1）：fan 電風扇、kids 下課嬉鬧聲、gap 隔幾秒來一次、duck 慢動作與重播時剩幾成 */
const AMBIENCE={fan:.042, kids:.052, gap:[25,60], duck:.35, fanOnly:['grandma','feast','mahjong']};
const BW=WORLD.deskW*WORLD.w,BH=WORLD.deskH*WORLD.h;
/* 只寫一半，另一半自動點對稱；每次稍微歪一點，迷宮不會每局都一樣 */
const twinRails=(q,L)=>L.flatMap(([k,x,y,a=0,j=1])=>{x+=(q()-.5)*44*j;y+=(q()-.5)*44*j;a+=(q()-.5)*.4*j;return[[k,x,y,a],[k,BW-x,BH-y,a+Math.PI]]});
/* 鏡頭：1 = 一張標準桌剛好填滿畫面；aim 瞄準、move 滑行；lead 往前看多少秒；ease 跟上的速度 */
const CAMERA={aim:.72, move:.92, lead:.12, ease:{aim:4.2,move:6.5}};
const MAPS=[
 {id:'wood',name:'國小木課桌',hint:'標準手感，小心被直尺彈歪！',tip:'標準手感，尺會把你斜斜彈開',gear:'橡皮擦 ×2、15 公分直尺',friction:1,restitution:.6,sound:'wood',W:1200,H:740,
  slabs:[[0,0,1200,740,'pine']],room:0,floor:'terrazzo',light:'sun',side:'#6a3d17',start:{sym:'pt',x:[140,235],y:[120,620]},tilt:.75,
  props:[[['rulerS'],['eraserS','eraserS']],[['eraserS','eraserS'],['rulerS']],[['eraserS','rulerS'],['eraserS']]],zones:()=>[],
  background:(...a)=>MAP_ART.wood(...a)},
 {id:'twin',name:'老教室雙人桌',hint:'中線有凹槽，斜著過會偏！',tip:'中線凹槽會卡一下，斜著過會偏',gear:'長尾夾 ×2、可推的考卷',friction:1,restitution:.6,sound:'wood',W:1240,H:760,
  slabs:[[0,0,619,760,'old'],[621,0,619,760,'old2']],room:1,floor:'wood',light:'sun',side:'#472509',start:{sym:'pt',x:[140,240],y:[120,640]},
  props:[[['binder','stack','binder'],[]],[['stack','binder'],['binder']],[['binder','stack'],['binder']]],
  zones:()=>[Z('groove',620,380,23,380,1,{friction:2.5,fx:'groove'})],
  background:(...a)=>MAP_ART.twin(...a)},
 {id:'lab',name:'自然實驗桌',hint:'桌面極滑，邊緣矮邊會彈回來！',tip:'整張超滑，桌邊有幾段矮邊會彈回來',gear:'玻璃培養皿 ×2、黃銅砝碼',friction:.65,restitution:.85,sound:'gloss',rim:1.7,W:1200,H:710,
  slabs:[[0,0,1200,710,'stone']],room:3,floor:'tile2',light:'cool',side:'#0d1012',start:{sym:'pt',x:[150,240],y:[130,580]},
  props:[[['dish','weight','dish'],[]],[['dish','dish'],['weight']],[['weight','dish'],['dish']]],zones:()=>[],
  rails:[['lip',300,8,0],['lip',900,8,0],['lip',300,702,0],['lip',900,702,0],['lipS',8,355,Math.PI/2],['lipS',1192,355,Math.PI/2]],
  background:(...a)=>MAP_ART.lab(...a)},
 {id:'pc',name:'電腦教室',hint:'摩擦力極高，近戰硬碰硬！',tip:'整張滑鼠墊很澀，要用力；杯墊會滑一下',gear:'捲曲滑鼠線、隨身碟、壓克力杯墊',friction:1.6,restitution:.55,sound:'cloth',rim:1.7,W:1220,H:770,open:1,
  slabs:[[0,0,1220,770,'mat']],room:4,floor:'carpet',light:'screen',side:'#3b4450',start:{sym:'pt',x:[150,250],y:[150,620]},
  props:[[['usb'],[]]],
  rails:q=>{const s=q()<.5;return[['cord',610+(q()-.5)*420,s?40:730,s?0:Math.PI]]},
  zones:q=>{const a=q()*TAU;return[Z('coaster',610+Math.cos(a)*(150+q()*110),385+Math.sin(a)*(110+q()*70),82,82,1,{round:1,friction:.7,fx:'slip',sound:'gloss'})]},
  background:(...a)=>MAP_ART.pc(...a)},
{id:'art',name:'美術教室桌',hint:'顏料很滑，小心甩進上方桌縫！',tip:'四張併桌，上方寬縫會掉下去，顏料很滑',gear:'調色盤、水彩筆、膠帶',W:1216,H:750,friction:1,restitution:.6,start:{sym:'mx',x:[140,240],y:[130,620]},slabs:[[0,0,572,374,'art'],[644,0,572,374,'art'],[0,376,607,374,'art'],[609,376,607,374,'art']],pits:[[572,0,72,375]],sound:'wood',room:2,floor:'tile',light:'sun',side:'#83613a',cover:[[608,560],[608,560],[470,500],[746,500]],
  props:[[['palette'],['brush','brush','tape']],[['tape','palette'],['brush','brush']]],
  zones:q=>{const C=['#e2483f','#f0a02c','#f2d637','#46ab5c','#3b82da','#8b55c9'],L=[];for(let i=0;i<5;i++)L.push(Z('paint',150+q()*916,130+q()*500,52+q()*34,42+q()*26,.5,{round:1,a:q()*3,col:C[(i*5+(q()*6|0))%6]}));return L.concat(Z('seam',304,375,303,8,1.5),Z('seam',912,375,303,8,1.5),Z('seam',608,563,8,187,1.5))},
  background:(...a)=>MAP_ART.art(...a)},
 {id:'teacher',name:'老師辦公桌',hint:'玻璃滑、考卷澀，看準再出手！',tip:'綠墊正常、玻璃很滑、考卷堆很澀',gear:'手機、釘書針、紅筆、便條',W:1240,H:750,friction:1,restitution:.6,start:{sym:'my',x:[180,1060],y:[115,170]},slabs:[[0,0,1240,750,'steel']],sound:'wood',room:5,floor:'terrazzo',light:'fluo',side:'#5c646a',
  props:[[['clipbox','phone'],['redpen','redpen']],[['phone','clipbox'],['redpen','note']],[['books'],['redpen','redpen','clipbox']]],
  zones:q=>[Z('papers',200+q()*380,375+(q()-.5)*120,74,98,1.7,{a:(q()-.5)*.5}),Z('glass',1015,375,205,355,.62),Z('cutmat',410,375,390,355,1)],
  background:(...a)=>MAP_ART.teacher(...a)},
 {id:'library',name:'圖書館閱覽桌',hint:'中間是空縫，那本大書就是橋！',tip:'兩張長桌中間是空縫，有一本大書當橋',gear:'鉛筆盒、書籤、大書',W:1240,H:780,friction:1.1,restitution:.6,start:{sym:'pt',x:[140,320],y:[120,250]},slabs:[[0,0,1240,356,'walnut'],[0,424,1240,356,'walnut'],[440,350,360,80,'book']],pits:[[0,356,440,68],[800,356,440,68]],sound:'wood',room:6,floor:'carpet2',light:'lamp',side:'#2c1408',cover:[[620,390],[470,240],[770,540]],
  props:[[['pcase'],['mark','note','note']],[['books'],['pcase','mark']],[['pcase','note'],['books','mark']]],zones:()=>[],
  background:(...a)=>MAP_ART.library(...a)},
 {id:'cram',name:'補習班長桌',hint:'細長高速場，別衝進中間寬縫！',tip:'細長高速場，中間寬縫會掉下去',gear:'立可帶、長尾夾、時鐘',W:1560,H:450,friction:.8,restitution:.6,start:{sym:'pt',x:[120,190],y:[130,320]},slabs:[[0,0,748,450,'white'],[812,0,748,450,'white'],[742,130,76,190,'book2']],pits:[[748,0,64,130],[748,320,64,130]],sound:'wood',room:7,floor:'tile',light:'fluo',side:'#8d8166',cover:[[540,225],[1020,225],[620,225]],
  props:[[['corr','clip'],['clock','note']],[['clip','clock'],['corr','eraser']],[['clock','corr'],['clip','note','eraserG']]],
  zones:q=>{const y=q()<.5?70:380;return[Z('hilite',390,y,270,13,.55,{col:'#d6ff2e'}),Z('hilite',1170,450-y,270,13,.55,{col:'#ff7ac0'})]},
  background:(...a)=>MAP_ART.cram(...a)},
 {id:'grandma',name:'阿嬤家的餐桌',hint:'桌巾皺褶會煞車，繞開餅乾盒！',tip:'桌巾皺褶很澀，中間有大餅乾盒',gear:'餅乾鐵盒、玻璃罐、曬衣夾',W:1060,H:840,friction:1.05,restitution:.6,start:{sym:'pt',x:[130,230],y:[130,710]},slabs:[[0,0,1060,840,'cloth']],sound:'cloth',room:8,floor:'terrazzo2',light:'lampS',side:'#6b4320',
  props:[[['bigtin'],['jar','peg','peg']],[['bigtin'],['milk','jar','peg']],[['milk','jar'],['bigtin','peg']]],
  zones:q=>{const a=.5+q()*.5,L=[];for(let i=0;i<3;i++)L.push(Z('fold',260+i*270+(q()-.5)*60,420+(q()-.5)*340,140,12,2.1,{a:a+(q()-.5)*.6}));return L},
  background:(...a)=>MAP_ART.grandma(...a)},
 {id:'night',name:'夜市摺疊桌',hint:'醬油漬超滑，踩到就煞不住！',tip:'兩張桌錯開併，醬油漬超級滑',gear:'牛奶、瓶蓋、筷子',W:1360,H:780,friction:.98,restitution:.6,start:{sym:'pt',x:[130,240],y:[130,440]},slabs:[[0,0,679,570,'red'],[681,210,679,570,'red']],sound:'wood',room:9,floor:'asphalt',light:'night',out:1,side:'#7c868c',cover:[[680,390]],
  props:[[['milk','cap'],['chop','chop','cap']],[['milk'],['chop','cap','cap','chop']],[['cap','cap'],['milk','chop','chop']]],
  zones:q=>{const L=[];for(let i=0;i<2;i++){const x=250+q()*330,y=130+q()*310;L.push(Z('soy',x,y,58+q()*22,46+q()*16,.42,{round:1,a:q()*3}),Z('soy',1360-x,780-y,58+q()*22,46+q()*16,.42,{round:1,a:q()*3}))}return L.concat(Z('seam',680,390,8,180,1.4))},
  background:(...a)=>MAP_ART.night(...a)},
 {id:'cafe',name:'網咖電競桌',hint:'滑鼠墊很澀，外圈一滑就遠！',tip:'滑鼠墊很澀，外圈的裸桌面很滑',gear:'手把、機械鍵盤、能量飲料、耳機、滑鼠線',friction:.75,restitution:.6,sound:'gloss',rim:2.1,W:1120,H:660,
  slabs:[[0,0,1120,660,'cafe']],room:10,floor:'carpet',light:'neon',side:'#0c0d14',start:{sym:'pt',x:[110,165],y:[180,480]},
  props:[[['pad'],['headset','can','can','can','headset']],[['headset','can'],['pad','can','can','pad']],[['can','pad','can'],['headset','can','headset']]],
  rails:q=>{const s=q()<.5,x=560+(q()-.5)*280;return[['kboard',x,s?60:600,s?0:Math.PI],['cord',560+(q()-.5)*340,s?630:30,s?Math.PI:0]]},
  zones:()=>[Z('mousepad',560,330,300,178,1,{friction:1.4,fx:'mat',sound:'cloth'})],
  background:(...a)=>MAP_ART.cafe(...a)},
 {id:'bar',name:'微醺酒吧吧台',hint:'酒漬超滑，軟木杯墊能煞車！',tip:'打翻的酒超滑，軟木杯墊會把你煞住',gear:'威士忌、啤酒瓶、開瓶器、花生米',friction:.8,restitution:.6,sound:'gloss',rim:2.1,W:1500,H:620,
  slabs:[[0,0,1500,620,'bar']],room:11,floor:'wood',light:'lamp',side:'#2a1208',start:{sym:'pt',x:[130,230],y:[130,490]},tilt:.35,
  props:[[['beer','whisky','beer'],['opener','opener','nuts','nuts']],[['opener','beer'],['whisky','beer','opener','nuts','nuts']],[['nuts','whisky','nuts'],['opener','opener','beer','beer']]],
  zones:q=>{const s=q()<.5?1:-1,L=[Z('wine',470+q()*110,310-s*(80+q()*60),112,76,1,{round:1,friction:.45,fx:'slip',sound:'gloss'}),Z('wine',920+q()*110,310+s*(80+q()*60),112,76,1,{round:1,friction:.45,fx:'slip',sound:'gloss',a:2})];
   for(const[x,y]of[[360+q()*60,310+s*150],[750+(q()-.5)*120,310+(q()<.5?-1:1)*(170+q()*40)],[1080+q()*60,310-s*150]])L.push(Z('cork',x,y,56,56,1,{round:1,friction:1.8,fx:'slow',sound:'cloth',a:q()*3}));return L},
  background:(...a)=>MAP_ART.bar(...a)},
 {id:'feast',name:'餐廳大圓桌',hint:'轉盤會轉，小心被一起帶走！',tip:'出手後轉盤會慢慢轉，把你一起帶走',gear:'瓷盤、湯碗、醬油、胡椒、衛生紙、湯匙',friction:.95,restitution:.6,sound:'cloth',rim:2,W:940,H:940,turn:{w:.75,on:1.8},
  slabs:[[0,0,940,940,'plastic',1]],room:12,floor:'tile',light:'lampS',side:'#8a5a2e',start:{sym:'pt',x:[96,140],y:[390,550]},
  props:[[['plate','soup'],['spoon','spoon','soy','pepper','tissue','plate']],[['soup','plate'],['spoon','soy','soy','pepper','tissue','spoon']],[['plate','plate'],['soup','spoon','pepper','pepper','tissue','soy']]],
  zones:()=>[Z('lazy',470,470,214,214,1,{round:1,friction:.6,fx:'spin',spin:1,sound:'gloss'})],
  background:(...a)=>MAP_ART.feast(...a)},
 {id:'mahjong',name:'過年麻將桌',hint:'絨布超澀，牌堆一撞就散！',tip:'絨布超澀，牌堆一撞就散',gear:'麻將牌、骰子、風圈圓盤、籌碼',friction:1.5,restitution:.5,sound:'cloth',rim:1.6,W:860,H:800,
  slabs:[[0,0,860,800,'felt']],room:13,floor:'terrazzo2',light:'lampS',side:'#3c1a0a',start:{sym:'pt',x:[110,170],y:[190,610]},
  props:[[['tile','tile','tile','tile','tile','tile'],['tile','tile','tile','chips','chips','dice','dice','wind']],[['chips','tile','tile','tile','tile','chips'],['tile','tile','tile','tile','dice','dice','wind']],[['tile','tile','tile','tile','tile','chips'],['tile','tile','tile','tile','chips','dice','dice','wind']]],zones:()=>[],
  rails:[['lipW',200,8,0],['lipW',660,8,0],['lipW',200,792,0],['lipW',660,792,0],['lipW',8,200,Math.PI/2],['lipW',8,600,Math.PI/2],['lipW',852,200,Math.PI/2],['lipW',852,600,Math.PI/2]],
  background:(...a)=>MAP_ART.mahjong(...a)},
 {id:'ktv',name:'KTV包廂玻璃桌',hint:'全場最滑，小心被骰盅彈飛！',tip:'全場最滑，骰盅會把你彈飛',gear:'麥克風、點歌遙控器、骰盅、冰桶',friction:.6,restitution:.85,sound:'gloss',rim:1.7,W:1280,H:700,
  slabs:[[0,0,1280,700,'ktv']],room:14,floor:'carpet2',light:'ktv',side:'#0b0b10',start:{sym:'pt',x:[140,240],y:[130,570]},tilt:.5,
  props:[[['bucket','cup'],['mic','mic','remote','can','cup']],[['remote'],['mic','mic','bucket','cup','can']],[['mic','bucket'],['mic','remote','cup','cup','can']]],zones:()=>[],
  rails:[['lipK',300,7,0],['lipK',980,7,0],['lipK',300,693,0],['lipK',980,693,0],['lipK',7,350,Math.PI/2],['lipK',1273,350,Math.PI/2]],
  background:(...a)=>MAP_ART.ktv(...a)},
 {id:'row4',big:1,name:'連排四大課桌',hint:'桌縫會減速，城牆和鐵尺擋路！',tip:'三條桌縫會卡速度，鐵尺迷宮和習作城牆擋路',gear:'國語習作城牆、橡皮擦、鐵尺迷宮',friction:.92,restitution:.6,sound:'wood',W:BW,H:BH,
  slabs:[[0,0,600,BH,'pine'],[600,0,600,BH,'old2'],[1200,0,600,BH,'pine'],[1800,0,600,BH,'old']],room:1,floor:'wood',light:'sun',side:'#5a3414',start:{sym:'pt',x:[740,830],y:[330,780]},walls:[2,3],
  rails:q=>twinRails(q,[['rulerS',1010,470,1.57],['eraserS',1075,205,1.2],['eraserG',965,880,.5],['rulerS',400,290,.4],['eraserS',285,610,1.2],['rulerS',450,850,-.6],['eraserG',170,930,.3],['eraserS',610,120,.1]]),
  props:[[[],['binder','eraserG','binder']],[[],['eraserS','binder','eraserG']]],
  zones:()=>[600,1200,1800].map(x=>Z('groove',x,BH/2,24,BH/2,1,{friction:2.5,fx:'groove'})),
  background:(...a)=>MAP_ART.row4(...a)},
 {id:'sciL',big:1,name:'自然科學實驗大長桌',hint:'膠帶會加速，掉進水槽就出局！',tip:'膠帶超滑、橡膠墊超澀，掉進中央水槽直接出局',gear:'膠帶加速帶 ×2、橡膠墊、水槽、培養皿',friction:.74,restitution:.8,sound:'gloss',rim:1.9,W:BW,H:BH,
  slabs:[[0,0,BW,395,'stone'],[0,715,BW,395,'stone'],[0,395,1080,320,'stone'],[1320,395,1080,320,'stone']],pits:[[1080,395,240,320]],deck:[[0,0,BW,BH,'stone']],
  room:3,floor:'tile2',light:'cool',side:'#0d1012',start:{sym:'pt',x:[740,830],y:[330,780]},walls:[1,1],
  rails:q=>[...twinRails(q,[['lip',300,8,0,0],['lip',900,8,0,0],['lip',1500,8,0,0],['lip',2100,8,0,0]]),...twinRails(q,[['dish',985,330],['weight',600,235],['dish',420,850],['weight',1000,800],['eraserS',250,440,1.2]])],
  props:[[[],['dish','weight','eraserG']],[[],['weight','dish','rulerS']]],
  zones:()=>[Z('rubber',BW/2,BH/2,265,232,1,{friction:1.9,fx:'slow'}),Z('tapeS',BW/2,196,640,50,.36,{fx:'slip'}),Z('tapeS',BW/2,BH-196,640,50,.36,{fx:'slip'})],
  background:(...a)=>MAP_ART.sciL(...a)},
 {id:'park',name:'公園石桌',hint:'石面偏澀，落葉很滑，小心肥鴿！',tip:'圓石桌很澀，落葉滑滑的，小心肥鴿',gear:'象棋、茶壺、石頭、飲料罐',friction:1.12,restitution:.5,sound:'gloss',rim:2,W:1000,H:1000,
  slabs:[[0,0,1000,1000,'granite',1]],room:15,floor:'grass',light:'day',out:1,rain:0,side:'#8f958c',start:{sym:'pt',x:[110,160],y:[410,590]},
  props:[[['teapot','xq'],['xq','xq','rock','can']],[['rock','can'],['xq','xq','xq','teapot']],[['xq','teapot','xq'],['rock','xq','can']]],
  zones:q=>{const s=q()<.5?1:-1;return[Z('leaves',300+q()*90,500-s*(190+q()*50),84,58,1,{round:1,friction:.62,fx:'slip',a:q()*3}),Z('leaves',610+q()*90,500+s*(190+q()*50),84,58,1,{round:1,friction:.62,fx:'slip',a:q()*3})]},
  background:(...a)=>MAP_ART.park(...a)},
 {id:'stand',name:'操場看台',hint:'兩道長縫會掉下去，沙土會煞車！',tip:'兩排長椅中間有兩道長縫，沙土會煞車，肥鴿在散步',gear:'棒球、運動水壺、毛巾、飲料罐',friction:.94,restitution:.6,sound:'wood',W:1520,H:660,
  slabs:[[0,0,1520,306,'plank'],[0,354,1520,306,'plank'],[0,306,230,48,'plank'],[645,306,230,48,'plank'],[1290,306,230,48,'plank']],pits:[[230,306,415,48],[875,306,415,48]],deck:[[0,0,1520,660,'plank']],thru:1,room:16,floor:'track',light:'day',out:1,rain:0,side:'#7f8a92',start:{sym:'pt',x:[130,240],y:[100,230]},
  props:[[['sbottle'],['ball','can','towel','ball']],[['towel','can'],['ball','sbottle','can']],[['can','ball'],['sbottle','towel','ball']]],
  zones:q=>{const s=q()<.5;return[Z('dust',420+q()*120,s?150:510,130,60,1,{round:1,friction:1.7,fx:'slow',a:q()}),Z('dust',980+q()*120,s?510:150,130,60,1,{round:1,friction:1.7,fx:'slow',a:q()})]},
  background:(...a)=>MAP_ART.stand(...a)}];
/* ═════════【巨手】【鴿子】數值 ═════════ */
/* 巨手：gap 每隔幾手擲一次、rate 出現機率、warn 預警幾秒、flick 彈飛的滑行距離、slap 拍桌的滑行距離、
   safe 被推到桌邊時最多懸空幾成（低於 .5 就不會掉下去） */
const HAND={gap:[3,4], rate:.5, warn:1, flick:[120,260], slap:[30,95], safe:.4};
/* 鴿子：speed 走路速度、land 第幾次換手降落、cool 飛走後隔幾手回來、scare 蓄力超過多少、hit 撞擊要多快才會嚇飛、fps 走路的格數 */
const PIGEON={speed:125, land:1, cool:4, scare:.8, hit:260, fps:12};
/* 舊存檔用的是編號，換算成代號 */
const OLDMAP=['wood','twin','art','lab','pc','teacher','library','cram','grandma','night'];

/* ═════════ 桌邊平衡 ═════════
 * 重心（Center of Mass）還在桌面上就不會掉；重心越過桌緣後開始傾斜滑落，整個離開桌面才判輸。
 */
const EDGE={
 grip:5,      // 桌緣卡住盒子的力道，越大越不容易衝出去
 base:.5,     // 剛超出一點點時的力道比例，之後越超出越大
 hung:.3,     // 上一手已經掛在邊邊、還沒回到桌上時，只剩多少支撐力
 slide:1150,  // 重心越過桌緣後，往外滑落的加速度
 max:.6};     // 卡在窄縫裡最久撐幾秒

/* ═════════ 懸崖慢動作 ═════════ */
const CLIFF={
 hang:.4,     // 懸空多少面積會觸發（.5 = 一半）。重心規則下超過一半幾乎都是真的會掉，設 .4 才拍得到「差一點掉下去」
 speed:650,   // 比這個速度還快就是直接飛出去，不觸發
 time:.8,     // 慢動作幾秒（真實時間）
 scale:.25};  // 時間變成幾倍速

/* ═════════ 進階細節：四個功能各有開關，寫 0 就關掉 ═════════ */
const FEAT={pen:1, breeze:1, awake:1, combo:1, replay:1, cover:1, mood:1,parts:1,hand:1,pigeon:1,swap:1}; // 【換桌】swap 寫 0＝整場同一張桌子
/* 【換桌】每局換一張沒打過的桌子。轉場時間（秒）：滑入、停在畫面上（含滑入）、滑出 */
const SWAP={in:.22,show:1.2,out:.22};
/* ═════════ 課本城牆：可以撞壞的掩體 ═════════
 * hp 耐久度（要撞幾下）  bits 摧毀時留在桌上的紙片數  papers 飛舞的紙片數  碰撞外形寫在 OB 裡同名的那一筆 */
const OBSTACLE_TYPES={
 workbook:{n:'國語習作堆',hp:2,bits:[5,8],papers:34},
 exam_stack:{n:'考卷疊',hp:1,bits:[5,8],papers:44}};
/* maps 哪些桌子會放、more 放第二座的機率、pierce 直接貫穿要多快、awake 覺醒時只要多快、keep 貫穿後保留幾成速度、
   min 多輕算沒撞到、gap 同一次接觸只算一下（秒）、stop 停頓幾秒 */
const COVER={maps:['wood','twin','lab','pc','art','teacher','library','cram','row4','sciL'], more:.55, pierce:440, awake:200, keep:.75, min:45, gap:.12, stop:.05};
/* 加時（2v2 與大地圖）：一小局超過 from 手之後，每手把撞擊威力加 step，最多 max 倍；每 tidy 手老師收走一件擋路的文具 */
const LATE={from:28, step:.1, max:5, tidy:4};
/* 會滾的筆：roll 橫向滾動的摩擦（越小滾越遠）、damp 滾動阻尼、skid 縱向摩擦 */
const PEN={roll:.085, damp:.45, skid:.95};
/* 微風：每 every 手吹一次；force 風力（除以盒子重量），cap 最多抵掉幾成摩擦力 */
const BREEZE={every:3, force:110, cap:.3};
/* 斷芯覺醒：血量低於 hp 進入；power 蓄力上限、magnus 弧線、sp 首次進入補多少 */
const AWAKE={hp:.25, power:1.15, magnus:1.2, sp:15};
/* 連擊：每撞一次障礙物或隊友加 dmg，最多 max；min 要多用力才算，gap 同一個東西要離開多久才再算一次 */
const COMBO={dmg:.15, max:.6, min:45, gap:.12};
/* KO 重播：keep 緩衝幾秒、rate 播放倍速、flash 定格幾秒、lead 播出局前幾秒（最短、最長）、tail 接回現場後再放幾秒 */
const REPLAY={keep:2.5, rate:.5, flash:.16, lead:[.5,.75], tail:.4};

/* ═════════ 紅筆批改 ═════════ */
const STYLE={
 sp:10,                       // 每次批改加多少 SP
 bank:['甲上！','神反彈！'],    // 先撞到文具再撞到對手，隨機出一個
 whip:'神甩尾！', spin:16,     // 高速甩尾命中；spin = 角速度門檻
 sweep:420,                   // 撞擊點被甩過去的速度，夠快才算「側邊或尾端」掃到
 heavy:'重擊！ +10分', dmg:25, // 單次超重擊；dmg = 傷害超過多少
 win:'完勝',                  // 把對手撞下桌的大印章
 /* 2v2 限定 */
 assist:'神助攻！',            // 先撞隊友，再讓隊友去撞傷敵人
 rescue:'神救援！', hang:.30, safe:.15, // 隊友懸空超過 hang，被我方撞回 safe 以下
 tap:20};                     // 撞隊友要多用力才算數

/* ───────── 滑行聲：t 濾波種類 q 銳利度 f 底頻 k 隨速度升高 g 音量 j 沙沙聲的抖動 ───────── */
const SLIDES={
 wood:{t:'bandpass',q:.8,f:900,k:1900,g:.11,j:0},     // 木桌：標準摩擦
 gloss:{t:'bandpass',q:2.8,f:2700,k:3600,g:.1,j:0},    // 石材、壓克力：清脆光滑
 cloth:{t:'lowpass',q:.4,f:230,k:560,g:.34,j:.45}};    // 滑鼠墊、桌巾：低沉沙沙聲

/* ───────── 飛出去的特效：拖尾光帶＋粒子 ───────── */
const FXS=[
 {id:'none',n:'不裝特效',d:'乾淨俐落，只有原本的灰塵',c:0},
 {id:'fire',n:'火焰衝刺',d:'一路燒過去，火星往後噴',c:60},
 {id:'petal',n:'櫻花吹雪',d:'花瓣跟著盒子飄起來',c:100},
 {id:'rain',n:'彩虹跑道',d:'六色光帶，轉彎時最好看',c:150},
 {id:'paint',n:'顏料潑灑',d:'甩出顏料，桌上會留下痕跡',c:200},
 {id:'bolt',n:'閃電狂奔',d:'電光亂竄，邊跑邊劈',c:260},
 {id:'exam',n:'滿分考卷',d:'一疊 100 分考卷飛出來',c:320},
 {id:'star',n:'銀河流星',d:'拖著一整條星空',c:400},
 {id:'comic',n:'漫畫爆擊',d:'網點、速度線和爆炸星',c:500}];
/* ───────── 金幣與特效商店 ───────── */
const PAY={round:20,ko:10,win:50,lose:15,duo:20,duoWin:40};

/* ───────── 今日課堂規則：每場比賽開打前抽一個，整場都用它 ─────────
 * 要加新規則：照格式多放一筆就會進抽籤。沒寫的欄位＝不改變。
 *   fric   全場摩擦倍率                  bounce  障礙物與矮邊的彈性倍率（上限見 RULE_MAX）
 *   size   筆芯盒長寬倍率（碰撞箱和畫面一起變）   mass  重量倍率
 *   v      出手初速倍率                  sp      SP 取得倍率
 *   wind   往右的風力，除以盒子重量就是加速度    gloss   桌面加上玻璃反光
 *   {右}   說明文字裡的風向，手機直式會自動換成「上」 */
const CLASS_RULES=[
 {id:'normal',icon:'book',name:'正常自習課',say:'安靜自習，標準手感，憑實力說話'},
 {id:'fan_right',icon:'fan',name:'電風扇全開',say:'風往{右}吹，輕量盒小心飄走',note:'每回合換邊',wind:135},
 {id:'glass_table',icon:'ice',name:'玻璃桌面',say:'整張桌子超級滑，撞到什麼都會彈飛',fric:.5,bounce:1.8,gloss:1},
 {id:'heavy_sumo',icon:'sumo',name:'重磅相撲',say:'筆芯盒變大又變重，硬碰硬互推',size:1.35,mass:2},
 {id:'overcharge',icon:'bell',name:'下課衝刺',say:'出手更快，SP 也集得更快',v:1.35,sp:1.5}
].map(o=>({fric:1,bounce:1,size:1,mass:1,v:1,sp:1,wind:0,gloss:0,note:'',...o}));
/* bounce=彈性放大後的上限；wind=風力最多抵掉幾成摩擦力（一定小於 1，盒子才停得下來） */
const RULE_MAX={bounce:1.25,wind:.45};
/* 黑板公告的時間：跳字幾秒、定格後停幾秒 */
const DRAW={spin:.8,hold:1.5};

/* ═════════ 福利社幸運拉霸機 ═════════
 * 零用錢只用來抽獎，跟買特效的金幣是兩個不同的錢包。 */
const GACHA={
 cost:10,ten:90,        // 單抽、十連抽的價錢
 pity:30,               // 連續這麼多抽，最後一抽必中傳說
 start:50,              // 第一次玩送的零用錢
 win:30,lose:10,mark:5, // 整場勝利、落敗、每次紅筆批改
 dup:{rare:15,legend:50,sticker:1}, // 抽到重複的換回多少
 stop:[.7,1.2,1.8],slow:2.7};       // 三軸停下的秒數；前兩軸都是傳說時，第三軸拖到 slow
/* ═════════【收藏庫】50 款貼紙 ═════════
 * 順序就是編號，前 7 款一開始就有；圖案畫在 game.js 的 STICK，順序要一樣，新的請加在最後面。
 * r 稀有度：0 普通、1 稀有、2 傳說 */
const FREE_STICKERS=7;
const STICKERS=[
 ['star','星星',0],['bolt','閃電',0],['heart','愛心',0],['flame','火焰',0],['cat','黑貓',0],['hundred','一百分',0],['angry','生氣',0],
 ['crown','皇冠',1],['milktea','珍珠奶茶',0],['plane','紙飛機',0],['lolly','棒棒糖',0],['paw','貓掌',0],['ghost','小幽靈',1],
 ['pencil','短鉛筆',0],['eraser','橡皮擦',0],['setsquare','三角板',0],['chalk','粉筆',0],['bun','肉包',0],['milk','保久乳',0],['shuttle','羽毛球',0],['marble','彈珠',0],['top','陀螺',0],['dodge','躲避球',0],['whistle','哨子',0],['bell','下課鐘',0],['umbrella','雨傘',0],['slipper','藍白拖',0],['snail','蝸牛',0],['dice','骰子',0],['melon','西瓜',0],['egg','荷包蛋',0],
 ['bang','碰！',1],['cool','酷',1],['spray','噴漆罐',1],['phones','耳機',1],['boombox','手提音響',1],['sneaker','球鞋',1],['bus','公車',1],['lantern','天燈',1],['cutlet','雞排',1],['eye','錯位眼',1],['pigeon','肥鴿',1],['ufo','飛碟',1],
 ['rainbow','彩虹星',2],['goldlead','黃金筆芯',2],['portal','次元黑洞',2],['medal','畢業勳章',2],['rocket','火箭鉛筆',2],['gem','鑽石',2],['seal','優等印章',2]
].map(([id,name,r])=>({id,name,r}));
const RARITY=[{n:'普通',w:6},{n:'稀有',w:3},{n:'傳說',w:1}]; // w：抽貼紙時的比重，越小越難抽
const stickerIndex=id=>STICKERS.findIndex(s=>s.id===id);
/* 照稀有度抽一款；L 是可以抽的貼紙 id */
const drawSticker=(L,rnd)=>{const w=L.map(id=>RARITY[STICKERS[stickerIndex(id)].r].w);let v=rnd()*w.reduce((a,b)=>a+b,0);return L[Math.max(0,w.findIndex(x=>(v-=x)<0))]};

/* ═════════【補給包】每日登入禮包 ═════════
 * rate 是機率，加起來要等於 1；貼紙、筆芯盒只會開出還沒有的，收齊了就改給零用錢 */
const DAILY={rate:{cash:.70,sticker:.25,box:.05},cash:[30,100],step:5};
/* 換日以台灣時間的午夜為準，回傳 YYYY-MM-DD；ago=1 是昨天 */
const twDate=(ago=0)=>new Date(Date.now()+8*36e5-ago*864e5).toISOString().slice(0,10);

/* 【收藏庫】成就牆：v 目前進度、n 目標，達到就點亮（直接從存檔算，不用另外存） */
const BADGES=[
 {t:'login',n:1,name:'第一天上學'},{t:'login',n:3,name:'三天全勤'},{t:'login',n:7,name:'一週全勤'},{t:'login',n:14,name:'兩週全勤'},{t:'login',n:30,name:'全勤獎'},
 {t:'win',n:1,name:'首勝'},{t:'win',n:10,name:'十勝好手'},{t:'win',n:50,name:'課桌霸主'},{t:'streak',n:3,name:'三連勝'},{t:'streak',n:7,name:'七連勝'},
 {t:'box',n:20,name:'筆芯盒全收集'},{t:'sticker',n:50,name:'貼紙全收集'}];
const badgeNow=(b,s)=>({login:s.bestLogin,win:s.wins,streak:s.bestStreak,box:s.unlockedBoxes.length,sticker:FREE_STICKERS+s.stickers.length})[b.t];
/* 【學生證】勝率；還沒打過就顯示 -- */
const winRate=s=>s.wins+s.losses?Math.round(s.wins/(s.wins+s.losses)*100)+'%':'--';

/* 獎池：rate 加起來要等於 1。普獎再分成零用錢（cash 的比例）和限定貼紙。
 * 零用錢 coins 寫成 [金額,比重]，調高之前先算一下：平均拿回的錢要比 $9 少，不然會越抽越有錢 */
const GACHA_POOL=[
 {tier:'legend',name:'傳說',rate:.05,boxes:['gold_2b','rainbow_lead','sniper_03','heavy_20']},
 {tier:'rare',name:'稀有',rate:.25,boxes:['steel_box','name_tag','classic_hb','frost_slim','coop_10','exam_double','stream_slide','candy_neon','skate_tape','twist_shell','eraser_armor','bulk_double','battle_worn','rust_box']},
 {tier:'common',name:'普獎',rate:.70,cash:.4,coins:[[5,85],[10,12],[15,3]],stickers:STICKERS.slice(FREE_STICKERS).map(s=>s.id)}]; // 【收藏庫】開局沒有的貼紙都抽得到
const FREE_BOXES=['classic_2b','mini_spin']; // 一開始就有的
const boxIndex=id=>LEAD_BOX_TYPES.findIndex(K=>K.id===id);

/* ═════════【頭像】10 種玩家頭像 ═════════
 * 都是手畫的 SVG（100×100），bg 底色、dot 網點顏色；黑框和色差由 style.css 的 .av 加上 */
const AVATARS=(()=>{
 const K='#15091f',face=(hair,eyes,shirt)=>`<path d="M8 106Q12 78 50 77Q88 78 92 106Z" fill="${shirt}"/><path d="M42 66V80H58V66Z" fill="#f2b98a"/><circle cx="26" cy="50" r="6" fill="#f2b98a"/><circle cx="74" cy="50" r="6" fill="#f2b98a"/><path d="M27 42Q27 72 50 73Q73 72 73 42Q72 22 50 22Q28 22 27 42Z" fill="#ffd9b0"/>${hair}${eyes}`,
  eye=(x,y,r=3.6)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${K}" stroke="none"/>`,star=(x,y,r,f)=>`<path d="M${Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,q=i%2?r*.44:r;return(x+Math.cos(a)*q).toFixed(1)+' '+(y+Math.sin(a)*q).toFixed(1)}).join('L')}Z" fill="${f}"/>`;
 return[
 {id:'captain',name:'熱血班長',bg:'#e8242f',dot:'#8f0a1e',svg:face(`<path d="M24 45Q17 22 33 20L31 10L43 16L50 6L58 15L69 9L68 20Q83 23 76 45L69 33L61 40L52 30L42 40L33 32Z" fill="#33204f"/>`,`<path d="M33 45L45 49M67 45L55 49" fill="none"/>${eye(41,54)}${eye(59,54)}<path d="M40 61H60Q58 70 50 70Q42 70 40 61Z" fill="#fff" stroke-width="4"/>`,'#ffffff')+`<path d="M69 80L95 84V104H67Z" fill="#ffdf1f"/>${star(81,92.5,9.5,'#e8242f').replace('/>',' stroke-width="2.5"/>')}`},
 {id:'prefect',name:'風紀股長',bg:'#ffc21a',dot:'#d98500',svg:face(`<path d="M25 46Q18 14 50 14Q82 14 75 46L71 34Q50 36 40 24Q36 34 29 35Z" fill="#33204f"/>`,`<path d="M27 43H73L70 57Q61 61 54 55L52 49H48L46 55Q39 61 30 57Z" fill="${K}" stroke-width="4"/><path d="M33 47L39 54M58 47L64 54" stroke="#19d3f0" stroke-width="3.5" fill="none"/><path d="M43 65H57" fill="none"/>`,'#2b4fb8')+`<path d="M50 80L44 88L50 104L56 88Z" fill="#e8242f" stroke-width="4"/>`},
 {id:'duty',name:'值日生',bg:'#1f6b4a',dot:'#0f4630',svg:`<path d="M10 20Q24 10 32 22T56 16M66 88Q78 80 90 90" stroke="#f4f1e4" stroke-width="4" fill="none" opacity=".75"/><g transform="rotate(-12 50 54)"><path d="M14 52H86V76Q86 82 80 82H20Q14 82 14 76Z" fill="#f2efe4"/><path d="M14 66H86" stroke-width="3"/><rect x="10" y="28" width="80" height="26" rx="6" fill="#d98a3a"/><path d="M20 36H62" stroke="#ffc983" stroke-width="4"/>${eye(37,63,4.4)}${eye(63,63,4.4)}<path d="M44 70Q50 77 56 70" stroke-width="4" fill="none"/></g><g fill="#fff" stroke-width="3"><circle cx="14" cy="84" r="6"/><circle cx="27" cy="92" r="4.5"/><circle cx="88" cy="70" r="5"/></g>`},
 {id:'pencil',name:'鉛筆俠',bg:'#19d3f0',dot:'#0a86ab',svg:`<path d="M34 50L6 92L30 86L42 98L70 88L94 92L66 50Z" fill="#e8242f"/><path d="M33 38L50 5L67 38Z" fill="#ffd9a0"/><path d="M43.500 18L50 5L56.500 18Q50 22 43.500 18Z" fill="${K}"/><path d="M33 38Q39 33 44.500 38Q50 33 55.500 38Q61 33 67 38V84H33Z" fill="#ffd21a"/><path d="M44.500 62V84M55.500 62V84" stroke-width="3"/><path d="M33 84H67V95H33Z" fill="#ff8fb5"/><path d="M29 45H71L67 59Q58 62 50 56Q42 62 33 59Z" fill="#5a2bd0" stroke-width="4"/><path d="M36 50L46 53L39 56ZM64 50L54 53L61 56Z" fill="#fff" stroke="none"/>`},
 {id:'eraser',name:'橡皮擦怪',bg:'#ff4a97',dot:'#c01361',svg:`<g transform="rotate(7 50 52)"><path d="M24 14Q36 6 48 11Q62 4 78 16V50H24Z" fill="#fdfaf0"/><path d="M20 46H82V88Q82 93 77 93H25Q20 93 20 88Z" fill="#2465d8"/><path d="M20 82H82" stroke="#fff" stroke-width="5"/><path d="M20 46H82V88Q82 93 77 93H25Q20 93 20 88Z" fill="none"/><circle cx="40" cy="32" r="9.500" fill="#fff"/><circle cx="62" cy="30" r="12" fill="#fff"/>${eye(42,34,4)}${eye(60,33,5)}<path d="M30 56H72L68 72Q51 80 34 72Z" fill="${K}" stroke-width="3"/><path d="M35 57L40 65L45 57L51 65L57 57L62 65L67 57Z" fill="#fff" stroke="none"/></g><g fill="#fdfaf0" stroke-width="3"><path d="M8 80L16 76L17 84ZM88 14L95 18L87 22ZM7 24L13 19L15 27Z"/></g>`},
 {id:'score100',name:'滿分考卷',bg:'#ffeebb',dot:'#e0bd66',svg:`<g transform="rotate(-7 50 50)"><path d="M16 8H70L86 24V94H16Z" fill="#fffef8"/><path d="M70 8V24H86Z" fill="#dcd4bd"/><path d="M25 20H50M25 72H76M25 81H60" stroke="#8fa6c8" stroke-width="3"/><g stroke="#e8242f" stroke-width="7" fill="none"><path d="M27 38L34 32V58"/><ellipse cx="48.500" cy="45" rx="7.500" ry="13"/><ellipse cx="69" cy="45" rx="7.500" ry="13"/><path d="M27 65Q50 60 78 63" stroke-width="4.500"/></g></g>${star(84,82,13,'#ffdf1f')}`},
 {id:'canteen',name:'福利社霸主',bg:'#ff9326',dot:'#d35c00',svg:`<path d="M58 6L68 9L60 40L51 38Z" fill="#ff4a97"/><path d="M26 40H76L69 95H33Z" fill="#d9a066"/><path d="M27 49H75L74 57Q51 63 28 57Z" fill="#f3d3a2" stroke-width="3"/><g fill="${K}" stroke="none"><circle cx="40" cy="88" r="4.600"/><circle cx="51" cy="89" r="4.600"/><circle cx="62" cy="88" r="4.600"/><circle cx="45" cy="80" r="4.600"/><circle cx="57" cy="80" r="4.600"/></g><path d="M21 32H81V41H21Z" fill="#fff"/>${eye(42,64,4)}${eye(60,64,4)}<path d="M45 70Q51 76 57 70" stroke-width="4" fill="none"/><path d="M22 32L16 11L28 19L35 7L42 19L53 12L49 32Z" fill="#ffdf1f"/>`},
 {id:'pigeon',name:'野外大肥鴿',bg:'#5cc6ff',dot:'#1f86c9',svg:`<path d="M42 88V96M34 97H48M60 88V96M54 97H68" stroke="#ff6f61" stroke-width="5" fill="none"/><path d="M76 62L97 54L93 70L80 78Z" fill="#5d6b7c"/><path d="M20 62Q18 40 28 26Q40 10 55 20Q66 28 66 42Q88 48 86 68Q82 90 52 90Q22 90 20 62Z" fill="#a9b6c4"/><path d="M23 50Q36 58 64 46L66 42Q67 34 62 28Q44 40 26 32Q22 40 23 50Z" fill="#7a5bd0" stroke-width="3.500"/><path d="M24 45Q40 51 65 39" stroke="#2fc08a" stroke-width="5" fill="none"/><path d="M48 60Q70 54 82 66Q70 82 50 76Z" fill="#7f8ea0" stroke-width="4"/><circle cx="41" cy="25" r="6.500" fill="#ff9326" stroke-width="3.500"/>${eye(40,25,2.600)}<path d="M29 23L10 32L28 35Z" fill="#ffcf5a" stroke-width="4"/>`},
 {id:'slipper',name:'藍白拖戰神',bg:'#0fa3c4',dot:'#075f86',svg:`<path d="M6 30H24M4 48H18M8 66H22" stroke="#fff" stroke-width="5" fill="none"/><g transform="rotate(28 54 50)"><path d="M38 14Q54 2 70 14Q80 28 73 50Q70 62 74 78Q74 96 55 97Q36 96 36 78Q39 62 35 50Q29 28 38 14Z" fill="#ffffff"/><path d="M43 74H67M42 83H68" stroke="#b9c6d6" stroke-width="3.500"/><path d="M31 34Q54 14 78 34L77 58Q54 40 32 58Z" fill="#1c50d0"/><path d="M40 37L51 42M69 37L58 42" stroke="#fff" stroke-width="5"/></g><path d="M80 10L83 19L92 21L84 26L85 35L78 29L70 32L73 24L68 17L77 18Z" fill="#ffdf1f" stroke-width="3.500"/>`},
 {id:'goldbox',name:'黃金筆芯盒',bg:'#17121f',dot:'#b98a1c',svg:`<g transform="rotate(-24 50 50)" stroke="#fff3c4"><rect x="8" y="32" width="84" height="38" rx="7" fill="#f6b81a" stroke="${K}" stroke-width="9"/><rect x="8" y="32" width="84" height="38" rx="7" fill="#f6b81a" stroke-width="3.500"/><path d="M68 32H85Q92 32 92 39V63Q92 70 85 70H68Z" fill="#c97d08" stroke-width="3.500"/><rect x="16" y="40" width="44" height="22" rx="3" fill="#5a3a06" stroke="${K}" stroke-width="3"/><path d="M20 46H56M20 51H56M20 56H56" stroke="#ffe98c" stroke-width="2.600"/><path d="M75 39V63M82 39V63" stroke="${K}" stroke-width="3"/><path d="M14 36H60" stroke="#fffbe0" stroke-width="3"/></g><g fill="#fffbe0" stroke="none"><path d="M78 6L81 16L91 19L81 22L78 32L75 22L65 19L75 16Z"/><path d="M20 70L22 77L29 79L22 81L20 88L18 81L11 79L18 77Z"/></g>`}]})();
const avatarOf=id=>AVATARS.find(a=>a.id===id)||AVATARS[0];
/* 頭像的 HTML；內容全部來自上面的表，不會放進玩家打的字 */
const avatarSVG=id=>{const a=avatarOf(id);return`<span class="av" style="--av:var(--av-${a.id});--a:${a.bg};--d:${a.dot}"><svg viewBox="0 0 100 100" aria-hidden="true" stroke="#15091f" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">${a.svg}</svg></span>`};
/* 暱稱：最多 8 個字，去掉看不見的控制字元 */
const cleanNick=s=>[...String(s===undefined||s===null?'':s).replace(/[\p{C}\s]+/gu,' ').trim()].slice(0,8).join('').trim();
/* ═════════【頭像】結束 ═════════ */

/* ───────── 玩家存檔【雲端】：只在記憶體裡，由 cloud.js 同步到 Firestore 的 users/{uid} ───────── */
const SAVE_KEY='lead_case_save_v1'; // 舊版留在瀏覽器裡的存檔，只在第一次註冊時讀來搬家
/* ═════════【段位】【班級】【短語】開始 ═════════ */
/* 段位看總勝場；pay 是季末獎勵，看「那一季」贏幾場算出來的段位 */
const RANK_TIERS=[
 {wins:0,id:'transfer',name:'轉學生',pay:0},{wins:5,id:'loner',name:'邊緣人',pay:30},{wins:15,id:'duty',name:'值日生',pay:80},
 {wins:30,id:'monitor',name:'班長',pay:150},{wins:50,id:'prefect',name:'風紀股長',pay:150},{wins:80,id:'dean',name:'學務主任',pay:150}];
const rankOf=w=>RANK_TIERS.filter(t=>w>=t.wins).pop()||RANK_TIERS[0];
const twMonth=()=>twDate().slice(0,7); // 賽季＝台灣時間的月份，例如 2027-01
/* 班級：玩家自己創、自己取名。code 是 6 碼班級代碼（去掉 0/O、1/I/L） */
const CLASS_LETTERS='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const classCode=s=>{const t=String(s===undefined||s===null?'':s).normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');return t.length===6&&[...t].every(c=>CLASS_LETTERS.includes(c))?t:null};
const newClassCode=()=>{const a=new Uint32Array(6);crypto.getRandomValues(a);return[...a].map(v=>CLASS_LETTERS[v%CLASS_LETTERS.length]).join('')};
/* 班名：2～8 個字，中文、注音、日文、英文、數字；空白和符號會自動拿掉 */
const cleanClass=s=>[...String(s===undefined||s===null?'':s).normalize('NFKC').replace(/[^\p{Script=Han}\p{Script=Bopomofo}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9]/gu,'')].slice(0,8).join('');
const BAD_WORDS=/幹你|幹妳|幹林|干你娘|操你|操妳|你媽的|妳媽的|他媽|機掰|雞掰|機八|雞八|懶叫|屌|婊|賤人|賤貨|智障|白癡|白痴|低能|去死|自殺|強姦|強暴|性交|做愛|色情|妓女|雞巴|王八蛋|納粹|支那|黑鬼|fuck|shit|bitch|cunt|dick|penis|nigg|porn|rape|nazi|slut|whore/i;
const className=s=>{const n=cleanClass(s);return[...n].length<2?{err:'班名要 2～8 個字（中文、英文或數字）'}:BAD_WORDS.test(n)?{err:'這個班名不能用，換一個吧'}:{name:n}};
/* 階級：只算線上對戰，總場次和勝率都要到；每次都重新算，勝率掉下來就會降級。
   全校模範班還要是全服前 top 名。firestore.rules 裡有一份一樣的門檻，改這裡也要改那裡 */
const CLASS_TIERS=[
 {id:'model',name:'全校模範班',icon:'cup',total:1000,rate:70,top:3},{id:'gifted',name:'資優班',icon:'grad',total:600,rate:60},
 {id:'sport',name:'體育班',icon:'flame',total:300,rate:50},{id:'normal',name:'普通班',icon:'book',total:100,rate:40},{id:'cow',name:'放牛班',icon:'cow',total:0,rate:0}];
const classRate=(w,l)=>w+l===0?0:Math.round(w/(w+l)*100);
/* 有沒有資格排模範榜（還沒看名次）；勝率四捨五入，所以 1000 場最少只要 695 勝 */
const classFit=(w,l)=>w+l>=CLASS_TIERS[0].total&&classRate(w,l)>=CLASS_TIERS[0].rate,MODEL_WINS=695;
const getClassTier=(totalWins,totalLosses,serverRank=null)=>{const total=totalWins+totalLosses,rate=classRate(totalWins,totalLosses);return CLASS_TIERS.find(t=>total>=t.total&&rate>=t.rate&&(!t.top||serverRank!==null&&serverRank<=t.top))};
/* 保級線：普通班以上、勝率只比門檻高 5% 以內，就回傳再輸下去會掉到哪一級 */
function classRisk(w,l,rank=null){const T=getClassTier(w,l,rank);if(T.id==='cow'||classRate(w,l)-T.rate>5)return null;let q=T;for(let i=1;q===T&&i<99999;i++)q=getClassTier(w,l+i,rank);return q}
/* 身分：班長和風紀股長看職務，其他看幫這個班贏了幾場 */
const CLASS_ROLES=[{id:'leader',name:'班長'},{id:'prefect',name:'風紀股長',max:2},{id:'veteran',name:'資深同學',wins:50},{id:'member',name:'同學',wins:1},{id:'rookie',name:'轉學生',wins:0}];
const getClassRole=(uid,wins,c)=>c.owner===uid?CLASS_ROLES[0]:c.prefects.includes(uid)?CLASS_ROLES[1]:CLASS_ROLES.find(r=>r.wins!==undefined&&wins>=r.wins);
const EMOTES={teacher:'老師在後面！',stink:'這球有夠臭',book:'課本白買了',afterschool:'放學別走'};
/* ═════════【段位】【班級】【短語】結束 ═════════ */
const newSave=()=>({nickname:'同學',avatarId:'captain',wins:0,losses:0,winStreak:0,bestStreak:0, /*【學生證】勝、敗、目前連勝、最高連勝 */lastLoginDate:'',loginStreak:0,bestLogin:0, /*【補給包】上次領取日、連續登入、最長連續登入 */game:{}, /*【雲端】game：配裝、金幣、特效、音量和視角，由 game.js 讀寫 */coins:GACHA.start,unlockedBoxes:[...FREE_BOXES],pityCount:0,stickers:[],parts:{},seasonId:twMonth(),seasonWins:0, /*【段位】賽季 */classId:null,classMove:'',classSeen:'' /*【班級】代碼、上次離開班級是哪個月、上次看到自己班是哪一級 */}); // 【零件】parts：每款盒子 {own 買到第幾級, on 現在裝第幾級}
/* 讀檔：缺欄位、數字怪怪的、不認得的 ID 都會自動補正，不會讓遊戲打不開 */
function readSave(s){
 const d=newSave();if(!s||typeof s!=='object')return d;
 const num=(v,lo,hi,o)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,Math.floor(v))):o;
 d.coins=num(s.coins,0,999999,d.coins);d.pityCount=num(s.pityCount,0,GACHA.pity-1,0);
 d.nickname=cleanNick(s.nickname)||d.nickname;d.avatarId=avatarOf(s.avatarId).id;if(s.game&&typeof s.game==='object')d.game=s.game; // 【頭像】【雲端】
 /* 【學生證】【補給包】舊存檔的 stats:{win,lose} 會搬到 wins、losses */
 const old=s.stats&&typeof s.stats==='object'?s.stats:{};d.wins=num(s.wins,0,999999,num(old.win,0,999999,0));d.losses=num(s.losses,0,999999,num(old.lose,0,999999,0));
 d.winStreak=num(s.winStreak,0,d.wins,0);d.bestStreak=Math.max(d.winStreak,num(s.bestStreak,0,d.wins,0));
 if(/^\d{4}-\d\d-\d\d$/.test(s.lastLoginDate))d.lastLoginDate=s.lastLoginDate;d.loginStreak=num(s.loginStreak,0,99999,0);d.bestLogin=Math.max(d.loginStreak,num(s.bestLogin,0,99999,0));
 d.seasonId=/^\d{4}-\d\d$/.test(s.seasonId)?s.seasonId:'';d.seasonWins=num(s.seasonWins,0,999999,0);d.classId=classCode(s.classId);d.classMove=/^\d{4}-\d\d$/.test(s.classMove)?s.classMove:'';d.classSeen=d.classId&&CLASS_TIERS.some(t=>t.id===s.classSeen)?s.classSeen:''; // 【段位】【班級】
 if(Array.isArray(s.unlockedBoxes))d.unlockedBoxes=LEAD_BOX_TYPES.map(K=>K.id).filter(k=>FREE_BOXES.includes(k)||s.unlockedBoxes.includes(k));
 if(Array.isArray(s.stickers))d.stickers=GACHA_POOL[2].stickers.filter(k=>s.stickers.includes(k));
 if(s.parts&&typeof s.parts==='object')for(const K of LEAD_BOX_TYPES){const q=s.parts[K.id];if(!q||!Array.isArray(q.own))continue;const own=PARTS.map((_,i)=>num(q.own[i],0,2,0));d.parts[K.id]={own,on:own.map((v,i)=>Math.min(v,num(q.on&&q.on[i],0,2,0)))}} // 【零件】
 return d}
const currentSave=newSave(),SAVE=currentSave; // 【雲端】所有進度都在這個物件裡；登入後換成雲端那一份
const writeSave=()=>saveToCloud(); // 【雲端】cloud.js
/* 【零件】某一款盒子買到的等級、現在裝的等級 */
const partSave=k=>{const id=LEAD_BOX_TYPES[k].id;return SAVE.parts[id]||(SAVE.parts[id]={own:[0,0,0,0,0],on:[0,0,0,0,0]})};

