/**
 * Draws the far side of each portal: the small floor of the room kit with the
 * way back, a sky, and what lies below.
 *
 * A PROPOSAL, all of it. The dungeons do not exist yet. The path goes on over
 * the edge in stones that are only half there: more comes soon.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { PortalState } from "../../../assets/environments/first-room/first-room";
import { BOSSES, FAR, type Boss } from "./far";
import type { JourneyPlay } from "./journeyPlay";
import { layout } from "./roomFloor";
import { mood, type Mood } from "./routeView";

type Arrival = Awaited<
  ReturnType<
    typeof import("../../../assets/environments/first-room/first-room.js").createArrival<typeof T>
  >
>;
interface Look {
  /** The far edge of the picture, then three tones of the land below. */
  sky: number;
  land: [number, number, number];
  stone: number;
  light: Mood;
}
const LOOKS: Record<Boss, Look> = {
  tree: {
    sky: 0xbfe3b0,
    land: [0x2f6b3c, 0x4b8f45, 0x86b84f],
    stone: 0x9fce62,
    light: mood(0xbfe3b0, 0.004, 0xfff2c8, 1.9, 0xe6ffd8, 0x5a6a3a, 1.5),
  },
  dragon: {
    sky: 0xe8a878,
    land: [0x6d2a1d, 0x96402a, 0xffa53a],
    stone: 0xffb45c,
    light: mood(0xe8a878, 0.004, 0xffd0a0, 1.9, 0xffd8b8, 0x7a3420, 1.5),
  },
  ice: {
    sky: 0x9cc8f0,
    land: [0x3f74b4, 0x6fa5dc, 0xe4f6ff],
    stone: 0xe4f6ff,
    light: mood(0x9cc8f0, 0.004, 0xe8f6ff, 1.9, 0xdaf0ff, 0x4a68a8, 1.5),
  },
};
/** Metres from the floor down to the land. */
const DEEP = 9;
const BAYER = `float bayer(vec2 p){ ivec2 q = ivec2(mod(p, 4.)); int i = q.x + q.y * 4;
 int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[i]) + .5) / 16.; }`;

/** Round tree tops, cracks of lava or floes of ice: one pattern of cells in three tones. */
function land(kind: Boss, look: Look) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: {
        uSky: { value: new T.Color(look.sky) },
        uLand: { value: look.land.map((c) => new T.Color(c)) },
      },
      vertexShader: `varying vec3 vAt; varying vec2 vP;
void main(){ vP = position.xz; vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }`,
      fragmentShader: `uniform vec3 uSky, uLand[3]; varying vec3 vAt; varying vec2 vP; ${BAYER}
vec2 hash(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
void main(){
  vec2 p = floor(vP * 7.) / 7. / ${kind === "tree" ? "2.6" : "4.2"}, i = floor(p); float a = 9., b = 9.; vec2 id = i, to = vec2(0.);
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 c = i + vec2(x, y), d = c + hash(c) * .8 + .1 - p; float l = dot(d, d);
    if (l < a) { b = a; a = l; id = c; to = d; } else b = min(b, l); }
  float edge = sqrt(b) - sqrt(a), tone = hash(id + 7.).x;
  vec3 c = ${
    kind === "tree"
      ? "mix(uLand[0], uLand[1], step(edge * .7 + tone * .3 + to.y * .5, .38) < .5 ? 1. : 0.); if (to.y > .12 && to.x < .1 && edge > .3) c = uLand[2]"
      : kind === "dragon"
        ? "edge < .07 ? uLand[2] : mix(uLand[0], uLand[1], floor(tone * 3.) / 2.)"
        : "edge < .10 ? uLand[0] : mix(uLand[1], uLand[2], floor(tone * 3.) / 2.)"
  };
  float haze = 1. - exp(-pow(distance(vAt, cameraPosition) * .021, 1.6));
  haze = floor(min(.999, .18 + haze) * 10. + bayer(gl_FragCoord.xy)) / 10.;
  gl_FragColor = vec4(mix(c, uSky, min(1., haze)), 1.);
  #include <colorspace_fragment>
}`,
    }),
  );
  mesh.position.y = -DEEP;
  return mesh;
}
/** The path into the dungeon that is not there yet. Each stone is thinner than the one before. */
function soon(look: Look, still: boolean) {
  const group = new T.Group(),
    box = new T.BoxGeometry(1.3, 0.16, 0.7);
  const stones = [0, 1, 2].map((i) => {
    const stone = new T.Mesh(
      box,
      new T.ShaderMaterial({
        uniforms: { uTone: { value: new T.Color(look.stone) }, uThere: { value: 0.62 - 0.19 * i } },
        vertexShader: `varying float vUp; void main(){ vUp = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform vec3 uTone; uniform float uThere; varying float vUp; ${BAYER}
void main(){ if (uThere < bayer(gl_FragCoord.xy)) discard; gl_FragColor = vec4(uTone * (.6 + .4 * vUp), 1.);
  #include <colorspace_fragment>
}`,
      }),
    );
    stone.position.set(0, -0.1, layout.arrival.exit.z + 1.1 + i * 1.05);
    group.add(stone);
    return stone;
  });
  return {
    group,
    sample(tick: number) {
      if (!still) stones.forEach((s, i) => (s.position.y = -0.1 + 0.05 * Math.sin(tick / 40 - i)));
    },
    dispose() {
      box.dispose();
      for (const s of stones) s.material.dispose();
    },
  };
}

