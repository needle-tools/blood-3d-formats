// Compressed geometry: EXT_meshopt_compression and KHR_meshopt_compression with meshopt.wasm, KHR_draco_mesh_compression with draco.wasm. Both are written in
// Blood, and only loaded for files that name them, see extensions.js. The JSON is rewritten, so that what comes after this sees an ordinary file:
// where everything goes is clear before any data is there, and the plan and the images don't wait for it.
const MODES=["ATTRIBUTES","TRIANGLES","INDICES"],FILTERS=["NONE","OCTAHEDRAL","QUATERNION","EXPONENTIAL","COLOR"];
const WRONG=[,"unknown version of the format","the data is damaged","the data is damaged: more of it than needed","numbers that don't go together"];
const SIZES={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4},PARTS={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},LARGEST=0xf0000000;
const list=x=>Array.isArray(x)?x:[],up=(n,k)=>Math.ceil(n/k)*k;
const whole=(x,what,other)=>{x??=other;if(!Number.isSafeInteger(x)||x<0)throw Error(what+": broken number");return x};
const cut=(b,at,n)=>{if(!b||at+n>b.length)throw Error("the file ends too early");return b.subarray(at,at+n)};

const modules={},compiled=(name,folder)=>modules[name]??=fetch(folder?new URL(name,folder):name==="draco.wasm"?new URL("./draco.wasm",import.meta.url):new URL("./meshopt.wasm",import.meta.url)).then(async r=>{if(!r.ok)throw Error(name+": HTTP "+r.status);return WebAssembly.compile(await r.arrayBuffer())}).catch(x=>{delete modules[name];throw x});

/** file: as the steps of extensions.js get it */
export function meshopt({json:{bufferViews:views,buffers},buffer,add,folder},name){
 const jobs=[],own=buffers.length;let size=0;
 views.forEach((v,i)=>{const x=v?.extensions?.[name];if(!x)return;
  const what=`bufferView ${i}: ${name}`,n=whole(x.count,what),stride=whole(x.byteStride,what),long=whole(x.byteLength,what),mode=MODES.indexOf(x.mode),filter=FILTERS.indexOf(x.filter??"NONE"),length=n*stride;
  if(mode<0||filter<0)throw Error(`${what}: ${mode<0?"mode "+x.mode:"filter "+x.filter} isn't known`);
  if(v.byteStride!==undefined&&v.byteStride!==stride)throw Error(what+": byteStride isn't the same in both places");
  // the most that so few bytes can hold: nobody gets to ask for gigabytes with a short file
  if(length>long*[1024,3*stride,stride][mode])throw Error(what+": "+WRONG[2]);
  jobs.push({what,buffer:whole(x.buffer,what),from:whole(x.byteOffset,what,0),long,mode,filter,n,stride,to:size});
  views[i]={...v,buffer:own,byteOffset:size,byteLength:length,extensions:undefined};size=up(size+length,16)});
 if(size>LARGEST)throw Error("out of memory");if(jobs.length)add(size,unMeshopt(jobs,size,buffer,folder))}
