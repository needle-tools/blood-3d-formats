// KTX2 files: what is in one, and its levels as blocks for the GPU, from a worker. decoders/ktx2 does the work. Needs no WebGPU
const MARK=[0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a],[BC7,ASTC,ETC2,ETC2_ALPHA,UASTC,ETC1S]=[1,2,3,4,5,6];
export const isKtx2=b=>b.length>=12&&MARK.every((x,i)=>b[i]===x);
/** From the first bytes of a file: its size, how many levels it has, kind: what its blocks are, alpha: whether it has any */
export function parseKtx2(b){const bad=()=>{throw Error("malformed KTX2")},v=new DataView(b.buffer,b.byteOffset,b.byteLength),u=p=>v.getUint32(p,true);if(!isKtx2(b)||b.length<104)bad();
 const format=u(12),W=u(20),H=u(24),levels=Math.max(1,u(40)),scheme=u(44),at=u(48);if(!W||!H||W>16384||H>16384||Math.max(W,H)>>levels-1===0||levels>15)bad();
 if(u(28)||u(32)>1||u(36)!==1)throw Error("this KTX2 file isn't a single picture");if(at+44>b.length)bad();
 const model=b[at+12],samples=(v.getUint16(at+10,true)-24)/16|0,kind=format?{37:0,43:0,145:BC7,146:BC7,157:ASTC,158:ASTC,147:ETC2,148:ETC2,151:ETC2_ALPHA,152:ETC2_ALPHA}[format]:model===166&&scheme!==1?UASTC:model===163&&scheme===1?ETC1S:undefined;
 if(kind===undefined||scheme>3)throw Error("this KTX2 file holds a format that isn't supported");
 // ETC1S has a second picture for alpha, or for green
 const second=kind===ETC1S&&samples>1&&at+48<=b.length?b[at+47]&15:0;return{W,H,levels,kind,green:second===4,alpha:kind===ETC1S?second===15:kind===UASTC?(b[at+31]&15)===3:kind!==ETC2}}
/** What a file becomes on a GPU that has {bc7, astc, etc2}: the least work and the best picture first. UASTC is ASTC in other words, ETC1S is ETC2. null: pixels */
export function ktx2Target({W,H,kind,green},has){if(kind===0||(W|H)&3&&kind>=UASTC||green)return null;
 const t={[UASTC]:["astc","bc7"],[ETC1S]:["etc2","bc7"],[BC7]:["bc7"],[ASTC]:["astc"]}[kind]??["etc2"],to=t.find(f=>has[f]);if(!to&&kind<UASTC)throw Error("this GPU can't use the "+t[0].toUpperCase()+" blocks of this KTX2 file");return to??null}
const CODE={bc7:BC7,astc:ASTC,etc2:ETC2};
/** to: from ktx2Target. {levels: [{data, width, height, row: bytes from one row of blocks or pixels to the next}], alpha: whether the blocks have any, half, buffer}.
 *  Pixels have sides rounded up to multiples of 4. half: blocks per row, for level 1 as pixels too. own: the bytes may be given away */
export async function readKtx2(pool,bytes,info,{to=null,srgb=false,alpha=true,mips=true,half=0,own=false}={}){const {W,H,kind}=info,a=info.alpha&&(alpha||kind!==ETC1S||!to),S=to==="etc2"&&!a?8:16,levels=[];let size=0;
 for(let l=0;l<info.levels;l++){const width=Math.max(1,W>>l),height=Math.max(1,H>>l),bw=width+3>>2,bh=height+3>>2,row=to?bw*S:kind?bw*16:width*4,n=row*(to?bh:kind?bh*4:height);levels.push({width,height,row,at:size,n});size+=n}
 const z=own?bytes:bytes.slice(),r=await pool.run({op:"ktx2",z,to:CODE[to]??0,flags:+srgb|(a||!info.alpha?0:2),size,half:half&&{stride:half,size:half*((H>>1)+3>>2)*64},hint:size},[z.buffer],W*H/8);
 return{levels:levels.slice(0,mips?undefined:1).map(({width,height,row,at,n})=>({data:r.b.subarray(at,at+n),width,height,row})),alpha:a,half:r.half,buffer:r.b.buffer}}