export function farView(renderer: T.WebGLRenderer, { reducedMotion }: { reducedMotion: boolean }) {
  type Side = {
    scene: T.Scene;
    kit: Arrival;
    path: ReturnType<typeof soon>;
    ground: ReturnType<typeof land>;
  };
  let sides: Record<Boss, Side> | null = null,
    shown: PortalState = "awake",
    leader: 0 | 1 = 0;
  function reset() {
    shown = "awake";
    leader = 0;
    for (const b of sides ? BOSSES : []) sides![b].kit.portal("awake", { leader });
  }
  return {
    async load(camera: T.Camera) {
      const { createArrival } = await import(
        "../../../assets/environments/first-room/first-room.js"
      );
      const made = await Promise.all(
        BOSSES.map(async (b) => {
          const kit = await createArrival(T, GLTFLoader, b, { reducedMotion }),
            scene = new T.Scene(),
            path = soon(LOOKS[b], reducedMotion),
            ground = land(b, LOOKS[b]);
          scene.background = new T.Color(LOOKS[b].sky);
          scene.position.set(FAR[b].x, 0, FAR[b].z);
          scene.add(kit.root, path.group, ground);
          await renderer.compileAsync(scene, camera);
          return [b, { scene, kit, path, ground }] as const;
        }),
      );
      sides = Object.fromEntries(made) as Record<Boss, Side>;
    },
    reset,
    /** The light of this place, for the heroes. */
    mood: (b: Boss) => LOOKS[b].light,
    follow(tick: number, trip: JourneyPlay) {
      if (!sides) return;
      const now = trip.portals();
      if (now.back === shown && now.leader === leader) return;
      const at = now.back === shown ? undefined : tick;
      shown = now.back;
      leader = now.leader;
      // Only one of them is ever in the picture.
      for (const b of BOSSES) sides[b].kit.portal(shown, { tick: at, leader });
    },
    read: (b: Boss) => sides && sides[b].kit.read(),
    draw(b: Boss, camera: T.PerspectiveCamera, heroes: T.Vector3[], tick: number) {
      const { scene, kit, path } = sides![b];
      kit.sample(tick);
      kit.view(camera, heroes);
      path.sample(tick);
      renderer.autoClear = true;
      renderer.render(scene, camera);
    },
    dispose() {
      for (const b of sides ? BOSSES : []) {
        const { kit, path, ground } = sides![b];
        kit.dispose();
        path.dispose();
        ground.geometry.dispose();
        ground.material.dispose();
      }
    },
  };
}
