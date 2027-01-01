/**
 * Draws the first room at the foot of the blue stairs: the room kit, the six
 * cubes, the thrown balls and the golden pickaxe in the hands of the heroes.
 *
 * The room keeps its own scene, so its lamps change nothing in the entrance.
 * It is drawn with the lens of the entrance, over the same depth buffer.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import pickaxe from "../../../assets/models/golden-pickaxe/pickaxe.json";
import { surface } from "../voxel/surface";
import type { Hand } from "../../../assets/models/golden-pickaxe/golden-pickaxe";
import type { Change, RoomPlay } from "./roomPlay";
import { layout } from "./roomFloor";
import type { Route } from "./route";
import type { bindMotion } from "./motion";
import { BOSSES } from "./far";
import type { JourneyPlay, Portals } from "./journeyPlay";

type Room = Awaited<
  ReturnType<
    typeof import("../../../assets/environments/first-room/first-room.js").createFirstRoom<typeof T>
  >
>;
type Picks = Awaited<
  ReturnType<
    typeof import("../../../assets/models/golden-pickaxe/golden-pickaxe.js").createPickaxes
  >
>;
interface Actor {
  readonly model?: T.Object3D;
  readonly motion?: ReturnType<typeof bindMotion>;
}
const PILLARS = layout.pillars.length;
const ORE = ["ore-0", "ore-1", "ore-2", "ore-3"] as const;
const { heroes } = pickaxe.strike;
const TURN = [heroes["player-1"].turn, heroes["player-2"].turn];
/** The blow lands beside a hero who looks ahead. This turn brings it in front. */
export function swingTurn(hero: number, age: number) {
  if (age < 0) return 0;
  const k = Math.min(1, (age + 1) / 8, (36 - age) / 10);
  return TURN[hero] * k * k * (3 - 2 * k);
}

function swapper(material: T.ShaderMaterial) {
  return (from: string, to: string) => {
    if (!material.fragmentShader.includes(from))
      throw new Error("The cube shader changed: the cubes of the room need a new skin");
    material.fragmentShader = material.fragmentShader.replace(from, to);
  };
}
/** Width of the light rim round a hole. Millimetres. */
const RIM = 22;
/**
 * A PROPOSAL. One hit cuts a hole of 15 cm. That is four to eight pixels, and
 * between the gold grains it was easy to miss. Broken stone is light at its
 * edge, so the skin beside a hole is light too. The cut itself does not change.
 */
function lightRim(material: T.ShaderMaterial, color: string) {
  swapper(material)(
    "if(opened)base*=",
    `if(!opened){
 ivec3 along=abs(n.x)>.5?ivec3(0,1,0):ivec3(1,0,0),across=abs(n.z)>.5?ivec3(0,1,0):ivec3(0,0,1);
 bool lip=false;
 for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){
 if(i==0&&j==0)continue;
 float r=i*j==0?${RIM}.:${(RIM * 0.7).toFixed(1)};
 lip=lip||!solid(clamp(p+ivec3(float(i)*r)*along+ivec3(float(j)*r)*across,ivec3(0),ivec3(511)));
 }
 if(lip)base=${color}*(.85+.15*grain);
 }
 if(opened)base*=`,
  );
}
/** A PROPOSAL of the room kit: ore looks like dark rock with gold grains. */
function dressOre(material: T.ShaderMaterial) {
  const swap = swapper(material);
  swap(
    "vec3 base=opened",
    `float lump=fract(sin(dot(floor(q/42.),vec3(41.3,17.9,29.7)))*917.3),bit=fract(sin(dot(floor(q/21.),vec3(9.1,33.7,21.3)))*571.9);
 bool rich=lump>.74||bit>.95;rim=rune=false;vec3 base=opened`,
  );
  swap(
    "mix(vec3(.035,.10,.16),vec3(.1,.24,.30),grain)",
    "rich?mix(vec3(.82,.42,.04),vec3(1.,.78,.26),bit):mix(vec3(.20,.17,.19),vec3(.33,.29,.30),grain)",
  );
  swap("vec3(.55,.95,.86)", "vec3(1.,.74,.22)");
}

