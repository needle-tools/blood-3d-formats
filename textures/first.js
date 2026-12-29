// The first textures of a page, while the shaders of the good encoder are still missing: the browser decodes, and two small shaders make levels and blocks. Compiling
// takes longest then, so they read only buffers, which matters on Apple devices, and all of their loops have a length that compilers don't know. One line of colours per
// block with 16 weights: BC7 mode 6, or ASTC with 192 levels. ASTC with alpha has 8 weights.
import {PUT8,SRGB} from "./encoder.js";
import {redEncoder} from "./red.js";
// a level: size in pixels, pixels per row, first pixel, blocks per row, first block. And the size, row and first pixel of the next level
const P=`struct P{w:u32,h:u32,pitch:u32,at:u32,row:u32,base:u32,srgb:u32,none:u32,w1:u32,h1:u32,pitch1:u32,at1:u32};
@group(0) @binding(0) var<uniform> p:P;
fn place(x:u32,y:u32)->u32{return p.at+min(y,p.h-1u)*p.pitch+min(x,p.w-1u);}
`;
// colours are weighted by alpha
const HALVE=P+`@group(0) @binding(1) var<storage,read_write> t:array<u32>;
${SRGB}@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=p.w1||g.y>=p.h1){return;}let n=min(arrayLength(&t),4u);var s=vec4f(0);var plain=vec3f(0);
 for(var i=0u;i<n;i++){let q=unpack4x8unorm(t[place(g.x*2u+(i&1u),g.y*2u+(i>>1u))]);let c=select(q.rgb,toLin(q.rgb),p.srgb==1u);s+=vec4f(c*q.a,q.a);plain+=c;}
 let r=select(plain*.25,s.rgb/max(s.w,1e-5),s.w>0.);t[p.at1+g.y*p.pitch1+g.x]=pack4x8unorm(vec4f(select(r,toSrgb(r),p.srgb==1u),s.w*.25));}`;
