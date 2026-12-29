// three.js: a GLTFLoader plugin that compresses JPEG, PNG and WebP textures on the GPU while loading, and reads those in KTX2 files.
//   new GLTFLoader().register(compressedTextures(renderer))
import {Cache,CompressedCubeTexture,CompressedTexture,CubeReflectionMapping,DataTexture,ExternalTexture,LinearFilter,LinearMipmapLinearFilter,LinearSRGBColorSpace,Loader,LoaderUtils,EquirectangularReflectionMapping,R11_EAC_Format,RED_RGTC1_Format,RGB_BPTC_UNSIGNED_Format,RGBA_ASTC_4x4_Format,RGBA_ASTC_8x8_Format,RGBA_BPTC_Format,RGBA_ETC2_EAC_Format,RGB_ETC2_Format,Texture} from "three";
import {createTextureLoader,requiredFeatures,requiredLimits,workerPool} from "./index.js";
import {firstEncoder} from "./first.js";
import {unturned} from "./size.js";
import {isKtx2,parseKtx2,ktx2Target,readKtx2} from "./ktx2.js";
import {hdrTexture} from "./ktx2-three.js";

/** A texture of WebGPURenderer. Clones share the GPU texture; it is freed when all that were rendered are disposed, and can't be used again then. */
export class GPUCompressedTexture extends ExternalTexture{
 constructor(gpu,width,height){super();if(gpu){this.shared={gpu,users:new Set()};this.image={width,height}}}
 // three.js reads this when it first renders with the texture
 get sourceTexture(){this.shared?.users.add(this);this.shared?.shown?.();return this.shared?.gpu??null}
 set sourceTexture(_){}
 copy(from){Texture.prototype.copy.call(this,from);this.shared=from.shared;return this}
 dispose(){super.dispose();const {users,gpu}=this.shared;if(users.delete(this)&&!users.size){this.shared.gone=true;this.shared.shown?.();gpu.destroy()}}
 /** another GPU texture in place of the present one, for all clones. three.js takes it with the next frame */
 replace(gpu){const {shared}=this;if(shared.gone)return gpu.destroy();const old=shared.gpu,users=[...shared.users];shared.gpu=gpu;
  // three.js only accepts a new one after it has let go of the old one
  for(const t of users){Texture.prototype.dispose.call(t);t.needsUpdate=true}old.destroy()}
}

/** The same for WebGL, where three.js uploads the blocks */
class FirstTexture extends CompressedTexture{
 constructor(...a){super(...a);this.shared={users:new Set([this])};this.onUpdate=()=>this.shared.shown?.()}
 copy(from){super.copy(from);this.shared=from.shared;this.shared.users.add(this);return this}
 // the garbage collector may have textures that nobody uses any more once the better blocks are there
 replace({mipmaps,format}){const {shared}=this;for(const t of shared.users){t.dispose();t.mipmaps=mipmaps;t.format=format;t.needsUpdate=true}shared.users=new Set()}
}

// WebGL has no access to WebGPU textures: the blocks take a detour through memory and become an ordinary CompressedTexture
async function readBack(dev,tex,format,B,Type=CompressedTexture){
 const red={"bc4-r-unorm":RED_RGTC1_Format,"eac-r11unorm":R11_EAC_Format}[tex.format],S=red?8:16;
 const levels=[];let size=0;for(let l=0;l<tex.mipLevelCount;l++){const width=Math.max(1,tex.width>>l),height=Math.max(1,tex.height>>l),w=Math.ceil(width/B),h=Math.ceil(height/B),row=w*S+255&~255;levels.push({width,height,w,h,row,at:size});size+=row*h}
 const b=dev.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),e=dev.createCommandEncoder();
 levels.forEach((l,i)=>e.copyTextureToBuffer({texture:tex,mipLevel:i},{buffer:b,offset:l.at,bytesPerRow:l.row},[l.w*B,l.h*B]));dev.queue.submit([e.finish()]);tex.destroy();await b.mapAsync(GPUMapMode.READ);
 const all=new Uint8Array(b.getMappedRange()),mips=levels.map(({width,height,w,h,row,at})=>{const n=w*S,data=new Uint8Array(n*h);if(n===row)data.set(all.subarray(at,at+n*h));else for(let y=0;y<h;y++)data.set(all.subarray(at+y*row,at+y*row+n),y*n);return{data,width,height}});
 b.destroy();const t=new Type(mips,mips[0].width,mips[0].height,red??format);t.needsUpdate=true;return t}

