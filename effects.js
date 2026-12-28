// Needle's effects and impostors. effects.wasm changes the file, so that what comes after this sees ordinary meshes, and materials with shaders of their own.
// Only loaded for files that name them, see extensions.js.
let module_;const compiled=folder=>module_??=fetch(folder?new URL("effects.wasm",folder):new URL("./effects.wasm",import.meta.url)).then(async r=>{if(!r.ok)throw Error("effects.wasm: HTTP "+r.status);return WebAssembly.compile(await r.arrayBuffer())}).catch(x=>{module_=null;throw x});
const list=x=>Array.isArray(x)?x:[],done=new WeakSet();

/** file: as the steps of extensions.js get it */
export async function effects(file){if(done.has(file))return;done.add(file);
 const {json,buffer,folder}=file,{accessors,bufferViews,buffers}=json,read=new Set(),before=list(json.materials).length;
 // only those with geometry
 if(list(json.scenes).some(s=>s?.extensions?.NEEDLE_hull_effect))for(const p of list(json.meshes).flatMap(m=>list(m?.primitives)))for(const a of [p?.indices,...Object.values(p?.attributes??{})])if(accessors[a])read.add(bufferViews[accessors[a].bufferView]?.buffer);
 // squares for voxels need to know where those are
 for(const p of list(json.meshes).flatMap(m=>list(m?.primitives))){const e=p?.extensions?.NEEDLE_pixel_impostor;if(e?.display?.mode==="vertex-snap")for(const a of [e.surfacePoints,p.attributes?._VOXEL_CENTER,p.attributes?.TEXCOORD_0])if(accessors?.[a])read.add(bufferViews[accessors[a].bufferView]?.buffer)}
 const [m,...parts]=await Promise.all([compiled(folder),...buffers.map((_,i)=>read.has(i)?buffer(i):null)]),e=new WebAssembly.Instance(m,{}).exports;e.__wasm_call_ctors?.();
 const text=new TextEncoder().encode(JSON.stringify({...json,buffers:buffers.map(b=>({byteLength:b?.byteLength}))})),sizes=parts.map(p=>p?.length??0),total=sizes.reduce((a,b)=>a+b,0);
 const take=n=>{const p=e.blood_alloc(Math.max(16,n),16)>>>0;if(!p)throw Error("out of memory");return p},a=take(text.length),b=take(total),c=take(sizes.length*4);
 {const w=new Uint8Array(e.memory.buffer);w.set(text,a);let at=b;for(const p of parts)if(p){w.set(p,at);at+=p.length}new Uint32Array(e.memory.buffer,c,sizes.length).set(sizes)}
 let room=1<<22,to=take(room),n=e.effects_open(a,text.length,b,total,c,sizes.length,to,room)>>>0;if(n>room){room=n;to=take(room);n=e.effects_open(a,text.length,b,total,c,sizes.length,to,room)>>>0}
 if(!n||n>room)throw Error("the effects of this file can't be read");
 const long=new DataView(e.memory.buffer).getUint32(to,true),{doc,looks,notes}=JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer,to+4,long)));
 // the new buffers stay where they are. This instance belongs to them
 let at=to+4+long;for(const x of doc.buffers.slice(buffers.length)){file.add(x.byteLength,new Uint8Array(e.memory.buffer,at,x.byteLength));at+=x.byteLength}
 for(const [k,v] of Object.entries(doc))if(k!=="buffers")json[k]=v;file.notes.push(...notes);
 // their numbers count from the first one of this file
 const ids=looks.map(x=>file.look(x));list(json.materials).slice(before).forEach(m=>{const x=m.extensions?.BRB_look;if(x)x.look=ids[x.look-1]})}
