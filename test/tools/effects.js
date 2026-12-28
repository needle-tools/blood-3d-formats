// Small .glb files with Needle's effects, made from the formats alone: NEEDLE_hull_effect, NEEDLE_mesh_impostor, NEEDLE_pixel_impostor and NEEDLE_box_impostor.
// Works in Node and in browsers. node test/tools/effects.js <folder> writes one of each kind. The object in all of them is a box with a ball at one corner.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const l=Math.hypot(...a);return a.map(x=>x/l)},add=(a,b,s=1)=>a.map((x,i)=>x+b[i]*s);

const CRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n});
async function png(width,height,rgba){
	const raw=new Uint8Array(height*(width*4+1));for(let y=0;y<height;y++)raw.set(rgba.subarray(y*width*4,(y+1)*width*4),y*(width*4+1)+1);
	const packed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()),parts=[Uint8Array.of(137,80,78,71,13,10,26,10)];
	const chunk=(type,data)=>{const b=new Uint8Array(data.length+12),v=new DataView(b.buffer);v.setUint32(0,data.length);b.set([...type].map(c=>c.charCodeAt(0)),4);b.set(data,8);let c=~0;for(let i=4;i<b.length-4;i++)c=CRC[(c^b[i])&255]^c>>>8;v.setUint32(b.length-4,~c);parts.push(b)};
	const head=new Uint8Array(13);new DataView(head.buffer).setUint32(0,width);new DataView(head.buffer).setUint32(4,height);head.set([8,6],8);chunk("IHDR",head);chunk("IDAT",packed);chunk("IEND",new Uint8Array(0));
	const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}

/** Collects what goes into a file */
class File{
	json={asset:{version:"2.0",generator:"brb test"},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}]};parts=[];size=0;
	view(bytes,more){bytes=new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);this.json.bufferViews.push({buffer:0,byteOffset:this.size,byteLength:bytes.length,...more});this.parts.push([this.size,bytes]);this.size+=bytes.length+3&~3;return this.json.bufferViews.length-1}
	numbers(data,type,box){const n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type],a={bufferView:this.view(data),componentType:{Float32Array:5126,Uint16Array:5123,Uint32Array:5125,Uint8Array:5121}[data.constructor.name],count:data.length/n,type};
		if(box){a.min=Array(n).fill(Infinity);a.max=Array(n).fill(-Infinity);data.forEach((x,i)=>{a.min[i%n]=Math.min(a.min[i%n],x);a.max[i%n]=Math.max(a.max[i%n],x)})}this.json.accessors.push(a);return this.json.accessors.length-1}
	async image(width,height,rgba,sampler=0){const j=this.json;(j.images??=[]).push({bufferView:this.view(await png(width,height,rgba)),mimeType:"image/png"});(j.textures??=[]).push({source:j.images.length-1,sampler});return{index:j.textures.length-1}}
	bytes(){this.json.buffers[0].byteLength=this.size;let text=new TextEncoder().encode(JSON.stringify(this.json));const n=text.length+3&~3,b=new Uint8Array(28+n+this.size),v=new DataView(b.buffer);[0x46546c67,2,b.length,n,0x4e4f534a].forEach((x,i)=>v.setUint32(i*4,x,true));b.fill(32,20,20+n);b.set(text,20);v.setUint32(20+n,this.size,true);v.setUint32(24+n,0x004e4942,true);for(const [at,p] of this.parts)b.set(p,28+n+at);return b}
}
const NEAREST={magFilter:9728,minFilter:9728,wrapS:33071,wrapT:33071},LINEAR={magFilter:9729,minFilter:9729,wrapS:33071,wrapT:33071};

// ---- the object

export const HALF=[.65,.7,.425];
const BOX={at:[-.15,0,-.125],half:[.5,.7,.3]},BALL={at:[.3,.35,.075],r:.35};
/** Where a ray meets the object first. {t, n} or null */
function meet(o,d){
	let best=null;const lo=[-Infinity,0],inv=d.map(x=>1/(Math.abs(x)<1e-9?1e-9:x));let far=Infinity;
	for(let k=0;k<3;k++){const a=(BOX.at[k]-BOX.half[k]-o[k])*inv[k],b=(BOX.at[k]+BOX.half[k]-o[k])*inv[k];if(Math.min(a,b)>lo[0]){lo[0]=Math.min(a,b);lo[1]=k}far=Math.min(far,Math.max(a,b))}
	if(lo[0]<=far&&far>0){const n=[0,0,0];n[lo[1]]=d[lo[1]]>0?-1:1;best={t:lo[0],n}}
	const c=add(o,BALL.at,-1),b=dot(c,d),q=b*b-dot(c,c)+BALL.r**2;if(q>=0){const t=-b-Math.sqrt(q);if(!best||t<best.t)best={t,n:unit(add(add(o,d,t),BALL.at,-1))}}
	return best}
