// Virtual textures: one compressed atlas of pages for any number of textures. A JPEG stays as it is; its pages are decoded on request
// through entry points into the file. PNG and WebP have none, so their fine pages are kept compressed on the CPU.
import {imageSize} from "./size.js";
import {encoder,half,RGB} from "./encoder.js";
import {seeds} from "./seeds.js";
export const PAGE=128,BORDER=4,SLOT=PAGE+2*BORDER;
let serial=0;
const PER_ROW=30,SIDE=PER_ROW*SLOT;
// one workgroup layer per page: li = first block and row stride of the level in t, page x, y, level size, first block and row stride in o
export const PAGES=(fmt,f16,n,fine)=>half(f16)+`
@group(0) @binding(1) var<storage,read> t:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(3) var<storage,read> tb:array<u32>;
@group(0) @binding(4) var<storage,read> li:array<array<u32,8>>;
var<private> pc:array<vec${n}<H>,16>;
${RGB}${encoder(fmt,n,"pc[k]",fine)}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(any(g.xy>=vec2u(${SLOT/4}u))){return;}let j=li[g.z];let s=vec2u(j[4],j[5]);${n===4?"var mn=1.;":""}
 // beyond its edges the image repeats
 let p0=vec2u(j[2],j[3])*${PAGE}u+g.xy*4u+s*${BORDER}u-${BORDER}u;
 for(var k=0u;k<16u;k++){let q=(p0+vec2u(k&3u,k>>2u))%s;let c=${n===3?"rgb10":"unpack4x8unorm"}(t[(j[0]+(q.y>>2u)*j[1]+(q.x>>2u))*4u+(q.y&3u)][q.x&3u]);${n===4?"mn=min(mn,c.a);":""}pc[k]=V(c*16.);}
 ${n===4?"opaque=mn>.998;":""}o[j[6]+g.y*j[7]+g.x]=encode(0u);}`;
