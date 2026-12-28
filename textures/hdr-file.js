// Headers of high dynamic range files: Radiance .hdr and OpenEXR
const text=(b,from,to)=>String.fromCharCode(...b.subarray(from,to));
/** Bytes -> {kind: "rgbe", W, H, at} or {kind: "exr", W, H, rows, compression, channels, chunks: [from, to, first row, rows ...]}. Throws for what the decoder can't read. */
export function parseHdr(b){if(b[0]===0x23)return radiance(b);try{return exr(b)}catch(e){throw e instanceof RangeError?Error("EXR file ends early"):e}}

function radiance(b){let p=0;const line=()=>{const s=p;while(p<b.length&&b[p]!==10)p++;if(p>=b.length||p-s>4096)throw Error("malformed HDR");return text(b,s,p++)};
 line();for(let l;(l=line().trim());)if(/^FORMAT=/.test(l)&&l!=="FORMAT=32-bit_rle_rgbe")throw Error("HDR: "+l);
 const m=/^-Y (\d+) \+X (\d+)\s*$/.exec(line());if(!m)throw Error("HDR with rotated or mirrored rows");if(!(+m[1]>0&&+m[2]>0&&m[1]<=65536&&m[2]<=65536))throw Error("malformed HDR");return{kind:"rgbe",W:+m[2],H:+m[1],at:p}}

// rows per chunk by compression: none, RLE, ZIPS, ZIP, PIZ. PXR24, B44 and DWA are not supported
const ROWS=[1,1,1,16,32],KIND=[0,1,2,2,4];
function exr(b){const v=new DataView(b.buffer,b.byteOffset,b.byteLength),flags=v.getUint32(4,true);if((flags&255)!==2||flags&0x1a00)throw Error("tiled, deep and multi-part EXR files are not supported");
 let p=8;const string=()=>{const s=p;while(b[p])p++;return text(b,s,p++)},a={};
 while(b[p]){const name=string();string();const n=v.getInt32(p,true);p+=4;if(n<0||p+n>b.length)throw Error("malformed EXR");a[name]=p;p+=n}p++;
 if(!a.channels||!a.dataWindow)throw Error("malformed EXR");const [x0,y0,x1,y1]=[0,4,8,12].map(i=>v.getInt32(a.dataWindow+i,true)),W=x1-x0+1,H=y1-y0+1,c=b[a.compression],rows=ROWS[c];if(!rows)throw Error("EXR compression "+["","","","","","PXR24","B44","B44A","DWAA","DWAB"][c]+" is not supported");
 if(!(W>0&&H>0&&W<=65536&&H<=65536))throw Error("malformed EXR");
 const list=[];const table=p;for(p=a.channels;b[p];p+=16){const name=string();if(v.getInt32(p+8,true)!==1||v.getInt32(p+12,true)!==1)throw Error("EXR with subsampled channels");list.push([v.getInt32(p,true),name])}
 const has=n=>list.some(x=>x[1]===n),grey=!has("G")&&has("Y");if(!grey&&!["R","G","B"].every(has))throw Error("EXR without R, G and B");
 const channels=new Uint32Array(list.flatMap(([type,n])=>[type,grey?(n==="Y"?0:3):n.length===1&&"RGB".includes(n)?"RGB".indexOf(n):3])),chunks=[];
 const N=Math.ceil(H/rows);if(table+N*8>b.length)throw Error("malformed EXR");
 for(let i=0;i<N;i++){const at=v.getUint32(table+i*8,true)+v.getUint32(table+i*8+4,true)*2**32;if(at+8>b.length)throw Error("EXR file ends early");const y=v.getInt32(at,true)-y0,n=v.getUint32(at+4,true);if(y<0||y>=H||y%rows||at+8+n>b.length)throw Error("malformed EXR");chunks.push([at+8,at+8+n,y,Math.min(rows,H-y)])}
 return{kind:"exr",W,H,rows,compression:KIND[c],channels,grey,chunks}}
