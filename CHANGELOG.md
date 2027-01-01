# Changelog

## 0.3.1 – 2027-01-01 – Draco metadata and safer decoding

### Added

- Read and write Draco metadata, such as names and custom values of a mesh or its attributes, with `metadata()` and `with_metadata()` in `blood_draco`. Draco files with metadata now decode instead of being rejected.
- Limit the memory a Draco file can use with the new `most_bytes` parameter of `blood_draco.decode()`. Useful when you open files from untrusted sources.

### Changed

- All packages now require Blood 0.0.30.
- Reduced the size of `avif.wasm`, `avif_write.wasm` and `gltf-load.wasm`.
- Faster decompression of deflate and zlib data with many small blocks, including PNG and OpenEXR files.

### Fixed

- Fixed a crash when decoding damaged Draco files with compressed normals.
- Fixed very long decoding times for Draco files that merge the same vertex many times.
- Fixed excessive memory use with damaged Draco files that have invalid faces or a very large number of attributes.

## 0.3.0 – 2027-01-01 – ICC profiles and gain maps

### Added

- Convert images with ICC profiles to sRGB with `blood_icc`. It reads version 2 and 4 profiles from PNG, JPEG, WebP, AVIF and HEIF files and supports RGB, gray and CMYK. Linear half-float output preserves colors outside of sRGB.
- Read, apply, create and write HDR gain maps with `blood_gain_map`. It supports JPEG files with ISO 21496-1 and Ultra HDR metadata, reads Apple's older format, and adapts the HDR image to the headroom of a display.
- Added `gain_map()` and `add_gain_map()` to `blood_avif.File` for gain maps in AVIF files.
- Added `blood_avif.File.decode_rgba16()` for images with more than 8 bits per channel.
- Added WebAssembly builds: `icc.wasm`, `gain-map.wasm` and `gain-map_write.wasm`.

### Fixed

- Fixed AVIF images with BT.2020 constant luminance or ICtCp being rejected.
- Fixed the chroma format in the `av1C` box of monochrome AVIF images written with `full_chroma`.

## 0.2.0 – 2027-01-01 – Smaller Draco files and faster glTF editing

### Added

- `blood_draco.parallel`, `blood_meshopt.parallel`, `blood_png.parallel`, `blood_jpeg.parallel`, `blood_webp.parallel`, `blood_deflate.parallel` and `gltf_validate.parallel` process large files on several CPU cores. The single-threaded packages still install without a grant.
- Added `transcode_parallel()` and `convert_environment_parallel()` to `blood_ktx2` for multithreaded transcoding.
- Added `gltf.parse_json()`, a fast JSON parser that doesn't build a tree. Access values through `gltf.JsonValue`.

### Changed

- Much faster glTF validation, editing and accessor access. Opening and saving files and building GPU scenes is also faster.
- **Breaking:** the functions of a `gltf_load.Extension`, `json_f32()` and `json_f32_at()` take a `gltf.JsonValue` instead of a `std.json.Value`. Use `get()`, `at()` and `as_str()` in place of `get_view()`, `at_view()` and `as_str_view()`.
- Faster PNG decoding, especially in WebAssembly and for images with a palette.
- Faster AVIF decoding and encoding, with identical output.
- Smaller Draco files. Seams in normals, texture coordinates and other attributes are now stored as attribute seams instead of split vertices. The order and number of vertices can differ from files made with 0.1.0.
- Much faster meshopt encoding of vertices and filters with SIMD, with identical output.
- Faster meshopt decoding, especially for index sequences.
- Faster decoding of large Draco meshes with seams.
- `gltf_compress` now uses several CPU cores for single large meshes and for decompression.
- `blood_ktx2.write()` now compresses mipmap levels in parallel. Transcoding ETC1S to BC7 is also faster on a single core.
- `blood_avif` now decodes grid images, color and alpha in parallel.
- `blood_draco` now rejects files that end before their attributes.
- `blood_meshopt.encode_vertices()` now returns an empty result for strides that meshopt doesn't allow.

### Fixed

- Fixed missing pixels in RGBA16F and RGB9E5 environments that aren't converted to another format.
- Fixed installing `blood_ktx2` from GitHub. Packages that use it by path now set `caps: [.Scheduler]` on their `Dep`.

## 0.1.0 – 2026-12-31 – Edit, validate and compress whole glTF files

### Added

