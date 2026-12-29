// Makes small KTX2 files, and says which pixels they hold. Written from the KTX 2.0 specification, sections 3 and 4 and appendices C and D, for Node and browsers.
// The ETC1S blocks are random, but use all there is: predicted colours, repeated predictions, patterns from the recent ones, long runs.
import {uastc,MODE} from "./ktx2-reference.js";
import {astcHdr,bc6h,number} from "./hdr-reference.js";
const RGB=0,ALPHA=15,GREEN=4,side=(v,l)=>Math.max(1,v>>l),blocks=(w,h,l)=>[side(w,l)+3>>2,side(h,l)+3>>2];
/** Numbers that look random, the same every time */
export const random=seed=>n=>{seed=Math.imul(seed^seed>>>15,0x2c1b3c6d)+0x9e3779b9|0;let t=seed^seed>>>12;t=Math.imul(t,0x297a2d39);return((t^t>>>15)>>>0)%n};

/** What Zstandard writes for bytes that it can't make smaller, RFC 8878: a frame with its size, and one block that holds them as they are */
export const stored=x=>{const b=new Uint8Array(x.length+12),v=new DataView(b.buffer);v.setUint32(0,0xfd2fb528,true);b[4]=0xa0;v.setUint32(5,x.length,true);const n=1|x.length<<3;b.set([n&255,n>>8&255,n>>16],9);b.set(x,12);return b};

