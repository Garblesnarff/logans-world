/**
 * The Nubby kit, for the two pictures of him: in the basket of the hut, and
 * beside the heroes. They are in two scenes with other lights, so each has its
 * own model. But the files are read only once.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const files = new Map<string, ReturnType<GLTFLoader["loadAsync"]>>();

/**
 * The kit makes a loader for itself. This one reads each file once. The kit
 * changes what it gets and throws it away at the end, so it gets a copy.
 */
export class SharedLoader {
  async loadAsync(url: string) {
    let file = files.get(url);
    if (!file) {
      file = new GLTFLoader().loadAsync(url);
      files.set(url, file);
      // The next one may try again.
      file.catch(() => files.delete(url));
    }
    const gltf = await file,
      scene = gltf.scene.clone(true);
    scene.traverse((n) => {
      if (!(n instanceof T.Mesh)) return;
      n.geometry = n.geometry.clone();
      n.material = n.material.clone();
    });
    return { ...gltf, scene };
  }
}

export async function loadNubbyKit(
  options: NonNullable<Parameters<typeof import("../../../assets/models/nubby/nubby").createNubby>[2]>,
) {
  const { createNubby } = await import("../../../assets/models/nubby/nubby.js");
  return createNubby(T, SharedLoader, options);
}
