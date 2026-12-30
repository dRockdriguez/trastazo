/* oxlint-disable -- Fuente del fondo, tal como se generó. No entra en la compilación. */
import * as T from '/node_modules/three/build/three.module.js';
document.body.innerHTML='';document.body.style.margin=0;
const W=1920,H=1094,R=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
R.setSize(W,H);R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.25;
const S=new T.Scene();S.background=new T.Color(0x05090f);S.fog=new T.Fog(0x0a1722,7,17);
const C=new T.PerspectiveCamera(42,W/H,.1,50);C.position.set(-.6,1.75,7.2);C.lookAt(-.1,1.55,-3);
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const tex=(w,h,f,rx=1,ry=1)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rx,ry);t.anisotropy=8;return t};
const floorT=tex(2048,2048,(g,w,h)=>{const n=16,pw=w/n;for(let i=0;i<n;i++){let y=-rnd()*900;while(y<h){const l=600+rnd()*600,b=95+rnd()*55;g.fillStyle=`rgb(${b*1.25},${b*.78},${b*.45})`;g.fillRect(i*pw,y,pw-3,l-3);for(let k=0;k<26;k++){g.strokeStyle=`rgba(30,14,5,${rnd()*.28})`;g.lineWidth=1+rnd()*2;const x=i*pw+rnd()*pw;g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+rnd()*14-7,y+l*.3,x+rnd()*14-7,y+l*.6,x+rnd()*8-4,y+l-3);g.stroke()}g.fillStyle='#120a05';g.fillRect(i*pw,y+l-3,pw,3);y+=l}g.fillRect(i*pw+pw-3,0,3,h)}},2,2);
const brickT=tex(2048,1024,(g,w,h)=>{g.fillStyle='#3b4247';g.fillRect(0,0,w,h);const bw=128,bh=42.66;for(let r=0;r<24;r++)for(let c=-1;c<17;c++){const b=105+rnd()*45;g.fillStyle=`rgb(${b*.95},${b*.9},${b*.86})`;g.fillRect(c*bw+(r%2)*64+3,r*bh+3,bw-6,bh-6);g.fillStyle=`rgba(20,25,30,${rnd()*.25})`;g.fillRect(c*bw+(r%2)*64+3,r*bh+bh-14,bw-6,11)}for(let i=0;i<9000;i++){g.fillStyle=`rgba(${rnd()>.5?'255,255,255':'0,0,0'},${rnd()*.1})`;g.fillRect(rnd()*w,rnd()*h,2+rnd()*5,2+rnd()*4)}},2,1.2);
const M=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:.75,...o});
const add=(g,m,x=0,y=0,z=0,p=S)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o};
const box=(w,h,d,m,x,y,z,p)=>add(new T.BoxGeometry(w,h,d),m,x,y,z,p);
const cyl=(a,b,h,m,x,y,z,p,s=40)=>add(new T.CylinderGeometry(a,b,h,s),m,x,y,z,p);
const fl=add(new T.PlaneGeometry(16,16),new T.MeshStandardMaterial({map:floorT,roughness:.5}),0,0,2);fl.rotation.x=-Math.PI/2;
add(new T.PlaneGeometry(16,5),new T.MeshStandardMaterial({map:brickT,bumpMap:brickT,bumpScale:2,roughness:.95}),0,2.5,-3);
const rw=add(new T.PlaneGeometry(12,5),new T.MeshStandardMaterial({map:brickT,roughness:.95}),6,2.5,2);rw.rotation.y=-Math.PI/2;
box(16,.22,.06,M(0x141b21),0,.11,-2.96);
for(const x of[-2.9,5.2])box(.34,5,.34,M(0x1a242c,{metalness:.4,roughness:.5}),x,2.5,-2.8);
box(16,.3,.3,M(0x161f26),0,4.05,-2.8);
// alfombra
const rugT=tex(1024,640,(g,w,h)=>{g.fillStyle='#4a1620';g.fillRect(0,0,w,h);[['#c98b3a',26,10],['#12303c',46,34],['#c98b3a',90,6]].forEach(([c,o,l])=>{g.strokeStyle=c;g.lineWidth=l;g.strokeRect(o,o,w-2*o,h-2*o)});for(let i=0;i<9;i++)for(let j=0;j<5;j++){g.save();g.translate(150+i*90,140+j*90);g.rotate(Math.PI/4);g.fillStyle=(i+j)%2?'#12303c':'#a5522d';g.fillRect(-24,-24,48,48);g.fillStyle='#d9a55a';g.fillRect(-9,-9,18,18);g.restore()}});
const rug=add(new T.PlaneGeometry(4.6,2.9),new T.MeshStandardMaterial({map:rugT,roughness:1}),2,.012,-.7);rug.rotation.x=-Math.PI/2;rug.rotation.z=.05;
// amplificadores
const chrome=M(0xcfd8dd,{metalness:.9,roughness:.25}),black=M(0x15171a,{roughness:.6});
const grille=tex(256,256,(g,w,h)=>{g.fillStyle='#2a2d30';g.fillRect(0,0,w,h);for(let i=0;i<64;i++)for(let j=0;j<64;j++){g.fillStyle=(i+j)%2?'#44494d':'#1b1d20';g.fillRect(i*4,j*4,4,4)}},3,3);
function amp(x,z,ry,w,h,skin){const G=new T.Group();G.position.set(x,0,z);G.rotation.y=ry;S.add(G);box(w,h,.5,M(skin),0,h/2,0,G);box(w-.12,h-.12,.02,new T.MeshStandardMaterial({map:grille,roughness:1}),0,h/2,.255,G);
 box(w,.3,.44,M(skin),0,h+.16,0,G);box(w-.1,.11,.02,M(0xc89b4a,{metalness:.7,roughness:.35}),0,h+.13,.225,G);for(let i=0;i<7;i++){const k=cyl(.023,.023,.04,black,-w/2+.16+i*.11,h+.13,.245,G,16);k.rotation.x=Math.PI/2}
 add(new T.SphereGeometry(.016,12,12),new T.MeshBasicMaterial({color:0xff5a3c}),w/2-.12,h+.13,.24,G);box(.26,.03,.06,black,0,h+.33,0,G);return G}
