# Changelog

## 2026-12-31 – Reading, changing and writing whole glTF files

### Added

- `gltf` opens any glTF file as typed data and writes it again. It has a type for everything in glTF 2.0 and 51 extensions, and keeps extensions and `extras` that it doesn't know.
- `prune()`, `join()`, `remove()` and `resample()` make files smaller or take things out. All references get their new numbers, also those in extensions and animation pointers.
- `gltf_validate` finds mistakes in glTF files, with the codes, severities and JSON pointers of the Khronos validator. It also checks extensions that the original doesn't know.
- `gltf_compress` compresses the geometry with Draco or meshopt. Morph targets, animations and skins become smaller too.
- `decompress()` turns compressed geometry back into plain data, for programs that can't read Draco or meshopt.
- Encoders for Draco, meshopt and Zstandard, in the packages `blood_draco`, `blood_meshopt` and `blood_zstd`.
- `ktx2_write()` puts compressed textures into KTX2 files, with mipmaps, cube maps and Zstandard.
- `blood_avif` reads and writes AVIF: 8 to 12 bits, HDR with PQ and HLG, alpha and lossless. A GPU can take the planes as they are, so the picture never has to be in memory as RGBA.
- glTF files can have AVIF textures (`EXT_texture_avif`), and `gltf_compress` takes AVIF pictures.
- `exr_write()` and `hdr_write()` make OpenEXR and Radiance files from floats or half floats, OpenEXR in every compression that can be read.
- `blood_etc2` makes ETC2 and EAC textures from pixels, in all modes and with three levels of effort, and reads them back.
- `blood_exr` and `blood_hdr` read whole files as floats or half floats, on all processor cores. OpenEXR files can have tiles and every compression, now also PXR24, B44 and DWA. The lines of Radiance files can be in any order.

### Changed

- The package that prepares files for a renderer is called `gltf_load`, in the folder `gltf-load/`.
- The hull effects and impostors take a `Gltf`. Files that are damaged stay as they are, with a note.

## 2026-12-29 – HDR textures and cube maps in KTX2

### Added

- KTX2 files with HDR pictures (UASTC HDR 4x4, ASTC HDR 4x4, BC6H and half floats) and with cube maps. They stay compressed on the way to the GPU.
- `ktx2_environment()` converts prefiltered environments between the two layouts that three.js has used, a cube map and one flat picture. Blocks that show the same pixels are only moved, so most of the picture is never unpacked.
- `blood_webp` reads all WebP files, also lossless ones and those with alpha.

## 2026-12-28 – Extensions of your own

### Added

- `plan()` takes extensions of glTF from your program. An `Extension` lists the numbers and textures of a material, and can have functions for nodes, parts, animations and more.
- `needle_hull_effect`: Needle's hull effects. `needle_mesh_impostor`, `needle_box_impostor` and `needle_pixel_impostor`: octahedral, box and pixel impostors.

## 2026-12-27 – MaterialX and Gaussian splats

### Added

- `materialx` reads `.mtlx` files with their textures, node graphs and displacement. The surfaces are OpenPBR, Standard Surface, glTF PBR, UsdPreviewSurface, Disney Principled and Simple Hair.
- `blood_splats` packs Gaussian splats (`KHR_gaussian_splatting`), and sorts them where a GPU can't.
- `KHR_materials_retroreflection` for safety vests and road signs. Animations can change it.

### Changed

- Materials have 256 words in the plan, and room for 20 textures.

## 2026-12-26 – Unusual files are read correctly

### Added

- `plan()` chooses one of several scenes in a file.
- Morph targets can change vertex colors and texture coordinates.
- Animations can move nodes that are placed with a matrix.

### Changed

- A file that requires an unknown extension or a newer version of glTF is refused, and the error names the extension.

### Fixed

- Fixed materials that use other sets of texture coordinates than the first two. Any two sets of a file work now.
- Fixed skins whose weights don't add up to 1.
- Fixed animations with rotations in 8 bits, with two keys at the same time, and with broken numbers.
- Fixed small damaged files that could take gigabytes of memory.
- Fixed files with a byte order mark, with whole numbers written as `9.0`, or with other bytes after the end of a `.glb`. They open now.

## 2026-12-26 – Draco and KTX2

### Added

- `blood_draco` unpacks Draco files with exactly the same values as Google's decoder, in about a third of the time.
- `blood_ktx2` reads KTX2 files with UASTC and ETC1S (`KHR_texture_basisu`).
- `blood_image_light` makes lighting from the light that a file brings (`EXT_lights_image_based`).
- `KHR_materials_diffuse_transmission`, `KHR_materials_volume_scatter`, `KHR_materials_dispersion`, `KHR_materials_pbrSpecularGlossiness`, `KHR_materials_variants` and `KHR_node_visibility`.
- Cameras are part of the plan, and animations can change the weights of a mesh.

## 2026-12-25 – meshopt

### Added

- `blood_meshopt` unpacks both meshopt extensions, with all modes and filters.

## 2026-12-24 – glTF as a list for the GPU

### Added

- `blood_gltf.plan()` turns the JSON of a glTF file into one list of numbers that a GPU can draw from.
- Animations of nodes, skins and morph targets, and of materials and lights with `KHR_animation_pointer`.
- Skins with up to eight joints per vertex, lights, anisotropy, iridescence, instances and sparse accessors.
- `blood_hdr` reads Radiance HDR files, and `blood_exr` OpenEXR files.

## 2026-12-23 – Images

### Added

- `blood_jpeg`, `blood_png` and `blood_webp` read JPEG, PNG and lossy WebP files, in the form that a GPU needs to do the rest.
