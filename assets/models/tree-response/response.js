// Tree reaction to a player shot: when each clip plays, and one optional helper that puts it on the tree.
// It decides nothing about the game. The caller says what happened; this file only shows it.
import facts from "./response.json" with { type: "json" };

const { clips, effects, sockets, timing } = facts;
const HZ = facts.ticksPerSecond, HALF = clips.Dazed.mayLeaveEvery;
export { facts };

/** Which stagger fits: "StaggerBack" when the shot comes from the side that the trunk faces, else "StaggerForward". */
export const staggerFor = (flight, facing) => (flight.x * facing.x + flight.z * facing.z <= 0 ? "StaggerBack" : "StaggerForward");

/**
 * Timeline of one reaction. Tick 0 is the contact.
 *   outcome   "miss" | "glance" | "hit"
 *   stagger   "StaggerBack" | "StaggerForward"      (hit only)
 *   within    ticks until the tree must be ready again. The daze fills the time in between. (hit only)
 *   reduced   true for reduced motion: slow poses, one still effect frame, no shaking
 */
export function plan(outcome, { stagger = "StaggerBack", within = timing.minimumWin + 2 * HALF, reduced = false } = {}) {
  const body = [], shown = [];
  const add = (list, item) => (list.push({ ...item, to: item.from + item.ticks }), item.from + item.ticks);
  if (outcome === "miss") add(shown, { effect: "miss", from: 0, ticks: reduced ? 6 : effects.miss.ticks, still: reduced ? 3 : null });
  else if (outcome === "glance") {
    if (!reduced) add(body, { clip: "Glance", from: 0, ticks: clips.Glance.ticks });
    add(shown, { effect: "glance", from: 0, ticks: reduced ? 12 : effects.glance.ticks, still: reduced ? 4 : null });
  } else if (outcome === "hit") {
    const first = reduced ? "Slump" : stagger, last = reduced ? clips.Slump.ticks : clips.Recover.ticks;
    if (!clips[first]) throw new Error("Unknown stagger " + stagger);
    const fits = Number.isFinite(within) && within >= clips[first].ticks + last;
    const daze = fits ? Math.floor((within - clips[first].ticks - last) / HALF) * HALF : 0;
    let t = add(body, { clip: first, from: 0, ticks: clips[first].ticks });
    if (daze) t = add(body, { clip: "Dazed", from: t, ticks: daze, still: reduced ? 0 : null });
    if (fits) t = add(body, reduced ? { clip: "Slump", from: t, ticks: last, backwards: true } : { clip: "Recover", from: t, ticks: last });
    add(shown, { effect: "hit", from: 0, ticks: reduced ? 18 : effects.hit.ticks, still: reduced ? 5 : null });
    const until = fits ? t - 12 : t;
    add(shown, { effect: "daze", from: timing.dazeFrom, ticks: until - timing.dazeFrom, still: reduced ? 0 : null });
  } else throw new Error("Unknown outcome " + outcome);
  const ticks = Math.max(0, ...body.map((b) => b.to));
  // A win with too little time stays dazed at its end. Then the next cast clip must blend in, see README.
  return { outcome, reduced, body, effects: shown, ticks, endPose: outcome === "hit" && !body.some((b) => b.clip === "Recover" || b.backwards) ? "dazed" : "caster",
    end: Math.max(ticks, ...shown.map((e) => e.to)) };
}

/** What to show at a tick: { clip, time } for the tree or null, and [{ effect, time, size }]. Pure, so any tick can be asked in any order. */
export function sample(p, tick) {
  const seconds = (item, ticks) => {
    const at = item.still ?? tick - item.from;
    return (item.backwards ? ticks - at : clips[item.clip]?.loop || effects[item.effect]?.loop ? (at === ticks ? 0 : at % ticks) : Math.min(at, ticks)) / HZ;
  };
  const now = p.body.find((b) => tick >= b.from && (tick < b.to || tick === p.ticks && b.to === tick)) ?? // the last tick shows the exact end pose
    (tick >= p.ticks && p.endPose === "dazed" ? { clip: "Dazed", from: p.ticks, still: 0 } : null);
  return {
    done: tick >= p.end || tick < 0,
    clip: now && tick >= 0 ? { name: now.clip, time: seconds(now, clips[now.clip].ticks) } : null,
    effects: p.effects.filter((e) => tick >= e.from && tick < e.to).map((e) => ({
      effect: e.effect, time: seconds(e, effects[e.effect].ticks),
      size: e.effect === "daze" ? Math.min(1, (tick - e.from + 1) / timing.dazeFade, (e.to - tick) / timing.dazeFade) : 1,
    })),
  };
}

