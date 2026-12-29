// Slow decoders of single HDR blocks, written straight from the Khronos Data Format Specification 1.4 (section 23 ASTC, section 21 BC6H), to test decoders/ktx2 against. Bits are BigInt.
// Each takes the bytes and where the block starts, and gives 16 pixels, row by row, as the bits of half floats. null: the block isn't allowed.
const at128=(b,p)=>{let v=0n;for(let i=15;i>=0;i--)v=v<<8n|BigInt(b[p+i]);return v};
const bits=(v,at,n)=>Number(v>>BigInt(at)&(1n<<BigInt(n))-1n);
const mirrored=v=>{let r=0n;for(let i=0;i<128;i++){r=r<<1n|v&1n;v>>=1n}return r};

// ---- ASTC: numbers with a trit or quint, 23.12
const RANGE=[[2,1,1],[3,0,3],[4,2,1],[5,0,5],[6,1,3],[8,3,1],[10,1,5],[12,2,3],[16,4,1],[20,2,5],[24,3,3],[32,5,1],[40,3,5],[48,4,3],[64,6,1],[80,4,5],[96,5,3],[128,7,1],[160,5,5],[192,6,3],[256,8,1]];
const long=(n,[,b,base])=>n*b+(base===3?Math.ceil(n*8/5):base===5?Math.ceil(n*7/3):0);
function trits(T){const b=i=>T>>i&1;let c,t4,t3;if((T>>2&7)===7){c=(T>>5&7)<<2|T&3;t4=t3=2}else{c=T&31;if((T>>5&3)===3){t4=2;t3=b(7)}else{t4=b(7);t3=T>>5&3}}
 let t0,t1,t2;const k=i=>c>>i&1;if((c&3)===3){t2=2;t1=k(4);t0=k(3)<<1|k(2)&~k(3)&1}else if((c>>2&3)===3){t2=2;t1=2;t0=c&3}else{t2=k(4);t1=c>>2&3;t0=k(1)<<1|k(0)&~k(1)&1}return[t0,t1,t2,t3,t4]}
function quints(Q){const b=i=>Q>>i&1;let c,q0,q1,q2;if((Q>>1&3)===3&&(Q>>5&3)===0){q2=b(0)<<2|(b(4)&~b(0)&1)<<1|b(3)&~b(0)&1;q1=q0=4}else{if((Q>>1&3)===3){q2=4;c=(Q>>3&3)<<3|(~(Q>>5)&3)<<1|Q&1}else{q2=Q>>5&3;c=Q&31}if((c&7)===5){q1=4;q0=c>>3&3}else{q1=c>>3&3;q0=c&7}}return[q0,q1,q2]}
/** n numbers from bit `at` on, each {d: trit or quint, m: bits} */
function numbers(v,at,n,[,b,base]){const out=[],take=k=>{const x=bits(v,at,k);at+=k;return x};
 if(base===1)for(let i=0;i<n;i++)out.push({d:0,m:take(b)});
 else for(const per=base===3?5:3,parts=base===3?[2,2,1,2,1]:[3,2,2];out.length<n;){const m=[];let T=0,k=0;const left=n-out.length;for(let i=0;i<Math.min(per,left);i++){m.push(take(b));T|=take(parts[i])<<k;k+=parts[i]}(base===3?trits:quints)(T).forEach((d,i)=>{if(i<left)out.push({d,m:m[i]})})}
 return out}
