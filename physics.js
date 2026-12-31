/* physics.js ─ 剛體物理：力矩、碰撞、摩擦、凹槽、桌邊平衡，還有每回合怎麼擺文具 */
'use strict';
let TW=1200, TH=740; // 目前這張地圖的外框，隨地圖改變
/* 今天的課堂規則；FLIP=1 時雙方起始位置左右對調（只有吹風的規則會用） */
let RULE=CLASS_RULES[0],FLIP=0;
/* 人數與隊伍：1v1 是 2 盒；2v2 是 4 盒，編號 0、2 藍隊，1、3 紅隊，所以「編號 % 2」就是隊伍，
   照編號輪流出手剛好就是 藍1 → 紅1 → 藍2 → 紅2 */
const TEAM_MODES=['team','quad'], teams=()=>TEAM_MODES.includes(G.mode), NB=()=>teams()?4:2;
const allies=(a,b)=>a.who%2===b.who%2;
const verts=K=>{const x=K.w/2,y=K.h/2,k=y*.62;return K.s==='pen'?[[-x,-y],[x-44,-y],[x-2,-3],[x-2,3],[x-44,y],[-x,y]]:K.s==='cap'?[[-x+k,-y],[x-k,-y],[x,-y+k],[x,y-k],[x-k,y],[-x+k,y],[-x,y-k],[-x,-y+k]]:[[-x,-y],[x,-y],[x,y],[-x,y]]};
const blank=k=>({k,p:[0,0,0,0,0],body:'',cap:'',st:0,name:''}); // 【零件】p＝五個部位目前裝第幾級
/* 【零件】改造後的實際數值；pt 是零件效果，跟著筆芯盒走 */
function statsOf(b){
 const K=LEAD_BOX_TYPES[b.k],pt=partsOf(b),M=K.m*pt.m;
 return{m:M,I:M*(K.w*K.w+K.h*K.h)/12,com:0,v:K.v*Math.pow(K.m/M,.6)*pt.v,e:Math.min(.95,K.e),hp:K.hp,mu:K.mu*pt.mu,pt};
}

/* ───────── 剛體物理：任意凸多邊形，body.x/y 就是重心 ───────── */
const newP=n=>({x:new Float64Array(n),y:new Float64Array(n),nx:new Float64Array(n),ny:new Float64Array(n)});
function setWorld(P,V,x,y,a){
 const c=Math.cos(a),s=Math.sin(a),n=V.length;
 for(let i=0;i<n;i++){P.x[i]=x+V[i][0]*c-V[i][1]*s;P.y[i]=y+V[i][0]*s+V[i][1]*c}
 for(let i=0;i<n;i++){const j=i+1<n?i+1:0,dx=P.x[j]-P.x[i],dy=P.y[j]-P.y[i],l=Math.hypot(dx,dy);P.nx[i]=dy/l;P.ny[i]=-dx/l}
}
const sync=b=>setWorld(b.P,b.V,b.x,b.y,b.a);
function makeBody(who,q){
 const B=G.build[who],K=LEAD_BOX_TYPES[B.k],S=statsOf(B),Z=RULE.size,M=S.m*RULE.mass,I=S.I*RULE.mass*Z*Z,V=verts(K).map(([x,y])=>[(x-S.com)*Z,y*Z]);
 const b={k:B.k,who,x:q.x,y:q.y,a:q.a,vx:0,vy:0,w:0,hw:K.w/2*Z,hh:K.h/2*Z,com:S.com*Z,sz:Z,V,P:newP(V.length),r:Math.max(...V.map(p=>Math.hypot(...p))),m:M,I,im:1/M,ii:1/I,e:S.e,mu:S.mu,vmax:S.v*RULE.v,hp:S.hp,max:S.hp,air:0,dead:null,deadT:0,lost:0,cr:R()*99|0,m0:M,I0:I,...MOD0,sk:null,used:0,keep:0,lotto:0,wild:0,mv:0,hitN:0,v0:0,wt:0,eT:0,rust:0,awk:0,awkOnce:0,pt:S.pt,shk:0,damageStage:0,dmgSeen:0/*【戰損】只給外觀用，不參與任何物理 */};
 sync(b);return b;
}
const clone=b=>{const o={...b,P:newP(b.V.length)};sync(o);return o};
const toWorld=(b,p)=>{const c=Math.cos(b.a),s=Math.sin(b.a);return{x:b.x+p.x*c-p.y*s,y:b.y+p.x*s+p.y*c}};
const toLocal=(b,q)=>{const c=Math.cos(b.a),s=Math.sin(b.a),dx=q.x-b.x,dy=q.y-b.y;return{x:dx*c+dy*s,y:-dx*s+dy*c}};
/* 在局部座標 p（相對重心）施加衝量 J：v += J/m，ω += (r×J)/I */
function applyImpulse(b,p,Jx,Jy){
 const q=toWorld(b,p), rx=q.x-b.x, ry=q.y-b.y;
 b.vx+=Jx*b.im; b.vy+=Jy*b.im;
 b.w+=(rx*Jy-ry*Jx)*b.ii;
}
/* 拉的距離換成實際出力。覺醒時不失控的上限變成 115%，暴衝最高仍是 200% */
const effPow=(b,pow)=>{const P=(b.awk?AWAKE.power:1)*b.pt.pw;return P===1?pow:pow<=1?pow*P:P+(pow-1)*(OVER.max-P)/(OVER.max-1)}; // 【零件】橡皮筋蓄能器也會提高上限
const launch=(b,p,ang,pow)=>{const k=overOf(pow);if(k)ang+=overSkew(k);const J=b.m*b.vmax*effPow(b,pow)*b.vk*(b.rust?.65:1);applyImpulse(b,p,Math.cos(ang)*J,Math.sin(ang)*J);modLaunch(b);overStart(b,k);TURN.t=0;TURN.w=0};

