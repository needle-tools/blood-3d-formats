import {LEVEL,PAIR} from "./encoder.js";
// WebP. Lossy and opaque: workers read the bitstream (decoders/vp8.blood), the GPU does prediction, inverse DCT, loop filter and colour.
// Follows RFC 6386, with libwebp's decoder as the reference: results are identical to its. See NOTICE.md for its license.
// Everything else: decoders/webp.blood in the workers; lossy without alpha arrives as YUV.
// A macroblock needs its left, top and top right neighbours, so all with the same x + 2y are done at once, in all images of a batch.
// A step costs nearly the same for one image as for twenty, so there is a single wave: images of any size join when their data arrives.
// Prediction wants unfiltered pixels: the filter follows 4 steps behind, when nobody reads what it changes. Both share one dispatch.
// data, per image: 4 words per macroblock (see vp8.blood) and one more, then the coefficients. planes, per image: 96 words
// per macroblock, Y, U, V, 4 pixels per word. Keeping a macroblock together is what makes the wave fast: memory moves in lines of 64 to 128 bytes, at every step.
const IMAGE=`struct Image{data:u32,kind:u32,mw:u32,mh:u32,ys:u32,cs:u32,y:u32,u:u32,v:u32,n:u32,step:u32,todo:u32};`;
const LAG=4;
const angles=()=>{const a=i=>i+2,m=i=>i+34,F=[(i,j)=>a(5+i),(i,j)=>a(3-j),(i,j)=>a(4+i-j),(i,j)=>{const k=2*i-j;return k<0?a(k===-1?4:5-j):k&1?a(4+i-(j>>1)):m(4+i-(j>>1))},(i,j)=>a(6+i+j),
 (i,j)=>i===3&&j>1?a(8+j):j&1?a(6+i+(j>>1)):m(5+i+(j>>1)),(i,j)=>{const k=2*j-i;return k<0?a(k===-1?4:3+i):k&1?a(4-j+(i>>1)):m(3-j+(i>>1))},(i,j)=>{const k=i+2*j;return k>5?a(-1):k===5?a(0):k&1?a(2-(k>>1)):m(2-(k>>1))}];
 return F.map(f=>"vec4u("+[0,1,2,3].map(j=>[0,1,2,3].reduce((w,i)=>(w|f(i,j)<<8*i)>>>0,0)+"u").join()+")").join()};
