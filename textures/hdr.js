// High dynamic range images: Radiance and OpenEXR files -> BC6H, ASTC HDR blocks (which only WebGL can use) or RGB9E5, with mipmaps.
// The encoders are written from the format specs. Loaded when the first such file arrives.
import {parseHdr} from "./hdr-file.js";
import {AT,HELP,encoderTables} from "./encoder.js";

// A pixel is two words of half floats, R | G << 16 and B, never negative, always finite. Rows without gaps, level after level.
const HEAD=`struct L{w:u32,h:u32,at:u32,bw:u32,bh:u32,to:u32,sw:u32,sh:u32,sat:u32,stride:u32,p:vec2u};@group(0) @binding(0) var<uniform> l:L;
`;
// rows of the file -> pixels. l: w, h size of level 0; bw: file's width, bh its rows here, sw first row, sh the file's height, to 1 upside down, stride 0 RGBE, 1 EXR, 2 EXR grey
const CONVERT=HEAD+`@group(0) @binding(1) var<storage,read> s:array<u32>;@group(0) @binding(2) var<storage,read_write> o:array<vec2u>;
fn half(m:u32,e:i32)->u32{if(m==0u){return 0u;}let p=firstLeadingBit(m);let E=i32(p)+e-121;if(E>30){return 0x7bffu;}if(E>0){return (u32(E)<<10u)|((m<<(10u-p))&0x3ffu);}let k=112-e;if(k>31){return 0u;}return (m+(1u<<u32(k-1)))>>u32(k);}
fn at(i:u32)->u32{return (s[i>>1u]>>((i&1u)*16u))&0xffffu;}
@compute @workgroup_size(64,4) fn main(@builtin(global_invocation_id) g:vec3u){let last=l.sw+l.bh==l.sh;let rows=select(l.bh,l.h-l.sw,last);if(g.x>=l.w||g.y>=rows){return;}let x=min(g.x,l.bw-1u);let y=min(g.y,l.bh-1u);var c=vec3u(0u);
 if(l.stride==0u){let v=s[y*l.bw+x];let e=i32(v>>24u);if(e>0){c=vec3u(half(v&255u,e),half((v>>8u)&255u,e),half((v>>16u)&255u,e));}}
 else{let w=(l.bw+1u)&~1u;let i=y*3u*w+x;if(l.stride==2u){c=vec3u(at(i));}else{c=vec3u(at(i),at(i+w),at(i+2u*w));}}
 let r=l.sw+g.y;o[select(r,l.h-1u-r,l.to==1u)*l.w+g.x]=vec2u(c.x|(c.y<<16u),c.z);}`;
// l: w, h, at: this level; sw, sat: the one before
const MIP=HEAD+`@group(0) @binding(1) var<storage,read_write> o:array<vec2u>;
fn px(x:u32,y:u32)->vec3f{let v=o[l.sat+min(y,l.sh-1u)*l.sw+min(x,l.sw-1u)];return vec3f(unpack2x16float(v.x),unpack2x16float(v.y).x);}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=l.w||g.y>=l.h){return;}let x=g.x*2u;let y=g.y*2u;let c=min((px(x,y)+px(x+1u,y)+px(x,y+1u)+px(x+1u,y+1u))*.25,vec3f(65504.));o[l.at+g.y*l.w+g.x]=vec2u(pack2x16float(c.xy),pack2x16float(vec2f(c.z,0.)));}`;
// shared exponent, for WebGPU on devices without BC6H
const E5=HEAD+`@group(0) @binding(1) var<storage,read> t:array<vec2u>;@group(0) @binding(2) var<storage,read_write> o:array<u32>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=l.w||g.y>=l.h){return;}let v=t[l.at+g.y*l.w+g.x];let c=min(vec3f(unpack2x16float(v.x),unpack2x16float(v.y).x),vec3f(65408.));let m=max(c.x,max(c.y,c.z));
 var e=max(-16,i32((max(v.x&0xffffu,max(v.x>>16u,v.y&0xffffu))>>10u))-15)+1;if(u32(ldexp(m,9-e)+.5)==512u){e++;}let q=vec3u(ldexp(c,vec3i(9-e))+.5);o[l.to+g.y*l.stride+g.x]=q.x|(q.y<<9u)|(q.z<<18u)|(u32(e+15)<<27u);}`;

