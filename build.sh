#!/usr/bin/env bash
# Builds the packages as WebAssembly: ./build.sh [folder [name]...]. The folder is wasm/ if you don't name one, and the names are those of the folders here, by default all that
# have a cabi/. Needs Blood 0.0.19 and wasm-ld.
set -euo pipefail
cd "$(dirname "$0")" && here=$PWD; cd "$OLDPWD"
mkdir -p "${1:-$here/wasm}" && out="$(cd "${1:-$here/wasm}" && pwd)"; [ $# = 0 ] || shift
[ $# -gt 0 ] || set -- gltf-load gain-map gain-map_write jpeg png webp hdr exr avif avif_write deflate ktx2 etc2 draco meshopt icc KHR_gaussian_splatting EXT_lights_image_based
blood="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
# a cache of their own: with one that has been in use for a while, the same source can give other bytes
db="$(mktemp -d)"; trap 'rm -rf "$db"' EXIT
one() { # name, folder to build in (which changes the size a little), package, optimization
  cd "$here/$2"; "$blood" build "$3" --db "$db/$1" --target wasm32-unknown-unknown --emit cdylib --release --opt "$4" -o "$out/$1.wasm" || { echo "$1 failed" >&2; return 1; }
}
jobs=()
for n in "$@"; do
  case $n in
    gltf-load) one $n $n gltf_load.cabi 3 ;;
    jpeg|png|webp|hdr|exr|avif|deflate|ktx2|etc2|draco|icc) one $n $n blood_$n.cabi 2 ;;
    gain-map) one $n $n blood_gain_map.cabi 2 ;;
    gain-map_write) one $n gain-map blood_gain_map.cabi_write 2 ;;
    avif_write) one $n avif blood_avif.cabi_write 2 ;;
    meshopt) one $n $n blood_$n.cabi 3 ;;
    KHR_gaussian_splatting) one $n extensions/$n blood_splats.cabi 3 ;;
    EXT_lights_image_based) one $n extensions/$n blood_image_light.cabi 3 ;;
    *) echo "there is no $n" >&2; exit 2 ;;
  esac & jobs+=($!)
done
bad=0; for j in "${jobs[@]}"; do wait "$j" || bad=1; done; exit $bad
