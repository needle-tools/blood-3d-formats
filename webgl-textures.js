// What the texture loader of brb does for gltf.js, for browsers without WebGPU: the browser decodes the images and WebGL makes their mipmaps, without compression.
// KTX2 files stay compressed where WebGL has a format for them.
// Light from .hdr and .exr files is blurred on the GPU into the same flat layout as in textures/env.js, with the same directions.
import {createPool} from "./textures/pool.js";
import {parsePng} from "./textures/png.js";
import {imageSize,unturned} from "./textures/size.js";
import {isKtx2,parseKtx2,ktx2Target,readKtx2,environmentLayout,readEnvironment} from "./textures/ktx2.js";
import {parseHdr} from "./textures/hdr-file.js";
import {environment,directions,SAMPLES} from "./textures/env.js";

const HEAD=`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp usampler2D;precision highp samplerCube;
`,SCREEN="#version 300 es\nvoid main(){gl_Position=vec4(float(gl_VertexID&1)*4.-1.,float(gl_VertexID>>1)*4.-1.,0.,1.);}";
// as dir() in env.js. l: pixels of a face, 1 if the faces go on beyond their edges, first row
const DIR=`uniform ivec3 l;
vec3 dir(vec2 g){float w=float(l.x);float more=l.y>0?1.25:1.;float f=floor((g.y+.5)/w);float u=((g.x+.5)*2./w-1.)*more;float v=(1.-(g.y-f*w+.5)*2./w)*more;
 return f<1.?vec3(1.,v,-u):f<2.?vec3(-1.,v,u):f<3.?vec3(u,1.,-v):f<4.?vec3(u,-1.,v):f<5.?vec3(u,v,1.):vec3(-u,v,-1.);}
vec2 here(){return vec2(gl_FragCoord.x-.5,gl_FragCoord.y-.5+float(l.z));}
`;
// the sharp level, as CUBE in env.js. s: rows of the file as they are, RGBE or half floats, three planes for each row. size: of the picture with whole blocks, of the file, grey: 2
const SKY=(exr)=>HEAD+DIR+`uniform usampler2D s;uniform ivec4 size;uniform int grey;out vec4 o;
vec3 px(int x,int y){x=min((x+size.x)%size.x,size.z-1);y=min(clamp(y,0,size.y-1),size.w-1);${exr?`int w=(size.z+1)&~1;uvec3 h=grey==2?uvec3(texelFetch(s,ivec2(x,y*3),0).x):uvec3(texelFetch(s,ivec2(x,y*3),0).x,texelFetch(s,ivec2(x,y*3+1),0).x,texelFetch(s,ivec2(x,y*3+2),0).x);return vec3(unpackHalf2x16(h.x|(h.y<<16u)),unpackHalf2x16(h.z).x);`
 :"uvec4 v=texelFetch(s,ivec2(x,y),0);return v.w==0u?vec3(0.):min(vec3(v.xyz)*exp2(float(v.w)-136.),vec3(65504.));"}}
vec3 sky(vec3 d){vec3 n=normalize(d);float v=asin(clamp(n.y,-1.,1.))/3.14159265;vec2 p=vec2((atan(n.z,-n.x)/6.2831853+.5)*float(size.x),(.5-v)*float(size.y))-.5;ivec2 i=ivec2(floor(p));vec2 f=p-floor(p);
 return mix(mix(px(i.x,i.y),px(i.x+1,i.y),f.x),mix(px(i.x,i.y+1),px(i.x+1,i.y+1),f.x),f.y);}
void main(){vec2 g=here();float w=float(l.x);vec3 d=dir(g);vec3 dx=(dir(g+vec2(1.,0.))-d)*.25;float r=mod(g.y,w);vec3 dy=(r>w-1.5?d-dir(g-vec2(0.,1.)):dir(g+vec2(0.,1.))-d)*.25;
 o=vec4(min((sky(d-dx-dy)+sky(d+dx-dy)+sky(d-dx+dy)+sky(d+dx+dy))*.25,vec3(65504.)),1.);}`;
