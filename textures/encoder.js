// BC7 (mode 6, then mode 1 for opaque blocks, 5 and 7 for blocks with alpha) / ASTC 4x4 block encoder (WGSL). Written from the BC7 and ASTC format specs.
// ---- ASTC tables (Khronos Data Format spec): QUANT_192 colour endpoints, trit packing
const A192=(()=>{const un=[];for(let v=0;v<192;v++){const D=v>>6,b=v&63,a=b&1,x=b>>1;const B=(x<<4)|(x>>4);let T=D*5+B;const A=a?511:0;T^=A;un.push((A&0x80)|(T>>2))}
 const q=new Uint32Array(256);for(let i=0;i<256;i++){let best=0,e=999;un.forEach((u,v)=>{const d=Math.abs(u-i);if(d<e){e=d;best=v}});q[i]=best|un[best]<<8}return q})();
const TRIT=(()=>{const t=new Uint32Array(243).fill(999);for(let T=0;T<256;T++){let C,t4,t3,t2,t1,t0;const b=(v,h,l)=>(v>>l)&((1<<(h-l+1))-1);
 if(b(T,4,2)===7){C=b(T,7,5)<<2|b(T,1,0);t4=t3=2}else{C=b(T,4,0);if(b(T,6,5)===3){t4=2;t3=b(T,7,7)}else{t4=b(T,7,7);t3=b(T,6,5)}}
 if(b(C,1,0)===3){t2=2;t1=b(C,4,4);t0=b(C,3,3)<<1|(b(C,2,2)&~b(C,3,3)&1)}else if(b(C,3,2)===3){t2=2;t1=2;t0=b(C,1,0)}else{t2=b(C,4,4);t1=b(C,3,2);t0=b(C,1,1)<<1|(b(C,0,0)&~b(C,1,1)&1)}
 const i=t0+3*t1+9*t2+27*t3+81*t4;if(t[i]===999)t[i]=T}return t})();

// BC7 two-subset partitions: bit k = subset of pixel k; upper half: the pixel of subset 1 whose top index bit is implied
const ANCHOR=[...Array(17).fill(15),2,8,2,2,8,8,15,2,8,2,2,8,8,2,2,15,15,6,8,2,8,15,15,2,8,2,2,2,15,15,6,6,2,6,8,15,15,2,2,15,15,15,15,15,2,2,15];
const PART="CCCC8888EEEEECC8C880FEECFEC8EC80C800FFECFE80E800FFE8FF00FFF0F000F710008E710008CE008C731031008CCE088C31106666366C17E80FF0718E399CAAAAF0F05A5A33CC3C3C55AA9696A55A73CE13C8324C3BDC6996C33C99660660027204E44E402720C936936C39C6639C93369CC6817EE718CCF00FCC7744EE22".match(/.{4}/g).map((h,i)=>parseInt(h,16)|ANCHOR[i]<<16);
// ---- ASTC, second table block: QUANT_160 endpoints, quint packing, weight codes (low 3 bits: bits, above: trit) by rising weight, and partitions
const A160=(()=>{const un=[];for(let v=0;v<160;v++){const D=v>>5,b=v&31,x=b>>1;let T=D*6+((x<<5)|(x>>3));T^=b&1?511:0;un.push((b&1?0x80:0)|(T>>2))}
 return Array.from({length:256},(_,i)=>{let k=0;un.forEach((u,v)=>{if(Math.abs(u-i)<Math.abs(un[k]-i))k=v});return k|un[k]<<8})})();
// colour levels with a trit and 5 or 4 bits (96 and 48 levels): code | value << 8
const TRITS=n=>{const un=[],C=n===5?11:22;for(let v=0;v<3<<n;v++){const D=v>>n,b=v&((1<<n)-1),x=b>>1,B=n===5?x<<5|x>>2:x<<6|x,T=(D*C+B)^(b&1?511:0);un.push((b&1?0x80:0)|(T>>2))}
 return Array.from({length:256},(_,i)=>{let k=0;un.forEach((u,v)=>{if(Math.abs(u-i)<Math.abs(un[k]-i))k=v});return k|un[k]<<8})};
const QUINT=(()=>{const q=Array(125).fill(-1);for(let Q=0;Q<128;Q++){const b=i=>Q>>i&1;let q0,q1,q2,C;if((Q>>1&3)===3&&!(Q>>5&3)){q2=b(0)<<2|(b(4)&~b(0)&1)<<1|(b(3)&~b(0)&1);q1=q0=4}
  else{if((Q>>1&3)===3){q2=4;C=(Q>>3&3)<<3|(~(Q>>5)&3)<<1|b(0)}else{q2=Q>>5&3;C=Q&31}if((C&7)===5){q1=4;q0=C>>3}else{q1=C>>3;q0=C&7}}
  const i=q0+5*q1+25*q2;if(i<125&&q[i]<0)q[i]=Q}return q})();
const WEIGHTS=n=>{const C=n===2?23:11,l=[];for(let D=0;D<3;D++)for(let m=0;m<1<<n;m++){const x=m>>1,A=m&1?127:0,B=n===2?x*0b1000101:x<<5|x;let T=(D*C+B)^A;T=(A&0x20)|(T>>2);l.push([T>32?T+1:T,m|D<<3])}return l.sort((a,b)=>a[0]-b[0]).map(x=>x[1])};
// the 32 two-region patterns that help most on a set of textures (not the ones the quality is measured on); pixel mask | seed << 16
const SEEDS=[17,28,20,78,39,16,107,246,359,116,142,72,593,24,389,53,324,2,993,304,195,796,8,36,198,62,10,149,204,812,43,232];
const region=(seed,x,y)=>{let p=(seed+1024)>>>0;p^=p>>>15;p=Math.imul(p,0xEEDE0891);p^=p>>>5;p=(p+(p<<16))>>>0;p^=p>>>7;p^=p>>>3;p^=p<<6;p>>>=0;p^=p>>>17;p>>>=0;x<<=1;y<<=1;
 const h=i=>(p>>>4*i&15)**2>>((seed&1)===(i&1^1)?(seed&2?4:5):5),s=[0,1,2,3].map(h);return +(((s[0]*x+s[1]*y+(p>>>14))&63)<((s[2]*x+s[3]*y+(p>>>10))&63))};
