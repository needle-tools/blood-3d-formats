// JPEG bytes -> pixels on the GPU. Baseline files are Huffman-decoded on the GPU; for the others a
// worker supplies the coefficients. Images of one size and layout are decoded together. Written from ITU T.81.
import {LEVEL,MEAN,RGB} from "./encoder.js";
const ZZ=[0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
let WX,WB;
/** false where a content security policy forbids WebAssembly */
export const wasmAllowed=()=>{try{WX??=new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob("AGFzbQEAAAABDAJgAAF/YAN/f38BfwMDAgABBAUBcAEBAQUDAQABBxsDBm1lbW9yeQIABGJhc2UAAAd1bnN0dWZmAAEKmQICDgBBgKCAgABBD2pBcHELhwIDAX8BewJ/IAAgAWohAwJAAkACQCABQRBODQAgAiEBDAELIAIhAQNAIAEgAP0AAAAiBP0LAAACQAJAIAT9DP/////////////////////9I/1kIgUNACABQRBqIQEgAEEQaiEADAELIAEgBWgiBWohASAAIAVqIgVBAWoiACADTw0DIAAtAAANAyABQQFqIQEgBUECaiEACyADIABrQQ9KDQALCyAAIANPDQADQCAAQQFqIQUCQAJAIAAtAAAiBkH/AUcNACAFIANPDQMgBS0AAA0DIAFB/wE6AAAgAEECaiEADAELIAEgBjoAACAFIQALIAFBAWohASAAIANJDQALCyABIAJrCwAmBG5hbWUADQx1bnN0dWZmLndhc20BEAIABGJhc2UBB3Vuc3R1ZmYALwlwcm9kdWNlcnMBDHByb2Nlc3NlZC1ieQEOSG9tZWJyZXcgY2xhbmcGMjMuMS4wAJ0BD3RhcmdldF9mZWF0dXJlcwkrC2J1bGstbWVtb3J5Kw9idWxrLW1lbW9yeS1vcHQrFmNhbGwtaW5kaXJlY3Qtb3ZlcmxvbmcrCm11bHRpdmFsdWUrD211dGFibGUtZ2xvYmFscysTbm9udHJhcHBpbmctZnB0b2ludCsPcmVmZXJlbmNlLXR5cGVzKwhzaWduLWV4dCsHc2ltZDEyOA=="),c=>c.charCodeAt(0)))).exports;WB=WX.base();return true}catch{return false}};
function wasmUnstuff(d,scan,n){if(!WX&&!wasmAllowed())throw Error("WebAssembly is not allowed here");const dst=(WB+n+64+15)&~15,need=dst+n+80;const have=WX.memory.buffer.byteLength;if(have<need)WX.memory.grow(Math.ceil((need-have)/65536));const m=new Uint8Array(WX.memory.buffer);m.set(d.subarray(scan),WB);const len=WX.unstuff(WB,n,dst);m.fill(0,dst+len,dst+len+16);return{len,data:m.subarray(dst,dst+((len+11)&~3))}}
const lutCache=new Map(),ZL=new Uint32Array([...ZZ,...Array(16).fill(63)]);
// Bytes reserved for coefficients per byte of JPEG. Files average 5 to 8; the worst case is 16. An image that does not fit is decoded by a worker.
export const EN=9;
/** Reads the headers. `why`: set if the GPU cannot do the Huffman decoding. Throws for what neither decoder takes. */
export function parseJpeg(d){let i=2;const q=[],huff={};let W,H,comps=[],scan,adobe=1,why;
 if(d[0]!==0xFF||d[1]!==0xD8)throw Error("not a JPEG");
 for(;;){if(!(i+4<=d.length)||d[i]!==0xFF)throw Error("malformed JPEG");const m=d[i+1];if(m===0xFF){i++;continue}const L=d[i+2]<<8|d[i+3];let p=i+4;const e=i+2+L;
  if(L<2||e>d.length)throw Error("malformed JPEG");
  if(m===0xEE&&L>=14&&d[p]===65&&d[p+1]===100)adobe=d[p+11];
  if(m===0xDB)while(p<e){const h=d[p++];const t=new Float32Array(64);for(let k=0;k<64;k++){t[ZZ[k]]=h>>4?(d[p]<<8|d[p+1]):d[p];p+=h>>4?2:1}q[h&15]=t}
  else if(m===0xC0||m===0xC1||m===0xC2){if(m===0xC2)why="progressive";if(d[p]!==8)throw Error("unsupported JPEG layout");H=d[p+1]<<8|d[p+2];W=d[p+3]<<8|d[p+4];for(let c=0;c<d[p+5];c++)comps.push({id:d[p+6+c*3],hv:d[p+7+c*3],q:d[p+8+c*3]})}
  else if(m===0xC4)while(p<e){const h=d[p++];const cnt=d.subarray(p,p+16);p+=16;let n=0;for(const c of cnt)n+=c;huff[h]={cnt,sym:d.subarray(p,p+n)};p+=n}
  else if(m===0xDD&&(d[p]|d[p+1]))why??="restart markers";
  else if(m===0xDA){if(d[p]!==comps.length)why??="separate scans";comps.forEach((c,k)=>{c.t=d[p+2+k*2]});scan=e;break}
  else if(m>0xC2&&m<0xD0&&m!==0xC8&&m!==0xCC)throw Error("unsupported JPEG layout");
  i=e}
 const grey=comps.length===1,hv=grey?0x11:comps[0]?.hv;
 if(!W||!H||!(grey||comps.length===3)||![0x11,0x21,0x12,0x22].includes(hv)||(!grey&&(comps[1].hv!==0x11||comps[2].hv!==0x11||!adobe))||comps.some(c=>!q[c.q]))throw Error("unsupported JPEG layout");
 if(!why){for(const c of comps)if(!huff[c.t>>4]||!huff[0x10|c.t&15])throw Error("malformed JPEG");for(const h of [0x00,0x10,0x01,0x11])huff[h]??=huff[h&0x10];if(comps.some(c=>(c.t&0xee)!==0))why="table ids"}
 const hx=hv>>4,vy=hv&15,mw=Math.ceil(W/(8*hx)),mh=Math.ceil(H/(8*vy)),NB=grey?1:hx*vy+2;
 // every block takes at least a bit
 if(mw*mh*NB>(d.length-scan)*8)throw Error("JPEG without enough data");
 return{d,W,H,hx,vy,grey,mw,mh,NB,blocks:mw*mh*NB,q:[0,1,2].map(i=>q[(comps[i]??comps[0]).q]),tid:[0,1,2].map(i=>(comps[i]??comps[0]).t&1),huff,scan,size:d.length-scan,why}}
