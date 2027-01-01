# 🩸 blood-3d-formats

Read, edit, validate, compress and write glTF files in [Blood](https://github.com/anomalyco/blood). Includes codecs for the formats used in glTF: Draco, meshopt, KTX2, WebP, AVIF, HDR environments, Gaussian splats and MaterialX.

- **Typed glTF editing.** Meshes, materials, animations and extensions are Blood structs. Unknown extensions and `extras` are preserved when you save.
- **Fast Draco decoding.** About 3× faster than Google's decoder in the browser, with bit-identical output.
- **Compressed textures on the GPU.** KTX2 textures are transcoded directly to BC7, ASTC, ETC2 or BC6H.
- **Validation.** Reports the same error codes as the Khronos glTF validator, and covers more extensions.
- **Color management.** Converts images with ICC profiles to sRGB, and reads and writes HDR gain maps such as Ultra HDR.
- **Modular.** Every format is its own package. Most are also available as [WebAssembly and C libraries](#webassembly-and-c).

> [!NOTE]
> Blood and blood-3d-formats are early pre-releases. APIs can change between versions.

## Quick start

```sh
blood pkg add github:needle-tools/blood-3d-formats@v0.3.1 --name=gltf --path=gltf
```

Load a model, set the roughness of every material to 1, and save it as GLB:

```rust
namespace app

fn make_rough(file: [u8]) -> Vec<u8> fails { gltf.Error, gltf.UnknownExtensions } {
    let g = gltf.open(file, [])?
    for i in 0..g.materials.len() {
        let pbr = g.materials[i].pbr_metallic_roughness.clone() ?? gltf.PbrMetallicRoughness {}
        g.materials[i].pbr_metallic_roughness = .Some(gltf.PbrMetallicRoughness { roughness_factor: 1.0, ..pbr })
    }
    g.prune(gltf.KINDS, [])?
    g.to_glb()
}

fn main() -> u8 needs { std.sys.Host } {
    try { std.sys.Fs.write("rough.glb", make_rough(std.sys.Fs.read("model.glb")?)?)?; 0u8 } catch { _ => 1u8 }
}
```

Compress a model with Draco:

```rust
fn compress(file: [u8]) -> Vec<u8> needs { std.tasks.Tasks } fails { gltf.Error, gltf_compress.Error } {
    let g = gltf.open(file, [])?
    gltf_compress.compress(mut g, gltf_compress.Options {})?
    g.to_glb()
}
```

Count the validation errors of a file:

```rust
fn count_errors(file: [u8]) -> u64 { gltf_validate.validate(file, [], gltf_validate.Options {}).errors }
```

Transcode a KTX2 texture with all mipmaps to BC7:

```rust
fn to_bc7(file: [u8]) -> Option<Vec<u8>> {
    let header = blood_ktx2.EMPTY_HEADER
    if blood_ktx2.read_header(file, mut header) != blood_ktx2.OK { return .None }
    let size: u64 = 0
    for level in 0..header.levels { size += blood_ktx2.level_len(header, level, blood_ktx2.BC7) }
    let blocks = Vec.filled(size, 0u8)
    if blood_ktx2.transcode(file, 0, header.levels, blood_ktx2.BC7, true, true, mut blocks) != blood_ktx2.OK { return .None }
    .Some(blocks)
}
```

## Packages

Install a package with its `--name` and `--path` from the tables below.

Packages marked with ⚡ are multithreaded and need `--caps=Scheduler`:

```sh
blood pkg add github:needle-tools/blood-3d-formats@v0.3.1 --name=gltf_compress --path=gltf-compress --caps=Scheduler
```

`blood_ktx2` also needs a grant for its Zstandard dependency. Add it to your `package.blood` before you install the package:

```rust
grants: [Grant {
    via: ["blood_ktx2", "blood_zstd"]
    source: .Git { url: "https://github.com/needle-tools/blood-3d-formats.git", path: "zstd" }
    caps: [.Scheduler]
}]
```

### glTF

| Package | Folder | What it does |
| --- | --- | --- |
| `gltf` | [`gltf/`](gltf) | Reads, edits and writes glTF 2.0 files, including KHR, EXT, vendor and Needle extensions |
| `gltf_validate` | [`gltf-validate/`](gltf-validate) | Validates glTF files with the error codes of the Khronos validator |
| `gltf_compress` ⚡ | [`gltf-compress/`](gltf-compress) | Compresses and decompresses geometry and animations, and replaces images |
| `gltf_load` | [`gltf-load/`](gltf-load) | Converts a glTF file to a single GPU buffer with nodes, draws, materials and textures, for renderers |

### Formats

| Package | Folder | What it does |
| --- | --- | --- |
| `blood_draco` | [`draco/`](draco) | Draco decoder and encoder, with metadata |
| `blood_meshopt` | [`meshopt/`](meshopt) | meshopt decoder and encoder for geometry and animations |
| `blood_ktx2` ⚡ | [`ktx2/`](ktx2) | KTX2 reader and writer. Transcodes textures and environments to BC7, ASTC, ETC2 and BC6H |
| `blood_etc2` ⚡ | [`etc2/`](etc2) | ETC2 and EAC decoder and encoder |
| `blood_avif` ⚡ | [`avif/`](avif) | AVIF decoder and encoder with up to 12 bits per channel, HDR and alpha |
| `blood_webp` | [`webp/`](webp) | WebP decoder, lossy and lossless |
| `blood_jpeg` | [`jpeg/`](jpeg) | JPEG entropy decoder. Outputs DCT coefficients for decoding on the GPU |
| `blood_png` | [`png/`](png) | PNG decompressor. Outputs filtered scanlines for decoding on the GPU |
| `blood_hdr` ⚡ | [`hdr/`](hdr) | Radiance HDR decoder and encoder |
| `blood_exr` ⚡ | [`exr/`](exr) | OpenEXR decoder and encoder |
| `blood_deflate` | [`deflate/`](deflate) | deflate and zlib decoder |
| `blood_zstd` ⚡ | [`zstd/`](zstd) | Zstandard decoder and encoder |
| `blood_icc` | [`icc/`](icc) | Reads ICC profiles from PNG, JPEG, WebP, AVIF and HEIF files, and converts RGB, gray and CMYK pixels to sRGB or linear RGB |
| `blood_gain_map` | [`gain-map/`](gain-map) | Reads, applies, creates and writes HDR gain maps in JPEG (Ultra HDR) and AVIF files |
| `materialx` | [`materialx/`](materialx) | Converts MaterialX materials to shader parameters and WGSL |

### Multithreaded decoding

| Package | Folder | Multithreaded part |
| --- | --- | --- |
| `blood_draco.parallel` ⚡ | [`draco/parallel/`](draco/parallel) | Attribute decoding and encoding |
| `blood_meshopt.parallel` ⚡ | [`meshopt/parallel/`](meshopt/parallel) | Vertex encoding, and filters when decoding |
| `blood_png.parallel` ⚡ | [`png/parallel/`](png/parallel) | Decompression and unfiltering |
| `blood_jpeg.parallel` ⚡ | [`jpeg/parallel/`](jpeg/parallel) | Entropy decoding of baseline files |
| `blood_webp.parallel` ⚡ | [`webp/parallel/`](webp/parallel) | Prediction, filtering and color conversion of lossy files |
| `blood_deflate.parallel` ⚡ | [`deflate/parallel/`](deflate/parallel) | Decompression |
| `gltf_validate.parallel` ⚡ | [`gltf-validate/parallel/`](gltf-validate/parallel) | Accessor value checks |

`blood_png.parallel` needs a grant like `blood_ktx2`, with `via: ["blood_png.parallel", "blood_deflate.parallel"]`.

### glTF extensions

| Package | Folder | What it does |
| --- | --- | --- |
| `blood_splats` | [`extensions/KHR_gaussian_splatting/`](extensions/KHR_gaussian_splatting) | Packs Gaussian splats into GPU buffers and sorts them by depth |
| `blood_image_light` | [`extensions/EXT_lights_image_based/`](extensions/EXT_lights_image_based) | Converts image-based lights to an environment texture |
| `needle_hull_effect` | [`extensions/NEEDLE_hull_effect/`](extensions/NEEDLE_hull_effect) | Hull effects such as ice, flames, outlines and force fields |
| `needle_mesh_impostor` | [`extensions/NEEDLE_mesh_impostor/`](extensions/NEEDLE_mesh_impostor) | Octahedral impostors |
| `needle_box_impostor` | [`extensions/NEEDLE_box_impostor/`](extensions/NEEDLE_box_impostor) | Box impostors |
| `needle_pixel_impostor` | [`extensions/NEEDLE_pixel_impostor/`](extensions/NEEDLE_pixel_impostor) | Voxel impostors |

The `NEEDLE_` packages are Blood ports of [@needle-tools/three-mesh-effects](https://www.npmjs.com/package/@needle-tools/three-mesh-effects). `expand()` replaces the extension with regular meshes and materials.

## Edit glTF files

`gltf.open(file, external)` opens a GLB, or a .gltf with its buffers and images passed as `external`. Properties are named as in the glTF specification: `g.meshes[0].primitives[0].material`, `g.materials[0].khr_materials_clearcoat`. Indices are typed, so passing an `AccessorId` as a `MaterialId` is a compile error.

| Function | What it does |
| --- | --- |
| `g.accessor_f32(id)`, `g.accessor_u32(id)`, `g.accessor_bytes(id)` | Reads accessor values, including normalized and sparse accessors |
| `g.buffer_view_bytes(id)` | Reads a buffer view |
| `g.add_accessor_f32(…)`, `g.add_indices(…)`, `g.add_buffer_view(…)`, `g.add_primitive(…)` | Adds accessors, buffer views and primitives |
| `g.world_matrices(scene)` | Returns the world matrix of every node in a scene |
| `g.prune(kinds, allow_unknown)` | Removes unused objects |
| `g.dedup(allow_unknown)` | Merges duplicate accessors, images, textures, samplers, materials and meshes |
| `g.remove(kind, indices, allow_unknown)` | Removes objects and everything that depends on them |
| `g.resample(tolerance)` | Removes redundant keyframes within a tolerance |
| `g.to_glb()`, `g.to_gltf(uri)`, `g.to_json()` | Saves as GLB, .gltf or JSON |

All indices are updated when objects are removed or merged, including those in extensions and animation pointers.

Unknown extensions and `extras` are stored in `untyped` and saved unchanged. Because an unknown extension may contain indices, `prune`, `dedup` and `remove` return an error with its name. To proceed anyway, add the extension to `allow_unknown`.

## Compress glTF files

| Function | What it does |
| --- | --- |
| `gltf_compress.compress(mut g, options)` | Compresses geometry with Draco or meshopt, and optionally replaces images |
| `gltf_compress.decompress(mut g)` | Converts Draco and meshopt data back to regular accessors |

| Codec | Triangles | Morph targets | Animations and skins | Best for |
| --- | --- | --- | --- | --- |
| `.Draco` | Draco | meshopt | Unchanged | Smallest files |
| `.Meshopt` | meshopt | meshopt | meshopt | Fastest loading |

To replace images, pass encoded PNG, JPEG, WebP, AVIF or KTX2 files in `options.images`. The matching texture extension is added automatically. Data that can't be compressed is left unchanged and reported in `g.notes`.

## Validate glTF files

`gltf_validate` reports the same codes, severities and JSON pointers as the [Khronos glTF validator](https://github.com/KhronosGroup/glTF-Validator). It also validates additional extensions and the targets of animation pointers. Draco and meshopt data is only checked after decompression with `gltf_compress.decompress()`.

```sh
blood run gltf_validate.try.main -- model.glb
```

## Render glTF files

`gltf_load.build_gpu_scene(json)` converts the JSON of a glTF file to one storage buffer with its nodes, draws, materials, textures, lights and animations. Shaders access them by index.

See [docs/gpu-scene.md](docs/gpu-scene.md) for the buffer layout, an example and custom extensions.

## Supported formats

To decode JPEG and PNG to pixels on the CPU, use Blood's `image` package. `blood_jpeg` and `blood_png` output intermediate data for decoding on the GPU, which avoids holding the uncompressed image in CPU memory.

| Format | In glTF | Decode to pixels or data | Decode for the GPU | Encode | Not supported |
| --- | --- | --- | --- | --- | --- |
| Draco | `KHR_draco_mesh_compression` | `blood_draco` | – | `blood_draco` | Triangle strips |
| meshopt | `EXT_meshopt_compression`, `KHR_meshopt_compression` | `blood_meshopt` | – | `blood_meshopt` | – |
| JPEG | Core | Blood's `image` | `blood_jpeg`: DCT coefficients | Blood's `image` | 12-bit, lossless and arithmetic coding |
| PNG | Core | Blood's `image` | `blood_png`: filtered scanlines | Blood's `image` | – |
| WebP | `EXT_texture_webp` | `blood_webp`: RGBA | `blood_webp`: YUV, if lossy without alpha | Lossless: Blood's `image` | Animations, lossy encoding |
| AVIF | `EXT_texture_avif` | `blood_avif`: RGBA, half floats | `blood_avif`: YUV and alpha | `blood_avif` | Animations, progressive layers |
| KTX2 | `KHR_texture_basisu` | `blood_ktx2` | `blood_ktx2` | `blood_ktx2`, from encoded blocks | Arrays, volumes |
| ↳ ETC1S | In KTX2 | RGBA | BC7, ETC2 | – | – |
| ↳ UASTC | In KTX2 | RGBA | BC7, ASTC | – | – |
| ↳ UASTC HDR 4x4, ASTC HDR 4x4, BC6H | In KTX2 | Half floats | BC6H, ASTC HDR, RGB9E5 | – | – |
| ↳ ETC2, EAC | In KTX2 | `blood_etc2` | Unchanged | `blood_etc2` | Signed EAC, 1-bit alpha |
| Radiance HDR | Environments | `blood_hdr`: floats, half floats | `blood_hdr`: RGBE scanlines | `blood_hdr` | – |
| OpenEXR | Environments | `blood_exr`: floats, half floats | `blood_exr`: chunks | `blood_exr` | Multi-part and deep files, encoding tiles |
| Zstandard | In KTX2 | `blood_zstd` | – | `blood_zstd` | – |
| deflate, zlib | In PNG, OpenEXR and KTX2 | `blood_deflate` | – | Blood's `std.compress` | – |

### Color profiles and gain maps

glTF requires color profiles in textures to be ignored, so the image decoders don't apply them. Use these packages for other images:

| | PNG | JPEG | WebP | AVIF | Not supported |
| --- | --- | --- | --- | --- | --- |
| ICC profiles, `blood_icc` | Read | Read, also CMYK | Read | Read | Perceptual intent, black point compensation |
| Gain maps, `blood_gain_map` | – | Read and write: ISO 21496-1, Ultra HDR. Read: Apple's older format | – | Read and write: ISO 21496-1 | HEIC |

Convert decoded pixels to sRGB:

```rust
fn to_srgb(file: [u8], mut pixels: [u8]) fails { blood_icc.Error } {
    blood_icc.Profile.of_image(file)?.rgba8_to_srgb8(mut pixels)?
}
```

Decode an AVIF file with a gain map to linear HDR half floats:

```rust
fn to_hdr(file: [u8]) -> Vec<u16> needs { std.tasks.Tasks } fails { blood_avif.Error, blood_gain_map.Error } {
    let image = blood_avif.File.open(file)?
    let base = image.decode_f16()?
    let .Some(g) = image.gain_map()? else { return base }
    let metadata = blood_gain_map.parse_iso(g.metadata)?
    let map = blood_gain_map.Map.from_f16(g.image.decode_f16()?, g.image.width.to_u32(), g.image.height.to_u32(), 4)
    let primaries = if metadata.in_base_space { image.primaries } else { g.primaries }
    let options = blood_gain_map.Options { to_srgb: blood_avif.matrix_to_srgb(primaries) }
    blood_gain_map.apply(base, image.width.to_u32(), image.height.to_u32(), map, metadata, options)?
}
```

## WebAssembly and C

`./build.sh` builds all WebAssembly modules to `wasm/`. To build specific ones, pass the output folder and their names:

```sh
./build.sh wasm ktx2 draco
```

| File | Size | gzip |
| --- | --: | --: |
| `avif.wasm`, decoder | 464 KB | 180 KB |
| `avif_write.wasm`, encoder | 411 KB | 161 KB |
| `gltf-load.wasm` | 239 KB | 96 KB |
| `ktx2.wasm` | 276 KB | 95 KB |
| `draco.wasm` | 148 KB | 60 KB |
| `webp.wasm` | 136 KB | 51 KB |
| `icc.wasm` | 76 KB | 35 KB |
| `gain-map_write.wasm`, creating and writing | 58 KB | 26 KB |
| `gain-map.wasm`, reading and applying | 47 KB | 20 KB |
| `jpeg.wasm` | 46 KB | 19 KB |
| `etc2.wasm` | 45 KB | 15 KB |
| `meshopt.wasm` | 38 KB | 11 KB |
| `png.wasm` | 28 KB | 12 KB |
| `exr.wasm` | 22 KB | 10 KB |
| `EXT_lights_image_based.wasm` | 20 KB | 8 KB |
| `deflate.wasm` | 18 KB | 9 KB |
| `KHR_gaussian_splatting.wasm` | 19 KB | 8 KB |
| `hdr.wasm` | 6 KB | 3 KB |

To build a native library with a C API:

```sh
blood build blood_draco.cabi --emit cdylib
```

The exported functions are in the `cabi/` folder of each package.

## Performance

| Package | Compared with | Speed |
| --- | --- | --: |
| `gltf_validate` | Khronos validator, on the glTF sample models | about 8× |
| `blood_draco`, decoding | Google's decoder, in the browser | about 3× |
| `blood_meshopt`, decoding | `meshoptimizer`, in the browser | 0.6 to 0.97× |

Measured on an M2 Max.

## Development

Requires Blood 0.0.30 on macOS or Linux. WebAssembly builds also require `wasm-ld`, and on Linux clang and LLD 19 or newer.

```sh
blood check
blood test --release
./build.sh
```

See [AGENTS.md](AGENTS.md) for the repository structure and generated files. If a file doesn't load correctly, please open an issue and attach it.

## License

Copyright © 2026 Needle Tools GmbH. Open source under the [MIT License](LICENSE): free to use, fork and ship anywhere.

Some packages are based on other open-source projects and keep their licenses. [NOTICE.md](NOTICE.md) has the full list and the notices to include with your app.

| Package | Based on | License |
| --- | --- | --- |
| [`draco/`](draco) | Draco | [Apache 2.0](draco/LICENSE) |
| [`materialx/`](materialx) | MaterialX, Open Shading Language | Apache 2.0, BSD 3-Clause |
| [`webp/`](webp) | libwebp | BSD 3-Clause |
| [`exr/`](exr) | OpenEXR | BSD 3-Clause |
| [`meshopt/`](meshopt) | meshoptimizer | MIT |

Apps that include [`avif/`](avif) must ship the AV1 patent license in [PATENTS.md](PATENTS.md).

Made by [Needle](https://needle.tools).