const BLOCKS=(type,code,body)=>P+`@group(0) @binding(1) var<storage,read> t:array<u32>;
@group(0) @binding(2) var<storage,read_write> o:array<${type}>;
@group(0) @binding(3) var<storage,read> tb:array<u32>;
${code}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x*4u>=p.w||g.y*4u>=p.h){return;}N16=min(arrayLength(&t),16u);
${body}}`;
const RED=format=>{const {code,scale}=redEncoder(format);return BLOCKS("vec2u",code,` for(var k=0u;k<N16;k++){px[k]=unpack4x8unorm(t[place(g.x*4u+(k&3u),g.y*4u+(k>>2u))]).r*${scale}.;}o[p.base+g.y*p.row+g.x]=red();`)};
// n: 3 for opaque images, else 4
const LINE=(fmt,n)=>{const V=`vec${n}f`,U=`vec${n}u`,xyzw=[..."xyzw"].slice(0,n),bc7=fmt==="bc7",N=!bc7&&n===4?7:15,four=(v,a)=>n===4?`vec4u(${v})`:`vec4u(vec4f(${v},${a}.))`;
 return BLOCKS("vec4u",`var<private> N16:u32;
// the pixels wait as they came, because phones have few registers
var<private> raw:array<u32,16>;fn c(k:u32)->${V}{return unpack4x8unorm(raw[k])${n===3?".rgb":""}*255.;}
${bc7?n===3?"fn quant(e:vec3f)->vec3f{return clamp(round((e-1.)*.5),vec3f(0),vec3f(127))*2.+1.;}"
 :`fn snap(e:vec4f,b:f32)->vec4f{return clamp(round((e-b)*.5),vec4f(0),vec4f(127))*2.+b;}
// the lowest bit is shared with alpha: what is opaque or can't be seen has to stay so
fn quant(e:vec4f)->vec4f{let a=snap(e,0.);let b=snap(e,1.);return select(a,b,e.w>254.5||(e.w>=.5&&dot(b-e,b-e)<dot(a-e,a-e)));}`
 :`var<private> bw:array<u32,5>;
fn put(v:u32,p:u32){let s=p&31u;bw[p>>5u]|=v<<s;if(s>0u){bw[(p>>5u)+1u]|=v>>(32u-s);}}
${PUT8}fn quant(e:${V})->${V}{let i=${U}(clamp(round(e),${V}(0),${V}(255)));return ${V}(${U}(${xyzw.map(c=>`tb[i.${c}]`)})>>${U}(8));}`}`,
 ` var m=${V}(0);for(var k=0u;k<N16;k++){raw[k]=t[place(g.x*4u+(k&3u),g.y*4u+(k>>2u))];m+=c(k)*.0625;}
 var M=mat${n}x${n}f();for(var k=0u;k<N16;k++){let d=c(k)-m;${xyzw.map((x,i)=>`M[${i}]+=d*d.${x};`).join("")}}
 var a=M[0];var most=M[0].x;${xyzw.slice(1).map((x,i)=>`if(M[${i+1}].${x}>most){most=M[${i+1}].${x};a=M[${i+1}];}`).join("")}
 for(var i=0u;i<4u&&i<N16;i++){a=M*(a*inverseSqrt(max(dot(a,a),1e-9)));}a*=inverseSqrt(max(dot(a,a),1e-9));
 var lo=0.;var hi=0.;for(var k=0u;k<N16;k++){let d=dot(c(k)-m,a);lo=min(lo,d);hi=max(hi,d);}
 // ends from the extent, then from least squares for the weights that gave. The better ones stay, chosen without a branch:
 // with one, the driver of the Mali-G710 mixes the weights of one round with the ends of the other
 var A=quant(m+a*lo);var B=quant(m+a*hi);var X=A;var Y=B;var ix=vec2u(0u);var best=1e30;
 for(var r=0u;r<2u&&r<N16;r++){let d=B-A;let s=${N}./max(dot(d,d),1e-3);var e=0.;var q=vec2u(0u);var K=vec3f(0);var x=${V}(0);var y=${V}(0);
  for(var k=0u;k<N16;k++){let v=c(k)-A;let i=clamp(round(dot(v,d)*s),0.,${N}.);let w=i*(1./${N}.);let z=d*w-v;e+=dot(z,z);q[k>>3u]|=u32(i)<<((k&7u)*4u);let u=1.-w;K+=vec3f(u*u,u*w,w*w);x+=u*v;y+=w*v;}
  let g=e<best;best=select(best,e,g);X=select(X,A,g);Y=select(Y,B,g);ix=select(ix,q,g);let D=K.x*K.z-K.y*K.y;if(D<.01){break;}let z=A;A=quant(z+(K.z*x-K.y*y)/D);B=quant(z+(K.x*y-K.y*x)/D);}
${bc7?` // the top bit of the first weight is implied, 0
 if((ix.x&8u)!=0u){let z=X;X=Y;Y=z;ix=~ix;}let a0=${four("X",255)};let b0=${four("Y",255)};let u=a0>>vec4u(1u);let v=b0>>vec4u(1u);
 o[p.base+g.y*p.row+g.x]=vec4u(64u|(u.x<<7u)|(v.x<<14u)|(u.y<<21u)|(v.y<<28u),(v.y>>4u)|(u.z<<3u)|(v.z<<10u)|(u.w<<17u)|(v.w<<24u)|((a0.x&1u)<<31u),(b0.x&1u)|((ix.x&7u)<<1u)|(ix.x&0xfffffff0u),ix.y);`
:` // the second end has to be the brighter one
 if(dot((Y-X).rgb,vec3f(1))<0.){let z=X;X=Y;Y=z;ix${N===7?"^=vec2u(0x77777777u)":"=~ix"};}bw[0]=${n===3?"0x10242u":"0x18053u"};put8(codes(${four("X",0)},${four("Y",0)},0u),6u);
${n===3?" bw[2]|=reverseBits(ix.y);bw[3]|=reverseBits(ix.x);":" for(var k=0u;k<N16;k++){put(reverseBits(ix[k>>3u]>>((k&7u)*4u))>>29u,125u-k*3u);}"}
 o[p.base+g.y*p.row+g.x]=vec4u(bw[0],bw[1],bw[2],bw[3]);`}`)};
/** The steps for one image: upload(im, plan, options) gives a job, levels(job, shader) and blocks(job, shader), which gives the texture. halve and line(kind), "opaque", "alpha" or
 *  "red": the shaders. Each step is submitted alone, so that the GPU has work while the next shader is still being compiled. The arguments come from index.js */
