/**
 * Draws Nubby outside his basket, and his coins, with the Nubby kit. He belongs
 * to the picture of the heroes: the same lights, and nothing hides him.
 * In the basket homeView.ts draws him, as a part of the hut.
 */
import * as T from "three";
import type { Clip, Loop, Nubby } from "../../../assets/models/nubby/nubby";
import { nubby } from "../../../packages/content/src/index";
import { TICKS_PER_SECOND, type Player } from "@logans-world/simulation";
import { loadNubbyKit } from "./nubbyKit";
import type { NubbyInput, NubbyPlay } from "./nubbyPlay";
import type { Route } from "./route";

/** The picture follows a push of the rules this fast. Metres in one tick. */
const CATCH_UP = 0.16;
/** From the feet of a hero to the hand that takes a coin. Metres. */
const HAND = 1;

/**
 * He is black, and the room is dark blue: from the high camera he was a blob.
 * A soft light runs along his edge. The kit is not changed.
 */
function lightEdge(m: T.Material) {
  m.onBeforeCompile = (shader) => {
    const from = "#include <emissivemap_fragment>";
    if (!shader.fragmentShader.includes(from))
      throw new Error("The shader of Nubby changed: he needs a new light edge");
    shader.fragmentShader = shader.fragmentShader.replace(
      from,
      `${from}
float edgeOfNubby = 1. - saturate(dot(normal, normalize(vViewPosition)));
totalEmissiveRadiance += vec3(.42, .95, .5) * smoothstep(.35, .95, edgeOfNubby) * .8;`,
    );
  };
}

export function nubbyView(scene: T.Scene, play: NubbyPlay, route: Route, reducedMotion: boolean) {
  let kit: Nubby | null = null,
    clip: Clip | null = null,
    /** The clip that drops a coin plays up to this tick, if he only walks. */
    dropping = -1,
    shown = { x: 0, z: 0, yaw: 0 },
    before = shown,
    there = false;
  /** The number of each coin in the kit. */
  const coins = new Map<string, number>();

  function start(name: Clip, tick: number, rate = 1, then?: Loop) {
    if (!kit) return;
    kit.play(0, name, { tick, rate, then });
    clip = name;
  }
  return {
    get ready() {
      return kit !== null;
    },
    async load(renderer: T.WebGLRenderer, camera: T.Camera) {
      const made = await loadNubbyKit({
        coins: nubby.maxFloorCoins,
        reducedMotion,
        ground: (x, z) => play.way.foot({ x, z }),
      });
      const skins = new Set<T.Material>();
      made.root.traverse((n: T.Object3D) => {
        n.layers.set(1);
        if (n instanceof T.Mesh && n.material instanceof T.MeshStandardMaterial) skins.add(n.material);
      });
      skins.forEach(lightEdge);
      // Only the picture of the heroes shows layer 1, so the shaders are made for its lights.
      made.play(0, "Idle", { tick: 0 });
      made.sample(0);
      scene.add(made.root);
      await renderer.compileAsync(made.root, camera, scene);
      made.clear();
      made.root.visible = false;
      kit = made;
    },
    reset() {
      kit?.clear();
      coins.clear();
      clip = null;
      dropping = -1;
      there = false;
    },
    /**
     * One simulation tick: first the rules, then the picture. The rules do not
     * wait for the model, or what he does would depend on the time of the load.
     */
    step(tick: number, heroes: readonly Player[], input: NubbyInput) {
      const changes = play.step(tick, heroes, input);
      if (!kit || play.asleep) return;
      const { state } = play;
      before = shown;
      if (!there) {
        there = true;
        before = shown = { x: state.x, z: state.z, yaw: state.yaw };
        // The coins that he dropped before his model was there. They lie still.
        const fresh = new Set(changes.map((c) => c.type === "coin" && c.coin.id));
        for (const { id, x, z, ageTicks } of state.coins)
          if (!fresh.has(id)) coins.set(id, kit.coin({ tick: tick - ageTicks, from: { x, z }, to: { x, z } }));
      } else {
        const dx = state.x - shown.x,
          dz = state.z - shown.z,
          d = Math.hypot(dx, dz),
          k = d > CATCH_UP ? CATCH_UP / d : 1,
          turn = Math.atan2(Math.sin(state.yaw - shown.yaw), Math.cos(state.yaw - shown.yaw));
        shown = { x: shown.x + dx * k, z: shown.z + dz * k, yaw: shown.yaw + turn * 0.25 };
      }
      kit.place(0, { ...shown, y: play.way.foot(shown) });
      const speed = Math.hypot(shown.x - before.x, shown.z - before.z) * TICKS_PER_SECOND;
      for (const c of changes) {
        if (c.type === "punch") {
          start("Punch", tick);
          dropping = -1;
        } else if (c.type === "coin") {
          const { x, z } = c.coin,
            walks = c.coin.source === "walk";
          // The hop with the turn throws the coin. A punch has its own clip, so the coin only flies.
          const id = walks
            ? kit.play(0, "Drop", { tick, to: { x, z }, then: "Walk" })
            : kit.coin({ tick, from: { ...shown, y: play.way.foot(shown) + 0.4 }, to: { x, z } });
          if (walks) {
            clip = "Drop";
            dropping = tick + kit.facts.clips.Drop.ticks;
          }
          coins.set(c.coin.id, id!);
        } else {
          const id = coins.get(c.id);
          coins.delete(c.id);
          if (id === undefined) continue;
          const to = c.hero === null ? null : heroes[c.hero],
            coin = kit.read().coins.find((k) => k.id === id);
          if (to) kit.take(id, { tick, to: { x: to.x, y: route.height(to) + HAND, z: to.z } });
          else if (coin) kit.take(id, { tick, to: coin });
        }
      }
      // He stands still when something holds him, whatever the rules want.
      const still = speed < 0.2,
        { phase } = state,
        name: Clip =
          phase === "punch"
            ? "Punch"
            : phase === "scared"
              ? "Scared"
              : phase === "sit"
                ? "Sit"
                : still
                  ? "Idle"
                  : speed > nubby.walkMps * 1.25
                    ? "Run"
                    : "Walk";
      if (tick < dropping && (name === "Walk" || name === "Run" || name === "Idle")) return;
      dropping = -1;
      if (name === "Walk" || name === "Run") {
        const full = name === "Walk" ? nubby.walkMps : nubby.runMps,
          rate = Math.max(0.4, Math.round((speed / full) * 10) / 10);
        if (name !== clip || rate !== kit.read().nubbies[0]?.rate) start(name, tick, rate);
      } else if (name !== clip) start(name, tick);
    },
    /** here: the camera is where he is. t: the part of a tick that is over. */
    draw(camera: T.Camera, tick: number, here: boolean, t: number) {
      if (!kit) return;
      kit.root.visible = here && there;
      if (!kit.root.visible) return;
      const at = {
        x: T.MathUtils.lerp(before.x, shown.x, t),
        z: T.MathUtils.lerp(before.z, shown.z, t),
      };
      kit.place(0, { ...at, y: play.way.foot(at), yaw: shown.yaw });
      kit.view(camera);
      kit.sample(tick);
    },
    debug: () => ({ shown: !!kit?.root.visible, clip, coinsDrawn: kit?.read().coins.length ?? 0 }),
    dispose() {
      kit?.dispose();
    },
  };
}
export type NubbyView = ReturnType<typeof nubbyView>;