amp(3.85,-2.35,-.22,1.05,1.05,0x1c1e22);amp(-1.35,-2.45,.12,.8,.62,0x6e4a26);
// batería
const D=new T.Group();D.position.set(1.75,0,-1.75);S.add(D);const shell=M(0x9c1f2b,{metalness:.35,roughness:.3}),skin=M(0xe9e4d6);
const drum=(r,d,x,y,z,rx,rz=0)=>{const g=new T.Group();g.position.set(x,y,z);g.rotation.set(rx,0,rz);D.add(g);cyl(r,r,d,shell,0,0,0,g);cyl(r+.012,r+.012,.03,chrome,0,d/2,0,g);cyl(r+.012,r+.012,.03,chrome,0,-d/2,0,g);cyl(r-.01,r-.01,.012,skin,0,d/2+.014,0,g);return g};
const kick=drum(.42,.46,0,.43,.1,Math.PI/2);
drum(.2,.22,-.26,1.02,.08,.35,.12);drum(.22,.24,.26,1.02,.08,.35,-.12);drum(.27,.42,.86,.5,-.05,.05);drum(.24,.15,-.8,.66,-.05,.1);
for(const[x,z]of[[.72,.2],[1,.2],[.86,-.3]])cyl(.012,.012,.6,chrome,x,.3,z,D,8);
const cym=(x,y,z,r,t)=>{cyl(.012,.012,y,chrome,x,y/2,z,D,8);const c=add(new T.ConeGeometry(r,.05,48),M(0xd9a13c,{metalness:.85,roughness:.28}),x,y,z,D);c.rotation.set(t,0,x>0?-.18:.18)};
cym(-1.02,1.42,-.1,.36,.25);cym(1.0,1.55,-.2,.42,.25);cym(-1.2,.92,.12,.24,0);cym(-1.2,.9,.12,.24,0);
// guitarras propias
function guitar(x,z,ry,color,neckL,horn){const G=new T.Group();G.position.set(x,.36,z);G.rotation.set(-.2,ry,0);S.add(G);const s=new T.Shape();s.moveTo(0,-.3);s.bezierCurveTo(.24,-.32,.27,-.08,.15,0);s.bezierCurveTo(.1,.07,.2,.15,horn,.3);s.bezierCurveTo(.1,.29,.09,.2,.045,.2);s.lineTo(-.045,.2);s.bezierCurveTo(-.09,.2,-.12,.33,-horn-.01,.36);s.bezierCurveTo(-.21,.18,-.1,.08,-.15,0);s.bezierCurveTo(-.27,-.1,-.24,-.29,0,-.3);
 const b=add(new T.ExtrudeGeometry(s,{depth:.05,bevelEnabled:true,bevelSize:.014,bevelThickness:.014,bevelSegments:5,curveSegments:24}),M(color,{roughness:.18,metalness:.15}),0,0,0,G);
 box(.052,neckL,.03,M(0x3a2113),0,.16+neckL/2,.075,G);for(let i=0;i<14;i++)box(.052,.004,.004,chrome,0,.24+(neckL-.1)*(1-Math.pow(.92,i))*1.35,.092,G);
 const hs=new T.Shape();hs.moveTo(-.03,0);hs.lineTo(-.05,.17);hs.lineTo(.03,.2);hs.lineTo(.045,.04);hs.lineTo(.03,0);add(new T.ExtrudeGeometry(hs,{depth:.02,bevelEnabled:false}),M(0xb98849),0,.16+neckL,.06,G);
 for(let i=0;i<5;i++)cyl(.009,.009,.05,chrome,-.06,.2+neckL+i*.032,.07,G,8).rotation.z=Math.PI/2;
 box(.13,.036,.02,black,0,.05,.075,G);box(.13,.036,.02,black,0,-.05,.075,G);box(.1,.025,.03,chrome,0,-.15,.08,G);
 cyl(.02,.02,.02,chrome,.12,-.14,.075,G,16).rotation.x=Math.PI/2;cyl(.02,.02,.02,chrome,.13,-.07,.075,G,16).rotation.x=Math.PI/2;
 for(const q of[-.16,.16]){const l=cyl(.012,.012,.42,black,x+q*Math.cos(ry),.17,z+.02,S,8);l.rotation.z=q*1.6}}
