// WebP bytes -> planar YUV 4:2:0 (lossy without alpha) or RGBA, through libwebp.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <emscripten.h>
#include "webp/decode.h"
typedef uint8_t u8;typedef uint32_t u32;
u32 info[16];
EMSCRIPTEN_KEEPALIVE u32*get_info(void){return info;}
EMSCRIPTEN_KEEPALIVE void*mem(u32 n){return malloc(n);}
EMSCRIPTEN_KEEPALIVE void unmem(void*p){free(p);}
EMSCRIPTEN_KEEPALIVE u8*webp(const u8*d,u32 n){WebPDecoderConfig c;if(!WebPInitDecoderConfig(&c)||WebPGetFeatures(d,n,&c.input)!=VP8_STATUS_OK||c.input.has_animation)return 0;int w=c.input.width,h=c.input.height;info[0]=w;info[1]=h;
 int yuv=c.input.format==1&&!c.input.has_alpha;info[2]=yuv?0:4;size_t ys=(w+15)&~15,cs=ys/2,ch=(h+1)/2,sz=yuv?ys*h+2*cs*ch:(size_t)w*4*h;u8*o=malloc(sz+16);if(!o)return 0;c.output.is_external_memory=1;
 if(yuv){c.output.colorspace=MODE_YUV;c.output.u.YUVA.y=o;c.output.u.YUVA.y_stride=ys;c.output.u.YUVA.y_size=ys*h;c.output.u.YUVA.u=o+ys*h;c.output.u.YUVA.v=o+ys*h+cs*ch;c.output.u.YUVA.u_stride=c.output.u.YUVA.v_stride=cs;c.output.u.YUVA.u_size=c.output.u.YUVA.v_size=cs*ch;}
 else{c.output.colorspace=MODE_RGBA;c.output.u.RGBA.rgba=o;c.output.u.RGBA.stride=w*4;c.output.u.RGBA.size=sz;}
 if(WebPDecode(d,n,&c)!=VP8_STATUS_OK){free(o);return 0;}info[3]=yuv?ys:w*4;info[4]=c.input.format;return o;}
