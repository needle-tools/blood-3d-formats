#!/usr/bin/env bash
# Builds gltf.wasm, meshopt.wasm, draco.wasm, image-light.wasm, effects.wasm and splats.wasm. Needs Blood 0.0.19 and wasm-ld.
set -euo pipefail
cd "$(dirname "$0")"
blood="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
# from cabi/, because Blood makes it 9 KB larger from here
cd cabi
"$blood" build blood_gltf.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o ../gltf.wasm
cd ../meshopt
"$blood" build blood_meshopt.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o ../meshopt.wasm
cd ../draco
"$blood" build blood_draco.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o ../draco.wasm
cd ../image-light
"$blood" build blood_image_light.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o ../image-light.wasm
cd ../splats
"$blood" build blood_splats.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o ../splats.wasm
cd ../effects
"$blood" build blood_effects.cabi --target wasm32-unknown-unknown --emit cdylib --release --opt z -o ../effects.wasm
cd ..
# in a repository of its own, the decoders of the textures are here as well
if [ -x decoders/build.sh ]; then decoders/build.sh; fi
