import type {Floor, LightOptions, Matrix, Model, Renderer} from "./gltf.js";
type Numbers = ArrayLike<number>;
export interface NodeOptions {
  name?: string;
  position?: Numbers;
  /** quaternion: x, y, z, w */
  rotation?: Numbers;
  /** three numbers, or one for all */
  scale?: Numbers | number;
  visible?: boolean;
}
/** something with a place. The lists can't be changed in place: set new ones */
export class Node {
  constructor(options?: NodeOptions);
  name: string;
  visible: boolean;
  readonly parent: Node | null;
  readonly children: readonly Node[];
  get position(): readonly number[];
  set position(v: Numbers);
  get rotation(): readonly number[];
  set rotation(v: Numbers);
  get scale(): readonly number[];
  set scale(v: Numbers | number);
  /** the place within the parent as a matrix */
  get local(): readonly number[];
  set local(v: Matrix);
  /** the place in the world as a matrix */
  readonly world: number[];
  /** visible, and everything above it too */
  readonly shown: boolean;
  /** returns the first of them */
  add<T extends Node>(node: T, ...more: Node[]): T;
  remove(): this;
  each(f: (node: Node) => void): void;
  find(name: string): Node | null;
  /** turns cameras and lights to a point in the world, and the +z side of everything else */
  lookAt(point: Numbers, up?: Numbers): this;
}
/** shines along its -z axis */
export class Light extends Node {
  constructor(options?: NodeOptions & LightOptions);
  type: "directional" | "point" | "spot";
  color: Numbers;
  intensity: number;
  range: number;
  innerConeAngle: number;
  outerConeAngle: number;
  shadow: LightOptions["shadow"];
}
/** looks along its -z axis */
export class Camera extends Node {
  constructor(options?: NodeOptions & {fov?: number; height?: number | null; near?: number | null; far?: number | null});
  /** angle from the bottom to the top of the picture. Default: 45 degrees */
  fov: number;
  /** a picture without perspective that shows this height */
  height: number | null;
  /** null: found from what is in the scene */
  near: number | null;
  far: number | null;
}
/** a model in the tree. Its children are the nodes of the file */
export class ModelNode extends Node {
  constructor(model: Model, options?: NodeOptions);
  readonly model: Model;
  /** the nodes of the file, by their number in it */
  readonly parts: readonly Node[];
  readonly cameras: Camera[];
  readonly clips: {name: string; duration: number}[];
  pose(clip: number | number[] | null, seconds?: number): void;
  clone(options?: NodeOptions): ModelNode;
}
export interface SceneOptions {
  /** linear color */
  background?: Numbers;
  floor?: boolean | Floor;
}
export class Scene extends Node {
  constructor(renderer: Renderer, options?: SceneOptions);
  background: Numbers;
  /** in seconds, for materials that move by themselves */
  time: number;
  floor: boolean | Floor;
  add(model: Model, options?: NodeOptions): ModelNode;
  add<T extends Node>(node: T, ...more: Node[]): T;
  /** the box around all models, or null */
  readonly box: {min: number[]; max: number[]} | null;
  /** target: not needed if the renderer was made for a canvas */
  render(camera: Camera, target?: GPUTexture): void;
}
export function createScene(renderer: Renderer, options?: SceneOptions): Scene;
