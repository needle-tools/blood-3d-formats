import {LEVEL,PAIR} from "./encoder.js";
// PNG. A worker inflates and undoes the row filters, the GPU turns the rows into pixels. Written from the PNG specification.
/** Reads the chunks. Throws for layouts left to the browser: 16-bit, interlaced, colour-key transparency. low: bits per pixel if they are less than 8. row: bytes per row */
export function parsePng(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);if(b.length<57||v.getUint32(0)!==0x89504e47||v.getUint32(12)!==0x49484452)throw Error("not a PNG");
 const W=v.getUint32(16),H=v.getUint32(20),ct=b[25],bpp={0:1,2:3,3:1,4:2,6:4}[ct];const bits=b[24],low=bits===1||bits===2||bits===4?bits:0;if(!W||!H||bits!==8&&!(low&&bpp===1)||b[26]||b[27]||b[28]||!bpp)throw Error("unsupported PNG layout");
 const pal=new Uint32Array(256).fill(0xff000000),idat=[];let size=0,colours=ct!==3,alpha=ct===4||ct===6;
 for(let p=8;p+12<=b.length;){const l=v.getUint32(p),t=v.getUint32(p+4),c=p+8;if(c+l+4>b.length)throw Error("malformed PNG");
  if(t===0x49444154){idat.push(b.subarray(c,c+l));size+=l}
  else if(t===0x504c5445){colours=true;for(let i=0;i<Math.min(256,l/3|0);i++)pal[i]=(pal[i]&0xff000000|b[c+i*3]|b[c+i*3+1]<<8|b[c+i*3+2]<<16)>>>0}
  else if(t===0x74524e53){if(ct!==3)throw Error("PNG colour key");for(let i=0;i<Math.min(256,l);i++){pal[i]=(pal[i]&0xffffff|b[c+i]<<24)>>>0;if(b[c+i]<255)alpha=true}}
  else if(t===0x49454e44)break;p=c+l+4}
 if(!colours)throw Error("PNG without a palette");
 const row=low?Math.ceil(W*low/8):W*bpp;
 // deflate makes at most 1032 bytes of one. Otherwise a small file with a large size would take a lot of memory before anybody notices
 if((1+row)*H>size*1032+1032)throw Error("PNG without enough data");
 return{W,H,bpp,ct,low,row,pal,idat,size,alpha,raw:(1+row)*H}}
// Rows without filters -> pixels, see LEVEL. form: "any" layout, also with less than 8 bits per pixel, "words" (3 or 4 bytes per pixel, width divisible by 4: every row of a block starts at
// a word), or "packed"
const ROWS=form=>LEVEL+`
struct P{w:u32,h:u32,stride:u32,bpp:u32,ct:u32,bw:u32,bh:u32,low:u32};
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read> raw:array<u32>;
@group(0) @binding(2) var<storage,read> pal:array<u32>;
@group(0) @binding(3) var<storage,read> start:array<u32>;
@group(0) @binding(4) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(5) var<uniform> l:array<L,2>;
${PAIR(`fn at(o:u32)->u32{let i=o>>2u;let b=(o&3u)*8u;let a=raw[i];if(b==0u){return a;}return (a>>b)|(raw[i+1u]<<(32u-b));}
${form==="any"?`fn px(c:vec2u,im:u32)->u32{let x=min(c.x,p.w-1u);let y=start[im]+min(c.y,p.h-1u)*p.stride;var v=0u;
 // the first pixel has the highest bits of a byte
 if(p.low>0u){let b=x*p.low;let most=(1u<<p.low)-1u;v=(at(y+(b>>3u))>>(8u-p.low-(b&7u)))&most;if(p.ct==0u){v*=255u/most;}}else{v=at(y+x*p.bpp);}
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
 const RO="read-only-storage",lr=layout(["uniform",RO,RO,RO,"storage","uniform"]);const memo=new Map(),once=(k,f)=>{let v=memo.get(k);if(!v)memo.set(k,v=f());return v};
 return{rowsPipe:form=>once(form,()=>pipe(ROWS(form),["main"],lr).then(x=>x[0])),
  /** items: parsePng() results of one size and colour type, each with `parts` [[offset, bytes]]: rows without filters, `pitch` bytes apart if that is not their length. Or a decoded image (`im`). Returns pixels(), see make() in index.js */
  rows(items,pl,upload,image){const j=items[0],N=items.length,Q=dev.queue,stride=j.packed?((j.W>>2)+7>>3)*(j.H>>2):j.pitch??j.row??j.W*j.bpp,at=[0];for(const x of items)at.push(at.at(-1)+(j.packed?x.parts[0][1].byteLength+19:stride*j.H+19)&~3);
   const u=buf("rowsP",32,"uniform"),R=buf("pngRaw",at[N]),pal=buf("pngPal",1024*N),st=buf("pngStart",4*N);Q.writeBuffer(u,0,new Uint32Array([j.W,j.H,stride,j.bpp,j.ct,j.W>>2,j.H>>2,j.low??0]));Q.writeBuffer(st,0,Uint32Array.from(items,(_,i)=>j.packed?at[i]/4:at[i]));
   if(j.im)image(R,items,at,stride);else items.forEach((x,i)=>{for(const [o,b] of x.parts)upload(R,at[i]+o,b);x.parts=null;if(j.ct===3)Q.writeBuffer(pal,i*1024,x.pal)});
   return{both:true,pixels(pass,{b,u:l,w,h}){const c=pass("rows");c.setPipeline(pl);c.setBindGroup(0,bg(lr,u,R,pal,st,b,l));c.dispatchWorkgroups(Math.ceil(w/32),Math.ceil(h/64),N)}}}}}