const APART=SEEDS.map(q=>{let m=0;for(let k=0;k<16;k++)m|=region(q,k&3,k>>2)<<k;return m|q<<16});
export const AT={part:499,quint:531,q160:656,w12:912,w24:924,set:948,q96:950,q48:1206};
/** What the shaders look up. At the end for ASTC: whether hard blocks try both ways of the second pass, and from which error on a block is hard, then the levels for alpha. */
export const encoderTables=(fmt,both=false,hard=.5)=>new Uint32Array([...A192,...TRIT,...(fmt==="bc7"?PART:[...APART,...QUINT,...A160,...WEIGHTS(2),...WEIGHTS(3),+both,...new Uint32Array(new Float32Array([hard]).buffer),...TRITS(5),...TRITS(4)])]);
// Always 16, but the compiler doesn't know, so it can't unroll the loops that use it. That would double the time it needs, and gain nothing in rare or short ones
const N16="var<private> N16:u32;\n";
const BITS=`fn bits(t:u32)->vec4<H>{return select(vec4<H>(0),vec4<H>(1),(vec4u(t)&vec4u(1,2,4,8))!=vec4u(0));}
`;
export const HELP=`var<private> bw:array<u32,5>;
fn put(v:u32,p:u32){let s=p&31u;bw[p>>5u]|=v<<s;if(s>0u){bw[(p>>5u)+1u]|=v>>(32u-s);}}
// estimate of the variance not explained by a line through the mean: trace minus Frobenius norm, scaled first because the squares overflow f16. s: sum, m: xx yy zz, o: xy xz yz
${BITS}fn sq(m:mat4x3<H>)->mat4x3<H>{return mat4x3<H>(m[0]*m[0],m[1]*m[1],m[2]*m[2],m[3]*m[3]);}
fn cr(m:mat4x3<H>)->mat4x3<H>{return mat4x3<H>(m[0].xxy*m[0].yzz,m[1].xxy*m[1].yzz,m[2].xxy*m[2].yzz,m[3].xxy*m[3].yzz);}
fn rest(s:V,m0:V,o0:V,n:H)->H{let i=H(1)/n;let m=max(m0-s*s*i,V());let o=o0-vec3<H>(s.x*s.y,s.x*s.z,s.y*s.z)*i;let t=m.x+m.y+m.z;let q=H(1)/max(t,H(.001));let u=m*q;let v=o*q;return t-t*sqrt(dot(u,u)+H(2)*dot(v,v));}
// main axis of a covariance matrix
fn axis(m:vec3f,o:vec3f)->vec3f{let M=mat3x3f(m.x,o.x,o.y,o.x,m.y,o.z,o.y,o.z,m.z);var ax=M[0];var md=m.x;if(m.y>md){md=m.y;ax=M[1];}if(m.z>md){md=m.z;ax=M[2];}
 for(var k=0;k<3;k++){let a=abs(ax);ax=M*(ax/max(max(a.x,max(a.y,a.z)),1e-3));}let l=dot(ax,ax);return select(vec3f(.577),ax*inverseSqrt(max(l,1e-20)),l>1e-6);}
fn nibbles(m:u32)->u32{var x=(m|(m<<12u))&0xf000fu;x=(x|(x<<6u))&0x3030303u;x=(x|(x<<3u))&0x11111111u;return x*15u;}
`;
// rounds both endpoints of every channel together. Rounded one by one, a flat even colour is always off by one: with an opaque mode 6 block all endpoints are odd.
const JOINT=n=>`
struct Pair{a:vec${n}f,b:vec${n}f,e:f32};
fn near(o0:vec${n}f,o1:vec${n}f,p0:vec${n}f,q0:vec${n}f,p1:vec${n}f,q1:vec${n}f,k:vec3f)->Pair{let x=p0-o0;let u=q0-o0;let y=p1-o1;let v=q1-o1;var e=k.x*x*x+2.*k.y*x*y+k.z*y*y;var A=p0;var B=p1;
 var f=k.x*u*u+2.*k.y*u*y+k.z*y*y;var c=f<e;e=select(e,f,c);A=select(A,q0,c);
 f=k.x*x*x+2.*k.y*x*v+k.z*v*v;c=f<e;e=select(e,f,c);A=select(A,p0,c);B=select(B,q1,c);
 f=k.x*u*u+2.*k.y*u*v+k.z*v*v;c=f<e;e=select(e,f,c);A=select(A,q0,c);B=select(B,q1,c);return Pair(A,B,dot(e,vec${n}f(1)));}
`;
// a block whose mode 6 error exceeds this (sum over 48 values, in units of (255/16)^2) also tries two subsets
const TRY2=.25;
// w: whatever get needs. e6: error of the mode 6 block. True if a two-subset block is better, then it is in bw.
// Two ways to choose the partition for mode 1. ranked() is for Apple GPUs: the second pass on Sponza takes 31 instead of 38 ms on the M4, and photos gain up to
// 0.04 dB. SOLID is for the others: it is faster on NVIDIA's (15 against 17 ms or more), and on Intel's there was no difference
const SOLID=` let A0=mat4x3<H>(S1[0],S1[1],S1[2],S1[3]);let A1=mat4x3<H>(S1[4],S1[5],S1[6],S1[7]);let A2=mat4x3<H>(S1[8],S1[9],S1[10],S1[11]);let A3=mat4x3<H>(S1[12],S1[13],S1[14],S1[15]);
 let B0=sq(A0);let B1=sq(A1);let B2=sq(A2);let B3=sq(A3);let C0=cr(A0);let C1=cr(A1);let C2=cr(A2);let C3=cr(A3);
 // rank all partitions. Straight-line code with running sums takes a quarter of the operations, and was slower on Apple GPUs
 var best=0u;var be=H(1e4);var s1=V();var m1=V();var o1=V();
 let np=select(32u,64u,e6>6.);for(var p=0u;p<np;p++){let t=tb[499u+p]&0xffffu;let a=bits(t);let b=bits(t>>4u);let c=bits(t>>8u);let d=bits(t>>12u);let x=A0*a+A1*b+A2*c+A3*d;let y=B0*a+B1*b+B2*c+B3*d;let z=C0*a+C1*b+C2*c+C3*d;let n=H(countOneBits(t));let e=rest(x,y,z,n)+rest(s-x,m-y,o-z,H(16)-n);if(e<be){be=e;best=p;s1=x;m1=y;o1=z;}}
`;
// best: the name of the result. count: how many patterns. pixel: number k, relative to the mean
const ranked=(best,count,pixel)=>` // Which partition? What is left beside a line through each half, measured in the plane of the block's two main axes: that takes 4 sums over the pixels for
 // each, instead of 9 in all three dimensions, and less than half of the registers. Scaled, or half floats run out of digits
 let main=axis(vec3f(m),vec3f(o));let lv=dot(vec3f(m),main*main)+2.*dot(vec3f(o),main.xxy*main.yzz);let v2=axis(vec3f(m)-lv*main*main,vec3f(o)-lv*main.xxy*main.yzz);
 let unit=4./sqrt(max(f32(m.x+m.y+m.z),1e-5));let hv=V(main*unit);let hw=V(v2*unit);var plane:array<vec4<H>,16>;var all=vec4<H>();
 for(var k=0u;k<16u;k++){let x=dot(${pixel},hv);let y=dot(${pixel},hw);let q=vec4<H>(x,y,x*x-y*y,H(2)*x*y);plane[k]=q;all+=q;}
 let G0=mat4x4<H>(plane[0],plane[1],plane[2],plane[3]);let G1=mat4x4<H>(plane[4],plane[5],plane[6],plane[7]);let G2=mat4x4<H>(plane[8],plane[9],plane[10],plane[11]);let G3=mat4x4<H>(plane[12],plane[13],plane[14],plane[15]);let whole=all.zw;var ${best}=0u;var be=H(-1e4);var next=0u;var ne=H(-1e4);var third=0u;var te=H(-1e4);
 for(var p=0u;p<${count}u;p++){let t=tb[499u+p]&0xffffu;let q=G0*bits(t)+G1*bits(t>>4u)+G2*bits(t>>8u)+G3*bits(t>>12u);let n=H(countOneBits(t));let r=H(1)/(n*(H(16)-n));let i1=(H(16)-n)*r;let i0=n*r;
  // the pixels are relative to their mean: the sums of the two halves differ only in the sign
  let xx=q.x*q.x;let yy=q.y*q.y;let c=vec2<H>(xx-yy,H(2)*q.x*q.y);let e=(xx+yy)*(r*H(16))+length(q.zw-c*i1)+length(whole-q.zw-c*i0);if(e>be){te=ne;third=next;ne=be;next=${best};be=e;${best}=p;}else if(e>ne){te=ne;third=next;ne=e;next=p;}else if(e>te){te=e;third=p;}}
 // exactly, for the best three
 var s1=V();var m1=V();var o1=V();be=H(1e4);
 let cand=vec3u(${best},next,third);for(var i=0u;i<3u;i++){let p=cand[i];let t=tb[499u+p]&0xffffu;var x=V();var y=V();var z=V();
  for(var k=0u;k<16u;k++){if(((t>>k)&1u)!=0u){let c=${pixel};x+=c;y+=c*c;z+=c.xxy*c.yzz;}}
  let n=H(countOneBits(t));let e=rest(x,y,z,n)+rest(s-x,m-y,o-z,H(16)-n);if(e<be){be=e;${best}=p;s1=x;m1=y;o1=z;}}
`;
const MODE1=(get,flat)=>`
${HELP}struct E2{a:vec3f,b:vec3f,p:f32};
fn q7(e:vec3f,p:f32)->vec3f{return clamp(round((e*(127./255.)-p)*.5),vec3f(0),vec3f(63))*2.+p;}
fn wide(v:vec3f)->vec3f{return v*2.+floor(v/64.);}
fn quant2(a:vec3f,b:vec3f)->E2{var r:E2;var be=1e30;for(var i=0u;i<2u;i++){let p=f32(i);let c=q7(a,p);let d=q7(b,p);let x=wide(c)-a;let y=wide(d)-b;let e=dot(x,x)+dot(y,y);if(e<be){be=e;r=E2(c,d,p);}}return r;}
// both subsets at once: subset 0 in the first, 1 (pixels in mask) in the second of everything
struct S2{e:vec2f,lo:u32,hi:u32};
fn fit2(A:E2,B:E2,mean:vec3f,w:u32,mask:u32)->S2{let a0=wide(A.a)*(16./255.)-mean;let b0=wide(B.a)*(16./255.)-mean;let da=wide(A.b)*(16./255.)-mean-a0;let db=wide(B.b)*(16./255.)-mean-b0;let sa=7./max(dot(da,da),.004);let sb=7./max(dot(db,db),.004);
 let gA=V(a0);let gB=V(b0);let dA=V(da);let dB=V(db);let qa=V(da*sa);let qb=V(db*sb);let mh=V(mean);var ea=H(0);var eb=H(0);var ix=vec2u(0u);
 for(var k=0u;k<16u;k++){let s=((mask>>k)&1u)!=0u;let c=${get}-mh-select(gA,gB,s);let i=clamp(round(dot(c,select(qa,qb,s))),H(0),H(7));let t=u32(i)<<((k&7u)*4u);if(k<8u){ix.x|=t;}else{ix.y|=t;}let x=select(dA,dB,s)*(i*H(1./7.))-c;let e=dot(x,x);if(s){eb+=e;}else{ea+=e;}}return S2(vec2f(vec2<H>(ea,eb)),ix.x,ix.y);}
fn mode1(w:u32,e6:f32)->bool{N16=min(arrayLength(&tb),16u);var mh=V();for(var k=0u;k<16u;k++){mh+=${get};}mh*=H(1./16.);let mean=vec3f(mh);
 var s=V();var m=V();var o=V();var S1:array<V,16>;for(var k=0u;k<16u;k++){let c=${get}-mh;S1[k]=c;s+=c;m+=c*c;o+=c.xxy*c.yzz;}
${flat?ranked("best",64,"S1[k]"):SOLID} if(be>=H(e6)){return false;}let t=tb[499u+best];let mask=t&0xffffu;
 let n1=f32(countOneBits(mask));let n0=16.-n1;let u1=vec3f(s1);let v1=u1/n1;let u0=vec3f(s)-u1;let v0=u0/n0;let mm=array<vec3f,2>(vec3f(m-m1)-u0*v0,vec3f(m1)-u1*v1);let oo=array<vec3f,2>(vec3f(o-o1)-u0.xxy*v0.yzz,vec3f(o1)-u1.xxy*v1.yzz);
 var X:array<vec3f,2>;for(var j=0u;j<2u;j++){X[j]=axis(mm[j],oo[j]);}let x0=X[0];let x1=X[1];
 let h0=V(v0);let h1=V(v1);let y0=V(x0);let y1=V(x1);var l0=H(100);var l1=H(100);var g0=H(-100);var g1=H(-100);
 for(var k=0u;k<16u;k++){let b=((mask>>k)&1u)!=0u;let t=dot(${get}-mh-select(h0,h1,b),select(y0,y1,b));if(b){l1=min(l1,t);g1=max(g1,t);}else{l0=min(l0,t);g0=max(g0,t);}}
 // ends from the extent, then from least squares for the weights that gave
 let S=255./16.;var T=array<vec3f,4>(mean+v0+x0*f32(l0),mean+v0+x0*f32(g0),mean+v1+x1*f32(l1),mean+v1+x1*f32(g1));var A:E2;var B:E2;var r:S2;
 for(var i=0u;i<2u;i++){var N=array<E2,2>(A,B);var D=vec2f(1);
  if(i==1u){var a0=vec3<H>();var a1=vec3<H>();var z0=V();var z1=V();var w0=V();var w1=V();
   for(var k=0u;k<16u;k++){let t=H((select(r.hi,r.lo,k<8u)>>((k&7u)*4u))&7u)*H(1./7.);let s=H(1)-t;let c=${get}-mh;let a=vec3<H>(s*s,s*t,t*t);if(((mask>>k)&1u)!=0u){a1+=a;z1+=s*c;w1+=t*c;}else{a0+=a;z0+=s*c;w0+=t*c;}}
   let i0=vec3f(a0);let i1=vec3f(a1);D=vec2f(i0.x*i0.z-i0.y*i0.y,i1.x*i1.z-i1.y*i1.y);
   T=array<vec3f,4>(mean+(i0.z*vec3f(z0)-i0.y*vec3f(w0))/D.x,mean+(i0.x*vec3f(w0)-i0.y*vec3f(z0))/D.x,mean+(i1.z*vec3f(z1)-i1.y*vec3f(w1))/D.y,mean+(i1.x*vec3f(w1)-i1.y*vec3f(z1))/D.y);}
  for(var j=0u;j<2u;j++){if(D[j]>.01){N[j]=quant2(T[2u*j]*S,T[2u*j+1u]*S);}}
  let r2=fit2(N[0],N[1],mean,w,mask);if(i==0u){A=N[0];B=N[1];r=r2;continue;}
  let ca=r2.e.x<r.e.x;let cb=r2.e.y<r.e.y;if(ca){A=N[0];}if(cb){B=N[1];}let u=select(0u,mask,cb)|select(0u,mask^0xffffu,ca);
  let n=vec2u(nibbles(u&255u),nibbles(u>>8u));let v=(vec2u(r2.lo,r2.hi)&n)|(vec2u(r.lo,r.hi)&~n);r=S2(min(r.e,r2.e),v.x,v.y);}
 if(r.e.x+r.e.y>=e6){return false;}
 let an=t>>16u;let ix=vec2u(r.lo,r.hi);var fl=0u;if((ix.x&4u)!=0u){fl=mask^0xffffu;let q=A.a;A.a=A.b;A.b=q;}if(((select(ix.y,ix.x,an<8u)>>((an&7u)*4u))&4u)!=0u){fl|=mask;let q=B.a;B.a=B.b;B.b=q;}
 bw=array<u32,5>(2u|(best<<2u),0u,0u,0u,0u);let a0=vec3u(A.a)>>vec3u(1);let a1=vec3u(A.b)>>vec3u(1);let b0=vec3u(B.a)>>vec3u(1);let b1=vec3u(B.b)>>vec3u(1);
 for(var c=0u;c<3u;c++){put(a0[c]|(a1[c]<<6u)|(b0[c]<<12u)|(b1[c]<<18u),8u+24u*c);}put(u32(A.p)|(u32(B.p)<<1u),80u);
 var at=82u;for(var k=0u;k<N16;k++){var i=(select(ix.y,ix.x,k<8u)>>((k&7u)*4u))&7u;if(((fl>>k)&1u)!=0u){i=7u-i;}put(i,at);at+=select(3u,2u,k==0u||k==an);}
 return true;}
fn block()->vec4u{return vec4u(bw[0],bw[1],bw[2],bw[3]);}
`;
// Blue contraction: 2r-b, 2g-b, b are stored. For colours near grey that halves the steps of red and green
const CONTRACT=`fn contract(c:vec3f)->vec3f{return vec3f(floor((c.xy+c.zz)*.5),c.z);}
`;
export const PUT8=`// eight colour values, each a trit above n bits, from bit 17 on
fn put8(v:array<u32,8>,n:u32){let m=(1u<<n)-1u;let T=tb[256u+(v[0]>>n)+3u*(v[1]>>n)+9u*(v[2]>>n)+27u*(v[3]>>n)+81u*(v[4]>>n)];let U=tb[256u+(v[5]>>n)+3u*(v[6]>>n)+9u*(v[7]>>n)];
 put((v[0]&m)|((T&3u)<<n)|((v[1]&m)<<(n+2u))|(((T>>2u)&3u)<<(2u*n+2u))|((v[2]&m)<<(2u*n+4u))|(((T>>4u)&1u)<<(3u*n+4u)),17u);
 put((v[3]&m)|(((T>>5u)&3u)<<n)|((v[4]&m)<<(n+2u))|((T>>7u)<<(2u*n+2u)),22u+3u*n);
 put((v[5]&m)|((U&3u)<<n)|((v[6]&m)<<(n+2u))|(((U>>2u)&3u)<<(2u*n+2u))|((v[7]&m)<<(2u*n+4u))|(((U>>4u)&1u)<<(3u*n+4u)),25u+5u*n);}
fn codes(a:vec4u,b:vec4u,t:u32)->array<u32,8>{return array<u32,8>(tb[t+a.x]&255u,tb[t+b.x]&255u,tb[t+a.y]&255u,tb[t+b.y]&255u,tb[t+a.z]&255u,tb[t+b.z]&255u,tb[t+a.w]&255u,tb[t+b.w]&255u);}
`;
// The second pass for ASTC tries two colour regions (5 weights, 32 endpoint levels) and a second weight plane for one channel (4 weights,
// 160 levels), which is what normal and roughness/metal maps need. Errors are sums over 48 values in units of (255/16)^2: .5 is 2.7 per value.
// Phones have few registers. On a Mali-G77 this pass took 3.4 times as long with the sums of SOLID, and pixels that wait in packed form make both passes faster.
const ASTC2=get=>`${HELP}${JOINT(3)}
fn q32(e:vec3f)->vec3f{let v=round(clamp(e,vec3f(0),vec3f(255))*(31./255.));return v*8.+floor(v*.25);}
fn pair32(o0:vec3f,o1:vec3f,k:vec3f)->Pair{let p=q32(o0);let q=q32(o1);return near(o0,o1,p,q32(o0+select(vec3f(-6.),vec3f(6.),o0>p)),q,q32(o1+select(vec3f(-6.),vec3f(6.),o1>q)),k);}
// a, b: endpoints as decoded, p, q: as stored
struct Ends{a:vec3f,b:vec3f,p:vec3f,q:vec3f};
${CONTRACT}fn ends(o0:vec3f,o1:vec3f,k:vec3f)->Ends{let d=pair32(o0,o1,k);var r=Ends(d.a,d.b,d.a,d.b);let t0=vec3f(2.*o0.xy-o0.zz,o0.z);let t1=vec3f(2.*o1.xy-o1.zz,o1.z);
 if(all(min(t0,t1)>=vec3f(-3.))&&all(max(t0,t1)<=vec3f(258.))){let c=pair32(t0,t1,k);let a=contract(c.a);let b=contract(c.b);let x=a-o0;let y=b-o1;if(k.x*dot(x,x)+2.*k.y*dot(x,y)+k.z*dot(y,y)<d.e&&c.a.x+c.a.y+c.a.z!=c.b.x+c.b.y+c.b.z){r=Ends(a,b,c.a,c.b);}}return r;}
fn q160(e:vec3f)->vec3f{let i=vec3u(clamp(round(e),vec3f(0),vec3f(255)));return vec3f(vec3u(tb[${AT.q160}u+i.x],tb[${AT.q160}u+i.y],tb[${AT.q160}u+i.z])>>vec3u(8));}
fn pair160(o0:vec3f,o1:vec3f,k:vec3f)->Pair{let p=q160(o0);let q=q160(o1);return near(o0,o1,p,q160(o0+select(vec3f(-1.6),vec3f(1.6),o0>p)),q,q160(o1+select(vec3f(-1.6),vec3f(1.6),o1>q)),k);}
struct S2{e:vec2f,lo:u32,hi:u32};
fn fit2(Aa:vec3f,Ab:vec3f,Ba:vec3f,Bb:vec3f,mean:vec3f,w:u32,mask:u32)->S2{let a0=Aa*(16./255.)-mean;let b0=Ba*(16./255.)-mean;let da=(Ab-Aa)*(16./255.);let db=(Bb-Ba)*(16./255.);let sa=4./max(dot(da,da),.004);let sb=4./max(dot(db,db),.004);
 let gA=V(a0);let gB=V(b0);let dA=V(da);let dB=V(db);let qa=V(da*sa);let qb=V(db*sb);let mh=V(mean);var ea=H(0);var eb=H(0);var ix=vec2u(0u);
 for(var k=0u;k<16u;k++){let s=((mask>>k)&1u)!=0u;let c=${get}-mh-select(gA,gB,s);let i=clamp(round(dot(c,select(qa,qb,s))),H(0),H(4));let t=u32(i)<<((k&7u)*4u);if(k<8u){ix.x|=t;}else{ix.y|=t;}let x=select(dA,dB,s)*(i*H(.25))-c;let e=dot(x,x);if(s){eb+=e;}else{ea+=e;}}return S2(vec2f(vec2<H>(ea,eb)),ix.x,ix.y);}
// one: 1 for the channel with weights of its own, else 0
struct D2{e:f32,p:u32,q:u32};
fn fitD(a:vec3f,b:vec3f,mean:vec3f,w:u32,one:vec3f)->D2{let g=V(a*(16./255.)-mean);let d=(b-a)*(16./255.);let d1=d*(1.-one);let d2=d*one;let s1=V(d1*(3./max(dot(d1,d1),.004)));let s2=V(d2*(3./max(dot(d2,d2),.004)));let h1=V(d1);let h2=V(d2);let mh=V(mean);var e=H(0);var p=0u;var q=0u;
 for(var k=0u;k<16u;k++){let c=${get}-mh-g;let t=clamp(round(vec2<H>(dot(c,s1),dot(c,s2))),vec2<H>(0),vec2<H>(3));p|=u32(t.x)<<(2u*k);q|=u32(t.y)<<(2u*k);let v=floor(t*H(21.4)+H(.4))*H(1./64.);let x=h1*v.x+h2*v.y-c;e+=dot(x,x);}return D2(f32(e),p,q);}
fn quints(a:u32,b:u32,c:u32)->u32{return tb[${AT.quint}u+a+5u*b+25u*c];}
fn mode1(w:u32,e6:f32)->bool{N16=min(arrayLength(&tb),16u);var mh=V();for(var k=0u;k<16u;k++){mh+=${get};}mh*=H(1./16.);let mean=vec3f(mh);let S=255./16.;
 var s=V();var m=V();var o=V();for(var k=0u;k<16u;k++){let c=${get}-mh;s+=c;m+=c*c;o+=c.xxy*c.yzz;}
 var won=false;var best=e6;
 // rank the partitions
${ranked("bp",SEEDS.length,`(${get}-mh)`)} // the channel that a line through the other two misses most
 let M=vec3f(m);let O=vec3f(o);let P=M.yxx;let Q=M.zzy;let R=O.zyx;let D=(P-Q)*.5;let rq=(P+Q)*.5-sqrt(D*D+R*R);var one=vec3f(1,0,0);var c=0u;var v=vec3f(0,D.x,R.x);if(rq.y<rq.x&&rq.y<=rq.z){c=1u;one=vec3f(0,1,0);v=vec3f(D.y,0,R.y);}else if(rq.z<rq.x&&rq.z<rq.y){c=2u;one=vec3f(0,0,1);v=vec3f(D.z,R.z,0);}

 // each takes two fits, so normally only the more promising one is tried: what its lines leave, plus the rounding to few weights (a ninth and a sixteenth of the variance along them) and to 32 levels
 let r0=min(rq.x,min(rq.y,rq.z));let tot=M.x+M.y+M.z;let us=vec3f(s1);let vs=vec3f(s)-us;let nn=f32(countOneBits(tb[${AT.part}u+bp]&0xffffu));let in2=tot-dot(us,us)/nn-dot(vs,vs)/(16.-nn);
 let est1=r0+(tot-r0)*(1./9.);let est2=f32(be)+(in2-f32(be))*(1./16.)+.5;
 let both=tb[${AT.set}u]==1u;
 if(both||est1<est2){
  if(r0<e6){
   // eigenvector of [[p,r],[r,q]]: (d+l,r) or (r,l-d), whichever is longer. v holds d in the first and r in the second of the two channels
   let d=D[c];let rr=R[c];let l=sqrt(d*d+rr*rr);let u=select(vec2f(rr,l-d),vec2f(d+l,rr),d>=0.);let n=dot(u,u);let z=select(vec2f(.707),u*inverseSqrt(max(n,1e-12)),n>1e-9);let ax=select(select(vec3f(z.x,z.y,0.),vec3f(z.x,0.,z.y),c==1u),vec3f(0.,z.x,z.y),c==0u);
   let ah=V(ax);let oh=V(one);var lo=vec2<H>(100);var hi=vec2<H>(-100);for(var k=0u;k<16u;k++){let t=vec2<H>(dot((${get}-mh),ah),dot((${get}-mh),oh));lo=min(lo,t);hi=max(hi,t);}
   var a=q160((mean+ax*f32(lo.x)+one*f32(lo.y))*S);var b=q160((mean+ax*f32(hi.x)+one*f32(hi.y))*S);var f=fitD(a,b,mean,w,one);
   var K1=vec3<H>();var K2=vec3<H>();var x0=V();var x1=V();var y0=V();var y1=V();
   for(var k=0u;k<16u;k++){let t=floor(vec2<H>(H((f.p>>(2u*k))&3u),H((f.q>>(2u*k))&3u))*H(21.4)+H(.4))*H(1./64.);let i=H(1)-t;K1+=vec3<H>(i.x*i.x,i.x*t.x,t.x*t.x);K2+=vec3<H>(i.y*i.y,i.y*t.y,t.y*t.y);let c=(${get}-mh);x0+=c*i.x;x1+=c*t.x;y0+=c*i.y;y1+=c*t.y;}
   let k1=vec3f(K1);let k2=vec3f(K2);let e1=k1.x*k1.z-k1.y*k1.y;let e2=k2.x*k2.z-k2.y*k2.y;var a1=a;var b1=b;var a2=a;var b2=b;
   if(e1>.01){let g=pair160((mean+(k1.z*vec3f(x0)-k1.y*vec3f(x1))/e1)*S,(mean+(k1.x*vec3f(x1)-k1.y*vec3f(x0))/e1)*S,k1);a1=g.a;b1=g.b;}
   if(e2>.01){let g=pair160((mean+(k2.z*vec3f(y0)-k2.y*vec3f(y1))/e2)*S,(mean+(k2.x*vec3f(y1)-k2.y*vec3f(y0))/e2)*S,k2);a2=g.a;b2=g.b;}
   let na=select(a1,a2,one>vec3f(.5));let nb=select(b1,b2,one>vec3f(.5));let f2=fitD(na,nb,mean,w,one);if(f2.e<f.e){f=f2;a=na;b=nb;}
   if(f.e<best){won=true;best=f.e;if(a.x+a.y+a.z>b.x+b.y+b.z){let t=a;a=b;b=t;f.p=~f.p;f.q=~f.q;}
    let A=vec3u(a);let B=vec3u(b);let v0=tb[${AT.q160}u+A.x]&255u;let v1=tb[${AT.q160}u+B.x]&255u;let v2=tb[${AT.q160}u+A.y]&255u;let v3=tb[${AT.q160}u+B.y]&255u;let v4=tb[${AT.q160}u+A.z]&255u;let v5=tb[${AT.q160}u+B.z]&255u;
    let q0=quints(v0>>5u,v1>>5u,v2>>5u);let q1=quints(v3>>5u,v4>>5u,v5>>5u);let g0=(v0&31u)|((q0&7u)<<5u)|((v1&31u)<<8u)|((q0&24u)<<10u)|((v2&31u)<<15u)|((q0>>5u)<<20u);let g1=(v3&31u)|((q1&7u)<<5u)|((v4&31u)<<8u)|((q1&24u)<<10u)|((v5&31u)<<15u)|((q1>>5u)<<20u);
    // the planes alternate, two bits each
    let W=vec4u(f.p&0xffffu,f.p>>16u,f.q&0xffffu,f.q>>16u);var y=(W|(W<<vec4u(8u)))&vec4u(0xff00ffu);y=(y|(y<<vec4u(4u)))&vec4u(0xf0f0f0fu);y=(y|(y<<vec4u(2u)))&vec4u(0x33333333u);
    bw=array<u32,5>(0x10442u|(g0<<17u),(g0>>15u)|(g1<<7u)|(c<<30u),reverseBits(y.y|(y.w<<2u)),reverseBits(y.x|(y.z<<2u)),0u);}}
 if(!both||be>=H(best)){return won;}}
 if(be>=H(best)){return won;}let t=tb[${AT.part}u+bp];let mask=t&0xffffu;
 let n1=f32(countOneBits(mask));let n0=16.-n1;let u1=vec3f(s1);let v1=u1/n1;let u0=vec3f(s)-u1;let v0=u0/n0;let x1=axis(vec3f(m1)-u1*v1,vec3f(o1)-u1.xxy*v1.yzz);let x0=axis(vec3f(m-m1)-u0*v0,vec3f(o-o1)-u0.xxy*v0.yzz);
 let h0=V(v0);let h1=V(v1);let y0=V(x0);let y1=V(x1);var l0=H(100);var l1=H(100);var g0=H(-100);var g1=H(-100);
 for(var k=0u;k<16u;k++){let b=((mask>>k)&1u)!=0u;let t=dot((${get}-mh)-select(h0,h1,b),select(y0,y1,b));if(b){l1=min(l1,t);g1=max(g1,t);}else{l0=min(l0,t);g0=max(g0,t);}}
 let Aa=q32((mean+v0+x0*f32(l0))*S);let Ab=q32((mean+v0+x0*f32(g0))*S);let Ba=q32((mean+v1+x1*f32(l1))*S);let Bb=q32((mean+v1+x1*f32(g1))*S);var r=fit2(Aa,Ab,Ba,Bb,mean,w,mask);var EA=Ends(Aa,Ab,Aa,Ab);var EB=Ends(Ba,Bb,Ba,Bb);
 {var a0=vec3<H>();var a1=vec3<H>();var z0=V();var z1=V();var w0=V();var w1=V();
  for(var k=0u;k<16u;k++){let t=H((select(r.hi,r.lo,k<8u)>>((k&7u)*4u))&7u)*H(.25);let s=H(1)-t;let c=(${get}-mh);let a=vec3<H>(s*s,s*t,t*t);if(((mask>>k)&1u)!=0u){a1+=a;z1+=s*c;w1+=t*c;}else{a0+=a;z0+=s*c;w0+=t*c;}}
  let i0=vec3f(a0);let i1=vec3f(a1);let d0=i0.x*i0.z-i0.y*i0.y;let d1=i1.x*i1.z-i1.y*i1.y;var A=EA;var B=EB;
  if(d0>.01){A=ends((mean+(i0.z*vec3f(z0)-i0.y*vec3f(w0))/d0)*S,(mean+(i0.x*vec3f(w0)-i0.y*vec3f(z0))/d0)*S,i0);}
  if(d1>.01){B=ends((mean+(i1.z*vec3f(z1)-i1.y*vec3f(w1))/d1)*S,(mean+(i1.x*vec3f(w1)-i1.y*vec3f(z1))/d1)*S,i1);}
  let r2=fit2(A.a,A.b,B.a,B.b,mean,w,mask);let ca=r2.e.x<r.e.x;let cb=r2.e.y<r.e.y;if(ca){EA=A;}if(cb){EB=B;}let u=select(0u,mask,cb)|select(0u,mask^0xffffu,ca);
  let n=vec2u(nibbles(u&255u),nibbles(u>>8u));let v=(vec2u(r2.lo,r2.hi)&n)|(vec2u(r.lo,r.hi)&~n);r=S2(min(r.e,r2.e),v.x,v.y);}
 if(r.e.x+r.e.y>=best){return won;}
 // the order of the two stored colours, by their sum, tells the decoder whether they are contracted; contracted ones are also swapped
 var fl=0u;var P0=EA.p;var P1=EA.q;if(any(EA.a!=EA.p)||any(EA.b!=EA.q)){if(dot(P0-P1,vec3f(1))>0.){fl=mask^0xffffu;}else{P0=EA.q;P1=EA.p;}}else if(dot(P0-P1,vec3f(1))>0.){fl=mask^0xffffu;P0=EA.q;P1=EA.p;}
 var Q0=EB.p;var Q1=EB.q;if(any(EB.a!=EB.p)||any(EB.b!=EB.q)){if(dot(Q0-Q1,vec3f(1))>0.){fl|=mask;}else{Q0=EB.q;Q1=EB.p;}}else if(dot(Q0-Q1,vec3f(1))>0.){fl|=mask;Q0=EB.q;Q1=EB.p;}
 bw=array<u32,5>(0x10000852u|((t>>16u)<<13u),0u,0u,0u,0u);let a0=vec3u(P0)>>vec3u(3);let a1=vec3u(P1)>>vec3u(3);let b0=vec3u(Q0)>>vec3u(3);let b1=vec3u(Q1)>>vec3u(3);
 for(var c=0u;c<3u;c++){put(a0[c]|(a1[c]<<5u),29u+10u*c);put(b0[c]|(b1[c]<<5u),59u+10u*c);}
 var X=vec2u(0u);for(var j=0u;j*3u<=N16;j++){var v=vec3u(0u);for(var i=0u;i<3u;i++){let k=j*3u+i;if(k<16u){let q=(select(r.hi,r.lo,k<8u)>>((k&7u)*4u))&7u;v[i]=select(q,4u-q,((fl>>k)&1u)!=0u);}}
  let Q=quints(v.x,v.y,v.z);if(j<4u){X.x|=Q<<(7u*j);}if(j==4u){X.x|=Q<<28u;X.y|=Q>>4u;}if(j==5u){X.y|=Q<<3u;}}
 bw[3]|=reverseBits(X.x);bw[2]|=reverseBits(X.y);return true;}
fn block()->vec4u{return vec4u(bw[0],bw[1],bw[2],bw[3]);}
`;
// The second pass for blocks with alpha: two regions and a weight plane of its own for one channel, 4 weights each. ASTC: 16 and 48 levels, BC7: modes 7 and 5
const LEVELS={astc:`
fn q16(e:vec4f)->vec4f{return round(clamp(e,vec4f(0),vec4f(255))*(1./17.))*17.;}
fn q48(e:vec4f)->vec4f{let i=vec4u(clamp(round(e),vec4f(0),vec4f(255)))+${AT.q48}u;return vec4f(vec4u(tb[i.x],tb[i.y],tb[i.z],tb[i.w])>>vec4u(8));}
fn pair16(o0:vec4f,o1:vec4f,k:vec3f)->Pair{let p=q16(o0);let q=q16(o1);return near(o0,o1,p,q16(p+select(vec4f(-17.),vec4f(17.),o0>p)),q,q16(q+select(vec4f(-17.),vec4f(17.),o1>q)),k);}
fn pair48(o0:vec4f,o1:vec4f,k:vec3f)->Pair{let p=q48(o0);let q=q48(o1);return near(o0,o1,p,q48(o0+select(vec4f(-4.2),vec4f(4.2),o0>p)),q,q48(o1+select(vec4f(-4.2),vec4f(4.2),o1>q)),k);}
fn contract4(c:vec4f)->vec4f{return vec4f(floor((c.xy+c.zz)*.5),c.zw);}
fn first4(a0:vec4f,b0:vec4f)->Ends4{let a=q16(a0);let b=q16(b0);return Ends4(a,b,a,b);}
fn plane(a:vec4f,one:vec4f)->vec4f{return q48(a);}
fn pairP(o0:vec4f,o1:vec4f,k:vec3f,one:vec4f)->Pair{return pair48(o0,o1,k);}
struct Ends4{a:vec4f,b:vec4f,p:vec4f,q:vec4f};
fn ends4(o0:vec4f,o1:vec4f,k:vec3f)->Ends4{let d=pair16(o0,o1,k);var r=Ends4(d.a,d.b,d.a,d.b);let t0=vec4f(2.*o0.xy-o0.zz,o0.zw);let t1=vec4f(2.*o1.xy-o1.zz,o1.zw);
 if(all(min(t0,t1)>=vec4f(-4.))&&all(max(t0,t1)<=vec4f(259.))){let c=pair16(t0,t1,k);let a=contract4(c.a);let b=contract4(c.b);let x=a-o0;let y=b-o1;if(k.x*dot(x,x)+2.*k.y*dot(x,y)+k.z*dot(y,y)<d.e&&c.a.x+c.a.y+c.a.z!=c.b.x+c.b.y+c.b.z){r=Ends4(a,b,c.a,c.b);}}return r;}
`,bc7:`
var<private> bw:array<u32,5>;
fn put(v:u32,p:u32){let s=p&31u;bw[p>>5u]|=v<<s;if(s>0u){bw[(p>>5u)+1u]|=v>>(32u-s);}}
struct Ends4{a:vec4f,b:vec4f,p:vec4f,q:vec4f};
// 5 bits and one that all channels of an endpoint share
fn q6(e:vec4f,p:f32)->vec4f{return clamp(round((e*(63./255.)-p)*.5),vec4f(0),vec4f(31))*2.+p;}
fn wide6(v:vec4f)->vec4f{return v*4.+floor(v*(1./16.));}
// the two values next to e, as decoded, whose lowest bit is p
struct Next6{a:vec4f,b:vec4f};
fn next6(e:vec4f,p:f32)->Next6{let q=q6(e,p);let a=wide6(q);return Next6(a,wide6(clamp(q+select(vec4f(-2.),vec4f(2.),e>a),vec4f(p),vec4f(62.+p))));}
fn ends4(o0:vec4f,o1:vec4f,k:vec3f)->Ends4{let p0=next6(o0,0.);let p1=next6(o0,1.);let q0=next6(o1,0.);let q1=next6(o1,1.);var A=vec4f(0);var B=vec4f(0);var be=1e30;
 for(var i=0u;i<4u;i++){let s=(i&1u)==1u;let t=i>1u;if(keeps(o0.w,f32(i&1u))&&keeps(o1.w,f32(i>>1u))){let d=near(o0,o1,select(p0.a,p1.a,s),select(p0.b,p1.b,s),select(q0.a,q1.a,t),select(q0.b,q1.b,t),k);if(d.e<be){be=d.e;A=d.a;B=d.b;}}}return Ends4(A,B,floor(A*.25),floor(B*.25));}
// each endpoint for itself
fn one6(e:vec4f)->vec4f{var r=vec4f(0);var be=1e30;for(var i=0u;i<2u;i++){let p=f32(i);if(keeps(e.w,p)){let n=next6(e,p);let v=select(n.a,n.b,abs(n.b-e)<abs(n.a-e));let d=dot(v-e,v-e);if(d<be){be=d;r=v;}}}return r;}
fn first4(a0:vec4f,b0:vec4f)->Ends4{let a=one6(a0);let b=one6(b0);return Ends4(a,b,floor(a*.25),floor(b*.25));}
// 7 bits, and 8 for the channel with weights of its own
fn q7(e:vec4f,one:vec4f)->vec4f{let c=clamp(e,vec4f(0),vec4f(255));let v=round(c*(127./255.));return select(v*2.+floor(v*(1./64.)),round(c),one>vec4f(.5));}
fn plane(a:vec4f,one:vec4f)->vec4f{return q7(a,one);}
fn pairP(o0:vec4f,o1:vec4f,k:vec3f,one:vec4f)->Pair{let g=select(vec4f(2.),vec4f(.8),one>vec4f(.5));let p=q7(o0,one);let q=q7(o1,one);return near(o0,o1,p,q7(o0+select(-g,g,o0>p),one),q,q7(o1+select(-g,g,o1>q),one),k);}
`};
const ALPHA2=(fmt,get)=>LEVELS[fmt]+BITS+`
fn axis4(M:mat4x4f)->vec4f{var ax=M[0];var md=M[0].x;if(M[1].y>md){md=M[1].y;ax=M[1];}if(M[2].z>md){md=M[2].z;ax=M[2];}if(M[3].w>md){ax=M[3];}
 for(var k=0;k<4;k++){let a=abs(ax);ax=M*(ax/max(max(max(a.x,a.y),max(a.z,a.w)),1e-3));}let l=dot(ax,ax);return select(vec4f(.5),ax*inverseSqrt(max(l,1e-20)),l>1e-6);}
struct F4{e:vec2f,p:u32,q:u32};
// two regions: errors of both, weights in p
fn fitR(A:Ends4,B:Ends4,mean:vec4f,w:u32,mask:u32)->F4{let S=16./255.;let a0=A.a*S-mean;let b0=B.a*S-mean;let da=(A.b-A.a)*S;let db=(B.b-B.a)*S;let gA=V(a0);let gB=V(b0);let dA=V(da);let dB=V(db);let qa=V(da*(3./max(dot(da,da),.004)));let qb=V(db*(3./max(dot(db,db),.004)));let mh=V(mean);var e=vec2<H>(0);var p=0u;
 for(var k=0u;k<N16;k++){let s=((mask>>k)&1u)!=0u;let c=${get}-mh-select(gA,gB,s);let i=clamp(round(dot(c,select(qa,qb,s))),H(0),H(3));p|=u32(i)<<(2u*k);let x=select(dA,dB,s)*(floor(i*H(21.4)+H(.4))*H(1./64.))-c;e+=select(vec2<H>(1,0),vec2<H>(0,1),s)*dot(x,x);}return F4(vec2f(e),p,0u);}
// a plane of its own for the channel where one is 1: weights in p and q
fn fitP(a:vec4f,b:vec4f,mean:vec4f,w:u32,one:vec4f)->F4{let g=V(a*(16./255.)-mean);let d=(b-a)*(16./255.);let d1=d*(1.-one);let d2=d*one;let s1=V(d1*(3./max(dot(d1,d1),.004)));let s2=V(d2*(3./max(dot(d2,d2),.004)));let h1=V(d1);let h2=V(d2);let mh=V(mean);var e=H(0);var p=0u;var q=0u;
 for(var k=0u;k<N16;k++){let c=${get}-mh-g;let t=clamp(round(vec2<H>(dot(c,s1),dot(c,s2))),vec2<H>(0),vec2<H>(3));p|=u32(t.x)<<(2u*k);q|=u32(t.y)<<(2u*k);let v=floor(t*H(21.4)+H(.4))*H(1./64.);let x=h1*v.x+h2*v.y-c;e+=dot(x,x);}return F4(vec2f(f32(e),0.),p,q);}
fn twice(m:u32)->u32{var x=(m|(m<<8u))&0xff00ffu;x=(x|(x<<4u))&0xf0f0f0fu;x=(x|(x<<2u))&0x33333333u;x=(x|(x<<1u))&0x55555555u;return x*3u;}
// variance that a line leaves: trace minus Frobenius norm of the covariance. s: sum, m: squares, u: xy xz xw, v: yz yw zw
fn left(s:vec4f,m0:vec4f,u0:vec3f,v0:vec3f,n:f32)->f32{let i=1./n;let m=max(m0-s*s*i,vec4f(0));let u=u0-s.x*s.yzw*i;let v=v0-s.yyz*s.zww*i;return dot(m,vec4f(1))-sqrt(dot(m,m)+2.*(dot(u,u)+dot(v,v)));}
// their covariance, times n
fn spread(s:vec4f,m0:vec4f,u0:vec3f,v0:vec3f,n:f32)->mat4x4f{let i=1./n;let m=m0-s*s*i;let u=u0-s.x*s.yzw*i;let v=v0-s.yyz*s.zww*i;return mat4x4f(vec4f(m.x,u),vec4f(u.x,m.y,v.x,v.y),vec4f(u.y,v.x,m.z,v.z),vec4f(u.z,v.y,v.z,m.w));}
fn alpha2(w:u32,e6:f32)->bool{let S=255./16.;var mh=V();for(var k=0u;k<N16;k++){mh+=${get};}mh*=H(1./16.);let mean=vec4f(mh);
 var C:array<vec4f,16>;var s=vec4f(0);var m=vec4f(0);var u=vec3f(0);var v=vec3f(0);for(var k=0u;k<N16;k++){let c=vec4f(${get}-mh);C[k]=c;s+=c;m+=c*c;u+=c.x*c.yzw;v+=c.yyz*c.zww;}
 var won=false;var best=e6;
 {// the channel without which a line fits the others best
  let ff=dot(m,m)+2.*(dot(u,u)+dot(v,v));let row=m*m+vec4f(dot(u,u),u.x*u.x+v.x*v.x+v.y*v.y,u.y*u.y+v.x*v.x+v.z*v.z,u.z*u.z+v.y*v.y+v.z*v.z);let z=dot(m,vec4f(1))-m-sqrt(max(ff-2.*row+m*m,vec4f(0)));
  var c=3u;for(var i=0u;i<3u;i++){if(z[i]<z[c]){c=i;}}
  if(z[c]<best){var one=vec4f(0);one[c]=1.;let r=1.-one;let ax=axis4(mat4x4f(vec4f(m.x,u)*r*r.x,vec4f(u.x,m.y,v.x,v.y)*r*r.y,vec4f(u.y,v.x,m.z,v.z)*r*r.z,vec4f(u.z,v.y,v.z,m.w)*r*r.w))*r;
   var lo=vec2f(100);var hi=vec2f(-100);for(var k=0u;k<N16;k++){let t=vec2f(dot(C[k],ax),C[k][c]);lo=min(lo,t);hi=max(hi,t);}
   var a=plane((mean+ax*lo.x+one*lo.y)*S,one);var b=plane((mean+ax*hi.x+one*hi.y)*S,one);var f=fitP(a,b,mean,w,one);
   var k1=vec3f(0);var k2=vec3f(0);var x0=vec4f(0);var x1=vec4f(0);var y0=vec4f(0);var y1=vec4f(0);
   for(var k=0u;k<N16;k++){let t=floor(vec2f(vec2u(f.p>>(2u*k),f.q>>(2u*k))&vec2u(3u))*21.4+.4)*(1./64.);let i=1.-t;k1+=vec3f(i.x*i.x,i.x*t.x,t.x*t.x);k2+=vec3f(i.y*i.y,i.y*t.y,t.y*t.y);x0+=C[k]*i.x;x1+=C[k]*t.x;y0+=C[k]*i.y;y1+=C[k]*t.y;}
   let e1=k1.x*k1.z-k1.y*k1.y;let e2=k2.x*k2.z-k2.y*k2.y;var P1=Pair(a,b,0.);var P2=P1;
   if(e1>.01){P1=pairP((mean+(k1.z*x0-k1.y*x1)/e1)*S,(mean+(k1.x*x1-k1.y*x0)/e1)*S,k1,one);}
   if(e2>.01){P2=pairP((mean+(k2.z*y0-k2.y*y1)/e2)*S,(mean+(k2.x*y1-k2.y*y0)/e2)*S,k2,one);}
   let na=select(P1.a,P2.a,one>vec4f(.5));let nb=select(P1.b,P2.b,one>vec4f(.5));let f2=fitP(na,nb,mean,w,one);if(f2.e.x<f.e.x){f=f2;a=na;b=nb;}
   if(f.e.x<best){won=true;best=f.e.x;${fmt==="astc"?`if(a.x+a.y+a.z>b.x+b.y+b.z){let t=a;a=b;b=t;f.p=~f.p;f.q=~f.q;}
    let W=vec4u(f.p&0xffffu,f.p>>16u,f.q&0xffffu,f.q>>16u);var y=(W|(W<<vec4u(8u)))&vec4u(0xff00ffu);y=(y|(y<<vec4u(4u)))&vec4u(0xf0f0f0fu);y=(y|(y<<vec4u(2u)))&vec4u(0x33333333u);
    bw=array<u32,5>(0x18442u,c<<30u,reverseBits(y.y|(y.w<<2u)),reverseBits(y.x|(y.z<<2u)),0u);put8(codes(vec4u(a),vec4u(b),${AT.q48}u),4u);`:`// mode 5: the channel trades places with alpha. The top index bit of the first pixel is implied, 0
    var a8=a[c];var b8=b[c];a[c]=a.w;b[c]=b.w;if((f.p&2u)!=0u){let t=a;a=b;b=t;f.p=~f.p;}if((f.q&2u)!=0u){let t=a8;a8=b8;b8=t;f.q=~f.q;}
    let A=vec3u(a.xyz)>>vec3u(1);let B=vec3u(b.xyz)>>vec3u(1);bw=array<u32,5>(0x20u|(((c+1u)&3u)<<6u),0u,0u,0u,0u);for(var i=0u;i<3u;i++){put(A[i]|(B[i]<<7u),8u+14u*i);}put(u32(a8)|(u32(b8)<<8u),50u);
    put((f.p&1u)|((f.p>>2u)<<1u),66u);put((f.q&1u)|((f.q>>2u)<<1u),97u);`}}}}
 // from here on: two regions
 let M0=spread(s,m,u,v,16.);let main=axis4(M0);let l1=main*dot(main,M0*main);let side=axis4(M0-mat4x4f(l1*main.x,l1*main.y,l1*main.z,l1*main.w));
 let unit=4./sqrt(max(dot(m,vec4f(1)),1e-5));let hv=main*unit;let hw=side*unit;var ce=array<H,6>(H(-1e4),H(-1e4),H(-1e4),H(-1e4),H(-1e4),H(-1e4));var cp=array<u32,6>();{var plane:array<vec4<H>,16>;var all=vec4<H>();
 for(var k=0u;k<16u;k++){let x=dot(C[k],hv);let y=dot(C[k],hw);let q=vec4<H>(vec4f(x,y,x*x-y*y,2.*x*y));plane[k]=q;all+=q;}
 // as for opaque blocks, see ranked(), but alpha needs six candidates: with three, sharp labels lost up to 1.3 dB
 let G0=mat4x4<H>(plane[0],plane[1],plane[2],plane[3]);let G1=mat4x4<H>(plane[4],plane[5],plane[6],plane[7]);let G2=mat4x4<H>(plane[8],plane[9],plane[10],plane[11]);let G3=mat4x4<H>(plane[12],plane[13],plane[14],plane[15]);let whole=all.zw;
 for(var p=0u;p<${fmt==="astc"?SEEDS.length:64}u;p++){let t=tb[${AT.part}u+p]&0xffffu;let q=G0*bits(t)+G1*bits(t>>4u)+G2*bits(t>>8u)+G3*bits(t>>12u);let n=H(countOneBits(t));let r=H(1)/(n*(H(16)-n));let i1=(H(16)-n)*r;let i0=n*r;
  let xx=q.x*q.x;let yy=q.y*q.y;let c=vec2<H>(xx-yy,H(2)*q.x*q.y);var e=(xx+yy)*(r*H(16))+length(q.zw-c*i1)+length(whole-q.zw-c*i0);var j=p;for(var i=0u;i<6u;i++){if(e>ce[i]){let a=ce[i];let b=cp[i];ce[i]=e;cp[i]=j;e=a;j=b;}}}}
 var be=1e9;var bp=0u;var s1=vec4f(0);var m1=vec4f(0);var u1=vec3f(0);var v1=vec3f(0);
 for(var i=0u;i<6u;i++){let p=cp[i];let t=tb[${AT.part}u+p]&0xffffu;var x=vec4f(0);var y=vec4f(0);var z=vec3f(0);var q=vec3f(0);for(var k=0u;k<16u;k++){let c=select(vec4f(0),C[k],((t>>k)&1u)!=0u);x+=c;y+=c*c;z+=c.x*c.yzw;q+=c.yyz*c.zww;}
  let n=f32(countOneBits(t));let e=left(x,y,z,q,n)+left(s-x,m-y,u-z,v-q,16.-n);if(e<be){be=e;bp=t|(p<<16u);s1=x;m1=y;u1=z;v1=q;}}
 if(be>=best){return won;}let mask=bp&0xffffu;let seed=tb[${AT.part}u+(bp>>16u)]>>16u;
 // everything for region 0 and 1 side by side
 let n1=f32(countOneBits(mask));let n0=16.-n1;let c1=s1/n1;let c0=(s-s1)/n0;let ax1=axis4(spread(s1,m1,u1,v1,n1));let ax0=axis4(spread(s-s1,m-m1,u-u1,v-v1,n0));
 var l0=100.;var g0=-100.;var lo1=100.;var g1=-100.;for(var k=0u;k<16u;k++){let b=((mask>>k)&1u)!=0u;let t=dot(C[k]-select(c0,c1,b),select(ax0,ax1,b));if(b){lo1=min(lo1,t);g1=max(g1,t);}else{l0=min(l0,t);g0=max(g0,t);}}
 var T=array<vec4f,4>(mean+c0+ax0*l0,mean+c0+ax0*g0,mean+c1+ax1*lo1,mean+c1+ax1*g1);var E:array<Ends4,2>;for(var i=0u;i<2u;i++){E[i]=first4(T[2u*i]*S,T[2u*i+1u]*S);}
 var r=fitR(E[0],E[1],mean,w,mask);var G=E;
 var K0=vec3f(0);var K1=vec3f(0);var a0=vec4f(0);var b0=vec4f(0);var a1=vec4f(0);var b1=vec4f(0);
 for(var k=0u;k<16u;k++){let t=floor(f32((r.p>>(2u*k))&3u)*21.4+.4)*(1./64.);let j=1.-t;let q=vec3f(j*j,j*t,t*t);let c=C[k];if(((mask>>k)&1u)!=0u){K1+=q;a1+=c*j;b1+=c*t;}else{K0+=q;a0+=c*j;b0+=c*t;}}
 let d0=K0.x*K0.z-K0.y*K0.y;let d1=K1.x*K1.z-K1.y*K1.y;T=array<vec4f,4>(mean+(K0.z*a0-K0.y*b0)/d0,mean+(K0.x*b0-K0.y*a0)/d0,mean+(K1.z*a1-K1.y*b1)/d1,mean+(K1.x*b1-K1.y*a1)/d1);
 for(var i=0u;i<2u;i++){if(select(d0,d1,i==1u)>.01){G[i]=ends4(T[2u*i]*S,T[2u*i+1u]*S,select(K0,K1,i==1u));}}
 let r2=fitR(G[0],G[1],mean,w,mask);var u2=0u;if(r2.e.x<r.e.x){E[0]=G[0];u2|=mask^0xffffu;}if(r2.e.y<r.e.y){E[1]=G[1];u2|=mask;}let e=min(r.e,r2.e);if(e.x+e.y>=best){return won;}
 let t2=twice(u2);var ix=(r2.p&t2)|(r.p&~t2);${fmt==="astc"?`bw=array<u32,5>(0x18000842u|(seed<<13u),0u,0u,0u,0u);
 // the order of the stored colours tells whether they are contracted
 for(var i=0u;i<2u;i++){var P=E[i].p;var Q=E[i].q;let c=any(P!=E[i].a)||any(Q!=E[i].b);let gt=P.x+P.y+P.z>Q.x+Q.y+Q.z;
  // contracted: the first must have the larger sum, and the decoder swaps the two
  if(gt||c){if(!(c&&gt)){let t=P;P=Q;Q=t;}if(gt){ix^=twice(select(mask^0xffffu,mask,i==1u));}}
  let a=vec4u(P)/17u;let b=vec4u(Q)/17u;put(a.x|(b.x<<4u)|(a.y<<8u)|(b.y<<12u)|(a.z<<16u)|(b.z<<20u)|(a.w<<24u)|(b.w<<28u),29u+32u*i);}
 bw[3]=reverseBits(ix);`:`// mode 7. The top index bit of one pixel per region is implied, 0
 bw=array<u32,5>(0x80u|((bp>>16u)<<8u),0u,0u,0u,0u);for(var i=0u;i<2u;i++){let ms=select(mask^0xffffu,mask,i==1u);let an=select(0u,seed,i==1u);var P=vec4u(E[i].p);var Q=vec4u(E[i].q);if(((ix>>(2u*an+1u))&1u)!=0u){ix^=twice(ms);let t=P;P=Q;Q=t;}
  let a=P>>vec4u(1);let b=Q>>vec4u(1);for(var c=0u;c<4u;c++){put(a[c]|(b[c]<<5u),14u+20u*c+10u*i);}put((P.x&1u)|((Q.x&1u)<<1u),94u+2u*i);}
 var at=98u;for(var k=0u;k<N16;k++){let v=(ix>>(2u*k))&3u;put(v,at);at+=select(2u,1u,k==0u||k==seed);}`}return true;}
`;
const PACK3={bc7:`
fn quant(e:vec3f)->vec3f{return clamp(round((e-1.)*.5),vec3f(0),vec3f(127))*2.+1.;}
fn pair(o0:vec3f,o1:vec3f,k:vec3f)->Pair{let p=quant(o0);let q=quant(o1);return near(o0,o1,p,quant(p+select(vec3f(-2),vec3f(2),o0>p)),q,quant(q+select(vec3f(-2),vec3f(2),o1>q)),k);}
fn pack(f0:vec3f,f1:vec3f,il:u32,ih:u32)->vec4u{return bc7(vec4u(vec3u(f0),255u),vec4u(vec3u(f1),255u),il,ih);}`,
astc:`
fn quant(e:vec3f)->vec3f{return qo(e);}
fn pair(o0:vec3f,o1:vec3f,k:vec3f)->Pair{return pairc(o0,o1,k);}
fn pack(f0:vec3f,f1:vec3f,il:u32,ih:u32,it:u32)->vec4u{return astcO(vec3u(f0),vec3u(f1),il,ih,it);}`};
const PACK4={bc7:`
var<private> opaque:bool;
// nothing of the block can be seen: alpha stays 0, whatever the colours need
var<private> clear=false;
fn qp(e:vec4f,p:f32)->vec4f{return clamp(round((e-p)*.5),vec4f(0),vec4f(127))*2.+p;}
// The lowest bit is shared with alpha. Fully transparent has to stay so, or white shows as a haze, and so has opaque: false if p would change that
fn keeps(w:f32,p:f32)->bool{if(p>.5){return w>=.5;}return w<254.5;}
fn quant(e:vec4f)->vec4f{let b=qp(e,1.);if(opaque){return b;}let a=qp(e,0.);if(clear){return vec4f(a.xyz,0.);}return select(b,a,keeps(e.w,0.)&&(!keeps(e.w,1.)||dot(a-e,a-e)<dot(b-e,b-e)));}
fn pair1(o0:vec4f,o1:vec4f,a:f32,b:f32,k:vec3f)->Pair{let p=qp(o0,a);let q=qp(o1,b);return near(o0,o1,p,qp(p+select(vec4f(-2),vec4f(2),o0>p),a),q,qp(q+select(vec4f(-2),vec4f(2),o1>q),b),k);}
fn pair(o0:vec4f,o1:vec4f,k:vec3f)->Pair{var r:Pair;r.e=1e30;for(var i=3;i>=0;i--){let a=f32(i&1);let b=f32(i>>1);if(clear){r=pair1(vec4f(o0.xyz,0.),vec4f(o1.xyz,0.),0.,0.,k);r.a.w=0.;r.b.w=0.;break;}if(!opaque&&!(keeps(o0.w,a)&&keeps(o1.w,b))){continue;}let t=pair1(o0,o1,a,b,k);if(t.e<r.e){r=t;}if(opaque){break;}}return r;}
fn pack(f0:vec4f,f1:vec4f,il:u32,ih:u32)->vec4u{return bc7(vec4u(f0),vec4u(f1),il,ih);}`,
astc:`
var<private> opaque:bool;
// nothing of the block can be seen: alpha stays 0, whatever the colours need
var<private> clear=false;
// 8 weights and 192 levels, or 12 and 96
var<private> W12=false;
fn quant(e:vec4f)->vec4f{if(opaque){return vec4f(qo(e.xyz),255.);}let i=vec4u(clamp(round(select(e,vec4f(e.xyz,0.),clear)),vec4f(0),vec4f(255)));let t=select(0u,${AT.q96}u,W12);return vec4f(vec4u(tb[t+i.x],tb[t+i.y],tb[t+i.z],tb[t+i.w])>>vec4u(8));}
fn pair(o0:vec4f,o1:vec4f,k:vec3f)->Pair{let p=quant(o0);let q=quant(o1);let g=select(select(1.4,2.1,W12),select(.8,3.,L24),opaque);let r=near(o0,o1,p,quant(o0+select(vec4f(-g),vec4f(g),o0>p)),q,quant(o1+select(vec4f(-g),vec4f(g),o1>q)),k);TP=vec3<H>(r.a.xyz);TQ=vec3<H>(r.b.xyz);return r;}
fn pack(f0:vec4f,f1:vec4f,il:u32,ih:u32,it:u32)->vec4u{if(opaque){return astcO(vec3u(f0.xyz),vec3u(f1.xyz),il,ih,it);}return astc12(vec4u(f0),vec4u(f1),il,ih);}`};
const BC7=`
fn bc7(a0:vec4u,a1:vec4u,il:u32,ih:u32)->vec4u{var a=a0;var b=a1;var fl=0u;if((il&8u)!=0u){fl=0xffffffffu;a=a1;b=a0;}
 let e0=a>>vec4u(1);let e1=b>>vec4u(1);let i=il^fl;
 return vec4u(0x40u|(e0.x<<7u)|(e1.x<<14u)|(e0.y<<21u)|(e1.y<<28u),(e1.y>>4u)|(e0.z<<3u)|(e1.z<<10u)|(e0.w<<17u)|(e1.w<<24u)|((a.x&1u)<<31u),(i&0xfffffff0u)|((i&7u)<<1u)|(b.x&1u),ih^fl);}`;
