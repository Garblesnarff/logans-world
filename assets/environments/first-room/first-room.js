// The first room under the blue stairs, for Three.js. Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const room = await createFirstRoom(T, GLTFLoader, { seed: 1 });
//   scene.add(room.root);                       // lights and dark are inside root
//   room.coreMatrix(0, cube.matrix);            // your voxel cubes: pillar 0 to 3. seamMatrix(0 to 3) for the ore
//   room.pillar(0, "collapsed", { tick });      // the caller decides when. The kit holds no damage state
//   room.reveal(0.5);                           // how much of the door shows. 0 is plain wall
//   room.door("open", { tick });
//   room.portal("dragon", "awake", { tick });   // "tree", "dragon", "ice". See portals.js for the states
//   room.mark("tree", true, { tick });          // a boss is beaten: its mark lights on the secret door
//   room.ambience({ lights: 0.5, cave: 1 });     // blend from the light outside
//   room.sample(tick); room.view(camera, heroes);   // once per drawn frame
//   room.dispose();
//
// It never reads a clock. The same calls and the same tick give the same picture.
import { chipAt, chips, planBurst } from "../../props/waystone/waystone.js";
import { KINDS as BOSSES, SHINE, buildPortals, loadPortals } from "./portals.js";
import { collapseAt, doorAt, fall, layout, plan } from "./room.js";
export * from "./room.js";
export { clearEntrance } from "./join.js";
export { createArrival, portalAt } from "./portals.js";

const STATES = layout.pillar.states, DOORS = layout.door.states, KINDS = "abc";
const BAYER = `
float frBayer(vec2 p){ ivec2 q = ivec2(mod(p, 4.)); int i = q.x + q.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + .5) / 16.; }`;
// Logan's moon in whole pixels: a crescent with a smiling face. a is 1 on the moon.
const MOON = `
vec4 frMoon(vec2 p){ float r = length(p);
  if (r > 18. || length(p - vec2(11., 6.)) < 15.5) return vec4(0.);
  vec2 f = vec2(abs(p.x + 9.), p.y + 5.);
  if (f.x > 1.5 && f.x < 3.5 && f.y > .5 && f.y < 3.5 || f.y > -2.5 && f.y < -1.5 && f.x > 3.5 && f.x < 4.5 || f.y > -3.5 && f.y < -2.5 && f.x > 2.5 && f.x < 3.5 || f.y > -4.5 && f.y < -3.5 && f.x < 2.5) return vec4(.13, .12, .30, 1.);
  return vec4(1., .93, .68, 1.); }`;

// The three marks of the secret door, 9 x 9 pixels: a leaf, a flame, a snowflake. One number for each row.
const MARKS = [[0b000000110, 0b000011110, 0b000111110, 0b001111110, 0b001111100, 0b001111100, 0b001111000, 0b010110000, 0b100000000], [0b000010000, 0b000011000, 0b000111000, 0b010111100, 0b011111110, 0b111101111, 0b111000111, 0b111000111, 0b011111110], [0b000010000, 0b010111010, 0b001010100, 0b010111010, 0b111111111, 0b010111010, 0b001010100, 0b010111010, 0b000010000]];
const MARK = `
float frMark(vec2 p, int b){ ivec2 q = ivec2(floor(p)); if (q.x < 0 || q.y < 0 || q.x > 8 || q.y > 8) return 0.;
  int rows[27] = int[27](${MARKS.flat().join(", ")}); return float((rows[b * 9 + q.y] >> (8 - q.x)) & 1); }`;

