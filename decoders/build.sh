#!/usr/bin/env bash
# Build textures/inflate.wasm and textures/ktx2.wasm. Needs Blood 0.0.19 and wasm-ld.
set -euo pipefail
cd "$(dirname "$0")"
blood="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
out="$(cd ../textures && pwd)"
cd ktx2; "$blood" build brb_ktx2 --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o "$out/ktx2.wasm"; cd ..
"$blood" build brb_decoders.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o "$out/inflate.wasm"
