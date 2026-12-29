// Serial decoding off the main thread. decoders/*.blood: inflate and JPEG entropy decoding; libwebp for WebP. One job at a time.
let e,w,webp,ktx2,k2,rows,src={p:0,n:0},out={p:0,n:0},res,hist,to={p:0,n:0},aux={p:0,n:0},mask={p:0,n:0},bs={p:0,n:0},tabs={p:0,n:0},planes={p:0,n:0},files=new Map(),units=0;
const u8=(p,n)=>new Uint8Array(e.memory.buffer,p,n);
const room=(b,n)=>{if(b.n<n){if(b.p)e.blood_free(b.p,b.n);n+=n>>2;b.n=n;b.p=e.blood_alloc(n,16)>>>0;if(!b.p){b.n=0;throw Error("out of memory")}}return b.p};
// result memory comes from the main thread, which hands back what it has uploaded: fresh pages are slow
const result=(d,n)=>new Uint8Array(d.into?.byteLength>=n?d.into:new ArrayBuffer(n+(n>>3)+15&~15),0,n);
const load=z=>{const n=z.length,p=room(src,n+16),m=u8(p,n+16);m.set(z);m.fill(0,n);return p};
// the pieces [from, to, from, to ...] of a file, joined
const join=(z,cuts,n)=>{const p=room(src,n+16),m=u8(p,n+16);let at=0;for(let i=0;i<cuts.length;i+=2){m.set(z.subarray(cuts[i],cuts[i+1]),at);at+=cuts[i+1]-cuts[i]}m.fill(0,n);return p};
const wasm=m=>{const imp={};for(const i of WebAssembly.Module.imports(m))(imp[i.module]??={})[i.name]=i.name==="brb_rows"?(y,k)=>rows?.(y,k>>>0):()=>0;return new WebAssembly.Instance(m,imp).exports};
const close=k=>{const f=files.get(k);if(f){e.blood_free(f.src,f.n+16);e.blood_free(f.index,f.words*4);files.delete(k)}};
const ops={
 init(d){e=wasm(d.module);e.__wasm_call_ctors?.();res=e.blood_alloc(16,16)>>>0;hist=e.blood_alloc(32768,16)>>>0;return[true]},
 webpInit(d){webp=d.module},
 ktx2Init(d){ktx2=d.module},
 // a whole zlib stream -> filtered scanlines, or with d.w, d.h, d.bpp plain rows of pixels. Those come in pieces that fit the CPU cache:
 // with many workers memory is the bottleneck, and this way it is written only once. d.pack: as packed blocks, see decoders/pack.blood:
 // offsets, heads and data one after the other.
 inflate(d){const n=d.cuts?d.bytes:d.z.length,p=d.cuts?join(d.z,d.cuts,n):load(d.z);if(!d.bpp){const o=room(out,d.size+64);if((e.brb_inflate(p,n+16,n,o,d.size+64,d.size)>>>0)!==d.size)throw Error("malformed PNG");const r=result(d,d.size+3&~3);r.set(u8(o,d.size));return[r,r.buffer]}
  // d.strip: hand over every so many rows as soon as they are done, so that the GPU works meanwhile
  const N=d.bpp,row=d.w*N,W=230400+(row+1)*5,win=room(out,W),X=W+row+16,rows=room(to,X),t=room(tabs,344064),S=Math.min(d.strip||d.h,d.h),bw=d.w>>2,G=bw+7>>3,a=d.pack?room(aux,X*2):0,sent=[];u8(t,64).fill(0);
  let r,O,H,at,y0=0,f=0,left;const open=()=>{left=Math.min(S,d.h-y0);O=d.pack?G*(left>>2)*4:0;H=d.pack?bw*(left>>2)*(N-2)*4:0;at=0;f=0;r=result({into:d.into?.pop?.()??(d.into?.pop?undefined:d.into)},O+H+row*left+3&~3)};open();
  for(let y=0,k;k=e.brb_png_rows(p,n+16,n,d.w,d.h,N,win,W,rows,W+row,t,16,t+64,6400,t+25664,2048)>>>0;y+=k){if(k>d.h-y)throw Error("malformed PNG");
   for(let i=0;i<k;){const m=Math.min(k-i,left-f),from=row*(1+i);
    if(!d.pack)r.set(u8(rows+from,m*row),f*row);
    else{const b=m>>2,o=b*G*4,h=b*bw*(N-2)*4,q=o+h+15&~15,c=e.brb_pack(rows,X,from,d.w,m,N,at,a,o/4,a+o,h/4,a+q,X)>>>0;if(c===0xffffffff)throw Error("pack");
     r.set(u8(a,o),(f>>2)*G*4);r.set(u8(a+o,h),O+(f>>2)*bw*(N-2)*4);r.set(u8(a+q,c*4),O+H+at*4);at+=c}
    i+=m;f+=m;if(f===left){const z=d.pack?r.subarray(0,O+H+at*4):r;if(!d.strip)return[z,r.buffer];postMessage({id:d.id,part:{y:y0,rows:left,b:z}},[r.buffer]);y0+=left;if(y0<d.h)open()}}}
  if(y0<d.h)throw Error("malformed PNG");return[true]},
 // part of one, started blind; stays here until it is resolved
 part(d){const n=d.z.length,p=load(d.z),cap=65536+d.cap*2+128,o=room(out,cap);if(e.brb_inflate_part(p,n+16,n,d.first,d.known,d.stop,o,cap,res,4)>>>0)throw Error("no block found");
  const [k,start,end,ended]=new Uint32Array(e.memory.buffer,res,4);units=k;const tail=u8(o+k*2,65536).slice();return[{units:k,start,end,ended,tail},tail.buffer]},
 // `pre` bytes of history go in front so the piece starts on a multiple of 4
 resolve(d){const n=units,o=room(to,n+16);u8(hist,32768).set(d.history);if(e.brb_resolve(out.p+65536,n*2,n,hist,32768,o,n+16)>>>0)throw Error("resolve");const len=d.last?(d.pre+n+3)&~3:(d.pre+n)&~3,r=new Uint8Array(len);r.set(d.history.subarray(32768-d.pre));r.set(u8(o,Math.min(n,len-d.pre)),d.pre);return[r,r.buffer]},
 // JPEG (progressive, restart markers) -> nonzero coefficients per block
 jpeg(d){const n=d.z.length,N=d.blocks,cap=Math.min(N*64,n*4+N)+64,p=load(d.z),C=d.row,c=room(out,C*128),m=room(mask,C*8),t=room(tabs,868352),q=room(aux,cap*4),b=room(bs,N*4+4);const k=e.brb_jpeg(p,n+16,n,c,C*64,m,C,t,217088,q,cap,b,N+1)>>>0;if(k===0xffffffff)throw Error("malformed JPEG");
  const at=k*4+15&~15,r=result(d,at+N*4+4);r.set(u8(q,k*4));r.set(u8(b,N*4+4),at);return[{en:r.subarray(0,k*4),bs:r.subarray(at)},r.buffer]},
 // the same in the compact form that EXPAND in jpeg.js reads: start of every 64th block, bytes of every block, tokens
 tokens(d){const n=d.z.length,N=d.blocks,G=N+63>>6,cap=Math.min(N*255,n*8+N*3)+512,p=load(d.z),C=d.row,c=room(out,C*128),m=room(mask,C*8),t=room(tabs,868352),q=room(aux,cap),b=room(bs,G*4),a=room(to,N);const k=e.brb_jpeg_tokens(p,n+16,n,c,C*64,m,C,t,217088,b,G,a,N,q,cap)>>>0;if(k===0xffffffff)throw Error("malformed JPEG");
  const h=G*4,y=N+3&~3,r=result(d,h+y+k+3&~3);r.set(u8(b,h));r.set(u8(a,N),h);r.set(u8(q,k),h+y);return[{by:r,bytes:k},r.buffer]},
 // Engines run WebAssembly unoptimised until a function has done enough work, and never switch within a call: without this every
 // worker decodes its whole first image several times slower. The optimised code is shared by all workers.
 prime(d){for(const j of d.jobs){const t=performance.now();do ops[j.op](j);while(performance.now()-t<d.ms);if(j.op==="open"){const t=performance.now(),q={file:j.file,pages:new Uint32Array(12),pw:2,ph:2,NB:j.NB};do ops.pages(q);while(performance.now()-t<d.ms);close(j.file)}}return[true]},
 // a quarter of the size in both directions as RGBA, and all levels below, for a first look: see small() in index.js. JPEG: wide, high: of the decoder's picture
 small(d){const w=d.w>>2,h=d.h>>2,N=w*h*4,o=room(to,Math.max(N*2+64,d.png?0:d.wide*d.high*4));
  if(d.png){const n=d.cuts?d.bytes:d.z.length,p=d.cuts?join(d.z,d.cuts,n):load(d.z),row=d.w*d.bpp,W=230400+(row+1)*5,win=room(out,W),X=W+row+16,rows=room(aux,X),t=room(tabs,344064);u8(t,64).fill(0);
   // rows come in multiples of four, except at the end
   for(let y=0,k;y<d.h&&(k=e.brb_png_rows(p,n+16,n,d.w,d.h,d.bpp,win,W,rows,W+row,t,16,t+64,6400,t+25664,2048)>>>0);y+=k){if(k>d.h-y||y&3)throw Error("malformed PNG");for(let i=0;i+4<=k;i+=4)e.brb_quarter(rows,X,row*(1+i),d.w,d.bpp,o+(y+i>>2)*w*4,w*4)}}
  else{const n=d.z.length,p=load(d.z),C=d.row,c=room(out,C*128),k=room(mask,C*8),t=room(tabs,868352),x=room(aux,d.index*4);if((e.brb_jpeg_open(p,n+16,n,c,C*64,k,C,t,217088,x,d.index,o,d.wide*d.high*4)>>>0)===0xffffffff)throw Error("no small picture");
   if(d.wide!==w)for(let y=1,m=u8(o,d.wide*h*4);y<h;y++)m.copyWithin(y*w*4,y*d.wide*4,(y*d.wide+w)*4)}
  const n=e.brb_levels(o,N*2+64,w,h)>>>0,r=u8(o,n).slice();return[r,r.buffer]},
 // Virtual textures: the file and its entry points stay here, pages are decoded on request.
 open(d){const n=d.z.length,src=e.blood_alloc(n+16,16)>>>0,m=u8(src,n+16);m.set(d.z);m.fill(0,n);const C=d.row,c=room(out,C*128),k=room(mask,C*8),t=room(tabs,868352),w=d.wide*d.high*4,s=room(to,w),cap=d.index,x=room(aux,cap*4);
  close(d.file);const words=e.brb_jpeg_open(src,n+16,n,c,C*64,k,C,t,217088,x,cap,s,w)>>>0;if(words===0xffffffff){e.blood_free(src,n+16);throw Error("JPEG without entry points")}
  const index=e.blood_alloc(words*4,16)>>>0;u8(index,words*4).set(u8(x,words*4));files.set(d.file,{src,n,index,words,row:C});const o=u8(s,w).slice();return[{o,kept:n+words*4},o.buffer]},
 close(d){close(d.file)},
 pages(d){const f=files.get(d.file),N=d.pages.length/2,B=d.pw*d.ph*d.NB,C=f.row,c=room(out,C*128),k=room(mask,C*8),t=room(tabs,868352),cap=N*B*64+64,q=room(aux,cap*4),b=room(bs,N*(B+1)*4),l=room(to,N*8);new Uint32Array(e.memory.buffer,l,N*2).set(d.pages);
  if((e.brb_jpeg_pages(f.src,f.n+16,f.n,c,C*64,k,C,t,217088,f.index,f.words,l,N*2,d.pw,d.ph,q,cap,b,N*(B+1))>>>0)===0xffffffff)throw Error("page");
  const r=[],T=[];for(let i=0;i<N;i++){const s=new Uint32Array(e.memory.buffer,b+i*(B+1)*4,B+1).slice(),z=s[0],en=u8(q+z*4,(s[B]-z)*4).slice();for(let j=0;j<=B;j++)s[j]-=z;r.push({en,bs:new Uint8Array(s.buffer)});T.push(en.buffer,s.buffer)}return[r,...T]},
 // Radiance file from its first row on -> RGBE, some rows at a time
 rgbe(d){const n=d.z.length,p=load(d.z),W=d.W,S=Math.min(d.strip,d.H),o=room(out,W*S*4+16),l=room(aux,W*4+64);let at=0;for(let y=0;y<d.H;y+=S){const h=Math.min(S,d.H-y);at=e.brb_rgbe(p,n+16,at,n,W,h,l,W*4+64,o,W*S*4+16)>>>0;if(at===0xffffffff)throw Error("malformed HDR");const b=u8(o,W*h*4).slice();postMessage({id:d.id,part:{y,rows:h,b}},[b.buffer])}return[true]},
 // chunks of an EXR file, list: from, length, first row, rows -> per row the planes R, G, B as half floats
 exr(d){const n=d.z.length,p=load(d.z),{W,channels:c,rows:R,list}=d,w=(W+1&~1)*3;let units=0;for(let i=0;i<c.length;i+=2)units+=c[i]===1?1:2;const size=W*R*units*2+64,raw=room(out,size),tmp=room(to,size),vals=room(bs,size),t=room(tabs,344064),l=room(mask,65544),k=room(aux,c.length*4),o=room(planes,w*R*2);let total=0;for(let i=3;i<list.length;i+=4)total+=list[i];const r=result(d,total*w*2),parts=[];new Uint32Array(e.memory.buffer,k,c.length).set(c);let at=0;
  for(let i=0;i<list.length;i+=4){const [a,m,y,h]=list.slice(i,i+4);if(e.brb_exr(p,n+16,a,m,d.compression,W,h,k,c.length,raw,size,tmp,size,vals,size>>1,t,73729,l,65537,o,w*h)>>>0)throw Error("malformed EXR");r.set(u8(o,w*h*2),at);
   // neighbours go to the GPU together
   const q=parts.at(-1);if(q&&q.y+q.rows===y){q.rows+=h;q.b=r.subarray(q.from,at+w*h*2)}else parts.push({y,rows:h,from:at,b:r.subarray(at,at+w*h*2)});at+=w*h*2}return[parts,r.buffer]},
 // lossy WebP -> modes and coefficients, see decoders/vp8.blood
 // d.strip: rows of macroblocks per message, so that the GPU works meanwhile. d.cap: most entries.
 vp8(d){const n=d.z.length,p=load(d.z),W=d.mw*4,M=(W*d.mh+1)*4,m=room(mask,M),t=room(tabs,344064),c=room(aux,d.cap*4);let y0=0,e0=0;
  rows=(y,k)=>{if(y-y0<d.strip&&y<d.mh)return;const a=(y-y0)*W*4+4,b=(k-e0)*4,r=result({into:e0?null:d.into},a+b);r.set(u8(m+y0*W*4,a));r.set(u8(c+e0*4,b),a);postMessage({id:d.id,part:{from:y0,to:y,first:e0,mb:r.subarray(0,a),en:r.subarray(a),filter:new Uint32Array(e.memory.buffer,res,4)[2]}},[r.buffer]);y0=y;e0=k};
  try{if((e.brb_vp8(p,n+16,0,n,m,M/4,t,d.mw*12,c,d.cap,res,4)>>>0)===0xffffffff)throw Error("malformed VP8")}finally{rows=null}return[true]},
 // a KTX2 file -> its levels as blocks or pixels, one after the other. d.layout: a prefiltered environment in another layout. d.half: and level 1 as pixels, for files without it
 ktx2(d){if(!k2){k2=wasm(ktx2);k2.__wasm_call_ctors?.()}const n=d.z.length,mem=n=>{const p=k2.blood_alloc(n,16)>>>0;if(!p)throw Error("out of memory");return p},m=(p,n)=>new Uint8Array(k2.memory.buffer,p,n);
  const p=mem(n),got=[];try{m(p,n).set(d.z);const read=(size,f,into)=>{const q=mem(size);got.push([q,size]);const e=f(q);if(e)throw Error(e===1?"malformed KTX2":"this KTX2 file holds a format that isn't supported");const r=result({into},size);r.set(m(q,size));return r};
   const b=read(d.size,q=>d.layout>=0?k2.brb_ktx2_environment(p,n,d.layout,d.to,q,d.size):k2.brb_ktx2(p,n,0,d.to,d.flags,q,d.size),d.into),h=d.half&&read(d.half.size,q=>k2.brb_ktx2_half(p,n,d.flags&1,d.half.stride,q,d.half.size));return[{b,half:h},b.buffer,...h?[h.buffer]:[]]}
  // after an error inside of the module its memory may be in any state
  catch(x){if(x instanceof WebAssembly.RuntimeError){k2=null;throw Error("malformed KTX2")}throw x}finally{if(k2){k2.blood_free(p,n);for(const [q,size] of got)k2.blood_free(q,size)}}},
 // WebP -> planar YUV (lossy, opaque) or RGBA
 webp(d){let p=0,r=0;if(!w){const x=wasm(webp);x._initialize?.();w=x}try{const n=d.z.length;p=w.mem(n)>>>0;if(!p)throw Error("out of memory");new Uint8Array(w.memory.buffer).set(d.z,p);r=w.webp(p,n)>>>0;if(!r)throw Error("unsupported or malformed WebP");
  const [W,H,bpp,stride]=new Uint32Array(w.memory.buffer,w.get_info(),4),size=bpp?stride*H:stride*H+stride*((H+1)>>1),o=new Uint8Array(w.memory.buffer,r,size).slice();return[{w:W,h:H,bpp,stride,o},o.buffer]}finally{if(p)w.unmem(p);if(r)w.unmem(r)}}};
onmessage=({data:d})=>{try{const r=ops[d.op](d);if(r)postMessage({id:d.id,r:r[0]},r.slice(1))}catch(x){if(d.id!==undefined){const back=d.z?.buffer;postMessage({id:d.id,error:x.message,back},back?.byteLength?[back]:[])}}};