const color=p=>[0,1,2].map(k=>Math.round(clamp(60+130*(p[k]/HALF[k]*.5+.5)+(Math.floor((p[0]+p[1]+p[2])*6)&1?40:0),0,255)));
const inside=p=>[0,1,2].every(k=>Math.abs(p[k]-BOX.at[k])<=BOX.half[k])||Math.hypot(...add(p,BALL.at,-1))<=BALL.r;

// ---- hulls

/** A lumpy closed shell with few triangles. skin: two joints and a clip that bends it. values: of the mode, what is missing has its usual value */
export function hull(mode,values={},{skin=false,required=false}={}){
	const f=new File(),j=f.json,p=[],n=[],ix=[],W=14,H=9;
	for(let y=0;y<=H;y++)for(let x=0;x<W;x++){const v=y/H*Math.PI,u=x/W*2*Math.PI,d=[Math.sin(v)*Math.cos(u),Math.cos(v),Math.sin(v)*Math.sin(u)],r=.62+.12*Math.sin(d[0]*4+1)*Math.cos(d[2]*3)+.1*d[1];p.push(...d.map((c,k)=>c*r*(k===1?1.2:1)));n.push(...d)}
	for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=y*W+x,b=y*W+(x+1)%W,c=a+W,d=b+W;if(y>0)ix.push(a,b,c);if(y<H-1)ix.push(b,d,c)}
	const attributes={POSITION:f.numbers(new Float32Array(p),"VEC3",true),NORMAL:f.numbers(new Float32Array(n),"VEC3")};
	j.materials.push({pbrMetallicRoughness:{baseColorFactor:[.5,.5,.55,1],roughnessFactor:.7,metallicFactor:0}});j.nodes.push({mesh:0});j.scenes[0]={nodes:[0],extensions:{NEEDLE_hull_effect:{version:1,mode,values}}};
	if(skin){
		const count=p.length/3,joints=new Uint8Array(count*4),weights=new Float32Array(count*4);for(let i=0;i<count;i++){const w=clamp(p[i*3+1]*.8+.5,0,1);joints[i*4+1]=1;weights[i*4]=1-w;weights[i*4+1]=w}
		attributes.JOINTS_0=f.numbers(joints,"VEC4");attributes.WEIGHTS_0=f.numbers(weights,"VEC4");
		j.nodes[0].skin=0;j.nodes.push({children:[2]},{translation:[0,0,0]});j.scenes[0].nodes.push(1);j.skins=[{joints:[1,2]}];
		j.animations=[{channels:[{sampler:0,target:{node:2,path:"rotation"}}],samplers:[{input:f.numbers(new Float32Array([0,1,2]),"SCALAR",true),output:f.numbers(new Float32Array([0,0,0,1,0,0,Math.sin(.35),Math.cos(.35),0,0,0,1]),"VEC4")}]}];
	}
	j.meshes.push({primitives:[{attributes,indices:f.numbers(new Uint16Array(ix),"SCALAR"),material:0}]});j.extensionsUsed=["NEEDLE_hull_effect"];if(required)j.extensionsRequired=["NEEDLE_hull_effect"];return f.bytes()}

// ---- octahedral

