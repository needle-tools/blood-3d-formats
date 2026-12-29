// The shaders. One vertex shader for every layout of a file: it reads the attributes from the buffer itself, so that no pipeline depends on them.
// A model needs one fragment shader for its plain materials, and one more if some have extensions.
// Shading follows the glTF 2.0 specification and three.js (MIT), so that a model looks the same in both.

export const DFG=Uint32Array.from("gbiaig g6cvp1 fugh0a fkxquz f5vk14 ermux0 eg1odn dyn76s dkty7s d9bkq8 ctlhw2 chqh9e c8q02t bw9wwu blp90c bdi9qs fs8f21 frex5d fn1lm3 fb3rzk evt5jl ej8ut2 e33bss dnhgpj dbl1jy ctr425 cg93kz c4s4mf bpiwke bdxpvt b51gdo asmrrd f7sdxw f78pzt f3yqaw ew4e6e elibr1 e7du84 dqon7y ddnhlk cw0ky2 ch2lgn c48gml bnhuzk baw5j8 az5ckc aklep8 a9bgjc elz6p8 elqram ekezzm egsd6d e5z9vd ds1t4t dfahg8 cyjvud cildl9 c5k7wz bnggef b9x1bd avvcu6 agkq6g a4vbre 9s9m9z dwt6k7 dwnkaf dvn1iu dsfuy8 dm8imt ddrpds cyjvvx cjevja c6uknx bo1ix8 b9stm3 aul03k ael37q a2etz8 9myl16 98yb3f d9czd3 d9czd3 d8p3pf d6bf21 d0mc48 crhn74 cgojur c566al bnj9kn b9hl3g atubbw addjmo a0yuze 9jolcb 95hak7 8trw4f ceqbmx cet4rt cet4rp ceavdk cc70op c7v3m0 bwcq1b bjh6ky b7krbn arp253 abw636 9zoia0 9h2hbp 92ze8r 8owb5p 88mk9p bhpz8p bhvlih bif9gm bitb4m bi5fgd bf2gjw b9bz0t b0o4w3 alud10 a8krvn 9vntu8 9e3q7p 90kb2v 8kolv6 84vpsb 7sto7b ahig9e ahsa8h aj2mz3 akv936 am9tij alc3ul ah77lq aa6dbf a1v6aa 9nnvhu 996qq8 8xabft 8fx8n2 813gr3 7npnvj 76cl0i 9c9q09 9cp695 9enenb 9i4f6k 9m6i87 9osm8w 9nmh5u 9ie8zz 9a79ny 90yczo 8oi9qr 8920rk 7waoyw 7gq8a8 70yqr5 6or2tk 80tng6 81bwty 83wmb8 890mp7 8gl4uy 8n3po6 8qdpbx 8omhpo 8i5bd2 88z7tg 7z2fh6 7nsh96 77pr6g 6ug5zp 6g38vf 5znvlj 6fuubg 6gvd30 6n2pdn 6to3cj 73ma5f 7e9r5x 7mus28 7pwcaq 7n37bx 7fppwl 75yjtt 6vqixj 6kqeo9 64i2bh 5r8h2l 5dgmem 4gvrb3 4id4vz 4nec58 510kc8 5l9l2i 5yx7tc 6bg42n 6jraz8 6lscfk 6i5pit 6a5qzu 60ad7a 5qarpa 5eik2x 4ywoqd 4m3y98 1ozthc 1tbqio 2a3qpq 2typrt 3msrfx 4cto7p 4suzl5 54n71f 5bmmm9 5cg4g5 57zzlg 50b9lj 4r560l 4i639z 44301v 3q44j4 4rp4w 5s7wg c6l1b ocu7u 1dr9ww 2cog61 2zw81c 3hrk33 3qnthr 3v9ker 3v6r5q 3r8vo9 3kyq3z 3ds9hj 319cyd 2o9lmg 1qf4 4jk0 19a0v 3mynv 9uay9 iryzg v119z 18rh4o 1m82zg 1w7o9s 21hatk 21lie5 1xktre 1qr08j 1ik0q3 1a60ee".split(" "),x=>parseInt(x,36));

const FRAME=`struct Frame{clip:mat4x4f,view:mat4x4f,eye:vec4f,at:vec4u,size:vec4f,dfg:array<vec4u,64>,more:vec4u}; // at: first words of nodes, draws, materials, lists. size: width, height, levels of the lighting, morphs. more: first word of the lights, their number, first word of the instances
@group(0) @binding(0) var<uniform> F:Frame;
@group(0) @binding(1) var<storage,read> plan:array<u32>;
fn num(i:u32)->f32{return bitcast<f32>(plan[i]);}
fn num3(i:u32)->vec3f{return vec3f(num(i),num(i+1u),num(i+2u));}
fn num4(i:u32)->vec4f{return vec4f(num(i),num(i+1u),num(i+2u),num(i+3u));}
fn moved(m:u32,s:u32,uv:vec4f)->vec2f{let u=select(uv.xy,uv.zw,((plan[m+14u]>>s)&1u)!=0u);let q=m+36u+s*8u;return mat2x2f(num4(q).xy,num4(q).zw)*u+vec2f(num(q+4u),num(q+5u));}
`,LARGE=`struct V{@builtin(position) pos:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,@location(2) tangent:vec4f,@location(3) uv:vec4f,@location(4) color:vec4f,@location(5) @interpolate(flat) id:vec3u};
`,
// Plain materials get everything from the vertex shader. The first buffer that a fragment shader reads costs an iPad about 170 ms when it compiles, see docs/SHADERS.md of brb
// And every number that goes from the vertices to the pixels costs time on Apple devices: see docs/SHADERS.md of brb. So only what a file needs goes there.
// eye: from the surface to the camera. seen: the normal in view space. k: emission, metalness, roughness, cutoff, scale of the normal map, strength of the occlusion, each with 16 bits. id: flags of the material, flags of the draw << 12, textures << 20
// uvs: 0 no textures, 1 all textures of a material are read at the same place, 5 each at its own
SMALL=(uvs,tangents)=>`struct V{@builtin(position) pos:vec4f,@location(0) normal:vec3f,@location(1) seen:vec3f,@location(2) eye:vec3f,@location(3) color:vec4f,@location(4) @interpolate(flat) k:vec4u,@location(5) @interpolate(flat) id:u32,
 ${tangents?"@location(6) tangent:vec4f,":""}${!uvs?"":uvs===1?"@location(7) uv:vec2f":"@location(7) ab:vec4f,@location(8) cd:vec4f,@location(9) e:vec2f"}};
`,
// The same without what all vertices of a draw have in common: the pixels read that from own, the words of their material. It takes longer to compile and is faster for models with many vertices, so it
// replaces the other one once the model is on screen. Each kind of material gets its own, see fix. slim: 1, 2 if there are colours for each vertex.
SLIM=(uvs,tangents,slim)=>`struct V{@builtin(position) pos:vec4f,@location(0) normal:vec3f,@location(1) eye:vec3f,
 ${slim&2?"@location(3) color:vec4f,":""}${tangents?"@location(6) tangent:vec4f,":""}${!uvs?"":uvs===1?"@location(7) uv:vec2f":"@location(7) ab:vec4f,@location(8) cd:vec4f,@location(9) e:vec2f"}};
`;