// as BLUR in env.js. n: first direction, how many
const BLUR=HEAD+DIR+`uniform sampler2D d;uniform samplerCube t;uniform ivec2 n;out vec4 o;
void main(){vec3 z=normalize(dir(here()));vec3 a=normalize(cross(abs(z.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.),z));vec3 b=cross(z,a);vec3 c=vec3(0.);float w=0.;
 for(int i=n.x;i<n.x+n.y;i++){vec4 k=texelFetch(d,ivec2(i&63,i>>6),0);c+=textureLod(t,a*k.x+b*k.y+z*k.z,k.w).rgb*k.z;w+=k.z;}o=vec4(min(c/w,vec3(65504.)),1.);}`;
// the bytes of a pixel with a shared exponent, half the size of half floats. WebGL can't draw to that format, so they take a detour through a buffer
const SHARED=HEAD+`uniform sampler2D s;uniform int level;out vec4 o;
void main(){vec3 c=min(texelFetch(s,ivec2(gl_FragCoord.xy),level).rgb,vec3(65408.));float m=max(c.x,max(c.y,c.z));int e=m<exp2(-16.)?0:int((floatBitsToUint(m)>>23u)&255u)-111;if(int(m*exp2(float(24-e))+.5)==512)e++;
 uvec3 q=uvec3(c*exp2(float(24-e))+.5);uint v=q.x|(q.y<<9u)|(q.z<<18u)|(uint(e)<<27u);o=vec4(v&255u,(v>>8u)&255u,(v>>16u)&255u,v>>24u)/255.;}`;

const sniff=b=>b[0]===0xff&&b[1]===0xd8?"image/jpeg":b[0]===0x89&&b[1]===0x50?"image/png":b[0]===0x52&&b[1]===0x49&&b[8]===0x57&&b[9]===0x45?"image/webp":b[0]===0x23&&b[1]===0x3f?"image/vnd.radiance":b[0]===0x76&&b[1]===0x2f?"image/x-exr":isKtx2(b)?"image/ktx2":null;
const apple=/^Apple/.test(globalThis.navigator?.vendor??"");
const DRAW=`onmessage=async({data:[id,z]})=>{try{const i=await createImageBitmap(new Blob([z],{type:"image/jpeg"}),{premultiplyAlpha:"none",colorSpaceConversion:"none"}),w=i.width,h=i.height,x=new OffscreenCanvas(w,h).getContext("2d",{willReadFrequently:true});x.drawImage(i,0,0);const d=new Uint8Array(x.getImageData(0,0,w,h).data.buffer);postMessage([id,w,h,d],[d.buffer])}catch{postMessage([id])}}`;
const PLAIN={premultiplyAlpha:"none",colorSpaceConversion:"none"};
// a PNG with one pixel: red 200, alpha 2. Browsers that multiply it, whatever they are told, can't give red back
const PROBE="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4wcDABAADJwDL2FB1aQAAAABJRU5ErkJggg==";