const sign=x=>x<0?-1:1,encode=n=>{const s=Math.abs(n[0])+Math.abs(n[1])+Math.abs(n[2]);let [x,y]=[n[0]/s,n[1]/s];if(n[2]<0)[x,y]=[(1-Math.abs(y))*sign(x),(1-Math.abs(x))*sign(y)];return[x,y].map(v=>Math.round((v*.5+.5)*255))};
const direction=(u,v,full)=>{if(!full)return unit([u-v,1-Math.abs(u-v)-Math.abs(u+v-1),u+v-1]);let x=u*2-1,z=v*2-1,y=1-Math.abs(x)-Math.abs(z);if(y<0)[x,z]=[sign(x)*(1-Math.abs(z)),sign(z)*(1-Math.abs(x))];return unit([x,y,z])};
/** compact: normals with roughness and metal, depth of 10 bits with occlusion and outline. sdf: the outline is in the alpha of the colour, and there is no texture for roughness */
export async function octahedral({mapping="hemisphere",frames=5,resolution=64,padding=4,steps=4,compact=false,glow=false,sdf=false,better=0}={}){
	const single=mapping==="single";if(single)frames=1;const f=new File(),j=f.json,size=frames*resolution,wide=compact&&glow?2:1,radius=Math.hypot(...HALF)*1.02,view=[],look=unit([.3,.4,1]);
	const base=new Uint8Array(size*wide*size*4),normal=new Uint8Array(size*size*4),third=new Uint8Array(size*size*4),light=new Uint8Array(size*size*4);
	for(let fy=0;fy<frames;fy++)for(let fx=0;fx<frames;fx++){
		const d=single?look:direction(fx/(frames-1),fy/(frames-1),mapping==="full"),r=unit(cross(Math.abs(d[1])>.999?[0,0,-1]:[0,1,0],d)),u=unit(cross(d,r)),half=[r,u].map(a=>a.reduce((s,x,k)=>s+Math.abs(x)*HALF[k],0)*1.03),hit=[],inner=resolution-2*padding;
		view.push(-half[0],-half[1],half[0],half[1]);
		for(let y=0;y<resolution;y++)for(let x=0;x<resolution;x++){const a=((x+.5-padding)/inner*2-1)*half[0],b=((y+.5-padding)/inner*2-1)*half[1];hit.push([meet(r.map((_,k)=>r[k]*a+u[k]*b+d[k]*radius),d.map(x=>-x)),a,b])}
		for(let y=0;y<resolution;y++)for(let x=0;x<resolution;x++){
			const k=y*resolution+x,on=!!hit[k][0];let far=4,near=k;for(let q=-4;q<=4;q++)for(let p=-4;p<=4;p++){const X=x+p,Y=y+q;if(X<0||Y<0||X>=resolution||Y>=resolution)continue;const l=Math.hypot(p,q);if(!!hit[Y*resolution+X][0]!==on&&l<far){far=l;near=Y*resolution+X}}
			const edge=Math.round(255*clamp(.5+(on?1:-1)*(far-.5)/8,0,1)),[h,a,b]=hit[on?k:near],o=(fy*resolution+y)*size+fx*resolution+x,at=((fy*resolution+y)*size*wide+fx*resolution+x)*4;
			const c=h?color(r.map((_,k)=>r[k]*a+u[k]*b+d[k]*(radius-h.t))):[120,120,120],z=on?h.t/(2*radius):1,m=h?encode([dot(h.n,r),dot(h.n,u),dot(h.n,d)]):[128,128];
			base.set([...c,sdf?edge:on?255:0],at);const e=h&&h.n[1]>.9?[200,90,20]:[0,0,0];light.set([...e,255],o*4);if(wide===2)base.set([...e,on?255:0],at+size*4);
			const rough=h&&h.n[1]>.9?90:170,metal=c[0]>150?200:0,shade=h?Math.round(200+55*Math.max(0,h.n[1])):255;
			if(compact){normal.set([...m,rough,metal],o*4);const t=Math.round(z*1023);third.set([t>>2,(t&3)*85,shade,edge],o*4)}else{const t=Math.round(z*65535);normal.set([...m,t>>8,t&255],o*4);third.set([shade,rough,metal,edge],o*4)}
		}
	}
	j.samplers=[LINEAR];const textures={baseColor:await f.image(size*wide,size,base),normalDepth:await f.image(size,size,normal)};if(compact)textures.geometry=await f.image(size,size,third);else{if(!sdf)textures.material=await f.image(size,size,third);if(glow)textures.emissive=await f.image(size,size,light)}
	const e={version:1,mapping,frames,frameResolution:resolution,padding,radius,boundsMin:HALF.map(x=>-x),boundsMax:HALF,center:[0,0,0],viewBounds:view,coverageEncoding:sdf?"sdf-base-alpha":"captured-alpha+sdf-material",captureAlphaCutoff:.5,alphaCutoff:.5,blendZone:.85,parallaxSteps:steps,depthDerivedWeights:true,castShadow:true,receiveShadow:true,material:{occlusion:1,roughness:.8,metalness:0},...single?{captureDirection:look}:{},...compact?{compression:{version:4,layout:"compact-atlas-v4",depthEncoding:"lossless-geometry10-rgba",materialFrameResolution:resolution,emissive:glow}}:{},textures};
	const q=radius,m=1/frames;j.meshes.push({primitives:[{attributes:{POSITION:f.numbers(new Float32Array([-q,-q,0,q,-q,0,q,q,0,-q,q,0]),"VEC3",true),NORMAL:f.numbers(new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),"VEC3"),TEXCOORD_0:f.numbers(new Float32Array([0,0,m/wide,0,m/wide,m,0,m]),"VEC2")},indices:f.numbers(new Uint16Array([0,1,2,0,2,3]),"SCALAR"),material:0,extensions:{NEEDLE_mesh_impostor:e}}]});
	j.materials.push({alphaMode:"MASK",doubleSided:true,pbrMetallicRoughness:{baseColorTexture:textures.baseColor,metallicFactor:0}});j.nodes.push({mesh:0});j.scenes[0].nodes=[0];j.extensionsUsed=["NEEDLE_mesh_impostor"];return f.bytes()}

