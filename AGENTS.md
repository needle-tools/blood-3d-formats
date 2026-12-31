blood-3d-formats is a workspace of Blood packages, one folder for each format. Packages for glTF extensions are in `extensions/`, in a folder with exactly the name of the extension. Draco and meshopt are formats of their own. `mesh-effects/` holds what the `NEEDLE_` packages share. This repository never refers to the ones that use it. `cabi/` in a folder is a package with its exports for C and WebAssembly.

- Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
- Run `blood check` and `blood test --release` after edits, and `./build.sh` to see that WebAssembly still builds. `wasm/` isn't committed.
- Packages refer to each other by name only (`Dep { name: "blood_deflate" }`). With a path, they can't be added from a Git address.
- Library packages have `caps: []`. Those that need `std.tasks.Tasks` have no `caps` line, so that whoever installs them can grant `.Scheduler`. After changes to a `package.blood`, install the package from GitHub into an empty project: tests here can't see what is missing there. Programs that read files go into a package of their own, like `materialx/try/` and `gltf-compress/try/`.
- `gltf-load/gpu_scene.blood` and `gltf-load/animation.blood` define the layout of the GPU scene. Renderers and `docs/gpu-scene.md` rely on it. Change them together, and count up `VERSION`.
- `gltf/types.blood` is made by `node gltf/tools/types.mjs <checkout of KhronosGroup/glTF>`. `gltf-validate/table.blood` is made in the same way by `gltf-validate/tools/table.mjs`: run both. `gltf/tools/schemas.mjs` has what the schemas don't say, like which list an index counts. Don't copy descriptions from the schemas: they aren't free.
- `materialx/library.blood` is made by `node materialx/tools/library.mjs`, and `materialx/cases.blood` by `node materialx/tools/cases.mjs`.
- Name functions after what they do or return: `decode_f32`, `accessor_u32`, `encode_triangles`. Follow `blood guide naming`: errors are `Error`, choices are `Options`. Only make public what other packages need, with a comment that says what goes in and what comes out.
- Exported C functions start with the name of their format, like `ktx2_transcode`. They're also listed in `ffi.symbols` of the package.
- Files are untrusted. A damaged one gives an error, never a trap or an endless loop.
- Commit titles follow the same rules as the changelog: exact terms, what changed for users, imperative ("Add AVIF encoder").
