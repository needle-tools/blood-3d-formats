# Tests

| | Needs | |
| --- | --- | --- |
| `blood test` | Blood 0.0.19 | The Blood packages |
| `npm test` | Chrome and a GPU | Engine and splats, with WebGPU and WebGL 2. Splats are compared with a slow program that evaluates the formulas of the extension |
| `node test-plan.mjs <models>` | Node | Plans every sample model, and damaged versions of them |
| `node test-unpack.mjs <models> <folder>` | Node | Draco and meshopt against the decoders of `draco3dgltf` and `meshoptimizer` |

`<models>` is the folder `Models` of the [glTF sample assets](https://github.com/KhronosGroup/glTF-Sample-Assets). `<folder>` is one where you ran this:

```sh
npm install meshoptimizer draco3dgltf @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
```

`node test/auto/run.mjs --engine --only <text>` runs single tests, and `CHROME=<path>` uses another browser.

After a change to [shader.js](../shader.js), run `npm test`. For WebGL 2, [wgsl.js](../wgsl.js) translates the shaders to GLSL on the device. It stops with an error if it meets something that it doesn't know.

## Comparing with three.js

`viewer.html?model=<path>&sky=<path to a .hdr>` draws a model with blood-gltf.

| | |
| --- | --- |
| `&with=three` | Stock three.js |
| `&with=brb` | three.js with the texture loader of blood-gltf |
| `&webgl` | blood-gltf with WebGL 2 |
| `&play`, `&at=<seconds>` | Plays the first animation, or shows it at a time |
| `&clip=<number>` | Chooses another animation |
