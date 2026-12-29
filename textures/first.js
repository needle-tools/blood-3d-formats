// A small encoder for the first model of a page, while the shaders of the good one are still being compiled: one line of colours per block, BC7 mode 6 or ASTC with
// 8 weights. Images are decoded by the browser into a few textures that are used again, so that only those are ever uncompressed.
import {PUT8,encoderTables} from "./encoder.js";
const HALF=`@group(0) @binding(0) var t:texture_2d<f32>;@group(0) @binding(1) var s:sampler;struct V{@builtin(position) p:vec4f,@location(0) u:vec2f};
@vertex fn vs(@builtin(vertex_index) i:u32)->V{let u=vec2f(f32(i&1u)*2.,f32(i>>1u)*2.);return V(vec4f(u.x*2.-1.,1.-u.y*2.,0.,1.),u);}
@fragment fn fs(v:V)->@location(0) vec4f{return textureSampleLevel(t,s,v.u,0.);}`;
/** alpha: of the pixels counts. Otherwise they are opaque */
export const SMALL=(fmt,alpha)=>`struct P{w:u32,h:u32,row:u32,base:u32};
@group(0) @binding(0) var t:texture_2d<f32>;
@group(0) @binding(1) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(2) var<uniform> p:P;
${fmt==="astc"&&alpha?"@group(0) @binding(3) var<storage,read> tb:array<u32>;":""}
var<private> bw:array<u32,5>;
fn put(v:u32,p:u32){let s=p&31u;bw[p>>5u]|=v<<s;if(s>0u){bw[(p>>5u)+1u]|=v>>(32u-s);}}
${fmt==="astc"&&alpha?PUT8:""}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){
 if(g.x*4u>=p.w||g.y*4u>=p.h){return;}
 var c:array<vec4f,16>;var m=vec4f(0);
 for(var i=0u;i<16u;i++){let v=textureLoad(t,min(g.xy*4u+vec2u(i&3u,i>>2u),vec2u(p.w,p.h)-1u),0)*255.;c[i]=${alpha?"v":"vec4f(v.rgb,255.)"};m+=c[i];}
 m*=1./16.;
 var M=mat4x4f();for(var i=0u;i<16u;i++){let d=c[i]-m;M+=mat4x4f(d*d.x,d*d.y,d*d.z,d*d.w);}
 var a=vec4f(M[0].x,M[1].y,M[2].z,M[3].w);a=select(M[0],select(M[1],select(M[2],M[3],a.w>a.z),max(a.z,a.w)>a.y),max(a.y,max(a.z,a.w))>a.x);
 for(var i=0u;i<4u;i++){a=M*(a*(1./max(1e-6,max(max(abs(a.x),abs(a.y)),max(abs(a.z),abs(a.w))))));}
 a*=1./max(1e-6,length(a));
 var lo=0.;var hi=0.;for(var i=0u;i<16u;i++){let d=dot(c[i]-m,a);lo=min(lo,d);hi=max(hi,d);}
 var A=clamp(m+a*lo,vec4f(0),vec4f(255));var B=clamp(m+a*hi,vec4f(0),vec4f(255));
 let N=${fmt==="bc7"?"15.":"7."};var x:array<f32,16>;
 // the weights, then the best ends for them, then the weights again
 for(var r=0u;r<2u;r++){let d=B-A;let k=N/max(1e-3,dot(d,d));var u=vec3f(0);var P=vec4f(0);var Q=vec4f(0);
  for(var i=0u;i<16u;i++){let w=clamp(round(dot(c[i]-A,d)*k),0.,N);x[i]=w;let q=w/N;let n=1.-q;u+=vec3f(n*n,n*q,q*q);P+=c[i]*n;Q+=c[i]*q;}
  let D=u.x*u.z-u.y*u.y;if(r==0u&&D>1e-3){A=clamp((P*u.z-Q*u.y)/D,vec4f(0),vec4f(255));B=clamp((Q*u.x-P*u.y)/D,vec4f(0),vec4f(255));}}
${fmt==="bc7"?` let p0=${alpha?"select(0.,1.,A.a>254.5)":"1."};let p1=${alpha?"select(0.,1.,B.a>254.5)":"1."};var e0=vec4u(clamp(round((A-p0)*.5),vec4f(0),vec4f(127)));var e1=vec4u(clamp(round((B-p1)*.5),vec4f(0),vec4f(127)));
 let f=x[0]>7.5;if(f){let z=e0;e0=e1;e1=z;}put(64u,0u);for(var i=0u;i<4u;i++){put(e0[i],7u+i*14u);put(e1[i],14u+i*14u);}
 put(u32(select(p0,p1,f)),63u);put(u32(select(p1,p0,f)),64u);for(var i=0u;i<16u;i++){put(u32(select(x[i],15.-x[i],f)),select(64u+i*4u,65u,i==0u));}`:
` var e0=vec4u(round(A));var e1=vec4u(round(B));
 ${alpha?"let u0=vec3u(tb[e0.x],tb[e0.y],tb[e0.z])>>vec3u(8);let u1=vec3u(tb[e1.x],tb[e1.y],tb[e1.z])>>vec3u(8);":"let u0=e0;let u1=e1;"}
 // the second end has to be the brighter one
 let f=u1.x+u1.y+u1.z<u0.x+u0.y+u0.z;
 put(${alpha?"0x18053u":"0x10053u"},0u);${alpha?"put8(codes(select(e0,e1,f),select(e1,e0,f),0u),6u);":"let y=select(e0,e1,f);let z=select(e1,e0,f);for(var i=0u;i<3u;i++){put(y[i],17u+i*16u);put(z[i],25u+i*16u);}"}
 for(var i=0u;i<16u;i++){put(reverseBits(u32(select(x[i],7.-x[i],f)))>>29u,125u-i*3u);}`}
 o[p.base+g.y*p.row+g.x]=vec4u(bw[0],bw[1],bw[2],bw[3]);}`;
