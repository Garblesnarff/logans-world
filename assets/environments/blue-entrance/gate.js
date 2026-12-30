// The unrolling road: pure geometry, timing and passage rules. No rendering and no browser.
// Metres, Y up. The players arrive from +Z and walk toward -Z. The curl faces +Z.
export const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
export const ease = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));

/** One long road rolled up tight. Both strands keep their length and their block size in every pose. */
export const ROLL = {
  radius: 3.15, centre: 1.95, z: -0.95, // tunnel radius, axis height, middle of the closed roll
  turn: 0.8, eye: 0.62,                 // radial step of one full turn, radius of the hub
  length: 0.62, pitch: 3.45, start: -2.45, // block length, forward step of one open turn, angle of the outer end
};
export const DECK = { count: 11, depth: 0.7, drop: 0.32, near: -0.02, half: 1.6 };
export const END = DECK.near - DECK.count * DECK.depth; // far edge of the bridge

function strand(outer, lead, width) {
  const n = Math.floor((Math.PI * (outer ** 2 - ROLL.eye ** 2)) / ROLL.turn / ROLL.length);
  return Array.from({ length: n }, (_, i) => {
    const s = (i + 0.5) * ROLL.length;
    return { s, tight: Math.sqrt(outer ** 2 - (ROLL.turn * s) / Math.PI), depth: ((s / (TAU * ROLL.radius)) + lead) * ROLL.pitch, width: width(i / n) };
  });
}
export const STRANDS = {
  pale: strand(ROLL.radius, 0, (t) => mix(1.9, 1.15, t)),
  blue: strand(ROLL.radius - 0.4, 0.5, (t) => mix(1.15, 0.8, t)),
};

/** Block poses round a level axis: angle, radius and z. The renderer shears the whole curl down by SLOPE * stretch, so it keeps its room above the path.
 * stretch pulls the flat curl into a horn, flare opens the horn into a tunnel. */
export function pose(strand, { stretch = 0, flare = 0, twist = 0, ripple = 0 }, out = []) {
  let angle = ROLL.start + twist;
  for (let i = 0; i < strand.length; i++) {
    const b = strand[i], r = mix(b.tight, ROLL.radius, flare), half = ROLL.length / r / 2;
    angle += half;
    const o = (out[i] ??= {});
    o.angle = angle; o.r = r;
    o.z = ROLL.z - b.depth * stretch + ripple * Math.sin(b.s * 0.55) * (1 - stretch);
    angle += half;
  }
  return out;
}
export const hub = ({ stretch, flare }) => {
  const z = mix(ROLL.z, END + 0.9, stretch);
  return { y: ROLL.centre + ease(0.1, 0.9, flare) * 2.15 + SLOPE * stretch * z, z };
};
/** Bridge slab i: slides out from under the terrace, runs down the slope and rises into its place as a level tread. */
export function slab(i, deck) {
  const travel = DECK.count * DECK.depth, z = DECK.near - (i + 0.5) * DECK.depth + travel * (1 - ease(0, 0.62, deck));
  return { y: height(z) - DECK.drop * (1 - ease(0.62 + i * 0.022, 0.75 + i * 0.022, deck)), z };
}

/** The whole show on one ruler, in seconds. A scrubber can visit every moment. */
export const TIME = { awake: 1.8, open: 7.2, hold: 9.2, warn: 10.6, end: 15.2 };
export function track(t, reduced = false) {
  t = clamp(t, 0, TIME.end);
  const state = t <= 0 || t >= TIME.end ? "dormant" : t < TIME.awake ? "awakening" : t < TIME.open ? "opening" : t <= TIME.hold ? "open" : "closing";
  const back = t > TIME.hold;
  const k = back ? 1 - clamp((t - TIME.warn) / (TIME.end - TIME.warn)) : clamp((t - TIME.awake) / (TIME.open - TIME.awake));
  const out = {
    state, t, k,
    fern: back ? 1 - ease(TIME.hold, TIME.warn, t) : ease(0, TIME.awake, t),
    stretch: ease(0, 0.42, k), flare: ease(0.34, 0.74, k), deck: ease(0.7, 1, k),
    twist: 0, ripple: 0, ghost: 0,
  };
  if (!back && t < TIME.awake + 1.2) {
    const a = clamp(t / TIME.awake), calm = 1 - ease(TIME.awake, TIME.awake + 1, t);
    out.twist = 0.26 * ease(0.25, 0.95, a) * calm; // winds up before it lets go
    out.ripple = 0.13 * ease(0, 0.5, a) * calm * Math.sin(t * 9);
  }
  if (reduced) { // no spin and no stretch: the curl dithers out and the tunnel dithers in
    const open = k > 0.5 ? 1 : 0;
    Object.assign(out, { twist: 0, ripple: 0, stretch: open, flare: open, deck: k >= 1 ? 1 : k > 0.5 ? ease(0.5, 1, k) * 0.38 + 0.62 : 0, ghost: 1 - Math.abs(k - 0.5) * 2 });
    if (k > 0 && k < 1) out.deck = open ? mix(0.62, 1, ease(0.75, 1, k)) : 0;
  }
  return out;
}

