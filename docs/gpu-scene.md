# GPU scene

A GPU scene is a whole glTF scene as one list of 32-bit words: nodes, draws, materials, textures, lights and animations. Upload it as a storage buffer, and shaders read everything by index. There are no objects to build and no uniforms to update for each mesh.

`gltf_load.build_gpu_scene(json)` makes one from the JSON of a glTF file. It doesn't read the binary data. It lists which bytes of the file the GPU needs, and your program copies them into a second buffer, the geometry buffer.

The layout can change between versions. Word 0 is its version, `VERSION`.

## Example

Count the triangles of a scene:

```blood
fn count_triangles(json: [u8]) -> u32 fails { gltf_load.Error } {
    let scene = gltf_load.build_gpu_scene(json)?
    let first_draw = scene[4].to_u64()
    let triangles = 0u32
    for i in 0..scene[5].to_u64() { triangles += scene[first_draw + i * gltf_load.DRAW_WORDS + 26] / 3 }
    triangles
}
```

| Parameter | |
| --- | --- |
| `json` | A `.gltf` file, or the JSON chunk of a `.glb` |
| `variant` | One of the file's material variants, from 0. Optional |
| `scene` | One of the file's scenes, from 0. Without it, the default scene |
| `more` | Extensions of your own, see [below](#extensions-of-your-own) |
| `sun` | An additional directional light: direction towards it, and its intensity |

| Error | |
| --- | --- |
| `InvalidJson` | The JSON can't be parsed |
| `UnsupportedVersion` | The file isn't glTF 2.0 |
| `NoScene` | There is nothing to draw |
| `UnsupportedExtension` | The file requires an unknown extension. The error has its name |

Decode Draco and meshopt data first, with `gltf_compress.decompress()`, or with `blood_draco` and `blood_meshopt`. Files that still require these extensions give an error.

## Header

The header has 56 words (`HEADER_WORDS`). Most come in pairs: the first word of a list, and its number of entries.

| Words | List | Words of an entry |
| --- | --- | --- |
| 2, 3 | Nodes: a matrix each, column by column | 16 |
| 4, 5 | Draws | 32 (`DRAW_WORDS`) |
| 6, 7 | Materials. The last one is for parts without a material | 256 (`MATERIAL_WORDS`) |
| 8, 9 | Textures: image, sampler | 2 |
| 10, 11 | Images: buffer or `NONE`, first byte, bytes, flags (1 sRGB, 2 alpha is read, 4 only red is read), then where the URI is in the text and its length | 6 |
| 12, 13 | Bytes of the file that the GPU needs: buffer, first byte, bytes, where they go in the geometry buffer | 4 |
| 14, 15 | Indices that the host has to widen or unroll | 6 |
| 16, 17 | Joints of skins: numbers of nodes | 1 |
| 18, 19 | Morph targets | 8 |
| 20, 21 | URIs of the buffers in the text: first byte, bytes | 2 |
| 22, 23 | Text in UTF-8. The second word counts bytes | |
| 33, 34 | Lights | 16 |
| 35, 36 | Draw and node of every instance | 2 |
| 37, 38 | Meshes with instances | 18 |
| 39, 40 | Sparse accessors that the host has to put together | 13 |
| 43, 44 | Cameras | 8 (`CAMERA_WORDS`) |
| 46, 47 | Names of variants in the text: first byte, bytes | 2 |
| 49, 50 | Names of scenes in the text | 2 |
| 52, 53 | Clouds of Gaussian splats | 88 (`SPLATS_WORDS`) |

| Word | |
| --- | --- |
| 1 | Length of the GPU scene in words |
| 24 to 29 | Box around everything, as floats: smallest x, y and z, then the largest |
| 30 | Notes about what couldn't be loaded, one bit each: the `NOTE_` constants, such as `NOTE_DAMAGED` |
| 31 | Bytes of geometry |
| 32 | The same with widened and unrolled indices behind them |
| 41 | 0, or the first word of the table for animations, see [animation.blood](../gltf-load/animation.blood) |
| 42 | First word of the boxes of the draws, 8 words each |
| 45 | 0, or the first word of a list that says which nodes are visible |
| 48 | 0, or the first word of the light that comes with the file (`IMAGE_LIGHT_WORDS`) |
| 51 | Number of this scene, or `NONE` |
| 54 | 0, or the first word of a list that says where in the file the draws come from, for extensions that replace parts later |

## Draws

| Words | |
| --- | --- |
| 0 | Node |
| 1 | Material |
| 2 | Flags, such as `HIDDEN` |
| 3 | First joint, or `NONE` |
| 4 to 19 | Position, normal, tangent, two sets of texture coordinates, color, joints and weights, with two words each: first word in the geometry or `NONE`, and the format |
| 20 | First word of the inverse bind matrices, or `NONE` |
| 21, 22 | First morph target, and how many |
| 23 | Joints |
| 24 | Indices: 0 none, 1 with 16 bits, 2 with 32 bits |
| 25, 26 | First index, and how many indices or vertices |
| 27 | Primitives, as glTF numbers them |
| 28 to 30 | Middle of the box, as floats, for sorting |
| 31 | 0, or the mesh with instances that it shows, from 1 |

A format is the stride in words, values << 8, component type - 5120 << 12, and 1 << 16 if whole numbers stand for 0 to 1 or -1 to 1.

[gpu_scene.blood](../gltf-load/gpu_scene.blood) describes the entries of the other lists next to the functions that write them.

## Extensions of your own

[extensions.blood](../gltf-load/extensions.blood) has one list of all extensions, `known_extensions()`. Pass your own as `more`:

```blood
let mine = gltf_load.Extension { name: "MY_colors", numbers: [gltf_load.MaterialNumber { key: "color", word: 0, count: 4, default: 1.0 }] }
let scene = gltf_load.build_gpu_scene(json, .None, .None, [mine])?
```

This one reads four numbers from `MY_colors.color` into the base color of a material. An extension with the name of a built-in one replaces it.

## Other languages

`gltf-load.wasm` exports `gltf_build_gpu_scene` and `gltf_known_extensions`, and `blood build gltf_load.cabi --emit cdylib` makes a native library with the same functions. [cabi.blood](../gltf-load/cabi/cabi.blood) describes their parameters.

## Who uses it

blood-3d-renderer draws from this list on the GPU and on the CPU, and in browsers.