/** load(blob, {srgb, alpha, size: [width, height]}): {texture, width, height}, compressed, with mipmaps. ready: when the shaders are there. pixels, most: of images that are
 *  uncompressed at the same time, unless a single one is larger. A pixel takes about 9 bytes: 4 as decoded by the browser, 5.3 with mipmaps */
export function firstEncoder(dev,fmt,{most=16,pixels=2**24}={}){const T=GPUTextureUsage,B=GPUBufferUsage,astc=fmt==="astc";let tb;
 const pipe=alpha=>dev.createComputePipelineAsync({layout:"auto",compute:{module:dev.createShaderModule({code:SMALL(fmt,alpha)}),entryPoint:"main"}}),half=f=>{const module=dev.createShaderModule({code:HALF});return dev.createRenderPipelineAsync({layout:"auto",vertex:{module},fragment:{module,targets:[{format:f}]}})};
 const memo=new Map(),once=(m,k,f)=>{let v=m.get(k);if(!v)m.set(k,v=f());return v},enc=a=>once(memo,a,()=>pipe(a)),mip=f=>once(memo,f,()=>half(f)),s=dev.createSampler({minFilter:"linear"});
 // images take their turn by their number and their pixels, so that memory stays small whatever a file holds
 let busy=0,used=0;const queue=[],next=()=>{while(queue.length&&(!busy||busy<most&&used+queue[0].n<=pixels)){const q=queue.shift();busy++;used+=q.n;q.go()}if(!busy)trim()},turn=n=>new Promise(go=>{queue.push({n,go});next()}),done=n=>{busy--;used-=n;next()};
 // What an image needs on the GPU is there once for each size. The next image can have it at once, because the work of an image is handed in as a whole
 const sets=new Map(),drop=k=>{const x=sets.get(k);sets.delete(k);x.t.destroy();x.o.destroy();x.u.destroy()},trim=()=>{for(const k of [...sets.keys()])drop(k)};
 function set(w,h){const key=w+"x"+h;let x=sets.get(key);if(x)return x;let n=w*h;for(const [k,v] of [...sets].reverse()){n+=v.n;if(n>2**23)drop(k)}
  const W=w+3&~3,H=h+3&~3,L=32-Math.clz32(Math.max(W,H)),l0=32-Math.clz32(Math.max(w,h)),lv=[];let at=0;for(let l=0;l<L;l++){const bw=Math.ceil(Math.max(1,W>>l)/4),bh=Math.ceil(Math.max(1,H>>l)/4),row=bw+15&~15;lv.push({bw,bh,row,at,from:Math.min(l,l0-1)});at+=row*bh}
  const t=dev.createTexture({size:[w,h],mipLevelCount:l0,format:"rgba8unorm",viewFormats:["rgba8unorm-srgb"],usage:T.TEXTURE_BINDING|T.COPY_DST|T.RENDER_ATTACHMENT}),o=dev.createBuffer({size:at*16,usage:B.STORAGE|B.COPY_SRC}),u=dev.createBuffer({size:256*L,usage:B.UNIFORM|B.COPY_DST}),d=new Uint32Array(64*L);
  lv.forEach((v,l)=>d.set([Math.max(1,w>>v.from),Math.max(1,h>>v.from),v.row,v.at],l*64));dev.queue.writeBuffer(u,0,d);
  const V=(l,format)=>t.createView({baseMipLevel:l,mipLevelCount:1,format}),memo=new Map();
  x={n:w*h,W,H,L,lv,t,o,u,halves:(f,p)=>once(memo,f,()=>Array.from({length:l0-1},(_,l)=>({view:V(l+1,f),group:dev.createBindGroup({layout:p.getBindGroupLayout(0),entries:[{binding:0,resource:V(l,f)},{binding:1,resource:s}]})}))),
   blocks:(alpha,p)=>once(memo,alpha,()=>lv.map((v,l)=>dev.createBindGroup({layout:p.getBindGroupLayout(0),entries:[{binding:0,resource:V(v.from,"rgba8unorm")},{binding:1,resource:{buffer:o}},{binding:2,resource:{buffer:u,offset:l*256,size:16}},...(astc&&alpha?[{binding:3,resource:{buffer:tb}}]:[])]})))};sets.set(key,x);return x}
 const ready=Promise.all([enc(false),mip("rgba8unorm-srgb"),mip("rgba8unorm")]);ready.catch(()=>{});
 return{ready,async load(blob,{srgb=false,alpha=false,size}){const n=size[0]*size[1],f=srgb?"rgba8unorm-srgb":"rgba8unorm";await turn(n);let im;
  try{const shaders=Promise.all([enc(alpha),mip(f)]);shaders.catch(()=>{});im=await createImageBitmap(blob,{premultiplyAlpha:"none",colorSpaceConversion:"none"});const [e,h]=await shaders, {width:w,height:hh}=im;if(w!==size[0]||hh!==size[1])throw Error("the browser reads another size");
   if(astc&&alpha&&!tb){const x=encoderTables("astc");tb=dev.createBuffer({size:x.byteLength+15&~15,usage:B.STORAGE|B.COPY_DST});dev.queue.writeBuffer(tb,0,x)}
   const {W,H,L,lv,t,o,halves,blocks}=set(w,hh),c=dev.createCommandEncoder();dev.queue.copyExternalImageToTexture({source:im},{texture:t},[w,hh]);
   for(const {view,group} of halves(f,h)){const r=c.beginRenderPass({colorAttachments:[{view,loadOp:"clear",storeOp:"store"}]});r.setPipeline(h);r.setBindGroup(0,group);r.draw(3);r.end()}
   const p=c.beginComputePass();p.setPipeline(e);blocks(alpha,e).forEach((g,l)=>{p.setBindGroup(0,g);p.dispatchWorkgroups(Math.ceil(lv[l].bw/8),Math.ceil(lv[l].bh/8))});p.end();
   const texture=dev.createTexture({size:[W,H],mipLevelCount:L,format:(astc?"astc-4x4-unorm":"bc7-rgba-unorm")+(srgb?"-srgb":""),usage:T.TEXTURE_BINDING|T.COPY_DST|T.COPY_SRC});lv.forEach((v,l)=>c.copyBufferToTexture({buffer:o,offset:v.at*16,bytesPerRow:v.row*16},{texture,mipLevel:l},[v.bw*4,v.bh*4]));
   dev.queue.submit([c.finish()]);return{texture,width:w,height:hh}}
  // the memory of the image is only free again when the GPU has it
  finally{im?.close();dev.queue.onSubmittedWorkDone().then(()=>done(n),()=>done(n))}},
  dispose(){trim();tb?.destroy();tb=null}}}
