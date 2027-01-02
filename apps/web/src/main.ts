import { stones } from "./stones";
import { calm, landscape } from "./landscape";
import {
  createTraining,
  stepTraining,
  projectileConfig,
  casterConfig,
  type Training,
} from "@logans-world/simulation";
import { treeView } from "./treeView";
import { leftTree, treeRound, wakesTree, type TreeRound } from "./treeRound";
import { hudView } from "./hud";
import { hudOf, nothingLearned, treeOf, type Facts, type Lesson } from "./hudState";
import { sounds } from "./sounds";
import { tree } from "./arena";
import { trainer } from "./trainer";
import * as T from "three";
import { createSession, stepMovement, TICKS_PER_SECOND } from "./index";
import { solveCamera } from "./camera";
import { sameIntent, relative } from "./arena";
import { createGate } from "../../../assets/environments/blue-entrance/gate.js";
import { createRoute, isHome } from "./route";
import { homePlay, SPELL } from "./homePlay";
import { homeView, loadHut } from "./homeView";
import { routeView } from "./routeView";
import { PILLARS, roomPlay, turnTo } from "./roomPlay";
import { roomView, swingTurn } from "./roomView";
import { journeyPlay, session } from "./journeyPlay";
import { farAt, type Boss } from "./far";
import { farView } from "./farView";
import { alsoSee, cutAway, wideNeed } from "./framing";
import { slimePlay } from "./slimePlay";
import { slimeView } from "./slimeView";
import { nubbyPlay, SLIME, TREE } from "./nubbyPlay";
import { nubbyView } from "./nubbyView";
import { roomSounds } from "./roomSounds";
import { THROW_RANGE } from "./throws";
import mining from "../../../packages/content/data/mining.json";
import { Controls } from "./input";
import { meadow } from "./meadow";

const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(50, 1, 0.05, 160);
const route = createRoute();
const [{ env, detail, reducedMotion }, hut] = await Promise.all([
  landscape(renderer),
  loadHut(calm()).catch((error) => {
    console.error("The hut did not load. The party starts in the meadow.", error);
    return null;
  }),
]);
const { actors, pillar, boss } = meadow(scene, env);
for (const a of actors) a.g.traverse((node) => node.layers.set(1));
scene.traverse((node) => {
  if (node instanceof T.Light) node.layers.enable(1);
});
const scenery = stones(scene, reducedMotion);
const gate = createGate({ reduced: reducedMotion });
// The practice field has no sky or water to turn into night, so it has no route.
const passage = env
    ? routeView(renderer, scene, env.root as T.Group, route, {
        detail: detail === "full" ? "full" : "low",
        reducedMotion,
      })
    : null;
const room = roomPlay(route);
const chamber = passage
  ? roomView(renderer, scene, room, route, actors, {
      detail: detail === "full" ? "full" : "low",
      reducedMotion,
    })
  : null;
/** The far sides of the portals. The portals sleep until they are loaded. */
const beyond = passage ? farView(renderer, { reducedMotion }) : null;
/** The hut. The party starts there, so the first picture waits for it, and for nothing else that is new. */
const homestead = homePlay(route.home);
const dwelling =
  passage && hut
    ? homeView(scene, route, hut, {
        detail: detail === "full" ? "full" : "low",
        reducedMotion,
      })
    : null;
/** The secret slime and its silver. It is in the meadow, but not in the drills. */
const secret = slimePlay(route.height);
const hideout = slimeView(scene, secret, route.height, {
  reducedMotion,
  meadow: (env?.root as T.Group | undefined) ?? null,
});
let secretBefore = secret.state;
/** Nubby. He sleeps in his basket until the party leaves the hut, and then he comes along. */
const imp = nubbyPlay(route, {
  settle(from, to) {
    const p = { ...to };
    scenery.constrainBase(p);
    return route.zone(p) === "room" ? room.keepOut(from, p) : p;
  },
  version: () => floorVersion(),
  push: (from, to) => (hideout.ready ? secret.keepOut(from, to) : to),
});
const friend = nubbyView(scene, imp, route, reducedMotion);
const quiet = roomSounds(route);
const query = new URLSearchParams(location.search);
const debug = query.has("debug");
/** ?debug shows words for a developer. ?debug=frame gives the record alone. */
document.querySelector<HTMLElement>("#words")!.hidden =
  !debug || query.get("debug") === "frame";
const hud = hudView(document.querySelector("#hud")!, reducedMotion, debug);
let learned = nothingLearned();
/** For tests of the room alone: ?debug&pickaxe gives the party the pickaxe. With pickaxe=2 hero 2 holds it. */
const lent = debug && query.has("pickaxe");
const holder = () =>
  lent
    ? query.get("pickaxe") === "2" ? 2 : 1
    : game?.duel.pickaxe ? (game.duel.fight.reward?.takenBy ?? null) : null;
const hasPickaxe = () => lent || (game?.duel.pickaxe ?? false);
/** For tests of the meadow: ?debug&start=meadow begins, and begins again, where the game began before the hut. */
const inMeadow = debug && query.get("start") === "meadow";
/** For tests of the portals: ?debug&start=room begins at the foot of the stairs, when all is loaded. Enter then goes home as always. */
let inRoom = debug && query.get("start") === "room";
/** The debug starts away from the hut have no Nubby. With &nubby=1 he begins there beside the heroes. */
const nubbyToo = debug && query.has("nubby");
/** For tests of the secret door: ?debug&beaten=tree,mars,ice reports these bosses, one after the other, when the party is in the room. */
const trip = journeyPlay(
  route,
  debug ? (query.get("beaten") ?? "").split(",").filter(Boolean) : [],
);
/** Heroes that a player has moved in this session. */
let played: [boolean, boolean] = [false, false];
/** For tests of the knockout: with ?debug&spell=hard the spell of the tree also takes the last pip. */
const spellLeaves = debug && query.get("spell") === "hard" ? 0 : SPELL.leaves;
let routeReady = false,
  roomReady = false,
  farReady = false;
