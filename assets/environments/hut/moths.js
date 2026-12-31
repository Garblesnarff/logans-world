// The moths: many, in many colours, in one draw call. They have no job.
// Where each moth is depends only on the tick and on where the heroes stand, so nothing is stored and the same calls give the same picture.
export const COLORS = ["ff4f9a", "26d7d0", "a4ea3c", "ffe04a", "ff8a2e", "9a5cff", "4aa8ff", "fff6e6", "ff4a3d", "7af0b0", "ffb0dc", "3f6dff"];
const rand = (i, k) => { let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** Four pairs of wings in pixels: red = the share of the second colour, green = dark line, alpha = wing. 16 x 16 each. */
function wings(T) {
  const data = new Uint8Array(64 * 16 * 4);
  for (let k = 0; k < 4; k++) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const u = (x + 0.5) / 16, v = (y + 0.5) / 16, fore = [((u - 0.46) / 0.52) ** 2 + ((v - 0.34 + u * 0.16) / 0.27) ** 2, ((u - 0.5) / 0.5) ** 2 + ((v - 0.3 + u * 0.1) / 0.3) ** 2][k % 2], hind = ((u - 0.32) / 0.36) ** 2 + ((v - 0.7) / (k > 1 ? 0.3 : 0.25)) ** 2, d = Math.min(fore, hind), at = (y * 64 + k * 16 + x) * 4;
    const eye = Math.hypot(u - 0.62, v - 0.26) * 16, low = Math.hypot(u - 0.36, v - 0.72) * 16, band = [Math.abs(fore - 0.55) < 0.13, u > 0.55 && v < 0.5, (x + y) % 5 < 2, u < 0.34][k];
    data[at] = eye < 2.2 || low < 1.8 || band ? 255 : 0; data[at + 1] = eye < 1.1 ? 255 : d > 0.8 ? 120 : 0; data[at + 3] = d < 1 ? 255 : 0;
  }
  const t = new T.DataTexture(data, 64, 16); t.needsUpdate = true; return t;
}

