// ASTC 8x8 block encoder (WGSL), 2 bits per pixel. Written from the Khronos Data Format spec.
// 64 weights rarely fit into a block, so most modes store a coarser grid of them that the decoder interpolates.
// Opaque: 8x8 grid with 2 weights and 192 colour levels, 6x6/3/256, 8x4 and 4x8/5/64, and two planes of 4x4/5/48.
// With alpha: 8x8/2/48, 6x6/3/96, 8x4 and 4x8/4/48, two planes of 4x4/4/48.
import {AT,PUT8} from "./encoder.js";


// The decoder's interpolation from g grid points to 8 pixels along one axis (A, 8 x g), and its least squares inverse (B, g x 8). Taking the
// two axes one after the other leaves out some rounding of the decoder, which is far below a weight step.
const axes=g=>{const A=Array.from({length:8},(_,x)=>{const c=146*x*(g-1)+32>>6,r=Array(8).fill(0);r[c>>4]+=1-(c&15)/16;if(c&15)r[(c>>4)+1]+=(c&15)/16;return r});
 const M=(()=>{const M=Array.from({length:g},(_,i)=>[...Array.from({length:g},(_,j)=>A.reduce((s,r)=>s+r[i]*r[j],0)),...A.map(r=>r[i])]);
 for(let i=0;i<g;i++){const p=M[i][i];M[i]=M[i].map(x=>x/p);for(let k=0;k<g;k++)if(k!==i){const f=M[k][i];M[k]=M[k].map((x,j)=>x-f*M[i][j])}}return M.map(r=>r.slice(g))})();
 const B=Array.from({length:8},(_,i)=>i<g?M[i]:Array(8).fill(0));return{A,B}};
// quadrant (r, c) of an 8x8 matrix, or of its transpose, as a WGSL constant (which goes column by column)
const quad=(m,r,c,t)=>`mat4x4<H>(${[0,1,2,3].flatMap(j=>[0,1,2,3].map(i=>(t?m[c*4+j][r*4+i]:m[r*4+i][c*4+j]).toFixed(6))).join()})`;
const consts=g=>{const {A,B}=axes(g),o=[];for(const [n,m] of [["A",A],["B",B]])for(const r of [0,1])for(const c of [0,1]){o.push(`const ${n}${g}${r}${c}=${quad(m,r,c)};`,`const ${n}t${g}${c}${r}=${quad(m,c,r,true)};`)}return o.join("\n")};
// left: M * X, right: X * M for 8x8 matrices in quadrants; zero quadrants of 4-wide grids are left out. X and the result: names of Q8 variables
const left=(M,X,n,down)=>[0,1].flatMap(r=>[0,1].map(c=>down&&n&&r?"mat4x4<H>()":[0,1].filter(k=>down||!n||!k).map(k=>`${M}${r}${k}*${X}.m${k}${c}`).join("+")));
const right=(X,M,n,down)=>[0,1].flatMap(r=>[0,1].map(c=>down&&n&&c?"mat4x4<H>()":[0,1].filter(k=>down||!n||!k).map(k=>`${X}.m${r}${k}*${M}${k}${c}`).join("+")));
const grid=(gx,gy)=>`fn grid${gx}${gy}(t:Q8,L:H)->Fit8{var g=t;${gx<8?`g=Q8(${left("B"+gx,"g",gx===4,true)});`:""}${gy<8?`g=Q8(${right("g","Bt"+gy,gy===4,true)});`:""}g=snap(g,L);var w=g;${gx<8?`w=Q8(${left("A"+gx,"w",gx===4)});`:""}${gy<8?`w=Q8(${right("w","At"+gy,gy===4)});`:""}return Fit8(g,w);}`;

