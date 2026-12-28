// Lighting from an HDR image: an equirectangular picture -> a cube map whose mip levels are blurred for roughnesses from 0 to 1 (GGX), for hdr.js to compress.
// The layout is the one three.js uses since r187: level l of n is for the roughness 1-sqrt(1-l/(n-1)), the last level has 8 x 8 pixels per face. Directions are
// stored mirrored in x, as in all cube maps that three.js samples.
const HEAD=`struct E{w:u32,at:u32,n:u32,flip:u32,sw:u32,sh:u32,lod:f32,x:u32};@group(0) @binding(0) var<uniform> l:E;
// flip: 1 the picture's first row is at the bottom. 2: for a flat texture. There every face goes on beyond its edges, by a tenth of the tile on each side, so that
// filtering finds the same pixels as in a cube map and no seam shows
fn dir(g:vec2u)->vec3f{let f=g.y/l.w;let more=select(1.,1.25,(l.flip&2u)!=0u);let u=((f32(g.x)+.5)*2./f32(l.w)-1.)*more;let v=(1.-(f32(g.y%l.w)+.5)*2./f32(l.w))*more;
 switch f{case 0u:{return vec3f(1.,v,-u);}case 1u:{return vec3f(-1.,v,u);}case 2u:{return vec3f(u,1.,-v);}case 3u:{return vec3f(u,-1.,v);}case 4u:{return vec3f(u,v,1.);}default:{return vec3f(-u,v,-1.);}}}
fn pack(c:vec3f)->vec2u{let v=min(c,vec3f(65504.));return vec2u(pack2x16float(v.xy),pack2x16float(vec2f(v.z,0.)));}
`;
// With Metal, every KIND of texture in a shader (2D or cube, read or write ...) adds 60 to 260 ms to compiling it, see docs/SHADERS.md of brb. So only BLUR has one,
// for the sampler, and the others work in buffers.
// the sharp level
const CUBE=HEAD+`@group(0) @binding(1) var<storage,read> s:array<vec2u>;@group(0) @binding(2) var<storage,read_write> o:array<vec2u>;
fn px(x:i32,y:i32)->vec3f{let W=i32(l.sw);let v=s[u32(clamp(y,0,i32(l.sh)-1)*W+(x+W)%W)];return vec3f(unpack2x16float(v.x),unpack2x16float(v.y).x);}
fn sky(d:vec3f)->vec3f{let n=normalize(d);let v=asin(clamp(n.y,-1.,1.))/3.14159265;let p=vec2f((atan2(n.z,-n.x)/6.2831853+.5)*f32(l.sw),(.5+select(-v,v,(l.flip&1u)!=0u))*f32(l.sh))-.5;let i=vec2i(floor(p));let f=p-floor(p);
 return mix(mix(px(i.x,i.y),px(i.x+1,i.y),f.x),mix(px(i.x,i.y+1),px(i.x+1,i.y+1),f.x),f.y);}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=l.w||g.y>=l.w*6u){return;}let d=dir(g.xy);let dx=(dir(g.xy+vec2u(1u,0u))-d)*.25;let r=g.y%l.w;let dy=select(dir(g.xy+vec2u(0u,1u))-d,d-dir(g.xy-vec2u(0u,1u)),r+1u==l.w)*.25;
 o[l.at+g.y*l.w+g.x]=pack((sky(d-dx-dy)+sky(d+dx-dy)+sky(d-dx+dy)+sky(d+dx+dy))*.25);}`;
// the levels to sample from, unblurred: w, at, n pixels from row to row; from sw, sh, x
const HALVE=HEAD+`@group(0) @binding(1) var<storage,read_write> o:array<vec2u>;
fn px(x:u32,y:u32)->vec3f{let v=o[l.sh+y*l.x+x];return vec3f(unpack2x16float(v.x),unpack2x16float(v.y).x);}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=l.w||g.y>=l.w*6u){return;}let x=g.x*2u;let y=g.y*2u;o[l.at+g.y*l.n+g.x]=pack((px(x,y)+px(x+1u,y)+px(x,y+1u)+px(x+1u,y+1u))*.25);}`;
// d: directions around the normal, and the level whose pixels are as large as the share of the sphere that the sample stands for
const BLUR=HEAD+`@group(0) @binding(1) var<storage,read> d:array<vec4f>;@group(0) @binding(2) var<storage,read_write> o:array<vec2u>;@group(0) @binding(3) var t:texture_cube<f32>;@group(0) @binding(4) var s:sampler;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) g:vec3u){if(g.x>=l.w||g.y>=l.w*6u){return;}let n=normalize(dir(g.xy));let a=normalize(cross(select(vec3f(1.,0.,0.),vec3f(0.,0.,1.),abs(n.z)<.9),n));let b=cross(n,a);
 var c=vec3f(0.);var w=0.;for(var i=l.sw;i<l.sw+l.n;i++){let k=d[i];c+=textureSampleLevel(t,s,a*k.x+b*k.y+n*k.z,k.w).rgb*k.z;w+=k.z;}o[l.at+g.y*l.w+g.x]=pack(c/w);}`;