const pick=(m,s)=>{let r=0;for(const c of s)r=r<<1|(c==="0"?0:m>>c.charCodeAt(0)-97&1);return r};
const COLOR={"3,1":["000000000",204],"3,2":["b000b0bb0",93],"3,3":["cb000cbcb",44],"3,4":["dcb000dcb",22],"3,5":["edcb000ed",11],"3,6":["fedcb000f",5],"5,1":["000000000",113],"5,2":["b0000bb00",54],"5,3":["cb0000cbc",26],"5,4":["dcb0000dc",13],"5,5":["edcb0000e",6]};
const again=(m,b,to)=>{let r=0;for(let i=0;i<to;i++)r=r<<1|m>>b-1-i%b&1;return r};
const color=({d,m},[,b,base])=>{if(base===1)return again(m,b,8);const [B,C]=COLOR[base+","+b],A=m&1?511:0,T=d*C+pick(m,B)^A;return A&128|T>>2};
const WEIGHT={"3,1":["0000000",50],"3,2":["b000b0b",23],"3,3":["cb000cb",11],"5,1":["0000000",28],"5,2":["b0000b0",13]};
const weight=({d,m},[n,b,base])=>{let w;if(base===1)w=again(m,b,6);else if(!b)w=(n===3?[0,32,63]:[0,16,32,47,63])[d];else{const [B,C]=WEIGHT[base+","+b],A=m&1?127:0,T=d*C+pick(m,B)^A;w=A&32|T>>2}return w>32?w+1:w};

// 23.20: which partition a pixel belongs to
export function partition(seed,x,y,count){x*=2;y*=2;const s=seed+(count-1)*1024;let p=s>>>0;const u=v=>v>>>0;p=u(p^p>>>15);p=u(p-(p<<17));p=u(p+(p<<7));p=u(p+(p<<4));p=u(p^p>>>5);p=u(p+(p<<16));p=u(p^p>>>7);p=u(p^p>>>3);p=u(p^p<<6);p=u(p^p>>>17);
 const S=[0,4,8,12,16,20,24,28,18,22,26,30].map((k,i)=>{const q=(i<11?p>>>k:p>>>30|p<<2)&15;return q*q}),one=s&2?4:5,two=count===3?6:5,[a,b]=s&1?[one,two]:[two,one],c=s&16?a:b;S.forEach((_,i)=>{S[i]>>=i>7?c:i&1?b:a});
 const k=[S[0]*x+S[1]*y+(p>>>14),S[2]*x+S[3]*y+(p>>>10),S[4]*x+S[5]*y+(p>>>6),S[6]*x+S[7]*y+(p>>>2)].map((v,i)=>i<count?v&63:0);return k[0]>=k[1]&&k[0]>=k[2]&&k[0]>=k[3]?0:k[1]>=k[2]&&k[1]>=k[3]?1:k[2]>=k[3]?2:3}

// 23.14, 23.15: two colours, each four numbers of 16 bits and whether they are HDR
const signed=(v,n)=>v>=2**(n-1)?v-2**n:v,cut=v=>Math.max(0,Math.min(4095,v)),byte=v=>Math.max(0,Math.min(255,v));
function rgb11(v){const m=v[4]>>7|(v[5]>>7)<<1;if(m===3)return[[v[0]<<4,v[2]<<4,(v[4]&127)<<5],[v[1]<<4,v[3]<<4,(v[5]&127)<<5]];
 const mode=v[1]>>7|(v[2]>>7)<<1|(v[3]>>7)<<2,on=(...l)=>l.includes(mode),x=[v[2]>>6&1,v[3]>>6&1,v[4]>>6&1,v[5]>>6&1,v[4]>>5&1,v[5]>>5&1];let a=v[0]|(v[1]&64)<<2,b0=v[2]&63,b1=v[3]&63,c=v[1]&63;const n=[7,6,7,6,5,6,5,6][mode],d0=signed(v[4]&(1<<n)-1,n),d1=signed(v[5]&(1<<n)-1,n);
 if(on(2,5,7))a|=x[0]<<9;if(on(3))a|=x[2]<<9;if(on(4,6))a|=x[4]<<9|x[5]<<10;if(on(5,7))a|=x[1]<<10;if(on(6,7))a|=x[2]<<11;if(on(2))c|=x[1]<<6;if(on(3,5,6,7))c|=x[3]<<6;if(on(5))c|=x[2]<<7;if(on(0,1,3,4,6)){b0|=x[0]<<6;b1|=x[1]<<6}if(on(1,4)){b0|=x[2]<<7;b1|=x[3]<<7}
 const s=2**(mode>>1^3),hi=[a,a-b0,a-b1].map(q=>cut(q*s)),lo=[a-c,a-b0-c-d0,a-b1-c-d1].map(q=>cut(q*s)),swap=q=>{if(m)[q[0],q[m]]=[q[m],q[0]];return q};return[swap(lo),swap(hi)]}
