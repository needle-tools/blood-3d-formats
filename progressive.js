// NEEDLE_progressive: a file with small textures and few triangles, which names files with better ones. They replace what is shown while it's shown. Level 0 is the best one, and the last
// is what the file itself has. Which one something needs depends on its size on screen, with the numbers of the reference: https://github.com/needle-tools/gltf-progressive
import {open as openWorker} from "./textures/pool.js";
import {named,ours} from "./extensions.js";
import {NONE,parts} from "./plan.js";
const NAME="NEEDLE_progressive",phone=globalThis.navigator?.maxTouchPoints>0&&!globalThis.matchMedia?.("(pointer: fine)").matches,MOST=phone?4:8,ROOM=(phone?160:1024)*2**20,OFTEN=120,FLAGS=1|2|4|32|128;
// ---- which level
/** The size of a box on screen, where 1 is the height of the picture: 0 if it can't be seen, Infinity if the camera is in it or right in front of it. b: middle and half of its size, from o on. m: from the world to the screen */
export function coverage(b,o,m,aspect){const x=[Infinity,-Infinity],y=[Infinity,-Infinity];let near=0,far=0;if(!(b[o+3]>=0))return 0;
 for(let k=0;k<8;k++){const p=b[o]+(k&1?1:-1)*b[o+3],q=b[o+1]+(k&2?1:-1)*b[o+4],r=b[o+2]+(k&4?1:-1)*b[o+5],w=m[3]*p+m[7]*q+m[11]*r+m[15],z=m[2]*p+m[6]*q+m[10]*r+m[14];if(z<0||w<=0){near++;continue}if(z>w)far++;
  const u=(m[0]*p+m[4]*q+m[8]*r+m[12])/w,v=(m[1]*p+m[5]*q+m[9]*r+m[13])/w;x[0]=Math.min(x[0],u);x[1]=Math.max(x[1],u);y[0]=Math.min(y[0],v);y[1]=Math.max(y[1],v)}
 if(near===8||far===8)return 0;if(near){for(const s of [0,1])for(const d of [1,-1]){let out=true;for(let k=0;k<8&&out;k++){const c=[0,1,2].map(a=>b[o+a]+(k>>a&1?1:-1)*b[o+3+a]),w=m[3]*c[0]+m[7]*c[1]+m[11]*c[2]+m[15];if(d*(m[s]*c[0]+m[4+s]*c[1]+m[8+s]*c[2]+m[12+s])<=w)out=false}if(out)return 0}return Infinity}
 if(x[1]<-1||x[0]>1||y[1]<-1||y[0]>1)return 0;return Math.max((x[1]-x[0])/2*aspect,(y[1]-y[0])/2)}
/** density: triangles by surface for each level, of one part of a mesh. The first one that isn't too fine, or the last */
export function meshLevel(density,size){for(let i=0;i<density.length;i++)if(!(density[i]/size>=200000))return i;return density.length}
/** sizes: of the textures, best first. The smallest one with four times the pixels that it covers, as textures often repeat */
export function textureLevel(sizes,size,height){for(let i=sizes.length-1;i>=0;i--)if(sizes[i]>size*height*4)return i;return 0}

// ---- loading, for all models together
let running=0,used=0;const sets=new Set();
const join=(path,uri)=>/^[a-z][a-z0-9+.-]*:|^\//i.test(uri)?uri:path.replace(/[?#].*/,"").replace(/[^/]*$/,"")+uri;
let worker,busy=0,rest;const calls=new Map();let id=0;
/** The work for a mesh, away from the page. Extensions of the program aren't there, so files with those are read here */
async function apart(o,json){const here=async()=>(await import("./progressive-level.js")).level(o);if(worker===null||!globalThis.Worker||named(json).some(([,x])=>x.open&&!ours.includes(x)))return here();
 if(!worker)try{const w=worker=openWorker(new URL("./progressive-worker.js",import.meta.url),()=>new Worker(new URL("./progressive-worker.js",import.meta.url),{type:"module"}));
  w.onmessage=({data:{id,r,error}})=>{const c=calls.get(id);if(!c)return;calls.delete(id);error===undefined?c[0](r):c[1](Error(error))};
  // a page can forbid workers, or a bundler can leave the file behind
  w.onerror=x=>{x.preventDefault?.();w.terminate();if(worker===w)worker=null;for(const c of calls.values())c[2]();calls.clear()}}catch{worker=null;return here()}
 busy++;clearTimeout(rest);const k=id++;try{return await new Promise((ok,no)=>{calls.set(k,[ok,no,()=>ok(here())]);worker.postMessage({...o,id:k})})}finally{if(!--busy)rest=setTimeout(()=>{if(!busy){worker?.terminate();worker=worker&&undefined}},5000)}}