/* ───────── 桌面：由一張或多張桌板拼成，加上地形與桌緣磨砂帶 ───────── */
let MAP=null, STATICS=[], ZONES=[], START=[{x:0,y:0,a:0},{x:0,y:0,a:0}];
const solid=(x,y)=>{for(const s of MAP.slabs)if(x>=s[0]&&y>=s[1]&&x<=s[0]+s[2]&&y<=s[1]+s[3]){if(!s[5])return true;const u=(x-s[0])/s[2]*2-1,v=(y-s[1])/s[3]*2-1;if(u*u+v*v<=1)return true}return false}; // 桌板第 6 格寫 1 = 圓桌
const inPit=(x,y)=>{if(MAP.pits)for(const s of MAP.pits)if(x>=s[0]&&y>=s[1]&&x<=s[0]+s[2]&&y<=s[1]+s[3])return true;return false};
const CELL=10, RIM=95, RIMMU=2.6; let gw=0,gh=0,DOUT,DALL; // 到桌緣／到任何空洞的距離場
function buildFields(){
 gw=Math.ceil(TW/CELL)+2;gh=Math.ceil(TH/CELL)+2;
 const make=f=>{const D=new Float32Array(gw*gh);for(let j=0;j<gh;j++)for(let i=0;i<gw;i++)D[j*gw+i]=i&&j&&i<gw-1&&j<gh-1&&f((i-.5)*CELL,(j-.5)*CELL)?1e4:0;
  for(let j=1;j<gh;j++)for(let i=1;i<gw-1;i++){const k=j*gw+i;D[k]=Math.min(D[k],D[k-1]+10,D[k-gw]+10,D[k-gw-1]+14,D[k-gw+1]+14)}
  for(let j=gh-2;j>=0;j--)for(let i=gw-2;i>0;i--){const k=j*gw+i;D[k]=Math.min(D[k],D[k+1]+10,D[k+gw]+10,D[k+gw+1]+14,D[k+gw-1]+14)}return D};
 DOUT=make((x,y)=>solid(x,y)||inPit(x,y));DALL=MAP.pits?make(solid):DOUT;
}
const look=(D,x,y)=>{const i=(x/CELL+1)|0,j=(y/CELL+1)|0;return x<0||y<0||i>=gw||j>=gh?0:D[j*gw+i]};
const inZone=(z,x,y)=>{const c=z.c,s=z.s,dx=x-z.x,dy=y-z.y,u=(dx*c+dy*s)/z.hw,v=(-dx*s+dy*c)/z.hh;return z.round?u*u+v*v<1:u<1&&u>-1&&v<1&&v>-1};
function surf(x,y,flat){
 if(flat)return MAP.friction*WET;
 let m=MAP.friction*WET;for(const z of ZONES)if(z.mu!==1&&inZone(z,x,y)){m*=z.mu;break}
 const d=look(DOUT,x,y);if(d<RIM)m*=1+((MAP.rim||RIMMU)-1)*Math.min(1,(1-d/RIM)*1.6);return m;
}
/* ───────── 轉盤：出手後才慢慢轉，快停時減速，瞄準時不動 ─────────
 * 地圖寫 turn:{w:每秒轉幾弧度, on:轉幾秒}，再放一個 spin:1 的圓形區域。
 * 上面的東西會跟著轉；滑進去的筆芯盒因為摩擦力，會被帶著偏移和旋轉。 */
const TURN={a:0,t:99,w:0};let SPIN=null;
const onSpin=(b,m=0)=>!!SPIN&&Math.hypot(b.x-SPIN.x,b.y-SPIN.y)<SPIN.hw+m;
function turnStep(dt){
 SPIN=ZONES.find(z=>z.spin)||null;if(!SPIN)return;const w0=TURN.w,T=MAP.turn;TURN.t+=dt;TURN.w=T.w*clamp(1-(TURN.t-T.on)/.7,0,1);if(!TURN.w&&!w0)return;
 const d=TURN.w*dt,c=Math.cos(d),s=Math.sin(d);TURN.a+=d;
 for(const o of STATICS){if(o.fixed||!onSpin(o)||o.im&&(o.vx||o.vy||o.w))continue;const x=o.x-SPIN.x,y=o.y-SPIN.y;o.x=SPIN.x+x*c-y*s;o.y=SPIN.y+x*s+y*c;o.a+=d;OB[o.kind].p.forEach((p,i)=>setWorld(o.parts[i],p,o.x,o.y,o.a));
  if(!o.im){o.vx=-TURN.w*(o.y-SPIN.y);o.vy=TURN.w*(o.x-SPIN.x);o.w=TURN.w}}}
/* 東西要嘛整個在轉盤上，要嘛整個在外面 */
const spinOK=o=>{const z=MAP.turn&&ZONES.find(z=>z.spin);if(!z)return true;const d=Math.hypot(o.x-z.x,o.y-z.y);return d<z.hw-o.r-3||d>z.hw+o.r+3};
/* 電風扇：只推正在滑的盒子，越輕推得越多；停著的不會自己飄 */
let GUST=0; // 微風：0 沒風，1 往右，-1 往左。電風扇規則時不疊加
function blow(b,dt){
 if(!(b.vx||b.vy||b.w))return;const grip=GRAV*b.mu*b.fr*surf(b.x,b.y,b.flat);
 if(RULE.wind)b.vx+=Math.min(RULE.wind/b.m,grip*RULE_MAX.wind)*dt;else b.vx+=GUST*Math.min(BREEZE.force/b.m,grip*BREEZE.cap)*dt}