const SCALE=8; // the feedback pass is this much smaller than the frame
/** WGSL. vt(texture id, uv, gradients) -> colour. vtWant(the same), for the feedback pass: which page the pixel needs. `group`: index of the bind group. */
export const vtShader=(group,trilinear=true)=>`
struct VtInfo{size:vec2u,last:u32,srgb:u32,level:array<u32,12>};
@group(${group}) @binding(0) var<storage,read> vtInfo:array<VtInfo>;
@group(${group}) @binding(1) var<storage,read> vtTable:array<u32>;
@group(${group}) @binding(2) var vtAtlas:texture_2d_array<f32>;
@group(${group}) @binding(3) var vtAtlasSrgb:texture_2d_array<f32>;
@group(${group}) @binding(4) var vtSampler:sampler;
fn vtEntry(id:u32,l:u32,uv:vec2f)->u32{let s=max(vtInfo[id].size>>vec2u(l),vec2u(1u));let p=min(vec2u(uv*vec2f(s)),s-1u)/${PAGE}u;return vtInfo[id].level[l]+p.y*((s.x+${PAGE-1}u)/${PAGE}u)+p.x;}
fn vtAt(id:u32,l0:u32,uv:vec2f)->vec4f{var l=l0;var e=vtTable[vtEntry(id,l,uv)];while(e==0u&&l<vtInfo[id].last){l++;e=vtTable[vtEntry(id,l,uv)];}if(e==0u){return vec4f(.5,.5,.5,1.);}
 let slot=e-1u;let s=vec2f(max(vtInfo[id].size>>vec2u(l),vec2u(1u)));let x=uv*s;let q=min(floor(x/${PAGE}.),floor((s-1.)/${PAGE}.));let c=(vec2f(f32(slot%${PER_ROW}u),f32((slot/${PER_ROW}u)%${PER_ROW}u))*${SLOT}.+${BORDER}.+x-q*${PAGE}.)/${SIDE}.;let z=slot/${PER_ROW*PER_ROW}u;
 if(vtInfo[id].srgb!=0u){return textureSampleLevel(vtAtlasSrgb,vtSampler,c,z,0.);}return textureSampleLevel(vtAtlas,vtSampler,c,z,0.);}
fn vtLod(id:u32,dx:vec2f,dy:vec2f)->f32{let s=vec2f(vtInfo[id].size);let a=dx*s;let b=dy*s;return clamp(.5*log2(max(max(dot(a,a),dot(b,b)),1e-8)),0.,f32(vtInfo[id].last));}
fn vtWant(id:u32,uv:vec2f,dx:vec2f,dy:vec2f)->u32{return vtEntry(id,u32(vtLod(id,dx/${SCALE}.,dy/${SCALE}.)),fract(uv))+1u;}
fn vt(id:u32,uv0:vec2f,dx:vec2f,dy:vec2f)->vec4f{let uv=fract(uv0);let lod=vtLod(id,dx,dy);let l=u32(lod);
 ${trilinear?"let c=vtAt(id,l,uv);if(l>=vtInfo[id].last){return c;}return mix(c,vtAt(id,l+1u,uv),fract(lod));":"return vtAt(id,l,uv);"}}
`;
/** Usage: add() all images, draw with vtShader(), and per frame also in feedbackPass(). loader: from createTextureLoader(). layers: atlas layers of 16 MB, 900 pages each. */
export function createVirtualTextures(loader,{layers=3,maxTextures=1024,maxPages=65536,perFrame=64}={}){
 if(loader.block!=="4x4")throw Error("virtual textures need 4x4 blocks");
 const {dev,pool,ready,pixels,start,parse,sniff}=loader.internals,base=loader.format==="bc7"?"bc7-rgba-unorm":"astc-4x4-unorm",Q=dev.queue;
 const atlas=dev.createTexture({size:[SIDE,SIDE,layers],format:base,usage:4|2,viewFormats:[base+"-srgb"]}),info=dev.createBuffer({size:maxTextures*64,usage:128|8}),table=dev.createBuffer({size:maxPages*4,usage:128|8});
 const smp=dev.createSampler({magFilter:"linear",minFilter:"linear"}),slots=layers*PER_ROW*PER_ROW,entry=new Int32Array(slots).fill(-1),pinned=new Uint8Array(slots),used=new Uint32Array(slots),free=Array.from({length:slots},(_,i)=>slots-1-i);
 const textures=[],owner=new Int32Array(maxPages),slotOf=new Int32Array(maxPages).fill(-1),pending=new Set();const key=(serial++)*65536;let pages=0,loading=0,frame=16,kept=0,produced=0,dropped=0;
 const buffer=(binding,type,visibility=2)=>({binding,visibility,buffer:{type}}),tex=binding=>({binding,visibility:2,texture:{viewDimension:"2d-array"}});
 const layout=dev.createBindGroupLayout({entries:[buffer(0,"read-only-storage"),buffer(1,"read-only-storage"),tex(2),tex(3),{binding:4,visibility:2,sampler:{}}]});
 const group=dev.createBindGroup({layout,entries:[info,table,null,null,null].map((b,binding)=>({binding,resource:b?{buffer:b}:binding===4?smp:atlas.createView({dimension:"2d-array",format:binding===2?base:base+"-srgb"})}))});
 const origin=s=>[s%PER_ROW*SLOT,(s/PER_ROW|0)%PER_ROW*SLOT,s/(PER_ROW*PER_ROW)|0],dim=(v,l)=>Math.max(1,v>>l),index=(T,l,x,y)=>T.level[l]+y*Math.ceil(dim(T.w,l)/PAGE)+x;
 function slot(pin){if(!free.length){let b=-1;for(let i=0;i<slots;i++)if(!pinned[i]&&entry[i]>=0&&used[i]+2<frame&&(b<0||used[i]<used[b]))b=i;if(b<0)return-1;const n=entry[b];slotOf[n]=-1;Q.writeBuffer(table,n*4,new Uint32Array(1));entry[b]=-1;free.push(b)}const s=free.pop();pinned[s]=+pin;return s}
 const assign=(n,s)=>{entry[s]=n;slotOf[n]=s;used[s]=frame;Q.writeBuffer(table,n*4,new Uint32Array([s+1]))};
 // blocks at `at` in buffer o -> a slot. The table is written right away: queue operations keep their order with the submit that follows
 const place=(e,o,at,stride,n,pin)=>{const s=slot(pin);if(s<0){dropped++;return}e.copyBufferToTexture({buffer:o,offset:at*16,bytesPerRow:stride*16},{texture:atlas,origin:origin(s)},[SLOT,SLOT]);assign(n,s);produced++};
 /** Registers an image; it can be drawn right away (grey until its first pages arrive). It is decoded when the shader first asks for it, or by
  *  load(). Keep bytes unchanged until then. Returns the texture's id. */
 function add(bytes,{srgb=false,mimeType}={}){const mime=sniff(bytes)??mimeType,[w,h]=imageSize(bytes,mime),id=textures.length,T={id,srgb,w,h,mime,bytes,level:[],store:null,j:null,ready:null,last:Math.max(w,h)<16?0:Math.max(2,Math.ceil(Math.log2(Math.max(w,h)/PAGE)))};
  let n=pages;for(let l=0;l<=T.last;l++){T.level.push(n);n+=Math.ceil(dim(w,l)/PAGE)*Math.ceil(dim(h,l)/PAGE)}if(n>maxPages||id>=maxTextures)throw Error("too many textures or pages");owner.fill(id,pages,n);pages=n;T.fine=Math.min(2,T.last);textures.push(T);
  Q.writeBuffer(info,id*64,new Uint32Array([w,h,T.last,+srgb,...T.level]));return id}
 /** Decodes a texture: its coarse levels (a quarter of its size and less) go to the atlas and stay there. Higher priority first. */
 const load=(id,priority=0)=>textures[id].ready??=decode(textures[id],priority);
 async function decode(T,priority){const {id,srgb,mime,bytes}=T,tail=jpeg=>({first:jpeg?2:0,last:T.last,keep:jpeg?0:T.fine,place:(e,o,at,stride,l,x,y)=>place(e,o,at,stride,index(T,l,x,y),true),store:(l,x,y,b)=>{T.store??=new Map();T.store.set(index(T,l,x,y),b);kept+=b.length}});
  let j=null;if(mime==="image/jpeg"){try{j=parse(bytes)}catch{}if(j&&(j.W%(8*j.hx)||j.H%(8*j.vy)||Math.max(j.W,j.H)<16))j=null}
  if(j){await pool.start();const wide=j.mw*j.hx*2,high=j.mh*j.vy*2,z=bytes.slice();let r=null;const w=T.worker=await pool.lease(priority*1e12+bytes.length*(j.why?6:3));
   try{r=await pool.call(w,{op:"open",file:key+id,z,row:j.mw*j.NB,wide,high,index:Math.ceil(j.mw*j.hx/16)*j.mh*j.vy*3*(j.why==="progressive"?64:3)},[z.buffer])}catch{}finally{pool.give(w)}
   if(r){kept+=r.kept;T.j={...j,d:null};T.bytes=null;return new Promise((ok,no)=>pixels({ok,no,srgb,mips:true,alpha:false,tail:tail(true)},{parts:[[0,r.o]]},j.W/4,j.H/4,wide*4,"virtual").catch(no))}}
  await new Promise((ok,no)=>start({ok,no,srgb,mips:true,priority,tail:tail(false)},bytes,mime).catch(no));T.bytes=null}
 // pages of one level of one JPEG. A page is decoded with enough around it for whole MCUs: 160 pixels for level 0, 288 for level 1
 async function fetchPages(T,l,L){const j=T.j,side=l?288:160,pw=side/(8*j.hx),ph=side/(8*j.vy),px=PAGE<<l,list=new Uint32Array(L.length*2);L.forEach(([x,y],i)=>{list[i*2]=(x*px/(8*j.hx)-16/(8*j.hx)+j.mw)%j.mw;list[i*2+1]=(y*px/(8*j.vy)-16/(8*j.vy)+j.mh)%j.mh});
  const r=await pool.call(T.worker,{op:"pages",file:key+T.id,pages:list,pw,ph,NB:j.NB});await Promise.all(r.map((c,i)=>new Promise((ok,no)=>{const n=index(T,l,...L[i]);ready({ok,no,srgb:T.srgb,mips:!!l,kind:"jpeg",j:{...j,W:side,H:side,mw:pw,mh:ph,blocks:pw*ph*j.NB,en:c.en,bs:c.bs},
   page:(e,o,at,p)=>{const v=p.lv[l],skip=l?1:3;place(e,o,at+v.base+skip*v.stride+skip,v.stride,n,false)}},"virtual").catch(no)})))}
 const maps=[];let fb,fd,fw,fh;
 /** Begins the feedback pass for a frame of w x h pixels: draw the scene in it with a shader that returns vtWant(). Target r32uint, depth depth24plus,
  *  cleared to 1. Then end it, call feedback(e), submit, and call what feedback() returned. */
 function feedbackPass(e,w,h){const a=Math.ceil(w/SCALE),b=Math.ceil(h/SCALE);frame++;if(fw!==a||fh!==b){fb?.destroy();fd?.destroy();maps.splice(0).forEach(x=>x.destroy());fw=a;fh=b;fb=dev.createTexture({size:[a+1,b+1],format:"r32uint",usage:16|1});fd=dev.createTexture({size:[a+1,b+1],format:"depth24plus",usage:16})}
  const p=e.beginRenderPass({colorAttachments:[{view:fb.createView(),loadOp:"clear",storeOp:"store",clearValue:[0,0,0,0]}],depthStencilAttachment:{view:fd.createView(),depthLoadOp:"clear",depthStoreOp:"discard",depthClearValue:1}});
  // another part of every 8x8 pixels each frame
  const k=frame*0.7548777%1,q=frame*0.5698403%1;p.setViewport(k,q,a,b,0,1);return p}
 function feedback(e){const row=(fw+1)*4+255&~255,n=row*(fh+1),m=maps.pop()??dev.createBuffer({size:n,usage:9});e.copyTextureToBuffer({texture:fb},{buffer:m,bytesPerRow:row},[fw+1,fh+1]);
  return async()=>{await m.mapAsync(1);const w=new Uint32Array(m.getMappedRange()),want=new Map();let last=0;for(let i=0;i<w.length;i++){const v=w[i];if(v===last||!v)continue;last=v;const s=slotOf[v-1];if(s>=0)used[s]=frame;else if(!pending.has(v-1))want.set(v-1,(want.get(v-1)??0)+1)}m.unmap();if(m.size===(fw*4+4+255&~255)*(fh+1))maps.push(m);else m.destroy();return request([...want.keys()])}}
 const find=(n)=>{const T=textures[owner[n]];let l=T.last;while(l&&n<T.level[l])l--;const k=n-T.level[l],c=Math.ceil(dim(T.w,l)/PAGE);return{T,l,x:k%c,y:k/c|0}};
 // coarse pages first: each covers four finer ones
 function request(want){const by=new Map(),jobs=[],L=[];
  for(const n of want){const x={n,...find(n)};if(x.T.done){if(x.T.j||x.T.store?.has(n))L.push(x)}else if(!x.T.ready){loading++;jobs.push(load(x.T.id,1).then(()=>{x.T.done=true},e=>{x.T.done=true;x.T.error=e}).finally(()=>loading--))}}
  L.sort((a,b)=>b.l-a.l).length=Math.min(L.length,Math.max(0,perFrame-pending.size));
  for(const x of L){if(x.T.j){pending.add(x.n);const k=x.T.id*16+x.l;by.has(k)?by.get(k).push(x):by.set(k,[x])}else{const b=x.T.store?.get(x.n),s=b?slot(false):-1;if(s>=0){Q.writeTexture({texture:atlas,origin:origin(s)},b,{bytesPerRow:SLOT*4},[SLOT,SLOT]);assign(x.n,s);produced++}}}
  for(const g of by.values())jobs.push(fetchPages(g[0].T,g[0].l,g.map(x=>[x.x,x.y])).finally(()=>g.forEach(x=>pending.delete(x.n))));return{missing:L.length+loading,done:Promise.all(jobs)}}
 /** compile everything ahead of the first texture, after the loader's own warmup(): runs tiny images through a small atlas of its own */
 async function warmup(){const V=createVirtualTextures(loader,{layers:1,maxTextures:32,maxPages:256}),T=seeds.flatMap(b=>[true,false].map(srgb=>V.add(b,{srgb})));await Promise.all(T.map(t=>V.load(t)));await Promise.all(T.flatMap(t=>[V.fetch(t,0),V.fetch(t,1)]));await dev.queue.onSubmittedWorkDone();V.destroy()}
 return{add,load:(id,p)=>load(id,p).then(()=>{textures[id].done=true}),warmup,layout,group,feedback,
  /** page 0, 0 of a level, for tests and warmup() */
  fetch:(id,l)=>textures[id].j?fetchPages(textures[id],l,[[0,0]]):null,
  feedbackPass,
  stats:()=>({textures:textures.length,pages,resident:slots-free.length,pinned:pinned.reduce((a,b)=>a+b,0),pending:pending.size,decoded:textures.filter(t=>t.done).length,produced,dropped,atlasMB:Math.round(SIDE*SIDE*layers/1e6),cpuMB:Math.round(kept/1e6)}),
  destroy(){for(const T of textures)if(T.j)T.worker.postMessage({op:"close",file:key+T.id});for(const x of [atlas,info,table,fb,fd,...maps])x?.destroy()}}}