/** Loads the clips and the four effects. Share the result between trees. */
export async function loadResponse(GLTFLoader, base = import.meta.url) {
  const loader = new GLTFLoader(), get = (file) => loader.loadAsync(new URL(file, base).href);
  const names = Object.keys(effects), [body, ...rest] = await Promise.all([facts.file, ...names.map((n) => effects[n].file)].map(get));
  return { clips: body.animations, effects: Object.fromEntries(names.map((n, i) => [n, rest[i]])) };
}

/**
 * Optional helper. It evaluates clips directly, without a mixer, so any tick can be drawn in any order.
 *   tree     the group that holds the loaded tree.glb. The helper writes the seven clip joints only.
 *   parent   where the effects go (normally the scene). They must not be inside the tree: the game fades the tree.
 */
export function bindResponse(T, tree, parent, loaded) {
  const joints = facts.clipOwns.map((name) => tree.getObjectByName(name));
  if (joints.some((j) => !j)) throw new Error("The tree has no " + facts.clipOwns[joints.findIndex((j) => !j)]);
  const parts = { position: "position", quaternion: "quaternion", scale: "scale" };
  const compile = (clip, root) => clip.tracks.map((track) => {
    const cut = track.name.lastIndexOf("."), node = root.getObjectByName(track.name.slice(0, cut)), prop = parts[track.name.slice(cut + 1)];
    if (!node || !prop) throw new Error(`Cannot bind ${clip.name}: ${track.name}`);
    return { value: node[prop], read: track.createInterpolant() };
  });
  const body = Object.fromEntries(loaded.clips.map((c) => [c.name, compile(c, tree)]));
  const shows = Object.fromEntries(Object.entries(loaded.effects).map(([name, gltf]) => {
    const object = gltf.scene.clone(); // stays on layer 0, so both heroes and the danger ring always draw over it
    object.visible = false;
    parent.add(object);
    return [name, { object, tracks: compile(gltf.animations[0], object) }];
  }));
  const show = (tracks, time) => { for (const t of tracks) t.value.fromArray(t.read.evaluate(time)); };
  const copy = () => joints.map((j) => [j.position.clone(), j.quaternion.clone(), j.scale.clone()]);
  const v = new T.Vector3(), away = new T.Vector3();
  let current = null, saved = null;

  function write(pose) { joints.forEach((j, i) => { j.position.copy(pose[i][0]); j.quaternion.copy(pose[i][1]); j.scale.copy(pose[i][2]); }); }
  return {
    get plan() { return current; },
    objects: Object.values(shows).map((s) => s.object),
    /** flight: unit XZ direction of the shot. from: XZ position of the tree foot is read from the tree. end: world point of a miss. */
    start(outcome, { flight, facing, end, ...options }) {
      this.clear();
      current = plan(outcome, { ...options, stagger: options.stagger ?? staggerFor(flight, facing ?? { x: 0, z: 1 }) });
      saved = copy();
      tree.getWorldPosition(v);
      const { axisHeight, radius } = sockets.contact;
      for (const { effect } of current.effects) {
        const { object } = shows[effect];
        if (effect === "miss") object.position.copy(end);
        else object.position.set(v.x - flight.x * radius, v.y + axisHeight, v.z - flight.z * radius);
        object.lookAt(away.copy(object.position).sub(v.set(flight.x, 0, flight.z))); // lookAt turns +Z, so aim it backwards
        tree.getWorldPosition(v);
      }
      return current;
    },
    /** Draw one tick of the reaction. Returns false when nothing is left to show. */
    at(tick) {
      if (!current) return false;
      const now = sample(current, tick);
      for (const s of Object.values(shows)) s.object.visible = false;
      if (now.clip) {
        show(body[now.clip.name], now.clip.time);
        const k = Math.min(1, (tick + 1) / timing.blendIn); // leaves the pose that the tree had at contact
        if (k < 1) joints.forEach((j, i) => { j.position.lerp(saved[i][0], 1 - k); j.quaternion.slerp(saved[i][1], 1 - k); j.scale.lerp(saved[i][2], 1 - k); });
      }
      for (const { effect, time, size } of now.effects) {
        const { object, tracks } = shows[effect];
        object.visible = true;
        show(tracks, time);
        object.scale.setScalar(size);
        if (effect === "daze") {
          const node = tree.getObjectByName(sockets.crown.node);
          node.updateWorldMatrix(true, false);
          object.position.copy(node.localToWorld(v.fromArray(sockets.crown.position)));
          object.rotation.set(0, 0, 0);
        }
      }
      return !now.done;
    },
    /** Stop at once. Every joint returns to the transform it had at start(), and every effect is hidden. */
    clear() {
      if (saved) write(saved);
      for (const s of Object.values(shows)) s.object.visible = false;
      current = saved = null;
    },
    dispose() { this.clear(); for (const s of Object.values(shows)) s.object.removeFromParent(); },
  };
}
/** Frees the shared geometry and materials after the last helper is gone. */
export function disposeResponse(loaded) {
  for (const gltf of Object.values(loaded.effects)) gltf.scene.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); });
}
