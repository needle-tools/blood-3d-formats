# 🩸 blood-3d-formats

blood-3d-formats reads and writes glTF files and everything that can be inside: compressed geometry, images, Gaussian splats, prefiltered light and MaterialX materials. It's a set of small packages in [Blood](https://github.com/anomalyco/blood), and each one also builds as WebAssembly or as a library for C. Use it when you write your own renderer, viewer or converter and need the data of a file in a form that a GPU takes.

## Usage

```sh
blood pkg add github:needle-tools/blood-3d-formats@v0.1.0 --name=gltf --path=gltf
```

This program makes every material of a model rough, removes what nothing uses, and writes it again:

```blood
namespace app

fn rough(file: [u8]) -> Vec<u8> fails { gltf.Bad, gltf.Unknown } {
    let g = gltf.open(file, [])?
    for i in 0..g.materials.len() {
        let p = g.materials[i].pbr_metallic_roughness ?? gltf.PbrMetallicRoughness {}
        g.materials[i].pbr_metallic_roughness = .Some(gltf.PbrMetallicRoughness { roughness_factor: 1.0, ..p })
    }
    g.prune(gltf.KINDS, [])?
    g.glb()
}

fn main() -> u8 needs { std.sys.Host } {
    try { std.sys.Fs.write("rough.glb", rough(std.sys.Fs.read("model.glb")?)?)?; 0u8 } catch { _ => 1u8 }
}
```

