import { Stone } from "./field.js";

export function group(width, bind) {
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
  return {
    props,
    reset() {
      for (const p of props) {
        p.stone.reset();
        p.upload(new Set());
      }
    },
    impact(ids, x, y, z, r) {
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