// Both encoders work on the numbers that the GPU interpolates, close to logarithms of the light, in units of 1/1024 of their range.
const COMMON=space=>`alias H=f32;alias V=vec3f;
${HEAD}@group(0) @binding(1) var<storage,read> t:array<vec2u>;@group(0) @binding(2) var<storage,read_write> o:array<vec4u>;@group(0) @binding(3) var<storage,read> tb:array<u32>;
${HELP}
// always 16, but if the compiler knew, it would unroll the loops and take several times as long
var<private> N16:u32;
var<private> P:array<vec3f,16>;
${space}
fn load(g:vec2u){N16=min(arrayLength(&tb),16u);for(var k=0u;k<N16;k++){let x=min(g.x*4u+(k&3u),l.w-1u);let y=min(g.y*4u+(k>>2u),l.h-1u);let v=t[l.at+y*l.w+x];P[k]=space(vec3u(v.x&0xffffu,v.x>>16u,v.y&0xffffu));}}
struct Line{a:vec3f,b:vec3f};
struct Sum{n:f32,s:vec3f,m:vec3f,o:vec3f};
// indices of 4 bits each and the error
struct Fit{e:f32,lo:u32,hi:u32};
fn index(r:Fit,k:u32)->u32{return (select(r.hi,r.lo,k<8u)>>((k&7u)*4u))&15u;}
fn fit(q:Line,mask:u32,L:f32)->Fit{let d=q.b-q.a;let s=d*(L/max(dot(d,d),1e-6));var r=Fit(0.,0u,0u);for(var k=0u;k<N16;k++){if(((mask>>k)&1u)==0u){continue;}let c=P[k]-q.a;let i=clamp(round(dot(c,s)),0.,L);let x=c-d*wt(i,L);r.e+=dot(x,x);let b=u32(i)<<((k&7u)*4u);if(k<8u){r.lo|=b;}else{r.hi|=b;}}return r;}
// the line through the pixels in mask: extent along the main axis
fn line(mask:u32,mean:vec3f,ax:vec3f)->Line{var lo=1e9;var hi=-1e9;for(var k=0u;k<N16;k++){if(((mask>>k)&1u)!=0u){let t=dot(P[k]-mean,ax);lo=min(lo,t);hi=max(hi,t);}}return Line(mean+ax*lo,mean+ax*hi);}
// least squares for the ends, given the indices
fn solve(r:Fit,mask:u32,L:f32,q:Line,mean:vec3f)->Line{var k3=vec3f(0);var x=vec3f(0);var y=vec3f(0);for(var k=0u;k<N16;k++){if(((mask>>k)&1u)==0u){continue;}let b=wt(f32(index(r,k)),L);let a=1.-b;let c=P[k]-mean;k3+=vec3f(a*a,a*b,b*b);x+=a*c;y+=b*c;}
 let d=k3.x*k3.z-k3.y*k3.y;if(d<.01){let c=(x+y)/max(k3.x+2.*k3.y+k3.z,1.)+mean;return Line(c,c);}return Line(mean+(k3.z*x-k3.y*y)/d,mean+(k3.x*y-k3.y*x)/d);}
struct Two{mask:u32,id:u32,e:f32,m0:vec3f,m1:vec3f,x0:vec3f,x1:vec3f};
var<private> MEAN:vec3f;var<private> AX:vec3f;var<private> LEFT:f32;
// main axis of the block, and which of the 32 patterns from tb[first] on leaves least beside two lines
fn study(first:u32)->Two{var mean=vec3f(0);for(var k=0u;k<N16;k++){mean+=P[k];}mean/=16.;var S:array<vec3f,16>;var m=vec3f(0);var o3=vec3f(0);for(var k=0u;k<N16;k++){let c=P[k]-mean;S[k]=c;m+=c*c;o3+=c.xxy*c.yzz;}
 var r:Two;r.e=1e30;MEAN=mean;
 let A0=mat4x3f(S[0],S[1],S[2],S[3]);let A1=mat4x3f(S[4],S[5],S[6],S[7]);let A2=mat4x3f(S[8],S[9],S[10],S[11]);let A3=mat4x3f(S[12],S[13],S[14],S[15]);let B0=sq(A0);let B1=sq(A1);let B2=sq(A2);let B3=sq(A3);let C0=cr(A0);let C1=cr(A1);let C2=cr(A2);let C3=cr(A3);
 var s1=vec3f(0);var m1=vec3f(0);var o1=vec3f(0);for(var p=0u;p<2u*N16;p++){let q=tb[first+p]&0xffffu;let a=bits(q);let b=bits(q>>4u);let c=bits(q>>8u);let d=bits(q>>12u);let x=A0*a+A1*b+A2*c+A3*d;let y=B0*a+B1*b+B2*c+B3*d;let z=C0*a+C1*b+C2*c+C3*d;let n=f32(countOneBits(q));
  let e=side(x,y,z,n)+side(-x,m-y,o3-z,16.-n);if(e<r.e){r.e=e;r.id=p;s1=x;m1=y;o1=z;}}
 r.mask=tb[first+r.id]&0xffffu;let n=f32(countOneBits(r.mask));let v1=s1/n;let v0=-s1/(16.-n);r.m0=mean+v0;r.m1=mean+v1;
 var X=array<vec3f,3>(vec3f(0),vec3f(.57735),vec3f(.57735));let M=array<vec3f,3>(m,m-m1+s1*v0,m1-s1*v1);let O=array<vec3f,3>(o3,o3-o1+s1.xxy*v0.yzz,o1-s1.xxy*v1.yzz);for(var i=0u;i<AXES&&i<N16;i++){X[i]=axis(M[i],O[i]);}AX=X[0];r.x0=X[1];r.x1=X[2];return r;}
`;
const BC6H=`fn space(h:vec3u)->vec3f{return (vec3f(h)+.5)*(1./31.);}
fn wt(i:f32,L:f32)->f32{return floor(i*(64./L)+.5)/64.;}
fn side(s:vec3f,m:vec3f,o:vec3f,n:f32)->f32{return rest(s,m,o,n);}
const AXES=3u;
`;
const BC6=COMMON(BC6H)+`
// numbers with n bits, as code and as what they stand for. st: 2^(10-n)
fn code(e:vec3f,st:f32)->vec3f{return clamp(floor(e/st),vec3f(0),vec3f(1024./st-1.));}
fn value(q:vec3f,st:f32)->vec3f{return select(select((q+.5)*st,vec3f(1023.984),q>=vec3f(1024./st-1.)),vec3f(0),q<=vec3f(0));}
struct Ends{q:Line,c:Line,m:u32};
const ONE=array<vec2f,4>(vec2f(1./64.,7.),vec2f(.25,127.),vec2f(.5,255.),vec2f(1.,1e9));
// the finest of modes 14, 13, 12, 11 that can hold both ends
fn one(q:Line)->Ends{var r:Ends;for(var m=0u;m<4u&&m<N16;m++){let k=ONE[m];if(m<3u&&any(abs(q.b-q.a)>vec3f(k.x*k.y))){continue;}let a=code(q.a,k.x);let b=code(q.b,k.x);if(all(abs(b-a)<=vec3f(k.y))){r=Ends(Line(value(a,k.x),value(b,k.x)),Line(a,b),m);break;}}
 if(r.m==0u){r.q=Line(r.c.a/64.,r.c.b/64.);}return r;}
// modes 1, 6, 2, 10: bits of the first end, room for the differences of the three others
const TWO=array<vec2f,4>(vec2f(1.,15.),vec2f(2.,15.),vec2f(8.,31.),vec2f(16.,1e9));
struct Four{a:Line,b:Line,ca:Line,cb:Line,m:u32};
fn two(a:Line,b:Line)->Four{var r:Four;for(var m=0u;m<4u&&m<N16;m++){let k=TWO[m];let p=code(a.a,k.x);let q=code(a.b,k.x);let s=code(b.a,k.x);let u=code(b.b,k.x);let d=vec3f(k.y);if(all(abs(q-p)<=d)&&all(abs(s-p)<=d)&&all(abs(u-p)<=d)&&(m==3u||(all(abs(q-s)<=d)&&all(abs(q-u)<=d)))){r=Four(Line(value(p,k.x),value(q,k.x)),Line(value(s,k.x),value(u,k.x)),Line(p,q),Line(s,u),m);break;}}return r;}
fn low(v:f32,n:u32)->u32{return u32(i32(v))&((1u<<n)-1u);}
fn bit(v:u32,i:u32)->u32{return (v>>i)&1u;}
fn rev(v:u32,from_:u32,n:u32)->u32{return reverseBits((v>>from_)<<(32u-n));}
// One line through all pixels, then two if that isn't good enough: up to three tries each, as long as they get better. All in one loop, because compilers
// copy a function to every place that calls it: written out, this took them three times as long
fn encode()->vec4u{let w=study(499u);let ma=w.mask^0xffffu;let mask=array<u32,3>(0xffffu,ma,w.mask);let mean=array<vec3f,3>(MEAN,w.m0,w.m1);let ax=array<vec3f,3>(AX,w.x0,w.x1);
 var q:Ends;var f:Four;var best=array<f32,2>(1e30,1e30);var L:array<Line,3>;var R:array<Fit,3>;
 for(var i=0u;i<6u&&i<N16;i++){let both=i>2u;if(i==3u&&!(best[0]>TRY&&w.e<best[0])){break;}let from_=u32(both);let to=select(1u,3u,both);let n=select(15.,7.,both);var l:array<Line,3>;var t:array<Fit,3>;
  for(var k=from_;k<to&&k<N16;k++){if(i%3u==0u){l[k]=line(mask[k],mean[k],ax[k]);}else{l[k]=solve(R[k],mask[k],n,L[k],mean[k]);}}
  var q2:Ends;var f2:Four;if(both){f2=two(l[1],l[2]);l[1]=f2.a;l[2]=f2.b;}else{q2=one(l[0]);l[0]=q2.q;}
  var e=0.;for(var k=from_;k<to&&k<N16;k++){t[k]=fit(l[k],mask[k],n);e+=t[k].e;}
  if(e<best[from_]){best[from_]=e;if(both){f=f2;L[1]=l[1];L[2]=l[2];R[1]=t[1];R[2]=t[2];}else{q=q2;L[0]=l[0];R[0]=t[0];}}else if(both){break;}else{i=2u;}}
 if(best[1]<best[0]){return pack2(f,R[1],R[2],w.id,w.mask);}return pack1(q,R[0]);}
fn pack1(e:Ends,r0:Fit)->vec4u{var a=e.c.a;var b=e.c.b;var lo=r0.lo;var hi=r0.hi;if((lo&8u)!=0u){a=e.c.b;b=e.c.a;lo=~lo;hi=~hi;}bw=array<u32,5>();let w=vec3u(a);let n=array<u32,4>(4u,8u,9u,10u)[e.m];let x=select(b-a,b,e.m==3u);put(array<u32,4>(15u,11u,7u,3u)[e.m],0u);
 for(var c=0u;c<3u;c++){put(w[c]&1023u,5u+10u*c);put(low(x[c],n),35u+10u*c);if(n<10u){put(rev(w[c],10u,10u-n),35u+10u*c+n);}}
 put(lo&7u,65u);put(lo>>4u,68u);put(hi,96u);return vec4u(bw[0],bw[1],bw[2],bw[3]);}
fn pack2(e:Four,a:Fit,b:Fit,id:u32,mask:u32)->vec4u{var A=e.ca;var B=e.cb;var lo=a.lo|b.lo;var hi=a.hi|b.hi;let an=tb[499u+id]>>16u;var fl=0u;if((lo&4u)!=0u){A=Line(A.b,A.a);fl=mask^0xffffu;}if(((select(hi,lo,an<8u)>>((an&7u)*4u))&4u)!=0u){B=Line(B.b,B.a);fl|=mask;}
 bw=array<u32,5>();let m=e.m;let w=vec3u(A.a);let n=array<u32,4>(5u,5u,6u,6u)[m];var x=vec3u(0u);var y=x;var z=x;for(var c=0u;c<3u;c++){let s=select(A.a[c],0.,m==3u);x[c]=low(A.b[c]-s,n);y[c]=low(B.a[c]-s,n);z[c]=low(B.b[c]-s,n);}
 // where the format puts the bits that don't fit next to their neighbours
 switch m{
  case 0u:{put((bit(y.y,4u)<<2u)|(bit(y.z,4u)<<3u)|(bit(z.z,4u)<<4u),0u);put(w.x|(w.y<<10u)|(w.z<<20u),5u);put(bit(z.y,4u),40u);put(bit(z.z,0u),50u);put(bit(z.z,1u),60u);}
  case 1u:{put(14u,0u);put(w.x|(bit(y.z,4u)<<9u)|(w.y<<10u)|(bit(y.y,4u)<<19u)|(w.z<<20u)|(bit(z.z,4u)<<29u),5u);put(bit(z.y,4u),40u);put(bit(z.z,0u),50u);put(bit(z.z,1u),60u);}
  case 2u:{put(1u|(bit(y.y,5u)<<2u)|(bit(z.y,4u)<<3u)|(bit(z.y,5u)<<4u),0u);put(w.x|(bit(z.z,0u)<<7u)|(bit(z.z,1u)<<8u)|(bit(y.z,4u)<<9u)|(w.y<<10u)|(bit(y.z,5u)<<17u)|(bit(z.z,2u)<<18u)|(bit(y.y,4u)<<19u)|(w.z<<20u)|(bit(z.z,3u)<<27u)|(bit(z.z,5u)<<28u)|(bit(z.z,4u)<<29u),5u);}
  default:{put(30u,0u);put(w.x|(bit(z.y,4u)<<6u)|(bit(z.z,0u)<<7u)|(bit(z.z,1u)<<8u)|(bit(y.z,4u)<<9u)|(w.y<<10u)|(bit(y.y,5u)<<16u)|(bit(y.z,5u)<<17u)|(bit(z.z,2u)<<18u)|(bit(y.y,4u)<<19u)|(w.z<<20u)|(bit(z.y,5u)<<26u)|(bit(z.z,3u)<<27u)|(bit(z.z,5u)<<28u)|(bit(z.z,4u)<<29u),5u);}}
 put(x.x,35u);put(y.y&15u,41u);put(x.y,45u);put(z.y&15u,51u);put(x.z,55u);put(y.z&15u,61u);put(y.x,65u);put(z.x,71u);if(n==5u){put(bit(z.z,2u),70u);put(bit(z.z,3u),76u);}put(id,77u);
 var at=82u;for(var k=0u;k<N16;k++){var i=(select(hi,lo,k<8u)>>((k&7u)*4u))&7u;if(((fl>>k)&1u)!=0u){i=7u-i;}put(i,at);at+=select(3u,2u,k==0u||k==an);}return vec4u(bw[0],bw[1],bw[2],bw[3]);}
const TRY=2.;
`;
const AHDR=`fn space(h:vec3u)->vec3f{let m=vec3f(h&vec3u(1023u))*8.+4.;let r=select(select((m+2048.)*.2,(m+512.)*.25,m<vec3f(5632.)),m*(1./3.),m<vec3f(1536.));return (vec3f((h>>vec3u(10u))<<vec3u(11u))+r)*(1./64.);}
fn wt(i:f32,L:f32)->f32{if(L<4.){return floor(i*21.4+.4)/64.;}return select(64.-floor((L-i)*5.75),floor(i*5.75),i+i<L)/64.;}
// what lines of pure brightness leave
fn side(s:vec3f,m:vec3f,o:vec3f,n:f32)->f32{let v=m-s*s/n;let c=o-s.xxy*s.yzz/n;let t=v.x+v.y+v.z;return max(t-(t+2.*(c.x+c.y+c.z))/3.,0.)+(t+2.*(c.x+c.y+c.z))*(1./54.);}
// two lines are always in the direction of pure brightness
const AXES=1u;
`;
const ASTCH=COMMON(AHDR)+`
fn trits(a:u32,b:u32,c:u32,d:u32,e:u32)->u32{let T=tb[256u+(a>>3u)+3u*(b>>3u)+9u*(c>>3u)+27u*(d>>3u)+81u*(e>>3u)];return (a&3u)|((T&3u)<<2u)|((b&3u)<<4u)|(((T>>2u)&3u)<<6u)|((c&3u)<<8u)|(((T>>4u)&1u)<<10u)|((d&3u)<<11u)|(((T>>5u)&3u)<<13u)|((e&3u)<<15u)|((T>>7u)<<17u);}
fn swap(c:vec3f,m:u32)->vec3f{return select(select(c,c.yxz,m==1u),c.zyx,m==2u);}
fn major(c:vec3f)->u32{return select(select(0u,1u,c.y>c.x),2u,c.z>max(c.x,c.y));}
struct Ends{q:Line,v:vec2u};
// 12-bit ends as RGB, relative to the largest channel: bits of that one, of the differences to it, of the step to the other end, of the rest; and how far they are shifted
const MODE=array<vec4u,8>(vec4u(9,7,6,7),vec4u(9,8,6,6),vec4u(10,6,7,7),vec4u(10,7,7,6),vec4u(11,8,6,5),vec4u(11,6,8,6),vec4u(12,7,7,5),vec4u(12,6,7,6));
fn one(q0:Line)->Ends{let q=Line(clamp(q0.a,vec3f(0),vec3f(1023.7))*4.,clamp(q0.b,vec3f(0),vec3f(1023.7))*4.);let mj=major(q.b);let hi=swap(q.b,mj);let lo=swap(q.a,mj);
 if(lo.x<=hi.x+8.){for(var i=min(8u,N16);i>0u;i--){let m=i-1u;let s=f32(1u<<((m>>1u)^3u));let k=MODE[m];let a=round(hi.x/s);let b=max(vec2f(0),a-round(hi.yz/s));let c=max(0.,a-round(lo.x/s));let d=a-b-c-round(lo.yz/s);let D=f32(1u<<(k.w-1u));
  if(a>=f32(1u<<k.x)||any(b>=vec2f(f32(1u<<k.y)))||c>=f32(1u<<k.z)||any(d<vec2f(-D))||any(d>=vec2f(D))){continue;}
  let A=u32(a);let B=vec2u(b);let C=u32(c);let E=vec2u(vec2i(d))&vec2u((1u<<k.w)-1u);var x0=B.x>>6u;var x1=B.y>>6u;var x2=B.x>>7u;var x3=B.y>>7u;var x4=0u;var x5=0u;
  // which spare bits hold the upper bits of what
  switch m{case 0u,1u:{}case 2u:{x0=A>>9u;x1=C>>6u;x2=0u;x3=0u;}case 3u:{x2=A>>9u;x3=C>>6u;}case 4u:{x4=A>>9u;x5=A>>10u;}case 5u:{x0=A>>9u;x1=A>>10u;x2=C>>7u;x3=C>>6u;}case 6u:{x4=A>>9u;x5=A>>10u;x2=A>>11u;x3=C>>6u;}default:{x0=A>>9u;x1=A>>10u;x2=A>>11u;x3=C>>6u;}}
  let X=vec4u(x0,x1,x2,x3)&vec4u(1u);let v0=A&255u;let v1=(C&63u)|(((A>>8u)&1u)<<6u)|((m&1u)<<7u);let v2=(B.x&63u)|(X.x<<6u)|(((m>>1u)&1u)<<7u);let v3=(B.y&63u)|(X.y<<6u)|((m>>2u)<<7u);let v4=E.x|(X.z<<6u)|((x4&1u)<<5u)|((mj&1u)<<7u);let v5=E.y|(X.w<<6u)|((x5&1u)<<5u)|((mj>>1u)<<7u);
  let h=vec3f(a,a-b)*s;let e=vec3f(a-c,a-b-c-d)*s;return Ends(Line(swap(clamp(e,vec3f(0),vec3f(4095)),mj)*.25,swap(clamp(h,vec3f(0),vec3f(4095)),mj)*.25),vec2u(v0|(v1<<8u)|(v2<<16u)|(v3<<24u),v4|(v5<<8u)));}}
 // both ends as they are, 8 bits (7 for blue)
 let S=vec3f(1./16.,1./16.,1./32.);let M=vec3f(255,255,127);let a=min(round(q.a*S),M);let b=min(round(q.b*S),M);let A=vec3u(a);let B=vec3u(b);return Ends(Line(a/S*.25,b/S*.25),vec2u(A.x|(B.x<<8u)|(A.y<<16u)|(B.y<<24u),A.z|(B.z<<8u)|0x8080u));}
// one colour and how much darker the other end is
const BASE=array<vec4u,6>(vec4u(11,5,7,1),vec4u(11,6,5,1),vec4u(10,5,8,2),vec4u(9,6,7,3),vec4u(8,7,6,4),vec4u(7,7,7,5));
struct Shade{q:Line,v:u32};
fn shade(q0:Line)->Shade{let top=clamp(q0.b,vec3f(0),vec3f(1023.7))*4.;let mj=major(top);let c=swap(top,mj);let dark=max(0.,dot(top-max(q0.a,vec3f(0))*4.,vec3f(1./3.)));
 for(var m=0u;m<6u&&m<N16;m++){let k=BASE[m];let s=f32(1u<<k.w);let far=m==5u;let M=f32(1u<<k.x)-1.;var r=round(select(c.x,top.x,far)/s);if(r>M&&m<5u){if(r>M+1.){continue;}r=M;}r=min(r,M);let g0=round(select(c.yz,top.yz,far)/s);let g=select(max(vec2f(0),r-g0),min(g0,vec2f(127)),far);let S=f32(1u<<k.z)-1.;var d=round(dark/s);if(!far&&(any(g>=vec2f(f32(1u<<k.y)))||d>S)){continue;}d=min(d,S);
  let R=u32(r);let G=u32(g.x);let B=u32(g.y);let D=u32(d);var x=array<u32,7>();
  switch m{case 0u:{x=array<u32,7>(R>>9u,R>>8u,R>>7u,R>>10u,R>>6u,D>>6u,D>>5u);}case 1u:{x=array<u32,7>(R>>8u,G>>5u,R>>7u,B>>5u,R>>6u,R>>10u,R>>9u);}case 2u:{x=array<u32,7>(R>>9u,R>>8u,R>>7u,R>>6u,D>>7u,D>>6u,D>>5u);}
   case 3u:{x=array<u32,7>(R>>8u,G>>5u,R>>7u,B>>5u,R>>6u,D>>6u,D>>5u);}case 4u:{x=array<u32,7>(G>>6u,G>>5u,B>>6u,B>>5u,R>>6u,R>>7u,D>>5u);}default:{x=array<u32,7>(G>>6u,G>>5u,B>>6u,B>>5u,R>>6u,D>>6u,D>>5u);}}
  let mv=select(select((mj<<2u)|m,12u|mj,m==4u),15u,far);let v0=(R&63u)|((mv&3u)<<6u);let v1=(G&31u)|((x[1]&1u)<<5u)|((x[0]&1u)<<6u)|(((mv>>2u)&1u)<<7u);let v2=(B&31u)|((x[3]&1u)<<5u)|((x[2]&1u)<<6u)|((mv>>3u)<<7u);let v3=(D&31u)|((x[6]&1u)<<5u)|((x[5]&1u)<<6u)|((x[4]&1u)<<7u);
  let h=select(swap(vec3f(r,r-g),mj),vec3f(r,g),far)*s;return Shade(Line(clamp(h-d*s,vec3f(0),vec3f(4095))*.25,clamp(h,vec3f(0),vec3f(4095))*.25),v0|(v1<<8u)|(v2<<16u)|(v3<<24u));}
 return Shade(q0,0u);}
fn upright(q:Line)->Line{if(max(q.a.x,max(q.a.y,q.a.z))>max(q.b.x,max(q.b.y,q.b.z))){return Line(q.b,q.a);}return q;}
// a line in the direction of pure brightness, through the mean
fn grey(q:Line)->Line{let m=(q.a+q.b)*.5;let d=abs(dot(q.b-q.a,vec3f(1./6.)));return Line(m-d,m+d);}
fn encode()->vec4u{let w=study(${AT.part}u);var q=one(upright(line(0xffffu,MEAN,AX)));var r=fit(q.q,0xffffu,11.);
 for(var i=0u;i<2u&&i<N16;i++){let q2=one(upright(solve(r,0xffffu,11.,q.q,MEAN)));let r2=fit(q2.q,0xffffu,11.);if(r2.e<r.e){q=q2;r=r2;}else{break;}}
 if(r.e>TRY&&w.e<r.e){let ma=w.mask^0xffffu;let mb=w.mask;var A=shade(line(ma,w.m0,w.x0));var B=shade(line(mb,w.m1,w.x1));var a=fit(A.q,ma,3.);var b=fit(B.q,mb,3.);
  for(var i=0u;i<2u&&i<N16;i++){let A2=shade(grey(solve(a,ma,3.,A.q,w.m0)));let B2=shade(grey(solve(b,mb,3.,B.q,w.m1)));let a2=fit(A2.q,ma,3.);let b2=fit(B2.q,mb,3.);if(a2.e<a.e){A=A2;a=a2;}if(b2.e<b.e){B=B2;b=b2;}}
  if(a.e+b.e<r.e){bw=array<u32,5>((7u<<25u)|0x842u|((tb[${AT.part}u+w.id]>>16u)<<13u),0u,0u,0u,0u);put(A.v,29u);put(B.v,61u);let R=Fit(0.,a.lo|b.lo,a.hi|b.hi);for(var k=0u;k<N16;k++){let i=index(R,k);put(((i&1u)<<1u)|(i>>1u),126u-2u*k);}return vec4u(bw[0],bw[1],bw[2],bw[3]);}}
 var v:array<u32,16>;for(var k=0u;k<N16;k++){v[k]=tb[${AT.w12}u+index(r,k)];}let g0=trits(v[0],v[1],v[2],v[3],v[4]);let g1=trits(v[5],v[6],v[7],v[8],v[9]);let g2=trits(v[10],v[11],v[12],v[13],v[14]);let z=(v[15]&3u)|((tb[256u+(v[15]>>3u)]&3u)<<2u);let e=q.v.x;let h=q.v.y;
 return vec4u(0x16251u|(e<<17u),(e>>15u)|(h<<17u),(h>>15u)|reverseBits((g1>>14u)|(g2<<4u)|(z<<22u)),reverseBits(g0|(g1<<18u)));}
const TRY=2.;
`;
const ENCODE=`@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=l.bw||g.y>=l.bh){return;}load(g.xy);o[l.to+g.y*l.stride+g.x]=encode();}`;