function rgb7(v){const q=v[0]>>6|(v[1]>>7)<<2|(v[2]>>7)<<3,[major,mode]=(q&12)!==12?[q>>2,q&3]:q!==15?[q&3,4]:[0,5],on=(...l)=>l.includes(mode);let r=v[0]&63,g=v[1]&31,b=v[2]&31,s=v[3]&31;const x=[v[1]>>6&1,v[1]>>5&1,v[2]>>6&1,v[2]>>5&1,v[3]>>7,v[3]>>6&1,v[3]>>5&1];
 if(on(4,5)){g|=x[0]<<6;b|=x[2]<<6}if(on(1,3,4,5)){g|=x[1]<<5;b|=x[3]<<5}if(!on(1))s|=x[6]<<5;if(on(0,2,3,5))s|=x[5]<<6;if(on(2)){s|=x[4]<<7;r|=x[3]<<6}else r|=x[4]<<6;if(on(4))r|=x[5]<<7;if(on(0,1,2,3))r|=x[2]<<7;if(on(0,2))r|=x[1]<<8|x[0]<<9;if(on(1,3))r|=x[0]<<8;if(on(1))r|=x[6]<<9|x[5]<<10;if(on(0))r|=x[3]<<10;
 const k=2**[1,1,2,3,4,5][mode];r*=k;g*=k;b*=k;s*=k;if(mode!==5){g=r-g;b=r-b}const hi=[r,g,b],lo=[r-s,g-s,b-s];if(major)for(const c of [hi,lo])[c[0],c[major]]=[c[major],c[0]];return[lo.map(cut),hi.map(cut)]}
function ends(mode,v){const H=(lo,hi,a=[0x780,0x780])=>({c:[[...lo,a[0]],[...hi,a[1]]].map(c=>c.map(x=>x*16)),hdr:[1,1,1,1]}),L=(a,b)=>({c:[a,b].map(c=>c.map(x=>byte(x)*257)),hdr:[0,0,0,0]});
 const moved=(a,b)=>{b=b>>1|a&128;a=a>>1&63;return[a>=32?a-64:a,b]},sum=(...i)=>i.reduce((n,k)=>n+v[k],0),blue=c=>[c[0]+c[2]>>1,c[1]+c[2]>>1,c[2],c[3]];
 switch(mode){case 0:return L([v[0],v[0],v[0],255],[v[1],v[1],v[1],255]);case 1:{const a=v[0]>>2|v[1]&192,b=Math.min(a+(v[1]&63),255);return L([a,a,a,255],[b,b,b,255])}
  case 2:{const [a,b]=v[1]>=v[0]?[v[0]<<4,v[1]<<4]:[(v[1]<<4)+8,(v[0]<<4)-8];return H([a,a,a],[b,b,b])}
  case 3:{const [a,d]=v[0]&128?[(v[1]&224)<<4|(v[0]&127)<<2,(v[1]&31)<<2]:[(v[1]&240)<<4|(v[0]&127)<<1,(v[1]&15)<<1],b=Math.min(a+d,4095);return H([a,a,a],[b,b,b])}
  case 4:return L([v[0],v[0],v[0],v[2]],[v[1],v[1],v[1],v[3]]);case 5:{const [d,a]=moved(v[1],v[0]),[e,g]=moved(v[3],v[2]);return L([a,a,a,g],[a+d,a+d,a+d,g+e])}
  case 6:return L([v[0]*v[3]>>8,v[1]*v[3]>>8,v[2]*v[3]>>8,255],[v[0],v[1],v[2],255]);case 7:return H(...rgb7(v));
  case 8:case 12:{const a=[v[0],v[2],v[4],mode===12?v[6]:255],b=[v[1],v[3],v[5],mode===12?v[7]:255];return sum(1,3,5)>=sum(0,2,4)?L(a,b):L(blue(b),blue(a))}
  case 9:case 13:{const p=[0,2,4,6].map(i=>i<v.length?moved(v[i+1],v[i]):[0,255]),a=p.map(x=>x[1]),b=p.map(x=>x[0]+x[1]);return p[0][0]+p[1][0]+p[2][0]>=0?L(a,b):L(blue(b),blue(a))}
  case 10:return L([v[0]*v[3]>>8,v[1]*v[3]>>8,v[2]*v[3]>>8,v[4]],[v[0],v[1],v[2],v[5]]);case 11:return H(...rgb11(v));
  case 14:{const e=H(...rgb11(v));e.c[0][3]=v[6]*257;e.c[1][3]=v[7]*257;e.hdr[3]=0;return e}
  default:{let a=v[6]&127,b=v[7]&127;const m=v[6]>>7|(v[7]>>7)<<1;if(m===3){a<<=5;b<<=5}else{a|=b<<m+1&0x780;b&=63>>m;b=(b^32>>m)-(32>>m);a<<=4-m;b=cut(b*2**(4-m)+a)}return H(...rgb11(v),[a,b])}}}