const QO=`fn qo(e:vec3f)->vec3f{let c=clamp(e,vec3f(0),vec3f(255));if(L24){let v=round(c*(63./255.));return v*4.+floor(v*(1./16.));}return round(c);}
fn pairo(o0:vec3f,o1:vec3f,k:vec3f)->Pair{let g=select(.8,3.,L24);let p=qo(o0);let q=qo(o1);return near(o0,o1,p,qo(o0+select(vec3f(-g),vec3f(g),o0>p)),q,qo(o1+select(vec3f(-g),vec3f(g),o1>q)),k);}
fn pairc(o0:vec3f,o1:vec3f,k:vec3f)->Pair{var d:Pair;let t0=vec3f(2.*o0.xy-o0.zz,o0.z);let t1=vec3f(2.*o1.xy-o1.zz,o1.z);let two=L24&&all(min(t0,t1)>=vec3f(-2.))&&all(max(t0,t1)<=vec3f(257.));
 for(var i=0;i<2;i++){let con=i==1;let c=pairo(select(o0,t0,con),select(o1,t1,con),k);var r=c;if(con){r.a=contract(c.a);r.b=contract(c.b);let x=r.a-o0;let y=r.b-o1;r.e=k.x*dot(x,x)+2.*k.y*dot(x,y)+k.z*dot(y,y);}
  if(!con||(r.e<d.e&&c.a.x+c.a.y+c.a.z!=c.b.x+c.b.y+c.b.z)){TP=vec3<H>(c.a);TQ=vec3<H>(c.b);d=r;}if(!two){break;}}
 return d;}`;
