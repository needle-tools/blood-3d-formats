// PNG on the worker pool: inflate and row filters. One worker does one image: parts of a stream can only be found by trying, and the filters need the whole image anyway
export function createInflater({memory,call,lease,give,start}){
 // the data chunks, joined
 const gather=j=>{const o=new Uint8Array(j.size);let p=0;for(const c of j.idat){o.set(c,p);p+=c.length}return o};
 return{
  /** parsePng() result -> calls put(y, bytes, rows) with rows of pixels as they finish: every `strip` rows, or all at once without it. pack: in packed blocks */
  async inflate(j,put,pack=false,strip=0){await start();const w=await lease((j.priority??0)*1e12+j.raw*.3+j.size);try{// a file that is ours goes to the worker as it is, which saves a copy here
   const z=j.own??gather(j),cuts=j.own&&j.idat.flatMap(c=>{const a=c.byteOffset-z.byteOffset;return[a,a+c.length]}),n=strip?Math.ceil(j.H/strip):1,need=Math.ceil(j.raw/n*(pack?1.15:1)),into=Array.from({length:n},()=>memory(need)).filter(Boolean);
   // less than 8 bits per pixel: for the worker, a pixel is a byte
   const r=await call(w,{op:"inflate",into:strip?into:into[0],z,cuts,bytes:j.size,size:j.raw,w:j.low?j.row:j.W,h:j.H,bpp:j.bpp,pack,strip},[z.buffer,...into],x=>put(x.y,x.b,x.rows));if(!strip)put(0,r,j.H)}finally{give(w)}}}}