/* 桌面摩擦：六個接觸點各自算滑動摩擦，前緣壓力較大，所以旋轉時會自然走弧線 */
/* 收尾煞車：速度和自旋都低於門檻時，每秒多減 stop 這麼多速度，俐落停住 */
const BRAKE={v:45,w:1.2,stop:700,spin:12};
const PADS=[[-.78,-.7],[0,-.7],[.78,-.7],[-.78,.7],[0,.7],[.78,.7]];
function slide(b,dt){
 const sp=Math.hypot(b.vx,b.vy);
 const ride=TURN.w&&onSpin(b,b.r);
 if(!b.tip&&!ride&&sp<5&&Math.abs(b.w)<.12){b.vx=b.vy=b.w=0;return}
 const c=Math.cos(b.a),s=Math.sin(b.a),ux=sp>1?b.vx/sp:0,uy=sp>1?b.vy/sp:0;
 let fx=0,fy=0,tq=0;
 for(const p of PADS){
  const lx=p[0]*b.hw-b.com,ly=p[1]*b.hh,rx=lx*c-ly*s,ry=lx*s+ly*c;
  let vx=b.vx-b.w*ry,vy=b.vy+b.w*rx;if(ride&&inZone(SPIN,b.x+rx,b.y+ry)){vx+=TURN.w*(b.y+ry-SPIN.y);vy-=TURN.w*(b.x+rx-SPIN.x)}const v=Math.hypot(vx,vy);
  const N=(1+.85*clamp((rx*ux+ry*uy)/b.hw,-1,1))/6,k=-b.mu*b.fr*surf(b.x+rx,b.y+ry,b.flat)*GRAV*N*(b.tip?.12:1)/Math.max(v,9);
  fx+=vx*k;fy+=vy*k;tq+=rx*vy*k-ry*vx*k;
 }
 /* 馬格納斯弧線：側向加速度 = 自旋 × 速度 × 係數，方向是 (-vy, vx)／速度，兩個速度互相約掉 */
 const mg=(b.awk?MAGNUS_COEFF*AWAKE.magnus:MAGNUS_COEFF)*b.pt.mg;fx-=b.w*b.vy*mg;fy+=b.w*b.vx*mg;
 b.vx+=fx*dt;b.vy+=fy*dt;b.w+=tq*b.m*b.ii*dt;
 b.w*=1-.25*dt;
 if(!b.tip&&!ride&&sp<BRAKE.v&&Math.abs(b.w)<BRAKE.w){const v=Math.hypot(b.vx,b.vy),k=v?Math.max(0,1-BRAKE.stop*dt/v):0;b.vx*=k;b.vy*=k;b.w*=1-BRAKE.spin*dt} // 桌邊傾斜或轉盤上不煞
}
/* 凸多邊形碰撞：分離軸 + 邊緣裁切 */
let SI=0;
function sep(P,Q){let best=-1e9;const n=P.x.length,m=Q.x.length;for(let i=0;i<n;i++){const nx=P.nx[i],ny=P.ny[i],o=P.x[i]*nx+P.y[i]*ny;let mn=1e9;for(let j=0;j<m;j++){const d=Q.x[j]*nx+Q.y[j]*ny-o;if(d<mn)mn=d}if(mn>best){best=mn;SI=i}}return best}
const gap=(P,Q)=>Math.max(sep(P,Q),sep(Q,P));
function hitP(A,B){
 const sa=sep(A,B),ia=SI;if(sa>0)return null;const sb=sep(B,A),ib=SI;if(sb>0)return null;
 const useA=sa>=sb-.02,P=useA?A:B,Q=useA?B:A,i=useA?ia:ib,n=P.x.length,m=Q.x.length,nx=P.nx[i],ny=P.ny[i],i2=(i+1)%n;
 let k=0,mn=9;for(let j=0;j<m;j++){const d=Q.nx[j]*nx+Q.ny[j]*ny;if(d<mn){mn=d;k=j}}
 let a={x:Q.x[k],y:Q.y[k]},b={x:Q.x[(k+1)%m],y:Q.y[(k+1)%m]};
 const tx=-ny,ty=nx,rx=P.x[i],ry=P.y[i];
 for(const[ox,oy,sg]of[[rx,ry,-1],[P.x[i2],P.y[i2],1]]){
  const da=((a.x-ox)*tx+(a.y-oy)*ty)*sg,db=((b.x-ox)*tx+(b.y-oy)*ty)*sg;
  if(da>0&&db>0)return null;
  if(da>0||db>0){const t=da/(da-db),q={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};if(da>0)a=q;else b=q}
 }
 const pts=[a,b].filter(q=>(q.x-rx)*nx+(q.y-ry)*ny<=.02);
 return pts.length?{n:useA?[nx,ny]:[-nx,-ny],pen:-Math.max(sa,sb),pts}:null;
}
const hit=(A,B)=>{const dx=B.x-A.x,dy=B.y-A.y,r=A.r+B.r;return dx*dx+dy*dy>r*r?null:hitP(A.P,B.P)};
const hitO=(b,o)=>{const dx=o.x-b.x,dy=o.y-b.y,r=b.r+o.r;if(dx*dx+dy*dy>r*r)return null;for(const p of o.parts){const h=hitP(b.P,p);if(h)return h}return null};
/* 衝量解算：法線彈性 + 切線摩擦，含角動量；回傳法線總衝量 */
function solve(A,B,h,e,mu){
 const[nx,ny]=h.n,C=h.pts.map(p=>{
  const ax=p.x-A.x,ay=p.y-A.y,bx=p.x-B.x,by=p.y-B.y,an=ax*ny-ay*nx,bn=bx*ny-by*nx,at=ax*nx+ay*ny,bt=bx*nx+by*ny;
  const c={ax,ay,bx,by,jn:0,jt:0,kn:1/(A.im+B.im+an*an*A.ii+bn*bn*B.ii),kt:1/(A.im+B.im+at*at*A.ii+bt*bt*B.ii)};
  const v=(B.vx-B.w*by-A.vx+A.w*ay)*nx+(B.vy+B.w*bx-A.vy-A.w*ax)*ny;
  c.goal=v<-25?-e*v:0;return c});
 const push=(c,jx,jy)=>{A.vx-=jx*A.im;A.vy-=jy*A.im;A.w-=(c.ax*jy-c.ay*jx)*A.ii;B.vx+=jx*B.im;B.vy+=jy*B.im;B.w+=(c.bx*jy-c.by*jx)*B.ii};
 for(let i=0;i<6;i++)for(const c of C){
  let rx=B.vx-B.w*c.by-A.vx+A.w*c.ay,ry=B.vy+B.w*c.bx-A.vy-A.w*c.ax;
  let j=Math.max(c.jn+(c.goal-(rx*nx+ry*ny))*c.kn,0),d=j-c.jn;c.jn=j;push(c,nx*d,ny*d);
  rx=B.vx-B.w*c.by-A.vx+A.w*c.ay;ry=B.vy+B.w*c.bx-A.vy-A.w*c.ax;
  j=clamp(c.jt+(rx*ny-ry*nx)*c.kt,-mu*c.jn,mu*c.jn);d=j-c.jt;c.jt=j;push(c,-ny*d,nx*d);
 }
 const s=Math.max(h.pen-.2,0)*.6/(A.im+B.im);
 A.x-=nx*s*A.im;A.y-=ny*s*A.im;B.x+=nx*s*B.im;B.y+=ny*s*B.im;
 return C.reduce((a,c)=>a+c.jn,0);
}
const center=h=>h.pts.length>1?{x:(h.pts[0].x+h.pts[1].x)/2,y:(h.pts[0].y+h.pts[1].y)/2}:h.pts[0];
/* ───────── 可破壞掩體 ─────────
 * 夠快（或覺醒中）就貫穿：掩體消失、盒子保留 keep 的速度、不反彈。
 * 不夠快就照一般剛體反彈，並扣 1 點耐久；連續貼著只算一下。回傳 true＝已經貫穿，不用再解碰撞 */
let coverT=0,coverLost=0;
function coverPierce(b,o,h,ev){
 const v=b.vx*h.n[0]+b.vy*h.n[1];if(v<(b.awk?COVER.awake:COVER.pierce)*(b.pt.blade?.7:1))return false; // 【零件】刀片尖角
 o.hp=0;o.gone=1;coverLost=1;b.vx*=COVER.keep;b.vy*=COVER.keep;ev.smash&&ev.smash(b,o,center(h),v,1);return true}
function coverHit(b,o,J,h,ev){
 const last=o.lt;o.lt=coverT;if(J<COVER.min||coverT-last<COVER.gap)return;
 o.hp-=b.pt.blade?2:1;if(o.hp<=0){o.gone=1;coverLost=1;ev.smash&&ev.smash(b,o,center(h),J,0)}else ev.dent&&ev.dent(b,o,center(h),J)}
/* 校園桌每小局擺 1～2 座在兩隊之間；不能壓到東西，也不能把路封死 */
/* 大地圖：城牆一對一對擺，兩邊對稱；第一對在中線附近，其他守在外側 */
function addWalls(){
 const B=START.map((q,i)=>makeBody(i,q)),n=MAP.walls[0]+(R()*(MAP.walls[1]-MAP.walls[0]+1)|0),X=[[930,1150],[130,520],[560,940]];
 const ok=o=>o.parts.every(p=>inside(p,18)&&B.every(b=>gap(p,b.P)>54)&&STATICS.every(l=>l.parts.every(q=>gap(p,q)>16)));
 for(let i=0;i<n;i++)for(let k=0;k<90;k++){const x=rnd(...X[i%3]),y=rnd(110,TH-110),a=R()*TAU,kd=R()<.7?'workbook':'exam_stack',o=place(kd,x,y,a),t=place(kd,TW-x,TH-y,a+Math.PI);
  if(!ok(o)||!ok(t)||o.parts.some(p=>t.parts.some(q=>gap(p,q)<=16)))continue;STATICS.push(o,t);buildRoute(B[1],true);if(route(B[0],B[1])>=2900){STATICS.length-=2;continue}break}}