const floored=(c)=>{if(c===65535)return 0x3c00;if(!c)return 0;let e=0;while(c<2**(15-e)&&e<14)e++;const f=c/2**16*2**(e+1);return f>=1?14-e<<10|Math.floor((f-1)*1024):Math.floor(c/65536*2**24)};
const half=(c,hdr)=>{if(!hdr)return floored(c);const E=c>>11,M=c&2047,m=M<512?3*M:M>=1536?5*M-2048:4*M-512;return Math.min(0x7bff,(E<<10)+(m>>3))};
/** Any block of 4 x 4 pixels in the HDR profile: [r, g, b, a] of each */
export function astcHdr(b,at){const v=at128(b,at),m=bits(v,0,11);
 if((m&511)===508){if(bits(v,10,2)!==3)return null;const s=[12,25,38,51].map(k=>bits(v,k,13));if(!s.every(x=>x===8191)&&(s[0]>=s[1]||s[2]>=s[3]))return null;const c=[64,80,96,112].map(k=>bits(v,k,16));if(m>>9&1&&c.some(x=>(x&0x7c00)===0x7c00))return null;return Array.from({length:16},()=>m>>9&1?c:c.map(floored))}
 const A=m>>5&3,B=m>>7&3;let w,h,R,H=m>>9&1,D=m>>10&1;
 if(m&3){R=(m>>1&1)<<2|(m&1)<<1|m>>4&1;const k=m>>2&3;[w,h]=k===0?[B+4,A+2]:k===1?[B+8,A+2]:k===2?[A+2,B+8]:B&2?[(B&1)+2,A+2]:[A+2,(B&1)+6]}
 else{R=(m>>3&1)<<2|(m>>2&1)<<1|m>>4&1;if(!(m&15)||(m>>6&7)===7)return null;if(B===0)[w,h]=[12,A+2];else if(B===1)[w,h]=[A+2,12];else if(B===3){if(A>1)return null;[w,h]=A?[10,6]:[6,10]}else{[w,h]=[A+6,(m>>9&3)+6];H=D=0}}
 if(R<2||w>4||h>4)return null;const wr=RANGE[(R-2)+H*6],count=w*h*(D+1),wl=long(count,wr);if(count>64||wl<24||wl>96)return null;
 const n=bits(v,11,2)+1;if(n===4&&D)return null;let from=17,modes,top=128-wl;
 if(n===1)modes=[bits(v,13,4)];else{from=29;const c=bits(v,23,6);if(!(c&3))modes=Array(n).fill(c>>2);else{const extra=3*n-4;top-=extra;const all=c|bits(v,top,extra)<<6;modes=Array.from({length:n},(_,i)=>(c&3)-1+(all>>2+i&1)<<2|all>>2+n+2*i&3)}}
 let plane=-1;if(D){top-=2;plane=bits(v,top,2)}
 const values=modes.reduce((s,x)=>s+((x>>2)+1)*2,0);if(values>18)return null;const cr=[...RANGE].reverse().find(r=>long(values,r)<=top-from);if(!cr||cr[0]<6)return null;
 const c=numbers(v,from,values,cr).map(x=>color(x,cr)),W=numbers(mirrored(v),0,count,wr).map(x=>weight(x,wr));let k=0;const e=modes.map(x=>{const q=((x>>2)+1)*2,r=ends(x,c.slice(k,k+q));k+=q;return r});
 return Array.from({length:16},(_,i)=>{const x=i&3,y=i>>2,S=342*x*(w-1)+32>>6,T=342*y*(h-1)+32>>6,fs=S&15,ft=T&15,w11=fs*ft+8>>4,g=(p)=>{const o=(a,b,q)=>q?W[(((T>>4)+b)*w+(S>>4)+a)*(D+1)+p]*q:0;return o(0,0,16-fs-ft+w11)+o(1,0,fs-w11)+o(0,1,ft-w11)+o(1,1,w11)+8>>4};
  const q=e[n>1?partition(bits(v,13,10),x,y,n):0],ws=[g(0),D?g(1):0];return[0,1,2,3].map(j=>{const t=ws[j===plane?1:0];return half(Math.floor((q.c[0][j]*(64-t)+q.c[1][j]*t+32)/64),q.hdr[j])})})}

