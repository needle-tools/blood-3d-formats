// glTF 2.0 straight to WebGPU. gltf.wasm (Blood) turns the JSON into a flat plan, see plan.blood; geometry goes to the GPU as it is; images through
// the texture loader. Everything that can start at the same time does.
import {createTextureLoader,preload,requiredFeatures,requiredLimits} from "./textures/index.js";
import {unturned} from "./textures/size.js";
import {registerExtension,registered,named,open} from "./extensions.js";
import {NONE,start,planOf,parts,reader,patch,measure,filler} from "./plan.js";
import {vertex,fragment,HOLES,OUTPUT,OUTPUT_PLAIN,HALF,DFG} from "./shader.js";
export {requiredFeatures,requiredLimits,registerExtension};

const OWN=1024,PLAIN=31,DEPTH="depth24plus",HDR="rgba16float",NOTES=["animation of something that isn't supported","iridescence","anisotropy","dispersion","diffuse transmission","specular glossiness","lights","sparse accessors","line loops and triangle fans","Draco or meshopt compression","instancing","a required extension","broken data","scattering inside of clear glass","more than 262144 parts","gaussian splats of another kind, shown as points"];
// workers and code are on their way before there is a device
if(globalThis.Worker&&globalThis.navigator?.gpu){preload();start.early();for(const f of [import("./textures/hdr.js"),import("./textures/env.js")])f.catch(()=>{})}
const TOPOLOGY=["point-list","line-list",,"line-strip","triangle-list","triangle-strip"];
const apple=/^Apple/.test(globalThis.navigator?.vendor??"");

/** What moves a vertex from rest with each joint: the first three rows of node * inverse bind matrix, once for every skin and not again for every vertex. Goes behind the plan */
function skeletons(p,read){const [,,nodesAt,,drawsAt,draws]=p,jointsAt=p[16],end=p[41]||p.length,all=new Map();let size=0;
 for(let i=0;i<draws;i++){const d=drawsAt+i*32;if(!(p[d+2]&8))continue;const joints=p.subarray(jointsAt+p[d+3],jointsAt+p[d+3]+p[d+23]),key=p[d+20]+":"+joints;let s=all.get(key);
  if(!s){all.set(key,s={joints,at:size,rest:p[d+20]===NONE?null:new Float32Array(read(p[d+20]*4,joints.length*64).buffer)});size+=joints.length*12}p[d+20]=end+s.at}
 const matrices=new Float32Array(size);
 return{length:size,matrices,update(f){for(const {joints,at,rest} of all.values())for(let j=0;j<joints.length;j++){const n=nodesAt+joints[j]*16,to=at+j*12;
  for(let r=0;r<3;r++)for(let c=0;c<4;c++)matrices[to+r*4+c]=rest?f[n+r]*rest[j*16+c*4]+f[n+4+r]*rest[j*16+c*4+1]+f[n+8+r]*rest[j*16+c*4+2]+f[n+12+r]*rest[j*16+c*4+3]:f[n+c*4+r]}}}}
/** places of instances: into the nodes that the plan has made for them, and into the box of the model */
function crowd(p,f,c,nodesAt,within){const [node,n,tb,ta,ts,rb,ra,rs,both,sb,sa,ss]=p.subarray(c,c+12),kind=both&65535,half=both>>16,get=(b,at,stride,size)=>b===NONE?null:reader(within(b,at,(n-1)*stride+size)),T=get(tb,ta,ts,12),Q=get(rb,ra,rs,kind===5126?16:kind===5122?8:4),S=get(sb,sa,ss,12),low=f.subarray(c+12,c+15),high=f.subarray(c+15,c+18);
 for(let i=0;i<n;i++){const t=[0,1,2].map(k=>T?T.getFloat32(i*ts+k*4,true):0),s=[0,1,2].map(k=>S?S.getFloat32(i*ss+k*4,true):1),[x,y,z,w]=[0,1,2,3].map(k=>!Q?+(k===3):kind===5126?Q.getFloat32(i*rs+k*4,true):kind===5122?Math.max(Q.getInt16(i*rs+k*2,true)/32767,-1):Math.max(Q.getInt8(i*rs+k)/127,-1)),out=half&&s[0]*s[1]*s[2]<0!==(half===2);
  // only those that are mirrored, or only the others. What is left out gets no size
  if(out)s.fill(0);const m=f.subarray(nodesAt+(node+i)*16,nodesAt+(node+i)*16+16),r=times(m,[(1-2*(y*y+z*z))*s[0],2*(x*y+z*w)*s[0],2*(x*z-y*w)*s[0],0,2*(x*y-z*w)*s[1],(1-2*(x*x+z*z))*s[1],2*(y*z+x*w)*s[1],0,2*(x*z+y*w)*s[2],2*(y*z-x*w)*s[2],(1-2*(x*x+y*y))*s[2],0,...t,1]);m.set(r);if(out||low[0]>high[0])continue;
  for(let k=0;k<8;k++)for(let a=0;a<3;a++){const v=r[a]*(k&1?high:low)[0]+r[4+a]*(k&2?high:low)[1]+r[8+a]*(k&4?high:low)[2]+r[12+a];f[24+a]=Math.min(f[24+a],v);f[27+a]=Math.max(f[27+a],v)}}}
/** What of the plan depends on where the model stands, for model.matrix: places of the nodes and lights in p[from, from+n), moved by m. q: a copy of the plan that takes them */
function moveTo(m,p,q,from,n){const [,,nodesAt,nodes]=p,lampsAt=p[33],lamps=p[34],f=new Float32Array(p.buffer,p.byteOffset,p.length),g=new Float32Array(q.buffer),end=from+n;q.set(p.subarray(from,end),from);
 for(let a=nodesAt+Math.max(0,from-nodesAt>>4)*16;a<nodesAt+nodes*16&&a<end;a+=16)for(let c=0;c<4;c++){const x=f[a+c*4],y=f[a+c*4+1],z=f[a+c*4+2],w=f[a+c*4+3];for(let r=0;r<4;r++)g[a+c*4+r]=m[r]*x+m[4+r]*y+m[8+r]*z+m[12+r]*w}
 for(let a=lampsAt+Math.max(0,from-lampsAt>>4)*16;a<lampsAt+lamps*16&&a<end;a+=16){const at=k=>f[a+k];let d=0;for(let r=0;r<3;r++){g[a+4+r]=m[r]*at(4)+m[4+r]*at(5)+m[8+r]*at(6)+m[12+r];g[a+8+r]=m[r]*at(8)+m[4+r]*at(9)+m[8+r]*at(10);d+=g[a+8+r]**2}d=Math.sqrt(d);if(d>0)for(let r=0;r<3;r++)g[a+8+r]/=d}}
const times=(a,b)=>{const r=new Float32Array(16);for(let c=0;c<4;c++)for(let l=0;l<4;l++)r[c*4+l]=a[l]*b[c*4]+a[4+l]*b[c*4+1]+a[8+l]*b[c*4+2]+a[12+l]*b[c*4+3];return r};

