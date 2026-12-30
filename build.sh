#!/usr/bin/env bash
# Builds the packages as WebAssembly: ./build.sh [folder [name]...]. The folder is wasm/ if you don't name one, and the names are those of the files, by default all of them:
# gltf, images, ktx2, draco, meshopt, splats, image-light and effects. Needs Blood 0.0.19 and wasm-ld.
set -euo pipefail
cd "$(dirname "$0")" && here=$PWD; cd "$OLDPWD"
mkdir -p "${1:-$here/wasm}" && out="$(cd "${1:-$here/wasm}" && pwd)"; [ $# = 0 ] || shift
[ $# -gt 0 ] || set -- gltf images ktx2 draco meshopt splats image-light effects
blood="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
# a cache of their own: with one that has been in use for a while, the same source can give other bytes
db="$(mktemp -d)"; trap 'rm -rf "$db"' EXIT
one() { # name, folder to build in (which changes the size a little), package, optimization
  cd "$here/$2"; "$blood" build "$3" --db "$db/$1" --target wasm32-unknown-unknown --emit cdylib --release --opt "$4" -o "$out/$1.wasm" || { echo "$1 failed" >&2; return 1; }
}
jobs=()
for n in "$@"; do
  case $n in
    gltf) one gltf gltf/cabi blood_gltf.cabi 3 ;;
    images) one images . blood_images.cabi 2 ;;
    ktx2) one ktx2 ktx2 blood_ktx2.cabi 2 ;;
    draco|meshopt|splats) one $n $n blood_$n.cabi 3 ;;
    image-light) one image-light image-light blood_image_light.cabi 3 ;;
    effects) one effects effects blood_effects.cabi z ;;
    *) echo "there is no $n" >&2; exit 2 ;;
  esac & jobs+=($!)
done
bad=0; for j in "${jobs[@]}"; do wait "$j" || bad=1; done; exit $bad