- Read, edit and write glTF files as typed data with `gltf`. It covers all of glTF 2.0 with KHR, EXT, vendor and Needle extensions, and preserves unknown extensions and `extras`.
- Clean up files with `prune()`, `dedup()`, `remove()` and `resample()`. All indices are updated, including those in extensions and animation pointers.
- Validate files with `gltf_validate`. It reports the codes, severities and JSON pointers of the Khronos glTF validator and covers more extensions.
- Compress geometry with Draco or meshopt and replace images with `gltf_compress.compress()`. Meshopt also compresses animations and skins.
- Convert Draco and meshopt data back to regular accessors with `gltf_compress.decompress()`, for apps that don't support compressed files.
- Read and write AVIF images with `blood_avif`, with up to 12 bits per channel, PQ and HLG HDR, alpha and lossless compression. YUV planes can be uploaded to the GPU directly, without converting to RGBA first.
- Added `EXT_texture_avif` support to `gltf`, `gltf_load` and `gltf_compress`.
- Added encoders for Draco, meshopt and Zstandard.
- Encode and decode ETC2 and EAC textures with `blood_etc2`. Presets range from fastest to best quality.
- Write KTX2 files with mipmaps, cube maps and Zstandard compression with `blood_ktx2.write()`.
- Read and write OpenEXR and Radiance HDR files with `blood_exr` and `blood_hdr`. Decoding to floats or half floats uses all CPU cores.
- Added support for OpenEXR files with tiles, and with PXR24, B44 and DWA compression.

### Changed

- The `NEEDLE_` packages now take a `Gltf`. Effects that can't be read are left unchanged and reported in the notes.

## 2026-12-29 – HDR textures and cube maps in KTX2

### Added

- Added KTX2 files with cube maps and HDR textures: UASTC HDR 4x4, ASTC HDR 4x4, BC6H and half floats. Compressed formats are transcoded without decoding to pixels.
- Convert prefiltered environments between the layouts of older and newer three.js versions with `blood_ktx2.convert_environment()`. Most blocks are copied without decoding.
- Added lossless WebP, and WebP with alpha.

## 2026-12-28 – Custom extensions and Needle effects

### Added

- Add support for your own glTF extensions by passing them to `gltf_load.build_gpu_scene()`. An `Extension` declares material parameters and textures, and can include functions for nodes, primitives and animations.
- Added Needle's hull effects such as ice, flames, outlines and force fields with `needle_hull_effect`.
- Added octahedral, box and voxel impostors with `needle_mesh_impostor`, `needle_box_impostor` and `needle_pixel_impostor`.

## 2026-12-27 – MaterialX and Gaussian splats

### Added

- Load MaterialX files with `materialx`, including textures, node graphs and displacement. It supports OpenPBR, Standard Surface, glTF PBR, UsdPreviewSurface, Disney Principled and Simple Hair.
- Load Gaussian splats (`KHR_gaussian_splatting`) with `blood_splats`. It packs them into GPU buffers and can sort them on the CPU.
- Added `KHR_materials_retroreflection` for materials like safety vests and road signs, including animation.

### Changed

- Increased the number of textures per material in the GPU scene.

## 2026-12-26 – Multiple scenes and more morph targets

### Added

- Select a scene in files with several scenes in `gltf_load.build_gpu_scene()`.
- Added morph targets for vertex colors and texture coordinates.
- Added animations for nodes with a matrix transform.

### Changed

- Files that require an unknown extension or a newer glTF version now return an error with its name.

### Fixed

- Fixed materials that use higher texture coordinate sets, such as `TEXCOORD_2`.
- Fixed skins whose weights don't add up to 1.
- Fixed animations with 8-bit rotations, with two keyframes at the same time, and with invalid numbers.
- Fixed excessive memory use with small damaged files.
- Fixed opening files with a byte order mark, integers written as `9.0`, or extra bytes at the end of a `.glb`.

## 2026-12-26 – Draco and KTX2

### Added

- Decode Draco meshes with `blood_draco`, about 3× faster than Google's decoder and with bit-identical output.
- Transcode KTX2 textures with UASTC and ETC1S (`KHR_texture_basisu`) with `blood_ktx2`.
- Convert image-based lights (`EXT_lights_image_based`) to environment textures with `blood_image_light`.
- Added `KHR_materials_diffuse_transmission`, `KHR_materials_volume_scatter`, `KHR_materials_dispersion`, `KHR_materials_pbrSpecularGlossiness`, `KHR_materials_variants` and `KHR_node_visibility`.
- Added cameras, and animated morph target weights.

## 2026-12-25 – meshopt

### Added

- Decode `EXT_meshopt_compression` and `KHR_meshopt_compression` with `blood_meshopt`, including all modes and filters.

## 2026-12-24 – glTF as one buffer for the GPU

### Added

- Convert glTF files to a single GPU buffer with nodes, draws, materials and textures with `gltf_load.build_gpu_scene()`. Shaders access everything by index.
- Added animations of nodes, skins and morph targets, and of materials and lights with `KHR_animation_pointer`.
- Added skins with up to eight joints per vertex, lights, anisotropy, iridescence, instancing and sparse accessors.
- Load Radiance HDR and OpenEXR environments with `blood_hdr` and `blood_exr`.

## 2026-12-23 – JPEG, PNG and WebP for the GPU

### Added

- Decode images partly on the CPU and partly on the GPU with `blood_jpeg`, `blood_png` and `blood_webp`. This avoids holding the uncompressed image in CPU memory.