export function firstEncoder({dev,fmt,redFormat,tb,pipe,buf,bg,image,output}){
 // without the entries that pipe() needs to ask Safari's helpers: starting those takes longer than these shaders
 const layout=(...types)=>dev.createBindGroupLayout({entries:types.map((type,binding)=>({binding,visibility:4,buffer:{type,hasDynamicOffset:!binding}}))}),lh=layout("uniform","storage"),le=layout("uniform","read-only-storage","storage","read-only-storage");
 const memo=new Map(),once=(k,f)=>{let p=memo.get(k);if(!p)memo.set(k,p=f().then(x=>x[0]));return p};
 // buffers for pixels. The next image can have one as soon as the work of the last is submitted
 const free=[],give=b=>{free.push(b);let sum=free.reduce((n,b)=>n+b.size,0);while(sum>2**26){const b=free.shift();sum-=b.size;b.destroy()}},take=size=>{const i=free.findIndex(b=>b.size===size);return i<0?dev.createBuffer({size,usage:136}):free.splice(i,1)[0]};
 const step=(x,f)=>{const u=buf("firstLevels",x.d.byteLength,"uniform"),e=dev.createCommandEncoder(),c=e.beginComputePass();dev.queue.writeBuffer(u,0,x.d);const then=f(c,{buffer:u,offset:0,size:48});c.end();const r=then?.(e);dev.queue.submit([e.finish()]);return r};
 return{trim(){free.forEach(b=>b.destroy());free.length=0},halve:()=>once("halve",()=>pipe(HALVE,["main"],lh)),line:kind=>once(kind,()=>pipe(kind==="red"?RED(redFormat):LINE(fmt,kind==="alpha"?4:3),["main"],le)),
  upload(im,p,{srgb,red}){const {width:w,height:h}=im,q=p.q??p,L=p.lv.length,d=new Uint32Array(64*L),up=w+63&~63,at=[];let end=0;
   // the browser's pixels are level 0, with their own size. Edges are repeated up to whole blocks
   const size=l=>l?[p.lv[l].w,p.lv[l].h,p.lv[l].w]:[w,h,up];for(let l=0;l<L;l++){const [,b,row]=size(l);at.push(end);end+=row*b}
   for(let l=0;l<L;l++){const [a,b,row]=size(l);d.set([a,b,row,at[l],q.lv[l].stride,q.lv[l].base,+srgb,0,...(l+1<L?[...size(l+1),at[l+1]]:[])],l*64)}
   const t=take(end*4+15&~15),still=image(w,h,1),e=dev.createCommandEncoder();dev.queue.copyExternalImageToTexture({source:im},{texture:still},[w,h]);e.copyTextureToBuffer({texture:still},{buffer:t,bytesPerRow:up*4},[w,h]);dev.queue.submit([e.finish()]);return{p,q,d,t,srgb,B:red?8:16}},
  levels(x,shader){const {lv}=x.p;if(lv.length>1)step(x,(c,u)=>{const g=bg(lh,u,x.t);c.setPipeline(shader);for(let l=1;l<lv.length;l++){c.setBindGroup(0,g,[l*256-256]);c.dispatchWorkgroups(Math.ceil(lv[l].w/8),Math.ceil(lv[l].h/8))}})},
  blocks(x,shader){const {p,q,B}=x,o=buf("blocks",q.blocks*B);try{return step(x,(c,u)=>{const g=bg(le,u,x.t,o,tb);c.setPipeline(shader);q.lv.forEach((v,l)=>{c.setBindGroup(0,g,[l*256]);c.dispatchWorkgroups(Math.ceil(v.bw/8),Math.ceil(v.bh/8))});
   return e=>{const texture=output(p,x.srgb);q.lv.forEach((v,l)=>e.copyBufferToTexture({buffer:o,offset:v.base*B,bytesPerRow:v.stride*B},{texture,mipLevel:l},[v.bw*4,v.bh*4]));return texture}})}finally{this.end(x)}},
  /** once for each job, also if it fails */
  end(x){if(x.t){give(x.t);x.t=null}}}}