// ---- voxels

/** shell: the faces of the voxels as triangles. Without: only a box, which version 4 allows. display: as in the file */
export async function pixels({n=24,sparse=true,shell=true,display}={}){
	const f=new File(),j=f.json,low=HALF.map(x=>-Math.max(...HALF)),step=2*Math.max(...HALF)/n,middle=(x,y,z)=>[x,y,z].map((c,k)=>low[k]+(c+.5)*step),full=(x,y,z)=>[x,y,z].every(c=>c>=0&&c<n)&&inside(middle(x,y,z)),SIDES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
	const cells=[];for(let y=0;y<n;y++)for(let z=0;z<n;z++)for(let x=0;x<n;x++)if(full(x,y,z)&&SIDES.some(s=>!full(x+s[0],y+s[1],z+s[2])))cells.push([x,y,z]);
	const columns=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/columns),W=sparse?64:columns*n,H=sparse?Math.ceil(cells.length/64):rows*n,base=new Uint8Array(W*H*4),normal=new Uint8Array(W*H*4),orm=new Uint8Array(W*H*4),words=Math.ceil(n**3/32),IW=32,IH=Math.ceil(words*2/IW),bits=new Uint32Array(IW*IH);
	const place=(c,i)=>sparse?[i%W,Math.floor(i/W)]:[c[1]%columns*n+c[0],Math.floor(c[1]/columns)*n+c[2]];
	if(!sparse)for(let y=0;y<n;y++)for(let z=0;z<n;z++)for(let x=0;x<n;x++)if(full(x,y,z)){const [a,b]=place([x,y,z]);base[(b*W+a)*4+3]=255}
	cells.forEach((c,i)=>{const [x,y]=place(c,i),o=(y*W+x)*4,open=SIDES.filter(s=>!full(c[0]+s[0],c[1]+s[1],c[2]+s[2])),d=unit(open.reduce((a,b)=>add(a,b),[1e-4,2e-4,3e-4]));base.set([...color(middle(...c)),255],o);normal.set([...d.map(v=>Math.round((v*.5+.5)*255)),255],o);orm.set([230,c[1]>n/2?90:180,c[0]>n/2?200:0,255],o);const l=c[0]+c[2]*n+c[1]*n*n;bits[(l>>5)*2]|=1<<(l&31)});
	let rank=0;for(let w=0;w<words;w++){bits[w*2+1]=rank;for(let b=bits[w*2];b;b&=b-1)rank++}
	const p=[],nn=[],uv=[],mid=[],corner=[],mask=[],ix=[];
	cells.forEach((c,i)=>{const [x,y]=place(c,i),m=middle(...c),open=SIDES.map(s=>!full(c[0]+s[0],c[1]+s[1],c[2]+s[2])),bits=[1,0,4,5,3,2].reduce((s,q,k)=>s|(open[[1,0,5,4,3,2][k]]?1<<k:0),0);
		SIDES.forEach((s,k)=>{if(!open[k])return;const a=k<2?[0,1,0]:[1,0,0],b=cross(s,a),v=p.length/3;for(const [q,r] of [[-1,-1],[1,-1],[1,1],[-1,1]]){p.push(...m.map((t,w)=>t+(s[w]+a[w]*q+b[w]*r)*step/2));nn.push(...s);uv.push((x+.5)/W,(y+.5)/H);mid.push(...m);corner.push(q,r);mask.push(bits)}ix.push(v,v+1,v+2,v,v+2,v+3)})});
	if(!shell){p.length=nn.length=uv.length=ix.length=0;SIDES.forEach((s,k)=>{const a=k<2?[0,1,0]:[1,0,0],b=cross(s,a),v=p.length/3;for(const [q,r] of [[-1,-1],[1,-1],[1,1],[-1,1]]){p.push(...s.map((_,w)=>(s[w]+a[w]*q+b[w]*r)*HALF[w]));nn.push(...s);uv.push(.5,.5)}ix.push(v,v+1,v+2,v,v+2,v+3)})}
	j.samplers=[NEAREST];const attributes={POSITION:f.numbers(new Float32Array(p),"VEC3",true),NORMAL:f.numbers(new Float32Array(nn),"VEC3"),TEXCOORD_0:f.numbers(new Float32Array(uv),"VEC2")};if(shell){attributes._VOXEL_CENTER=f.numbers(new Float32Array(mid),"VEC3");attributes._VOXEL_CORNER=f.numbers(new Float32Array(corner),"VEC2");attributes._VOXEL_FACE_MASK=f.numbers(new Float32Array(mask),"SCALAR")}
	const extent=[0,1,2].map(()=>step*n),e={version:shell?sparse?3:2:"4.0",dimensions:[n,n,n],atlasColumns:sparse?0:columns,atlasRows:sparse?0:rows,volumeMin:low,volumeSize:extent,occupiedMin:HALF.map(x=>-x-step/2),occupiedSize:HALF.map(x=>2*x+step),alphaCutoff:.5,storage:sparse?"sparse":"dense",...sparse?{surfaceCount:cells.length,surfaceAtlasSize:[W,H],indexAtlasSize:[IW,IH]}:{},...shell?{}:{voxelShell:false},...display?{display}:{},atlas:await f.image(W,H,base),normalAtlas:await f.image(W,H,normal),ormAtlas:await f.image(W,H,orm)};
	if(sparse){e.indexAtlas=await f.image(IW,IH,new Uint8Array(bits.buffer));e.surfacePoints=f.numbers(new Uint8Array(cells.flatMap(c=>c)),"VEC3")}
	j.meshes.push({primitives:[{attributes,indices:f.numbers(new Uint32Array(ix),"SCALAR"),material:0,extensions:{NEEDLE_pixel_impostor:e}}]});j.materials.push({pbrMetallicRoughness:{baseColorTexture:e.atlas,metallicRoughnessTexture:e.ormAtlas}});j.nodes.push({mesh:0});j.scenes[0].nodes=[0];j.extensionsUsed=["NEEDLE_pixel_impostor"];return f.bytes()}

