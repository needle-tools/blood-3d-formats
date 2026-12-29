// For browsers without WebGPU: the part of the WebGPU interface that gltf.js uses, on WebGL 2. Only loaded where it's needed.
// Shaders are translated on the device, see wgsl.js. Storage buffers are textures of whole numbers. Commands run right away instead of being recorded, so what goes to
// a buffer has to be there before the pass that reads it, as in gltf.js.
import {translate} from "./wgsl.js";
import {textures} from "./webgl-textures.js";

// GL has the first row of a texture at the bottom, and so does everything that is drawn into one here: pictures are upside down in GL's eyes, and right for WebGPU.
// The canvas is the other way round. g_flip in the shaders tells which one it is.
const FORMATS=g=>({"rgba8unorm":[g.RGBA8,g.RGBA,g.UNSIGNED_BYTE,4],"rgba8unorm-srgb":[g.SRGB8_ALPHA8,g.RGBA,g.UNSIGNED_BYTE,4],"r8unorm":[g.R8,g.RED,g.UNSIGNED_BYTE,1],"rg8unorm":[g.RG8,g.RG,g.UNSIGNED_BYTE,2],"rg16float":[g.RG16F,g.RG,g.HALF_FLOAT,4],"r16float":[g.R16F,g.RED,g.HALF_FLOAT,2],
 "rgba16float":[g.RGBA16F,g.RGBA,g.HALF_FLOAT,8],"rgb9e5ufloat":[g.RGB9_E5,g.RGB,g.UNSIGNED_INT_5_9_9_9_REV,4],"r32float":[g.R32F,g.RED,g.FLOAT,4],"rgba32float":[g.RGBA32F,g.RGBA,g.FLOAT,16],"r32uint":[g.R32UI,g.RED_INTEGER,g.UNSIGNED_INT,4],
 "depth16unorm":[g.DEPTH_COMPONENT16],"depth24plus":[g.DEPTH_COMPONENT24],"depth32float":[g.DEPTH_COMPONENT32F]});
// blocks of 4 x 4 pixels, for textures in KTX2 files. Their fourth word: bytes of a block
function blocks(g,formats){const has={},add=(name,ext,list)=>{const x=g.getExtension(ext);if(x)for(const [f,k,n] of list)formats[f]=[x[k],0,0,n,true];has[name]=!!x;return x};
 add("bc6h","EXT_texture_compression_bptc",[["bc6h-rgb-ufloat","COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT",16]]);
 add("bc7","EXT_texture_compression_bptc",[["bc7-rgba-unorm","COMPRESSED_RGBA_BPTC_UNORM_EXT",16],["bc7-rgba-unorm-srgb","COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT",16]]);
 add("astc","WEBGL_compressed_texture_astc",[["astc-4x4-unorm","COMPRESSED_RGBA_ASTC_4x4_KHR",16],["astc-4x4-unorm-srgb","COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR",16]])?.getSupportedProfiles().includes("hdr")&&add("astcHdr","WEBGL_compressed_texture_astc",[["astc-4x4-hdr","COMPRESSED_RGBA_ASTC_4x4_KHR",16]]);
 add("etc2","WEBGL_compressed_texture_etc",[["etc2-rgb8unorm","COMPRESSED_RGB8_ETC2",8],["etc2-rgb8unorm-srgb","COMPRESSED_SRGB8_ETC2",8],["etc2-rgba8unorm","COMPRESSED_RGBA8_ETC2_EAC",16],["etc2-rgba8unorm-srgb","COMPRESSED_SRGB8_ALPHA8_ETC2_EAC",16]]);return has}
