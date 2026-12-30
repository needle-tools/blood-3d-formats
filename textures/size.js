import {parseHdr} from "./hdr-file.js";
import {parseKtx2} from "./ktx2.js";
// width and height from the file's header
export function imageSize(b,mime){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);if(b[0]===0x23||b[0]===0x76){const {W,H}=parseHdr(b);return[W,H]}if(mime==="image/ktx2"){const {W,H}=parseKtx2(b);return[W,H]}if(mime==="image/png")return[v.getUint32(16),v.getUint32(20)];
 if(mime==="image/webp"){const c=b[15];if(c===0x58)return[1+(v.getUint32(24,true)&0xffffff),1+(v.getUint32(26,true)>>>8)];if(c===0x4c){const n=v.getUint32(21,true);return[1+(n&16383),1+(n>>>14&16383)]}return[v.getUint16(26,true)&16383,v.getUint16(28,true)&16383]}
 for(let p=2;p+9<b.length;){if(b[p]!==0xff)break;const m=b[p+1];if(m===0xff){p++;continue}if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return[v.getUint16(p+7),v.getUint16(p+5)];p+=2+v.getUint16(p+2)}throw Error("no image size")}
/** What decides about the shaders for a file, besides its format: the kind of pixels, and for JPEG the kind of coding and how much smaller the colours are */
export function layoutOf(b,mime){if(mime==="image/png")return[b[25],(b[19]|b[23])&3?1:0];if(mime==="image/webp")return b[15];
 for(let p=2;p+18<b.length&&b[p]===0xff;){const m=b[p+1];if(m===0xff){p++;continue}if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return[m,b[p+9],b[p+11]];p+=2+(b[p+2]<<8|b[p+3])}return 0}
/** glTF says that Exif data doesn't count, but browsers turn images by it, and nothing tells them not to. So they get a copy in which nobody finds it. Files without it come back as they are */
export function unturned(b,mime){const v=new DataView(b.buffer,b.byteOffset,b.byteLength),n=b.length,hide=at=>{const c=b.slice();c[at]^=1;return c};
 if(mime==="image/jpeg")for(let p=2;p+10<n&&b[p]===0xff&&b[p+1]!==0xda;){if(b[p+1]===0xff){p++;continue}if(b[p+1]===0xe1&&v.getUint32(p+4)===0x45786966)return hide(p+4);p+=2+v.getUint16(p+2)}
 // eXIf, and a chunk with a letter less isn't known to anybody
 else if(mime==="image/png")for(let p=8;p+12<=n;p+=12+v.getUint32(p)){if(v.getUint32(p+4)===0x65584966)return hide(p+7)}
 else if(mime==="image/webp")for(let p=12;p+8<=n;){if(v.getUint32(p)===0x45584946)return hide(p+3);const l=v.getUint32(p+4,true);p+=8+l+(l&1)}
 return b}
/** true if the first bytes of a file say all that the functions here can find out. PNG files can also have an eXIf chunk near their end */
export function complete(b,mime){const v=new DataView(b.buffer,b.byteOffset,b.byteLength),n=b.length;
 if(mime==="image/jpeg")for(let p=2;p+10<n&&b[p]===0xff;){if(b[p+1]===0xff){p++;continue}if(b[p+1]===0xda)return true;p+=2+v.getUint16(p+2)}
 else if(mime==="image/png")for(let p=8;p+12<=n;p+=12+v.getUint32(p)){if(v.getUint32(p+4)===0x49444154)return true}
 // bit 3: the file has Exif data
 else if(mime==="image/webp")return n>30&&!(b[15]===0x58&&b[20]&8);
 return false}
