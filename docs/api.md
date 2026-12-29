# JavaScript API

[gltf.d.ts](../gltf.d.ts) and [scene.d.ts](../scene.d.ts) list all options and types.

## Creating a renderer

`createRenderer(canvas)` uses WebGPU if the browser has it, and WebGL 2 if not. `renderer.backend` says which one it is.

| Option | Default | |
| --- | --- | --- |
| `lights` | `false` | `true` for lights with shadows. Shaders take longer to compile with it |
| `toneMapping` | `"aces"` | `"none"` keeps colors as they are and cuts off what is brighter than white |
| `exposure` | `1` | |
| `samples` | `4` | Samples per pixel, `1` or `4` |
| `webgl` | `false` | `true` for WebGL 2 in any case |
| `textures` | | Options of the texture loader, see [below](#bundlers) |

If your app has a WebGPU device already, pass it instead of the canvas, and a texture to draw to:

```js
import { createRenderer, requiredFeatures, requiredLimits } from "blood-gltf";

const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice({
  requiredFeatures: requiredFeatures(adapter),
  requiredLimits: requiredLimits(adapter),
});
const context = canvas.getContext("webgpu");
const format = navigator.gpu.getPreferredCanvasFormat();
context.configure({ device, format });

const renderer = await createRenderer(device, { format });
renderer.render(model, { view, projection, eye, target: context.getCurrentTexture() });
```

### WebGL 2

Your code stays the same, but some things are different:

- Textures aren't compressed and take about four times the memory. On phones and tablets, large images get smaller when textures take more than 192 MB, and they stay below 384 MB where possible. `textures: { memory: 200 }` sets another limit in MB.
- The first picture is the final one, without smaller textures before it.
- Geometry can take 64 MB if the largest texture of the device has 4096 pixels, 256 MB with 8192 and 1 GB with 16384.
- The device has to be able to draw to half floats. Otherwise `createRenderer()` fails and says so.
- `renderer.device` only has what blood-gltf needs of a `GPUDevice`. `renderer.device.lost` works as usual.

Browsers with WebGPU don't download the code for WebGL.

## Loading a model

`renderer.load(source, options)` takes a URL or the bytes of a `.glb` or `.gltf` file.

| Option | |
| --- | --- |
| `variant` | Name or number of a variant of the file, such as one color of a shoe. Only its textures are loaded |
| `scene` | Name or number of a scene of the file, starting at 0 |
| `quick` | `true` shows smaller textures first, `false` waits for the full ones. The default is `true` until the texture shaders are compiled |
| `base` | URL that relative paths in the file start from |
| `files` | Function that gives the bytes for such a path |

The model that you get:

| | |
| --- | --- |
| `complete` | Resolves when the full textures have replaced the smaller ones. Draw again then |
| `box` | How large the model is, in the pose of the file |
| `notes` | What the file asks for and doesn't get |
| `clips`, `cameras`, `variants`, `scenes` | What is in the file |
| `matrix` | Where the model stands, column by column. It can't mirror the model |
| `pose(clip, seconds)` | Shows a clip at a time |
| `clone()` | The same model again, with a place and a pose of its own. Both share geometry and textures |
| `dispose()` | Frees the model |

To draw several models, pass a list: `renderer.render([table, chair], options)`. What the camera doesn't see isn't drawn.

### First visits

Compressing textures takes about 20 shaders, which the browser has to compile on a first visit. The first picture doesn't wait for them:

1. Workers decode images of 1024 pixels or more to a quarter of their width and height. Smaller images come in full size.
2. The model is drawn as soon as its own shaders are ready.
3. The full, compressed textures and lighting replace the first ones, and `model.complete` resolves.

### Errors

`load()` rejects when a file is damaged, requires an unknown extension or has more geometry than the device takes, when the GPU runs out of memory, and when the device is lost. An image that can't be read is replaced by white, and `model.notes` names it.

After a lost device, `render()` does nothing. Create a new device and a new renderer then, or only a new renderer if you passed a canvas.

## Lighting

`renderer.loadLighting()` takes a `.hdr` or `.exr` file, or a KTX2 file with an environment that is already prefiltered for three.js. Some models bring their own surroundings (`EXT_lights_image_based`). To use them, pass the model:

```js
const model = await renderer.load("room.glb");
await renderer.loadLighting(model.hasLighting ? model : "sky.hdr");
```

The light stays when you dispose of the model.

## Animations

A model appears in the pose of its file. Choose a clip and a time before you draw:

```js
const walk = model.clips.findIndex((clip) => clip.name === "Walk");

function frame(now) {
  model.pose(walk, (now / 1000) % model.clips[walk].duration);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

`pose()` takes the number of a clip, or a list of numbers to apply several at once. Before the first key and after the last one, everything stands still. `pose(null)` goes back to the pose of the file.

## Scenes

`blood-gltf/scene` keeps track of where everything is:

```js
import { createScene, Camera, Light } from "blood-gltf/scene";

const renderer = await createRenderer(canvas, { lights: true });
const scene = createScene(renderer, { background: [0.2, 0.2, 0.2], floor: true });

await renderer.loadLighting("sky.hdr");
const car = scene.add(await renderer.load("car.glb"));
const second = scene.add(car.clone({ position: [3, 0, 0] }));
second.find("door_left").rotation = [0, 0.38, 0, 0.92];

scene.add(new Light({ direction: [-1, -2, -1], intensity: 3, shadow: true }));
scene.render(new Camera({ position: [4, 2, 6] }).lookAt([0, 1, 0]));
```

- Everything is a `Node` with `position`, `rotation` (a quaternion), `scale` and `visible`. Nodes can be put into each other with `add()`. The lists can't be changed in place: write `node.position = [1, 0, 0]`.
- `find(name)` also finds the nodes of a glTF file. You can move, turn and hide them, and add lights or cameras to them. A clip that plays wins over what you set.
- `node.world` is where a node is right now, also in the middle of an animation. `scene.box` is the size of everything.
- A camera finds out on its own how near and how far it has to see. `car.cameras` lists the cameras of a file, and they move with the model.
- If the renderer was made for a device, pass the texture as well: `scene.render(camera, context.getCurrentTexture())`.

## Lights and shadows

`lights: true` allows up to 16 directional lights, point lights and spot lights that reach all models. Without a scene, pass them to `render()`:

```js
renderer.render(model, { view, projection, eye, lights: [{ type: "spot", position, direction, intensity, shadow: true }] });
```

- Shadow maps are only drawn again when a light or a model moves. A point light needs 6 of them, a spot light one, and a directional light as many as it has cascades. There can be 24.
- `shadow: { cascades: 3 }` gives a directional light more detail near the camera, and `softness` makes the edges wider.
- `floor: true` adds a floor that is only visible where a shadow falls on it, so that a product stands on the background of your page.
- Glass throws no shadow. Blended materials do where they are more than half opaque.
- Lights in a glTF file don't throw shadows and only reach the model of that file.

## Progressive files

Files with `NEEDLE_progressive`, which [gltf-progressive](https://github.com/needle-tools/gltf-progressive) writes, start small and get better meshes and textures while they are on screen, as far as their size in the picture needs it.

- `model.onchange` is called when something got better. Draw again then. `model.loading` says how many files are on their way.
- A file that is missing or damaged is left out, and `model.notes` says so.
- All models together keep up to 1 GB of such levels, or 160 MB on phones.
- The file has to list the extension in `extensionsUsed`.

## Extensions of your own

`registerExtension()` adds an extension of glTF or replaces one. Files may require it from then on.

```js
import { registerExtension } from "blood-gltf";

registerExtension("MY_colors", {
  // before the file is read: change the JSON so that it says the same without the extension
  open(file) {
    for (const m of file.json.materials ?? []) {
      const mine = m.extensions?.MY_colors;
      if (mine) (m.pbrMetallicRoughness ??= {}).baseColorFactor = mine.color;
    }
  },
  // once the model can be drawn. load() doesn't wait for it
  async ready(model, file) {
    const more = await file.get("more.json");
  },
});
```

`file.buffer(i)` gives you the bytes of a buffer, and `file.add(size, bytes)` adds one. Both steps are optional.

An extension can also bring a shader. `file.look()` takes WGSL and returns a number for materials:

```js
registerExtension("MY_stripes", {
  open(file, name) {
    // num(p) is the first number of the material. w0 is its color, and [0, 3] says that the shader sets three values there
    const look = file.look({
      pixel: "w0=mix(num3(p),vec3f(1.),step(.5,fract(i.world.y*num(p+3u)+time_())));",
      sets: [[0, 3]],
      moves: true,
    });
    for (const m of file.json.materials ?? []) {
      const mine = m.extensions?.[name];
      if (mine) m.extensions.BRB_look = { look, numbers: [...mine.color, 10] };
    }
  },
});
```

Light, reflections, glass and shadows stay those of the material. `vertex` moves vertices, and `texture0` to `texture4` are textures. `Look` in `gltf.d.ts` has the rest.

## Effects

Effects such as flames move when you draw with a time: `renderer.render(model, { view, projection, eye, time: seconds })`. `model.moves` says whether a model needs that. `force-field` and `ivy` have other random patterns than in three-mesh-effects.

The code for effects and impostors is a file of 458 KB (186 KB with gzip), and only models that name one of these extensions download it.

## Bundlers

If your bundler doesn't copy the workers and `.wasm` files, put them into a folder of your own and name it: `createRenderer(canvas, { textures: { assets: "/assets/" } })`. It needs `gltf.wasm`, `draco.wasm`, `meshopt.wasm`, `splats.wasm` and `image-light.wasm`, and `worker.js`, `compile-worker.js`, `inflate.wasm`, `webp.wasm` and `ktx2.wasm` from the folder of the texture loader.
