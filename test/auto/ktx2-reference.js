// Slow decoders of single blocks, written straight from the Khronos Data Format Specification 1.4, to test decoders/ktx2 against. Bits are BigInt.
// Each takes the bytes and where the block starts, and gives 16 pixels, row by row.
// partitions of the blocks, a digit for each pixel. Data Format Specification 1.4: u2, u3, u7 for UASTC (sections 23), bc2, bc3 and the anchors a2, a32, a33 for BC7 (section 20.1)
const P_=x=>x.split(" ").map(p=>Array.from(p,c=>parseInt(c,16))),N_=x=>Array.from(x,c=>parseInt(c,16));
const T={
 a2:N_("fffffffffffffffff282288f28228822ff6828ff28222ff66268ff22fffff22f"),
 a32:N_("33ff83ff88666533338f336a588685ff8f356a8ff3f5ffff3f55585a5a8dfc33"),
 a33:N_("f883ff38fffffff8f8f3f8f83f6affa8f3faa89a6f8f3668f3ffffffffff3ff8"),
 bc2:P_("0011001100110011 0001000100010001 0111011101110111 0001001100110111 0000000100010011 0011011101111111 0001001101111111 0000000100110111 0000000000010011 0011011111111111 0000000101111111 0000000000010111 0001011111111111 0000000011111111 0000111111111111 0000000000001111 0000100011101111 0111000100000000 0000000010001110 0111001100010000 0011000100000000 0000100011001110 0000000010001100 0111001100110001 0011000100010000 0000100010001100 0110011001100110 0011011001101100 0001011111101000 0000111111110000 0111000110001110 0011100110011100 0101010101010101 0000111100001111 0101101001011010 0011001111001100 0011110000111100 0101010110101010 0110100101101001 0101101010100101 0111001111001110 0001001111001000 0011001001001100 0011101111011100 0110100110010110 0011110011000011 0110011010011001 0000011001100000 0100111001000000 0010011100100000 0000001001110010 0000010011100100 0110110010010011 0011011011001001 0110001110011100 0011100111000110 0110110011001001 0110001100111001 0111111010000001 0001100011100111 0000111100110011 0011001111110000 0010001011101110 0100010001110111"),
 bc3:P_("0011001102212222 0001001122112221 0000200122112211 0222002200110111 0000000011221122 0011001100220022 0022002211111111 0011001122112211 0000000011112222 0000111111112222 0000111122222222 0012001200120012 0112011201120112 0122012201220122 0011011211221222 0011200122002220 0001001101121122 0111001120012200 0000112211221122 0022002200221111 0111011102220222 0001000122212221 0000001101220122 0000110022102210 0122012200110000 0012001211222222 0110122112210110 0000011012211221 0022110211020022 0110011020022222 0011012201220011 0000200022112221 0000000211221222 0222002200120011 0011001200220222 0120012001200120 0000111122220000 0120120120120120 0120201212010120 0011220011220011 0011112222000011 0101010122222222 0000000021212121 0022112200221122 0022001100220011 0220122102201221 0101222222220101 0000212121212121 0101010101012222 0222011102220111 0002111200021112 0000211221122112 0222011101110222 0002111211120002 0110011001102222 0000000021122112 0110011022222222 0022001100110022 0022112211220022 0000000000002112 0002000100020001 0222122202221222 0101222222222222 0111201122012220"),
 u2:P_("0011001100110011 0001000100010001 1000100010001000 0001001100110111 1111111011101100 0011011101111111 1110110010000000 1111111011001000 0000000000010011 1100100000000000 0000000101111111 1111111111101000 1110100000000000 1111111100000000 0000111111111111 1111111111110000 1000111011111111 1111111101110001 0111001100010000 0011000100000000 0000100011001110 1111111101110011 1000110011001110 0011000100010000 1111011101110011 0110011001100110 1111000000001111 1010101010101010 1111000011110000 1001001101101100"),
 u3:P_("0000000011221122 1111111100002222 1111000000002222 1111222200000000 1120112011201120 0112011201120112 0211021102110211 2000200021112111 2012201220122012 1111000022221111 0022001100110022"),
 u7:P_("0000111100000000 0010001000100010 1100110010000000 0000000100110011 1111111100001111 0100010001000100 0001001111111111 0111001100110011 1100000000111100 0111011100000000 0000000011101110 1100000000001100 0111001100000000 0000000111111111 1111111111110110 1100110011001000 1111111110001000 0011011011001000 1111011100000000"),
};
const big=(b,o)=>{let v=0n;for(let i=15;i>=0;i--)v=v<<8n|BigInt(b[o+i]);return v};
const rd=v=>{let p=0;const f=n=>{const r=Number(v>>BigInt(p)&((1n<<BigInt(n))-1n));p+=n;return r};f.at=x=>{if(x!==undefined)p=x;return p};return f};
const W=n=>Array.from({length:1<<n},(_,i)=>{if(n===1)return i*64;let u=n===2?i|i<<2|i<<4:n===3?i|i<<3:n===4?i<<2|i>>2:i<<1|i>>4;return u>32?u+1:u});
const WT=[0,1,2,3,4,5].map(n=>n?W(n):null);
// table 172
const unq=(v,bits,base)=>{const m=v&(1<<bits)-1;if(base===1){let r=0,s=8;while(s>0){s-=bits;r|=s>=0?m<<s:m>>-s}return r}const L=n=>m>>n&1,[a,b,c,d,e,f]=[0,1,2,3,4,5].map(L),A=a?511:0,D=v>>bits;const P=(...x)=>x.reduce((r,y)=>r<<1|y,0);
 const [B,C]=base===3?{1:[0,204],2:[P(b,0,0,0,b,0,b,b,0),93],3:[P(c,b,0,0,0,c,b,c,b),44],4:[P(d,c,b,0,0,0,d,c,b),22],5:[P(e,d,c,b,0,0,0,e,d),11],6:[P(f,e,d,c,b,0,0,0,f),5]}[bits]:{1:[0,113],2:[P(b,0,0,0,0,b,b,0,0),54],3:[P(c,b,0,0,0,0,c,b,c),26],4:[P(d,c,b,0,0,0,0,d,c),13],5:[P(e,d,c,b,0,0,0,0,e),6]}[bits];
 let u=D*C+B;u^=A;return A&0x80|u>>2};
