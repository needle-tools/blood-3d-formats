// node dfg.mjs: prints the table DFG in shader.js. 16 x 16 half floats, roughness across, n.v down: how much of F0 and of F90 a GGX surface reflects (split sum, Smith's correlated visibility)
const N=16,S=4096,half=x=>{const f=new Float32Array([x]),i=new Uint32Array(f.buffer)[0],e=(i>>>23&255)-112,m=i&0x7fffff;if(e<=0)return e<-10?0:Math.round((m|0x800000)/2**(14-e));return Math.min(0x7bff+1,(e<<10)+Math.round(m/8192))};
const vdc=i=>{let r=0,f=.5;while(i){r+=(i&1)*f;i>>=1;f/=2}return r},out=[];
for(let y=0;y<N;y++)for(let x=0;x<N;x++){const r=(x+.5)/N,nv=(y+.5)/N,a2=r**4,vx=Math.sqrt(1-nv*nv);let A=0,B=0;
 for(let i=0;i<S;i++){const u=(i+.5)/S,p=2*Math.PI*vdc(i),c=Math.sqrt((1-u)/(1+(a2-1)*u)),s=Math.sqrt(1-c*c),hx=s*Math.cos(p),vh=Math.max(vx*hx+nv*c,0),nl=2*vh*c-nv;if(nl<=0)continue;
  const v=.5/(nl*Math.sqrt(nv*nv*(1-a2)+a2)+nv*Math.sqrt(nl*nl*(1-a2)+a2)),g=4*v*nl*vh/c,f=(1-vh)**5;A+=g*(1-f);B+=g*f}
 out.push(half(A/S)|half(B/S)<<16)}
console.log(out.map(v=>(v>>>0).toString(36)).join(" "));