[Changing files](#changing-files) shows what else you can do with a model.

This turns a KTX2 file into BC7 blocks:

```blood
fn blocks(file: [u8]) -> Option<Vec<u8>> {
    let k = blood_ktx2.NO_KTX2
    if blood_ktx2.ktx2_info(file, mut k) != blood_ktx2.GOOD { return .None }
    let size: u64 = 0
    for l in 0..k.levels { size += blood_ktx2.ktx2_level_size(k, l, blood_ktx2.BC7) }
    let out = Vec.filled(size, 0u8)
    if blood_ktx2.ktx2_levels(file, 0, k.levels, blood_ktx2.BC7, true, true, mut out) != blood_ktx2.GOOD { return .None }
    .Some(out)
}
```

This makes a smaller GLB, with its geometry in Draco:

```blood
fn smaller(file: [u8]) -> Vec<u8> needs { std.tasks.Tasks } fails { gltf.Bad, gltf_compress.Bad } {
    let g = gltf.open(file, [])?
    gltf_compress.compress(mut g, gltf_compress.How {})?
    g.glb()
}
```

## Packages

Files and compression:

| Package | Folder | |
| --- | --- | --- |
| `gltf` | [`gltf/`](gltf) | Whole glTF files as typed data, to read, change and write. Knows 51 extensions, and keeps all others |
| `gltf_validate` | [`gltf-validate/`](gltf-validate) | Finds mistakes in glTF files, with the codes of the Khronos validator |
| `gltf_compress` | [`gltf-compress/`](gltf-compress) | Compresses geometry and animations with Draco or meshopt, and decompresses them. Swaps pictures |
| `gltf_load` | [`gltf-load/`](gltf-load) | The fastest way from a file to a renderer: only what a GPU needs, as one list of numbers. Programs can add extensions of their own |
| `blood_jpeg` | [`jpeg/`](jpeg) | Baseline and progressive JPEG, as coefficients for a GPU |
| `blood_png` | [`png/`](png) | The rows of PNG files |
| `blood_webp` | [`webp/`](webp) | Lossy and lossless WebP, with alpha |
| `blood_avif` | [`avif/`](avif) | AVIF with 8, 10 or 12 bits, HDR, alpha and lossless, in both directions. Reads planes for a GPU, bytes or linear half floats |
| `blood_ktx2` | [`ktx2/`](ktx2) | KTX2 with UASTC, ETC1S, HDR, cube maps and prefiltered environments, as blocks for the GPU or as pixels. Also writes KTX2 files |
| `blood_hdr` | [`hdr/`](hdr) | Radiance HDR: scan lines for a GPU, or whole files as floats or half floats, in both directions |
| `blood_exr` | [`exr/`](exr) | OpenEXR: single chunks, or whole files with scan lines or tiles in every compression, as floats or half floats. Writes scan lines in the same compressions |
| `blood_etc2` | [`etc2/`](etc2) | ETC2 and EAC textures: blocks from pixels and back, as RGB, RGBA, R11 and RG11 |
| `blood_draco` | [`draco/`](draco) | `KHR_draco_mesh_compression`: an encoder, and a decoder that gives the same values as Google's |
| `blood_meshopt` | [`meshopt/`](meshopt) | `EXT_meshopt_compression` and `KHR_meshopt_compression`, in both directions |
| `blood_deflate` | [`deflate/`](deflate) | deflate and zlib, for PNG, OpenEXR and KTX2 |
| `blood_zstd` | [`zstd/`](zstd) | Zstandard, in both directions. KTX2 files use it |
| `materialx` | [`materialx/`](materialx) | Turns MaterialX materials into numbers and WGSL |

glTF extensions, in folders with their names:

| Package | Folder | |
| --- | --- | --- |
| `blood_splats` | [`KHR_gaussian_splatting/`](KHR_gaussian_splatting) | Packs and sorts Gaussian splats |
| `blood_image_light` | [`EXT_lights_image_based/`](EXT_lights_image_based) | Makes lighting from cube maps |
| `needle_hull_effect` | [`NEEDLE_hull_effect/`](NEEDLE_hull_effect) | Ice, flames, outlines and nine other effects |
| `needle_mesh_impostor` | [`NEEDLE_mesh_impostor/`](NEEDLE_mesh_impostor) | Octahedral impostors |
| `needle_box_impostor` | [`NEEDLE_box_impostor/`](NEEDLE_box_impostor) | Boxes with pictures |
| `needle_pixel_impostor` | [`NEEDLE_pixel_impostor/`](NEEDLE_pixel_impostor) | Voxels |

`gltf_load` itself reads the extensions that only add numbers or textures. The four `NEEDLE_` packages change the file: their `open()` replaces the extension with meshes and materials. What they share is in [`NEEDLE_look/`](NEEDLE_look).

Add a package with its own `--name` and `--path`, and Blood also adds what it needs. None of them can access files or the network.

## Formats

For ordinary pixels, use Blood's own `image` package: it reads and writes JPEG and PNG. The JPEG and PNG packages here do another job. They stop before there are pixels, so a GPU can finish the work and the whole uncompressed picture is never in memory.

| Format | Where glTF uses it | To pixels or plain data | For the GPU | Write | Not covered |
| --- | --- | --- | --- | --- | --- |
| Draco | `KHR_draco_mesh_compression` | `blood_draco` | | `blood_draco` | Triangle strips |
| meshopt | `EXT_meshopt_compression`, `KHR_meshopt_compression` | `blood_meshopt` | | `blood_meshopt` | |
| JPEG | Core | Blood's `image` | `blood_jpeg`: coefficients | Blood's `image` | 12-bit, lossless and arithmetic coding |
| PNG | Core | Blood's `image` | `blood_png`: rows | Blood's `image` | |
| WebP | `EXT_texture_webp` | `blood_webp`: RGBA | `blood_webp`: Y, U and V if lossy without alpha | Lossless: Blood's `image`. Lossy: no package here | Animations |
| AVIF | `EXT_texture_avif` | `blood_avif`: RGBA, half floats | `blood_avif`: Y, U, V and alpha | `blood_avif` | Animations, gain maps, layers predicted from other layers |
| KTX2 | `KHR_texture_basisu` | `blood_ktx2` | `blood_ktx2`: BC7, ASTC, ETC2, BC6H, RGB9E5 | `blood_ktx2`, from finished blocks | Arrays, volumes |
| ↳ ETC1S | in KTX2 | RGBA | BC7, ETC2 | – | |
| ↳ UASTC | in KTX2 | RGBA | BC7, ASTC | – | |
| ↳ HDR: UASTC HDR and ASTC HDR 4x4, BC6H | in KTX2 | Half floats | BC6H, ASTC HDR, RGB9E5 | – | |
| ↳ ETC2, EAC | in KTX2 | `blood_etc2` | As it is | `blood_etc2` | Signed EAC, 1-bit alpha |
| Radiance HDR | Environments, outside glTF | `blood_hdr`: floats, half floats | `blood_hdr`: RGBE rows | `blood_hdr` | |
| OpenEXR | Environments, outside glTF | `blood_exr`: floats, half floats | `blood_exr`: single chunks | `blood_exr` | Several parts, deep pixels. Writing tiles |
| Zstandard | in KTX2 | `blood_zstd` | | `blood_zstd` | |
| deflate, zlib | in PNG, OpenEXR and KTX2 | `blood_deflate` | | Blood's `std.compress` | |

– means that there's no encoder here.

## Changing files

`gltf.open(file, sides)` takes a GLB, or a .gltf with its buffers and pictures as `sides`. You get a `Gltf` with the names of the specification: `g.meshes[0].primitives[0].material`, `g.materials[0].khr_materials_clearcoat`. The types come from Khronos' schemas. Each reference has its own type, so an `AccessorId` can't end up where a `MaterialId` belongs.

Extensions and `extras` that the package doesn't know stay in the file as they are, in `more`.

| | |
| --- | --- |
| `g.reals(id)`, `g.wholes(id)`, `g.raw(id)` | The numbers of an accessor, also if they're normalized or sparse |
| `g.add_reals(…)`, `g.add_indices(…)`, `g.add_view(…)` | New data |
| `g.prune(kinds, known)` | Removes everything that nothing refers to |
| `g.join(known)` | Keeps one of the things that are the same: accessors, images, textures, materials, meshes |
| `g.remove(kind, list, known)` | Removes things, and what can't be there without them |
| `g.resample(close)` | Removes keyframes that lie on the line between their neighbours |
| `g.glb()`, `g.gltf(uri)` | Writes a GLB, or JSON and a buffer |

All other references get their new numbers, also those in extensions and animation pointers. An extension that the package doesn't know could count on the old ones, so these functions then fail with its name. If you know that it's safe, put the name into `known`.

`gltf_compress` makes files smaller:

| | |
| --- | --- |
| `gltf_compress.compress(mut g, how)` | Compresses triangles, and swaps pictures. `how.meshes` is `Draco`, `Meshopt` or nothing |
| `gltf_compress.decompress(mut g)` | Turns Draco and meshopt back into plain data, for programs that can't read them |

Draco makes the smallest files. Meshopt unpacks several times faster and also packs morph targets, animations and skins, so with `Draco` these use meshopt. `How` also has the precision of each kind of attribute.

Pictures come from your program, already compressed: `how.pictures` takes PNG, JPEG, WebP, AVIF and KTX2 files, and textures get the extension that they need. `blood_ktx2.ktx2_write()` puts blocks that you have into a KTX2 file, with Zstandard if you like.

What `compress()` had to leave alone is in `g.notes`.

## Checking files

```blood
fn errors(file: [u8]) -> u64 { gltf_validate.validate(file, [], gltf_validate.How {}).errors }
```

`gltf_validate` has all 169 codes of the [Khronos validator](https://github.com/KhronosGroup/glTF-Validator), with the same severities and JSON pointers. It also checks the extensions that `gltf` knows, where the original only says that it doesn't support them, and follows animation pointers to their target. On the glTF sample models it's about 8 times as fast.

It doesn't decode what Draco or meshopt has packed, and of `KHR_interactivity` it only checks the form.

`blood run gltf_validate.try.main -- model.glb` prints the issues as JSON.

## Drawing files

`gltf_load.plan(json)` turns the JSON of a file into one list of numbers: nodes, draws, materials, textures, animations, and which bytes of the file the GPU needs. [docs/plan.md](docs/plan.md) describes it.

## WebAssembly and C

Most folders have a `cabi` package that exports their functions. `./build.sh` builds these as WebAssembly to `wasm/`, or only the ones you name: `./build.sh wasm ktx2 draco`.

| | Size | With gzip |
| --- | --: | --: |
| `avif.wasm`, reads | 452 KB | 177 KB |
| `avif_write.wasm`, writes | 417 KB | 163 KB |
| `gltf-load.wasm` | 308 KB | 118 KB |
| `ktx2.wasm` | 279 KB | 95 KB |
| `draco.wasm` | 164 KB | 62 KB |
| `webp.wasm` | 148 KB | 53 KB |
| `jpeg.wasm` | 50 KB | 19 KB |
| `etc2.wasm` | 47 KB | 15 KB |
| `meshopt.wasm` | 38 KB | 11 KB |
| `png.wasm` | 29 KB | 12 KB |
| `exr.wasm` | 22 KB | 9 KB |
| `deflate.wasm` | 16 KB | 7 KB |
| `hdr.wasm` | 7 KB | 3 KB |
| `EXT_lights_image_based.wasm` | 19 KB | 7 KB |
| `KHR_gaussian_splatting.wasm` | 18 KB | 8 KB |

For a native library: `blood build blood_draco.cabi --emit cdylib`.

## Speed

On an M2 Max, in the browser:

| | |
| :-- | :-- |
| meshopt | 1 to 3 GB of geometry per second, 60 to 97% of the speed of the `meshoptimizer` package |
| Draco | About three times as fast as Google's decoder. The geometry of A Beautiful Game takes about 13 ms |

## Limits

- `blood_avif` finds ICC profiles but doesn't apply them.
- Draco files can hold triangles, but no strips.
- `ktx2_write()` doesn't encode pixels: it takes finished BC7, ASTC, ETC2, UASTC, ETC1S or BC6H data. `blood_etc2` makes the ETC2 blocks.
- `compress()` only compresses triangles, and rounds their numbers to the precision in `How`.
- OpenEXR files with several parts or deep pixels aren't read, nor those without channels named R, G and B. `exr.wasm` only decodes single chunks, without PXR24, B44 and DWA.
- The layout of the plan can change between versions. Word 0 is its version.
- MaterialX materials become numbers and code for the shader of [blood-renderer](docs/plan.md#who-uses-it). Other shaders need the same names.

Blood is an early pre-release, and so is blood-3d-formats. Pin the version of the compiler.

## Development

You need Blood 0.0.19, and `wasm-ld` for WebAssembly.

```sh
blood check
blood test --release
./build.sh
```

`gltf/types.blood` and `gltf-validate/table.blood` are made from Khronos' schemas, see [AGENTS.md](AGENTS.md).

If a file isn't read correctly, please open an issue and attach it.

## License

[MIT](LICENSE), © Needle Tools GmbH, with these exceptions: [`draco/`](draco) follows Google's Draco and has its [Apache 2.0 license](draco/LICENSE), [`materialx/`](materialx) contains definitions from MaterialX (Apache 2.0) and noise from Open Shading Language (BSD), and the WebP decoder in [`webp/`](webp) follows libwebp (BSD). The AV1 patent license in [PATENTS.md](PATENTS.md) has to go with every program that contains [`avif/`](avif). [NOTICE.md](NOTICE.md) names everything that comes from others.