function addCovers(){
 if(!COVER.maps.includes(MAP.id))return;if(MAP.big){addWalls();return}const B=START.map((q,i)=>makeBody(i,q)),A=B[0],Z=B[1],n=1+(R()<COVER.more),base=Math.atan2(Z.y-A.y,Z.x-A.x),L=Math.hypot(Z.x-A.x,Z.y-A.y);let got=0;
 for(let k=0;k<140&&got<n;k++){const t=rnd(.26,.74),s=rnd(-1,1)*(90+k*1.6),o=place(R()<.5?'workbook':'exam_stack',A.x+Math.cos(base)*L*t-Math.sin(base)*s,A.y+Math.sin(base)*L*t+Math.cos(base)*s,base+Math.PI/2+rnd(-.45,.45));
  if(!o.parts.every(p=>inside(p,18)&&B.every(b=>gap(p,b.P)>58)&&STATICS.every(l=>l.parts.every(q=>gap(p,q)>16)))||!spinOK(o))continue;
  STATICS.push(o);buildRoute(Z,true);if(route(A,Z)>=2900){STATICS.pop();continue}got++}}
function step(bodies,dt,ev){
 coverT+=dt;
 if(MAP.turn)turnStep(dt);else SPIN=null;
 for(const b of bodies){if(b.dead==='fall')continue;if(b.vx||b.vy||b.w||TURN.w&&onSpin(b,b.r)){if(b.wild)overMove(b,dt);slide(b,dt);if(RULE.wind||GUST)blow(b,dt);edgeGrip(b,dt);b.x+=b.vx*dt;b.y+=b.vy*dt;b.a+=b.w*dt;sync(b);if(ZONES.length)zoneStep(b,ev)}if(b.sk||b.eT>0)modMove(b,dt,ev,bodies)}
 /* 每一對筆芯盒都要算碰撞；隊友之間也一樣會反彈、傳遞力矩 */
 for(let i=0;i<bodies.length-1;i++)for(let j=i+1;j<bodies.length;j++){const A=bodies[i],B=bodies[j];if(A.dead||B.dead||(A.x-B.x)**2+(A.y-B.y)**2>(A.r+B.r+1)**2)continue;const h=hit(A,B);if(h){const a0=[A.vx,A.vy],b0=[B.vx,B.vy],J=solve(A,B,h,(A.e+B.e)/2,.28);A.wild*=.35;B.wild*=.35;if(A.sk||B.sk)modHit(A,B,J,h.n,a0,b0,ev);partHit(A,B,J,h.n,a0,b0,ev);sync(A);sync(B);const q=J/RULE.mass;if(q>12)ev.box(q,center(h),h.n,A,B)}}
 for(const b of bodies)if(!b.dead){if(!b.ghost)for(const o of STATICS){const dx=o.x-b.x,dy=o.y-b.y,rr=b.r+o.r;if(dx*dx+dy*dy>rr*rr||o.brk&&o.gone)continue;for(const p of o.parts){const h=hitP(b.P,p);if(h){if(o.brk&&coverPierce(b,o,h,ev))break;const J=solve(b,o,h,bounce(b,o),o.f);if(b.candy&&J>60*b.m){b.candy--;b.vx*=1.15;b.vy*=1.15;b.dmg*=1.15}sync(b);if(J>12*b.m)ev.wall(b,o,J/b.m,center(h));if(o.brk)coverHit(b,o,J/b.m,h,ev)}}}
  /* 桌邊判定：重心在桌上就撐得住；越過桌緣開始傾斜滑落，整個離開桌面才算掉下去 */
  if(supported(b))b.air=b.tip=0;else if(b.guard||b.rim)modSave(b,ev);
  else{b.air+=dt;b.tip=1;if(hang(b)>=.999||b.air>EDGE.max)ev.out(b);else{b.vx+=HX*EDGE.slide/b.pt.eg*dt;b.vy+=HY*EDGE.slide/b.pt.eg*dt}}}
 if(coverLost){coverLost=0;STATICS=STATICS.filter(o=>!(o.brk&&o.gone))}
 if(MAP.id&&STATICS.some(o=>o.im))propStep(dt,ev);
}
const still=b=>b.vx===0&&b.vy===0&&b.w===0;
/* 加時（2v2 與大地圖）：打太久時，小力碰撞也會開始痛 */
const lateOn=()=>teams()||!!MAP.big;
const lateK=()=>lateOn()?clamp(1+(G.shots-LATE.from)*LATE.step,1,LATE.max):1;
const damageOf=(J,b)=>J<70?0:46*(1-Math.exp(-(J-40)/720))*(b?SHARP[LEAD_BOX_TYPES[b.k].g]*b.dmg:1);
const toward=(a,b)=>{const d=Math.hypot(b.x-a.x,b.y-a.y)||1;return[(b.x-a.x)/d,(b.y-a.y)/d,d]};
/* 要滑行 d 這麼遠，需要多少初速 */
const slideV=(b,d)=>Math.sqrt(2*GRAV*b.mu*MAP.friction*WET*Math.max(d,0));
const skillOf=b=>SKILLS[LEAD_BOX_TYPES[b.k].skill];
/* 把加成套到身上；質量改變時轉動慣量一起變 */
function setMods(b,m){Object.assign(b,MOD0,m||{});b.m=b.m0*b.mass;b.I=b.I0*b.mass;b.im=1/b.m;b.ii=1/b.I}
const clearSkill=b=>{const g=b.ghost;setMods(b);b.sk=null;b.lotto=0;if(g)unstick(b)};

/* ───────── 技能對物理的影響（正式對局、瞄準預測、電腦預演共用） ───────── */
function modLaunch(b){ // 緊接在 launch 之後
 if(b.wk!==1)b.w*=b.wk;if(b.spin){const s=Math.sign(b.w)||1;b.wt=clamp(Math.abs(b.w),b.spin,34);b.w=s*b.wt}
 if(b.str&&Math.abs(b.w)>5)b.dmg=b.kb=1;b.v0=Math.hypot(b.vx,b.vy);b.mv=1;b.hitN=0;b.shk=0}