const VP8=IMAGE+`
@group(0) @binding(0) var<storage,read> data:array<u32>;
@group(0) @binding(1) var<storage,read> images:array<Image>;
@group(0) @binding(2) var<storage,read_write> o:array<u32>;
@group(1) @binding(0) var<uniform> now:vec4u;
var<workgroup> co:array<i32,384>;
var<workgroup> px:array<i32,357>;
var<workgroup> ed:array<i32,34>;
fn un(w:u32)->vec4i{return vec4i(unpack4xU8(w));}
fn pk(v:vec4i)->u32{return pack4xU8(vec4u(clamp(v,vec4i(0),vec4i(255))));}
fn m1(a:vec4i)->vec4i{return ((a*20091)>>vec4u(16u))+a;}
fn m2(a:vec4i)->vec4i{return (a*35468)>>vec4u(16u);}
fn row(b:u32,y:u32)->vec4i{let i=b*16u+y*4u;return vec4i(co[i],co[i+1u],co[i+2u],co[i+3u]);}
fn pass1(q:mat4x4i_)->mat4x4i_{let a=q.a+q.c;let b=q.a-q.c;let c=m2(q.b)-m1(q.d);let d=m1(q.b)+m2(q.d);return flip(mat4x4i_(a+d,b+c,b-c,a-d));}
struct mat4x4i_{a:vec4i,b:vec4i,c:vec4i,d:vec4i};
fn flip(m:mat4x4i_)->mat4x4i_{return mat4x4i_(vec4i(m.a.x,m.b.x,m.c.x,m.d.x),vec4i(m.a.y,m.b.y,m.c.y,m.d.y),vec4i(m.a.z,m.b.z,m.c.z,m.d.z),vec4i(m.a.w,m.b.w,m.c.w,m.d.w));}
fn idct(b:u32)->array<vec4i,4>{var m=pass1(mat4x4i_(row(b,0u),row(b,1u),row(b,2u),row(b,3u)));m.a+=4;m=pass1(m);let s=vec4u(3u);return array(m.a>>s,m.b>>s,m.c>>s,m.d>>s);}
// first and last y of the macroblocks of a step
fn span(s:i32,w:i32,h:i32)->vec2i{return vec2i(max(0,(s-w+2)>>1u),min(h-1,s>>1u));}
fn luma(z:u32,w:u32,x:i32,y:i32)->i32{if(y<0){return 127;}if(x<0){return 129;}return i32((o[z+(u32(y>>4u)*w+u32(x>>4u))*96u+u32(y&15)*4u+u32((x&15)>>2u)]>>(u32(x&3)*8u))&255u);}
fn chroma(z:u32,w:u32,x:i32,y:i32)->i32{if(y<0){return 127;}if(x<0){return 129;}return i32((o[z+(u32(y>>3u)*w+u32(x>>3u))*96u+u32(y&7)*2u+u32((x&7)>>2u)]>>(u32(x&3)*8u))&255u);}
// 4x4 modes 2 to 9 as filters over the edge e(2..14) = bottom left up to the corner, then top left to right, its ends repeated:
// per pixel the middle position, +32 for the mean of two. The table is made from the definitions by angles().
const ANGLES=array<vec4u,8>(${angles()});
fn e(b:u32,q:u32,i:u32)->i32{let j=clamp(i,2u,14u)-2u;if(j<4u){return px[q+(3u-j)*21u-1u];}if(j>8u&&b==3u){return px[8u+j];}return px[q+j-26u];}
// loop filter over 4 lines at once: P and Q are the 4 pixels before and after the edge
var<private> P:mat4x4i_;
var<private> Q:mat4x4i_;
fn s1(v:vec4i)->vec4i{return clamp(v,vec4i(-128),vec4i(127));}
fn s2(v:vec4i)->vec4i{return clamp(v,vec4i(-16),vec4i(15));}
fn c8(v:vec4i)->vec4i{return clamp(v,vec4i(0),vec4i(255));}
fn edge(level:i32,it:i32,hev:i32,outer:bool,simple:bool){let p1=P.c;let p0=P.d;let q0=Q.a;let q1=Q.b;let on=4*abs(p0-q0)+abs(p1-q1)<=vec4i(2*level+1);let th=vec4u(3u);
 let a=3*(q0-p0)+s1(p1-q1);let tp=c8(p0+s2((a+3)>>th));let tq=c8(q0-s2((a+4)>>th));
 if(simple){P.d=select(p0,tp,on);Q.a=select(q0,tq,on);return;}
 let p3=P.a;let p2=P.b;let q2=Q.c;let q3=Q.d;let ok=on&(max(max(max(abs(p3-p2),abs(p2-p1)),max(abs(p1-p0),abs(q3-q2))),max(abs(q2-q1),abs(q1-q0)))<=vec4i(it));
 let sharp=ok&(max(abs(p1-p0),abs(q1-q0))>vec4i(hev));let flat=ok&!sharp;
 if(outer){let c=s1(a);let s=vec4u(7u);let x=(27*c+63)>>s;let y=(18*c+63)>>s;let z=(9*c+63)>>s;
  P.b=select(p2,c8(p2+z),flat);P.c=select(p1,c8(p1+y),flat);P.d=select(select(p0,tp,sharp),c8(p0+x),flat);Q.a=select(select(q0,tq,sharp),c8(q0-x),flat);Q.b=select(q1,c8(q1-y),flat);Q.c=select(q2,c8(q2-z),flat);}
 else{let c=3*(q0-p0);let x=s2((c+4)>>th);let y=s2((c+3)>>th);let z=(x+1)>>vec4u(1u);
  P.c=select(p1,c8(p1+z),flat);P.d=select(select(p0,tp,sharp),c8(p0+y),flat);Q.a=select(select(q0,tq,sharp),c8(q0-x),flat);Q.b=select(q1,c8(q1-z),flat);}}
fn fetch4(q:u32,st:u32)->mat4x4i_{return mat4x4i_(un(o[q]),un(o[q+st]),un(o[q+2u*st]),un(o[q+3u*st]));}
fn store4(q:u32,st:u32,m:mat4x4i_){o[q]=pk(m.a);o[q+st]=pk(m.b);o[q+2u*st]=pk(m.c);o[q+3u*st]=pk(m.d);}
// all edges of one direction; the block at c lies at r + c * by, the one before the first at before
fn edges(r:u32,before:u32,by:u32,st:u32,nw:u32,across:bool,first:bool,inner:bool,level:i32,it:i32,hev:i32,simple:bool){
 if(first){P=fetch4(before,st);if(across){P=flip(P);}}
 for(var c=0u;c<nw;c++){Q=fetch4(r+c*by,st);if(across){Q=flip(Q);}
  if(c==0u){if(first){edge(level+4,it,hev,true,simple);}}else if(inner){edge(level,it,hev,false,simple);}
  if(c>0u||first){if(across){P=flip(P);}store4(select(before,r+c*by-by,c>0u),st,P);}P=Q;}
 if(across){P=flip(P);}store4(r+(nw-1u)*by,st,P);}
@compute @workgroup_size(16) fn main(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_index) k:u32){
 let p=images[g.y];let W=i32(p.mw);let H=i32(p.mh);if(now.x>=p.todo){return;}let s=i32(now.x+p.step);let a=span(s,W,H);let na=max(0,a.y-a.x+1);let z=p.y;
 if(i32(g.x)>=na){
  // two macroblocks per group. Threads 0 to 3: luma, 4 and 5: U, 6 and 7: V; each has 4 lines
  let f=span(s-${LAG},W,H);let y=f.x+2*(i32(g.x)-na)+i32(k>>3u);let x=s-${LAG}-2*y;let t=k&7u;let simple=p.kind==1u;let lu=t<4u;var work=y<=f.y&&p.kind!=0u&&(lu||!simple);
  var l=0;var it=0;var hev=0;var inner=false;if(work){let w=data[p.data+(u32(y)*p.mw+u32(x))*4u+1u];l=i32((w>>8u)&255u);it=i32((w>>16u)&63u);hev=i32((w>>22u)&3u);inner=((w>>24u)&1u)==1u;}work=work&&l>0;
  let nw=select(2u,4u,lu);let st=nw;let i=select(t&1u,t,lu);let base=select(select(p.u,p.v,t>5u),z,lu)+(u32(y)*p.mw+u32(x))*96u;
  if(work&&(x>0||inner)){edges(base+i*4u*st,base+i*4u*st-96u+nw-1u,1u,st,nw,true,x>0,inner,l,it,hev,simple);}
  storageBarrier();
  if(work&&(y>0||inner)){edges(base+i,base+i+(nw-1u)*4u*st-p.mw*96u,4u*st,st,nw,false,y>0,inner,l,it,hev,simple);}
  return;}
 let y=a.x+i32(g.x);let x=s-2*y;let h=p.data+(u32(y)*p.mw+u32(x))*4u;let w1=data[h+1u];
 let first=data[h];let last=data[h+4u];let en=p.data+p.n;for(var i=first+k;i<last;i+=16u){let e=data[en+i];co[e&511u]=bitcast<i32>(e)>>16u;}
 let X=x*16;let Y=y*16;let i=i32(k);let four=(w1&1u)==1u;let right=x+1<i32(p.mw);
 px[k+1u]=luma(z,p.mw,X+i,Y-1);px[(k+1u)*21u]=luma(z,p.mw,X-1,Y+i);if(k==0u){px[0]=luma(z,p.mw,X-1,Y-1);}if(k<4u){px[17u+k]=luma(z,p.mw,select(X+15,X+16+i,right),Y-1);}
 {let c=k>>3u;let j=i&7;let b=select(p.u,p.v,c==1u);ed[c*17u+1u+u32(j)]=chroma(b,p.mw,x*8+j,y*8-1);ed[c*17u+9u+u32(j)]=chroma(b,p.mw,x*8-1,y*8+j);if(j==0){ed[c*17u]=chroma(b,p.mw,x*8-1,y*8-1);}}
 workgroupBarrier();
 let any=last>first;let bx=k&3u;let by=k>>2u;let M=(u32(y)*p.mw+u32(x))*96u;let at=z+M+by*16u+bx;var r:array<vec4i,4>;if(any){r=idct(k);}
 if(!four){let m=(w1>>1u)&3u;var dc=128;if(m==0u){var t=0;var n=0;if(y>0){for(var q=1u;q<17u;q++){t+=px[q];}n+=16;}if(x>0){for(var q=1u;q<17u;q++){t+=px[q*21u];}n+=16;}if(n>0){dc=(t+(n>>1u))/n;}}
  let q=bx*4u+1u;let top=vec4i(px[q],px[q+1u],px[q+2u],px[q+3u]);
  for(var j=0u;j<4u;j++){let l=px[(by*4u+j+1u)*21u];var v=vec4i(dc);if(m==1u){v=c8(top+l-px[0]);}else if(m==2u){v=top;}else if(m==3u){v=vec4i(l);}o[at+j*4u]=pk(v+r[j]);}}
 else{for(var j=0u;j<4u;j++){let q=k*16u+j*4u;let v=r[j];co[q]=v.x;co[q+1u]=v.y;co[q+2u]=v.z;co[q+3u]=v.w;}workgroupBarrier();
  // two blocks at a time, 8 threads and so 2 pixels each
  for(var t=0;t<10;t++){let v=max(0,(t-2)>>1u)+(i>>3u);let c=t-2*v;if(v<4&&c>=0&&c<4){let ux=u32(c);let b=u32(v)*4u+ux;let m=(data[h+2u+(b>>3u)]>>((b&7u)*4u))&15u;let q=(u32(v)*4u+1u)*21u+ux*4u+1u;let j=(k>>1u)&3u;
    var dc=0;if(m==0u){dc=(px[q-1u]+px[q+20u]+px[q+41u]+px[q+62u]+px[q-21u]+px[q-20u]+px[q-19u]+px[q-18u]+4)>>3u;}
    for(var w=k&1u;w<4u;w+=2u){var a=dc;if(m==1u){a=clamp(px[q-21u+w]+px[q+j*21u-1u]-px[q-22u],0,255);}else if(m>1u){let f=(ANGLES[m-2u][j]>>(w*8u))&255u;let n=f&31u;if(f>31u){a=(e(ux,q,n)+e(ux,q,n+1u)+1)>>1u;}else{a=(e(ux,q,max(n,1u)-1u)+2*e(ux,q,n)+e(ux,q,n+1u)+2)>>2u;}}
     px[q+j*21u+w]=clamp(a+co[b*16u+j*4u+w],0,255);}}
   workgroupBarrier();}
  let q=(by*4u+1u)*21u+bx*4u+1u;for(var j=0u;j<4u;j++){let d=q+j*21u;o[at+j*4u]=pk(vec4i(px[d],px[d+1u],px[d+2u],px[d+3u]));}}
 if(k<8u){let c=k>>2u;let e=c*17u;let m=(w1>>3u)&3u;var dc=128;if(m==0u){var t=0;var n=0;if(y>0){for(var q=1u;q<9u;q++){t+=ed[e+q];}n+=8;}if(x>0){for(var q=9u;q<17u;q++){t+=ed[e+q];}n+=8;}if(n>0){dc=(t+(n>>1u))/n;}}
  if(any){r=idct(16u+k);}let cx=k&1u;let cy=(k>>1u)&1u;let q=e+1u+cx*4u;let top=vec4i(ed[q],ed[q+1u],ed[q+2u],ed[q+3u]);let to=select(p.u,p.v,c==1u)+M+cy*8u+cx;
  for(var j=0u;j<4u;j++){let l=ed[e+9u+cy*4u+j];var v=vec4i(dc);if(m==1u){v=c8(top+l-ed[e]);}else if(m==2u){v=top;}else if(m==3u){v=vec4i(l);}o[to+j*2u]=pk(v+r[j]);}}}`;