/** The far sides load on the road to the stairs, so nobody pays for them before. */
let farAsked = false;
async function loadFar() {
  if (farAsked) return;
  farAsked = true;
  try {
    await beyond!.load(camera);
    farReady = true;
  } catch (error) {
    console.error("The far sides did not load. The portals stay asleep.", error);
  }
}
async function loadRoute() {
  window.addEventListener("pagehide", (e) => {
    if (e.persisted) return;
    passage?.dispose();
    chamber?.dispose();
    beyond?.dispose();
    dwelling?.dispose();
    friend.dispose();
  });
  void dwelling
    ?.loadNubby(renderer, camera)
    .then(() => friend.load(renderer, camera))
    .catch((error) => console.error("Nubby did not load. He does not come along.", error));
  if (!passage || !chamber) return;
  void hideout
    .load()
    .catch((error) => console.error("The secret slime did not load. It stays away.", error));
  try {
    await passage.load();
    routeReady = true;
  } catch (error) {
    console.error("The blue entrance did not load. The meadow stays closed.", error);
    return;
  }
  try {
    await chamber.load(passage.lens);
    const { clearEntrance } = await import(
      "../../../assets/environments/first-room/first-room.js"
    );
    passage.openRoom(clearEntrance);
    route.setRoom(true);
    roomReady = true;
  } catch (error) {
    console.error("The first room did not load. The stairs end at the rail.", error);
    return;
  }
  if (!inRoom) return;
  await loadFar();
  reset();
  inRoom = false;
}
const drawTrainer = trainer(scene);
const tags = document.querySelectorAll<HTMLElement>(".runner");
const treePicture = treeView(scene, boss, reducedMotion);
const audio = sounds();
let game: TreeRound | null = null;
// B starts the fight at two marks and keeps the old meadow edge. In free play
// the same fight starts where the heroes stand, when one throws at the tree.
let drill = false;
let treeIsBeaten = false;
const treeButton = document.querySelector<HTMLButtonElement>("#tree-drill")!;
function toggleTree() {
  round = null;
  drill = !drill;
  reset();
}
treeButton.onclick = () => {
  toggleTree();
  modal.close();
};
let round: Training | null = null;
let inspect = false;
const controls = new Controls();
const modal = document.querySelector("dialog")!;
const notice = document.querySelector("#notice")!;
const modes = ["free", "low", "high"] as const;
function begin() {
  const world = createSession();
  if (inRoom && farReady)
    world.players.forEach((p, i) => Object.assign(p, route.fromRoom({ x: i ? 0.8 : -0.8, z: -1.5 })));
  else if (dwelling && !inMeadow)
    world.players.forEach((p, i) => Object.assign(p, route.home.start[i]));
  return world;
}
let state = begin(),
  prev = state,
  acc = 0;
/** A PROPOSAL. Nubby gets scared of the ring of the tree this long before the spell flies. Ticks. */
const ALARM = 30;
/** What stands on the floor changes when a pillar falls, when the tree leaves and when the room comes. */
const floorVersion = () => room.state.covers.length * 4 + (game?.duel.gone ? 2 : 0) + (roomReady ? 1 : 0);
function resetNubby() {
  const away = (inRoom && farReady) || inMeadow;
  imp.reset(away ? { beside: nubbyToo ? state.players : undefined, stay: !nubbyToo } : {});
  friend.reset();
  quiet.reset();
}
resetNubby();
homestead.reset(state.players);
const held = [0, 0];
/** The way each hero looks: the angle about +Y, 0 looks along +Z. */
const looks = [0, 0];
const previousIntent = [
  { x: 0, z: 0 },
  { x: 0, z: 0 },
];
modal.addEventListener("close", () => canvas.focus({ preventScroll: true }));
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const params = new URLSearchParams(location.search);
  // ?debug&buffer=90 renders fewer pixels for tests (issue #142);
  // the picture, framing and simulation are unchanged.
  const buffer = params.has("debug")
    ? Math.min(360, Math.max(90, Number(params.get("buffer")) || 360))
    : 360;
  const h = params.has("hd") ? 540 : buffer;
  renderer.setSize(Math.round(h * camera.aspect), h, false);
}
resize();
window.addEventListener("resize", resize);
function reset() {
  scenery.reset(!drill && !round);
  gate.reset();
  room.reset();
  chamber?.reset();
  secret.reset();
  secretBefore = secret.state;
  hideout.reset();
  trip.reset();
  beyond?.reset();
  played = [false, false];
  looks.fill(0);
  route.setTree(true);
  hud.reset();
  learned = nothingLearned();
  treePicture.reset();
  audio.clear();
  round = round ? createTraining() : null;
  state = round?.world ?? begin();
  game = drill ? wake(state.tick) : null;
  if (drill) {
    state.players.forEach((p, i) => {
      p.x = i ? 2 : -2;
      p.z = tree.z + 1.6;
    });
  }
  homestead.reset(state.players);
  dwelling?.reset();
  resetNubby();
  treeButton.textContent = drill ? "Leave tree drill · B" : "Tree drill · B";
  prev = state;
  controls.reset();
  controls.clear();
  actors.forEach((a) => {
    a.body.rotation.set(0, 0, 0);
    a.motion?.reset();
  });
}
/** A new fight. Its pictures and sounds load with the first one. */
function wake(tick: number) {
  audio.load();
  return treeRound(tick);
}
function toggleDrill() {
  drill = false;
  round = round ? null : createTraining();
  reset();
  canvas.focus();
}
document.querySelector("#start")!.addEventListener("click", () => {
  toggleDrill();
  modal.close();
});
const soundButton = document.querySelector<HTMLButtonElement>("#sound")!;
function showSound() {
  soundButton.textContent = audio.muted ? "Sound is off · M" : "Sound is on · M";
  soundButton.setAttribute("aria-pressed", String(!audio.muted));
}
function toggleSound() {
  audio.toggle();
  audio.unlock();
  showSound();
}
showSound();
soundButton.addEventListener("click", toggleSound);
// Browsers allow sound only after a key press or a tap.
for (const gesture of ["keydown", "pointerdown"])
  window.addEventListener(gesture, () => audio.unlock());
