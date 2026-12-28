import {LEVEL,PAIR} from "./encoder.js";
// PNG. Normally a worker inflates and undoes the row filters. An image split over several workers
// keeps its filters: the GPU undoes them by a wave of slanted tiles (row k starts k pixels further left, so no thread waits). Written from the PNG specification.
const TH=128,TW=32,LAG=5; // tile rows, tile columns, tiles the band above must be ahead: floor((TW+TH-2)/TW)+1
/** Reads the chunks. Throws for layouts left to the browser: 16-bit, below 8-bit, interlaced, colour-key transparency. */
export function parsePng(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);if(b.length<57||v.getUint32(0)!==0x89504e47||v.getUint32(12)!==0x49484452)throw Error("not a PNG");
 const W=v.getUint32(16),H=v.getUint32(20),ct=b[25],bpp={0:1,2:3,3:1,4:2,6:4}[ct];if(!W||!H||b[24]!==8||b[26]||b[27]||b[28]||!bpp)throw Error("unsupported PNG layout");
 const pal=new Uint32Array(256).fill(0xff000000),idat=[];let size=0,colours=ct!==3,alpha=ct===4||ct===6;
 for(let p=8;p+12<=b.length;){const l=v.getUint32(p),t=v.getUint32(p+4),c=p+8;if(c+l+4>b.length)throw Error("malformed PNG");
  if(t===0x49444154){idat.push(b.subarray(c,c+l));size+=l}
  else if(t===0x504c5445){colours=true;for(let i=0;i<Math.min(256,l/3|0);i++)pal[i]=(pal[i]&0xff000000|b[c+i*3]|b[c+i*3+1]<<8|b[c+i*3+2]<<16)>>>0}
  else if(t===0x74524e53){if(ct!==3)throw Error("PNG colour key");for(let i=0;i<Math.min(256,l);i++){pal[i]=(pal[i]&0xffffff|b[c+i]<<24)>>>0;if(b[c+i]<255)alpha=true}}
  else if(t===0x49454e44)break;p=c+l+4}
 if(!colours)throw Error("PNG without a palette");
 // deflate makes at most 1032 bytes of one. Otherwise a small file with a large size would take a lot of memory before anybody notices
 if((1+W*bpp)*H>size*1032+1032)throw Error("PNG without enough data");
 return{W,H,bpp,ct,pal,idat,size,alpha,stride:1+W*bpp,raw:(1+W*bpp)*H}}
