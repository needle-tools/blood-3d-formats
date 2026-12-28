// WGSL -> GLSL ES 3.00, for browsers without WebGPU. shader.js stays the only source of the shading: whatever it returns is translated on the device, in about a
// millisecond per shader. This knows the language of vertex and fragment shaders, without what WebGL 2 can't do: storage that is written to, atomics, texture arrays of
// cubes, gathering, samples of their own. Anything unknown is an error that names it, never a wrong picture.
//
// Types are short strings. f i u b: scalars. f3: a vector. m34: a matrix with 3 columns of 4. S:name, A:length:element (length 0: open end), T:shape:kind, s, sc (compares).
// I and F: numbers without a type yet. They are kept as numbers (v) and get the type of what they meet.
const VEC={f:"vec",i:"ivec",u:"uvec",b:"bvec"},ONE={f:"float",i:"int",u:"uint",b:"bool"},NAMES={f32:"f",f16:"f",i32:"i",u32:"u",bool:"b",sampler:"s",sampler_comparison:"sc"};
const plain=t=>/^[fiub]\d?$/.test(t),kind=t=>t[0]==="m"?"f":t[0],many=t=>plain(t)?+t[1]||1:0,of=(k,n)=>n>1?k+n:k;
const SAME="abs ceil cos cosh exp exp2 floor fract log log2 max min normalize sign sin sinh sqrt tan tanh trunc acos asin atan acosh asinh atanh clamp cross pow reflect smoothstep step radians degrees".split(" ");
const RENAMED={inverseSqrt:"inversesqrt",round:"roundEven",atan2:"atan",faceForward:"faceforward",dpdx:"dFdx",dpdxFine:"dFdx",dpdxCoarse:"dFdx",fwidth:"fwidth",fwidthFine:"fwidth",fwidthCoarse:"fwidth"};
const PACKS={pack2x16float:["packHalf2x16","u","f2"],pack2x16unorm:["packUnorm2x16","u","f2"],pack2x16snorm:["packSnorm2x16","u","f2"],unpack2x16float:["unpackHalf2x16","f2","u"],unpack2x16unorm:["unpackUnorm2x16","f2","u"],unpack2x16snorm:["unpackSnorm2x16","f2","u"]};
// functions that GLSL ES 3.00 doesn't have, for one number
const HELP={
 firstTrailingBit:["u","u","return x==0u?0xffffffffu:(floatBitsToUint(float(x&(~x+1u)))>>23u)-127u;"],
 firstLeadingBit:["u","u","if(x==0u){return 0xffffffffu;}uint r=0u;for(uint s=16u;s>0u;s>>=1u){if((x>>s)!=0u){x>>=s;r+=s;}}return r;"],
 countOneBits:["u","u","x-=(x>>1u)&0x55555555u;x=(x&0x33333333u)+((x>>2u)&0x33333333u);return(((x+(x>>4u))&0x0f0f0f0fu)*0x01010101u)>>24u;"],
 unpack4x8unorm:["f4","u","return vec4(x&255u,(x>>8u)&255u,(x>>16u)&255u,x>>24u)/255.;"],
 unpack4x8snorm:["f4","u","int y=int(x);return max(vec4(y<<24>>24,y<<16>>24,y<<8>>24,y>>24)/127.,-1.);"]};
const TOKEN=/\s+|\/\/[^\n]*|\/\*[^]*?\*\/|(0[xX][\da-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fhiu]?)|([A-Za-z_]\w*)|(>>=|<<=|->|&&|\|\||[=!<>+\-*/%&|^]=|<<|>>|\+\+|--|[^])/y;
const LEVELS=[["||"],["&&"],["|"],["^"],["&"],["==","!="],["<",">","<=",">="],["<<",">>"],["+","-"],["*","/","%"]];

const GENERIC=/^(vec[234]|mat[234]x[234]|array|ptr|bitcast|var|texture_\w+)$/;
// the > at the end of types is a token of its own, also in >> and >=
function tokens(code){const r=[];let deep=0;TOKEN.lastIndex=0;for(let m;TOKEN.lastIndex<code.length&&(m=TOKEN.exec(code));){let x=m[1]??m[2]??m[3];if(!x)continue;if(x==="<"&&GENERIC.test(r.at(-1)))deep++;else if(deep&&x[0]===">"){deep--;TOKEN.lastIndex-=x.length-1;x=">"}r.push(x)}return r}