// ---- boxes

const FACES=[{n:[1,0,0],r:[0,0,-1],u:[0,1,0]},{n:[-1,0,0],r:[0,0,1],u:[0,1,0]},{n:[0,1,0],r:[1,0,0],u:[0,0,-1]},{n:[0,-1,0],r:[1,0,0],u:[0,0,1]},{n:[0,0,1],r:[1,0,0],u:[0,1,0]},{n:[0,0,-1],r:[-1,0,0],u:[0,1,0]}];
/** settings: depthMode, interpolation, transparency, alphaMode, mode */
export async function box({mode="fitted",cell=96,...settings}={}){
	const f=new File(),j=f.json,size=cell*3,maps=[0,1,2,3].map(()=>new Uint8Array(size*size*4)),padding=2,inner=cell-4,views=FACES.map((_,i)=>[i%3*cell,Math.floor(i/3)*cell,cell,cell]),bounds=FACES.flatMap(()=>[65535,0]),blend=settings.alphaMode==="blend",flat=settings.depthMode==="projection";
	FACES.forEach((s,i)=>{const deep=HALF[s.n.findIndex(Math.abs)];for(let y=0;y<cell;y++)for(let x=0;x<cell;x++){
		const a=clamp((x+.5-padding)/inner*2-1,-1,1)*.999,b=clamp((y+.5-padding)/inner*2-1,-1,1)*.999,o=[0,1,2].map(k=>(s.r[k]*a+s.u[k]*b+s.n[k])*HALF[k]),h=meet(add(o,s.n,.01),s.n.map(x=>-x)),at=((views[i][1]+y)*size+views[i][0]+x)*4;if(!h){maps[1].set([0,0,255,255],at);continue}
		const z=flat?0:Math.round(clamp((h.t-.01)/(2*deep),0,1)*65535),q=encode([dot(h.n,s.r),dot(h.n,s.u),dot(h.n,s.n)]);bounds[i*2]=Math.min(bounds[i*2],z);bounds[i*2+1]=Math.max(bounds[i*2+1],z);
		maps[0].set([...color(add(add(o,s.n,.01),s.n,-h.t)),blend?150:255],at);if(blend)for(let k=0;k<3;k++)maps[0][at+k]=maps[0][at+k]*150/255;maps[1].set([...q,z>>8,z&255],at);maps[2].set([230,170,0,255],at);maps[3].set([0,0,0,255],at)}});
	j.samplers=[LINEAR];const textures={};for(const [i,n] of ["baseColor","normalDepth","orm","emissive"].entries())textures[n]=await f.image(size,size,maps[i]);
	const e={version:1,mode,atlasResolution:size,padding,raySteps:16,alphaCutoff:.5,depthMode:"depth",interpolation:"none",transparency:"auto",alphaMode:"opaque",...settings,boxes:[{center:[0,0,0],axes:[[1,0,0],[0,1,0],[0,0,1]],halfSize:HALF,views,depthBounds:bounds,planes:Array(6).fill(0),planeErrors:Array(6).fill(flat?0:1)}],textures};
	const p=[],n=[],uv=[],ix=[];FACES.forEach((s,i)=>{const v=p.length/3;for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){p.push(...[0,1,2].map(k=>(s.n[k]+s.r[k]*a+s.u[k]*b)*HALF[k]));n.push(...s.n);uv.push((views[i][0]+padding+(a+1)/2*inner)/size,(views[i][1]+padding+(b+1)/2*inner)/size)}ix.push(v,v+1,v+2,v,v+2,v+3)});
	j.meshes.push({primitives:[{attributes:{POSITION:f.numbers(new Float32Array(p),"VEC3",true),NORMAL:f.numbers(new Float32Array(n),"VEC3"),TEXCOORD_0:f.numbers(new Float32Array(uv),"VEC2")},indices:f.numbers(new Uint16Array(ix),"SCALAR"),material:0,extensions:{NEEDLE_box_impostor:e}}]});
	j.materials.push({alphaMode:"MASK",pbrMetallicRoughness:{baseColorTexture:textures.baseColor}});j.nodes.push({mesh:0});j.scenes[0].nodes=[0];j.extensionsUsed=["NEEDLE_box_impostor"];return f.bytes()}

export const MODES=["ice","force-field","tech-cage","flames","aura","outline","godrays","wind-frosted","shroud","lava","ivy","heat-haze"];
if(globalThis.process?.argv?.[1]?.endsWith("effects.js")){
	const {mkdir,writeFile}=await import("node:fs/promises"),out=process.argv[2]??"effects";await mkdir(out,{recursive:true});const all={};
	for(const m of MODES){all["hull-"+m]=hull(m);all["hull-"+m+"-skin"]=hull(m,{},{skin:true})}
	Object.assign(all,{"oct-hemisphere":await octahedral(),"oct-full":await octahedral({mapping:"full",frames:6,glow:true}),"oct-single":await octahedral({mapping:"single",resolution:128}),"oct-compact":await octahedral({compact:true,glow:true}),"oct-sdf":await octahedral({sdf:true}),"pixel-sparse":await pixels(),"pixel-dense":await pixels({sparse:false}),"pixel-box":await pixels({shell:false,display:{mode:"raycast"}}),"box-depth":await box(),"box-flat":await box({depthMode:"projection"})});
	for(const n in all)await writeFile(`${out}/${n}.glb`,all[n]);console.log(Object.keys(all).length+" files in "+out)}
