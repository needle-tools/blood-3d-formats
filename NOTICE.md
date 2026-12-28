# Third-party code

- **Draco**, Copyright The Draco Authors. The decoder in `draco/` follows it. It was rewritten in Blood and changed by Needle Tools GmbH. Apache License 2.0, see [draco/LICENSE](draco/LICENSE).
- **three-mesh-effects**, Copyright (c) 2026 Needle Tools. `effects/` follows it: the shaders were written again in WGSL, and the meshes are made in Blood. MIT License, see [effects/LICENSE](effects/LICENSE).
- **MaterialX**, Copyright Contributors to the MaterialX Project. `materialx/library.blood` holds definitions from its libraries. Apache License 2.0, see [its repository](https://github.com/AcademySoftwareFoundation/MaterialX/blob/main/LICENSE).
- **Open Shading Language**, Copyright (c) 2009-2010 Sony Pictures Imageworks Inc., et al. All Rights Reserved. The noise in `materialx/noise.blood` and `effects.wasm` gives the same values as its noise. BSD 3-clause license, see [its repository](https://github.com/AcademySoftwareFoundation/OpenShadingLanguage/blob/main/LICENSE.md).
- **libwebp**, Copyright (c) 2010, Google Inc. BSD 3-clause license, see [webp.LICENSE](./textures/webp.LICENSE).
  - `webp.wasm`, next to that license, is libwebp's decoder with a small wrapper, `decoders/webp.c`.
  - Our own WebP decoder, `decoders/vp8.blood` and the shaders in `webp.js`, follows RFC 6386. We used libwebp's source as a reference while writing it, so the same notice applies.
- **three.js**, Copyright © 2010-2026 three.js authors. `shader.js` follows its shading, so that models look the same in both. MIT License, with the same terms as in [LICENSE](LICENSE).

Everything else was written from specifications: glTF 2.0 and its extensions, WebGPU, KTX 2.0 with BasisLZ and UASTC, BC7, ASTC, ETC2, JPEG (ITU T.81), PNG, and deflate (RFC 1950 and 1951).

`test-unpack.mjs` calls the decoders of `meshoptimizer` and `draco3dgltf` to compare results. They aren't part of blood-gltf.