// Counts the shaders that three.js is compiling on this device
const watched=new WeakMap();
function watch(dev){if(watched.has(dev))return watched.get(dev);let n=0;const real=dev.createRenderPipelineAsync.bind(dev);
 dev.createRenderPipelineAsync=async d=>{n++;try{return await real(d)}finally{n--}};const count=()=>n;watched.set(dev,count);return count}

const APPLE=/^Apple/.test(globalThis.navigator?.vendor??"");
const PHONE=/Android|Mobile/.test(globalThis.navigator?.userAgent??"");
const early=l=>{if(!APPLE)return l.warmup().catch(()=>{});l.internals.pool.start().catch(()=>{});return l.prepare().catch(()=>{})};
const FORMATS={bc7:RGBA_BPTC_Format,astc4x4:RGBA_ASTC_4x4_Format,astc8x8:RGBA_ASTC_8x8_Format};
/** {load(bytes, {srgb}): Promise<Texture>, loader}, or null where the browser or the GPU can't do it */
async function connect(renderer,options,pool){
 if(!globalThis.navigator?.gpu)return null;
 if(renderer.isWebGPURenderer){await renderer.init();const {backend}=renderer;
  if(backend.isWebGPUBackend){const f=backend.device.features;if(!f.has("texture-compression-bc")&&!f.has("texture-compression-astc"))return null;
   // Safari's GPU process crashed in about every second first visit with quick when another page with a large model had just been left, see MEASUREMENTS.md
   const loader=await createTextureLoader(backend.device,{...options,pool:pool()}),quick=options.quick&&!APPLE,soon=!APPLE&&options.quick!==false,compiling=soon&&watch(backend.device);
   const small=async(bytes,o)=>{const {width,height}=loader.info(bytes);return new GPUCompressedTexture((await loader.small(bytes,o)).texture,width,height)};
   const E=soon&&!quick&&firstEncoder(backend.device,loader.format),first=E&&(async(b,o)=>{const {texture,width,height}=await E.load(b,o);return new GPUCompressedTexture(texture,width,height)});
   const load=async(bytes,o)=>{const {texture,width,height,environment:q}=await loader.load(bytes,o),t=new GPUCompressedTexture(texture,width,height);
    if(q){const c=new GPUCompressedTexture(q.texture,q.size,q.size);c.isCubeTexture=true;c.mapping=CubeReflectionMapping;for(let l=0;l<q.levels;l++)c.mipmaps.push({width:q.size>>l,height:q.size>>l});return[t,c]}return t};return{loader,load,...soon&&{small:quick&&small,first,end:()=>E&&E.dispose(),compiling},device:backend.device,hdr:load,warmHdr:()=>loader.warmupHdr({environment:true})}}}
 const gl=renderer.getContext(),adapter=await navigator.gpu.requestAdapter();if(!adapter)return null;
 const can=(f,x)=>adapter.features.has("texture-compression-"+f)&&gl.getExtension(x),bc=can("bc","EXT_texture_compression_bptc"),astc=can("astc","WEBGL_compressed_texture_astc");
 const format=options.format??(options.block==="8x8"||!bc?"astc":"bc7");if(!(format==="bc7"?bc:astc))return null;
 const dev=await adapter.requestDevice({requiredFeatures:requiredFeatures(adapter),requiredLimits:requiredLimits(adapter)}),loader=await createTextureLoader(dev,{...options,format,pool:pool()});
 const block=loader.block==="8x8"?8:4,f=FORMATS[format==="bc7"?"bc7":"astc"+loader.block];
 // ASTC HDR: WebGPU makes the blocks but can't use them, WebGL can, where the GPU has the HDR profile
 const hdr=format!=="bc7"&&!gl.getExtension("WEBGL_compressed_texture_astc").getSupportedProfiles().includes("hdr")?null:async(bytes,o)=>{const {levels,environment:q}=await loader.load(bytes,{...o,blocks:true}),F=format==="bc7"?RGB_BPTC_UNSIGNED_Format:RGBA_ASTC_4x4_Format,t=new CompressedTexture(levels,levels[0].width,levels[0].height,F);t.needsUpdate=true;
  if(q){const c=new CompressedCubeTexture(q.faces.map(m=>({width:q.size,height:q.size,mipmaps:m})),F);c.needsUpdate=true;return[t,c]}return t};
 const red=gl.getExtension(format==="bc7"?"EXT_texture_compression_rgtc":"WEBGL_compressed_texture_etc");
 const E=!APPLE&&options.quick!==false&&firstEncoder(dev,format);
 return{loader,device:dev,...E&&{compiling:()=>0,end:()=>E.dispose(),first:async(b,o)=>readBack(dev,(await E.load(b,o)).texture,FORMATS[format==="bc7"?"bc7":"astc4x4"],4,FirstTexture)},hdr,warmHdr:()=>hdr&&loader.warmupHdr({environment:true,blocks:true}),load:async(bytes,o)=>readBack(dev,(await loader.load(bytes,red?o:{...o,channels:4})).texture,f,block)}}
