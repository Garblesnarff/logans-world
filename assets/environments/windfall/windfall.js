// Windfall Meadow environment for Three.js. Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const env = await createWindfall(T, GLTFLoader, { caster: casterConfig });
//   env.mount(scene);
//   env.sample({ tick, casting: game?.frame });   once per drawn frame. Same input, same picture.
//   env.view(camera, playerPositions);            before each render
//   env.dispose();
//
// The environment never reads a clock, never moves players and holds no collision.

const FILES = {
  "terrain.glb": new URL("./terrain.glb", import.meta.url).href,
  "structures.glb": new URL("./structures.glb", import.meta.url).href,
  "life.glb": new URL("./life.glb", import.meta.url).href,
  sky: new URL("./sky.png", import.meta.url).href,
  manifest: new URL("./manifest.json", import.meta.url).href,
};
const HZ = 60;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));
const mix = (a, b, t) => a + (b - a) * t;

/**
 * Pure mood of the sanctuary for one tick.
 * wake: 0 asleep, 1 awake. twist: radians away from true. Nine seeds share one order on the ground and on the cradle.
 */
export function windfallMood(frame, caster, reducedMotion = false) {
  const { tick = 0, casting = null } = frame;
  const time = tick / HZ;
  const seeds = Array.from({ length: 9 }, (_, i) => {
    const breath = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(time * 0.9 - i * 0.7);
    return { wake: 0.05 + 0.07 * breath, twist: 0 };
  });
  const out = { state: "calm", seeds, shard: 0, pull: 0, swirl: 0, time };
  const age = casting?.caster.age ?? -1;
  if (age < 0) return out;
  const { windupTicks: up, releaseTicks: rel, recoveryTicks: rec } = caster;
  const lost = casting.caster.aim.lost && casting.lostAge >= 0;
  const settle = ease(up + rel, up + rel + rec * 0.95, age);
  const progress = (i, at) => ease(i * 0.088, i * 0.088 + 0.15, at / up);
  const since = lost ? (age - casting.lostAge) / HZ : 0;
  out.state = age >= up + rel ? "recovery" : lost ? "lost" : age >= up ? "release" : "windup";
  seeds.forEach((s, i) => {
    const calm = s.wake;
    const awake = progress(i, lost ? casting.lostAge : Math.min(age, up));
    s.wake = mix(calm, 1, awake);
    if (lost) {
      // The order breaks: every carving that woke swings off true and stays there.
      const side = i % 2 ? 1 : -1;
      const rest = side * (1.3 + 0.2 * Math.sin(i * 2.3));
      const swing = reducedMotion ? 0 : Math.exp(-since * 1.5) * Math.cos(since * (6 + (i % 3)));
      s.twist = rest * (ease(0, 0.25, since) - 0.6 * swing * ease(0, 0.15, since)) * (0.35 + 0.65 * awake);
      s.wake = mix(s.wake, 0.7, ease(0.05, 0.5, since) * awake);
    }
    // Recovery: they close again in the order in which they woke.
    const close = ease(up + rel + i * 1.4, up + rel + rec * 0.6 + i * 1.4, age);
    s.wake = mix(s.wake, calm, close);
    s.twist *= 1 - close;
  });
  out.shard = lost ? ease(0.05, 0.45, since) * (1 - settle) : 0;
  const drawn = ease(0, up * 0.9, lost ? casting.lostAge : age);
  const spent = ease(up, up + 8, age);
  out.pull = lost ? drawn * (1 - ease(0, 0.35, since)) : drawn * (1 - 1.6 * spent) * (1 - settle);
  out.swirl = lost ? ease(0, 0.4, since) * (1 - settle) : 0;
  if (reducedMotion) out.pull = out.swirl = 0;
  return out;
}

const NOISE = `
float wfHash(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float wfNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(wfHash(i), wfHash(i + vec2(1, 0)), f.x), mix(wfHash(i + vec2(0, 1)), wfHash(i + 1.), f.x), f.y); }
`;
const BAYER = `
float wfBayer(vec2 p){ ivec2 q = ivec2(mod(p, 4.)); int i = q.x + q.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + .5) / 16.; }
`;

