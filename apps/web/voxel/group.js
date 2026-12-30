import { Stone } from "./field.js";

import {
  breakableConfig,
  createBreakables,
  stepBreakables,
  readBreakable,
} from "../../../packages/simulation/src/breakable.ts";

// Leave material intact for the full 80-hit stress sequence.
const stress = readBreakable({
  ...breakableConfig,
  materials: {
    stone: {
      ...breakableConfig.materials.stone,
      maxIntegrity: 100,
      integrityLossPerHit: 1,
    },
  },
});
export function group(width, bind, simulation = true) {
  if (![1, 2, 3, 4].includes(width)) throw new RangeError("Invalid grid");
  const props = Array.from({ length: width ** 2 }, (_, id) => {
    const stone = new Stone();
    const { mesh, upload } = bind(stone);
    mesh.position.set(
      ((id % width) - (width - 1) / 2) * 0.62,
      1.006 + Math.floor(id / width) * 0.62,
      1,
    );
    return { stone, mesh, upload };
  });
  const specs = props.map((_, i) => ({ propId: String(i), material: "stone" }));
  let config = breakableConfig,
    state = createBreakables(specs),
    sequence = 0;
  return {
    props,
    get state() {
      return state;
    },
    reset(benchmark = false) {
      sequence = 0;
      config = benchmark ? stress : breakableConfig;
      state = createBreakables(specs, config);
      for (const p of props) {
        p.mesh.visible = true;
        p.stone.reset();
        p.upload(new Set());
      }
    },
    impact(ids, x, y, z, r, hitId = String(++sequence)) {
      // Radius zero is a diagnostic probe outside the material damage model.
      if (r !== 0 && (simulation || config === stress)) {
        const result = stepBreakables(
          state,
          ids.map((id) => ({
            hitId,
            propId: String(id),
            pointMm: { x, y, z },
            cutRadiusMm: r,
          })),
          config,
        );
        for (const event of result.events) {
          const p = props[Number(event.propId)];
          if (event.type === "broken") p.mesh.visible = false;
          else {
            const { x, y, z } = event.pointMm;
            p.upload(p.stone.cut(x, y, z, event.cutRadiusMm));
          }
        }
        state = result.state;
        return result;
      }
      for (const id of new Set(ids)) {
        const p = props[id];
        p.upload(p.stone.cut(x, y, z, r));
      }
    },
    total(key) {
      return props.reduce((sum, p) => sum + p.stone[key], 0);
    },
  };
}
