// Lights that the app gives to render(), and their shadows. Only loaded with createRenderer(…, {lights: true}). shader.js reads the same layout.
// Shadow maps are only drawn again when a light or a model has changed, so a camera that moves around things that stand still costs nothing extra.
import {LAMPS,LAYERS,FLOOR} from "./shader.js";
const FORMAT="depth24plus",KINDS=["directional","point","spot"],LAMP=8,CLIP=LAMP+LAMPS*16,SIZE=CLIP+LAYERS*16,WORDS=SIZE+LAYERS*4;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const n=Math.hypot(...a);return n>0?[a[0]/n,a[1]/n,a[2]/n]:[0,1,0]};
// x and y for a z
const frameOf=z=>{const x=unit(cross(Math.abs(z[1])>.99?[1,0,0]:[0,1,0],z));return[x,cross(z,x),z]};
const FACES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
/** where the corners of the view are, near and far, for the parts of a shadow with cascades */
function corners(clip){const m=Array.from(clip),r=[];const inv=inverse(m);if(!inv)return null;for(const z of [0,.9999])for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const w=inv[3]*x+inv[7]*y+inv[11]*z+inv[15];r.push([0,1,2].map(k=>(inv[k]*x+inv[4+k]*y+inv[8+k]*z+inv[12+k])/w))}return r}
/** by elimination, columns first */
export function inverse(m){const a=[];for(let r=0;r<4;r++)a.push([m[r],m[4+r],m[8+r],m[12+r],+(r===0),+(r===1),+(r===2),+(r===3)]);
 for(let c=0;c<4;c++){let q=c;for(let r=c+1;r<4;r++)if(Math.abs(a[r][c])>Math.abs(a[q][c]))q=r;const d=a[q][c];if(!d||!Number.isFinite(d))return null;[a[c],a[q]]=[a[q],a[c]];for(let k=0;k<8;k++)a[c][k]/=d;for(let r=0;r<4;r++)if(r!==c){const f=a[r][c];if(f)for(let k=0;k<8;k++)a[r][k]-=f*a[c][k]}}
 return Array.from({length:16},(_,i)=>a[i%4][4+(i>>2)])}

