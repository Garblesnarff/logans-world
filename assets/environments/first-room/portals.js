// The three portals of the room, and the small floor on the far side of each. first-room.js makes the portals of the room.
// A game that opens one of the three places uses createArrival:
//
//   const far = await createArrival(T, GLTFLoader, "dragon", { reducedMotion });
//   scene.add(far.root);                   // the origin is the foot of the portal. The party walks away along +Z
//   far.portal("chosen", { tick, leader: 0, heroes: 2 });  far.sample(tick);  far.view(camera, heroes);  far.dispose();
//
// It never reads a clock. The same calls and the same tick give the same picture.
import layout from "./layout.js";

const P = layout.portals, C = P.cues, G = P.gate;
export const KINDS = P.list.map((p) => p.id), STATES = P.states;
const clamp = (x) => Math.min(1, Math.max(0, x)), ease = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));
/** The light that each portal throws on the stone, as linear colour. */
export const SHINE = { tree: [0.42, 0.85, 0.20], dragon: [1.0, 0.30, 0.05], ice: [0.35, 0.80, 1.0] };

/** The one colour of a portal that sleeps. */
const SLEEP = [[0.42, 0.98, 0.26], [1.35, 0.42, 0.16], [0.50, 0.92, 1.45]], HUE = `vec3 poHue(float b){ return b < .5 ? vec3(${SLEEP[0].map((x) => x.toFixed(2))}) : b < 1.5 ? vec3(${SLEEP[1].map((x) => x.toFixed(2))}) : vec3(${SLEEP[2].map((x) => x.toFixed(2))}); }`;
/** What one portal shows at an age in ticks after its last change. awake, chosen, beaten: 0 to 1. first and second: a hero who goes in. white: the flash. */
export function portalAt(state, age, was = "asleep", reduced = false) {
  const up = (s) => ({ awake: s === "asleep" ? 0 : s === "beaten" ? 0.55 : 1, chosen: +(s === "chosen" || s === "entering"), beaten: +(s === "beaten") });
  const a = up(was), b = up(state), t = state === "asleep" ? C.sleep.dark : state === "awake" ? C.wake.lit : state === "beaten" ? C.beat.star : C.choose.ring, k = ease(0, t, age);
  const out = { awake: a.awake + (b.awake - a.awake) * k, chosen: a.chosen + (b.chosen - a.chosen) * k, beaten: a.beaten + (b.beaten - a.beaten) * k, first: 0, second: 0, white: 0 };
  if (state === "entering") {
    const pulse = (at) => (reduced ? 0 : age < at ? ease(at - 14, at, age) : 1 - ease(at, at + 22, age));
    out.first = pulse(C.enter.first); out.second = pulse(C.enter.second);
    out.white = reduced ? 0.45 * ease(C.enter.first, C.enter.white, age) : ease(C.enter.second, C.enter.white, age);
  }
  return out;
}

const BAYER = `
float poBayer(vec2 p){ ivec2 q = ivec2(mod(p, 4.)); int i = q.x + q.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + .5) / 16.; }`;

export async function loadPortals(T, GLTFLoader, far = false) {
  // Literal addresses: a bundler only emits a file when it can read its name here.
  const [file, art, floors] = await Promise.all([
    new GLTFLoader().loadAsync(new URL("./portals.glb", import.meta.url).href),
    new T.TextureLoader().loadAsync(new URL("./portal-art.png", import.meta.url).href),
    far ? new GLTFLoader().loadAsync(new URL("./arrival.glb", import.meta.url).href) : null,
  ]);
  art.magFilter = art.minFilter = T.NearestFilter; art.generateMipmaps = false; art.flipY = false; art.colorSpace = T.SRGBColorSpace;
  const geo = {};
  let map = null;
  for (const f of [file, floors]) f?.scene.traverse((n) => {
    if (!n.isMesh) return;
    geo[n.name] = n.geometry;
    if (n.material.map) { if (map && map !== n.material.map) n.material.map.dispose(); else map = n.material.map; }
    n.material.dispose();
  });
  return { geo, map, art, dispose() { for (const g of Object.values(geo)) g.dispose(); map?.dispose(); art.dispose(); } };
}

