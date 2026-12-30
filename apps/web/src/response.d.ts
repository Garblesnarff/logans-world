declare module "*tree-response/response.js" {
  type Loaded = {
    clips: import("three").AnimationClip[];
    effects: Record<
      string,
      import("three/examples/jsm/loaders/GLTFLoader.js").GLTF
    >;
  };
  export function bindResponse(
    three: typeof import("three"),
    boss: import("three").Group,
    scene: import("three").Scene,
    loaded: Loaded,
  ): {
    start(
      outcome: "hit" | "miss",
      options: {
        flight: import("three").Vector3;
        facing: { x: number; z: number };
        end: import("three").Vector3;
        within: number;
        reduced: boolean;
      },
    ): void;
    clear(): void;
    dispose(): void;
    at(tick: number): boolean;
  };
  export function disposeResponse(loaded: Loaded): void;
}