function modMove(b,dt,ev,all){
 const v=Math.hypot(b.vx,b.vy);
 if(b.spin&&b.wt&&v>45&&Math.abs(b.w)<b.wt*.85)b.w=(Math.sign(b.w)||1)*b.wt*.85;
 if(b.dash&&b.mv&&v<b.v0*.42&&v>18){const k=b.v0*b.dash/v;b.vx*=k;b.vy*=k;b.dash=0;ev.dash&&ev.dash(b)}
 if(b.eT>0&&(b.eT-=dt)<=0){b.vx+=b.eX;b.vy+=b.eY;ev.echo&&ev.echo(b,b.eJ)}
 if(b.slam&&b.mv&&b.hitN>=0&&v===0&&b.w===0){b.slam=0;for(const o of all)if(o!==b&&!o.dead){const[x,y,d]=toward(b,o);if(d<330){const u=slideV(o,clamp(270-d*.55,60,210))/Math.sqrt(o.mass);o.vx+=x*u;o.vy+=y*u;ev.box(150,{x:o.x-x*30,y:o.y-y*30},[x,y],b,o)}}ev.slam&&ev.slam(b)}
 if((b.guard||b.rim)&&v>8){const D=look(DALL,b.x,b.y),D2=look(DALL,b.x+b.vx*.02,b.y+b.vy*.02);
  if(!solid(b.x,b.y)||D<30&&D2<D||v>400&&look(DALL,b.x+b.vx*.06,b.y+b.vy*.06)<12){
   const q=nearest(b.x,b.y,44);if(b.rim){let gx=look(DALL,b.x+22,b.y)-look(DALL,b.x-22,b.y),gy=look(DALL,b.x,b.y+22)-look(DALL,b.x,b.y-22);const l=Math.hypot(gx,gy)||1;gx/=l;gy/=l;const n=b.vx*gx+b.vy*gy;if(n<0){b.vx-=2*n*gx;b.vy-=2*n*gy}b.rim=0;ev.rim&&ev.rim(b)}
   else{b.vx=b.vy=b.w=0;b.guard--;ev.guard&&ev.guard(b)}
   if(!solid(b.x,b.y)){b.x=q.x;b.y=q.y}b.air=0;sync(b)}}
}
/* 兩盒相撞之後：n 由 A 指向 B，a0／b0 是撞擊前的速度。撞到隊友只有推力，不會觸發也不會用掉命中效果 */
function modHit(A,B,J,n,a0,b0,ev){
 for(const[me,yo,s,m0,y0]of[[A,B,1,a0,b0],[B,A,-1,b0,a0]]){
  if(yo.kbIn!==1){yo.vx=y0[0]+(yo.vx-y0[0])*yo.kbIn;yo.vy=y0[1]+(yo.vy-y0[1])*yo.kbIn}
  if(!me.mv||J<70)continue;const f=yo.kbIn,pal=allies(me,yo); // 只有正在出手的那一方才算攻擊
  if(me.kb!==1){const k=J*(me.kb-1)*yo.im*f;yo.vx+=n[0]*s*k;yo.vy+=n[1]*s*k}
  if(yo.thorn&&!pal){const k=J*yo.thorn*me.im;me.vx-=n[0]*s*k;me.vy-=n[1]*s*k;ev.thorn&&ev.thorn(yo)}
  if(me.hitN<3&&me.sweep){const[x,y]=toward(me,yo),k=me.sweep*(me.hitN?.45:1)*f/Math.sqrt(yo.m);yo.vx+=x*k;yo.vy+=y*k;yo.w+=Math.sign(me.w)*5*f}
  if(pal)continue;
  if(!me.hitN){if(me.norec){me.vx=m0[0]*.45;me.vy=m0[1]*.45}
   if(me.echo){yo.eT=.13;const k=J*me.echo*yo.im*f;yo.eX=n[0]*s*k;yo.eY=n[1]*s*k;yo.eJ=J*me.echo/RULE.mass;yo.eW=me.who}
   if(me.sk&&me.sk.hit)me.sk.hit(me,yo,J,n)}
  me.hitN++}}
/* 【零件】鋼芯比較難被撞飛；金屬彈簧蓋每一手第一次撞到敵人會多一道衝擊波。撞隊友不算 */
function partHit(A,B,J,n,a0,b0,ev){
 if(allies(A,B))return;for(const[me,yo,s,y0]of[[A,B,1,b0],[B,A,-1,a0]]){const kr=yo.mv?1:yo.pt.kr;
  if(kr!==1){yo.vx=y0[0]+(yo.vx-y0[0])*kr;yo.vy=y0[1]+(yo.vy-y0[1])*kr}
  if(me.pt.shock&&me.mv&&!me.shk&&J>=70){me.shk=1;const k=J*me.pt.shock*yo.im*kr;yo.vx+=n[0]*s*k;yo.vy+=n[1]*s*k;ev.shock&&ev.shock(me,yo)}}}
/* 被震動的障礙物：跳到附近的新位置，不會壓到盒子或掉下桌 */
const roomFor=(t,o)=>!(!spinOK(t)||t.parts.some(p=>[...p.x].some((X,i)=>look(DALL,X,p.y[i])<8))||STATICS.some(s=>s!==o&&t.parts.some(p=>s.parts.some(q=>gap(p,q)<10)))||G.b.some(b=>!b.dead&&t.parts.some(p=>gap(p,b.P)<6)));
const shiftTo=(o,t,low)=>{o.from=[o.x,o.y,o.a];o.x=t.x;o.y=t.y;o.a=t.a;o.parts=t.parts;o.r=t.r;o.hop=1;o.low=low?1:0}; // low＝貼著桌面滑，不跳起來
function jolt(){for(const o of STATICS)for(let k=0;k<14&&!o.fixed;k++){const a=R()*TAU,d=rnd(26,96)*(1-k*.05),x=o.x+Math.cos(a)*d,y=o.y+Math.sin(a)*d,t=place(o.kind,x,y,o.a+rnd(-.9,.9));
  if(!roomFor(t,o))continue;shiftTo(o,t);break}}
const overOf=pow=>clamp(pow-1,0,OVER.max-1);
const overSkew=k=>(R()<.5?-1:1)*OVER.skew*Math.pow(k,1.15)*rnd(.15,1);
function overStart(b,k){b.wild=k;if(!k)return;b.wT=0;b.wA=R()*TAU;b.wB=R()*TAU;b.w+=k*rnd(-1,1)*OVER.spin}
function overMove(b,dt){
 const v=Math.hypot(b.vx,b.vy);if(v<60){b.wild=0;return}
 b.wT+=dt;const r=b.wild*(OVER.a1*Math.sin(b.wA+OVER.f1*b.wT)+OVER.a2*Math.sin(b.wB+OVER.f2*b.wT))*dt,c=Math.cos(r),s=Math.sin(r),x=b.vx;
 b.vx=x*c-b.vy*s;b.vy=x*s+b.vy*c;b.w+=r*2.2}
/* 已經滑出桌緣時的救援：煞停或反彈都放回桌面內側 */
function modSave(b,ev){const q=nearest(b.x,b.y,44),x=q.x-b.x,y=q.y-b.y,l=Math.hypot(x,y)||1;b.x=q.x;b.y=q.y;if(b.rim){const n=(b.vx*x+b.vy*y)/l;if(n<0){b.vx-=2*n*x/l;b.vy-=2*n*y/l}b.rim=0;ev.rim&&ev.rim(b)}else{b.vx=b.vy=b.w=0;b.guard--;ev.guard&&ev.guard(b)}b.air=0;sync(b)}
/* 穿透結束時如果卡在障礙物裡，慢慢推到旁邊 */
function unstick(b){for(let k=0;k<160;k++){let any=0;for(const o of STATICS){const h=hitO(b,o);if(h&&h.pen>.3){any=1;b.x-=h.n[0]*Math.min(h.pen+.4,6);b.y-=h.n[1]*Math.min(h.pen+.4,6);sync(b)}}if(!any)break}if(!solid(b.x,b.y)){const q=nearest(b.x,b.y,50);b.x=q.x;b.y=q.y;sync(b)}}
function place(kind,x,y,a){const D=OB[kind],o={kind,x,y,a,vx:0,vy:0,w:0,im:D.m?1/D.m:0,ii:D.m?12/(D.m*bounds(kind).reduce((a,v)=>a+v*v,0)):0,e:D.e===undefined?MAP.restitution:D.e,f:D.f,r:D.r,wob:0,...(D.brk?{brk:1,hp:OBSTACLE_TYPES[kind].hp,lt:-9}:0),parts:D.p.map(p=>newP(p.length))};D.p.forEach((p,i)=>setWorld(o.parts[i],p,x,y,a));return o}
const prep=z=>{z.c=Math.cos(z.a);z.s=Math.sin(z.a);if(z.friction)z.mu=z.friction/MAP.friction;return z};