// Planes -> pixels. Chroma is interpolated with weights 9, 3, 3, 1, as by libwebp.
const COLOUR=tiled=>IMAGE+LEVEL+`
struct P{w:u32,h:u32};
@group(0) @binding(0) var<uniform> p:P;
@group(0) @binding(1) var<storage,read> s:array<u32>;
@group(0) @binding(2) var<storage,read> images:array<Image>;
@group(0) @binding(3) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(4) var<uniform> l:array<L,2>;
${PAIR(`// word with the chroma samples x to x+3, x divisible by 4
fn word(m:Image,v:bool,x:u32,y:u32)->u32{${tiled?"return s[select(m.u,m.v,v)+((y>>3u)*m.mw+(x>>3u))*96u+(y&7u)*2u+((x>>2u)&1u)];":"return s[select(m.u,m.v,v)+y*m.cs+(x>>2u)];"}}
// four samples of a row from x-1 on, x even, with the ends repeated; then their values at the four pixels in the middle
fn chroma(m:Image,v:bool,x:u32,y:u32,w:u32)->vec4f{let a=word(m,v,x,y);var c:vec4f;if((x&2u)==0u){c=vec4f(vec4u(a,a,a>>8u,a>>16u)&vec4u(255u));if(x>0u){c.x=f32(word(m,v,x-4u,y)>>24u);}}else{c=vec4f(vec4u(a>>8u,a>>16u,a>>24u,a>>24u)&vec4u(255u));if(x+2u<w){c.w=f32(word(m,v,x+2u,y)&255u);}}
 if(x+1u>=w){c.z=c.y;}if(x+2u>=w){c.w=c.z;}return c.yyzz*.75+c.xzyw*.25;}