export const UNFILTER=LEVEL+`
struct P{w:u32,h:u32,stride:u32,bpp:u32,ct:u32,rows:u32};
struct S{x0:u32,y0:u32};
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read> raw:array<u32>;
@group(0) @binding(2) var<storage,read_write> row:array<u32>;
@group(0) @binding(3) var<storage,read_write> col:array<vec2u>; // per row: the last two pixels done
@group(0) @binding(4) var<storage,read> pal:array<u32>;
@group(0) @binding(5) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(7) var<uniform> l:L;
@group(0) @binding(6) var<storage,read> start:array<u32>; // per image: where its scanlines begin in raw
@group(1) @binding(0) var<uniform> s:S;
var<workgroup> line:array<array<u32,${TH}>,2>;
fn un(v:u32)->vec4i{return vec4i((vec4u(v)>>vec4u(0u,8u,16u,24u))&vec4u(255u));}
fn pk(v:vec4i)->u32{let u=vec4u(v)&vec4u(255u);return u.x|(u.y<<8u)|(u.z<<16u)|(u.w<<24u);}
fn at(o:u32)->u32{let i=o>>2u;let b=(o&3u)*8u;let a=raw[i];return select((a>>b)|(raw[i+1u]<<((32u-b)&31u)),a,b==0u);}
@compute @workgroup_size(${TH}) fn main(@builtin(workgroup_id) wg:vec3u,@builtin(local_invocation_index) li:u32){
 // tile (s.x0-LAG*i, s.y0+i): everything it depends on finished in earlier waves
 let ty=s.y0+wg.x;let X=i32((s.x0-wg.x*${LAG}u)*${TW}u)-i32(li);let y=ty*${TH}u+li;let live=y<p.h;let im=wg.y;let first=start[im]+min(y,p.h-1u)*p.stride;let R=im*p.w;let C=im*p.rows;
 let f=at(first)&255u;let mask=select(0xffffffffu,(1u<<(p.bpp*8u))-1u,p.bpp<4u);
 var a=vec4i(0);var b=vec4i(0);var c=vec4i(0);var up=vec2u(0u);var last=vec2u(0u);if(live){last=col[C+y];a=un(last.y);if(li>0u){up=col[C+y-1u];c=un(up.x);}else if(y>0u&&X>0&&X<=i32(p.w)){c=un(row[R+u32(X-1)]);}}
 workgroupBarrier();storageBarrier();
 for(var d=0u;d<${TW}u;d++){let x=X+i32(d);
  if(live&&x>=0&&x<i32(p.w)){let g=u32(x);if(li>0u){if(d==0u){b=un(up.y);}else{b=un(line[(d+1u)&1u][li-1u]);}}else if(y>0u){b=un(row[R+g]);}if(g==0u){a=vec4i(0);c=vec4i(0);}
   var q=vec4i(0);switch f{case 1u:{q=a;}case 2u:{q=b;}case 3u:{q=(a+b)>>vec4u(1u);}case 4u:{let pa=abs(b-c);let pb=abs(a-c);let pc=abs(a+b-c-c);q=select(select(c,b,pb<=pc),a,(pa<=pb)&(pa<=pc));}default:{}}
   let v=pk(un(at(first+1u+g*p.bpp)&mask)+q)&mask;a=un(v);c=b;line[d&1u][li]=v;last=vec2u(last.y,v);
   if(li==${TH-1}u){row[R+g]=v;}
   var c4=v;switch p.ct{case 0u:{c4=(v*0x010101u)|0xff000000u;}case 2u:{c4=v|0xff000000u;}case 3u:{c4=pal[im*256u+v];}case 4u:{c4=((v&255u)*0x010101u)|((v>>8u)<<24u);}default:{}}
   o[(im*l.size+l.at+(y>>2u)*l.row+(g>>2u))*4u+(y&3u)][g&3u]=c4|select(0u,0xff000000u,(l.srgb&4u)!=0u);}
  workgroupBarrier();}
 if(live){col[C+y]=last;}}
`;
// Rows without filters -> pixels, see LEVEL. form: "any" layout, "words" (3 or 4 bytes per pixel, width divisible by 4: every row of a block starts at
// a word), or "packed"
const ROWS=form=>LEVEL+`
struct P{w:u32,h:u32,stride:u32,bpp:u32,ct:u32,bw:u32,bh:u32};
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read> raw:array<u32>;
@group(0) @binding(2) var<storage,read> pal:array<u32>;
@group(0) @binding(3) var<storage,read> start:array<u32>;
@group(0) @binding(4) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(5) var<uniform> l:array<L,2>;
${PAIR(`fn at(o:u32)->u32{let i=o>>2u;let b=(o&3u)*8u;let a=raw[i];if(b==0u){return a;}return (a>>b)|(raw[i+1u]<<(32u-b));}
${form==="any"?`fn px(c:vec2u,im:u32)->u32{var v=at(start[im]+min(c.y,p.h-1u)*p.stride+min(c.x,p.w-1u)*p.bpp);
 switch p.ct{case 0u:{v=((v&255u)*0x010101u)|0xff000000u;}case 2u:{v|=0xff000000u;}case 3u:{v=pal[im*256u+(v&255u)];}case 4u:{v=((v&255u)*0x010101u)|((v&0xff00u)<<16u);}default:{}}return v;}
fn block(g:vec2u,z0:u32){for(var k=0u;k<16u;k++){q[k>>2u][k&3u]=px(g*4u+vec2u(k&3u,k>>2u),z0);}}`
:form==="words"?`fn block(g:vec2u,z0:u32){let s=(start[z0]>>2u)+g.x*p.bpp;for(var r=0u;r<4u;r++){let i=s+min(g.y*4u+r,p.h-1u)*(p.stride>>2u);let a=raw[i];let b=raw[i+1u];let c=raw[i+2u];
  if(p.bpp==4u){q[r]=vec4u(a,b,c,raw[i+3u]);}else{q[r]=vec4u(a,(a>>24u)|(b<<8u),(b>>16u)|(c<<16u),c>>8u)|vec4u(0xff000000u);}}}`:`
fn size(c:u32)->u32{var s=0u;var d=c;for(var i=0u;i<p.bpp;i++){s+=d%5u;d/=5u;}return s;}
fn head(i:u32)->u32{return select(raw[i+1u],raw[i]>>24u,p.bpp==3u);}
// packed: stride is the number of words before the heads, start counts words
fn block(g:vec2u,z0:u32){let none=vec4u(select(0u,0xff000000u,p.bpp==3u));q=array<vec4u,4>(none,none,none,none);let s=start[z0];let hw=p.bpp-2u;let hs=s+p.stride;let i=hs+(g.y*p.bw+g.x)*hw;var at=hs+p.bw*p.bh*hw+raw[s+g.y*((p.bw+7u)/8u)+(g.x>>3u)];
 for(var k=g.x&7u;k>0u;k--){at+=size(head(i-k*hw));}
 let lo=raw[i];var c=head(i);for(var z=0u;z<p.bpp;z++){let k=(c%5u)*2u;c/=5u;let w=array<u32,5>(raw[at],raw[at+1u],raw[at+2u],raw[at+3u],0u);at+=k>>1u;let m=(1u<<k)-1u;let low=(lo>>(8u*z))&255u;
  for(var j=0u;j<16u;j++){let b=j*k;let t=b&31u;var v=w[b>>5u]>>t;if(t>26u){v|=w[(b>>5u)+1u]<<(32u-t);}q[j>>2u][j&3u]|=((low+(v&m))&255u)<<(8u*z);}}}`}`)}`;