export function roomView(
  renderer: T.WebGLRenderer,
  heroScene: T.Scene,
  play: RoomPlay,
  route: Route,
  actors: readonly Actor[],
  options: { detail: "full" | "low"; reducedMotion: boolean },
) {
  const scene = new T.Scene();
  const { room: at } = route.place;
  let room: Room | null = null,
    picks: Picks | null = null,
    /** What the portals and the door show now. Null: as after a reset of the kit. */
    portals: Portals | null = null;
  const hands: (Hand | null)[] = actors.map(() => null);
  const cubes = play.cores.map((core) => surface(core));
  cubes.forEach(({ mesh }, i) => {
    mesh.name = play.props[i].propId;
    const ore = i >= PILLARS,
      skin = mesh.material as T.ShaderMaterial;
    if (ore) dressOre(skin);
    lightRim(skin, ore ? "vec3(1.,.97,.8)" : "vec3(.62,1.,.92)");
  });
  const balls = play.shots.map(() => {
    const ball = new T.Mesh(
      new T.IcosahedronGeometry(0.09),
      new T.MeshBasicMaterial({ color: 0xffed84 }),
    );
    ball.visible = false;
    return ball;
  });
  const end = new T.Vector3();
  /** World to the space of the entrance, where the lens is. */
  const place = (v: T.Vector3) => {
    const l = route.toLocal(v);
    return v.set(l.x, v.y - route.place.position.y, l.z);
  };

  async function load(lens: T.PerspectiveCamera) {
    const [{ createFirstRoom }, { createPickaxes }] = await Promise.all([
      import("../../../assets/environments/first-room/first-room.js"),
      import("../../../assets/models/golden-pickaxe/golden-pickaxe.js"),
    ]);
    const [made, tools] = await Promise.all([
      createFirstRoom(T, GLTFLoader, { ...options, stairs: false }),
      createPickaxes(T, GLTFLoader, { reducedMotion: options.reducedMotion }),
    ]);
    made.root.position.set(at.x, at.y, at.z);
    cubes.forEach(({ mesh }, i) => {
      const matrix =
        i < PILLARS ? made.coreMatrix(i) : made.seamMatrix(i - PILLARS);
      mesh.position.setFromMatrixPosition(matrix);
      made.root.add(mesh);
    });
    scene.add(made.root, ...balls);
    made.sample(0);
    await renderer.compileAsync(scene, lens);
    // Sparks and gold chips are drawn with the heroes, over the stone.
    (tools.root as T.Object3D).traverse((n) => n.layers.set(1));
    heroScene.add(tools.root as T.Object3D);
    // Low rubble hides the feet of a hero who stands behind it.
    const front = route.fromRoom({ x: 0, z: 0 });
    made.cover.position.set(front.x, play.floor, front.z);
    made.cover.rotation.y = route.place.yaw;
    heroScene.add(made.cover);
    picks = tools;
    room = made;
    reset();
  }

  function reset() {
    cubes.forEach(({ mesh, upload }) => {
      mesh.visible = true;
      upload(new Set());
    });
    balls.forEach((b) => (b.visible = false));
    picks?.clear();
    if (!room) return;
    // Pillars up, portals asleep, and the secret door is plain wall.
    room.reset();
    portals = null;
  }
  /** Follows the journey. Only a change starts a movement. */
  function follow(tick: number, trip: JourneyPlay) {
    if (!room) return;
    const now = trip.portals(),
      old = portals;
    for (const b of BOSSES) {
      const to = now.room[b],
        was = old?.room[b] ?? "asleep";
      if (to !== was || now.leader !== (old?.leader ?? 0))
        room.portal(b, to, {
          // A new leader changes only the sign.
          tick: to === was ? undefined : was === "asleep" && to === "awake" ? trip.wakeTick(b) : tick,
          leader: now.leader,
        });
      if (now.marks[b] !== (old?.marks[b] ?? false)) room.mark(b, now.marks[b], { tick });
    }
    // PROVISIONAL. The frame of the door shines. Nobody can go through yet.
    if (now.doorOpen !== (old?.doorOpen ?? false)) room.reveal(now.doorOpen ? 1 : 0);
    portals = now;
  }

  /** One simulation tick. The changes are what the rules did on it. */
  function step(tick: number, changes: readonly Change[]) {
    actors.forEach((a, i) => {
      if (hands[i] || !picks || !a.model || !a.motion) return;
      const hand = picks.equip(a.model, i ? "player-2" : "player-1");
      hands[i] = hand as Hand;
      a.motion.addMining(hand.clips as Record<string, T.AnimationClip>);
    });
    play.state.swings.forEach((s, i) => {
      if (s.phase === "idle") hands[i]?.swing(null);
    });
    for (const c of changes) {
      if (c.type === "swing") hands[c.slot - 1]?.swing(tick);
      else if (c.type === "broken") {
        cubes[c.cube].mesh.visible = false;
        if (c.cube < PILLARS) room?.pillar(c.cube, "collapsed", { tick });
        else {
          room?.burst(ORE[c.cube - PILLARS], { tick, seed: tick });
          room?.glint(play.state.breakables.props.slice(PILLARS).some((p) => !p.broken));
        }
      } else {
        cubes[c.cube].upload(c.rows);
        const ore = c.cube >= PILLARS;
        if (ore && c.swing)
          picks?.strike({
            tick,
            point: play.worldOf(c.cube, c.cell),
            floor: play.floor,
            seed: tick,
          });
        else if (!ore) {
          if (c.ratio > 0) room?.pillar(c.cube, "damaged");
          room?.burst(c.cube, { tick, pointMm: c.cell, seed: tick });
        }
      }
    }
    play.shots.forEach(({ flight: f }, i) => {
      balls[i].visible = !!f;
      if (f)
        place(balls[i].position.copy(f.start).lerp(end.copy(f.end), f.elapsed / f.ticks));
    });
  }

  return {
    load,
    reset,
    step,
    follow,
    get loaded() {
      return room !== null;
    },
    get activeChips() {
      return (room?.activeChips ?? 0) + (picks?.active ?? 0);
    },
    /** What the picture shows now, to prove that a reset gives it back. */
    read: () =>
      room && { ...room.read(), cubes: cubes.map(({ mesh }) => mesh.visible) },
    /** The pickaxe in each hand is drawn now. */
    held: () => hands.map((h) => !!h && (h.pickaxe as T.Object3D).visible),
    /** The room itself. near: 0 at the top of the stairs, 1 on the floor of the room. */
    draw(lens: T.PerspectiveCamera, heroes: T.Vector3[], tick: number, near: number) {
      if (!room) return;
      // A light at 0 leaves the scene and every shader is built again.
      room.ambience({ lights: 0.5 + near / 2, cave: near });
      room.sample(tick);
      room.view(lens, heroes);
      renderer.render(scene, lens);
    },
    /** The pickaxes, sparks and chips. They belong to the picture of the heroes. */
    tools(camera: T.Camera, tick: number) {
      picks?.view(camera);
      picks?.sample(tick);
    },
    dispose() {
      room?.dispose();
      picks?.dispose();
    },
  };
}
