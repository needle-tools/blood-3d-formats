// Shaders for Gaussian splats (KHR_gaussian_splatting). Written from the specification. Loaded only for files that have some, see splats.js.
//
// base: 8 words for each splat, more: its spherical harmonics, see splats/pack.blood. table: 32 words for each cloud at one place, then one word for each block of 1024
// splats, which cloud they belong to. Splats are counted over all clouds, and every cloud starts with a new block; that number is what gets sorted.
//  0-11 rows of its matrix   12-20 columns of its rotation   21 first splat in base   22 first word in more   23 flags (1 linear colours, degree << 1)
//  24 its first splat in the count over all   25 how many   26 how much its matrix makes things larger at most
const HEAD=`struct F{clip:mat4x4f,eye:vec4f,size:vec2f,blocks:u32,rows:u32,nearest:u32,shift:u32,mixed:u32,none:u32}
@group(0) @binding(0) var<uniform> f:F;
@group(0) @binding(1) var<storage,read> base:array<u32>;
@group(0) @binding(2) var<storage,read> table:array<u32>;
fn tf(i:u32)->f32{return bitcast<f32>(table[i]);}
fn small(x:u32)->f32{return bitcast<f32>((x<<13u)+0x2b800000u);}
fn row(c:u32,r:u32)->vec4f{let i=c+r*4u;return vec4f(tf(i),tf(i+1u),tf(i+2u),tf(i+3u));}
`;
/** Sorts the visible splats from far to near, with 16 bits for the distance and 8 of them at a time. Each invocation takes one block and goes through it in order, so that
 *  splats with the same distance stay in the order of the file. hist: for each digit and block how many there are, later where they go; then what drawIndirect() reads.
 *  step: which of the programs */
const SORT_HEAD=HEAD+`@group(0) @binding(3) var<storage,read_write> order:array<u32>;
@group(0) @binding(4) var<storage,read_write> temp:array<u32>;
@group(0) @binding(5) var<storage,read_write> hist:array<u32>;
`;
export const SORT={
/** the distance of every splat, 0xffffffff if it can't be seen */
 distance:SORT_HEAD+`@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){let b=id.x;if(b>=f.blocks){return;}
 for(var d=0u;d<256u;d++){hist[d*f.blocks+b]=0u;}
 let c=table[f.rows*32u+b]*32u;let start=b*1024u;let first=table[c+24u];let n=min(1024u,table[c+25u]-(start-first));let x=row(c,0u);let y=row(c,1u);let z=row(c,2u);let grow=tf(c+26u);let at=(table[c+21u]+start-first)*8u;
 // how far a splat reaches in the picture for its distance
 let sx=length(vec3f(f.clip[0].x,f.clip[1].x,f.clip[2].x));let sy=length(vec3f(f.clip[0].y,f.clip[1].y,f.clip[2].y));let sw=length(vec3f(f.clip[0].w,f.clip[1].w,f.clip[2].w));
 for(var i=0u;i<n;i++){let s=at+i*8u;let p=vec4f(bitcast<f32>(base[s]),bitcast<f32>(base[s+1u]),bitcast<f32>(base[s+2u]),1.);let w=vec3f(dot(x,p),dot(y,p),dot(z,p));let q=f.clip*vec4f(w,1.);
  let a=base[s+5u];let r=3.*grow*small(max(max(a&0xffffu,a>>16u),base[s+6u]&0xffffu));var key=0xffffffffu;
  if((base[s+4u]>>16u)!=0u&&q.z>=0.&&q.z<=q.w&&q.w>0.&&abs(q.x)<=q.w+r*(sx+1.3*sw)&&abs(q.y)<=q.w+r*(sy+1.3*sw)){
   key=65535u-min((max(bitcast<u32>(distance(w,f.eye.xyz)),f.nearest)-f.nearest)>>f.shift,65535u);hist[(key&255u)*f.blocks+b]+=1u;}
  order[start+i]=key;}
 for(var i=n;i<1024u;i++){order[start+i]=0xffffffffu;}}`,
/** where the splats of each digit and block go: a running sum. Also how many are visible */
 sum:SORT_HEAD+`var<workgroup> all:array<u32,256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) d:u32){let at=d*f.blocks;var s=0u;for(var b=0u;b<f.blocks;b++){s+=hist[at+b];}all[d]=s;workgroupBarrier();
 var to=0u;for(var k=0u;k<d;k++){to+=all[k];}for(var b=0u;b<f.blocks;b++){let n=hist[at+b];hist[at+b]=to;to+=n;}
 if(d==255u){let a=256u*f.blocks;hist[a]=4u;hist[a+1u]=to;hist[a+2u]=0u;hist[a+3u]=0u;}}`,
 low:SORT_HEAD+`@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){let b=id.x;if(b>=f.blocks){return;}let start=b*1024u;
 for(var i=start;i<start+1024u;i++){let key=order[i];if(key!=0xffffffffu){let h=(key&255u)*f.blocks+b;let to=hist[h];hist[h]=to+1u;temp[to]=((key>>8u)<<24u)|i;}}}`,
 count:SORT_HEAD+`@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){let b=id.x;if(b>=f.blocks){return;}for(var d=0u;d<256u;d++){hist[d*f.blocks+b]=0u;}
 let start=b*1024u;let end=min(start+1024u,hist[256u*f.blocks+1u]);for(var i=start;i<end;i++){hist[(temp[i]>>24u)*f.blocks+b]+=1u;}}`,
 high:SORT_HEAD+`@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){let b=id.x;if(b>=f.blocks){return;}
 let start=b*1024u;let end=min(start+1024u,hist[256u*f.blocks+1u]);for(var i=start;i<end;i++){let v=temp[i];let h=(v>>24u)*f.blocks+b;let to=hist[h];hist[h]=to+1u;order[to]=v&0xffffffu;}}`};