// compact table: 10-bit head + full 16-bit tail, for DC0 AC0 DC1 AC1
function table(huff){let key="";for(const h of [0x00,0x10,0x01,0x11])key+=huff[h].cnt.join()+";"+huff[h].sym.join()+"|";let L=lutCache.get(key);if(L)return L;const lut=[],meta=[];
 for(const h of [0x00,0x10,0x01,0x11]){const {cnt,sym}=huff[h];const base=lut.length,head=new Uint32Array(1024);const tail=[];let code=0,k=0,tb=65536;
  for(let l=1;l<=16;l++){for(let n=0;n<cnt[l-1];n++){const v=l<<8|sym[k++],a=code<<(16-l);if(l<=10)head.fill(v,a>>6,(a+(1<<(16-l)))>>6);else{if(tb===65536)tb=a;for(let z=0;z<1<<(16-l);z++)tail.push(v)}code++}code<<=1}
  // a missing code still has to advance
  for(let z=0;z<1024;z++)if(!head[z])head[z]=1<<8;
  if(tb===65536)tb=65535;while(tb+tail.length<65536)tail.push(1<<8);lut.push(...head,...tail);meta.push(base,tb)}
 L={lut:new Uint32Array(lut),meta};if(lutCache.size>64)lutCache.clear();lutCache.set(key,L);return L}