// for levels 1, 2, 3 and the rest. Each level has a quarter of the pixels of the one before, so that it can have more samples at no extra time
export const SAMPLES=[64,128,512,2048];
// n directions, spread like the light that a surface of this roughness reflects when seen from straight above (GGX, normal = view direction)
// bias: how many levels softer the samples are. The sharp levels need less, because their pixels are already as wide as the lobe
export function directions(out,at,n,roughness,size,bias){const a2=roughness**4;
 for(let i=0;i<n;i++){const x=(i+.5)/n,q=1/(1-x+a2*x),z=(1-x-a2*x)*q,r=2*Math.sqrt(a2*x*(1-x))*q,phi=i*2.399963229728653;
  // share of the sphere: 4 pi / (n density) against 4 pi / (6 size^2)
  out.set([r*Math.cos(phi),r*Math.sin(phi),Math.max(z,0),Math.max(0,Math.log2(a2*q*size)+.5*Math.log2(6/(n*a2))+bias)],(at+i)*4)}}

export function environment({dev,pipe,bg,layout}){
 const T=(t,x)=>({visibility:4,...(t==="u"?{buffer:{type:"uniform"}}:t==="r"?{buffer:{type:"read-only-storage"}}:t==="w"?{buffer:{type:"storage"}}:t==="s"?{sampler:{}}:{texture:{viewDimension:t}}),binding:x}),L=(...t)=>layout(t.map(T));
 const lc=L("u","r","w"),lh=L("u","w"),lb=L("u","r","w","cube","s"),sampler=dev.createSampler({magFilter:"linear",minFilter:"linear",mipmapFilter:"linear"});
 let made;const pipes=()=>made??=Promise.all([[CUBE,lc],[HALVE,lh],[BLUR,lb]].map(([c,l])=>pipe(c,["main"],l).then(x=>x[0])));
 /** levels: {w, at}, six faces below each other, in pixels of 8 bytes. raw: the unblurred ones, {w, at, row}. They lie where the blurred ones go later, except
  *  those with rows too short to be copied to a texture, which come after everything else */
 function plan(W,max,flat=false){let w=Math.max(256,2**Math.floor(Math.log2(W/4)));const tile=flat?1.25:1;while(w>256&&(w*(flat?7.5:1)>dev.limits.maxTextureDimension2D||w*w*6*8*4/3*(flat?2.6:1)>max))w/=2;const lv=[];let at=0;for(let k=w;k>=8;k/=2){const t=k*tile;lv.push({w:t,at});at+=t*t*6}const raw=[];for(let k=w,i=0;k>=1;k/=2,i++){const own=k>=32&&!flat;raw.push({w:k,at:own?lv[i].at:at,row:own?k:Math.max(k,32)});if(!own)at+=Math.max(k,32)*k*6}return{w,lv,raw,size:at}}
 /** adds the work to encoder e. from: pixels of the picture, W x H; to: room for plan().size pixels. temp gets what may be destroyed after the submit */
 function record(e,[cube,halve,blur],{lv,raw,w},from,W,H,flipY,to,temp,count=SAMPLES,begin=()=>e.beginComputePass(),flat=false){
  const all=b=>({buffer:b}),n=lv.length,N=lv.map((v,i)=>i?count[Math.min(i,4)-1]:0),sum=N.reduce((a,b)=>a+b),dirs=new Float32Array(sum*4),m=raw.length,u=new Uint32Array(64*(n+m));let at=0;
  lv.forEach((v,i)=>{u.set([v.w,v.at,N[i],+flipY|(flat?2:0),i?at:W,H],i*64);if(i)directions(dirs,at,N[i],1-Math.sqrt(1-i/(n-1)),w,Math.min(i-2,1)*.5);at+=N[i]});u.set([w,raw[0].at,0,+flipY,W,H],n*64);for(let k=1;k<m;k++){const a=raw[k-1],b=raw[k];u.set([b.w,b.at,b.row,0,a.w,a.at,0,a.row],(n+k)*64)}
  const make=(d,usage)=>{const b=dev.createBuffer({size:d.byteLength,usage:usage|8});dev.queue.writeBuffer(b,0,d);temp.push(b);return b},ub=make(u,64),db=make(dirs,128),t=dev.createTexture({size:[w,w,6],mipLevelCount:m,format:"rgba16float",usage:4|2});temp.push(t);
  const U=i=>({buffer:ub,offset:i*256,size:32});let p=begin(0);
  p.setPipeline(cube);p.setBindGroup(0,bg(lc,U(0),all(from),all(to)));p.dispatchWorkgroups(lv[0].w/8,lv[0].w/8*6);if(flat){p.setBindGroup(0,bg(lc,U(n),all(from),all(to)));p.dispatchWorkgroups(w/8,w/8*6)}
  p.setPipeline(halve);for(let k=1;k<m;k++){p.setBindGroup(0,bg(lh,U(n+k),all(to)));p.dispatchWorkgroups(Math.ceil(raw[k].w/8),Math.ceil(raw[k].w*6/8))}p.end();
  raw.forEach((r,k)=>e.copyBufferToTexture({buffer:to,offset:r.at*8,bytesPerRow:r.row*8,rowsPerImage:r.w},{texture:t,mipLevel:k},[r.w,r.w,6]));p=begin(1);
  p.setPipeline(blur);const whole=t.createView({dimension:"cube"});for(let i=1;i<n;i++){p.setBindGroup(0,bg(lb,U(i),all(db),all(to),whole,sampler));p.dispatchWorkgroups(Math.ceil(lv[i].w/8),Math.ceil(lv[i].w*6/8))}p.end()}
 return{pipes,plan,record}}