// ---- what is in the picture
/** The boxes around the draws of a model as it stands now: middle and half size, six numbers each. A negative size: not known. skins: also of those, which takes a look at every joint */
function boxesOf(p,f,bones,end,skins,out){const at=p[42];for(let i=0;i<p[5];i++){const b=at+i*8,d=p[4]+i*32,o=i*6,skinned=p[d+2]&8;out[o+3]=-1;if(!p[b+7]||skinned&&!skins)continue;
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;const m=skinned?bones:f,n=skinned?p[d+23]:p[d+31]?p[p[37]+(p[d+31]-1)*18+1]:1,step=skinned?12:16,from=skinned?p[d+20]-end:p[2]+p[d]*16,row=skinned?4:1,col=skinned?1:4;
  const cx=(p2f(p,b)+p2f(p,b+4))/2,cy=(p2f(p,b+1)+p2f(p,b+5))/2,cz=(p2f(p,b+2)+p2f(p,b+6))/2,hx=p2f(p,b+4)-cx,hy=p2f(p,b+5)-cy,hz=p2f(p,b+6)-cz;
  for(let k=0,a=from;k<n;k++,a+=step){const px=m[a]*cx+m[a+col]*cy+m[a+2*col]*cz+m[a+3*col],ex=Math.abs(m[a])*hx+Math.abs(m[a+col])*hy+Math.abs(m[a+2*col])*hz,b1=a+row,py=m[b1]*cx+m[b1+col]*cy+m[b1+2*col]*cz+m[b1+3*col],ey=Math.abs(m[b1])*hx+Math.abs(m[b1+col])*hy+Math.abs(m[b1+2*col])*hz,b2=b1+row,pz=m[b2]*cx+m[b2+col]*cy+m[b2+2*col]*cz+m[b2+3*col],ez=Math.abs(m[b2])*hx+Math.abs(m[b2+col])*hy+Math.abs(m[b2+2*col])*hz;
   if(px-ex<x0)x0=px-ex;if(px+ex>x1)x1=px+ex;if(py-ey<y0)y0=py-ey;if(py+ey>y1)y1=py+ey;if(pz-ez<z0)z0=pz-ez;if(pz+ez>z1)z1=pz+ez}
  if(!(x1-x0<Infinity&&y1-y0<Infinity&&z1-z0<Infinity))continue;out[o]=(x0+x1)/2;out[o+1]=(y0+y1)/2;out[o+2]=(z0+z1)/2;out[o+3]=(x1-x0)/2;out[o+4]=(y1-y0)/2;out[o+5]=(z1-z0)/2}return out}
const word=new Uint32Array(1),asFloat=new Float32Array(word.buffer),p2f=(p,i)=>{word[0]=p[i];return asFloat[0]};
/** whether box o can be seen through a matrix. In doubt, it can */
function seen(b,o,m){const hx=b[o+3];if(hx<0)return true;const x=b[o],y=b[o+1],z=b[o+2],hy=b[o+4],hz=b[o+5];for(let k=0;k<6;k++){const r=k>>1,s=k&1?-1:1,w=k===4?0:1,A=m[3]*w+s*m[r],B=m[7]*w+s*m[4+r],C=m[11]*w+s*m[8+r],D=m[15]*w+s*m[12+r];if(A*x+B*y+C*z+D<-(Math.abs(A)*hx+Math.abs(B)*hy+Math.abs(C)*hz))return false}return true}

/** The names of all extensions that a file may require: those of gltf.wasm, and those that are registered */
export async function supportedExtensions(){const e=await start(),n=e.gltf_extensions(16,0)>>>0,at=e.blood_alloc(n,16)>>>0;e.gltf_extensions(at,n);const r=new TextDecoder().decode(new Uint8Array(e.memory.buffer,at,n)).split("\n").filter(Boolean);e.blood_free(at,n);return[...new Set([...r,...registered()])].sort()}
/** Instead of a device: a canvas. Takes WebGPU if it's there, and WebGL 2 if not or with webgl: true, see webgl.js. render() needs no target then */
async function onCanvas(canvas,{webgl=false,...options}={}){
 const a=webgl?null:await globalThis.navigator?.gpu?.requestAdapter({powerPreference:"high-performance"}).catch(()=>null),need=a?requiredFeatures(a):[];if(!need.some(f=>/-(bc|astc)$/.test(f)))return(await import("./webgl.js")).open(canvas,options,createRenderer);
 const dev=await a.requestDevice({requiredFeatures:need,requiredLimits:requiredLimits(a)}),context=canvas.getContext("webgpu");if(!context)throw Error("the canvas is in use for something else");const format=navigator.gpu.getPreferredCanvasFormat();context.configure({device:dev,format});
 const r=await createRenderer(dev,{...options,format}),{render,dispose}=r;return Object.assign(r,{canvas,render(model,o){render(model,{...o,target:o.target??context.getCurrentTexture()})},dispose(){dispose();context.unconfigure();dev.destroy()}})}

// ---- the renderer
/** device: with requiredFeatures() and requiredLimits(). format: of the canvas or texture that gets drawn to. textures: options of createTextureLoader().
 *  lights: render() takes lights and draws shadows. */
export async function createRenderer(dev,{format="bgra8unorm",exposure=1,toneMapping="aces",samples=4,textures={},lights=false}={}){
 if(dev.getContext)return onCanvas(dev,arguments[1]);
 const lightCode=lights?import("./light.js"):null;lightCode?.catch(()=>{});const loader=await(dev.createTextureLoader??createTextureLoader)(dev,{quick:false,...textures}),B=dev.usage?.buffer??globalThis.GPUBufferUsage,X=dev.usage?.texture??globalThis.GPUTextureUsage;
 const folder=textures.assets&&new URL(String(textures.assets).replace(/\/?$/,"/"),globalThis.document?.baseURI??globalThis.location?.href);start(folder).catch(()=>{});
 const both=3,buffer=(binding,visibility,type)=>({binding,visibility,buffer:{type}}),image=(binding,viewDimension="2d")=>({binding,visibility:2,texture:{viewDimension}}),sampler=binding=>({binding,visibility:2,sampler:{}});
 const entriesOf=new WeakMap(),layout=entries=>{const l=dev.createBindGroupLayout({entries});entriesOf.set(l,entries);return l},lf=layout([buffer(0,both,"uniform"),buffer(1,both,"read-only-storage"),buffer(2,1,"read-only-storage"),image(3),sampler(4),image(5),{binding:6,visibility:2,buffer:{type:"uniform",hasDynamicOffset:true}}]);
 const bits=s=>{const r=[];for(let i=0;i<20;i++)if(s>>i&1)r.push(i);return r};
 const once=(m,k,f)=>{let v=m.get(k);if(v===undefined)m.set(k,v=f());return v},memo=()=>new Map(),shaders=memo(),pipes=memo(),layouts=memo(),samplers=memo();
 const slotLayout=slots=>once(layouts,slots,()=>{const S=bits(slots);return layout([...S.map((_,i)=>image(i)),...S.map((_,i)=>sampler(S.length+i))])});
 const module=s=>({...s,module:once(shaders,s.code,()=>dev.createShaderModule({code:s.code})),code:undefined});
 // Safari: compiled by a helper first, see textures/compiler.js
 const {compiler}=loader.internals,build=async(groups,d,now)=>{if(compiler&&!now&&d.fragment)await compiler.render(d,groups.map(l=>entriesOf.get(l)));return dev.createRenderPipelineAsync({...d,layout:dev.createPipelineLayout({bindGroupLayouts:groups}),vertex:module(d.vertex),fragment:d.fragment&&module(d.fragment)})};
 // lights of the app, see light.js. With their map, a material has one texture less
 const ls=lights&&layout([buffer(0,2,"uniform"),{binding:1,visibility:2,texture:{sampleType:"depth",viewDimension:"2d-array"}},{binding:2,visibility:2,sampler:{type:"comparison"}}]),ld=lights&&layout([{binding:0,visibility:1,buffer:{type:"uniform",hasDynamicOffset:true}}]),MOST=Math.min(14,dev.limits.maxSampledTexturesPerShaderStage-2)-lights;
 // materials with a shader of their own, by its number
 let lookCode;const looks=[],cornersOf=l=>t=>l?lookCode.corners(t,looks[l]):t,pixelsOf=k=>t=>k.look?lookCode.pixels(t,looks[k.look],bits(k.slots)):t;
 // slots: which textures the shader reads; large: with the extensions; more: what vertices need besides, see shader.js
 const pipe=(k,now)=>once(pipes,JSON.stringify(k),()=>k.cast?build([lf,slotLayout(+k.cut),ld],{vertex:{code:vertex(k.full,false,k.more,k.types,0,false,k.cut?"cut":"all")},...(k.cut&&{fragment:{code:HOLES,targets:[]}}),
  primitive:{topology:TOPOLOGY[k.mode],...(k.mode===5&&{stripIndexFormat:k.wide?"uint32":"uint16"})},depthStencil:{format:DEPTH,depthWriteEnabled:true,depthCompare:"less",depthBias:1,depthBiasSlopeScale:2}}):build([lf,slotLayout(k.slots),...(lights?[ls]:[])],{vertex:{code:cornersOf(k.look)(vertex(k.full,k.large,k.more,k.types,k.uvs,k.tangents,"",k.slim,k.moves,k.feed)),...(k.feed&&{buffers:k.feed.map(([shaderLocation,stride,n])=>({arrayStride:stride*4,attributes:[{shaderLocation,offset:0,format:"float32x"+n}]}))})},
  fragment:{code:pixelsOf(k)(fragment(k.look?0:k.slots,k.large,k)),targets:[{format:HDR,...(k.blend&&{blend:{color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}}})}]},
  primitive:{topology:TOPOLOGY[k.mode],...(/strip/.test(TOPOLOGY[k.mode])&&{stripIndexFormat:k.wide?"uint32":"uint16"}),cullMode:k.cull,frontFace:k.mirrored?"cw":"ccw"},depthStencil:{format:DEPTH,depthWriteEnabled:!k.blend,depthCompare:"less-equal"},multisample:{count:k.soak?1:samples}},now));
 const plain=(o={})=>({slots:PLAIN,large:false,cut:false,blend:false,cull:"back",mirrored:false,mode:4,wide:false,full:false,more:0,types:64,uvs:1,tangents:true,...(lights&&{scene:true}),...o});
 const lo=layout([{...image(0),texture:{sampleType:"unfilterable-float"}}]),lh=layout([image(0),sampler(1)]),screen=(l,code,f,constants={})=>build([l],{vertex:{code},fragment:{code,targets:[{format:f}],constants}});
 const outPipe=screen(lo,toneMapping==="none"?OUTPUT_PLAIN:OUTPUT,format,{EXPOSURE:exposure});let halfPipe;const half=()=>halfPipe??=screen(lh,HALF,HDR);
 // what nearly every model needs starts now, before there is a file
 const base=pipe(plain(),true);outPipe.catch(()=>{});base.catch(()=>{});loader.internals.pool.start().catch(()=>{});
 // The texture loader needs about 20 shaders of its own. They would only hold up the first picture, which gets small textures without them. So they
 // come after it. warm: they are there, and textures are loaded in full right away
 let lost=null;dev.lost.then(i=>{lost=Error("GPU device lost"+(i.message?": "+i.message:""))});
 const over=()=>lost??(gone?Error("the renderer was disposed"):null);