export function draco({json:{bufferViews:views,accessors,buffers,meshes},buffer,add,folder},name){
 const all=new Map(),taken=new Map();let more=0;
 for(const m of list(meshes))for(const p of list(m?.primitives)){const x=p?.extensions?.[name];if(!x)continue;const names=Object.keys(x.attributes??{}).filter(k=>p.attributes?.[k]!==undefined);
  p.extensions={...p.extensions,[name]:undefined};
  const what=`${name} in bufferView ${x.bufferView}`,v=views[x.bufferView];if(!v||!buffers[v.buffer])throw Error(what+": there is none");if((p.mode??4)!==4)throw Error(what+": only triangles can be read, not mode "+p.mode);
  let job=all.get(x.bufferView);if(!job)all.set(x.bufferView,job={what,buffer:whole(v.buffer,what),from:whole(v.byteOffset,what,0),long:whole(v.byteLength,what),puts:[]});
  // an accessor that several primitives use is filled once, if it's for the same data
  const place=(a,id)=>{const A=accessors[a],n=whole(A?.count,what),one=SIZES[A.componentType],many=PARTS[A.type],key=[x.bufferView,id].join();if(!one||!many||id==="indices"&&(many>1||one===4&&A.componentType===5126))throw Error(what+": an accessor of the wrong type");
   if(taken.get(a)===key)return a;if(taken.has(a)){for(const [b,k] of taken)if(k===key&&accessors[b].same===a)return b;accessors.push({...A,same:a});a=accessors.length-1}
   const stride=id==="indices"?one:up(one*many,4),length=n*stride;taken.set(a,key);job.puts.push({id,n,one,many,stride,type:A.componentType,to:more});
   views.push({buffer:buffers.length,byteOffset:more,byteLength:length,...(id!=="indices"&&{byteStride:stride})});accessors[a]={...accessors[a],bufferView:views.length-1,byteOffset:0};more=up(more+length,4);return a};
  if(p.indices===undefined)throw Error(what+": the primitive has no indices");p.indices=place(p.indices,"indices");for(const k of names)p.attributes[k]=place(p.attributes[k],whole(x.attributes[k],what))}
 if(more>LARGEST)throw Error("out of memory");if(all.size)add(more,unDraco([...all.values()],more,buffer,folder))}


/** Unpacking keeps the page busy, so images get on their way to the workers first */
const turn=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)});

/** Everything goes into the memory of an instance that only this file uses. So nothing has to be copied out of it, and nothing is left of damaged files */
async function unMeshopt(jobs,size,buffer,folder){
 const [m,...data]=await Promise.all([compiled("meshopt.wasm",folder),...jobs.map(j=>buffer(j.buffer))]),e=new WebAssembly.Instance(m,{}).exports;e.__wasm_call_ctors?.();await turn();
 const room=Math.max(16,...jobs.map(j=>j.long));for(const [i,j] of jobs.entries())cut(data[i],j.from,j.long);
 const from=e.blood_alloc(room,16)>>>0,to=e.blood_alloc(size||16,16)>>>0;if(!from||!to)throw Error("out of memory");
 for(const [i,{what,from:at,long,mode,filter,n,stride,to:o}] of jobs.entries()){new Uint8Array(e.memory.buffer).set(cut(data[i],at,long),from);
  let r;try{r=e.meshopt_unpack(from,long,mode,filter,n,stride,to+o,n*stride)}catch(x){throw Error(what+": "+WRONG[2],{cause:x})}if(r)throw Error(what+": "+WRONG[r])}
 return new Uint8Array(e.memory.buffer,to,size)}

async function unDraco(jobs,size,buffer,folder){
 const [m,...data]=await Promise.all([compiled("draco.wasm",folder),...jobs.map(j=>buffer(j.buffer))]),e=new WebAssembly.Instance(m,{}).exports;e.__wasm_call_ctors?.();await turn();
 const room=Math.max(16,...jobs.map(j=>j.long)),most=Math.max(...jobs.map(j=>j.puts.length))*6;for(const [i,j] of jobs.entries())cut(data[i],j.from,j.long);
 const from=e.blood_alloc(room,16)>>>0,list=e.blood_alloc(most*4,16)>>>0,to=e.blood_alloc(size||16,16)>>>0;if(!from||!list||!to)throw Error("out of memory");
 for(const [i,{what,from:at,long,puts}] of jobs.entries()){const x=cut(data[i],at,long),w=puts.flatMap(p=>[p.id==="indices"?0xffffffff:p.id,p.type,p.many,p.n,p.stride,p.to]);
  new Uint8Array(e.memory.buffer).set(x,from);new Uint32Array(e.memory.buffer,list,w.length).set(w);
  let r;try{r=e.draco_unpack(from,long,list,w.length,to,size)}catch(x){throw Error(what+": "+WRONG[2],{cause:x})}if(r)throw Error(what+": "+(r===1?WRONG[2]:"the mesh isn't the one that the file describes"))}
 return new Uint8Array(e.memory.buffer,to,size)}