/** the order in which they run */
export const STEPS=["distance","sum","low","count","sum","high"];

/** A splat is a rectangle around the ellipse where its Gaussian ends, at three standard deviations. Colours are multiplied with the opacity */
export const DRAW={vertex:HEAD+`@group(0) @binding(3) var<storage,read> order:array<u32>;
@group(0) @binding(4) var<storage,read> more:array<u32>;
struct V{@builtin(position) p:vec4f,@location(0) uv:vec2f,@location(1) @interpolate(flat) c:vec4f}
fn half(x:u32)->f32{let m=x&0x7fffu;if(m<0x400u){return 0.;}return bitcast<f32>(((x&0x8000u)<<16u)|((m<<13u)+0x38000000u));}
fn byte(i:u32)->f32{return f32(bitcast<i32>(more[i>>2u]<<(24u-(i&3u)*8u))>>24u);}
fn sh(i:u32,k:u32)->vec3f{let a=i+k*3u;return vec3f(byte(a),byte(a+1u),byte(a+2u));}
@vertex fn vs(@builtin(vertex_index) v:u32,@builtin(instance_index) n:u32)->V{
 let e=order[n];let c=table[f.rows*32u+(e>>10u)]*32u;let i=e-table[c+24u];let s=(table[c+21u]+i)*8u;var o:V;
 let a=vec3f(bitcast<f32>(base[s]),bitcast<f32>(base[s+1u]),bitcast<f32>(base[s+2u]));let r=base[s+3u];let t=base[s+4u];let g=base[s+5u];let h=base[s+6u];let l=base[s+7u];
 let X=row(c,0u);let Y=row(c,1u);let Z=row(c,2u);let w=vec3f(dot(X,vec4f(a,1.)),dot(Y,vec4f(a,1.)),dot(Z,vec4f(a,1.)));let q=f.clip*vec4f(w,1.);
 // the rotation: three of its numbers, and the largest one follows from them
 let m=(vec3f(f32(r&32767u),f32((r>>15u)&32767u),f32(t&32767u))-16384.)/23169.767;let b=sqrt(max(1.-dot(m,m),0.));var u=vec4f(b,m);if((r>>30u)==1u){u=vec4f(m.x,b,m.yz);}if((r>>30u)==2u){u=vec4f(m.xy,b,m.z);}if((r>>30u)==3u){u=vec4f(m,b);}
 let A=small(g&0xffffu)*vec3f(1.-2.*(u.y*u.y+u.z*u.z),2.*(u.x*u.y+u.w*u.z),2.*(u.x*u.z-u.w*u.y));
 let B=small(g>>16u)*vec3f(2.*(u.x*u.y-u.w*u.z),1.-2.*(u.x*u.x+u.z*u.z),2.*(u.y*u.z+u.w*u.x));
 let C=small(h&0xffffu)*vec3f(2.*(u.x*u.z+u.w*u.y),2.*(u.y*u.z-u.w*u.x),1.-2.*(u.x*u.x+u.y*u.y));
 // its three axes in the picture, in pixels: how the projection changes along each. Far outside of the picture that would grow without end
 let k=clamp(q.xy/q.w,vec2f(-1.3),vec2f(1.3));let P=mat3x3f(f.clip[0].xyw,f.clip[1].xyw,f.clip[2].xyw);
 let x=P*vec3f(dot(X.xyz,A),dot(Y.xyz,A),dot(Z.xyz,A));let y=P*vec3f(dot(X.xyz,B),dot(Y.xyz,B),dot(Z.xyz,B));let z=P*vec3f(dot(X.xyz,C),dot(Y.xyz,C),dot(Z.xyz,C));let px=f.size*.5/q.w;
 let ax=(x.xy-k*x.z)*px;let ay=(y.xy-k*y.z)*px;let az=(z.xy-k*z.z)*px;
 // the ellipse that these make together, and its own two axes
 let xx=ax.x*ax.x+ay.x*ay.x+az.x*az.x;let yy=ax.y*ax.y+ay.y*ay.y+az.y*az.y;let xy=ax.x*ax.y+ay.x*ay.y+az.x*az.y;
 let d=(xx-yy)*.5;let R=sqrt(d*d+xy*xy);let mid=(xx+yy)*.5;let one=mid+R;let two=max((xx*yy-xy*xy)/max(one,1e-30),0.);
 var along=vec2f(1.,0.);if(R>1e-7*mid){if(d>=0.){along=normalize(vec2f(d+R,xy));}else{along=normalize(vec2f(xy,R-d));}}
 let uv=vec2f(f32(v&1u)*6.-3.,f32(v>>1u)*6.-3.);let off=uv.x*sqrt(one)*along+uv.y*sqrt(two)*vec2f(-along.y,along.x);
 o.p=vec4f(q.xy+off*2./f.size*q.w,q.zw);o.uv=uv;
 var color=vec3f(half(h>>16u),half(l&0xffffu),half(l>>16u));let flags=table[c+23u];let degree=(flags>>1u)&3u;
 if(degree>0u){let D=normalize(w-f.eye.xyz);let v=vec3f(D.x*tf(c+12u)+D.y*tf(c+13u)+D.z*tf(c+14u),D.x*tf(c+15u)+D.y*tf(c+16u)+D.z*tf(c+17u),D.x*tf(c+18u)+D.y*tf(c+19u)+D.z*tf(c+20u));
  var wide=3u;if(degree==2u){wide=7u;}if(degree==3u){wide=12u;}let j=table[c+22u]+i*wide;let J=j*4u;let xq=v.x*v.x;let yq=v.y*v.y;let zq=v.z*v.z;
  var S=.4886025*(v.z*sh(J,1u)-v.y*sh(J,0u)-v.x*sh(J,2u));
  if(degree>1u){S+=1.0925484*(v.x*v.y*sh(J,3u)-v.y*v.z*sh(J,4u)-v.x*v.z*sh(J,6u))+.31539157*(2.*zq-xq-yq)*sh(J,5u)+.54627422*(xq-yq)*sh(J,7u);}
  if(degree>2u){S+=-.59004359*(v.y*(3.*xq-yq)*sh(J,8u)+v.x*(xq-3.*yq)*sh(J,14u))+2.8906114*v.x*v.y*v.z*sh(J,9u)-.4570458*(4.*zq-xq-yq)*(v.y*sh(J,10u)+v.x*sh(J,12u))+.37317633*v.z*(2.*zq-3.*xq-3.*yq)*sh(J,11u)+1.4453057*v.z*(xq-yq)*sh(J,13u);}
  color+=S*half(more[j+wide-1u]>>16u)/127.;}
 color=max(color,vec3f(0.));
 // clouds with linear colours next to others
 if(f.mixed==1u&&(flags&1u)!=0u){color=select(1.055*pow(max(color,vec3f(.0031308)),vec3f(1./2.4))-.055,color*12.92,color<=vec3f(.0031308));}
 o.c=vec4f(color,f32(t>>16u)/65535.);return o;}`,
fragment:`@fragment fn fs(@builtin(position) p:vec4f,@location(0) uv:vec2f,@location(1) @interpolate(flat) c:vec4f)->@location(0) vec4f{let r=dot(uv,uv);let a=select(c.a*exp(-.5*r),0.,r>9.);return vec4f(c.rgb*a,a);}`};

