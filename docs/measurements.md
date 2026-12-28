# Measurements

## Loading

Milliseconds from the file in memory until the GPU has finished the picture, at 800 × 500 with 4 samples per pixel. The same sky and camera for all, three.js r188 with `WebGPURenderer`, 24 December 2026. "With brb" is three.js with the texture loader that blood-gltf uses, too.

On a first visit, no shader has ever been compiled on the device. The time includes creating the renderer and the lighting. These are mostly single runs.

| First visit | three.js | three.js with brb | blood-gltf, first picture | blood-gltf, all textures |
| :-- | --: | --: | --: | --: |
| DamagedHelmet, iPad Pro M1 | 2,351 | 2,288 | **559** | 1,076 |
| FlightHelmet, iPad Pro M1 | 4,910 | 4,225 | **852** | 1,289 |
| A Beautiful Game, iPad Pro M1 | 4,518 | 3,750 | **958** | 1,777 |
| DamagedHelmet, Mac mini M4 | 894 | 696 | **185** | 403 |
| FlightHelmet, Mac mini M4 | 886 | 932 | **324** | 644 |
| A Beautiful Game, Mac mini M4 | 907 | 940 | **285** | 609 |
| DamagedHelmet, RTX 3060 Ti | 844 | 881 | **235** | 791 |
| FlightHelmet, RTX 3060 Ti | 1,112 | 1,201 | **385** | 984 |
| A Beautiful Game, RTX 3060 Ti | 1,852 | 1,132 | **389** | 1,023 |

Later loads have full textures from the start. These are medians.

| Later loads | three.js | three.js with brb | blood-gltf |
| :-- | --: | --: | --: |
| DamagedHelmet, iPad Pro M1 | 219 | 85 | **73** |
| FlightHelmet, iPad Pro M1 | 1,064 | 198 | **176** |
| A Beautiful Game, iPad Pro M1 | 1,666 | 396 | **376** |
| DamagedHelmet, Mac mini M4 | 94 | 56 | **50** |
| FlightHelmet, Mac mini M4 | 211 | 133 | **124** |
| A Beautiful Game, Mac mini M4 | 427 | **155** | 156 |

Once the shaders are compiled, nearly all of the time goes into the textures.

## Drawing

Milliseconds per picture until the GPU is done, at 1280 × 720 with a moving camera, 26 December 2026.

| | blood-gltf | three.js r188 |
| :-- | --: | --: |
| A Beautiful Game, iPad Pro M1, Safari | **1.7** | 2.3 |
| A Beautiful Game, M2 Max, Chrome | **0.48** | 0.61 |
| A Beautiful Game, RTX 3060 Ti, Chrome | **0.39** | 0.57 |
| DamagedHelmet, iPad Pro M1, Safari | **0.30** | 0.40 |
| DamagedHelmet, M2 Max, Chrome | **0.13** | 0.16 |
| DamagedHelmet, RTX 3060 Ti, Chrome | **0.17** | 0.25 |
| Sponza, M2 Max, Chrome | **0.18** | 0.32 |
| FlightHelmet, M2 Max, Chrome | **0.45** | 0.54 |

The M2 Max was also busy with other programs, so differences of 10% mean little there.

## Animations

`model.pose()` takes 4 microseconds for BrainStem and 14 for VirtualCity on an M2 Max, and creates no objects.

## Unpacking geometry

| M2 Max | |
| :-- | :-- |
| meshopt | 1 to 3 GB of geometry per second, 60 to 97% of the speed of the `meshoptimizer` package |
| Draco | About three times as fast as Google's decoder. The geometry of A Beautiful Game takes about 13 ms |

Both run on the main thread.

## Gaussian splats

A generated cloud of 1 million splats in Chrome on an M2 Max that was also busy with other programs, at 1920 × 1080:

| | WebGPU | WebGL 2 |
| :-- | --: | --: |
| Moving camera | 9 ms | 15 to 17 ms |
| Camera that stands still | 5 to 8 ms | 5 to 8 ms |

Opening the file takes 0.13 to 0.17 seconds, or 0.25 with light of degree 3.

## Pictures

Compared on Macs at 800 × 500, without the background. 40 dB or more means that you can hardly see a difference.

| Of 143 [sample models](https://github.com/KhronosGroup/glTF-Sample-Assets) | |
| :-- | :-- |
| WebGPU against three.js r188 | 118 have 40 dB or more, 12 have 35 to 40, 13 are below |
| WebGL 2 against WebGPU | 132 have 40 dB or more. The lowest has 32 |
| WebGL 2 against WebGPU with uncompressed textures | All have 45 dB or more |

Some of the differences from three.js come from texture compression, others from what [formats.md](formats.md#differences-from-threejs) lists. We didn't look into each of them.
