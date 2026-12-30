# 🩸 blood-gltf

blood-gltf reads glTF files and everything that can be inside: compressed geometry, images, Gaussian splats, prefiltered light and MaterialX materials. It's a set of small packages in [Blood](https://github.com/anomalyco/blood), and each one also builds as WebAssembly or as a library for C. Use it when you write your own renderer, viewer or converter and need the data of a file in a form that a GPU takes.

## Usage

```sh
blood pkg add github:needle-tools/blood-gltf@v0.1.0 --name=blood_gltf --path=gltf
```

This program counts the triangles of a model:

```blood
namespace app

fn triangles(json: [u8]) -> u32 fails { blood_gltf.Bad } {
    let p = blood_gltf.plan(json)?
    let n = 0u32
    for i in 0..p[5].to_u64() { n += p[p[4].to_u64() + i * blood_gltf.DRAW + 26] / 3 }
    n
}

fn main() -> u8 needs { std.sys.Host } {
    let file = try { std.sys.Fs.read("model.gltf")? } catch { _ => return 1u8 }
    let n = try { triangles(file.view_of())? } catch { _ => return 2u8 }
    std.sys.Stdio.eprintln("$n triangles")
    0u8
}
```

`plan()` turns the JSON of a file into one list of numbers: nodes, draws, materials, textures, animations, and which bytes of the file the GPU needs. [docs/plan.md](docs/plan.md) describes it.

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

## Packages

Files and compression:

| Package | Folder | |
| --- | --- | --- |
| `blood_gltf` | [`gltf/`](gltf) | Reads the JSON. Programs can add extensions of their own |
| `blood_jpeg` | [`jpeg/`](jpeg) | Baseline and progressive JPEG, as coefficients for a GPU |
| `blood_png` | [`png/`](png) | The rows of PNG files |
| `blood_webp` | [`webp/`](webp) | Lossy and lossless WebP, with alpha |
| `blood_ktx2` | [`ktx2/`](ktx2) | KTX2 with UASTC, ETC1S, HDR, cube maps and prefiltered environments, as blocks for the GPU or as pixels |
| `blood_hdr` | [`hdr/`](hdr) | Radiance HDR |
| `blood_exr` | [`exr/`](exr) | OpenEXR |
| `blood_draco` | [`draco/`](draco) | `KHR_draco_mesh_compression`, with the same values as Google's decoder |
| `blood_meshopt` | [`meshopt/`](meshopt) | `EXT_meshopt_compression` and `KHR_meshopt_compression` |
| `blood_deflate` | [`deflate/`](deflate) | deflate and zlib, for PNG, OpenEXR and KTX2 |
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

`blood_gltf` itself reads the extensions that only add numbers or textures. The four `NEEDLE_` packages change the file: their `open()` replaces the extension with meshes and materials. They share [`gltf-edit/`](gltf-edit), which you can use for extensions of your own.

Add a package with its own `--name` and `--path`, and Blood also adds what it needs. None of them can access files or the network.

## WebAssembly and C

Most folders have a `cabi` package that exports their functions. `./build.sh` builds these as WebAssembly to `wasm/`, or only the ones you name: `./build.sh wasm ktx2 draco`.

| | Size | With gzip |
| --- | --: | --: |
| `gltf.wasm` | 298 KB | 116 KB |
| `ktx2.wasm` | 279 KB | 95 KB |
| `draco.wasm` | 163 KB | 62 KB |
| `webp.wasm` | 159 KB | 55 KB |
| `jpeg.wasm` | 50 KB | 19 KB |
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

- Draco files can hold triangles, but no strips.
- 12-bit, lossless and arithmetic coded JPEGs aren't read.
- OpenEXR files with tiles, several parts or the compressions PXR24, B44 and DWA aren't read.
- The layout of the plan can change between versions. Word 0 is its version.
- MaterialX materials become numbers and code for the shader of [blood-renderer](docs/plan.md#who-uses-it). Other shaders need the same names.

Blood is an early pre-release, and so is blood-gltf. Pin the version of the compiler.

## Development

You need Blood 0.0.19, and `wasm-ld` for WebAssembly.

```sh
blood check
blood test --release
./build.sh
```

If a file isn't read correctly, please open an issue and attach it.

## License

[MIT](LICENSE), © Needle Tools GmbH, with these exceptions: [`draco/`](draco) follows Google's Draco and has its [Apache 2.0 license](draco/LICENSE), [`materialx/`](materialx) contains definitions from MaterialX (Apache 2.0) and noise from Open Shading Language (BSD), and the WebP decoder in [`webp/`](webp) follows libwebp (BSD). [NOTICE.md](NOTICE.md) names everything that comes from others.
