// The small things that fly, for ice-boss.js, ice-floor.js and grotto.js. Fixed pools: nothing is made while the game runs. Only drawing: the same tick gives the same picture.
export const TAU = Math.PI * 2;
export const step = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
export const mix = (a, b, f) => a + (b - a) * f;
/** A number from 0 to 1 that depends only on its arguments. */
export const rand = (seed, i, k) => { let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** sizes: { Blob: 96, ... } with the names of effects.glb. */
export async function createFx(T, GLTFLoader, root, sizes) {
  // A literal address: a bundler only emits a file when it can read its name here.
  const { scene } = await new GLTFLoader().loadAsync(new URL("./effects.glb", import.meta.url).href), parts = {}, old = new Set();
  scene.traverse((n) => { if (n.isMesh) { parts[n.name] = n.geometry; old.add(n.material); } });
  const bright = new T.MeshBasicMaterial({ vertexColors: true }), lit = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.55, flatShading: true });
  const o = new T.Object3D(), eye = new T.Quaternion(), up = new T.Vector3(0, 1, 0), dir = new T.Vector3(), tint = new T.Color(), pools = {};
  for (const [name, n] of Object.entries(sizes)) { const m = new T.InstancedMesh(parts[name], name === "Puff" ? lit : bright, n); m.name = name; m.count = 0; m.visible = m.frustumCulled = false; m.setColorAt(0, tint); root.add(m); pools[name] = m; }
  return {
    pools,
    view(camera) { camera.getWorldQuaternion(eye); },
    begin() { for (const m of Object.values(pools)) m.count = 0; },
    /** turn: radians. face: the flat side looks at the camera. A full pool drops the piece. */
    emit(name, x, y, z, size, color = 0xffffff, { turn = 0, face = false, flat = 1, upright = false } = {}) {
      const m = pools[name]; if (size < 0.01 || m.count >= m.instanceMatrix.count) return;
      o.position.set(x, y, z); if (face) { o.quaternion.copy(eye); o.rotateZ(turn); } else o.rotation.set(upright ? 0 : turn * 0.6, turn, 0);
      o.scale.set(size, size * flat, size); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count++, tint.setHex(color));
    },
    /** One smooth string from a to b. */
    string(name, a, b, wide, color) {
      const m = pools[name], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (len < 0.01 || m.count >= m.instanceMatrix.count) return;
      o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); o.quaternion.setFromUnitVectors(up, dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).divideScalar(len));
      o.scale.set(wide, len / 0.34, wide); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count++, tint.setHex(color));
    },
    end() { for (const m of Object.values(pools)) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; } },
    dispose() { for (const m of Object.values(pools)) { m.removeFromParent(); m.dispose(); } for (const g of Object.values(parts)) g.dispose(); for (const m of [bright, lit, ...old]) m.dispose(); },
  };
}
