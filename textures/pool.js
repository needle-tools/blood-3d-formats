// iPhones report 4 cores but have 6
const defaultWorkers=()=>{const n=globalThis.navigator,c=n?.hardwareConcurrency??4;return n?.maxTouchPoints>2&&c<=4?6:Math.min(10,Math.max(2,c-1))};
const foreign=url=>{const u=URL.createObjectURL(new Blob([`import ${JSON.stringify(url.href)}`],{type:"text/javascript"})),w=new Worker(u,{type:"module"});w.addEventListener("message",()=>URL.revokeObjectURL(u),{once:true});return w};
// The library can be on another server, such as a CDN: browsers only start workers of the page's own origin, but those may import others. Chrome throws for the others, Safari 27
// only sends the worker an error later. own: starts it as usual, with the URL written out for bundlers
export const open=(url,own)=>{const page=globalThis.location?.origin;if(!/^http/.test(url.protocol)||!page||url.origin===page)try{return own()}catch{}return foreign(url)};
// One worker pool for all serial decoding. Waiting jobs run most expensive first, so no big one is left for the end.
// base: folder with worker.js and the .wasm files, for bundlers that leave them behind
export function createPool({workers=defaultWorkers(),base}={}){
 let most=workers,pool=[],wasm,id=0,gone=false;const more=new Map(),extra={};const spare=[];const idle=[],waiting=[],calls=new Map();
 // the URLs are written out in full, so that bundlers find the files
 const compile=async url=>{const r=await fetch(url);if(!r.ok)throw Error(url+": HTTP "+r.status);return WebAssembly.compile(await r.arrayBuffer())};
 // creates workers until there are n. Each gets its first job once its code has arrived: the last one can be seconds behind the first
 const start=async(n=workers)=>{wasm??=compile(base?new URL("inflate.wasm",base):new URL("./inflate.wasm",import.meta.url));while(pool.length<Math.min(n,most))pool.push(create())};
 const create=()=>{const u=base&&new URL("worker.js",base),w=base?open(u,()=>new Worker(u,{type:"module"})):open(new URL("./worker.js",import.meta.url),()=>new Worker(new URL("./worker.js",import.meta.url),{type:"module"}));
  w.onmessage=({data:d})=>{const c=calls.get(d.id);if(d.part)return c?.part(d.part);calls.delete(d.id);d.error?c.no(Object.assign(Error(d.error),{back:d.back})):c.ok(d.r)};w.onerror=x=>{if(!w.ready)w.broken=Error(x.message||"worker blocked or not found");for(const [k,c] of calls)if(c.w===w){calls.delete(k);c.no(Error(x.message||"worker failed"))}};
  // if all fail, the last one is handed out too, and fails its jobs
  w.up=wasm.then(module=>call(w,{op:"init",module})).catch(e=>{w.broken=e}).then(()=>{w.ready=true;if(gone)return;
   // memory for one more can be missing, for example with many pages open. The others do its work then
   if(w.broken&&pool.some(x=>x!==w&&!x.broken)){pool.splice(pool.indexOf(w),1);most=pool.length;w.terminate();return}for(const [op,module] of more)w.postMessage({op,module});give(w)});return w};
 // what only some files need is loaded with the first of them
 const add=(op,url)=>extra[op]??=start().then(()=>compile(url())).then(async module=>{await Promise.race(pool.map(w=>w.up));more.set(op,module);for(const w of pool)if(w.ready)w.postMessage({op,module})});
 const startWebp=()=>add("webpInit",()=>base?new URL("webp.wasm",base):new URL("./webp.wasm",import.meta.url)),startKtx2=()=>add("ktx2Init",()=>base?new URL("ktx2.wasm",base):new URL("./ktx2.wasm",import.meta.url));
 const call=(w,m,t=[],part)=>new Promise((ok,no)=>{if(w.broken)return no(w.broken);const k=id++;calls.set(k,{ok,no,w,part});w.postMessage({...m,id:k},t)});
 // workers are handed out after the current tick, when a scene's jobs are all known: otherwise the first ones run in order of arrival
 const ch=new MessageChannel();let asked=false;ch.port1.onmessage=()=>{asked=false;while(idle.length&&waiting.length)waiting.shift().r(idle.pop())};const ask=()=>{if(!asked){asked=true;ch.port2.postMessage(0)}};
 const lease=(cost=0)=>new Promise(r=>{let i=waiting.length;while(i>0&&waiting[i-1].cost<cost)i--;waiting.splice(i,0,{cost,r});if(idle.length)ask()});
 const give=w=>{const n=asked?null:waiting.shift();n?n.r(w):idle.push(w)};
 // the smallest returned buffer that fits, else the largest
 const memory=n=>{let b=-1;spare.forEach((x,i)=>{const y=spare[b];if(b<0||(x.byteLength>=n?y.byteLength<n||x.byteLength<y.byteLength:x.byteLength>y.byteLength))b=i});return b<0?undefined:spare.splice(b,1)[0]};
 return{memory,recycle:b=>{if(b.byteLength&&spare.length<64&&!spare.includes(b))spare.push(b)},trim:()=>{spare.length=0},all:()=>start().then(()=>Promise.all(pool.map(w=>w.up))),start,startWebp,startKtx2,call,lease,give,workers,free:()=>Math.max(0,idle.length-waiting.length),
  /** m: message, or a function that makes [message, transfers] when a worker is free. Errors carry the message's file buffer as `back` */
  async run(m,t,cost,part){const late=typeof m==="function";await(late||m.op==="webp"?startWebp():m.op==="ktx2"?startKtx2():start(m.op==="rgbe"?1:workers));const w=await lease(cost);try{if(late)[m,t]=m();const into=m.hint&&memory(m.hint);return await call(w,{...m,into},into?[...t,into]:t,part)}finally{give(w)}},
  dispose(){gone=true;ch.port1.close();pool.forEach(w=>w.terminate());for(const c of calls.values())c.no(Error("disposed"));calls.clear()}}}
