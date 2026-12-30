# Third-party code

- **Draco**, Copyright The Draco Authors. The decoder in `draco/` follows it. It was rewritten in Blood and changed by Needle Tools GmbH. Apache License 2.0, see [draco/LICENSE](draco/LICENSE).
- **three-mesh-effects**, Copyright (c) 2026 Needle Tools. `gltf-edit/` and the folders that begin with `NEEDLE_` follow it: the shaders were written again in WGSL, and the meshes are made in Blood. MIT License, see [NEEDLE_hull_effect/LICENSE](NEEDLE_hull_effect/LICENSE).
- **MaterialX**, Copyright Contributors to the MaterialX Project. The definitions in `materialx/library.blood` and the matrices for color spaces come from its libraries, and `materialx/cases.blood` holds values that its shaders calculate. Apache License 2.0, see [its repository](https://github.com/AcademySoftwareFoundation/MaterialX/blob/main/LICENSE).
- **Open Shading Language**, Copyright (c) 2009-2010 Sony Pictures Imageworks Inc., et al. All Rights Reserved. The noise in `materialx/noise.blood` gives the same values as its noise. BSD 3-clause license, see [its repository](https://github.com/AcademySoftwareFoundation/OpenShadingLanguage/blob/main/LICENSE.md).
- **bwebp**, Copyright (c) 2026 Needle Tools GmbH. `webp/webp.blood`, `webp/vp8l.blood` and `webp/vp8_paint.blood` come from it. MIT License, with the same terms as in [LICENSE](LICENSE).
- **libwebp**, Copyright (c) 2010, Google Inc. `webp/vp8.blood` follows the VP8 specification (RFC 6386), with libwebp's source as a reference, so its license applies to it and to `webp.wasm`. If you ship a program with one of these, include this:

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
