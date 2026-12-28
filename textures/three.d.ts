import type {ExternalTexture, Loader, LoadingManager, Texture} from "three";
import type {GLTF, GLTFLoader, GLTFLoaderPlugin, GLTFParser} from "three/addons/loaders/GLTFLoader.js";
import type {TextureLoader, TextureLoaderOptions} from "./index.js";
/** Plugin for `GLTFLoader.register()`. renderer: a WebGPURenderer or WebGLRenderer */
export function compressedTextures(renderer: object, options?: TextureLoaderOptions & {
  /** for the first visit, WebGPURenderer only: large textures appear at a quarter of their size until the full ones are there. Off by default, and ignored in Safari, see README */
  quick?: boolean;
}): ((parser: GLTFParser) => GLTFLoaderPlugin) & {
  /** like loader.loadAsync(url), but works on the textures of a .glb while it is still downloading */
  load(loader: GLTFLoader, url: string, onProgress?: (event: {loaded: number; total: number}) => void): Promise<GLTF>;
  /** frees the workers and the memory for loading, once no other plugin or HDR loader of this renderer uses them. Loaded textures stay, and later models are left to three.js */
  dispose(): Promise<void>;
  /** the texture loader, or null if textures are left to three.js */
  ready: Promise<TextureLoader | null>;
  /** with quick: resolves when all textures loaded so far are there in full. Draw again then */
  readonly complete: Promise<void>;
};
/** Takes the place of HDRLoader and EXRLoader; gives BC6H, ASTC HDR or RGB9E5 textures, and those of three.js where that isn't possible */
export class CompressedHDRLoader extends Loader<Texture> {
  constructor(renderer: object, options?: {manager?: LoadingManager; mips?: boolean});
  load(url: string, onLoad: (texture: Texture) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): void;
  parse(buffer: ArrayBuffer): Promise<Texture>;
  /** like dispose() of the plugin */
  dispose(): Promise<void>;
  /** for scene.background and scene.environment. The environment is already blurred for every roughness (three.js r187 or newer; before that, the same texture as background) */
  loadEnvironmentAsync(url: string): Promise<{background: Texture; environment: Texture}>;
  parseEnvironment(buffer: ArrayBuffer): Promise<{background: Texture; environment: Texture}>;
}
export class GPUCompressedTexture extends ExternalTexture {
  constructor(texture?: GPUTexture, width?: number, height?: number);
}