export const MODE=[[1,4],[0x35,6],[0x1d,5],[3,5],[0x13,5],[0x0b,5],[0x1b,5],[7,5],[0x17,5],[0x0f,5],[2,3],[0,2],[6,3],[0x1f,5],[0x0d,5],[5,7],[0x15,6],[0x25,6],[9,4],[0x45,7]];
export const modeOf=v=>MODE.findIndex(([x,n])=>Number(v&((1n<<BigInt(n))-1n))===x);
const EB=[6,8,4,2,3,8,5,3,0,4,4,4,6,8,8,8,8,8,5],WB=[4,2,3,2,2,3,2,2,0,2,4,2,3,1,2,4,2,2,5];
const ERR=Array.from({length:16},()=>[255,0,255,255]);
/** null: digits that no encoder writes */
export function uastc(b,o,srgb=false){const v=big(b,o),m=modeOf(v);if(m<0||m===19)return ERR;const f=rd(v);f(MODE[m][1]);
 if(m===8){const c=[f(8),f(8),f(8),f(8)];return Array.from({length:16},()=>c)}
 const has=(...x)=>x.includes(m);f(1);if(m<8||m===9||m>12)f(1);f(1);f(1);f(3);f(3);if(m<10||m>12)f(5);if(m>8&&m<18){f(4);f(4)}
 let pat=0,sel=3,tab=null;if(m===3){pat=f(4);tab=T.u3}if(has(2,4,7,9,16)){pat=f(5);tab=m===7?T.u7:T.u2}if(has(6,11,13))sel=f(2);
 if(tab&&pat>=tab.length)return ERR;const P=tab?tab[pat]:Array(16).fill(0),S=Math.max(...P)+1,la=m>14&&m<18,al=m>8&&m<15,N=S*(la?4:al?8:6);
 const D=[];let base=1;if(has(0,3,10,11,12)){base=3;for(let n=N;n>0;n-=5){let e=f([0,2,0,5,0,8][Math.min(n,5)]);for(let i=0;i<5;i++){D.push(e%3);e=Math.floor(e/3)}if(e||D.length>N&&D.splice(N).some(Boolean))return null}}if(has(4,6,7)){base=5;for(let n=N;n>0;n-=3){let e=f(7);for(let i=0;i<3;i++){D.push(e%5);e=Math.floor(e/5)}if(e||D.length>N&&D.splice(N).some(Boolean))return null}}
 const E=Array.from({length:N},(_,i)=>unq((D[i]??0)<<EB[m]|f(EB[m]),EB[m],base));
 const anchor=Array.from({length:S},(_,s)=>P.indexOf(s)),dual=has(6,11,13,17),w=[[],[]];for(let i=0;i<16;i++)for(let p=0;p<=+dual;p++)w[p].push(f(WB[m]-+anchor.includes(i)));
 const X=x=>srgb?x<<8|0x80:x<<8|x;
 return P.map((s,i)=>[0,1,2,3].map(c=>{const n=N/S,j=la?(c===3?1:0):c,l=j*2<n?E[s*n+j*2]:255,h=j*2<n?E[s*n+j*2+1]:255,u=WT[WB[m]][w[dual&&c===sel?1:0][i]];return(X(l)*(64-u)+X(h)*u+32>>6)>>8}))}
