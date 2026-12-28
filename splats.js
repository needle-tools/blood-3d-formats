// Gaussian splats (KHR_gaussian_splatting) for gltf.js, on WebGPU and WebGL 2. Only loaded for files that have some. The splats of all models in a picture are sorted together,
// drawn into a texture of their own behind everything solid, and mixed with the finished picture in their own colour space.
import {SORT,STEPS,DRAW,over} from "./splats-shader.js";
const NONE=0xffffffff,VIRTUAL=0xfffffffe,CLOUD=88,PLACE=32,BLOCK=1024,STEP=16384,MOST=2**24,HIDDEN=256,wordsFor=[0,3,7,12];
const bitsOf=new Uint32Array(1),floatOf=new Float32Array(bitsOf.buffer),bits=x=>{floatOf[0]=x;return bitsOf[0]};
let module;const compiled=folder=>module??=fetch(folder?new URL("splats.wasm",folder):new URL("./splats.wasm",import.meta.url)).then(async r=>{if(!r.ok)throw Error("splats.wasm: HTTP "+r.status);return WebAssembly.compile(await r.arrayBuffer())}).catch(x=>{module=undefined;throw x});

/** Memory of a program in Blood. It only grows with what is taken, and all of it goes at once */
async function open(folder){const e=new WebAssembly.Instance(await compiled(folder).catch(x=>{if(folder)return compiled();throw x}),{}).exports;e.__wasm_call_ctors?.();
 const take=n=>{const p=e.blood_alloc(Math.max(16,n),16)>>>0;if(!p)throw Error("out of memory");return p};return{e,take,free:(p,n)=>e.blood_free(p,Math.max(16,n)),u8:(p,n)=>new Uint8Array(e.memory.buffer,p,n),u32:(p,n)=>new Uint32Array(e.memory.buffer,p,n),f32:(p,n)=>new Float32Array(e.memory.buffer,p,n)}}