guitar(3.05,-.75,-.35,0x1d6fae,.66,.17);guitar(4.1,-1.0,-.45,0xd88a1a,.86,.2);
// taburete
const st=new T.Group();st.position.set(.15,0,-.35);S.add(st);cyl(.21,.2,.07,M(0x7c2420,{roughness:.4}),0,.76,0,st);for(let i=0;i<4;i++){const a=i*Math.PI/2+.5,l=cyl(.017,.02,.76,black,Math.cos(a)*.17,.37,Math.sin(a)*.17,st,10);l.rotation.set(Math.sin(a)*.12,0,-Math.cos(a)*.12)}const ring=add(new T.TorusGeometry(.185,.01,8,40),black,0,.3,0,st);ring.rotation.x=Math.PI/2;
// neón: seis cuerdas que vibran
const cols=[0xff4b4b,0xffd31f,0x3b86ff,0xff9030,0x35d07a,0xb45cff];
cols.forEach((c,i)=>{const pts=[];for(let k=0;k<=120;k++){const t=k/120,e=Math.sin(Math.PI*t);pts.push(new T.Vector3(-.15+t*4.3,2.3+i*.17+Math.sin(t*Math.PI*(3+i*.5)+i)*.075*e*(1+i*.12),-2.9))}
 const m=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),240,.02,8),new T.MeshBasicMaterial({color:c,toneMapped:false,fog:false}));S.add(m);
 const l=new T.PointLight(c,.9,3.2,2);l.position.set(.4+i*.68,2.4+i*.12,-2.55);S.add(l)});
for(const x of[-.2,4.2])box(.1,1.15,.06,black,x,2.72,-2.93);
// luces
S.add(new T.HemisphereLight(0x6fa6cc,0x4a2c18,1.1));
const key=new T.SpotLight(0x8fd0ff,260,22,.5,.5,1.8);key.position.set(-6.5,6,4.5);key.target.position.set(1.6,.2,-1.6);key.castShadow=true;key.shadow.mapSize.set(4096,4096);key.shadow.bias=-.0004;key.shadow.radius=5;S.add(key,key.target);
// marco de la ventana, solo para su sombra
const win=new T.Group();win.position.set(-4.2,4.35,2.85);win.lookAt(1.6,.2,-1.6);S.add(win);for(let i=-3;i<=3;i++){const v=box(.035,3.4,.05,black,i*.5,0,0,win);const h=box(3.4,.035,.05,black,0,i*.5,0,win);v.receiveShadow=h.receiveShadow=false}
const warm=new T.SpotLight(0xffa860,60,10,.75,.8,1.7);warm.position.set(2.7,4.4,1.4);warm.target.position.set(2.3,.4,-1.7);warm.castShadow=true;warm.shadow.mapSize.set(2048,2048);warm.shadow.bias=-.0005;S.add(warm,warm.target);
const lampL=new T.PointLight(0xff9a45,3,4,2);lampL.position.set(4.7,1.9,-1.6);S.add(lampL);
R.render(S,C);
// brillo y viñeta
const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d');g.drawImage(R.domElement,0,0);
const b=document.createElement('canvas');b.width=W;b.height=H;const bg=b.getContext('2d');bg.filter='brightness(.75) contrast(2.2) blur(22px) saturate(1.6)';bg.drawImage(R.domElement,0,0);
g.globalCompositeOperation='screen';g.globalAlpha=.75;g.drawImage(b,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
const l=g.createLinearGradient(0,0,W,0);l.addColorStop(0,'rgba(5,11,18,.35)');l.addColorStop(.38,'rgba(5,11,18,.2)');l.addColorStop(.62,'rgba(5,11,18,0)');g.fillStyle=l;g.fillRect(0,0,W,H);
document.body.append(o);window.done=o.toDataURL('image/jpeg',.9);