// Fills q with block g. No arrays with a variable index on the way: NVIDIA is slow at those.
fn byte(v:vec4f)->vec4u{return vec4u(clamp(v,vec4f(0),vec4f(255))+.5);}
fn block(g0:vec2u,z:u32){let g=min(g0,(vec2u(p.w,p.h)-1u)>>vec2u(2u));let m=images[z];let y0=g.y*4u;let cy=y0>>1u;let cw=(p.w+1u)>>1u;let ch=(m.step+1u)>>1u;
 ${[0,1,2,3].map(i=>`let r${i}=min(max(cy+${i}u,1u)-1u,ch-1u);let u${i}=chroma(m,false,g.x*2u,r${i},cw);let v${i}=chroma(m,true,g.x*2u,r${i},cw);`).join("\n ")}
 ${[0,1,2,3].map(i=>{const a=1+(i>>1),b=i&1?a+1:a-1;return`{let cb=u${a}*.75+u${b}*.25-128.;let cr=v${a}*.75+v${b}*.25-128.;let Y=min(y0+${i}u,m.step-1u);let w=s[m.y+${tiled?"((Y>>4u)*m.mw+(g.x>>2u))*96u+(Y&15u)*4u+(g.x&3u)":"Y*m.ys+g.x"}];let y=1.164384*(vec4f((vec4u(w)>>vec4u(0u,8u,16u,24u))&vec4u(255u))-16.);
  let R=y+1.596027*cr;let G=y-.391762*cb-.812968*cr;let B=y+2.017232*cb;q[${i}]=byte(R)|(byte(G)<<vec4u(8))|(byte(B)<<vec4u(16))|vec4u(0xff000000u);}`}).join("\n ")}
 // beyond the edge the last pixel is repeated
 let e=p.w-1u-g.x*4u;let f=p.h-1u-g.y*4u;for(var r=0u;r<4u;r++){if(e<3u){q[r]=select(q[r],vec4u(q[r][e]),vec4u(0,1,2,3)>vec4u(e));}if(g0.x>g.x){q[r]=q[r].wwww;}}
 for(var r=1u;r<4u;r++){if(r>f){q[r]=q[f];}}if(g0.y>g.y){let l=q[3];q=array<vec4u,4>(l,l,l,l);}}`)}`;