const USAGE={INDEX:16,COPY_DST:8,UNIFORM:64,STORAGE:128,COPY_SRC:4,MAP_READ:1,MAP_WRITE:2,VERTEX:32},TEXTURE={COPY_SRC:1,COPY_DST:2,TEXTURE_BINDING:4,STORAGE_BINDING:8,RENDER_ATTACHMENT:16};
const COMPARE=["never","less","equal","less-equal","greater","not-equal","greater-equal","always"],WRAP={"repeat":"REPEAT","clamp-to-edge":"CLAMP_TO_EDGE","mirror-repeat":"MIRRORED_REPEAT"};
const FACTOR={"zero":"ZERO","one":"ONE","src":"SRC_COLOR","one-minus-src":"ONE_MINUS_SRC_COLOR","src-alpha":"SRC_ALPHA","one-minus-src-alpha":"ONE_MINUS_SRC_ALPHA","dst":"DST_COLOR","one-minus-dst":"ONE_MINUS_DST_COLOR","dst-alpha":"DST_ALPHA","one-minus-dst-alpha":"ONE_MINUS_DST_ALPHA"};
const OPERATION={"add":"FUNC_ADD","subtract":"FUNC_SUBTRACT","reverse-subtract":"FUNC_REVERSE_SUBTRACT","min":"MIN","max":"MAX"},SHAPES={"point-list":0,"line-list":1,"line-strip":3,"triangle-list":4,"triangle-strip":5};
const wait=ms=>new Promise(r=>setTimeout(r,ms)),sizeOf=s=>Array.isArray(s)?s:typeof s==="number"?[s]:s[Symbol.iterator]?[...s]:[s.width,s.height??1,s.depthOrArrayLayers??1];