const ASTC=n=>`
var<private> L24:bool;
// stored colours that go with the last pair() and with the endpoints kept, which differ from the decoded ones after blue contraction
var<private> TP:vec3<H>;var<private> TQ:vec3<H>;var<private> SP:vec3<H>;var<private> SQ:vec3<H>;
${n===3?CONTRACT:""}${n===3?QO:QO.replace(/fn pairo[^]*/,"")}
// five weights in base 3 with b bits each
fn trits(a:u32,b:u32,c:u32,d:u32,e:u32,n:u32)->u32{let m=(1u<<n)-1u;let T=tb[256u+(a>>3u)+3u*(b>>3u)+9u*(c>>3u)+27u*(d>>3u)+81u*(e>>3u)];
 return (a&m)|((T&3u)<<n)|((b&m)<<(n+2u))|(((T>>2u)&3u)<<(2u*n+2u))|((c&m)<<(2u*n+4u))|(((T>>4u)&1u)<<(3u*n+4u))|((d&m)<<(3u*n+5u))|(((T>>5u)&3u)<<(4u*n+5u))|((e&m)<<(4u*n+7u))|((T>>7u)<<(5u*n+7u));}
// opaque: RGB direct endpoints with 256 levels and 12 weights, or 64 levels and 24 weights. it: fifth bits of the weight indices
fn astcO(f0:vec3u,f1:vec3u,il:u32,ih:u32,it:u32)->vec4u{var a=f0;var b=f1;var c=false;if(L24){a=vec3u(SP);b=vec3u(SQ);c=any(a!=f0)||any(b!=f1);}
 // the order of the stored colours, by their sum, tells the decoder whether they are contracted; contracted ones are also swapped
 let fl=b.x+b.y+b.z<a.x+a.y+a.z;if(fl!=c){let t=a;a=b;b=t;}
 let top=select(11u,23u,L24);let at=select(${AT.w12}u,${AT.w24}u,L24);var v:array<u32,16>;for(var k=0u;k<N16;k++){let i=((select(ih,il,k<8u)>>((k&7u)*4u))&15u)|(((it>>k)&1u)<<4u);v[k]=tb[at+select(i,top-i,fl)];}
 let n=select(2u,3u,L24);var gs:array<u32,3>;for(var j=0u;j<3u;j++){let i=j*5u;gs[j]=trits(v[i],v[i+1u],v[i+2u],v[i+3u],v[i+4u],n);}let g0=gs[0];let g1=gs[1];let g2=gs[2];let l=(v[15]&((1u<<n)-1u))|((tb[256u+(v[15]>>3u)]&3u)<<n);
 if(L24){a>>=vec3u(2);b>>=vec3u(2);let e=a.x|(b.x<<6u)|(a.y<<12u)|(b.y<<18u)|(a.z<<24u)|(b.z<<30u);
  return vec4u(0x10243u|(e<<17u),(e>>15u)|((b.z>>2u)<<17u)|reverseBits((g2>>18u)|(l<<5u)),reverseBits((g1>>9u)|(g2<<14u)),reverseBits(g0|(g1<<23u)));}
 let e=a.x|(b.x<<8u)|(a.y<<16u)|(b.y<<24u);let h=a.z|(b.z<<8u);
 return vec4u(0x10251u|(e<<17u),(e>>15u)|(h<<17u),(h>>15u)|reverseBits((g1>>14u)|(g2<<4u)|(l<<22u)),reverseBits(g0|(g1<<18u)));}
var<private> bw:array<u32,5>;
fn put(v:u32,p:u32){let s=p&31u;bw[p>>5u]|=v<<s;if(s>0u){bw[(p>>5u)+1u]|=v>>(32u-s);}}
${n===3?"":`${PUT8}// RGBA direct endpoints
fn astc12(f0:vec4u,f1:vec4u,il:u32,ih:u32)->vec4u{var a=f0;var b=f1;let sw=b.x+b.y+b.z<a.x+a.y+a.z;if(sw){a=f1;b=f0;}
 if(W12){bw=array<u32,5>(0x18251u,0u,0u,0u,0u);put8(codes(a,b,${AT.q96}u),5u);var v:array<u32,16>;for(var k=0u;k<N16;k++){let i=(select(ih,il,k<8u)>>((k&7u)*4u))&15u;v[k]=tb[${AT.w12}u+select(i,11u-i,sw)];}
  let g0=trits(v[0],v[1],v[2],v[3],v[4],2u);let g1=trits(v[5],v[6],v[7],v[8],v[9],2u);let g2=trits(v[10],v[11],v[12],v[13],v[14],2u);let l=(v[15]&3u)|((tb[256u+(v[15]>>3u)]&3u)<<2u);
  return vec4u(bw[0],bw[1],bw[2]|reverseBits((g1>>14u)|(g2<<4u)|(l<<22u)),reverseBits(g0|(g1<<18u)));}
 bw=array<u32,5>(0x18053u,0u,0u,0u,0u);put8(codes(a,b,0u),6u);let fl=select(0u,7u,sw);
 for(var k=0u;k<N16;k++){let w=((select(ih,il,k<8u)>>((k&7u)*4u))&7u)^fl;put(((w&1u)<<2u)|(w&2u)|(w>>2u),125u-3u*k);}
 return vec4u(bw[0],bw[1],bw[2],bw[3]);}`}`;
