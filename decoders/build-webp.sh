#!/usr/bin/env bash
# build-webp.sh <libwebp checkout>: builds textures/webp.wasm with Emscripten.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; cd "$1"
dsp=$(ls src/dsp/*.c | grep -E 'dec|yuv|upsampling|lossless|filters|alpha|cpu|rescaler' | grep -vE 'enc|mips|msa|neon|avx2')
emcc -O3 -msimd128 -msse4.1 -flto -DNDEBUG -I. -Isrc "$here/webp.c" src/dec/*.c $dsp src/utils/*.c --no-entry -sSTANDALONE_WASM -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=2GB -sFILESYSTEM=0 -o "$here/../textures/webp.wasm"
cp COPYING "$here/../textures/webp.LICENSE"