/* ───────── 地形與會動的文具 ───────── */
/* 撞到文具的反彈：彈性超過 1 的（培養皿）會把盒子彈得更快，但已經很快時不再加速 */
const bounce=(b,o)=>{const e=bounce1(b,o);return b.pt.rt&&e<.97?Math.min(.97,e+b.pt.rt):e}; // 【零件】橡皮擦緩衝角
const bounce1=(b,o)=>RULE.bounce===1?bounce0(b,o):Math.hypot(b.vx,b.vy)>950?.92:Math.min(RULE_MAX.bounce,bounce0(b,o)*RULE.bounce);
const bounce0=(b,o)=>b.candy?1:o.e>1?(Math.hypot(b.vx,b.vy)>950?.92:o.e):Math.min(.97,o.e*(.82+.3*b.e));
/* 進入特殊區域的那一刻：凹槽會讓斜著滑過的盒子順著溝偏一點 */
function zoneStep(b,ev){
 let k=null;for(const z of ZONES)if(z.fx&&inZone(z,b.x,b.y)){k=z;break}
 if(k&&b.zn!==undefined&&b.zn!==k){const v=Math.hypot(b.vx,b.vy);
  if(k.fx==='groove'&&v>90){const dx=-k.s,dy=k.c,al=(b.vx*dx+b.vy*dy)/v,A=Math.abs(al);if(A>.1&&A<.98){const sg=Math.sign(al),t=.17*Math.sqrt(A)*Math.sign(b.vx*dy*sg-b.vy*dx*sg),c=Math.cos(t),s=Math.sin(t),x=b.vx;b.vx=x*c-b.vy*s;b.vy=x*s+b.vy*c;b.w+=Math.sign(t)*Math.min(2.4,v/260)}}
  if(ev.zone&&v>70)ev.zone(b,k)}
 b.zn=k}
/* 可以推走的文具（OB 裡有寫 m 重量的） */
const propsMoving=()=>!!MAP.turn&&TURN.t<MAP.turn.on+.8||STATICS.some(o=>o.im&&(o.vx||o.vy||o.w));
/* 圓桿的筆：橫著滾很順，縱向會卡住 */
function rollStep(o,dt){
 const x=Math.cos(o.a),y=Math.sin(o.a),F=GRAV*MAP.friction*WET*dt;let u=o.vx*x+o.vy*y,n=-o.vx*y+o.vy*x;
 const cut=(v,d)=>Math.abs(v)<=d?0:v-Math.sign(v)*d;u=cut(u,F*PEN.skid);n=cut(n,F*PEN.roll+Math.abs(n)*PEN.damp*dt);o.w=cut(o.w*Math.max(0,1-3*dt),2.4*dt);
 if(Math.abs(n)<9&&!u&&Math.abs(o.w)<.25)n=o.w=0;o.vx=u*x-n*y;o.vy=u*y+n*x;return o.vx||o.vy||o.w}
function propStep(dt,ev){
 let lost=0;for(const o of STATICS){if(!o.im||!(o.vx||o.vy||o.w))continue;if(OB[o.kind].roll){if(!rollStep(o,dt))continue}else{const v=Math.hypot(o.vx,o.vy),d=GRAV*1.3*MAP.friction*WET*(OB[o.kind].sl||1)*dt;
  if(v<=d&&Math.abs(o.w)<.3){o.vx=o.vy=o.w=0;continue}if(v>d){o.vx-=o.vx/v*d;o.vy-=o.vy/v*d}else o.vx=o.vy=0;o.w*=Math.max(0,1-5*dt);o.w-=Math.sign(o.w)*Math.min(Math.abs(o.w),3*dt)}
  o.x+=o.vx*dt;o.y+=o.vy*dt;o.a+=o.w*dt;const V=OB[o.kind].p;V.forEach((p,i)=>setWorld(o.parts[i],p,o.x,o.y,o.a));
  for(const q of STATICS){if(q===o)continue;const x=q.x-o.x,y=q.y-o.y,r=q.r+o.r;if(x*x+y*y>r*r)continue;for(const p of q.parts){const h=hitP(o.parts[0],p);if(h)solve(o,q,h,.2,.5)}}
  if(look(DALL,o.x,o.y)<=0){o.gone=1;lost=1;ev.drop&&ev.drop(o)}}
 if(lost)STATICS=STATICS.filter(o=>!o.gone)}
/* 預演（瞄準線、電腦試打）前先記住位置，演完放回去 */
function holdProps(){const L=STATICS,cv=L.filter(o=>o.brk).map(o=>[o,o.hp,o.lt]),z=MAP.turn&&ZONES.find(z=>z.spin),T={...TURN},S=L.filter(o=>o.im||z&&Math.hypot(o.x-z.x,o.y-z.y)<z.hw).map(o=>[o,o.x,o.y,o.a]);if(!S.length&&!z&&!cv.length)return()=>{};
 return()=>{STATICS=L;for(const[o,hp,lt]of cv){o.hp=hp;o.lt=lt;o.gone=0}Object.assign(TURN,T);for(const[o,x,y,a]of S){o.x=x;o.y=y;o.a=a;o.vx=o.vy=o.w=0;o.gone=0;OB[o.kind].p.forEach((p,i)=>setWorld(o.parts[i],p,x,y,a))}}}
/* 每款盒子身上的取樣點（局部座標，已扣掉重心位移） */
function gridOf(b){if(b.grid)return b.grid;const L=[],V=b.V,n=V.length,x0=-b.hw-b.com;
 for(let i=1;i<=72;i++){const x=x0+(i*.7548776662%1)*b.hw*2,y=-b.hh+(i*.5698402910%1)*b.hh*2;let ok=1;for(let k=0;k<n&&ok;k++){const p=V[k],q=V[(k+1)%n];if((q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0])<-1e-6)ok=0}if(ok)L.push(x,y)}
 return b.grid=L}
/* 超出桌面的比例 HQ，往外的方向 HX/HY；整個都在桌上時很快就跳出 */
let HQ=0,HX=0,HY=0;
function hang(b){
 HQ=0;if(look(DALL,b.x,b.y)>b.r+14)return 0;
 const L=gridOf(b),n=L.length/2,c=Math.cos(b.a),s=Math.sin(b.a);let o=0,ox=0,oy=0,ix=0,iy=0;
 for(let i=0;i<n;i++){const u=L[i*2],v=L[i*2+1],x=u*c-v*s,y=u*s+v*c;if(solid(b.x+x,b.y+y)){ix+=x;iy+=y}else{o++;ox+=x;oy+=y}}
 if(!o)return 0;if(o<n){ox=ox/o-ix/(n-o);oy=oy/o-iy/(n-o)}const l=Math.hypot(ox,oy)||1;HX=ox/l;HY=oy/l;return HQ=o/n}
