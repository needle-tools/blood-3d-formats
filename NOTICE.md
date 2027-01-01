# Third-party code

- **Draco**, Copyright The Draco Authors. The decoder and the encoder in `draco/` follow it. They were rewritten in Blood and changed by Needle Tools GmbH. Apache License 2.0, see [draco/LICENSE](draco/LICENSE).
- **meshoptimizer**, Copyright (c) 2016-2026 Arseny Kapoulkine. `meshopt/encode.blood` follows it, rewritten in Blood. MIT License, with the same terms as in [LICENSE](LICENSE).
- **three-mesh-effects**, Copyright (c) 2026 Needle Tools. The folders `extensions/NEEDLE_*` and `mesh-effects/` follow it: the shaders were written again in WGSL, and the meshes are made in Blood. MIT License, see [extensions/NEEDLE_hull_effect/LICENSE](extensions/NEEDLE_hull_effect/LICENSE).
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
- **OpenEXR**, Copyright (c) Contributors to the OpenEXR Project. `exr/file.blood`, `exr/dwa.blood` and the files `exr/write*.blood` follow it, rewritten in Blood and changed by Needle Tools GmbH. They aren't in `exr.wasm`. DWA was made by DreamWorks Animation, who also grant a patent license. If you ship a program with these files, include this:

> Copyright (c) Contributors to the OpenEXR Project. All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
>
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
>
> 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
>
> Additional IP Rights Grant (Patents) "DreamWorks Lossy Compression" means the
> copyrightable works distributed by DreamWorks Animation as part of the OpenEXR
> Project. Within the OpenEXR project, DreamWorks Animation hereby grants to you
> a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable
> (except as stated in this section) patent license to make, have made, use,
> import, sell products which incorporate this IP as part of the OpenEXR
> standard, transfer, and otherwise run, modify and propagate the contents of
> this implementation of DreamWorks Lossy Compression within the OpenEXR standard,
> where such license applies only to those patent claims, both currently owned by
> DreamWorks Animation and acquired in the future, licensable by DreamWorks
> Animation that are necessarily infringed by this implementation of DreamWorks
> Lossy Compression. This grant does not include use of DreamWorks Lossy
> Compression outside of the OpenEXR standard. This grant does not include claims
> that would be infringed only as a consequence of further modification of this
> implementation. If you or your agent or exclusive licensee institute or order
> or agree to the institution of patent litigation against any entity (including
> a cross-claim or counterclaim in a lawsuit) alleging that this implementation
> of DreamWorks Lossy Compression or any code incorporated within this
> implementation of DreamWorks Lossy Compression constitutes direct or
> contributory patent infringement, or inducement of patent infringement, then
> any patent rights granted to you under this License for this implementation
> of DreamWorks Lossy Compression shall terminate as of the date such litigation
> is filed.
- **AV1 Bitstream & Decoding Process Specification**, Copyright 2018, The Alliance for Open Media. `avif/` is written from it, without the source of any other codec. `avif/tables.py` takes the numbers in `avif/tables.blood` out of its text, and `avif/steps.blood` and `avif/forward_steps.blood` are made from the steps that it lists for the transforms. The patents that AV1 needs come with a license of their own, [PATENTS.md](PATENTS.md), which has to go with every program that contains this package. The specification says:

> Copyright 2018, The Alliance for Open Media
>
> Licensing information is available at <http://aomedia.org/license/>
>
> The MATERIALS ARE PROVIDED "AS IS." The Alliance for Open Media, its members,
> and its contributors expressly disclaim any warranties (express, implied, or
> otherwise), including implied warranties of merchantability, non-infringement,
> fitness for a particular purpose, or title, related to the materials. The
> entire risk as to implementing or otherwise using the materials is assumed by
> the implementer and user. IN NO EVENT WILL THE ALLIANCE FOR OPEN MEDIA, ITS
> MEMBERS, OR CONTRIBUTORS BE LIABLE TO ANY OTHER PARTY FOR LOST PROFITS OR ANY
> FORM OF INDIRECT, SPECIAL, INCIDENTAL, OR CONSEQUENTIAL DAMAGES OF ANY
> CHARACTER FROM ANY CAUSES OF ACTION OF ANY KIND WITH RESPECT TO THIS
> DELIVERABLE OR ITS GOVERNING AGREEMENT, WHETHER BASED ON BREACH OF CONTRACT,
> TORT (INCLUDING NEGLIGENCE), OR OTHERWISE, AND WHETHER OR NOT THE OTHER MEMBER
> HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
- **Gain maps**: `gain-map/` reads and writes the metadata of Adobe's gain map specification. No code comes from Adobe. This product includes Gain Map technology under license by Adobe.