export async function createFirstRoom(T, GLTFLoader, options = {}) {
  const { seed = 1, reducedMotion = false, detail = "full", stairs = true, lights = 1, cave: shell = 1 } = options, low = detail === "low";
  // A literal address: a bundler only emits a file when it can read its name here.
  const [file, gates] = await Promise.all([new GLTFLoader().loadAsync(new URL("./first-room.glb", import.meta.url).href), loadPortals(T, GLTFLoader)]);
  const source = {}, owned = new Set(), own = (x) => (owned.add(x), x);
  let map = null;
  file.scene.traverse((n) => {
    if (!n.isMesh) return;
    source[n.name] = own(n.geometry);
    if (n.material.map) map ??= own(n.material.map);
    n.material.dispose();
  });
  const u = {
    uTime: { value: 0 }, uHero: { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] },
    uGlint: { value: 1 }, uMove: { value: reducedMotion ? 0 : 1 }, uFound: { value: 0 }, uHint: { value: 0 }, uHome: { value: new T.Matrix4() }, uGhost: { value: 0 }, uCave: { value: 1 },
    uGate: { value: BOSSES.map(() => new T.Vector3()) }, uMark: { value: new T.Vector3() },
  };

  /** Lambert stone with five additions: a dithered window in front of a hero, gold that glints, the shine of the gold wall on the stone round it, the picture of the moon on the landing, and dark with distance. */
  function stone(door) {
    const material = own(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map }));
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt, vIn, vOwn; varying float vGlow; uniform mat4 uHome;").replace("#include <begin_vertex>", `#include <begin_vertex>
vGlow = color.a; vOwn = position;
#ifdef USE_BATCHING
vAt = (modelMatrix * batchingMatrix * vec4(transformed, 1.)).xyz;
#else
vAt = (modelMatrix * vec4(transformed, 1.)).xyz;
#endif
vIn = (uHome * vec4(vAt, 1.)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
uniform float uTime, uGlint, uMove, uFound, uHint, uGhost, uCave; uniform vec3 uHero[2], uGate[3], uMark; varying vec3 vAt, vIn, vOwn; varying float vGlow;${BAYER}${MOON}${MARK}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
${door ? "if (uGhost > frBayer(gl_FragCoord.xy)) discard;" : ""}
if (vGlow > .4 && vGlow < .6 && uCave * 1.5 < frBayer(gl_FragCoord.xy)) discard; // the rock behind the walls comes with the dark of the cave: from the gate nobody sees it
if (vGlow < .2 || vGlow > .3) for (int i = 0; i < 2; i++) { // rubble is low and stays solid. Other stone between the eye and a hero opens in a dithered window
  vec3 d = uHero[i] - cameraPosition; float t = dot(vAt - cameraPosition, d) / dot(d, d);
  if (t > 0. && t < .97 && vIn.y > .1) {
    float r = length(vAt - cameraPosition - d * t) / t;
    if ((1. - smoothstep(.95, 1.35, r)) * 1.02 > frBayer(gl_FragCoord.xy)) discard; } }`)
        .replace("#include <opaque_fragment>", `
{ vec2 l = floor((vIn.xz - vec2(${layout.door.x.toFixed(2)}, ${layout.door.z.toFixed(2)})) * 16.) / 16.; float k = length(l * vec2(1., .8)); // light from the gap of the door lies on the floor
  if (vIn.y < .06) outgoingLight += (diffuseColor.rgb + .05) * vec3(.40, .80, 1.) * uHint * 1.6 * floor(6. * max(0., 1. - k / 1.5) + frBayer(gl_FragCoord.xy)) / 6.; }
{ vec3 l = floor(vIn * 14.) / 14.; float k = length(max(abs(l - vec3(-1., .8, -9.8)) - vec3(.95, .2, .15), 0.) * vec3(1., .8, .7)); // the gold wall shines warm on the stone round it
  k = uGlint * (.85 + .1 * sin(uTime * 1.3) * uMove) * floor(7. * pow(max(0., 1. - k / 1.35), 1.2) + frBayer(gl_FragCoord.xy)) / 7.;
  outgoingLight = mix(outgoingLight, vec3(1., .46, .07) * (.17 + 2.5 * dot(outgoingLight, vec3(.3, .5, .2))), min(.9, k)); }
${layout.portals.list.map((p, i) => `{ vec3 l = floor((vIn - vec3(${p.x.toFixed(2)}, 1.1, ${p.z.toFixed(2)})) * 10.) / 10.; float k = max(0., 1. - length(l * vec3(1., .7, 1.)) / 2.9); // each portal shines on the stone round it
  k = floor(8. * k * k + frBayer(gl_FragCoord.xy)) / 8.; outgoingLight += uGate[${i}] * k * (.03 + 1.3 * diffuseColor.rgb); }`).join("\n")}
{ vec2 p = floor(vec2(vIn.x + .12, -(vIn.z + 1.2)) * 17.); vec4 moon = frMoon(p); // the moon shines down the stairs
  if (vIn.y < .06 && vIn.y > -.05) outgoingLight = mix(outgoingLight * mix(.5, 1., smoothstep(16., 27., length(p))), moon.rgb * vec3(.62, .68, .86) * (.45 + .55 * diffuseColor.g), moon.a * .82); }
${door ? "" : `if (vIn.y < .06 && vIn.y > -.05 && vIn.x < -3.9 && max(uMark.x, max(uMark.y, uMark.z)) > 0.) for (int i = 0; i < 3; i++) { // each lit mark also shines on the floor before the door, where the high camera sees it
  vec2 q = vec2(vIn.x + 4.86, vIn.z - ${(layout.door.z - 1.13).toFixed(2)} - .76 * float(i)) / .078; float ink = frMark(q, i);
  vec3 tone = i == 0 ? vec3(.35, 1., .22) : i == 1 ? vec3(1., .22, .01) : vec3(.55, .90, 1.); outgoingLight = mix(outgoingLight, tone * (.62 + .5 * diffuseColor.g), .85 * ink * uMark[i]); }
`}
${door ? `if (max(uMark.x, max(uMark.y, uMark.z)) > 0. && vOwn.z > -.12) { // the marks. Before the first one lights there is nothing here: only wall
  for (int i = 0; i < 3; i++) { vec2 q = vec2(vOwn.x + .81, 2.44 - .80 * float(i) - vOwn.y) / vec2(.18, .084); // wide on purpose: the players look along this wall
    float on = uMark[i], ink = frMark(q, i), near = max(frMark(q + vec2(1., 0.), i), max(frMark(q - vec2(1., 0.), i), max(frMark(q + vec2(0., 1.), i), frMark(q - vec2(0., 1.), i))));
    vec3 tone = i == 0 ? vec3(.35, 1., .22) : i == 1 ? vec3(1., .22, .01) : vec3(.55, .90, 1.);
    if (ink > .5) outgoingLight = mix(outgoingLight * .22, mix(tone, vec3(1.), .12) * (.95 + .12 * sin(uTime * 2. + float(i) * 2.) * uMove), on); // a mark that is still dark is only cut into the stone
    else if (near > .5) outgoingLight *= mix(.9, .4, on); else outgoingLight += tone * on * .5 * max(0., 1. - length(q - 4.5) / 9.) * (.1 + diffuseColor.rgb); } }
` : ""}${door ? "outgoingLight = mix(outgoingLight, vec3(.55, .88, 1.) * (.85 + .15 * sin(uTime * 3.) * uMove), step(.97, vGlow) * uFound);"
    : `if (vGlow > .9) { // each nugget flashes in its turn
  vec3 c = floor(vIn * 7.); float h = fract(sin(dot(c, vec3(12.7, 78.2, 37.7))) * 4375.5), w = pow(max(0., sin(uTime * 1.7 * uMove + h * 6.28)), 14.);
  outgoingLight = outgoingLight * mix(.75, 1.15, uGlint) + uGlint * (vec3(.42, .24, .03) + vec3(1., .85, .5) * w * 1.1); }`}
#include <opaque_fragment>`)
        .replace("#include <fog_fragment>", `{ // blue dark that grows below, behind and above the light
  float k = 1. - exp(-pow(max(0., distance(vIn, vec3(0., 1., -5.)) - 5.) * .125, 1.7));
  k = floor(k * 12. + frBayer(gl_FragCoord.xy)) / 12.; gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.010, .022, .075), min(.94, k) * uCave); }`);
    };
    material.customProgramCacheKey = () => "first-room-" + door;
    return material;
  }
  const kit = stone(false), slab = stone(true), glow = own(new T.MeshBasicMaterial({ vertexColors: true }));

  const root = new T.Group();
  root.name = "FirstRoom";
  const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s3 = new T.Vector3(), color = new T.Color();
  const place = (x, y, z, yaw = 0, scale = 1, tilt = 0) => new T.Matrix4().compose(v.set(x, y, z), q.setFromEuler(e.set(tilt, yaw, tilt * 0.7)), s3.setScalar(scale));

  /** Everything of one material in one draw call. */
  function batch(items, extra, material, name) {
    const names = [...new Set([...items.map((i) => i.mesh), ...extra])], sum = (f) => names.reduce((n, k) => n + f(source[k]), 0);
    const mesh = new T.BatchedMesh(items.length, sum((g) => g.attributes.position.count), sum((g) => g.index.count), material), ids = {};
    for (const k of names) ids[k] = mesh.addGeometry(source[k]);
    mesh.name = name;
    mesh.sortObjects = true; // near stone first: a third less time than in the order of the plan
    mesh.frustumCulled = false; // the sphere of the whole batch goes stale. Each piece is still culled on its own
    for (const i of items) {
      i.id = mesh.addInstance(ids[i.mesh]);
      mesh.setMatrixAt(i.id, place(i.x, i.y, i.z, i.yaw, i.scale ?? 1));
      mesh.setColorAt(i.id, color.setScalar(i.tone));
    }
    root.add(mesh);
    return { mesh, ids };
  }
  const items = plan(seed, stairs), kinds = layout.pillars.map((p, i) => KINDS[(i + (seed >>> 0)) % 3]), quarter = (i) => (((seed >>> 0) * 7 + i * 5) % 4) * Math.PI / 2;
  const feet = layout.pillars.map((p, i) => ({ mesh: "foot-" + kinds[i], x: p.x, y: 0, z: p.z, yaw: quarter(i), tone: 1.08 }));
  const covers = layout.pillars.map((p, i) => ({ mesh: "rubble-" + kinds[i], x: p.x, y: 0, z: p.z, yaw: Math.sin(i * 2.7 + 1) * 0.35, tone: 1 })); // rubble lies across the way of the players
  const lit = items.filter((i) => /^tuft/.test(i.mesh)), solid = items.filter((i) => !lit.includes(i));
  const body = batch([...solid, ...feet, ...covers], [..."abc"].map((k) => "foot-cracked-" + k), kit, "RoomStone");
  body.mesh.castShadow = body.mesh.receiveShadow = true;
  // The game draws its heroes in a pass of their own, over the world. These copies of the rubble have depth but no colour: in that pass they hide the feet of a hero who stands behind the low wall.
  const cover = new T.Group(), unseen = own(new T.MeshBasicMaterial({ colorWrite: false }));
  cover.name = "RubbleDepth";
  for (const c of covers) { const n = new T.Mesh(source[c.mesh], unseen); n.renderOrder = -1; n.layers.set(1); n.visible = false; n.matrixAutoUpdate = false; cover.add(n); }
  const snails = solid.filter((i) => i.mesh === "snail"), shells = snails.map((s) => ({ ...s, mesh: "shell" }));
  const glows = batch([...lit, ...shells], [], glow, "RoomGlow");

  const door = new T.Mesh(source.door, slab);
  door.name = "SecretDoor"; const turnY = layout.door.yaw, inX = -Math.sin(turnY), inZ = -Math.cos(turnY); door.rotation.y = turnY; door.castShadow = door.receiveShadow = true;
  const frame = new T.Mesh(source["door-frame"], own(new T.MeshBasicMaterial({ color: 0xc4eeff, transparent: true, opacity: 0 })));
  frame.name = "DoorFrame"; frame.visible = false;
  const dark = new T.Mesh(own(new T.BoxGeometry(2.04, 2.6, 3).translate(0, 1.24, -2.12)), own(new T.MeshBasicMaterial({ color: 0x050a1c, side: T.BackSide, fog: false })));
  dark.position.set(layout.door.x, 0, layout.door.z); dark.rotation.y = frame.rotation.y = layout.door.yaw;
  dark.name = "Dark";
  dark.visible = false;
  const cave = new T.Mesh(own(new T.SphereGeometry(60, 16, 10)), own(new T.MeshBasicMaterial({ color: 0x050a1c, side: T.BackSide, depthWrite: false, fog: false, transparent: true })));
  cave.name = "Cave"; cave.renderOrder = -1; cave.frustumCulled = false;
  root.add(door, frame, dark, cave);

  const portals = buildPortals(T, gates, layout.portals.list, { reducedMotion, hero: u.uHero });
  root.add(portals.root);

  // The night at the top of the stairs. The game cameras look the other way: they see its light on the landing.
  if (stairs) {
    const night = new T.Mesh(own(new T.PlaneGeometry(9, 8).rotateY(Math.PI)), own(new T.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, vertexShader: "varying vec2 vP; void main(){ vP = vec2(-position.x, position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `uniform float uTime, uMove; varying vec2 vP; ${BAYER}${MOON}
void main(){ vec2 g = floor(vP * 11.); float r = length(vP * vec2(.8, 1.)); if (smoothstep(2.2, 3.9, r) > frBayer(g)) discard;
  vec3 c = mix(vec3(.035, .075, .21), vec3(.006, .010, .035), clamp((vP.y + 3.) / 6., 0., 1.));
  float h = fract(sin(dot(floor(g / 5.), vec2(127.1, 311.7))) * 43758.5); vec2 i = mod(g, 5.);
  if (h > .72 && i.x == floor(h * 37.) - 5. * floor(h * 7.4) && i.y == 2.) c += vec3(.6, .7, .9) * (.75 + .25 * sin(uTime * uMove + h * 60.));
  vec4 k = frMoon(floor((vP - vec2(-.4, .9)) * 12.)); c = mix(c + vec3(.05, .08, .17) * exp(-length(vP - vec2(-.4, .9)) * .7), k.rgb, k.a);
  gl_FragColor = vec4(c, 1.); 
  #include <colorspace_fragment>
}`,
    })));
    night.position.set(0, 6.6, 13.4);
    night.name = "Night";
    root.add(night);
  }

  // The pool under the wall, with a drop that falls from its edge.
  const P = layout.pool;
  const pool = new T.Mesh(own(new T.CircleGeometry(P.r, 28).rotateX(-Math.PI / 2)), own(new T.ShaderMaterial({
    uniforms: { ...u, uDrop: { value: 0 } }, vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `uniform float uTime, uMove, uDrop; varying vec2 vP; ${BAYER}
void main(){ vec2 p = floor(vP * 26.) / 26.; float r = length(p), a = atan(p.y, p.x), edge = ${P.r.toFixed(2)} * (.86 + .09 * sin(a * 3. + 1.) + .05 * sin(a * 7.));
  if (r > edge) discard;
  float s = .5 + .28 * sin(p.x * 9. + p.y * 4. + uTime * .8 * uMove) + .26 * sin(p.y * 13. - p.x * 3. - uTime * .6 * uMove); // still water, lit from below
  vec3 c = r > edge - .06 ? vec3(.55, .95, .92) : mix(vec3(.03, .25, .38), vec3(.07, .48, .58), floor(clamp(s, 0., .99) * 3.) / 2.);
  float ring = uDrop * .9; if (uMove > 0. && abs(r - ring) < .035 && ring < .62) c = vec3(.75, 1., .98);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  })));
  pool.position.set(P.x, 0.02, P.z);
  pool.name = "Pool";
  const drop = new T.Mesh(own(new T.OctahedronGeometry(0.05)), own(new T.MeshBasicMaterial({ color: 0xaef4ee })));
  drop.scale.y = 1.7; drop.name = "Drop"; drop.visible = false;
  root.add(pool, drop);

  // Spores: slow sparks in the air.
  const motes = low ? 40 : 130, at = new Float32Array(motes * 3), kind = new Float32Array(motes);
  for (let i = 0; i < motes; i++) { at.set([((i * 0.754877) % 1) * 9.6 - 4.8, ((i * 0.569841) % 1) * 3.6 + 0.2, -((i * 0.351) % 1) * 9.4 - 0.3], i * 3); kind[i] = (i * 0.618) % 1; }
  const dust = own(new T.BufferGeometry());
  dust.setAttribute("position", new T.BufferAttribute(at, 3)); dust.setAttribute("kind", new T.BufferAttribute(kind, 1));
  const spores = new T.Points(dust, own(new T.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime, uMove; attribute float kind; varying vec3 vC; varying float vA;
void main(){ vec3 p = position; float t = uTime * uMove; p.y = mod(p.y + t * (.05 + .06 * kind), 3.8) + .1; p.x += .35 * sin(t * .4 + kind * 40.); p.z += .3 * cos(t * .33 + kind * 25.);
  vC = kind > .72 ? vec3(1., .78, .38) : vec3(.45, .92, .95); vA = (.35 + .65 * step(.3, fract(kind * 7.))) * smoothstep(.1, .5, p.y) * smoothstep(3.9, 3., p.y) * .8;
  vec4 e = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e; vA *= smoothstep(4., 9., -e.z); gl_PointSize = max(1., floor(${low ? "11" : "13"}. / -e.z * (1. + step(.72, kind)) + .5)); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ gl_FragColor = vec4(vC, vA);
  #include <colorspace_fragment>
}`,
  })));
  spores.frustumCulled = false; spores.name = "Spores"; spores.renderOrder = 3;
  root.add(spores);

  // Chips and stone dust: the same flight as the waystones of the meadow.
  const slots = 12, puff = new T.InstancedMesh(source.chip, own(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map })), slots * chips.perBurst);
  puff.setColorAt(0, new T.Color(1, 1, 1));
  puff.frustumCulled = false; puff.count = 0; puff.visible = false; puff.name = "RoomChips";
  root.add(puff);

  // Light: the moon from the stairs, a blue shade, and the lantern snails.
  const moon = new T.DirectionalLight(0xb4ccff, 1.15), shade = new T.HemisphereLight(0x86a8ff, 0x2b2f78, 1.25);
  moon.position.set(3.2, 11, 7); moon.target.position.set(-0.4, 0, -5);
  moon.castShadow = !low;
  moon.shadow.mapSize.setScalar(1024);
  Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 9, bottom: -8, near: 1, far: 26 });
  moon.shadow.normalBias = 0.05;
  moon.shadow.autoUpdate = false;
  moon.shadow.needsUpdate = true;
  const lamps = [[0, 2.2, -2.2, 3.5, 6], [3.9, 2.0, -7.7, 8, 6.5], [-1.0, 1.9, -8.7, 9, 6, 0xffc98a], [P.x + 0.3, 0.7, P.z, 5, 4.5, 0x35d6dc]].slice(0, low ? 3 : 4)
    .map(([x, y, z, power, reach, tint = 0xff8a62]) => { const l = new T.PointLight(tint, power, reach, 1.4); l.position.set(x, y, z); return l; });
  for (const l of [moon, shade, ...lamps]) l.layers.enable(1); // the game draws the heroes on layer 1
  root.add(moon, moon.target, shade, ...lamps);
  const full = [moon, shade, ...lamps].map((l) => [l, l.intensity]), mood = {};
  /** 0 is off, 1 is the room as it was painted. A light at 0 leaves the scene, so three.js builds its shaders again when it comes back. */
  function ambience({ lights = mood.lights, cave: c = mood.cave }) {
    for (const [n, x] of [["lights", lights], ["cave", c]]) if (!(x >= 0 && x <= 1)) throw new RangeError(n + " must be 0 to 1");
    Object.assign(mood, { lights: +lights, cave: +c });
    for (const [l, power] of full) { l.intensity = power * lights; l.visible = lights > 0; }
    cave.visible = c > 0; cave.material.opacity = u.uCave.value = +c;
  }
  ambience({ lights, cave: shell });

  const state = { pillars: layout.pillars.map(() => ({ state: "intact", since: -1e9 })), door: { state: "hidden", since: -1e9 }, marks: BOSSES.map(() => ({ on: false, since: -1e9 })), seam: true, reveal: 0 }, live = [];
  const pale = [new T.Color(0x6d7590), new T.Color(0xe9e4da)], teal = [new T.Color(0x3f7f8f), new T.Color(0x8fe6d4)], gold = [new T.Color(0xc07a1e), new T.Color(0xffe08a)];
  let disposed = false, now = 0;
  const pillar = (i) => { if (!state.pillars[i]) throw new RangeError("Unknown pillar " + i); return state.pillars[i]; };
  const tickOf = (o) => { if (!Number.isFinite(o?.tick)) throw new RangeError("needs a tick"); return o.tick; };
  function throwChips(x, z, tick, seed, tint, point = null, scale = 1) {
    if (live.length >= slots) live.shift();
    live.push({ tick, tint, matrix: place(x, 0, z, 0, scale), plan: planBurst(seed, point) });
  }
  /** Puts the pieces of one pillar where they belong at a tick. */
  function pose(i, tick) {
    const p = state.pillars[i], k = kinds[i], spot = layout.pillars[i], down = p.state === "collapsed" ? collapseAt(tick - p.since, reducedMotion) : null, foot = down ? down.foot : { drop: 0, tilt: 0 };
    body.mesh.setGeometryIdAt(feet[i].id, body.ids[(p.state === "intact" ? "foot-" : "foot-cracked-") + k]);
    body.mesh.setVisibleAt(feet[i].id, !!foot);
    body.mesh.setVisibleAt(covers[i].id, !!down);
    if (foot) body.mesh.setMatrixAt(feet[i].id, place(spot.x, -foot.drop, spot.z, feet[i].yaw, 1, foot.tilt));
    const hides = cover.children[i]; hides.visible = !!down;
    if (down) { hides.matrix.copy(place(spot.x, -down.cover.drop, spot.z, covers[i].yaw)); hides.matrixWorldNeedsUpdate = true; body.mesh.setMatrixAt(covers[i].id, hides.matrix); }
    p.moving = !!down?.foot;
    moon.shadow.needsUpdate = true;
  }

  state.pillars.forEach((p, i) => pose(i, 0));

  return {
    root, layout,
    /** The depth of the rubble, on layer 1 and without colour. A game with a pass of its own for the heroes adds it to that scene, at the place of root. */
    cover,
    get activeChips() { return puff.count; },
    get lights() { return [moon, shade, ...lamps]; },
    /** Where the 512 mm cube of a pillar stands, in the space of root. Set cube.matrixAutoUpdate = false when you write into cube.matrix. */
    coreMatrix(i, target = new T.Matrix4()) { pillar(i); return target.makeTranslation(...layout.pillars[i].core); },
    /** The four cubes of the ore, 0 to 3 from left to right. */
    seamMatrix(i, target = new T.Matrix4()) { const c = layout.seam.cores[i]; if (!c) throw new RangeError("Unknown ore cube " + i); return target.makeTranslation(...c); },
    /** "intact" | "damaged" | "collapsed". Any order, any number of times. With a tick the foot sinks and the broken shaft rises as low cover. Without it the change is at once. */
    pillar(i, to, { tick } = {}) {
      const p = pillar(i);
      if (!STATES.includes(to)) throw new RangeError("Unknown pillar state " + to);
      const was = p.state;
      p.state = to; p.since = tick ?? -1e9;
      if (Number.isFinite(tick) && to !== was && to !== "intact") {
        const spot = layout.pillars[i];
        throwChips(spot.x, spot.z, tick, i * 31 + 5, pale);
        if (to === "collapsed") for (let k = 0; k < 2; k++) throwChips(spot.x, spot.z, tick + (reducedMotion ? 0 : fall.land - 3 + 3 * k), i * 31 + 6 + k, pale, null, 1.45 - 0.35 * k);
      }
      pose(i, tick ?? now);
    },
    /** "hidden" | "found" | "open". With a tick it moves. Without it the change is at once. */
    door(to, { tick } = {}) {
      if (!DOORS.includes(to)) throw new RangeError("Unknown door state " + to);
      state.door = { state: to, since: tick ?? -1e9 };
    },
    /** How much of the door shows: 0 is plain wall, 1 is a frame of pale light and a lit curl. It adds to the light of "found" and "open". */
    reveal(amount) {
      if (!(amount >= 0 && amount <= 1)) throw new RangeError("reveal must be 0 to 1");
      state.reveal = +amount;
    },
    /** "tree" | "dragon" | "ice" to "asleep" | "awake" | "chosen" | "entering" | "beaten". leader is the hero with the golden pickaxe, 0 or 1: his picture lights first. */
    portal(id, to, at) { portals.set(id, to, at); },
    /** Lights the mark of one boss on the secret door, or puts it out. Before the first mark the door is plain wall. */
    mark(id, on = true, { tick } = {}) {
      const s = state.marks[BOSSES.indexOf(id)];
      if (!s) throw new RangeError("Unknown boss " + id);
      s.on = !!on; s.since = tick ?? -1e9;
    },
    ambience,
    /** The ore glints until you say that it is empty. */
    glint(on) { state.seam = !!on; },
    /** Chips from a hit. on is a pillar 0 to 3, or "ore-0" to "ore-3". pointMm is the hit on the cube in its own 0 to 511 millimetres. */
    burst(on, options) {
      const tick = tickOf(options), { pointMm = null, seed = 0 } = options, ore = /^ore-([0-3])$/.exec(on);
      const at = ore ? layout.seam.cores[ore[1]] : pillar(on) && layout.pillars[on].core;
      const point = pointMm && { x: pointMm.x / 1000 - 0.256, y: pointMm.y / 1000 - 0.256 + at[1], z: pointMm.z / 1000 - 0.256 };
      throwChips(at[0], at[2], tick, seed, ore ? gold : point ? teal : pale, point ?? (ore ? { x: 0, y: at[1], z: 0.27 } : null));
    },
    read() { return { seed, pillars: state.pillars.map((p, i) => ({ state: p.state, variant: kinds[i] })), door: state.door.state, portals: portals.read(), marks: state.marks.map((s) => s.on), reveal: state.reveal, glint: state.seam, ...mood }; },
    /** Shows the room at a simulation tick. A paused game sends the same tick again. */
    sample(tick) {
      now = tick;
      root.updateWorldMatrix(true, false);
      u.uHome.value.copy(root.matrixWorld).invert(); // the room may stand anywhere: at the foot of the real stairs, for example
      u.uTime.value = tick / 60;
      u.uGlint.value = state.seam ? 1 : 0;
      portals.sample(tick);
      BOSSES.forEach((b, i) => { const k = portals.shine(i) * mood.cave * (0.94 + (reducedMotion ? 0 : 0.06 * Math.sin(tick / 26 + i * 2))); u.uGate.value[i].set(...SHINE[b]).multiplyScalar(k); });
      state.marks.forEach((s, i) => u.uMark.value.setComponent(i, s.on ? Math.min(1, Math.max(0, (tick - s.since) / layout.portals.cues.mark.lit)) : 0));
      state.pillars.forEach((p, i) => { if (p.moving || p.state === "collapsed" && tick - p.since <= fall.land) pose(i, tick); });
      const age = tick - state.door.since, d = doorAt(state.door.state, age, reducedMotion);
      const glow = Math.max(d.glow, state.reveal);
      u.uFound.value = glow; u.uHint.value = state.door.state === "open" ? 0.25 : glow * 0.5; u.uGhost.value = d.ghost;
      frame.visible = glow > 0; frame.material.opacity = glow; frame.position.set(layout.door.x, 0, layout.door.z);
      if (door.position.y !== -d.drop) moon.shadow.needsUpdate = true;
      door.position.set(layout.door.x + inX * d.sink + d.shake, -d.drop, layout.door.z + inZ * d.sink);
      door.visible = d.ghost < 1;
      dark.visible = state.door.state === "open";
      const beat = 150, f = tick % beat; // one drop in 2.5 seconds
      drop.visible = !reducedMotion && f < 46;
      drop.position.set(P.x, 3.1 - 4.9 * 1.055 * (f / 60) ** 2, P.z);
      pool.material.uniforms.uDrop.value = f < 46 ? 9 : (f - 46) / 60;
      let n = 0;
      for (let i = live.length; i--;) if (tick - live[i].tick >= (reducedMotion ? chips.still : chips.end)) live.splice(i, 1);
      for (const b of live) for (const chip of b.plan) {
        const c = chipAt(chip, tick - b.tick, reducedMotion);
        if (!c) continue;
        m.compose(v.set(c.x, c.y, c.z), q.setFromEuler(e.set(c.tilt, c.yaw, c.tilt * 0.6)), s3.setScalar(c.scale)).premultiply(b.matrix);
        puff.setMatrixAt(n, m);
        puff.setColorAt(n++, color.lerpColors(b.tint[0], b.tint[1], (chip.shade - 0.86) / 0.26));
      }
      puff.count = n; puff.visible = n > 0;
      if (n) puff.instanceMatrix.needsUpdate = puff.instanceColor.needsUpdate = true;
    },
    /** Tell the room who must stay visible: up to two { x, y, z } on the floor. */
    view(camera, heroes) { u.uHero.value.forEach((h, i) => (heroes[i] ? h.set(heroes[i].x, (heroes[i].y ?? 0) + 0.85, heroes[i].z) : h.set(0, -99, 0))); },
    /** Ends every burst and every movement now. The states stay. */
    clear() {
      live.length = 0; puff.count = 0; puff.visible = false;
      state.door.since = -1e9; portals.clear();
      for (const s of state.marks) s.since = -1e9;
      state.pillars.forEach((p, i) => { p.since = -1e9; pose(i, now); });
    },
    /** A new game: everything that clear() does, all portals asleep, no mark, the door hidden and all pillars up. */
    reset() {
      live.length = 0; portals.reset();
      for (const s of state.marks) Object.assign(s, { on: false, since: -1e9 });
      state.door = { state: "hidden", since: -1e9 }; state.reveal = 0; state.seam = true;
      for (const p of state.pillars) p.state = "intact";
      this.clear();
    },
    /** Frees everything that this kit made and leaves the scene. Safe to call twice. */
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent(); cover.removeFromParent();
      live.length = 0;
      body.mesh.dispose(); glows.mesh.dispose(); puff.dispose(); moon.dispose();
      portals.dispose(); gates.dispose();
      for (const x of owned) x.dispose();
    },
  };
}