const SEG=256,NS=4,K=SEG*NS,ROUNDS=80; // a round with an empty list costs about 0.015 ms
// Repair rounds an image gets. Dense files take longer to fall back into step; the few that are still not done go again with RETRY.
export const RETRY=1000;const rounds=j=>j.rounds??=j.size>j.blocks*8?2*ROUNDS:ROUNDS;
// im: 16 words per image, then 192 quantisation factors (f32) per image. The words for the Huffman stages: end bit, first chunk, first image of its part, most
// coefficients of the part, table offsets 4x2, table ids 3, -, and behind the factors the image of every chunk. For the stages after them: -, -, where its
// coefficients begin, where its tokens begin
const PS=`struct P{nsub:u32,mw:u32,mh:u32,n:u32,groups:u32,cap:u32};
@group(0) @binding(0) var<uniform> P_:P;`;
const common=(NB,NY)=>PS+`
@group(0) @binding(1) var<storage,read> src:array<u32>;
@group(0) @binding(2) var<storage,read> lut:array<u32>;
@group(0) @binding(8) var<storage,read> im:array<u32>;
var<private> I:u32;
const SEG=${SEG}u;const NS=${NS}u;const K=${K}u;
var<private> M:array<vec2u,4>;var<private> TD:array<u32,6>;
fn addn(a:vec4i,b:vec4i)->vec4i{let l=(a.y+b.y)&0xffff;let h=((a.y>>16u)+(b.y>>16u))<<16u;return vec4i(a.x+b.x,h|l,a.zw+b.zw);}
fn setup(i:u32){I=im[P_.n*208u+i]*16u;M=array<vec2u,4>(vec2u(im[I+4u],im[I+5u]),vec2u(im[I+6u],im[I+7u]),vec2u(im[I+8u],im[I+9u]),vec2u(im[I+10u],im[I+11u]));let t=vec3u(im[I+12u],im[I+13u],im[I+14u])*2u;TD=array<u32,6>(${[0,1,2,3,4,5].map(b=>b<NY?"t.x":b===NY?"t.y":"t.z").join()});}
fn be(v:u32)->u32{let r=(v<<16u)|(v>>16u);return ((r&0xff00ffu)<<8u)|((r>>8u)&0xff00ffu);}
var<private> ci:u32;var<private> c0:u32;var<private> c1:u32;
fn seek(p:u32){ci=p>>5u;c0=be(src[ci]);c1=be(src[ci+1u]);}
fn peek(p:u32)->u32{let i=p>>5u;if(i!=ci){if(i==ci+1u){c0=c1;}else{c0=be(src[i]);}c1=be(src[i+1u]);ci=i;}let s=p&31u;return select((c0<<s)|(c1>>((32u-s)&31u)),c0,s==0u);}
fn sym(t:u32,w:u32)->u32{let m=M[t];let h=w>>16u;return lut[m.x+select(h>>6u,1024u+h-m.y,h>=m.y)];}
fn ext(w:u32,l:u32,s:u32)->i32{if(s==0u){return 0;}let v=i32((w<<l)>>(32u-s));return select(v,v-(1<<s)+1,v<(1<<(s-1u)));}
`;
const SYNC=(NB,NY)=>common(NB,NY)+`
@group(0) @binding(3) var<storage,read_write> st:array<u32>;
@group(0) @binding(4) var<storage,read_write> used:array<u32>;
@group(0) @binding(5) var<storage,read_write> cn:array<vec4i>;
// returns whether the state handed to the next chunk changed
fn run(i:u32,s0:u32,early:bool)->bool{
 setup(i);used[i]=s0;var p=i*K+(s0&31u);var b=(s0>>5u)&15u;var z=s0>>9u;seek(p);
 for(var g=0u;g<NS;g++){let lim=i*K+(g+1u)*SEG;let end=min(lim,im[I]);var n=vec4i(0);
  while(p<end){let w=peek(p);let e=sym(TD[b]+u32(z>0u),w);let l=e>>8u;let s=e&255u;
   if(z==0u){let v=ext(w,l,s);if(b<${NY}u){n.x+=v;}else if(b==${NY}u){n=addn(n,vec4i(0,v&0xffff,0,0));}else{n.y+=v<<16u;}n.z+=1;p+=l+s;z=1u;}
   else{p+=l+(s&15u);z+=(s>>4u)+1u;if((s&15u)>0u&&z<=64u){n.z+=1;}if(s==0u||z>=64u){z=0u;b=select(b+1u,0u,b==${NB-1}u);n.w+=1;}}}
  let x=((max(p,lim)-lim)&31u)|(b<<5u)|(z<<9u);let j=i*NS+g;cn[j]=n;if(early&&st[j]==x){return false;}st[j]=x;}return true;}
@compute @workgroup_size(64) fn first(@builtin(global_invocation_id) g:vec3u){if(g.x<P_.nsub){_=run(g.x,0u,false);}}
// wl: which of the two lists is being read, their lengths, -, then the lists. A chunk whose end state changed puts its successor on the other list.
@group(0) @binding(6) var<storage,read_write> wl:array<atomic<u32>>;
fn redo(i:u32,to:u32){let s=st[i*NS-1u];if(s!=used[i]&&run(i,s,true)){let k=i+1u;if(k<P_.nsub&&k!=im[im[P_.n*208u+k]*16u+1u]){let q=atomicAdd(&wl[1u+to],1u);atomicStore(&wl[4u+to*P_.nsub+q],k);}}}
@compute @workgroup_size(64) fn again(@builtin(global_invocation_id) g:vec3u){let i=g.x;if(i>=P_.nsub||i==im[im[P_.n*208u+i]*16u+1u]){return;}redo(i,0u);}
@compute @workgroup_size(64) fn listed(@builtin(global_invocation_id) g:vec3u){let a=atomicLoad(&wl[0]);if(g.x>=atomicLoad(&wl[1u+a])){return;}redo(atomicLoad(&wl[4u+a*P_.nsub+g.x]),1u-a);}
`;
// between rounds: swap the lists and size the next dispatch
const STEP=`
@group(0) @binding(0) var<storage,read_write> wl:array<u32>;
@group(0) @binding(1) var<storage,read_write> args:array<u32>;
@compute @workgroup_size(1) fn main(){let a=1u-wl[0];wl[0]=a;wl[2u-a]=0u;args[0]=(wl[1u+a]+63u)/64u;args[1]=1u;args[2]=1u;}`;
// tot: running totals per 256 chunks, the grand total, then the totals at the start of every image. bad: 4 words, then unsynchronised chunks and decoded blocks per image
const SCAN=NB=>PS+`
fn addn(a:vec4i,b:vec4i)->vec4i{let l=(a.y+b.y)&0xffff;let h=((a.y>>16u)+(b.y>>16u))<<16u;return vec4i(a.x+b.x,h|l,a.zw+b.zw);}
@group(0) @binding(1) var<storage,read_write> cn:array<vec4i>;
@group(0) @binding(2) var<storage,read_write> tot:array<vec4i>;
@group(0) @binding(3) var<storage,read_write> st:array<u32>;
@group(0) @binding(4) var<storage,read_write> used:array<u32>;
@group(0) @binding(5) var<storage,read_write> bad:array<atomic<u32>>;
@group(0) @binding(6) var<storage,read> im:array<u32>;
@compute @workgroup_size(1) fn a(@builtin(global_invocation_id) g:vec3u){var s=vec4i(0);for(var k=0u;k<256u;k++){let i=g.x*256u+k;if(i>=P_.nsub){break;}let q=im[P_.n*208u+i];if(i!=im[q*16u+1u]&&st[i*4u-1u]!=used[i]){atomicAdd(&bad[4u+q],1u);}let j=i*4u;let v=addn(addn(cn[j],cn[j+1u]),addn(cn[j+2u],cn[j+3u]));cn[j]=s;s=addn(s,v);}tot[g.x]=s;}
@compute @workgroup_size(1) fn b(){var s=vec4i(0);for(var k=0u;k<P_.groups;k++){let v=tot[k];tot[k]=s;s=addn(s,v);}tot[P_.groups]=s;}
fn at(k:u32)->vec4i{if(k>=P_.n){return tot[P_.groups];}let c=im[k*16u+1u];return addn(cn[c*4u],tot[c>>8u]);}
@compute @workgroup_size(16) fn c(@builtin(global_invocation_id) g:vec3u){let k=g.x;if(k>=P_.n){return;}let lo=at(k);let hi=at(k+1u);tot[P_.groups+1u+k]=lo;atomicStore(&bad[4u+P_.n+k],u32(hi.w-lo.w));if(u32(hi.z-at(im[k*16u+2u]).z)>im[k*16u+3u]){atomicAdd(&bad[4u+k],1u);}}
`;
const WRITE=(NB,NY)=>common(NB,NY)+`
@group(0) @binding(3) var<storage,read> used:array<u32>;
@group(0) @binding(4) var<storage,read> cn:array<vec4i>;
@group(0) @binding(5) var<storage,read> tot:array<vec4i>;
@group(0) @binding(6) var<storage,read_write> en:array<u32>;
@group(0) @binding(7) var<storage,read_write> bs:array<u32>;
@group(0) @binding(9) var<uniform> part:vec4u; // its chunks, from and to
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g:vec3u){let i=part.x+g.x;if(i>=part.y){return;}setup(i);let k0=I/16u;let k1=im[I+2u];let cap=im[I+3u];
 let zo=0u;let s0=used[i];var p=i*K+(s0&31u);var b=(s0>>5u)&15u;var z=s0>>9u;let end=min((i+1u)*K,im[I]);seek(p);
 let n=addn(cn[i*NS],tot[i>>8u]);let n0=tot[P_.groups+1u+k0];let B=P_.mw*P_.mh*${NB}u;var dc=vec3i(n.x-n0.x,(n.y&0xffff)-(n0.y&0xffff),(n.y>>16u)-(n0.y>>16u));var q=u32(n.z-tot[P_.groups+1u+k1].z);let b0=(k0-k1)*(B+1u);var bl=u32(n.w-n0.w)+b0;let maxb=b0+B;
 while(p<end&&bl<maxb){let w=peek(p);let e=sym(TD[b]+u32(z>0u),w);let l=e>>8u;let s=e&255u;
  if(z==0u){let v=ext(w,l,s);var a=0;if(b<${NY}u){dc.x+=v;a=dc.x;}else if(b==${NY}u){dc.y+=v;a=dc.y;}else{dc.z+=v;a=dc.z;}bs[bl]=q;en[min(q,cap)]=(b<<6u)|(u32(a)<<16u);q+=1u;p+=l+s;z=1u;}
  else{let k=s&15u;z+=s>>4u;if(k>0u&&z<64u){en[min(q,cap)]=lut[zo+z]|(b<<6u)|(u32(ext(w,l,k))<<16u);q+=1u;}z+=1u;p+=l+k;if(s==0u||z>=64u){z=0u;b=select(b+1u,0u,b==${NB-1}u);bl+=1u;
   // the padding bits behind the last block were counted as symbols, but nothing is written for them
   if(bl==maxb){bs[maxb]=q;}}}}}
`;
// What workers send: about a byte per coefficient, see token() in decoders/jpeg.blood -> en and bs as WRITE makes them. One thread per block. Every byte but
// the first of a block becomes an entry, so that its place is known; the ones left over repeat the entry before them.
const EXPAND=`struct P{nsub:u32,mw:u32,mh:u32,n:u32,groups:u32,cap:u32,blocks:u32,per:u32};
@group(0) @binding(0) var<uniform> P_:P;
@group(0) @binding(1) var<storage,read> t:array<u32>;
@group(0) @binding(2) var<storage,read> im:array<u32>;
@group(0) @binding(3) var<storage,read_write> en:array<u32>;
@group(0) @binding(4) var<storage,read_write> bs:array<u32>;
fn sum(v:u32)->u32{let s=(v&0xff00ffu)+((v>>8u)&0xff00ffu);return (s&0xffffu)+(s>>16u);}
var<private> w:u32;
fn byte(p:u32,o:u32)->u32{if((p&3u)==0u){w=t[o+(p>>2u)];}return (w>>((p&3u)*8u))&255u;}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g:vec3u,@builtin(local_invocation_id) l:vec3u){let b=g.x*64u+l.x;let B=P_.blocks;if(b>=B){return;}
 let i=g.y*16u;let o=im[i+3u];let c=o+P_.groups+g.x*16u;var p=t[o+g.x];for(var k=0u;k<(l.x>>2u);k++){p+=sum(t[c+k]);}
 let v=t[c+(l.x>>2u)];let s=(l.x&3u)*8u;p+=sum(v&((1u<<s)-1u));let end=p+((v>>s)&255u);let T=o+P_.groups+((B+3u)>>2u);
 let at=g.y*(B+1u)+b;bs[at]=p-b;if(b+1u==B){bs[at+1u]=end-B;}
 var q=im[i+2u]+p-b;let slot=(b%P_.per)<<6u;let Z=P_.n*208u;w=t[T+(p>>2u)];var e=slot|(byte(p,T)<<16u);e|=byte(p+1u,T)<<24u;en[q]=e;p+=2u;var z=0u;
 while(p<end){let x=byte(p,T);p+=1u;q+=1u;z+=(x>>4u)+1u;let m=x&15u;if(m==0u){var y=byte(p,T);p+=1u;var more=1u;if(y==128u){y=byte(p,T);y|=byte(p+1u,T)<<8u;p+=2u;more=3u;}else if(y>127u){y|=0xff00u;}
   e=im[Z+min(z,63u)]|slot|(y<<16u);while(more>0u){en[q]=e;q+=1u;more-=1u;}}
  else if(m!=8u){e=im[Z+min(z,63u)]|slot|((m-8u)<<16u);}
  en[q]=e;}}
`;
// eight values, one direction. The results come back in registers: workgroup memory is slow on Intel GPUs
const IDCT=`fn idct(x:array<f32,8>)->mat2x4f{let r=0.70710678;let e0=(x[0]+x[4])*r;let e1=(x[0]-x[4])*r;let e2=x[2]*0.92387953+x[6]*0.38268343;let e3=x[2]*0.38268343-x[6]*0.92387953;
 let a=vec4f(e0+e2,e1+e3,e1-e3,e0-e2);
 let b=vec4f(x[1]*0.98078528+x[3]*0.83146961+x[5]*0.55557023+x[7]*0.19509032,x[1]*0.83146961-x[3]*0.19509032-x[5]*0.98078528-x[7]*0.55557023,
  x[1]*0.55557023-x[3]*0.98078528+x[5]*0.19509032+x[7]*0.83146961,x[1]*0.19509032-x[3]*0.55557023+x[5]*0.83146961-x[7]*0.98078528);
 return mat2x4f(.5*(a+b),.5*(a-b).wzyx);}
`;
// Chroma is only kept for the rows of MCUs that a band of pixels needs. For the stages after the Huffman decoding, nsub is the first of these rows, and cap how
// many there are
const CHROMA=(NB,NY)=>PS+`
@group(0) @binding(1) var<storage,read> en:array<u32>;
@group(0) @binding(5) var<storage,read> bs:array<u32>;
@group(0) @binding(3) var<storage,read_write> ch:array<u32>; // 4 pixels of Cb, 4 of Cr
@group(0) @binding(4) var<storage,read> im:array<u32>;
var<workgroup> m:array<f32,512>;
${IDCT}@compute @workgroup_size(64) fn main(@builtin(workgroup_id) gr:vec3u,@builtin(local_invocation_index) l0:u32){
 // MCUs side by side, 16 threads for each
 let z=gr.z;let e0=im[z*16u+2u];let qz=P_.n*16u+z*192u+64u;var v:array<f32,8>;let li=l0&15u;let ln=li&7u;let mc=l0>>4u;
 for(var r=0u;r<1u;r++){let x=gr.x*4u+mc+r*4u;let o=(mc+r*4u)*128u;let blk=z*(P_.mw*P_.mh*${NB}u+1u)+((gr.y+P_.nsub)*P_.mw+x)*${NB}u+${NY}u;if(x<P_.mw){
  let q0=e0+bs[blk];let q1=min(e0+bs[blk+2u],q0+512u);for(var q=q0+li;q<q1;q+=16u){let e=en[q];let n=e&63u;let k=((((e>>6u)&7u)-${NY}u)&1u)*64u+n;m[o+k]=f32(bitcast<i32>(e)>>16u)*bitcast<f32>(im[qz+k]);}}}workgroupBarrier();
 for(var r=0u;r<1u;r++){let c=(mc+r*4u)*128u+(li>>3u)*64u+ln;for(var k=0u;k<8u;k++){v[k]=m[c+k*8u];}let y=idct(v);for(var k=0u;k<4u;k++){m[c+k*8u]=y[0][k];m[c+k*8u+32u]=y[1][k];}}workgroupBarrier();
 for(var r=0u;r<1u;r++){let x=gr.x*4u+mc+r*4u;let c=(mc+r*4u)*128u+(li>>3u)*64u+ln*8u;for(var k=0u;k<8u;k++){v[k]=m[c+k];}let y=idct(v);if(x<P_.mw){let i=(((z*P_.cap+gr.y)*8u+ln)*P_.mw+x)*4u+(li>>3u);
  ch[i]=pack4x8unorm((y[0]+128.)/255.);ch[i+2u]=pack4x8unorm((y[1]+128.)/255.);}}}
`;

