// KTX2 files: what is in one, and its levels as blocks for the GPU, from a worker. decoders/ktx2 does the work. Needs no WebGPU
const MARK=[0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a],[BC7,ASTC,ETC2,ETC2_ALPHA,UASTC,ETC1S,ASTC_HDR,BC6H,BC6H_SIGNED,RGBA16F,RGB9E5]=[1,2,3,4,5,6,7,8,9,10,11];
export const isKtx2=b=>b.length>=12&&MARK.every((x,i)=>b[i]===x);
/** From the first bytes of a file: its size, how many levels it has, kind: what its blocks are, alpha: whether it has any, faces: 6 for a cube map,
 *  hdr: whether it holds light, srgb: whether it holds colors for the eye */
export function parseKtx2(b){const bad=()=>{throw Error("malformed KTX2")},v=new DataView(b.buffer,b.byteOffset,b.byteLength),u=p=>v.getUint32(p,true);if(!isKtx2(b)||b.length<104)bad();
 const format=u(12),W=u(20),H=u(24),levels=Math.max(1,u(40)),scheme=u(44),at=u(48);if(!W||!H||W>16384||H>16384||Math.max(W,H)>>levels-1===0||levels>15)bad();
 const faces=u(36);if(u(28)||u(32)>1||faces!==1&&faces!==6)throw Error("this KTX2 file is neither a single picture nor a cube map");if(faces===6&&W!==H||at+44>b.length)bad();
 const model=b[at+12],samples=(v.getUint16(at+10,true)-24)/16|0,kind=format?{37:0,43:0,145:BC7,146:BC7,157:ASTC,158:ASTC,147:ETC2,148:ETC2,151:ETC2_ALPHA,152:ETC2_ALPHA,1000066000:ASTC_HDR,143:BC6H,144:BC6H_SIGNED,97:RGBA16F}[format]:model===166&&scheme!==1?UASTC:model===163&&scheme===1?ETC1S:undefined;
 if(kind===undefined||scheme>3)throw Error("this KTX2 file holds a format that isn't supported");
 // ETC1S has a second picture for alpha, or for green
 const second=kind===ETC1S&&samples>1&&at+48<=b.length?b[at+47]&15:0;return{W,H,levels,kind,faces,hdr:kind>=ASTC_HDR,srgb:b[at+14]===2,green:second===4,alpha:kind===ETC1S?second===15:kind===UASTC?(b[at+31]&15)===3:kind!==ETC2&&kind<ASTC_HDR}}
/** What a file becomes on a GPU that has {bc7, astc, etc2, bc6h, astcHdr}: the least work and the best picture first. UASTC is ASTC in other words, ETC1S is ETC2, UASTC HDR
 *  is ASTC HDR. null: pixels. any: the GPU takes compressed textures whose sides aren't multiples of 4 */
export function ktx2Target({W,H,kind,green,hdr},has,any=false){if(kind===0||(W|H)&3&&kind>=UASTC&&!(hdr&&any)||green)return null;
 if(hdr)return(kind===ASTC_HDR?["astcHdr","bc6h"]:["bc6h","astcHdr"]).find(f=>has[f])??null;
 const t={[UASTC]:["astc","bc7"],[ETC1S]:["etc2","bc7"],[BC7]:["bc7"],[ASTC]:["astc"]}[kind]??["etc2"],to=t.find(f=>has[f]);if(!to&&kind<UASTC)throw Error("this GPU can't use the "+t[0].toUpperCase()+" blocks of this KTX2 file");return to??null}
const CODE={bc7:BC7,astc:ASTC,etc2:ETC2,bc6h:BC6H,astcHdr:ASTC_HDR,float:RGBA16F};
/** to: from ktx2Target, or "float" for HDR as half floats. {levels: [{data, width, height, row: bytes from one row of blocks or pixels to the next}], alpha: whether the blocks have any, half,
 *  buffer, signed: whether BC6H has negative numbers}. The faces of a cube map lie one after the other in data. Pixels have sides rounded up to multiples of 4, HDR ones are RGB9E5.
 *  half: blocks per row, for level 1 as pixels too. own: the bytes may be given away */
export async function readKtx2(pool,bytes,info,{to=null,srgb=false,alpha=true,mips=true,half=0,own=false}={}){const {W,H,kind,faces,hdr}=info,a=info.alpha&&(alpha||kind!==ETC1S||!to),S=to==="etc2"&&!a?8:16,blocks=to&&to!=="float",signed=to==="bc6h"&&kind===BC6H_SIGNED,B=to==="float"?8:4,whole=!kind||kind===RGBA16F,levels=[];let size=0;
 for(let l=0;l<info.levels;l++){const width=Math.max(1,W>>l),height=Math.max(1,H>>l),bw=width+3>>2,bh=height+3>>2,row=blocks?bw*S:(whole?width:bw*4)*B,n=row*(blocks?bh:whole?height:bh*4)*faces;levels.push({width,height,row,at:size,n});size+=n}
 const z=own?bytes:bytes.slice(),r=await pool.run({op:"ktx2",z,to:signed?BC6H_SIGNED:CODE[to]??(hdr?RGB9E5:0),flags:+srgb|(a||!info.alpha?0:2),size,half:half&&{stride:half,size:half*((H>>1)+3>>2)*64},hint:size},[z.buffer],W*H*faces/8);
 return{levels:levels.slice(0,mips?undefined:1).map(({width,height,row,at,n})=>({data:r.b.subarray(at,at+n),width,height,row})),alpha:a,half:r.half,buffer:r.b.buffer,signed}}

/** Whether a file is a prefiltered environment: "cube" as three.js uses them since r187, "atlas" as before (one picture with all faces and sizes), or null */
export function environmentLayout({W,H,levels,faces,hdr}){const two=n=>n>=16&&!(n&n-1);return!hdr?null:faces===6?two(W)&&W>>levels-1===8?"cube":null:!(H&3)&&two(H/4)&&W===3*Math.max(H/4,112)?"atlas":null}
/** A prefiltered environment in another layout: "cube", "atlas", or "flat", see decoders/ktx2/environment.blood. to: "bc6h", "astcHdr", "float", or null for RGB9E5.
 *  {levels: as from readKtx2, size: of the largest faces, buffer} */
export async function readEnvironment(pool,bytes,info,{layout,to=null,own=false}){const size=info.faces===6?info.W:info.H/4,B=to==="float"?8:to?0:4,levels=[];let all=0;
 for(let l=0;l<(layout==="atlas"?1:Math.log2(size)-2);l++){const s=size>>l,width=layout==="atlas"?3*Math.max(s,112):layout==="flat"?s*1.25:s,high=layout==="atlas"?s*4:width*6,row=B?width*B:Math.ceil(width/4)*16,n=row*(B?high:Math.ceil(high/4));levels.push({width,height:layout==="cube"?s:high,row,at:all,n});all+=n}
 const z=own?bytes:bytes.slice(),r=await pool.run({op:"ktx2",z,layout:["cube","flat","atlas"].indexOf(layout),to:CODE[to]??RGB9E5,size:all,hint:all},[z.buffer],all/4);
 return{levels:levels.map(({at,n,...l})=>({data:r.b.subarray(at,at+n),...l})),size,buffer:r.b.buffer}}
