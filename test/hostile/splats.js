// Clouds of Gaussian splats (KHR_gaussian_splatting) and what they have to look like: every pixel from the formulas of the specification, with 64 bits, all splats one after
// the other. Slow and simple on purpose, and nothing in here comes from the renderers. For splats.html and splats.mjs.
export const W=200,H=150;
let seed=1;const rnd=(a=0,b=1)=>{seed=Math.imul(seed^seed>>>15,seed|1);seed^=seed+Math.imul(seed^seed>>>7,seed|61);return a+(b-a)*((seed^seed>>>14)>>>0)/2**32};
const turn=()=>{const q=[rnd(-1),rnd(-1),rnd(-1),rnd(-1)],n=Math.hypot(...q)||1;return q.map(x=>x/n)};
/** columns of the matrix of a rotation */
const matrix=([x,y,z,w])=>[[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]];
const splat=(o={})=>({at:[rnd(-1),rnd(-.7,.7),rnd(-1)],q:turn(),s:[rnd(.02,.2),rnd(.02,.2),rnd(.01,.1)],a:rnd(.1,1),sh:Array.from({length:16},(_,i)=>[0,0,0].map(()=>i?rnd(-.5,.5):rnd(-1.2,1.8))),...o});

/** A .glb. clouds: {splats, degree, linear, nodes: [{t,q,s} from the root to the node], places: instances as {t,q,s}, small: other types of numbers, sparse}. wall: a black one on the left, at z = 0 */
function file({clouds,wall}){const bin=[],views=[],accessors=[],meshes=[],nodes=[],roots=[],used=["KHR_gaussian_splatting"];let size=0;
 const view=a=>{const b=new Uint8Array(a.buffer);views.push({buffer:0,byteOffset:size,byteLength:b.length});bin.push(b);size+=b.length;if(size&3){const n=4-(size&3);bin.push(new Uint8Array(n));size+=n}return views.length-1};
 const put=(rows,type,o={})=>{const {kind=5126,most=1,sparse}=o,K={5126:Float32Array,5122:Int16Array,5123:Uint16Array,5120:Int8Array,5121:Uint8Array}[kind],n=rows[0].length,one=n*K.BYTES_PER_ELEMENT,step=one+3&~3,a=new K(rows.length*step/K.BYTES_PER_ELEMENT);rows.forEach((r,i)=>r.forEach((x,k)=>{a[i*step/K.BYTES_PER_ELEMENT+k]=most>1?Math.round(x*most):x}));
  const c={componentType:kind,count:rows.length,type,...(most>1&&{normalized:true})};if(type==="VEC3"&&kind===5126){c.min=[0,1,2].map(k=>Math.min(...rows.map(r=>Math.fround(r[k]))));c.max=[0,1,2].map(k=>Math.max(...rows.map(r=>Math.fround(r[k]))))}
  // every third value is wrong in the original
  if(sparse){const right=a.slice(),at=[];for(let i=0;i<rows.length;i+=3){at.push(i);for(let k=0;k<n;k++)a[i*n+k]=9}const v=new K(at.flatMap(i=>[...right.subarray(i*n,i*n+n)]));c.bufferView=view(a);c.sparse={count:at.length,indices:{bufferView:view(new Uint16Array(at)),componentType:5123},values:{bufferView:view(v)}}}
  else{c.bufferView=view(a);if(step!==one)views[c.bufferView].byteStride=step}accessors.push(c);return accessors.length-1};
 for(const c of clouds){const P="KHR_gaussian_splatting:",x=c.splats,at={POSITION:put(x.map(s=>s.at),"VEC3",{sparse:c.sparse}),[P+"ROTATION"]:put(x.map(s=>s.q),"VEC4",c.small&&{kind:5122,most:32767}),[P+"SCALE"]:put(x.map(s=>s.s),"VEC3",c.small&&{kind:5123,most:65535}),[P+"OPACITY"]:put(x.map(s=>[s.a]),"SCALAR",c.small&&{kind:5121,most:255})};
  for(let l=0,i=0;l<=(c.degree??0);l++)for(let k=0;k<2*l+1;k++,i++)at[`${P}SH_DEGREE_${l}_COEF_${k}`]=put(x.map(s=>s.sh[i]),"VEC3");
  meshes.push({primitives:[{mode:0,attributes:at,extensions:{KHR_gaussian_splatting:{kernel:"ellipse",colorSpace:c.linear?"lin_rec709_display":"srgb_rec709_display"}}}]});
  const list=c.nodes??[{}];list.forEach((n,i)=>{const o={...(n.t&&{translation:n.t}),...(n.q&&{rotation:n.q}),...(n.s&&{scale:n.s})};if(i)nodes[nodes.length-1].children=[nodes.length];else roots.push(nodes.length);nodes.push(o)});const last=nodes[nodes.length-1];last.mesh=meshes.length-1;
  if(c.places){used.push("EXT_mesh_gpu_instancing");last.extensions={EXT_mesh_gpu_instancing:{attributes:{TRANSLATION:put(c.places.map(p=>p.t),"VEC3"),ROTATION:put(c.places.map(p=>p.q),"VEC4"),SCALE:put(c.places.map(p=>p.s),"VEC3")}}}}}
 const doc={asset:{version:"2.0"},scene:0,scenes:[{nodes:roots}],nodes,meshes,accessors,bufferViews:views,extensionsUsed:[...new Set(used)],extensionsRequired:["KHR_gaussian_splatting"]};
 if(wall){const at=put([[-9,-9,0],[0,-9,0],[-9,9,0],[0,9,0]],"VEC3");used.push("KHR_materials_unlit");doc.materials=[{pbrMetallicRoughness:{baseColorFactor:[0,0,0,1]},extensions:{KHR_materials_unlit:{}},doubleSided:true}];meshes.push({primitives:[{mode:5,attributes:{POSITION:at},material:0}]});roots.push(nodes.length);nodes.push({mesh:meshes.length-1});doc.extensionsUsed=[...new Set(used)]}
 doc.buffers=[{byteLength:size}];const text=new TextEncoder().encode(JSON.stringify(doc)),long=text.length+3&~3,out=new Uint8Array(28+long+size),v=new DataView(out.buffer);
 [0x46546c67,2,out.length,long,0x4e4f534a].forEach((x,i)=>v.setUint32(i*4,x,true));out.fill(32,20,20+long);out.set(text,20);v.setUint32(20+long,size,true);v.setUint32(24+long,0x004e4942,true);let at=28+long;for(const b of bin){out.set(b,at);at+=b.length}return out}

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],unit=v=>{const n=Math.hypot(...v);return v.map(x=>x/n)};
/** columns of the linear part, and the place, of nodes from the root on */
const world=list=>list.reduce(({m,t},n)=>{const r=matrix(n.q??[0,0,0,1]),s=n.s??[1,1,1],p=n.t??[0,0,0],by=v=>[0,1,2].map(k=>m[0][k]*v[0]+m[1][k]*v[1]+m[2][k]*v[2]);return{m:r.map((c,i)=>by(c.map(x=>x*s[i]))),t:by(p).map((x,k)=>x+t[k])}},{m:[[1,0,0],[0,1,0],[0,0,1]],t:[0,0,0]});
/** looks from eye to the middle. flat: without perspective, this high */
function camera(eye,flat){const z=unit(eye),x=unit([z[2],0,-z[0]]),y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]],n=.1,f=50,h=flat?2/flat:2.2,p=Array(16).fill(0);p[0]=h*H/W;p[5]=h;if(flat){p[10]=1/(n-f);p[14]=n/(n-f);p[15]=1}else{p[10]=f/(n-f);p[11]=-1;p[14]=n*f/(n-f)}
 return{eye,x,y,z,h,flat,projection:p,view:[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]}}