// n: 3 (opaque) or 4 channels. get: WGSL expression for pixel k as V, scaled by 16/255. Needs H, tb and (n=4) opaque set by the caller.
// fine: opaque BC7 blocks with a visible error also try mode 1, with 32 partitions or, for the hardest, all 64
// fine "split": leaves the error in `hard` instead (0: good enough), the caller collects these blocks and hands them to second()
const split=(fmt,n,fine)=>fine==="split";
export const HEAD=(b,rw)=>`struct List{x:${rw?"atomic<u32>":"u32"},y:u32,z:u32,n:${rw?"atomic<u32>":"u32"},l:array<vec2u>};@group(0) @binding(${b}) var<storage,${rw?"read_write":"read"}> list:List;`;
/** First pass, after encode() with "split": later(where, layer | level << 8) puts a hard block on the list. */
export const later=b=>HEAD(b,true)+`fn later(a:u32,b:u32){if(hard>0.){let i=atomicAdd(&list.n,1u);if((i&63u)==0u&&i<4194240u){atomicAdd(&list.x,1u);}list.l[i]=vec2u(a,b|(pack2x16float(vec2f(hard,0.))<<16u));}}`;
/** Second pass: only the blocks on the list, so that no thread waits for a hard neighbour. fetch: WGSL that fills pc for block g of image z at level v; at: its place in o. */
const twoRegions=(fmt,flat)=>"alias V=vec3<H>;var<private> pc:array<u32,16>;fn px_(k:u32)->V{return V(rgb10(pc[k])*16.);}"+(fmt==="bc7"?MODE1:ASTC2)("px_(k)",flat);
export const second=(fmt,b,fetch,at,flat)=>N16+twoRegions(fmt,flat)+HEAD(b)+`
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) job:vec3u){if(job.x>=list.n){return;}let h=list.l[job.x];let g=vec2u(h.x&0xffffu,h.x>>16u);let z=h.y&255u;let v=(h.y>>8u)&255u;${fetch}
 if(mode1(0u,unpack2x16float(h.y>>16u).x)){o[${at}]=block();}}`;
