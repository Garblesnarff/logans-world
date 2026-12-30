// Makes place for the room at the foot of the real blue stairs. blue-entrance itself does not change.
import layout from "./layout.js";

/**
 * Hides what stands in the way of the room in a live blue entrance: whole meshes, single copies and floor triangles beyond the last step.
 * root: the root of createBlueEntrance. Returns a function that puts everything back. The list is layout.join.drops.
 */
export function clearEntrance(T, root) {
  const { beyond, meshes, instances, triangles } = layout.join.drops, undo = [], m = new T.Matrix4(), none = new T.Matrix4().makeScale(0, 0, 0);
  for (const n of root.children) {
    if (!n.isMesh) continue;
    if (meshes.includes(n.name)) { const was = n.visible; n.visible = false; undo.push(() => { n.visible = was; }); }
    else if (instances.includes(n.name)) {
      if (!n.isInstancedMesh) { if (n.position.z < beyond) { const was = n.visible; n.visible = false; undo.push(() => { n.visible = was; }); } continue; }
      for (let i = 0; i < n.count; i++) {
        n.getMatrixAt(i, m);
        if (m.elements[14] >= beyond) continue;
        const old = m.clone();
        n.setMatrixAt(i, none); undo.push(() => { n.setMatrixAt(i, old); n.instanceMatrix.needsUpdate = true; });
      }
      n.instanceMatrix.needsUpdate = true;
    } else if (triangles.includes(n.name)) { // the floor of the balcony: the same mesh as the meadow in front of the gate
      const g = n.geometry, at = g.attributes.position, whole = g.index, keep = [], count = whole ? whole.count : at.count, id = (i) => (whole ? whole.getX(i) : i);
      for (let i = 0; i < count; i += 3) { const t = [id(i), id(i + 1), id(i + 2)]; if (t.reduce((s, k) => s + at.getZ(k), 0) / 3 + n.position.z >= beyond) keep.push(...t); }
      g.setIndex(keep); undo.push(() => g.setIndex(whole));
    }
  }
  return () => { while (undo.length) undo.pop()(); };
}