// A KTX2 file whose blocks three.js takes as they are, for WebGL, for pages without WebGPU, and for pictures that are both colour and data. pool: for its worker.
// null: the texture loader has to do more with it, if more() finds one
async function ktx2(renderer,pool,bytes,{alpha,transfer},more){const k=parseKtx2(bytes);if(k.hdr||k.faces>1)throw Error("a glTF file can't use HDR pictures and cube maps");if(renderer.isWebGPURenderer)await renderer.init();
 const has={};for(const [f,feature,x] of [["bc7","bc","EXT_texture_compression_bptc"],["astc","astc","WEBGL_compressed_texture_astc"],["etc2","etc2","WEBGL_compressed_texture_etc"]])has[f]=renderer.isWebGPURenderer?!!renderer.hasFeature("texture-compression-"+feature):!!renderer.getContext().getExtension(x);
 const lone=k.levels===1&&Math.max(k.W,k.H)>4;let to=ktx2Target(k,has);
 // sides that aren't multiples of 4 stay as they are only without compression
 if(!((k.W|k.H)&3)&&(!to||lone||renderer.isWebGPURenderer)&&await more())return null;if(lone&&k.kind>=5)to=null;
 const {levels,alpha:a}=await readKtx2(pool,bytes,k,{to,alpha,own:transfer&&bytes.length===bytes.buffer.byteLength});
 if(to){const t=new CompressedTexture(levels,k.W,k.H,{bc7:RGBA_BPTC_Format,astc:RGBA_ASTC_4x4_Format,etc2:a?RGBA_ETC2_EAC_Format:RGB_ETC2_Format}[to]);if(lone)t.minFilter=LinearFilter;t.needsUpdate=true;return t}
 // pixels, without what fills up the last blocks
 const mips=levels.map(({data,width,height,row})=>{const n=width*4,d=new Uint8Array(n*height);for(let y=0;y<height;y++)d.set(data.subarray(y*row,y*row+n),y*n);return{data:d,width,height}});
 const t=new DataTexture(mips[0].data,k.W,k.H);if(mips.length>1)t.mipmaps=mips;t.generateMipmaps=mips.length===1;t.magFilter=LinearFilter;t.minFilter=LinearMipmapLinearFilter;t.needsUpdate=true;return t}
