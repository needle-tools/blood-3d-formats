// Encoders for textures of which only red is used: BC4 and EAC R11, 8 bytes per block of 4 x 4 pixels. Written from the format specs.
// Both expect the pixels in px, and tb, whose length keeps the compiler from unrolling the loops, which would take it several times as long.
const START="var<private> px:array<f32,16>;var<private> N16:u32;\n";

// px: 0 to 255. Two ends of 8 bits and 6 steps between them, or 4 steps and the values 0 and 255
const BC4=START+`struct Ends{a:f32,b:f32,e:f32};
fn near(x:f32,a:f32,b:f32,L:f32)->f32{let d=b-a;return clamp(round((x-a)*L/max(d,1e-3)),0.,L);}
fn miss(a:f32,b:f32,L:f32)->f32{var e=0.;for(var k=0u;k<N16;k++){let d=px[k]-(a+(b-a)*near(px[k],a,b,L)/L);var x=d*d;if(L<6.){x=min(x,min(px[k]*px[k],(255.-px[k])*(255.-px[k])));}e+=x;}return e;}
fn best(lo:f32,hi:f32,L:f32)->Ends{var r=Ends(round(lo),round(hi),0.);r.e=miss(r.a,r.b,L);
 // least squares for the ends, then the numbers around them
 for(var i=0u;i<2u&&i<N16;i++){var p=vec3f(0.);var x=0.;var y=0.;for(var k=0u;k<N16;k++){if(L<6.&&min(px[k],255.-px[k])<abs(px[k]-(r.a+(r.b-r.a)*near(px[k],r.a,r.b,L)/L))){continue;}let t=near(px[k],r.a,r.b,L)/L;let s=1.-t;p+=vec3f(s*s,s*t,t*t);x+=s*px[k];y+=t*px[k];}
  let d=p.x*p.z-p.y*p.y;if(d<.01){break;}let a=clamp(round((p.z*x-p.y*y)/d),0.,255.);let b=clamp(round((p.x*y-p.y*x)/d),0.,255.);let e=miss(a,b,L);if(e<r.e&&a<=b){r=Ends(a,b,e);}else{break;}}
 let c=r;for(var i=0u;i<9u&&i<N16&&r.e>0.;i++){let a=clamp(c.a+f32(i%3u)-1.,0.,255.);let b=clamp(c.b+f32(i/3u)-1.,0.,255.);if(a<=b){let e=miss(a,b,L);if(e<r.e){r=Ends(a,b,e);}}}return r;}
fn red()->vec2u{var lo=255.;var hi=0.;var l2=255.;var h2=0.;for(var k=0u;k<N16;k++){let x=px[k];lo=min(lo,x);hi=max(hi,x);if(x>1.5&&x<253.5){l2=min(l2,x);h2=max(h2,x);}}
 var r=best(lo,hi,7.);var L=7.;if((lo<1.5||hi>253.5)&&r.e>1.){if(l2>h2){l2=0.;h2=255.;}let q=best(l2,h2,5.);if(q.e<r.e){r=q;L=5.;}}if(r.a==r.b){L=5.;}
 // the larger end first means 6 steps. Index 0 and 1 are the ends, the steps follow
 let flip=L>6.;let a=u32(select(r.a,r.b,flip));let b=u32(select(r.b,r.a,flip));var o=vec2u(a|(b<<8u),0u);
 for(var k=0u;k<N16;k++){let x=px[k];var i=u32(near(x,r.a,r.b,L));if(flip){i=7u-i;}let n=u32(L);var c=select(select(i+1u,1u,i==n),0u,i==0u);if(!flip){let d=abs(x-(r.a+(r.b-r.a)*f32(i)/L));if(x<d&&x<=255.-x){c=6u;}else if(255.-x<d){c=7u;}}
  let s=16u+3u*k;if(s<32u){o.x|=c<<s;if(s>29u){o.y|=c>>(32u-s);}}else{o.y|=c<<(s-32u);}}return o;}`;

// px: 0 to 2047. A base in steps of 8, one of 16 sets of 4 distances to either side, and a factor for them
const SETS=[[3,6,9,15],[3,7,10,13],[2,5,8,13],[2,4,6,13],[3,6,8,12],[3,7,9,11],[4,7,8,11],[3,5,8,11],[2,6,8,10],[2,5,8,10],[2,4,8,10],[2,5,7,10],[3,4,7,10],[1,2,3,10],[4,6,8,9],[3,5,7,9]].map(s=>s.reduce((a,x,i)=>a|x<<i*8,0)+"u");
const EAC=START+`const SETS=array<u32,16>(${SETS});
struct Pick{base:f32,f:f32,row:u32,e:f32};
fn steps(p:Pick)->vec4f{let s=SETS[p.row];return vec4f((vec4u(s)>>vec4u(0u,8u,16u,24u))&vec4u(255u));}
fn miss(base:f32,f:f32,m:vec4f)->f32{let u=select(f*8.,1.,f==0.);let c=base*8.+4.;var e=0.;for(var k=0u;k<N16;k++){let d=px[k]-c;let x=min(abs(vec4f(d)+m*u),abs(vec4f(d)-(m-1.)*u));let y=min(min(x.x,x.y),min(x.z,x.w));e+=y*y;}return e;}
fn red()->vec2u{var lo=2047.;var hi=0.;for(var k=0u;k<N16;k++){lo=min(lo,px[k]);hi=max(hi,px[k]);}var r=Pick(0.,0.,0u,1e30);
 for(var s=0u;s<N16;s++){let m=steps(Pick(0.,0.,s,0.));let f0=floor((hi-lo)/(8.*(2.*m.w-1.)));for(var i=0u;i<2u&&i<N16;i++){let f=min(f0+f32(i),15.);let u=select(f*8.,1.,f==0.);let b=clamp(round(((lo+hi)*.5+.5*u-4.)/8.),0.,255.);let e=miss(b,f,m);if(e<r.e){r=Pick(b,f,s,e);}}}
 let m=steps(r);let c=r.base;for(var i=0u;i<4u&&i<N16&&r.e>0.;i++){let b=clamp(c+array<f32,4>(-2.,-1.,1.,2.)[i],0.,255.);let e=miss(b,r.f,m);if(e<r.e){r.e=e;r.base=b;}}
 let u=select(r.f*8.,1.,r.f==0.);let base=r.base*8.+4.;var o=vec2u((u32(r.base)<<24u)|(u32(r.f)<<20u)|(r.row<<16u),0u);
 // column after column, the first pixel in the highest bits
 for(var k=0u;k<N16;k++){let d=px[(k&3u)*4u+(k>>2u)]-base;var c=0u;var e=1e30;for(var i=0u;i<4u;i++){let x=abs(d+m[i]*u);let y=abs(d-(m[i]-1.)*u);if(x<e){e=x;c=i;}if(y<e){e=y;c=i+4u;}}
  let s=45u-3u*k;if(s>=32u){o.x|=c<<(s-32u);}else{o.y|=c<<s;if(s>29u){o.x|=c>>(32u-s);}}}
 return vec2u(dot((vec4u(o.x)>>vec4u(24u,16u,8u,0u))&vec4u(255u),vec4u(1u,256u,65536u,16777216u)),dot((vec4u(o.y)>>vec4u(24u,16u,8u,0u))&vec4u(255u),vec4u(1u,256u,65536u,16777216u)));}`;

/** format: "bc4-r-unorm" or "eac-r11unorm". red(): one block; scale: what px holds for white */
export const redEncoder=format=>format==="bc4-r-unorm"?{code:BC4,scale:255}:{code:EAC,scale:2047};