/* 兩頭都搭在桌上（直著跨過桌縫）也算撐得住 */
function bridged(b){
 const gx=b.x,gy=b.y,A=[],P=b.P,n=P.x.length;
 for(let i=0;i<n;i++){const j=(i+1)%n;for(const t of[0,.5]){const x=P.x[i]+(P.x[j]-P.x[i])*t,y=P.y[i]+(P.y[j]-P.y[i])*t;if(solid(x,y))A.push(Math.atan2(y-gy,x-gx))}}
 if(A.length<2)return false;A.sort((p,q)=>p-q);let g=A[0]+TAU-A[A.length-1];for(let i=1;i<A.length;i++)g=Math.max(g,A[i]-A[i-1]);return g<Math.PI-.05}
const supported=b=>solid(b.x,b.y)||bridged(b);
/* 桌緣阻力：只擋往外滑，往回彈射不受影響；被拍桌震起來時沒有 */
function edgeGrip(b,dt){
 if(b.flat||b.tip)return;const q=hang(b);if(!q)return;const v=b.vx*HX+b.vy*HY;b.w*=1-Math.min(1,6*q*dt);if(v<=0)return;
 const d=Math.min(v,GRAV*EDGE.grip*b.pt.eg*(b.hung?EDGE.hung:1)*Math.sqrt(MAP.friction*WET)*(EDGE.base+(1-EDGE.base)*Math.min(1,q/.5))*dt);b.vx-=HX*d;b.vy-=HY*d}

/* ───────── 每回合重排物件，並保證開局直線打不到對方 ───────── */
function exposed(me,yo){
 const base=Math.atan2(yo.y-me.y,yo.x-me.x),b=clone(me);
 for(let i=-24;i<=24;i++){const a=base+i*.024,dx=Math.cos(a)*9,dy=Math.sin(a)*9;b.x=me.x;b.y=me.y;
  for(let k=0;k<180;k++){b.x+=dx;b.y+=dy;sync(b);if(!supported(b)||STATICS.some(o=>hitO(b,o)))break;if(hit(b,yo))return true}}
 return false;
}
const mirror=(q,s)=>s==='mx'?{x:TW-q.x,y:q.y,a:Math.PI-q.a}:s==='my'?{x:q.x,y:TH-q.y,a:-q.a}:{x:TW-q.x,y:TH-q.y,a:q.a+Math.PI};
const pick=a=>a[R()*a.length|0];
const inside=(P,m)=>{for(let i=0;i<P.x.length;i++)if(look(DALL,P.x[i],P.y[i])<m)return false;return true};
/* 2v2：在先鋒旁邊找一個後衛的位置，另一隊左右對稱照抄 */
function seats(s,sym){
 const V0=START.map((q,i)=>makeBody(i,q));
 for(let k=0;k<70;k++){const q={x:s.x+rnd(-165,165),y:s.y+(R()<.5?-1:1)*rnd(80,410),a:s.a+rnd(-.4,.4)},b=makeBody(2,q);
  if(!inside(b.P,k<45?16:6)||V0.some((o,i)=>gap(o.P,b.P)<(i?150:26)))continue;const t=mirror(q,sym),c=makeBody(3,t);
  if(!inside(c.P,k<45?16:6)||gap(b.P,c.P)<150||V0.some((o,i)=>gap(o.P,c.P)<(i?26:150)))continue;START.push(q,t);return true}
 return false}
/* 每小局在桌面中央附近放一支會滾的筆；太擠放不下就算了 */
function addPen(){
 const B=START.map((q,i)=>makeBody(i,q)),c=MAP.slabs.length?[TW/2,TH/2]:[0,0];
 for(let k=0;k<90;k++){const s=.12+k/90*.2,o=place('rollpen',c[0]+rnd(-s,s)*TW,c[1]+rnd(-s,s)*TH,R()*TAU);
  if(o.parts.every(p=>inside(p,24)&&B.every(b=>gap(p,b.P)>40)&&STATICS.every(l=>l.parts.every(q=>gap(p,q)>8)))&&spinOK(o)){STATICS.push(o);return}}}
