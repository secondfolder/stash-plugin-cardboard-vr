import type { BufferAttribute, Geometry, Material, Mesh, Texture, Vr } from "./vr-internals.ts";

type Constructor<T, A extends unknown[]> = new (...args: A) => T;

/** Neither three.js version says what its parts are called, and there may be several on the page. So they're taken from
 * the video's own */
export type ThreeParts = {
  makeMesh(positions: number[], uvs: number[], index: number[], picture: HTMLCanvasElement): Mesh;
};

/** three.js's numbers for these */
export const BOTH_SIDES = 2;
const LINEAR = 1006;

/** The class something's made from that has a method of its own, going up through what it extends */
function classWith(thing: object, method: string): unknown {
  let prototype = Object.getPrototypeOf(thing);
  while (prototype && !Object.hasOwn(prototype, method)) prototype = Object.getPrototypeOf(prototype);
  return prototype?.constructor;
}

/** Undefined if three.js has changed too much */
export function findParts({ movieScreen: screen, videoTexture }: Vr): ThreeParts | undefined {
  if (!screen?.material?.isMeshBasicMaterial || !screen.material.map) return undefined;
  const MeshClass = screen.constructor;
  const Basic = screen.material.constructor as Constructor<Material, [object]>;
  const Buffer = classWith(screen.geometry, "computeBoundingSphere") as Constructor<Geometry, []> | undefined;
  const Picture = classWith(screen.material.map, "transformUv") as
    | Constructor<Texture, [HTMLCanvasElement]>
    | undefined;
  if (!Buffer || !Picture) return undefined;
  const Attribute: BufferAttribute["constructor"] = screen.geometry.attributes.position.constructor;

  return {
    makeMesh(positions, uvs, index, picture) {
      const geometry = new Buffer();
      const set = (geometry.setAttribute ?? geometry.addAttribute)?.bind(geometry);
      set?.("position", new Attribute(new Float32Array(positions), 3));
      set?.("uv", new Attribute(new Float32Array(uvs), 2));
      geometry.setIndex(index);
      const map = new Picture(picture);
      map.generateMipmaps = false;
      map.minFilter = LINEAR;
      // Its colours are to be treated as the video's are. See `keepColours`
      if ("colorSpace" in map) map.colorSpace = videoTexture?.colorSpace;
      map.needsUpdate = true;
      const mesh = new MeshClass(geometry, new Basic({ map, transparent: true, depthTest: false, side: BOTH_SIDES }));
      mesh.frustumCulled = false;
      return mesh;
    },
  };
}
