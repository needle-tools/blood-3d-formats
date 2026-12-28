import {level} from "./progressive-level.js";
onmessage=async({data:{id,...o}})=>{try{const r=await level(o);postMessage({id,r},[r.p.buffer,r.data.buffer])}catch(x){postMessage({id,error:String(x?.message??x)})}};
postMessage({ready:true});