// what is at the top of a file, with the place of its tokens. Files share most of their code, and pipelines their modules
const read=new Map();
function outline(code){let r=read.get(code);if(r)return r;const w=tokens(code),decls=new Map();let i=0,attrs=[];
 const until=(...end)=>{let deep=0;for(;i<w.length;i++){if(!deep&&end.includes(w[i]))return i;if("([{".includes(w[i]))deep++;else if(")]}".includes(w[i]))deep--}throw Error("wgsl: the code ends too early")};
 while(i<w.length){const x=w[i];if(x===";"){i++;continue}
  if(x==="@"){const a={name:w[i+1],args:[]};i+=2;if(w[i]==="("){const from=++i;until(")");a.args=w.slice(from,i).filter(y=>y!==",");i++}attrs.push(a);continue}
  if(x==="enable"||x==="requires"||x==="diagnostic"){until(";");continue}
  const d={what:x,at:++i,attrs};attrs=[];if(x==="var"&&w[i]==="<"){until(">");d.space=w.slice(d.at+1,i).filter(y=>y!==",");d.at=++i}d.name=w[i];
  if(x==="struct"){until("{");i++;until("}");i++}else if(x==="fn"){until("{");i++;until("}");i++}else if(["var","const","override","alias"].includes(x))until(";");else throw Error("wgsl: "+x+" isn't known here");decls.set(d.name,d)}
 if(read.size>40)read.clear();read.set(code,r={w,decls});return r}

/** code: WGSL. stage: "vertex" or "fragment". constants: values for override. shift: storage buffers are r32uint textures, 2**shift words wide.
 *  Returns {code, bindings}. Bindings, all by name: {name, type: "buffer" | "storage" | "texture", group, binding}, textures also with sampler: [group, binding] or null and levels: the
 *  uniform that takes the number of levels. Uniforms besides those: vec2 g_flip (1 for the canvas and -1 for textures, whose first row is at the top; height) and int g_first (first instance) */