// ---- BC6H, 21. How many bits the first end and the differences have, and where they are: w, x, y, z are the four ends
const F=(code,w,d,s)=>({code,w,d,s});
const MODES=[F(0,10,[5,5,5],"gy4 by4 bz4 rw9:0 gw9:0 bw9:0 rx4:0 gz4 gy3:0 gx4:0 bz0 gz3:0 bx4:0 bz1 by3:0 ry4:0 bz2 rz4:0 bz3"),F(1,7,[6,6,6],"gy5 gz4 gz5 rw6:0 bz0 bz1 by4 gw6:0 by5 bz2 gy4 bw6:0 bz3 bz5 bz4 rx5:0 gy3:0 gx5:0 gz3:0 bx5:0 by3:0 ry5:0 rz5:0"),
 F(2,11,[5,4,4],"rw9:0 gw9:0 bw9:0 rx4:0 rw10 gy3:0 gx3:0 gw10 bz0 gz3:0 bx3:0 bw10 bz1 by3:0 ry4:0 bz2 rz4:0 bz3"),F(6,11,[4,5,4],"rw9:0 gw9:0 bw9:0 rx3:0 rw10 gz4 gy3:0 gx4:0 gw10 gz3:0 bx3:0 bw10 bz1 by3:0 ry3:0 bz0 bz2 rz3:0 gy4 bz3"),
 F(10,11,[4,4,5],"rw9:0 gw9:0 bw9:0 rx3:0 rw10 by4 gy3:0 gx3:0 gw10 bz0 gz3:0 bx4:0 bw10 by3:0 ry3:0 bz1 bz2 rz3:0 bz4 bz3"),F(14,9,[5,5,5],"rw8:0 by4 gw8:0 gy4 bw8:0 bz4 rx4:0 gz4 gy3:0 gx4:0 bz0 gz3:0 bx4:0 bz1 by3:0 ry4:0 bz2 rz4:0 bz3"),
 F(18,8,[6,5,5],"rw7:0 gz4 by4 gw7:0 bz2 gy4 bw7:0 bz3 bz4 rx5:0 gy3:0 gx4:0 bz0 gz3:0 bx4:0 bz1 by3:0 ry5:0 rz5:0"),F(22,8,[5,6,5],"rw7:0 bz0 by4 gw7:0 gy5 gy4 bw7:0 gz5 bz4 rx4:0 gz4 gy3:0 gx5:0 gz3:0 bx4:0 bz1 by3:0 ry4:0 bz2 rz4:0 bz3"),
 F(26,8,[5,5,6],"rw7:0 bz1 by4 gw7:0 by5 gy4 bw7:0 bz5 bz4 rx4:0 gz4 gy3:0 gx4:0 bz0 gz3:0 bx5:0 by3:0 ry4:0 bz2 rz4:0 bz3"),F(30,6,[6,6,6],"rw5:0 gz4 bz0 bz1 by4 gw5:0 gy5 by5 bz2 gy4 bw5:0 gz5 bz3 bz5 bz4 rx5:0 gy3:0 gx5:0 gz3:0 bx5:0 by3:0 ry5:0 rz5:0"),
 F(3,10,[10,10,10],"rw9:0 gw9:0 bw9:0 rx9:0 gx9:0 bx9:0"),F(7,11,[9,9,9],"rw9:0 gw9:0 bw9:0 rx8:0 rw10 gx8:0 gw10 bx8:0 bw10"),F(11,12,[8,8,8],"rw9:0 gw9:0 bw9:0 rx7:0 rw10:11 gx7:0 gw10:11 bx7:0 bw10:11"),F(15,16,[4,4,4],"rw9:0 gw9:0 bw9:0 rx3:0 rw10:15 gx3:0 gw10:15 bx3:0 bw10:15")];
