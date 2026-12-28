// Extensions of glTF that need something outside of gltf.wasm. Those that it reads by itself are in extensions.blood. gltf.js knows no extension by its name:
// a new one goes into the list at the end, or a program registers it.
const known=new Map();let any;
/** name: as in the file. A file may require it from now on. Both steps can stay away:
 *  open(file, name) runs before the file is read. It changes file.json, which is parsed, so that what comes after it sees an ordinary glTF file. file.buffer(i) resolves with the bytes
 *  of a buffer, file.add(size, bytes) adds one and returns its number. The bytes may be a promise, which nobody waits for until they are needed. file.folder: where the .wasm files are, if not here
 *  file.look({pixel, vertex, helpers, sets, uses, moves}) adds a shader of its own and returns its number, for the material's extension BRB_look: {look, numbers: [], texture0: {index}}. See
 *  "Extensions of glTF" in docs/RENDERER.md. file.notes: a list of what isn't shown as the file wants it
 *  ready(model, file) runs when the model can be drawn, and nothing waits for it. file.get(uri) resolves with the bytes of a file next to it, file.url(uri) says where that is */
export function registerExtension(name,{open,ready}={}){if(typeof name!=="string"||!name)throw Error("an extension needs a name");known.set(name,{open,ready});any=null}
export const registered=()=>[...known.keys()];

/** Those that a file names, as pairs of name and steps. json: bytes. Most files have none, which takes a single look at the text */
export function named(json){any??=RegExp([...known.keys()].map(n=>n.replace(/[^\w]/g,"\\$&")).join("|"));const text=new TextDecoder("latin1").decode(json);return any.test(text)?[...known].filter(([n])=>text.includes('"'+n+'"')):[]}

const list=x=>Array.isArray(x)?x:[];
/** Whoever waits for it hears about errors. Until then nobody has to */
const later=p=>{p=Promise.resolve(p);p.catch(()=>{});return p};
/** Runs the first step. json: bytes. bin: binary chunk of a .glb. get: uri => promise of bytes. Resolves with new JSON and all buffers it refers to, as bytes or promises, or with null if there was nothing to do */
export async function open({json,bin},names,get,folder){
 const all=names.map(([n])=>n);
 let doc;try{doc=JSON.parse(new TextDecoder().decode(json))}catch(x){throw Error("malformed JSON",{cause:x})}if(!doc||typeof doc!=="object"||!names.some(([n,x])=>x.open||list(doc.extensionsRequired).includes(n)))return null;
 for(const k of ["bufferViews","accessors","buffers"])doc[k]=list(doc[k]);
 const {buffers}=doc,given=buffers.length,ready=[],looks=[],buffer=i=>ready[i]??=typeof buffers[i]?.uri==="string"?later(get(buffers[i].uri)):i<given?bin:undefined;
 const file={json:doc,folder,buffer,add(size,data){ready[buffers.length]=later(data);return buffers.push({byteLength:size})-1},look(x){return looks.push(x)},notes:[]};
 for(const [n,x] of names)await x.open?.(file,n);
 // Buffers that nothing refers to any more aren't downloaded: they hold the same without compression, for programs that can't unpack it
 const used=new Set();for(const x of [...list(doc.accessors).flatMap(a=>[a,a?.sparse?.indices,a?.sparse?.values]),...list(doc.images)])used.add(doc.bufferViews[x?.bufferView]?.buffer);
 const others=l=>list(l).filter(x=>!all.includes(x)),text=JSON.stringify({...doc,buffers:buffers.map(b=>({byteLength:b?.byteLength})),extensionsRequired:others(doc.extensionsRequired)});
 return{json:new TextEncoder().encode(text),buffers:buffers.map((_,i)=>used.has(i)?buffer(i):new Uint8Array(0)),looks,notes:file.notes}}

// Everything here is only loaded for files that name it. Draco comes after meshopt, because its data may be packed with that, and what needs the triangles comes last
for(const n of ["KHR_meshopt_compression","EXT_meshopt_compression"])registerExtension(n,{open:async(file,n)=>(await import("./unpack.js")).meshopt(file,n)});
registerExtension("KHR_draco_mesh_compression",{open:async(file,n)=>(await import("./unpack.js")).draco(file,n)});
for(const n of ["NEEDLE_hull_effect","NEEDLE_mesh_impostor","NEEDLE_pixel_impostor","NEEDLE_box_impostor","NEEDLE_deformation_rig"])registerExtension(n,{open:async file=>(await import("./effects.js")).effects(file)});
registerExtension("NEEDLE_progressive",{ready:async(model,file)=>(await import("./progressive.js")).watch(model,file)});
/** The steps above, which a worker has as well. Those of a program are only on the page */
export const ours=[...known.values()];