// ASTC 4x4, only what is needed here, but read from the block mode like any other
const hash52=p=>{p>>>=0;const M=x=>x>>>0;p=M(p^p>>>15);p=M(p-(p<<17));p=M(p+(p<<7));p=M(p+(p<<4));p=M(p^p>>>5);p=M(p+(p<<16));p=M(p^p>>>7);p=M(p^p>>>3);p=M(p^p<<6);p=M(p^p>>>17);return p};
const part=(seed,x,y,n)=>{x*=2;y*=2;seed+=(n-1)*1024;const r=hash52(seed);let s=[0,4,8,12,16,20,24,28,18,22,26].map(k=>r>>>k&15);s.push((r>>>30|r<<2)&15);s=s.map(v=>v*v);let a,b;if(seed&1){a=seed&2?4:5;b=n===3?6:5}else{a=n===3?6:5;b=seed&2?4:5}s=s.map((v,i)=>i<8?v>>(i&1?b:a):v);
 const A=s[0]*x+s[1]*y+(r>>>14)&63,B=s[2]*x+s[3]*y+(r>>>10)&63,C=n<3?0:s[4]*x+s[5]*y+(r>>>6)&63;return A>=B&&A>=C?0:B>=C?1:2};
const trits=T=>{const B=(h,l)=>T>>l&(1<<h-l+1)-1;let C,t0,t1,t2,t3,t4;if(B(4,2)===7){C=B(7,5)<<2|B(1,0);t4=t3=2}else{C=B(4,0);if(B(6,5)===3){t4=2;t3=B(7,7)}else{t4=B(7,7);t3=B(6,5)}}const c=i=>C>>i&1;if((C&3)===3){t2=2;t1=c(4);t0=c(3)<<1|c(2)&~c(3)}else if((C>>2&3)===3){t2=2;t1=2;t0=C&3}else{t2=c(4);t1=C>>2&3;t0=c(1)<<1|c(0)&~c(1)}return[t0,t1,t2,t3,t4]};
const quints=Q=>{const q=i=>Q>>i&1,n=x=>1-x;let C,a,b,c;if((Q>>1&3)===3&&Q>>5===0){c=q(0)<<2|(q(4)&n(q(0)))<<1|q(3)&n(q(0));a=b=4}else{if((Q>>1&3)===3){c=4;C=(Q>>3&3)<<3|(~(Q>>5)&3)<<1|q(0)}else{c=Q>>5;C=Q&31}if((C&7)===5){b=4;a=C>>3}else{b=C>>3;a=C&7}}return[a,b,c]};
const RANGE=[[1,8],[3,6],[5,5],[1,7],[3,5],[5,4],[1,6],[3,4],[5,3],[1,5],[3,3],[5,2],[1,4],[3,2],[5,1],[1,3],[3,1]];
export function astc(b,o,srgb=false){const v=big(b,o),f=rd(v),mode=f(11);
 if((mode&511)===0x1fc){const x=Number(v&0xffffffffffffffffn&~511n);if(mode>>9&1||(mode>>10&1)!==1||Number(v>>11n&1n)!==1||(v>>12n&((1n<<52n)-1n))!==(1n<<52n)-1n)throw Error("void extent");return Array.from({length:16},()=>[0,1,2,3].map(c=>Number(v>>BigInt(64+c*16)&0xffffn)>>8))}
 // table 162: bits [1:0] of the mode not 0; width B+4, height A+2
 const lo=mode&3;if(!lo||(mode>>2&3)!==0)throw Error("mode "+mode);const R=(mode&3)<<1|mode>>4&1,A=mode>>5&3,Bw=mode>>7&3,H=mode>>9&1,Dp=mode>>10&1;if(Bw+4!==4||A+2!==4)throw Error("grid");
 const wb={2:[1],4:[2],7:[3]}[R]?.[0],wb2={4:4,7:5}[R],bits=H?wb2:wb;if(!bits)throw Error("weights "+R+H);
 const S=f(2)+1;let seed=0,cem;if(S===1)cem=f(4);else{seed=f(10);if(f(2))throw Error("cem");cem=f(4)}const cfg=(S===1?17:29)+(Dp?2:0),nw=16<<Dp,left=128-cfg-nw*bits,N=S*{8:6,12:8,4:4}[cem];
 const size=([base,n])=>(base===3?Math.ceil(N*8/5):base===5?Math.ceil(N*7/3):0)+N*n,[base,n]=RANGE.find(r=>size(r)<=left);
 const E=[];const cut=128-cfg-nw*bits;f.at(S===1?17:29);const end=f.at()+size([base,n]);const g=k=>{let r=0;for(let i=0;i<k;i++)if(f.at()<end)r|=f(1)<<i;return r};
 while(E.length<N){if(base===1)E.push(g(n));else if(base===3){const m0=g(n);let T=g(2);const m1=g(n);T|=g(2)<<2;const m2=g(n);T|=g(1)<<4;const m3=g(n);T|=g(2)<<5;const m4=g(n);T|=g(1)<<7;const t=trits(T);[m0,m1,m2,m3,m4].forEach((x,i)=>E.push(t[i]<<n|x))}else{const m0=g(n);let Q=g(3);const m1=g(n);Q|=g(2)<<3;const m2=g(n);Q|=g(2)<<5;const t=quints(Q);[m0,m1,m2].forEach((x,i)=>E.push(t[i]<<n|x))}}
 E.length=N;const U=E.map(x=>unq(x,n,base));const w=[];for(let i=0;i<nw;i++){let r=0;for(let k=0;k<bits;k++)r|=Number(v>>BigInt(127-i*bits-k)&1n)<<k;w.push(WT[bits][r])}
 const sel=Dp?Number(v>>BigInt(128-nw*bits-2)&3n):-1,X=x=>srgb?x<<8|0x80:x<<8|x;
 return Array.from({length:16},(_,i)=>{const s=S===1?0:part(seed,i&3,i>>2,S),k=N/S,e=U.slice(s*k,s*k+k);let a,c;if(cem===4){a=[e[0],e[0],e[0],e[2]];c=[e[1],e[1],e[1],e[3]]}else{const l=[e[0],e[2],e[4],cem===12?e[6]:255],h=[e[1],e[3],e[5],cem===12?e[7]:255];if(h[0]+h[1]+h[2]>=l[0]+l[1]+l[2]){a=l;c=h}else{const bc=x=>[x[0]+x[2]>>1,x[1]+x[2]>>1,x[2],x[3]];a=bc(h);c=bc(l)}}
  return a.map((l,j)=>{const u=w[Dp?i*2+(j===sel?1:0):i];return(X(l)*(64-u)+X(c[j])*u+32>>6)>>8})})}
