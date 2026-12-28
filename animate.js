// Animations. Only loaded for files that have some. The plan says what changes and how, see animation.blood: channels write values, rules turn the values into words of
// the plan, then every node that moves gets its place, parents first. What has changed goes to the GPU in up to four pieces. Nothing here allocates once a model is loaded.
const NONE=0xffffffff,TYPES={5120:[Int8Array,127],5121:[Uint8Array,255],5122:[Int16Array,32767],5123:[Uint16Array,65535],5125:[Uint32Array,1],5126:[Float32Array,1]};

/** p, f: the plan as integers and floats. bend: puts the joints of skins where their nodes are now. within, patch, crowd: as in gltf.js. note: tells what is wrong with the file. send(from,words): copies a piece of the plan to the GPU */
export function animate(p,f,{within,patch,crowd,text,bend,veil,note,send}){
 const at=p[41],[,,nodesAt,,drawsAt,draws,materialsAt,materials]=p,morphsAt=p[18],morphs=p[19],lampsAt=p[33],lamps=p[34],crowdsAt=p[37],list=(i,row)=>p.subarray(p[at+i*2],p[at+i*2]+p[at+i*2+1]*row);
 const rows=list(0,4),channels=list(1,5),accessors=list(2,15),values=f.subarray(p[at+6],p[at+6]+p[at+7]),rules=list(4,4),moving=list(5,19),local=f.subarray(p[at+10],p[at+10]+moving.length),owners=list(6,2),lights=list(7,2),middles=list(8,4),spots=f.subarray(p[at+16],p[at+16]+middles.length);

 // times and values as floats
 const data=[];for(let r=0;r<accessors.length;r+=15){const row=accessors.subarray(r,r+13),[,count,one,,b,from,stride,changes]=row,[T,most]=TYPES[accessors[r+14]&65535];let x=null;
  try{let bytes;if(b!==NONE&&stride===one&&!changes)bytes=within(b,from,count*one).slice();else patch(row,0,within,(_,y)=>{bytes=y});x=new T(bytes.buffer,0,count*accessors[r+13]);if(T!==Float32Array){const y=x;x=new Float32Array(y.length);const k=accessors[r+14]>>16?most:1;for(let i=0;i<y.length;i++)x[i]=Math.max(y[i]/k,k>1?-1:-Infinity)}}
  catch(e){note("animation: "+(e.message??e))}data.push(x)}
 // two keys at one time are a jump, as in three.js. One value that isn't a number would spread over the whole picture
 const usable=[],ascending=x=>{for(let i=0;i<x.length;i++)if(!(i?x[i]>=x[i-1]:x[i]>-Infinity)||x[i]===Infinity)return false;return true},real=[];
 for(let c=0;c<channels.length;c+=5){const i=channels[c];if(usable[i]===undefined){usable[i]=!!data[i]&&ascending(data[i]);if(data[i]&&!usable[i])note("animation: times that don't ascend")}const v=channels[c+1];if(real[v]===undefined){let sum=0;if(data[v])for(const x of data[v])sum+=x-x;real[v]=!!data[v]&&sum===0;if(data[v]&&!real[v])note("animation: values that aren't numbers")}if(!real[v]||!usable[i])channels[c]=NONE}
 // turns between two keys are only right if both have length 1, and with 8 bits they don't
 const whole=new Set();for(let c=0;c<channels.length;c+=5){const i=channels[c+1];if((channels[c+2]&7)!==5||whole.has(i))continue;whole.add(i);const x=data[i]??[];for(let k=0;k+4<=x.length;k+=4){const n=Math.hypot(x[k],x[k+1],x[k+2],x[k+3]);if(n>0&&Math.abs(n-1)>1e-6)for(let j=0;j<4;j++)x[k+j]/=n}}
 const clips=[];for(let c=0;c<rows.length;c+=4){let duration=0;for(let k=rows[c+2],n=rows[c+3];n--;k++){const x=data[channels[k*5]];if(x)duration=Math.max(duration,x[x.length-1])}clips.push({name:text(rows[c],rows[c+1]),duration})}

 // which words can change
 const pieces=[],piece=(from,n)=>{if(n>0)pieces.push([from,n])},span=(from,to,one)=>{let low=Infinity,high=0;for(let r=0;r<rules.length;r+=4)if(rules[r]>=from&&rules[r]<=to){low=Math.min(low,rules[r+2]);high=Math.max(high,rules[r+2]+one(r))}piece(low,high-low)};
 if(moving.length){let low=Infinity,high=0;for(let r=0;r<moving.length;r+=19){low=Math.min(low,moving[r]);high=Math.max(high,moving[r]+1)}for(let i=0;i<owners.length;i+=2){const c=crowdsAt+owners[i]*18;low=Math.min(low,p[c]);high=Math.max(high,p[c]+p[c+1])}piece(nodesAt+low*16,(high-low)*16)}
 span(0,3,r=>[rules[r+3],6,3,2][rules[r]]);span(4,4,r=>rules[r+3]*8-7);const has=k=>{for(let r=0;r<rules.length;r+=4)if(rules[r]===k)return true;return false};const lit=lights.length||has(5)||has(7);if(lit)piece(lampsAt,lamps*16);if(has(6))piece(p[43],p[44]*8);if(has(7))piece(p[45],p[46]-lamps*3-p[45]);if(lit&&p[45])piece(p[46]-lamps*3,lamps*3);
 // where instances are within their node
 const inside=owners.length?(()=>{const q=p.slice(0,at),g=new Float32Array(q.buffer),r=[];for(let i=0;i<owners.length;i+=2){const c=crowdsAt+owners[i]*18,from=nodesAt+q[c]*16,n=q[c+1]*16;for(let k=0;k<n;k++)g[from+k]=+(k%16%5===0);crowd(q,g,c,nodesAt,within);r.push(g.slice(from,from+n))}return r})():[];
 const still=p.slice(0,at),rest=values.slice();
 // a scale that changes its sign turns the front of a triangle into its back. (A spline that only gets there between two keys isn't noticed)
 let flips=false;const scales=new Set();for(let r=0;r<moving.length;r+=19){const v=moving[r+2];if(v!==NONE)scales.add(v+7)}
 for(let c=0;c<channels.length;c+=5)if(channels[c]!==NONE&&scales.has(channels[c+3])){const x=data[channels[c+1]],cubic=(channels[c+2]&3)===2;for(let i=0;i<x.length&&!flips;i++)if(x[i]<0!==values[channels[c+3]+i%3]<0&&!(cubic&&(i/3|0)%3!==1))flips=true}

 // the key before the time and how far it is to the next one, for each list of times. Clips often have one list for many channels
 const keys=data.length,key=new Uint32Array(keys),part=new Float64Array(keys),when=new Float64Array(keys).fill(NaN);
 function find(i,t){const x=data[i],last=x.length-1;when[i]=t;if(!(t>x[0])){key[i]=0;part[i]=0;return}if(t>=x[last]){key[i]=last;part[i]=0;return}
  let a=key[i];if(!(a<last&&x[a]<=t&&t<x[a+1])){a++;if(!(a<last&&x[a]<=t&&t<x[a+1])){a=0;let b=last;while(b-a>1){const m=a+b>>1;if(x[m]<=t)a=m;else b=m}}}
  key[i]=a;part[i]=(t-x[a])/(x[a+1]-x[a])}
 function unit(o){const x=values[o],y=values[o+1],z=values[o+2],w=values[o+3],n=Math.sqrt(x*x+y*y+z*z+w*w);if(n>0){values[o]=x/n;values[o+1]=y/n;values[o+2]=z/n;values[o+3]=w/n}}
 function sample(clip,time){for(let c=rows[clip*4+2]*5,end=c+rows[clip*4+3]*5;c<end;c+=5){const i=channels[c];if(i===NONE)continue;if(when[i]!==time)find(i,time);
  const v=data[channels[c+1]],mode=channels[c+2]&3,turn=channels[c+2]&4,o=channels[c+3],n=channels[c+4],k=key[i],u=part[i];
  if(!mode||u===0){const a=mode===2?(k*3+1)*n:k*n;for(let j=0;j<n;j++)values[o+j]=v[a+j]}
  else if(mode===2){const d=data[i][k+1]-data[i][k],a=k*3*n,u2=u*u,u3=u2*u,s2=3*u2-2*u3,s3=u3-u2,s0=1-s2,s1=s3-u2+u;for(let j=0;j<n;j++)values[o+j]=s0*v[a+n+j]+s1*d*v[a+2*n+j]+s2*v[a+4*n+j]+s3*d*v[a+3*n+j]}
  else{const a=k*n,b=a+n;let s=1-u,e=u;if(turn){let d=v[a]*v[b]+v[a+1]*v[b+1]+v[a+2]*v[b+2]+v[a+3]*v[b+3],way=1;if(d<0){d=-d;way=-1}if(d<.9995){const q=Math.acos(d),r=1/Math.sin(q);s=Math.sin(s*q)*r;e=Math.sin(u*q)*r}e*=way}for(let j=0;j<n;j++)values[o+j]=v[a+j]*s+v[b+j]*e}
  if(turn)unit(o)}}

 function apply(){for(let r=0;r<rules.length;r+=4){const v=rules[r+1],w=rules[r+2],n=rules[r+3];switch(rules[r]){
   case 0:case 6:case 7:for(let k=0;k<n;k++)f[w+k]=values[v+k];break;
   case 1:{const c=Math.cos(values[v+4]),s=Math.sin(values[v+4]),x=values[v+2],y=values[v+3];f[w]=c*x;f[w+1]=-s*x;f[w+2]=s*y;f[w+3]=c*y;f[w+4]=values[v];f[w+5]=values[v+1];break}
   case 2:for(let k=0;k<3;k++)f[w+k]=values[v+k]*values[v+3];break;
   case 3:f[w]=values[v]*Math.cos(values[v+1]);f[w+1]=values[v]*Math.sin(values[v+1]);break;
   case 4:for(let k=0;k<n;k++)f[w+k*8]=values[v+k];break;
   case 5:for(let k=0;k<3;k++)f[w+1+k]=values[v+k]*values[v+3];f[w+7]=values[v+4];f[w+11]=Math.cos(values[v+5]);f[w+12]=Math.cos(values[v+6]);if(p[45]){const c=p[46]-lamps*3+(w-lampsAt)/16*3;for(let k=0;k<3;k++)f[c+k]=f[w+1+k]}}}}
 // r = a * (b, or what the ten values from v say)
 let m0=1,m1=0,m2=0,m4=0,m5=1,m6=0,m8=0,m9=0,m10=1,m12=0,m13=0,m14=0;
 function multiply(a,r){for(let k=0;k<3;k++){const x=a<0?+(k===0):f[a+k],y=a<0?+(k===1):f[a+4+k],z=a<0?+(k===2):f[a+8+k],w=a<0?0:f[a+12+k];f[r+k]=x*m0+y*m1+z*m2;f[r+4+k]=x*m4+y*m5+z*m6;f[r+8+k]=x*m8+y*m9+z*m10;f[r+12+k]=x*m12+y*m13+z*m14+w}f[r+3]=f[r+7]=f[r+11]=0;f[r+15]=1}
 function matrix(b,i){m0=b[i];m1=b[i+1];m2=b[i+2];m4=b[i+4];m5=b[i+5];m6=b[i+6];m8=b[i+8];m9=b[i+9];m10=b[i+10];m12=b[i+12];m13=b[i+13];m14=b[i+14]}
 function place(){for(let r=0;r<moving.length;r+=19){const up=moving[r+1],v=moving[r+2];
   if(v===NONE)matrix(local,r+3);
   else{const x=values[v+3],y=values[v+4],z=values[v+5],w=values[v+6],a=values[v+7],b=values[v+8],c=values[v+9];m0=(1-2*(y*y+z*z))*a;m1=2*(x*y+z*w)*a;m2=2*(x*z-y*w)*a;m4=2*(x*y-z*w)*b;m5=(1-2*(x*x+z*z))*b;m6=2*(y*z+x*w)*b;m8=2*(x*z+y*w)*c;m9=2*(y*z-x*w)*c;m10=(1-2*(x*x+y*y))*c;m12=values[v];m13=values[v+1];m14=values[v+2]}
   multiply(up===NONE?-1:nodesAt+up*16,nodesAt+moving[r]*16)}
  for(let i=0;i<owners.length;i+=2){const all=inside[i/2],a=nodesAt+owners[i+1]*16,to=nodesAt+p[crowdsAt+owners[i]*18]*16;for(let k=0;k<all.length;k+=16){matrix(all,k);multiply(a,to+k)}}
  for(let i=0;i<lights.length;i+=2){const l=lampsAt+lights[i]*16,n=nodesAt+lights[i+1]*16,d=Math.hypot(f[n+8],f[n+9],f[n+10]);for(let k=0;k<3;k++){f[l+4+k]=f[n+12+k];f[l+8+k]=d>0?f[n+8+k]/d:0}}
  for(let i=0;i<middles.length;i+=4){const d=drawsAt+middles[i]*32,n=nodesAt+p[d]*16;for(let k=0;k<3;k++)f[d+28+k]=f[n+k]*spots[i+1]+f[n+4+k]*spots[i+2]+f[n+8+k]*spots[i+3]+f[n+12+k]}}
 const upload=()=>{for(let i=0;i<pieces.length;i++)send(pieces[i][0],pieces[i][1]);if(moving.length)bend()};

 // draws with a second pipeline for mirrored triangles, see gltf.js
 const sides=[],nodeOf=d=>{const c=p[d+31];if(p[d+2]&8)return p[p[16]+p[d+3]+p[d+23]];if(!c)return p[d];for(let i=0;i<owners.length;i+=2)if(owners[i]===c-1)return owners[i+1];return NONE};
 const turned=n=>{const a=nodesAt+n*16;return f[a]*(f[a+5]*f[a+10]-f[a+6]*f[a+9])-f[a+4]*(f[a+1]*f[a+10]-f[a+2]*f[a+9])+f[a+8]*(f[a+1]*f[a+6]-f[a+2]*f[a+5])<0};
 const look=()=>{veil?.();for(let i=0;i<sides.length;i++){const s=sides[i],c=p[drawsAt+s.x.i*32+2]&8?0:p[drawsAt+s.x.i*32+31],y=turned(s.node)!==!!(c&&p[crowdsAt+(c-1)*18+8]&131072);s.x.kind=y?s.mirrored:s.straight;if(s.x.back!==undefined)s.x.back=y?s.mirroredBack:s.straightBack}};
 const moves=new Set();for(let r=0;r<moving.length;r+=19)moves.add(moving[r]);

 // for scene.js, which moves parts by hand
 let byHand=false;const rowOf=new Map();for(let r=0;r<moving.length;r+=19)rowOf.set(moving[r],r);
 return{clips,still,has:n=>rowOf.has(n),
  /** another place within its parent for node n: ten numbers (translation, rotation, scale) and the same as a matrix. False if no animation moves it */
  local(n,ten,m){const r=rowOf.get(n);if(ten)byHand=true;if(r===undefined)return false;if(ten){const v=moving[r+2];if(v===NONE)local.set(m,r+3);else{values.set(ten,v);rest.set(ten,v)}}return true},
  settle(){if(moving.length){place();look();bend()}},
  /** whether draw number i can become mirrored or stop being it */
  flips(i){const d=drawsAt+i*32;return flips&&p[d+27]>3&&moves.has(nodeOf(d))},
  /** x: the draw as gltf.js has it. kind, back: its pipelines, the other two: the same with the front on the other side */
  sides(x,mirrored,other,otherBack){const y={x,node:nodeOf(drawsAt+x.i*32),straight:x.kind,mirrored:other,straightBack:x.back,mirroredBack:otherBack};if(mirrored){y.straight=other;y.mirrored=x.kind;y.straightBack=otherBack;y.mirroredBack=x.back}const i=sides.findIndex(s=>s.x===x);if(i<0)sides.push(y);else{sides[i]=y;look()}},
  pose(clip,time=0){if(clip===null||clip===undefined){if(byHand){values.set(rest);apply();place();look();upload();return}for(let i=0;i<pieces.length;i++){const a=pieces[i][0],n=pieces[i][1];for(let k=a;k<a+n;k++)p[k]=still[k]}for(let i=0;i<middles.length;i+=4){const d=drawsAt+middles[i]*32;for(let k=28;k<31;k++)p[d+k]=still[d+k]}look();upload();return}
   const many=typeof clip==="object";for(let i=0,n=many?clip.length:1;i<n;i++)if(!clips[many?clip[i]:clip])throw Error("no clip "+(many?clip[i]:clip));
   values.set(rest);if(many)for(let i=0;i<clip.length;i++)sample(clip[i],time);else sample(clip,time);apply();place();look();upload()}}}
