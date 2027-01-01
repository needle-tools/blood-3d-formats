# 🩸 blood-3d-formats

Read, edit, validate, compress and write glTF files in [Blood](https://github.com/anomalyco/blood), with decoders and encoders for everything inside: Draco, meshopt, KTX2, WebP, AVIF, HDR environments, Gaussian splats and MaterialX. ICC profiles and gain maps of ordinary images are supported, too.

Draco meshes decode much faster than with Google's decoder, to exactly the same values. Textures can stay compressed all the way to the GPU. And unknown extensions survive when you edit a file.

Every format is a small package of its own. Use the packages in Blood, or most of them as WebAssembly or a C library.

## Quick start

```sh
blood pkg add github:needle-tools/blood-3d-formats@v0.3.1 --name=gltf --path=gltf
```

Open a model, make all materials rough, and write a GLB:

```blood
namespace app

fn make_rough(file: [u8]) -> Vec<u8> fails { gltf.Error, gltf.UnknownExtensions } {
    let g = gltf.open(file, [])?
    for i in 0..g.materials.len() {
        let pbr = g.materials[i].pbr_metallic_roughness ?? gltf.PbrMetallicRoughness {}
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

```blood
fn compress(file: [u8]) -> Vec<u8> needs { std.tasks.Tasks } fails { gltf.Error, gltf_compress.Error } {
    let g = gltf.open(file, [])?
    gltf_compress.compress(mut g, gltf_compress.Options {})?
    g.to_glb()
}
```

Check a file for errors before you publish it:

```blood
fn count_errors(file: [u8]) -> u64 { gltf_validate.validate(file, [], gltf_validate.Options {}).errors }
```

Turn a KTX2 texture into BC7 blocks for the GPU:

```blood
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

Add a package with its `--name` and `--path`. Blood adds what it depends on. No package can access files or the network: you pass bytes in and get bytes back.

Some packages use several CPU cores, marked with ⚡ below. Allow it with `--caps=Scheduler`:

```sh
blood pkg add github:needle-tools/blood-3d-formats@v0.3.1 --name=gltf_compress --path=gltf-compress --caps=Scheduler
```

`blood_ktx2` also needs a grant for the Zstandard package that it uses. Put this line into your `package.blood` before you add it:

```blood
grants: [Grant {
    via: ["blood_ktx2", "blood_zstd"]
    source: .Git { url: "https://github.com/needle-tools/blood-3d-formats.git", path: "zstd" }
    caps: [.Scheduler]
}]
```

### glTF

| Package | Folder | What it does |
| --- | --- | --- |
| `gltf` | [`gltf/`](gltf) | Reads, edits and writes whole glTF files as typed data, including KHR, EXT, vendor and Needle extensions |
| `gltf_validate` | [`gltf-validate/`](gltf-validate) | Finds errors in glTF files, with the codes of the Khronos validator |
| `gltf_compress` ⚡ | [`gltf-compress/`](gltf-compress) | Compresses geometry and animations, decompresses them, and replaces images |
| `gltf_load` | [`gltf-load/`](gltf-load) | Turns a glTF file into a GPU scene for renderers: one buffer with nodes, draws, materials and textures |

### Formats

| Package | Folder | What it does |
| --- | --- | --- |
| `blood_draco` | [`draco/`](draco) | Draco meshes and their metadata. Decoder with the same values as Google's, and encoder |
| `blood_meshopt` | [`meshopt/`](meshopt) | meshopt geometry and animations. Decoder and encoder |
| `blood_ktx2` ⚡ | [`ktx2/`](ktx2) | KTX2 textures and environments. Transcodes to BC7, ASTC, ETC2 and BC6H, and writes KTX2 files |
| `blood_etc2` ⚡ | [`etc2/`](etc2) | ETC2 and EAC blocks. Encoder and decoder |
| `blood_avif` ⚡ | [`avif/`](avif) | AVIF with up to 12 bits, HDR and alpha. Decoder and encoder |
| `blood_webp` | [`webp/`](webp) | WebP, lossy and lossless. Decoder |
| `blood_jpeg` | [`jpeg/`](jpeg) | JPEG up to the coefficients, so that a GPU can do the rest |
| `blood_png` | [`png/`](png) | PNG up to the filtered rows, so that a GPU can do the rest |
| `blood_hdr` ⚡ | [`hdr/`](hdr) | Radiance HDR. Decoder and encoder |
| `blood_exr` ⚡ | [`exr/`](exr) | OpenEXR. Decoder and encoder |
| `blood_deflate` | [`deflate/`](deflate) | deflate and zlib. Decoder |
| `blood_zstd` ⚡ | [`zstd/`](zstd) | Zstandard. Decoder and encoder |
| `blood_icc` | [`icc/`](icc) | ICC color profiles of PNG, JPEG, WebP, AVIF and HEIF files. Converts RGB, gray and CMYK pixels to sRGB or linear light |
| `blood_gain_map` | [`gain-map/`](gain-map) | Gain maps of JPEG (Ultra HDR) and AVIF files: an SDR image that turns into HDR on displays that can show it. Reads, applies, makes and writes them |
| `materialx` | [`materialx/`](materialx) | MaterialX materials as numbers and WGSL |

### Several cores for one file

These decode a single large file faster. Most functions have the same names as in the package above, and small files still take one core. They need `--caps=Scheduler`, the packages above don't.

| Package | Folder | What runs on several cores |
| --- | --- | --- |
| `blood_draco.parallel` ⚡ | [`draco/parallel/`](draco/parallel) | Decoding and encoding the attributes of a mesh |
| `blood_meshopt.parallel` ⚡ | [`meshopt/parallel/`](meshopt/parallel) | Encoding vertices, and the filters when decoding |
| `blood_png.parallel` ⚡ | [`png/parallel/`](png/parallel) | Decompressing and unfiltering |
| `blood_jpeg.parallel` ⚡ | [`jpeg/parallel/`](jpeg/parallel) | Entropy decoding of baseline files |
| `blood_webp.parallel` ⚡ | [`webp/parallel/`](webp/parallel) | Prediction, filtering and color conversion of lossy files |
| `blood_deflate.parallel` ⚡ | [`deflate/parallel/`](deflate/parallel) | Decompressing |
| `gltf_validate.parallel` ⚡ | [`gltf-validate/parallel/`](gltf-validate/parallel) | Checking the values of accessors |

`blood_png.parallel` needs a grant like `blood_ktx2`, with `via: ["blood_png.parallel", "blood_deflate.parallel"]`.

### glTF extensions

Their folders have the names of the extensions.

| Package | Folder | What it does |
| --- | --- | --- |
| `blood_splats` | [`extensions/KHR_gaussian_splatting/`](extensions/KHR_gaussian_splatting) | Packs Gaussian splats for the GPU and sorts them |
| `blood_image_light` | [`extensions/EXT_lights_image_based/`](extensions/EXT_lights_image_based) | Turns the light in a glTF file into an environment texture |
| `needle_hull_effect` | [`extensions/NEEDLE_hull_effect/`](extensions/NEEDLE_hull_effect) | Ice, flames, outlines, force fields and more |
| `needle_mesh_impostor` | [`extensions/NEEDLE_mesh_impostor/`](extensions/NEEDLE_mesh_impostor) | Octahedral impostors |
| `needle_box_impostor` | [`extensions/NEEDLE_box_impostor/`](extensions/NEEDLE_box_impostor) | Box impostors |
| `needle_pixel_impostor` | [`extensions/NEEDLE_pixel_impostor/`](extensions/NEEDLE_pixel_impostor) | Voxel impostors |

The `NEEDLE_` packages are the Blood version of [@needle-tools/three-mesh-effects](https://www.npmjs.com/package/@needle-tools/three-mesh-effects). Call `expand()`, and the extension becomes ordinary meshes and materials. [`mesh-effects/`](mesh-effects) isn't an extension: it holds the shader code that they share.

## Edit glTF files

`gltf.open(file, external)` takes a GLB, or a .gltf with its buffers and images as `external`. Names follow the glTF specification: `g.meshes[0].primitives[0].material`, `g.materials[0].khr_materials_clearcoat`. Every reference has a type of its own, so the compiler catches an `AccessorId` where a `MaterialId` belongs.

| Function | What it does |
| --- | --- |
| `g.accessor_f32(id)`, `g.accessor_u32(id)`, `g.accessor_bytes(id)` | Reads the values of an accessor, also normalized and sparse ones |
| `g.buffer_view_bytes(id)` | Reads a buffer view |
| `g.add_accessor_f32(…)`, `g.add_indices(…)`, `g.add_buffer_view(…)`, `g.add_primitive(…)` | Adds data |
| `g.world_matrices(scene)` | Returns all nodes of a scene with their world matrices |
| `g.prune(kinds, allow_unknown)` | Removes everything that nothing refers to |
| `g.dedup(allow_unknown)` | Merges equal accessors, images, textures, samplers, materials and meshes |
| `g.remove(kind, indices, allow_unknown)` | Removes things, and whatever can't exist without them |
| `g.resample(tolerance)` | Removes keyframes that interpolation gives anyway |
| `g.to_glb()`, `g.to_gltf(uri)`, `g.to_json()` | Writes the file |

Indices stay correct when things move, including those in extensions and animation pointers.

Unknown extensions and `extras` are kept in `untyped` and written again unchanged. An unknown extension could refer to things by index, so `prune`, `dedup` and `remove` fail and name it. If you know that it's safe, list it in `allow_unknown`.

## Compress glTF files

| Function | What it does |
| --- | --- |
| `gltf_compress.compress(mut g, options)` | Compresses geometry with Draco or meshopt, and replaces images |
| `gltf_compress.decompress(mut g)` | Decodes all Draco and meshopt data, so that any glTF program can read the file |

| Codec | Triangles | Morph targets | Animations and skins | Best for |
| --- | --- | --- | --- | --- |
| `.Draco` | Draco | meshopt | Unchanged | Smallest files |
| `.Meshopt` | meshopt | meshopt | meshopt | Fastest loading |

`options.images` replaces images with PNG, JPEG, WebP, AVIF or KTX2 files that you have encoded. Textures get the extension that the new format needs. Whatever can't be compressed stays as it is, with a note in `g.notes`.

## Validate glTF files

`gltf_validate` uses the codes, severities and JSON pointers of the [Khronos validator](https://github.com/KhronosGroup/glTF-Validator). It also checks extensions that the original skips, and follows animation pointers to their target. To check the contents of Draco or meshopt data, decompress the file first.

```sh
blood run gltf_validate.try.main -- model.glb
```

## Draw glTF files

`gltf_load.build_gpu_scene(json)` turns the JSON of a glTF file into a GPU scene: nodes, draws, materials, textures, lights and animations as one list of 32-bit words. Upload it as a storage buffer, and shaders can read all of it by index. It also lists which bytes of the file belong on the GPU, so you never build objects in between.

[docs/gpu-scene.md](docs/gpu-scene.md) has the layout, an example, and how to add extensions of your own.

## Supported formats

Blood's own `image` package reads and writes ordinary JPEG and PNG pixels. `blood_jpeg` and `blood_png` stop before there are pixels, so a GPU can finish the work and the uncompressed image is never in memory.

| Format | In glTF | Decode to pixels or data | Decode for the GPU | Encode | Not supported |
| --- | --- | --- | --- | --- | --- |
| Draco | `KHR_draco_mesh_compression` | `blood_draco` | – | `blood_draco` | Triangle strips |
| meshopt | `EXT_meshopt_compression`, `KHR_meshopt_compression` | `blood_meshopt` | – | `blood_meshopt` | – |
| JPEG | Core | Blood's `image` | `blood_jpeg`: coefficients | Blood's `image` | 12-bit, lossless and arithmetic coding |
| PNG | Core | Blood's `image` | `blood_png`: rows | Blood's `image` | – |
| WebP | `EXT_texture_webp` | `blood_webp`: RGBA | `blood_webp`: YUV, if lossy without alpha | Lossless: Blood's `image` | Animations, lossy encoding |
| AVIF | `EXT_texture_avif` | `blood_avif`: RGBA, half floats | `blood_avif`: YUV and alpha | `blood_avif` | Animations, progressive layers |
| KTX2 | `KHR_texture_basisu` | `blood_ktx2` | `blood_ktx2` | `blood_ktx2`, from encoded blocks | Arrays, volumes |
| ↳ ETC1S | In KTX2 | RGBA | BC7, ETC2 | – | – |
| ↳ UASTC | In KTX2 | RGBA | BC7, ASTC | – | – |
| ↳ UASTC HDR 4x4, ASTC HDR 4x4, BC6H | In KTX2 | Half floats | BC6H, ASTC HDR, RGB9E5 | – | – |
| ↳ ETC2, EAC | In KTX2 | `blood_etc2` | Unchanged | `blood_etc2` | Signed EAC, 1-bit alpha |
| Radiance HDR | Environments | `blood_hdr`: floats, half floats | `blood_hdr`: RGBE rows | `blood_hdr` | – |
| OpenEXR | Environments | `blood_exr`: floats, half floats | `blood_exr`: chunks | `blood_exr` | Multi-part and deep files, encoding tiles |
| Zstandard | In KTX2 | `blood_zstd` | – | `blood_zstd` | – |
| deflate, zlib | In PNG, OpenEXR and KTX2 | `blood_deflate` | – | Blood's `std.compress` | – |

### Color profiles and gain maps

Decoders leave ICC profiles and gain maps alone: glTF requires that color profiles in textures are ignored. Use these packages for other images and for environments.

| | PNG | JPEG | WebP | AVIF | Not supported |
| --- | --- | --- | --- | --- | --- |
| ICC profiles, `blood_icc` | Read | Read, also CMYK | Read | Read | Perceptual intent, black point compensation |
| Gain maps, `blood_gain_map` | – | Read and write: ISO 21496-1, Ultra HDR. Read: Apple's older form | – | Read and write: ISO 21496-1 | HEIC |

Convert decoded pixels to sRGB:

```blood
fn to_srgb(file: [u8], mut pixels: [u8]) fails { blood_icc.Error } {
    blood_icc.Profile.of_image(file)?.rgba8_to_srgb8(mut pixels)?
}
```

Make the HDR image of an AVIF file with a gain map, as linear half floats:

```blood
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

`./build.sh` builds WebAssembly into `wasm/`. Name packages to build only those:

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
| `gain-map_write.wasm`, making and writing | 58 KB | 26 KB |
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

For a native library with a C interface:

```sh
blood build blood_draco.cabi --emit cdylib
```

The `cabi/` folder of a package lists its exported functions.

## Performance

| Package | Compared with | Speed |
| --- | --- | --: |
| `gltf_validate` | Khronos validator, on the glTF sample models | about 8× |
| `blood_draco`, decoding | Google's decoder, in the browser | about 3× |
| `blood_meshopt`, decoding | `meshoptimizer`, in the browser | 0.6 to 0.97× |

Measured on an M2 Max.

## Development

Blood is an early pre-release, and so is blood-3d-formats. You need Blood 0.0.30 on macOS or Linux. WebAssembly also needs `wasm-ld`, and on Linux clang and LLD 19 or newer.

```sh
blood check
blood test --release
./build.sh
```

[AGENTS.md](AGENTS.md) describes the repository and the generated files. If a file isn't read correctly, please open an issue and attach it.

## License

Copyright © 2026 Needle Tools GmbH. Open source under the [MIT License](LICENSE): free to use, fork and ship anywhere.

Parts of the code follow other projects and keep their licenses. [NOTICE.md](NOTICE.md) lists all of them, and what to include when you ship a program.

| Part | Follows | License |
| --- | --- | --- |
| [`draco/`](draco) | Draco | [Apache 2.0](draco/LICENSE) |
| [`materialx/`](materialx) | MaterialX, Open Shading Language | Apache 2.0, BSD 3-Clause |
| [`webp/`](webp) | libwebp | BSD 3-Clause |
| [`exr/`](exr) | OpenEXR | BSD 3-Clause |
| [`meshopt/`](meshopt) | meshoptimizer | MIT |

Programs that include [`avif/`](avif) must ship the AV1 patent license in [PATENTS.md](PATENTS.md).

Made by [Needle](https://needle.tools).