// Lights that the app gives to render(), only with createRenderer(…, {lights: true}). They have their own group, so that nothing changes for the others.
// a: colour, kind (0 directional, 1 point, 2 spot). b: position, range. c: direction to where it comes from, cosine of the outer angle.
// d: cosine of the inner angle, first layer of its shadow map or -1, layers, how soft. clip: from the world to a layer. size: width of a pixel of the layer, 0 or 1 whether it grows with the distance, bias
export const LAMPS=16,LAYERS=24;
const SCENE=`struct Lamp{a:vec4f,b:vec4f,c:vec4f,d:vec4f};
struct Scene{eye:vec4f,count:vec4u,lamps:array<Lamp,${LAMPS}>,clip:array<mat4x4f,${LAYERS}>,size:array<vec4f,${LAYERS}>};
@group(2) @binding(0) var<uniform> Z:Scene;
@group(2) @binding(1) var shades:texture_depth_2d_array;
@group(2) @binding(2) var nearer:sampler_comparison;
fn tap(q:vec3f,layer:i32)->f32{return textureSampleCompareLevel(shades,nearer,q.xy,layer,q.z);}
// 1: in the light. n: normal of the face, for a step out of the surface, or it would shade itself
fn lit(k:u32,p:vec3f,n:vec3f)->f32{let l=Z.lamps[k];var layer=i32(l.d.y);if(layer<0){return 1.;}
 if(l.a.w==1.){let d=p-l.b.xyz;let a=abs(d);if(a.x>=a.y&&a.x>=a.z){layer+=select(0,1,d.x<0.);}else if(a.y>=a.z){layer+=select(2,3,d.y<0.);}else{layer+=select(4,5,d.z<0.);}}
 let last=select(layer,layer+i32(l.d.z)-1,l.a.w==0.);
 loop{let s=Z.size[layer];var w=s.x;if(s.y>0.){w*=max(length(p-l.b.xyz),1e-6);}let c=Z.clip[layer]*vec4f(p+n*(w*s.z),1.);let q=c.xyz/c.w;let u=vec3f(q.x*.5+.5,.5-q.y*.5,q.z);let e=l.d.w/f32(textureDimensions(shades).x);
  let inside=c.w>0.&&all(u.xy>vec2f(e*1.5))&&all(u.xy<vec2f(1.-e*1.5));
  if(inside){let z=clamp(u.z,0.,1.);var r=4.*tap(vec3f(u.xy,z),layer);
   r+=2.*(tap(vec3f(u.x-e,u.y,z),layer)+tap(vec3f(u.x+e,u.y,z),layer)+tap(vec3f(u.x,u.y-e,z),layer)+tap(vec3f(u.x,u.y+e,z),layer));
   return (r+tap(vec3f(u.x-e,u.y-e,z),layer)+tap(vec3f(u.x+e,u.y-e,z),layer)+tap(vec3f(u.x-e,u.y+e,z),layer)+tap(vec3f(u.x+e,u.y+e,z),layer))/16.;}
  if(layer>=last){return 1.;}layer++;}
 return 1.;}
`;

const DEPTH=kind=>`struct V{@builtin(position) pos:vec4f${kind==="cut"?",@location(0) uv:vec2f,@location(1) alpha:f32,@location(2) @interpolate(flat) limit:f32":""}};
@group(2) @binding(0) var<uniform> toward:mat4x4f;
`;
/** cut-out materials in a shadow map */
export const HOLES=DEPTH("cut")+`@group(1) @binding(0) var t0:texture_2d<f32>;@group(1) @binding(1) var s0:sampler;
@fragment fn fs(i:V){if(i.alpha*textureSample(t0,s0,i.uv).a<i.limit){discard;}}`;

/** full: every type of attribute. Without: floats only, which is what most files have, and compiles much faster.
 *  depth: for shadow maps, "all" or "cut" if the material has holes.
 *  feed: [attribute, stride in words, numbers of a vertex] for each vertex buffer. Only with slim. Browsers check the bounds of every read from a storage buffer, but not of these.
 *  slim: see SLIM. moves: a texture has a transform or the second coordinates.
 *  more, only with full: 1 skins, 2 morph targets (tinted: they can change colours and texture coordinates), 4 eight joints for a vertex, 8 targets that move tangents. types: bits of the types of numbers there are */