/** gl: a WebGL 2 context that can draw to half floats */
export function createDevice(gl){
 const g=gl,formats=FORMATS(g),has=blocks(g,formats),most=g.getParameter(g.MAX_TEXTURE_SIZE),shift=Math.floor(Math.log2(most)),row=2**shift,units=g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS),apart=g.getParameter(g.MAX_VERTEX_TEXTURE_IMAGE_UNITS),errors=[];
 const parallel=g.getExtension("KHR_parallel_shader_compile"),msaa=Math.max(0,...g.getInternalformatParameter(g.RENDERBUFFER,g.RGBA16F,g.SAMPLES)??[]);
 let gone=null,lose;const lost=new Promise(r=>{lose=(reason,message)=>{if(!gone){gone={reason,message};r(gone)}}});
 const canvas=g.canvas,onLost=e=>{e.preventDefault();lose("unknown","the browser took the WebGL context back")};canvas.addEventListener("webglcontextlost",onLost);
 // the errors since the last time, without those about memory
 const drain=()=>{let memory=false;for(let e,n=0;n<20&&(e=g.getError())&&e!==g.CONTEXT_LOST_WEBGL;n++)if(e===g.OUT_OF_MEMORY)memory=true;else errors.push("WebGL error 0x"+e.toString(16));return memory};

 // ---- what is set at the moment, so that nothing is set twice
 const bound=[];let program=null,shown=null,elements=null,pass=null;
 // the last unit is where textures are changed
 const spare=Math.min(units+apart,g.getParameter(g.MAX_COMBINED_TEXTURE_IMAGE_UNITS))-1;
 const edit=t=>{g.activeTexture(g.TEXTURE0+spare);g.bindTexture(t.target,t.gl);bound[spare]=null};
 const straight=()=>{g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,false);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.NONE);g.pixelStorei(g.UNPACK_ALIGNMENT,1)};straight();

 // ---- textures
 function createTexture({size,format,usage=0,mipLevelCount:levels=1,sampleCount:samples=1,dimension="2d"}){const [w,h=1,layers=1]=sizeOf(size),[internal]=formats[format]??[],list=sizeOf(size).length>2;if(!internal)throw Error("no WebGL format for "+format);
  const t={width:w,height:h,depthOrArrayLayers:layers,mipLevelCount:levels,sampleCount:samples,format,frames:new Set(),drop:[],gl:null,buffer:null,first:0,last:1000,
   createView({baseMipLevel:first=0,mipLevelCount:count=levels-first,baseArrayLayer:layer=0}={}){return{texture:t,first,count,layer}},
   destroy(){if(t.gl)g.deleteTexture(t.gl);if(t.buffer)g.deleteRenderbuffer(t.buffer);for(const f of t.frames)f.end();t.drop.forEach(f=>f());t.drop.length=0;t.gl=t.buffer=null;bound.fill(null)}};
  if(samples>1||!(usage&(TEXTURE.TEXTURE_BINDING|TEXTURE.COPY_DST))){t.buffer=g.createRenderbuffer();g.bindRenderbuffer(g.RENDERBUFFER,t.buffer);const n=Math.min(samples,msaa);n>1?g.renderbufferStorageMultisample(g.RENDERBUFFER,n,internal,w,h):g.renderbufferStorage(g.RENDERBUFFER,internal,w,h);return t}
  t.gl=g.createTexture();
  // a size with three numbers makes a list of layers, even if it is one: how it will be read isn't known yet
  t.target=dimension==="3d"?g.TEXTURE_3D:list?g.TEXTURE_2D_ARRAY:g.TEXTURE_2D;edit(t);if(t.target!==g.TEXTURE_2D)g.texStorage3D(t.target,levels,internal,w,h,layers);else g.texStorage2D(t.target,levels,internal,w,h);
  // only for reading single pixels: samplers have their own
  g.texParameteri(t.target,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(t.target,g.TEXTURE_MAG_FILTER,g.NEAREST);return t}
 const flat=(t,o)=>{if(t.target!==g.TEXTURE_2D)throw Error("only flat textures can be filled");edit(t);return sizeOf(o??[0,0])};
 // arrays of the kind that a format needs
 const kinds={[g.UNSIGNED_BYTE]:Uint8Array,[g.HALF_FLOAT]:Uint16Array,[g.FLOAT]:Float32Array,[g.UNSIGNED_INT]:Uint32Array,[g.UNSIGNED_INT_5_9_9_9_REV]:Uint32Array},typed=(d,K)=>{const b=ArrayBuffer.isView(d)?d:new Uint8Array(d),n=K.BYTES_PER_ELEMENT;return b.byteOffset%n?new K(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),0,Math.floor(b.byteLength/n)):new K(b.buffer,b.byteOffset,Math.floor(b.byteLength/n))};

 // ---- buffers. For storage: a texture with as many words in a row as fit
 function createBuffer({size,usage,mappedAtCreation}){const words=Math.ceil(size/4),storage=usage&USAGE.STORAGE,index=usage&USAGE.INDEX,b={size,gl:null,texture:null,
   // indices can't be read from a texture. Until split() says which parts are indices, everything stays in memory
   memory:index||mappedAtCreation?new Uint8Array(words*4):null,changed:false,parts:null,elements:null,
   getMappedRange:()=>b.memory.buffer,unmap(){b.changed=true;if(!index){b.sync();b.memory=null}},
   write(from,d){if(b.memory){b.memory.set(new Uint8Array(d.buffer,d.byteOffset,d.byteLength),from);b.changed=true}else b.send(from,d)},
   send(from,d){if(b.gl){g.bindBuffer(g.UNIFORM_BUFFER,b.gl);g.bufferSubData(g.UNIFORM_BUFFER,from,d);return}
    // the rest of a row, whole rows, and the start of one
    const u=typed(d,Uint32Array);edit(b.texture);g.pixelStorei(g.UNPACK_ROW_LENGTH,0);for(let at=from/4,k=0;k<u.length;){const x=at%row,n=x||u.length-k<row?Math.min(row-x,u.length-k):Math.floor((u.length-k)/row)*row;g.texSubImage2D(g.TEXTURE_2D,0,x,Math.floor(at/row),Math.min(n,row),Math.ceil(n/row),g.RED_INTEGER,g.UNSIGNED_INT,u,k);at+=n;k+=n}},
   sync(){if(b.changed){b.changed=false;if(storage)b.send(0,b.memory);if(b.elements){g.deleteBuffer(b.elements);b.elements=null}}},
   // list: [first byte, bytes] of all indices that will ever be used. The rest leaves the memory
   split(list){const all=list.slice().sort((p,q)=>p[0]-q[0]),parts=[];let n=0;for(const [from,bytes] of all){const p=parts.at(-1);if(p&&from<=p.end){if(from+bytes>p.end){n+=from+bytes-p.end;p.end=from+bytes}}else{n=n+3&~3;const start=from&~3;parts.push({from:start,end:from+bytes,to:n});n+=from+bytes-start}}
    b.sync();const m=new Uint8Array(n+3&~3);for(const p of parts)m.set(b.memory.subarray(p.from,p.end),p.to);b.memory=null;b.parts=parts;elements=b.elements=g.createBuffer();g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,b.elements);g.bufferData(g.ELEMENT_ARRAY_BUFFER,m,g.STATIC_DRAW)},
   place(at){if(!b.elements){b.elements=g.createBuffer();g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,b.elements);g.bufferData(g.ELEMENT_ARRAY_BUFFER,b.memory,g.STATIC_DRAW);elements=b.elements}if(elements!==b.elements)g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,elements=b.elements);if(!b.parts)return at;
    let a=0,z=b.parts.length-1;while(a<z){const m=a+z+1>>1;if(b.parts[m].from<=at)a=m;else z=m-1}return at-b.parts[a].from+b.parts[a].to},
   destroy(){b.texture?.destroy();if(b.gl)g.deleteBuffer(b.gl);if(b.elements){if(elements===b.elements)elements=null;g.deleteBuffer(b.elements)}b.memory=b.elements=b.gl=null}};
  if(storage)b.texture=createTexture({size:[Math.min(words,row),Math.ceil(words/row)],format:"r32uint",usage:TEXTURE.TEXTURE_BINDING});else if(usage&USAGE.UNIFORM){b.gl=g.createBuffer();g.bindBuffer(g.UNIFORM_BUFFER,b.gl);g.bufferData(g.UNIFORM_BUFFER,size,g.DYNAMIC_DRAW)}return b}

 function createSampler({addressModeU:u="clamp-to-edge",addressModeV:v="clamp-to-edge",addressModeW:w="clamp-to-edge",magFilter:l="nearest",minFilter:s="nearest",mipmapFilter:m="nearest",lodMinClamp:from,lodMaxClamp:to,compare}={}){const x=g.createSampler(),set=(k,y)=>g.samplerParameteri(x,k,y);
  set(g.TEXTURE_WRAP_S,g[WRAP[u]]);set(g.TEXTURE_WRAP_T,g[WRAP[v]]);set(g.TEXTURE_WRAP_R,g[WRAP[w]]);set(g.TEXTURE_MAG_FILTER,g[l.toUpperCase()]);set(g.TEXTURE_MIN_FILTER,g[s.toUpperCase()+"_MIPMAP_"+m.toUpperCase()]);
  if(from!==undefined)g.samplerParameterf(x,g.TEXTURE_MIN_LOD,from);if(to!==undefined)g.samplerParameterf(x,g.TEXTURE_MAX_LOD,to);if(compare){set(g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);set(g.TEXTURE_COMPARE_FUNC,g.NEVER+COMPARE.indexOf(compare))}return{gl:x}}

 // ---- pipelines. Those that differ only in how they draw share a program
 const programs=new Map();
 function build(d){const text=(s,stage)=>s?translate(s.module.code,{stage,entry:s.entryPoint,constants:s.constants,shift}):{code:"#version 300 es\nvoid main(){}",bindings:[]},v=text(d.vertex,"vertex"),f=text(d.fragment,"fragment"),key=v.code+f.code;let p=programs.get(key);if(p)return p;
  const compile=(type,code)=>{const s=g.createShader(type);g.shaderSource(s,code);g.compileShader(s);return s},vs=compile(g.VERTEX_SHADER,v.code),fs=compile(g.FRAGMENT_SHADER,f.code),x=g.createProgram();g.attachShader(x,vs);g.attachShader(x,fs);g.linkProgram(x);
  programs.set(key,p=(async()=>{if(parallel)while(!gone&&!g.getProgramParameter(x,parallel.COMPLETION_STATUS_KHR))await wait(3);else await wait(0);
   if(gone)throw Error("GPU device lost: "+gone.message);if(!g.getProgramParameter(x,g.LINK_STATUS))throw Error("a shader doesn't compile: "+[vs,fs].map(s=>g.getShaderInfoLog(s)??"").join(" ").trim().slice(0,600)+" "+g.getProgramInfoLog(x));
   g.deleteShader(vs);g.deleteShader(fs);const r={gl:x,flip:g.getUniformLocation(x,"g_flip"),first:g.getUniformLocation(x,"g_first"),side:0,high:0,from:0,uses:[]};g.useProgram(program=x);shown=null;let unit=0,block=0;const seen=new Set();
   for(const b of [...v.bindings,...f.bindings]){if(seen.has(b.name))continue;seen.add(b.name);if(b.type==="buffer"){const i=g.getUniformBlockIndex(x,b.name);if(i===g.INVALID_INDEX)continue;g.uniformBlockBinding(x,i,block);r.uses.push({...b,unit:block++});continue}
    const l=g.getUniformLocation(x,b.name),levels=b.levels&&g.getUniformLocation(x,b.levels);if(!l&&!levels)continue;if(l)g.uniform1i(l,unit);r.uses.push({...b,unit:unit++,levels,count:-1})}
   return r})());p.catch(()=>programs.delete(key));return p}
 async function createRenderPipelineAsync(d){const p=await build(d),t=d.primitive??{},z=d.depthStencil,c=d.fragment?.targets?.[0],b=c?.blend;
  return{...p,program:p,shape:SHAPES[t.topology??"triangle-list"],cull:t.cullMode&&t.cullMode!=="none"?g[t.cullMode.toUpperCase()]:0,ccw:t.frontFace!=="cw",depth:!!z,writes:!!z?.depthWriteEnabled,test:g.NEVER+Math.max(0,COMPARE.indexOf(z?.depthCompare??"always")),bias:z?.depthBias??0,slope:z?.depthBiasSlopeScale??0,mask:c?c.writeMask??15:0,
   blend:b&&[g[OPERATION[b.color.operation??"add"]],g[OPERATION[b.alpha.operation??"add"]],...[b.color.srcFactor??"one",b.color.dstFactor??"zero",b.alpha.srcFactor??"one",b.alpha.dstFactor??"zero"].map(x=>g[FACTOR[x]])]}}

 // ---- drawing
 const frames=new Map();let ids=0;const id=t=>t.id??=++ids;
 function frame(colour,depth){const key=[...colour,depth].map(v=>v?`${id(v.texture)}.${v.first}.${v.layer}`:"").join();let f=frames.get(key);if(f)return f;const x=g.createFramebuffer(),all=[...colour,depth].filter(Boolean);g.bindFramebuffer(g.FRAMEBUFFER,x);
  const attach=(at,{texture:t,first,layer})=>t.buffer?g.framebufferRenderbuffer(g.FRAMEBUFFER,at,g.RENDERBUFFER,t.buffer):t.target===g.TEXTURE_2D?g.framebufferTexture2D(g.FRAMEBUFFER,at,g.TEXTURE_2D,t.gl,first):g.framebufferTextureLayer(g.FRAMEBUFFER,at,t.gl,first,layer);
  colour.forEach((v,i)=>v&&attach(g.COLOR_ATTACHMENT0+i,v));if(depth)attach(g.DEPTH_ATTACHMENT,depth);g.drawBuffers(colour.length?colour.map((v,i)=>v?g.COLOR_ATTACHMENT0+i:g.NONE):[g.NONE]);
  f={gl:x,end(){frames.delete(key);g.deleteFramebuffer(x);for(const v of all)v.texture.frames.delete(f)}};for(const v of all)v.texture.frames.add(f);frames.set(key,f);return f}
 function beginRenderPass({colorAttachments:colour=[],depthStencilAttachment:deep}){const views=colour.map(c=>c?.view??null),first=views.find(Boolean)??deep.view,screen=!!first.canvas,l=first.first??0,w=screen?first.width:Math.max(1,first.texture.width>>l),h=screen?first.height:Math.max(1,first.texture.height>>l),f=screen?null:frame(views,deep?.view??null);
  g.bindFramebuffer(g.FRAMEBUFFER,f?.gl??null);g.viewport(0,0,w,h);shown=null;g.disable(g.SCISSOR_TEST);
  colour.forEach((c,i)=>{if(c?.loadOp==="clear"){g.colorMask(true,true,true,true);const v=c.clearValue??[0,0,0,0];g.clearBufferfv(g.COLOR,i,"r" in v?[v.r,v.g,v.b,v.a]:v)}});if(deep?.depthLoadOp==="clear"){g.depthMask(true);g.clearBufferfv(g.DEPTH,0,[deep.depthClearValue??0])}
  const groups=[],side=screen?1:-1;let p=null,index=null,wide=2;
  const apply=()=>{const x=p;if(shown===x)return;if(program!==x.gl)g.useProgram(program=x.gl);const s=x.program;if(x.flip&&(s.side!==side||s.high!==h)){s.side=side;s.high=h;g.uniform2f(x.flip,side,h)}shown=x;
   if(x.cull){g.enable(g.CULL_FACE);g.cullFace(x.cull)}else g.disable(g.CULL_FACE);g.frontFace(x.ccw===(side>0)?g.CCW:g.CW);if(x.depth){g.enable(g.DEPTH_TEST);g.depthMask(x.writes);g.depthFunc(x.test)}else g.disable(g.DEPTH_TEST);
   if(x.bias||x.slope){g.enable(g.POLYGON_OFFSET_FILL);g.polygonOffset(x.slope,x.bias)}else g.disable(g.POLYGON_OFFSET_FILL);g.colorMask(!!(x.mask&1),!!(x.mask&2),!!(x.mask&4),!!(x.mask&8));
   if(x.blend){g.enable(g.BLEND);const [c,a,...f]=x.blend;g.blendEquationSeparate(c,a);g.blendFuncSeparate(...f)}else g.disable(g.BLEND)};
  // what is attached to a pass can be read in another level of the same texture, so levels are limited to those of the view
  const texture=(unit,t,first,last,sampler)=>{const b=bound[unit]??={t:null,s:undefined};if(b.t!==t){g.activeTexture(g.TEXTURE0+unit);g.bindTexture(t.target,t.gl);b.t=t}if(t.first!==first||t.last!==last){g.activeTexture(g.TEXTURE0+unit);if(b.t!==t)g.bindTexture(t.target,t.gl);g.texParameteri(t.target,g.TEXTURE_BASE_LEVEL,t.first=first);g.texParameteri(t.target,g.TEXTURE_MAX_LEVEL,t.last=last)}if(b.s!==sampler)g.bindSampler(unit,b.s=sampler)};
  const ready=from=>{apply();const s=p.program;if(p.first&&s.from!==from)g.uniform1i(p.first,s.from=from);for(const u of p.uses){const r=groups[u.group].at[u.binding];
    if(u.type==="texture"){const last=r.first+r.count-1;texture(u.unit,r.texture,r.first,last,u.sampler?groups[u.sampler[0]].at[u.sampler[1]].gl:null);if(u.levels&&u.count!==r.count)g.uniform1i(u.levels,u.count=r.count)}
    else if(u.type==="storage"){if(r.buffer.changed){r.buffer.sync()}texture(u.unit,r.buffer.texture,0,0,null)}else if(r.size)g.bindBufferRange(g.UNIFORM_BUFFER,u.unit,r.buffer.gl,r.offset??0,r.size);else g.bindBufferBase(g.UNIFORM_BUFFER,u.unit,r.buffer.gl)}};
  return pass={setPipeline(x){p=x},setBindGroup(i,x,offsets){groups[i]=offsets?.length?{at:x.at.map((r,j)=>j===x.moves?{...r,offset:(r.offset??0)+offsets[0]}:r)}:x},setIndexBuffer(b,format){index=b;wide=format==="uint32"?4:2},setViewport(x,y,a,b,n,f){g.viewport(x,side>0?h-y-b:y,a,b);g.depthRange(n,f)},setScissorRect(x,y,a,b){g.enable(g.SCISSOR_TEST);g.scissor(x,side>0?h-y-b:y,a,b)},
   draw(n,many=1,first=0,from=0){if(gone)return;ready(from);many>1?g.drawArraysInstanced(p.shape,first,n,many):g.drawArrays(p.shape,first,n)},
   drawIndexed(n,many=1,first=0,base=0,from=0){if(gone)return;if(base)throw Error("no base vertex in WebGL");ready(from);const at=index.place(first*wide),t=wide===4?g.UNSIGNED_INT:g.UNSIGNED_SHORT;many>1?g.drawElementsInstanced(p.shape,n,t,at,many):g.drawElements(p.shape,n,t,at)},
   end(){if(gone)return;g.disable(g.SCISSOR_TEST);const unused=[];let resolved=false;colour.forEach((c,i)=>{if(c?.resolveTarget){const to=c.resolveTarget;g.bindFramebuffer(g.READ_FRAMEBUFFER,f.gl);g.readBuffer(g.COLOR_ATTACHMENT0+i);g.bindFramebuffer(g.DRAW_FRAMEBUFFER,frame([to],null).gl);g.bindFramebuffer(g.READ_FRAMEBUFFER,f.gl);g.blitFramebuffer(0,0,w,h,0,0,w,h,g.COLOR_BUFFER_BIT,g.NEAREST);resolved=true}if(c?.storeOp==="discard")unused.push(g.COLOR_ATTACHMENT0+i)});
    if(deep?.depthStoreOp==="discard")unused.push(g.DEPTH_ATTACHMENT);if(unused.length&&f){if(!resolved)g.bindFramebuffer(g.READ_FRAMEBUFFER,f.gl);g.invalidateFramebuffer(g.READ_FRAMEBUFFER,unused)}pass=null}}}

 const later=async()=>{if(gone)return;const s=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);g.flush();for(;;){if(gone)return;const r=s?g.clientWaitSync(s,0,0):g.CONDITION_SATISFIED;if(r!==g.TIMEOUT_EXPIRED)break;await wait(2)}g.deleteSync(s)};
 const device={gl,backend:"webgl",lost,errors,features:new Set(),adapterInfo:{vendor:"",architecture:"webgl"},usage:{buffer:USAGE,texture:TEXTURE},
  limits:{maxTextureDimension2D:most,maxStorageBufferBindingSize:Math.min(row*most*4,2**30),maxBufferSize:Math.min(row*most*4,2**30),maxUniformBufferBindingSize:g.getParameter(g.MAX_UNIFORM_BLOCK_SIZE),
   // in WebGPU, buffers don't count as textures. The pixels of large materials read one
   maxSampledTexturesPerShaderStage:Math.min(units,apart)-1},
  createTextureLoader:(d,o)=>textures(d,o),createTexture,createBuffer,createSampler,createRenderPipelineAsync,
  createShaderModule:({code})=>({code}),createBindGroupLayout:x=>x,createPipelineLayout:x=>x,createBindGroup:({layout,entries})=>{const at=[];for(const e of entries)at[e.binding]=e.resource;return{at,moves:layout?.entries?.find(e=>e.buffer?.hasDynamicOffset)?.binding}},
  createCommandEncoder:()=>({beginRenderPass,finish(){}}),
  pushErrorScope(){drain()},async popErrorScope(){return drain()?{message:"out of memory"}:null},
  queue:{submit(){},onSubmittedWorkDone:later,
   writeBuffer(b,to,d,from=0,n){if(gone)return;const one=ArrayBuffer.isView(d)&&d.BYTES_PER_ELEMENT||1,a=(ArrayBuffer.isView(d)?d.byteOffset:0)+from*one,bytes=n===undefined?d.byteLength-from*one:n*one;b.write(to,new Uint8Array(ArrayBuffer.isView(d)?d.buffer:d,a,bytes))},
   writeTexture({texture:t,mipLevel:l=0,origin},d,{offset=0,bytesPerRow},size){if(gone)return;const [x,y=0]=flat(t,origin),[w,h=1]=sizeOf(size),[,format,type,bytes]=formats[t.format];g.pixelStorei(g.UNPACK_ROW_LENGTH,bytesPerRow?bytesPerRow/bytes:0);g.texSubImage2D(g.TEXTURE_2D,l,x,y,w,h,format,type,typed(d,kinds[type]),offset/kinds[type].BYTES_PER_ELEMENT);g.pixelStorei(g.UNPACK_ROW_LENGTH,0)},
   copyExternalImageToTexture({source:s},{texture:t,mipLevel:l=0,origin},size){if(gone)return;const [x,y=0]=flat(t,origin),[w,h=1]=sizeOf(size),[,format,type]=formats[t.format];
    // browsers that can't resize while they decode give the whole picture again
    if(s.width!==w||s.height!==h){g.texParameteri(g.TEXTURE_2D,g.TEXTURE_BASE_LEVEL,t.first=0);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAX_LEVEL,t.last=1000);g.generateMipmap(g.TEXTURE_2D)}else g.texSubImage2D(g.TEXTURE_2D,l,x,y,format,type,s)}},
  // for webgl-textures.js: how a texture is reached, and what it has to call after it has set things itself
  internals:{edit,formats,has,frame,reset(){program=shown=elements=null;bound.length=0;g.bindVertexArray(null);for(let i=0;i<=spare;i++)g.bindSampler(i,null);for(const c of [g.BLEND,g.DEPTH_TEST,g.CULL_FACE,g.SCISSOR_TEST,g.POLYGON_OFFSET_FILL])g.disable(c);g.colorMask(true,true,true,true);g.bindFramebuffer(g.FRAMEBUFFER,null);straight()}},
  /** errors of WebGL so far. Asking takes time, so nothing here does it by itself */
  check(){drain();return errors},
  destroy(){lose("destroyed","the device was destroyed");canvas.removeEventListener("webglcontextlost",onLost)}};
 // methods can be replaced and taken back, as those of a GPUDevice
 device.internals.reset();return Object.create(device)}

