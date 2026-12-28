// Materials with a shader of their own, see file.look() in extensions.js. The same as render/graphs.blood does for the other renderers. Only loaded for files that have some.
const TIME="fn time_()->f32{return F.eye.w;}\n",read=(w,n)=>`num${n===3?"3":""}(m+${w}u)`,NORMAL=300,COAT=301,PLACE=302;

/** The same look for everyone who asks with the same text, so that they share pipelines */
const known=new Map();
export function lookOf({pixel="",vertex="",helpers="",reads="",sets=[],uses=0,moves=false}){const key=JSON.stringify([pixel,vertex,helpers,reads,sets,uses]);let l=known.get(key);if(!l)known.set(key,l={id:known.size+1,pixel,vertex,helpers,reads,sets,uses,moves});return l}

/** The large shader for pixels, with the values of a look in place of those in the plan. slots: the textures that it reads, as numbers */
export function pixels(text,{pixel,helpers,reads,sets,uses},slots){
 const view=/let v=([^;]*);/.exec(text)[1],side=/let side=([^;]*);/.exec(text)[1];let head="",load="";
 for(const [w,n] of sets){head+=`var<private> w${w}:${n===1?"f32":"vec3f"};`;load+=w===PLACE?`w${w}=i.world;`:w>=NORMAL?`w${w}=wn_;`:`w${w}=${read(w,n)};`}
 let before=`\n let side_=${side};wn_=normalize(i.normal)*side_;if((drawn&1u)==0u){wn_=normalize(cross(dx,dy));}view_=${view};`;
 if(uses&2)before+="{let ux=dpdx(i.uv.xy);let uy=-dpdy(i.uv.xy);if((drawn&2u)!=0u){wt_=normalize(i.tangent.xyz)*side_;wb_=cross(wn_,wt_)*i.tangent.w*side_;}else{let a=cross(dy,wn_);let b=cross(wn_,dx);wt_=a*ux.x+b*uy.x;wb_=-(a*ux.y+b*uy.y);let k=max(dot(wt_,wt_),dot(wb_,wb_));let q=select(side_*inverseSqrt(k),0.,k==0.);wt_*=q;wb_*=q;}if(dot(wt_,wt_)<1e-9){wt_=normalize(cross(select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(wn_.y)>.9),wn_));wb_=cross(wn_,wt_);}}";
 const has=w=>sets.some(s=>s[0]===w);
 let t=text.replace("num4(m)*i.color",`vec4f(${has(0)?"w0":"num3(m)"},${has(3)?"w3":"num(m+3u)"})`).replace("\n var base=",()=>before+load+"look_(i,plan[m+245u]);\n var base=");
 for(const [w,n] of sets){if(w===11)t=t.replace("var ao=1.;","var ao=w11;");else if(w===NORMAL)t=t.replace("var n=ng;","var n=w300;");else if(w===COAT)t=t.replace(/(var|let) nc=ng;/g,"$1 nc=w301;");else if(w===PLACE)t=placed(t);
  else if(w>3)t=t.replaceAll(read(w,n),"w"+w).replaceAll(`w${w}=w${w};`,`w${w}=${read(w,n)};`)}
 const bound=slots.map((s,i)=>`@group(1) @binding(${i}) var t${s}:texture_2d<f32>;@group(1) @binding(${slots.length+i}) var s${s}:sampler;\n`).join("");
 const at=t.indexOf("fn num("),entry=t.indexOf("@fragment fn fs(");
 return t.slice(0,at)+"var<private> wn_:vec3f;var<private> wt_:vec3f;var<private> wb_:vec3f;var<private> view_:vec3f;\n"+head+"\n"+bound+t.slice(at,entry)+TIME+helpers+reads+`fn look_(i:V,p:u32){\n${pixel}}\n`+t.slice(entry)}

/** The look has said where a pixel is: everything after it reads that place, and it becomes the depth */
function placed(t){const head="@fragment fn fs(i:V,@builtin(front_facing) front:bool)->@location(0) vec4f{",at=t.indexOf(head),from=t.indexOf("\n var base=");
 // it is the last function
 return t.slice(0,at)+"struct Placed{@location(0) color:vec4f,@builtin(frag_depth) deep:f32};fn shown_(i:V,front:bool)->vec4f{"+t.slice(at+head.length,from)+t.slice(from).replaceAll("i.world","w302")
  +"\n@fragment fn fs(i:V,@builtin(front_facing) front:bool)->Placed{let c=shown_(i,front);let q=F.clip*vec4f(w302,1.);return Placed(c,saturate(q.z/q.w));}\n"}

/** The large shader for vertices, which can move them */
export const corners=(text,{vertex,helpers})=>!vertex?text:text.replace("@vertex fn vs(",()=>TIME+helpers+`fn moved_(i:V,p:u32)->V{var o=i;\n${vertex}return o;}\n@vertex fn vs(`).replace("o.id=vec3u(m,flags,own);","o.id=vec3u(m,flags,own);o=moved_(o,plan[m+245u]);o.pos=F.clip*vec4f(o.world,1.);");