/** Storage shared by the images of the wave, at most `most` bytes unless one image needs more; offsets and sizes in words */
export function arena(dev,label,most){let b,free=[];return{get buffer(){return b},
 /** all: words that the images still to come need together */
 take(n,all){n=n+3&~3;const need=Math.max(n*4,most/8,Math.min(most,all*4+255&~255));if(!b||(need>b.size&&free.length===1&&free[0][1]*4===b.size)){b?.destroy();const size=need;b=dev.createBuffer({label,size,usage:128|8|4});b.used=size;free=[[0,size/4]]}const i=free.findIndex(f=>f[1]>=n);if(i<0)return -1;const at=free[i][0];free[i][0]+=n;free[i][1]-=n;if(!free[i][1])free.splice(i,1);return at},
 give(at,n){n=n+3&~3;free.push([at,n]);free.sort((a,b)=>a[0]-b[0]);for(let i=free.length-1;i>0;i--)if(free[i-1][0]+free[i-1][1]===free[i][0]){free[i-1][1]+=free[i][1];free.splice(i,1)}},
 drop(){b?.destroy();b=null;free=[]}}}
/** The "VP8 " chunk of a WebP file without alpha or animation, else null */
export function parseWebp(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);for(let p=12;p+18<=b.length;){const t=v.getUint32(p),n=v.getUint32(p+4,true);
  if(t===0x56503820){const W=v.getUint16(p+14,true)&16383,H=v.getUint16(p+16,true)&16383;return W&&H?{W,H,mw:W+15>>4,mh:H+15>>4,z:b.subarray(p+8,Math.min(b.length,p+8+n))}:null}
  if(t===0x5650384c||t===0x414e494d||t===0x414c5048||(t===0x56503858&&b[p+8]&18))return null;p+=8+n+(n&1)}return null}
