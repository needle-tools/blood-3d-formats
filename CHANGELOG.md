# Changelog

## 0.3.1 – 2027-01-01 – Blood 0.0.30, and limits for damaged Draco files

### Added

- `blood_draco` decodes files with metadata. `metadata()` reads the names and values of the file and its attributes, and `with_metadata()` writes them.
- `blood_draco.decode()` takes `most_bytes`, a limit for the memory that a file may use. Without it the limit depends on the size of the file.

### Changed

- The packages need Blood 0.0.30. `avif.wasm`, `avif_write.wasm` and `gltf-load.wasm` are smaller with it.

### Fixed

- Damaged Draco files no longer stop the program while normals are decoded.
- Draco files in which vertices merge again and again decode in a time that matches their size.
- `blood_draco` refuses files whose last triangles are on holes with more than three edges. They could take a lot of memory.
- Draco files with many attributes take memory for the symbols they have, not for the most they could have.
- zlib data with many short blocks decodes much faster, which also matters for PNG and EXR files.

## 0.3.0 – 2027-01-01 – ICC profiles and gain maps

### Added

- `blood_icc` finds the ICC profile in PNG, JPEG, WebP, AVIF and HEIF files, and converts RGB, gray and CMYK pixels to sRGB bytes or to linear half floats that keep colors outside of sRGB. It reads profiles of versions 2 and 4, with curves or lookup tables.
- `blood_gain_map` reads gain maps of JPEG files with ISO 21496-1, Ultra HDR or Apple's older metadata, makes the HDR image for the headroom of a display, and makes and writes gain maps.
- `blood_avif.File.gain_map()` and `add_gain_map()` read and write gain maps in AVIF files.
- `blood_avif.File.decode_rgba16()` for images with more than 8 bits.
- `icc.wasm`, `gain-map.wasm` and `gain-map_write.wasm`.

### Fixed

- `blood_avif` converts images with BT.2020 constant luminance and with ICtCp to RGB instead of refusing them.
- Monochrome AVIF images that are written with `full_chroma` have the correct chroma format in their `av1C` box.

## 0.2.0 – 2027-01-01 – Smaller Draco files, much faster glTF

### Added

- `blood_draco.parallel`, `blood_meshopt.parallel`, `blood_png.parallel`, `blood_jpeg.parallel`, `blood_webp.parallel`, `blood_deflate.parallel` and `gltf_validate.parallel` use several CPU cores for one file. The packages without `.parallel` still install without a grant.
- `blood_ktx2.transcode_parallel()` and `convert_environment_parallel()`.
- `gltf.parse_json()` reads JSON without building a tree. Look things up in it with `gltf.JsonValue`.

### Changed

- Validating and editing glTF files and reading accessors is many times faster. Opening and saving files and building GPU scenes is faster, too.
- **Breaking:** the functions of a `gltf_load.Extension`, `json_f32()` and `json_f32_at()` take a `gltf.JsonValue` instead of a `std.json.Value`. Use `get()`, `at()` and `as_str()` in place of `get_view()`, `at_view()` and `as_str_view()`.
- PNG files decode faster, most of all in WebAssembly and with a palette.
- AVIF files decode and encode faster, and the encoder writes the same files.
- Draco files are smaller: normals, texture coordinates and other attributes get seams instead of split vertices. The order and number of vertices can differ from before.
- The meshopt encoder uses SIMD for vertices and filters, and writes the same files several times faster.
- meshopt index sequences decode several times faster, and vertices and filters a little faster.
- Large Draco meshes with seams decode faster.
- `gltf_compress` uses several cores for a single large mesh, and when decompressing.
- `blood_ktx2.write()` compresses all mipmap levels at the same time, and ETC1S textures transcode to BC7 faster on one core, too.
- `blood_avif` decodes the images of a grid, and colors and alpha, at the same time.
- `blood_draco` refuses files that end before their attributes. `blood_meshopt.encode_vertices()` returns an empty result for strides that meshopt doesn't allow.

### Fixed

- `blood_ktx2` keeps the pixels of RGBA16F and RGB9E5 environments that aren't converted to another format.
- `blood_ktx2` can be added from GitHub and passes `blood check`. Packages that use it by path now set `caps: [.Scheduler]` on their `Dep`.

## 0.1.0 – 2026-12-31 – Edit, validate and compress whole glTF files

### Added