const fed=(feed,i)=>!!feed?.some(x=>x[0]===i);
export const vertex=(full,large,more=0,types=127,uvs=1,tangents=true,depth="",slim=0,moves=true,feed,tinted=more&2&&depth!=="all")=>FRAME+(depth?DEPTH(depth):large?LARGE:slim?SLIM(uvs,tangents,slim):SMALL(uvs,tangents))+`@group(0) @binding(2) var<storage,read> geo:array<u32>;
// three floats are the most common. A loop over them takes longer on Apple devices
fn floats(p:u32,n:u32,other:vec4f)->vec4f{let a=vec3f(bitcast<f32>(geo[p]),bitcast<f32>(geo[p+1u]),other.z);if(n==2u){return vec4f(a,other.w);}
 let b=vec4f(a.xy,bitcast<f32>(geo[p+2u]),other.w);if(n==3u){return b;}return vec4f(b.xyz,bitcast<f32>(geo[p+3u]));}
// a: first word, stride | values << 8 | type << 12 | normalized << 16
fn attribute_(a:u32,i:u32,other:vec4f)->vec4f{let at=plan[a];if(at==0xffffffffu){return other;}let f=plan[a+1u];let p=at+i*(f&255u);let n=(f>>8u)&15u;
 ${full?`let t=(f>>12u)&15u;if(t==6u){return floats(p,n,other);}
 var r=other;let whole=(f&65536u)!=0u;for(var k=0u;k<n;k++){var v=0.;
  ${[[3,"t<2u",`let w=geo[p+(k>>2u)];let s=(k&3u)*8u;if(t==1u){v=f32((w>>s)&255u);if(whole){v/=255.;}}else{v=f32(i32(w<<(24u-s))>>24u);if(whole){v=max(v/127.,-1.);}}`],
   [12,"t<4u",`let w=geo[p+(k>>1u)];let s=(k&1u)*16u;if(t==3u){v=f32((w>>s)&65535u);if(whole){v/=65535.;}}else{v=f32(i32(w<<(16u-s))>>16u);if(whole){v=max(v/32767.,-1.);}}`],
   [32,"t==5u","v=f32(geo[p+k]);"]].filter(x=>types&x[0]).map(x=>`if(${x[1]}){${x[2]}}`).join("else ")}
  r[k]=v;}
 return r;`:"return floats(p,n,other);"}}
fn node(i:u32)->mat4x4f{let a=F.at.x+i*16u;return mat4x4f(num4(a),num4(a+4u),num4(a+8u),num4(a+12u));}
@vertex fn vs(@builtin(vertex_index) i:u32,@builtin(instance_index) which:u32${(feed??[]).map(([l,,n])=>`,@location(${l}) f${l}:vec${n}f`).join("")})->V{
 let d=plan[F.more.z+which*2u];let own=plan[F.more.z+which*2u+1u];let a=F.at.y+d*32u;let flags=plan[a+2u];${feed?`let p=vec4f(f0,1.);let n=${fed(feed,1)?"f1":"vec3f(0.)"};let t=${fed(feed,2)?"f2":"vec4f(0.,0.,0.,1.)"};`:"var p=attribute_(a+4u,i,vec4f(0.,0.,0.,1.));var n=attribute_(a+6u,i,vec4f(0.)).xyz;var t=attribute_(a+8u,i,vec4f(0.,0.,0.,1.));p.w=1.;"}
 ${more&2?`${tinted?"var tint=vec4f(0.);var shift=vec4f(0.);":""}for(var k=0u;k<plan[a+22u];k++){let m=u32(F.size.w)+(plan[a+21u]+k)*8u;let w=num(m+6u);if(w==0.){continue;}p+=vec4f(attribute_(m,i,vec4f(0.)).xyz*w,0.);${more&8?"t+=vec4f(attribute_(m+4u,i,vec4f(0.)).xyz*w,0.);":""}n+=attribute_(m+2u,i,vec4f(0.)).xyz*w;${tinted?"let c=plan[m+7u];if(c!=0u){let r=m+c*8u;tint+=attribute_(r,i,vec4f(0.))*w;shift+=vec4f(attribute_(r+2u,i,vec4f(0.)).xy,attribute_(r+4u,i,vec4f(0.)).xy)*w;}":""}}${tinted?"if(plan[a+22u]!=0u){let c=attribute_(a+14u,i,vec4f(1.));tint=saturate(c+tint)-c;}":""}`:""}
 var M:mat4x4f;
 ${more&1?`if((flags&8u)!=0u){let bones=plan[a+20u];var R=mat3x4f();var sum=0.;${more&4?"for(var q=0u;q<1u+((flags>>6u)&1u);q++){let e=select(a+16u,F.at.w+plan[a+3u]-4u,q==1u);":"let e=a+16u;"}let j=vec4u(attribute_(e,i,vec4f(0.)));let w=attribute_(e+2u,i,vec4f(0.));
  for(var k=0u;k<4u;k++){if(w[k]!=0.&&j[k]<plan[a+23u]){let q=bones+j[k]*12u;R+=mat3x4f(num4(q),num4(q+4u),num4(q+8u))*w[k];sum+=w[k];}}${more&4?"}":""}if(sum>0.){R*=1./sum;sum=1.;}M=transpose(mat4x4f(R[0],R[1],R[2],vec4f(0.,0.,0.,sum)));}else`:""}{M=node(own);}
 var o:V;let world=M*p;${depth?`o.pos=toward*world;${depth==="cut"?`let m=F.at.z+plan[a+1u]*256u;let uv=vec4f(attribute_(a+10u,i,vec4f(0.)).xy,attribute_(a+12u,i,vec4f(0.)).xy)${tinted?"+shift":""};o.uv=moved(m,0u,uv);o.alpha=${tinted?"(attribute_(a+14u,i,vec4f(1.)).a+tint.a)":"attribute_(a+14u,i,vec4f(1.)).a"}*num(m+3u);o.limit=select(.5,num(m+7u),(plan[m+12u]&1u)!=0u);`:""}return o;}`:`${large?"o.world=world.xyz;":""}o.pos=F.clip*world;
 // the matrix of cofactors is right for normals under any scale. Mirrored: its sign is wrong, and so are both sides. Flat, with a scale of 0: it is right as well
 let x=M[0].xyz;let y=M[1].xyz;let z=M[2].xyz;let C=mat3x3f(cross(y,z),cross(z,x),cross(x,y));let s=select(1.,-1.,dot(x,C[0])<0.);
 o.normal=C*n*s/max(1e-20,length(C[0])+length(C[1])+length(C[2]));${large||tangents?"o.tangent=vec4f((M*vec4f(t.xyz,0.)).xyz,t.w);":""}
 ${slim&&!uvs?"":feed?slim&&!moves?"let uv=f3;":`let uv=vec4f(${fed(feed,3)?"f3":"0.,0."},${fed(feed,4)?"f4":"0.,0."});`:`let uv=vec4f(attribute_(a+10u,i,vec4f(0.)).xy,${slim&&!moves?"0.,0.":"attribute_(a+12u,i,vec4f(0.)).xy"})${tinted?"+shift":""};`}${slim===1?"":feed?`let color=${feed.find(x=>x[0]===5)[2]===3?"vec4f(f5,1.)":"f5"};`:`let color=attribute_(a+14u,i,vec4f(1.))${tinted?"+tint":""};`}let m=F.at.z+plan[a+1u]*256u;
 ${slim?`${!uvs?"":!moves?"o.uv=uv.xy;":uvs===1?"o.uv=moved(m,min(firstTrailingBit(plan[m+13u]&31u),4u),uv);":"o.ab=vec4f(moved(m,0u,uv),moved(m,1u,uv));o.cd=vec4f(moved(m,2u,uv),moved(m,3u,uv));o.e=moved(m,4u,uv);"}${slim&2?"o.color=color;":""}o.eye=F.eye.xyz-world.xyz;`:large?"o.uv=uv;o.color=color;o.id=vec3u(m,flags,own);":`let on=plan[m+13u]&31u;${!uvs?"":uvs===1?"o.uv=moved(m,min(firstTrailingBit(on),4u),uv);":"o.ab=vec4f(moved(m,0u,uv),moved(m,1u,uv));o.cd=vec4f(moved(m,2u,uv),moved(m,3u,uv));o.e=moved(m,4u,uv);"}o.color=color*num4(m);o.seen=(F.view*vec4f(o.normal,0.)).xyz;o.eye=F.eye.xyz-world.xyz;
 let g=min(num3(m+4u),vec3f(65504.));o.k=vec4u(pack2x16float(g.xy),pack2x16float(vec2f(g.z,num(m+8u))),pack2x16float(vec2f(num(m+9u),num(m+7u))),pack2x16float(vec2f(num(m+10u),num(m+11u))));o.id=plan[m+12u]|(flags<<12u)|(on<<20u);`}return o;}`}`;