/** dev: the device. host: what gltf.js uses itself */
export function createSplats(dev,{build,layout,B,X,HDR,DEPTH,samples,format,output,exposure,folder}){
 const gl=!!dev.gl,buffer=(size,usage)=>dev.createBuffer({size:Math.max(16,size),usage}),entry=(binding,visibility,type)=>({binding,visibility,buffer:{type}});
 const drawing=layout([entry(0,1,"uniform"),...[1,2,3,4].map(i=>entry(i,1,"read-only-storage"))]),sorting=gl?null:layout([entry(0,4,"uniform"),entry(1,4,"read-only-storage"),entry(2,4,"read-only-storage"),...[3,4,5].map(i=>entry(i,4,"storage"))]);
 const ending=layout([0,1].map(binding=>({binding,visibility:2,texture:{sampleType:"unfilterable-float"}})));
 const steps={},shapes=[],ends=[],add={srcFactor:"one",dstFactor:"one-minus-src-alpha"};let pipes;
 const shape=many=>build([drawing],{vertex:{code:DRAW.vertex},fragment:{code:DRAW.fragment,targets:[{format:HDR,blend:{color:add,alpha:add}}]},primitive:{topology:"triangle-strip"},...(many&&{depthStencil:{format:DEPTH,depthWriteEnabled:false,depthCompare:"less-equal"},multisample:{count:samples}})}).then(p=>{shapes[+many]=p});
 const end=linear=>ends[+linear]??=build([ending],{vertex:{code:output},fragment:{code:over(output,linear),targets:[{format}],constants:{EXPOSURE:exposure}}}).then(p=>{ends[+linear]=p});
 const sorter=()=>{const l=dev.createPipelineLayout({bindGroupLayouts:[sorting]});return STEPS.filter((s,i)=>STEPS.indexOf(s)===i).map(s=>dev.createComputePipelineAsync({layout:l,compute:{module:dev.createShaderModule({code:SORT[s]}),entryPoint:"main"}}).then(p=>{steps[s]=p}))};
 /** starts all shaders. linear: whether colours are */
 const prepare=linear=>Promise.all([pipes??=Promise.all([shape(false),shape(true),...(gl?[]:sorter())]),end(false),...(linear?[end(true)]:[])]);

 /** Packs the splats of a file. p: its plan, f: the same as floats, whose box grows. within: bytes of the file, take: bytes of the geometry. The clouds that several nodes show are there once */
 async function load(p,f,within,take,nodesAt,crowdsAt,made,notes){
  const rows=p[53],known=new Map(),clouds=[];let count=0,words=0,linear=false,places=0;
  for(let i=0;i<rows;i++){const r=p.subarray(p[52]+i*CLOUD,p[52]+(i+1)*CLOUD),degree=r[2]>>1&3,key=r[1]+":"+degree+":"+r.subarray(8);linear||=!!(r[2]&1);let c=known.get(key);
   if(!c){known.set(key,c={r,count:r[1],degree,first:count,more:words,box:null});count+=r[1];words+=r[1]*wordsFor[degree]}clouds.push(c)}
  const most=Math.min(dev.limits.maxStorageBufferBindingSize,dev.limits.maxBufferSize);if(count>MOST||Math.max(count*32,words*4)>most)throw Error(`${count} splats are more than this device can take`);
  const ready=prepare(linear);ready.catch(()=>{});const w=await open(folder),S=B.STORAGE|B.COPY_DST|(gl?0:B.COPY_SRC),base=buffer(count*32,S),more=buffer(words*4,S);made.push(base,more);
  // WebGL sorts here, so it keeps them
  const kept=gl?w.take(count*32):0,rest=gl?new Uint32Array(words):null,at=w.take(320),out=w.take(STEP*32),extra=w.take(STEP*48),box=w.take(24);let input=0,room=0;
  for(const c of known.values()){const a=c.r.slice(8);w.f32(box,6).set([Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]);const wide=wordsFor[c.degree];
   for(let from=0;from<c.count;from+=STEP){const n=Math.min(STEP,c.count-from),row=new Uint32Array(80).fill(NONE),spans=[];let size=0;
    // attributes that lie between each other are copied together
    for(let k=0;k<20;k++){const [b,first,stride,kind]=a.subarray(k*4,k*4+4);if(b===NONE)continue;const type=kind&65535,one=(kind>>16&255)*(type===5126?4:type<5122?1:2),start=first+from*stride;let s=spans.find(s=>s.b===b&&s.stride===stride&&start>=s.start-stride&&start+one<=s.start+stride);
     if(!s)spans.push(s={b,stride,start,end:start});s.start=Math.min(s.start,start);s.end=Math.max(s.end,start+(n-1)*stride+one);row.set([k,start,stride,kind],k*4);row[k*4]=spans.indexOf(s)}
    for(const s of spans){s.start&=~3;s.at=size;size+=s.end-s.start+3&~3}if(size>room){if(input)w.free(input,room);input=w.take(room=size)}
    for(const s of spans)w.u8(input+s.at,s.end-s.start).set(s.b===VIRTUAL?take(s.start,s.end-s.start):within(s.b,s.start,s.end-s.start));
    for(let k=0;k<20;k++)if(row[k*4]!==NONE){const s=spans[row[k*4]];row[k*4]=0;row[k*4+1]+=s.at-s.start}w.u32(at,80).set(row);
    if(!w.e.splats_pack(input,size>>2,at,80,n,c.degree,out,n*8,extra,n*wide,box,6))throw Error("broken splats");
    const x=w.u32(out,n*8);dev.queue.writeBuffer(base,(c.first+from)*32,x);if(gl)w.u32(kept+(c.first+from)*32,n*8).set(x);if(wide){const y=w.u32(extra,n*wide);dev.queue.writeBuffer(more,(c.more+from*wide)*4,y);rest?.set(y,c.more+from*wide)}}
   c.box=Array.from(w.f32(box,6))}
  if(input)w.free(input,room);w.free(out,STEP*32);w.free(extra,STEP*48);
  for(let i=0;i<rows;i++){const r=p[52]+i*CLOUD,b=clouds[i].box,crowd=p[r+3],n=crowd?p[crowdsAt+(crowd-1)*18+1]:1;places+=n;if(!(b[0]<=b[3]))continue;
   for(let j=0;j<n;j++)for(let k=0,m=nodesAt+(p[r]+j)*16;k<8;k++)for(let a=0;a<3;a++){const v=f[m+a]*b[k&1?3:0]+f[m+4+a]*b[k&2?4:1]+f[m+8+a]*b[k&4?5:2]+f[m+12+a];if(Number.isFinite(v)){f[24+a]=Math.min(f[24+a],v);f[27+a]=Math.max(f[27+a],v)}}}
  if(clouds.reduce((s,c,i)=>s+Math.ceil(c.count/BLOCK)*BLOCK*(p[p[52]+i*CLOUD+3]?p[crowdsAt+(p[p[52]+i*CLOUD+3]-1)*18+1]:1),0)>MOST)notes.push("more than 16777216 splats");
  await ready;return{base,more,count,words,clouds,linear,w,kept,rest,nodesAt,crowdsAt}}

 // ---- a picture
 const frames=[0,1,2].map(()=>buffer(128,B.UNIFORM|B.COPY_DST)),frame=new Float32Array(32),words=new Uint32Array(frame.buffer);let turn=0,room=0,order,temp,hist,histRoom=0,table,tableRoom=0,data=null,groups=[],last="",count=0,linear=false,target=null,sorter_=null;
 const unsort=()=>{const s=sorter_;if(!s)return;sorter_=null;s.w.free(s.eye,84);if(s.own)s.w.free(s.base,s.own);if(s.room)s.w.free(s.order,s.room*8);if(s.words)s.w.free(s.table,s.words*4)};
 /** the splats of these models in one place. One model has its own; several are copied into new buffers */
 function together(list,enc){const key=list.map(m=>m.splats);if(data&&data.of.length===key.length&&data.of.every((s,i)=>s===key[i]))return;for(const b of data?.own??[])b.destroy();unsort();groups=[];last="";
  if(key.length===1){data={of:key,base:key[0].base,more:key[0].more,own:[],at:[[0,0]]};return}
  // the same model several times has the same splats
  const all=[...new Set(key)],at=new Map();let n=0,m=0;for(const s of all){at.set(s,[n,m]);n+=s.count;m+=s.words}const base=buffer(n*32,B.STORAGE|B.COPY_DST),more=buffer(m*4,B.STORAGE|B.COPY_DST);
  for(const s of all){const [a,b]=at.get(s);if(gl){dev.queue.writeBuffer(base,a*32,s.w.u32(s.kept,s.count*8));if(s.words)dev.queue.writeBuffer(more,b*4,s.rest)}else{enc.copyBufferToBuffer(s.base,0,base,a*32,s.count*32);if(s.words)enc.copyBufferToBuffer(s.more,0,more,b*4,s.words*4)}}
  data={of:key,base,more,own:[base,more],at:key.map(s=>at.get(s))}}
 /** the table for the shaders, and between which distances the splats are */
 function places(list,eye){const rows=[];let start=0,near=Infinity,far=0,plain=false,lin=false;
  list.forEach((m,i)=>{const {splats:s}=m,{p}=m.inner,f=m.inner.now(),[first,more]=data.at[i];
   s.clouds.forEach((c,j)=>{const r=p[52]+j*CLOUD;if(p[r+2]&HIDDEN||!(c.box[0]<=c.box[3]))return;const crowd=p[r+3],n=crowd?p[s.crowdsAt+(crowd-1)*18+1]:1;
    for(let k=0;k<n;k++){const a=s.nodesAt+(p[r]+k)*16,M=f.subarray(a,a+16),long=[0,4,8].map(q=>Math.hypot(M[q],M[q+1],M[q+2])),size=Math.max(...long),blocks=Math.ceil(c.count/BLOCK);if(!(size>0&&size<Infinity)||start+blocks*BLOCK>MOST)continue;
     const row=new Float32Array(PLACE),u=new Uint32Array(row.buffer);for(let y=0;y<3;y++)for(let x=0;x<4;x++)row[y*4+x]=M[x*4+y];for(let x=0;x<3;x++)for(let y=0;y<3;y++)row[12+x*3+y]=long[x]>0?M[x*4+y]/long[x]:0;
     u.set([first+c.first,more+c.more,p[r+2]&7,start,c.count],21);row[26]=Math.hypot(...long);rows.push(u);start+=blocks*BLOCK;if(p[r+2]&1)lin=true;else plain=true;
     // the box around it in the world: middle and half size
     let d=0,e=0;for(let y=0;y<3;y++){let mid=M[12+y],half=0;for(let x=0;x<3;x++){mid+=M[x*4+y]*(c.box[x]+c.box[3+x])/2;half+=Math.abs(M[x*4+y])*(c.box[3+x]-c.box[x])/2}const o=Math.abs(mid-eye[y]);d+=Math.max(0,o-half)**2;e+=(o+half)**2}near=Math.min(near,Math.sqrt(d));far=Math.max(far,Math.sqrt(e))}})});
  const blocks=start/BLOCK,t=new Uint32Array(rows.length*PLACE+blocks);rows.forEach((r,i)=>{t.set(r,i*PLACE);t.fill(i,rows.length*PLACE+r[24]/BLOCK,rows.length*PLACE+r[24]/BLOCK+Math.ceil(r[25]/BLOCK))});
  const nearest=bits(Math.max(near,far*1e-6)),range=bits(far)-nearest;return{t,rows:rows.length,blocks,nearest,shift:Math.max(0,32-Math.clz32(range)-16),mixed:lin&&plain,linear:lin&&!plain}}
 function wide(blocks,t){if(blocks*BLOCK>room){order?.destroy();temp?.destroy();room=Math.ceil(blocks*1.25)*BLOCK;order=buffer(room*4,B.STORAGE|B.COPY_DST);temp=gl?null:buffer(room*4,B.STORAGE);groups=[]}
  if(!gl&&blocks>histRoom){hist?.destroy();histRoom=Math.ceil(blocks*1.25);hist=buffer(histRoom*1024+16,B.STORAGE|B.INDIRECT);groups=[]}if(t>tableRoom){table?.destroy();tableRoom=t*2;table=buffer(tableRoom*4,B.STORAGE|B.COPY_DST);groups=[]}}
 const group=(l,...list)=>dev.createBindGroup({layout:l,entries:list.map((b,i)=>({binding:i,resource:{buffer:b}}))});
 /** in browsers without compute shaders */
 function sortHere(q,clip,eye){const list=[...new Set(data.of)],one=list.length===1;if(!sorter_){const {w}=list[0],n=list.reduce((s,x)=>s+x.count,0);sorter_={w,base:one?list[0].kept:w.take(n*32),n,own:one?0:n*32,eye:w.take(84),order:0,room:0,table:0,words:0};if(!one){let at=sorter_.base;for(const s of list){const x=s.w.u32(s.kept,s.count*8).slice();w.u32(at,x.length).set(x);at+=x.length*4}}}
  const s=sorter_,{w}=s,all=q.blocks*BLOCK;if(all>s.room){if(s.room)w.free(s.order,s.room*8);s.order=w.take((s.room=all)*8)}if(q.t.length>s.words){if(s.words)w.free(s.table,s.words*4);s.table=w.take((s.words=q.t.length)*4)}w.u32(s.table,q.t.length).set(q.t);const e=w.f32(s.eye,21);e.set(clip);e.set(eye.slice(0,3),16);new Uint32Array(e.buffer,e.byteOffset,21).set([q.nearest,q.shift],19);
  count=w.e.splats_sort(s.eye,21,s.base,s.n*8,s.table,q.t.length,q.rows,s.order,all,s.order+all*4,all)>>>0;if(count)dev.queue.writeBuffer(order,0,w.u32(s.order,count))}
 /** Draws the splats of the models. depth: view of the depth of what is solid in this picture, with its samples, or null if nothing is */
 function draw(enc,list,{clip,eye,w,h,depth}){together(list,enc);const key=[...clip,...eye,w,h].join()+list.map(m=>m.id+"."+m.version).join(";");
  if(key!==last){last=key;const q=places(list,eye);({linear}=q);count=q.blocks;if(count){wide(q.blocks,q.t.length);dev.queue.writeBuffer(table,0,q.t);turn=(turn+1)%3;frame.set(clip);frame.set([...eye,1],16);frame.set([w,h],20);words.set([q.blocks,q.rows,q.nearest,q.shift,+q.mixed],22);dev.queue.writeBuffer(frames[turn],0,frame);
   if(gl)sortHere(q,clip,eye);else{const c=enc.beginComputePass(),n=Math.ceil(q.blocks/64);c.setBindGroup(0,(groups[turn]??={}).sort??=group(sorting,frames[turn],data.base,table,order,temp,hist));for(const s of STEPS){c.setPipeline(steps[s]);c.dispatchWorkgroups(s==="sum"?1:n)}c.end()}}
   words[31]=q.blocks}
  if(target?.w!==w||target.h!==h){target?.all.forEach(t=>t.destroy());const one=dev.createTexture({size:[w,h],format:HDR,usage:X.RENDER_ATTACHMENT|X.TEXTURE_BINDING});target={w,h,all:[one],one:one.createView(),many:null,from:null,group:null}}
  if(depth&&!target.many){const t=dev.createTexture({size:[w,h],format:HDR,usage:X.RENDER_ATTACHMENT,sampleCount:samples});target.all.push(t);target.many=t.createView()}
  const q=enc.beginRenderPass({colorAttachments:[{view:depth?target.many:target.one,...(depth&&{resolveTarget:target.one}),clearValue:{r:0,g:0,b:0,a:0},loadOp:"clear",storeOp:depth?"discard":"store"}],...(depth&&{depthStencilAttachment:{view:depth,depthLoadOp:"load",depthStoreOp:"store"}})});
  if(count){q.setPipeline(shapes[+!!depth]);q.setBindGroup(0,(groups[turn]??={}).draw??=group(drawing,frames[turn],data.base,table,order,data.more));if(gl)q.draw(4,count);else q.drawIndirect(hist,words[31]*1024)}q.end()}
 /** sets what puts the splats over the picture, which is in done */
 function finish(q,done){if(target.from!==done){target.from=done;target.group=dev.createBindGroup({layout:ending,entries:[done,target.one].map((resource,binding)=>({binding,resource}))})}q.setPipeline(ends[+linear]);q.setBindGroup(0,target.group)}
 return{load,draw,finish,
  /** buffers of a model that is gone aren't used any more */
  forget(s){if(data?.of.includes(s)){for(const b of data.own)b.destroy();data=null;unsort();groups=[];last=""}},
  dispose(){for(const b of [...frames,order,temp,hist,table,...(data?.own??[]),...(target?.all??[])])b?.destroy();data=target=null}}}
