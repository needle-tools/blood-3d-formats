// PNG inflate on the worker pool. A lone large image is split: each worker finds a block start by itself and decodes with
// placeholders for the history it doesn't know; the previous part's last 32 KB then fill them in.
const MIN_PART=160<<10,OVERRUN=256<<10,H=32768;
export function createInflater({memory,call,lease,give,start,free}){
 const gather=(j,a,b)=>{const o=new Uint8Array(b-a);let p=0;for(const c of j.idat){const s=Math.max(a,p),e=Math.min(b,p+c.length);if(s<e)o.set(c.subarray(s-p,e-p),s-a);p+=c.length;if(p>=b)break}return o};
 async function whole(j,put,flat,pack,strip){const w=await lease((j.priority??0)*1e12+j.raw*.3+j.size);try{// a file that is ours goes to the worker as it is, which saves a copy here
  const z=j.own??gather(j,0,j.size),cuts=j.own&&j.idat.flatMap(c=>{const a=c.byteOffset-z.byteOffset;return[a,a+c.length]});const n=strip?Math.ceil(j.H/strip):1,need=Math.ceil(j.raw/n*(pack?1.15:1)),into=Array.from({length:n},()=>memory(need)).filter(Boolean),m={op:"inflate",into:strip?into:into[0],z,cuts,bytes:j.size,size:j.raw,...(flat?{w:j.W,h:j.H,bpp:j.bpp,pack,strip}:{})},r=await call(w,m,[z.buffer,...into],x=>put(x.y,x.b,x.rows));if(!strip)put(0,r)}finally{give(w)}}
 async function split(j,P,put){const ws=await Promise.all(Array.from({length:P},()=>lease(1e12))),cut=k=>Math.floor(j.size*k/P);
  try{const parts=await Promise.allSettled(ws.map((w,k)=>{const a=cut(k),z=gather(j,a,k===P-1?j.size:Math.min(j.size,cut(k+1)+OVERRUN));return call(w,{op:"part",z,first:k?0:16,known:k?0:1,stop:k<P-1?(cut(k+1)-a)*8:0,cap:Math.min(j.raw,Math.ceil(j.raw/P*6)+(1<<20))},[z.buffer])}));
   let at=0,end=16,history=new Uint8Array(H);const jobs=[];
   for(let k=0;k<P;k++){const {value:r,status}=parts[k];if(status!=="fulfilled"||r.start+cut(k)*8!==end||!!r.ended!==(k===P-1)||at+r.units>j.raw){await Promise.allSettled(jobs);return null}end=r.end+cut(k)*8;
    const pre=at&3,last=k===P-1;jobs.push(call(ws[k],{op:"resolve",history,pre,last}).then((o=>bytes=>put(o,bytes))(at-pre)));
    const t=new Uint16Array(r.tail.buffer),next=new Uint8Array(H);for(let i=0;i<H;i++){const v=t[i];next[i]=v&0x8000?history[v&0x7fff]:v}history=next;at+=r.units}
   const done=await Promise.all(jobs);return at===j.raw?done:null}finally{ws.forEach(give)}}
 return{
  /** parsePng() result -> calls put(offset, bytes) as pieces of the filtered scanlines finish. `lone`: nothing else is waiting for the workers. Returns
   *  true if the row filters are undone as well: that needs the whole image on one worker, but a GPU is bad at it */
  async inflate(j,put,lone,flat=true,pack=false,strip=0){await start();const P=lone?Math.min(free(),Math.floor(j.size/MIN_PART)):1;
   // pieces count only once all of them fit together: if not, the file is decoded again as a whole
   if(P>1){const got=[];if(await split(j,P,(...x)=>got.push(x))){got.forEach(x=>put(...x));return false}}await whole(j,put,flat,pack,strip);return flat}}}