const Y=i=>`bitcast<f32>(own[${i>>2}].${"xyzw"[i&3]})`;
export const SLOTS=["base","rough","normal","occlusion","emissive","transmission","thickness","specular","specularColor","clearcoat","clearcoatRough","clearcoatNormal","sheen","sheenRough","brushed","film","filmThickness","translucent","translucentColor","retro"];
// Red bends less than green, and blue more. Each colour looks for itself where it comes from. As in the specification and three.js
const SPREAD=`
  if((flags&512u)!=0u){let part=(ior-1.)*.025*num(m+217u);let size=length(ray);let blur=log2(F.size.x)*rough*clamp(ior*2.-2.,0.,1.);
   let r1=refract(-v,n,1./max(ior-part,1.));let c1_=F.clip*vec4f(i.world+normalize(r1)*size,1.);through.r=soft(vec2f(c1_.x/c1_.w*.5+.5,.5-c1_.y/c1_.w*.5),blur).r;
   let r2=refract(-v,n,1./(ior+part));let c2_=F.clip*vec4f(i.world+normalize(r2)*size,1.);through.b=soft(vec2f(c2_.x/c2_.w*.5+.5,.5-c2_.y/c2_.w*.5),blur).b;}`;
// sun() asks for a shadow (l.d.y) before it calls lit(): without that, the driver of Mali-G710 (r54p3) made every lamp black in the short shaders, with Chrome and with wgpu
/** fix: only with slim. What is the same for all pixels, so that nobody has to ask: flags of the material, its textures, flags of the draw, orm: occlusion is in the same image as roughness.
 *  translucent: diffuse transmission, spread: dispersion, dull: specular glossiness, cloudy: light is scattered inside, retro: light goes back to where it comes from, all five only with large. soak: only the light that gets into cloudy materials, for a texture that is blurred then.
 *  slots: bits of the textures the shader reads. large: with the extensions. uvs, tangents: as for the vertices. lamps: the file has lights. brushed: anisotropy, film: iridescence, both only with large. scene: with the lights of the app */
