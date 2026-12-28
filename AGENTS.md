blood-gltf is a set of JavaScript modules and six Blood packages (`package.blood` + `.blood` files). The `cabi` package in each of them is compiled to a `.wasm` file.

- Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
- Run `blood check` and `blood test` after edits to `.blood` files, then `./build.sh`, and commit the `.wasm` files that changed.
- Run `npm test` after edits to `.js` files. It needs Chrome and a GPU.
- `plan.blood` and `animation.blood` define the layout of the plan. `gltf.js`, `plan.js`, `animate.js`, `shader.js` and `docs/plan.md` rely on it. Change them together, and count up `VERSION`.
- `textures/`, `decoders/` and `materialx/` come from the texture loader brb, and the rest of this repository from its folder `blood-gltf/`. `tools/standalone.mjs` there writes all of it, so changes made only here get lost.