/** Portals at the given places: [{ id, x, z, yaw, mat }]. Two draw calls for all of them: one for the frames, one for the pictures, the signs and the mats. */
export function buildPortals(T, kit, spots, { reducedMotion = false, home = false, hero } = {}) {
  const root = new T.Group(), n = spots.length, vec = () => spots.map(() => new T.Vector4());
  root.name = "Portals";
  const u = { uP: { value: vec() }, uQ: { value: vec() }, uSign: { value: vec() }, uTime: { value: 0 }, uMove: { value: reducedMotion ? 0 : 1 }, uHero: hero ?? { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] }, uArt: { value: kit.art } };
  const place = spots.map((s) => new T.Matrix4().makeRotationY(s.yaw).setPosition(s.x, 0, s.z));

  /** One geometry from many: [geometry, matrix, which portal]. */
  function merge(parts, names) {
    const g = new T.BufferGeometry(), count = parts.reduce((s, p) => s + p[0].attributes.position.count, 0), who = new Float32Array(count), index = [], v = new T.Vector3();
    let at = 0;
    const arrays = {};
    for (const [src, matrix, w] of parts) {
      const m = src.attributes.position.count;
      for (const name of names) {
        const a = src.attributes[name], size = a.itemSize, to = (arrays[name] ??= new Float32Array(count * size));
        for (let i = 0; i < m; i++) {
          if (name === "position") { v.fromBufferAttribute(a, i).applyMatrix4(matrix); to.set([v.x, v.y, v.z], (at + i) * 3); }
          else for (let k = 0; k < size; k++) to[(at + i) * size + k] = a.getComponent(i, k);
        }
      }
      who.fill(w, at, at + m);
      const ix = src.index;
      for (let i = 0; i < ix.count; i++) index.push(at + ix.getX(i));
      at += m;
    }
    for (const name of names) g.setAttribute(name, new T.BufferAttribute(arrays[name], parts[0][0].attributes[name].itemSize));
    g.setAttribute("who", new T.BufferAttribute(who, 1));
    g.setIndex(index);
    return g;
  }

  const shift = new T.Matrix4().makeTranslation(0, 0, G.out);
  const frames = new T.Mesh(merge(spots.map((s, i) => [kit.geo["portal-" + s.id], place[i].clone().multiply(shift), i]), ["position", "uv", "color"]), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map: kit.map }));
  frames.name = "PortalFrames"; frames.castShadow = frames.receiveShadow = true;
  const window3 = `for (int i = 0; i < 2; i++) { vec3 d = uHero[i] - cameraPosition; float t = dot(vPo - cameraPosition, d) / dot(d, d); // opens in front of a hero
  if (t > 0. && t < .97 && vPo.y > uHero[i].y - .7) { float r = length(vPo - cameraPosition - d * t) / t; if ((1. - smoothstep(.95, 1.35, r)) * 1.02 > poBayer(gl_FragCoord.xy)) discard; } }`;
  const boss = spots.map((s) => KINDS.indexOf(s.id)), bosses = `float b[${n}] = float[${n}](${boss.map((b) => b.toFixed(1)).join(", ")});`;
  frames.material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute float who; uniform vec4 uP[${n}]; varying vec3 vPo; varying vec4 vS; varying float vGlow, vWho, vBoss;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvPo = (modelMatrix * vec4(transformed, 1.)).xyz; vS = uP[int(who + .5)]; vGlow = color.a; vWho = who; ${bosses} vBoss = b[int(who + .5)];`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uTime, uMove; uniform vec3 uHero[2]; varying vec3 vPo; varying vec4 vS; varying float vGlow, vWho, vBoss;${BAYER}${HUE}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${window3}`)
      .replace("#include <opaque_fragment>", `
{ float gray = dot(outgoingLight, vec3(.3, .55, .15)), on = vS.x; outgoingLight += diffuseColor.rgb * .32 * on; // asleep: the same shape in one colour, with little light
  outgoingLight = mix((gray * .75 + .012) * poHue(vBoss), outgoingLight * (1.12 + .3 * vS.y), on);
  float beat = .82 + .18 * sin(uTime * (2.2 + 2.6 * vS.y) + vPo.y * 2. + vWho * 2.) * uMove;
  if (vGlow > .9) outgoingLight = mix(dot(diffuseColor.rgb, vec3(.4)) * .75 * poHue(vBoss), diffuseColor.rgb * beat * (1.15 + .5 * vS.y), on); }
#include <opaque_fragment>`);
  };
  frames.material.customProgramCacheKey = () => "portal-frames-" + n;

  // Flat pieces. kind 0: the picture in the portal. 1: the sign. 2: the mat on the floor. 3: the ring of light round it.
  const plane = (w, h) => { const g = new T.PlaneGeometry(w, h), k = g.attributes.uv; for (let i = 0; i < k.count; i++) k.setY(i, 1 - k.getY(i)); return g; };
  const flats = [], kinds = [], made = [];
  const add = (g, m, i, kind) => { made.push(g); flats.push([g, place[i].clone().multiply(m), i]); for (let k = 0; k < g.attributes.position.count; k++) kinds.push(kind); };
  spots.forEach((s, i) => {
    add(plane(G.width + 0.24, G.height + 0.12), new T.Matrix4().makeTranslation(0, (G.height + 0.12) / 2, G.out - 0.02), i, 0);
    const tip = new T.Matrix4().makeRotationX(-0.28).setPosition(0, G.sign.y, G.out + 0.18);
    add(plane(...G.sign.size), tip, i, 1);
    const flat = new T.Matrix4().makeRotationX(-Math.PI / 2), m = new T.Matrix4().makeRotationY(0).setPosition(0, 0.026, home ? s.mat.out : layoutOut(s));
    add(plane(s.mat.r * 2, s.mat.r * 2), m.clone().multiply(flat), i, 2);
    const wall = new T.CylinderGeometry(s.mat.r * 0.97, s.mat.r * 0.97, 1.1, 28, 1, true); wall.deleteAttribute("normal"); wall.translate(0, 0.55, 0);
    add(wall, m, i, 3); // the ring of light round a chosen mat
  });
  const paper = merge(flats, ["position", "uv"]);
  paper.setAttribute("kind", new T.BufferAttribute(new Float32Array(kinds), 1));
  for (const g of made) g.dispose();
  const pictures = new T.Mesh(paper, new T.ShaderMaterial({
    uniforms: u, side: T.DoubleSide,
    vertexShader: `attribute float who, kind; uniform vec4 uP[${n}], uQ[${n}], uSign[${n}]; varying vec2 vU; varying vec3 vPo; varying float vK, vBoss; varying vec4 vS, vQ, vG;
void main(){ int i = int(who + .5); vU = uv; vK = kind; vS = uP[i]; vQ = uQ[i]; vG = uSign[i]; ${bosses} vBoss = b[i];
  vPo = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D uArt; uniform float uTime, uMove; uniform vec3 uHero[2]; varying vec2 vU; varying vec3 vPo; varying float vK, vBoss; varying vec4 vS, vQ, vG;${BAYER}${HUE}
vec4 cell(vec2 at, vec2 size, vec2 q){ return texture2D(uArt, (at + clamp(floor(q * size), vec2(0.), size - 1.) + .5) / vec2(256., 164.)); }
vec3 tint(){ return vBoss < .5 ? vec3(.62, 1., .30) : vBoss < 1.5 ? vec3(1., .52, .10) : vec3(.62, .92, 1.); }
void main(){
  vec3 c; float awake = vS.x, chosen = vS.y, beaten = vS.z, move = uMove;
  if (vK < .5) { // --- the picture in the portal
    ${window3.replace(/\n/g, "\n    ")}
    vec2 m = vec2((vU.x - .5) * ${(G.width + 0.24).toFixed(2)}, (1. - vU.y) * ${(G.height + 0.12).toFixed(2)}), grid = floor(m * 24.) / 24.;
    float top = ${(G.height - G.arch).toFixed(2)}, edge = grid.y > top ? length(grid - vec2(0., top)) / ${(G.arch + 0.12).toFixed(2)} : abs(grid.x) / ${(G.arch + 0.12).toFixed(2)};
    if (edge > 1.) discard;
    vec2 mid = grid - vec2(0., 1.15); float r = length(mid), a = atan(mid.y, mid.x), rush = max(vQ.x, vQ.y);
    vec2 q = vec2(.5 + m.x / 1.71, 1. - m.y / 2.375); if (!gl_FrontFacing) q.x = 1. - q.x;
    q.x += (.010 * awake * (1. - beaten) + .03 * rush) * sin(grid.y * 9. + uTime * 2.2) * move; // like water
    q = mix(q, vec2(.5, .5) + (q - .5) * (1. - .5 * vQ.z), step(.001, vQ.z)); // the place comes nearer
    float which = ${home ? "3." : "vBoss"}; c = cell(vec2(which * 42., 0.), vec2(41., 57.), clamp(q, 0., .999)).rgb;
    float gray = dot(c, vec3(.3, .55, .15));
    vec3 sleep = poHue(vBoss) * (.012 + .30 * floor(pow(gray, .8) * 7.) / 7.); // the boss in one colour, in the dark
    vec3 done = mix(vec3(gray), c, .35) * vec3(.62, .60, .52);
    c = mix(sleep, mix(c * (1. + .12 * chosen), done, beaten), awake > .5 ? 1. : awake * 2.);
    float rim = smoothstep(.74 - .10 * chosen, 1., edge), arms = .5 + .5 * sin(a * 3. - r * 7. + uTime * (2. + 3. * chosen) * move);
    c = mix(c, mix(tint(), beaten > .5 ? vec3(1., .78, .2) : vec3(1.), .25 + .5 * chosen * arms), step(poBayer(gl_FragCoord.xy), rim * awake * (.75 + .25 * arms)));
    float ring = rush * 1.5; if (move > 0. && rush > .02 && abs(r - ring * .8) < .12) c = mix(c, vec3(1.), .8);
    if (vQ.z > 0.) { float cover = move > 0. ? step(1.5 * (1. - vQ.z) - .12 + .18 * sin(a * 5. + r * 6. - uTime * 9.), r) * step(.02, vQ.z) : vQ.z; c = mix(c, mix(tint(), vec3(1.), .72), cover); }
  } else if (vK < 1.5) { // --- the sign over it
    if (vG.y < poBayer(gl_FragCoord.xy)) discard;
    vec2 q = vU; if (!gl_FrontFacing) q.x = 1. - q.x;
    vec4 k = cell(vec2(mod(floor(vG.x + .5), 5.) * 43., vG.x < 4.5 ? 58. : 136.), vec2(42., 28.), q); if (k.a < .5) discard; c = k.rgb * (1. + .25 * chosen);
  } else if (vK > 2.5) { // --- light stands up round the mat when the portal is chosen
    float up = vU.y, high = chosen * (.62 + .12 * sin(floor(vU.x * 28.) * 2.4 + uTime * 3. * move)); // CylinderGeometry: 1 is the top
    if (chosen < .02 || (1. - up / max(.01, high)) * .85 < poBayer(gl_FragCoord.xy)) discard; c = mix(vec3(1., .74, .16), tint(), up * .9);
  } else { // --- the mat of the leader
    vec4 k = cell(vec2(vBoss * 46., 88.), vec2(45.), vU); if (k.a < .5) discard;
    vec2 g = floor(vU * 45.) - 22.; float r = length(g) / 22.;
    c = mix(dot(k.rgb, vec3(.3, .55, .15)) * .30 * poHue(vBoss), k.rgb * .8, awake * (1. - .55 * beaten));
    float wave = move > 0. ? fract(uTime * .8) : .92; if (chosen > .5 && (r > .82 || abs(r - wave) < .06)) c = mix(vec3(1., .82, .24), vec3(1.), r > .9 ? .5 : 0.);
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  }));
  pictures.name = "PortalPictures"; pictures.frustumCulled = frames.frustumCulled = false;
  root.add(frames, pictures);

  const state = spots.map((s) => ({ id: s.id, state: "asleep", was: "asleep", since: -1e9, leader: 0, heroes: 2 }));
  let now = 0;
  const find = (id) => { const s = state.find((x) => x.id === id); if (!s) throw new RangeError("Unknown portal " + id); return s; };
  return {
    root, uniforms: u,
    set(id, to, { tick, leader, heroes } = {}) {
      const s = find(id);
      if (!STATES.includes(to)) throw new RangeError("Unknown portal state " + to);
      if (leader !== undefined && leader !== 0 && leader !== 1) throw new RangeError("leader must be 0 or 1");
      if (heroes !== undefined && heroes !== 1 && heroes !== 2) throw new RangeError("heroes must be 1 or 2");
      if (tick !== undefined && !Number.isFinite(tick)) throw new RangeError("tick must be a number");
      s.was = s.state; s.state = to; s.since = tick ?? -1e9; if (leader !== undefined) s.leader = leader; if (heroes !== undefined) s.heroes = heroes;
    },
    read: () => state.map(({ id, state, leader, heroes }) => ({ id, state, leader, heroes })),
    /** awake x shine of each portal, for the stone round it. */
    shine: (i) => { const p = u.uP.value[i]; return p.x * (0.75 + 0.55 * p.y - 0.35 * p.z) + 0.8 * u.uQ.value[i].z; },
    sample(tick) {
      now = tick; u.uTime.value = tick / 60;
      state.forEach((s, i) => {
        const age = tick - s.since, p = portalAt(s.state, age, s.was, reducedMotion);
        u.uP.value[i].set(p.awake, p.chosen, p.beaten, 0);
        u.uQ.value[i].set(p.first, s.heroes === 1 ? 0 : p.second, p.white, 0);
        const lead = 1 + s.leader, wait = reducedMotion || Math.floor(tick / 32) % 2 === 0; // the picture of the second hero blinks: "you too"
        const none = s.heroes === 1 ? 5 + s.leader : 0, full = s.heroes === 1 ? 7 + s.leader : 3; // a hero alone: one picture, and nothing blinks
        const sign = s.state === "beaten" ? 4 : s.state === "entering" ? full : s.state === "chosen" ? (wait && s.heroes === 2 ? lead : full) : none;
        const show = s.state === "asleep" ? (s.was === "asleep" ? 0 : 1 - ease(0, C.sleep.dark, age)) : s.was === "asleep" ? ease(0, C.wake.lit, age) : 1;
        u.uSign.value[i].set(s.state === "beaten" && age < C.beat.star / 2 ? full : s.state === "asleep" ? (s.was === "beaten" ? 4 : none) : sign, show, 0, 0);
      });
    },
    /** All portals asleep, at once. */
    reset() { for (const s of state) Object.assign(s, { state: "asleep", was: "asleep", since: -1e9, leader: 0, heroes: 2 }); this.sample(now); },
    clear() { for (const s of state) { s.was = s.state; s.since = -1e9; } this.sample(now); },
    dispose() { root.removeFromParent(); for (const m of [frames, pictures]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
const layoutOut = (s) => Math.hypot(s.mat.x - s.x, s.mat.z - s.z);

/** The far side of one portal: a small floor and the same portal. Its picture shows the blue room, so everybody knows the way back. */
export async function createArrival(T, GLTFLoader, kind, { reducedMotion = false, lights = true, soon = false } = {}) {
  if (!KINDS.includes(kind)) throw new RangeError("Unknown portal " + kind);
  const kit = await loadPortals(T, GLTFLoader, true), A = layout.arrival, root = new T.Group();
  root.name = "Arrival-" + kind;
  const portals = buildPortals(T, kit, [{ id: kind, x: 0, z: -G.out, yaw: 0, mat: { ...A.mat, out: A.mat.z + G.out } }], { reducedMotion, home: true });
  portals.set(kind, "awake");
  const floor = new T.Mesh(kit.geo["pad-" + kind], new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map: kit.map }));
  floor.name = "ArrivalFloor"; floor.receiveShadow = floor.castShadow = true;
  root.add(portals.root, floor);
  const stones = soon ? new T.Mesh(kit.geo["soon-" + kind], floor.material) : null; // "more comes soon": the game wants them, or has its own
  if (stones) { stones.name = "MoreSoon"; root.add(stones); }
  const lamps = [];
  if (lights) {
    const [sky, ground, sun] = { tree: [0xe6ffd8, 0x5a6a3a, 0xfff2c8], dragon: [0xffd8b8, 0x7a3420, 0xffd0a0], ice: [0xdaf0ff, 0x4a68a8, 0xe8f6ff] }[kind];
    const day = new T.DirectionalLight(sun, 1.9); day.position.set(3, 7, 5);
    lamps.push(new T.HemisphereLight(sky, ground, 1.7), day);
    for (const l of lamps) { l.layers.enable(1); root.add(l); }
    root.add(day.target);
  }
  let disposed = false;
  portals.sample(0);
  return {
    root, layout: A, kind, get lights() { return [...lamps]; },
    /** "asleep" | "awake" | "chosen" | "entering" | "beaten", as in the room. */
    portal: (to, at) => portals.set(kind, to, at),
    read: () => { const { state, leader, heroes } = portals.read()[0]; return { kind, state, leader, heroes }; },
    sample(tick) { portals.sample(tick); if (stones && !reducedMotion) stones.position.y = 0.03 * Math.sin(tick / 40); }, clear: () => portals.clear(),
    view(camera, heroes) { portals.uniforms.uHero.value.forEach((h, i) => (heroes[i] ? h.set(heroes[i].x, (heroes[i].y ?? 0) + 0.85, heroes[i].z) : h.set(0, -99, 0))); },
    dispose() { if (disposed) return; disposed = true; portals.dispose(); floor.material.dispose(); for (const l of lamps) l.dispose(); kit.dispose(); root.removeFromParent(); },
  };
}