/** group: layout of the lights for the pixels. one: layout for the vertices of a shadow map */
export function createLights(dev,{group,one,build,empty,format,samples,depth}){
 const U=dev.usage?.buffer??globalThis.GPUBufferUsage,X=dev.usage?.texture??globalThis.GPUTextureUsage,values=new Float32Array(WORDS),counts=new Uint32Array(values.buffer),uniform=dev.createBuffer({size:WORDS*4,usage:U.UNIFORM|U.COPY_DST}),toward=dev.createBuffer({size:LAYERS*256,usage:U.UNIFORM|U.COPY_DST}),floors=dev.createBuffer({size:96,usage:U.UNIFORM|U.COPY_DST});
 const sampler=dev.createSampler({compare:"less-equal",magFilter:"linear",minFilter:"linear"}),towards=dev.createBindGroup({layout:one,entries:[{binding:0,resource:{buffer:toward,size:64}}]});
 const lq=dev.createBindGroupLayout({entries:[{binding:0,visibility:3,buffer:{type:"uniform"}}]}),floorGroup=dev.createBindGroup({layout:lq,entries:[{binding:0,resource:{buffer:floors}}]});
 let map=null,views=[],bound=null,drawn="",floor=null;
 const room=(size,layers)=>{if(map?.width===size&&map.depthOrArrayLayers>=layers)return;map?.destroy();map=dev.createTexture({size:[size,size,layers],format:FORMAT,usage:X.RENDER_ATTACHMENT|X.TEXTURE_BINDING});views=Array.from({length:layers},(_,i)=>map.createView({dimension:"2d",baseArrayLayer:i,arrayLayerCount:1}));
  bound=dev.createBindGroup({layout:group,entries:[{binding:0,resource:{buffer:uniform}},{binding:1,resource:map.createView({dimension:"2d-array"})},{binding:2,resource:sampler}]});drawn=""};
 // rows of a matrix from the world to a layer
 const store=(layer,rows,size)=>{for(let r=0;r<4;r++)for(let c=0;c<4;c++)values[CLIP+layer*16+c*4+r]=rows[r][c];values.set(size,SIZE+layer*4)};
 const flat=(layer,[x,y,z],low,high,S,bias)=>{const w=high[0]-low[0],h=high[1]-low[1],d=high[2]-low[2];store(layer,[[...x.map(v=>v*2/w),-(high[0]+low[0])/w],[...y.map(v=>v*2/h),-(high[1]+low[1])/h],[...z.map(v=>-v/d),high[2]/d],[0,0,0,1]],[Math.max(w,h)/S,0,bias,0])};
 const deep=(layer,[x,y,z],at,tan,near,far,S,bias)=>{const q=far/(near-far);store(layer,[[...x.map(v=>v/tan),-dot(x,at)/tan],[...y.map(v=>v/tan),-dot(y,at)/tan],[...z.map(v=>v*q),-dot(z,at)*q+near*q],[...z.map(v=>-v),dot(z,at)]],[2*tan/S,1,bias,0])};

 return{
  /** boxes: of everything that casts shadows, middle and half size, see gltf.js. draw(pass, planes, layer): draws it. key: changes when a model does. Returns the bind group */
  update(enc,lights,{clip,eye,boxes,key,draw}){
   if(lights.length>LAMPS)throw Error(`at most ${LAMPS} lights`);values.set([eye[0],eye[1],eye[2],1],0);counts[4]=lights.length;let layer=0,S=0;const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
   for(const b of boxes)for(let i=0;i<b.length;i+=6)if(b[i+3]>=0)for(let k=0;k<3;k++){low[k]=Math.min(low[k],b[i+k]-b[i+3+k]);high[k]=Math.max(high[k],b[i+k]+b[i+3+k])}
   const some=low[0]<=high[0],middle=low.map((v,k)=>(v+high[k])/2),radius=some?Math.hypot(...low.map((v,k)=>high[k]-v))/2:0;
   for(const l of lights)if(l.shadow&&some)S=Math.max(S,Math.min(dev.limits.maxTextureDimension2D,l.shadow.size??2048));
   lights.forEach((l,i)=>{const kind=KINDS.indexOf(l.type??"directional"),at=l.position??[0,0,0],o=LAMP+i*16,strong=l.intensity??1,color=l.color??[1,1,1];if(kind<0)throw Error("unknown kind of light: "+l.type);
    // direction: where the light goes. The shader wants where it comes from
    const z=unit((l.direction??[0,-1,0]).map(v=>-v)),outer=Math.min(l.outerConeAngle??Math.PI/4,1.55),inner=Math.min(l.innerConeAngle??0,outer-1e-4);
    values.set([color[0]*strong,color[1]*strong,color[2]*strong,kind,at[0],at[1],at[2],l.range??0,z[0],z[1],z[2],Math.cos(outer),Math.cos(inner),-1,0,0],o);
    if(!l.shadow||!some)return;const s=l.shadow===true?{}:l.shadow,bias=s.bias??1.2+1.8*(s.softness??1),parts=kind===1?6:kind===2?1:Math.max(1,Math.min(4,s.cascades??1));if(layer+parts>LAYERS)throw Error(`shadows need more than ${LAYERS} maps: a point light takes 6, a directional one as many as it has cascades`);
    values[o+13]=layer;values[o+14]=parts;values[o+15]=s.softness??1;
    if(kind){const far=Math.max(1e-3,l.range>0?Math.min(l.range,1e30):Infinity),reach=Math.min(far,(Math.hypot(...at.map((v,k)=>v-middle[k]))+radius)*1.01),near=Math.min(s.near??reach/500,reach/2);if(kind===2)deep(layer,frameOf(z),at,Math.tan(outer)*1.02,near,reach,S,bias);else FACES.forEach((d,k)=>deep(layer+k,frameOf(d.map(v=>-v)),at,1.03,near,reach,S,bias))}
    else{const axes=frameOf(z),a=[Infinity,Infinity,Infinity],b=[-Infinity,-Infinity,-Infinity];for(const x of boxes)for(let j=0;j<x.length;j+=6)if(x[j+3]>=0)axes.forEach((e,k)=>{const c=e[0]*x[j]+e[1]*x[j+1]+e[2]*x[j+2],h=Math.abs(e[0])*x[j+3]+Math.abs(e[1])*x[j+4]+Math.abs(e[2])*x[j+5];a[k]=Math.min(a[k],c-h);b[k]=Math.max(b[k],c+h)});
     // a little more on all sides, for the soft edge. The depth ends behind the last thing
     const more=Math.max(b[0]-a[0],b[1]-a[1])*.005*Math.max(1,s.softness??1)+1e-6;for(let k=0;k<3;k++){a[k]-=more;b[k]+=more}
     const c=parts>1&&corners(clip);if(!c){flat(layer,axes,a,b,S,bias);values[o+14]=1;layer++;return}
     // slices of the view. What is between eye and scene isn't worth a map
     const ahead=unit([0,1,2].map(k=>c.slice(4).reduce((t,q)=>t+q[k],0)-c.slice(0,4).reduce((t,q)=>t+q[k],0))),d0=dot(c[0],ahead),d1=dot(c[4],ahead),m=dot(middle,ahead),first=Math.max(d0,m-radius),last=Math.max(first+1e-3,Math.min(d1,m+radius,s.distance?d0+s.distance:Infinity)),base=dot(eye,ahead),n=Math.max(first-base,(last-base)/200,1e-4),f=Math.max(last-base,n*1.01);
     const cut=k=>base+.7*n*(f/n)**(k/parts)+.3*(n+(f-n)*k/parts);
     for(let k=0;k<parts;k++){const q=[k?cut(k):first,cut(k+1)].flatMap(t=>[0,1,2,3].map(i=>c[i].map((v,j)=>v+(c[4+i][j]-v)*(t-d0)/(d1-d0)))),mid=[0,1,2].map(j=>q.reduce((t,v)=>t+v[j],0)/8),r=Math.max(...q.map(v=>Math.hypot(...v.map((x,j)=>x-mid[j]))))*1.02,lo=a.slice(),hi=b.slice();
      // whole pixels, or the edge would shimmer when the camera moves
      if(2*r<Math.max(b[0]-a[0],b[1]-a[1])){const R=Number(r.toPrecision(3)),t=2*R/S;for(let j=0;j<2;j++){const x=Math.round(dot(mid,axes[j])/t)*t;lo[j]=x-R;hi[j]=x+R}}flat(layer+k,axes,lo,hi,S,bias)}}
    layer+=parts});
   room(S||1,Math.max(1,layer));dev.queue.writeBuffer(uniform,0,values);
   const now=layer?key+"|"+S+"|"+values.subarray(CLIP,CLIP+layer*16):"none";
   if(layer&&now!==drawn){for(let i=0;i<layer;i++)dev.queue.writeBuffer(toward,i*256,values,CLIP+i*16,16);
    for(let i=0;i<layer;i++){const q=enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:views[i],depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}});q.setBindGroup(2,towards,[i*256]);draw(q,values.subarray(CLIP+i*16,CLIP+i*16+16));q.end()}
    drawn=now;this.maps+=layer}
   this.middle=middle;this.radius=radius;this.low=low;return bound},
  /** number of shadow maps drawn so far */
  maps:0,
  /** the floor that only shows shadows. It is there from the second picture on if nobody waits for ready() */
  ready(){return floor??=build([lq,empty.layout,group],{vertex:{code:FLOOR},fragment:{code:FLOOR,targets:[{format,blend:{color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}}}]},primitive:{topology:"triangle-strip",cullMode:"none"},depthStencil:{format:depth,depthWriteEnabled:false,depthCompare:"less-equal"},multisample:{count:samples}}).then(x=>this.floorPipe=x)},
  floor(q,clip,{height=this.low[1],size=this.radius*3,color=[0,0,0],strength=.5}={}){if(!this.floorPipe||!(this.radius>0))return;dev.queue.writeBuffer(floors,0,new Float32Array([...clip,this.middle[0],height,this.middle[2],size,...color,strength]));q.setPipeline(this.floorPipe);q.setBindGroup(0,floorGroup);q.setBindGroup(1,empty.group);q.setBindGroup(2,bound);q.draw(4)},
  dispose(){map?.destroy();uniform.destroy();toward.destroy();floors.destroy()}}}