export function webpDecoder({dev,layout,pipe,bg,buf}){let own,steps;const RO="read-only-storage",lc=layout(["uniform",RO,RO,"storage","uniform"]),memo=new Map(),once=(k,f)=>{let v=memo.get(k);if(!v)memo.set(k,v=f());return v};
 const l0=layout(["read-only-storage","read-only-storage","storage"]),l1=layout([{binding:0,visibility:4,buffer:{type:"uniform",hasDynamicOffset:true}}]);
 const MOST=3*1024+LAG;const entry=({j:{mw,mh,filter},data,o,step},todo)=>{return[data,filter,mw,mh,mw*4,mw*2,o,o+64,o+80,mw*mh*4+1,step,todo]};
 const table=(name,n,f)=>{const T=new Uint32Array(n*12);for(let i=0;i<n;i++)T.set(f(i),i*12);const t=buf(name,T.byteLength);dev.queue.writeBuffer(t,0,T);return t};
 return{
  /** item finished */
  done(i){return i.step>=this.steps(i.j)},
  gpuPipes:()=>own??=pipe(VP8,["main"],l0,l1),
  /** YUV to pixels */
  colourPipe:tiled=>once(tiled,()=>pipe(COLOUR(tiled),["main"],lc).then(x=>x[0])),
  steps:j=>j.mw+2*j.mh-2+LAG,words:j=>j.mw*j.mh*96,
  /** Takes every image up to `count` steps further. items: {j: size and filter, data, o: word offsets in the buffers, step, rows: rows of macroblocks that have arrived} */
  advance(items,count,data,planes,pl,pass){const Q=dev.queue,left=i=>Math.min(count,(i.rows<i.j.mh?2*i.rows:this.steps(i.j))-i.step);items=items.filter(i=>left(i)>0);if(!items.length)return;items.sort((a,b)=>left(b)-left(a));const T=new Uint32Array(items.length*12);items.forEach((i,k)=>T.set(entry(i,left(i)),k*12));const t=buf("vp8T",T.byteLength);Q.writeBuffer(t,0,T);
   if(!steps){const b=dev.createBuffer({size:MOST*256,usage:64|8}),x=new Uint32Array(MOST*64);for(let i=0;i<MOST;i++)x[i*64]=i;Q.writeBuffer(b,0,x);steps=dev.createBindGroup({layout:l1,entries:[{binding:0,resource:{buffer:b,size:16}}]})}
   const c=pass("vp8"),span=(s,w,h)=>s<0?0:Math.max(0,Math.min(h-1,s>>1)-Math.max(0,s-w+2>>1)+1),kinds=new Map(items.map(i=>[[i.j.mw,i.j.mh,i.step].join(),i]));c.setPipeline(pl);c.setBindGroup(0,bg(l0,data,t,planes));let n=items.length;
   for(let s=0;n;s++){while(n&&left(items[n-1])<=s)n--;if(!n)break;let k=0;for(const {j:{mw,mh},step} of kinds.values())k=Math.max(k,span(s+step,mw,mh)+(span(s+step-LAG,mw,mh)+1>>1));if(k){c.setBindGroup(1,steps,[s*256]);c.dispatchWorkgroups(k,n)}}
   for(const i of items)i.step+=left(i)},
  /** Images of one size. Returns pixels(), see make() in index.js */
  colour(items,W,H,planes,pl){return this.planes(table("vp8C",items.length,k=>entry({...items[k],step:H},0)),items.length,W,H,planes,pl)},
  /** The same for images that the workers have decoded */
  record(items,pl,upload){const {w,h,stride:S}=items[0],N=items.length,n=S*h+S*(h+1>>1),b=buf("yuv",n*N);items.forEach((j,z)=>upload(b,z*n,j.o));return this.planes(table("vp8C",N,z=>{const y=z*n/4,u=y+S*h/4;return[0,0,0,0,S/4,S/8,y,u,u+S/8*(h+1>>1),0,h,0]}),N,w,h,b,pl)},
  planes(t,N,W,H,planes,pl){const u=buf("colourP",16,"uniform");dev.queue.writeBuffer(u,0,new Uint32Array([W,H]));return{both:true,pixels(pass,{b,u:l,w,h}){const c=pass("yuv");c.setPipeline(pl);c.setBindGroup(0,bg(lc,u,planes,t,b,l));c.dispatchWorkgroups(Math.ceil(w/32),Math.ceil(h/64),N)}}}}}