// --- Where feet can go ----------------------------------------------------------
export const WALK = { south: 11.2, mouth: 0.75, far: END - 1, ramp: [-0.02, -12.62], low: -3.78, north: -15.6, lane: 1.2 };
/** Metres down for each metre forward: 16.7 degrees. It stays under the 20 degrees of the low camera, so the ground never hides a hero. */
export const SLOPE = WALK.low / (WALK.ramp[1] - WALK.ramp[0]);
/** Even line of the path, for the camera and for game rules. The descent starts at the threshold and ends on the landing. */
export const height = (z) => WALK.low * clamp((WALK.ramp[0] - z) / (WALK.ramp[0] - WALK.ramp[1]));
/** The staircase: 18 level treads, one per bridge slab and then on into the far bank. */
export const STEPS = { count: 18, depth: DECK.depth, rise: 0.21 };
/** Where the feet are drawn: on the treads, with a short soft drop over each edge. At most 0.105 m from height(z). */
export function foot(z) {
  const n = (WALK.ramp[0] - z) / STEPS.depth, edge = clamp(Math.round(n), 0, STEPS.count);
  const level = (k) => (k < 0 ? 0 : k >= STEPS.count ? WALK.low : -STEPS.rise * (k + 0.5));
  return mix(level(edge - 1), level(edge), ease(edge - 0.16, edge + 0.16, n));
}
/** Half width of the walkable strip at z. */
export function halfWidth(z) {
  if (z > WALK.mouth + 1.2) return 2.1 + 1.2 * ease(9.7, 11.2, z);
  if (z > WALK.mouth) return mix(WALK.lane, 2.1, (z - WALK.mouth) / 1.2);
  if (z > WALK.ramp[1]) return WALK.lane;
  return mix(WALK.lane, 2.5, clamp(WALK.ramp[1] - z));
}
export const side = (z) => (z >= WALK.mouth ? "outside" : z <= WALK.far ? "inside" : "tunnel");
export function constrain(from, to, passable) {
  let z = clamp(to.z, WALK.north, WALK.south);
  if (!passable) {
    if (side(from.z) === "outside") z = Math.max(z, WALK.mouth);
    else if (side(from.z) === "inside") z = Math.min(z, WALK.far);
  }
  const w = halfWidth(z);
  return { x: clamp(to.x, -w, w), z };
}

/** Demonstration gate. wake() and close() are requests. It never moves a stone while someone is on the bridge or cut off. */
export function createGate({ reduced = false } = {}) {
  let t = 0, going = 0, slack = 0, held = 0; // slack hides the fern jump when closing turns back into opening
  const g = {
    get t() { return t; },
    get moving() { return going !== 0; },
    get held() { return held > 0; },
    get passable() { return (t >= TIME.open && t < TIME.warn); },
    get pose() {
      const p = track(t, reduced);
      p.fern = clamp(p.fern + slack);
      p.held = held;
      return p;
    },
    reset() { t = going = slack = held = 0; },
    seek(to) { t = clamp(to, 0, TIME.end); going = slack = held = 0; },
    wake() {
      if (t > TIME.hold) turnBack();
      else if (t < TIME.open) going = 1;
    },
    close(players) {
      if (t < TIME.open || t > TIME.hold) return false;
      if (!clear(players)) { held = 1; return false; }
      t = TIME.hold; going = 1;
      return true;
    },
    step(dt, players) {
      held = Math.max(0, held - dt / 1.2);
      slack = Math.abs(slack) < 0.01 ? 0 : slack * Math.exp(-dt * 3);
      if (!going) return;
      if (t > TIME.hold && t < TIME.end && t < TIME.warn && !clear(players)) { turnBack(); held = 1; }
      t += dt * going;
      if (t >= TIME.open && t - dt < TIME.open) { t = TIME.open; going = 0; }
      if (t >= TIME.end) t = going = 0;
    },
  };
  function turnBack() {
    const old = track(t, reduced);
    t = old.k >= 1 ? TIME.open : TIME.awake + old.k * (TIME.open - TIME.awake);
    slack = clamp(old.fern + slack) - track(t, reduced).fern;
    going = t >= TIME.open ? 0 : 1;
  }
  const clear = (players) => { const s = players.map((p) => side(p.z)); return !s.includes("tunnel") && s.every((x) => x === s[0]); };
  return g;
}