/** levels: bytes of each, first the largest. model: 166 UASTC, 163 ETC1S, 0 with a format of Vulkan. channels: what the samples are. global: data for all levels. sizes: of the levels without supercompression. A level of a cube map has its six faces one after the other */
export function container({w,h,levels,model=0,format=0,channels=[RGB],scheme=0,faces=1,global=new Uint8Array(0),sizes=levels.map(x=>x.length),srgb=false}){
 const n=levels.length,dfd=28+channels.length*16,at=80+n*24,pad=(x,a)=>Math.ceil(x/a)*a,shared=pad(at+dfd,8);let p=global.length?shared+global.length:at+dfd;const from=[];
 // the smallest level comes first
 for(let l=n-1;l>=0;l--){if(!scheme)p=pad(p,16);from[l]=p;p+=levels[l].length}
 const b=new Uint8Array(p),v=new DataView(b.buffer),u=(o,x)=>v.setUint32(o,x,true);b.set([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);
 [format,1,w,h,0,0,faces,n,scheme,at,dfd,0,0].forEach((x,i)=>u(12+i*4,x));if(global.length){u(64,shared);u(72,global.length);b.set(global,shared)}
 levels.forEach((x,l)=>{u(80+l*24,from[l]);u(88+l*24,x.length);u(96+l*24,scheme===1?0:sizes[l]);b.set(x,from[l])});
 u(at,dfd);v.setUint16(at+8,2,true);v.setUint16(at+10,dfd-4,true);b.set([model,1,srgb?2:1,0,3,3,0,0,model===163?8*channels.length:16],at+12);
 channels.forEach((c,i)=>{const o=at+28+i*16;v.setUint16(o,i*64,true);b[o+2]=model===163?63:127;b[o+3]=c;u(o+12,0xffffffff)});return b}

/** UASTC with random blocks of every mode, or of one. smooth: one colour in each. pack: function for scheme 2 or 3. {bytes, blocks: of each level, pixels: rgba of each level, whose sides are rounded up to multiples of 4} */
export function uastcFile(w,h,{levels=1,seed=1,srgb=false,alpha=true,smooth=false,scheme=0,pack=x=>x}={}){const r=random(seed),data=[],pixels=[];
 for(let l=0;l<levels;l++){const [a,d]=blocks(w,h,l),b=new Uint8Array(a*d*16),px=new Uint8Array(a*d*64);
  for(let i=0;i<a*d;i++){let x;do{const m=smooth?8:r(19),[code,n]=MODE[m];for(let k=0;k<16;k++)b[i*16+k]=r(256);b[i*16]=b[i*16]>>n<<n|code;
    // colours that change slowly: red and green tell the place, blue the level
    if(smooth){const c=[40+Math.floor(i%a*160/a),50+Math.floor(Math.floor(i/a)*150/d),90+l*20,alpha?100+i%100:255];let v=BigInt(MODE[8][0]);c.forEach((q,k)=>{v|=BigInt(q)<<BigInt(5+k*8)});for(let k=0;k<16;k++)b[i*16+k]=Number(v>>BigInt(k*8)&255n)}
    x=uastc(b,i*16,srgb)}while(!x||!alpha&&x.some(p=>p[3]<255));
   x.forEach((p,k)=>px.set(p,((Math.floor(i/a)*4+(k>>2))*a*4+i%a*4+(k&3))*4))}
  data.push(b);pixels.push(px)}
 return{bytes:container({w,h,levels:data.map(pack),sizes:data.map(x=>x.length),model:166,channels:[alpha?3:RGB],scheme,srgb}),blocks:data,pixels}}

// bits from the lowest to the highest of each byte
class Writer{constructor(){this.b=[];this.n=0}put(v,n){for(let i=0;i<n;i++){if(!(this.n&7))this.b.push(0);if(Math.floor(v/2**i)&1)this.b[this.n>>3]|=1<<(this.n&7);this.n++}}get bytes(){return new Uint8Array(this.b)}}
// Huffman codes for `n` symbols, D.1: some of them a bit shorter, so that no code is left over. deep: one after the other longer, up to 16 bits
function codes(n,deep=false){const lengths=[];if(n===1)lengths.push(1);else if(deep&&n>40){// 1, 2, 3 ... 9 bits, the rest shares what is left
   for(let i=1;i<=9;i++)lengths.push(i);const m=n-9,k=Math.ceil(Math.log2(m)),short=2**k-m;for(let i=0;i<m;i++)lengths.push(9+k-(i<short?1:0));if(9+k>16)return codes(n)}
  else{const k=Math.ceil(Math.log2(n)),short=2**k-n;for(let i=0;i<n;i++)lengths.push(k-(i<short?1:0))}
 const next=Array(18).fill(0);let c=0;for(let k=1;k<17;k++){c=c+lengths.filter(x=>x===k-1).length<<1;next[k]=c}
 return{lengths,code:lengths.map(k=>{let v=next[k]++,r=0;for(let i=0;i<k;i++){r=r<<1|v&1;v>>=1}return[r,k]})}}
const ORDER=[17,18,19,20,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15,16],small=codes(21);
function writeCodes(w,{lengths:s}){w.put(s.length,14);w.put(21,5);for(const i of ORDER)w.put(small.lengths[i],3);const put=x=>w.put(...small.code[x]);
 for(let i=0;i<s.length;){let n=1;while(s[i+n]===s[i])n++;put(s[i]);i++;n--;while(n>=3){const k=Math.min(n,n>=7?134:6);if(k>=7){put(20);w.put(k-7,7)}else{put(19);w.put(k-3,2)}n-=k;i+=k}}}
const pieces=(w,v,n)=>{do{const more=v>=2**n;w.put(v%2**n+(more?2**n:0),n+1);v=Math.floor(v/2**n)}while(v)};

const NEAR=[2,5,9,13,18,24,33,47],FAR=[8,17,29,42,60,80,106,183],clamp=x=>Math.max(0,Math.min(255,x));
/** ETC1S. second: "alpha", "green" or nothing. gray, raw: other ways to write the lists. {bytes, pixels: as for uastcFile} */
export function etc1sFile(w,h,{levels=1,seed=1,second,srgb=false,colours=40,patterns=60,recent=8,gray=false,raw=false,smooth=false,faces=1}={}){const r=random(seed);
 // colours: five bits for each channel, and a row of the table
 const E=Array.from({length:colours},(_,i)=>{const c=smooth?[8+i%16,20-i%13,12+i%9]:[r(32),r(32),r(32)];if(gray)c[1]=c[2]=c[0];return[...c,smooth?r(2):r(8)]}),S=Array.from({length:patterns},()=>(r(65536)*65536+r(65536))>>>0);
 const ends=new Writer(),[low,middle,high,rows]=[32,32,32,8].map(n=>codes(n));[low,middle,high,rows].forEach(c=>writeCodes(ends,c));ends.put(+gray,1);let was=[16,16,16],row=0;
 for(const e of E){ends.put(...rows.code[e[3]-row&7]);row=e[3];for(let c=0;c<(gray?1:3);c++){const t=was[c]<10?low:was[c]<22?middle:high;ends.put(...t.code[e[c]-was[c]&31])}was=e.slice(0,3)}
 const list=new Writer();list.put(0,2);list.put(+raw,1);if(raw)S.forEach(x=>list.put(x,32));else{const c=codes(256,true);writeCodes(list,c);list.put(S[0],32);for(let i=1;i<S.length;i++)for(let k=0;k<4;k++)list.put(...c.code[(S[i]^S[i-1])>>>k*8&255])}
 const T=[codes(257,true),codes(colours),codes(patterns+recent+1),codes(64)],tables=new Writer();T.forEach(c=>writeCodes(tables,c));tables.put(recent,13);const [predict,distance,choose,runs]=T;
 // one picture: its bits, and for each block the numbers of its colour and pattern
 const picture=(a,d)=>{const o=new Writer(),out=[],how=[],last=Array(recent).fill(0);let rover=recent>>1,colour=0,run=0,before=0;
  // for each group of two by two blocks how its colours are predicted: 0 from the left, 1 from above, 2 from both, 3 not at all. Then the same again for a while
  const groups=[];for(let y=0;y<d;y+=2)for(let x=0;x<a;x+=2){let v=0;for(let k=0;k<4;k++){const X=x+(k&1),Y=y+(k>>1),ok=[3];if(X)ok.push(0);if(Y)ok.push(1);if(X&&Y)ok.push(2);v|=ok[r(ok.length)]<<k*2}if(x>1&&y>1&&r(3))v=groups.at(-1);groups.push(v)}
  const W=a+1>>1;let repeat=0;
  for(let y=0;y<d;y++)for(let x=0;x<a;x++){const g=(y>>1)*W+(x>>1),v=groups[g];
   if(!(x&1)&&!(y&1)){if(repeat)repeat--;else{let n=0;if(g)while(groups[g+n]===before&&g+n<groups.length)n++;if(n>=3){o.put(...predict.code[256]);pieces(o,n-3,4);repeat=n-1}else o.put(...predict.code[v]);before=v}}
   const kind=v>>((y&1)*2+(x&1))*2&3;if(kind===0)colour=out[y*a+x-1][0];else if(kind===1)colour=out[(y-1)*a+x][0];else if(kind===2)colour=out[(y-1)*a+x-1][0];else{const n=r(colours);o.put(...distance.code[(n-colour+colours)%colours]);colour=n}
   let s;if(run){run--;s=last[0]}else if(recent&&!r(6)){const rest=a*d-(y*a+x),n=Math.min(rest,3+r(r(4)?20:200));if(n>=3){o.put(...choose.code[patterns+recent]);if(n-3<63)o.put(...runs.code[n-3]);else{o.put(...runs.code[63]);pieces(o,n-3,7)}run=n-1;s=last[0]}}
   else if(recent&&!r(3)){const i=r(recent);o.put(...choose.code[patterns+i]);s=last[i];if(i){last[i]=last[i>>1];last[i>>1]=s}}
   if(s===undefined){s=r(patterns);o.put(...choose.code[s]);if(recent){last[rover]=s;if(++rover===recent)rover=recent>>1}}
   out.push([colour,s])}
  return{bytes:o.bytes,out}};
 const channel=(e,s,c)=>{const v=E[e][c],x=v<<3|v>>2,t=E[e][3];return i=>clamp(x+[-FAR[t],-NEAR[t],NEAR[t],FAR[t]][S[s]>>>i*2&3])};
 const head=new Uint8Array(20+levels*faces*20),H=new DataView(head.buffer),data=[],pixels=[];H.setUint16(0,colours,true);H.setUint16(2,patterns,true);[ends,list,tables].forEach((x,i)=>H.setUint32(4+i*4,x.bytes.length,true));
 for(let l=0;l<levels;l++){const [a,d]=blocks(w,h,l),all=[],six=new Uint8Array(a*d*64*faces);let from=0;
  for(let f=0;f<faces;f++){const one=picture(a,d),two=second&&picture(a,d),px=new Uint8Array(a*d*64),n=one.bytes.length;for(const x of [one,two])if(x)for(const v of x.bytes)all.push(v);
   [0,from,n,two?from+n:0,two?.bytes.length??0].forEach((x,i)=>H.setUint32(20+(l*faces+f)*20+i*4,x,true));from=all.length;
   one.out.forEach(([e,s],i)=>{const c=[0,1,2].map(k=>channel(e,s,k)),t=two&&channel(...two.out[i],1);for(let k=0;k<16;k++){const at=((Math.floor(i/a)*4+(k>>2))*a*4+i%a*4+(k&3))*4;
     px.set(second==="green"?[c[0](k),t(k),0,255]:[c[0](k),c[1](k),c[2](k),t?t(k):255],at)}});six.set(px,f*px.length)}
  data.push(new Uint8Array(all));pixels.push(six)}
 const global=new Uint8Array([...head,...ends.bytes,...list.bytes,...tables.bytes]);
 return{bytes:container({w,h,levels:data,model:163,channels:second?[RGB,second==="green"?GREEN:ALPHA]:[RGB],scheme:1,faces,global,srgb}),pixels}}

// ---- HDR
export const HDR={astc:1000066000,bc6h:143,signed:144,float:97};
// one region with two colors of 8 bits for each channel, and 4 x 4 weights of two bits: 0, 21, 43 and 64 of 64
const hdrBlock=(a,b,weights)=>{let v=0x42n|11n<<13n;const c=[a[0],b[0],a[1],b[1],a[2]>>1|128,b[2]>>1|128];c.forEach((x,i)=>{v|=BigInt(x)<<BigInt(17+i*8)});weights.forEach((w,i)=>{for(let k=0;k<2;k++)v|=BigInt(w>>k&1)<<BigInt(127-i*2-k)});return Uint8Array.from({length:16},(_,i)=>Number(v>>BigInt(i*8)&255n))};
let codes_;const code=x=>{codes_??=Array.from({length:256},(_,v)=>number(astcHdr(hdrBlock([v,v,v],[v,v,v],Array(16).fill(0)),0)[0][0]));let i=codes_.findIndex(y=>y>=x);if(i<0)i=247;return i&&x-codes_[i-1]<codes_[i]-x?i-1:i};
/** Blocks of ASTC HDR that show light(x, y) as [r, g, b], w x h pixels. It may only change slowly: every block goes from its left to its right side */
export function hdrBlocks(w,h,light){const a=w+3>>2,d=h+3>>2,b=new Uint8Array(a*d*16);for(let y=0;y<d;y++)for(let x=0;x<a;x++)b.set(hdrBlock(light(x*4,y*4+1.5).map(code),light(x*4+3,y*4+1.5).map(code),Array.from({length:16},(_,i)=>i&3)),(y*a+x)*16);return b}
/** An HDR file with random blocks of every kind, or pixels. {bytes, blocks: of each level, pixels: of each level, rgba as half floats, sides rounded up to multiples of 4, faces below each other} */
export function hdrFile(w,h,{format="astc",levels=1,faces=1,seed=1,scheme=0,pack=x=>x}={}){const r=random(seed),data=[],pixels=[];
 for(let l=0;l<levels;l++){const [a,d]=blocks(w,h,l),n=a*d*faces,W=side(w,l),H=side(h,l);
  if(format==="float"){const b=new Uint16Array(W*H*faces*4);for(let i=0;i<b.length;i++)b[i]=i%4===3?0x3c00:r(0x7c00);data.push(new Uint8Array(b.buffer));pixels.push(b);continue}
  const b=new Uint8Array(n*16),px=new Uint16Array(n*64);
  for(let i=0;i<n;i++){let x;do{for(let k=0;k<16;k++)b[i*16+k]=r(256);
    // most random blocks aren't allowed, so these get the first bits of blocks with 4 x 4 weights, or of one color
    if(format==="astc"){b[i*16]=[0x42,0x51,0x53,0x52,0x43,0x41,0xfc][r(7)];b[i*16+1]=b[i*16]===0xfc?255:b[i*16+1]&0xf8|[2,0,2,0,6,4,1,3][r(8)];if(b[i*16]===0xfc)b.fill(255,i*16+1,i*16+8);if(b[i*16]===0xfc)for(let k=9;k<16;k+=2)b[i*16+k]&=0x7b}
    x=format==="astc"?astcHdr(b,i*16):bc6h(b,i*16,format==="signed").map(p=>[...p,0x3c00])}while(!x);
   x.forEach((p,k)=>px.set(p,((Math.floor(i/a)*4+(k>>2))*a*4+i%a*4+(k&3))*4))}
  data.push(b);pixels.push(px)}
 return{bytes:container({w,h,faces,levels:data.map(pack),sizes:data.map(x=>x.length),format:HDR[format],model:format==="astc"?167:format==="float"?1:133,scheme}),blocks:data,pixels}}
/** Direction of a pixel of a cube map, from -1 to 1 on each face. three.js looks things up mirrored in x */
export const direction=(f,x,y,n)=>{const u=(x+.5)*2/n-1,v=1-(y+.5)*2/n;return[[1,v,-u],[-1,v,u],[u,1,-v],[u,-1,v],[u,v,1],[-u,v,-1]][f]};
/** Soft light for tests: bright on top, red in the direction of +x, blue in that of +z, and gray for rough surfaces */
export const softLight=(d,rough=0)=>{const n=Math.hypot(...d),[x,y,z]=d.map(v=>v/n),k=1-rough;return[.6+k*.5*x,.7+k*.6*y+rough,.5+k*.4*z].map(v=>v*4)};
/** A prefiltered environment like that, as a cube map of UASTC HDR blocks */
export function environmentFile(size,{scheme=0,pack=x=>x,light=softLight}={}){const n=Math.log2(size)-2,levels=[];for(let l=0;l<n;l++){const s=size>>l,rough=1-Math.sqrt(1-l/(n-1)),b=new Uint8Array(s*s*6);for(let f=0;f<6;f++)b.set(hdrBlocks(s,s,(x,y)=>light(direction(f,x,y,s),rough)),f*s*s);levels.push(b)}
 return container({w:size,h:size,faces:6,levels:levels.map(pack),sizes:levels.map(x=>x.length),format:HDR.astc,model:167,scheme})}
/** The same in the layout of three.js until r186: one picture. 3 x 2 faces for each size down to 16 pixels, then six more of that size, and a border of one pixel around each face */
export function atlasFile(size,{scheme=0,pack=x=>x,light=softLight}={}){const W=3*Math.max(size,112),H=size*4,tiles=[];for(let s=size,y=0;;s/=2){const mip=Math.log2(s);tiles.push([s,0,y,s===size?0:2**(-mip/2)/1.16]);if(s===16){for(const [i,r] of [.305,.4,.8-.4/3*2,.8-.4/3,.8,1].entries())tiles.push([16,48*(i+1),y,r]);break}y+=s*2}
 const at=(x,y)=>{x+=.5;y+=.5;const t=tiles.find(([s,a,b])=>x>a&&x<a+3*s&&y>b&&y<b+2*s);if(!t)return[0,0,0];const [s,a,b,r]=t,f=Math.floor((x-a)/s)+3*Math.floor((y-b)/s),u=(((x-a)%s-1)/(s-2))*2-1,v=(((y-b)%s-1)/(s-2))*2-1;return light([[-1,v,u],[u,1,-v],[u,v,1],[1,v,-u],[u,-1,v],[-u,v,-1]][f],r)};
 const b=hdrBlocks(W,H,at);return container({w:W,h:H,levels:[pack(b)],sizes:[b.length],format:HDR.astc,model:167,scheme})}
