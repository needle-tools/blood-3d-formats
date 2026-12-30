// glTF image bytes -> compressed, mipmapped GPUTexture. See README.md.
import {complete as tellsAll,imageSize,layoutOf,unturned} from "./size.js";
import {encoder,encoderTables,half,HEAD,later,second,emptyList,listSize,LEVEL,FOUR,MEAN} from "./encoder.js";
import {parseJpeg,jpegDecoder,EN,RETRY,wasmAllowed} from "./jpeg.js";
import {seeds} from "./seeds.js";
import {parsePng,pngDecoder} from "./png.js";
import {createPool} from "./pool.js";
import {createInflater} from "./inflate.js";
import {webpDecoder,parseWebp,arena} from "./webp.js";
import {isKtx2,parseKtx2,ktx2Target,readKtx2,environmentLayout,readEnvironment} from "./ktx2.js";
import {ASTC8} from "./astc8.js";
import {redEncoder} from "./red.js";
import {PAGES,PAGE,SLOT} from "./virtual.js";
import {createCompiler} from "./compiler.js";
import {firstEncoder} from "./first.js";
const TEX={sampled:4,render:16,dst:2,src:1},BUF={storage:128,dst:8,src:4,uniform:64,indirect:256};
// a level from the one before it
const MIP=LEVEL+`
@group(0) @binding(0) var<uniform> l:array<L,2>;
@group(0) @binding(1) var<storage,read_write> t:array<vec4u>;
${FOUR}
${MEAN}@compute @workgroup_size(4,16) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x*4u>=l[1].w||g.y>=l[1].h){return;}let base=g.z*l[0].size+l[0].at;let row=l[0].row;let w=l[0].w;let h=l[0].h;let srgb=l[1].srgb;
 let a=four(base,row,w,h,g.x*2u,g.y*2u);let b=four(base,row,w,h,g.x*2u+1u,g.y*2u);let c=four(base,row,w,h,g.x*2u,g.y*2u+1u);let d=four(base,row,w,h,g.x*2u+1u,g.y*2u+1u);
 t[(g.z*l[1].size+l[1].at+(g.y>>2u)*l[1].row+g.x)*4u+(g.y&3u)]=means(vec4u(a.xy,c.xy),vec4u(a.zw,c.zw),vec4u(b.xy,d.xy),vec4u(b.zw,d.zw),srgb);}`;
// Encoders get all levels in one dispatch, because the GPU runs dry between two: the workgroups are counted through, level after level. sets l and g
const WALK=`@compute @workgroup_size(8,8) fn main(@builtin(workgroup_id) wg:vec3u,@builtin(local_invocation_id) li:vec3u){var j=wg.y*1024u+wg.x;var v=0u;var across=0u;
 loop{across=(ls[v].bw+7u)>>3u;let n=across*((ls[v].bh+7u)>>3u);if(j<n){break;}if(ls[v].last==1u||v==15u){return;}j-=n;v++;}
 let l=ls[v];let g=vec3u((j%across)*8u+li.x,(j/across)*8u+li.y,wg.z);if(g.x>=l.bw||g.y>=l.bh){return;}`;
const ENC=(fmt,f16,n,fine,two)=>half(f16)+LEVEL+`
@group(0) @binding(0) var<uniform> ls:array<L,16>;
@group(0) @binding(1) var<storage,read> t:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(3) var<storage,read> tb:array<u32>;
// the pixels wait as they came: unpacked, they would take registers that phones don't have
var<private> pc:array<u32,16>;fn px_(k:u32)->vec${n}<H>{return vec${n}<H>(${n===3?"rgb10":"unpack4x8unorm"}(pc[k])*16.);}
${FOUR}${encoder(fmt,n,"px_(k)",two?"split":fine)}${two?later(4):""}
${WALK}${n===4?"var mn=1.;":""}
 ${[0,1,2,3].map(r=>`{let v=four(g.z*l.size+l.at,l.row,l.w,l.h,g.x,g.y*4u+${r}u);${[0,1,2,3].map(c=>`${n===4?`let p${c}=unpack4x8unorm(v[${c}]);`:""}pc[${r*4+c}]=v[${c}];`).join("")}${n===4?"mn=min(mn,min(min(p0.a,p1.a),min(p2.a,p3.a)));":""}}`).join("\n ")}
 ${n===4?"opaque=mn>.998;":""}emit(g.z*l.image+l.base+g.y*l.stride+g.x,0u);${two?"later(g.x|(g.y<<16u),g.z|(l.level<<8u));":""}}`;
// the hard blocks of all levels
const ENC2=(fmt,f16,flat)=>half(f16)+LEVEL+`
@group(0) @binding(0) var<uniform> l:array<L,16>;
@group(0) @binding(1) var<storage,read> t:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(3) var<storage,read> tb:array<u32>;
${FOUR}${second(fmt,4,[0,1,2,3].map(r=>`{let q=four(z*l[v].size+l[v].at,l[v].row,l[v].w,l[v].h,g.x,g.y*4u+${r}u);${[0,1,2,3].map(c=>`pc[${r*4+c}]=q[${c}];`).join("")}}`).join(""),"z*l[v].image+l[v].base+g.y*l[v].stride+g.x",flat)}`;

// only the red channel, in blocks of 8 bytes
const ENCR=format=>{const {code,scale}=redEncoder(format);return LEVEL+`
@group(0) @binding(0) var<uniform> ls:array<L,16>;
@group(0) @binding(1) var<storage,read> t:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> o:array<vec2u>;
@group(0) @binding(3) var<storage,read> tb:array<u32>;
${FOUR}${code}
${WALK}N16=min(arrayLength(&tb),16u);let ten=l.srgb>1u;
 for(var y=0u;y<4u;y++){let q=four(g.z*l.size+l.at,l.row,l.w,l.h,g.x,g.y*4u+y);let r=vec4f(q&vec4u(255u))*(1./255.)+select(vec4f(0.),vec4f((~q>>vec4u(24u))&vec4u(3u))*(1./1020.),ten);for(var x=0u;x<4u;x++){px[y*4u+x]=r[x]*${scale}.;}}
 o[g.z*l.image+l.base+g.y*l.stride+g.x]=red();}`};

// 8x8 blocks. two: 1 puts blocks with a visible error on the list, 2 is the second pass over it
const ENC8=(f16,two)=>half(f16)+ASTC8+LEVEL+`
@group(0) @binding(0) var<uniform> ls:array<L,16>;
@group(0) @binding(1) var<storage,read> t:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(3) var<storage,read> tb:array<u32>;
${two===1?"var<private> hard:f32;"+later(4):two===2?HEAD(4):""}
${FOUR}fn fill(g:vec2u,at:u32,row:u32,w:u32,h:u32,ten:u32){var mn=1.;
 for(var j=0u;j<16u;j++){let r=four(at,row,w,h,g.x*2u+((j>>2u)&1u),g.y*8u+(j>>3u)*4u+(j&3u));var q=mat4x4f(unpack4x8unorm(r.x),unpack4x8unorm(r.y),unpack4x8unorm(r.z),unpack4x8unorm(r.w));if(ten>1u){for(var i=0u;i<4u;i++){q[i]=vec4f(rgb10(r[i]),1);}}
  mn=min(mn,min(min(q[0].a,q[1].a),min(q[2].a,q[3].a)));P[j]=mat4x4<H>(vec4<H>(q[0]*16.),vec4<H>(q[1]*16.),vec4<H>(q[2]*16.),vec4<H>(q[3]*16.));}
 opaque=mn>.998;}
${two===2?`@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) job:vec3u){if(job.x>=list.n){return;}let h=list.l[job.x];let g=vec2u(h.x&0xffffu,h.x>>16u);let z=h.y&255u;let v=(h.y>>8u)&255u;
 fill(g,z*ls[v].size+ls[v].at,ls[v].row,ls[v].w,ls[v].h,ls[v].srgb);if(plane8(unpack2x16float(h.y>>16u).x)){o[z*ls[v].image+ls[v].base+g.y*ls[v].stride+g.x]=vec4u(bw[0],bw[1],bw[2],bw[3]);}}`
:`${WALK}fill(g.xy,g.z*l.size+l.at,l.row,l.w,l.h,l.srgb);
 o[g.z*l.image+l.base+g.y*l.stride+g.x]=encode8();${two?"hard=select(0.,left,left>1.5);later(g.x|(g.y<<16u),g.z|(l.level<<8u));":""}}`}`;
/** Limits to request: PNGs above about 60 MB of pixels (4K with alpha) need larger buffers than WebGPU's defaults. */
export const requiredLimits=a=>({maxStorageBufferBindingSize:Math.min(a.limits.maxStorageBufferBindingSize,2**30),maxBufferSize:Math.min(a.limits.maxBufferSize,2**30)});
/** a device with everything the loader can use; for an existing device or more features see requiredFeatures and requiredLimits */
export async function requestDevice(options){const a=await navigator.gpu?.requestAdapter({powerPreference:"high-performance",...options});if(!a)throw Error("WebGPU is not available");return a.requestDevice({requiredFeatures:requiredFeatures(a),requiredLimits:requiredLimits(a)})}
// URL, Response, Blob, ArrayBuffer or a view of one
async function bytesOf(s){if(typeof s==="string"||s instanceof URL)s=await fetch(s);if(s instanceof Response&&!s.ok)throw Error(s.url+": HTTP "+s.status);if(s instanceof Response||s instanceof Blob)s=await s.arrayBuffer();return s instanceof ArrayBuffer?new Uint8Array(s):new Uint8Array(s.buffer,s.byteOffset,s.byteLength)}
export const requiredFeatures=adapter=>["texture-compression-bc","texture-compression-astc","texture-compression-etc2","shader-f16"].filter(f=>adapter.features.has(f));

