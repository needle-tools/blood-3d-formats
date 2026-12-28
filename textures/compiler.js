import {open} from "./pool.js";
// Safari compiles the shaders of a page one after the other, and three.js has many of its own. But every worker has a queue of its own, and what one of them has
// compiled comes out of the system's cache when the page asks for the same shader. So helpers compile them side by side, and the page's turn takes a few milliseconds.
// A shader that reads a texture takes far longer than its length suggests, see docs/SHADERS.md of brb. Two of them in one helper would come after each other
const COUNT=4,IDLE=10000,LIMITS=["maxStorageBuffersPerShaderStage","maxStorageBufferBindingSize","maxBufferSize","maxComputeInvocationsPerWorkgroup","maxComputeWorkgroupSizeX","maxComputeWorkgroupSizeY","maxComputeWorkgroupStorageSize"];
/** compile(code, entryPoint, layouts), and render(descriptor, layouts) with {code} instead of {module}: Promises that resolves when a helper is done, or has failed: then the page compiles as usual. layouts: the entries of each bind group layout */
export function createCompiler(dev,base){
 const features=dev.features.has("shader-f16")?["shader-f16"]:[],limits=Object.fromEntries(LIMITS.map(k=>[k,dev.limits[k]])),helpers=[],waiting=new Map();let next=0,timer,broken=false;
 const stop=()=>{clearTimeout(timer);for(const h of helpers.splice(0))h.worker.terminate();for(const w of waiting.values())w.ok();waiting.clear()};
 const helper=()=>{const free=helpers.find(h=>!h.load);if(free)return free;if(helpers.length>=(globalThis.compileHelpers??COUNT))return helpers.reduce((a,b)=>b.load<a.load?b:a);
  const u=base&&new URL("compile-worker.js",base),worker=base?open(u,()=>new Worker(u,{type:"module"})):open(new URL("./compile-worker.js",import.meta.url),()=>new Worker(new URL("./compile-worker.js",import.meta.url),{type:"module"}));const h={worker,load:0};h.worker.onmessage=({data:{id,times}})=>{h.load-=waiting.get(id)?.cost??0;globalThis.compileLog?.push([id,...times]);waiting.get(id)?.ok();waiting.delete(id);clearTimeout(timer);if(!waiting.size)timer=setTimeout(stop,IDLE)};
  h.worker.onerror=()=>{broken=true;stop()};helpers.push(h);return h};
 const ask=(job,layouts)=>broken?Promise.resolve():new Promise(ok=>{clearTimeout(timer);const id=next++;globalThis.compileLog?.push([id,(job.render?.fragment.code??job.code).length,(job.render?.fragment.code??job.code).slice(-60)]);try{const h=helper();const text=job.render?.fragment.code??job.code,cost=text.length+(/texture_/.test(text)?1e4:0);waiting.set(id,{ok,cost});h.load+=cost;h.worker.postMessage({id,...job,layouts,features,limits})}catch{broken=true;waiting.delete(id);ok()}});
 return{stop,compile:(code,entryPoint,layouts)=>ask({code,entryPoint},layouts),render:(render,layouts)=>ask({render},layouts)}}