// BC7
const NS=[3,2,3,2,1,1,1,2],PB=[4,6,6,6,0,0,0,6],RB=[0,0,0,0,2,2,0,0],IS=[0,0,0,0,1,0,0,0],CB=[4,6,5,7,5,7,7,5],AB=[0,0,0,0,6,8,7,5],EP=[1,0,0,1,0,0,1,1],SP=[0,1,0,0,0,0,0,0],I1=[3,3,2,2,2,2,4,2],I2=[0,0,0,0,3,2,0,0];
const BW={2:[0,21,43,64],3:[0,9,18,27,37,46,55,64],4:[0,4,9,13,17,21,26,30,34,38,43,47,51,55,60,64]};
const bitsOf=(b,o)=>{let p=0;return n=>{let r=0;for(let i=0;i<n;i++,p++)r|=(b[o+(p>>3)]>>(p&7)&1)<<i;return r}};
export function bc7(b,o){const f=bitsOf(b,o);let m=0;while(m<8&&!f(1))m++;if(m===8)return Array.from({length:16},()=>[0,0,0,0]);const n=NS[m],p=f(PB[m]),r=f(RB[m]),is=f(IS[m]),e=Array.from({length:n*2},()=>[0,0,0,255]);
 for(let c=0;c<3;c++)for(const x of e)x[c]=f(CB[m]);if(AB[m])for(const x of e)x[3]=f(AB[m]);let cb=CB[m],ab=AB[m];if(EP[m]){for(const x of e){const q=f(1);for(let c=0;c<(ab?4:3);c++)x[c]=x[c]<<1|q}cb++;if(ab)ab++}if(SP[m]){const q=[f(1),f(1)];e.forEach((x,i)=>{for(let c=0;c<3;c++)x[c]=x[c]<<1|q[i>>1]});cb++}
 for(const x of e){for(let c=0;c<3;c++){x[c]=x[c]<<8-cb;x[c]|=x[c]>>cb}if(ab){x[3]=x[3]<<8-ab;x[3]|=x[3]>>ab}}
 const P=n===1?Array(16).fill(0):n===2?T.bc2[p]:T.bc3[p],an=n===1?[0]:n===2?[0,T.a2[p]]:[0,T.a32[p],T.a33[p]];const a=[],c=[];for(let i=0;i<16;i++)a.push(f(I1[m]-+an.includes(i)));if(I2[m])for(let i=0;i<16;i++)c.push(f(I2[m]-+(i===0)));
 return P.map((s,i)=>{let wc=BW[I1[m]][a[i]],wa=wc;if(I2[m]){wa=BW[I2[m]][c[i]];if(is)[wc,wa]=[wa,wc]}const q=[0,1,2,3].map(k=>{const w=k===3?wa:wc;return(e[s*2][k]*(64-w)+e[s*2+1][k]*w+32)>>6});if(r)[q[3],q[r-1]]=[q[r-1],q[3]];return q})}
