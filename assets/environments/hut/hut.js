// Logan's hut: the place to come home to, with the moths. For Three.js.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const hut = await createHut(T, GLTFLoader, { moths: 400, reducedMotion, detail });
//   scene.add(hut.root);                                  // the doorstep is at 0, 0, 0 and the door looks along +Z
//   hut.door("open", { tick }); hut.show("inside", { tick }); // the roof comes off, as on a doll's house
//   const well = hut.heal(0, { tick });                   // hero 0 stands on the rug. Returns the tick of "healed"
//   hut.view(camera, heroes); hut.sample(tick);           // once per drawn frame. heroes: [{ x, y, z }]
//
// It reads no clock and holds no rule: the game says who is inside and who is well. The same calls and the same tick give the same picture.
import layout from "./layout.js";
import { createMoths } from "./moths.js";
export { layout };
const TAU = Math.PI * 2, CUES = layout.cues, HEAD = 1.74;
const step = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, f) => a + (b - a) * f;
const rand = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const LINING = [[3.95, 0], [3.42, 1.2], [2.3, 2.75], [1.05, 4.75], [0, 6.5]];
const HEART = [" ## ## ", "#######", "#######", " ##### ", "  ###  ", "   #   "].flatMap((row, y) => [...row].flatMap((c, x) => (c === "#" ? [[x - 3, 3 - y]] : [])));

/** Is this place free for a hero with this radius? Inside, in the door, or in the yard. For previews and tests: the game may use its own rules. */
export function free({ x, z }, r = layout.door.stop) {
  const { inside, yard, door, outline, blocks } = layout, hit = (b) => { const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), dx = x - b.x, dz = z - b.z; if (b.r) return Math.hypot(dx, dz) < b.r + r; const u = Math.abs(dx * c - dz * s) - b.w / 2, v = Math.abs(dx * s + dz * c) - b.d / 2; return Math.hypot(Math.max(u, 0), Math.max(v, 0)) < r && (u < r && v < r); };
  if (blocks.some(hit)) return false;
  const [[x0, z1], , [x1, z0]] = inside.polygon; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true;
  if (Math.abs(x - door.x) <= door.width / 2 - r && z > -1 && z < 1.6) return true;
  const out = x < outline[0][0] - r || x > outline[1][0] + r || z > outline[0][1] + r || z < outline[2][1] - r;
  return out && (Math.hypot(x - yard.x, z - yard.z) <= yard.radius - yard.stop || (Math.abs(x) < layout.yard.gate.width / 2 - r && z > 5 && z < 9));
}

