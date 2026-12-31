# The plan

`gltf_plan.plan(json)` turns the JSON of a glTF 2.0 file into one list of 32-bit words. It doesn't read any binary data. Your program copies the bytes that the plan lists into one GPU buffer, and draws and shaders refer to words of that buffer.

The layout can change between versions. Word 0 is the version, `VERSION`.

## Example

```blood
fn count(json: [u8]) -> u32 fails { gltf_plan.Bad } {
    let p = gltf_plan.plan(json)?
    let triangles = 0u32
    for i in 0..p[5].to_u64() { triangles += p[p[4].to_u64() + i * gltf_plan.DRAW + 26] / 3 }
    triangles
}
```

- `json` is a `.gltf` file or the JSON chunk of a `.glb`.
- `Bad` says why there is no plan: `Json`, `Version`, `NoScene`, or `Needs` with the name of an extension that the file requires and that isn't known.
- The second argument chooses a variant, the third a scene, both starting at 0.
- Unpack Draco and meshopt data first, with `blood_draco` and `blood_meshopt`, and change the JSON so that it describes the result. `plan()` refuses files that still require these extensions.

## Head

The head has 56 words (`HEAD`). Most of them come in pairs: the first word of a list, and how many entries it has.

| Words | List | Words of an entry |
| --- | --- | --- |
| 2, 3 | Nodes: a matrix each, column by column | 16 |
| 4, 5 | Draws | 32 (`DRAW`) |
| 6, 7 | Materials. The last one is for parts without a material | 256 (`MATERIAL`) |
| 8, 9 | Textures: image, sampler | 2 |
| 10, 11 | Images: buffer or `NONE`, first byte, bytes, flags (1 sRGB, 2 alpha is read, 4 only red is read), then where the URI is in the text and its length | 6 |
| 12, 13 | Bytes of the file that the GPU needs: buffer, first byte, bytes, where they go in the GPU buffer | 4 |
| 14, 15 | Indices that the host has to widen or unroll | 6 |
| 16, 17 | Joints of skins: numbers of nodes | 1 |
| 18, 19 | Morph targets | 8 |
| 20, 21 | URIs of the buffers in the text: first byte, bytes | 2 |
| 22, 23 | Text in UTF-8. The second word counts bytes | |
| 33, 34 | Lights | 16 |
| 35, 36 | Draw and node of every instance | 2 |
| 37, 38 | Meshes with instances | 18 |
| 39, 40 | Sparse accessors that the host has to put together | 13 |
| 43, 44 | Cameras | 8 (`CAMERA`) |
| 46, 47 | Names of variants in the text: first byte, bytes | 2 |
| 49, 50 | Names of scenes in the text | 2 |
| 52, 53 | Clouds of Gaussian splats | 88 (`CLOUD`) |

| Word | |
| --- | --- |
| 1 | Words of the plan |
| 24 to 29 | Box around everything, as floats: smallest x, y and z, then the largest |
| 30 | Notes: what the file asks for and doesn't get. One bit each, such as `BROKEN` |
| 31 | Bytes of geometry |
| 32 | The same with widened and unrolled indices behind them |
| 41 | 0, or the first word of the table for animations, see [animation.blood](../gltf-plan/animation.blood) |
| 42 | First word of the boxes of the draws, 8 words each |
| 45 | 0, or the first word of a list that says which nodes are visible |
| 48 | 0, or the first word of the light that comes with the file (`IMAGE_LIGHT`) |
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

[plan.blood](../gltf-plan/plan.blood) describes the entries of the other lists next to the functions that write them.

## Extensions of your own

[extensions.blood](../gltf-plan/extensions.blood) has one list of all extensions, `known()`. The rest of the package doesn't know their names. Programs pass their own as the last argument of `plan()`:

```blood
let mine = gltf_plan.Extension { name: "MY_colors", numbers: [gltf_plan.Number { key: "color", word: 0, many: 4, usual: 1.0 }] }
let p = gltf_plan.plan(json, .None, .None, [mine])?
```

An extension with the name of a known one takes its place.

## Other languages

`gltf-plan.wasm` exports `gltf_plan` and `gltf_extensions`, and `blood build gltf_plan.cabi --emit cdylib` makes a native library with the same functions. [cabi.blood](../gltf-plan/cabi/cabi.blood) says what they take and return.

## Who uses it

blood-renderer draws from this list on the GPU and on the CPU, and in browsers.