export async function createWindfall(T, GLTFLoader, options = {}) {
  const { detail = "full", reducedMotion = false } = options;
  const caster = options.caster ?? { windupTicks: 120, releaseTicks: 18, recoveryTicks: 42 };
  const loader = new GLTFLoader();
  const [manifest, sky, ...files] = await Promise.all([
    fetch(FILES.manifest).then((r) => {
      if (!r.ok) throw new Error("Windfall manifest: " + r.status);
      return r.json();
    }),
    new T.TextureLoader().loadAsync(FILES.sky),
    ...["terrain.glb", "structures.glb", "life.glb"].map((f) => loader.loadAsync(FILES[f])),
  ]);
  const owned = new Set([sky]); // everything that dispose() must free
  const own = (x) => (owned.add(x), x);
  const uniforms = {
    uTime: { value: 0 },
    uPull: { value: 0 },
    uSwirl: { value: 0 },
    uWind: { value: reducedMotion ? 0 : 1 },
    uFade: { value: 0 },
    uTree: { value: new T.Vector2(manifest.sockets.tree.position[0], manifest.sockets.tree.position[2]) },
  };
  const low = detail === "low";

  // --- Materials: one atlas, one light model, small shader patches -----------
  const geometry = {};
  const maps = {};
  for (const { scene } of files)
    scene.traverse((n) => {
      if (!n.isMesh) return;
      geometry[n.name] = own(n.geometry);
      const map = n.material.map;
      if (map) {
        const kind = n.material.name === "ground" ? "ground" : "atlas";
        if (!maps[kind]) maps[kind] = own(map);
        else if (maps[kind] !== map) map.dispose();
      }
      n.material.dispose();
    });

  function patch(material, { wind = false, shade = true, fade = false }) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
uniform float uTime, uPull, uSwirl, uWind; uniform vec2 uTree; varying vec2 vGround;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
${wind ? `
{ mat3 r = mat3(instanceMatrix); vec3 at = instanceMatrix[3].xyz; float s2 = dot(r[0], r[0]);
  float gust = sin(at.x * .55 + at.z * .35 - uTime * 1.25) * .6 + sin(at.x * 1.7 - at.z * 1.1 - uTime * 2.3) * .25 + .35;
  vec2 to = uTree - at.xz; float d = max(length(to), .5); to /= d;
  float near = 1. / (1. + d * .16);
  vec2 push = vec2(.8, .35) * gust * .085 * uWind + to * uPull * .16 * near + vec2(-to.y, to.x) * uSwirl * .17 * near;
  transformed += (transpose(r) * vec3(push.x, -.3 * dot(push, push), push.y)) * color.a / s2; }` : ""}
#ifdef USE_INSTANCING
vGround = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xz;
#else
vGround = (modelMatrix * vec4(transformed, 1.)).xz;
#endif`);
      if (wind) // thin plants are lit from above on both sides
        shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
uniform float uTime, uFade; varying vec2 vGround;${NOISE}${BAYER}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
${fade ? "if (uFade > wfBayer(gl_FragCoord.xy)) discard;" : ""}
${shade ? `{ vec2 p = floor(vGround * 8.) / 8.; vec2 q = p * .17 + vec2(uTime * .035, uTime * .012);
  float c = wfNoise(q) * .7 + wfNoise(q * 2.7 + 4.) * .3;
  float k = smoothstep(.5, .62, c); k = floor(k * 3. + .5) / 3.;
  diffuseColor.rgb *= mix(vec3(1.), vec3(.74, .79, .93), k); }` : ""}`);
    };
    material.customProgramCacheKey = () => `windfall-${wind}-${shade}-${fade}`;
    return own(material);
  }
  const lit = (extra) => new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });
  const shade = !low;
  const materials = {
    kit: patch(lit({ map: maps.atlas }), { shade }),
    cradle: patch(lit({ map: maps.atlas }), { shade, fade: true }),
    shard: patch(lit({ map: maps.atlas }), { shade }),
    ground: patch(lit({ map: maps.ground }), { shade }),
    far: own(lit({ map: maps.atlas })),
    foliage: patch(lit({ flatShading: false, side: T.DoubleSide }), { shade, wind: true }),
    flower: patch(lit({ flatShading: false, side: T.DoubleSide }), { shade, wind: true }),
  };

  // --- Placement ---------------------------------------------------------------
  const root = new T.Group();
  root.name = "Windfall";
  const pillar = new T.Group(); // same role as the old pillar: the game may fade it on its own
  pillar.name = "FallenShard";
  root.add(pillar);
  const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s3 = new T.Vector3(), color = new T.Color();
  // Banks are split by the side they face and the horizon by compass sector, so hidden parts are not drawn.
  const faces = new Map(); // side key -> { normal, edge, meshes }
  const groups = [];
  for (const b of manifest.batches) {
    const material = manifest.meshes[b.mesh].material;
    if (material === "water") continue;
    const count = Math.ceil(b.count * (low && b.density ? 0.3 : 1));
    const parts = new Map();
    for (let i = 0; i < count; i++) {
      const [x, y, z, yaw] = b.transforms.slice(i * 5, i * 5 + 4);
      let key = "";
      if (/^(cliff-(a|b|c|spring|footing)|bank-buttress)$/.test(b.id)) key = `side ${(Math.round(yaw / (Math.PI / 2)) + 4) % 4} ${z < -4.5 ? "upper" : "lower"}`;
      else if (b.zone === "horizon") key = "sector " + Math.floor((Math.atan2(x, z) / Math.PI + 1) * 3.999);
      if (!parts.has(key)) parts.set(key, []);
      parts.get(key).push(i);
    }
    for (const [key, rows] of parts) groups.push({ b, key, rows });
  }
  for (const { b, key, rows } of groups) {
    const info = manifest.meshes[b.mesh];
    const count = rows.length;
    const material = b.id === "fallen-shard" ? materials.shard : info.material === "stone" ? materials.cradle : materials[info.material];
    const single = b.count === 1;
    const mesh = single ? new T.Mesh(geometry[b.mesh], material) : own(new T.InstancedMesh(geometry[b.mesh], material, count));
    for (let i = 0; i < count; i++) {
      const [x, y, z, yaw, scale] = b.transforms.slice(rows[i] * 5, rows[i] * 5 + 5);
      m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), s3.setScalar(scale));
      if (single) mesh.applyMatrix4(m4);
      else mesh.setMatrixAt(i, m4);
      if (b.tints) mesh.setColorAt(i, color.setHex(b.tints[rows[i]]));
    }
    mesh.name = b.id;
    if (key.startsWith("side")) {
      const turn = (+key[5] * Math.PI) / 2, nx = Math.round(Math.sin(turn)), nz = Math.round(Math.cos(turn));
      if (!faces.has(key)) faces.set(key, { nx, nz, edge: nx ? 9 : key.endsWith("upper") ? (nz > 0 ? -5 : 10) : nz > 0 ? 6 : 2, meshes: [] });
      faces.get(key).meshes.push(mesh);
    }
    mesh.castShadow = !!b.castShadow && (!low || /^(fallen|bridge|cradle)-/.test(b.id));
    mesh.receiveShadow = b.zone !== "horizon" && !(low && b.density);
    if (mesh.isInstancedMesh) mesh.computeBoundingSphere();
    (b.id === "fallen-shard" ? pillar : root).add(mesh);
  }

  // --- Seeds ---------------------------------------------------------------------
  const { groundSeeds, cradleSeeds, shardSeeds } = manifest.sockets;
  const seedMaterial = own(new T.MeshBasicMaterial({ vertexColors: true, fog: true }));
  // The backs of the cradle carvings stay dull: from behind they hang close to the eye and must not outshine the players.
  const slots = []; // position, long axis, normal, seed index (-1 for the shard)
  for (const [i, s] of groundSeeds.entries())
    slots.push({ i, p: new T.Vector3(...s.position), z: new T.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), y: new T.Vector3(0, 1, 0), size: 1 });
  for (const [i, s] of cradleSeeds.entries())
    for (const f of [1, -1])
      slots.push({ i, p: new T.Vector3(...s.position).add(new T.Vector3(0, 0, f * s.offset)), z: new T.Vector3(Math.cos(s.angle), Math.sin(s.angle), 0), y: new T.Vector3(0, 0, f), size: 1.12, back: f < 0 });
  const first = slots.length;
  for (const s of shardSeeds)
    for (const f of [1, -1]) {
      const n = new T.Vector3(...s.normal).multiplyScalar(f);
      slots.push({ i: -1, p: new T.Vector3(...s.position).addScaledVector(n, s.offset), z: new T.Vector3(...s.radial), y: n, size: 1.12 });
    }
  for (const s of slots) s.x = new T.Vector3().crossVectors(s.y, s.z).normalize();
  const flat = groundSeeds.length;
  const marks = own(new T.InstancedMesh(geometry["seed-mark"], seedMaterial, flat));
  const stoneMarks = own(new T.InstancedMesh(geometry["seed-mark"], patch(new T.MeshBasicMaterial({ vertexColors: true }), { shade: false, fade: true }), first - flat));
  const shardMarks = own(new T.InstancedMesh(geometry["seed-mark"], own(seedMaterial.clone()), slots.length - first));
  const beds = own(new T.InstancedMesh(geometry["seed-bed"], materials.kit, groundSeeds.length));
  beds.receiveShadow = true;
  beds.frustumCulled = false;
  const glowGeometry = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const glowMaterial = own(new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uFade: uniforms.uFade },
    vertexShader: `uniform float uFade; varying vec2 vP; varying float vA; void main(){ vP = position.xz * 2.; vA = instanceColor.r * (1. - instanceColor.g * uFade);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vP; varying float vA;
      void main(){ float a = vA * pow(max(0., 1. - length(vP)), 1.6); if (a < .02) discard; gl_FragColor = vec4(1., .95, .66, a * .8); }`,
  }));
  const glow = own(new T.InstancedMesh(glowGeometry, glowMaterial, slots.length));
  for (let i = 0; i < slots.length; i++) glow.setColorAt(i, color.setRGB(0, 0, 0));
  glow.renderOrder = -1; // under the aim ring and the spell
  for (const m of [marks, stoneMarks, shardMarks, glow]) m.frustumCulled = false;
  root.add(marks, stoneMarks, beds, glow);
  pillar.add(shardMarks);
  const drift = own(new T.InstancedMesh(geometry["drift-seed"], seedMaterial, low ? 12 : 30));
  drift.frustumCulled = false;
  root.add(drift);
  const sleeping = new T.Color(0x6f6880), waking = new T.Color(0xfffdf0), airborne = new T.Color(0xfff6da);
  for (let i = 0; i < drift.count; i++) drift.setColorAt(i, airborne);

  // --- Water, sky and light ---------------------------------------------------------
  const horizon = new T.Color(0xd3ebe8);
  const waterUniforms = { uTime: uniforms.uTime, uHorizon: { value: horizon } };
  const water = new T.Mesh(own(new T.CircleGeometry(118, 48).rotateX(-Math.PI / 2)), own(new T.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uHorizon; varying vec3 vW; ${NOISE}
float box(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float land(vec2 p){ return min(min(box(p, vec2(0, 2), vec2(9.25, 4.25)), box(p, vec2(0, -7.5), vec2(9.25, 2.75))), box(p, vec2(0, -11.4), vec2(5.9, 1.4))); }
void main(){
  vec2 p = floor(vW.xz * 10.) / 10.;
  float dist = distance(cameraPosition, vW), far = smoothstep(16., 46., dist);
  float gorge = step(abs(p.x), 9.6) * step(abs(p.y + 3.5), 1.6);
  vec2 flow = mix(vec2(uTime * .12, uTime * .07), vec2(-uTime * .95, 0.), gorge);
  vec2 k = mix(vec2(1.), vec2(.42, 1.7), gorge);
  float n = wfNoise((p * .8 + flow) * k) * .6 + wfNoise((p * 1.9 - flow * .6) * k + 7.) * .4;
  vec3 deep = vec3(.045, .27, .36), mid = vec3(.075, .40, .46), pale = vec3(.28, .66, .66), foam = vec3(.86, .97, .92);
  float d = land(p + (wfNoise(p * 1.3 + uTime * .2) - .5) * .35);
  vec3 c = mix(mid, deep, smoothstep(.4, 7., d));
  c = mix(c, mix(pale, mid, .35), (1. - smoothstep(.3, 1.5, d)) * .75);
  float line = 1. - smoothstep(.02, .035, abs(n - .52));
  c = mix(c, pale, line * (1. - far) * (.55 + .3 * gorge));
  c = mix(c, foam, step(n, .27) * (1. - far) * .5 * gorge);
  float lap = .16 + .07 * sin(uTime * .9 + p.x * .7 + p.y * .9);
  c = mix(c, foam, step(d, lap) * .85);
  c = mix(c, foam, step(abs(d - lap - .26), .035) * step(.42, wfNoise(p * 2.1 + 3.)) * .55);
  float sh = 1. - smoothstep(-.1, .1, land(p + vec2(1.9, 1.5)));       // the island shades its lee side
  c *= mix(1., .66, max(sh, gorge * .35));
  float spark = step(.965, wfHash(floor(vW.xz * 5.) + floor(uTime * 1.6))) * step(.66, n) * (1. - far);
  c = mix(c, vec3(1.), spark * .8 * (1. - sh));
  vec3 toEye = normalize(cameraPosition - vW);
  float fres = pow(1. - max(toEye.y, 0.), 4.);
  c = mix(c, vec3(.50, .76, .82), fres * .55);
  c = mix(c, uHorizon, 1. - exp(-pow(dist * .0165, 2.)));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  })));
  water.position.y = -2.62;
  water.name = "water";
  const spring = manifest.batches.find((b) => b.id === "cascade").transforms;
  const cascade = new T.Mesh(geometry.cascade, own(new T.ShaderMaterial({
    uniforms: waterUniforms, side: T.DoubleSide,
    vertexShader: `attribute vec4 color; varying vec2 vP; void main(){ vP = color.xy * vec2(1., 4.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uTime; varying vec2 vP; ${NOISE}
void main(){ vec2 p = floor(vP * vec2(20., 14.)) / vec2(20., 14.);
  float n = wfNoise(vec2(p.x * 9., p.y * 1.7 - uTime * 2.6)) * .65 + wfNoise(vec2(p.x * 17., p.y * 3.4 - uTime * 3.4)) * .35;
  float edge = abs(p.x - .5) * 2.;
  if (edge + n * .5 > 1.16) discard;
  vec3 c = mix(vec3(.12, .47, .53), vec3(.45, .78, .77), step(.42, n));
  c = mix(c, vec3(.93, 1., .97), step(.6, n + smoothstep(2.3, 3.4, p.y) * .4 + edge * .1));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  })));
  cascade.position.set(spring[0], spring[1], spring[2]);
  cascade.name = "cascade";
  root.add(water, cascade);

  sky.colorSpace = T.SRGBColorSpace;
  sky.magFilter = T.NearestFilter;
  sky.minFilter = T.LinearFilter;
  sky.generateMipmaps = false;
  sky.wrapS = T.RepeatWrapping;
  const domeGeometry = own(new T.SphereGeometry(130, 48, 24));
  const uv = domeGeometry.attributes.uv, at = domeGeometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, clamp((Math.asin(clamp(at.getY(i) / 130, -1, 1)) * 180) / Math.PI / 62, 0.004, 0.996));
  const dome = new T.Mesh(domeGeometry, own(new T.MeshBasicMaterial({ map: sky, side: T.BackSide, fog: false, depthWrite: false })));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.name = "sky";
  root.add(dome);

  const sun = new T.DirectionalLight(0xffe9bd, 2.75);
  sun.position.set(7.5, 11, 4.6);
  sun.target.position.set(0, 0, -2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(low ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -11, near: 0.1, far: 40 });
  sun.shadow.normalBias = 0.03;
  const ambient = new T.HemisphereLight(0xe6f1ff, 0x9a86a8, 1.45);
  for (const l of [sun, ambient]) l.layers.enable(1); // the game draws actors on layer 1
  root.add(sun, sun.target, ambient);

  // --- State -------------------------------------------------------------------------
  let scene = null, before = null, mood = null;
  const fog = new T.FogExp2(horizon, 0.0165);
  const X = new T.Vector3(), Z = new T.Vector3();

  function sample(frame) {
    mood = windfallMood(frame, caster, reducedMotion);
    const t = reducedMotion ? 0 : mood.time;
    uniforms.uTime.value = t;
    uniforms.uPull.value = mood.pull;
    uniforms.uSwirl.value = mood.swirl;
    dome.rotation.y = t * 0.0025;
    slots.forEach((s, k) => {
      const seed = s.i < 0 ? { wake: Math.max(mood.shard, 0.08), twist: 0 } : mood.seeds[s.i];
      const c = Math.cos(seed.twist), n = Math.sin(seed.twist);
      X.copy(s.x).multiplyScalar(c).addScaledVector(s.z, -n);
      Z.copy(s.z).multiplyScalar(c).addScaledVector(s.x, n);
      // On the ground the whole carving turns, so a lost aim shows as a crooked ring even in grey.
      if (k < flat) beds.setMatrixAt(k, m4.makeBasis(X, s.y, Z).setPosition(s.p.x, s.p.y - 0.004, s.p.z));
      const open = mix(0.38, 1.12, seed.wake), long = mix(0.8, 1.04, seed.wake);
      m4.makeBasis(v.copy(X).multiplyScalar(open * s.size), s.y, Z.clone().multiplyScalar(long * s.size)).setPosition(s.p);
      const target = k < flat ? marks : k < first ? stoneMarks : shardMarks, j = k < flat ? k : k < first ? k - flat : k - first;
      target.setMatrixAt(j, m4);
      target.setColorAt(j, color.copy(sleeping).lerp(waking, ease(0.05, 0.9, seed.wake) * (s.back ? 0.5 : 1)));
      const r = 1.7 * s.size;
      glow.setMatrixAt(k, m4.makeBasis(X.multiplyScalar(r * 0.8), s.y, Z.multiplyScalar(r)).setPosition(v.copy(s.p).addScaledVector(s.y, 0.006)));
      glow.setColorAt(k, color.setRGB(s.back ? 0 : ease(0.2, 1, seed.wake), k >= flat && k < first ? 1 : 0, 0));
    });
    for (let i = 0; i < drift.count; i++) {
      // Seeds cross the meadow on the wind. The tree draws them in as it casts and lets them whirl when it loses its aim.
      const a = (i * 0.61803) % 1, b = (i * 0.41421) % 1, c = (i * 0.73205) % 1;
      const u = (a + t * (0.016 + 0.012 * b)) % 1;
      v.set(-11 + 22 * u, 0, -10 + 16 * b + Math.sin(t * 0.5 + i) * 0.7);
      v.y = (v.z < -5 ? 1.5 : v.z < -2 ? (-v.z - 2) / 2 : 0) + 0.7 + 2.4 * c + Math.sin(t * 0.8 + i * 2) * 0.25;
      const hold = clamp(mood.pull) * 0.72 + mood.swirl * 0.6;
      const ang = i * 2.4 + t * 0.5 + mood.swirl * 2.2, rad = 2.3 + c * 1.3 + mood.swirl * 0.8;
      v.lerp(X.set(uniforms.uTree.value.x + Math.cos(ang) * rad, 3.9 + b * 2.4, uniforms.uTree.value.y + Math.sin(ang) * rad), hold);
      const fade = ease(0, 0.07, u) * (1 - ease(0.93, 1, u));
      m4.compose(v, q.setFromEuler(e.set(Math.sin(t + i) * 0.5 - 0.5, i + t * 0.35, Math.cos(t * 0.8 + i) * 0.4)), s3.setScalar(Math.max(0.001, fade)));
      drift.setMatrixAt(i, m4);
    }
    beds.instanceMatrix.needsUpdate = true;
    for (const m of [marks, stoneMarks, shardMarks, glow, drift]) {
      m.instanceMatrix.needsUpdate = true;
      if (m !== drift) m.instanceColor.needsUpdate = true;
    }
    return mood;
  }

  /** Keeps the sky centred and dithers the cradle away when it stands between the camera and the action. */
  const { centre, radius, band, arcs } = manifest.cradle;
  function view(camera, points = []) {
    const eye = camera.position;
    dome.position.set(eye.x, 0, eye.z);
    for (const f of faces.values()) {
      const seen = eye.x * f.nx + eye.z * f.nz > f.edge - 0.05;
      for (const m of f.meshes) m.visible = seen;
    }
    let fade = 0;
    if (eye.z < centre[2] - 0.4) {
      const tree = manifest.sockets.tree.position;
      for (const p of [...points, { x: tree[0], y: tree[1], z: tree[2] }]) {
        const k = (centre[2] - eye.z) / (p.z - eye.z);
        for (const up of [0, 0.9, 1.7]) {
          const dx = mix(eye.x, p.x, k) - centre[0], dy = mix(eye.y, p.y + up, k) - centre[1];
          const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
          const solid = arcs.some(([a, b]) => (deg >= a - 6 && deg <= b + 6) || deg - 360 >= a - 6);
          if (solid) fade = Math.max(fade, 1 - ease(band / 2 + 0.05, band / 2 + 0.4, Math.abs(Math.hypot(dx, dy) - radius)));
        }
      }
      fade *= ease(0.4, 2, centre[2] - eye.z);
    }
    uniforms.uFade.value = ease(0.05, 0.6, fade) * 0.93;
  }

  return {
    root,
    pillar,
    manifest,
    sockets: manifest.sockets,
    sample,
    view,
    get mood() { return mood; },
    mount(target) {
      if (scene) throw new Error("Windfall is already mounted");
      scene = target;
      before = { background: scene.background, fog: scene.fog };
      scene.background = horizon;
      scene.fog = fog;
      scene.add(root);
      sample({ tick: 0 });
    },
    unmount() {
      if (!scene) return;
      scene.remove(root);
      Object.assign(scene, before);
      scene = null;
    },
    dispose() {
      this.unmount();
      sun.shadow.dispose();
      for (const x of owned) x.dispose();
      owned.clear();
      root.clear();
    },
  };
}