export async function createHut(T, GLTFLoader, { moths: many = 400, reducedMotion = false, detail = "high", outside = true } = {}) {
  // A literal address: a bundler only emits a file when it can read its name here.
  const { scene } = await new GLTFLoader().loadAsync(new URL("./hut.glb", import.meta.url).href), root = new T.Group(), parts = {}, own = [];
  root.name = "hut"; scene.traverse((n) => { if (n.isMesh) parts[n.name] = n; });
  const map = parts.shell.material.map; map.colorSpace = T.SRGBColorSpace; map.magFilter = T.NearestFilter; map.anisotropy = 4; own.push(map);
  const u = { uOff: { value: 0 }, uTime: { value: 0 }, uMove: { value: reducedMotion ? 0 : 1 }, uFire: { value: 1 }, uHome: { value: new T.Matrix4() }, uHero: { value: [new T.Vector3(0, -99, 0), new T.Vector3(0, -99, 0)] }, uRing: { value: [new T.Vector4(), new T.Vector4()] } };
  const common = `varying vec3 vIn, vAt; varying float vNote; uniform float uOff, uTime, uMove, uFire; uniform mat4 uHome; uniform vec3 uHero[2]; uniform vec4 uRing[2];
float hBayer(vec2 f) { vec2 a = mod(floor(f), 4.), b = floor(a / 2.), c = mod(a, 2.); return (4. * mod(2. * c.x + 3. * c.y, 4.) + mod(2. * b.x + 3. * b.y, 4.)) / 16. + .03; }
void hCut() { if (vNote < .1) return; // the roof and the front go away from the top down. The back wall (note .75) goes away only for a camera behind the hut
  float low = 99., y = floor(vIn.y * 12.) / 12., off = uOff, back = smoothstep(-7.4, -9.4, (uHome * vec4(cameraPosition, 1.)).z); if (vNote > .6 || vNote < .4 && vIn.z < ${layout.roof.back.toFixed(2)}) { low = ${layout.roof.cut.toFixed(2)}; off *= back; } else low = vNote > .4 ? ${layout.roof.front.toFixed(2)} : ${layout.roof.cut.toFixed(2)};
  if (y > low + .04 && y > mix(${layout.roof.top.toFixed(1)}, low, off) + (hBayer(gl_FragCoord.xy) - .5) * 5. * off * (1. - off)) discard;
  if (vNote < .6 && length(vAt - cameraPosition) < 2.6 + 1.6 * hBayer(gl_FragCoord.xy)) discard; // the camera is inside the roof
  for (int i = 0; i < 2; i++) { vec3 d = uHero[i] - cameraPosition; if (uHero[i].y < -50.) continue; float t = dot(vAt - cameraPosition, d) / dot(d, d); // a window in front of a hero who is behind the hut or in the door
    if (t > 0. && t < .97 && vIn.y > .1 && (1. - smoothstep(1.05, 1.4, length(vAt - cameraPosition - d * t) / t)) * 1.02 > hBayer(gl_FragCoord.xy)) discard; } }`;
  const vertex = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vIn, vAt; varying float vNote; uniform mat4 uHome;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvNote = color.a; vAt = (modelMatrix * vec4(transformed, 1.)).xyz; vIn = (uHome * vec4(vAt, 1.)).xyz;"); };
  const stone = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map, side: T.DoubleSide }), glow = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }); own.push(stone, glow);
  stone.onBeforeCompile = (s) => { vertex(s); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + common).replace("#include <color_fragment>", "#include <color_fragment>\nhCut();").replace("#include <opaque_fragment>", `
{ vec3 l = floor(vIn * 10.) / 10.; float dith = hBayer(gl_FragCoord.xy), flick = 1. + uMove * (.05 * sin(uTime * 7.) + .04 * sin(uTime * 11.3)); vec3 lum = diffuseColor.rgb;
  float within = step(abs(l.x), 3.98 - .44 * max(0., l.y)) * step(l.z, .06) * step(-7.72, l.z) * (1. - step(.1, vNote) * step(vNote, .6));
  float fire = exp(-length((l - vec3(0., .5, -6.6)) * vec3(.62, .8, .75)) * .42) * flick * uFire; // warm light of the fire, in steps
  outgoingLight += lum * vec3(.20, .11, .07) * step(.1, vNote);
  outgoingLight += within * lum * vec3(1., .56, .24) * (.34 + 1.5 * floor(8. * fire + dith) / 8.);
  float lamp = within > .5 ? 0. : max(0., 1. - length((l - vec3(0., 1.2, 1.1)) * vec3(.27, .22, .26)));  // and of the lamps and windows, on the yard and the front
  outgoingLight += lum * vec3(1., .58, .22) * 1.35 * floor(7. * lamp * lamp + dith) / 7. * step(-.6, l.z);
  for (int i = 0; i < 2; i++) { vec4 g = uRing[i]; if (g.z <= 0. || vIn.y > .3) continue; vec2 q = floor((vIn.xz - g.xy) * 20.) / 20.; float r = length(q), a = atan(q.x, q.y) / 6.2832 + .5; // a ring of light closes round a hero who gets well
    if (r > .5 && r < .64 && a < g.z) outgoingLight = mix(outgoingLight, vec3(1., .82, .36), g.w); if (r <= .5) outgoingLight += vec3(.5, .3, .08) * g.w * g.z; } }
#include <opaque_fragment>`); };
  glow.onBeforeCompile = (s) => { vertex(s); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + common).replace("#include <color_fragment>", "#include <color_fragment>\nhCut();"); };
  stone.customProgramCacheKey = () => "hut-stone"; glow.customProgramCacheKey = () => "hut-glow";
  const deep = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); own.push(deep); // the shadow of the roof goes with the roof
  deep.onBeforeCompile = (s) => { s.uniforms.uOff = u.uOff; s.uniforms.uHome = u.uHome; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 color; varying float vNote; varying vec3 vIn; uniform mat4 uHome;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvNote = color.a; vIn = (uHome * modelMatrix * vec4(transformed, 1.)).xyz;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vNote; varying vec3 vIn; uniform float uOff;").replace("#include <map_fragment>", `#include <map_fragment>\nif (vNote > .1 && uOff > .5 && vIn.y > (vNote > .4 ? ${layout.roof.front.toFixed(2)} : ${layout.roof.cut.toFixed(2)}) && vNote < .6 && (vNote > .4 || vIn.z > ${layout.roof.back.toFixed(2)})) discard;`); };
  const mesh = (name) => { const m = new T.Mesh(parts[name].geometry, name.endsWith("light") ? glow : stone); own.push(m.geometry); m.name = name; m.castShadow = m.receiveShadow = !name.endsWith("light"); m.customDepthMaterial = deep; root.add(m); return m; };
  for (const n of Object.values(parts)) for (const m of [n.material].flat()) if (m !== stone && m !== glow) own.push(m);
  const shell = mesh("shell"), shellLight = mesh("shell-light"), inside = mesh("inside"), insideLight = mesh("inside-light"), leaves = [mesh("door-l"), mesh("door-r")], yard = [mesh("yard"), mesh("yard-light")];
  yard[0].castShadow = detail === "high"; if (!outside) for (const y of yard) y.visible = false;
  leaves.forEach((l, i) => l.position.set((i ? 1 : -1) * (layout.door.width / 2), 0, 0.02));
  const lights = [[0, 1.3, -5.7, 0xffa24a, 15, 8.5], [0, 2.3, 1.7, 0xffb45a, 13, 9]].map(([x, y, z, c, power, far]) => { const l = new T.PointLight(c, power, far, 1.5); l.position.set(x, y, z); l.layers.enable(1); root.add(l); return l; }); // the game draws the heroes on layer 1
  const moths = createMoths(T, { count: detail === "low" ? Math.min(many, 200) : many, seats: layout.perches, lining: LINING, lamps: outside ? [...layout.lamps, ...layout.posts.map(([x, z]) => [x * 1.2, 1.6, z])] : [], quiet: layout.basket, reducedMotion }); root.add(moths.mesh);
  // Fire, smoke, sparks and hearts: small cubes in one draw call.
  const MOST = 300, box = new T.BoxGeometry(1, 1, 1), plain = new T.MeshBasicMaterial(), bits = new T.InstancedMesh(box, plain, MOST), o = new T.Object3D(), tint = new T.Color(); own.push(box, plain); bits.name = "Bits"; bits.frustumCulled = false; bits.setColorAt(0, tint); root.add(bits);
  const put = (x, y, z, size, color, turn = 0) => { if (size < 0.01 || bits.count >= MOST) return; o.position.set(x, y, z); o.rotation.set(turn * 0.5, turn, 0); o.scale.setScalar(size); o.updateMatrix(); bits.setMatrixAt(bits.count, o.matrix); bits.setColorAt(bits.count++, tint.setHex(color)); };

  const start = () => ({ show: { to: 0, from: 0, tick: -1e6 }, door: { to: 0, from: 0, tick: -1e6 }, heals: [null, null] });
  let state = start(), people = [null, null];
  const num = (n) => { if (!Number.isFinite(n)) throw new TypeError("tick must be a number"); return n; };
  const off = (t) => { const c = state.show.to ? CUES.inside : CUES.outside, [a, b] = state.show.to ? [c.lift, c.off] : [c.drop, c.on]; return mix(state.show.from, state.show.to, step(a, b, t - state.show.tick)); }, wide = (t) => mix(state.door.from, state.door.to, step(CUES.door.open, CUES.door.wide, t - state.door.tick));
  const kit = {
    root, layout, lights, moths,
    /** "inside": the roof and the front go away. "outside": they come back. Returns the tick on which it is done. Without a tick: at once. */
    show(what, { tick = -1e6 } = {}) { if (!["inside", "outside"].includes(what)) throw new Error("no view " + what); num(tick); const to = +(what === "inside"); if (to !== state.show.to || tick < 0) state.show = { from: tick < 0 ? to : off(tick), to, tick }; return tick + (to ? CUES.inside.off : CUES.outside.on); },
    door(what, { tick = -1e6 } = {}) { if (!["open", "closed"].includes(what)) throw new Error("no door " + what); num(tick); const to = +(what === "open"); if (to !== state.door.to || tick < 0) state.door = { from: tick < 0 ? to : wide(tick), to, tick }; return tick + CUES.door.wide; },
    /** Light and warmth for a hero who stands on the rug. Returns the tick of "healed". It changes no health. */
    heal(hero, { tick, at = layout.heal[hero] }) { if (hero !== 0 && hero !== 1) throw new RangeError("hero is 0 or 1"); num(tick); num(at?.x); num(at?.z); state.heals[hero] = { tick, x: at.x, z: at.z }; return tick + CUES.heal.healed; },
    /** heroes: where they stand now, y is the floor under them. Leave one out with null. ride: false keeps the moths off that hero. */
    view(camera, heroes = []) { people = [0, 1].map((i) => (heroes[i] ? { x: num(heroes[i].x), y: heroes[i].y ?? 0, z: num(heroes[i].z), ride: heroes[i].ride } : null)); },
    sample(tick) {
      const t = tick / 60, away = off(tick), open = wide(tick);
      root.updateMatrixWorld(true); u.uHome.value.copy(root.matrixWorld).invert(); u.uOff.value = away; u.uTime.value = t;
      people.forEach((p, i) => { if (p) u.uHero.value[i].set(p.x, p.y + 0.95, p.z); else u.uHero.value[i].set(0, -99, 0); });
      const here = people.map((p) => { if (!p) return null; o.position.set(p.x, p.y, p.z).applyMatrix4(u.uHome.value); return { x: o.position.x, y: o.position.y + HEAD, z: o.position.z, ride: p.ride }; });
      inside.visible = insideLight.visible = away > 0 || open > 0 || here.some((p) => p && (p.z < 0.6 || Math.abs(p.x) > 5));
      leaves.forEach((l, i) => { l.rotation.y = (i ? 1 : -1) * -2.75 * -open; });
      moths.sample(tick, here);
      bits.count = 0; const move = reducedMotion ? 0.25 : 1, [fx, fy, fz] = layout.fire;
      if (inside.visible) for (let i = 0; i < 26; i++) { const f = (i / 26 + t * 0.9 * move + rand(i, 1)) % 1, a = rand(i, 2) * TAU, r = 0.36 * rand(i, 3) * (1 - f * 0.75); put(fx + Math.sin(a) * r * 1.2, fy + 0.02 + 0.66 * f, fz + Math.cos(a) * r * 0.55, 0.19 * (1 - f * 0.75), [0xfff2a8, 0xffd04a, 0xff9a2a, 0xf2541c][Math.min(3, Math.floor(f * 4))], a + t * move); }
      if (away < 1 || detail === "high") for (let i = 0; i < 9; i++) { const f = (i / 9 + t * 0.16 * move) % 1; put(layout.chimney[0] + 0.5 * f * Math.sin(i * 2 + t * 0.6 * move) + 0.7 * f * f, layout.chimney[1] + 0.3 + 2.5 * f, layout.chimney[2] + 0.1, 0.46 * step(0, 0.25, f) * (1 - step(0.55, 1, f)), [0x8f94c4, 0xa9aeda, 0x7c80ae][i % 3], i); }
      state.heals.forEach((h, i) => {
        const g = u.uRing.value[i]; g.set(0, 0, 0, 0); if (!h) return; const k = tick - h.tick, { sparks, healed, end } = CUES.heal; if (k < 0 || k > end) return;
        g.set(h.x, h.z, step(sparks, healed, k), 1 - step(healed + 20, end, k));
        for (let j = 0; j < 22; j++) { const b = sparks + j * 3.2, f = (k - b) / 34; if (f <= 0 || f >= 1) continue; const a = j * 2.4 + (reducedMotion ? 0 : f * 3), near = step(0, 0.6, f), r = 0.55 * (1 - 0.4 * f); put(mix(fx, h.x + Math.sin(a) * r, near), mix(0.7, 0.25 + 1.7 * f, near), mix(fz + 0.6, h.z + Math.cos(a) * r, near), 0.13 * (1 - step(0.75, 1, f)), [0xffe28a, 0xffb63e, 0xfff6cf][j % 3], a); }
        const w = k - healed; if (w >= 0) { const s = 0.115 * (reducedMotion ? 1 : 1 + 0.35 * Math.sin(Math.min(1, w / 16) * Math.PI)) * (1 - step(end - healed - 14, end - healed, w)), y = 2.3 + (reducedMotion ? 0.15 : 0.5 * step(0, 50, w)); for (const [x, yy] of HEART) put(h.x + x * s, y + yy * s, h.z, s * 1.02, yy > 1 && x < -1 ? 0xffd0c0 : 0xff4a58); }
      });
      bits.visible = bits.count > 0; bits.instanceMatrix.needsUpdate = bits.instanceColor.needsUpdate = true;
      const flick = reducedMotion ? 1 : 1 + 0.06 * Math.sin(t * 7) + 0.04 * Math.sin(t * 11.3); lights[0].intensity = 15 * flick * Math.max(away, open * 0.5, +inside.visible * 0.6); shell.visible = shellLight.visible = true;
    },
    read() { return { view: state.show.to ? "inside" : "outside", door: state.door.to ? "open" : "closed", heals: state.heals.map((h) => h && { ...h }), moths: moths.shown }; },
    clear() { state = start(); people = [null, null]; },
    dispose() { root.removeFromParent(); moths.dispose(); bits.dispose(); for (const l of lights) l.dispose(); for (const x of new Set(own)) x.dispose(); },
  };
  return kit;
}
