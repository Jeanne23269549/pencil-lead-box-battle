/* ═════════【手繪】筆觸引擎：貼紙、面板、按鈕都在開啟時用刷毛一筆一筆刷出來，不用外部圖片 ═════════ */
const PT=(()=>{
 const TAU=Math.PI*2,mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c},cl=(v,a,b)=>v<a?a:v>b?b:v,
  rnd=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},
  hex=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)),INK='#1d110b';
 /* 平滑雜訊：-1～1 */
 const noise=seed=>{const q=rnd(seed),N=64,g=Float32Array.from({length:N*N},()=>q()*2-1),at=(x,y)=>g[(y&63)*N+(x&63)];
  return(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);return(at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v}};
 /* 一筆＝很多根刷毛 */
 function daub(c,x,y,a,l,w,rgb,al,q){
  const ca=Math.cos(a),sa=Math.sin(a),n=Math.max(4,w/1.9|0),b=(q()-.5)*l*.24;c.lineCap='round';
  for(let i=0;i<n;i++){const o=(i/(n-1)-.5)*w,s=-l/2+q()*l*.18,e=l/2-q()*l*.32,k=(q()-.5)*34;c.globalAlpha=al*(.4+q()*.8);c.lineWidth=w/n*(.7+q()*1.1);c.strokeStyle=`rgb(${cl(rgb[0]+k,0,255)|0},${cl(rgb[1]+k,0,255)|0},${cl(rgb[2]+k,0,255)|0})`;c.beginPath();c.moveTo(x+ca*s-sa*o,y+sa*s+ca*o);c.quadraticCurveTo(x-sa*(o+b),y+ca*(o+b),x+ca*e-sa*o,y+sa*e+ca*o);c.stroke()}
  c.globalAlpha=1}
 const mixc=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),WARM=[255,214,128],COOL=[52,26,66];
 /* 墨線：沿著點走，粗細跟著手勁變 */
 function ink(c,P,w,nz,o={}){c.strokeStyle=o.c||INK;c.lineCap='round';let L=0;const wob=o.wob===undefined?1.6:o.wob;for(let i=1;i<P.length;i++){const[x0,y0]=P[i-1],[x1,y1]=P[i],d=Math.hypot(x1-x0,y1-y0),n=Math.max(1,d/5|0);for(let k=0;k<n;k++){const u=k/n,v=(k+1)/n,p=t=>{const X=x0+(x1-x0)*t,Y=y0+(y1-y0)*t;return[X+nz(X/26+3,Y/26)*wob,Y+nz(X/26,Y/26+9)*wob]},A=p(u),B=p(v);L+=d/n;c.lineWidth=Math.max(.8,w*(1+.62*nz(L/46,o.s||1)+.22*nz(L/9,7)));c.beginPath();c.moveTo(...A);c.lineTo(...B);c.stroke()}}}
 /* 毛邊形狀（多邊形沿邊抖動） */
 function rough(P,nz,amp){const R=[];for(let i=0;i<P.length;i++){const[x0,y0]=P[i],[x1,y1]=P[(i+1)%P.length],d=Math.hypot(x1-x0,y1-y0),n=Math.max(2,d/7|0),nx=-(y1-y0)/d,ny=(x1-x0)/d;for(let k=0;k<n;k++){const X=x0+(x1-x0)*k/n,Y=y0+(y1-y0)*k/n,j=(nz(X/30,Y/30)+.5*nz(X/8+20,Y/8))*amp;R.push([X+nx*j,Y+ny*j])}}return R}
 const path=(c,P)=>{c.beginPath();P.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath()};
 /* 在多邊形裡鋪顏料：底色→明暗→一層層筆觸 */
 function paintIn(c,P,W,H,rgb,o={}){
  const q=rnd(o.seed||1),z=o.z||1,a0=o.a||0,sp=o.sp===undefined?.22:o.sp,v=o.v||46;c.save();path(c,P);c.fillStyle=`rgb(${rgb.join()})`;c.fill();c.clip();
  const n=o.n||W*H/(900*z*z)|0;for(let i=0;i<n;i++){const x=q()*W,y=q()*H,t=(x/W*.35+y/H*.65)-.5+(q()-.5)*.55,k=(q()-.5)*v;let C=rgb.map(m=>m+k);C=t<0?mixc(C,WARM,-t*(o.lit===undefined?.42:o.lit)):mixc(C,COOL,t*(o.shd===undefined?.55:o.shd));daub(c,x,y,a0+(q()-.5)*sp*2,(40+q()*110)*z,(8+q()*20)*z,C,o.al||.6,q)}
  c.restore()}
 const box=(x,y,w,h,s=0)=>[[x+s,y],[x+w+s*.4,y+s*.2],[x+w-s*.3,y+h],[x,y+h-s*.2]];

 /* ── 貼紙：把 STICK 的向量圖拆成「顏料」和「墨線」兩層再重畫 ── */
 function split(draw,S,u,cy=0){
  const A=mk(S,S),B=mk(S,S),F=A.getContext('2d',{willReadFrequently:true}),I=B.getContext('2d',{willReadFrequently:true});
  for(const c of[F,I]){c.translate(S/2,S/2+cy);c.scale(u,u);c.lineJoin=c.lineCap='round';c.lineWidth=1.1;c.strokeStyle='#1c1c20'}
  const dark=s=>typeof s==='string'&&/^#(1c1c20|15091f)$/i.test(s),out=f=>{I.save();I.globalCompositeOperation='destination-out';f();I.restore()};
  const P=new Proxy({},{set(_,k,v){if(k==='lineWidth')v*=.74;F[k]=v;I[k]=v;return true},get(_,k){const v=F[k];if(typeof v!=='function')return k==='lineWidth'?v/.74:v;
   if(k==='fill')return(...a)=>{if(dark(F.fillStyle)){F.fill(...a);I.fill(...a)}else{F.fill(...a);out(()=>I.fill(...a))}};
   if(k==='fillRect')return(...a)=>{F.fillRect(...a);out(()=>I.fillRect(...a))};
   if(k==='stroke')return(...a)=>{if(dark(F.strokeStyle))I.stroke(...a);else{F.stroke(...a);out(()=>I.stroke(...a))}};
   if(k==='fillText')return(...a)=>{if(dark(F.fillStyle))I.fillText(...a);else F.fillText(...a)};
   return(...a)=>{const r=F[k](...a);if(!/^(create|measure|get)/.test(k))I[k](...a);return r}}});
  draw(P);return[A,B]}
 function blur(A,S,r){const T=new Float32Array(S*S),O=new Float32Array(S*S),d=2*r+1;for(let p=0;p<2;p++){const X=p?O:A;for(let y=0;y<S;y++){let s=0;for(let x=-r;x<=r;x++)s+=X[y*S+cl(x,0,S-1)];for(let x=0;x<S;x++){T[y*S+x]=s/d;s+=X[y*S+Math.min(S-1,x+r+1)]-X[y*S+Math.max(0,x-r)]}}for(let x=0;x<S;x++){let s=0;for(let y=-r;y<=r;y++)s+=T[cl(y,0,S-1)*S+x];for(let y=0;y<S;y++){O[y*S+x]=s/d;s+=T[Math.min(S-1,y+r+1)*S+x]-T[Math.max(0,y-r)*S+x]}}}return O}
 const ss=(a,b,x)=>{x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x)};
 function art(draw,S,o={}){
  const u=o.u||S/35,k=S/256,[A,B]=o.layers||split(draw,S,u,o.cy||0),F=A.getContext('2d'),I=B.getContext('2d'),q=rnd(o.seed||7),nz=noise((o.seed||7)*31+5),nb=noise((o.seed||7)*17+3);
  const a=F.getImageData(0,0,S,S),b=I.getImageData(0,0,S,S),M=new Float32Array(S*S),K=new Float32Array(S*S),U=new Float32Array(S*S);
  for(let i=0;i<S*S;i++){K[i]=b.data[i*4+3]/255;M[i]=a.data[i*4+3]/255*(1-K[i]);U[i]=Math.max(a.data[i*4+3]/255,K[i])}
  /* 每一塊顏色都有自己的厚度：由墨線圍起來的區域算出假的立體感 */
  const h=blur(M,S,Math.max(2,9*k|0)),d=a.data;
  for(let y=1;y<S-1;y++)for(let x=1;x<S-1;x++){const i=y*S+x,j=i*4;if(!d[j+3])continue;const t=cl(((h[i-1]-h[i+1])*.62+(h[i-S]-h[i+S])*.8)*9*k,-1,1)*-1+((S/2-x)*.35+(S/2-y)*.65)/S*.7,m=t>0?WARM:COOL,w=(t>0?t*.42:-t*.62)*(o.sh||1);const gy=d[j]*.3+d[j+1]*.55+d[j+2]*.15;for(let e=0;e<3;e++){d[j+e]+=(gy-d[j+e])*.13;d[j+e]*=[1.02,.985,.9][e];d[j+e]+=(m[e]-d[j+e])*w}}
  F.setTransform(1,0,0,1,0,0);F.putImageData(a,0,0);
  /* 順著形狀補刷痕 */
  const src=new Uint8ClampedArray(d);F.globalCompositeOperation='source-atop';
  for(let i=0,n=o.n||620;i<n;i++){const x=q()*S|0,y=q()*S|0,j=(y*S+x)*4;if(src[j+3]<200)continue;const v=(q()-.5)*(o.v||84),hv=(q()-.5)*24;daub(F,x,y,-.75+nz(x/70/k,y/70/k)*1.500,(16+q()*40)*k,(6+q()*13)*k,[src[j]+v+hv,src[j+1]+v,src[j+2]+v-hv],.62,q)}
  /* 第二層小筆：把被大筆蓋掉的細節補回來 */
  for(let i=0;i<720;i++){const x=q()*S|0,y=q()*S|0,j=(y*S+x)*4;if(src[j+3]<200)continue;const v=(q()-.5)*34;daub(F,x,y,-.75+nz(x/70/k,y/70/k)*1.500,(4+q()*9)*k,(2.500+q()*4)*k,[src[j]+v,src[j+1]+v,src[j+2]+v],.7,q)}
  F.globalCompositeOperation='source-over';
  const C=F.getImageData(0,0,S,S).data,kb=blur(K,S,Math.max(1,1.4*k|0)),ub=blur(U,S,Math.max(2,7*k|0)),out=new ImageData(S,S),O=out.data,inkc=hex(INK),cream=[250,240,214],at=(X,x,y)=>X[cl(y|0,0,S-1)*S+cl(x|0,0,S-1)];
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const i=(y*S+x)*4,X=x/k,Y=y/k,wx=x+(nz(X/19,Y/19)*1.900+nb(X/5,Y/5)*.7)*k,wy=y+(nz(X/19+40,Y/19)*1.900+nb(X/5+9,Y/5)*.7)*k,j=((cl(wy|0,0,S-1))*S+cl(wx|0,0,S-1))*4;
   const thick=(o.th||.47)-.27*nz(X/30+8,Y/30+3),ia=ss(thick-.1,thick+.12,at(kb,wx,wy))*(1-.34*ss(.3,.8,nb(X/3,Y/3)*.6+nz(X/40,Y/40)*.6)),fa=C[j+3]/255,sh=1-.13*ss(-.2,.7,nb(X/9,Y/9));
   const ea=o.edge===0?0:ss(.10+.05*nb(X/6,Y/6),.2+.05*nb(X/6,Y/6),at(ub,x,y));
   let r=cream[0]*sh,g=cream[1]*sh,bl=cream[2]*sh,al=ea;r+=(C[j]-r)*fa;g+=(C[j+1]-g)*fa;bl+=(C[j+2]-bl)*fa;al=Math.max(al,fa);r+=(inkc[0]-r)*ia;g+=(inkc[1]-g)*ia;bl+=(inkc[2]-bl)*ia;al=Math.max(al,ia);O[i]=r;O[i+1]=g;O[i+2]=bl;O[i+3]=al*255}
  const R=mk(S,S);R.getContext('2d').putImageData(out,0,0);return R}

 /* 頭像是 SVG：深色線條當墨線，其他當顏料 */
 function avatar(a,S,done){
  const im=new Image();im.onload=()=>{const A=mk(S,S),B=mk(S,S),F=A.getContext('2d',{willReadFrequently:true}),I=B.getContext('2d',{willReadFrequently:true});F.fillStyle=a.bg;F.fillRect(0,0,S,S);const q=rnd(5),c0=hex(a.bg),c1=hex(a.dot);for(let i=0;i<90;i++)daub(F,q()*S,q()*S,-.7+(q()-.5)*.9,50+q()*70,14+q()*22,mixc(c0,c1,q()*.75),.55,q);F.drawImage(im,0,0,S,S);
   const f=F.getImageData(0,0,S,S),K=I.createImageData(S,S),E=hex('#15091f'),d=f.data;for(let i=0;i<d.length;i+=4){const t=Math.abs(d[i]-E[0])+Math.abs(d[i+1]-E[1])+Math.abs(d[i+2]-E[2]);K.data[i+3]=t<120?255*Math.min(1,(120-t)/60):0}I.putImageData(K,0,0);
   done(art(null,S,{layers:[A,B],edge:0,th:.58,sh:.45,v:40,n:380,seed:a.id.length*7+3}))};
  im.src='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 100 100" stroke="#15091f" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${a.svg}</svg>`)}
 /* ── 介面：九宮格圖，按鈕再寬也不會變形 ── */
 function swatch(col,W,H,o={}){
  const c=mk(W,H),g=c.getContext('2d'),nz=noise(o.seed||3),m=o.m||12,P=rough(o.P||box(m,m,W-2*m,H-2*m,o.s||0),nz,o.amp===undefined?3.2:o.amp);
  if(o.drop){g.save();g.translate(o.drop,o.drop);path(g,P);g.fillStyle='#1a0d0899';g.fill();g.restore()}
  paintIn(g,P,W,H,hex(col),{seed:o.seed||3,...o});
  if(o.dry){const q=rnd(9);g.save();g.globalCompositeOperation='destination-out';for(let i=0;i<o.dry;i++){const L=q()<.5,y=m+q()*(H-2*m);g.lineWidth=.6+q()*2.200;g.globalAlpha=.5+q()*.5;g.beginPath();const x=L?m-4:W-m+4;g.moveTo(x,y);g.lineTo(x+(L?1:-1)*(6+q()*20),y+(q()-.5)*3);g.stroke()}g.restore()}
  if(o.w!==0){const Z=[...P,P[0],P[1]];ink(g,Z,o.w||4.500,nz,{s:o.seed});if(o.twice)ink(g,Z.map(([x,y])=>[x+1.500,y+1.800]),(o.w||4.500)*.42,noise(77),{s:5,wob:4})}
  return c}
 /* 開場那批用 PNG（壓得快），之後補的用 WebP（比較小） */
 let quick=1;const url=c=>`url(${quick?c.toDataURL():c.toDataURL('image/webp',.86)})`;
 /* ── 小圖示：和貼紙同一套畫法，單位也是 ±13 ── */
 const pl=(c,p)=>{c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath()},fi=(c,k)=>{c.fillStyle=k;c.fill();c.stroke()},el=(c,x,y,a,b,r=0)=>{c.beginPath();c.ellipse(x,y,a,b,r,0,TAU)},rb=(c,x,y,w,h,q=2)=>{c.beginPath();c.moveTo(x+q,y);c.arcTo(x+w,y,x+w,y+h,q);c.arcTo(x+w,y+h,x,y+h,q);c.arcTo(x,y+h,x,y,q);c.arcTo(x,y,x+w,y,q);c.closePath()},ln=(c,...p)=>{c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()},
  sr=(c,x,y,r,n=5,k=.45)=>{c.beginPath();for(let i=0;i<n*2;i++){const a=-Math.PI/2+i*Math.PI/n,q=i%2?r*k:r;c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}c.closePath()};
 const ICO={
  slot:c=>{ln(c,[11,4],[14,-6]);el(c,14,-8,2.600,2.600);fi(c,'#d8402f');rb(c,-13,-11,23,23,3);fi(c,'#e9ae2c');rb(c,-10,-6,17,10,1);fi(c,'#fff6da');ln(c,[-4.300,-6],[-4.300,4]);ln(c,[1.400,-6],[1.400,4]);for(const[x,k]of[[-7.100,'#d8402f'],[-1.500,'#3c8fb0'],[4.200,'#4a8f4f']]){el(c,x,-1,1.700,2.400);c.fillStyle=k;c.fill()}rb(c,-7,7,11,3,1);fi(c,'#8a3a1c')},
  bag:c=>{c.beginPath();c.arc(0,-9,4,Math.PI,0);c.stroke();rb(c,-10,-10,20,23,6);fi(c,'#c4452f');rb(c,-7,1,14,9,2);fi(c,'#e9ae2c');ln(c,[-10,-3],[10,-3]);ln(c,[0,1],[0,5]);rb(c,-14,0,4,9,1.500);fi(c,'#8f2c20');rb(c,10,0,4,9,1.500);fi(c,'#8f2c20')},
  wrench:c=>{c.save();c.rotate(.75);rb(c,-2.800,-6,5.600,20,2.500);fi(c,'#a9b4bb');c.beginPath();c.arc(0,-9,7,-.95,Math.PI+.95);c.lineTo(-2.600,-9);c.lineTo(2.600,-9);c.closePath();fi(c,'#c3ccd1');c.restore()},
  globe:c=>{el(c,0,0,12.500,12.500);fi(c,'#4f9fc0');c.beginPath();c.moveTo(-9,-8);c.bezierCurveTo(-2,-12,2,-6,-1,-3);c.bezierCurveTo(-3,2,-8,0,-11,-2);c.closePath();fi(c,'#5f9a4c');c.beginPath();c.moveTo(3,2);c.bezierCurveTo(9,-1,11,3,9,7);c.bezierCurveTo(5,12,2,7,3,2);fi(c,'#5f9a4c');el(c,0,0,5,12.500);c.stroke()},
  money:c=>{c.beginPath();c.moveTo(-4,-7);c.bezierCurveTo(-14,0,-14,13,0,13);c.bezierCurveTo(14,13,14,0,4,-7);c.closePath();fi(c,'#c99a4e');pl(c,[[-6,-13],[-2,-10],[2,-13],[6,-12],[4,-7],[-4,-7]]);fi(c,'#dcb36c');ln(c,[-5,-7],[5,-7]);c.save();c.lineWidth=2;ln(c,[4,0],[-2,-1],[-3,2],[3,5],[2,8],[-4,7]);ln(c,[0,-3],[0,10]);c.restore()},
  lock:c=>{c.save();c.lineWidth=3;c.beginPath();c.arc(0,-4,6,Math.PI,0);c.stroke();c.restore();rb(c,-10,-3,20,15,2.500);fi(c,'#e9ae2c');el(c,0,3,2,2);c.fillStyle='#1c1c20';c.fill();ln(c,[0,4],[0,8])},
  timer:c=>{rb(c,-2,-14,4,4,1);fi(c,'#c4452f');el(c,0,1.500,11.500,11.500);fi(c,'#fff6da');ln(c,[0,1.500],[0,-6]);ln(c,[0,1.500],[5,4]);ln(c,[8,-9],[10,-11])},
  cal:c=>{rb(c,-12,-10,24,22,2);fi(c,'#fff6da');rb(c,-12,-10,24,7,2);fi(c,'#c4452f');ln(c,[-6,-13],[-6,-7]);ln(c,[6,-13],[6,-7]);c.save();c.lineWidth=2.400;ln(c,[-5,4],[-1,8],[6,0]);c.restore()},
  cup:c=>{c.beginPath();c.arc(-8,-5,5,1.200,4.900);c.stroke();c.beginPath();c.arc(8,-5,5,-1.800,1.900);c.stroke();c.beginPath();c.moveTo(-8,-12);c.lineTo(8,-12);c.bezierCurveTo(8,0,4,4,0,4);c.bezierCurveTo(-4,4,-8,0,-8,-12);fi(c,'#f0b52e');pl(c,[[-1.800,4],[1.800,4],[2.600,8],[-2.600,8]]);fi(c,'#d08f22');rb(c,-7,8,14,5,1);fi(c,'#8a4a22')},
  flame:c=>{c.beginPath();c.moveTo(0,-13);c.bezierCurveTo(3,-6,11,-3,10,5);c.bezierCurveTo(9,14,-9,14,-10,5);c.bezierCurveTo(-10,0,-6,-2,-6,-6);c.bezierCurveTo(-3,-5,-2,-3,-2,-1);c.bezierCurveTo(1,-4,1,-8,0,-13);fi(c,'#e2602a');c.beginPath();c.moveTo(0,1);c.bezierCurveTo(6,6,4,11,0,11);c.bezierCurveTo(-5,11,-5,6,0,1);c.fillStyle='#ffd65a';c.fill()},
  box:c=>{c.beginPath();c.arc(0,-6,5,Math.PI,0);c.stroke();rb(c,-13,-6,26,8,1.500);fi(c,'#d8553a');rb(c,-13,1,26,11,1.500);fi(c,'#b8402c');rb(c,-3,-1,6,5,1);fi(c,'#f0c04a')},
  spark:c=>{sr(c,-2,2,11,4,.3);fi(c,'#f0c04a');sr(c,9,-9,5,4,.3);fi(c,'#fff0c0');sr(c,10,8,3.500,4,.3);fi(c,'#fff0c0')},
  warn:c=>{pl(c,[[0,-13],[13,11],[-13,11]]);fi(c,'#f0b52e');c.save();c.lineWidth=3;ln(c,[0,-5],[0,3]);c.restore();el(c,0,7.500,1.600,1.600);c.fillStyle='#1c1c20';c.fill()},
  book:c=>{pl(c,[[0,-7],[-13,-10],[-13,9],[0,12]]);fi(c,'#fff6da');pl(c,[[0,-7],[13,-10],[13,9],[0,12]]);fi(c,'#f0dfb4');for(const y of[-3,1,5]){ln(c,[-10,y-1.500],[-3,y]);ln(c,[3,y],[10,y-1.500])}},
  fan:c=>{for(let i=0;i<4;i++){c.save();c.rotate(i*Math.PI/2+.4);c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-2,-8,4,-15,9,-10);c.bezierCurveTo(11,-5,5,-1,0,0);fi(c,'#7fc0d4');c.restore()}el(c,0,0,3,3);fi(c,'#e9ae2c')},
  ice:c=>{pl(c,[[0,-12],[11,-6],[0,0],[-11,-6]]);fi(c,'#d9f4fa');pl(c,[[-11,-6],[0,0],[0,13],[-11,6]]);fi(c,'#8fd0e2');pl(c,[[11,-6],[0,0],[0,13],[11,6]]);fi(c,'#5fb0ca');ln(c,[-8,-1],[-8,4])},
  sumo:c=>{c.save();c.lineWidth=3;ln(c,[-13,-2],[13,-2]);c.restore();for(const x of[-10,10]){rb(c,x-2.500,-10,5,16,1.500);fi(c,'#6a6f78')}for(const x of[-5.500,5.500]){rb(c,x-1.800,-7,3.600,10,1);fi(c,'#d8402f')}},
  bell:c=>{el(c,0,9.500,3,3);fi(c,'#c4452f');c.beginPath();c.moveTo(-11,8);c.bezierCurveTo(-7,4,-9,-11,0,-11);c.bezierCurveTo(9,-11,7,4,11,8);c.closePath();fi(c,'#f0b52e');el(c,0,-12,2,2);fi(c,'#f0b52e')},
  chat:c=>{c.beginPath();c.moveTo(-13,-10);c.lineTo(13,-11);c.lineTo(12,5);c.lineTo(0,6);c.lineTo(-7,13);c.lineTo(-6,6);c.lineTo(-13,5);c.closePath();fi(c,'#fff6da');for(const x of[-6,0,6]){el(c,x,-3,1.8,1.8);c.fillStyle='#1c1c20';c.fill()}},
  school:c=>{rb(c,-13,-3,26,15,1);fi(c,'#e8c98a');pl(c,[[-7,-3],[0,-9],[7,-3],[7,12],[-7,12]]);fi(c,'#c4452f');ln(c,[0,-9],[0,-14]);pl(c,[[0,-14],[7,-12],[0,-10]]);fi(c,'#e9ae2c');rb(c,-2.500,4,5,8,.5);fi(c,'#5a3216');el(c,0,-1,2.200,2.200);fi(c,'#fff6da');for(const x of[-10.500,10.500]){rb(c,x-1.500,1,3,4,.5);fi(c,'#8fd0e2')}},
  grad:c=>{pl(c,[[-8,-1],[8,-1],[8,7],[0,11],[-8,7]]);fi(c,'#2b5fc0');pl(c,[[0,-10],[14,-3],[0,4],[-14,-3]]);fi(c,'#3d8df0');ln(c,[0,-3],[11,0],[11,8]);el(c,11,9.500,2,2.600);fi(c,'#f0b52e')},
  cow:c=>{for(const s of[-1,1]){pl(c,[[s*6,-8],[s*12,-13],[s*10,-5]]);fi(c,'#e8d6ae');el(c,s*11,-2.500,4,2.400,s*.3);fi(c,'#8a6a52')}c.beginPath();c.moveTo(-8,-8);c.bezierCurveTo(-4,-11,4,-11,8,-8);c.bezierCurveTo(9,0,7,4,7,8);c.bezierCurveTo(5,13,-5,13,-7,8);c.bezierCurveTo(-7,4,-9,0,-8,-8);fi(c,'#f4ecdc');c.beginPath();c.moveTo(1,-10);c.bezierCurveTo(8,-9,9,-6,7,-1);c.bezierCurveTo(3,-1,1,-5,1,-10);c.fillStyle='#4a3a30';c.fill();el(c,0,8,6.500,4);fi(c,'#eda3a0');for(const x of[-3.500,3.500]){el(c,x,-2,1.500,1.900);c.fillStyle=x>0?'#fff6da':'#1c1c20';c.fill();el(c,x*.6,8,1,1.300);c.fillStyle='#5a2a26';c.fill()}},
  party:c=>{pl(c,[[-13,13],[-6,-5],[6,7]]);fi(c,'#e9ae2c');ln(c,[-10,6],[-4,10]);for(const[x,y,k]of[[4,-10,'#d8402f'],[11,-3,'#3c8fb0'],[9,-12,'#5f9a4c'],[12,6,'#e9ae2c']]){el(c,x,y,2,2);fi(c,k)}c.beginPath();c.moveTo(0,-1);c.bezierCurveTo(1,-7,5,-5,8,-8);c.stroke()},
  coin:c=>{el(c,0,0,12,12);fi(c,'#e9a51f');el(c,0,0,8.500,8.500);fi(c,'#ffd257');c.save();c.lineWidth=2.600;ln(c,[0,-5],[0,5]);c.restore()}};
 /* 木框：黑板、拉霸機、收藏冊共用，只差中間的顏色 */
 function framed(W,H,rim,inner,o={}){
  const m=9,b=o.b||32,c=swatch(rim,W,H,{seed:22,m,amp:2.400,z:.8,w:4.800,twice:1,sp:.12,v:50}),g=c.getContext('2d'),nz=noise(8),P=rough(box(b,b,W-b*2,H-b*2),nz,1.900);
  g.save();g.beginPath();g.rect(0,b,b,H-b*2);g.rect(W-b,b,b,H-b*2);g.clip();paintIn(g,box(m,b,W-m*2,H-b*2),W,H,hex(rim),{seed:4,a:Math.PI/2,sp:.1,z:.6,v:50,n:300});g.restore();
  paintIn(g,P,W,H,hex(inner),{seed:5,z:1.300,sp:1.200,v:o.v||22,shd:.5,lit:o.lit||.14,al:.42});ink(g,[...P,P[0]],4,nz,{s:3});for(const[x,y,X,Y]of[[m,m,b,b],[W-m,m,W-b,b],[m,H-m,b,H-b],[W-m,H-m,W-b,H-b]])ink(g,[[x,y],[X,Y]],2.400,nz);
  if(o.chalk){const q=rnd(6);g.save();path(g,P);g.clip();for(let i=0;i<30;i++)daub(g,q()*W,q()*H,(q()-.5)*.7,70+q()*130,16+q()*32,[214,226,206],.045,q);g.restore()}
  return c}
 /* 放射光芒 */
 function rays(a,b,sd){const W=900,H=620,c=mk(W,H),g=c.getContext('2d'),q=rnd(sd),A=hex(a),B=hex(b),x0=W*.58,y0=H*.46;g.fillStyle=a;g.fillRect(0,0,W,H);for(let i=0;i<30;i++){const t=(i+q()*.3)/30*TAU,w=.07+q()*.045;g.fillStyle=b;pl(g,[[x0,y0],[x0+Math.cos(t-w)*1200,y0+Math.sin(t-w)*1200],[x0+Math.cos(t+w)*1200,y0+Math.sin(t+w)*1200]]);g.fill()}
  for(let i=0;i<520;i++){const t=q()*TAU,r=30+q()*680,x=x0+Math.cos(t)*r,y=y0+Math.sin(t)*r;if(x<-40||y<-40||x>W+40||y>H+40)continue;const k=(q()-.5)*46;daub(g,x,y,t+(q()-.5)*.08,60+q()*150,8+q()*24,mixc(mixc(A,B,q()),q()<.5?WARM:COOL,q()*.22).map(v=>v+k),.42,q)}return c}
 /* 大木桌：登入畫面的底 */
 function desk(){const W=1000,H=680,c=mk(W,H),g=c.getContext('2d'),nz=noise(51);paintIn(g,[[0,0],[W,0],[W,H],[0,H]],W,H,hex('#8f5626'),{seed:52,z:1.500,sp:.09,v:52,shd:.55,lit:.35});for(const y of[H*.26,H*.52,H*.77])ink(g,[[-9,y],[W+9,y+5]],5,nz,{s:y});return c}
 function ui(){
  const R=document.documentElement.style,set=(k,c)=>R.setProperty('--'+k,url(c)),
   B={yel:'#e9ae2c',red:'#b8352a',blue:'#2f7f9e',ind:'#4b3a78',paper:'#ecdcb4',dark:'#2c1c14',wood:'#8a5226',green:'#2f5a46',gray:'#8d8171',cream:'#f6ebcd'},Q=[];
  let s=3;for(const k in B){const sd=s++,l=k==='paper'||k==='cream';Q.push(()=>set('w-'+k,swatch(B[k],270,120,{seed:sd,m:9,amp:2.500,z:.5,w:3.800,v:l?26:44,shd:l?.28:.5,twice:1,al:.55,n:170})))}
  Q.push(()=>set('f-paper',swatch('#ecdcb4',760,560,{seed:21,m:12,amp:3,z:1.200,v:30,shd:.2,lit:.18,w:5,twice:1,sp:1.300,al:.62})),
   ()=>set('f-board',framed(480,600,'#7c4822','#2c5341',{chalk:1})),
   ()=>{const W=440,H=236,nz=noise(31),P=[];for(let i=0;i<46;i++){const a=i/46*TAU,r=1+(i%2?-.1:.06)+nz(i*.7,3)*.13;P.push([W/2+Math.cos(a)*W*.42*r,H/2+Math.sin(a)*H*.39*r])}const c=mk(W,H),g=c.getContext('2d'),O=rough(P,nz,2.400);g.save();g.translate(5,7);path(g,O);g.fillStyle='#1a0d08a0';g.fill();g.restore();paintIn(g,O,W,H,hex('#b8352a'),{seed:32,z:.8,a:-.12,sp:.5,v:54});ink(g,[...O,O[0]],4.800,nz,{s:4});set('f-splash',c)});
  for(const[k,v]of[['blue','#2f93bd'],['red','#c93b34'],['gold','#e6a322'],['cream','#efe0b8'],['dark','#2a1a12'],['ind','#5a4690'],['green','#3f7a4c']]){const sd=s++;Q.push(()=>set('b-'+k,swatch(v,420,56,{seed:sd,m:2,amp:1.500,w:0,z:.45,sp:.08,v:56,shd:.4,n:130})))}
  const now=Q.length;
  Q.push(()=>set('f-desk',desk())); // 登入畫面的底最先補
  {let n=AVATARS.length;AVATARS.forEach(a=>Q.push(()=>avatar(a,200,c=>{set('av-'+a.id,c);if(!--n)document.documentElement.classList.add('avok')})))}
  Q.push(()=>{const W=1100,H=110,nz=noise(12),P=rough([[-20,-20],[W+20,-20],[W+20,H-20],[-20,H-17]],nz,4),c=mk(W,H),g=c.getContext('2d');paintIn(g,P,W,H,hex('#4a2a17'),{seed:14,z:.9,sp:.07,v:40,shd:.5});ink(g,P.filter(p=>p[1]>H-34&&p[0]>-10&&p[0]<W+10),5.500,nz,{s:2});ink(g,[[0,48],[W,45]],2,nz,{c:'#1d110b90'});set('f-plank',c)});
  Q.push(()=>{const W=340,H=140,nz=noise(41),c=swatch('#f0c24a',W,H,{seed:42,m:15,amp:2.500,s:6,z:.7,v:30,shd:.32,w:4,twice:1,drop:6}),g=c.getContext('2d'),T=rough(box(W/2-42,2,84,26,4),nz,1.800);g.globalAlpha=.86;paintIn(g,T,W,H,hex('#d8c79a'),{seed:5,z:.45,v:20,n:160});g.globalAlpha=1;set('f-note',c)});
  for(const k in ICO)Q.push(()=>set('i-'+k,art(ICO[k],112,{u:3.900,edge:0,seed:k.charCodeAt(0)+k.length,th:.5,n:260})));
  /* 牛皮紙袋：袋身和封口分開，撕開時封口會飛走 */
  const pp=(c,d,k,w)=>{const p=new Path2D(d);c.lineWidth=w||6.500;if(k){c.fillStyle=k;c.fill(p)}c.stroke(p)},bagO={u:1.420,edge:0,th:.44,sh:.8,n:520};
  Q.push(()=>set('f-bag',art(c=>{c.translate(-110,-135);pp(c,'M26 62H194L206 258H14Z','#c98b4a');pp(c,'M194 62L206 258H172L166 62Z','#a86c30',4.500);pp(c,'M40 84l10 60M176 200l8 44M30 226l22-14',0,3);pp(c,'M158 158a54 54 0 1 1-108 0a54 54 0 1 1 108 0','#edb93a')},400,{...bagO,seed:3})),
   ()=>set('f-bagt',art(c=>{c.translate(-110,-135);pp(c,'M22 66L30 22l14 12 14-16 16 14 14-15 16 15 14-15 16 15 14-14 16 15 12-13 12 46Z','#dca266');c.setLineDash([9,9]);pp(c,'M34 52H186',0,3);c.setLineDash([])},400,{...bagO,seed:4})));
  Q.push(()=>set('f-mach',framed(640,460,'#7c4822','#97291f',{lit:.22,v:34})),()=>set('f-album',framed(760,520,'#5a3216','#40315f',{lit:.1})),
   ()=>set('f-gold',rays('#f0b73a','#d98a2b',5)),()=>set('f-rose',rays('#c4503c','#8f2f34',6)),()=>set('f-sky',rays('#4f9fb8','#2f6f94',7)));
  /* 主選單要用的先刷好，其他的等畫面出來再一張一張補 */
  let i=0;quick=1;while(i<now)Q[i++]();quick=0;document.documentElement.classList.add('painted');
  const go=()=>{const t=performance.now();while(i<Q.length&&performance.now()-t<12)Q[i++]();if(i<Q.length)setTimeout(go,16)};setTimeout(go,30)}
 return{art,swatch,ui,mk,rnd,noise,hex,daub,ink,paintIn}})();
