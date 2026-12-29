import type {Loader, LoadingManager, Texture} from "three";
/** Prefiltered environments from KTX2 files for scene.environment, in three.js from r163 on. For UASTC HDR, ASTC HDR, BC6H and half floats, as a cube map or in the layout that three.js used until r186 */
export class EnvironmentLoader extends Loader<Texture> {
  /** renderer: WebGLRenderer or WebGPURenderer. assets: the folder with worker.js and the .wasm files, for bundlers that leave them behind */
  constructor(renderer: object, options?: {manager?: LoadingManager; assets?: string | URL});
  parse(buffer: ArrayBuffer): Promise<Texture>;
  /** frees the worker. Loaded textures stay */
  dispose(): void;
}