// needs H, tb, and P (rows of 4 pixels, RGBA, scaled by 16/255; row r of quadrant q at 4q+r, quadrants 0 1 above 2 3) and opaque set by the caller
export const ASTC8=`
var<private> P:array<mat4x4<H>,16>;var<private> opaque:bool;
var<private> bw:array<u32,5>;
fn put(v:u32,p:u32){let s=p&31u;bw[p>>5u]|=v<<s;if(s>0u){bw[(p>>5u)+1u]|=v>>(32u-s);}}
${PUT8}
// 8x8 values in quadrants, first index x, second y: m10 is right of m00
struct Q8{m00:mat4x4<H>,m01:mat4x4<H>,m10:mat4x4<H>,m11:mat4x4<H>};
// g: weights as stored (0..1), w: what the decoder makes of them for every pixel
struct Fit8{g:Q8,w:Q8};
${consts(6)}
${consts(4)}
// to the nearest of L+1 weights, as the decoder expands them
fn s1(v:vec4<H>,L:H)->vec4<H>{return floor(round(clamp(v,vec4<H>(0),vec4<H>(1))*L)*(H(64)/L)+H(.5))*H(1./64.);}
fn s4(m:mat4x4<H>,L:H)->mat4x4<H>{return mat4x4<H>(s1(m[0],L),s1(m[1],L),s1(m[2],L),s1(m[3],L));}
fn snap(q:Q8,L:H)->Q8{return Q8(s4(q.m00,L),s4(q.m01,L),s4(q.m10,L),s4(q.m11,L));}
fn grid88(t:Q8,L:H)->Fit8{let g=snap(t,L);return Fit8(g,g);}
${grid(6,6)}
${grid(8,4)}
${grid(4,8)}
${grid(4,4)}
fn fitTo(m:u32,t:Q8)->Fit8{switch m{case 0u,4u:{return grid88(t,H(1));}case 1u,5u:{return grid66(t,H(2));}case 2u:{return grid84(t,H(4));}case 3u:{return grid48(t,H(4));}case 6u:{return grid84(t,H(3));}default:{return grid48(t,H(3));}}}
// position of every pixel along d, times s, minus o
fn along(d:vec4<H>,o:H,s:H)->Q8{let D=d*s;let O=vec4<H>(o);
 return Q8(mat4x4<H>(D*P[0]-O,D*P[1]-O,D*P[2]-O,D*P[3]-O),mat4x4<H>(D*P[8]-O,D*P[9]-O,D*P[10]-O,D*P[11]-O),mat4x4<H>(D*P[4]-O,D*P[5]-O,D*P[6]-O,D*P[7]-O),mat4x4<H>(D*P[12]-O,D*P[13]-O,D*P[14]-O,D*P[15]-O));}
fn sums(w:mat4x4<H>,t:mat4x4<H>)->vec3<H>{let o=vec4<H>(1);return vec3<H>(dot(w[0]+w[1]+w[2]+w[3],o),dot(w[0],w[0])+dot(w[1],w[1])+dot(w[2],w[2])+dot(w[3],w[3]),dot(w[0],t[0])+dot(w[1],t[1])+dot(w[2],t[2])+dot(w[3],t[3]));}
// sum, sum of squares, sum of products with t
fn stats(w:Q8,t:Q8)->vec3f{return vec3f(sums(w.m00,t.m00)+sums(w.m01,t.m01)+sums(w.m10,t.m10)+sums(w.m11,t.m11));}
// colour levels. 0: 256, 1: 192, 2: 64, 3: 48, 4: 96
fn level(e:vec4f,k:u32)->vec4f{let c=clamp(e,vec4f(0),vec4f(255));if(k==0u){return round(c);}if(k==2u){let v=round(c*(63./255.));return v*4.+floor(v*(1./16.));}
 let i=vec4u(round(c))+select(select(${AT.q96}u,${AT.q48}u,k==3u),0u,k==1u);return vec4f(vec4u(tb[i.x],tb[i.y],tb[i.z],tb[i.w])>>vec4u(8u));}
struct Two{a:vec4f,b:vec4f};
// rounds both endpoints of every channel together. k: sums of the squares and products of the weights
fn both(o0:vec4f,o1:vec4f,k:vec3f,lv:u32)->Two{let g=array<f32,5>(.8,1.4,3.,4.2,2.1)[lv];let p0=level(o0,lv);let p1=level(o1,lv);let q0=level(o0+select(vec4f(-g),vec4f(g),o0>p0),lv);let q1=level(o1+select(vec4f(-g),vec4f(g),o1>p1),lv);
 var r=Two(p0,p1);var e=vec4f(1e30);for(var i=0u;i<4u;i++){let a=select(p0,q0,(i&1u)!=0u);let b=select(p1,q1,i>1u);let x=a-o0;let y=b-o1;let f=k.x*x*x+2.*k.y*x*y+k.z*y*y;let c=f<e;e=select(e,f,c);r.a=select(r.a,a,c);r.b=select(r.b,b,c);}return r;}
// least squares endpoints for weights w, and the error they leave per channel: from the sums, without another look at the pixels. m2: sum of squares per channel
struct Sol{a:vec4f,b:vec4f,e:vec4f};
fn part(w:mat4x4<H>,q:u32)->vec4<H>{return P[q]*w[0]+P[q+1u]*w[1]+P[q+2u]*w[2]+P[q+3u]*w[3];}
// what is left of t after the straight line o + d*w. Not from the sums: with f16 their difference is mostly rounding
fn off(w:mat4x4<H>,t:mat4x4<H>,o:vec4<H>,d:H)->H{let a=o+d*w[0]-t[0];let b=o+d*w[1]-t[1];let c=o+d*w[2]-t[2];let e=o+d*w[3]-t[3];return dot(a,a)+dot(b,b)+dot(c,c)+dot(e,e);}
fn solve(w:Q8,mean:vec4f,m2:vec4f,lv:u32)->Sol{let z=stats(w,w);let k=vec3f(64.-2.*z.x+z.y,z.x-z.y,z.y);
 // the pixels are centred, so the sum weighted with 1-w is minus the one weighted with w
 let y=vec4f(part(w.m00,0u)+part(w.m10,4u)+part(w.m01,8u)+part(w.m11,12u));let x=-y;
 let S=255./16.;let d=k.x*k.z-k.y*k.y;var a=mean;var b=mean;var kk=k;if(d>.01){a+=(k.z*x-k.y*y)/d;b+=(k.x*y-k.y*x)/d;}else{kk=vec3f(1.,1.,1.);}
 let r=both(a*S,b*S,kk,lv);let p=r.a*(16./255.)-mean;let q=r.b*(16./255.)-mean;return Sol(r.a,r.b,max(m2-2.*(p*x+q*y)+p*p*k.x+2.*p*q*k.y+q*q*k.z,vec4f(0)));}
fn axis(M:mat4x4f)->vec4f{var ax=M[0];var md=M[0].x;if(M[1].y>md){md=M[1].y;ax=M[1];}if(M[2].z>md){md=M[2].z;ax=M[2];}if(M[3].w>md){ax=M[3];}
 for(var k=0;k<4;k++){let a=abs(ax);ax=M*(ax/max(max(max(a.x,a.y),max(a.z,a.w)),1e-3));}let l=dot(ax,ax);return select(vec4f(.577,.577,.577,0.),ax*inverseSqrt(max(l,1e-20)),l>1e-6);}
fn extent(ax:vec4<H>)->vec2<H>{var lo=vec4<H>(100);var hi=vec4<H>(-100);for(var j=0u;j<16u;j++){let t=ax*P[j];lo=min(lo,t);hi=max(hi,t);}return vec2<H>(min(min(lo.x,lo.y),min(lo.z,lo.w)),max(max(hi.x,hi.y),max(hi.z,hi.w)));}
// the weights are read from the end of the block backwards
var<private> ws:array<u32,4>;
fn putw(v:u32,p:u32){let s=p&31u;ws[p>>5u]|=v<<s;if(s>0u){ws[(p>>5u)+1u]|=v>>(32u-s);}}
fn quints(a:u32,b:u32,c:u32)->u32{return tb[${AT.quint}u+a+5u*b+25u*c];}
fn finish()->vec4u{return vec4u(bw[0],bw[1]|reverseBits(ws[2]),bw[2]|reverseBits(ws[1]),bw[3]|reverseBits(ws[0]));}
// n weights in q with L+1 levels
fn stream(q:ptr<function,array<u32,64>>,n:u32,L:u32){ws=array<u32,4>();
 if(L==1u){for(var k=0u;k<n;k++){ws[k>>5u]|=(*q)[k]<<(k&31u);}}
 else if(L==3u){for(var k=0u;k<n;k++){ws[k>>4u]|=(*q)[k]<<((k&15u)*2u);}}
 else if(L==2u){for(var j=0u;j*5u<n;j++){var v=array<u32,5>();for(var i=0u;i<5u;i++){if(j*5u+i<n){v[i]=(*q)[j*5u+i];}}putw(tb[256u+v[0]+3u*v[1]+9u*v[2]+27u*v[3]+81u*v[4]],8u*j);}}
 else{for(var j=0u;j*3u<n;j++){var v=vec3u(0u);for(var i=0u;i<3u;i++){if(j*3u+i<n){v[i]=(*q)[j*3u+i];}}putw(quints(v.x,v.y,v.z),7u*j);}}}
// the colours, from bit 17 on
fn colours(a:vec4u,b:vec4u,lv:u32){
 if(!opaque){put8(codes(a,b,select(${AT.q96}u,${AT.q48}u,lv==3u)),select(5u,4u,lv==3u));return;}
 if(lv==0u){for(var c=0u;c<3u;c++){put(a[c]|(b[c]<<8u),17u+16u*c);}return;}
 if(lv==2u){for(var c=0u;c<3u;c++){put((a[c]>>2u)|((b[c]>>2u)<<6u),17u+12u*c);}return;}
 let n=select(6u,4u,lv==3u);let v=codes(a,b,select(0u,${AT.q48}u,lv==3u));let m=(1u<<n)-1u;let t=tb[256u+(v[0]>>n)+3u*(v[1]>>n)+9u*(v[2]>>n)+27u*(v[3]>>n)+81u*(v[4]>>n)];
 put((v[0]&m)|((t&3u)<<n)|((v[1]&m)<<(n+2u))|(((t>>2u)&3u)<<(2u*n+2u))|((v[2]&m)<<(2u*n+4u))|(((t>>4u)&1u)<<(3u*n+4u)),17u);
 put((v[3]&m)|(((t>>5u)&3u)<<n)|((v[4]&m)<<(n+2u))|((t>>7u)<<(2u*n+2u)),22u+3u*n);put((v[5]&m)|((tb[256u+(v[5]>>n)]&3u)<<n),25u+5u*n);}
fn more(a:vec4f,b:vec4f)->bool{return a.x+a.y+a.z>b.x+b.y+b.z;}
// indices 0..L of a grid that is x wide, row by row, every by-th place from at on
fn indices(g:Q8,x:u32,y:u32,L:f32,q:ptr<function,array<u32,64>>,by:u32,at:u32,flip:bool){var m=array<mat4x4<H>,4>(g.m00,g.m10,g.m01,g.m11);
 for(var k=0u;k<x*y;k++){let c=k%x;let r=k/x;let v=u32(round(f32(m[(c>>2u)+2u*(r>>2u)][r&3u][c&3u])*L));(*q)[k*by+at]=select(v,u32(L)-v,flip);}}
var<private> mean:vec4f;var<private> M:mat4x4f;var<private> m2:vec4f;
// centres the pixels
fn prepare(){
 var s=vec4f(0);for(var j=0u;j<16u;j++){s+=vec4f(P[j]*vec4<H>(.25));}let mh=vec4<H>(s*(1./16.));mean=vec4f(mh);let c0=mat4x4<H>(mh,mh,mh,mh);var C=mat4x4<H>();for(var j=0u;j<16u;j++){let d=P[j]-c0;P[j]=d;C+=d*transpose(d);}
 M=mat4x4f(vec4f(C[0]),vec4f(C[1]),vec4f(C[2]),vec4f(C[3]));m2=vec4f(M[0].x,M[1].y,M[2].z,M[3].w);}
// error of the last block, for the caller, who may put it on the list for plane8()
var<private> left:f32;
fn encode8()->vec4u{prepare();let one4=vec4f(1);
 let ax=vec4<H>(axis(M));let ext=extent(ax);let len=max(ext.y-ext.x,H(.01));let T=along(ax,ext.x/len,H(1)/len);let tz=stats(T,T);let l2=f32(len)*f32(len);
 // grid, weights - 1, levels, block mode; penalty: what the coarser colours cost
 let modes=array<vec4u,8>(vec4u(0x808u,1u,1u,0x544u),vec4u(0x606u,2u,0u,0x114u),vec4u(0x408u,4u,2u,0x56u),vec4u(0x804u,4u,2u,0x5au),vec4u(0x808u,1u,3u,0x544u),vec4u(0x606u,2u,4u,0x114u),vec4u(0x408u,3u,3u,0x46u),vec4u(0x804u,3u,3u,0x4au));
 let first=select(4u,0u,opaque);let end=select(8u,4u,opaque);var mi=first;var F:Fit8;var be=1e30;
 for(var k=first;k<end;k++){let f=fitTo(k,T);let z=stats(f.w,T);
  let v=z.y-z.x*z.x*(1./64.);let st=z.z-z.x*tz.x*(1./64.);let d=select(0.,st/v,v>1e-2);let o=vec4<H>(H((tz.x-d*z.x)*(1./64.)));let dh=H(d);
  let e=f32(off(f.w.m00,T.m00,o,dh)+off(f.w.m01,T.m01,o,dh)+off(f.w.m10,T.m10,o,dh)+off(f.w.m11,T.m11,o,dh))*l2+array<f32,8>(.07,.04,.6,.6,1.,.2,1.,1.)[k];if(e<be){be=e;mi=k;F=f;}}
 let m=modes[mi];var R=solve(F.w,mean,m2,m.z);var best=dot(R.e,one4);
 // once more with the weights that suit these colours
 {let a=R.a*(16./255.)-mean;let d=(R.b-R.a)*(16./255.);let i=1./max(dot(d,d),.004);let f=fitTo(mi,along(vec4<H>(d*i),H(dot(a,d)*i),H(1)));let r=solve(f.w,mean,m2,m.z);let e=dot(r.e,one4);if(e<best){best=e;R=r;F=f;}}
 left=best;var q:array<u32,64>;
 var A=R.a;var B=R.b;let sw=more(A,B);if(sw){A=R.b;B=R.a;}indices(F.g,m.x&15u,m.x>>8u,f32(m.y),&q,1u,0u,sw);
 bw=array<u32,5>(m.w|select(0x18000u,0x10000u,opaque),0u,0u,0u,0u);colours(vec4u(A),vec4u(B),m.z);stream(&q,(m.x&15u)*(m.x>>8u),m.y);return finish();}
// Second pass for blocks with a visible error: a plane of its own for the channel that a line through the others misses most. True if better than best, then it is in bw
fn plane8(best:f32)->bool{prepare();let one4=vec4f(1);var q:array<u32,64>;
let row=vec4f(dot(M[0],M[0]),dot(M[1],M[1]),dot(M[2],M[2]),dot(M[3],M[3]));var z=dot(m2,one4)-m2-sqrt(max(dot(row,one4)-2.*row+m2*m2,vec4f(0)));if(opaque){z.w=1e30;}
  var c=0u;for(var k=1u;k<4u;k++){if(z[k]<z[c]){c=k;}}
  if(z[c]<best){var one=vec4f(0);one[c]=1.;let r=1.-one;let L=select(3.,4.,opaque);let x1=vec4<H>(axis(mat4x4f(M[0]*r*r.x,M[1]*r*r.y,M[2]*r*r.z,M[3]*r*r.w))*r);let x2=vec4<H>(one);
   let h1=extent(x1);let h2=extent(x2);let n1=max(h1.y-h1.x,H(.01));let n2=max(h2.y-h2.x,H(.01));
   let f1=grid44(along(x1,h1.x/n1,H(1)/n1),H(L));let f2=grid44(along(x2,h2.x/n2,H(1)/n2),H(L));let r1=solve(f1.w,mean,m2,3u);let r2=solve(f2.w,mean,m2,3u);
   if(dot(r1.e,r)+dot(r2.e,one)<best){let pick=one>vec4f(.5);var a=select(r1.a,r2.a,pick);var b=select(r1.b,r2.b,pick);let sw=more(a,b);if(sw){let t=a;a=b;b=t;}
    indices(f1.g,4u,4u,L,&q,2u,0u,sw);indices(f2.g,4u,4u,L,&q,2u,1u,sw);
    // the number of the channel sits right below the weights
    bw=array<u32,5>(select(0x18442u,0x10452u,opaque),0u,0u,0u,0u);colours(vec4u(a),vec4u(b),3u);stream(&q,32u,u32(L));put(c,select(62u,51u,opaque));bw=array<u32,5>(bw[0],bw[1]|reverseBits(ws[2]),bw[2]|reverseBits(ws[1]),bw[3]|reverseBits(ws[0]),0u);return true;}}return false;}
`;
