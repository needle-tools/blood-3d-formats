// From the bytes of a file to its plan, and to its geometry as the GPU gets it. Needs no GPU, so it also runs in the worker of progressive.js
export const NONE=0xffffffff;const VIRTUAL=0xfffffffe;
const ERRORS={[0xffffffff]:"malformed JSON",[0xfffffffe]:"not glTF 2.0",[0xfffffffd]:"nothing to show",[0xfffffffc]:"the file requires "};

let module;const compiled=folder=>module??=fetch(folder?new URL("gltf.wasm",folder):new URL("./gltf.wasm",import.meta.url)).then(async r=>{if(!r.ok)throw Error("gltf.wasm: HTTP "+r.status);return WebAssembly.compile(await r.arrayBuffer())});
let wasm;export const start=async folder=>{const m=await compiled(folder).catch(x=>{module=undefined;if(folder)return compiled(folder);throw x});if(!wasm){wasm=new WebAssembly.Instance(m,{}).exports;wasm.__wasm_call_ctors?.()}return wasm};
/** The plan of a file as words. json: bytes. variant, scene: from 1, 0 for what the file says */
export function planOf(e,json,variant=0,scene=0){for(let cap=json.length*2+65536;;){const p=e.blood_alloc(json.length,16)>>>0,o=e.blood_alloc(cap*4,16)>>>0;if(!p||!o)throw Error("out of memory");new Uint8Array(e.memory.buffer).set(json,p);let n;
 try{n=e.gltf_plan(p,json.length,o,cap,variant,scene)>>>0}catch(x){wasm=null;throw Error("malformed glTF",{cause:x})}const r=n<=cap?new Uint32Array(e.memory.buffer,o,n).slice():null,name=n===0xfffffffc?new TextDecoder().decode(new Uint8Array(e.memory.buffer,o+4,new Uint32Array(e.memory.buffer,o,1)[0]).slice())+", which isn't supported":"";e.blood_free(p,json.length);e.blood_free(o,cap*4);if(ERRORS[n])throw Error(ERRORS[n]+name);if(r)return r;cap=n}}

/** the parts of a file: JSON, and the binary chunk of a .glb */
export function parts(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);if(b.length<12||v.getUint32(0,true)!==0x46546c67)return{json:b[0]===0xef&&b[1]===0xbb&&b[2]===0xbf?b.subarray(3):b};if(v.getUint32(4,true)!==2)throw Error("not glTF 2.0");
 // what comes after the length in the head isn't part of the file
 let json,bin;const end=Math.min(v.getUint32(8,true),b.length);for(let at=12;at+8<=end;){const n=v.getUint32(at,true),kind=v.getUint32(at+4,true);if(n>end-at-8)throw Error("the file ends too early");const c=b.subarray(at+8,at+8+n);if(kind===0x4e4f534a)json??=c;else if(kind===0x004e4942)bin??=c;at+=8+n}if(!json)throw Error("no JSON in the file");return{json,bin}}

// ---- what the plan leaves to the host, because it needs the binary data. Rows as in plan.blood
export const reader=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
/** sparse accessors: a copy of the original, or zeros, with the changes in it */
export function patch(rows,base,within,put){for(let i=0;i<rows.length;i+=13){const [to,count,one,step,b,at,stride,n,ib,ia,kind,vb,va]=rows.subarray(i,i+13),out=new Uint8Array(count*step+3&~3),size=kind===5121?1:kind===5123?2:4;
  if(b!==NONE){const w=within(b,at,(count-1)*stride+one);for(let k=0;k<count;k++)out.set(w.subarray(k*stride,k*stride+one),k*step)}
  if(n){const w=reader(within(ib,ia,n*size)),v=within(vb,va,n*one);for(let k=0;k<n;k++){const q=size===1?w.getUint8(k):size===2?w.getUint16(k*2,true):w.getUint32(k*4,true);if(q>=count)throw Error("broken sparse accessor");out.set(v.subarray(k*one,k*one+one),q*step)}}
  put(base+to,out)}}
/** indices of one byte become two; loops and fans become strips and triangles, with four */
function unroll(w,n,one,mode){if(!mode){const y=new Uint16Array(n+1&~1);y.set(w);return y}const v=w&&reader(w),at=k=>!v?k:one===1?v.getUint8(k):one===2?v.getUint16(k*2,true):v.getUint32(k*4,true);
 if(mode===2){const y=new Uint32Array(n+1);for(let k=0;k<n;k++)y[k]=at(k);y[n]=at(0);return y}
 const y=new Uint32Array(Math.max(0,n-2)*3);for(let k=0;k+2<n;k++){y[k*3]=at(k+1);y[k*3+1]=at(k+2);y[k*3+2]=at(0)}return y}
