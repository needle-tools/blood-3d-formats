#!/usr/bin/env bash
# Build textures/inflate.wasm and textures/ktx2.wasm, or into another folder: build.sh [folder]. Needs Blood 0.0.19 and wasm-ld.
set -euo pipefail
out="$(cd "${1:-$(dirname "$0")/../textures}" && pwd)"
cd "$(dirname "$0")"
blood="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
# a cache of their own: with one that has been in use for a while, the same source can give other bytes
db="$(mktemp -d)"; trap 'rm -rf "$db"' EXIT
cd ktx2; "$blood" build brb_ktx2 --db "$db/ktx2" --target wasm32-unknown-unknown --emit cdylib --release --opt 2 -o "$out/ktx2.wasm"; cd ..
"$blood" build brb_decoders.cabi --db "$db/inflate" --target wasm32-unknown-unknown --emit cdylib --release --opt 2 -o "$out/inflate.wasm"