/** What the list has to hold before the first pass: no blocks, the arguments of the second */
export const emptyList=new Uint32Array([0,1,1,0]),listSize=blocks=>16+8*blocks;
export const encoder=(fmt,n,get,fine)=>`
${N16}alias V=vec${n}<H>;${JOINT(n)}${fmt==="bc7"?BC7:ASTC(n)}${(n===3?PACK3:PACK4)[fmt]}
${split(fmt,n,fine)?"var<private> hard:f32;":fine&&fmt==="bc7"&&n===3?MODE1(get):""}${n===4&&split(fmt,n,fine)?ALPHA2(fmt,get):""}
struct Fit{e:H,lo:u32,hi:u32${fmt==="astc"?",t:u32":""}};
// index to interpolation weight, as the hardware does it
fn wt(i:H,L:H)->H{${fmt==="bc7"?"return floor(i*(H(64)/L)+H(.5))/H(64);":"if(L<H(8)){return floor(i*(H(64)/L)+H(.5))/H(64);}let K=select(H(5.75),H(2.75),L>H(12));return select(H(64)-floor((L-i)*K),floor(i*K),i+i<L)/H(64);"}}
fn fit(f0:vec${n}f,f1:vec${n}f,mean:V,w:u32,L:H)->Fit{let g=V(f0*(16./255.))-mean;let d=V((f1-f0)*(16./255.));let s=L/max(dot(d,d),H(.004));var r=Fit(H(0),0u,0u${fmt==="astc"?",0u":""});
 for(var k=0u;k<16u;k++){let c=${get}-mean-g;let i=clamp(round(dot(c,d)*s),H(0),L);${fmt==="astc"?"let j=u32(i);let q=(j&15u)<<((k&7u)*4u);r.t|=(j>>4u)<<k;":"let q=u32(i)<<((k&7u)*4u);"}if(k<8u){r.lo|=q;}else{r.hi|=q;}let x=d*wt(i,L)-c;r.e+=dot(x,x);}return r;}
struct Try{a:vec${n}f,b:vec${n}f,r:Fit};
// endpoints from the extent lo..hi along the axis, then once more from the least squares solution for the weights that gave
fn attempt(w:u32,mean:V,ax:V,lo:H,hi:H,L:H)->Try{let S=255./16.;var f0:vec${n}f;var f1:vec${n}f;var r:Fit;
 for(var i=0u;i<2u;i++){var g:Pair;
  if(i==0u){g.a=quant(vec${n}f(mean+ax*lo)*S);g.b=quant(vec${n}f(mean+ax*hi)*S);${fmt==="astc"?`TP=vec3<H>(g.a${n===4?".xyz":""});TQ=vec3<H>(g.b${n===4?".xyz":""});`:""}}
  else{var a=H(0);var b=H(0);var d=H(0);var x0=V();var x1=V();for(var k=0u;k<16u;k++){let t=wt(H(((select(r.hi,r.lo,k<8u)>>((k&7u)*4u))&15u)${fmt==="astc"?"|(((r.t>>k)&1u)<<4u)":""}),L);let s=H(1)-t;let c=${get}-mean;a+=s*s;b+=s*t;d+=t*t;x0+=s*c;x1+=t*c;}
   let det=a*d-b*b;var o0=f0;var o1=f1;let m=vec${n}f(mean)*S;if(det>H(.01)){o0=m+vec${n}f((d*x0-b*x1)/det)*S;o1=m+vec${n}f((a*x1-b*x0)/det)*S;}
   else{o0=vec${n}f(m)+vec${n}f(ax*lo)*S;o1=m+vec${n}f(ax*hi)*S;let z=m-(o0*f32(a+b)+o1*f32(b+d))/16.;o0+=z;o1+=z;}
   g=pair(o0,o1,vec3f(f32(a),f32(b),f32(d)));}
  let r2=fit(g.a,g.b,mean,w,L);if(i==0u||r2.e<r.e){f0=g.a;f1=g.b;r=r2;${fmt==="astc"?"SP=TP;SQ=TQ;":""}}}return Try(f0,f1,r);}
fn emit(i:u32,w:u32){o[i]=encode(w);}
fn encode(w:u32)->vec4u{N16=min(arrayLength(&tb),16u);
 var mean=V();for(var k=0u;k<16u;k++){mean+=${get};}mean/=H(16);${n===4?"clear=!opaque&&mean.w<H(.001);":""}
 var M=mat${n}x${n}<H>();for(var k=0u;k<16u;k++){let d=${get}-mean;${[..."xyzw"].slice(0,n).map((c,i)=>`M[${i}]+=d*d.${c};`).join("")}}
 var ax=M[0];var md=M[0].x;${[..."xyzw"].slice(1,n).map((c,i)=>`if(M[${i+1}].${c}>md){md=M[${i+1}].${c};ax=M[${i+1}];}`).join("")}
 for(var k=0;k<3;k++){let a=abs(ax);ax=M*(ax/max(${n===3?"max(a.x,max(a.y,a.z))":"max(max(a.x,a.y),max(a.z,a.w))"},H(1e-3)));}
 let aa=abs(ax);let am=${n===3?"max(aa.x,max(aa.y,aa.z))":"max(max(aa.x,aa.y),max(aa.z,aa.w))"};if(am>H(1e-3)){ax=normalize(ax/am);}else{ax=V(H(.5));}
 var lo=H(100);var hi=H(-100);for(var k=0u;k<16u;k++){let t=dot(${get}-mean,ax);lo=min(lo,t);hi=max(hi,t);}
 if(hi-lo<H(.25)){let m=(lo+hi)*H(.5);lo=m-H(.125);hi=m+H(.125);}
 ${fmt==="bc7"?"let y=attempt(w,mean,ax,lo,hi,H(15));":`// 12 weights and exact endpoints; if that leaves an error, 24 weights and coarser endpoints
 L24=false;${n===4?"W12=false;":""}var y=attempt(w,mean,ax,lo,hi,${n===4?"select(H(7),H(11),opaque)":"H(11)"});${n===4?"if(!opaque&&y.r.e>H(.04)){W12=true;let z=attempt(w,mean,ax,lo,hi,H(11));if(z.r.e<y.r.e){y=z;}else{W12=false;}}":""}if(${n===4?"opaque&&":""}y.r.e>H(.04)&&y.r.e<(hi-lo)*(hi-lo)*H(.05)){L24=true;let z=attempt(w,mean,ax,lo,hi,H(23));if(z.r.e<y.r.e){y=z;}else{L24=false;}}`}
 let f0=y.a;let f1=y.b;let r=y.r;
 ${fine&&(fmt==="bc7"&&n===3||fine==="split")?`let b6=pack(f0,f1,r.lo,r.hi${fmt==="astc"?",r.t":""});${fine==="split"?`${n===4?`if(!opaque&&!clear&&r.e>${fmt==="astc"?`H(bitcast<f32>(tb[${AT.set+1}u]))`:`H(${TRY2})`}){hard=0.;if(alpha2(w,f32(r.e))){return vec4u(bw[0],bw[1],bw[2],bw[3]);}return b6;}`:""}hard=select(0.,f32(r.e),${n===4?"opaque&&":""}r.e>${fmt==="bc7"?`H(${TRY2})`:`H(bitcast<f32>(tb[${AT.set+1}u]))`});`:`if(r.e>H(${TRY2})&&mode1(w,f32(r.e))){return block();}`}return b6;`:`return pack(f0,f1,r.lo,r.hi${fmt==="astc"?",r.t":""});`}}
`;
export const half=f16=>f16?"enable f16;\nalias H=f16;\n":"alias H=f32;\n";
export const SRGB=`fn toLin(c:vec3f)->vec3f{return select(pow((c+.055)*(1./1.055),vec3f(2.4)),c*(1./12.92),c<=vec3f(.04045));}
fn toSrgb(c:vec3f)->vec3f{return clamp(select(1.055*pow(c,vec3f(1./2.4))-.055,c*12.92,c<=vec3f(.0031308)),vec3f(0),vec3f(1));}
`;

