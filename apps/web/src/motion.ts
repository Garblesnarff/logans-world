import * as T from "three";
import { TICKS_PER_SECOND } from "@logans-world/simulation";

// Sample only on simulation steps. Camera redraws, pause and knockout never
// advance a clip. These actions write model-local joints, never world poses.
export function bindMotion(
  model: T.Object3D,
  clips: T.AnimationClip[],
  walkMps: number,
  dodgeDuration: number,
) {
  const mixer = new T.AnimationMixer(model);
  function action(name: string) {
    const clip = T.AnimationClip.findByName(clips, name);
    if (!clip) throw new Error("Missing adventurer clip: " + name);
    return mixer.clipAction(clip);
  }
  const shoot = action("Shoot");
  shoot.setLoop(T.LoopOnce, 1);
  shoot.clampWhenFinished = true;
  const idle = action("Idle"),
    walk = action("Walk"),
    dodge = action("Dodge");
  dodge.setLoop(T.LoopOnce, 1);
  dodge.clampWhenFinished = true;
  let swing: T.AnimationAction | null = null,
    away: T.AnimationAction | null = null;
  let current = idle.play();
  const dt = 1 / TICKS_PER_SECOND;
  return {
    get name() {
      return current.getClip().name;
    },
    get time() {
      return current.time;
    },
    /** The clips of the golden pickaxe. They come later than the hero does. */
    addMining(mining: Record<string, T.AnimationClip>) {
      swing = mixer.clipAction(mining.MineSwing).setLoop(T.LoopOnce, 1);
      away = mixer.clipAction(mining.MineAway).setLoop(T.LoopOnce, 1);
      away.clampWhenFinished = true;
    },
    reset() {
      mixer.stopAllAction();
      current = idle.reset().play();
      mixer.update(0);
    },
    /** swingAge: ticks since the press of a pickaxe swing, or -1. */
    step(
      distance: number,
      previous: number,
      remaining: number,
      shootAge = 0,
      swingAge = -1,
    ) {
      const still = distance <= 1e-7;
      // After a swing, a hero who stands still puts the pickaxe away.
      const stow =
        away && still && (current === swing || (current === away && !away.paused));
      const next =
        remaining > 0 || previous > 0
          ? dodge
          : swing && swingAge >= 0
            ? swing
            : shootAge
              ? shoot
              : stow
                ? away!
                : still
                  ? idle
                  : walk;
      if (next === shoot && shootAge === 1 && current === shoot)
        shoot.reset().play();
      if (next !== current) {
        next
          .reset()
          .play()
          .crossFadeFrom(
            current,
            next === dodge || next === shoot || next === swing ? 0.03 : 0.08,
            false,
          );
        current = next;
      }
      if (next === dodge) {
        // Also handles a model finishing loading partway through a dodge.
        const elapsed = dodgeDuration - remaining;
        if (elapsed === 1) dodge.paused = false;
        dodge.time = ((elapsed - 1) * dodge.getClip().duration) / dodgeDuration;
        dodge.timeScale = dodge.getClip().duration / (dodgeDuration * dt);
      }
      if (next === shoot) {
        shoot.time = (shootAge - 1) * dt;
        shoot.paused = true;
      }
      if (next === swing) {
        swing!.time = swingAge * dt;
        swing!.paused = true;
      }
      if (next === walk) walk.timeScale = distance / (dt * walkMps);
      mixer.update(dt);
    },
  };
}