export const fragment=(slots,large,{lamps=false,brushed=false,film=false,translucent=false,spread=false,dull=false,cloudy=false,retro=false,soak=false,uvs=1,tangents=true,scene=false,slim=0,cut=false,fix}={})=>{const every=lamps||scene,S=SLOTS.map((n,i)=>i).filter(i=>slots>>i&1),has=i=>slots>>i&1||i===3&&fix?.orm,at=s=>large?`moved(i.id.x,${s}u,i.uv)`:!uvs?"vec2f(0.)":uvs===1?"i.uv":["i.ab.xy","i.ab.zw","i.cd.xy","i.cd.zw","i.e"][s];
 // how to get at the values of the material
 const M=large?{cut:"num(m+7u)",metal:"num(m+8u)",rough:"num(m+9u)",scale:"num(m+10u)",ao:"num(m+11u)",glow:"min(num3(m+4u),vec3f(65504.))",base:"num4(m)*i.color",seen:"(F.view*vec4f(g,0.)).xyz",eye:"F.eye.xyz-i.world"}:slim?{cut:Y(7),metal:Y(8),rough:Y(9),scale:Y(10),ao:Y(11),glow:`min(vec3f(${Y(4)},${Y(5)},${Y(6)}),vec3f(65504.))`,base:"bitcast<vec4f>(own[0])"+(slim&2?"*i.color":""),seen:"(F.view*vec4f(g,0.)).xyz",eye:"i.eye"}:{cut:"k2.y",metal:"k1.y",rough:"k2.x",scale:"k3.x",ao:"k3.y",glow:"vec3f(unpack2x16float(i.k.x),k1.x)",base:"i.color",seen:"normalize(i.seen)",eye:"i.eye"};
 const thick=`num(m+18u)${has(6)?"*select(1.,c6.g,(on&64u)!=0u)":""}`,deep=scene&&translucent,deeply=(a,b)=>`sun(${a},here,ng${deep?","+b:""})`,count=lamps&&scene?"F.more.y+Z.count.x":scene?"Z.count.x":"F.more.y",ray=!scene?"let r=lamp(k,here);":!lamps?`let r=${deeply("k","deep")};`:`var r:Ray;if(k<F.more.y){r=lamp(k,here);}else{r=${deeply("k-F.more.y","deep")};}`;
 const text=(large||lamps||slim?FRAME:"")+(slim&&!large?"@group(0) @binding(6) var<uniform> own:array<vec4u,64>;\n":"")+(scene?SCENE:"")+(large?LARGE:slim?SLIM(uvs,tangents,slim):SMALL(uvs,tangents))+`@group(0) @binding(3) var env:texture_2d<f32>;
@group(0) @binding(4) var smooth_:sampler;
@group(0) @binding(5) var ${large?"behind":"table"}:texture_2d<f32>;
${S.map((s,i)=>`@group(1) @binding(${i}) var t${s}:texture_2d<f32>;@group(1) @binding(${S.length+i}) var s${s}:sampler;\n`).join("")}fn sq(x:f32)->f32{return x*x;}
${large?`fn dfg(rough:f32,nv:f32)->vec2f{let p=clamp(vec2f(rough,nv)*16.-.5,vec2f(0.),vec2f(15.));let a=vec2u(p);let f=p-vec2f(a);let b=min(a+1u,vec2u(15u));
 return mix(mix(lut(a.x,a.y),lut(b.x,a.y),f.x),mix(lut(a.x,b.y),lut(b.x,b.y),f.x),f.y);}
fn lut(x:u32,y:u32)->vec2f{let i=y*16u+x;return unpack2x16float(F.dfg[i>>2u][i&3u]);}`:"fn dfg(rough:f32,nv:f32)->vec2f{return textureSampleLevel(table,smooth_,vec2f(rough,nv),0.).rg;}"}
fn last()->f32{return f32(textureNumLevels(env))-1.;}
// The light lies in a flat texture, the six faces of a cube below each other: on Apple devices every further kind of texture makes a shader compile 60 to 310 ms longer.
// Every tile goes on beyond the edges of its face, by a tenth on each side, so that filtering works as in a cube map
fn light(r:vec3f,rough:f32)->vec3f{let d=vec3f(-r.x,r.yz);let a=abs(d);let s=select(vec3f(-1.),vec3f(1.),d>=vec3f(0.));var f=vec4f(-d.z*s.x,-d.y,a.x,.5-.5*s.x);
 if(a.y>a.x&&a.y>=a.z){f=vec4f(d.x,d.z*s.y,a.y,2.5-.5*s.y);}else if(a.z>a.x){f=vec4f(d.x*s.z,-d.y,a.z,4.5-.5*s.z);}
 let p=f.xy/f.z*.4+.5;return textureSampleLevel(env,smooth_,vec2f(p.x,(f.w+p.y)/6.),last()*rough*(2.-rough)).rgb;}
fn mirror(v:vec3f,n:vec3f,rough:f32)->vec3f{return light(normalize(mix(reflect(-v,n),n,sq(sq(rough)))),rough);}
// single and multiple scattering together
fn scatter(f0:vec3f,f90:f32,d:vec2f)->vec3f{let one=f0*d.x+f90*d.y;let lost=1.-d.x-d.y;let avg=f0+(1.-f0)*.047619;return one+one*avg/(1.-lost*avg)*lost;}
// light bounces inside of crevices, so bright ones darken less
fn bounce(v:f32,c:vec3f)->vec3f{let x=vec3f(v);return max(((x*(2.0404*c-.3324)+(.6417-4.7951*c))*x+(2.7552*c+.6903))*x,x);}
fn hidden(ao:f32,nv:f32,rough:f32)->f32{return saturate(ao-(1.-pow(nv+ao,exp2(-(1.+16.*rough)))));}
${large?`fn cubic(v:f32)->vec4f{let n=vec4f(1.,2.,3.,4.)-v;let s=n*n*n;let x=s.x;let y=s.y-4.*s.x;let z=s.z-4.*s.y+6.*s.x;return vec4f(x,y,z,6.-x-y-z)/6.;}
fn soft1(uv:vec2f,l:f32)->vec4f{let size=vec2f(textureDimensions(behind,i32(l)));let c=uv*size-.5;let f=fract(c);let b=floor(c);let x=cubic(f.x);let y=cubic(f.y);let s=vec4f(x.xz+x.yw,y.xz+y.yw);
 let o=(vec4f(b.x-.5,b.x+1.5,b.y-.5,b.y+1.5)+vec4f(x.yw,y.yw)/s)/size.xxyy;let sx=s.x/(s.x+s.y);let sy=s.z/(s.z+s.w);
 return mix(mix(textureSampleLevel(behind,smooth_,o.yw,l),textureSampleLevel(behind,smooth_,o.xw,l),sx),mix(textureSampleLevel(behind,smooth_,o.yz,l),textureSampleLevel(behind,smooth_,o.xz,l),sx),sy);}
fn soft(uv:vec2f,l:f32)->vec4f{return mix(soft1(uv,floor(l)),soft1(uv,ceil(l)),fract(l));}
// how much of even light sheen sends back, fitted to the glTF specification's formula. three.js has a simpler one, up to a third darker
fn cloth(nv:f32,q:f32)->f32{let r=max(q,.1);let i=1./r;return min(exp((-.5622+.0247*r+.3958*r*r+.1388*i)+nv*((-1.7019+1.599*r-1.2899*r*r-1.3226*i)+nv*((4.1232-4.0049*r+1.4636*r*r+.3471*i)+nv*(-2.1262+3.9642*r-1.8304*r*r-1.0416*i)))),1.);}
`:""}${every?`fn fresnel(f0:vec3f,f90:f32,x:f32)->vec3f{let k=exp2((-5.55473*x-6.98316)*x);return f0*(1.-k)+f90*k;}
// a: roughness squared, along and across the brush
fn gloss(n:vec3f,v:vec3f,l:vec3f,rough:f32,f:vec3f${brushed?",T:vec3f,B:vec3f,along:f32":""})->vec3f{let a=sq(max(rough,.045));let h=normalize(l+v);let nl=saturate(dot(n,l));let nv=saturate(dot(n,v));let nh=saturate(dot(n,h));
 ${brushed?`if(along>0.){let t=max(along,a);let V=.5/max(nl*length(vec3f(t*dot(T,v),a*dot(B,v),nv))+nv*length(vec3f(t*dot(T,l),a*dot(B,l),nl)),1e-6);let a2=t*a;let w=vec3f(a*dot(T,h),t*dot(B,h),a2*nh);return f*V*a2*sq(a2/dot(w,w))*.31830989;}
 `:""}let a2=a*a;let V=.5/max(nl*sqrt(a2+(1.-a2)*nv*nv)+nv*sqrt(a2+(1.-a2)*nl*nl),1e-6);return f*V*.31830989*a2/sq(nh*nh*(a2-1.)+1.);}
struct Ray{l:vec3f,color:vec3f};
// what reaches p: towards the light, colour. angles: cosines of the outer and the inner one
fn arrive(kind:u32,color:vec3f,at:vec3f,range:f32,dir:vec3f,angles:vec2f,p:vec3f)->Ray{var r=Ray(dir,color);if(kind==0u){return r;}
 let to=at-p;let d=length(to);let l=to/max(d,1e-9);r.color/=max(d*d,.01);if(range>0.){r.color*=sq(saturate(1.-sq(sq(d/range))));}
 if(kind==2u){r.color*=smoothstep(angles.x,angles.y,dot(l,r.l));}r.l=l;return r;}
${lamps?`fn lamp(k:u32,p:vec3f)->Ray{let q=F.more.x+k*16u;return arrive(plan[q],num3(q+1u),num3(q+4u),num(q+7u),num3(q+8u),vec2f(num(q+11u),num(q+12u)),p);}
`:""}${scene?`fn sun(k:u32,p:vec3f,n:vec3f${deep?",deep:f32":""})->Ray{let l=Z.lamps[k];var r=arrive(u32(l.a.w),l.a.rgb,l.b.xyz,l.b.w,l.c.xyz,vec2f(l.c.w,l.d.x),p);if(l.d.y>=0.&&dot(n,r.l)>0.&&any(r.color>vec3f(0.))){r.color*=lit(k,p,n);}${deep?"else if(l.d.y>=0.&&deep>=0.&&any(r.color>vec3f(0.))){r.color*=lit(k,p+r.l*deep,-n);}":""}return r;}
`:""}`:""}${film?`// Belcour and Barla, "A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence", as in the glTF specification and three.js
fn schlick(f0:vec3f,x:f32)->vec3f{let k=exp2((-5.55473*x-6.98316)*x);return f0*(1.-k)+k;}
fn waves(path_:f32,shift:vec3f)->vec3f{let p=path_*6.2831853e-9;let e=exp(-p*p*vec3f(4.3278e9,9.3046e9,6.6121e9));let c=cos(vec3f(1.6810e6,1.7953e6,2.2084e6)*p+shift);
 var x=vec3f(5.4856e-13,4.4201e-13,5.2481e-13)*sqrt(6.2831853*vec3f(4.3278e9,9.3046e9,6.6121e9))*c*e;x.x+=9.7470e-14*sqrt(6.2831853*4.5282e9)*cos(2.2399e6*p+shift.x)*exp(-4.5282e9*p*p);x/=1.0685e-7;
 return mat3x3f(3.2404542,-.9692660,.0556434,-1.5371385,1.8760108,-.2040259,-.4985314,.0415560,1.0572252)*x;}
fn thin(eta:f32,x:f32,thick:f32,f0:vec3f)->vec3f{let n=mix(1.,eta,smoothstep(0.,.03,thick));let c2=1.-sq(1./n)*(1.-x*x);if(c2<0.){return vec3f(1.);}let c=sqrt(c2);
 let r12=schlick(vec3f(sq((n-1.)/(n+1.))),x).x;let t=1.-r12;let less=n<1.;let s=sqrt(clamp(f0,vec3f(0.),vec3f(.9999)));let base=(1.+s)/(1.-s);let r23=schlick((base-n)*(base-n)/((base+n)*(base+n)),c);
 let phi=select(3.14159265,0.,less)+select(vec3f(0.),vec3f(3.14159265),base<vec3f(n));let both=clamp(r12*r23,vec3f(1e-5),vec3f(.9999));let r=sqrt(both);let rs=t*t*r23/(1.-both);
 let p=2.*n*thick*c;var o=r12+rs;var k=(rs-t)*r;o+=k*2.*waves(p,phi);k*=r;o+=k*2.*waves(2.*p,2.*phi);return max(o,vec3f(0.));}
fn head_on(f:vec3f,x:f32)->vec3f{let y=saturate(1.-x);let k=min(y*sq(y*y),.9999);return (f-k)/(1.-k);}
`:""}${cloudy?`// What a cloudy body does with light, as a layer of this thickness (Kubelka and Munk). r: comes back, t: gets to the other side. wide: how far from where it went in, after Christensen and Burley
struct Cloud{r:vec3f,t:vec3f,wide:vec3f};
fn cloud(m:u32,thick:f32)->Cloud{let k=-log(clamp(num3(m+20u),vec3f(1e-6),vec3f(.9999)))/num(m+19u);let p=clamp(num3(m+218u),vec3f(.001),vec3f(.999));let ahead=clamp(num(m+221u),-.99,.99);
 // of light that hits something, how much goes on
 let s=4.09712+4.20863*p-sqrt(9.59217+(41.6808+17.7126*p)*p);let on=1.-s*s;let q=(1.-p)*(1.-p)/(2.*p*(1.-ahead));let a=1.+q;let b=sqrt(q*(q+2.));
 let x=min(b*.75*k*on*(1.-ahead)*thick,vec3f(20.));let h=tanh(x);let low=a*h+b;let all_=a-b;let y=abs(all_-.8);return Cloud(h/low,b/(cosh(x)*low),2.65/(k*(1.-on*ahead)*(1.85-all_+7.*y*y*y)));}
`:""}${translucent?`fn size_of(node:u32)->f32{let a=F.at.x+node*16u;return (length(num3(a))+length(num3(a+4u))+length(num3(a+8u)))/3.;}
`:""}@fragment fn fs(i:V,@builtin(front_facing) front:bool)->@location(0) vec4f{
 ${large?"let m=i.id.x;let flags=plan[m+12u];let on=plan[m+13u];let drawn=i.id.y;":slim?`let flags=${fix.flags}u;let on=${fix.on}u;let drawn=${fix.drawn}u;`:"let flags=i.id&4095u;let on=i.id>>20u;let drawn=(i.id>>12u)&255u;let k1=unpack2x16float(i.k.y);let k2=unpack2x16float(i.k.z);let k3=unpack2x16float(i.k.w);"}
${S.map(s=>` let c${s}=textureSample(t${s},s${s},${at(s)});`).join("\n")}${fix?.orm?"let c3=c1;":""}
 ${brushed?"let bu=dpdx(i.uv.xy);let bv=-dpdy(i.uv.xy);":""}${large?"let dx=dpdx(i.world);let dy=-dpdy(i.world);":"let dx=-dpdx(i.eye);let dy=dpdy(i.eye);"}
 var base=${M.base};${has(0)?"if((on&1u)!=0u){base*=c0;}":""}
 let g=normalize(i.normal);let seen=${M.seen};let e=max(abs(dpdx(seen)),abs(dpdy(seen)));let edge=select(0.,max(max(e.x,e.y),e.z),(drawn&1u)!=0u);
 ${S.filter(s=>s===2||s===11).map(s=>`let u${s}=${at(s)};let ux${s}=dpdx(u${s});let uy${s}=-dpdy(u${s});`).join("")}
${cut?` if(base.a<${M.cut}){discard;}`:""}
 if((flags&2u)==0u){base.a=1.;}
 if((flags&8u)!=0u){return base;}
 var metal=${M.metal};var rough=${M.rough};${has(1)?"if((on&2u)!=0u){metal*=c1.b;rough*=c1.g;}":""}
 ${dull?`if((flags&1024u)!=0u){metal=0.;rough=1.-num(m+9u)${has(1)?"*select(1.,c1.a,(on&2u)!=0u)":""};}
 `:""}rough=min(max(rough,.045)+edge,1.);
 let v=normalize(${M.eye});let side=select(-1.,1.,front||(flags&4u)==0u);
 // without normals in the file, faces are flat
 var ng=g*side;if((drawn&1u)==0u){ng=normalize(cross(dx,dy));}
 var n=ng;
${S.filter(s=>s===2||s===11).map(s=>` ${s===2?"":"var nc=ng;"}if((on&${1<<s}u)!=0u){let scale=${s===2?M.scale:"num(m+33u)"};var T:vec3f;var B:vec3f;
  ${large||tangents?"if((drawn&2u)!=0u){T=normalize(i.tangent.xyz)*side;B=cross(ng,T)*i.tangent.w*side;}else":""}{let a=cross(dy,ng);let b=cross(ng,dx);T=a*ux${s}.x+b*uy${s}.x;B=-(a*ux${s}.y+b*uy${s}.y);let k=max(dot(T,T),dot(B,B));let q=select(side*inverseSqrt(k),0.,k==0.);T*=q;B*=q;}
  let c=c${s}.xyz*2.-1.;${s===2?"n":"nc"}=normalize(T*(c.x*scale)+B*(c.y*scale)+ng*c.z);}`).join("\n")}
 var ao=1.;${has(3)?`if((on&8u)!=0u){ao=1.+(c3.r-1.)*${M.ao};}`:""}
${soak?` let w=cloud(m,${thick}*size_of(i.id.z));var got=(light(n,1.)*w.r+light(-n,1.)*w.t)*ao;
${every?` let here=i.world;${deep?`let deep=${thick}*size_of(i.id.z);`:""}for(var k=0u;k<${count};k++){${ray}let nl=dot(n,r.l);got+=r.color*.31830989*select(-nl*w.t,nl*w.r,nl>0.);}
`:""} return vec4f(got,1.);/*end*/`:""} var glow=${M.glow};${has(4)?"if((on&16u)!=0u){glow*=c4.rgb;}":""}
 if((drawn&32u)!=0u){return vec4f(base.rgb+glow,base.a);}
 var f0=vec3f(.04);var f90=1.;
${large?` let ior=num(m+16u);{var c=num3(m+24u);var k=num(m+23u);${has(8)?"if((on&256u)!=0u){c*=c8.rgb;}":""}${has(7)?"if((on&128u)!=0u){k*=c7.a;}":""}f0=min(sq((ior-1.)/(ior+1.))*c,vec3f(1.))*k;f90=mix(k,1.,metal);}${dull?`
 if((flags&1024u)!=0u){f0=num3(m+24u)${has(1)?"*select(vec3f(1.),c1.rgb,(on&2u)!=0u)":""};f90=1.;base=vec4f(base.rgb*(1.-max(max(f0.r,f0.g),f0.b)),base.a);}`:""}`:""}
${brushed?` // T: along the brush
 var T=vec3f(0.);var B=T;var brush=0.;if((flags&64u)!=0u){var w=vec2f(num(m+207u),num(m+208u));${has(14)?"if((on&16384u)!=0u){let c=normalize(c14.rg*2.-1.)*c14.b;w=vec2f(w.x*c.x-w.y*c.y,w.y*c.x+w.x*c.y);}":""}
  brush=length(w);if(brush>0.){w/=brush;}else{w=vec2f(1.,0.);}brush=min(brush,1.);var t:vec3f;var b:vec3f;
  if((drawn&2u)!=0u){t=normalize(i.tangent.xyz)*side;b=cross(ng,t)*i.tangent.w*side;}
  else{let q1=cross(dy,ng);let q2=cross(ng,dx);t=q1*bu.x+q2*bv.x;b=-(q1*bu.y+q2*bv.y);let k=max(dot(t,t),dot(b,b));let q=select(side*inverseSqrt(k),0.,k==0.);t*=q;b*=q;}
  T=t*w.x+b*w.y;B=b*w.x-t*w.y;}
`:""} let blended=mix(f0,base.rgb,metal);let matte=base.rgb*(1.-metal);let nv=saturate(dot(n,v));let d=dfg(rough,nv);
 ${film?`var f1=f0;var f2=base.rgb;var film=0.;var shown=vec3f(0.);if((flags&128u)!=0u){film=num(m+209u)${has(15)?"*select(1.,c15.r,(on&32768u)!=0u)":""};let thick=${has(16)?"select(num(m+212u),mix(num(m+211u),num(m+212u),c16.g),(on&65536u)!=0u)":"num(m+212u)"};film*=step(1e-9,thick);
  let a=thin(num(m+210u),nv,thick,f0);let b=thin(num(m+210u),nv,thick,base.rgb);shown=mix(a,b,metal);f1=mix(f0,head_on(a,nv),film);f2=mix(base.rgb,head_on(b,nv),film);}
 let plastic=scatter(f1,f90,d);`:"let plastic=scatter(f0,f90,d);"}
 var diffuse=light(n,1.)*bounce(ao,matte)*matte*(1.-plastic);${translucent?`
 // light that comes through from the other side and leaves in all directions. straight: what is left of the usual kind, veil: the share of light from behind, stain: of light from the front that comes back out
 var straight=1.;var veil=vec3f(0.);var stain=vec3f(0.);if((flags&256u)!=0u){let share=num(m+213u)${has(17)?"*select(1.,c17.a,(on&131072u)!=0u)":""};let tint=num3(m+214u)${has(18)?"*select(vec3f(1.),c18.rgb,(on&262144u)!=0u)":""};let thick=${thick}*size_of(i.id.z);
  straight=1.-share;veil=tint*share*(1.-metal);let far=num(m+19u);${cloudy?`var got=vec3f(0.);if((flags&2048u)!=0u){let w=cloud(m,thick);
   if((flags&2u)==0u){let c=F.clip*vec4f(i.world,1.);let uv=vec2f(c.x/c.w*.5+.5,.5-c.y/c.w*.5);let k=log2(max(w.wide*(length(vec3f(F.clip[0].x,F.clip[1].x,F.clip[2].x))*F.size.x*.775/c.w),vec3f(1.)));
    let most=f32(textureNumLevels(behind))-1.;let r=soft(uv,min(k.r,most));let g=soft(uv,min(k.g,most));let b=soft(uv,min(k.b,most));got=vec3f(r.r/max(r.a,1e-4),g.g/max(g.a,1e-4),b.b/max(b.a,1e-4))*veil;veil=vec3f(0.);}
   else{stain=veil*w.r;veil*=w.t;}}
  else `:""}if(far>0.){veil*=exp(log(max(num3(m+20u),vec3f(1e-6)))/far*thick);}
  diffuse=diffuse*straight+(light(-n,1.)*ao*veil+light(n,1.)*ao*stain${cloudy?"+got":""})*(1.-plastic);}`:""}
 ${brushed?"var bent=n;if(brush>0.){bent=normalize(mix(normalize(cross(cross(B,v),B)),n,sq(sq(1.-brush*(1.-rough)))));}":""}var shine=mirror(v,${brushed?"bent":"n"},rough)*mix(plastic,scatter(${film?"f2":"base.rgb"},f90,d),metal);
${large?` let sheen=num3(m+28u)${has(12)?"*select(vec3f(1.),c12.rgb,(on&4096u)!=0u)":""};let most=max(max(sheen.r,sheen.g),sheen.b);var fuzz=vec3f(0.);
 if(most>0.){let woven=clamp(num(m+31u)${has(13)?"*select(1.,c13.a,(on&8192u)!=0u)":""},.0001,1.);let k=cloth(nv,woven);
  // cloth throws light back, so the smoother it is, the more its light comes from the side of the eye
  fuzz=light(normalize(n+(1.-woven)*(v-n*dot(n,v))),1.)*ao*sheen*k;diffuse*=1.-most*k;shine*=1.-most*k;}
`:""}${retro?` // light that goes back to where it comes from is a reflection for an eye on the other side of the normal
 var turned=0.;let vr=reflect(-v,n);if((flags&4096u)!=0u){turned=saturate(num(m+222u)${has(19)?"*select(1.,c19.r,(on&524288u)!=0u)":""});let nr=${brushed?"select(n,normalize(mix(normalize(cross(cross(B,vr),B)),n,sq(sq(1.-brush*(1.-rough))))),brush>0.)":"n"};shine=mix(shine,mirror(vr,nr,rough)*mix(plastic,scatter(${film?"f2":"base.rgb"},f90,d),metal),turned);}
`:""} shine*=bounce(hidden(ao,nv,rough),blended);
${large?` let coat=num(m+27u)${has(9)?"*select(1.,c9.r,(on&512u)!=0u)":""};${has(11)?"":"let nc=ng;"}let coated=min(max(num(m+32u)${has(10)?"*select(1.,c10.g,(on&1024u)!=0u)":""},.045)+edge,1.);var gleam=vec3f(0.);
`:""}${every?`${deep?` let deep=select(-1.,${thick}*size_of(i.id.z),(flags&256u)!=0u);\n`:""} let here=${large?"i.world":scene?"Z.eye.xyz-i.eye":"F.eye.xyz-i.eye"};for(var k=0u;k<${count};k++){${ray}let nl=saturate(dot(n,r.l));var e=nl*r.color;let h=normalize(r.l+v);let vh=saturate(dot(v,h));
${large?`  if(most>0.){let q=clamp(num(m+31u)${has(13)?"*select(1.,c13.a,(on&8192u)!=0u)":""},.0001,1.);let i2=1./(q*q);let nh=saturate(dot(n,h));fuzz+=e*sheen*(2.+i2)*pow(max(1.-nh*nh,.0078125),i2*.5)*.15915494*saturate(.25/(nl+nv-nl*nv));e*=1.-most*max(cloth(nv,q),cloth(nl,q));}
  if(coat>0.){gleam+=saturate(dot(nc,r.l))*r.color*gloss(nc,v,r.l,coated,fresnel(vec3f(.04),1.,vh)${brushed?",T,B,0.":""});}
`:""}${retro?"  let er=e*turned;e*=1.-turned;\n":""}  var f=fresnel(blended,f90,vh);${film?"f=mix(f,shown,film);":""}
  diffuse+=e*${translucent?"(matte*straight+stain)":"matte"}*.31830989*(1.-fresnel(f0,f90,vh));${translucent?"let from_=-dot(n,r.l);if(from_>0.){let x=normalize(reflect(r.l,n)+v);diffuse+=from_*r.color*veil*.31830989*(1.-fresnel(f0,f90,saturate(dot(v,x))));}":""}shine+=e*gloss(n,v,r.l,rough,f${brushed?",T,B,select(0.,mix(rough*rough,1.,brush*brush),(flags&64u)!=0u)":""})*(blended*(1./(d.x+d.y)-1.)+1.);
${retro?`  if(turned>0.){let x2=saturate(dot(vr,normalize(r.l+vr)));var fr=fresnel(blended,f90,x2);${film?"fr=mix(fr,shown,film);":""}diffuse+=er*${translucent?"(matte*straight+stain)":"matte"}*.31830989*(1.-fresnel(f0,f90,x2));shine+=er*gloss(n,vr,r.l,rough,fr${brushed?",T,B,select(0.,mix(rough*rough,1.,brush*brush),(flags&64u)!=0u)":""})*(blended*(1./(d.x+d.y)-1.)+1.);}
`:""}}
`:""}${large?` var pass_=num(m+17u)${has(5)?"*select(1.,c5.r,(on&32u)!=0u)":""};
 if(pass_>0.){let a=F.at.x+i.id.z*16u;let thick=num(m+18u)${has(6)?"*select(1.,c6.g,(on&64u)!=0u)":""};
  let ray=normalize(refract(-v,n,1./max(ior,1.)))*thick*vec3f(length(num3(a)),length(num3(a+4u)),length(num3(a+8u)));let c=F.clip*vec4f(i.world+ray,1.);let uv=vec2f(c.x/c.w*.5+.5,.5-c.y/c.w*.5);
  ${spread?"var":"let"} through=soft(uv,log2(F.size.x)*rough*clamp(ior*2.-2.,0.,1.)).rgb;${spread?SPREAD:""}let far=num(m+19u);var tint=matte;if(far>0.){tint*=exp(log(max(num3(m+20u),vec3f(1e-6)))/far*length(ray));}
  diffuse=mix(diffuse,(1.-(blended*d.x+f90*d.y))*tint*through,pass_);}
`:""} var o=diffuse+shine;
${large?` if(coat>0.){let r=coated;let k=saturate(dot(nc,v));let q=dfg(r,k);
  o=o*(1.-coat*(.04+.96*pow(1.-k,5.)))+(gleam+mirror(v,nc,r)*(.04*q.x+q.y)*hidden(ao,k,r))*coat;}
 o+=fuzz;
`:""} return vec4f(o+glow,base.a);}`;return soak?text.slice(0,text.indexOf("/*end*/"))+"}":text};

