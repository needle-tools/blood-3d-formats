# Formats and extensions

## Extensions

| | |
| --- | --- |
| Geometry | `KHR_draco_mesh_compression`, `EXT_meshopt_compression`, `KHR_meshopt_compression`, `KHR_mesh_quantization`, `EXT_mesh_gpu_instancing`, `KHR_gaussian_splatting` |
| Textures | `KHR_texture_basisu`, `EXT_texture_webp`, `KHR_texture_transform` |
| Materials | `KHR_materials_anisotropy`, `KHR_materials_clearcoat`, `KHR_materials_diffuse_transmission`, `KHR_materials_dispersion`, `KHR_materials_emissive_strength`, `KHR_materials_ior`, `KHR_materials_iridescence`, `KHR_materials_pbrSpecularGlossiness`, `KHR_materials_retroreflection`, `KHR_materials_sheen`, `KHR_materials_specular`, `KHR_materials_transmission`, `KHR_materials_unlit`, `KHR_materials_variants`, `KHR_materials_volume`, `KHR_materials_volume_scatter` |
| Scenes | `KHR_animation_pointer`, `KHR_lights_punctual`, `KHR_node_visibility`, `EXT_lights_image_based` |
| Effects | `NEEDLE_hull_effect`, `NEEDLE_mesh_impostor`, `NEEDLE_box_impostor`, `NEEDLE_pixel_impostor`. `NEEDLE_deformation_rig` loads, but only its clips play |
| Loading | `NEEDLE_progressive` |
| Accepted, without an effect | `KHR_node_hoverability`, `KHR_node_selectability`, `KHR_xmp_json_ld` |

`supportedExtensions()` returns the same list, with the ones that you have registered.

## Downloads

Code for special files is only downloaded when a file needs it.

| | Size | With gzip | For |
| --- | --: | --: | --- |
| `gltf.wasm` | 298 KB | 115 KB | Every file |
| `draco.wasm` | 163 KB | 62 KB | Draco |
| `meshopt.wasm` | 38 KB | 11 KB | meshopt |
| `ktx2.wasm` | 451 KB | 150 KB | KTX2 |
| `image-light.wasm` | 19 KB | 7 KB | Light that comes with a file |
| `splats.wasm` | 18 KB | 8 KB | Gaussian splats |
| `effects.wasm` | 458 KB | 186 KB | Effects and impostors |

## Compressed files

- **Draco:** the decoder gives exactly the same values as Google's. It only reads triangles, not strips. Large models can block the page for a moment, see [measurements.md](measurements.md#unpacking-geometry).
- **meshopt:** all modes and filters, written from the text of the extensions. If a file also has an uncompressed copy in a buffer of its own, that one isn't downloaded.
- **KTX2:** UASTC becomes ASTC without loss, or BC7. ETC1S becomes ETC2 or BC7. If a texture also has an image of another kind, the KTX2 file is used. HDR and cube maps only work for the lighting: UASTC HDR becomes BC6H, or stays as it is in WebGL where the device has ASTC HDR.

## Gaussian splats

Splats can stand between ordinary geometry, move with nodes and clips, and be placed with `model.matrix`. Those of all models in a picture are sorted together, on the GPU with WebGPU and on the main thread with WebGL 2.

- They look as the extension says: with light that depends on the direction up to degree 3, and without lighting, exposure or tone mapping.
- What is solid hides them. They always lie over glass and other transparent parts, also when they are further away.
- They cast no shadows and don't appear in glass and reflections.
- If one picture has clouds in both color spaces, all of them are blended in sRGB.
- A picture can have up to 16,777,216 splats, and each cloud counts in steps of 1,024. The rest is left out. A file whose splats don't fit into one buffer of the GPU doesn't load.
- Clouds with a kernel, projection or order that the extension doesn't define are drawn as points, and `model.notes` says so.

## What is missing

- `KHR_animation_pointer` can't animate what isn't drawn.
- A material with more than 14 textures loses the last ones in the list in `plan.blood`, and `model.notes` says so.
- `KHR_materials_volume_scatter` needs `KHR_materials_diffuse_transmission` and a volume with an attenuation distance. A texture for `multiscatterColor` isn't read. `KHR_materials_scatter`, which Khronos is working on instead, isn't read either.
- Light that comes through a material from behind isn't blocked by other things, except for shadows of the lights of a scene.
- On an iPad Pro M1, Safari sometimes ended its GPU process while FlightHelmet loaded right after stock three.js had loaded it several times. It didn't happen in the last 15 tries. `device.lost` tells you.

## Differences from three.js

blood-gltf follows the glTF specification where three.js r188 doesn't:

- Points and lines with normals are lit, and line loops are drawn.
- Anisotropy turns in the direction that the specification asks for.
- Morph targets move tangents too, and vertices can have eight joints.
- Rotations are made to have a length of 1 after every interpolation.
- Without tangents in the file, normal maps follow the transformed texture coordinates.
- An image used for both color and occlusion is read correctly for each.

With `KHR_materials_volume_scatter`, the scattered light has the color of `multiscatterColor` after many turns. Khronos' sample viewer takes it as the color after one turn, so its pictures are paler.