const isHdr=m=>m==="image/vnd.radiance"||m==="image/x-exr";
const sniff=b=>b[0]===0x23&&b[1]===0x3F?"image/vnd.radiance":b[0]===0x76&&b[1]===0x2F&&b[2]===0x31&&b[3]===1?"image/x-exr":b[0]===0xFF&&b[1]===0xD8?"image/jpeg":b[0]===0x89&&b[1]===0x50?"image/png":b[0]===0x52&&b[8]===0x57?"image/webp":isKtx2(b)?"image/ktx2":null;
// PNG colour type / WebP header flags: false only when the file cannot contain alpha
function mayHaveAlpha(b,mime){if(mime==="image/jpeg")return false;if(mime==="image/png"){if(b[25]===4||b[25]===6)return true;const v=new DataView(b.buffer,b.byteOffset,b.byteLength);for(let p=8;p+12<=b.length;){const l=v.getUint32(p),t=v.getUint32(p+4);if(t===0x74524e53)return true;if(t===0x49444154)return false;p+=l+12}return false}
 const f=String.fromCharCode(...b.subarray(12,16));return f==="VP8 "?false:f==="VP8X"?!!(b[20]&16):true}


/**
 * Textures requested in the same tick, or while the GPU is busy, are grouped by size and format and processed as layers of one batch.
 * block: "8x8" (ASTC only) takes a quarter of the memory of "4x4" and looks clearly worse in fine detail; sizes round up to a multiple of 8.
 * quality: "fast" skips the second pass, which tries two colour regions (and for ASTC a second weight plane) on the blocks that need it. "max": ASTC only, more blocks and both ways. readBytes: with more bytes of JPEGs per worker than this, the GPU reads them. steal: idle workers take those that are still waiting for it. workers: size of the worker pool. batchPixels: most pixels per batch, bounds the scratch memory. profile: function that receives GPU
 * milliseconds per stage of every batch (needs timestamp-query). band: pixels of a batch that go through the GPU at once, to save memory. packing: PNG pixels go to the GPU in packed blocks. tokens: workers send JPEG coefficients in a compact form, about a byte each. rawPixels: most pixels of baseline JPEGs in a batch that the GPU reads itself while workers could do it, 1e9: only when it has too much to do. wait: while workers decode, a batch smaller than this part of batchPixels waits for company if the GPU is busy. strips: false keeps large PNGs in one piece, for comparisons. gpuWebp: rebuild lossy WebP on the GPU; on phones the workers are faster. share: from this many pixels of WebP files on that are read and wait for the GPU, workers rebuild the next ones themselves; graphics cards of their own never have that many.
 */