/** A renderer for a canvas, with WebGL 2. create: createRenderer() of gltf.js */
export async function open(canvas,{format,...options},create){
 const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:"high-performance"});if(!gl)throw Error("this browser has neither WebGPU nor WebGL 2 for the canvas");
 // after a lost context, the canvas gets a new one a little later
 if(gl.isContextLost()){await Promise.race([new Promise(r=>canvas.addEventListener("webglcontextrestored",r,{once:true})),wait(5000)]);if(gl.isContextLost())throw Error("the WebGL context of the canvas is lost")}
 if(!gl.getExtension("EXT_color_buffer_float")&&!gl.getExtension("EXT_color_buffer_half_float"))throw Error("this device can't draw to half floats with WebGL");
 const dev=createDevice(gl),r=await create(dev,{...options,format:"rgba8unorm"}),{render,load,loadLighting,dispose}=r;
 const target=()=>{const s={canvas:true,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,createView:()=>s};return s};let gone=false;
 // Small textures first are of no use here: nothing has to compile before the full ones
 return Object.assign(r,{canvas,render(model,o){if(!gone&&!gl.isContextLost())render(model,{...o,target:o.target??target()})},
  async load(source,o={}){const m=await load(source,{...o,quick:false}),b=m.geometry;if(gl.isContextLost())throw Error("GPU device lost: the browser took the WebGL context back");if(b.memory)b.split([...m.solid,...m.blended].filter(x=>x.format).map(x=>[x.first*x.format*2,x.count*x.format*2]));return m},
  loadLighting(source,o={}){return loadLighting.call(r,source,{...o,quick:false})},dispose(){if(gone)return;gone=true;dispose();dev.destroy()}})}