export function translate(code,{stage,entry,constants={},shift=11}){
 const {w,decls}=outline(code),out=[],done=new Map(),scopes=[],bindings=new Map(),structs=new Map(),helpers=new Set(),levels=new Set(),loose=new Map();let i=0,result;
 const fail=m=>{throw Error(`wgsl: ${m} near "${w.slice(Math.max(0,i-8),i+6).join(" ")}"`)},next=()=>w[i++],is=x=>w[i]===x,take=x=>w[i]===x?(i++,true):false,need=x=>{if(w[i++]!==x){i--;fail("expected "+x)}};
 const help=(name,text)=>{if(!helpers.has(name)){helpers.add(name);out.push(text)}return name};
 // elsewhere in the file, then back
 const visit=(at,f)=>{const back=i,s=scopes.splice(0),t=result;i=at;try{return f()}finally{i=back;result=t;scopes.push(...s)}};

 // ---- types
 const close=()=>need(">");
 const size=()=>{const x=expression(8);if(x.v===undefined&&!x.k)fail("the length of an array has to be a number");return x.v??x.k};
 function type(){const n=next();if(NAMES[n])return NAMES[n];let m;if(m=/^vec([234])([fhiu])?$/.exec(n)){let k=m[2]==="h"?"f":m[2];if(!k){need("<");k=type();close()}return k+m[1]}
  if(m=/^mat([234])x([234])([fh])?$/.exec(n)){if(!m[3]){need("<");type();close()}return"m"+m[1]+m[2]}
  if(n==="array"){need("<");const e=type(),c=take(",")?(take(">")?(i--,0):size()):0;take(",");close();return"A:"+c+":"+e}
  if(n==="ptr"){need("<");const s=next();if(s!=="function"&&s!=="private")fail("pointers to "+s);need(",");const e=type();close();return"P:"+e}
  if(m=/^texture_depth_(2d|2d_array|cube)$/.exec(n))return"T:"+m[1]+":d";if(m=/^texture_(2d|2d_array|3d|cube)$/.exec(n)){need("<");const k=type();close();return"T:"+m[1]+":"+k}
  const d=decls.get(n);if(d?.what==="alias")return visit(d.at+2,type);if(d?.what==="struct"){struct(n);return"S:"+n}i--;fail("the type "+n+" isn't supported")}
 const parts=t=>{const [,n,e]=/^A:(\d+):(.*)$/.exec(t);return[+n,e]};
 const glsl=t=>{if(plain(t))return t[1]?VEC[t[0]]+t[1]:ONE[t[0]];if(t[0]==="m")return t[1]===t[2]?"mat"+t[1]:"mat"+t[1]+"x"+t[2];if(t[0]==="S")return"S_"+t.slice(2);if(t[0]==="A"){const [n,e]=parts(t);if(e[0]==="A")fail("arrays of arrays");return glsl(e)+"["+n+"]"}fail("a value of the type "+t)};
 const declare=(t,name)=>{if(t[0]!=="A")return glsl(t)+" "+name;const [n,e]=parts(t);return glsl(e)+" "+name+"["+n+"]"};
 const zero=t=>{if(plain(t))return glsl(t)+(t[0]==="b"?"(false)":"(0)");if(t[0]==="m")return glsl(t)+"(0.)";if(t[0]==="S")return glsl(t)+"("+struct(t.slice(2)).map(m=>zero(m.t))+")";const [n,e]=parts(t);return glsl(t)+"("+Array(n).fill(zero(e))+")"};
 const attributes=()=>{const r={};while(take("@")){const n=next();r[n]=[];if(take("(")){while(!take(")")){const x=next();if(x!==",")r[n].push(x)}}}return r};
 function struct(n){let s=structs.get(n);if(s)return s;s=visit(decls.get(n).at+2,()=>{const m=[];while(!take("}")){const a=attributes(),name=next();need(":");m.push({name,t:type(),a});take(",")}return m});structs.set(n,s);
  // one that ends with an open array only exists in storage
  if(!s.some(m=>/^A:0:/.test(m.t)))out.push(`struct S_${n}{${s.map(m=>declare(m.t,"x_"+m.name)+";").join("")}};`);return s}
 // size and alignment in memory, in words
 function room(t){if(plain(t)){const n=many(t);return[n,n===3?4:n]}if(t[0]==="m"){const r=+t[2]===3?4:+t[2];return[t[1]*r,r]}if(t[0]==="A"){const [n,e]=parts(t),[s,a]=room(e);return[n*up(s,a),a]}let at=0,most=1;for(const m of struct(t.slice(2))){const [s,a]=room(m.t);at=up(at,a)+s;most=Math.max(most,a)}return[up(at,most),most]}
 const up=(x,a)=>Math.ceil(x/a)*a,places=n=>{let at=0;return struct(n).map(m=>{const [s,a]=room(m.t);at=up(at,a);const r=at;at+=s;return r})};
 // reads a value of a type from a storage buffer: a function for each type
 function load(b,t){const word=help("w_"+b,`uint w_${b}(uint i){return texelFetch(B_${b},ivec2(int(i&${2**shift-1}u),int(i>>${shift}u)),0).x;}`);if(t==="u")return word;const name="r_"+b+"_"+t.replace(/\W/g,"_");if(helpers.has(name))return name;
  const at=o=>o?`i+${o}u`:"i";let v;if(plain(t)){const c=k=>({f:x=>`uintBitsToFloat(${x})`,i:x=>`int(${x})`,u:x=>x})[t[0]](`${word}(${at(k)})`),l=Array.from({length:many(t)},(_,k)=>c(k));v=l.length>1?glsl(t)+"("+l+")":l[0]}
  else if(t[0]==="m"){const f=load(b,"f"+t[2]),r=+t[2]===3?4:+t[2];v=glsl(t)+"("+Array.from({length:+t[1]},(_,k)=>`${f}(${at(k*r)})`)+")"}
  else if(t[0]==="S"){const p=places(t.slice(2));v=glsl(t)+"("+struct(t.slice(2)).map((m,k)=>`${load(b,m.t)}(${at(p[k])})`)+")"}
  else{const [n,e]=parts(t),f=load(b,e),[s,a]=room(e);if(!n)fail("an array without a length");v=glsl(t)+"("+Array.from({length:n},(_,k)=>`${f}(${at(k*up(s,a))})`)+")"}
  return help(name,`${glsl(t)} ${name}(uint i){return ${v};}`)}

 // ---- values: {t, s: the code}, or {t: "I" or "F", v: number}, or {t, mem: buffer, at: code of the first word}
 const float=v=>{if(!Number.isFinite(v))fail("a number out of range");const s=String(v);return/[.e]/.test(s)?s:s+"."};
 const as=(x,k)=>{if(x.t!=="I"&&x.t!=="F"){if(x.mem!==undefined)return{t:x.t,s:`${load(x.mem,x.t)}(${x.at})`};return x}k??=x.t==="F"?"f":"i";if(k!=="f"&&x.t==="F")fail(x.v+" isn't a whole number");const v=k==="f"?float(x.v):k==="u"?x.v+"u":k==="i"?String(x.v):fail("a number instead of a bool");return{t:k,s:x.v<0?"("+v+")":v,k:x.v}};
 const code_=(x,k)=>as(x,k).s,text=(x,t)=>{const y=as(x,plain(t)?t[0]:undefined);if(y.t!==t)fail(`a value of the type ${y.t} where ${t} belongs`);return y.s};
 const find=n=>{for(let k=scopes.length-1;k>=0;k--){const x=scopes[k].get(n);if(x)return x}return top(n)};
 function top(n){const d=decls.get(n);if(!d)fail(n+" isn't known");if(done.has(n))return done.get(n);const x=visit(d.at+1,()=>{
   if(d.what==="const"||d.what==="override"){const t=take(":")?type():null;let v;if(d.what==="override"&&constants[n]!==undefined){const c=constants[n];v=t==="b"||typeof c==="boolean"?{t:"b",s:c?"true":"false"}:{t:c%1?"F":"I",v:+c}}else if(take("="))v=expression();else fail(n+" has no value");
    if(t){if(plain(t)&&!t[1]&&t!=="b"&&v.v!==undefined&&d.what==="override"&&t!=="f")v.v=Math.trunc(v.v);v={t,s:text(v,t),k:v.v??v.k}}if(v.v!==undefined)return v;v=as(v);out.push(`const ${declare(v.t,"x_"+n)}=${v.s};`);return{t:v.t,s:"x_"+n,k:v.k}}
   if(d.what!=="var")fail(n+" isn't a value");need(":");const t=type(),a=Object.fromEntries(d.attrs.map(a=>[a.name,+a.args[0]])),space=d.space?.[0];
   if(space==="private"){out.push(declare(t,"x_"+n)+"="+(take("=")?text(expression(),t):zero(t))+";");return{t,s:"x_"+n}}
   if(a.group===undefined||a.binding===undefined)fail(`var<${space??""}> ${n}`);
   if(space==="uniform"){bindings.set(n,{name:"U_"+n,type:"buffer",group:a.group,binding:a.binding});out.push(`layout(std140) uniform U_${n}{${declare(t,"x_"+n)};};`);return{t,s:"x_"+n}}
   if(space==="storage"){if(d.space[1]&&d.space[1]!=="read")fail("storage that is written to");bindings.set(n,{name:"B_"+n,type:"storage",group:a.group,binding:a.binding});out.push(`uniform highp usampler2D B_${n};`);return{t,mem:n,at:"0u"}}
   if(t[0]==="T"||t[0]==="s")return{t,res:n,group:a.group,binding:a.binding};fail("var "+n)});done.set(n,x);return x}

 function binary(op,a,b){const A=a.v!==undefined,B=b.v!==undefined;
  if(A&&B){const x=a.v,y=b.v,whole=a.t==="I"&&b.t==="I",r={"+":x+y,"-":x-y,"*":x*y,"/":whole?Math.trunc(x/y):x/y,"%":x%y,"<<":x*2**y,">>":Math.floor(x/2**y),"&":x&y,"|":x|y,"^":x^y}[op];if(r!==undefined)return{t:whole?"I":"F",v:r};a=as(a,whole?"i":"f");b=as(b,whole?"i":"f")}
  if(op==="<<"||op===">>"){a=as(a);b=as(b,"u");return{t:a.t,s:`(${a.s}${op}${b.s})`}}
  a=as(a,B?undefined:kind(b.t));b=as(b,kind(a.t));const S=t=>t[0]==="A"||t[0]==="S"||t[0]==="T";if(kind(a.t)!==kind(b.t)||S(a.t)||S(b.t))fail(`${a.t} ${op} ${b.t}`);
  if(op==="&&"||op==="||")return{t:"b",s:`(${a.s}${op}${b.s})`};const n=Math.max(many(a.t),many(b.t));
  if(["==","!=","<",">","<=",">="].includes(op)){if(a.t!==b.t)fail(`${a.t} ${op} ${b.t}`);return n<2?{t:"b",s:`(${a.s}${op}${b.s})`}:{t:"b"+n,s:({"==":"equal","!=":"notEqual","<":"lessThan",">":"greaterThan","<=":"lessThanEqual",">=":"greaterThanEqual"})[op]+`(${a.s},${b.s})`}}
  if("&|^".includes(op)){if(a.t==="b")return{t:"b",s:`(${a.s}${op==="^"?"!=":op+op}${b.s})`};if(kind(a.t)==="b"||kind(a.t)==="f")fail(`${a.t} ${op} ${b.t}`);return{t:of(kind(a.t),n),s:`(${a.s}${op}${b.s})`}}
  if(kind(a.t)==="b")fail(`${a.t} ${op} ${b.t}`);
  if(op==="%"&&kind(a.t)==="f"){const t=of("f",n),g=glsl(t);help("mod_"+t,`${g} mod_${t}(${g} a,${g} b){return a-b*trunc(a/b);}`);return{t,s:`mod_${t}(${g}(${a.s}),${g}(${b.s}))`}}
  let t;if(a.t[0]==="m"||b.t[0]==="m"){const [x,y]=[a.t,b.t];t=op!=="*"?(x===y?x:fail(`${x} ${op} ${y}`)):y==="f"?x:x==="f"?y:y[0]==="f"?(x[1]===y[1]?"f"+x[2]:null):x[0]==="f"?(x[1]===y[2]?"f"+y[1]:null):x[1]===y[2]?"m"+y[1]+x[2]:null}
  else t=many(a.t)>1&&many(b.t)>1&&a.t!==b.t?null:of(kind(a.t),n);if(!t)fail(`${a.t} ${op} ${b.t}`);return{t,s:`(${a.s}${op}${b.s})`}}
 function expression(level=0){if(level===LEVELS.length)return unary();let a=expression(level+1);while(LEVELS[level].includes(w[i])){const op=next();a=binary(op,a,expression(level+1))}return a}
 function unary(){if(take("-")){const x=unary();if(x.v!==undefined)return{t:x.t,v:-x.v};const y=as(x);return{t:y.t,s:`(-${y.s})`}}
  if(take("!")){const x=as(unary());if(kind(x.t)!=="b")fail("! needs a bool");return{t:x.t,s:x.t==="b"?`(!${x.s})`:`not(${x.s})`}}if(take("~")){const x=as(unary());return{t:x.t,s:`(~${x.s})`}}
  // pointers only go to functions, whose parameters are inout
  if(take("&")){const x=unary();return{t:"P:"+x.t,s:x.s}}if(take("*")){const x=unary();if(x.t[0]!=="P")fail("* needs a pointer");return postfix({t:x.t.slice(2),s:x.s})}return postfix(primary())}
 function postfix(x){for(;;){if(take(".")){const n=next();
    if(x.t[0]==="S"){const k=struct(x.t.slice(2)).findIndex(m=>m.name===n);if(k<0)fail("no member "+n);const m=struct(x.t.slice(2))[k];if(x.mem!==undefined){const p=places(x.t.slice(2))[k];x={t:m.t,mem:x.mem,at:p?`(${x.at}+${p}u)`:x.at}}else x={t:m.t,s:x.s+".x_"+n}}
    else{x=as(x);if(!(many(x.t)>1)||!/^([xyzw]{1,4}|[rgba]{1,4})$/.test(n))fail("no member "+n);x={t:of(x.t[0],n.length),s:x.s+"."+n}}}
   else if(take("[")){const k=expression();need("]");let e,step;if(x.t[0]==="A"){e=parts(x.t)[1];if(x.mem!==undefined){const [s,a]=room(e);step=up(s,a)}}else if(x.t[0]==="m"){e="f"+x.t[2];step=+x.t[2]===3?4:+x.t[2]}else if(many(x.t)>1){e=x.t[0];step=1}else fail("no list to take a part of");
    if(x.mem!==undefined){const y=as(k,"u"),u=y.t==="i"?`uint(${y.s})`:y.s,o=step===1?u:k.v!==undefined?k.v*step+"u":`${u}*${step}u`;x={t:e,mem:x.mem,at:x.at==="0u"?o:`(${x.at}+${o})`}}else x={t:e,s:`${x.s}[${code_(k)}]`}}
   else return x}}
 const args=()=>{const r=[];need("(");while(!take(")")){r.push(expression());if(!take(",")&&!is(")"))fail("expected , or )")}return r};
 function primary(){const n=next();if(n==="("){const x=expression();need(")");return x}
  if(/^[\d.]/.test(n)){const hex=/^0x/i.test(n),e=n.at(-1),typed=/[iu]/.test(e)||!hex&&/[fh]/.test(e),v=Number(typed?n.slice(0,-1):n);if(typed){const k=e==="h"?"f":e;return{t:k,s:k==="f"?float(v):v+(k==="u"?"u":""),k:v}}return{t:hex||/^\d+$/.test(n)?"I":"F",v}}
  if(n==="true"||n==="false")return{t:"b",s:n};
  if(n==="bitcast"){need("<");const t=type();close();const x=as(args()[0]),k=kind(x.t)+t[0];return{t,s:kind(x.t)===t[0]?x.s:({uf:"uintBitsToFloat",if:"intBitsToFloat",fu:"floatBitsToUint",fi:"floatBitsToInt"}[k]??glsl(t))+`(${x.s})`}}
  if((is("(")||is("<"))&&isType(n)){i--;return construct()}if(!is("("))return find(n);
  const d=decls.get(n);return d?.what==="fn"?call(n,args()):builtin(n,args())}
 const isType=n=>!scopes.some(s=>s.has(n))&&(NAMES[n]||/^(vec[234][fhiu]?|mat[234]x[234][fh]?|array)$/.test(n)||["struct","alias"].includes(decls.get(n)?.what));
 function construct(){const n=w[i];let t;const m=/^vec([234])$/.exec(n);
  if(m&&w[i+1]!=="<"){i++;const a=args(),c=a.find(x=>x.v===undefined);t=(c?kind(as(c).t):a.some(x=>x.t==="F")?"f":"i")+m[1];return make(t,a)}
  if(n==="array"&&w[i+1]!=="<"){i++;const a=args(),c=a.find(x=>x.v===undefined);t=c?as(c).t:a.some(x=>x.t==="F")?"f":"i";return make("A:"+a.length+":"+t,a)}
  t=type();return make(t,args())}
 function make(t,a){if(!a.length)return{t,s:zero(t)};if(t[0]==="S")return{t,s:glsl(t)+"("+struct(t.slice(2)).map((m,k)=>text(a[k]??fail("too few values"),m.t))+")"};if(t[0]==="A"){const [n,e]=parts(t);if(a.length!==n)fail("the wrong number of values");return{t,s:glsl(t)+"("+a.map(x=>text(x,e))+")"}}
  if(plain(t)&&!t[1]&&a[0].v!==undefined&&a.length===1&&t!=="b")return as(t==="f"||a[0].t==="I"?a[0]:{t:"I",v:Math.trunc(a[0].v)},t);return{t,s:glsl(t)+"("+a.map(x=>code_(x,t[0]==="m"?"f":t[0]==="b"?undefined:t[0]==="u"&&x.v<0?"i":x.t==="F"?"f":t[0]))+")"}}

 // ---- functions
 function call(n,a){const f=declared(n,a);if(a.length!==f.params.length)fail(n+" takes "+f.params.length+" values");return{t:f.t,s:f.name+"("+a.flatMap((x,k)=>f.params[k][0]==="T"||f.params[k][0]==="s"?[]:f.params[k][0]==="P"?[x.s]:[text(x,f.params[k])])+")"}}
 // Code comes in when something calls it. Textures and samplers as parameters: one copy of the function for each
 function declared(n,a=[]){const d=decls.get(n),what=a.filter(x=>x.res).map(x=>x.res),key=[n,...what].join("_"),f=done.get("fn "+key);if(f)return f;
  return visit(d.at+1,()=>{const params=[],scope=new Map(),list=[],attrs=[];need("(");while(!take(")")){const at=attributes(),p=next();need(":");const t=type();attrs.push(at);const k=params.push(t)-1;take(",");if(t[0]==="T"||t[0]==="s")scope.set(p,a[k]);else{scope.set(p,{t,s:"x_"+p});list.push((t[0]==="P"?"inout "+declare(t.slice(2),"x_"+p):declare(t,"x_"+p)))}}
   let t="void",back={};if(take("->")){back=attributes();t=type()}const r={name:"f_"+key,t,params,attrs,back};result=t;scopes.push(scope);const body=block(true);scopes.pop();out.push(`${t==="void"?t:glsl(t)} ${r.name}(${list}){${body}}`);done.set("fn "+key,r);return r})}
 function texture(n,a){const [t,...r]=a,[,shape,k]=(t.t??"").split(":"),flat=shape==="2d"||shape==="2d_array";if(!t.res)fail(n+" needs a texture");const s=r[0]?.res?r.shift():null;
  // a texture and its sampler are one thing in GLSL
  const key=t.res+(s?"X"+s.res:""),name="T_"+key,sampled=`${{f:"",i:"i",u:"u",d:""}[k]}sampler${{"2d":"2D","2d_array":"2DArray","3d":"3D",cube:"Cube"}[shape]}${s?.t==="sc"?"Shadow":""}`;
  const use=()=>{let b=bindings.get(key);if(!b){bindings.set(key,b={name,type:"texture",group:t.group,binding:t.binding,sampler:s?[s.group,s.binding]:null,levels:null});out.unshift(`uniform highp ${sampled} ${name};`)}return b};
  const layer=()=>shape==="2d_array"?","+`float(${code_(r.shift())})`:"",at=()=>{const c=as(r.shift()).s,l=layer();return l?`vec3(${c}${l})`:c},v=k==="d"?"f":(k==="f"?"f":k)+4,red=k==="d"?".x":"";
  // these work with any sampler, so they take one that something else needs: units are scarce. Which one is known at the end
  const any=`@${t.res}@`;loose.set(t.res,use);
  if(n==="textureNumLevels"){if(!levels.has(t.res)){levels.add(t.res);out.push(`uniform int L_${t.res};`)}return{t:"u",s:`uint(L_${t.res})`}}
  if(n==="textureDimensions"){const l=r[0]?`int(${code_(r[0])})`:"0",s=`textureSize(${any},${l})`;return shape==="3d"?{t:"u3",s:`uvec3(${s})`}:{t:"u2",s:`uvec2(${s}${shape==="2d_array"?".xy":""})`}}if(n==="textureNumLayers")return{t:"u",s:`uint(textureSize(${any},0).z)`};
  if(n==="textureLoad"){if(k==="d")use();const c=as(r.shift()).s,l=shape==="2d_array"?`,int(${code_(r.shift())})`:"",m=code_(r[0]??fail("textureLoad needs a level"));return{t:v,s:`texelFetch(${k==="d"?name:any},ivec${l||shape==="3d"?3:2}(${c}${l}),int(${m}))${red}`}}
  if(!s)fail(n+" needs a sampler");use();
  if(n==="textureSampleCompare"||n==="textureSampleCompareLevel"){const c=as(r.shift()).s,l=layer(),d=code_(r.shift(),"f"),p=`vec${l||shape==="cube"?4:3}(${c}${l},${d})`;if(r.length)fail("offsets of shadows");
   // no textureLod for arrays and cubes of shadows
   return{t:"f",s:n==="textureSampleCompare"?`texture(${name},${p})`:shape==="2d"?`textureLod(${name},${p},0.)`:`textureGrad(${name},${p},${shape==="cube"?"vec3(0.),vec3(0.)":"vec2(0.),vec2(0.)"})`}}
  const c=at(),o=n=>{if(r.length>n){const x=as(r[n]).s;return["Offset",","+x]}return["",""]};let q;
  if(n==="textureSample"){const [a,b]=o(0);q=`texture${a}(${name},${c}${b})`}else if(n==="textureSampleBias"){const l=code_(r.shift(),"f"),[a,b]=o(0);q=`texture${a}(${name},${c}${b},${l})`}else if(n==="textureSampleLevel"){const x=as(r.shift(),"f"),[a,b]=o(0);q=`textureLod${a}(${name},${c},${x.t==="f"?x.s:`float(${x.s})`}${b})`}
  else if(n==="textureSampleGrad"){const x=as(r.shift()).s,y=as(r.shift()).s,[a,b]=o(0);q=`textureGrad${a}(${name},${c},${x},${y}${b})`}else fail(n+" isn't supported");return{t:v,s:q+red}}
 function builtin(n,a){if(n.startsWith("texture"))return texture(n,a);
  // numbers get the type of the others
  const c=a.map(x=>x.v===undefined?as(x):null).find(Boolean),k=c?kind(c.t):a.some(x=>x.t==="F")?"f":null,all=(q=k)=>a.map(x=>as(x,q)),real=()=>all(k==="b"?undefined:"f"),t=c?.t??k??"i";
  if(n==="select"){const [no,yes]=a.slice(0,2),q=[no,yes].find(x=>x.v===undefined),K=q?kind(as(q).t):no.t==="F"||yes.t==="F"?"f":"i",x=as(no,K),y=as(yes,K),z=as(a[2]);if(x.t!==y.t)fail(`select of ${x.t} and ${y.t}`);if(z.t==="b")return{t:x.t,s:`(${z.s}?${y.s}:${x.s})`};if(K==="f")return{t:x.t,s:`mix(${x.s},${y.s},${z.s})`};
   const g=glsl(x.t),m=many(x.t);help("sel_"+x.t,`${g} sel_${x.t}(${g} a,${g} b,bvec${m} c){return ${g}(${[..."xyzw"].slice(0,m).map(s=>`c.${s}?b.${s}:a.${s}`)});}`);return{t:x.t,s:`sel_${x.t}(${x.s},${y.s},${z.s})`}}
  if(SAME.includes(n)){const x=n==="min"||n==="max"||n==="abs"||n==="clamp"||n==="sign"?all(k??"i"):real();if(x[0].t[0]==="u"&&n==="abs")return x[0];if(x.some(y=>y.t!==x[0].t))fail(`${n} of ${x.map(y=>y.t)}`);return{t:x[0].t,s:`${n}(${x.map(y=>y.s)})`}}
  if(RENAMED[n])return{t:real()[0].t,s:`${RENAMED[n]}(${real().map(x=>x.s)})`};
  if(n==="dpdy"||n==="dpdyFine"||n==="dpdyCoarse"){const x=as(a[0],"f");return{t:x.t,s:`(dFdy(${x.s})*-g_flip.x)`}}
  if(n==="saturate"){const x=as(a[0],"f");return{t:x.t,s:`clamp(${x.s},0.,1.)`}}if(n==="mix"){const x=real();return{t:x.find(y=>many(y.t)>1)?.t??"f",s:`mix(${x.map(y=>y.s)})`}}if(n==="refract")return{t,s:`refract(${real().map(x=>x.s)})`};
  if(n==="fma"){const x=real();return{t,s:`(${x[0].s}*${x[1].s}+${x[2].s})`}}
  if(n==="length"||n==="distance"||n==="dot"||n==="determinant"){if(k!=="f")fail(n+" of whole numbers");return{t:"f",s:`${n}(${real().map(x=>x.s)})`}}if(n==="transpose")return{t:"m"+t[2]+t[1],s:`transpose(${as(a[0]).s})`};
  if(n==="any"||n==="all"){const x=as(a[0]);return{t:"b",s:x.t==="b"?x.s:`${n}(${x.s})`}}
  if(PACKS[n]){const [g,r,p]=PACKS[n];return{t:r,s:`${g}(${text(a[0],p)})`}}if(HELP[n]){const [r,p,body]=HELP[n],x=as(a[0],p),v=x.t==="i"&&p==="u"&&n!=="firstLeadingBit"?`uint(${x.s})`:text(x,p);help("h_"+n,`${glsl(r)} h_${n}(${glsl(p)} x){${body}}`);const s=`h_${n}(${v})`;return x.t==="i"?{t:"i",s:`int(${s})`}:{t:r,s}}
  fail(`the function ${n} isn't supported`)}

 // ---- statements
 function block(open){if(open)need("{");scopes.push(new Map());let s="";while(!take("}"))s+=statement();scopes.pop();return s}
 const local=()=>{const what=next(),n=next(),t=take(":")?type():null;if(what==="var"&&!is("=")){scopes.at(-1).set(n,{t,s:"x_"+n});return declare(t,"x_"+n)+"="+zero(t)}need("=");const x=expression();if(what==="const"&&!t&&x.v!==undefined){scopes.at(-1).set(n,x);return""}if(x.res){scopes.at(-1).set(n,x);return""}if(x.t[0]==="P"){scopes.at(-1).set(n,x);return""}const v=t?{t,s:text(x,t)}:as(x);
  scopes.at(-1).set(n,{t:v.t,s:"x_"+n});return declare(v.t,"x_"+n)+"="+v.s};
 function simple(){if(["let","var","const"].includes(w[i]))return local();if(take("_")){need("=");return code_(expression())}const x=unary();if(x.mem!==undefined)fail("storage that is written to");
  if(take("++"))return x.s+"++";if(take("--"))return x.s+"--";const op=w[i];if(op==="=")return i++,x.s+"="+text(expression(),x.t);
  if(/^([+\-*/%&|^]|<<|>>)=$/.test(op)){i++;const y=binary(op.slice(0,-1),x,expression());if(y.t!==x.t)fail(`${op} makes ${y.t} of ${x.t}`);return x.s+"="+y.s}return x.s}
 function statement(){if(take(";"))return"";if(is("{"))return"{"+block(true)+"}";while(is("@"))attributes();
  if(take("if")){const c=text(expression(),"b");let s=`if(${c}){${block(true)}}`;if(take("else"))s+="else "+(is("if")?statement():`{${block(true)}}`);return s}
  if(take("for")){need("(");scopes.push(new Map());const a=is(";")?"":simple();need(";");const c=is(";")?"":text(expression(),"b");need(";");const u=is(")")?"":simple();need(")");const b=block(true);scopes.pop();return`for(${a};${c};${u}){${b}}`}
  if(take("while")){const c=text(expression(),"b");return`while(${c}){${block(true)}}`}
  // what comes after a round is done at the start of the next one, so that continue gets there too
  if(take("loop")){need("{");scopes.push(new Map());let s="",after="",flag="c_"+i;while(!take("}")){if(take("continuing")){need("{");while(!take("}")){if(is("break")&&w[i+1]==="if"){i+=2;after+=`if(${text(expression(),"b")}){break;}`;need(";")}else after+=statement()}}else s+=statement()}scopes.pop();
   if(!after)return`for(;;){${s}}`;if(/^(?:const )?\w+ x_/.test(after))fail("variables in continuing");
   // the variables of the round are visible in continuing, but not in the next round: only simple updates of outer ones work
   return`bool ${flag}=false;for(;;){if(${flag}){${after}}${flag}=true;${s}}`}
  if(take("switch")){const x=as(expression());need("{");let s=`switch(${x.s}){`;while(!take("}")){if(take("default"))s+="default:";else{need("case");do{if(is(":")||is("{"))break;s+=take("default")?"default:":`case ${text(expression(),x.t)}:`}while(take(","))}take(":");s+=`{${block(true)}}break;`}return s+"}"}
  let s;if(take("return")){s=is(";")?"return":"return "+text(expression(),result)}else if(take("break"))s="break";else if(take("continue"))s="continue";else if(take("discard"))s="discard";else s=simple();need(";");return s?s+";":""}

 // ---- the entry point: what comes in and goes out
 const main=decls.get(entry??[...decls.values()].find(d=>d.what==="fn"&&d.attrs.some(a=>a.name===stage))?.name);if(!main)throw Error("wgsl: no entry point");
 const f=declared(main.name),vertex=stage==="vertex",ins=[],outs=[],body=[];
 // members of structs, or the value itself
 const spread=(t,a,s)=>t[0]==="S"?struct(t.slice(2)).map(m=>({t:m.t,a:m.a,s:s+".x_"+m.name})):[{t,a,s}];
 const given={vertex_index:"uint(gl_VertexID)",instance_index:"uint(gl_InstanceID+g_first)",front_facing:"gl_FrontFacing",position:"vec4(gl_FragCoord.x,g_flip.x<0.?gl_FragCoord.y:g_flip.y-gl_FragCoord.y,gl_FragCoord.z,gl_FragCoord.w)"};
 f.params.forEach((t,k)=>{body.push(declare(t,"a"+k)+";");for(const m of spread(t,f.attrs[k],"a"+k)){const b=m.a.builtin?.[0],l=m.a.location?.[0];if(b){if(!given[b])throw Error("wgsl: the builtin "+b+" isn't supported");body.push(`${m.s}=${given[b]};`)}
  else{if(vertex)throw Error("wgsl: vertex attributes aren't supported, only buffers");ins.push(`${kind(m.t)!=="f"||m.a.interpolate?.[0]==="flat"?"flat ":""}in ${glsl(m.t)} v${l};`);body.push(`${m.s}=v${l};`)}}});
 const run=`${f.name}(${f.params.map((_,k)=>"a"+k)})`;if(f.t==="void")body.push(run+";");else{body.push(`${declare(f.t,"r")}=${run};`);for(const m of spread(f.t,f.back,"r")){const b=m.a.builtin?.[0],l=m.a.location?.[0];
   if(b==="position"&&vertex)body.push(`gl_Position=vec4(${m.s}.x,${m.s}.y*g_flip.x,2.*${m.s}.z-${m.s}.w,${m.s}.w);gl_PointSize=1.;`);else if(b==="frag_depth")body.push(`gl_FragDepth=${m.s};`);else if(b)throw Error("wgsl: the builtin "+b+" isn't supported");
   else if(vertex){outs.push(`${kind(m.t)!=="f"||m.a.interpolate?.[0]==="flat"?"flat ":""}out ${glsl(m.t)} v${l};`);body.push(`v${l}=${m.s};`)}else{outs.push(`layout(location=${l}) out ${glsl(m.t)} o${l};`);body.push(`o${l}=${m.s};`)}}}
 const same=(b,n)=>{const x=done.get(n);return b.type==="texture"&&b.group===x.group&&b.binding===x.binding};
 for(const [n,use] of loose)if(![...bindings.values()].some(b=>same(b,n)))use();for(const n of levels)[...bindings.values()].find(b=>same(b,n)).levels="L_"+n;
 for(let k=0;k<out.length;k++)out[k]=out[k].replace(/@(\w+)@/g,(_,n)=>[...bindings.values()].find(b=>same(b,n)).name);
 return{code:`#version 300 es\nprecision highp float;precision highp int;\nuniform vec2 g_flip;uniform int g_first;\n${[...ins,...outs,...out].join("\n")}\nvoid main(){${body.join("")}}`,bindings:[...bindings.values()]}}