// the latest connection of each renderer, shared by the glTF plugin and the HDR loader
// and by all plugins with the same options. get(): the connection, a new one after the GPU was lost, or null. The last user's dispose() ends it
const links=new WeakMap();
function link(renderer,options){let all=links.get(renderer);if(!all)links.set(renderer,all=new Map());
 const key=!options?[...all.keys()].at(-1)??"{}":Object.values(options).some(x=>typeof x==="function")?Symbol():JSON.stringify(options);let l=all.get(key);
 if(!l){let p,workers;const pool=()=>workers??=workerPool(options),open=()=>{const mine=p=connect(renderer,options??{},pool).then(g=>{g?.device.lost.then(()=>{if(p===mine&&!renderer.isWebGPURenderer)p=null});return g},e=>{console.warn("compressedTextures: off,",e.message??e);return null});return mine};
  l={users:0,pool,get:()=>p??open(),async close(){if(--l.users)return;all.delete(key);const g=await p;g?.end?.();g?.loader.dispose();workers?.dispose();if(!renderer.isWebGPURenderer)g?.device.destroy()}};all.set(key,l)}
 l.users++;let on=true;return{renderer,get:()=>on?l.get():Promise.resolve(null),pool:l.pool,on:()=>on,close:async()=>{if(on){on=false;await l.close()}}}}

/**
 * Takes the place of HDRLoader and EXRLoader: new CompressedHDRLoader(renderer).loadAsync("sky.hdr"). The texture is BC6H, ASTC HDR (WebGL) or, with WebGPU
 * on devices without BC6H, RGB9E5. Files and devices it can't handle go to the loaders of three.js. mips: off as in those, because they show a seam in
 * equirectangular images. KTX2 files with HDR pictures or cube maps go to the GPU as they are, or with their blocks converted, also without WebGPU. They keep their own
 * levels and orientation.
 */
export class CompressedHDRLoader extends Loader{
 constructor(renderer,{manager,mips=false}={}){super(manager);this.mips=mips;this.link=link(renderer);this.link.get().then(g=>g?.warmHdr()).catch(()=>{})}
 load(url,onLoad,onProgress,onError){(async()=>{const full=LoaderUtils.resolveURL(url,this.path),bytes=await(await request(full,this)).arrayBuffer();return this.parse(bytes)})().then(onLoad,onError??(e=>console.error(e)))}
 /** frees workers and memory, unless a plugin of the same renderer still needs them. Later files go to the loaders of three.js */
 dispose(){return this.link.close()}
 /** ArrayBuffer of a .hdr, .exr or .ktx2 file -> Promise<Texture> */
 parse(buffer){const b=new Uint8Array(buffer);return isKtx2(b)?hdrTexture(this.link.renderer,this.link.pool(),b):this.read(buffer,false).then(x=>x[0])}
 /**
  * {background, environment} of a .hdr or .exr file: the picture, and a cube map for scene.environment that is already blurred for every roughness, which
  * three.js otherwise does in its first frame. Where the loader can't make one, environment is the picture as well.
  * A prefiltered environment in a KTX2 file is both.
  */
 async loadEnvironmentAsync(url){const full=LoaderUtils.resolveURL(url,this.path);return this.parseEnvironment(await(await request(full,this)).arrayBuffer())}
 async parseEnvironment(buffer){if(isKtx2(new Uint8Array(buffer))){const t=await this.parse(buffer);return{background:t,environment:t}}const [background,cube]=await this.read(buffer,true);background.mapping=EquirectangularReflectionMapping;return{background,environment:cube??background}}
 async read(buffer,environment){const gpu=await this.link.get();let t,c;
  if(gpu?.hdr)try{t=await gpu.hdr(new Uint8Array(buffer),{mips:this.mips,flipY:true,environment});if(environment)[t,c]=t}catch(e){console.warn("CompressedHDRLoader: left to three.js,",e.message??e)}
  if(!t){const exr=new Uint8Array(buffer,0,1)[0]!==0x23,M=exr?await import("three/addons/loaders/EXRLoader.js"):await import("three/addons/loaders/HDRLoader.js"),d=new M[exr?"EXRLoader":"HDRLoader"]().parse(buffer);t=new DataTexture(d.data,d.width,d.height,d.format,d.type);t.flipY=!exr;t.generateMipmaps=this.mips;t.needsUpdate=true}
  t.colorSpace=LinearSRGBColorSpace;t.magFilter=LinearFilter;t.minFilter=this.mips?LinearMipmapLinearFilter:LinearFilter;
  if(c){c.isPMREMTexture=true;c.colorSpace=LinearSRGBColorSpace;c.magFilter=LinearFilter;c.minFilter=LinearMipmapLinearFilter;c.generateMipmaps=false;c.name="PMREM"}return[t,c]}
}

