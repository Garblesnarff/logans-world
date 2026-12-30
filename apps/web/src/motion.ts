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
  let current = idle.play();
  const dt = 1 / TICKS_PER_SECOND;
  return {
    get name() {
      return current.getClip().name;
    },
    get time() {
      return current.time;
    },
    reset() {
      mixer.stopAllAction();
      current = idle.reset().play();
      mixer.update(0);
    },
    step(distance: number, previous: number, remaining: number, shootAge = 0) {
      const next =
        remaining > 0 || previous > 0
          ? dodge
          : shootAge
            ? shoot
            : distance > 1e-7
              ? walk
              : idle;
      if (next === shoot && shootAge === 1 && current === shoot)
        shoot.reset().play();
      if (next !== current) {
        next
          .reset()
          .play()
          .crossFadeFrom(
            current,
            next === dodge || next === shoot ? 0.03 : 0.08,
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
        shoot.paused = false;
      }
      if (next === walk) walk.timeScale = distance / (dt * walkMps);
      mixer.update(dt);
    },
  };
}