function light(sh,degree,[x,y,z]){const xx=x*x,yy=y*y,zz=z*z,f=[.2820947917738781,-.4886025119029199*y,.4886025119029199*z,-.4886025119029199*x,1.092548430592079*x*y,-1.092548430592079*y*z,.31539156525252*(2*zz-xx-yy),-1.092548430592079*x*z,.5462742152960395*(xx-yy),
  -.5900435899266435*y*(3*xx-yy),2.890611442640554*x*y*z,-.4570457994644657*y*(4*zz-xx-yy),.3731763325901154*z*(2*zz-3*xx-3*yy),-.4570457994644657*x*(4*zz-xx-yy),1.445305721320277*z*(xx-yy),-.5900435899266435*x*(xx-3*yy)];
 return[0,1,2].map(k=>{let c=.5;for(let i=0;i<(degree+1)**2;i++)c+=sh[i][k]*f[i];return Math.max(0,c)})}
const coded=c=>c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055,plain=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;

/** The picture: three numbers for each pixel, 0 to 255, and whether it's sure: not if a splat is just as far away as the wall, so that a part of the pixel is behind it. behind: the colour of the background as it is on the screen */
export function truth({clouds,wall,from},behind){const all=[],spaces=new Set(clouds.map(c=>!!c.linear)),linear=spaces.size===1&&spaces.has(true);
 for(const c of clouds)for(const p of c.places??[null]){const {m,t}=world([...(c.nodes??[{}]),...(p?[p]:[])]),axes=m.map(unit);
  for(const s of c.splats){const at=[0,1,2].map(k=>m[0][k]*s.at[0]+m[1][k]*s.at[1]+m[2][k]*s.at[2]+t[k]),d=at.map((x,k)=>x-from.eye[k]),r=matrix(s.q),C=r.map((v,i)=>v.map(x=>x*s.s[i])),MC=C.map(v=>[0,1,2].map(k=>m[0][k]*v[0]+m[1][k]*v[1]+m[2][k]*v[2]));
   const cov=(a,b)=>{let x=0;for(const v of MC)x+=dot(v,a)*dot(v,b);return x},cx=dot(d,from.x),cy=dot(d,from.y),depth=-dot(d,from.z),f=from.h*H/2,J=from.flat?[from.x.map(x=>x*f),from.y.map(x=>x*f)]:[from.x.map((x,k)=>f*(x/depth+cx/depth**2*from.z[k])),from.y.map((x,k)=>f*(x/depth+cy/depth**2*from.z[k]))];
   const a=cov(J[0],J[0]),b=cov(J[0],J[1]),e=cov(J[1],J[1]),det=a*e-b*b,over=from.flat?f:f/depth;let color=light(s.sh,c.degree??0,axes.map(v=>dot(v,unit(d))));if(spaces.size>1&&c.linear)color=color.map(coded);
   all.push({far:Math.hypot(...d),depth,x:W/2+cx*over,y:H/2+cy*over,i:[e/det,-b/det,a/det],color,a:s.a})}}
 all.sort((a,b)=>b.far-a.far);const out=new Float64Array(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const px=x+.5,py=H-y-.5,S=[0,0,0];let A=0,ray=Infinity,back=behind,sure=1;
  if(wall){const u=(px-W/2)/(from.h*H/2),v=(py-H/2)/(from.h*H/2),dir=[0,1,2].map(k=>u*from.x[k]+v*from.y[k]-from.z[k]),k=-from.eye[2]/dir[2];if(k>0&&from.eye[0]+k*dir[0]<0){ray=k;back=[0,0,0]}}
  for(const s of all){const dx=px-s.x,dy=py-s.y,r=s.i[0]*dx*dx+2*s.i[1]*dx*dy+s.i[2]*dy*dy;if(r>9.5)continue;if(Math.abs(s.depth-ray)<.02)sure=0;if(s.depth>ray||r>9)continue;const a=s.a*Math.exp(-r/2);for(let k=0;k<3;k++)S[k]=S[k]*(1-a)+s.color[k]*a;A=A*(1-a)+a}
  for(let k=0;k<3;k++){const b=back[k]/255,c=linear?coded(Math.min(1,S[k]+(1-A)*plain(b))):S[k]+(1-A)*b;out[(y*W+x)*4+k]=255*Math.min(1,Math.max(0,c))}out[(y*W+x)*4+3]=sure}
 return out}

