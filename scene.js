// A tree of things with a place: models, lights, cameras and groups of them. The parts of a glTF file are in it too, under the names they have in the file.
// It only decides where things are. gltf.js draws them, and nothing here is loaded unless an app imports it.
const ONE=Object.freeze([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const times=(a,b)=>{const r=Array(16);for(let c=0;c<4;c++)for(let l=0;l<4;l++)r[c*4+l]=a[l]*b[c*4]+a[4+l]*b[c*4+1]+a[8+l]*b[c*4+2]+a[12+l]*b[c*4+3];return r};
const put=(t,q,s)=>{const [x,y,z,w]=q,[a,b,c]=s;return[(1-2*(y*y+z*z))*a,2*(x*y+z*w)*a,2*(x*z-y*w)*a,0,2*(x*y-z*w)*b,(1-2*(x*x+z*z))*b,2*(y*z+x*w)*b,0,2*(x*z+y*w)*c,2*(y*z-x*w)*c,(1-2*(x*x+y*y))*c,0,t[0],t[1],t[2],1]};
const det=m=>m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],length=v=>Math.hypot(...v),unit=v=>{const n=length(v);return n>0?v.map(x=>x/n):null};
/** the turn of a matrix whose columns are x, y and z */
function turn(x,y,z){const t=x[0]+y[1]+z[2];if(t>0){const s=.5/Math.sqrt(t+1);return[(y[2]-z[1])*s,(z[0]-x[2])*s,(x[1]-y[0])*s,.25/s]}
 if(x[0]>y[1]&&x[0]>z[2]){const s=2*Math.sqrt(1+x[0]-y[1]-z[2]);return[.25*s,(y[0]+x[1])/s,(z[0]+x[2])/s,(y[2]-z[1])/s]}
 if(y[1]>z[2]){const s=2*Math.sqrt(1+y[1]-x[0]-z[2]);return[(y[0]+x[1])/s,.25*s,(z[1]+y[2])/s,(z[0]-x[2])/s]}
 const s=2*Math.sqrt(1+z[2]-x[0]-y[1]);return[(z[0]+x[2])/s,(z[1]+y[2])/s,.25*s,(x[1]-y[0])/s]}
/** place, turn and size of a matrix. What is slanted gets straight */
function split(m){const c=[0,1,2].map(i=>m.slice(i*4,i*4+3)),s=c.map(length);if(det(m)<0)s[0]=-s[0];return{t:m.slice(12,15),q:s.every(Boolean)?turn(...c.map((v,i)=>v.map(x=>x/s[i]))):[0,0,0,1],s}}
const list=(v,n,what)=>{const a=Array.from(v,Number);if(a.length!==n||!a.every(Number.isFinite))throw Error(`${what} has ${n} numbers`);return Object.freeze(a)};

/** Something with a place. position, rotation (a quaternion: x, y, z, w) and scale are lists that can't be changed in place: set a new one */
export class Node{
 #t=Object.freeze([0,0,0]);#q=Object.freeze([0,0,0,1]);#s=Object.freeze([1,1,1]);#m=null;parent=null;children=[];visible=true;
 constructor({name="",position,rotation,scale,visible=true}={}){this.name=name;if(position)this.position=position;if(rotation)this.rotation=rotation;if(scale)this.scale=scale;this.visible=visible}
 get position(){return this.#t}set position(v){this.#t=list(v,3,"position");this.#m=null;this.moved()}
 get rotation(){return this.#q}set rotation(v){const a=list(v,4,"rotation"),n=Math.hypot(...a);if(!n)throw Error("a rotation isn't all zeros");this.#q=Object.freeze(a.map(x=>x/n));this.#m=null;this.moved()}
 get scale(){return this.#s}set scale(v){this.#s=list(typeof v==="number"?[v,v,v]:v,3,"scale");this.#m=null;this.moved()}
 /** within the parent: 16 numbers, column by column. Setting it sets position, rotation and scale */
 get local(){return this.#m??=Object.freeze(put(this.#t,this.#q,this.#s))}set local(m){const {t,q,s}=split(list(m,16,"local"));this.#t=Object.freeze(t);this.#q=Object.freeze(q);this.#s=Object.freeze(s);this.#m=null;this.moved()}
 moved(){}
 /** in the world, as it is now */
 get world(){return this.parent?times(this.parent.world,this.local):this.local.slice()}
 /** true if this and everything above it is visible */
 get shown(){return this.visible&&(this.parent?.shown??true)}
 /** puts nodes into this one, and takes them out of where they were. Returns the first */
 add(...nodes){for(const n of nodes){if(!(n instanceof Node)||n instanceof Part)throw Error(n instanceof Part?"parts of a file stay where they are":"only nodes can be added. A model needs scene.add() or new ModelNode()");for(let a=this;a;a=a.parent)if(a===n)throw Error("a node can't be inside of itself");n.remove();n.parent=this;this.children.push(n)}return nodes[0]}
 remove(){const l=this.parent?.children;if(l){l.splice(l.indexOf(this),1);this.parent=null}return this}
 /** calls f for this node and all below it */
 each(f){f(this);for(const c of this.children.slice())c.each(f)}
 /** the first node of that name, this one included */
 find(name){if(this.name===name)return this;for(const c of this.children){const r=c.find(name);if(r)return r}return null}
 /** turns the node so that its front looks at a point of the world. For cameras and lights that is where they look and shine, for others their +z side */
 lookAt(at,up=[0,1,0]){at=list(at,3,"a point");const w=this.world,from=w.slice(12,15),way=unit(at.map((v,i)=>v-from[i]));if(!way)return this;const z=this.backwards?way.map(v=>-v):way,x=unit(cross(up,z))??unit(cross(Math.abs(z[2])>.9?[1,0,0]:[0,0,1],z)),q=turn(x,cross(z,x),z);
  if(!this.parent){this.rotation=q;return this}const p=split(this.parent.world).q,[a,b,c,d]=[-p[0],-p[1],-p[2],p[3]],[e,f,g,h]=q;this.rotation=[d*e+a*h+b*g-c*f,d*f-a*g+b*h+c*e,d*g+a*f-b*e+c*h,d*h-a*e-b*f-c*g];return this}}

/** A light. type: "directional", "point" or "spot". It shines along its -z axis, as in glTF. shadow: true, or {size, softness, bias, cascades, distance, near} */
export class Light extends Node{backwards=true;
 constructor({type="directional",color=[1,1,1],intensity=1,range=0,innerConeAngle=0,outerConeAngle=Math.PI/4,shadow=false,direction,...o}={}){super(o);Object.assign(this,{type,color,intensity,range,innerConeAngle,outerConeAngle,shadow});if(direction){const w=this.position;this.lookAt(w.map((v,i)=>v+direction[i]))}}}
/** A camera that looks along its -z axis. fov: angle from bottom to top. height: a picture without perspective, that high. near, far: found from the scene if they aren't given */
export class Camera extends Node{backwards=true;constructor({fov=Math.PI/4,height=null,near=null,far=null,...o}={}){super(o);Object.assign(this,{fov,height,near,far})}}

/** A part of a file: what glTF calls a node. A clip that plays wins over what is set here */
class Part extends Node{constructor(file,index,o,local){super(o);this.file=file;this.index=index;if(local)this.local=local;this.ready=true}
 moved(){if(this.ready){if(det(this.local)*this.sign<=0){this.sign=0;throw Error("a part of a file can't be mirrored or made flat")}this.edited=true;this.file.edited=true}}
 get world(){const f=this.file;f.settle();const {inner}=f.model,at=inner.p[2]+this.index*16,m=Array.from(inner.f.subarray(at,at+16));return times(f.place(),m)}}
/** A model in the tree. Its children are the parts of the file, as far as someone has asked for them, and what was added */
export class ModelNode extends Node{#parts=null;#cameras=null;edited=false;
 constructor(model,o){super(o);if(!model?.inner)throw Error("this isn't a model of renderer.load()");this.model=model}
 place(){return super.world}get world(){return super.world}
 /** the parts of the file, by their number in it */
 get parts(){if(this.#parts)return this.#parts;const {json,p}=this.model.inner,N=json.nodes??[],made=N.map((n,i)=>{const r=new Part(this,i,{name:n.name??"",visible:this.model.inner.shown(i),...(!n.matrix&&{position:n.translation,rotation:n.rotation,scale:n.scale})},n.matrix);r.sign=Math.sign(det(r.local));r.mesh=n.mesh;return r}),child=new Set();
  N.forEach((n,i)=>{for(const c of n.children??[])if(made[c]&&c!==i&&!child.has(c)){child.add(c);made[c].parent=made[i];made[i].children.push(made[c])}});
  for(const i of json.scenes?.[json.scene??0]?.nodes??N.map((_,i)=>i).filter(i=>!child.has(i)))if(made[i]&&!made[i].parent){made[i].parent=this;this.children.push(made[i])}return this.#parts=made}
 find(name){this.parts;return super.find(name)}
 each(f){super.each(f)}
 /** the cameras in the file, as cameras that follow its parts. Always the same ones. A clip can also change what they show */
 get cameras(){if(this.#cameras)return this.#cameras;const {json}=this.model.inner;return this.#cameras=this.parts.flatMap((q,i)=>{const c=json.cameras?.[json.nodes[i].camera];if(!c)return[];const v=c.perspective??c.orthographic??{},n=new Camera({name:q.name,...(c.orthographic?{height:2*v.ymag}:{fov:v.yfov}),near:v.znear,far:v.zfar});n.parent=q;n.index=i;return[n]})}
 get clips(){return this.model.clips}
 /** as model.pose() */
 pose(clip,seconds){this.settle();this.model.pose(clip,seconds);const {p,f,hides}=this.model.inner;if(this.#parts&&hides)for(const q of this.#parts)q.visible=f[p[45]+q.index*2]!==0;
  if(this.#cameras)for(const c of this.#cameras)for(let i=0;i<p[44];i++){const r=p[43]+i*8;if(p[r]!==c.index)continue;if(p[r+1])c.height=2*f[r+2];else c.fov=f[r+2];c.near=f[r+4];c.far=f[r+5]>0?f[r+5]:null}}
 /** the same model once more, with parts of its own that are where they are in the file */
 clone(o={}){return new ModelNode(this.model.clone(),{name:this.name,position:this.position,rotation:this.rotation,scale:this.scale,...o})}
 /** brings changed parts to the GPU */
 settle(){if(!this.edited)return;this.edited=false;const {p,f,motion,crowd,within,send,bend}=this.model.inner,nodesAt=p[2],touched=new Set();
  const down=(q,m,on)=>{on||=q.edited;const at=nodesAt+q.index*16;if(on){touched.add(q.index);if(!motion?.local(q.index,q.edited?[...q.position,...q.rotation,...q.scale]:null,q.edited?q.local:null))f.set(times(m,q.local),at);q.edited=false}const here=on&&!motion?.has(q.index)?times(m,q.local):f.subarray(at,at+16);for(const c of q.children)if(c instanceof Part)down(c,here,on)};
  for(const q of this.#parts)if(q.parent===this)down(q,ONE,false);motion?.settle();
  // what hangs on the parts: instances, lights, and the middles that glass is sorted by
  const boxes=p[42],done=new Set();for(let i=0;i<p[5];i++){const d=p[4]+i*32,b=boxes+i*8,n=p[b+3];if(!touched.has(n))continue;const c=p[d+31];
   if(c&&!done.has(c)){done.add(c);const row=p[37]+(c-1)*18,box=f.slice(24,30);for(let k=0;k<p[row+1];k++)f.set(f.subarray(nodesAt+n*16,nodesAt+n*16+16),nodesAt+(p[row]+k)*16);crowd(p,f,row,nodesAt,within);f.set(box,24)}
   const m=nodesAt+n*16,mid=[0,1,2].map(k=>(f[b+k]+f[b+4+k])/2);for(let k=0;k<3;k++)f[d+28+k]=f[m+k]*mid[0]+f[m+4+k]*mid[1]+f[m+8+k]*mid[2]+f[m+12+k]}
  for(let i=0;i<p[34];i++){const l=p[33]+i*16,n=nodesAt+p[l+13]*16;if(!touched.has(p[l+13]))continue;const d=Math.hypot(f[n+8],f[n+9],f[n+10]);for(let k=0;k<3;k++){f[l+4+k]=f[n+12+k];f[l+8+k]=d>0?f[n+8+k]/d:0}}
  send(nodesAt,p[3]*16);if(p[34])send(p[33],p[34]*16);bend()}
 /** which draws belong to parts that aren't visible */
 hide(){if(!this.#parts)return;const {p,f,veil,send}=this.model.inner;if(p[45]){const v=this.model.version;for(const q of this.#parts)f[p[45]+q.index*2]=+q.visible;veil();if(p[34]&&this.model.version!==v)send(p[33],p[34]*16);return}let any=false;for(const l of [this.model.solid,this.model.blended])for(const x of l){let on=true;for(let q=this.#parts[p[p[42]+x.i*8+3]];q instanceof Part;q=q.parent)on&&=q.visible;if(!!x.hidden===on){x.hidden=!on;any=true}}if(any)this.model.version++}}

const same=(a,b)=>{if(!a||!b)return a===b;for(let i=0;i<16;i++)if(Math.fround(a[i])!==b[i])return false;return true};
/** The root of a tree, drawn by a renderer of createRenderer(). Lights need its option {lights: true} */
export class Scene extends Node{
 constructor(renderer,{background=[0,0,0],floor=false}={}){super();this.renderer=renderer;this.background=background;this.floor=floor;this.time=0}
 /** nodes, or models: those get a node, which is returned */
 add(first,...more){if(first?.inner&&!(first instanceof Node))return super.add(new ModelNode(first,more[0]));return super.add(first,...more)}
 /** what there is to draw now. Also brings everything to its place */
 collect(){const models=[],lights=[];const walk=(n,m)=>{if(!n.visible)return;if(n instanceof ModelNode){n.settle();const flat=same(m,Float32Array.from(ONE));if(!same(flat?null:m,n.model.stands??null))n.model.matrix=flat?null:m;n.hide();models.push(n.model)}
   else if(n instanceof Light){const z=unit(m.slice(8,11))??[0,1,0];lights.push({type:n.type,color:n.color,intensity:n.intensity,range:n.range,innerConeAngle:n.innerConeAngle,outerConeAngle:n.outerConeAngle,shadow:n.shadow,position:m.slice(12,15),direction:z.map(v=>-v)})}
   for(const c of n.children)walk(c,c instanceof Part?c.children.some(x=>!(x instanceof Part))||deep(c)?c.world:m:times(m,c.local))},deep=q=>q.children.some(c=>!(c instanceof Part)||deep(c));walk(this,this.local);return{models,lights}}
 /** the box around all models: {min, max}, or null */
 get box(){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const m of this.collect().models){const b=m.boxes(true);for(let i=0;i<b.length;i+=6)if(b[i+3]>=0)for(let k=0;k<3;k++){min[k]=Math.min(min[k],b[i+k]-b[i+3+k]);max[k]=Math.max(max[k],b[i+k]+b[i+3+k])}}return min[0]<=max[0]?{min,max}:null}
 /** target: a texture. Not needed with a renderer that was made for a canvas */
 render(camera,target){const {models,lights}=this.collect(),w=camera.world,[x,y,z]=[0,1,2].map(i=>unit(w.slice(i*4,i*4+3))??[0,0,0]),eye=w.slice(12,15),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],view=[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
  let {near,far}=camera;const flat=camera.height!=null;if(near==null||far==null){let a=Infinity,b=-Infinity,r=0;for(const m of models){const q=m.boxes();const add=(c,h)=>{const d=-(z[0]*(c[0]-eye[0])+z[1]*(c[1]-eye[1])+z[2]*(c[2]-eye[2])),e=Math.abs(z[0])*h[0]+Math.abs(z[1])*h[1]+Math.abs(z[2])*h[2];a=Math.min(a,d-e);b=Math.max(b,d+e);r=Math.max(r,...h)};let some=false;for(let i=0;i<q.length;i+=6)if(q[i+3]>=0){some=true;add([q[i],q[i+1],q[i+2]],[q[i+3],q[i+4],q[i+5]])}
     // skins without a box of their own
     if(!some||q.some((v,i)=>i%6===3&&v<0)){if(m.box){const M=m.stands??ONE,c=m.box.min.map((v,k)=>(v+m.box.max[k])/2),h=m.box.max.map((v,k)=>v-c[k]),s=Math.max(...[0,1,2].map(k=>length(Array.from(M).slice(k*4,k*4+3))))*length(h);add([0,1,2].map(k=>M[k]*c[0]+M[4+k]*c[1]+M[8+k]*c[2]+M[12+k]),[s,s,s])}}}
    if(this.floor){b+=6*r;a-=6*r}if(!(b>a)){a=.1;b=100}const more=(b-a)*.02+1e-6;far??=flat?b+more:Math.max(b+more,1e-3);near??=flat?a-more:Math.max(a-more,far/2000);if(!(near<far))near=flat?far-1:far/2000}
  const size=target??this.renderer.canvas,aspect=size.width/size.height,t=flat?2/camera.height:1/Math.tan(camera.fov/2),projection=flat?[t/aspect,0,0,0,0,t,0,0,0,0,1/(near-far),0,0,0,near/(near-far),1]:[t/aspect,0,0,0,0,t,0,0,0,0,far/(near-far),-1,0,0,near*far/(near-far),0];
  this.renderer.render(models,{view:new Float32Array(view),projection:new Float32Array(projection),eye,background:this.background,target,lights,floor:this.floor,time:this.time})}}
export const createScene=(renderer,options)=>new Scene(renderer,options);