/** The shader that finishes a picture, with splats over it. They are mixed with what is behind them in their own colour space, and get no exposure and no tone mapping.
 *  linear: their colours are. encoded: false for textures that turn colours into sRGB by themselves; then the shader gives linear colours */
export function over(output,linear,encoded=true){const own=/@fragment fn fs\(@builtin\(position\) p:vec4f\)->@location\(0\) vec4f/;if(!own.test(output))throw Error("OUTPUT: where does it start?");
 const to="fn coded(c:vec3f)->vec3f{return select(1.055*pow(max(c,vec3f(.0031308)),vec3f(1./2.4))-.055,c*12.92,c<=vec3f(.0031308));}",from="fn plain(c:vec3f)->vec3f{return select(pow((max(c,vec3f(.04045))+.055)/1.055,vec3f(2.4)),c/12.92,c<=vec3f(.04045));}";
 const mix=x=>`saturate(s.rgb+(1.-s.a)*${x})`,c=linear===!encoded?mix("b"):linear?`coded(${mix("plain(b)")})`:`plain(${mix("coded(b)")})`;
 return output.replace(own,"fn under(p:vec4f)->vec4f")+`\n@group(0) @binding(1) var splats:texture_2d<f32>;\n${/coded/.test(c)?to:""}${/plain/.test(c)?from:""}\n@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{let b=under(p).rgb;let s=textureLoad(splats,vec2u(p.xy),0);return vec4f(${c},1.);}`}
