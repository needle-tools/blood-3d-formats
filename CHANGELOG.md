# Changelog

## 2026-12-29 – Lamps on a Pixel 7a

### Fixed

- Lamps no longer look black on a Pixel 7a (Mali-G710) with WebGPU. Its graphics driver compiles one of our shaders wrongly, so we now write it differently.

## 2026-12-28 – Better meshes while you look, and extensions of your own

### Added

- Files with `NEEDLE_progressive` start small and get better meshes and textures while they are on screen, as far as their size in the picture needs it. `model.onchange` tells you when to draw again, and `model.loading` how many files are on their way.
- Needle's hull effects (`NEEDLE_hull_effect`) and octahedral, box and pixel impostors (`NEEDLE_mesh_impostor`, `NEEDLE_box_impostor`, `NEEDLE_pixel_impostor`).
- Extensions of your own can bring a shader for pixels and vertices, and see the time.
- `registerExtension()` adds an extension of glTF to all renderers, or replaces one. Files may require it from then on.
- `supportedExtensions()` lists every extension that a file may require.
- In Blood, `plan()` takes extensions as well. An `Extension` lists the numbers and textures of a material, and can have functions for nodes, parts, animations and more.

### Changed

- Velvet and other cloth (`KHR_materials_sheen`) is brighter and closer to the glTF specification in light from an environment map. It no longer looks the same as in three.js, which uses a simpler formula.
- A missing file with compressed geometry is reported as missing, not as damaged.

## 2026-12-27 – Gaussian splats

### Added

- Gaussian splats (`KHR_gaussian_splatting`), with WebGPU and WebGL 2. They can stand between ordinary models, move with clips, and have light that depends on the direction. WebGPU sorts them on the GPU, so you can turn a cloud of a million splats smoothly.
- `blood_splats`, a Blood package that packs splats and sorts them where a GPU can't.
- Safety vests and road signs shine back at the light (`KHR_materials_retroreflection`). Clips can animate it.

### Changed

- Materials have 256 words in the plan, and room for 20 textures.

## 2026-12-26 – Unusual files look right

### Added

- `load(url, { scene })` chooses one of several scenes in a file. Only its textures are loaded.
- `toneMapping: "none"` keeps colors as they are.
- Morph targets can change vertex colors and texture coordinates.
- Clips can move nodes that are placed with a matrix.

### Changed

- A file that requires an unknown extension or a newer version of glTF is refused, and the error names the extension. Before, it loaded with a note, and what you saw could be wrong.
- Images that are larger than the GPU allows are drawn smaller. The material used to be white.

### Fixed

- Fixed instances with a negative scale, which were invisible.
- Fixed characters with a mirrored skeleton, which were inside out.
- Fixed materials that use other sets of texture coordinates than the first two. Any two sets of a file work now.
- Fixed skins whose weights don't add up to 1, so they are lit correctly.
- Fixed animations with rotations in 8 bits, with two keys at the same time, and with broken numbers.
- Fixed parts that are far away from the origin of their parent, which ended up a little off.
- Fixed objects with a scale of 0 in one direction, which were black.
- Fixed black pixels from very bright light, and black glass with an index of refraction of 0.
- Fixed small damaged files that could take gigabytes of memory.
- Fixed files with a byte order mark, with whole numbers written as `9.0`, or with other bytes after the end of a `.glb`. They open now.

## 2026-12-26 – Up to twice as fast, with a Draco decoder of our own

### Added

- Draco files open without Google's decoder. `blood_draco`, written in Blood, gives exactly the same values in about a third of the time.
- KTX2 textures (`KHR_texture_basisu`), with UASTC and ETC1S.
- Leaves and lampshades let light through (`KHR_materials_diffuse_transmission`), skin and wax scatter it inside (`KHR_materials_volume_scatter`), and glass splits it into colors (`KHR_materials_dispersion`). Clips can animate all of it.
- Older files with `KHR_materials_pbrSpecularGlossiness` have their real materials.
- `model.cameras` lists the cameras of a file, also while a clip moves them.
- `load(url, { variant })` chooses a variant of the file, such as another color of a shoe. Only its textures are loaded.
- `renderer.loadLighting(model)` uses the light that a file brings (`EXT_lights_image_based`).
- `KHR_node_visibility` hides parts, and clips can show them.
- Clips can change the weights of a mesh.
- `model.settled` tells you when the fastest shaders are in use.

### Changed

- Models with many triangles are drawn about twice as fast. A picture of A Beautiful Game takes 0.48 ms instead of 0.94 on an M2 Max.

### Removed

- The `draco` option of `createRenderer()`. You don't need it any more.

## 2026-12-25 – Scenes, shadows and WebGL 2

### Added

- WebGL 2 in browsers without WebGPU, with the same picture. Pass a canvas instead of a device: `createRenderer(canvas)`. The shaders are translated on the device, so there is only one version of them.
- Directional, point and spot lights with shadows, for all models of a picture. Pass `lights: true` to `createRenderer()`.
- A floor that is only visible where a shadow falls on it, so that products stand on the background of your page.
- A scene graph. Models, lights and cameras can be put into each other, and parts of a glTF file can be moved and hidden by name.
- Several models in one picture: `render([table, chair], …)`. `model.matrix` puts each one in its place, also while it's animated.
- `model.clone()` shows the same model several times without loading it again.
- Files with meshopt compression. `blood_meshopt`, the decoder, is written in Blood from the text of the extensions.
- Files with Draco compression, if you pass Google's decoder with the `draco` option.
- Type definitions.
- The `assets` option says where workers and `.wasm` files are, for bundlers that don't copy them.

### Changed

- What the camera doesn't see isn't drawn.
- Animated characters take less than half the GPU time on Apple devices. A picture of BrainStem takes about 0.5 ms instead of 1.3 on an iPad Pro M1.
- `load()` rejects with a clear error when a file is damaged, when it has more geometry than the device takes, and when the device is lost.

### Fixed

- Fixed `model.box` for characters, whose size depends on their skeleton, and for files whose positions are normalized integers.

## 2026-12-24 – Animations and more materials

### Added

- Animations of nodes, skins and morph targets, and of materials and lights with `KHR_animation_pointer`. `model.pose(clip, seconds)` sets the time and creates no objects, so it's safe to call for every picture.
- Skins with up to eight joints per vertex, and morph targets that move tangents.
- Lights in the file, anisotropy, iridescence, instances, sparse accessors, line loops and triangle fans. Only files that use them get the shader code for them.

## 2026-12-24 – glTF without three.js

### Added

- Load glTF files and draw them with WebGPU, with pictures that look like those of three.js. A small module written in Blood turns the JSON of a file into a list that the GPU can draw from.
- On a first visit, a model appears with smaller textures as soon as its own shaders are ready. FlightHelmet is on screen after 0.9 seconds on an iPad Pro M1, instead of 4.9 with three.js. `model.complete` tells you when the full textures are there.
- `viewer.html` shows the same model with blood-gltf and with three.js, to compare pictures and times.
