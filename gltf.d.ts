import type {HDREnvironment, TextureLoader, TextureLoaderOptions} from "./textures/index.js";
export {requiredFeatures, requiredLimits} from "./textures/index.js";
/** 16 numbers, column by column */
export type Matrix = ArrayLike<number>;
export interface ModelCamera {
  /** the one of its node if it has none */
  name: string;
  /** number of the node in the file */
  node: number;
  /** angle from the bottom to the top, or null without perspective */
  fov: number | null;
  /** without perspective: the height that it shows */
  height: number | null;
  /** width by height, if the file says so */
  aspect: number | null;
  near: number;
  /** null: no limit */
  far: number | null;
  /** for `render()` */
  view: number[];
  eye: number[];
}
export interface Model {
  /** resolves when the full textures have replaced the small ones of a first visit. Draw again then */
  readonly complete: Promise<void>;
  /** Resolves when the fastest shaders are in use. They compile after the first picture. You don't have to wait for this, because the picture stays the same. */
  readonly settled: Promise<void>;
  /** NEEDLE_progressive: called when better textures or meshes have arrived. Draw again then */
  onchange: ((model: Model) => void) | null;
  /** how many of them are on their way */
  readonly loading: number;
  /** size in the pose of the file, without `matrix`. null if nothing is drawn */
  readonly box: {min: number[]; max: number[]} | null;
  /** what the file contains that isn't drawn, and images that couldn't be read */
  readonly notes: string[];
  readonly clips: {name: string; duration: number}[];
  /** the cameras of the file as they are now, also in the middle of a clip */
  readonly cameras: ModelCamera[];
  /** names of the variants in the file, for the option `variant` of `load()` */
  readonly variants: string[];
  /** names of the scenes in the file, for the option `scene` of `load()`. Empty for those without a name */
  readonly scenes: string[];
  /** number of the scene that this model shows, or null if the file has none */
  readonly scene: number | null;
  /** whether light comes with the file (EXT_lights_image_based). `renderer.loadLighting(model)` uses it */
  readonly hasLighting: boolean;
  /** shows clips at a time in seconds. null: the pose of the file */
  pose(clip: number | number[] | null, seconds?: number): void;
  /** whether its materials move by themselves, with the `time` of `render()`. Draw all the time then */
  readonly moves: boolean;
  /** where the model stands. null: the place in the file. It can't mirror the model */
  matrix: Matrix | null;
  /** the same model once more, with a place and a pose of its own. Both share geometry and textures, which stay until the last one is disposed */
  clone(): Model;
  dispose(): void;
}
export interface Shadow {
  /** width and height of the shadow map. Default 2048. All lights use the largest one */
  size?: number;
  /** width of the soft edge. Default 1 */
  softness?: number;
  /** how far a surface is from its own shadow, in pixels of the shadow map. Larger if things shade themselves, smaller if shadows start too far away */
  bias?: number;
  /** directional lights: 2 to 4 maps, with more detail near the camera. For large scenes. Default 1 */
  cascades?: number;
  /** directional lights with cascades: shadows end this far from the camera */
  distance?: number;
  /** other lights: things that are closer to the light throw no shadow */
  near?: number;
}
export interface LightOptions {
  /** default "directional" */
  type?: "directional" | "point" | "spot";
  /** linear color. Default white */
  color?: ArrayLike<number>;
  /** lux for directional lights, candela for others, as in glTF. Default 1 */
  intensity?: number;
  position?: ArrayLike<number>;
  /** where the light goes. Default: down */
  direction?: ArrayLike<number>;
  /** no light beyond it. 0: no limit */
  range?: number;
  innerConeAngle?: number;
  outerConeAngle?: number;
  shadow?: boolean | Shadow;
}
export interface Floor {
  /** default: below everything that throws a shadow */
  height?: number;
  /** from the middle to the edge */
  size?: number;
  /** linear color of the shadow. Default black */
  color?: ArrayLike<number>;
  /** 0 to 1. Default 0.5 */
  strength?: number;
}
export interface RenderOptions {
  view: Matrix;
  /** depth from 0 to 1 */
  projection: Matrix;
  /** position of the camera */
  eye: ArrayLike<number>;
  /** linear color */
  background?: ArrayLike<number>;
  /** in seconds, for materials that move by themselves. Default 0 */
  time?: number;
  /** not needed with a renderer that was made for a canvas */
  target?: GPUTexture;
  /** up to 16 lights that reach all models. Needs `lights: true` in createRenderer() */
  lights?: LightOptions[];
  /** a floor that only shows the shadows on it. Needs `lights: true` in createRenderer() */
  floor?: boolean | Floor;
}
type Bytes = ArrayBuffer | ArrayBufferView;
export interface Renderer {
  /** with WebGL 2, only the part of a device that this package needs. `lost` works in both */
  readonly device: GPUDevice;
  readonly backend: "webgpu" | "webgl";
  /** if it was made for one */
  readonly canvas?: HTMLCanvasElement | OffscreenCanvas;
  readonly loader: TextureLoader;
  /** source: bytes of a .glb or .gltf, or its URL. files: gives the bytes for what a .gltf refers to */
  load(source: string | URL | Bytes, options?: {base?: string; files?: (uri: string) => Bytes | Promise<Bytes>; quick?: boolean;
    /** name or number of a variant of the file: other materials for some of its parts. Only the textures of this one are loaded */
    variant?: string | number | null;
    /** name or number of a scene of the file, starting at 0. Otherwise the one that the file says, or its first */
    scene?: string | number | null}): Promise<Model>;
  /** one model, or several in one picture */
  render(model: Model | Model[], options: RenderOptions): void;
  /** light and reflections from a .hdr or .exr file, a KTX2 file with a prefiltered environment, or the light that comes with the file of a model (see Model.hasLighting). Loading a model doesn't change the lighting by itself */
  loadLighting(source: string | URL | Bytes | Model, options?: {quick?: boolean}): Promise<void>;
  setLighting(environment: HDREnvironment | null): void;
  /** also disposes all models and the lighting */
  dispose(): void;
}
export interface RendererOptions {
  exposure?: number;
  /** "aces" as in three.js, or "none": colors stay as they are, and what is brighter than 1 is white. Default "aces" */
  toneMapping?: "aces" | "none";
  samples?: 1 | 4;
  textures?: TextureLoaderOptions;
  /** render() takes lights, and draws their shadows. Default false, because the shaders take longer to compile with it */
  lights?: boolean;
}
export function createRenderer(device: GPUDevice, options?: RendererOptions & {
  /** format of the canvas or texture that gets drawn to. Default "bgra8unorm" */
  format?: GPUTextureFormat;
}): Promise<Renderer>;
/** WebGPU if the browser has it, else WebGL 2. The renderer draws to the canvas */
export function createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas, options?: Omit<RendererOptions, "textures"> & {
  /** WebGL 2 in any case. Default false */
  webgl?: boolean;
  textures?: TextureLoaderOptions & {
    /** with WebGL 2: MB for textures, before large images get smaller. Default 384 on phones and tablets, no limit elsewhere */
    memory?: number;
  };
}): Promise<Renderer>;
/** a shader for materials, in WGSL. Materials with the same text share their pipelines */
export interface Look {
  /** body of a function (i: V, p: u32) that sets w0 and so on, see `sets`. num(p + 3u) is the fourth of its numbers, time_() the time, and textureSample(t0, s0, i.uv.xy) reads texture0 */
  pixel?: string;
  /** the same for vertices. It changes `o`: o.world, o.normal, o.tangent, o.uv and o.color */
  vertex?: string;
  /** functions for both */
  helpers?: string;
  /** functions that read textures, only for `pixel` */
  reads?: string;
  /** which words of the material `pixel` sets, and how many values each has: [0, 3] color, [3, 1] alpha, [4, 3] emission, [8, 1] metal, [9, 1] roughness, [11, 1] occlusion, [300, 3] normal. Others are in docs/RENDERER.md */
  sets?: [word: number, values: number][];
  /** 1: `pixel` reads wn_, the normal. 2: wt_ and wb_, the tangents. 8: view_, the direction to the camera */
  uses?: number;
  /** it reads time_() */
  moves?: boolean;
}
/** a file while an extension changes it */
export interface OpenFile {
  /** the JSON, parsed. Change it so that it says the same without the extension */
  json: any;
  /** where the .wasm files are, if you have set `textures.assets` */
  folder?: URL | string;
  /** the bytes of a buffer. undefined: the file has none */
  buffer(index: number): Promise<Uint8Array> | Uint8Array | undefined;
  /** a new buffer. Returns its number */
  add(size: number, bytes: Uint8Array | Promise<Uint8Array>): number;
  /** adds a shader. Returns its number for materials: `extensions: {BRB_look: {look, numbers: [1, 2], texture0: {index: 0}}}`. texture0 and texture4 are colors, texture1 to texture3 data */
  look(look: Look): number;
  /** what isn't shown as the file wants it, for `model.notes` */
  notes: string[];
}
export interface Extension {
  /** runs before a file that names the extension is read */
  open?(file: OpenFile, name: string): void | Promise<void>;
  /** runs when the model can be drawn. load() doesn't wait for it */
  ready?(model: Model, file: {json: any; get(uri: string): Promise<Uint8Array>; url(uri: string): string}, name: string): void | Promise<void>;
}
/** Adds an extension of glTF for all renderers, or replaces one that is registered. Files may require it from now on */
export function registerExtension(name: string, extension?: Extension): void;
/** names of all extensions that a file may require */
export function supportedExtensions(): Promise<string[]>;