/** memory: megabytes for textures. When half of it is taken, new ones get at most 1024 pixels wide, and at the end 512 */
export async function textures(dev,{assets,workers,memory}={}){
 const g=dev.gl,{edit,formats,reset,has}=dev.internals,phone=(globalThis.navigator?.maxTouchPoints??0)>2,base=assets&&new URL(String(assets).replace(/\/?$/,"/"),globalThis.document?.baseURI??globalThis.location?.href),pool=createPool({workers,base});
 // Without compression, textures take four times the memory. Phones close pages that use too much, so there large images get smaller as it fills up
 const room=(memory??(phone?384:1e6))*2**20;let used=0,gone=false,busy=0;const line=[],most=dev.limits.maxTextureDimension2D;
 const turn=async f=>{if(busy>=(phone?3:8))await new Promise(r=>line.push(r));busy++;try{return await f()}finally{busy--;line.shift()?.()}};
 const over=()=>{if(gone)throw Error("the texture loader was disposed");if(g.isContextLost())throw Error("GPU device lost")};

 // ---- images
 const element=async bytes=>{const u=URL.createObjectURL(new Blob([bytes])),i=new Image();i.src=u;try{await i.decode()}finally{URL.revokeObjectURL(u)}return i};
 // whether bitmaps come with the colours of the file. Older versions of Safari don't know the options; an <img> has worked everywhere for a long time
 let exact;const probe=()=>exact??=(async()=>{let ok=false;try{const b=await createImageBitmap(new Blob([Uint8Array.from(atob(PROBE),c=>c.charCodeAt(0))],{type:"image/png"}),PLAIN);if(gone||g.isContextLost())return true;const t=dev.createTexture({size:[1,1],format:"rgba8unorm",usage:4}),p=new Uint8Array(4);
   dev.queue.copyExternalImageToTexture({source:b},{texture:t},[1,1]);g.bindFramebuffer(g.FRAMEBUFFER,dev.internals.frame([t.createView()],null).gl);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,p);t.destroy();ok=Math.abs(p[0]-200)<4&&p[3]===2}catch{}return ok||!globalThis.Image})();
 // Safari takes 60 ms of the main thread for each bitmap of 2048 x 2048 pixels, and far less for plain pixels. So its PNGs are decoded by the workers of brb,
 // and JPEGs by the browser in workers of their own. Those have no alpha, so a 2D canvas gives back what was in the file
 const rows_=async bytes=>{let j;try{j=parsePng(bytes)}catch{return null}const {W,H,ct}=j;if(ct!==2&&ct!==6||W*H<2**18||Math.max(W,H)>most)return null;const z=new Uint8Array(j.size);let n=0;for(const c of j.idat){z.set(c,n);n+=c.length}
  try{const p=await pool.run({op:"inflate",z,size:j.raw,w:W,h:H,bpp:j.bpp},[z.buffer],j.raw);if(ct===6)return{width:W,height:H,pixels:p.subarray(0,W*H*4)};const o=new Uint32Array(W*H);for(let i=0,k=0;i<o.length;i++,k+=3)o[i]=p[k]|p[k+1]<<8|p[k+2]<<16|0xff000000;return{width:W,height:H,pixels:new Uint8Array(o.buffer)}}catch(e){if(gone)throw e;return null}};
 const helpers=[],calls=new Map();let next=0,blocked=false;const helper=()=>{const u=URL.createObjectURL(new Blob([DRAW],{type:"text/javascript"})),w=new Worker(u);w.onmessage=({data:[id,...x]})=>{calls.get(id)?.(x);calls.delete(id)};w.onerror=()=>{blocked=true;for(const f of calls.values())f([]);calls.clear()};return w};
 const drawn=async bytes=>{if(blocked||!globalThis.OffscreenCanvas)return null;try{while(helpers.length<4)helpers.push(helper())}catch{blocked=true;return null}const id=next++,z=unturned(bytes.slice(),"image/jpeg").buffer,[width,height,pixels]=await new Promise(r=>{calls.set(id,r);helpers[id%helpers.length].postMessage([id,z],[z])});// a canvas that is too large for the browser stays empty
  return pixels?.[3]===255&&Math.max(width,height)<=most?{width,height,pixels}:null};
 const decode=async(bytes,type)=>{if(apple&&type!=="image/webp"){const x=await(type==="image/png"?rows_:drawn)(bytes);if(x)return x}if(!await probe())return element(unturned(bytes,type));return createImageBitmap(new Blob([unturned(bytes,type)],{type}),PLAIN)};
 /** as in brb. channels: 1 if only red is used */
 async function image(bytes,mime,{srgb=false,channels=4}={}){return turn(async()=>{over();let s=await decode(bytes,mime),w=s.naturalWidth??s.width,h=s.naturalHeight??s.height,skip=0;const format=channels===1&&!srgb?"r8unorm":srgb?"rgba8unorm-srgb":"rgba8unorm",[,gf,type,one]=formats[format];
  try{over();if(Math.max(w,h)>most){const k=most/Math.max(w,h),b=await createImageBitmap(s,{...PLAIN,resizeWidth:Math.max(1,Math.floor(w*k)),resizeHeight:Math.max(1,Math.floor(h*k)),resizeQuality:"high"});s.close?.();s=b;w=s.width;h=s.height;over();if(Math.max(w,h)>most)throw Error("the image is larger than this GPU allows")}
   const size=()=>w*h*one*4/3/4**skip;while(Math.max(w,h)>>skip>512&&used+size()>room*(Math.max(w,h)>>skip>1024?.5:1))skip++;
   const make=(w,h)=>dev.createTexture({size:[w,h],format,mipLevelCount:1+Math.floor(Math.log2(Math.max(w,h))),usage:6});let t=make(w,h);edit(t);if(s.pixels&&one===1){const r=new Uint8Array(w*h);for(let i=0;i<r.length;i++)r[i]=s.pixels[i*4];s.pixels=r}s.pixels?g.texSubImage2D(g.TEXTURE_2D,0,0,0,w,h,gf,type,s.pixels):g.texSubImage2D(g.TEXTURE_2D,0,0,0,gf,type,s);g.generateMipmap(g.TEXTURE_2D);
   if(skip){const big=t;t=make(Math.max(1,w>>skip),Math.max(1,h>>skip));for(let l=0;l<t.mipLevelCount;l++){const a=Math.max(1,t.width>>l),b=Math.max(1,t.height>>l),{frame}=dev.internals,from=frame([big.createView({baseMipLevel:l+skip})],null).gl,to=frame([t.createView({baseMipLevel:l})],null).gl;g.bindFramebuffer(g.READ_FRAMEBUFFER,from);g.bindFramebuffer(g.DRAW_FRAMEBUFFER,to);g.blitFramebuffer(0,0,a,b,0,0,a,b,g.COLOR_BUFFER_BIT,g.NEAREST)}big.destroy()}
   const n=size();used+=n;t.drop.push(()=>{used-=n});return{texture:t,width:t.width,height:t.height,path:"browser"}}finally{s.close?.()}})}

 /** Blocks with the levels of the file. One level alone would flicker from afar, so that becomes pixels, for which WebGL makes the others */
 async function ktx2(bytes,{srgb=false,alpha=true,environment}={}){return turn(async()=>{over();const k=parseKtx2(bytes);if(environment)return prefiltered(bytes,k);if(k.hdr||k.faces>1)throw Error("HDR and cube maps in KTX2 files are only used as light with WebGL");const lone=k.levels===1&&Math.max(k.W,k.H)>4;let to=lone&&k.kind>=5?null:ktx2Target(k,has);const {levels,alpha:a}=await readKtx2(pool,bytes,k,{to,srgb,alpha});over();
  const format=(to?{bc7:"bc7-rgba-unorm",astc:"astc-4x4-unorm",etc2:a?"etc2-rgba8unorm":"etc2-rgb8unorm"}[to]:"rgba8unorm")+(srgb?"-srgb":""),[internal,gf,type,one]=formats[format];
  // leave out what is too large for the device or, when memory runs low, for the page
  const size=s=>levels.slice(s).reduce((n,l)=>n+l.data.length,0)*(lone&&!to?4/3:1);let skip=0;while(skip<levels.length-1&&(Math.max(levels[skip].width,levels[skip].height)>most||to&&((levels[skip].width|levels[skip].height)&3)===0&&used+size(skip)>room&&((levels[skip+1].width|levels[skip+1].height)&3)===0))skip++;
  const {width,height}=levels[skip];if(Math.max(width,height)>most)throw Error("the image is larger than this GPU allows");const all=lone&&!to?1+Math.floor(Math.log2(Math.max(width,height))):levels.length-skip,t=dev.createTexture({size:[width,height],format,mipLevelCount:all,usage:6});edit(t);
  levels.slice(skip).forEach(({data,width:w,height:h,row},l)=>{if(to){g.compressedTexSubImage2D(g.TEXTURE_2D,l,0,0,w,h,internal,data)}else{g.pixelStorei(g.UNPACK_ROW_LENGTH,row/4);g.texSubImage2D(g.TEXTURE_2D,l,0,0,w,h,gf,type,data);g.pixelStorei(g.UNPACK_ROW_LENGTH,0)}});
  if(all>levels.length-skip)g.generateMipmap(g.TEXTURE_2D);const n=size(skip);used+=n;t.drop.push(()=>{used-=n});return{texture:t,width,height,path:"cpu"}})}

 // ---- light
 async function prefiltered(bytes,k){if(!environmentLayout(k))throw Error("this KTX2 file isn't a prefiltered environment");const to=ktx2Target({...k,W:4,H:4},has),{levels,size}=await readEnvironment(pool,bytes,k,{layout:"flat",to});over();
  const {width,height}=levels[0],format={bc6h:"bc6h-rgb-ufloat",astcHdr:"astc-4x4-hdr"}[to]??"rgb9e5ufloat",[internal,gf,type]=formats[format];if(height>most)throw Error("the light is larger than this GPU allows");const t=dev.createTexture({size:[width,height],format,mipLevelCount:levels.length,usage:6});edit(t);
  levels.forEach(({data,width:w,height:h},l)=>to?g.compressedTexSubImage2D(g.TEXTURE_2D,l,0,0,w,h,internal,data):g.texSubImage2D(g.TEXTURE_2D,l,0,0,w,h,gf,type,new Uint32Array(data.buffer,data.byteOffset,data.length/4)));
  return{width:k.W,height:k.H,hdr:true,path:"cpu",environment:{texture:t,size,levels:levels.length}}}
 const programs=new Map(),program=code=>{let p=programs.get(code);if(!p){const x=g.createProgram();for(const [t,c] of [[g.VERTEX_SHADER,SCREEN],[g.FRAGMENT_SHADER,code]]){const s=g.createShader(t);g.shaderSource(s,c);g.compileShader(s);g.attachShader(x,s);g.deleteShader(s)}g.linkProgram(x);programs.set(code,p={x,done:false})}return p};
 const parallel=g.getExtension("KHR_parallel_shader_compile"),ready=async code=>{const p=program(code);if(p.done)return p.x;while(parallel&&!g.isContextLost()&&!g.getProgramParameter(p.x,parallel.COMPLETION_STATUS_KHR))await new Promise(r=>setTimeout(r,3));over();if(!g.getProgramParameter(p.x,g.LINK_STATUS))throw Error("a shader doesn't compile: "+g.getAttachedShaders(p.x).map(s=>g.getShaderInfoLog(s)).join(" ")+g.getProgramInfoLog(p.x));p.done=true;return p.x};
 const {plan}=environment({dev:{limits:dev.limits,createSampler(){}},layout(){}});
 // the rows of the file, as whole numbers
 async function rows(b,f){const {W,H}=f,exr=f.kind==="exr",t=g.createTexture(),w=exr?W+1&~1:W;if(Math.max(w,exr?H*3:H)>most)throw Error(`${W}x${H} is more than this GPU can take`);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,t);g.texStorage2D(g.TEXTURE_2D,1,exr?g.R16UI:g.RGBA8UI,w,exr?H*3:H);for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,g.NEAREST);reset();
  const put=({y,rows:n,b})=>{if(gone||g.isContextLost())return;edit({gl:t,target:g.TEXTURE_2D});g.pixelStorei(g.UNPACK_ROW_LENGTH,0);if(exr)g.texSubImage2D(g.TEXTURE_2D,0,0,y*3,w,n*3,g.RED_INTEGER,g.UNSIGNED_SHORT,new Uint16Array(b.buffer,b.byteOffset,b.byteLength>>1));else g.texSubImage2D(g.TEXTURE_2D,0,0,y,w,n,g.RGBA_INTEGER,g.UNSIGNED_BYTE,b)};
  try{if(!exr){const z=b.slice(f.at);await pool.run({op:"rgbe",z,W,H,strip:Math.max(4,Math.ceil(2**21/W/4)*4)},[z.buffer],b.length,put)}
   else{const {chunks,compression,channels,rows:R}=f,per=Math.max(1,Math.min(Math.ceil(64/R),Math.ceil(chunks.length/pool.workers))),jobs=[];for(let i=0;i<chunks.length;i+=per){const c=chunks.slice(i,i+per),z=new Uint8Array(c.reduce((n,x)=>n+x[1]-x[0],0)),list=[];let n=0;for(const [a,e,y,h] of c){z.set(b.subarray(a,e),n);list.push(n,e-a,y,h);n+=e-a}jobs.push(pool.run({op:"exr",z,list,W,rows:R,compression,channels},[z.buffer],n).then(r=>r.forEach(put)))}await Promise.all(jobs)}
   over();return t}catch(e){g.deleteTexture(t);throw e}}
 async function light(bytes){const f=parseHdr(bytes),exr=f.kind==="exr",W=f.W+3&~3,H=f.H+3&~3,codes=[SKY(exr),BLUR,SHARED];codes.forEach(program);const file=await rows(bytes,f),temp=[file],frames=[];
  try{const [sky,blur,shared]=await Promise.all(codes.map(ready)),{w,lv}=plan(W,phone?2**27:2**31,true),n=lv.length;over();reset();
   const at=(p,k)=>g.getUniformLocation(p,k),texture=(unit,target,internal,levels,w,h,filter)=>{const t=g.createTexture();g.activeTexture(g.TEXTURE0+unit);g.bindTexture(target,t);g.texStorage2D(target,levels,internal,w,h);g.texParameteri(target,g.TEXTURE_MIN_FILTER,filter?g.LINEAR_MIPMAP_LINEAR:levels>1?g.NEAREST_MIPMAP_NEAREST:g.NEAREST);g.texParameteri(target,g.TEXTURE_MAG_FILTER,filter?g.LINEAR:g.NEAREST);for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(target,k,g.CLAMP_TO_EDGE);return t};
   // with a filter that ignores smaller levels, Direct3D gives zeros even when a shader reads one of them directly
   const levels=Math.log2(w)+1,cube=texture(1,g.TEXTURE_CUBE_MAP,g.RGBA16F,levels,w,w,true),soft=texture(2,g.TEXTURE_2D,g.RGBA16F,n,lv[0].w,lv[0].w*6,false);temp.push(cube,soft);const frame=()=>{const f=g.createFramebuffer();frames.push(f);g.bindFramebuffer(g.FRAMEBUFFER,f);return f};
   // Face by face, and handed over after each one: a phone stops pages whose drawing takes too long at once
   const face=(p,w,i,more,y)=>{g.viewport(0,y,w,w);g.uniform3i(at(p,"l"),w,more,i*w-y);g.drawArrays(g.TRIANGLES,0,3);g.flush()};
   frame();g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,file);g.useProgram(sky);g.uniform1i(at(sky,"s"),0);g.uniform4i(at(sky,"size"),W,H,f.W,f.H);g.uniform1i(at(sky,"grey"),f.grey?2:1);
   for(let i=0;i<6;i++){g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_CUBE_MAP_POSITIVE_X+i,cube,0);face(sky,w,i,0,0)}
   g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,soft,0);for(let i=0;i<6;i++)face(sky,lv[0].w,i,1,i*lv[0].w);g.activeTexture(g.TEXTURE1);g.generateMipmap(g.TEXTURE_CUBE_MAP);
   const N=lv.map((v,i)=>i?SAMPLES[Math.min(i,4)-1]:0),all=N.reduce((a,b)=>a+b),d=new Float32Array((all+63&~63)*4);for(let i=1,k=0;i<n;k+=N[i++])directions(d,k,N[i],1-Math.sqrt(1-i/(n-1)),w,Math.min(i-2,1)*.5);
   temp.push(texture(3,g.TEXTURE_2D,g.RGBA32F,1,64,d.length/256,false));g.texSubImage2D(g.TEXTURE_2D,0,0,0,64,d.length/256,g.RGBA,g.FLOAT,d);g.useProgram(blur);g.uniform1i(at(blur,"t"),1);g.uniform1i(at(blur,"d"),3);
   for(let i=1,k=0;i<n;k+=N[i++]){g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,soft,i);g.uniform2i(at(blur,"n"),k,N[i]);for(let j=0;j<6;j++)face(blur,lv[i].w,j,1,j*lv[i].w)}
   // half the memory
   const t=dev.createTexture({size:[lv[0].w,lv[0].w*6],mipLevelCount:n,format:"rgb9e5ufloat",usage:4}),buffer=g.createBuffer();reset();const bytes_=texture(4,g.TEXTURE_2D,g.RGBA8,1,lv[0].w,lv[0].w*6,false);temp.push(bytes_);frame();g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,bytes_,0);
   g.bindBuffer(g.PIXEL_PACK_BUFFER,buffer);g.bufferData(g.PIXEL_PACK_BUFFER,lv[0].w**2*24,g.STREAM_COPY);g.bindBuffer(g.PIXEL_PACK_BUFFER,null);g.useProgram(shared);g.uniform1i(at(shared,"s"),2);g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D,soft);
   for(let i=0;i<n;i++){const v=lv[i].w;g.viewport(0,0,v,v*6);g.uniform1i(at(shared,"level"),i);g.drawArrays(g.TRIANGLES,0,3);g.bindBuffer(g.PIXEL_PACK_BUFFER,buffer);g.readPixels(0,0,v,v*6,g.RGBA,g.UNSIGNED_BYTE,0);g.bindBuffer(g.PIXEL_PACK_BUFFER,null);edit(t);g.bindBuffer(g.PIXEL_UNPACK_BUFFER,buffer);g.texSubImage2D(g.TEXTURE_2D,i,0,0,v,v*6,g.RGB,g.UNSIGNED_INT_5_9_9_9_REV,0);g.bindBuffer(g.PIXEL_UNPACK_BUFFER,null)}
   g.deleteBuffer(buffer);return{width:f.W,height:f.H,hdr:true,path:"browser",environment:{texture:t,size:w,levels:n}}}
  finally{temp.forEach(t=>g.deleteTexture(t));frames.forEach(f=>g.deleteFramebuffer(f));reset()}}

 const start=()=>pool.start(1),faithful=await probe();
 return{format:null,block:null,internals:{dev,pool:{start:async()=>{}},compiler:null},
  /** {mime, width, height} from the header. gltf.js lets the browser decode tiny images itself, unless that would change their colours */
  info(bytes){const mime=sniff(bytes);if(!mime)return{mime,width:0,height:0};const [w,h]=imageSize(bytes,mime);return{mime,width:faithful?w:Math.max(w,64),height:h}},
  async load(source,o={}){if(!ArrayBuffer.isView(source)){if(typeof source==="string"||source instanceof URL)source=await fetch(source);source=new Uint8Array(source instanceof ArrayBuffer?source:await source.arrayBuffer())}const bytes=new Uint8Array(source.buffer,source.byteOffset,source.byteLength),mime=sniff(bytes)??o.mimeType;if(!mime)throw Error("unknown image type");over();
   if(mime==="image/ktx2")return ktx2(bytes,o);if(!/radiance|exr/.test(mime))return image(bytes,mime,o);if(!o.environment)throw Error("only light is loaded from .hdr and .exr files with WebGL");return light(bytes)},
  small(source,o){return this.load(source,o)},async warmup(){},async prepare(){},
  /** the shaders for the light compile while its file is on the way */
  async warmupHdr(){start();[SKY(false),BLUR,SHARED].forEach(program)},trim(){pool.trim()},
  /** megabytes that textures take now */
  get used(){return used/2**20},
  dispose(){if(gone)return;gone=true;pool.dispose();helpers.forEach(w=>w.terminate());for(const f of calls.values())f([]);calls.clear();for(const p of programs.values())g.deleteProgram(p.x);programs.clear();line.splice(0).forEach(f=>f())}}}