/** starts the workers before there is a device. The next createTextureLoader() takes them over */
export function preload(){waiting??=createPool();waiting.start().catch(()=>{})}
let waiting=null;
const folder=assets=>assets&&new URL(String(assets).replace(/\/?$/,"/"),globalThis.document?.baseURI??globalThis.location?.href);
/** The workers of a loader with these options, for createTextureLoader(device, {pool}) or for KTX2 files without WebGPU */
export const workerPool=({workers,assets}={})=>createPool({workers,base:folder(assets)});
export async function createTextureLoader(dev,{format,block="4x4",quality="best",assets,workers,batchPixels=2**22,inFlight=3,steal=true,readBytes=2**19,trimAfter=3000,profile=null,band,strips=true,rawPixels=/nvidia|amd/i.test(dev.adapterInfo?.vendor??"")?1e9:2**23,wait=.15,tokens=(globalThis.navigator?.maxTouchPoints??0)<=2,share=/nvidia|amd/i.test(dev.adapterInfo?.vendor??"")?1e9:2**24,gpuWebp=(globalThis.navigator?.maxTouchPoints??0)<=2,packing=/nvidia|amd/i.test(dev.adapterInfo?.vendor??""),pool:given,quick=true,early=true}={}){
 // on NVIDIA half floats make the encoders slower, and a quarter slower to compile
 const f16=dev.features.has("shader-f16")&&!/nvidia/i.test(dev.adapterInfo?.vendor??""),B8=block==="8x8",fmt=format??(B8?"astc":dev.features.has("texture-compression-bc")?"bc7":dev.features.has("texture-compression-astc")?"astc":null);
 if(block!=="4x4"&&!(B8&&fmt==="astc"))throw Error("block has to be \"4x4\", or \"8x8\" with ASTC");
 if(format&&format!=="bc7"&&format!=="astc")throw Error("format has to be \"bc7\" or \"astc\"");
 if(!fmt||!dev.features.has(fmt==="bc7"?"texture-compression-bc":"texture-compression-astc"))throw Error("device needs texture-compression-bc or texture-compression-astc");
 // for textures of which only red is used; with 8x8 blocks, ASTC takes even less
 const redFormat=B8?null:fmt==="bc7"?"bc4-r-unorm":dev.features.has("texture-compression-etc2")?"eac-r11unorm":null;
 const fine=quality!=="fast",two=fine&&!B8,phone=(globalThis.navigator?.maxTouchPoints??0)>2,
  // phones whose GPU predates BC7 support (Apple: before the A17 Pro): their workers read JPEGs sooner than the GPU does
  old=phone&&!dev.features.has("texture-compression-bc"),
  // most pixels of JPEGs that the GPU reads together: that takes many short steps, however little there is to do
  readPixels=phone?2**24:2**25+2**23;
 const base=folder(assets);
 const entriesOf=new WeakMap(),layout=t=>{const entries=t.map((x,binding)=>x&&(x.visibility?x:{binding,visibility:4,buffer:{type:x}})).filter(Boolean),l=dev.createBindGroupLayout({entries});entriesOf.set(l,entries);return l};
 // only for Safari, see compiler.js
 const compiler=/^Apple/.test(globalThis.navigator?.vendor??"")&&globalThis.Worker?createCompiler(dev,base):null;
 // Intel: finished shaders arrive up to half a second late unless something happens on the queue, and loops over 16 pixels are better with a length that the compiler can't know.
 const intel=/intel/i.test(dev.adapterInfo?.vendor??"");let compiling=0,lost=false;dev.lost.then(i=>{lost=true;halt(Error("GPU device lost"+(i.message?": "+i.message:"")))});const nudge=async()=>{while(compiling&&!lost){dev.queue.submit([dev.createCommandEncoder().finish()]);await dev.queue.onSubmittedWorkDone();await new Promise(r=>setTimeout(r,4))}};
 const watched=p=>{if(!intel)return p;if(!compiling++)nudge().catch(()=>{});const end=()=>{compiling--};p.then(end,end);return p};
 // All loops of a shader or none: with only some of them changed, a UHD 630 made worse blocks. It also garbles blocks with alpha and two regions; we don't know why, so they are left out
 const open=(h,v,first,end)=>{const n=/^\w+<(\d+)u?$/.exec(end)?.[1];return!n?h:`for(var ${v}=${first};${n%16?`${end}&&u32(${v})<${Math.ceil(n/16)}u*N16`:`${v}<${n/16}u*N16`};`};
 const forIntel=code=>code.replace(/for\(var (\w+)=([^;{]*);([^;{]*);/g,open).replace("// from here on: two regions","if(N16>0u){return won;}");
 const pipe=async(code,eps,...l)=>{if(intel&&code.includes("N16=min("))code=forIntel(code);if(compiler&&l.every(x=>entriesOf.has(x)))await Promise.all(eps.map(e=>compiler.compile(code,e,l.map(x=>entriesOf.get(x)))));const module=dev.createShaderModule({code}),lay=dev.createPipelineLayout({bindGroupLayouts:l});return Promise.all(eps.map(entryPoint=>watched(dev.createComputePipelineAsync({layout:lay,compute:{module,entryPoint}}))))};
 // scratch memory, reused by every batch: commands run in submission order, so batches in flight can share it. Sizes are rounded up a little, or files of slightly different size would need new buffers all the time
 const bufs=new Map();
 const buf=(n,size,kind="storage")=>{size=Math.max(16,(size+15)&~15);let b=bufs.get(n);if(!b||b.size<size){b?.destroy();const k=Math.max(16,2**(28-Math.clz32(size)));b=dev.createBuffer({label:n,size:Math.min(Math.ceil(size/k)*k,Math.max(size,dev.limits.maxBufferSize)),usage:BUF.dst|BUF.src|(kind==="uniform"?BUF.uniform:BUF.storage|(kind==="indirect"?BUF.indirect:0))});bufs.set(n,b)}b.used=size;return b};
 // where decoded images wait to be copied to a buffer
 let still;const image=(w,h,layers)=>{if(!still||still.width<w||still.height<h||still.depthOrArrayLayers<layers){still?.destroy();still=dev.createTexture({label:"image",size:[w,h,layers],format:"rgba8unorm",usage:TEX.src|TEX.dst|TEX.render})}return still};
 const bg=(l,...r)=>dev.createBindGroup({layout:l,entries:r.map((x,binding)=>x&&({binding,resource:x.used?{buffer:x,offset:0,size:x.used}:x})).filter(Boolean)});
 const tables=encoderTables(fmt,quality==="max",quality==="max"?.125:old?1:.5),tb=dev.createBuffer({size:tables.byteLength+15&~15,usage:BUF.storage|BUF.dst});tb.used=tb.size;dev.queue.writeBuffer(tb,0,tables);
 const ctx={dev,buf,bg,layout,pipe},jpeg=jpegDecoder(ctx),png=pngDecoder(ctx),webp=webpDecoder(ctx);
 const pool=given??(workers||base?createPool({workers,base}):waiting??createPool());if(pool===waiting)waiting=null;const inflater=createInflater(pool);
 let hdrs;const hdr=()=>hdrs??=import("./hdr.js").then(m=>m.hdrLoader({...ctx,pool,fmt,profile}));
 const lm=layout(["uniform","storage"]),[le,le1,le2]=[null,"storage","read-only-storage"].map(z=>layout(["uniform","read-only-storage","storage","read-only-storage",z]));
 const memo=new Map(),once=(k,f)=>{let p=memo.get(k);if(!p)memo.set(k,p=f());return p};
 const STRETCH=96,STRIPS=2**21;const mipPipe=()=>once("m",()=>pipe(MIP,["main"],lm).then(x=>x[0])),
  encPipe=(n,red)=>red?once("red",()=>pipe(ENCR(redFormat),["main"],le)):once(B8?"e8":"e"+n,()=>Promise.all((B8?[ENC8(f16,+fine),fine&&ENC8(f16,2)]:[ENC(fmt,f16,n,fine,two),two&&ENC2(fmt,f16,/apple/i.test(dev.adapterInfo?.vendor??""))]).map((c,i,{1:c2})=>c&&once(c,()=>pipe(c,["main"],i?le2:c2?le1:le)))).then(x=>x.flat()));
 // Large uploads. Chromium: through mapped buffers that are used again, one copy less than writeBuffer. Safari: writeBuffer is faster.
 const staged=!!globalThis.navigator?.userAgentData,stage=[],STAGE=2**21,SENT=phone?2**25:2**24;let sent=0;
 // sent: bytes on their way to batches that the GPU has not finished. From SENT on, the next batch waits
 const uploader=e=>{const used=[];let s,at=0;return{put(b,to,x){sent+=x.byteLength;if(!staged)dev.queue.writeBuffer(b,to,x);else for(let from=0,n;from<x.byteLength;from+=n){if(!s||at>=STAGE){try{s=stage.pop()??dev.createBuffer({label:"upload",size:STAGE,usage:BUF.src|2,mappedAtCreation:true})}catch{/* no memory for it */dev.queue.writeBuffer(b,to+from,x,from);break}s.view??=new Uint8Array(s.getMappedRange());used.push(s);at=0}n=Math.min(x.byteLength-from,STAGE-at);s.view.set(x.subarray(from,from+n),at);e.copyBufferToBuffer(s,at,b,to+from,n);at+=n+15&~15}pool.recycle(x.buffer)},
  // decoded images -> rows in b
  image(b,items,at,pitch){const {W,H}=items[0];if(items[0].im.texture)return items.forEach(({im,y},z)=>e.copyTextureToBuffer({texture:im.texture,origin:[0,y??0]},{buffer:b,offset:at[z],bytesPerRow:pitch,rowsPerImage:H},[W,H]));const t=image(W,H,items.length);items.forEach(({im,y,keep},z)=>{dev.queue.copyExternalImageToTexture({source:im,origin:[0,y??0]},{texture:t,origin:[0,0,z],premultipliedAlpha:false},[W,H]);if(y===undefined&&!keep)im.close();e.copyTextureToBuffer({texture:t,origin:[0,0,z]},{buffer:b,offset:at[z],bytesPerRow:pitch,rowsPerImage:H},[W,H])})},
  seal(){for(const s of used){s.unmap();s.view=null}},free(){for(const s of used)s.mapAsync(2).then(()=>{stage.length<16?stage.push(s):s.destroy()},()=>{})}}};
 const up4=x=>(x+3)&~3;
 // blocks of all levels, also as groups of pixels; with 8x8 blocks the blocks in q
 const BS=B8?8:4,upB=x=>(x+BS-1)&-BS;
 // bytes per block of a plan
 const bytes=p=>p.red?8:16;
 function plan(w,h,mips,extra0,red){const p=plan4(w,h,mips,extra0);if(red){let base=0;p.q={W:p.W,H:p.H,red,lv:p.lv.map(l=>{const stride=l.bw+31&~31,x={...l,stride,base};base+=stride*l.bh;return x})};p.q.blocks=base}if(B8){const lv=[];let base=0;for(const l of p.lv){const bw=Math.ceil(l.w/8),bh=Math.ceil(l.h/8),stride=bw+15&~15;lv.push({w:l.w,h:l.h,bw,bh,stride,base});base+=stride*bh}p.q={W:p.W,H:p.H,lv,blocks:base}}return p}
 function plan4(w,h,mips,extra0){const W=upB(w),H=upB(h),n=mips?32-Math.clz32(Math.max(W,H)):1,lv=[];let base=0;for(let l=0;l<n;l++){const lw=Math.max(1,W>>l),lh=Math.max(1,H>>l),bw=Math.ceil(lw/4),bh=Math.ceil(lh/4);const sw=l||!extra0?bw:extra0[0],sh=l||!extra0?bh:extra0[1],stride=(sw+15)&~15;lv.push({w:lw,h:lh,bw,bh,stride,base});base+=stride*sh}return{W,H,lv,blocks:base,high:extra0?extra0[1]*4:H}}
 const output=(p,srgb)=>dev.createTexture({size:[p.W,p.H],mipLevelCount:p.lv.length,format:p.q?.red?redFormat:(fmt==="bc7"?"bc7-rgba-unorm":`astc-${block}-unorm`)+(srgb?"-srgb":""),usage:TEX.sampled|TEX.dst|TEX.src});
 // All images of a batch from pixels to blocks, and into the textures `to`. pixels(pass, {b, u, y0, w, h, last}): records what fills rows y0 to y0+h of level 0 in
 // buffer b; the shader gets the rest from u, see LEVEL in encoder.js; both: it also makes level 1. Large images go through in up to four bands of rows: only these hold
 // levels 0 and 1, and level 2 is collected. first: 1 or 2 if there are no levels before it, start(b, rest) then copies that one. whole: no bands. strip: the
 // pixels are such a band themselves. top: rows of the textures where
 // the pixels begin. dim: size of a level, if it isn't that of the plan. Without ep only the pixels are made.
 // Returns the blocks and their plan, the buffer with the pixels, where level 0 is in it, and blocks per image of the levels after it
 const BAND=2**22,none=dev.createBuffer({label:"none",size:16,usage:BUF.src|BUF.dst});dev.queue.writeBuffer(none,0,emptyList);
 function make(r,p,N,srgb,mp,ep,{pixels,ten,opaque,both,start,first=0,whole=false,strip=false,to,top=[],dim}){
  const {pass}=r,{lv,H}=p,q=p.q??p,l0=lv[0],end=lv.at(-1),after=l=>lv[l]?end.base+end.stride*end.bh-lv[l].base:0,room=Math.min((band??Math.max(BAND,l0.w*H*N/4))/16,dev.limits.maxStorageBufferBindingSize/64-after(1)*N)/N;
  let rows=whole?H:Math.max(1,Math.floor(room/l0.stride/16))*64;if(rows>H)rows=H;const n=first?0:Math.ceil(H/rows),many=n>1||strip,G=many?n*3:0,low=many?2:first||1,rest=after(low),at0=rest*N,
   high=Math.max(rows,p.high-(n-1)*rows),size0=first?0:l0.stride*Math.ceil(high/4),size=size0+(many&&lv[1]?lv[1].stride*Math.ceil(high/8):0);
  const qb=q.lv[first]?.base??0,blocks=q.blocks-qb;
  const b=buf("pixels",(at0+size*N)*64),out=ep&&buf("blocks",blocks*bytes(q)*N),u=buf("levels",256*(18+G),"uniform"),d=new Uint32Array(64*(18+G)),U=(k,n=1)=>({buffer:u,offset:k*256,size:n*256});
  // entry k: h rows of level l, from the one that belongs to row y0 of level 0
  const set=(k,l,y0,h,last)=>{const s=lv[l],t=q.lv[l],w=dim?.(l)[0]??s.w,held=l<low;d.set([t?.stride,t?.base-qb+(y0>>l)/BS*t?.stride,t?.bw,Math.ceil(h/BS),blocks,l,s.stride,held?at0+l*size0:s.base-lv[low].base+(y0>>l)/4*s.stride,held?size:rest,w,h,+srgb|(ten?2:0)|(opaque?4:0),l?0:y0,+last],k*64)};
  lv.forEach((s,l)=>set(G+l,l,0,dim?.(l)[1]??s.h,l===q.lv.length-1));const mip=(k,l,h)=>{const c=pass("mips");c.setPipeline(mp);c.setBindGroup(0,bg(lm,U(k,2),b));c.dispatchWorkgroups(Math.ceil(lv[l].bw/4),Math.ceil(h/16),N)};
  // blocks that also try two colour regions are listed first, then done together. levels: [level, blocks down]; k0: entry of level 0
  let listed=0;const sum=levels=>levels.reduce((s,[l,h])=>s+q.lv[l].bw*h,0)*N,from=many?2:first,upper=q.lv.slice(from).map((l,i)=>[from+i,l.bh]),part=i=>q.lv.slice(0,2).map((_,l)=>[l,Math.ceil(tall(i,l)/BS)]);
  const encode=(k0,levels)=>{if(!levels.length)return;const [e1,e2]=ep;let hl;if(e2){hl=buf("hard",listSize(Math.max(sum(upper),many?sum(part(0)):0)),"indirect");if(listed++){r.end();r.e.copyBufferToBuffer(none,0,hl,0,16)}else dev.queue.writeBuffer(hl,0,emptyList)}
   const c=pass("blocks");c.setPipeline(e1);const t=levels.reduce((s,[l,h])=>s+Math.ceil(q.lv[l].bw/8)*Math.ceil(h/8),0);c.setBindGroup(0,bg(e2?le1:le,U(k0+levels[0][0],16),b,out,tb,hl));c.dispatchWorkgroups(Math.min(t,1024),Math.ceil(t/1024),N);
   if(e2){const c=pass("second pass");c.setPipeline(e2);c.setBindGroup(0,bg(le2,U(k0,16),b,out,tb,hl));c.dispatchWorkgroupsIndirect(hl,0)}};
  const tall=(i,l)=>(i<n-1?(i+1)*rows>>l:lv[l].h)-(i*rows>>l);
  if(many)for(let i=0;i<n;i++)for(let l=0;l<Math.min(3,lv.length);l++)set(i*3+l,l,i*rows,tall(i,l),l===Math.min(2,q.lv.length)-1);
  dev.queue.writeBuffer(u,0,d);start?.(b,rest);
  for(let i=0;i<n;i++){const k=many?i*3:0,y0=i*rows,h=tall(i,0);pixels(pass,{b,u:both?U(k,2):U(k),y0,w:l0.w,h,last:i===n-1});if(lv[1]&&!both)mip(k,1,tall(i,1));
   if(many){if(lv[2])mip(k+1,2,tall(i,2));if(ep)encode(k,part(i))}}
  for(let l=low+1;l<lv.length;l++)mip(G+l-1,l,lv[l].h);
  if(ep)encode(G,upper);
  // each level at once: a texture that is filled in parts is cleared first, which takes longer than the copy
  if(to){r.end();q.lv.slice(first).forEach((t,i)=>to.forEach((texture,z)=>r.e.copyBufferToTexture({buffer:out,offset:(z*blocks+t.base-qb)*bytes(q),bytesPerRow:t.stride*bytes(q)},{texture,mipLevel:first+i,origin:[0,(top[z]??0)>>i]},[t.bw*BS,t.bh*BS])))}
  return{out,q,b,at0,rest}}
 const recorder=e=>{let p,k=0;const names=[];if(!profile||!dev.features.has("timestamp-query"))return{e,pass:()=>p??=e.beginComputePass(),end(){p?.end();p=null},finish(){},report(){}};
  const qs=dev.createQuerySet({type:"timestamp",count:256}),a=dev.createBuffer({size:2048,usage:512|4}),b=dev.createBuffer({size:2048,usage:9});return{e,pass:n=>{p?.end();names.push(n);return p=e.beginComputePass({timestampWrites:{querySet:qs,beginningOfPassWriteIndex:k++,endOfPassWriteIndex:k++}})},end(){p?.end();p=null},finish(){e.resolveQuerySet(qs,0,k,a,0);e.copyBufferToBuffer(a,0,b,0,k*8)},async report(){await b.mapAsync(1);const t=new BigUint64Array(b.getMappedRange());const ms={};names.forEach((n,i)=>{ms[n]=(ms[n]??0)+Number(t[i*2+1]-t[i*2])/1e6});profile(ms);b.destroy();a.destroy();qs.destroy()}}};

 // Virtual textures: mips of the images in src, cut into pages with borders. Levels below tail.keep go to the CPU instead of the atlas.
 const lp=layout([null,"read-only-storage","storage","read-only-storage","read-only-storage"]),pagePipe=n=>once("p"+n,()=>pipe(PAGES(fmt,f16,n,fine),["main"],lp).then(x=>x[0]));
 function tails(r,B,p,mp,{pixels,both,ten}){const {e,pass}=r,N=B.length,{srgb}=B[0],{first,last,keep}=B[0].tail,top=Math.min(last-first,p.lv.length-1),dw=l=>Math.max(1,B[0].j.W>>l),dh=l=>Math.max(1,B[0].j.H>>l);p.lv.length=top+1;
  const {b,at0,rest}=make(r,p,N,srgb,mp,null,{pixels,both,ten,whole:true,dim:l=>[dw(l),dh(l)]});
  const L=[],jobs=[];let at=0,kept=0;const S=SLOT/4;for(const away of [true,false])for(let z=0;z<N;z++)for(let l=0;l<=top;l++)if((l+first<keep)===away)for(let y=0;y*PAGE<dh(l);y++)for(let x=0;x*PAGE<dw(l);x++){const stride=away?S:S+15&~15;L.push(l?z*rest+p.lv[l].base-p.lv[1].base:at0+z*p.lv[0].stride*p.lv[0].bh,p.lv[l].stride,x,y,dw(l),dh(l),at,stride);jobs.push({b:B[z],l:l+first,x,y,at,stride,away});at+=stride*S;if(away)kept=at}
  const o=buf("blocks",at*16),lb=buf("pagesL",L.length*4);dev.queue.writeBuffer(lb,0,new Uint32Array(L));const c=pass("pages");c.setPipeline(B[0].pipes[2]);c.setBindGroup(0,bg(lp,null,b,o,tb,lb));const G=Math.ceil(S/8),n=jobs.length;c.dispatchWorkgroups(G,G,n);
  const rb=kept?dev.createBuffer({size:kept*16,usage:9}):null;return{copy(){if(rb)e.copyBufferToBuffer(o,0,rb,0,kept*16);for(const j of jobs)if(!j.away)j.b.tail.place(e,o,j.at,j.stride,j.l,j.x,j.y)},back(){B.forEach(b=>b.ok());return rb?rb.mapAsync(1).then(()=>{const m=new Uint8Array(rb.getMappedRange());for(const j of jobs)if(j.away)j.b.tail.store(j.l,j.x,j.y,m.slice(j.at*16,(j.at+S*S)*16));rb.destroy()}):dev.queue.onSubmittedWorkDone()}}}

 // Large PNGs arrive in strips: levels 0 and 1 are compressed strip by strip into the final texture, level 2 collects in img.held, and when
 // the last strip is in, the other levels follow ("mips"). x.first: the level that is held. The buffers for it are used again.
 const helds=new Map(),heldSize=(p,l)=>p.lv[l].stride*p.lv[l].bh*64,held=n=>helds.get(n)?.pop()??dev.createBuffer({label:"held",size:n,usage:BUF.dst|BUF.src});
 function strip(B,e,r,up){const x=B[0],N=B.length,{mips,srgb}=x,p=plan(x.j.W,x.j.H,mips,null,x.red),{lv,...o}=p.q??p,l=lv[0];p.lv.length=mips?3:1;p.q={...o,lv:lv.slice(0,mips?2:1),blocks:mips?lv[2].base:l.stride*l.bh};
  const {b,rest}=make(r,p,N,srgb,x.pipes[1],x.pipes[2],{...png.rows(B.map(b=>b.j),x.pipes[0],up.put,up.image),opaque:x.opaque,whole:true,strip:mips,top:B.map(b=>b.y),to:B.map(({img})=>{img.plan??=plan(img.j.W,img.j.H,mips,null,x.red);return img.out??=output(img.plan,srgb)})});r.end();
  B.forEach(({img,y},z)=>{const q=img.plan;
   if(mips){img.held??=held(heldSize(q,2));e.copyBufferToBuffer(b,z*rest*64,img.held,y/16*p.lv[2].stride*64,rest*64)}});
  r.finish();up.seal();dev.queue.submit([e.finish()]);up.free();r.report();B.forEach(({img})=>{if(--img.strips)return;if(!img.j.keep)img.j.im?.close();if(mips)ready({kind:"mips",first:2,img,j:{W:img.plan.W,H:img.plan.H},srgb,mips,red:x.red,alpha:img.alpha,opaque:x.opaque,no:img.fail},img.path).catch(img.fail);else img.ok({texture:img.out,width:img.j.W,height:img.j.H,path:img.path})});return dev.queue.onSubmittedWorkDone()}
 function finishStrips(B,e,r,up){const x=B[0],N=B.length,p=plan(x.j.W,x.j.H,true,null,x.red),n=heldSize(p,x.first);
  make(r,p,N,x.srgb,x.pipes[1],x.pipes[2],{first:x.first,to:B.map(({img})=>img.out),start:(b,rest)=>B.forEach(({img},z)=>e.copyBufferToBuffer(img.held,0,b,z*rest*64,n))});r.end();
  B.forEach(({img})=>{const h=helds.get(n);h?h.push(img.held):helds.set(n,[img.held]);img.held=null});
  r.finish();up.seal();dev.queue.submit([e.finish()]);up.free();r.report();B.forEach(({img})=>img.ok({texture:img.out,width:img.j.W,height:img.j.H,path:img.path}));return dev.queue.onSubmittedWorkDone()}

 // Lossy WebP: one wave for all images, a stretch of steps per submission. Finished ones are coloured and compressed size by size.
 const wave=[],planes=arena(dev,"planes",phone?2**25+2**24:2**26),coded=arena(dev,"coded",2**25),coming=new Set();
 let stepping=[];
 function waveStep(){let e=dev.createCommandEncoder(),r=recorder(e),up=uploader(e);const g=groups.get("vp8")??[];
  while(g.length){const x=g[0],n=x.j.words,sum=f=>{let s=0;for(const j of coming)s+=f(j);return s},o=planes.take(webp.words(x.j),sum(webp.words));if(o<0)break;const data=coded.take(n,sum(j=>j.words));if(data<0){planes.give(o,webp.words(x.j));break}g.shift();wave.push({x,j:x.j,data,n,o,step:0,rows:0})}
  if(!g.length)groups.delete("vp8");
  // a file that turned out to be damaged goes another way; the GPU may still read its memory, but nobody else writes there before
  for(let i=wave.length-1;i>=0;i--){const k=wave[i],j=k.j;if(k.x.dead){coming.delete(j);planes.give(k.o,webp.words(j));coded.give(k.data,k.n);wave.splice(i,1);continue}
   for(const p of j.parts.splice(0)){up.put(coded.buffer,(k.data+p.from*j.mw*4)*4,p.mb);if(p.en.length)up.put(coded.buffer,(k.data+j.mw*j.mh*4+1+p.first)*4,p.en);k.rows=p.to;j.filter=p.filter}}
  if(wave.length)webp.advance(wave,decoding?STRETCH:1e9,coded.buffer,planes.buffer,wave[0].x.pipes[0][0],r.pass);
  // finished ones are compressed size by size. In strips behind the wave big ones took longer: more submissions, and textures filled in parts are cleared first
  stepping=[...wave];
  const key=({x})=>[x.j.W,x.j.H,x.srgb,x.mips,!!x.red].join(),gone=[];for(let i=wave.length-1;i>=0;i--)if(webp.done(wave[i]))gone.push(...wave.splice(i,1));
  const done=[...gone].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
  const send=()=>{r.finish();up.seal();dev.queue.submit([e.finish()]);up.free();r.report()};if(!done.length){r.end();send()}
  for(let i=0,n;i<done.length;i+=n){const {x}=done[i],{W,H}=x.j,p=plan(W,H,x.mips,null,x.red),most=Math.max(1,Math.min(Math.floor(batchPixels/(W*H)),Math.floor(dev.limits.maxStorageBufferBindingSize/(p.blocks*24)),dev.limits.maxTextureArrayLayers,256));n=1;while(n<most&&i+n<done.length&&key(done[i+n])===key(done[i]))n++;
   if(i){e=dev.createCommandEncoder();r=recorder(e);up=uploader(e)}const part=done.slice(i,i+n),to=part.map(({x})=>output(p,x.srgb));make(r,p,n,x.srgb,x.pipes[1],x.pipes[2],{...webp.colour(part,W,H,planes.buffer,x.pipes[3]),to});r.end();
   send();part.forEach((k,z)=>{k.x.ok({texture:to[z],width:W,height:H,path:k.x.path})})}
  for(const k of gone){coming.delete(k.j);planes.give(k.o,webp.words(k.j));coded.give(k.data,k.n)}
  return dev.queue.onSubmittedWorkDone()}

 // ---- batches
 const rowForm=j=>j.packed?"packed":j.bpp>2&&!(j.W&BS-1)?"words":"any";
 // the encoder first: it takes longest
 const pipesFor=x=>{const enc=x.tail?pagePipe(x.alpha?4:3):encPipe(x.alpha?4:3,x.red);return Promise.all([x.kind==="jpeg"?jpeg.pipes(x.j,!x.j.en):x.kind==="mips"?null:x.kind==="vp8"?webp.gpuPipes():x.kind==="webp"?webp.colourPipe(false):png.rowsPipe(rowForm(x.j)),mipPipe(),enc,x.kind==="vp8"?webp.colourPipe(true):null])};
 // A batch goes to the GPU in parts, one submission each, which use the same scratch memory one after the other
 function submit(B){const x=B[0],N=B.length,{mips,srgb}=x,j=x.j,[dp,mp,ep]=x.pipes,items=B.map(b=>b.j);let e=dev.createCommandEncoder(),r=recorder(e),up=uploader(e);
  if(x.kind==="strip")return strip(B,e,r,up);if(x.kind==="mips")return finishStrips(B,e,r,up);
  const send=()=>{r.finish();up.seal();dev.queue.submit([e.finish()]);up.free();r.report()},parts=[],out=[],whole=x.tail||x.page,room=b=>!whole&&b.kind==="jpeg"?jpeg.room(b.j):0;let px=0,held=0;
  B.forEach((b,z)=>{px+=j.W*j.H;held+=room(b);if(!z||!whole&&(px>batchPixels||held>2**24)){parts.push([z,0]);px=j.W*j.H;held=room(b)}parts.at(-1)[1]++});
  const read=x.kind==="jpeg"&&jpeg.record(items,dp,r.pass,parts),back=read.back;let rb;
  for(let k=0;k<parts.length;k++){if(k){e=dev.createCommandEncoder();r=recorder(e);up=uploader(e)}const [z,n]=parts[k],own=items.slice(z,z+n);
   const {pixels,both,ten}=read?read.part(k,r.pass,up.put):x.kind==="webp"?webp.record(own,dp,up.put):png.rows(own,dp,up.put,up.image);
   if(x.tail){const {copy,back}=tails(r,B,plan4(j.W,j.H,true),mp,{pixels,both,ten});r.end();copy();send();return back()}
   const p=plan(j.W,j.H,mips,j.mw&&[j.mw*j.hx*2,j.mh*j.vy*2],x.red);if(mips&&x.page)p.lv.length=2;const to=x.page?null:own.map(()=>output(p,srgb)),{out:bo,q:bp}=make(r,p,n,srgb,mp,ep,{pixels,both,ten,to,whole:!!x.page,opaque:x.opaque&&x.kind==="png"});
   r.end();if(x.page)B.forEach((b,i)=>b.page(e,bo,i*bp.blocks,bp));else out.push(...to)
   if(back&&k===parts.length-1){rb=dev.createBuffer({size:back.size,usage:9});e.copyBufferToBuffer(back.buffer,0,rb,0,back.size)}send()}
  const finish=(b,t)=>b.ok(x.page?undefined:{texture:t,width:b.j.W,height:b.j.H,path:b.path});
  if(!back){B.forEach((b,i)=>finish(b,out[i]));return dev.queue.onSubmittedWorkDone()}
  return rb.mapAsync(1).then(()=>new Uint32Array(rb.getMappedRange()),()=>null).then(v=>{B.forEach((b,i)=>{if(v&&back.good(v,i))finish(b,out[i]);else{out[i].destroy();if(v&&b.j.rounds<RETRY){b.j.rounds=RETRY;ready(b,"gpu").catch(b.no)}else if(v)onCpu(b,"JPEG did not synchronise");else b.no(Error("device lost"))}});rb.destroy()})}
 // What the GPU rejects or has no memory for doesn't throw. Every batch is checked, and a load waits for the answer, which comes before the GPU has finished
 let check=Promise.resolve();
 const checked=(f,items)=>{dev.pushErrorScope("out-of-memory");dev.pushErrorScope("validation");try{return f()}finally{const all=items();check=Promise.all([dev.popErrorScope(),dev.popErrorScope(),check]).then(([v,m])=>{const e=m?"GPU out of memory":v&&"GPU error: "+v.message;if(e)for(const b of all){const x=b.img??b;x.state?x.state.bad??=e:x.no(Error(e))}},()=>{})}};
 // loads under way. halt() ends them, and all later ones, with an error
 const open_=new Set();let halted=null;const halt=e=>{halted??=e;for(const no of [...open_])no(halted)};
 // f gets a request {ok, no, state}, of which the first answer counts. A texture that comes too late is freed
 const request=f=>new Promise((yes,fail)=>{if(halted)return fail(halted);const end=()=>{open_.delete(no);used=now()},no=e=>{if(open_.has(no)){end();fail(e)}},state={},free=r=>{r?.texture?.destroy();r?.environment?.texture?.destroy()};open_.add(no);used=now();
  f({state,no,ok:r=>{Promise.resolve().then(()=>check).then(()=>{if(state.bad){free(r);no(Error(state.bad))}else if(open_.has(no)){end();yes(r)}else free(r)})}})});
 const groups=new Map();let running=0,waves=0,decoding=0,kicked=false,timer;
 const cost=x=>x.j.W*x.j.H/(x.kind==="mips"?x.first>1?8:2:1);
 const workable=k=>k.j.parts.length>0||k.x.dead||(k.rows<k.j.mh?k.step<2*k.rows:!webp.done(k));let turn=false;
 function pump(){kicked=false;while(running<inFlight&&(!running||sent<SENT)&&(groups.size||wave.some(workable))){const before=sent,end=()=>{running--;sent-=mine;pump()};let mine=0;
   const vp8=groups.has("vp8"),others=groups.size-vp8;
   if(waves<2&&(vp8||wave.some(workable))&&((turn=!turn)||!others)){running++;waves++;let done;try{done=checked(waveStep,()=>stepping.map(k=>k.x))}catch(e){const w=[...wave.splice(0),...stepping];w.forEach(k=>k.x.no(e));planes.drop();coded.drop();coming.clear();done=Promise.resolve()}mine=sent-before;done.catch(()=>{}).then(()=>{waves--;end()});continue}if(!others)break;
   // the group with the most work; while the GPU is busy and workers are still decoding, small ones wait for company
   // JPEGs that nobody has read yet come last: the workers do that as well, and meanwhile the GPU gets on with what is ready
   let best,bw=-1;const raw=x=>steal&&rawPixels<1e9&&x.kind==="jpeg"&&!x.j.en;for(const [k,g] of groups){if(k==="vp8")continue;const w=g.length*cost(g[0])*(raw(g[0])?1e-3:1);if(w>bw){bw=w;best=k}}
   if(running&&decoding&&bw<batchPixels*wait)break;const g=groups.get(best),x=g[0],lim=dev.limits.maxStorageBufferBindingSize;let n=0,px=0,bytes=0;
   const per=x.j.raw?b=>(b.j.packed?b.j.parts[0][1].byteLength:b.j.raw)+19:x.kind==="jpeg"?b=>b.j.by?b.j.entries*4+16:b.j.en?b.j.en.length:b.j.size*EN+4096:()=>0,block=up4(x.j.W)*up4(x.j.H)*1.4+65536;
   // big textures gain little from large batches, and allocating the memory for them costs more than that
   const all=x.kind==="strip"?Math.min(batchPixels,2**21):x.kind==="jpeg"&&!x.j.en?Math.max(batchPixels,readPixels):batchPixels,most=raw(x)&&g.length*cost(x)>rawPixels*1.5?rawPixels:x.kind!=="mips"&&cost(x)>2**21?Math.min(all,2**24):all;
   while(n<g.length&&n<Math.min(256,dev.limits.maxTextureArrayLayers)){px+=cost(g[n]);bytes+=per(g[n]);if(n&&(px>most||bytes>lim-1024||(n+1)*block>lim))break;n++}
   const B=g.splice(0,n);if(!g.length)groups.delete(best);running++;let done;try{done=checked(()=>submit(B),()=>B)}catch(e){B.forEach(b=>b.no(e));done=Promise.resolve()}
   mine=sent-before;done.catch(()=>{}).then(end)}
  // more is waiting than the next batch holds: idle workers do the Huffman decoding of some JPEGs meanwhile
  if(steal&&running>=(rawPixels<1e9?1:2))for(let n=pool.free();n>0;n--){let g,w=0,all=0;for(const x of groups.values())if(x[0].kind==="jpeg"&&!x[0].j.en){const c=x.length*cost(x[0]);all+=c;if(c>w){w=c;g=x}}if(!g||g.length<2||all<(rawPixels<1e9?2**22:readPixels/4))break;onCpu(g.pop())}
  clearTimeout(timer);if(!running&&!groups.size&&!wave.length&&trimAfter)timer=setTimeout(api.trim,trimAfter)}
 // wait for the rest of the tick, so that a scene's textures arrive together
 const ch=new MessageChannel();ch.port1.onmessage=pump;const kick=()=>{if(!kicked){kicked=true;ch.port2.postMessage(0)}};
 async function ready(x,path){x.path=path;const j=x.j;x.pipes=await pipesFor(x);const k=x.kind==="vp8"?x.kind:[x.kind,j.W,j.H,x.srgb,x.mips,!!x.alpha,j.hx,j.vy,j.grey,!!j.en,!!j.by,!!j.packed,!!j.im,j.ct,j.bpp,j.low,j.pitch,j.rounds===RETRY,x.first,x.tail?.first,x.tail?.last,!!x.page,!!x.red,!!x.opaque].join();const g=groups.get(k);g?g.push(x):groups.set(k,[x]);kick()}

 // ---- decoding
 // a copy for the worker, or the file itself if it is ours
 const slice=(b,x)=>x?.own?b:b.slice();
 async function onCpu(x,why){if(why)api.lastFallback=why;pipesFor({...x,j:{...x.j,en:true,by:tokens}}).catch(()=>{});decoding++;let d=x.j.d;const size=d.length;try{const j=x.j,z=slice(d,x);const r=await pool.run({op:tokens?"tokens":"jpeg",z,blocks:j.blocks,row:j.mw*j.NB,hint:tokens?size*2+j.blocks*3:size*6+j.blocks*4},[z.buffer],size*(why==="progressive"?6:3));if(tokens){j.en=true;j.by=r.by;j.entries=r.bytes-j.blocks}else{j.en=r.en;j.bs=r.bs}decoding--;await ready(x,"cpu+gpu")}catch(e){if(!x.j.en)decoding--;kick();if(x.j.en)x.no(e);else await onBrowser(x,e.back?.byteLength?new Uint8Array(e.back):d,"image/jpeg").catch(x.no)}}
 async function onBrowser(x,bytes,type,size){x.alpha=mayHaveAlpha(bytes,type)&&!x.opaque;const im=await createImageBitmap(new Blob([unturned(bytes,type)],{type}),{premultiplyAlpha:"none",colorSpaceConversion:"none",...size});return pixels(x,{im},im.width,im.height,im.width*4+255&~255,"browser")}
 // RGBA pixels, `pitch` bytes from row to row: the same way as a PNG. Too many for one buffer: in strips
 async function pixels(x,from,W,H,pitch,path){const j=(H,y)=>({...from,y,W,H,bpp:4,ct:6,pitch,raw:pitch*H}),room=dev.limits.maxStorageBufferBindingSize-1024;x.kind="png";x.path=path;x.j=j(H);if(pitch*H<=room||!from.im)return ready(x,path);if(x.tail)throw Error("image too large");
  const S=Math.max(64,Math.round(2**20/W/64)*64);x.strips=Math.ceil(H/S);x.fail=x.no;for(let y=0;y<H;y+=S)ready({kind:"strip",img:x,y,srgb:x.srgb,mips:x.mips,red:x.red,alpha:x.alpha,opaque:x.opaque,no:x.no,j:j(Math.min(S,H-y),y)},path).catch(x.no)}
 // KTX2: blocks from a worker, as the file has them or nearly so. Pixels only if the GPU has no format for them, or if mips are missing
 const has={bc7:format!=="astc"&&dev.features.has("texture-compression-bc"),astc:format!=="bc7"&&dev.features.has("texture-compression-astc"),etc2:format!=="bc7"&&dev.features.has("texture-compression-etc2")};
 // HDR pictures and cube maps, all in the worker. WebGPU has no ASTC HDR. {float: true} is an environment without compression
 async function light(x,bytes,k,{mips,environment}){const {W,H,faces,hdr}=k,bc6h=dev.features.has("texture-compression-bc"),{srgb}=x,layout=environmentLayout(k),flat=!!environment?.flat;
  if(environment&&!layout)throw Error("this KTX2 file isn't a prefiltered environment");if(flat&&(H>W?H/4:W)*7.5>dev.limits.maxTextureDimension2D)throw Error("this environment is too large for the GPU as one texture");
  let to=environment?.float?"float":ktx2Target(k,{...has,bc6h},true),r;const other=environment&&(flat||layout==="atlas");
  decoding++;try{r=await(other?readEnvironment(pool,bytes,k,{layout:flat?"flat":"cube",to,own:x.own}):readKtx2(pool,bytes,k,{to,srgb,alpha:!x.opaque,mips,own:x.own}))}finally{decoding--;kick()}
  const format=hdr?to==="float"?"rgba16float":to?r.signed?"bc6h-rgb-float":"bc6h-rgb-ufloat":"rgb9e5ufloat":(to?{bc7:"bc7-rgba-unorm",astc:"astc-4x4-unorm",etc2:r.alpha?"etc2-rgba8unorm":"etc2-rgb8unorm"}[to]:"rgba8unorm")+(srgb?"-srgb":""),blocks=to&&to!=="float",n=other&&flat?1:other?6:faces,{width:w,height:h}=r.levels[0];
  checked(()=>{const texture=dev.createTexture({size:blocks?[w+3&~3,h+3&~3,n]:[w,h,n],mipLevelCount:r.levels.length,format,usage:TEX.sampled|TEX.dst|TEX.src});
   r.levels.forEach(({data,width,height,row},mipLevel)=>dev.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:row,rowsPerImage:data.length/row/n},[blocks?width+3&~3:width,blocks?height+3&~3:height,n]));pool.recycle(r.buffer);
   x.ok({width:W,height:H,format,path:"cpu",...hdr&&{hdr:true},...environment?{environment:{texture,size:other?r.size:W,levels:r.levels.length}}:{texture,faces}})},()=>[x])}
 async function ktx2(x,bytes){const k=parseKtx2(bytes);if(k.hdr||k.faces>1||x.light?.environment){if(x.tail)throw Error("only single pictures without HDR can be loaded in parts");return light(x,bytes,k,x.light)}const {W,H}=k,{srgb}=x,plain=(W|H)&3&&!x.tail&&(k.levels>1||!x.mips||Math.max(W,H)<4);let to=B8||x.tail?null:ktx2Target(k,has),half=0,p;
  // a file with one level: the encoder makes the others from half the pixels
  if(to&&x.mips&&k.levels===1&&Math.max(W,H)>4){if(ktx2Target(k,{[fmt]:true})===fmt){to=fmt;p=plan(W,H,true);half=p.lv[1].stride;encPipe(k.alpha&&!x.opaque?4:3).catch(()=>{});mipPipe().catch(()=>{})}else to=null}
  decoding++;let r;try{r=await readKtx2(pool,bytes,k,{to,srgb,alpha:!x.opaque,mips:x.mips,half,own:x.own})}finally{decoding--;kick()}
  // sides that aren't multiples of 4, which glTF doesn't allow, would be rounded up by compression: these stay pixels
  if(!to&&!plain){x.alpha=k.alpha&&!x.opaque;const l=r.levels[0];return pixels(x,{parts:[[0,l.data.subarray(0,l.row*H)]]},W,H,l.row,"cpu+gpu")}
  checked(()=>{const texture=dev.createTexture({size:[W,H],mipLevelCount:p?p.lv.length:r.levels.length,format:(to?{bc7:"bc7-rgba-unorm",astc:"astc-4x4-unorm",etc2:r.alpha?"etc2-rgba8unorm":"etc2-rgb8unorm"}[to]:"rgba8unorm")+(srgb?"-srgb":""),usage:TEX.sampled|TEX.dst|TEX.src});
   r.levels.forEach(({data,width,height,row},mipLevel)=>dev.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:row},to?[width+3&~3,height+3&~3]:[width,height]));pool.recycle(r.buffer);
   if(!p)return x.ok({texture,width:W,height:H,path:"cpu"});
   const b=held(heldSize(p,1));dev.queue.writeBuffer(b,0,r.half);
   ready({kind:"mips",first:1,img:{plan:p,out:texture,held:b,ok:x.ok,no:x.no,state:x.state,path:"cpu+gpu",j:{W,H}},j:{W:p.W,H:p.H},srgb,mips:true,alpha:k.alpha&&!x.opaque,opaque:x.opaque,no:x.no},"cpu+gpu").catch(x.no)},()=>[x])}
 let pngs=0,reading=0; // how many PNGs, and bytes of JPEGs, that workers have to read
 let warned=false;const warn=e=>{api.lastFallback=e.message;if(!warned&&!halted&&/HTTP|worker|WebAssembly/.test(e.message)){warned=true;console.warn("brb: the browser decodes the images,",e.message)}};
 async function start(x,bytes,mime){
  if(mime==="image/ktx2")return ktx2(x,bytes);
  if(!x.tail&&!wasmAllowed()){warn(Error("WebAssembly is not allowed here"));return onBrowser(x,bytes,mime)}
  if(mime==="image/jpeg"){if(x.tail)return onBrowser(x,bytes,mime);let j;try{j=parseJpeg(bytes)}catch(e){api.lastFallback=e.message}if(j){x.kind="jpeg";x.j=j;x.mips&&=Math.max(j.W,j.H)>4;if(!j.grey&&j.mw*j.mh*128>dev.limits.maxStorageBufferBindingSize)return onBrowser(x,bytes,mime);if(j.why){const {size}=j;reading+=size;return onCpu(x,j.why).finally(()=>{reading-=size})}
   // Workers start at once, so they are sooner done, unless each gets a lot to read. The GPU's many short steps take the same time for a small file as for many large ones, and its
   // shaders for that take long to compile: only warmup() asks for them. Almost empty files are nothing for it, flat areas are so regular that a decoder starting inside them never falls into step.
   // All files of a tick are counted before the first of them is given to either: both side by side took longer than one alone
   const {size}=j;reading+=size;try{await null;if(!old&&jpeg.readable(j)&&size>=j.blocks*2&&reading>pool.workers*readBytes&&size*EN+4096<dev.limits.maxStorageBufferBindingSize)return await ready(x,"gpu");return await onCpu(x)}finally{reading-=size}}}
  if(mime==="image/png"){let j;try{j=parsePng(bytes);if(j.raw+64>dev.limits.maxStorageBufferBindingSize)throw Error("PNG too large for the GPU")}catch(e){api.lastFallback=e.message;j=null}
   if(j){x.kind="png";x.j=j;x.alpha=j.alpha&&!x.opaque;if(x.own)j.own=bytes;j.parts=[];j.priority=x.priority;let some=false;decoding++;pngs++;await null;try{const pk=packing&&!x.tail&&!((j.W|j.H)&BS-1)&&(j.ct===2||j.ct===6);if(!x.tail)pipesFor({...x,j:{...j,packed:pk}}).catch(()=>{});
    // Strips let the GPU begin while the worker is still reading. With many images it has enough to do, and only large ones are worth the extra submissions
    const area=j.W*j.H,S=strips&&x.mips&&!x.tail&&area>=(pngs>2?2**21:2**19)?Math.max(64,Math.round((area<2**21?Math.max(2**18,area/4):2**20)/j.W/64)*64):0;
    // the first failure settles the load; what is still under way for it is dropped with its textures
    if(S){x.path="cpu+gpu";x.strips=Math.ceil(j.H/S);x.fail=e=>{x.no(e);x.dead=true};
     await inflater.inflate(j,(y,b,rows)=>{some=true;const s={kind:"strip",img:x,y,srgb:x.srgb,mips:true,red:x.red,alpha:x.alpha,opaque:x.opaque,no:x.fail,j:{W:j.W,H:rows,bpp:j.bpp,ct:j.ct,pal:j.pal,low:j.low,row:j.row,raw:j.row*rows,packed:pk,parts:[[0,b]]}};ready(s,"cpu+gpu").catch(x.fail)},pk,S);return}
    await inflater.inflate(j,(at,b)=>j.parts.push([at,b]),pk);j.packed=pk}
    // no worker, or a file that only the browser reads. Strips that are already on their way can't be taken back
    catch(e){if(some||x.tail)throw e;x.strips=0;warn(e);const b=e.back?.byteLength?new Uint8Array(e.back):bytes;if(!b.byteLength)throw e;x.j=null;return onBrowser(x,b,mime)}finally{decoding--;pngs--;kick()}return ready(x,"cpu+gpu")}}
  if(mime==="image/webp"){x.alpha=mayHaveAlpha(bytes,mime)&&!x.opaque;const v=gpuWebp&&!x.tail&&parseWebp(bytes);
   let j=v;
   if(v){const {z:c}=v,cap=c.length*2+4096;Object.assign(v,{z:null,parts:[],words:v.mw*v.mh*4+1+cap});coming.add(v);decoding++;const a=x.alpha;x.kind="vp8";x.j=v;x.alpha=false;x.path="cpu+gpu";x.pipes=await pipesFor(x);let y;
    const part=p=>{v.parts.push(p);if(!y){y={...x};y.no=e=>x.no(e);const g=groups.get("vp8");g?g.push(y):groups.set("vp8",[y])}kick()};
    // when finished files already wait for the GPU, the worker also does the GPU's part of the next
    try{j=await pool.run(()=>{const all=wave.reduce((n,k)=>n+(k.rows===k.j.mh&&!k.x.dead)*k.j.W*k.j.H,0)>=share,z=slice(all?bytes:c,x);return[all?{op:"webp",z}:{op:"vp8",z,mw:v.mw,mh:v.mh,cap,strip:16,hint:c.length*4},[z.buffer]]},null,c.length*8,part);if(j===true)return;coming.delete(v)}catch(e){if(!y)coming.delete(v);api.lastFallback=e.message;x.alpha=a;j=null;/* what comes back can be a copy of only the chunk */if(!bytes.byteLength&&e.back)bytes=new Uint8Array(e.back);if(y)y.dead=true}finally{decoding--;kick()}}
   try{if(!j){if(bytes[15]!==0x4c)pipesFor({...x,kind:"webp",j:{}}).catch(()=>{});const z=slice(bytes,x);decoding++;j=await pool.run({op:"webp",z},[z.buffer],bytes.length*8).finally(()=>{decoding--;kick()})}if(j.bpp)return await pixels(x,{parts:[[0,j.o]]},j.w,j.h,j.stride,"cpu+gpu");j.W=j.w;j.H=j.h;x.kind="webp";x.j=j;return await ready(x,"cpu+gpu")}catch(e){api.lastFallback=e.message;if(e.back)bytes=new Uint8Array(e.back)}}
  return onBrowser(x,bytes,mime)}
 // ---- first textures. What the shaders of a file aren't there for yet comes from the small encoder of first.js, and the good one replaces its blocks in the same texture once
 // nothing else is loading. known: the kinds of files whose shaders are there. Only a few images are uncompressed at a time, by their pixels: half of that ends when the browser's copy is gone, half when the GPU is done
 const first=quick&&!B8?firstEncoder({...ctx,fmt,redFormat,tb,image,output}):null,known=new Set(),turns=most=>{let used=0;const line=[],next=()=>{while(line.length&&(!used||used+line[0].n<=most)){const {n,go}=line.shift();used+=n;go()}};return{take:n=>new Promise(go=>{line.push({n,go});next()}),give:n=>{used-=n;next()}}},MOST=2**25,space=turns(MOST),again=turns(2**24);
 let warm=false,loads=0,behind=0,pictures=0,complete=Promise.resolve(),calm=[];const settle=()=>{if(!--loads)for(const go of calm.splice(0))go()},quiet=async()=>{while(loads&&!gone)await new Promise(go=>calm.push(go))};
 const kindOf=x=>x.red?"red":x.alpha?"alpha":"opaque";const compileFirst=()=>{first?.halve().catch(()=>{});first?.line("opaque").catch(()=>{})};if(early)compileFirst();
 async function quickly(x,blob,W,H){pictures++;await space.take(W*H);let im,t;
  // the way to the GPU takes long too, so an image goes there while the shaders are still being compiled
  try{const halve=first.halve(),line=first.line(kindOf(x));halve.catch(()=>{});line.catch(()=>{});im=await createImageBitmap(blob,{premultiplyAlpha:"none",colorSpaceConversion:"none"});if(im.width!==W||im.height!==H)throw Error("the browser reads another size");
   const next=f=>{if(halted)throw halted;return checked(f,()=>[x])};next(()=>{t=first.upload(im,plan(W,H,x.mips,null,x.red),x)});im.close();const h=await halve;next(()=>first.levels(t,h));const s=await line;const texture=next(()=>first.blocks(t,s));kick();return texture}
  finally{im?.close();if(t)first.end(t);const half=W*H/2,end=()=>{space.give(half);if(!--pictures){first.trim();if(!running){still?.destroy();still=null}}};space.give(half);im?dev.queue.onSubmittedWorkDone().then(end,end):end()}}
 // later: {wait(): before the work starts, put(texture): what to do with the better one}, for the three.js plugin
 async function improve(x,blob,mime,W,H,kind,texture,later){let off=false;const {put=async better=>{if(!off)checked(()=>{const e=dev.createCommandEncoder();for(let l=0;l<Math.min(texture.mipLevelCount,better.mipLevelCount);l++)e.copyTextureToTexture({texture:better,mipLevel:l},{texture,mipLevel:l},[Math.max(texture.width>>l,1)+3&~3,Math.max(texture.height>>l,1)+3&~3]);dev.queue.submit([e.finish()])},()=>[]);better.destroy()},wait}=later??{};
  // a texture that is gone doesn't need better blocks
  if(!later?.put){const {destroy}=texture;texture.destroy=()=>{off=true;destroy.call(texture)}}
  await wait?.();for(;;){await quiet();if(!wait){await dev.queue.onSubmittedWorkDone();await new Promise(go=>setTimeout(go,100))}await again.take(W*H);if(!loads||gone)break;again.give(W*H)}
  try{if(off||halted)return;const bytes=new Uint8Array(await blob.arrayBuffer()),r=await request(y=>start({...x,...y,own:true},bytes,mime).catch(y.no));known.add(kind);await put(r.texture);await dev.queue.onSubmittedWorkDone()}catch(e){api.lastFallback=e.message}finally{again.give(W*H)}}
 // Safari decodes one image after the other. For large sets, workers take less time, although the other shaders have to be compiled first
 const effort=(n,mime)=>mime==="image/jpeg"?n:n*2;
 // file: the whole file as a Blob, if `bytes` are only its beginning
 async function quickLoad(x,bytes,mime,kind,later,file){const [W,H]=imageSize(bytes,mime),n=effort(W*H,mime),usual=async()=>{if(file){x.own=true;bytes=new Uint8Array(await file.arrayBuffer())}return start(x,bytes,mime)};behind+=n;if(compiler){await new Promise(go=>setTimeout(go));if(behind>2**26)return usual().finally(()=>{behind-=n})}const blob=file?file.slice(0,file.size,mime):new Blob([unturned(bytes,mime)],{type:mime}),y={srgb:x.srgb,mips:x.mips&&!(mime==="image/jpeg"&&Math.max(W,H)<=4),red:x.red,opaque:x.opaque,alpha:!x.opaque&&mayHaveAlpha(bytes,mime)};let texture;
  try{texture=await quickly({...x,...y},blob,W,H)}catch{if(halted)throw halted;return usual()}finally{behind-=n}
  if(x.own)structuredClone(bytes.buffer,{transfer:[bytes.buffer]});if(later)later.queued=true;const job=improve({...y,alpha:undefined},blob,mime,W,H,kind,texture,later),all=complete;complete=all.then(()=>job);x.ok({texture,width:W,height:H,path:"browser"})}
 // The beginning of a file for the first way, which leaves the rest to the browser: that saves two copies of it on the page's thread. null: all of it is needed
 const HEAD=2**16,hasty=()=>!!first&&!warm,beginning=async(file,x)=>{if(file.size<=HEAD)return null;const b=new Uint8Array(await file.slice(0,HEAD).arrayBuffer()),mime=sniff(b);if(!/jpeg|png|webp/.test(mime)||!tellsAll(b,mime)||unturned(b,mime)!==b)return null;
  if(mime==="image/png"){const e=new Uint8Array(await file.slice(Math.max(HEAD,file.size-HEAD)).arrayBuffer());for(let i=e.indexOf(0x65);i>=0;i=e.indexOf(0x65,i+1))if(e[i+1]===0x58&&e[i+2]===0x49&&e[i+3]===0x66)return null}
  try{return fits(b,mime,file.size)||!kindFor(x,b,mime)?null:b}catch{return null}};
 // null: a file for the usual way
 const kindFor=(x,bytes,mime)=>{if(!first||warm||!/jpeg|png|webp/.test(mime))return null;try{const [W,H]=imageSize(bytes,mime),k=[mime,layoutOf(bytes,mime),x.red,!x.opaque&&mayHaveAlpha(bytes,mime)].join();return W&&H&&W*H<=2**24&&!known.has(k)?k:null}catch{return null}};
 // when something was last loaded. While a model loads, three.js needs the page's queue for its own shaders
 // damaged headers are left to the decoders
 // an image that is larger than the GPU takes is drawn smaller, by the browser, with a whole multiple of 4 on its longer side. KTX2 files have blocks, which nothing here can make smaller
 const fits=(bytes,mime,length=bytes.length)=>{let s;try{s=imageSize(bytes,mime)}catch{return}const [w,h]=s,m=dev.limits.maxTextureDimension2D;if(upB(w)<=m&&upB(h)<=m)return;if(mime==="image/ktx2")throw Error(`${w}x${h} is larger than this GPU allows (${m})`);
  // a JPEG has at least a bit for each block of 64 pixels, and deflate makes at most 1032 bytes of one. Browsers take seconds for small files that claim more
  if(mime==="image/jpeg"&&w*h>length*512||mime==="image/png"&&w*h>(length+1)*8256)throw Error(`${w}x${h}, without enough data for it`);
  const k=(m&~3)/Math.max(w,h);return{resizeWidth:Math.max(1,Math.floor(w*k+1e-6)),resizeHeight:Math.max(1,Math.floor(h*k+1e-6)),resizeQuality:"high"}};
 const QUIET=8000,now=()=>performance.now();let used=-QUIET,gone=false;
 const api={format:fmt,block,
  /** used by virtual.js */
  internals:{hasty,dev,pool,compiler,ready,pixels,start,parse:parseJpeg,sniff,early:compileFirst},
  /** resolves when all textures loaded so far have their final quality */
  get complete(){return complete},
  /** {mime, width, height} from the header; mime is null if this loader does not read the format */
  info(bytes){const mime=sniff(bytes);if(!mime)return{mime,width:0,height:0};const [width,height]=imageSize(bytes,mime);return{mime,width,height}},
  /** source: JPEG, PNG, WebP or KTX2 file as bytes, Blob, Response or URL. srgb: true for baseColor/emissive, false for normal/ORM. Do not change bytes before it resolves.
   *  alpha: false if nobody reads the alpha channel. The texture is then opaque, and its colours come out better.
   *  transfer: true gives the bytes away, which saves a copy. They have to be a whole ArrayBuffer, which is empty afterwards. */
  async load(source,{mimeType,srgb=false,mips=true,transfer=!(source instanceof ArrayBuffer||ArrayBuffer.isView(source)),flipY,blocks,environment,channels=4,alpha=true,quick=true,later}={}){const red=channels===1&&!srgb&&!!redFormat;let file=null,bytes;
   if(quick&&hasty()){if(typeof source==="string"||source instanceof URL)source=await fetch(source);if(source instanceof Response&&source.ok)source=await source.blob();if(source instanceof Blob&&(bytes=await beginning(source,{red,opaque:!alpha})))file=source}
   bytes??=source instanceof Uint8Array?source:await bytesOf(source);const own=!file&&transfer&&bytes.length===bytes.buffer.byteLength,mime=sniff(bytes)??mimeType;if(!mime)return Promise.reject(Error("unknown image type"));if(isHdr(mime))return request(x=>hdr().then(h=>h.load(bytes,{mips,flipY,blocks,environment})).then(x.ok,x.no));const size=file?null:fits(bytes,mime);loads++;return request(x=>{const y={...x,srgb,mips,own,light:{mips,environment},red,opaque:!alpha},kind=quick&&!size?kindFor(y,bytes,mime):null;(size?onBrowser(y,bytes,mime,size):kind?quickLoad(y,bytes,mime,kind,later,file):file?file.arrayBuffer().then(b=>{y.own=true;return start(y,new Uint8Array(b),mime)}):start(y,bytes,mime)).catch(x.no)}).finally(settle)},
  /** A first look without any shader: a small version of an image as rgba8unorm with mipmaps, made by the workers, while load() still waits for its
   *  shaders. A quarter of the width and height, or all of it below 1024 pixels. {texture, width, height} */
  async small(source,{srgb=false}={}){const bytes=source instanceof Uint8Array?source:await bytesOf(source),mime=sniff(bytes);let r,w,h;
   try{if(mime==="image/jpeg"){const j=parseJpeg(bytes),mw=j.mw,wide=mw*j.hx*2,high=j.mh*j.vy*2,z=bytes.slice();w=j.W>>2;h=j.H>>2;if(j.why&&j.why!=="progressive"||Math.max(j.W,j.H)<1024||!w||!h)throw 0;
     r=await pool.run({op:"small",z,w:j.W,h:j.H,row:mw*j.NB,wide,high,index:Math.ceil(mw*j.hx/16+1)*j.mh*j.vy*3*(j.why?64:3)},[z.buffer],bytes.length*2)}
    else if(mime==="image/png"){const j=parsePng(bytes);w=j.W>>2;h=j.H>>2;if(j.ct===3||j.low||Math.max(j.W,j.H)<1024||!w||!h)throw 0;const z=bytes.slice(),cuts=j.idat.flatMap(x=>[x.byteOffset-bytes.byteOffset,x.byteOffset-bytes.byteOffset+x.length]);
     r=await pool.run({op:"small",png:true,z,cuts,bytes:j.size,w:j.W,h:j.H,bpp:j.bpp},[z.buffer],bytes.length)}}catch{r=null}
   const TEX=globalThis.GPUTextureUsage,make=n=>dev.createTexture({size:[w,h],mipLevelCount:n,format:srgb?"rgba8unorm-srgb":"rgba8unorm",usage:TEX.TEXTURE_BINDING|TEX.COPY_DST|TEX.RENDER_ATTACHMENT}),count=()=>1+Math.floor(Math.log2(Math.max(w,h)));
   if(r){const n=count(),texture=make(n);for(let l=0,at=0;l<n;l++){const a=Math.max(1,w>>l),b=Math.max(1,h>>l);const own=a*b*4;dev.queue.writeTexture({texture,mipLevel:l},r.subarray(at,at+own),{bytesPerRow:a*4,rowsPerImage:b},[a,b]);at+=own}return{texture,width:w,height:h}}
   const o={premultiplyAlpha:"none",colorSpaceConversion:"none"},whole=await createImageBitmap(new Blob([unturned(bytes,mime)],{type:mime}),o),k=Math.max(whole.width,whole.height)<1024?1:4;w=Math.max(1,Math.round(whole.width/k));h=Math.max(1,Math.round(whole.height/k));const n=count(),texture=make(n);
   let last=whole;for(let l=0;l<n;l++){const a=Math.max(1,w>>l),b=Math.max(1,h>>l),s=a===last.width&&b===last.height?last:await createImageBitmap(last,{...o,resizeWidth:a,resizeHeight:b,resizeQuality:"high"});dev.queue.copyExternalImageToTexture({source:s},{texture,mipLevel:l},[a,b]);if(s!==last){last.close();last=s}}last.close();return{texture,width:w,height:h}},
  /** Compresses an ImageBitmap, or level 0 of an rgba8unorm or rgba8unorm-srgb texture with COPY_SRC. Both stay as they are. Options and result are those of load() */
  compress(texture,{srgb=false,channels=4,alpha=true}={}){const {width:W,height:H}=texture;return request(x=>{const y={...x,srgb,mips:true,red:channels===1&&!srgb&&!!redFormat,opaque:!alpha,alpha};pixels(y,texture instanceof GPUTexture?{im:{texture,close(){}}}:{im:texture,keep:true},W,H,W*4+255&~255,"texture").catch(x.no)})},
  /** compile what .hdr and .exr files need, and with environment: true the cube map for lighting */
  async warmupHdr(o){await(await hdr()).warmup(o)},
  /** For Safari: compiles what models need, the most common first and little at once, and only while nothing is loading. warmup() would hold up the first model there */
  async prepare(){const J=seeds.map(b=>{try{return parseJpeg(b)}catch{}}).filter(j=>j&&!j.why);
   for(const f of [()=>Promise.all([encPipe(3),mipPipe()]),...J.slice(0,1).flatMap(j=>[()=>jpeg.pipes(j,!old),()=>jpeg.pipes({...j,en:true,by:tokens},false)]),()=>png.rowsPipe("words"),...J.slice(1).map(j=>()=>jpeg.pipes(j,!old)),()=>png.rowsPipe("any"),()=>encPipe(4)]){while(!gone&&now()-used<QUIET)await new Promise(r=>setTimeout(r,500));if(gone)return;await f()}},
  /** compile everything and start the workers ahead of the first load, by loading tiny images */
  async warmup(){const one=(b,srgb)=>api.load(b,{srgb,quick:false}).then(r=>r.texture.destroy());
   // most models need the shaders of the first image, so the others don't compete with them. Real images ask for what they need themselves
   await Promise.all([pool.all(),one(seeds[0],true)]);await Promise.all([...["any","words",...(packing?["packed"]:[])].map(png.rowsPipe),...old?[]:seeds.slice(0,3).map(b=>jpeg.pipes(parseJpeg(b),true))]);await Promise.all(seeds.flatMap(b=>[one(b,true),one(b,false)]));
   const jpegs=[seeds[0],seeds[2]].map(z=>{const j=parseJpeg(z);return{op:tokens?"tokens":"jpeg",z,blocks:j.blocks,row:j.mw*j.NB}}),p=parsePng(seeds[3]),jobs=[...jpegs,{op:"inflate",z:p.idat[0],size:p.raw,w:p.W,h:p.H,bpp:p.bpp},{op:"inflate",z:p.idat[0],size:p.raw,w:p.W,h:p.H,bpp:p.bpp,pack:p.bpp>2&&!(p.W&3||p.H&3)},{op:"webp",z:seeds[4]},...[parseWebp(seeds[4])].filter(Boolean).map(({z,mw,mh})=>({op:"vp8",z,mw,mh,cap:z.length*2+4096,strip:1e9})),...jpegs.map(x=>{const j=parseJpeg(x.z),wide=j.mw*j.hx*2,high=j.mh*j.vy*2;return{...x,op:"open",file:-1,wide,high,index:4096,NB:j.NB}})];
   const all=ms=>Promise.all(Array.from({length:pool.workers},()=>pool.run({op:"prime",jobs,ms})));await all(25);await all(3);api.lastFallback=undefined;warm=true},
  /** frees the scratch memory; happens by itself `trimAfter` ms after the last batch */
  trim(){if(running||groups.size||wave.length)return;planes.drop();coded.drop();bufs.forEach(b=>b.destroy());bufs.clear();first?.trim();still?.destroy();still=null;stage.forEach(b=>b.destroy());stage.length=0;for(const h of helds.values())h.forEach(t=>t.destroy());helds.clear();pool.trim()},
  dispose(){if(gone)return;gone=true;halt(Error("the texture loader was disposed"));groups.clear();wave.length=0;compiler?.stop();hdrs?.then(h=>h.dispose());clearTimeout(timer);planes.drop();coded.drop();if(!given)pool.dispose();first?.trim();bufs.forEach(b=>b.destroy());bufs.clear();still?.destroy();still=null;tb.destroy();none.destroy();ch.port1.close()}};return api}
