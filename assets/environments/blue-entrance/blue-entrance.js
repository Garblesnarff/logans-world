// Runtime for the blue entrance: loads the kit, places it and draws any moment of the gate. No input, no loop, no rules.
import { DECK, ROLL, SLOPE, STRANDS, WALK, height, hub, pose, slab, track } from "./gate.js";
export * from "./gate.js";

// Written out one by one, so that a production build finds and copies the files.
const FILES = {
  "gate.glb": new URL("./gate.glb", import.meta.url).href,
  "land.glb": new URL("./land.glb", import.meta.url).href,
  "life.glb": new URL("./life.glb", import.meta.url).href,
  "manifest.json": new URL("./manifest.json", import.meta.url).href,
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));
const JOINTS = 9;
const MOON_AT = "51., 8.5"; // degrees to the right of straight ahead, degrees up

const NOISE = `
float beHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float beNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(beHash(i), beHash(i + vec2(1, 0)), f.x), mix(beHash(i + vec2(0, 1)), beHash(i + vec2(1, 1)), f.x), f.y); }`;
const BAYER = `
float beBayer(vec2 p){ ivec2 q = ivec2(mod(p, 4.)); int i = q.x + q.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + .5) / 16.; }`;

export async function createBlueEntrance(T, GLTFLoader, options = {}) {
  const { detail = "full", reducedMotion = false } = options;
  const low = detail === "low";
  const loader = new GLTFLoader();
  const json = (f) => fetch(FILES[f]).then((r) => { if (!r.ok) throw new Error("Blue entrance: " + f + " " + r.status); return r.json(); });
  const [manifest, ...files] = await Promise.all([
    json("manifest.json"),
    ...["gate.glb", "land.glb", "life.glb"].map((f) => loader.loadAsync(FILES[f])),
  ]);
  const owned = new Set(), own = (x) => (owned.add(x), x);
  const u = {
    uTime: { value: 0 }, uWind: { value: reducedMotion ? 0 : 1 }, uInside: { value: 0 }, uGhost: { value: 0 },
    uHero: { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] }, uCut: { value: 1 }, uWide: { value: 0 },
    uFall: { value: new T.Vector2(SLOPE, WALK.low) }, uEye: { value: new T.Vector3() }, uGlow: { value: 0 },
    uDay: { value: new T.Color(0x26427e) },
  };

  // --- Materials: one atlas, one light model -------------------------------------
  const geometry = {}, maps = {};
  for (const { scene } of files) scene.traverse((n) => {
    if (!n.isMesh) return;
    geometry[n.name] = own(n.geometry);
    const { map, name } = n.material;
    if (map) { const kind = name === "ground" ? "ground" : "atlas"; if (!maps[kind]) maps[kind] = own(map); else if (maps[kind] !== map) map.dispose(); }
    n.material.dispose();
  });
  const horizon = new T.Color();
  function patch(material, { wind = false, cut = false, ghost = false, shade = !low, haze = false } = {}) {
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime, uWind; varying vec3 vAt;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
${wind ? `{ mat3 r = mat3(instanceMatrix); vec3 at = instanceMatrix[3].xyz;
  float gust = sin(at.x * .6 + at.z * .5 + uTime * 1.2) * .6 + sin(at.x * 1.9 - at.z * 1.3 + uTime * 2.4) * .3;
  transformed += transpose(r) * vec3(.3, -.05, -.8) * gust * .07 * uWind * color.a / dot(r[0], r[0]); }` : ""}
#ifdef USE_INSTANCING
vAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
#else
vAt = (modelMatrix * vec4(transformed, 1.)).xyz;
#endif`);
      if (wind) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>
uniform float uTime, uInside, uGhost, uCut, uWide, uGlow; uniform vec2 uFall; uniform vec3 uHero[2], uDay, uEye; varying vec3 vAt;${NOISE}${BAYER}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
${ghost ? "if (uGhost > beBayer(gl_FragCoord.xy)) discard;" : ""}
${cut ? `if (vAt.y > cameraPosition.y - 1. && uCut * (1. - smoothstep(1.6, 3., distance(vAt, cameraPosition))) > beBayer(gl_FragCoord.xy)) discard; // stone at the lens dissolves
for (int i = 0; i < 2; i++) { // open a dithered window where stone stands between the eye and a hero
  vec3 d = uHero[i] - cameraPosition; float t = dot(vAt - cameraPosition, d) / dot(d, d);
  if (t > 0. && t < .97 && vAt.y > uHero[i].y - .8) {
    float r = length(vAt - cameraPosition - d * t) / t;
    if (uCut * (1. - smoothstep(mix(1.05, 1.9, uWide), mix(1.55, 2.9, uWide), r)) * 1.02 > beBayer(gl_FragCoord.xy)) discard; } }` : ""}
${shade ? `{ vec2 p = floor(vAt.xz * 8.) / 8.; float c = beNoise(p * .16 + uTime * vec2(-.02, .035)) * .7 + beNoise(p * .45 + 4. + uTime * .02) * .3;
  float k = floor(smoothstep(.5, .63, c) * 3. + .5) / 3.; diffuseColor.rgb *= mix(vec3(1.), vec3(.74, .82, .95), k); }` : ""}`)
        .replace("#include <opaque_fragment>", `${haze || wind ? "" : `{ // the golden eye lights the stone round it
  vec3 l = uEye - vAt; float d = length(l), near = 1. / (1. + d * d * .07) + 1.4 * (1. - smoothstep(.75, 1.15, d));
  float k = uGlow * near * (.25 + .75 * max(0., dot(normal, normalize((viewMatrix * vec4(l, 0.)).xyz))));
  outgoingLight += diffuseColor.rgb * vec3(1., .66, .27) * floor(k * 10. + beBayer(gl_FragCoord.xy)) / 10.; }`}
#include <opaque_fragment>`)
        .replace("#include <fog_fragment>", `{ // the way out stays in moonlight
  float out_ = smoothstep(-.1, .75, normalize(vAt - cameraPosition).z) * uInside;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uDay, out_), ${haze ? "max(.44 * smoothstep(9., 27., vFogDepth), " : "("}1. - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth))); }
{ float down = smoothstep(-1.3, -9.5, vAt.y - clamp(vAt.z * uFall.x, uFall.y, 0.)) * (1. - smoothstep(26., 62., distance(vAt, cameraPosition))); down = floor(down * 9. + beBayer(gl_FragCoord.xy)) / 9.;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.018, .04, .17), down * .93); }`);
    };
    material.customProgramCacheKey = () => `blue-${wind}-${cut}-${ghost}-${shade}-${haze}`;
    return own(material);
  }
  const lit = (extra) => new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });
  const atlas = maps.atlas;
  const materials = {
    ground: patch(lit({ map: maps.ground })),
    kit: patch(lit({ map: atlas })),
    cut: patch(lit({ map: atlas }), { cut: true }),
    crest: patch(lit({ map: atlas }), { cut: true, haze: true }), // stands back in the air, so the gate stays in front
    roll: patch(lit({ map: atlas }), { cut: true, ghost: true }),
    far: patch(lit({ map: atlas }), { shade: false }),
    foliage: patch(lit({ flatShading: false, side: T.DoubleSide }), { wind: true }),
    glow: own(new T.MeshBasicMaterial({ vertexColors: true })),
  };
  const CUT = /^(great|crest|descent|fern|shell|fallen|boulder|bridge-drawer)/;

  // --- Placement -------------------------------------------------------------------
  const root = new T.Group();
  root.name = "BlueEntrance";
  const m4 = new T.Matrix4(), fall = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s3 = new T.Vector3(), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), color = new T.Color();
  const lens = new T.Vector3(0, 99, 0), dimBud = new T.Color(0.4, 0.5, 0.62);
  const instanced = (name, material, count, shadow = false) => {
    const m = own(new T.InstancedMesh(geometry[name], material, count));
    Object.assign(m, { name, castShadow: shadow, receiveShadow: true, frustumCulled: false });
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(m);
    return m;
  };
  const steps = { tread: [], riser: [], eye: [] }; // the inner road moves, so it is drawn on its own
  for (const b of manifest.batches) {
    if (low && b.full) continue;
    if (/^well-/.test(b.id)) {
      for (let i = 0; i < b.count; i++) steps[b.id.slice(5)].push(b.transforms.slice(i * 5, i * 5 + 5));
      continue;
    }
    const info = manifest.meshes[b.mesh];
    const material = info.material !== "kit" ? materials[info.material] : /^crest/.test(b.mesh) ? materials.crest : CUT.test(b.mesh) ? materials.cut : materials.kit;
    const count = Math.ceil(b.count * (low && b.density ? 0.3 : 1));
    // Split wide batches by quarter, so parts behind the camera cost nothing.
    const parts = new Map();
    for (let i = 0; i < count; i++) {
      const x = b.transforms[i * 5], z = b.transforms[i * 5 + 2];
      const key = b.zone === "horizon" ? Math.floor((Math.atan2(x, z) / Math.PI + 1) * 1.999) : b.zone === "far" ? +(z < -24) : b.density ? +(z < 6) + 2 * +(z < -5) : 0;
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push(i);
    }
    for (const rows of parts.values()) {
      const mesh = b.count === 1 ? new T.Mesh(geometry[b.mesh], material) : own(new T.InstancedMesh(geometry[b.mesh], material, rows.length));
      rows.forEach((row, i) => {
        const [x, y, z, yaw, s] = b.transforms.slice(row * 5, row * 5 + 5);
        m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), s3.setScalar(s));
        if (mesh.isInstancedMesh) mesh.setMatrixAt(i, m4); else mesh.applyMatrix4(m4);
      });
      mesh.name = b.id;
      mesh.castShadow = !!b.castShadow && !(low && b.id !== "great-ribbon");
      mesh.receiveShadow = b.zone !== "horizon";
      if (mesh.isInstancedMesh) mesh.computeBoundingSphere();
      root.add(mesh);
    }
  }
  for (const s of manifest.sprays) {
    const m = new T.Mesh(geometry[s.mesh], materials.cut);
    m.applyMatrix4(m4.fromArray(s.matrix));
    m.castShadow = m.receiveShadow = true; m.name = s.mesh;
    root.add(m);
  }

  // --- Moving parts ------------------------------------------------------------------
  const pick = (names, strand, k) => names.map((n, j) => { // blocks of one strand, spread over their variants
    const own = strand.map((_, i) => i).filter((i) => i % k === j);
    return { mesh: instanced(n, materials.roll, own.length, true), own };
  });
  const roll = [
    { strand: STRANDS.pale, at: [], parts: pick(["ribbon-a", "ribbon-b", "ribbon-c"], STRANDS.pale, 3) },
    { strand: STRANDS.blue, at: [], parts: pick(["slate-a", "slate-b"], STRANDS.blue, 2) },
  ];
  const eye = new T.Mesh(geometry["curl-eye"], materials.roll);
  eye.name = "curl-eye"; eye.castShadow = eye.receiveShadow = true;
  root.add(eye);
  const decks = ["deck-a", "deck-b"].map((n, j) => ({ j, mesh: instanced(n, materials.kit, Math.ceil((DECK.count - j) / 2)) }));
  const posts = manifest.ferns;
  const joints = instanced("fern-joint", materials.cut, posts.length * JOINTS, !low);
  const buds = instanced("fern-bud", materials.glow, posts.length);
  const feet = instanced("fern-foot", materials.kit, posts.length, !low);
  posts.forEach(([x, y, z], i) => feet.setMatrixAt(i, m4.makeTranslation(x, y, z)));
  // Lamps down both sides of the descent. They wake with the road and draw its fall in the dark.
  const RAMP_LAMPS = [-8.4, -9.8, -11.2, -12.6].flatMap((z) => [[-2.2, z], [2.2, z]]), slabLamps = Math.ceil(DECK.count / 2) * 2;
  const wayLamps = instanced("fern-bud", materials.glow, slabLamps + RAMP_LAMPS.length);
  wayLamps.name = "way-lamps"; wayLamps.receiveShadow = false;
  const pools = own(new T.InstancedMesh(own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), own(new T.ShaderMaterial({ // warm light on the ground under each lamp
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: "varying vec2 vP; varying float vOn; void main(){ vP = position.xz * 2.; vOn = instanceColor.x; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 vP; varying float vOn; ${BAYER}
void main(){ float k = 1. - length(vP); if (k <= 0. || vOn <= 0.) discard; k = floor(k * k * 6. + beBayer(gl_FragCoord.xy)) / 6.; gl_FragColor = vec4(vec3(.40, .23, .07) * k * vOn, 1.); }`,
  })), posts.length + wayLamps.count));
  pools.name = "lamp-light"; pools.frustumCulled = false;
  root.add(pools);
  const pool = (i, x, y, z, size, on, tilt = 0) => {
    m4.makeScale(size, 1, size).elements[9] = 0; m4.elements[9] = tilt * size; // the light lies on the slope
    pools.setMatrixAt(i, m4.setPosition(x, y + 0.02, z)); pools.setColorAt(i, color.setRGB(on, on, on));
  };
  const wayLamp = (i, x, y, z, size, on, tilt) => {
    wayLamps.setMatrixAt(i, m4.makeScale(size, size, size).setPosition(x, y + 0.1, z));
    wayLamps.setColorAt(i, color.setRGB(mix(0.12, 1, on), mix(0.18, 1, on), mix(0.32, 1, on)));
    pool(posts.length + i, x, y + (tilt ? 0.11 : 0), z, 2.6, on, tilt); // over the edges of the treads
  };
  const treads = instanced("well-tread", materials.kit, steps.tread.length), risers = instanced("well-riser", materials.kit, steps.riser.length);
  const heart = new T.Mesh(geometry["curl-eye"], materials.kit);
  heart.name = "well-eye"; heart.receiveShadow = true;
  root.add(heart);
  const lampEvery = 4, lamps = instanced("fern-bud", materials.glow, Math.ceil(steps.tread.length / lampEvery) + 2);
  lamps.name = "well-lamps"; lamps.receiveShadow = false;
  let risen = -1;
  /** The road beyond the gate: k 0 is under the mist, 1 is whole. Steps come up one after another round the curl. */
  function rise(k) {
    if (Math.abs(k - risen) < 1e-4) return;
    risen = k;
    const n = steps.tread.length, dim = X.set(0.2, 0.3, 0.55);
    const one = (i) => ease((i / n) * 0.72, (i / n) * 0.72 + 0.28, k);
    for (let i = 0; i < n; i++) {
      const [x, y, z, yaw, s] = steps.tread[i], f = one(i), drop = (1 - f) * 9;
      m4.compose(v.set(x, y - drop, z), q.setFromEuler(e.set(0, yaw + (1 - f) * 0.7, 0)), s3.setScalar(s));
      treads.setMatrixAt(i, m4); risers.setMatrixAt(i, m4);
      if (i % lampEvery) continue;
      const out = (Math.hypot(x, z + 22.9) + 0.6 * s) / Math.hypot(x, z + 22.9), lit = ease(0.8, 1, f), c = 0.7 + 0.5 * s;
      lamps.setMatrixAt(i / lampEvery, m4.makeScale(c, c, c).setPosition(x * out, y - drop + 0.16, (z + 22.9) * out - 22.9));
      lamps.setColorAt(i / lampEvery, color.setRGB(mix(dim.x, 1, lit), mix(dim.y, 1, lit), mix(dim.z, 1, lit)));
    }
    const last = Math.ceil(n / lampEvery), f = ease(0.85, 1, k), [hx, hy, hz, , hs] = steps.eye[0], [fx, fy, fz] = manifest.sockets.farEye;
    heart.position.set(hx, hy - (1 - one(n - 1)) * 9, hz); heart.scale.setScalar(hs); heart.rotation.z = (1 - f) * 3;
    lamps.setMatrixAt(last, m4.makeScale(3.2, 3.2, 3.2).setPosition(hx, heart.position.y, hz + 0.5));
    lamps.setMatrixAt(last + 1, m4.makeScale(6.4, 6.4, 6.4).setPosition(fx, fy, fz + 0.9));
    for (const i of [last, last + 1]) lamps.setColorAt(i, color.setRGB(mix(0.55, 1, f), mix(0.62, 0.92, f), mix(0.75, 0.72, f)));
    for (const m of [treads, risers, lamps]) m.instanceMatrix.needsUpdate = true;
    lamps.instanceColor.needsUpdate = true;
  }
  rise(1);
  const flakes = instanced("drift-flake", materials.glow, low ? 14 : 44);
  flakes.receiveShadow = buds.receiveShadow = false;

  // --- Mist, sky and light --------------------------------------------------------------
  const CURL = `
float beCurl(vec2 p, float turns, float hand, float phase){ float r = length(p); return abs(fract(log(r + .001) * turns + hand * atan(p.y, p.x) / 6.28318 + phase) - .5) * 2.; }`;
  const MOON = `
// Logan's moon: a crescent with a smiling face. a is 1 on the moon, rgb outside it is the glow.
vec2 beAim(vec3 d){ return vec2(atan(d.x, -d.z), asin(clamp(d.y, -1., 1.))) * 57.3; }
vec4 beMoon(vec2 e){
  vec2 p = floor((e - vec2(${MOON_AT})) * 3. + .5); float r = length(p); // whole pixels, 3 to a degree
  if (r > 18. || length(p - vec2(11., 6.)) < 15.5) return vec4(vec3(.05, .08, .17) * exp(-max(0., r - 14.) * .06) * (r > 18. ? 1. : .8), 0.);
  vec3 c = mix(vec3(1., .93, .68), vec3(.93, .78, .46), step(14.5, r) * step(p.y, -3.));
  vec2 f = vec2(abs(p.x + 9.), p.y + 5.); // two eyes and a smile
  if (f.x > 1.5 && f.x < 3.5 && f.y > .5 && f.y < 3.5 || f.y > -2.5 && f.y < -1.5 && f.x > 3.5 && f.x < 4.5 || f.y > -3.5 && f.y < -2.5 && f.x > 2.5 && f.x < 3.5 || f.y > -4.5 && f.y < -3.5 && f.x < 2.5) c = vec3(.13, .12, .30);
  return vec4(c, 1.);
}`;
  const mist = new T.Mesh(own(new T.CircleGeometry(120, 40).rotateX(-Math.PI / 2)), own(new T.ShaderMaterial({
    uniforms: { ...u, uHorizon: { value: horizon } },
    vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float uTime, uInside; uniform vec3 uHorizon, uDay; varying vec3 vW; ${NOISE}${BAYER}${CURL}${MOON}
void main(){
  vec2 p = floor(vW.xz * 5.) / 5.; float d = distance(cameraPosition, vW), far = smoothstep(30., 95., d);
  vec2 w = p + (vec2(beNoise(p * .16 + uTime * .03), beNoise(p * .16 + 9. - uTime * .02)) - .5) * 5.;
  float a = beCurl(w - vec2(0., -22.9), 1.15, 1., uTime * .012), b = beCurl(w - vec2(-17., 3.), 1.0, -1., -uTime * .01), c = beCurl(w - vec2(19., 6.), 1.1, 1., uTime * .009);
  float la = length(p - vec2(0., -22.9)), lb = length(p - vec2(-17., 3.)), lc = length(p - vec2(19., 6.));
  float n = la < lb && la < lc ? a : lb < lc ? b : c;
  n += smoothstep(5., .3, abs(min(max(la, lb), min(max(lb, lc), max(la, lc))) - min(la, min(lb, lc)))) * .5;
  n += (beNoise(p * .5) - .5) * .16 + (beBayer(gl_FragCoord.xy) - .5) * .05;
  vec3 deep = vec3(.016, .035, .15), mid = vec3(.035, .085, .29), light = vec3(.05, .20, .43), pale = vec3(.24, .38, .62);
  vec3 col = n < .2 ? pale : n < .4 ? light : n < .68 ? mid : deep;
  col = mix(col, deep, .12 + .3 * uInside);
  vec3 r = normalize(vW - cameraPosition); r.y = -r.y + (n - .5) * .012; vec4 moon = beMoon(beAim(r)); // the mist mirrors the moon, so both locked cameras find it
  col += moon.rgb * mix(.6, .5, moon.a);
  float out_ = smoothstep(-.1, .75, normalize(vW - cameraPosition).z) * uInside;
  gl_FragColor = vec4(mix(mix(col, light, out_ * .25), mix(uHorizon, uDay, out_), far), 1.);
  #include <colorspace_fragment>
}`,
  })));
  mist.position.y = -11; mist.name = "mist";
  const dome = new T.Mesh(own(new T.SphereGeometry(150, 32, 20)), own(new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { ...u, uHorizon: { value: horizon } },
    vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `uniform float uTime, uInside; uniform vec3 uHorizon, uDay; varying vec3 vD; ${NOISE}${BAYER}${CURL}${MOON}
void main(){
  vec3 d = normalize(vD); vec2 e = beAim(d), g = floor(e * 3.2) / 3.2;
  float t = clamp((g.y + 2.) / 26., 0., 1.); t = floor(t * 9. + beBayer(floor(e * 3.2))) / 9.;
  vec3 col = mix(vec3(.022, .05, .17), vec3(.004, .005, .018), pow(t, .6));
  vec2 k = g + (vec2(beNoise(g * .09), beNoise(g * .09 + 7.)) - .5) * 5.;
  float cloud = 1.; // long thin clouds that roll over like the road
  cloud = min(cloud, mix(1., beCurl((k - vec2(-52., 27.)) * vec2(.62, 1.), .9, 1., .1), step(length((k - vec2(-52., 27.)) * vec2(.62, 1.)), 15.)));
  cloud = min(cloud, mix(1., beCurl((k - vec2(68., 22.)) * vec2(.6, 1.), 1., -1., .4), step(length((k - vec2(68., 22.)) * vec2(.6, 1.)), 11.)));
  cloud = min(cloud, mix(1., beCurl((k - vec2(150., 27.)) * vec2(.6, 1.), .9, 1., .7), step(length((k - vec2(150., 27.)) * vec2(.6, 1.)), 16.)));
  float bank = beNoise(vec2(g.x * .05, 3.)) * 6. + beNoise(vec2(g.x * .21, 9.)) * 2.;
  vec2 cell = floor(e * vec2(cos(d.y), 1.) * .55), in_ = fract(e * vec2(cos(d.y), 1.) * .55); // one star in a few cells, square like everything here
  float pick = beHash(cell), size = .045 + .06 * step(.965, pick); vec2 at = .2 + .6 * vec2(beHash(cell + 3.), beHash(cell + 8.));
  if (pick > .72 && max(abs(in_.x - at.x), abs(in_.y - at.y)) < size) col += vec3(.75, .84, 1.) * (.35 + .65 * beHash(cell + 5.)) * (.8 + .2 * sin(uTime * 1.5 + pick * 90.)) * smoothstep(4., 14., e.y);
  if (cloud < .3 || g.y < bank - 1.) col = mix(col, vec3(.035, .075, .21), cloud < .17 || g.y < bank - 3. ? .8 : .4);
  vec4 moon = beMoon(e); col = mix(col + moon.rgb * (1. - moon.a), moon.rgb, moon.a);
  gl_FragColor = vec4(mix(uHorizon, col, smoothstep(-1., 7., e.y)), 1.);
  #include <colorspace_fragment>
}`,
  })));
  dome.frustumCulled = false; dome.name = "sky";
  root.add(mist, dome);

  // Near things first: stone hides most of the cliffs, the mist and the sky before their shaders run.
  for (const m of root.children) m.renderOrder = m === dome ? 4 : m === mist ? 3 : /^far-ridge/.test(m.name) ? 2 : /^(crest|great-curl|well-(tread|riser))/.test(m.name) ? 1 : 0;

  const sun = new T.DirectionalLight(0xbcd0ff, 2) /* the moon */;
  sun.position.set(8, 12.5, 2); sun.target.position.set(0, 0, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(low ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 45 });
  sun.shadow.normalBias = 0.04;
  sun.shadow.autoUpdate = false; // redrawn only when stone moves, see view()
  let drawn = "";
  const ambient = new T.HemisphereLight(0x9db8ff, 0x34407c, 1.4);
  const fill = new T.DirectionalLight(0xcfe2ff, 0.3); // follows the eye, so faces never turn black on the way back
  for (const l of [sun, ambient, fill]) l.layers.enable(1); // the game draws the heroes on layer 1
  root.add(sun, sun.target, ambient, fill, fill.target);

  // --- Drawing one moment ----------------------------------------------------------------
  let scene = null, before = null, current = null;
  const fog = new T.FogExp2(0xffffff, 0.0125);
  const outside = new T.Color(0x1d3468), below = new T.Color(0x12296a);

  /** p comes from track(t) or gate.pose. seconds drives wind and mist. */
  function apply(p, seconds = 0) {
    current = p;
    u.uTime.value = reducedMotion ? 0 : seconds;
    u.uGhost.value = p.ghost ?? 0;
    const slope = (ROLL.pitch / (2 * Math.PI * ROLL.radius)) * p.stretch, c = 1 / Math.hypot(1, slope);
    fall.elements[9] = SLOPE * p.stretch; // the tunnel leans down with the path
    for (const { strand, at, parts } of roll) {
      pose(strand, p, at);
      for (const { mesh, own } of parts) {
        own.forEach((i, k) => {
          const b = at[i], cos = Math.cos(b.angle), sin = Math.sin(b.angle), wide = strand[i].width / 1.5;
          X.set(-sin * c, cos * c, -slope * c); Y.set(-cos, -sin, 0); Z.crossVectors(X, Y).multiplyScalar(wide);
          mesh.setMatrixAt(k, m4.makeBasis(X, Y, Z).setPosition(cos * b.r, ROLL.centre + sin * b.r, b.z).premultiply(fall));
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    const h = hub(p);
    eye.position.set(0, h.y, h.z);
    u.uEye.value.set(0, h.y, h.z + 1); u.uGlow.value = (0.25 * p.fern + 1.5 * p.stretch) * (1 - 0.35 * p.deck) * (1 - (p.ghost ?? 0));
    eye.rotation.z = p.twist * 3 + p.flare * Math.PI * 1.5;
    for (const { j, mesh } of decks) {
      for (let k = 0; k < mesh.count; k++) { const s = slab(k * 2 + j, p.deck); mesh.setMatrixAt(k, m4.makeTranslation(0, s.y, s.z)); }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = p.deck > 0;
    }
    for (let i = 0; i < slabLamps; i++) { // these ride on every second slab
      const n = i >> 1, s = slab(n * 2, p.deck);
      wayLamp(i, i % 2 ? 1.68 : -1.68, s.y, s.z, p.deck > 0 ? 0.75 : 0.001, ease(0.7 + n * 0.03, 0.8 + n * 0.03, p.deck), s.z < 0 ? SLOPE : 0);
    }
    RAMP_LAMPS.forEach(([x, z], i) => wayLamp(slabLamps + i, x, height(z), z, 0.9, ease(0.86 + (i >> 1) * 0.02, 0.92 + (i >> 1) * 0.02, p.deck), z > WALK.ramp[1] ? SLOPE : 0));
    posts.forEach(([x, y, z, hand], i) => {
      const late = clamp((10 - z) / 26) * 0.5;
      const f = ease(late, late + 0.5, p.fern), sway = reducedMotion ? 0 : Math.sin(seconds * 1.1 + i * 1.7) * 0.02;
      let a = 0, size = 1; // each joint leans a little more than the one before
      v.set(x, y + 0.2, z);
      for (let k = 0; k < JOINTS; k++) {
        a += mix(k < 2 ? 0.05 : 0.86, 0.02 + k * 0.035, f) + sway + (p.held ?? 0) * 0.12 * Math.sin(p.held * 30 + k);
        size = 1 - k * mix(0.07, 0.045, f);
        const sn = Math.sin(a) * hand, cs = Math.cos(a);
        X.set(cs * hand, -Math.sin(a), 0).multiplyScalar(size); Y.set(sn, cs, 0); Z.set(0, 0, hand).multiplyScalar(size);
        joints.setMatrixAt(i * JOINTS + k, m4.makeBasis(X, Y.clone().multiplyScalar(size), Z).setPosition(v));
        v.addScaledVector(Y, 0.34 * size);
      }
      buds.setMatrixAt(i, m4.makeScale(1, 1, 1).setPosition(v.x, v.y - 0.02, v.z));
      buds.setColorAt(i, color.setRGB(1, 1, 1).lerp(dimBud, 1 - f));
      pool(i, v.x, y, z, 3.6, 0.25 + 0.75 * f, z < 0 && z > WALK.ramp[1] ? SLOPE : 0);
    });
    for (const m of [wayLamps, pools]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    joints.instanceMatrix.needsUpdate = buds.instanceMatrix.needsUpdate = buds.instanceColor.needsUpdate = true;
    const t = u.uTime.value, stir = p.stretch * (1 - p.deck);
    for (let i = 0; i < flakes.count; i++) { // chips of slate rise out of the gap and the well
      const a = (i * 0.61803) % 1, b = (i * 0.41421) % 1, d = (i * 0.73205) % 1, k = (a + t * (0.02 + 0.02 * b)) % 1;
      const inGap = i % 3 > 0, ang = i * 2.4 + t * 0.25 + stir * 3, r = inGap ? 2.6 + d * 4 : 1 + d * 5.5;
      v.set(Math.cos(ang) * r, mix(-8, 6, k), (inGap ? -4 : -22.9) + Math.sin(ang) * r * 0.7);
      m4.compose(v, q.setFromEuler(e.set(t * 0.7 + i, i, t * 0.5 + i * 2)), s3.setScalar(Math.max(0.001, ease(0, 0.12, k) * (1 - ease(0.85, 1, k)) * ease(6, 12, v.distanceTo(lens)))));
      flakes.setMatrixAt(i, m4);
    }
    flakes.instanceMatrix.needsUpdate = true;
    return p;
  }

  /** Centres the sky, opens windows in front of the heroes and turns the light down as they go in. */
  function view(camera, heroes = []) {
    lens.copy(camera.position);
    dome.position.set(camera.position.x, 0, camera.position.z);
    heroes.slice(0, 2).forEach((p, i) => u.uHero.value[i].set(p.x, (p.y ?? 0) + 0.9, p.z));
    const lead = heroes.length ? Math.min(...heroes.map((p) => p.z)) : 9;
    rise(reducedMotion ? 1 : clamp((-6.2 - lead) / 6.6));
    const now = [current.fern, current.twist, current.stretch, current.flare, current.deck, risen].map((x) => x.toFixed(3)).join();
    if (now !== drawn) { drawn = now; sun.shadow.needsUpdate = true; }
    const focus = heroes[0];
    u.uWide.value = focus ? ease(0.45, 0.75, (camera.position.y - focus.y) / camera.position.distanceTo(v.copy(focus))) : 0;
    const z = heroes.length ? heroes.reduce((s, p) => s + p.z, 0) / heroes.length : 9;
    const k = (u.uInside.value = ease(-1, -11, z));
    horizon.copy(outside).lerp(below, k); fog.color.copy(horizon); fog.density = mix(0.0125, 0.017, k);
    fill.position.copy(camera.position); fill.target.position.copy(heroes[0] ?? root.position);
    fill.intensity = mix(0.25, 0.8, k) + 0.7 * ease(2, -4, camera.position.z);
    sun.intensity = mix(2, 1.5, k);
  }

  return {
    root, manifest, sockets: manifest.sockets, apply, view,
    get pose() { return current; },
    set windows(on) { u.uCut.value = on ? 1 : 0; },
    mount(target) {
      if (scene) throw new Error("The blue entrance is already mounted");
      scene = target; before = { background: scene.background, fog: scene.fog };
      scene.background = horizon; scene.fog = fog;
      drawn = ""; scene.add(root); apply(track(0)); view({ position: new T.Vector3(0, 4, 12) });
    },
    unmount() { if (!scene) return; scene.remove(root); Object.assign(scene, before); scene = null; },
    dispose() { this.unmount(); sun.shadow.dispose(); for (const x of owned) x.dispose(); owned.clear(); root.clear(); },
  };
}