// the first 32 patterns of BC7 with two regions, and the second anchor
const TWO="cccc 8888 eeee ecc8 c880 feec fec8 ec80 c800 ffec fe80 e800 ffe8 ff00 fff0 f000 f710 008e 7100 08ce 008c 7310 3100 8cce 088c 3110 6666 366c 17e8 0ff0 718e 399c".split(" ").map(x=>parseInt(x,16)),ANCHOR=[15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,2,8,2,2,8,8,15,2,8,2,2,8,8,2,2];
/** [r, g, b] of each pixel. Never null, because what isn't allowed is black. snorm: the signed format */
export function bc6h(b,at,snorm=false){const v=at128(b,at),code=bits(v,0,2)<2?bits(v,0,2):bits(v,0,5),k=MODES.findIndex(m=>m.code===code);if(k<0)return Array.from({length:16},()=>[0,0,0]);const m=MODES[k],e={};let p=code<2?2:5;
 for(const t of m.s.split(" ")){const n=t.slice(0,2),[a,z=a]=t.slice(2).split(":").map(Number),to=t.includes(":")?z:a;for(let i=to;;i+=a>to?1:-1){// "9:0": bit 0 comes first. "10:15": bit 15 does
   e[n]=(e[n]??0)|bits(v,p++,1)<<i;if(i===a)break}}
 const two=k<10,same=k===9||k===10,wrap=2**m.w,E=["w","x",...two?["y","z"]:[]].map((s,j)=>["r","g","b"].map((c,i)=>{let x=e[c+s]??0;if(j&&!same){x=(signed(x,m.d[i])+e[c+"w"]+wrap)%wrap}if(snorm&&x>=wrap/2)x-=wrap;return x}));
 const wide=x=>{if(!snorm)return m.w>=15||!x?x:x===wrap-1?65535:x*65536+32768>>>m.w;if(m.w>=16)return x;const a=Math.abs(x),y=!a?0:a>=wrap/2-1?32767:a*32768+16384>>>m.w-1;return x<0?-y:y},U=E.map(c=>c.map(wide)),id=two?bits(v,p,5):0;if(two)p+=5;
 const W=two?[0,9,18,27,37,46,55,64]:[0,4,9,13,17,21,26,30,34,38,43,47,51,55,60,64],n=two?3:4;
 return Array.from({length:16},(_,i)=>{const r=two?TWO[id]>>i&1:0,short=i===0||two&&i===ANCHOR[id],w=W[bits(v,p,short?n-1:n)];p+=short?n-1:n;return[0,1,2].map(c=>{const x=Math.floor((U[r*2][c]*(64-w)+U[r*2+1][c]*w+32)/64);if(!snorm)return x*31>>6;return x<0?32768|-x*31>>5:x*31>>5})})}
export const number=h=>{const e=h>>10&31,m=h&1023,x=e?2**(e-15)*(1+m/1024):m*2**-24;return h&32768?-x:x};