// ETC2 without its extra modes, and EAC alpha
const ETC=[[2,8],[5,17],[9,29],[13,42],[18,60],[24,80],[33,106],[47,183]],clamp=x=>x<0?0:x>255?255:x;
const EAC=[[-3,-6,-9,-15,2,5,8,14],[-3,-7,-10,-13,2,6,9,12],[-2,-5,-8,-13,1,4,7,12],[-2,-4,-6,-13,1,3,5,12],[-3,-6,-8,-12,2,5,7,11],[-3,-7,-9,-11,2,6,8,10],[-4,-7,-8,-11,3,6,7,10],[-3,-5,-8,-11,2,4,7,10],[-2,-6,-8,-10,1,5,7,9],[-2,-5,-8,-10,1,4,7,9],[-2,-4,-8,-10,1,3,7,9],[-2,-5,-7,-10,1,4,6,9],[-3,-4,-7,-10,2,3,6,9],[-1,-2,-3,-10,0,1,2,9],[-4,-6,-8,-9,3,5,7,8],[-3,-5,-7,-9,2,4,6,8]];
export function etc2(b,o,alpha){let v=0n;const at=alpha?o+8:o;for(let i=0;i<8;i++)v=v<<8n|BigInt(b[at+i]);const F=(h,l)=>Number(v>>BigInt(l)&((1n<<BigInt(h-l+1))-1n)),diff=F(33,33),flip=F(32,32);let c1,c2;
 if(diff){const x=[F(63,59),F(55,51),F(47,43)],d=[F(58,56),F(50,48),F(42,40)].map(q=>q>3?q-8:q),y=x.map((q,i)=>q+d[i]);if(y.some(q=>q<0||q>31))throw Error("other ETC2 mode");const e=q=>q<<3|q>>2;c1=x.map(e);c2=y.map(e)}else{c1=[F(63,60),F(55,52),F(47,44)].map(q=>q*17);c2=[F(59,56),F(51,48),F(43,40)].map(q=>q*17)}
 const t=[F(39,37),F(36,34)];let A=null;if(alpha){let a=0n;for(let i=0;i<8;i++)a=a<<8n|BigInt(b[o+i]);const G=(h,l)=>Number(a>>BigInt(l)&((1n<<BigInt(h-l+1))-1n)),base=G(63,56),mul=G(55,52),tab=EAC[G(51,48)];A=(x,y)=>{const i=x*4+y,k=G(47-i*3,45-i*3);return clamp(base+tab[k]*mul)}}
 return Array.from({length:16},(_,k)=>{const x=k&3,y=k>>2,i=x*4+y,s=flip?+(y>1):+(x>1),q=F(16+i,16+i)<<1|F(i,i),[a,bb]=ETC[t[s]],d=[a,bb,-a,-bb][q];return[...(s?c2:c1).map(c=>clamp(c+d)),A?A(x,y):255]})}