// chroma for 8 pixels from (x, y) on, x divisible by 8: Cb and Cr minus 128. Twice as large along an axis: weights 3/4 and 1/4, the edge is repeated
const UPSAMPLE=(hx,vy)=>`struct Row{b:vec4f,r:vec4f,${hx===2?"e:vec4f":"b2:vec4f,r2:vec4f"}};
fn row(z:u32,w:u32,y:u32)->Row{let i=((z*P_.cap-P_.nsub)*8u+y)*P_.mw*2u+w;let c=ch[i];let b=unpack4x8unorm(c.x);let r=unpack4x8unorm(c.y);
 ${hx===2?"var e=vec4f(b.x,b.w,r.x,r.w);if(w>0u){let l=ch[i-1u]>>vec2u(24u);e.x=f32(l.x)/255.;e.z=f32(l.y)/255.;}if(w+1u<P_.mw*2u){let n=ch[i+1u]&vec2u(255u);e.y=f32(n.x)/255.;e.w=f32(n.y)/255.;}return Row(b,r,e);":"let d=ch[i+1u];return Row(b,r,unpack4x8unorm(d.x),unpack4x8unorm(d.y));"}}
struct Eight{b0:vec4f,b1:vec4f,r0:vec4f,r1:vec4f};
fn eight(z:u32,x:u32,y:u32)->Eight{${vy===2?`let h=y>>1u;let p=row(z,x>>${hx===2?3:2}u,h);let q=row(z,x>>${hx===2?3:2}u,select(max(h,1u)-1u,min(h+1u,P_.mh*8u-1u),(y&1u)==1u));`:`let p=row(z,x>>${hx===2?3:2}u,y);`}
 ${["b","r",...(hx===2?["e"]:["b2","r2"])].map(k=>`let ${k}=${vy===2?`(p.${k}*.75+q.${k}*.25)`:`p.${k}`}*255.-128.;`).join("")}
 return Eight(${hx===2?["b","r"].map((k,i)=>`${k}.xxyy*.75+vec4f(e.${"xz"[i]},${k}.y,${k}.x,${k}.z)*.25,${k}.zzww*.75+vec4f(${k}.y,${k}.w,${k}.z,e.${"yw"[i]})*.25`).join():"b,b2,r,r2"});}
`;
// hx,vy: luma blocks per MCU. Every workgroup holds R times 8 blocks of 8x8; a thread does one row or column of R blocks
const R=2,PIXELS=(hx,vy,grey)=>{const NY=hx*vy,NB=grey?1:NY+2,G=8*R/NY,each=c=>`for(var r=0u;r<${R}u;r++){let i0=l0+r*64u;let mc=i0/${NY*8}u;let li=i0%${NY*8}u;let O=mc*${NY*64}u;let bk=li>>3u;let ln=li&7u;let mb=O+bk*64u;${c}}`;return PS+LEVEL+`
@group(0) @binding(1) var<storage,read> en:array<u32>;
@group(0) @binding(2) var<storage,read> ch:array<vec2u>;
@group(0) @binding(3) var<storage,read_write> o:array<vec4u>;
@group(0) @binding(4) var<storage,read> bs:array<u32>;
@group(0) @binding(5) var<storage,read> im:array<u32>;
@group(0) @binding(6) var<uniform> ls:array<L,2>;
// pixels of level 0, for level 1
var<workgroup> px:array<vec4u,${128*R}>;
${RGB}${MEAN}${grey?"":UPSAMPLE(hx,vy)}var<workgroup> m:array<f32,${512*R}>;
${IDCT}
// 10 bits per colour, see four() in encoder.js
fn rgb(y:vec4f,b:vec4f,r:vec4f)->vec4u{let R=vec4u(clamp(y+1.402*r,vec4f(0),vec4f(255))*4.+.5);let G=vec4u(clamp(y-.344136*b-.714136*r,vec4f(0),vec4f(255))*4.+.5);let B=vec4u(clamp(y+1.772*b,vec4f(0),vec4f(255))*4.+.5);
 let t=vec4u(2u);let f=vec4u(3u);return ((R>>t)|((G>>t)<<vec4u(8))|((B>>t)<<vec4u(16))|vec4u(0xff000000u))^(((R&f)|((G&f)<<t)|((B&f)<<vec4u(4)))<<vec4u(24));}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) gr:vec3u,@builtin(local_invocation_index) l0:u32){
 // ${G} MCUs side by side
 let l=ls[0];let z=gr.z;let my=gr.y+l.y0/${vy*8}u;let e0=im[z*16u+2u];let qz=P_.n*16u+z*192u;let mcu0=z*(P_.mw*P_.mh*${NB}u+1u)+(my*P_.mw+gr.x*${G}u)*${NB}u;var v:array<f32,8>;
 ${each(`let mcu=mcu0+mc*${NB}u;if(gr.x*${G}u+mc<P_.mw){let q0=e0+bs[mcu];let q1=min(e0+bs[mcu+${NY}u],q0+${NY*256}u);for(var q=q0+li;q<q1;q+=${NY*8}u){let e=en[q];m[O+(e&255u)]=f32(bitcast<i32>(e)>>16u)*bitcast<f32>(im[qz+(e&63u)]);}}`)}workgroupBarrier();
 ${each(`for(var k=0u;k<8u;k++){v[k]=m[mb+k*8u+ln];}let y=idct(v);for(var k=0u;k<4u;k++){m[mb+ln+k*8u]=y[0][k];m[mb+ln+k*8u+32u]=y[1][k];}`)}workgroupBarrier();
 ${each(`let i=mb+ln*8u;for(var k=0u;k<8u;k++){v[k]=m[i+k];}let t=idct(v);let X=gr.x*${G}u+mc;if(X>=P_.mw){continue;}let x=(X*${hx}u+bk%${hx}u)*8u;let y=(gr.y*${vy}u+bk/${hx}u)*8u+ln;
  let a=(z*l.size+l.at+(y>>2u)*l.row+(x>>2u))*4u+(y&3u);let y0=t[0]+128.;let y1=t[1]+128.;
  ${grey?"let p0=rgb(y0,vec4f(0),vec4f(0));let p1=rgb(y1,vec4f(0),vec4f(0));":"let c=eight(z,x,y+l.y0);let p0=rgb(y0,c.b0,c.r0);let p1=rgb(y1,c.b1,c.r1);"}o[a]=p0;o[a+4u]=p1;px[mb/4u+ln*2u]=p0;px[mb/4u+ln*2u+1u]=p1;`)}workgroupBarrier();
 let n=ls[1];if(n.w==0u){return;}
 // ${8*R} blocks of 4 rows: one for each thread
 let k=l0>>2u;let mc=k/${NY}u;let bk=k%${NY}u;let ln=l0&3u;let X=gr.x*${G}u+mc;let x=X*${hx}u+bk%${hx}u;let y=(gr.y*${vy}u+bk/${hx}u)*4u+ln;if(X>=P_.mw||x*4u>=n.w||y>=n.h){return;}let i=k*16u+ln*4u;let a=px[i];let b=px[i+2u];let c=px[i+1u];let d=px[i+3u];
 o[(z*n.size+n.at+(y>>2u)*n.row+x)*4u+(y&3u)]=means(vec4u(a.xy,b.xy),vec4u(a.zw,b.zw),vec4u(c.xy,d.xy),vec4u(c.zw,d.zw),n.srgb);}
`};
export function jpegDecoder(ctx){
 const {dev,buf,bg,layout,pipe}=ctx,U="uniform",R1="read-only-storage",S="storage";
 const ls=layout([U,R1,R1,S,S,S,S,null,R1]),lk=layout([S,S]),lc=layout([U,S,S,S,S,S,R1]),lw=layout([U,R1,R1,R1,R1,R1,S,S,R1,U]),lh=layout([U,R1,null,S,R1,R1]),lp=layout([U,R1,R1,S,R1,R1,U]),lx=layout([U,R1,R1,S,S]);
 const able=new Set(),cache=new Map(),once=(k,f)=>{let p=cache.get(k);if(!p)cache.set(k,p=f());return p};
 /** entropy: also the Huffman stages */
 const pipes=async(j,entropy)=>{const NY=j.hx*j.vy,NB=j.grey?1:NY+2,base=[j.hx,j.vy,j.grey].join();const [h,cp,pp,xp]=await Promise.all([
   entropy?once("h"+base,()=>Promise.all([pipe(SYNC(NB,NY),["first","again","listed"],ls),pipe(STEP,["main"],lk),pipe(SCAN(NB),["a","b","c"],lc),pipe(WRITE(NB,NY),["main"],lw)]).then(x=>x.flat())):null,
   j.grey?null:once("c"+base,()=>pipe(CHROMA(NB,NY),["main"],lh).then(x=>x[0])),once("p"+base,()=>pipe(PIXELS(j.hx,j.vy,j.grey),["main"],lp).then(x=>x[0])),j.by?once("x",()=>pipe(EXPAND,["main"],lx).then(x=>x[0])):null]);if(h)able.add(base);return{h,cp,pp,xp}};
 // chunks of a file, and its coefficients: how many, or how many the GPU may find
 const chunks=x=>Math.ceil(x.size/128),cap=x=>x.by?x.entries:x.en?x.en.length/4:chunks(x)*32*EN;
 return{pipes,
  /** true once the GPU could read such files right away */
  readable:j=>able.has([j.hx,j.vy,j.grey].join()),
  /** bytes that the coefficients of an image need */
  room:x=>cap(x)*4,
  /** items: parseJpeg() results of one size and layout, all baseline or all with coefficients (`en`, `bs`). parts: [[first, count], ...], see submit() in
   *  index.js. Records the Huffman decoding of all of them. Returns what to read back, and part(), which records everything of a part up to the chroma planes */
  record(items,{h,cp,pp,xp},pass,parts){const j=items[0],N=items.length,{mw,mh,blocks:B}=j,Q=dev.queue,gpu=!j.en,compact=!!j.by,most=f=>Math.max(...parts.map(([z,n])=>items.slice(z,z+n).reduce((s,x)=>s+f(x),0)));
   const EB=most(cap)*4+16,TB=compact&&most(x=>x.by.length),M=most(()=>1);let bad=null,write;
   if(gpu){const im=new Uint32Array(N*16),luts=[ZL],seen=new Map();let nsub=0,lutAt=ZL.length;
    for(const [z,n] of parts){const own=items.slice(z,z+n),most=own.reduce((s,x)=>s+cap(x),0);own.forEach((x,i)=>{const t=table(x.huff),at=(z+i)*16;if(!seen.has(t)){seen.set(t,lutAt);luts.push(t.lut);lutAt+=t.lut.length}const lo=seen.get(t);im.set([0,nsub,z,most],at);t.meta.forEach((v,k)=>im[at+4+k]=k&1?v:v+lo);im.set(x.tid,at+12);x.n0=nsub;nsub+=chunks(x)})}
    const SB=buf("S",nsub*128+16);items.forEach((x,i)=>{const u=wasmUnstuff(x.d,x.scan,x.size);im[i*16]=(x.n0*128+u.len)*8;Q.writeBuffer(SB,x.n0*128,u.data)});
    const all=new Uint32Array(N*208+nsub);all.set(im);items.forEach((x,i)=>all.fill(i,N*208+x.n0,N*208+x.n0+chunks(x)));
    const groups=Math.ceil(nsub/256),PB=buf("P",32,U),IM=buf("im",all.byteLength);Q.writeBuffer(PB,0,new Uint32Array([nsub,mw,mh,N,groups,0,B,j.NB]));Q.writeBuffer(IM,0,all);
    const LU=buf("L",lutAt*4),st=buf("st",nsub*4*NS),us=buf("us",nsub*4),cn=buf("cn",nsub*16*NS),tt=buf("tt",(groups+1+N)*16),args=buf("args",16,"indirect"),n=Math.ceil(nsub/64);bad=buf("bad",16+8*N);
    let a=0;for(const l of luts){Q.writeBuffer(LU,a*4,l);a+=l.length}Q.writeBuffer(bad,0,new Uint32Array(4+2*N));
    const [first,again,listed,step,sa,sb,sc,wr]=h,p=pass("sync"),wl=buf("wl",16+nsub*8),sg=bg(ls,PB,SB,LU,st,us,cn,wl,null,IM),kg=bg(lk,wl,args);Q.writeBuffer(wl,0,new Uint32Array([1,0,0,0]));
    p.setBindGroup(0,sg);p.setPipeline(first);p.dispatchWorkgroups(n);p.setPipeline(again);p.dispatchWorkgroups(n);
    for(let r=Math.max(...items.map(rounds));r>0;r--){p.setPipeline(step);p.setBindGroup(0,kg);p.dispatchWorkgroups(1);p.setPipeline(listed);p.setBindGroup(0,sg);p.dispatchWorkgroupsIndirect(args,0)}
    p.setBindGroup(0,bg(lc,PB,cn,tt,st,us,bad,IM));p.setPipeline(sa);p.dispatchWorkgroups(groups);p.setPipeline(sb);p.dispatchWorkgroups(1);p.setPipeline(sc);p.dispatchWorkgroups(Math.ceil(N/16));
    write=(pass,[z,n],en,bs)=>{const u=buf("part",16,U),from=items[z].n0,to=items[z+n]?.n0??nsub,w=pass("write");Q.writeBuffer(u,0,new Uint32Array([from,to,0,0]));w.setPipeline(wr);w.setBindGroup(0,bg(lw,PB,SB,LU,us,cn,tt,en,bs,IM,u));w.dispatchWorkgroups(Math.ceil((to-from)/64))}}
   return{back:gpu&&{buffer:bad,size:16+8*N,good:(v,i)=>v[4+i]===0&&v[4+N+i]>=B},
    /** Returns pixels(), see make() in index.js */
    part(k,pass,upload){const [z,n]=parts[k],own=items.slice(z,z+n),all=new Uint32Array(n*208+(compact?64:0)),q=new Float32Array(all.buffer,n*64,n*192),at=[],groups=compact?B+63>>6:0;let ens=0,bytes=0;
     own.forEach((x,i)=>{x.q.forEach((t,k)=>q.set(t,i*192+k*64));if(gpu)return;all[i*16+2]=ens;all[i*16+3]=bytes/4;at.push(compact?bytes:ens*4);ens+=cap(x);if(compact)bytes+=x.by.length});if(compact)all.set(ZZ,n*208);
     // P: first for all rows, then for each band
     const PB=buf("partP",256*258,U),IM=buf("partIm",all.byteLength),en=buf("en",EB),bs=buf("bs",M*(B+1)*4),P=(k,from,rows)=>{Q.writeBuffer(PB,k*256,new Uint32Array([from,mw,mh,n,groups,rows,B,j.NB]));return{buffer:PB,offset:k*256,size:32}},all_=P(0,0,mh);let bands=0;Q.writeBuffer(IM,0,all);
     if(gpu)write(pass,parts[k],en,bs);
     else if(compact){const tk=buf("tokens",TB);own.forEach((x,i)=>{upload(tk,at[i],x.by);x.by=null});const p=pass("expand");p.setPipeline(xp);p.setBindGroup(0,bg(lx,all_,tk,IM,en,bs));p.dispatchWorkgroups(groups,n)}
     else own.forEach((x,i)=>{upload(en,at[i],x.en);upload(bs,i*(B+1)*4,x.bs);x.en=x.bs=null});
     return{ten:true,both:true,pixels(pass,{b,u,y0,h,last}){const v=8*j.vy,first=y0/v,end=last?mh:(y0+h)/v;let I=all_,ch;
      // chroma is interpolated between rows, so also the ones next to the band are needed
      if(j.grey)ch=buf("chroma",16);else{const from=Math.max(0,first-1),rows=Math.min(mh,end+1)-from;ch=buf("chroma",mw*128*Math.min(mh,h/v+3)*M);I=P(++bands,from,rows);const p=pass("chroma");p.setPipeline(cp);p.setBindGroup(0,bg(lh,I,en,null,ch,IM,bs));p.dispatchWorkgroups(Math.ceil(mw/4),rows,n)}
      const p=pass("pixels");p.setPipeline(pp);p.setBindGroup(0,bg(lp,I,en,ch,b,bs,IM,u));p.dispatchWorkgroups(Math.ceil(mw*j.hx*j.vy/8/R),end-first,n)}}}}}}}