window.addEventListener("keydown", (e) => {
  if (modal.open || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "KeyB") toggleTree();
  if (e.code === "KeyT") toggleDrill();
  if (e.code === "KeyM") toggleSound();
  if (e.code === "F3") {
    e.preventDefault();
    inspect = !inspect;
  }
});
function help() {
  controls.clear();
  if (modal.open) {
    modal.close();
    canvas.focus();
  } else modal.showModal();
}
document.querySelector("#resume")!.addEventListener("click", help);
document.querySelector("#keys")!.addEventListener("click", () => {
  controls.pads = [null, null];
  notice.textContent = "";
  help();
});
controls.connect(canvas, reset, help);
window.addEventListener("blur", () => controls.clear());
window.addEventListener("gamepaddisconnected", (e) =>
  controls.previous.delete(e.gamepad.index),
);
function step(pads: readonly (Gamepad | null)[]) {
  const crossing = trip.crossing;
  const inputs = controls.sample(pads).map((input, i) => {
    const { x, z, dodgePressed, shootPressed, swingPressed } = input;
    if (x || z || dodgePressed || shootPressed || swingPressed || controls.pads[i] !== null)
      played[i] = true;
    // The portal leads the heroes. Their keys wait.
    if (crossing)
      input = { ...input, x: 0, z: 0, dodgePressed: false, shootPressed: false, swingPressed: false };
    if (controls.mode === 0 || !sameIntent(previousIntent[i], input)) {
      held[i] = controls.heading;
      previousIntent[i] = input;
    }
    return { ...input, ...relative(input.x, input.z, held[i]) };
  });
  if (round?.finished) return;
  prev = state;
  const open = routeReady && !drill && !round,
    // From the press of a swing to its strike a hero stands still. A dodge gets through.
    rooted = inputs.map(
      ({ x, z, swingPressed, dodgePressed }, i) =>
        open &&
        room.rooted(i, {
          press: swingPressed && hasPickaxe(),
          dodge: state.players[i].dodgeTicks > 0 || (dodgePressed && !!(x || z)),
        }),
    );
  state = stepMovement(
    state,
    inputs.map((input, i) => (rooted[i] ? { ...input, x: 0, z: 0 } : input)),
  );
  const wild = open && hideout.ready,
    homely = isHomely();
  if (!crossing) state.players.forEach((p, i) => {
    const old = prev.players[i];
    Object.assign(p, route.constrain(old, p, open, gate.passable, homely));
    scenery.constrainBase(p);
    if (route.zone(p) === "room") Object.assign(p, room.keepOut(old, p));
    else if (wild) {
      const pushed = secret.keepOut(old, p);
      if (pushed.x !== p.x || pushed.z !== p.z)
        Object.assign(p, route.constrain(old, pushed, open, gate.passable, homely));
    }
    // The press turns the hero to the stick one more time. Then the swing holds the way.
    if ((inputs[i].x || inputs[i].z) && !(rooted[i] && room.swingAge(i) >= 0))
      looks[i] = Math.atan2(inputs[i].x, inputs[i].z);
    if (round) {
      const o = round.sweep.origin;
      const dx = p.x - o.x,
        dz = p.z - o.z;
      if (Math.hypot(dx, dz) < 0.82) {
        const a = Math.atan2(dz, dx);
        p.x = o.x + 0.82 * Math.cos(a);
        p.z = o.z + 0.82 * Math.sin(a);
      }
    }
  });
  // The rules of the journey, with the places where this tick ends.
  const moved = open
    ? trip.step(state.tick, state.players, { played, pickaxe: holder(), ready: farReady })
    : null;
  moved?.at.forEach(({ x, z, look }, i) => {
    Object.assign(state.players[i], { x, z, dodgeTicks: 0 });
    if (look !== null) looks[i] = look;
  });
  // Both ends of this tick are in the new place, or the picture would show a flight.
  if (moved?.jump) prev = { ...prev, players: state.players.map((p) => ({ ...p })) };
  if (open) {
    chamber?.follow(state.tick, trip);
    beyond?.follow(state.tick, trip);
  }
  // The first step onto the road wakes the gate. It then stays open.
  if (open && state.players.some((p) => route.progress(p) > 0.5)) {
    gate.wake();
    if (roomReady) void loadFar();
  }
  gate.step(1 / TICKS_PER_SECOND, state.players);
  // Both hands hold the pickaxe, so a hero cannot throw in the middle of a swing.
  const free = inputs.map((x, i) => x.shootPressed && room.swingAge(i) < 0),
    // During the fight every throw is for the tree.
    fighting = !!game && !game.duel.over,
    // A throw goes to the nearer one: a stone or the slime.
    atSlime = free.map((down, i) => {
      const p = state.players[i];
      return down && wild && !fighting && secret.inReach(p, scenery.nearest(p));
    }),
    pressed = free.map((down, i) => down && !atSlime[i] && !secret.shots[i].age),
    dodging = state.players.map(
      (p, i) => !!(p.dodgeTicks || prev.players[i].dodgeTicks),
    );
  scenery.step(state, fighting ? [false, false] : pressed, dodging);
  // In free play, a throw near the tree wakes it when no stone is in reach.
  const wakes = (p: (typeof state.players)[number], i: number) =>
    pressed[i] && !dodging[i] && !scenery.shots[i].age && wakesTree(p);
  if (!game && !round && state.players.some(wakes))
    game = wake(state.tick - 1); // this tick is the first of the fight
  // Both walked away: the tree calms down and has all its hearts again.
  if (game && !drill && !game.duel.over && leftTree(state.players)) game = null;
  if (game) {
    // When one player wakes the tree, their partner may already have
    // committed the same tick's throw to a stone.
    const treePresses = pressed.map((down, i) => down && !scenery.shots[i].age);
    game.step(state.players, treePresses, dodging);
    route.setTree(!game.duel.gone);
  }
  let changes: ReturnType<typeof room.step> = [];
  if (open) {
    changes = room.step(
      state.tick,
      state.players,
      inputs.map((input, i) => ({
        look: looks[i],
        swing:
          input.swingPressed &&
          !scenery.shots[i].age &&
          !atSlime[i] &&
          !secret.shots[i].age &&
          !game?.frame.counter?.age[i],
        shoot: pressed[i],
        dodging: dodging[i],
        pickaxe: hasPickaxe(),
      })),
    );
    if (state.players.some((p) => ["stairs", "room"].includes(route.zone(p))))
      audio.load();
  }
  chamber?.step(state.tick, changes);
  // Nubby punches before the slime moves, at the place where everybody sees it.
  if (homely && friend.ready) {
    // Not `fighting`: on the tick on which the tree calms down, that is still true.
    const fight = game && !game.duel.over ? game.frame : null,
      // The ring follows a hero for two seconds before anything flies. He stays
      // calm until the last half second, or he would run about and never punch.
      casts = !!fight && fight.impactAge < 0 && fight.caster.age >= casterConfig.windupTicks - ALARM,
      changes = imp.step(state.tick, state.players, {
        open,
        passable: gate.passable,
        alone: session(played).alone,
        crossing: trip.crossing,
        swings: state.players.map((_, i) => ({ age: room.swingAge(i), at: room.aim(i) })),
        enemies: [
          ...(wild && secret.awake
            ? [{ id: SLIME, x: secret.state.x, z: secret.state.z, radius: secret.state.bodyRadius }]
            : []),
          ...(fight ? [{ id: TREE, x: tree.x, z: tree.z, radius: tree.r }] : []),
        ],
        // The ring on the ground, until the spell has come down.
        warnings: casts
          ? [
              {
                id: "spell-" + fight.caster.castId,
                x: fight.caster.aim.point.x,
                z: fight.caster.aim.point.z,
                radius: projectileConfig.impactRadiusMetres,
              },
            ]
          : [],
      });
    friend.step(state.tick, changes, state.players);
    if (!imp.asleep) audio.load();
  }
  secretBefore = secret.state;
  if (wild) {
    secret.step(
      state.tick,
      state.players,
      state.players.map((_, i) => ({
        shoot: atSlime[i] && !scenery.shots[i].age,
        dodging: dodging[i],
      })),
      room.events,
      imp.strikes,
    );
    hideout.step(state.tick);
    // Its sounds load before it can wake.
    if (state.players.some((_, i) => secret.near(i))) audio.load();
  }
  if (homely) {
    // A spell of the tree has always shaken the face of the hero. Now it also costs a pip.
    const spell = game?.frame.sinceImpact === 0 ? game.frame.outcomes : [],
      { changes, out } = homestead.step(
        state.players,
        state.players.map((_, i) => (spell[i] === "Hit" ? SPELL.pips : 0)),
        spellLeaves,
      );
    for (const { hero, to } of out) {
      Object.assign(state.players[hero], to, { dodgeTicks: 0 });
      // Both ends of this tick are at home, or the picture would show a flight.
      prev = {
        ...prev,
        players: prev.players.map((p, i) => (i === hero ? { ...state.players[i] } : p)),
      };
      looks[hero] = 0;
    }
    dwelling!.step(state.tick, changes);
  }
  quiet.step(
    state.tick,
    prev.players,
    state.players,
    open && roomReady,
    open ? room.events : [],
    wild ? secret.events.flatMap((e) => ("hitId" in e ? [e.hitId] : [])) : [],
  );
  audio.step(
    state.tick,
    ...(game ? [game.duel.moments] : []),
    room.moments,
    secret.moments,
    trip.moments,
    imp.moments,
    quiet.moments,
  );
  state.players.forEach((p, i) => {
    const old = prev.players[i],
      thrower = scenery.shots[i],
      atTree = game?.frame.counter?.age[i] ?? 0,
      below = room.shots[i],
      wild = secret.shots[i],
      age = atTree || thrower.age || below.age || wild.age,
      swing = room.swingAge(i);
    if (age) {
      const target = atTree
        ? tree
        : thrower.age
          ? scenery.targets[thrower.target]
          : below.age
            ? room.centres[below.target]
            : secret.middle;
      looks[i] = Math.atan2(target.x - p.x, target.z - p.z);
    }
    // The rules chose a cube for this swing. The hero turns to it.
    const cube = room.aim(i);
    if (cube) looks[i] = turnTo(looks[i], Math.atan2(cube.x - p.x, cube.z - p.z));
    actors[i].body.rotation.y = looks[i] + swingTurn(i, swing);
    actors[i].motion?.step(
      Math.hypot(p.x - old.x, p.z - old.z),
      old.dodgeTicks,
      p.dodgeTicks,
      age,
      swing,
    );
  });

  if (round) round = stepTraining(round, state);
  learn(inputs, pads);
  noticeBeats();
}
/** Which prompts did their work on this tick. */
function learn(
  inputs: readonly { x: number; z: number }[],
  pads: readonly (Gamepad | null)[],
) {
  const waits = controls.waiting(pads),
    shot = game?.frame.counter;
  learned.forEach((lessons, i) => {
    const p = state.players[i],
      old = prev.players[i],
      moved = !!(inputs[i].x || inputs[i].z) && (p.x !== old.x || p.z !== old.z);
    const did: Record<Exclude<Lesson, "join">, boolean> = {
      move: moved,
      dodge: p.dodgeTicks > 0,
      throw:
        scenery.shots[i].age === 1 || room.shots[i].age === 1 || secret.shots[i].age === 1,
      wake: !!game, // one hero wakes it for both
      shoot: !!shot?.events.some(
        (e) => e.type === "counterSuccess" && e.shooter === p.slot,
      ),
      friend: !!shot?.events.some(
        (e) => e.type === "counterSuccess" && e.partner === p.slot,
      ),
      behind: !!game?.frame.caster.aim.lost && !!shot?.rear[i],
      swing: room.swingAge(i) === 0,
    };
    for (const [lesson, done] of Object.entries(did))
      if (done) lessons.add(lesson as Lesson);
    // Who walks with the keys while a gamepad waits has chosen the keys.
    if (!waits[i]) lessons.delete("join");
    else if (moved) lessons.add("join");
  });
}
/** The short movements of the HUD that this tick starts. */
function noticeBeats() {
  const { tick } = state;
  const hero = (i: number) => (i ? ("hero-2" as const) : ("hero-1" as const));
  round?.feedback.forEach((f, i) => {
    if (f?.kind === "hit" && f.tick === tick) hud.beat({ kind: hero(i), tick });
  });
  if (game?.frame.sinceImpact === 0)
    game.frame.outcomes.forEach((o, i) => {
      if (o === "Hit") hud.beat({ kind: hero(i), tick });
    });
  if (game?.duel.hearts.since === 0) hud.beat({ kind: "tree", tick });
  const taken = game?.duel.story.taken;
  if (canMine() && taken?.tick === tick)
    hud.beat({ kind: taken.slot === 2 ? "pickaxe-2" : "pickaxe-1", tick });
  for (const { amount, at } of room.gains) hud.beat({ kind: "gold", tick, amount, at });
  if (isHomely())
    for (const { amount, at } of imp.gains) hud.beat({ kind: "gold", tick, amount, at });
  for (const e of isOpen() ? secret.events : [])
    if (e.type === "silverGained")
      hud.beat({ kind: "silver", tick, amount: e.amount, at: secret.middle });
}
/** The road and the room are there. The drills have neither. */
const isOpen = () => routeReady && !drill && !round;
/** The hut and the lane are there. They do not wait for the road to the stairs. */
const isHomely = () => !!dwelling && !drill && !round;
const canMine = () => isOpen() && hasPickaxe();
function facts(): Facts {
  const waits = controls.waiting(navigator.getGamepads?.() ?? []),
    duel = game?.duel,
    { caster, counter: shot, bolt } = game?.frame ?? {},
    sweep = round?.sweep;
  const within = (p: { x: number; z: number }, q: { x: number; z: number }, r: number) =>
    Math.hypot(p.x - q.x, p.z - q.z) <= r;
  const hero = (i: 0 | 1) => {
    const p = state.players[i],
      stones = !game && !round ? (scenery.debug() ?? []) : [],
      below = route.zone(p) === "room" && isOpen() && !trip.crossing,
      cube = (reach: number, dig: boolean) =>
        below &&
        room.centres.some(
          (c, j) =>
            !room.state.breakables.props[j].broken &&
            (dig || room.props[j].material === "pillar") &&
            within(p, c, reach),
        );
    return {
      pips: round ? round.health[i] : isHomely() ? homestead.heroes[i].pips : null,
      pad: controls.pads[i] !== null,
      padWaits: waits[i],
      danger: sweep
        ? sweep.phase !== "recovery" && within(p, sweep.origin, sweep.radius)
        : !!bolt && !!caster && within(p, caster.aim.point, projectileConfig.impactRadiusMetres),
      canThrow:
        stones.some((s, j) => s.hp > 0 && within(p, scenery.targets[j], THROW_RANGE)) ||
        cube(THROW_RANGE, false) ||
        (isOpen() && !game && secret.inReach(p)),
      canWake: !game && !round && wakesTree(p),
      canDig: canMine() && cube(mining.reachMetres + 0.5, true),
      rear: !!shot?.rear[i],
      canHit: !!shot?.eligible[i],
      needsFriend: isOpen() && secret.needsFriend(i),
      awaited: isOpen() && trip.awaited(i),
    };
  };
  const phase = duel?.fight.phase;
  return {
    heroes: [hero(0), hero(1)],
    tree: treeOf(duel ?? null),
    fight:
      phase === "rewardReady"
        ? "reward"
        : phase !== "fighting" || shot?.won
          ? null
          : caster?.aim.lost
            ? "open"
            : "circle",
    gold: room.state.partyGold + imp.state.partyGold,
    silver: secret.state.partySilver,
    pickaxe: canMine(),
    card:
      duel?.story.taken && duel.story.now < duel.story.leaveTick!
        ? "reward"
        : isOpen() && state.players.some((p) => route.atStop(p))
          ? "below"
          : null,
  };
}
/** A PROPOSAL. A punch of Nubby hurts the tree not at all: it only shakes a little. */
const FLINCH = 14;
function flinch() {
  const age = state.tick - imp.treePunch,
    k = age >= 0 && age < FLINCH && !treeIsBeaten ? 1 - age / FLINCH : 0;
  boss.rotation.z = k ? (reducedMotion ? 0.012 : 0.045) * k * Math.sin(age * 1.1 + 0.6) : 0;
}
const ray = new T.Raycaster();
const aim = new T.Vector3();
function draw(t: number) {
  treePicture.draw(game, state.players, controls.pads);
  treeIsBeaten = treePicture.drawDefeat(game, camera);
  flinch();
  drawTrainer(round, inspect);
  if (round?.finished) t = 1;
  const positions = state.players.map((p, i) => {
    const old = prev.players[i],
      x = T.MathUtils.lerp(old.x, p.x, t),
      z = T.MathUtils.lerp(old.z, p.z, t);
    const { g, ring, body, shadow } = actors[i];
    // Feet take the treads. The camera follows the even line, so it glides.
    const at = { x, z },
      y = route.height(at),
      onBridge = route.zone(at) === "meadow" && y > 0 && y < 1.5;
    g.position.set(x, route.foot(at), z);
    g.visible = !trip.gone(i);
    body.rotation.x = 0;
    ring.rotation.x = -Math.PI / 2 + (onBridge ? Math.atan(0.5) : 0);
    shadow.rotation.x = ring.rotation.x;
    const f = round?.feedback[i];
    const hit = f?.kind === "hit" && state.tick - f.tick < 14;
    ring.scale.setScalar(hit ? 1.75 : p.dodgeTicks ? 1.45 : 1);
    ring.material.color.setHex(hit ? 0xff0022 : i ? 0xc58aff : 0xff5a28);
    const down = round?.health[i] === 0;
    body.position.y = down ? 0.38 : hit ? 0.16 : 0;
    if (down) body.rotation.x = -Math.PI / 2;
    return new T.Vector3(x, y, z);
  });
  const mode = modes[controls.mode],
    /** The party is on the far side of this portal. Portals take both heroes. */
    away: Boss | null = farAt(state.players[0]);
  const { eye, target } = solveCamera({
    players: [...positions, ...alsoSee(positions, camera.aspect, route)],
    mode,
    aspect: camera.aspect,
    yaw: controls.yaw,
    pitch: controls.pitch,
    distance: controls.distance,
  });
  camera.position.copy(eye);
  // Keep the camera on the solved orbit. Draw players in a separate depth pass
  // so terrain cannot hide either one at grazing angles.
  camera.lookAt(target.x, target.y, target.z);
  env?.sample({
    tick: state.tick,
    casting: game?.duel.over ? undefined : game?.frame,
  });
  env?.view(camera, positions);
  // Night follows the player who is farthest along the route.
  const dark = Math.max(...positions.map((p) => route.night(p)));
  const active = routeReady && !drill && !round,
    homely = isHomely(),
    homeNight = homely ? homestead.night : 0;
  scene.updateMatrixWorld();
  for (const obj of [pillar, boss]) {
    // The defeat kit hides the tree itself, and it must stay solid.
    const kept = obj === boss && treeIsBeaten;
    if (!kept) obj.visible = true;
    const blocked = !kept && positions.some((p) =>
      [0.15, 0.9, 1.65].some((y) => {
        aim.set(p.x, p.y + y, p.z).sub(camera.position);
        ray.far = aim.length();
        ray.set(camera.position, aim.normalize());
        return ray.intersectObject(obj, true).length > 0;
      }),
    );
    obj.userData.blocked = blocked;
    obj.traverse((node) => {
      if (node instanceof T.Mesh && node.material.transparent !== blocked) {
        node.material.transparent = blocked;
        node.material.opacity = blocked ? (obj === boss ? 0.58 : 0.22) : 1;
        node.material.needsUpdate = true;
      }
    });
  }
  if (game && !game.duel.over) {
    const heads = positions.map((v) =>
      v
        .clone()
        .add(new T.Vector3(0, 1.8, 0))
        .project(camera),
    );
    const dx = ((heads[1].x - heads[0].x) * innerWidth) / 2;
    const dy = ((heads[1].y - heads[0].y) * innerHeight) / 2;
    tags.forEach((tag, i) => {
      tag.hidden = Math.abs(dx) > 100 || Math.abs(dy) > 90;
      const side = (dx < 0 ? -1 : 1) * (i ? 1 : -1);
      const x =
        ((heads[i].x + 1) * innerWidth) / 2 +
        side * Math.max(0, (52 - Math.abs(dx)) / 2);
      tag.style.left = Math.max(22, Math.min(innerWidth - 22, x)) + "px";
      tag.style.top =
        Math.max(28, ((1 - heads[i].y) * innerHeight) / 2 - 6) + "px";
    });
  } else tags.forEach((tag) => (tag.hidden = true));
  const sky = scene.background;
  const zones = state.players.map((p) => route.zone(p));
  const area = away ? "Far Side"
    : active && zones.includes("room") ? "First Room"
    : active && zones.some((z) => z === "stairs" || z === "landing") ? "Blue Stairs"
    : homely && zones.some(isHome) ? "The Hut"
    : "Windfall Meadow";
  const title = `Logan’s World · ${area}`;
  if (document.title !== title) document.title = title;
  // The room wakes with the way down. Nobody can see it from the meadow.
  const near = roomReady
    ? Math.max(...positions.map((p) => route.depth(p))) / -route.place.room.y
    : 0;
  if (away) passage!.away(beyond!.mood(away));
  const under = away ? null : passage?.draw(
    camera,
    positions,
    gate,
    active,
    dark,
    state.tick / TICKS_PER_SECOND,
    { near, all: roomReady && zones.every((z) => z === "room") },
    homeNight,
    cutAway(eye, target, away ? 0 : wideNeed(positions, camera.aspect, route), route, positions),
  );
  const sight = away
    ? null
    : passage &&
      dwelling?.draw(renderer, camera, positions, state.tick, passage.mood, {
      on: homely,
      night: homeNight * (1 - dark),
      started: under?.started ?? false,
      nubbyHome: imp.asleep,
    });
  hideout.draw(
    camera,
    active && !away && (under?.meadow ?? true),
    state.tick,
    secretBefore,
    t,
    debug && inspect,
  );
  if (away) beyond!.draw(away, camera, positions, state.tick);
  if (away || (sight ? sight.started : under?.started)) {
    renderer.autoClear = false;
    scene.background = null;
  }
  const showRoom =
    active &&
    roomReady &&
    zones.some((z) => z === "terrace" || z === "stairs" || z === "room");
  const screen = {
    heroes: actors.map((a) => screenBox(a.g.position, 0.35, 1.9)),
    tree: !away && (under?.meadow ?? true) && !game?.duel.gone ? screenBox(boss.position, 0.9, 3.6) : null,
    ore:
      showRoom && zones.includes("room")
        ? room.centres.slice(PILLARS).map((c) => screenBox({ ...c, y: c.y - 0.26 }, 0.26, 0.52))
        : [],
    slime:
      active && !away && hideout.ready && !["hidden", "exploded"].includes(secret.state.phase)
        ? screenBox({ ...secret.middle, y: route.height(secret.state) }, 0.6, 1.03)
        : null,
  };
  hud.draw(hudOf(facts(), learned), camera, [
    ...screen.heroes,
    ...(screen.tree ? [screen.tree] : []),
    ...screen.ore,
    ...(screen.slime ? [screen.slime] : []),
  ]);
  if (showRoom)
    chamber!.draw(passage!.lens, positions.map(passage!.local), state.tick, near);
  chamber?.tools(camera, state.tick);
  friend.draw(
    camera,
    state.tick,
    // Under the roof of the hut nobody sees him, as nobody sees a hero there.
    homely && !away && (homestead.inside || imp.way.zone(imp.state) !== "hut"),
    t,
  );
  // The lane belongs to the meadow.
  const showMeadow = !away && ((under?.meadow ?? true) || !!sight?.lane);
  if (showMeadow) renderer.render(scene, camera);

  renderer.autoClear = false;
  renderer.clearDepth();
  scene.background = null;
  camera.layers.set(1);
  renderer.render(scene, camera);
  camera.layers.set(0);
  scene.background = sky;
  renderer.autoClear = true;
  if (debug) {
    canvas.dataset.frame = JSON.stringify({
      environment: { detail, reducedMotion, mood: env?.mood?.state },
      stones: scenery.debug(),
      reacting: boss.userData.reacting,
      casting: game?.frame,
      fight: game && {
        place: drill ? "drill" : "meadow",
        health: game.duel.fight.health,
        hearts: game.duel.hearts.full,
        phase: game.duel.fight.phase,
        ticksLeft: game.duel.fight.phaseTicksRemaining,
        reward: game.duel.fight.reward,
        takenBy: game.duel.fight.reward?.takenBy ?? null,
        rematchAvailable: game.duel.fight.rematchAvailable,
        gone: game.duel.gone,
        act: treePicture.act()?.act ?? null,
      },
      party: { pickaxe: hasPickaxe() },
      journey: {
        ...trip.debug(),
        ready: farReady,
        // What the pictures show, not what the rules say.
        portals: Object.fromEntries((chamber?.read()?.portals ?? []).map((p) => [p.id, p.state])),
        marks: chamber?.read()?.marks ?? [],
        far: away && beyond!.read(away),
        gone: actors.map((a) => !a.g.visible),
      },
      home: dwelling && {
        active: homely,
        zone: zones.map((z) => (isHome(z) ? z : null)),
        inside: homestead.inside,
        pips: homestead.heroes.map((h) => h.pips),
        healHold: homestead.heroes.map((h) => h.hold),
        healed: homestead.healed,
        knockouts: homestead.knockouts,
        night: homeNight,
        look: dwelling.debug(),
        moths: dwelling.debug().moths,
      },
      hud: hud.debug(),
      screen,
      controls: { owner: controls.owner, pads: controls.pads },
      room: {
        ready: roomReady,
        zones,
        drawn: { room: showRoom, meadow: showMeadow, stairs: under?.stairs ?? false },
        cubes: room.props.map(({ propId, material }, i) => ({
          propId,
          material,
          hp: room.state.breakables.props[i].integrity,
          broken: room.state.breakables.props[i].broken,
          removed: room.cores[i].removed,
        })),
        gold: { party: room.state.partyGold, players: room.state.goldBySlot },
        covers: room.state.covers,
        // The party shares it: each hero has the pickaxe in the hand to swing.
        holders: hasPickaxe() ? state.players.map((p) => p.slot) : [],
        takenBy: game?.duel.fight.reward?.takenBy ?? null,
        swings: room.state.swings,
        looks,
        flights: room.shots.map((s) => !!s.flight),
        look: chamber?.read() ?? null,
        held: chamber?.held() ?? [],
        chips: chamber?.activeChips ?? 0,
      },
      slime: {
        ready: hideout.ready,
        active: active && hideout.ready,
        phase: secret.state.phase,
        phaseAge: secret.state.phaseAge,
        x: secret.state.x,
        y: secret.state.y,
        z: secret.state.z,
        yaw: secret.state.yaw,
        facing: secret.state.facing,
        targetSlot: secret.state.targetSlot,
        bodyRadius: secret.state.bodyRadius,
        silver: secret.state.partySilver,
        redHitBy: secret.state.redHitBy,
        lastHit: secret.lastHit,
        hits: secret.state.seenHitIds.length,
        near: state.players.map((_, i) => secret.near(i)),
        needsFriend: state.players.map((_, i) => secret.needsFriend(i)),
        flights: secret.shots.map((s) => !!s.flight),
        place: secret.place,
        look: hideout.read(),
      },
      nubby: { ...imp.debug(), ...friend.debug(), ready: friend.ready },
      sound: audio.debug(),
      treeLook: look(),
      tick: state.tick,
      training: round && {
        health: round.health,
        sweep: round.sweep,
        feedback: round.feedback,
        finished: round.finished,
      },
      route: {
        ready: routeReady,
        gate: gate.pose.state,
        night: dark,
        // The player who is farthest along speaks for the route.
        ...state.players
          .map((p) => ({
            zone: route.zone(p),
            depth: route.depth(p),
            progress: route.progress(p),
          }))
          .reduce((a, b) => (b.progress > a.progress ? b : a)),
        heights: state.players.map((p) => route.height(p)),
        stop: active && state.players.some((p) => route.atStop(p)),
        // Read-only picture state (issue #112): whether the
        // entrance is shown and the mood the view applied.
        entranceShown: under?.shown ?? false,
        moodApplied: under?.mood ?? 0,
      },
      players: state.players,
      clips: actors.map((a) => [a.motion?.name, a.motion?.time]),
      mode,
      eye: camera.position.toArray(),
      pillar: !pillar.userData.blocked,
      tree: !boss.userData.blocked,
      // From the drawn bodies, not from what the camera was told.
      feet: actors.map((a) => a.g.position.clone().project(camera).toArray()),
      heads: actors.map((a) =>
        a.g.position
          .clone()
          .add(new T.Vector3(0, 1.7, 0))
          .project(camera)
          .toArray(),
      ),
    });
  }
}
/** The part of the screen that a thing of this size covers: left, top, right, bottom. */
function screenBox({ x, y, z }: { x: number; y: number; z: number }, half: number, tall: number) {
  const box = [Infinity, Infinity, -Infinity, -Infinity],
    p = new T.Vector3();
  for (const dx of [-half, half])
    for (const dz of [-half, half])
      for (const dy of [0, tall]) {
        p.set(x + dx, y + dy, z + dz).project(camera);
        if (p.z > 1) continue; // behind the camera
        const sx = ((p.x + 1) * innerWidth) / 2,
          sy = ((1 - p.y) * innerHeight) / 2;
        box[0] = Math.min(box[0], sx);
        box[1] = Math.min(box[1], sy);
        box[2] = Math.max(box[2], sx);
        box[3] = Math.max(box[3], sy);
      }
  return box;
}
/** The drawn tree, to prove that a reset gives back the same picture. */
function look() {
  const joints: Record<string, number[]> = {};
  boss.traverse((n) => {
    if (n.name && !(n instanceof T.Mesh))
      joints[n.name] = [
        ...n.position.toArray(),
        ...n.quaternion.toArray(),
        ...n.scale.toArray(),
      ];
  });
  return { visible: boss.visible, joints };
}
let last = performance.now();
function frame(now: number) {
  const pads = navigator.getGamepads?.() ?? [];
  const missing = controls.pads.some(
    (id) => id !== null && !pads[id]?.connected,
  );
  if (missing) {
    if (!modal.open) help();
    notice.textContent =
      "Controller disconnected. Reconnect in the same slot or use keyboards.";
  } else if (notice.textContent)
    notice.textContent = "Controller restored. Resume when ready.";
  acc =
    modal.open || document.hidden
      ? 0
      : Math.min(acc + (now - last) / 1000, 5 / TICKS_PER_SECOND);
  last = now;
  while (acc >= 1 / TICKS_PER_SECOND) {
    step(pads);
    acc -= 1 / TICKS_PER_SECOND;
  }
  draw(acc * TICKS_PER_SECOND);
  requestAnimationFrame(frame);
}
requestAnimationFrame((now) => {
  frame(now);
  void loadRoute(); // after the first picture, so the meadow never waits for it
});