/** ctx: dev, pipe, layout, bg and pool of the texture loader, and its format, "bc7" or "astc" */
export function hdrLoader({dev,pipe,layout,bg,pool,fmt,profile}){
 let lights;const light=()=>lights??=import("./env.js").then(m=>{const x=m.environment({dev,pipe,bg,layout});return x.pipes().then(p=>({...x,p}))});
 const lc=layout(["uniform","read-only-storage","storage"]),lm=layout(["uniform","storage"]),le=layout(["uniform","read-only-storage","storage","read-only-storage"]),memo=new Map(),once=(k,f)=>{let p=memo.get(k);if(!p)memo.set(k,p=f());return p};
 let tb;const tables=()=>{if(!tb){const t=encoderTables(fmt);tb=dev.createBuffer({size:t.byteLength+15&~15,usage:128|8});dev.queue.writeBuffer(tb,0,t)}return tb},all=b=>({buffer:b});
 const one=(code,...l)=>pipe(code,["main"],...l).then(x=>x[0]);
 const pipes=kind=>Promise.all([once("c",()=>one(CONVERT,lc)),once("m",()=>one(MIP,lm)),once(kind,()=>kind==="e5"?one(E5,lc):one((kind==="bc6h"?BC6:ASTCH)+ENCODE,le))]);
 const kindOf=blocks=>fmt==="bc7"?"bc6h":blocks?"astc":"e5";
 // the shaders compile while the file is still on its way
 // A tiny grey picture goes all the way through: that requests every shader and gets a worker going
 const warmup=async({environment=false,blocks=false}={})=>{const head=new TextEncoder().encode("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 4\n"),b=new Uint8Array(head.length+64).fill(128);b.set(head);const r=await load(b,{mips:false,blocks,environment});r.texture?.destroy();r.environment?.texture?.destroy()};
 // decoded rows of the file, piece by piece
 async function decode(b,f,put){const {W,H}=f,z=(a,e)=>b.slice(a,e);
  if(f.kind==="rgbe"){const d=z(f.at);await pool.run({op:"rgbe",z:d,W,H,strip:Math.max(4,Math.ceil(2**21/W/4)*4)},[d.buffer],b.length,put);return}
  // chunks are independent: a few per job, so that every worker is busy until the end
  const {chunks,compression,channels,rows}=f,per=Math.max(1,Math.min(Math.ceil(64/rows),Math.ceil(chunks.length/pool.workers))),jobs=[];
  for(let i=0;i<chunks.length;i+=per){const c=chunks.slice(i,i+per),z0=new Uint8Array(c.reduce((n,x)=>n+x[1]-x[0],0)),list=[];let n=0;for(const [a,e,y,h] of c){z0.set(b.subarray(a,e),n);list.push(n,e-a,y,h);n+=e-a}
   jobs.push(pool.run({op:"exr",z:z0,list,W,rows,compression,channels,hint:c.length*rows*(W+1&~1)*6},[z0.buffer],n).then(r=>r.forEach(put)))}
  await Promise.all(jobs)}
 /** blocks: true returns {levels: [{data, width, height}], format} in memory instead of a texture. flipY: first row at the bottom.
  * environment: also a cube map for lighting, see env.js: {texture or faces, size, levels}. {float: true}: only that, uncompressed (rgba16float), which needs fewer shaders.
  * {flat: true}: a 2D texture with the faces below each other instead of a cube map. Every tile is a quarter larger than the face in its middle: at (x, y) of face f, from 0 to 1, read (.1 + .8 x, (f + .1 + .8 y) / 6) */
 async function load(bytes,{mips=true,flipY=false,blocks=false,environment=false}={}){
  const f=parseHdr(bytes),float=!!environment.float,flat=!!environment.flat,kind=kindOf(blocks),e5=kind==="e5",W=f.W+3&~3,H=f.H+3&~3,n=mips&&!float?32-Math.clz32(Math.max(W,H)):1,lv=[];let at=0,to=0;
  if(Math.max(W,H)>dev.limits.maxTextureDimension2D)throw Error(`${W}x${H} is more than this GPU can take`);
  for(let l=0;l<n;l++){const w=Math.max(1,W>>l),h=Math.max(1,H>>l),bw=Math.ceil(w/4),bh=Math.ceil(h/4),stride=e5?w+63&~63:bw+15&~15;lv.push({w,h,at,bw,bh,to,stride});at+=w*h;to+=stride*(e5?h:bh)}
  if(at*8>Math.min(dev.limits.maxStorageBufferBindingSize,dev.limits.maxBufferSize))throw Error(`${W}x${H} needs more memory than this device offers`);
  const ready=float?Promise.all([once("c",()=>one(CONVERT,lc))]):pipes(kind),lit=environment?light():null;ready.catch(()=>{});lit?.catch(()=>{});const unit=e5?4:16,px=dev.createBuffer({size:at*8,usage:128}),temp=[px],make=(size,usage)=>{const b=dev.createBuffer({size,usage});temp.push(b);return b};
  try{const strips=[];let convert=null;
   const put=({y,rows,b:data})=>{const u=make(48,64|8),s=make(data.byteLength+3&~3,128|8);dev.queue.writeBuffer(u,0,new Uint32Array([W,H,0,f.W,rows,+flipY,y,f.H,0,f.kind==="rgbe"?0:f.grey?2:1,0,0]));dev.queue.writeBuffer(s,0,data);pool.recycle(data.buffer);const g=bg(lc,all(u),all(s),all(px));
    const go=c=>{const e=dev.createCommandEncoder(),p=e.beginComputePass();p.setPipeline(c);p.setBindGroup(0,g);p.dispatchWorkgroups(Math.ceil(W/64),Math.ceil((y+rows===f.H?H-y:rows)/4));p.end();dev.queue.submit([e.finish()])};convert?go(convert):strips.push(go)};
   const file=decode(bytes,f,put);file.catch(()=>{});const [c,m,enc]=await ready,env=await lit;convert=c;strips.splice(0).forEach(go=>go(c));await file;
   const u=make(256*n,64|8),d=new Uint32Array(64*n),e=dev.createCommandEncoder(),out=make(to*unit,128|4),U=l=>({buffer:u,offset:l*256,size:48});lv.forEach((l,i)=>{const s=lv[Math.max(0,i-1)];d.set([l.w,l.h,l.at,l.bw,l.bh,l.to,s.w,s.h,s.at,l.stride],i*64)});dev.queue.writeBuffer(u,0,d);
   const time=profile&&dev.features.has("timestamp-query")?dev.createQuerySet({type:"timestamp",count:8}):null,pass=k=>e.beginComputePass(time?{timestampWrites:{querySet:time,beginningOfPassWriteIndex:k,endOfPassWriteIndex:k+1}}:{});
   let p;if(!float){p=pass(0);p.setPipeline(m);for(let l=1;l<n;l++){p.setBindGroup(0,bg(lm,U(l),all(px)));p.dispatchWorkgroups(Math.ceil(lv[l].w/8),Math.ceil(lv[l].h/8))}p.end();
   p=pass(2);p.setPipeline(enc);lv.forEach((l,i)=>{p.setBindGroup(0,e5?bg(lc,U(i),all(px),all(out)):bg(le,U(i),all(px),all(out),all(tables())));p.dispatchWorkgroups(Math.ceil((e5?l.w:l.bw)/8),Math.ceil((e5?l.h:l.bh)/8))});p.end()}
   // the cube's faces lie below each other, so that a level is one picture to compress
   let cube=null,floats;if(env){const q=env.plan(W,Math.min(dev.limits.maxStorageBufferBindingSize,dev.limits.maxBufferSize),flat),ep=make(q.size*8,128|4),n=q.lv.length;let to=0;env.record(e,env.p,q,px,W,H,flipY,ep,temp,environment.samples,i=>e.beginComputePass(time?{timestampWrites:{querySet:time,[i?"endOfPassWriteIndex":"beginningOfPassWriteIndex"]:4+i}}:{}),flat);
    if(float)floats={lv:q.lv,size:q.w,ep};else{const lv=q.lv.map(v=>{const bw=Math.ceil(v.w/4),bh=flat?Math.ceil(v.w*6/4):bw*6,stride=e5?v.w+63&~63:bw+15&~15,l={w:v.w,h:v.w*6,at:v.at,bw,bh,to,stride};to+=stride*(e5?l.h:bh);return l}),eo=make(to*unit,128|4),u=make(256*n,64|8),d=new Uint32Array(64*n);lv.forEach((l,i)=>d.set([l.w,l.h,l.at,l.bw,l.bh,l.to,0,0,0,l.stride],i*64));dev.queue.writeBuffer(u,0,d);
    p=pass(6);p.setPipeline(enc);lv.forEach((l,i)=>{const U={buffer:u,offset:i*256,size:48};p.setBindGroup(0,e5?bg(lc,U,all(ep),all(eo)):bg(le,U,all(ep),all(eo),all(tables())));p.dispatchWorkgroups(Math.ceil((e5?l.w:l.bw)/8),Math.ceil((e5?l.h:l.bh)/8))});p.end();cube={lv,eo,size:q.w,to,ep}}}
   let ts;if(float){const {lv,size,ep}=floats,cubeSize=lv[0].w,t=dev.createTexture({size:flat?[cubeSize,cubeSize*6]:[size,size,6],mipLevelCount:lv.length,format:"rgba16float",usage:4|2});
    // rows shorter than 256 bytes are copied one by one
    lv.forEach((l,i)=>{if(l.w%32===0)e.copyBufferToTexture({buffer:ep,offset:l.at*8,bytesPerRow:l.w*8,rowsPerImage:flat?l.w*6:l.w},{texture:t,mipLevel:i},flat?[l.w,l.w*6]:[l.w,l.w,6]);else for(let y=0;y<l.w*6;y++)e.copyBufferToTexture({buffer:ep,offset:(l.at+y*l.w)*8},{texture:t,mipLevel:i,origin:flat?[0,y]:[0,y%l.w,y/l.w|0]},[l.w,1])});dev.queue.submit([e.finish()]);
    return{width:f.W,height:f.H,hdr:true,path:"cpu+gpu",environment:{texture:t,size,levels:lv.length}}}
   if(time){const k=cube?8:4,q=make(k*8,512|4);ts=make(k*8,1|8);e.resolveQuerySet(time,0,k,q,0);e.copyBufferToBuffer(q,0,ts,0,k*8)}
   const result={width:f.W,height:f.H,hdr:true,path:"cpu+gpu"};let back;
   if(blocks){back=make(to*16,1|8);e.copyBufferToBuffer(out,0,back,0,to*16)}
   else{result.format={bc6h:"bc6h-rgb-ufloat",e5:"rgb9e5ufloat"}[kind];const t=result.texture=dev.createTexture({size:[W,H],mipLevelCount:n,format:result.format,usage:4|2|1});lv.forEach((l,i)=>e.copyBufferToTexture({buffer:out,offset:l.to*unit,bytesPerRow:l.stride*unit},{texture:t,mipLevel:i},e5?[l.w,l.h]:[l.bw*4,l.bh*4]))}
   let cback;if(cube){const {lv,eo,size}=cube,cubeSize=lv[0].w,c=result.environment={size,levels:lv.length};
    if(blocks){cback=make(cube.to*16,1|8);e.copyBufferToBuffer(eo,0,cback,0,cube.to*16)}
    else{c.texture=dev.createTexture({size:flat?[cubeSize,cubeSize*6]:[size,size,6],mipLevelCount:lv.length,format:result.format,usage:4|2|1});lv.forEach((l,i)=>e.copyBufferToTexture({buffer:eo,offset:l.to*unit,bytesPerRow:l.stride*unit,rowsPerImage:e5?l.w*(flat?6:1):flat?l.bh:l.bw},{texture:c.texture,mipLevel:i},flat?e5?[l.w,l.h]:[l.bw*4,l.bh*4]:[l.w,l.w,6]))}
    if(environment.raw){c.raw=dev.createBuffer({size:cube.ep.size,usage:1|8});e.copyBufferToBuffer(cube.ep,0,c.raw,0,cube.ep.size)}}
   dev.queue.submit([e.finish()]);
   if(cback){await cback.mapAsync(1);const a=new Uint8Array(cback.getMappedRange());result.environment.faces=Array.from({length:6},(_,f)=>cube.lv.map(l=>{const n=l.bw*16,data=new Uint8Array(n*l.bw);for(let y=0;y<l.bw;y++){const s=(l.to+(f*l.bw+y)*l.stride)*16;data.set(a.subarray(s,s+n),y*n)}return{data,width:l.w,height:l.w}}))}
   if(ts){await ts.mapAsync(1);const q=new BigUint64Array(ts.getMappedRange());profile({"hdr mips":Number(q[1]-q[0])/1e6,"hdr blocks":Number(q[3]-q[2])/1e6,...(cube?{"hdr light":Number(q[5]-q[4])/1e6,"hdr cube blocks":Number(q[7]-q[6])/1e6}:{})});time.destroy()}
   if(back){await back.mapAsync(1);const a=new Uint8Array(back.getMappedRange());result.format=kind==="astc"?"astc-4x4-hdr":"bc6h-rgb-ufloat";result.levels=lv.map(l=>{const n=l.bw*16,data=new Uint8Array(n*l.bh);for(let y=0;y<l.bh;y++)data.set(a.subarray((l.to+y*l.stride)*16,(l.to+y*l.stride)*16+n),y*n);return{data,width:l.w,height:l.h}})}
   return result}finally{temp.forEach(b=>b.destroy())}}
 return{load,warmup,dispose(){tb?.destroy()}}}
