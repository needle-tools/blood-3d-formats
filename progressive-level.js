// The geometry of one mesh in a file of NEEDLE_progressive, with all the work that takes long: unpacking and copying. Runs in progressive-worker.js, or on the page if that can't start
import {named,open} from "./extensions.js";
import {start,planOf,parts,measure,filler} from "./plan.js";
/** bytes: the file. files: what it refers to, by URI. guid: which mesh. materials: those of its parts in the file that is shown, so that a part keeps the coordinates that its textures need. more: the
 *  textures, images and samplers there. Returns a plan of its own, in which the first node has a skin and the second one doesn't, and the geometry */
export async function level({bytes,files={},guid,materials,more,folder}){
 const file=parts(bytes),names=named(file.json),get=async uri=>{if(!files[uri])throw Error(uri+" is missing");return files[uri]},packed=names.length?await open(file,names,get,folder):null,doc=JSON.parse(new TextDecoder().decode(packed?.json??file.json));
 const mesh=doc.meshes?.find(m=>m.extensions?.NEEDLE_progressive?.guid===guid);if(!mesh)throw Error("the file has no mesh "+guid);
 // all targets are on, so that each has its row
 const primitives=mesh.primitives.map((p,i)=>({attributes:p.attributes,indices:p.indices,mode:p.mode,targets:p.targets,material:materials[i]?i:undefined})),weights=mesh.primitives[0]?.targets?.map(()=>1);
 const text=JSON.stringify({asset:{version:"2.0"},extensionsUsed:["NEEDLE_progressive"],buffers:doc.buffers,bufferViews:doc.bufferViews,accessors:doc.accessors,...more,materials:materials.map(m=>m??{}),meshes:[{primitives,weights}],skins:[{joints:[0]}],nodes:[{mesh:0,skin:0},{mesh:0}],scenes:[{nodes:[0,1]}]});
 const p=planOf(await start(folder),new TextEncoder().encode(text)),whole=await Promise.all(packed?.buffers??(doc.buffers??[]).map(async b=>b.uri===undefined?file.bin:get(b.uri).catch(x=>x))),{take,fill}=filler(p,whole),data=new Uint8Array(p[32]+3&~3);
 if(p[30]&4096||!p[5])throw Error("broken data");fill((to,x)=>data.set(x,to));measure(p,new Float32Array(p.buffer),take);return{p,data}}