- `gltf` opens any glTF file as typed data and writes it again. It covers all of glTF 2.0 with KHR, EXT, vendor and Needle extensions, and keeps unknown extensions and `extras` unchanged.
- `prune()`, `dedup()`, `remove()` and `resample()` make files smaller or take things out. Indices stay correct everywhere, also in extensions and animation pointers.
- `gltf_validate` finds errors in glTF files, with the codes, severities and JSON pointers of the Khronos validator. It also checks extensions that the original skips.
- `gltf_compress.compress()` compresses geometry with Draco or meshopt, and replaces images. Meshopt also compresses animations and skins.
- `gltf_compress.decompress()` decodes Draco and meshopt data, so that any glTF program can read the file.
- `blood_avif` reads and writes AVIF: up to 12 bits, HDR with PQ and HLG, alpha and lossless. A GPU can take the YUV planes directly, without RGBA in memory.
- `EXT_texture_avif` in `gltf`, `gltf_load` and `gltf_compress`.
- Encoders for Draco, meshopt and Zstandard.
- `blood_etc2` encodes and decodes ETC2 and EAC textures, from fast to best quality.
- `blood_ktx2.write()` writes KTX2 files with mipmaps, cube maps and Zstandard.
- `blood_exr` and `blood_hdr` read whole files as floats or half floats on all CPU cores, and write them.
- OpenEXR files with tiles, and with PXR24, B44 and DWA compression.

### Changed

- The `NEEDLE_` packages take a `Gltf`. Damaged effects stay in the file as they are, with a note.

## 2026-12-29 – HDR textures and cube maps in KTX2

### Added

- KTX2 files with HDR textures (UASTC HDR 4x4, ASTC HDR 4x4, BC6H and half floats) and cube maps. They stay compressed all the way to the GPU.
- `blood_ktx2.convert_environment()` converts prefiltered environments between the layouts of older and newer three.js versions. Most blocks are moved without decoding them.
- Lossless WebP, and WebP with alpha.

## 2026-12-28 – Extensions of your own

### Added

- `gltf_load.build_gpu_scene()` takes glTF extensions from your program. An `Extension` lists the numbers and textures of a material, and can have functions for nodes, primitives and animations.
- Needle's hull effects, with ice, flames, outlines, force fields and more: `needle_hull_effect`.
- Octahedral, box and voxel impostors: `needle_mesh_impostor`, `needle_box_impostor` and `needle_pixel_impostor`.

## 2026-12-27 – MaterialX and Gaussian splats

### Added

- `materialx` reads `.mtlx` files with textures, node graphs and displacement. It supports OpenPBR, Standard Surface, glTF PBR, UsdPreviewSurface, Disney Principled and Simple Hair.
- `blood_splats` packs Gaussian splats (`KHR_gaussian_splatting`), and sorts them on the CPU where a GPU can't.
- `KHR_materials_retroreflection` for safety vests and road signs, also animated.

### Changed

- Materials can use more textures in the GPU scene.

## 2026-12-26 – Scenes, morph targets and unusual files

### Added

- `gltf_load.build_gpu_scene()` can choose one of several scenes in a file.
- Morph targets for vertex colors and texture coordinates.
- Animations for nodes that are placed with a matrix.

### Changed

- Files that require an unknown extension or a newer version of glTF give an error that names it.

### Fixed

- Fixed materials that use higher texture coordinate sets, such as `TEXCOORD_2`.
- Fixed skins whose weights don't add up to 1.
- Fixed animations with 8-bit rotations, with two keyframes at the same time, and with invalid numbers.
- Fixed small damaged files that could take gigabytes of memory.
- Fixed files with a byte order mark, with integers written as `9.0`, or with extra bytes after the end of a `.glb`. They open now.

## 2026-12-26 – Draco and KTX2

### Added

- `blood_draco` decodes Draco meshes to exactly the same values as Google's decoder, in about a third of the time.
- `blood_ktx2` transcodes KTX2 textures with UASTC and ETC1S (`KHR_texture_basisu`).
- `blood_image_light` turns the light in a glTF file into an environment texture (`EXT_lights_image_based`).
- `KHR_materials_diffuse_transmission`, `KHR_materials_volume_scatter`, `KHR_materials_dispersion`, `KHR_materials_pbrSpecularGlossiness`, `KHR_materials_variants` and `KHR_node_visibility`.
- Cameras, and animated morph target weights of a mesh.

## 2026-12-25 – meshopt

### Added

- `blood_meshopt` decodes both meshopt extensions, with all modes and filters.

## 2026-12-24 – glTF as one buffer for the GPU

### Added

- `gltf_load.build_gpu_scene()` turns the JSON of a glTF file into a GPU scene: one buffer with nodes, draws, materials and textures that shaders read by index.
- Animations of nodes, skins and morph targets, and of materials and lights with `KHR_animation_pointer`.
- Skins with up to eight joints per vertex, lights, anisotropy, iridescence, instancing and sparse accessors.
- `blood_hdr` and `blood_exr` read Radiance HDR and OpenEXR environments.

## 2026-12-23 – JPEG, PNG and WebP for the GPU

### Added

- `blood_jpeg`, `blood_png` and `blood_webp` decode images up to the point where a GPU can take over, so the uncompressed image is never in memory.