export function pngDecoder({dev,buf,bg,layout,pipe}){
 const l0=layout(["uniform","read-only-storage","storage","storage","read-only-storage","storage","read-only-storage","uniform"]),l1=layout([{binding:0,visibility:4,buffer:{type:"uniform",hasDynamicOffset:true}}]);let p;
 const RO="read-only-storage",lr=layout(["uniform",RO,RO,RO,"storage","uniform"]);const memo=new Map(),once=(k,f)=>{let v=memo.get(k);if(!v)memo.set(k,v=f());return v};
 return{rowsPipe:form=>once(form,()=>pipe(ROWS(form),["main"],lr).then(x=>x[0])),
  /** items: like record(), but with plain rows, `pitch` bytes apart if that is not their length, or a decoded image (`im`). Returns pixels(), see make() in index.js */
  rows(items,pl,upload,image){const j=items[0],N=items.length,Q=dev.queue,stride=j.packed?((j.W>>2)+7>>3)*(j.H>>2):j.pitch??j.W*j.bpp,at=[0];for(const x of items)at.push(at.at(-1)+(j.packed?x.parts[0][1].byteLength+19:stride*j.H+19)&~3);
   const u=buf("rowsP",32,"uniform"),R=buf("pngRaw",at[N]),pal=buf("pngPal",1024*N),st=buf("pngStart",4*N);Q.writeBuffer(u,0,new Uint32Array([j.W,j.H,stride,j.bpp,j.ct,j.W>>2,j.H>>2,0]));Q.writeBuffer(st,0,Uint32Array.from(items,(_,i)=>j.packed?at[i]/4:at[i]));
   if(j.im)image(R,items,at,stride);else items.forEach((x,i)=>{for(const [o,b] of x.parts)upload(R,at[i]+o,b);x.parts=null;if(j.ct===3)Q.writeBuffer(pal,i*1024,x.pal)});
   return{both:true,pixels(pass,{b,u:l,w,h}){const c=pass("rows");c.setPipeline(pl);c.setBindGroup(0,bg(lr,u,R,pal,st,b,l));c.dispatchWorkgroups(Math.ceil(w/32),Math.ceil(h/64),N)}}},
  pipeline:()=>p??=pipe(UNFILTER,["main"],l0,l1).then(x=>x[0]),
  /** items: parsePng() results of one size and colour type, each with `parts` [[offset, bytes]]. Returns pixels() */
  record(items,pl,upload){const j=items[0],N=items.length,tw=Math.floor((j.W+TH-2)/TW)+1,th=Math.ceil(j.H/TH),n=tw+LAG*(th-1),Q=dev.queue,one=(j.raw+19)&~3;
  const u=buf("pngP",32,"uniform"),R=buf("pngRaw",one*N),row=buf("pngRow",j.W*4*N),col=buf("pngCol",th*TH*8*N),pal=buf("pngPal",1024*N),st=buf("pngStart",4*N),wv=buf("pngWave",n*256,"uniform");
  Q.writeBuffer(u,0,new Uint32Array([j.W,j.H,j.stride,j.bpp,j.ct,th*TH,0,0]));Q.writeBuffer(st,0,Uint32Array.from(items,(_,i)=>i*one));items.forEach((x,i)=>{for(const [at,b] of x.parts)upload(R,i*one+at,b);x.parts=null;if(j.ct===3)Q.writeBuffer(pal,i*1024,x.pal)});
  const d=new Uint32Array(n*64);for(let i=0;i<n;i++){const y0=Math.max(0,Math.ceil((i-tw+1)/LAG));d[i*64]=i-LAG*y0;d[i*64+1]=y0}Q.writeBuffer(wv,0,d);
  return{pixels(pass,{b,u:l}){const c=pass("unfilter"),g=dev.createBindGroup({layout:l1,entries:[{binding:0,resource:{buffer:wv,offset:0,size:16}}]});c.setPipeline(pl);c.setBindGroup(0,bg(l0,u,R,row,col,pal,b,st,l));
  for(let i=0;i<n;i++){const m=Math.min(Math.floor(d[i*64]/LAG)+1,th-d[i*64+1]);if(m>0&&d[i*64]<tw){c.setBindGroup(1,g,[i*256]);c.dispatchWorkgroups(m,N)}}}}}}}
