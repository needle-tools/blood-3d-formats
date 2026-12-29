// KTX2 files with HDR pictures or cube maps as textures of three.js. Needs only "three" and ktx2.js: no WebGPU, and three.js from r163 on
import {CompressedCubeTexture,CompressedTexture,CubeReflectionMapping,CubeTexture,DataTexture,EquirectangularReflectionMapping,HalfFloatType,LinearFilter,LinearMipmapLinearFilter,LinearSRGBColorSpace,REVISION,RGBAFormat,RGBA_ASTC_4x4_Format,RGBA_BPTC_Format,RGBA_ETC2_EAC_Format,RGB_BPTC_SIGNED_Format,RGB_BPTC_UNSIGNED_Format,RGB_ETC2_Format,RGBFormat,SRGBColorSpace,UnsignedByteType,UnsignedInt5999Type} from "three";
import {parseKtx2,ktx2Target,readKtx2,environmentLayout,readEnvironment} from "./ktx2.js";
// what this three.js uses for prefiltered environments
const LAYOUT=parseInt(REVISION)>=187?"cube":"atlas";
// gone from three.js together with the older layout
const CubeUVReflectionMapping=306;
/** {bc7, astc, etc2, bc6h, astcHdr}: what the renderer can use, and any: whether textures may have sides that aren't multiples of 4 */
export function formatsOf(renderer){const gl=renderer.isWebGPURenderer?renderer.backend.gl:renderer.getContext();
 if(!gl){const has=x=>!!renderer.hasFeature("texture-compression-"+x);return{bc7:has("bc"),bc6h:has("bc"),astc:has("astc"),etc2:has("etc2"),astcHdr:false,any:false}}
 const bptc=!!gl.getExtension("EXT_texture_compression_bptc"),astc=gl.getExtension("WEBGL_compressed_texture_astc");return{bc7:bptc,bc6h:bptc,astc:!!astc,astcHdr:!!astc?.getSupportedProfiles().includes("hdr"),etc2:!!gl.getExtension("WEBGL_compressed_texture_etc"),any:true}}
/** pool: workers of brb. The texture of a file: a cube map if it is one, with isPMREMTexture if it is already blurred for every roughness. Such an environment comes in the layout that this version
 *  of three.js uses, whichever the file has. The older one is a single picture: levels below it are of no use. Without a compressed format for the device its pixels are RGB9E5. own: the bytes may be given away */
export async function hdrTexture(renderer,pool,bytes,{own=false}={}){const k=parseKtx2(bytes),from=environmentLayout(k);if(renderer.isWebGPURenderer&&!(renderer.hasInitialized?.()??renderer._initialized))await renderer.init();
 const has=formatsOf(renderer),to=ktx2Target(k,has,has.any),{levels,alpha,signed}=from&&from!==LAYOUT?await readEnvironment(pool,bytes,k,{layout:LAYOUT,to,own}):await readKtx2(pool,bytes,k,{to,srgb:k.srgb,mips:from!=="atlas",own}),n=levels.length,{width,height}=levels[0],cube=from?LAYOUT==="cube":k.faces===6;
 const format={bc6h:signed?RGB_BPTC_SIGNED_Format:RGB_BPTC_UNSIGNED_Format,astcHdr:RGBA_ASTC_4x4_Format,bc7:RGBA_BPTC_Format,astc:RGBA_ASTC_4x4_Format,etc2:alpha?RGBA_ETC2_EAC_Format:RGB_ETC2_Format}[to]??(k.hdr?RGBFormat:RGBAFormat),type=k.hdr?to?HalfFloatType:UnsignedInt5999Type:UnsignedByteType;
 // one face of a level. Pixels without what fills up the last blocks
 const part=({data,width,height,row},f)=>{const all=data.length/(cube?6:1),d=data.subarray(f*all,(f+1)*all);if(to)return{data:d,width,height};const w=width*4,o=new Uint8Array(w*height);for(let y=0;y<height;y++)o.set(d.subarray(y*row,y*row+w),y*w);return{data:k.hdr?new Uint32Array(o.buffer):o,width,height}};
 const faces=Array.from({length:cube?6:1},(_,f)=>levels.map(l=>part(l,f)));let t;
 if(to)t=cube?new CompressedCubeTexture(faces.map(mipmaps=>({width,height,mipmaps})),format,type):new CompressedTexture(faces[0],width,height,format,type);
 else{const make=({data,width,height})=>{const d=new DataTexture(data,width,height,format,type);d.needsUpdate=true;return d};
  if(cube){const all=levels.map((_,l)=>faces.map(f=>make(f[l])));t=new CubeTexture(all[0],CubeReflectionMapping,undefined,undefined,undefined,undefined,format,type);
    // three.js takes the number of roughness levels from mipmaps.length and the size from mipmaps[0].width, as its own environments have them, but uploads mipmaps[0] as level 1. So
    // there is one level more, which nobody reads
    if(from){const s=width>>n;all.push(faces.map(f=>make({data:Uint32Array.from({length:s*s},(_,i)=>f[n-1].data[(i/s|0)*4*s+i%s*2]),width:s,height:s})))}
    t.mipmaps=all.slice(1).map(x=>new CubeTexture(x));if(from)Object.defineProperty(t.mipmaps[0],"width",{value:width})}else{t=make(faces[0][0]);if(n>1)t.mipmaps=faces[0]}t.generateMipmaps=!k.hdr&&n===1}
 t.colorSpace=k.srgb&&!k.hdr?SRGBColorSpace:LinearSRGBColorSpace;t.magFilter=LinearFilter;t.minFilter=n>1||t.generateMipmaps?LinearMipmapLinearFilter:LinearFilter;t.flipY=false;
 if(from){t.name="PMREM";t.isPMREMTexture=true;t.mapping=cube?CubeReflectionMapping:CubeUVReflectionMapping}else if(!cube&&k.hdr&&width===2*height)t.mapping=EquirectangularReflectionMapping;
 t.needsUpdate=true;return t}
