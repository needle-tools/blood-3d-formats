// Prefiltered environments from KTX2 files for three.js from r163 on, also for versions that are too old for brb/three. No WebGPU needed, and nothing else of brb gets loaded
import {FileLoader,Loader} from "three";
import {createPool} from "./pool.js";
import {hdrTexture} from "./ktx2-three.js";

/**
 * scene.environment = await new EnvironmentLoader(renderer).loadAsync("sky.ktx2"). For UASTC HDR, ASTC HDR, BC6H and half floats, as a cube map or in the layout that three.js
 * used until r186. The texture has the layout of this three.js: the other one is converted in a worker. assets: as for createTextureLoader()
 */
export class EnvironmentLoader extends Loader{
 constructor(renderer,{manager,assets}={}){super(manager);this.renderer=renderer;this.pool=createPool({workers:1,base:assets&&new URL(String(assets).replace(/\/?$/,"/"),globalThis.document?.baseURI??globalThis.location?.href)})}
 load(url,onLoad,onProgress,onError){const f=new FileLoader(this.manager),no=onError??(e=>console.error(e));f.setPath(this.path);f.setResponseType("arraybuffer");f.setRequestHeader(this.requestHeader);f.setWithCredentials(this.withCredentials);f.load(url,b=>this.parse(b).then(onLoad,no),onProgress,no)}
 /** ArrayBuffer -> Promise<Texture>. The buffer stays usable */
 parse(buffer){return hdrTexture(this.renderer,this.pool,new Uint8Array(buffer))}
 /** frees the worker. Textures stay */
 dispose(){this.pool.dispose()}
}