// a download with the settings of a three.js loader, seen by its LoadingManager. One arrayBuffer() instead of FileLoader's many small pieces
async function request(url,{manager,requestHeader,withCredentials}){manager.itemStart(url);
 try{const r=await fetch(manager.resolveURL(url),{headers:requestHeader,credentials:withCredentials?"include":"same-origin"});if(!r.ok)throw Error(url+": HTTP "+r.status);return r}
 catch(e){manager.itemError(url);throw e}finally{manager.itemEnd(url)}}

// indices of the images that hold colours, and of those that hold data (normals, roughness ...). more: images of which materials read more than red. alpha: images whose
// alpha is read. Opaque materials ignore the alpha of their colour, as glTF asks for
const RED=/^(occlusion|clearcoat|transmission|iridescence)Texture$/,NO_ALPHA=/^(normal|occlusion|emissive|metallicRoughness|clearcoat|clearcoatRoughness|clearcoatNormal|transmission|thickness|iridescence|iridescenceThickness|anisotropy|sheenColor|specularColor|diffuseTransmissionColor)Texture$/;
function uses(json){const colour=new Set(),data=new Set(),more=new Set(),alpha=new Set(),basis=new Set(),image=t=>t.extensions?.KHR_texture_basisu?.source??t.extensions?.EXT_texture_webp?.source??t.source;
 for(const t of json.textures??[]){const i=t.extensions?.KHR_texture_basisu?.source;if(i!==undefined)basis.add(i)}
 const visit=(o,opaque)=>{for(const [k,v] of Object.entries(o)){if(!v||typeof v!=="object")continue;if(/texture$/i.test(k)&&v.index!==undefined&&json.textures?.[v.index])(/color|emissive|diffuseTexture$|specularGlossiness/i.test(k)?colour:data).add(image(json.textures[v.index]));if(/texture$/i.test(k)&&v.index!==undefined&&json.textures?.[v.index]&&!RED.test(k))more.add(image(json.textures[v.index]));if(/texture$/i.test(k)&&v.index!==undefined&&json.textures?.[v.index]&&!(NO_ALPHA.test(k)||opaque&&/^(baseColor|diffuse)Texture$/.test(k)))alpha.add(image(json.textures[v.index]));visit(v,opaque)}};
 for(const m of json.materials??[])visit(m,(m.alphaMode??"OPAQUE")==="OPAQUE");return{colour,data,more,alpha,basis,image}}

/**
 * Plugin for GLTFLoader.register(). renderer: WebGPURenderer or WebGLRenderer. options: those of createTextureLoader().
 * The first model of a page doesn't wait for the shaders of the loader: a small encoder compresses its textures, and the loader does it better after the first picture.
 * quick: false waits instead, as Safari always does. true (WebGPU only) starts with textures in a quarter of their size.
 * KTX2 textures need neither a KTX2Loader nor WebGPU. Anything else it can't handle (AVIF, images under 64 pixels, no WebGPU) is left to three.js.
 */
