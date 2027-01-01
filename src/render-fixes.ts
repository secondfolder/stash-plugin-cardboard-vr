import { type Display, type Matrix4, type Vr, warnOnce } from "./vr-internals.ts";

/**
 * The VR library calls `Matrix4.getInverse()`, which newer versions of three.js don't have, so Cardboard mode's first
 * frame throws and nothing is drawn. Does nothing where the method is there.
 */
export function addGetInverse(vr: Vr): void {
  const prototype = vr.camera?.matrixWorld.constructor.prototype as Matrix4 | undefined;
  if (!prototype || prototype.getInverse) return;
  if (!prototype.invert) return warnOnce("three.js has changed, so Cardboard mode may stay black.");
  prototype.getInverse = function (m) {
    return this.copy(m).invert();
  };
}

/**
 * Newer versions of three.js take pictures to be in linear light unless they're marked as sRGB, which videos and posters
 * are, and then make everything sRGB as it's drawn. The VR library doesn't mark them, so they're made brighter a second
 * time, and look pale. So have it draw colours as they are, as older versions do. Call before adding pictures of our own.
 */
export function keepColours({ renderer, videoTexture }: Vr): void {
  if (renderer?.outputColorSpace === "srgb" && videoTexture?.colorSpace === "")
    renderer.outputColorSpace = "srgb-linear";
}

/**
 * The VR library shows the poster until the video plays. If the poster loads after that, it stays over the video for good.
 * Call while the video's playing. Does nothing in versions without posters.
 */
export function showVideoNotPoster(vr: Vr): void {
  if (!vr.usingPoster) return;
  vr.scene?.traverse(({ material }) => {
    if (!material || !vr.posterTexture || material.map !== vr.posterTexture) return;
    material.map = vr.videoTexture;
    material.needsUpdate = true;
  });
  vr.usingPoster = false;
}

const guarded = new WeakSet<Display>();
/**
 * The display's lens correction sets up its drawing while three.js's vertex array is still bound, which corrupts the last
 * thing three.js drew: the right eye. So put the vertex array aside meanwhile.
 */
export function guardVertexArray(display: Display): void {
  if (guarded.has(display)) return;
  guarded.add(display);
  const submitFrame = display.submitFrame;
  display.submitFrame = function (...args) {
    // Null if the canvas is on WebGL 1, which older versions of Stash use and which hasn't got the problem
    const gl = this.layer_?.source.getContext("webgl2");
    if (!gl) return submitFrame.apply(this, args);
    const vertexArray = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.bindVertexArray(null);
    try {
      submitFrame.apply(this, args);
    } finally {
      gl.bindVertexArray(vertexArray);
    }
  };
}