/** seats: [x, y, z, nx, ny, nz]. count: how many. room: the inner line of the hut, [half width, height] from the floor up. */
export function createMoths(T, { count, seats, lining, lamps = [], quiet = null, reducedMotion = false }) {
  const geo = new T.InstancedBufferGeometry(), pos = [], uv = [], add = (p, t) => { pos.push(...p); uv.push(...t); };
  for (const s of [-1, 1]) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) add([s * u, 0, v - 0.48], [u, v]);
  for (const [a, b] of [[[-1, 0], [1, 0]], [[0, -1], [0, 1]]]) for (const [e, z] of [[a, -0.34], [b, -0.34], [b, 0.36], [a, -0.34], [b, 0.36], [a, 0.36]]) add([e[0] * 0.075, e[1] * 0.075, z], [-1, 0]); // the body: two crossed strips
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const seat = [], up = [], home = [], seed = [], one = [], two = [], c = new T.Color(), half = (y) => { for (let i = 1; i < lining.length; i++) if (y <= lining[i][1]) { const [a, b] = [lining[i - 1], lining[i]]; return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]); } return 0; };
  for (let i = 0; i < count; i++) {
    const r = (k) => rand(i, k), outside = lamps.length && i % 24 === 7, s = seats[Math.floor(r(0) * 0.999 * seats.length + i) % seats.length], y = 1.0 + 3.0 * r(1) ** 1.3, roam = Math.min(0.9, half(y + 0.5) * 0.4), wide = Math.max(0, half(y + 0.4) - roam * 0.8 - 0.15), lamp = outside && lamps[Math.floor(r(2) * lamps.length)];
    seat.push(s[0], s[1], s[2], r(3) * 6.283); up.push(s[3], s[4], s[5]);
    home.push(...(outside ? [lamp[0], lamp[1] + 0.2, lamp[2] + 0.45, 0.42] : [Math.sin((r(4) - 0.5) * Math.PI) * wide * 1.06, y, -1.0 - 5.6 * r(5), roam]));
    seed.push(r(6) * 100, outside || i >= seats.length ? -1 : r(7), 9 + 9 * r(8), i < 2 ? 0.25 : 0.13 + 0.075 * r(9)); // phase, share of the seat clock (-1: never sits), seconds of one round, size of one wing
    const a = i < 2 ? [1, 3][i] : Math.floor(r(10) * COLORS.length), b = i < 2 ? 0 : (a + 1 + Math.floor(r(11) * (COLORS.length - 1))) % COLORS.length; c.set("#" + COLORS[a]); one.push(c.r, c.g, c.b, Math.floor(r(12) * 4)); c.set("#" + COLORS[b]); two.push(c.r, c.g, c.b, i < 2 ? i : -1); // the first two may sit on a hero
  }
  for (const [n, a, w] of [["aSeat", seat, 4], ["aUp", up, 3], ["aHome", home, 4], ["aSeed", seed, 4], ["aOne", one, 4], ["aTwo", two, 4]]) geo.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(a), w));
  geo.instanceCount = count;
  const map = wings(T), uniforms = { uMap: { value: map }, uT: { value: 0 }, uCalm: { value: reducedMotion ? 1 : 0 }, uHero: { value: [new T.Vector4(0, -99, 0, 0), new T.Vector4(0, -99, 0, 0), quiet ? new T.Vector4(quiet.x, 1.2, quiet.z, 0) : new T.Vector4(0, -99, 0, 0)] } }; // the third is the basket: they leave the imp alone too
  const mat = new T.ShaderMaterial({
    uniforms, side: T.DoubleSide,
    vertexShader: `
attribute vec4 aSeat, aHome, aSeed, aOne, aTwo; attribute vec3 aUp; uniform float uT, uCalm; uniform vec4 uHero[3]; varying vec2 vUv; varying vec4 vOne; varying vec3 vTwo; varying float vLit;
vec3 fly(float t) { float s = aSeed.x, k = mix(1., .22, uCalm);
  vec3 a = vec3(sin(t * .83 * k + s) + .35 * sin(t * 2.3 * k + s * 3.), .55 * sin(t * 1.17 * k + s * 2.) + .22 * sin(t * 3.7 * k + s), cos(t * .71 * k + s * 1.7) + .35 * cos(t * 1.9 * k + s * 2.6));
  return aHome.xyz + a * aHome.w * .74 + (1. - uCalm) * vec3(sin(t * 7.1 + s), 1.3 * sin(t * 9.7 + s * 5.), cos(t * 6.3 + s)) * .045; }
void main() {
  float t = uT, sit = 0.;
  if (aSeed.y >= 0.) { float c = fract(t / aSeed.z + aSeed.x), l = mix(.52, .9, uCalm); sit = smoothstep(0., .06, c) * (1. - smoothstep(l - .06, l, c)); } // a seat, a flight, the seat again
  vec3 at = fly(t), go = fly(t + .06) - at, n = normalize(aUp);
  float ride = 0.;
  for (int i = 0; i < 3; i++) { vec3 h = uHero[i].xyz; if (h.y < -50.) continue;
    vec2 d = aSeat.xz - h.xz; sit *= smoothstep(1.1, 1.9, length(d) + max(0., aSeat.y - h.y - 2.4)); // a hero comes near: up and away
    vec2 e = at.xz - h.xz; float near = 1. - smoothstep(.3, 1.5, length(e)); at.xz += normalize(e + vec2(.001, .002)) * near * 1.1 * (1. - smoothstep(h.y + 1.1, h.y + 1.8, at.y));
    vec3 eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz, to = h - vec3(0., .35, 0.) - eye; float al = dot(at - eye, to) / dot(to, to); vec3 out_ = at - eye - to * al; float r = length(out_); if (al > 0. && al < 1.) at += out_ / max(r, .01) * max(0., 1.35 * al - r) * (1. - sit); // no moth flies before the face of a hero
    if (abs(aTwo.w - float(i)) < .5) { float c = fract(t / 17. + float(i) * .47 + .62); ride = smoothstep(0., .05, c) * (1. - smoothstep(.36, .42, c)) * uHero[i].w; at = mix(at, h + vec3(0., 0., 0.), ride); } }
  at = mix(at, aSeat.xyz + n * .02, sit * (1. - ride));
  float rest = max(sit, ride), turn = mix(aSeat.w, 3.4, ride);
  vec3 up = normalize(mix(vec3(0., 1., 0.) + go * 2., mix(n, vec3(0., 1., 0.), ride), rest)), dir = normalize(mix(go + vec3(.0001, 0., .0002), vec3(sin(turn), mix(.0, 1., step(up.y, .5)) * .9, cos(turn)), step(.5, rest)));
  vec3 side = normalize(cross(up, dir)); dir = cross(side, up);
  float beat = sin(t * mix(38., 7., uCalm) + aSeed.x * 9.), flap = mix(.25 + .95 * beat, .28 + .24 * sin(t * mix(2.1, .5, uCalm) + aSeed.x * 7.), rest);
  float w = abs(position.x); vec3 p = uv.x < 0. ? position : vec3(sign(position.x) * w * cos(flap), w * sin(flap), position.z);
  float size = aSeed.w * smoothstep(.9, 2.2, length((modelMatrix * vec4(at, 1.)).xyz - cameraPosition)); // none fills the screen
  vUv = vec2((uv.x + aOne.w) / 4., uv.y); if (uv.x < 0.) vUv.x = -1.; vOne = aOne; vTwo = aTwo.rgb; vLit = .84 + .16 * cos(flap);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(at + (side * p.x + up * p.y - dir * p.z) * size, 1.);
}`,
    fragmentShader: `
uniform sampler2D uMap; varying vec2 vUv; varying vec4 vOne; varying vec3 vTwo; varying float vLit;
void main() { if (vUv.x < 0.) { gl_FragColor = vec4(.10, .06, .12, 1.); } else { vec4 m = texture2D(uMap, vUv); if (m.a < .5) discard; gl_FragColor = vec4(mix(mix(vOne.rgb, vTwo, m.r), vec3(.05, .02, .08), m.g) * vLit * 1.06, 1.); }
#include <colorspace_fragment>
}`,
  });
  const mesh = new T.Mesh(geo, mat); mesh.name = "Moths"; mesh.frustumCulled = false;
  return {
    mesh, count,
    /** heroes: [{ x, y, z }] with y the top of the head, or null. */
    sample(tick, heroes) { uniforms.uT.value = tick / 60; for (const i of [0, 1]) { const h = heroes[i]; uniforms.uHero.value[i].set(h?.x ?? 0, h?.y ?? -99, h?.z ?? 0, h && h.ride !== false ? 1 : 0); } },
    set count(n) { geo.instanceCount = Math.min(count, n); }, get shown() { return geo.instanceCount; },
    dispose() { geo.dispose(); mat.dispose(); map.dispose(); mesh.removeFromParent(); },
  };
}
