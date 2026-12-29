# 🩸 blood-gltf

blood-gltf loads glTF files and draws them with WebGPU, or with WebGL 2 where WebGPU is missing. It doesn't need three.js, and its pictures look like those of three.js. The parts that read files are written in [Blood](https://github.com/anomalyco/blood) and run as WebAssembly in the browser. You can also use them as packages in your own Blood programs.

On a first visit, a model is on screen 2.7× to 5.8× sooner than with three.js. Its textures are slightly softer at first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/first-visit-dark.svg">
  <img src="docs/first-visit-light.svg" alt="Time until the first picture on a first visit, for three models on three devices, with three.js and with blood-gltf. The numbers are in docs/measurements.md.">
</picture>

## Usage

### JavaScript

```js
import { createRenderer } from "blood-gltf";

const renderer = await createRenderer(canvas);
const light = renderer.loadLighting("sky.hdr");
const model = await renderer.load("model.glb");
await light;

const draw = () => renderer.render(model, { view, projection, eye });
draw();
model.complete.then(draw); // the full textures are there
```

`view` and `projection` are column-major matrices with a depth range of 0 to 1. With `blood-gltf/scene` you don't need them:

```js
import { createScene, Camera, Light } from "blood-gltf/scene";

const renderer = await createRenderer(canvas, { lights: true });
const scene = createScene(renderer, { background: [0.2, 0.2, 0.2], floor: true });

await renderer.loadLighting("sky.hdr");
scene.add(await renderer.load("car.glb"));
scene.add(new Light({ direction: [-1, -2, -1], intensity: 3, shadow: true }));
scene.render(new Camera({ position: [4, 2, 6] }).lookAt([0, 1, 0]));
```

blood-gltf isn't on npm. Add this folder to your project and import `gltf.js` from it, or install the folder with `npm install <path>`. There is nothing to build, because the `.wasm` files are included. [docs/api.md](docs/api.md) explains the rest: your own WebGPU device, several models, animations, shadows, variants and bundlers.

### Blood

```blood
let p = blood_gltf.plan(json)?
let draws = p[5]
```

`plan()` turns the JSON of a glTF file into one list of numbers: nodes, draws, materials, textures, animations, and the bytes of the file that the GPU needs. [docs/plan.md](docs/plan.md) describes it.

| Package | Folder | |
| --- | --- | --- |
| `blood_gltf` | [`.`](package.blood) | Reads the JSON. Programs can add extensions of their own |
| `blood_draco` | [`draco/`](draco) | Unpacks `KHR_draco_mesh_compression`, with the same values as Google's decoder |
| `blood_meshopt` | [`meshopt/`](meshopt) | Unpacks `EXT_meshopt_compression` and `KHR_meshopt_compression` |
| `blood_splats` | [`splats/`](splats) | Packs and sorts Gaussian splats |
| `blood_image_light` | [`image-light/`](image-light) | Makes lighting from `EXT_lights_image_based` |

They don't depend on other packages, and can't access files or the network. Add one by its tag or commit:

```sh
blood pkg add github:<owner>/blood-gltf@<tag>
blood pkg add github:<owner>/blood-gltf@<tag> --name=blood_draco --path=draco
```

Each folder also has a `cabi` package, which exports the same functions for C and JavaScript. The `.wasm` files are made from these.

## What it draws

- **Geometry:** all kinds of primitives, sparse and quantized data, instances, skins with up to eight joints per vertex, morph targets, Draco and meshopt compression, Gaussian splats.
- **Materials:** metal and roughness, specular and glossiness, clear coat, sheen, transmission, volume, dispersion, iridescence, anisotropy, diffuse transmission, volume scattering, retroreflection and unlit.
- **Textures:** JPEG, PNG, WebP and KTX2, compressed on the GPU with WebGPU. Lighting comes from `.hdr` and `.exr` files, or from KTX2 files with a prefiltered environment.
- **Animations:** nodes, skins and morph targets, and with `KHR_animation_pointer` also materials, lights, cameras and visibility.
- **Effects:** flames, ice, outlines and nine more with `NEEDLE_hull_effect`, and impostors: octahedral (`NEEDLE_mesh_impostor`), boxes (`NEEDLE_box_impostor`) and voxels (`NEEDLE_pixel_impostor`).
- **Scenes:** several models in one picture, clones, up to 16 lights with shadows, cameras, variants and scenes of a file.

[docs/formats.md](docs/formats.md) lists the extensions and what differs from three.js.

## Benchmarks

Time in milliseconds until the GPU has finished the picture. On a first visit, no shader has been compiled on the device before.

| | First visit, three.js | First visit, blood-gltf | Later loads, three.js | Later loads, blood-gltf |
| :-- | --: | --: | --: | --: |
| **iPad Pro M1, Safari** | | | | |
| DamagedHelmet | 2,351 | 559 | 219 | 73 |
| FlightHelmet | 4,910 | 852 | 1,064 | 176 |
| A Beautiful Game | 4,518 | 958 | 1,666 | 376 |
| **Mac mini M4** | | | | |
| DamagedHelmet | 894 | 185 | 94 | 50 |
| FlightHelmet | 886 | 324 | 211 | 124 |
| A Beautiful Game | 907 | 285 | 427 | 156 |
| **RTX 3060 Ti** | | | | |
| DamagedHelmet | 844 | 235 | – | – |
| FlightHelmet | 1,112 | 385 | – | – |
| A Beautiful Game | 1,852 | 389 | – | – |

First visits end with the first picture, later loads with the full textures. [docs/measurements.md](docs/measurements.md) has the times for all textures, for drawing and for splats, and says how we measured.

## Limits

- Animations can't be blended into each other.
- A material can use up to 14 textures. With lights of a scene it's 13, and with WebGL 2 one less in both cases. That's for devices with 16 textures per shader, which is usual.
- Joints beyond the eighth of a vertex are ignored.
- With WebGL 2, textures aren't compressed and take about four times the memory.
- `KHR_materials_volume_scatter` doesn't work together with `KHR_materials_transmission`.
- Voxels that move with bones show the mesh of the file. With `NEEDLE_deformation_rig`, only clips play.
- Impostors don't cast shadows in browsers, and shadows don't follow vertices that a shader moves.
- Splats don't cast shadows, and always lie over glass.

`model.notes` lists what a file asks for and doesn't get. A file that requires an unknown extension is refused, and the error names it.

## Building

You need Blood 0.0.19 and `wasm-ld`, and only if you change `.blood` files.

```sh
./build.sh   # all .wasm files except textures/webp.wasm
blood test   # the Blood packages
npm test     # WebGPU and WebGL 2 in Chrome, needs a GPU
```

[docs/testing.md](docs/testing.md) describes the other tests. To see your own files, start a web server in this folder and open `viewer.html?model=<path>&sky=<path to a .hdr>`. [examples/scene.html](./examples/scene.html) shows a scene with shadows.

## Project status

Blood is an early pre-release, and so is blood-gltf. Pin the compiler version. The layout of the plan can change between versions. If a model looks wrong, please open an issue with the file.

## License

[MIT](LICENSE), © Needle Tools GmbH, with these exceptions: [`draco/`](draco) follows Google's Draco and has its [Apache 2.0 license](draco/LICENSE), [`materialx/`](materialx) contains definitions from MaterialX (Apache 2.0) and noise from Open Shading Language (BSD), and `textures/webp.wasm` is libwebp with its [BSD license](./textures/webp.LICENSE). [NOTICE.md](NOTICE.md) names everything that comes from others.