/** The boxes around parts whose accessor doesn't say how large they are, although it has to. Not for those with targets, which can go further than this. take: reads geometry */
export function measure(p,f,take){for(let i=0;i<p[5];i++){const b=p[42]+i*8,d=p[4]+i*32,at=p[d+4],format=p[d+5],stride=(format&255)*4,kind=format>>12&15,scaled=format>>16&1;if(p[b+7]||at===NONE||!stride||p[d+22])continue;
  // a list of indices may lie behind what take() reads. Then all places up to the end of the geometry count, or as many as are drawn
  const wide=p[d+24]===1?2:4,behind=p[d+24]&&p[d+25]*wide>=p[31];let corners=p[d+26];if(p[d+24]){corners=0;if(!behind){const x=take(p[d+25]*wide,p[d+26]*wide),y=wide===2?new Uint16Array(x.buffer):new Uint32Array(x.buffer);for(const q of y)if(q>=corners&&q<2**28)corners=q+1}else corners=wide===2?256:p[d+26]}
  corners=Math.min(corners,Math.floor((p[31]-at*4)/stride));if(!(corners>0))continue;const v=reader(take(at*4,corners*stride)),low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  const get=[k=>scaled?Math.max(v.getInt8(k)/127,-1):v.getInt8(k),k=>v.getUint8(k)/(scaled?255:1),k=>scaled?Math.max(v.getInt16(k,true)/32767,-1):v.getInt16(k,true),k=>v.getUint16(k,true)/(scaled?65535:1),k=>v.getUint32(k,true),k=>v.getUint32(k,true),k=>v.getFloat32(k,true)][kind],one=kind<2?1:kind<4?2:4;
  for(let c=0;c<corners;c++)for(let k=0;k<3;k++){const x=get(c*stride+k*one);if(Number.isFinite(x)){if(x<low[k])low[k]=x;if(x>high[k])high[k]=x}}if(!low.every((x,k)=>x<=high[k]))continue;
  f.set(low,b);f.set(high,b+4);p[b+7]=1;if(p[d+31]){const c=p[37]+(p[d+31]-1)*18;for(let k=0;k<3;k++){f[c+12+k]=Math.min(f[c+12+k],low[k]);f[c+15+k]=Math.max(f[c+15+k],high[k])}continue}
  const a=p[2]+p[d]*16;for(let r=0;r<3;r++){let c=f[a+12+r],e=0;for(let k=0;k<3;k++){c+=f[a+k*4+r]*(low[k]+high[k])/2;e+=Math.abs(f[a+k*4+r])*(high[k]-low[k])/2}f[24+r]=Math.min(f[24+r],c-e);f[27+r]=Math.max(f[27+r],c+e);f[d+28+r]=c}}}
/** What a plan needs from its buffers. whole: their bytes, or errors. fill(put) gives all of the geometry to put(first byte, bytes). take(from, n): some of it. within(buffer, from, n) */
export function filler(p,whole){const [rangesAt,ranges,widenAt,widened]=p.subarray(12,16),patchesAt=p[39],patches=p[40];
 const within=(b,at,n)=>{const w=whole[b];/* a missing file only matters if something in it is needed */if(w instanceof Error)throw w;if(!w||at+n>w.length)throw Error("the file ends too early");return w.subarray(at,at+n)};
 const copy=put=>{for(let i=0;i<ranges;i++){const [b,at,n,to]=p.subarray(rangesAt+i*4,rangesAt+i*4+4);if(b===VIRTUAL)patch(p.subarray(patchesAt,patchesAt+patches*13),to-at,within,put);else put(to,within(b,at,n))}};
 return{within,fill(put){copy(put);for(let i=0;i<widened;i++){const [b,at,n,to,one,mode]=p.subarray(widenAt+i*6,widenAt+i*6+6),y=unroll(b===NONE?null:within(b,at,n*one),n,one,mode);if(y.length)put(p[31]+to,new Uint8Array(y.buffer))}},
  take(from,n){const r=new Uint8Array(n);copy((to,x)=>{const a=Math.max(to,from),z=Math.min(to+x.length,from+n);if(a<z)r.set(x.subarray(a-to,z-to),a-from)});return r}}}
/** Asks for the code before anybody needs it */
start.early=()=>{compiled().catch(()=>{module=undefined})};
