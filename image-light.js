// The light that comes with a glTF file (EXT_lights_image_based) as a lighting texture. image-light.wasm (Blood) does the work, see image-light/image_light.blood. Both are only loaded
// when somebody wants such a light.
import {unturned} from "./textures/size.js";
let module;const compiled=folder=>module??=fetch(folder?new URL("image-light.wasm",folder):new URL("./image-light.wasm",import.meta.url)).then(async r=>{if(!r.ok)throw Error("image-light.wasm: HTTP "+r.status);return WebAssembly.compile(await r.arrayBuffer())});
const start=async folder=>{const m=await compiled(folder).catch(x=>{module=undefined;if(folder)return compiled(folder);throw x}),e=new WebAssembly.Instance(m,{}).exports;e.__wasm_call_ctors?.();return e};

/** The pixels of a PNG with 8 bits for each of 3 or 4 channels, four bytes each. A canvas would multiply the colours with alpha, and these files keep something else in there. null: another file */
export async function png(b){
 const d=new DataView(b.buffer,b.byteOffset,b.length);if(b.length<33||d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a)return null;
 const w=d.getUint32(16),h=d.getUint32(20),n={2:3,6:4}[b[25]];if(b[24]!==8||!n||b[28]||!w||!h||w*h>2**26)return null;
 const parts=[];for(let at=8;at+12<=b.length;){const long=d.getUint32(at),kind=d.getUint32(at+4);if(at+12+long>b.length)throw Error("the PNG ends too early");if(kind===0x49444154)parts.push(b.subarray(at+8,at+8+long));at+=12+long}
 const s=new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()),row=w*n;if(s.length<(row+1)*h)throw Error("the PNG ends too early");
 const out=new Uint8Array(w*h*4).fill(255);let up=new Uint8Array(row);
 for(let y=0;y<h;y++){const how=s[y*(row+1)],r=s.subarray(y*(row+1)+1,(y+1)*(row+1));
  if(how>4)throw Error("the PNG is damaged");
  for(let i=0;i<row;i++){const a=i<n?0:r[i-n],c=up[i];if(how===1)r[i]+=a;else if(how===2)r[i]+=c;else if(how===3)r[i]+=a+c>>1;else if(how===4){const q=i<n?0:up[i-n],A=Math.abs(c-q),B=Math.abs(a-q),C=Math.abs(a+c-2*q);r[i]+=A<=B&&A<=C?a:B<=C?c:q}}
  for(let x=0,i=0,o=y*w*4;x<w;x++,o+=4)for(let k=0;k<n;k++)out[o+k]=r[i++];up=r}
 return{width:w,height:h,data:out}}
async function pixels(b){const p=await png(b);if(p)return p;
 const i=await createImageBitmap(new Blob([unturned(b,b[0]===0xff?"image/jpeg":b[0]===0x89?"image/png":"image/webp")]),{premultiplyAlpha:"none",colorSpaceConversion:"none"}),c=globalThis.OffscreenCanvas?new OffscreenCanvas(i.width,i.height):Object.assign(document.createElement("canvas"),{width:i.width,height:i.height}),x=c.getContext("2d",{willReadFrequently:true});
 x.drawImage(i,0,0);i.close();return x.getImageData(0,0,c.width,c.height)}

/** about: the 34 words of the plan, see image_light() in plan.blood. face: number => promise of the bytes of an image. Resolves with what setLighting() takes */
export async function imageLight(dev,about,face,folder){
 const [size,levels]=about,sides=Array.from({length:levels},(_,l)=>Math.max(1,size>>l)),[e,...faces]=await Promise.all([start(folder),...Array.from({length:levels*6},async(_,i)=>{const s=sides[i/6|0],x=await pixels(await face(i));if(x.width!==s||x.height!==s)throw Error(`image ${i} of the light has ${x.width} x ${x.height} pixels, not ${s} x ${s}`);return x.data})]);
 // everything in one piece: the numbers, the images, and room for the largest level
 const room=faces.reduce((n,x)=>n+x.length,0),wide=Math.max(16,size)*1.25,of=e.blood_alloc(136,16)>>>0,from=e.blood_alloc(room,16)>>>0,to=e.blood_alloc(wide*wide*48,16)>>>0;if(!of||!from||!to)throw Error("out of memory");
 new Uint32Array(e.memory.buffer,of,34).set(about);{let p=from;const m=new Uint8Array(e.memory.buffer);for(const x of faces){m.set(x,p);p+=x.length}}
 const out=[];for(let l=0;;l++){const w=e.image_light_level(of,34,from,room,l,to,wide*wide*12);if(!w)break;out.push([w,new Uint8Array(e.memory.buffer.slice(to,to+w*w*48))]);await new Promise(r=>setTimeout(r))}
 const w=out[0][0],texture=dev.createTexture({size:[w,w*6],format:"rgba16float",mipLevelCount:out.length,usage:4|2});
 out.forEach(([w,d],l)=>dev.queue.writeTexture({texture,mipLevel:l},d,{bytesPerRow:w*8},[w,w*6]));
 return{texture,levels:out.length,size:w}}