export function compressedTextures(renderer,options={}){
 const conn=link(renderer,options),ready=conn.get();let warm=false,busy=0,over=false,warming,complete=Promise.resolve();
 // the shaders of the loader would only hold up the first picture, so they come after it, or now if nothing gets loaded
 const soon=g=>{if(!warming&&!busy&&!over)warming=Promise.resolve(early(g.loader)).then(()=>{warm=true})};
 ready.then(g=>{if(!g)return;if(g.compiling){if(g.small)g.loader.internals.pool.start().catch(()=>{});if(g.small||!PHONE)setTimeout(()=>soon(g),g.small?50:1500)}else early(g.loader)});
 // the better texture, once the first one has been drawn. If nobody draws, after three seconds. A few at a time, so that few exist twice
 let going=0;const line=[],go=()=>{while(going<4&&line.length){going++;line.shift()()}};
 async function finish(gpu,t,bytes,o){const {shared}=t,wait=ms=>new Promise(r=>setTimeout(r,ms));
  try{await Promise.race([new Promise(r=>{shared.shown=r}),wait(3000)]);delete shared.shown;do await wait(16);while(gpu.compiling());await gpu.device.queue.onSubmittedWorkDone();if(shared.gone)return;
   await new Promise(r=>{line.push(r);go()});try{if(shared.gone)return;if(gpu.first&&!t.isExternalTexture)t.replace(await gpu.load(bytes,o));else t.replace((await gpu.loader.load(bytes,o)).texture)}finally{going--;go()}}finally{busy--;soon(gpu)}}
 let begun=null;
 async function make(json,index,use,read){const basis=use.basis.has(index),mine=basis&&(!renderer.isWebGPURenderer||mixed(use,index));
  // what WebGL can use as it is doesn't have to wait for a WebGPU device
  let gpu=mine?null:await conn.get();if(!gpu&&!basis||over)return null;const def=json.images[index];
  try{const [bytes,transfer]=await read(def),{mime,width,height}=gpu?gpu.loader.info(bytes):{mime:"image/ktx2"};if(!basis&&(!mime||Math.max(width,height)<64))return null;
   const o={srgb:use.colour.has(index),channels:use.data.has(index)&&!use.more.has(index)?1:4,alpha:use.alpha.has(index)||!(use.colour.has(index)||use.data.has(index)),transfer};let t;
   if(basis)t=await ktx2(renderer,conn.pool(),bytes,o,async()=>mixed(use,index)?null:gpu??=await conn.get())??await gpu.load(bytes,o);
   else if(gpu.compiling&&!warm&&(gpu.small||width*height<=2**24)){busy++;try{t=await(gpu.small?gpu.small(bytes,o):gpu.first(new Blob([unturned(bytes,mime)],{type:mime}),{...o,size:[width,height]}))}catch(e){busy--;soon(gpu);if(gpu.small)throw e}}
   if(!t)t=await gpu.load(bytes,o);else if(t.shared&&!basis){const all=complete,mine=finish(gpu,t,bytes,o).catch(e=>console.warn("compressedTextures: isn't compressed any better,",e.message??e));complete=all.then(()=>mine)}
   Object.assign(t.userData,def.extras,{mimeType:mime});return t}
  catch(e){console.warn(basis?"compressedTextures: a KTX2 texture can't be read,":"compressedTextures: left to three.js,",def.uri??def.name??index,e.message??e);return null}}
 // images used both as colour and as data are left to three.js, which can view one texture both ways
 const mixed=(use,i)=>use.colour.has(i)&&use.data.has(i),stock=(use,i)=>mixed(use,i)&&!use.basis.has(i);
 const plugin=parser=>{const {json}=parser,own=begun??new Map();let use;
  const read=async({bufferView,uri})=>{
   if(bufferView!==undefined){const v=json.bufferViews[bufferView];return[new Uint8Array(await parser.getDependency("buffer",v.buffer),v.byteOffset??0,v.byteLength),false]}
   const o=parser.options,url=LoaderUtils.resolveURL(uri,o.path);if(Cache.enabled)return[new Uint8Array(await new Promise((ok,no)=>parser.fileLoader.load(url,ok,undefined,no))),false];
   return[new Uint8Array(await(await request(url,o)).arrayBuffer()),true]};
  // under this name it takes the place of three.js's own plugin for KTX2, which stops without a KTX2Loader, and comes before that for WebP
  return{name:"KHR_texture_basisu",loadTexture(index){const def=json.textures[index];use??=uses(json);const image=use.image(def);
   if(image===undefined||def.extensions?.EXT_texture_avif)return null;const {uri}=json.images[image];
   const basis=use.basis.has(image);if(uri&&parser.options.manager.getHandler(uri)!==null&&!basis&&!def.extensions?.EXT_texture_webp)return null;
   let t=own.get(image);if(!t)own.set(image,t=stock(use,image)?Promise.resolve(null):make(json,image,use,read));
   // three.js finds the image in its cache, and applies sampler and name as usual
   return t.then(t=>{if(t)parser.sourceCache[image]??=Promise.resolve(t);
    // what can't be read: a KTX2Loader if there is one, then the other version of the picture that a file may have
    else if(basis){if(parser.options.ktx2Loader)return parser.loadTextureImage(index,image,parser.options.ktx2Loader);if(def.source===undefined)throw Error("the KTX2 texture "+(uri??index)+" can't be read");return parser.loadTextureImage(index,def.source,parser.textureLoader)}
    return parser.loadTextureImage(index,image,parser.textureLoader)})}}};
 /**
  * Like loader.loadAsync(url), for GLB files: textures are decoded while the rest of the file still downloads. loader: the GLTFLoader this
  * plugin is registered with. onProgress gets {loaded, total}. Other files are loaded as usual.
  */
 plugin.load=async(loader,url,onProgress)=>{const {manager}=loader,full=LoaderUtils.resolveURL(url,loader.path),path=loader.resourcePath||(loader.path?LoaderUtils.resolveURL(LoaderUtils.extractUrlBase(url),loader.path):LoaderUtils.extractUrlBase(url));
  manager.itemStart(url);
  try{const r=await request(full,loader),in_=r.body.getReader();let size=+r.headers.get("content-length")||2**20,all=new Uint8Array(size),n=0,todo=null,next=20,own=null;
   const grow=m=>{const b=new Uint8Array(m);b.set(all.subarray(0,n));all=b},u32=p=>all[p]|all[p+1]<<8|all[p+2]<<16|all[p+3]<<24>>>0;
   for(;;){const {done,value}=await in_.read();if(done)break;if(n+value.length>all.length)grow(Math.max(n+value.length,all.length*2));all.set(value,n);n+=value.length;
    if(!todo&&n>=next){if(u32(0)!==0x46546c67)next=Infinity;
     else if(next===20){size=u32(8)>>>0;if(size>all.length&&size<2**31)grow(size);next=28+(u32(12)>>>0)}
     if(todo===null&&next>20&&n>=next){todo=[];own=new Map();const json=JSON.parse(new TextDecoder().decode(all.subarray(20,next-8))),use=uses(json);
      if(!json.buffers?.[0]?.uri)for(const t of json.textures??[]){const i=use.image(t),v=json.bufferViews?.[json.images?.[i]?.bufferView];if(!v||v.buffer||t.extensions?.EXT_texture_avif||own.has(i))continue;
       if(stock(use,i)){own.set(i,Promise.resolve(null));continue}const from=next+(v.byteOffset??0);let go,fail;const there=new Promise((ok,no)=>{go=ok;fail=no});own.set(i,make(json,i,use,()=>there));todo.push({from,to:from+v.byteLength,go,fail})}
      todo.sort((a,b)=>b.to-a.to)}}
    while(todo?.length&&todo.at(-1).to<=n){const t=todo.pop();t.go([all.subarray(t.from,t.to),false])}
    onProgress?.({loaded:n,total:size})}
   todo?.forEach(t=>t.fail(Error("file ends early")));
   return await new Promise((ok,no)=>{begun=own;try{loader.parse(n===all.length?all.buffer:all.buffer.slice(0,n),path,ok,no)}finally{begun=null}})
  }catch(e){manager.itemError(url);throw e}finally{manager.itemEnd(url)}};
 /** resolves when all textures loaded so far have their final quality. Draw again then, unless you draw all the time */
 Object.defineProperty(plugin,"complete",{get:()=>complete});
 /** frees the workers and the memory for loading once no other plugin or HDR loader of this renderer needs them. Loaded textures stay, and those that still get better do so first. Later models are left to three.js */
 plugin.dispose=async()=>{over=true;await complete;await conn.close()};
 /** resolves to the texture loader, or null if textures are left to three.js */
 plugin.ready=ready.then(x=>x?.loader??null);return plugin}