// Everything between the file and the blocks is kept in buffers, never in textures: every texture that a shader uses adds 100 (M4) to 400 ms (A13)
// to the time Metal takes to compile it, however little the shader does. Decoders write RGBA8 pixels, one encoder reads them, for all formats and mip
// levels. They are laid out like the blocks, with 64 bytes each: row r of block b is element 4b+r of an array<vec4u>.
/** What the shaders know about a level. Blocks: stride, first, size in blocks, per image, index. Its pixels: stride in blocks, first block, blocks per image, size in pixels, whether they are sRGB, and which row of the image comes first. */
export const LEVEL="struct L{stride:u32,base:u32,bw:u32,bh:u32,image:u32,level:u32,row:u32,at:u32,size:u32,w:u32,h:u32,srgb:u32,y0:u32,last:u32,p1:u32,p2:u32,pad:array<vec4u,12>};";
/** Pixels are RGBA8. Those of JPEGs, and their mips, have 10 bits per colour: the lower two are in the alpha byte, inverted, so that 255 means none and
 *  shaders for opaque images need not know (L.srgb has bit 1 set for the others). Rounding to 8 bits before the compression would cost 0.05 to 0.1 dB. */
/** four(): 4 pixels of a row from t, from x = 4 * bx on; the edge is repeated. at: first block of the image and level. */
export const RGB="fn rgb10(v:u32)->vec3f{return unpack4x8unorm(v).rgb+vec3f((vec3u(~v)>>vec3u(24u,26u,28u))&vec3u(3u))*(1./1020.);}\n";
export const FOUR=RGB+"fn four(at:u32,row:u32,w:u32,h:u32,bx:u32,y0:u32)->vec4u{let e=w-1u;let y=min(y0,h-1u);let r=t[(at+(y>>2u)*row+min(bx,e>>2u))*4u+(y&3u)];let x=bx*4u;if(x+3u<=e){return r;}return select(r,vec4u(r[e&3u]),vec4u(x,x+1u,x+2u,x+3u)>vec4u(e));}\n";
/** mean(): one pixel of the next level from four, weighted by alpha */
// four pixels -> one. flags: 1 sRGB, 2 opaque with 10 bits per channel. Both kinds go the same way: a path for each took twice as long to compile
export const MEAN=SRGB+`fn mean(a:u32,b:u32,c:u32,d:u32,flags:u32)->u32{let srgb=(flags&1u)!=0u;let deep=(flags&2u)!=0u;let p=vec4u(a,b,c,d);var s=vec4f(0);var plain=vec3f(0);
 for(var i=0u;i<4u;i++){let v=p[i];let q=unpack4x8unorm(v);var x=q.rgb;var w=q.a;if(deep){x+=vec3f((vec3u(~v)>>vec3u(24u,26u,28u))&vec3u(3u))*(1./1020.);w=1.;}if(srgb){x=toLin(x);}s+=vec4f(x*w,w);plain+=x;}
 var r=select(plain*.25,s.rgb/max(s.w,1e-5),s.w>0.);if(srgb){r=toSrgb(r);}if(!deep){return pack4x8unorm(vec4f(r,s.w*.25));}
 let i=vec3u(clamp(r,vec3f(0),vec3f(1))*1020.+.5);let h=i>>vec3u(2u);let l=i&vec3u(3u);return (h.x|(h.y<<8u)|(h.z<<16u)|0xff000000u)^((l.x|(l.y<<2u)|(l.z<<4u))<<24u);}
// four of them. One call in a loop: compilers on Windows would copy mean() for each of four calls
fn means(a:vec4u,b:vec4u,c:vec4u,d:vec4u,flags:u32)->vec4u{var p=array<vec4u,4>(a,b,c,d);var r:vec4u;for(var j=0u;j<4u;j++){let v=p[j];r[j]=mean(v.x,v.y,v.z,v.w,flags);}return r;}
`;
/** For decoders that make whole blocks of pixels: block(g, z) puts block g of image z into q. A thread stores two of them and what they are in level 1. */
export const PAIR=block=>`var<private> q:array<vec4u,4>;
${RGB}${MEAN}${block}
@compute @workgroup_size(4,16) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x*8u>=l[0].w||g.y*4u>=l[0].h){return;}let a=(g.z*l[0].size+l[0].at+g.y*l[0].row+g.x*2u)*4u;let y=l[0].y0>>2u;let srgb=l[1].srgb;
 let full=select(0u,0xff000000u,(l[0].srgb&4u)!=0u);
 block(vec2u(g.x*2u,g.y+y),g.z);var p=q;for(var r=0u;r<4u;r++){p[r]|=vec4u(full);}for(var r=0u;r<4u;r++){o[a+r]=p[r];}q=p;if(g.x*8u+4u<l[0].w){block(vec2u(g.x*2u+1u,g.y+y),g.z);for(var r=0u;r<4u;r++){q[r]|=vec4u(full);o[a+4u+r]=q[r];}}
 if(l[1].w>0u){let b=(g.z*l[1].size+l[1].at+(g.y>>1u)*l[1].row+g.x)*4u+(g.y&1u)*2u;for(var r=0u;r<4u;r+=2u){let s=r+1u;
  o[b+(r>>1u)]=means(vec4u(p[r].xy,p[s].xy),vec4u(p[r].zw,p[s].zw),vec4u(q[r].xy,q[s].xy),vec4u(q[r].zw,q[s].zw),srgb);}}}`;
