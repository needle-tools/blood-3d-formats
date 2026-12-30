# 🩸 blood-gltf

blood-gltf reads glTF files and everything that can be inside: compressed geometry, images, Gaussian splats, prefiltered light and MaterialX materials. It's a set of small packages in [Blood](https://github.com/anomalyco/blood), and each one also builds as WebAssembly or as a library for C. Use it when you write your own renderer, viewer or converter and need the data of a file in a form that a GPU takes.

## Usage

```sh
blood pkg add github:<owner>/blood-gltf@<tag> --name=blood_gltf --path=gltf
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

| Package | Folder | |
| --- | --- | --- |
| `blood_gltf` | [`gltf/`](gltf) | Reads the JSON. Programs can add extensions of their own |
| `blood_images` | [`images/`](images) | JPEG, PNG, WebP, Radiance HDR and OpenEXR |
| `blood_ktx2` | [`ktx2/`](ktx2) | KTX2 with UASTC, ETC1S, HDR, cube maps and prefiltered environments, as blocks for the GPU or as pixels |
| `blood_draco` | [`draco/`](draco) | `KHR_draco_mesh_compression`, with the same values as Google's decoder |
| `blood_meshopt` | [`meshopt/`](meshopt) | `EXT_meshopt_compression` and `KHR_meshopt_compression` |
| `blood_splats` | [`splats/`](splats) | Packs and sorts Gaussian splats (`KHR_gaussian_splatting`) |
| `blood_image_light` | [`image-light/`](image-light) | Makes lighting from `EXT_lights_image_based` |
| `materialx` | [`materialx/`](materialx) | Turns MaterialX materials into numbers and WGSL |
| `blood_effects` | [`effects/`](effects) | Meshes and shaders for `NEEDLE_hull_effect` and Needle's impostors |

Add one with its own `--name` and `--path`. None of them can access files or the network. `blood_ktx2` also adds `blood_images`, and `blood_effects` adds `materialx`. The others stand alone.

`blood_images` does the part of the work that needs a CPU. WebP files come out as pixels. For JPEG files it gives you the coefficients, so that a GPU can do the rest.

## WebAssembly and C

Every folder except `materialx/` has a `cabi` package that exports its functions. `./build.sh` builds them as WebAssembly to `wasm/`, or only the ones you name: `./build.sh wasm ktx2 draco`.

| | Size | With gzip |
| --- | --: | --: |
| `gltf.wasm` | 307 KB | 118 KB |
| `images.wasm` | 242 KB | 91 KB |
| `ktx2.wasm` | 279 KB | 95 KB |
| `draco.wasm` | 164 KB | 62 KB |
| `meshopt.wasm` | 38 KB | 11 KB |
| `splats.wasm` | 18 KB | 8 KB |
| `image-light.wasm` | 19 KB | 7 KB |
| `effects.wasm` | 505 KB | 205 KB |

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

[MIT](LICENSE), © Needle Tools GmbH, with these exceptions: [`draco/`](draco) follows Google's Draco and has its [Apache 2.0 license](draco/LICENSE), [`materialx/`](materialx) contains definitions from MaterialX (Apache 2.0) and noise from Open Shading Language (BSD), and the WebP decoder in [`images/`](images) follows libwebp (BSD). [NOTICE.md](NOTICE.md) names everything that comes from others.
