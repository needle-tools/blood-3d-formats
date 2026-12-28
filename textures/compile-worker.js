// Compiles shaders on a device of its own and throws them away: see compiler.js
let ready;const now=()=>performance.timeOrigin+performance.now(),born=now();
const layout=(d,l)=>d.createPipelineLayout({bindGroupLayouts:l.map(entries=>d.createBindGroupLayout({entries}))});
onmessage=async({data:{id,code,entryPoint,render,layouts,features,limits}})=>{let ok=true,from=now(),up;
 try{const d=await(ready??=navigator.gpu.requestAdapter().then(a=>a.requestDevice({requiredFeatures:features,requiredLimits:limits})));up=now();
  const module=s=>({...s,module:d.createShaderModule({code:s.code}),code:undefined});
  if(render)await d.createRenderPipelineAsync({...render,layout:layout(d,layouts),vertex:module(render.vertex),fragment:module(render.fragment)});
  else await d.createComputePipelineAsync({layout:layout(d,layouts),compute:{module:d.createShaderModule({code}),entryPoint}})}catch{ok=false}
 postMessage({id,ok,times:[born,from,up,now()]})};
