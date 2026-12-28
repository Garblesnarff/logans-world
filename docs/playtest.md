# First playtest

Use one private test arena. The goal is for both players to stay visible and explain a hit. Keep the family map, recordings and final terrain outside the prototype.

## Shared conventions

- One unit is one metre. Y points up. Forward at zero yaw is −Z. Positions locate feet. A standing player is 1.7 m tall.
- Web samples each device independently and maps camera-relative motion into world XZ. Emit at most one MovementInput per slot per tick. Keep held movement across ticks and deliver a dodge press once. Missing slots supply neutral input.
- Simulation advances at 60 Hz. Tick counts completed steps. Neon owns stepMovement in packages/simulation/src/movement.ts. It takes WorldState and readonly MovementInput[], returns a new WorldState and advances the tick once. A dodge boosted for 18 steps has 17 remaining after its first step.
- Muse owns solveCamera in apps/web/src/camera/index.ts. Read player positions without mutating them. Return eye and target for a 50° vertical field of view. Yaw and pitch are radians. Positive yaw moves the eye toward +X from +Z. Web owns wall clearance, input and projection.
- Claude owns assets/models/tree/tree.glb. Use glTF metres with base at origin, Y up and face toward −Z. The Aim pivot controls the casting direction. Use a stand-in until reimport checks pass.
- Codex owns package exports, dependencies, browser entry and integration. Never let the camera or rig decide damage. Keep the sweep trainer separate from the returning tree.

## Order

Movement, camera math and the model can proceed independently. Join movement and camera in the browser before evaluating combat. Add the trainer next. Record the exact build and distinguish injected controls from physical devices. Test the casting tree only after both players understand the trainer.