const SCREEN=`@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f{return vec4f(f32(i&1u)*4.-1.,f32(i>>1u)*4.-1.,0.,1.);}
@group(0) @binding(0) var t:texture_2d<f32>;`;
/** exposure, then ACES (Stephen Hill's fit) as in three.js, then sRGB */
export const OUTPUT=SCREEN+`override EXPOSURE:f32=1.;
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{var c=clamp(textureLoad(t,vec2u(p.xy),0).rgb,vec3f(0.),vec3f(65504.))*EXPOSURE/.6;
 c=mat3x3f(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);c=saturate(mat3x3f(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c);
 return vec4f(select(1.055*pow(c,vec3f(1./2.4))-.055,c*12.92,c<=vec3f(.0031308)),1.);}`;
/** the same without tone mapping: what is brighter than 1 is white */
export const OUTPUT_PLAIN=OUTPUT.replace(/\/\.6;[^]*?\n return/,";c=saturate(c);\n return");
/** a level from the one above it */
export const HALF=SCREEN+`@group(0) @binding(1) var s:sampler;
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{let size=max(textureDimensions(t)/2u,vec2u(1u));return textureSampleLevel(t,s,p.xy/vec2f(size),0.);}`;

/** a floor that only shows the shadows on it. Q: middle and half its size, colour and strength */
export const FLOOR=SCENE+`struct Floor{clip:mat4x4f,at:vec4f,color:vec4f};
@group(0) @binding(0) var<uniform> Q:Floor;
struct V{@builtin(position) pos:vec4f,@location(0) world:vec3f};
@vertex fn vs(@builtin(vertex_index) i:u32)->V{let u=vec2f(f32(i&1u),f32(i>>1u))*2.-1.;let w=Q.at.xyz+vec3f(u.x,0.,-u.y)*Q.at.w;return V(Q.clip*vec4f(w,1.),w);}
@fragment fn fs(i:V)->@location(0) vec4f{let n=vec3f(0.,1.,0.);var all_=0.;var seen=0.;for(var k=0u;k<Z.count.x;k++){let l=Z.lamps[k];if(l.d.y<0.){continue;}var d=l.c.xyz;var s=max(max(l.a.r,l.a.g),l.a.b);
  if(l.a.w>0.){let to=l.b.xyz-i.world;let far=max(length(to),1e-6);let v=to/far;s/=max(far*far,.01);if(l.a.w==2.){s*=smoothstep(l.c.w,l.d.x,dot(v,d));}d=v;}
  s*=max(dot(n,d),0.);all_+=s;seen+=s*lit(k,i.world,n);}
 let r=length(i.world.xz-Q.at.xz)/Q.at.w;return vec4f(Q.color.rgb,Q.color.a*(1.-seen/max(all_,1e-9))*(1.-smoothstep(.7,1.,r))*select(0.,1.,all_>0.));}`;