/** name, the file, the camera, and what truth() needs */
export function cases(){const r=[],add=(name,o,eye=[.6,.8,4],flat)=>r.push({name,...o,from:camera(eye,flat),bytes:file(o)}),many=(n,o)=>Array.from({length:n},()=>splat(o));seed=7;
 add("empty",{clouds:[{splats:[splat({at:[0,0,0],s:[.001,.001,.001],a:.01})]}]});
 for(let i=0;i<4;i++)add("one stretched splat "+i,{clouds:[{splats:[splat({at:[rnd(-.5,.5),rnd(-.4,.4),0],s:[rnd(.2,.5),rnd(.02,.1),rnd(.02,.3)],a:1})]}]},[rnd(-3,3),rnd(-2,2),3]);
 add("nodes that turn and stretch",{clouds:[0,1,2].map(()=>({splats:many(6),degree:1,nodes:[{t:[rnd(-.5,.5),rnd(-.4,.4),0],q:turn(),s:Array(3).fill(rnd(.5,1.4))},{q:turn(),s:Array(3).fill(rnd(.6,1.3))}]}))});
 add("a node that stretches in one direction",{clouds:[{splats:many(20),degree:2,nodes:[{q:turn(),s:[1.4,.5,.8]}]}]});
 for(const degree of [1,2,3])for(const [i,eye] of [[1,2,3],[-3,.5,-2],[.2,-3,1.5]].entries())add(`degree ${degree} from side ${i}`,{clouds:[{splats:many(25),degree}]},eye);
 add("many behind each other",{clouds:[{splats:many(600),degree:3}]});add("two clouds inside of each other",{clouds:[{splats:many(150)},{splats:many(150),degree:3,nodes:[{q:turn()}]}]});
 add("linear colours",{clouds:[{splats:many(150),degree:1,linear:true}]});add("both kinds of colours",{clouds:[{splats:many(80),linear:true},{splats:many(80)}]});
 add("other types of numbers",{clouds:[{splats:many(60,{}),small:true}]});add("sparse places",{clouds:[{splats:many(60),degree:1,sparse:true}]});
 add("instances",{clouds:[{splats:many(30),degree:2,nodes:[{q:turn()}],places:Array.from({length:4},()=>({t:[rnd(-.6,.6),rnd(-.5,.5),rnd(-.5,.5)],q:turn(),s:Array(3).fill(rnd(.3,.8))}))}]});
 add("behind and in front of a wall",{wall:true,clouds:[{splats:many(150),degree:1}]});add("without perspective",{clouds:[{splats:many(100),degree:2}]},[1,1,3],3);
 // more than one block, and very small and very large ones
 add("three thousand",{clouds:[{splats:many(3000,{}).map(s=>({...s,s:s.s.map(x=>x*.4),a:s.a*.5})),degree:3}]});return r}

/** how far apart two pictures are: in dB, and the largest difference of a pixel. At the edge of a wall, a pixel shows both sides */
export function compare(x,t,c){let sum=0,n=0,most=0,at=0;for(let i=0;i<W*H;i++){if(!t[i*4+3]||c.wall&&edge(i,c))continue;for(let k=0;k<3;k++){const d=Math.abs(x[i*4+k]-t[i*4+k]);sum+=d*d;n++;if(d>most){most=d;at=i}}}return{db:10*Math.log10(255*255/(sum/n||1e-9)),most,at:[at%W,Math.floor(at/W)]}}
const left=(px,py,from)=>{const s=from.h*H/2,u=(px-W/2)/s,v=(py-H/2)/s,d=[0,1,2].map(k=>u*from.x[k]+v*from.y[k]-from.z[k]),k=-from.eye[2]/d[2];return from.eye[0]+k*d[0]<0};
const edge=(i,{from})=>{const x=i%W,y=H-Math.floor(i/W);return left(x-.5,y-1.5,from)!==left(x+1.5,y+.5,from)||left(x-.5,y+.5,from)!==left(x+1.5,y-1.5,from)};