/** The second step of the extension, see extensions.js */
export async function watch(model,file){
 const {detail}=model.inner,{json}=file,{plan:p,copies}=detail,at=p[54];if(!at)return;await model.complete;if(detail.dead)return;
 const said=v=>{const e=v?.extensions?.[NAME];return e&&Array.isArray(e.lods)?e.lods.map((l,i)=>({...l,i})).filter(l=>typeof l?.path==="string"):[]},items=[],of=new Map(),N=p[5],texts=p.subarray(at+N*2);
 const item=(key,o)=>{if(!of.has(key)){if(!o.lods.length)return null;const x={...o,now:o.lods.length,want:o.lods.length,size:0,bad:new Set(),job:null,held:null,bytes:0};items.push(x);of.set(key,x)}return of.get(key)};
 // everything that draw i shows
 const parts_=Array.from({length:N},(_,i)=>{const d=p[4]+i*32,m=p[6]+p[d+1]*256,own=p[m+244],/* how often a texture goes over the object */across=own?Math.max(1,new Float32Array(p.buffer,p.byteOffset,p.length)[m+247]):4,[mesh,part]=p.subarray(at+i*2),v=json.meshes?.[mesh],a=item("m"+mesh,{mesh,guid:v?.extensions?.[NAME]?.guid,lods:said(v)}),r=[];if(a){(a.draws??=[]).push(i);r.push([a,a.lods.map(l=>l.densities?.[part]??l.density??0)])}
  for(let s=0;s<20;s++)if(p[m+13]>>s&1||own&&p[m+224+s]!==NONE){const image=p[p[8]+p[m+224+s]*2];/* packed numbers stay as they are */if(p[p[10]+image*6+3]&8)continue;const t=json.textures?.[texts[image]],b=item("t"+image,{image,guid:t?.extensions?.[NAME]?.guid,lods:said(t)});if(b&&!r.some(x=>x[0]===b))r.push([b,b.lods.map(l=>Math.max(l.height??0,l.width??0)*4/across||Infinity)])}return r});
 if(!items.length)return;const less=globalThis.navigator?.connection?.saveData,largest=detail.dev.limits.maxTextureDimension2D;
 for(const x of items)if(x.image!==undefined)for(const l of x.lods)if(Math.max(l.width,l.height)>(phone?Math.min(4096,largest):largest)||less&&Math.max(l.width,l.height)>=2048)x.bad.add(l);
 const views=new Map();let timer=0,last=0;const set={items,look,detail};
 function look(){if(detail.dead)return;timer=0;last=performance.now();for(const x of items){x.want=x.lods.length;x.size=0}
  for(const [m,v] of views){if(!copies.has(m)||last-v.time>1000&&views.size>1){views.delete(m);continue}const b=m.boxes(true),seen=new Set([...m.solid,...m.blended].filter(x=>!x.hidden).map(x=>x.i));
   for(let i=0;i<N;i++){if(!parts_[i].length||!seen.has(i))continue;const c=coverage(b,i*6,v.clip,v.w/v.h);if(!c)continue;for(const [x,n] of parts_[i]){x.size=Math.max(x.size,c);x.want=Math.min(x.want,x.mesh!==undefined?meshLevel(n,c):textureLevel(n,c,v.h))}}}
  // what can't be had is replaced by the next one with less
  for(const x of items){while(x.want<x.lods.length&&x.bad.has(x.lods[x.want]))x.want++;if(x.job&&(x.want>=x.now||!x.size)&&!x.job.down)x.job.stop.abort()}
  next()}
 detail.watch=(m,clip,w,h)=>{views.set(m,{clip:clip.slice(),w,h,time:performance.now()});if(!timer)timer=setTimeout(look,Math.max(0,OFTEN-(performance.now()-last)))};
 detail.end=()=>{sets.delete(set);clearTimeout(timer);for(const x of items){x.job?.stop.abort();used-=x.bytes;x.bytes=0}};
 Object.assign(set,{replace,forget,want:()=>{detail.loading=items.filter(x=>x.job||x.want<x.now&&!x.full).length}});sets.add(set);

 /** gets level n of x and shows it */
 async function replace(x,n,down){const l=x.lods[n],stop=new AbortController(),{signal}=stop;x.job={stop,down};running++;let done=false;
  try{const get=uri=>file.get(uri,{signal,version:uri===l.path?l.hash:undefined}),bytes=await get(l.path);signal.throwIfAborted();const inside=bytes.length>12&&(new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true)===0x46546c67||bytes[0]===123||bytes[0]===0xef);let held,size;
   if(x.image!==undefined){let b=bytes;if(inside){const f=parts(bytes),doc=JSON.parse(new TextDecoder().decode(f.json)),t=doc.textures?.find(t=>t.extensions?.[NAME]?.guid===x.guid);if(!t)throw Error("the file has no texture "+x.guid);
      const q=doc.images?.[Object.values(t.extensions).find(e=>Number.isInteger(e?.source))?.source??t.source],v=doc.bufferViews?.[q?.bufferView],from=v&&doc.buffers?.[v.buffer]?.uri,all=v?from?await get(join(l.path,from)):f.bin:await get(join(l.path,q.uri));b=v?all.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength):all}
     held=await detail.image(x.image,b);if(signal.aborted||detail.dead){detail.drop(held);return}size=held.width*held.height*(/^(bc|astc|etc)/.test(held.format)?1:4)*4/3;detail.paint(x.image,held)}
   else{if(!inside)throw Error("not a glTF file");const f=parts(bytes),files={};if(f.json.length===bytes.length||!f.bin)for(const b of JSON.parse(new TextDecoder().decode(f.json)).buffers??[])if(b.uri)files[b.uri]=await get(join(l.path,b.uri)).catch(()=>null);
     const first=new Map(x.draws.map(i=>[p[at+i*2+1],p[p[4]+i*32+1]])),materials=Array.from({length:Math.max(...first.keys())+1},(_,i)=>json.materials?.[first.get(i)]??null);
     const r=await apart({bytes,files,guid:x.guid,materials,more:{textures:json.textures,samplers:json.samplers,images:json.images?.map(()=>({uri:"none"}))},folder:file.folder&&String(file.folder)},f.json);signal.throwIfAborted();if(detail.dead)return;
     const e=edits(x,r.p);x.first??=e.map(([at,w])=>[at,p.slice(at,at+w.length)]);held=await detail.shape(x.draws,e,r.data);if(!held)return;size=r.data.length}
   const old=x.held;x.held=held;x.now=n;used+=size-x.bytes;x.bytes=size;if(old)detail.drop(old);done=true}
  catch(e){if(!signal.aborted&&!detail.dead){x.bad.add(l);const s=`${l.path}: ${e.message??e}`;if(!model.notes.includes(s))model.notes.push(s)}}
  finally{running--;x.job=null;if(!detail.dead){if(!timer)timer=setTimeout(look)}else next();if(done)for(const m of copies)m.onchange?.(m)}}
 /** What changes in the plan. q: that of the level. Words as in plan.blood */
 function edits(x,q){const r=[],words=(to,from,n)=>r.push([to,q.slice(from,from+n)]);
  for(const i of x.draws){const d=p[4]+i*32,skin=!!(p[d+2]&8),part=p[at+i*2+1],rows=Array.from({length:q[5]},(_,k)=>k).filter(k=>q[q[54]+k*2+1]===part&&!!(q[q[4]+k*32+2]&8)===skin),k=rows[0];if(k===undefined)throw Error("the mesh has other parts");
   const e=q[4]+k*32,o=p[p[42]+i*8+3],node=json.nodes?.[o],w=node?.weights??json.meshes[x.mesh].weights??[],n=p[d+22],have=q[e+22];
   if((p[d+2]^q[e+2])&64||n&&!have||(p[d+27]>3)!==(q[e+27]>3))throw Error("the mesh is of another kind");
   r.push([d+2,Uint32Array.of(p[d+2]&~FLAGS|q[e+2]&FLAGS)]);words(d+4,e+4,16);words(d+24,e+24,4);if(p[d+2]&64)words(p[16]+p[d+3]-4,q[16]+q[e+3]-4,4);
   // targets that nothing can turn on have no row
   if(n){const on=n===have?w.map((_,j)=>j):w.flatMap((v,j)=>v?[j]:[]);if(n!==have&&on.length!==n)throw Error("the mesh has other targets");for(let j=0;j<n;j++){const to=p[18]+(p[d+21]+j)*8,s=q[18]+(q[e+21]+(n===have?j:on[j]))*8;words(to,s,6);
     if(!p[to+7]!==!q[s+7])throw Error("the mesh has other targets");if(p[to+7])words(to+p[to+7]*8,s+q[s+7]*8,6)}}
   words(p[42]+i*8,q[42]+k*8,3);words(p[42]+i*8+4,q[42]+k*8+4,4)}return r}
 /** back to what the file has, which is always there */
 async function forget(x){const {held}=x;x.held=null;x.now=x.lods.length;used-=x.bytes;x.bytes=0;if(x.image!==undefined)detail.paint(x.image,null);else{x.job={stop:new AbortController(),down:true};try{await detail.shape(x.draws,x.first,null)}finally{x.job=null}}detail.drop(held)}
}
/** Starts what is the largest on screen. Nothing goes back to less, except if there is no room */
function next(){const all=[...sets].flatMap(s=>s.items.map(x=>({s,x}))),cost=(x,l)=>x.image!==undefined?(l.width??1024)*(l.height??1024)*4/3:(l.vertexCount??0)*32+(l.indexCount??0)*4;
 for(const {x} of all)x.full=false;
 for(const {s,x} of all.filter(({x})=>x.want<x.now&&!x.job).sort((a,b)=>b.x.size-a.x.size)){if(running>=MOST)break;const l=x.lods[x.want];
  if(used+cost(x,l)>ROOM){for(const y of all.filter(y=>y.x.held&&!y.x.job&&!y.x.size)){if(used+cost(x,l)<=ROOM)break;y.s.forget(y.x)}
   for(const y of all.filter(y=>y.x.held&&!y.x.job&&y.x.want>y.x.now&&y.x.want<y.x.lods.length))if(used+cost(x,l)>ROOM&&running<MOST)y.s.replace(y.x,y.x.want,true);if(used+cost(x,l)>ROOM){x.full=true;continue}}
  s.replace(x,x.want)}
 for(const s of sets)s.want()}