function tryMap(M,set){
 const S0=M.start,s={x:rnd(...S0.x),y:rnd(...S0.y),a:0},t=mirror(s,S0.sym);
 s.a=S0.face!==undefined?S0.face:Math.atan2(t.y-s.y,t.x-s.x);if(S0.sym==='my')s.a=rnd(-.4,.4)+(R()<.5?0:Math.PI);START.length=2;START[0]=s;START[1]=mirror(s,S0.sym);if(NB()>2&&!seats(s,S0.sym))return false;
 if(FLIP){START.reverse();if(NB()>2)START=[START[2],START[3],START[0],START[1]]} // 對調後藍隊仍是 0、2
 const c=M.cover?pick(M.cover):[TW/2,TH/2],lineA=Math.atan2(t.y-s.y,t.x-s.x),wall=(M.coverAngle!==undefined?M.coverAngle:lineA+Math.PI/2)+rnd(-.35,.35),wx=Math.cos(wall),wy=Math.sin(wall);
 const B=START.map((q,i)=>makeBody(i,q)),L=(typeof M.rails==='function'?M.rails(R):M.rails||[]).map(q=>Object.assign(place(...q),{fixed:1})),J=M.H<500?12:34,cx=c[0]+rnd(-J,J),cy=c[1]+rnd(-J,J),mid=set[0];
 const free=o=>o.parts.every(p=>inside(p,17)&&B.every(b=>gap(p,b.P)>42)&&L.every(l=>l.parts.every(k=>gap(p,k)>(l.kind===o.kind&&OB[o.kind].wall?.3:12))))&&spinOK(o);
 const len=k=>{const b=OB[k].p.flat();return Math.max(...b.map(p=>p[0]))-Math.min(...b.map(p=>p[0]))};
 if(L.some(o=>B.some(b=>o.parts.some(p=>gap(p,b.P)<16))))return false;
 if(M.turn)ZONES=M.zones(R).map(prep);
 const gp=k=>OB[k].wall?1:18;let tot=mid.reduce((a,k)=>a+len(k)+gp(k),-18),u=-tot/2;
 for(const k of mid){const l=len(k),d=u+l/2;u+=l+gp(k);const o=place(k,cx+wx*d,cy+wy*d,wall+(R()<.5?Math.PI:0)+(OB[k].wall?0:rnd(-.15,.15))+(M.tilt?rnd(-M.tilt,M.tilt):0));if(!free(o))return false;L.push(o)}
 for(const k of set[1])for(let i=0;i<26;i++){const o=place(k,rnd(60,TW-60),rnd(50,TH-50),R()*TAU);if(free(o)){L.push(o);break}}
 STATICS=L;if(!M.turn)ZONES=M.zones(R).map(prep);
 if(ZONES.some(z=>z.mu<.7&&z.k!=='glass'&&B.some(b=>inZone({...z,hw:z.hw+50,hh:z.hh+34},b.x,b.y))))return false;
 buildRoute(B[1],true);if(route(B[0],B[1])>=2900)return false; // 障礙物不能把路封死
 if(M.open)return Math.hypot(t.x-s.x,t.y-s.y)>840&&!openLine(B[0],B[1])&&!openLine(B[1],B[0]);
 return!exposed(B[0],B[1])&&!exposed(B[1],B[0]);
}
/* 用甩尾、弧線、反彈球試打，數出有幾種「第一擊就把人撞下桌」的打法 */
function cheap(limit,until){
 let n=0;const src=START.map((q,k)=>makeBody(k,q));
 if(src.length>2)for(const[a,b]of[[0,3],[1,2],[2,1],[3,0]])if(exposed(src[a],src[b]))n+=3; // 2v2 也盡量避免斜對面直接打得到
 for(let i=-9;i<=9;i++)for(const gx of[-.8,0,.8])for(const pw of[.72,.97])for(const who of[0,1]){
  const back=holdProps(),B=src.map(clone),me=B[who],yo=B[1-who],foes=B.filter(b=>!allies(b,me));
  launch(me,{x:gx*me.hw-me.com,y:0},Math.atan2(yo.y-me.y,yo.x-me.x)+i*.12,pw);
  const ev={box(){},wall(){},out(o){o.dead='fall'}};
  for(let k=0;k<700&&!foes.some(b=>b.dead);k++){step(B,1/200,ev);if((me.dead||still(me))&&B.every(b=>b===me||still(b)))break}
  back();if(foes.some(b=>b.dead)&&++n>=limit)return n;if(performance.now()>until)return n;
 }
 return n;
}
function useMap(i){MAP=MAPS[i];TURN.t=99;TURN.w=0;SPIN=null;TW=MAP.W;TH=MAP.H;buildFields()}
let bag=[];
function newMap(){
 let i=G.map;if(i<0){if(!bag.length)bag=MAPS.map((_,k)=>k).sort(()=>R()-.5);i=bag.pop();if(MAPS[i]===MAP&&bag.length){bag.unshift(i);i=bag.pop()}}
 useMap(i);RAIN=!!MAP.out&&(G.forceRain===undefined?R()<(MAP.rain===undefined?.6:MAP.rain):G.forceRain);WET=(RAIN?.7:1)*RULE.fric;const M=MAP,until=performance.now()+170;let best=1e9,keep=null;
 for(let k=0;k<900;k++){if(!tryMap(M,pick(M.props)))continue;const n=cheap(best,until);if(n<best||!keep){best=n;keep=[STATICS,ZONES,START.slice()]}if(!n||performance.now()>until)break}
 if(keep)[STATICS,ZONES,START]=keep;else{STATICS=[];ZONES=M.zones(R).map(prep)}G.fallback=!keep;if(FEAT.cover)addCovers();if(FEAT.pen)addPen(); // 真的排不出來就空桌開打，不會沿用上一張桌子的東西
}
const bounds=k=>{const p=OB[k].p.flat();return[Math.max(...p.map(q=>Math.abs(q[0])))*2,Math.max(...p.map(q=>Math.abs(q[1])))*2]};
let RAIN=false,WET=1; // 這回合有沒有下雨；下雨時桌面摩擦變小
const nearest=(x,y,m=10)=>{let b=null,d=1e9;for(const s of MAP.slabs){let X=clamp(x,s[0]+m,s[0]+s[2]-m),Y=clamp(y,s[1]+m,s[1]+s[3]-m);if(s[5]){const cx=s[0]+s[2]/2,cy=s[1]+s[3]/2,l=Math.hypot(x-cx,y-cy)||1,R0=Math.min(l,s[2]/2-m);X=cx+(x-cx)/l*R0;Y=cy+(y-cy)/l*R0}const e=Math.hypot(X-x,Y-y);if(e<d){d=e;b={x:X,y:Y}}}return b};

/* ═════════【鴿子】物理：走路、碰撞 ═════════
 * 牠是一個「推不動、但自己會走」的障礙物，所以走路時會把筆芯盒頂開。
 * mode：away 不在桌上、on 在桌上；walk 是現在這一段路；cd 還要幾手才降落 */
const PG={o:null,mode:'away',cd:0,walk:null,fly:null,land:null};
const distSeg=(p,a,b)=>{const x=b.x-a.x,y=b.y-a.y,t=clamp(((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1),0,1);return Math.hypot(p.x-a.x-x*t,p.y-a.y-y*t)};
function pigeonAt(x,y,a){const o=PG.o;o.x=x;o.y=y;o.a=a;OB.pigeon.p.forEach((p,i)=>setWorld(o.parts[i],p,x,y,a))}
/* 找一條走得過去的路：不出桌、不撞文具；shy＝也要避開筆芯盒 */
function pigeonPath(shy){
 const o=PG.o,L=G.b.filter(b=>!b.dead).sort((p,q)=>away2(p,o)-away2(q,o)),want=!shy&&L[0]&&R()<.6;
 for(let k=0;k<18;k++){const a=want&&k<2?Math.atan2(L[0].y-o.y,L[0].x-o.x)+rnd(-.2,.2):R()*TAU,l=rnd(80,140),e={x:o.x+Math.cos(a)*l,y:o.y+Math.sin(a)*l};
  if([.35,.7,1].some(t=>look(DALL,o.x+(e.x-o.x)*t,o.y+(e.y-o.y)*t)<58)||STATICS.some(s=>s!==o&&distSeg(s,o,e)<s.r*.8+44)||shy&&L.some(b=>distSeg(b,o,e)<b.r+50))continue;return{a,left:l}}
 return null}
const away2=(p,q)=>(p.x-q.x)**2+(p.y-q.y)**2;
/* 找降落點 */
function pigeonSpot(){for(let k=0;k<80;k++){const x=rnd(.12,.88)*TW,y=rnd(.12,.88)*TH;if(look(DALL,x,y)<(k<50?74:56)||G.b.some(b=>!b.dead&&Math.hypot(b.x-x,b.y-y)<b.r+70)||STATICS.some(s=>Math.hypot(s.x-x,s.y-y)<s.r+54))continue;return{x,y,a:R()*TAU}}return null}
function pigeonStep(dt,shy){
 const o=PG.o,w=PG.walk;if(!o||PG.mode!=='on')return;if(!w){o.vx=o.vy=0;return}
 const c=Math.cos(w.a),s=Math.sin(w.a);if(w.wait>0){w.wait-=dt;return}
 if(look(DALL,o.x+c*46,o.y+s*46)<20||shy&&G.b.some(b=>!b.dead&&still(b)&&Math.hypot(b.x-o.x-c*30,b.y-o.y-s*30)<b.r+34)){PG.walk=null;o.vx=o.vy=0;return} // 滑行中不會去頂停著的盒子
 o.vx=c*PIGEON.speed;o.vy=s*PIGEON.speed;pigeonAt(o.x+o.vx*dt,o.y+o.vy*dt,w.a);w.left-=PIGEON.speed*dt;if(w.left<=0){PG.walk=null;o.vx=o.vy=0}}
/* 【巨手】【鴿子】不直接害人出局：被推到桌邊時最多懸空一部分 */
function keepOn(b){if(b.dead)return;const h=hang(b);if(h<=HAND.safe)return;const v=b.vx*HX+b.vy*HY;if(v>0){b.vx-=HX*v;b.vy-=HY*v}if(h>HAND.safe+.04||!supported(b)){b.x-=HX*.5;b.y-=HY*.5;b.tip=b.air=0;sync(b)}}
