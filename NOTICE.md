# Third-party code

- **Draco**, Copyright The Draco Authors. The decoder in `draco/` follows it. It was rewritten in Blood and changed by Needle Tools GmbH. Apache License 2.0, see [draco/LICENSE](draco/LICENSE).
- **three-mesh-effects**, Copyright (c) 2026 Needle Tools. `effects/` follows it: the shaders were written again in WGSL, and the meshes are made in Blood. MIT License, see [effects/LICENSE](effects/LICENSE).
- **MaterialX**, Copyright Contributors to the MaterialX Project. `materialx/library.blood` holds definitions from its libraries. Apache License 2.0, see [its repository](https://github.com/AcademySoftwareFoundation/MaterialX/blob/main/LICENSE).
- **Open Shading Language**, Copyright (c) 2009-2010 Sony Pictures Imageworks Inc., et al. All Rights Reserved. The noise in `materialx/noise.blood` and `effects.wasm` gives the same values as its noise. BSD 3-clause license, see [its repository](https://github.com/AcademySoftwareFoundation/OpenShadingLanguage/blob/main/LICENSE.md).
- **libwebp**, Copyright (c) 2010, Google Inc. Our WebP decoder, `decoders/vp8.blood` and the shaders in `webp.js`, follows RFC 6386. We used libwebp's source as a reference while writing it, so its license applies to it and to `inflate.wasm`. The text is at the end.
- **bwebp**, Copyright (c) 2026 Needle Tools GmbH. `decoders/webp.blood`, `decoders/vp8l.blood` and `decoders/vp8_paint.blood` come from it. MIT License, with the same terms as in [LICENSE](LICENSE).
- **three.js**, Copyright © 2010-2026 three.js authors. `shader.js` follows its shading, so that models look the same in both. MIT License, with the same terms as in [LICENSE](LICENSE).

Everything else was written from specifications: glTF 2.0 and its extensions, WebGPU, KTX 2.0 with BasisLZ and UASTC, BC7, ASTC, ETC2, JPEG (ITU T.81), PNG, and deflate (RFC 1950 and 1951).

`test-unpack.mjs` calls the decoders of `meshoptimizer` and `draco3dgltf` to compare results. They aren't part of blood-gltf.

## libwebp

> Copyright (c) 2010, Google Inc. All rights reserved.
>
> Redistribution and use in source and binary forms, with or without
> modification, are permitted provided that the following conditions are
> met:
>
>   * Redistributions of source code must retain the above copyright
>     notice, this list of conditions and the following disclaimer.
>
>   * Redistributions in binary form must reproduce the above copyright
>     notice, this list of conditions and the following disclaimer in
>     the documentation and/or other materials provided with the
>     distribution.
>
>   * Neither the name of Google nor the names of its contributors may
>     be used to endorse or promote products derived from this software
>     without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
> "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
> LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
> A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
> HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
> SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
> LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
> DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
> THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
> (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
> OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