const lit=lights?(await lightCode).createLights(dev,{group:ls,one:ld,build,format:HDR,samples,depth:DEPTH,empty:{layout:slotLayout(0),group:dev.createBindGroup({layout:slotLayout(0),entries:[]})}}):null,floorReady=lit?.ready();floorReady?.catch(()=>{});
 let warm=false,busy=0,warming;const soon=()=>{if(!warming&&!busy&&!gone)warming=(apple?loader.prepare():loader.warmup()).then(()=>{warm=true},()=>{})};let gone=false;
 Promise.allSettled([outPipe,base]).then(()=>setTimeout(soon,50));

 const texture=(size,f,usage,o)=>dev.createTexture({size,format:f,usage,...o}),dot=(f,...c)=>{const t=texture([1,1],f,X.TEXTURE_BINDING|X.COPY_DST);dev.queue.writeTexture({texture:t},new Uint8Array(c),{bytesPerRow:4},[1,1]);return t.createView()};
 const white=dot("rgba8unorm",255,255,255,255),linear=dev.createSampler({magFilter:"linear",minFilter:"linear",mipmapFilter:"linear"});
 // what a surface reflects by roughness and angle: two half floats per pixel
 const table=texture([16,16],"rg16float",X.TEXTURE_BINDING|X.COPY_DST);dev.queue.writeTexture({texture:table},DFG,{bytesPerRow:64},[16,16]);const tableView=table.createView();
 const samplerOf=m=>once(samplers,m,()=>{const wrap=["repeat","clamp-to-edge","mirror-repeat"],f=b=>m&b?"nearest":"linear";return dev.createSampler({addressModeU:wrap[m&3],addressModeV:wrap[m>>2&3],magFilter:f(16),minFilter:f(32),mipmapFilter:f(64),...(m&128&&{lodMaxClamp:0})})});
 const black=(()=>{const t=texture([1,6],HDR,X.TEXTURE_BINDING);return{view:t.createView(),levels:1}})();
 let lighting=black,targets=null;

 function sized(w,h){if(targets?.w===w&&targets.h===h)return targets;targets?.all.forEach(t=>t.destroy());const R=X.RENDER_ATTACHMENT,T=X.TEXTURE_BINDING,many=texture([w,h],HDR,R,{sampleCount:samples}),depth=texture([w,h],DEPTH,R,{sampleCount:samples}),done=texture([w,h],HDR,R|T);
  return targets={w,h,all:[many,depth,done],many:many.createView(),depth:depth.createView(),done:done.createView(),shallow:null,inside:null,out:dev.createBindGroup({layout:lo,entries:[{binding:0,resource:done.createView()}]}),behind:null}}
 // what is seen through glass, in full size and all smaller ones
 let ready;const behind=async()=>{ready=await half()};
 function glass(t){return t.behind??=levels(t)}
 // the light inside of cloudy materials, blurred the same way. It has no antialiasing, so it needs a depth of its own
 function clouds(t){if(!t.inside){t.inside=levels(t);const d=texture([t.w,t.h],DEPTH,X.RENDER_ATTACHMENT);t.all.push(d);t.shallow=d.createView()}return t.inside}
 function levels(t){const n=1+Math.floor(Math.log2(Math.max(t.w,t.h))),b=texture([t.w,t.h],HDR,X.RENDER_ATTACHMENT|X.TEXTURE_BINDING,{mipLevelCount:n});t.all.push(b);const level=l=>b.createView({baseMipLevel:l,mipLevelCount:1}),views=Array.from({length:n},(_,l)=>level(l));
  return{whole:b.createView(),views,groups:views.slice(0,-1).map(v=>dev.createBindGroup({layout:lh,entries:[{binding:0,resource:v},{binding:1,resource:linear}]}))}}

 // Gaussian splats, for files that have some
 let dotting,dotsSoon;const splatsOf=()=>dotsSoon??=import("./splats.js").then(x=>dotting=x.createSplats(dev,{build,layout,B,X,HDR,DEPTH,samples,format,output:toneMapping==="none"?OUTPUT_PLAIN:OUTPUT,exposure,folder})).catch(x=>{dotsSoon=null;throw x});

 // below 64 pixels, blocks save nothing and would change the size: the browser decodes these
 async function tiny(bytes,type,srgb){const o={premultiplyAlpha:"none",colorSpaceConversion:"none"},b=await createImageBitmap(new Blob([unturned(bytes,type)],{type}),o),n=1+Math.floor(Math.log2(Math.max(b.width,b.height))),t=texture([b.width,b.height],srgb?"rgba8unorm-srgb":"rgba8unorm",X.TEXTURE_BINDING|X.COPY_DST|X.RENDER_ATTACHMENT,{mipLevelCount:n});
  for(let l=0;l<n;l++){const w=Math.max(1,b.width>>l),h=Math.max(1,b.height>>l),s=l?await createImageBitmap(b,{...o,resizeWidth:w,resizeHeight:h,resizeQuality:"high"}):b;dev.queue.copyExternalImageToTexture({source:s},{texture:t,mipLevel:l},[w,h]);if(l)s.close()}b.close();return t}
 /** source: bytes of a .glb or .gltf, or its URL. files: (uri) => bytes, for what a .gltf refers to. Resolves when the model can be drawn.
  *  quick: textures of 1024 pixels and more come in a quarter of their width and height first, and the full ones replace them when model.complete resolves.
  *  The default is true until the shaders of the texture loader are there. */
 async function load(source,{base,files,quick=!warm,variant=null,scene=null}={}){
  if(over())throw over();busy++;try{return await read(source,base,files,quick,variant,scene)}catch(x){busy--;soon();
   // the browser says a little later that the device was lost, and that explains the error better
   await Promise.race([dev.lost,new Promise(r=>setTimeout(r,x instanceof TypeError||globalThis.DOMException&&x instanceof DOMException?500:20))]);throw over()??x}}
 async function read(source,base,files,quick,variant,scene){
  if(typeof source==="string"||source instanceof URL){base??=new URL(source,globalThis.location?.href).href;const r=await fetch(source);if(!r.ok)throw Error(source+": HTTP "+r.status);source=await r.arrayBuffer()}
  const bytes=ArrayBuffer.isView(source)?new Uint8Array(source.buffer,source.byteOffset,source.byteLength):new Uint8Array(source),file=parts(bytes),{bin}=file;
  const get=async(uri,{signal,version}={})=>{const r=files&&!uri.startsWith("data:")?await files(uri):await fetch(address(uri,version),{signal}).then(r=>{if(!r.ok)throw Error(uri+": HTTP "+r.status);return r.arrayBuffer()});return ArrayBuffer.isView(r)?new Uint8Array(r.buffer,r.byteOffset,r.byteLength):new Uint8Array(r)};
  const address=(uri,version)=>{const u=new URL(uri,base);if(version&&/^http/.test(u.protocol))u.searchParams.set("v",version);return u},beyond=named(file.json),packed=beyond.length?await open(file,beyond,get,folder):null;
  const e=await start(folder),json_=packed?.json??file.json;let p=planOf(e,json_);
  const words_=(at,n)=>new TextDecoder().decode(new Uint8Array(p.buffer,p[22]*4+at,n)),texts=(at,n)=>Array.from({length:n},(_,i)=>words_(p[at+i*2],p[at+i*2+1])),variants=texts(p[46],p[47]),scenes=texts(p[49],p[50]);
  const which=(x,all,what)=>{if(x===null||x===undefined)return 0;const i=typeof x==="number"?x:all.indexOf(x);if(all[i]===undefined)throw Error(`no ${what} ${x}`);return i+1},v=which(variant,variants,"variant"),s=which(scene,scenes,"scene");if(v||s&&s-1!==p[51])p=planOf(e,json_,v,s);
  let looks_=[];if(packed?.looks.length){lookCode??=await import("./look.js");looks_=packed.looks.map(x=>{const l=lookCode.lookOf(x);looks[l.id]=l;return l})}
  const f=new Float32Array(p.buffer),dotted=p[53]?splatsOf():null;dotted?.catch(()=>{});
  const [,,nodesAt,,drawsAt,draws,materialsAt,materials,texturesAt,textures,imagesAt,images,,,,,jointsAt,,morphsAt,,buffersAt,buffers,namesAt]=p,[lampsAt,lamps,whoAt,,crowdsAt,crowds]=p.subarray(33,39);
  const text=(at,n)=>new TextDecoder().decode(new Uint8Array(p.buffer,p.byteOffset+namesAt*4+at,n));
  const bins=packed?.buffers??Array.from({length:buffers},(_,i)=>{const [at,n]=p.subarray(buffersAt+i*2);if(n){const b=get(text(at,n));b.catch(()=>{});return b}return bin});
  const notes=[...NOTES.filter((_,i)=>p[30]>>i&1),...packed?.notes??[]],made=[],moving=p[41]?import("./animate.js"):null;moving?.catch(()=>{});let dead=false;const detail={loading:0,watch:null};
  try{
  // images first: they take longest
  const image=async(i,quick,other)=>{const [b,at,n,flags,name,len]=p.subarray(imagesAt+i*6,imagesAt+i*6+6);try{let x=other??raw[i];if(!x){if(b!==NONE){const w=await bins[b];if(!w||at+n>w.length)throw Error("the file ends too early");x=w.subarray(at,at+n)}else x=await get(text(name,len));raw[i]=x}
    const {mime,width,height}=loader.info(x),basis=mime==="image/ktx2",small=!basis&&(Math.max(width,height)<64||!!(flags&8)),t=small?await tiny(x,mime,!!(flags&1)):quick&&!basis?(await loader.small(x,{srgb:!!(flags&1)})).texture:(await loader.load(x,{srgb:!!(flags&1),alpha:!!(flags&2),channels:flags&4?1:4})).texture;if(quick&&!small&&!basis)passing[i]=t;made.push(t);return other?t:t.createView()}catch(x){if(other)throw x;notes.push("image "+i+": "+(x.message??x));return white}},raw=[],passing=[];
  const T=Array.from({length:images},(_,i)=>image(i,quick));
  // pipelines
  const M=i=>materialsAt+i*256,larger=[];let extra=0,all=0;for(let i=0;i<materials;i++)if(p[M(i)+12]&16){extra|=p[M(i)+13];all|=p[M(i)+12]}
  const few=s=>{const b=bits(s);if(b.length>MOST)notes.push(`more than ${MOST} textures in a material`);return b.slice(0,MOST).reduce((a,x)=>a|1<<x,0)},slotsOf=i=>bits(extra).length>MOST?few(p[M(i)+13]):extra;
  // the large shader reads the textures that any of its materials has, or only those of one if they are too many: 14 of them (13 with lights), the lighting and what is behind glass make 16
  const kinds=[],jobs=[],thin=[];const kind=k=>{const key=JSON.stringify(k);let i=larger.indexOf(key);if(i<0){i=larger.push(key)-1;const {slim:_,...o}=k;jobs.push(pipe(o).then(x=>{kinds[i]=x}))}return i};
  // skins, targets and types of numbers of all draws together, so that one shader does
  let more=0,types=64;const type=(at,n)=>{for(let j=0;j<n;j++)if(p[at+j*2]!==NONE)types|=1<<(p[at+j*2+1]>>12&15)};const targets=()=>{for(let i=0;i<p[19];i++)type(morphsAt+i*8,3)},numbers=i=>{const d=drawsAt+i*32,s=p[d+2];type(d+4,8);if(s&64)type(jointsAt+p[d+3]-4,2);more|=(s&8?1:0)|(p[d+22]?2:0)|(s&64?4:0)|(s&128?8:0)};targets();for(let i=0;i<draws;i++)numbers(i);
  // Plain materials: whether all textures of each are read at the same place, which is usual. An animation can change that
  const apart=p[41]&&Array.from({length:p[p[41]+9]},(_,i)=>p[p[p[41]+8]+i*4]).includes(1);let uvs=1;const place=(m,s)=>(p[m+14]>>s&1)+":"+p.subarray(m+36+s*8,m+42+s*8),whole_=(m,used)=>!apart&&used.every(s=>place(m,s)===place(m,used[0]));
  for(let i=0;i<draws;i++){const m=M(p[drawsAt+i*32+1]),used=bits(p[m+13]&31);if(!(p[m+12]&16)&&used.length&&!whole_(m,used))uvs=5}
  // What the slim shader of a draw is made for, see SLIM in shader.js. Up to eight for a file, then the others keep the shader they start with
  const slims=memo(),slimOf=i=>{const d=drawsAt+i*32,m=M(p[d+1]),on=p[m+13]&31,used=bits(on),T=s=>p[texturesAt+p[m+224+s]*2]+":"+p[texturesAt+p[m+224+s]*2+1],same=used.length?whole_(m,used):true,orm=(on&10)===10&&T(1)===T(3)&&(same||!apart&&place(m,1)===place(m,3));
   const k={slots:orm?on&~8:on,slim:p[d+14]!==NONE?2:1,uvs:!used.length?0:same?1:5,tangents:!!(p[d+2]&2)&&!!(on&4),moves:!!apart||used.some(s=>p[m+14]>>s&1||[1,0,0,1,0,0].some((v,j)=>f[m+36+s*8+j]!==v)),fix:{flags:p[m+12],on,drawn:p[d+2]&35,orm}};
   // attributes: position, normal, tangent, two texture coordinates, colour
   const feed=[];let fits=!(p[d+2]&8)&&!p[d+22]&&!dev.gl;for(let j=0;j<6;j++){const at=p[d+4+j*2],w=p[d+5+j*2],n=w>>8&15;if(at===NONE||(j===2&&!k.tangents)||(j===3&&!k.uvs)||(j===4&&!k.moves))continue;const right=j<2?n===3:j===2?n===4:j<5?n===2:n>2;if((w>>12&15)!==6||!right||(w&255)<n)fits=false;feed.push([j,w&255,n])}
   if(fits&&feed[0]?.[0]===0&&!(k.uvs&&!k.moves&&!feed.some(x=>x[0]===3)))k.feed=feed;const key=JSON.stringify(k);
   if(!slims.has(key)&&slims.size>7)return;slims.set(key,k);return k};
  const solid=[],blended=[],firsts=[],plans=[];let through=false,cloudy=false;{let at=draws;for(let i=0;i<draws;i++){const c=p[drawsAt+i*32+31];firsts.push(c?at:i);if(c)at+=p[crowdsAt+(c-1)*18+1]}}
  /** what draw i needs: the call, its shaders, and the list that it belongs to */
  const dress=i=>{const d=drawsAt+i*32,flags=p[M(p[d+1])+12],large=!!(flags&16),glassy=!!(flags&32),blend=!!(flags&2),two=!!(flags&4)&&p[d+27]>3,k=plain({slots:large?slotsOf(p[d+1]):PLAIN,large,lamps:lamps>0,brushed:large&&!!(all&64),film:large&&!!(all&128),...(large&&{...(all&256&&{translucent:true}),...(all&512&&{spread:true}),...(all&1024&&{dull:true}),...(all&2048&&{cloudy:true}),...(all&4096&&{retro:true})}),cut:!!(flags&1),blend,mirrored:!!(p[d+2]&16),mode:p[d+27],wide:p[d+27]>2&&p[d+27]!==4&&p[d+24]===2,full:!!(p[d+2]&8)||p[d+22]>0||[0,1,2,3,4,5].some(j=>p[d+4+j*2]!==NONE&&(p[d+5+j*2]>>12&15)!==6)});const look=looks_[p[M(p[d+1])+244]-1];if(look){const m=M(p[d+1]);k.look=look.id;k.slots=[...Array(20).keys()].reduce((a,s)=>p[m+224+s]===NONE?a:a|1<<s,0);for(const [n,b] of [["translucent",256],["spread",512],["dull",1024],["cloudy",2048],["retro",4096]])delete k[n],flags&b&&(k[n]=true);k.brushed=!!(flags&64);k.film=!!(flags&128)}if(!large){k.uvs=uvs;const slim=slimOf(i);if(slim)k.slim=slim}if(k.full){k.more=more;k.types=types}
   const x={i,at:firsts[i],many:p[d+31]?p[crowdsAt+(p[d+31]-1)*18+1]:1,material:p[d+1],format:p[d+24],first:p[d+25],count:p[d+26],slots:k.slots,large};if(p[d+27]<4)k.cull="none";else if(two&&!glassy&&!blend)k.cull="none";
   // glass and blended materials with two sides: what is behind first
   if(two&&(glassy||blend))x.back=kind({...k,cull:"front"});x.kind=kind(k);if(flags&2048&&!glassy&&!blend){x.soak=kind({...k,soak:true,cull:"none"});cloudy=true}if(lights&&p[d+27]>3&&!glassy){const cut=k.cut||blend;x.holes=cut;x.cast=kind({cast:true,cut,full:k.full,more:k.full?more:0,types:k.full?types:64,mode:k.mode,wide:k.wide})}x.feed=k.slim?.feed?.map(([j])=>p[d+4+j*2]*4);if(glassy)through=true;return[x,k,glassy||blend?blended:solid]};
  for(let i=0;i<draws;i++){const y=plans[i]=dress(i);y[2].push(y[0])}
  if(through||cloudy)jobs.push(behind());if(floorReady)jobs.push(floorReady);jobs.push(outPipe.then(x=>{out=x}));
  // geometry
  // room behind it: wgpu, which is in Firefox, leaves out the last vertex of a buffer that ends before its stride does
  const size=(p[32]+3&~3)+1024,most=Math.min(dev.limits.maxStorageBufferBindingSize,dev.limits.maxBufferSize);if(size>most)throw Error(`the model has ${Math.ceil(size/2**20)} MB of geometry, and this device takes ${Math.floor(most/2**20)} at most. See requiredLimits()`);
  dev.pushErrorScope("out-of-memory");const geometry=dev.createBuffer({size,usage:B.STORAGE|B.INDEX|B.VERTEX|B.COPY_DST,mappedAtCreation:!apple}),room=dev.popErrorScope();room.catch(()=>{});made.push(geometry);const mapped=apple?null:new Uint8Array(geometry.getMappedRange()),whole=await Promise.all(bins.map(async b=>{try{return await b}catch(x){return x}}));
  const {within,take,fill}=filler(p,whole);
  fill((to,x)=>{if(mapped)return mapped.set(x,to);const even=x.length&~3;if(even)dev.queue.writeBuffer(geometry,to,x,0,even);if(x.length&3){const y=new Uint8Array(4);y.set(x.subarray(even));dev.queue.writeBuffer(geometry,to+even,y)}});
  measure(p,f,take);
  for(let i=0;i<crowds;i++)crowd(p,f,crowdsAt+i*18,nodesAt,within);
  if(mapped)geometry.unmap();
  const splats=dotted&&await(await dotted).load(p,f,within,take,nodesAt,crowdsAt,made,notes);
  // behind word 41 is what only animate.js needs
  const light=p[48]?()=>import("./image-light.js").then(x=>x.imageLight(dev,fresh.slice(p[48],p[48]+34),async i=>{const [b,at,n,name,len]=fresh.subarray(p[48]+34+i*5);if(b===NONE)return get(text(name,len));const w=await bins[b];if(!w||at+n>w.length)throw Error("the file ends too early");return w.subarray(at,at+n)},folder)):null;
  const words=p[41]||p.length,fresh=p.slice(),low=Array.from(f.subarray(24,27)),high=Array.from(f.subarray(27,30)),animate=moving&&(await moving).animate,list=[...solid,...blended];let json;
  /** The model once: its places, pose and buffers. Geometry, textures and pipelines belong to all of them together. p: a plan of its own */
  function instance(p){const f=new Float32Array(p.buffer),bones=skeletons(p,take),plan=dev.createBuffer({size:(words+bones.length)*4,usage:B.STORAGE|B.COPY_DST}),frames=[0,1,2].map(()=>dev.createBuffer({size:1216,usage:B.UNIFORM|B.COPY_DST}));let turn=0;dev.queue.writeBuffer(plan,0,p,0,words);
   // every material once more where uniforms can start
   const own=dev.createBuffer({size:Math.max(1,materials)*OWN,usage:B.UNIFORM|B.COPY_DST}),share=(a,b)=>{for(let i=a;i<b;i++)dev.queue.writeBuffer(own,i*OWN,p,M(i),256)};share(0,materials);let matrix=null,moved=null,gone=false,known=-1,skins=false;const boxes=new Float32Array(draws*6);
   const send=(from,n)=>{if(gone)return;model.version++;if(matrix)moveTo(matrix,p,moved,from,n);dev.queue.writeBuffer(plan,from*4,matrix?moved:p,from,n);share(Math.max(0,Math.floor((from-materialsAt)/256)),Math.min(materials,Math.ceil((from+n-materialsAt)/256)))},now=()=>matrix?new Float32Array(moved.buffer):f;
   const bend=()=>{if(bones.length&&!gone){model.version++;bones.update(now());dev.queue.writeBuffer(plan,words*4,bones.matrices)}};
   const u=new Float32Array(304),ui=new Uint32Array(u.buffer);ui.set([nodesAt,drawsAt,materialsAt,jointsAt],36);u[43]=morphsAt;ui.set(DFG,44);ui.set([lampsAt,lamps,whoAt],300);
   let sent;const bound_=[],boundTo=[],apart_=new WeakMap(),mine=x=>({...x,base:x,of:model,middle:f.subarray(drawsAt+x.i*32+28,drawsAt+x.i*32+31)});
   const model={id:ids++,version:0,complete:null,/** whether materials move by themselves, with the `time` of render() */moves:looks_.some(l=>l.moves),box:draws||splats?{min:low,max:high}:null,splats,notes,variants,scenes,scene:p[51]===NONE?null:p[51],clips:[],
    /** whether light comes with the file (EXT_lights_image_based). renderer.loadLighting(model) uses it */hasLighting:!!light,
    /** the cameras of the file, as they are now. view: from the world to the camera. fov: from the bottom to the top, or null if there is no perspective; then height is what it shows */
    /** the program can draw again when better parts of the file have arrived. loading: how many are on their way */onchange:null,get loading(){return detail.loading},
    get cameras(){return Array.from({length:p[44]},(_,i)=>{const c=p[43]+i*8,F=now(),at=nodesAt+p[c]*16,flat=p[c+1]===1,row=k=>Array.from(F.subarray(at+k*4,at+k*4+3)),unit=v=>{const n=Math.hypot(...v);return n>0?v.map(x=>x/n):v},[x,y,z]=[row(0),row(1),row(2)].map(unit),eye=row(3),d=a=>-(a[0]*eye[0]+a[1]*eye[1]+a[2]*eye[2]);
     return{name:words_(p[c+6],p[c+7]),node:p[c],fov:flat?null:f[c+2],height:flat?f[c+2]*2:null,aspect:f[c+3]>0?(flat?f[c+3]/f[c+2]:f[c+3]):null,near:f[c+4],far:f[c+5]>0?f[c+5]:null,eye,view:[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,d(x),d(y),d(z),1]}})},pose:clip=>{if(clip!==null&&clip!==undefined)throw Error("no clip "+clip)},draws,through,cloudy,bytes:size,solid:null,blended:null,kinds,thin,geometry,u,
    // the camera. A GPU still reads it for the pixels of the last picture while the next one starts, and would wait if both used the same buffer
    aim(){if(sent&&ui.every((x,i)=>x===sent[i]))return;sent=ui.slice();turn=(turn+1)%3;dev.queue.writeBuffer(frames[turn],0,u)},
    group(view,lit,large,own_){const g=own_??geometry;let to=boundTo,bound=bound_;if(own_){const x=once(apart_,own_,()=>[[],[]]);to=x[0];bound=x[1]}const n=turn*2+large;if(!large)view=tableView;if(to[n]?.[0]!==view||to[n][1]!==lit){to[n]=[view,lit];const r=(binding,resource)=>({binding,resource});bound[n]=dev.createBindGroup({layout:lf,entries:[r(0,{buffer:frames[turn]}),r(1,{buffer:plan}),r(2,{buffer:g}),r(3,lit.view),r(4,linear),r(5,view),r(6,{buffer:own,size:1024})]})}return bound[n]},
    /** boxes of the draws as they are now, see boxesOf() */
    boxes(all){if(known!==model.version||all&&!skins){known=model.version;skins=!!all;boxesOf(p,now(),bones.matrices,words,all,boxes)}return boxes},
    /** for scene.js and extensions: the parts of the file */
    inner:{detail,p,f,now,send,bend,within,crowd,motion:null,light,/* whether the file shows node i */shown:i=>!fresh[45]||fresh[fresh[45]+i*2]!==0,get json(){return json??=JSON.parse(new TextDecoder().decode(packed?.json??file.json))}},
    /** the same model once more, with a place and a pose of its own. It takes no time to load, and the graphics memory only holds the places of its parts twice */
    clone(){if(gone)throw Error("the model was disposed");const m=instance(fresh.slice());models.add(m);m.complete=model.complete;m.drawn=model.drawn;if(matrix)m.matrix=matrix;return m},
    /** where the model stands: 16 numbers, column by column, or null for the place in the file. The array is copied */
    get matrix(){return matrix?.slice()??null},
    set matrix(m){if(m){if(m.length!==16||!Array.prototype.every.call(m,Number.isFinite))throw Error("a matrix has 16 numbers");m=Float32Array.from(m);if(m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5])<=0)throw Error("the matrix mirrors or flattens the model");moved??=p.slice(0,words)}
     model.stands=matrix=m||null;if(p[3])send(nodesAt,p[3]*16);if(lamps)send(lampsAt,lamps*16);bend()},
    dispose(){if(gone)return;gone=true;models.delete(model);copies.delete(model);plan.destroy();frames.forEach(x=>x.destroy());own.destroy();if(!copies.size){dead=true;detail.end?.();if(splats)dotting.forget(splats);for(const x of made)x.destroy();made.length=0}}};
   model.solid=solid.map(mine);model.blended=blended.map(mine);bend();
  // what KHR_node_visibility hides. The same as in plan.blood
  model.inner.hides=p[41]>0&&Array.from({length:p[p[41]+9]},(_,i)=>p[p[p[41]+8]+i*4]).includes(7);const veil=model.inner.veil=()=>{const at=p[45];if(!at)return;const off=n=>{for(;n!==NONE;n=p[at+n*2+1])if(f[at+n*2]===0)return true;return false},colors=p[46]-lamps*3;let any=false;
   for(const l of [model.solid,model.blended])for(const x of l){const h=off(p[p[42]+x.i*8+3]);if(!!x.hidden!==h){x.hidden=h;any=true}}
   for(let i=0;i<p[53];i++){const q=p[52]+i*88+2,h=(p[q]&~256)|(off(p[q+2])?256:0);if(h!==p[q]){p[q]=h;any=true}}if(any)model.version++;
   for(let i=0;i<lamps;i++){const l=lampsAt+i*16,h=off(p[l+13]);for(let k=0;k<3;k++)f[l+1+k]=h?0:f[colors+i*3+k]}};veil();copies.add(model);
   // skins put their vertices where the joints are, whatever the node of the mesh says
   if(copies.size===1&&bones.length){const b=model.boxes(true),l=[Infinity,Infinity,Infinity],h=[-Infinity,-Infinity,-Infinity];for(let i=0;i<b.length;i+=6)if(b[i+3]>=0)for(let k=0;k<3;k++){l[k]=Math.min(l[k],b[i+k]-b[i+3+k]);h[k]=Math.max(h[k],b[i+k]+b[i+3+k])}if(l[0]<=h[0])for(let k=0;k<3;k++){low[k]=l[k];high[k]=h[k]}}
   if(animate){const motion=model.inner.motion=animate(p,f,{within,patch,crowd,text,bend,veil,note:x=>{if(!notes.includes(x))notes.push(x)},send}),of=new Map([...model.solid,...model.blended].map(x=>[x.i,x]));model.clips=motion.clips;model.pose=motion.pose;
    model.inner.turns=[...of.values()].filter(x=>motion.flips(x.i));model.inner.turns.forEach(x=>sides(motion,x))}
   return model}
  // a clip can mirror a part, and then its triangles turn the other way
  const turned=(x,k)=>{const other={...k,mirrored:!k.mirrored};return[kind(other),x.back===undefined?undefined:kind({...other,cull:"front"})]},sides=(motion,x)=>{const k=plans[x.i][1];motion.sides(x,k.mirrored,...turned(x,k))};
  const copies=new Set(),model=instance(p);
  try{
  let views=await Promise.all(T);await Promise.all(jobs);if(await room)throw Error("GPU out of memory");if(over())throw over();
  // one bind group for each set of textures
  let groups=memo();const groupOf=(m,slots)=>{const S=bits(slots),t=S.map(s=>p[M(m)+224+s]);return once(groups,slots+":"+t,()=>dev.createBindGroup({layout:slotLayout(slots),entries:[...t.map((x,i)=>({binding:i,resource:x===NONE?white:views[p[texturesAt+x*2]]})),...t.map((x,i)=>({binding:S.length+i,resource:samplerOf(x===NONE?0:p[texturesAt+x*2+1])}))]}))};
  const group=()=>{for(const x of list){x.group=groupOf(x.material,x.slots);const slim=plans[x.i][1].slim;x.thin=slim&&groupOf(x.material,slim.slots);if(x.cast!==undefined)x.castGroup=groupOf(x.material,+x.holes)}};group();const number=memo();for(const g of groups.values())number.set(g,number.size);
  solid.sort((a,b)=>a.kind-b.kind||number.get(a.group)-number.get(b.group)||a.i-b.i);solid.forEach((x,i)=>{x.rank=i});model.solid.sort((a,b)=>a.base.rank-b.base.rank);
  const complete=async()=>{try{if(passing.length){const next=await Promise.all(views.map((v,i)=>passing[i]&&!dead?image(i,false):v));if(dead)return;views=next;groups=memo();group();for(const m of copies)m.version++;
   for(const t of passing)if(t){t.destroy();made.splice(made.indexOf(t),1)}passing.length=0}raw.length=0}finally{busy--;soon()}};
  models.add(model);
  // after the first frame. If nobody draws, after two seconds
  const drawn=Promise.race([new Promise(r=>{model.drawn=r}),new Promise(r=>setTimeout(r,2000))]);
  for(const [n,x] of beyond)if(x.ready)Promise.resolve().then(()=>x.ready(model,{json:model.inner.json,get,folder,url:uri=>new URL(uri,base).href},n)).catch(e=>{if(!dead)notes.push(n+": "+(e.message??e))});
  model.complete=passing.length?drawn.then(()=>dev.queue.onSubmittedWorkDone()).then(complete):complete();model.complete.catch(()=>{});
  // What progressive.js needs to replace parts of the model while it's shown
  const first=()=>views.slice();
  Object.assign(detail,{plan:fresh,list,copies,get dead(){return dead},dev,image:(i,x)=>image(i,false,x),
   /** image i becomes texture t, or what it was at first. In all copies, from the next picture on */
   paint(i,t){detail.views??=first();views=views.slice();views[i]=t?t.createView():detail.views[i];groups=memo();group();for(const m of copies)m.version++},
   /** These draws take their geometry from a buffer of their own, or without data from that of the file again. edits: first word and new words of the plan. Resolves with the buffer once it's in use */
   async shape(which,edits,data){let g;const put=q=>{for(const [at,w] of edits)q.set(w,at)};
    if(data){const size=(data.length+3&~3)+1024;if(size>most)throw Error("too much geometry");dev.pushErrorScope("out-of-memory");g=dev.createBuffer({size,usage:B.STORAGE|B.INDEX|B.VERTEX|B.COPY_DST});const full=dev.popErrorScope();made.push(g);if(await full){detail.drop(g);throw Error("GPU out of memory")}
     for(let at=0;at<data.length;at+=2**22){if(at)await new Promise(r=>setTimeout(r));if(dead)return null;dev.queue.writeBuffer(g,at,data,at,Math.min(2**22,data.length-at))}}
    // other types of numbers can need other shaders, which have to be there first
    const old=edits.map(([at,w])=>[at,p.slice(at,at+w.length)]),n=jobs.length;put(p);targets();which.forEach(numbers);const next=which.map(dress);for(const m of copies)for(const x of m.inner.turns??[]){const y=next.find(y=>y[0].i===x.i);if(y)turned(y[0],y[1])}for(const [at,w] of old)p.set(w,at);await Promise.all(jobs.slice(n));if(dead)return null;
    put(p);put(fresh);const now=new Map(next.map(y=>[y[0].i,y]));for(const [i,y] of now)plans[i]=[Object.assign(plans[i][0],y[0],{geometry:g}),y[1]];group();
    for(const m of copies){const {inner}=m;put(inner.p);if(inner.motion)put(inner.motion.still);for(const [at,w] of edits)inner.send(at,w.length);for(const l of [m.solid,m.blended])for(const x of l)if(now.has(x.i)){Object.assign(x,now.get(x.i)[0]);if(inner.turns?.includes(x))sides(inner.motion,x)}}
    slim();return g},
   drop(x){const i=made.indexOf(x);if(i>=0){made.splice(i,1);x.destroy()}}});
  // The plain shaders that every model starts with are quick to compile, not quick to draw. The slim ones take their place later
  const slim=()=>Promise.all(larger.map((key,i)=>{const {slim,...k}=JSON.parse(key);if(slim&&!dead&&!thin[i])return pipe({...k,...slim}).then(x=>{if(!dead){kinds[i]=x;thin[i]=true}}).catch(e=>{if(!dead)notes.push("slim shader: "+e.message)})}));
  model.settled=Promise.all([drawn,model.complete]).then(slim).then(()=>{},()=>{});return model;
  }catch(x){for(const m of [...copies])m.dispose();throw x}
  }catch(x){for(const t of made)t.destroy();throw x}}

 let out,ids=0;const models=new Set();
 /** view, projection: column-major matrices, depth from 0 to 1. eye: position of the camera. background: linear colour. target: texture of the given format
  *  model: one, or a list of them in one picture. Lights in a file only reach the model of that file.
  *  lights: they reach all models. floor: true, or {height, size, color, strength} of a floor that only shows their shadows. Both need createRenderer(…, {lights: true})
  *  time: in seconds, for materials that move by themselves. model.moves says whether there are any */
 function render(model,{view,projection,eye,background=[0,0,0],target,lights:lamps=[],floor=false,time=0}){
  if((lamps.length||floor)&&!lit)throw Error("lights and floor need createRenderer(device, {lights: true})");if(lost||gone)return;const all=(Array.isArray(model)?model:[model]).filter(m=>models.has(m)),through=all.some(m=>m.through),cloudy=all.some(m=>m.cloudy),one=all.length===1,solid=one?all[0].solid:all.flatMap(m=>m.solid),blended=one?all[0].blended:all.flatMap(m=>m.blended),w=target.width,h=target.height,t=sized(w,h),clip=times(projection,view),dots=all.filter(m=>m.splats);
  for(const o of all){const {u}=o;u.set(clip,0);u.set(view,16);u.set([...eye,time],32);u.set([w,h,lighting.levels],40);o.aim()}
  const enc=dev.createCommandEncoder(),see=through?glass(t):null,shadows=lamps.some(l=>l.shadow)||!!floor;for(const m of all)m.boxes(shadows);
  // what throws shadows, seen from a light
  const cast=(q,m)=>{for(const o of all){const b=o.boxes(true);let k,fm=0,g,from;q.setBindGroup(0,o.group(white,lighting,false),[0]);for(const l of [o.solid,o.blended])for(const x of l){if(x.cast===undefined||x.hidden||!seen(b,x.i*6,m))continue;const G=x.base.geometry;if(G!==from){from=G;fm=0;q.setBindGroup(0,o.group(white,lighting,false,G),[0])}const y=o.kinds[x.cast];if(y!==k)q.setPipeline(k=y);if(x.base.castGroup!==g)q.setBindGroup(1,g=x.base.castGroup);if(x.format){if(x.format!==fm)q.setIndexBuffer(G??o.geometry,(fm=x.format)===1?"uint16":"uint32");q.drawIndexed(x.count,x.many,x.first,0,x.at)}else q.draw(x.count,x.many,0,x.at)}}};
  const third=lit?.update(enc,lamps,{clip,eye,boxes:shadows?all.map(m=>m.boxes(true)):[],key:all.map(m=>m.id+"."+m.version).join(),draw:cast}),color={r:background[0],g:background[1],b:background[2],a:1};
  const pass=(first,last,into)=>{const q=enc.beginRenderPass({colorAttachments:[{view:t.many,resolveTarget:into,clearValue:color,loadOp:first?"clear":"load",storeOp:last?"discard":"store"}],depthStencilAttachment:{view:t.depth,depthClearValue:1,depthLoadOp:first?"clear":"load",depthStoreOp:last&&!dots.length?"discard":"store"}});if(third)q.setBindGroup(2,third);return q};
  // splats lie over everything that light comes through, and behind what is solid
  const splats=()=>dotting.draw(enc,dots,{clip,eye,w,h,depth:solid.length||floor?t.depth:null});
  const draw=(q,list,which="kind",behind=white)=>{let k,g,fm=0,big,model,own,from;for(const x of list){const n=x[which];if(n===undefined||x.hidden||!seen(x.of.boxes(),x.i*6,clip))continue;if(x.of!==model){model=x.of;big=undefined;fm=0;from=undefined}const G=x.base.geometry;if(G!==from){from=G;big=undefined;fm=0}const y=model.kinds[n];if(y!==k)q.setPipeline(k=y);if(x.large!==big||x.material!==own)q.setBindGroup(0,model.group(behind,lighting,big=x.large,G),[(own=x.material)*OWN]);const h=model.thin[n]?x.base.thin:x.base.group;if(h!==g)q.setBindGroup(1,g=h);if(model.thin[n]&&x.base.feed)for(let j=0;j<x.base.feed.length;j++)q.setVertexBuffer(j,G??model.geometry,x.base.feed[j]);if(x.format){if(x.format!==fm)q.setIndexBuffer(G??model.geometry,(fm=x.format)===1?"uint16":"uint32");q.drawIndexed(x.count,x.many,x.first,0,x.at)}else q.draw(x.count,x.many,0,x.at)}};
  const shrink=v=>v.groups.forEach((g,l)=>{const m=enc.beginRenderPass({colorAttachments:[{view:v.views[l+1],loadOp:"clear",storeOp:"store"}]});m.setPipeline(ready);m.setBindGroup(0,g);m.draw(3);m.end()});
  let q,inside;if(cloudy){inside=clouds(t);q=enc.beginRenderPass({colorAttachments:[{view:inside.views[0],loadOp:"clear",storeOp:"store"}],depthStencilAttachment:{view:t.shallow,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"discard"}});if(third)q.setBindGroup(2,third);draw(q,solid,"soak");q.end();shrink(inside)}
  q=pass(true,!see,see?see.views[0]:t.done);draw(q,solid,"kind",inside?.whole??white);if(floor)lit.floor(q,clip,floor===true?undefined:floor);
  if(blended.length){for(const x of blended){let m=x.middle;const M=x.of.stands;if(M)m=[0,1,2].map(r=>M[r]*m[0]+M[4+r]*m[1]+M[8+r]*m[2]+M[12+r]);x.far=-(view[2]*m[0]+view[6]*m[1]+view[10]*m[2]+view[14])}blended.sort((a,b)=>b.far-a.far||a.i-b.i)}
  if(see){q.end();if(dots.length)splats();const smaller=()=>shrink(see),again=(last,into)=>{q=pass(false,last,into)};
   smaller();
   // back faces are seen through the front ones. A texture can't be read and written at once, so they go to the final one first
   if(blended.some(x=>x.back!==undefined)){again(false,t.done);draw(q,blended,"back",see.whole);q.end();q=pass(false,false,see.views[0]);q.end();smaller()}
   again(true,t.done);draw(q,blended,"kind",see.whole)}
  else for(const x of blended){draw(q,[x],"back");draw(q,[x])}
  q.end();if(dots.length&&!see)splats();q=enc.beginRenderPass({colorAttachments:[{view:target.createView(),loadOp:"clear",storeOp:"store"}]});if(dots.length)dotting.finish(q,t.done);else{q.setPipeline(out);q.setBindGroup(0,t.out)}q.draw(3);q.end();dev.queue.submit([enc.finish()]);for(const m of all){m.drawn?.();m.inner.detail.watch?.(m,clip,w,h)}}
 return{device:dev,backend:dev.backend??"webgpu",loader,load,render,
  /** light and reflections from a .hdr or .exr file, a prefiltered environment in a .ktx2 file, or from a model whose file has light. Call it right away: its shaders compile while the file is on its way */
  async loadLighting(source,{quick=!warm}={}){
   if(source?.inner){if(!source.hasLighting)throw Error("the file of this model has no light");busy++;try{const e=await source.inner.light();if(gone)return e.texture.destroy();return this.setLighting(e)}finally{busy--;soon()}}
   const e={flat:true,float:quick};busy++;try{if(!(typeof source==="string"||source instanceof URL)||!/\.ktx2([?#]|$)/i.test(source))loader.warmupHdr({environment:e}).catch(()=>{});if(typeof source==="string"||source instanceof URL){const r=await fetch(source);if(!r.ok)throw Error(source+": HTTP "+r.status);source=new Uint8Array(await r.arrayBuffer())}
   if(!ArrayBuffer.isView(source))source=new Uint8Array(source instanceof ArrayBuffer?source:await source.arrayBuffer());
   // blocks that are ready
   if(source[0]===0xab)e.float=quick=false;
   const {environment,texture}=await loader.load(source,{environment:e});texture?.destroy();this.setLighting(environment);
   // uncompressed first, which takes fewer shaders but eight times the memory
   if(quick)(async()=>{while(!warm&&!gone)await new Promise(r=>setTimeout(r,200));if(gone||lighting.of!==environment)return;const {environment:c,texture}=await loader.load(source,{environment:{flat:true}});texture?.destroy();if(gone||lighting.of!==environment)return c.texture.destroy();this.setLighting(c);environment.texture.destroy()})().catch(()=>{})}finally{busy--;soon()}},
  /** environment of loader.load("sky.hdr", {environment: {flat: true}}) */setLighting(e){lighting=e?{of:e,view:e.texture.createView(),levels:e.levels}:black},
  /** also disposes all models and the lighting */
  dispose(){if(gone)return;gone=true;for(const m of [...models])m.dispose();lit?.dispose();dotting?.dispose();loader.dispose();lighting.of?.texture.destroy();lighting=black;targets?.all.forEach(t=>t.destroy());targets=null;table.destroy()}}}
