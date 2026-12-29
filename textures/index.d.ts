export interface TextureLoaderOptions {
  /** default: BC7 where the device has it, else ASTC */
  format?: "bc7" | "astc";
  /** "8x8" (ASTC only) takes a quarter of the memory, with visibly softer detail. Default "4x4" */
  block?: "4x4" | "8x8";
  /** "fast" loads sooner and looks worse; "max" (ASTC only) is slightly better and slower. Default "best" */
  quality?: "fast" | "best" | "max";
  /** the first textures come from a small encoder that is ready early, and get their final quality in the same texture later: see `complete`. false: load() waits for the final quality. Default true */
  quick?: boolean;
  /** folder with worker.js, compile-worker.js, inflate.wasm, webp.wasm and ktx2.wasm, if your bundler doesn't copy them (esbuild, Rollup) */
  assets?: string | URL;
  /** size of the worker pool */
  workers?: number;
  /** workers to share with other loaders, from workerPool(). The loader doesn't end them */
  pool?: {dispose(): void};
  /** ms until scratch memory is freed after the last batch. Default 3000 */
  trimAfter?: number;
  /** more options for tuning: see API.md */
  [option: string]: unknown;
}
/** bc6h-rgb-float and rgba16float only come from KTX2 files */
export type HDRFormat = "bc6h-rgb-ufloat" | "bc6h-rgb-float" | "rgb9e5ufloat" | "rgba16float" | "astc-4x4-hdr";
export type ImageSource = string | URL | Response | Blob | ArrayBuffer | ArrayBufferView;
export interface LoadedTexture {texture: GPUTexture; width: number; height: number; path: "gpu" | "cpu+gpu" | "cpu" | "browser"; /** KTX2 files with HDR or cube maps: 6 for a cube map, whose texture has six layers */ faces?: number; format?: GPUTextureFormat; hdr?: true}
/** Radiance .hdr and OpenEXR files. ASTC HDR blocks come only as levels: WebGPU has no texture format for them, WebGL has */
export interface LoadedHDR {texture?: GPUTexture; levels?: {data: Uint8Array; width: number; height: number}[]; width: number; height: number; format: HDRFormat; hdr: true; path: "cpu+gpu" | "cpu"; environment?: HDREnvironment}
/** cube map, blurred for a roughness of 1-sqrt(1-l/(levels-1)) in level l. faces: the levels of each face, with blocks: true */
export interface HDREnvironment {texture?: GPUTexture; faces?: {data: Uint8Array; width: number; height: number}[][]; size: number; levels: number}
export interface TextureLoader {
  readonly format: "bc7" | "astc";
  readonly block: "4x4" | "8x8";
  /** srgb: true for colours, false (default) for normals, roughness and other data. channels: 1 if only red is used, which takes half the memory. alpha: false if the alpha channel is not used: the texture is then opaque, with better colours */
  load(source: ImageSource, options?: {srgb?: boolean; channels?: 1 | 4; alpha?: boolean; mips?: boolean; mimeType?: string; transfer?: boolean; quick?: boolean}): Promise<LoadedTexture>;
  /** the same for .hdr and .exr files. flipY: first row at the bottom. blocks: compressed levels in memory, for WebGL, instead of a texture. environment: also a cube map for lighting. A KTX2 file that is a prefiltered environment gives only that, without texture; {flat: true}: its faces below each other in one 2D texture, {flat: true, float: true}: without compression */
  load(source: ImageSource, options: {mips?: boolean; flipY?: boolean; blocks?: boolean; environment?: boolean | {flat?: boolean; float?: boolean}}): Promise<LoadedHDR>;
  /** resolves when all textures loaded so far have their final quality. Draw again then, unless you do so all the time */
  readonly complete: Promise<void>;
  info(bytes: Uint8Array): {mime: string | null; width: number; height: number};
  warmup(): Promise<void>;
  /** the same for .hdr and .exr files, with the options they will be loaded with */
  warmupHdr(options?: {environment?: boolean; blocks?: boolean}): Promise<void>;
  trim(): void;
  /** ends running loads with an error and frees workers and memory. Loaded textures stay */
  dispose(): void;
}
export function requestDevice(options?: GPURequestAdapterOptions): Promise<GPUDevice>;
export function requiredFeatures(adapter: GPUAdapter): GPUFeatureName[];
export function requiredLimits(adapter: GPUAdapter): Record<string, number>;
/** the workers of a loader, for several loaders to share. dispose() ends them */
export function workerPool(options?: {workers?: number; assets?: string | URL}): {dispose(): void};
export function createTextureLoader(device: GPUDevice, options?: TextureLoaderOptions): Promise<TextureLoader>;
