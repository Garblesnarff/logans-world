import { describe, expect, test } from "bun:test";
import { mining, nubby, readNubby, slime } from "@logans-world/content";
import nubbyArt from "../../assets/models/nubby/nubby.json";
import { createMining, stepMining } from "./src/mining";
import {
  computePartyGold,
  createNubby,
  createNubbyParty,
  findNubbyPathCorner,
  replayNubby,
  resetNubby,
  stepNubby,
  stepNubbyParty,
  type NubbyEvent,
  type NubbyTickInput,
} from "./src/nubby";
import { createSlime, stepSlime, type WalkableBounds } from "./src/slime";
import type { Player } from "./src/world";

const ROOM_BOUNDS: WalkableBounds = {
  minX: -5,
  maxX: 5,
  minZ: -9,
  maxZ: 0,
};

describe("nubby.json content validation", () => {
  test("loads and freezes packages/content/data/nubby.json matching art cues", () => {
    expect(Object.isFrozen(nubby)).toBe(true);
    expect(nubby.version).toBe(1);
    expect(nubby.punchHitTick).toBe(nubbyArt.cues.Punch.hit);
    expect(nubby.punchTotalTicks).toBe(nubbyArt.clips.Punch.ticks);
    expect(nubby.bodyRadiusMetres).toBeCloseTo(nubbyArt.bounds.radius, 6);
    expect(nubby.maxFloorCoins).toBe(24);
  });

  test("rejects invalid nubby balance records", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...nubby, version: 2 },
      { ...nubby, extra: 1 },
      { ...nubby, bodyRadiusMetres: 0 },
      { ...nubby, heroBodyRadiusMetres: 0 },
      { ...nubby, walkMps: 0 },
      { ...nubby, runMps: nubby.walkMps - 0.5 },
      { ...nubby, followTargetSlot: 3 },
      { ...nubby, runThresholdMetres: nubby.followDistanceMetres - 0.1 },
      { ...nubby, partySplitDistanceMetres: 0 },
      { ...nubby, sitWhileMining: 2 },
      { ...nubby, punchRangeMetres: 0 },
      { ...nubby, punchHitTick: 0 },
      { ...nubby, punchTotalTicks: nubby.punchHitTick },
      { ...nubby, coinDropValue: 0 },
      { ...nubby, coinWalkDropTicks: 0 },
      { ...nubby, coinPickupRadiusMetres: 0 },
      { ...nubby, coinExpiryTicks: 0 },
      { ...nubby, maxFloorCoins: 0 },
      { ...nubby, maxFloorCoins: 257 },
      { ...nubby, scaredSpeedMps: 0 },
      { ...nubby, neverHurt: 2 },
      { ...nubby, impCount: 0 },
      { ...nubby, impCount: 5 },
    ];

    for (const bad of invalidInputs) {
      expect(() => readNubby(bad)).toThrow();
    }
  });
});

describe("createNubby, stepNubby, resetNubby, and replayNubby", () => {
  test("follows party midpoint at followDistanceMetres, walks within runThresholdMetres, and runs when farther behind", () => {
    let state = createNubby();
    // Place party midpoint 4.0 m ahead (-Z) -> farther than runThresholdMetres (2.6 m) -> runs
    const farParty: readonly Player[] = [
      { slot: 1, x: -1, z: -6, dodgeTicks: 0 },
      { slot: 2, x: 1, z: -6, dodgeTicks: 0 },
    ];
    const runStep = stepNubby(state, { players: farParty, bounds: ROOM_BOUNDS });
    expect(runStep.state.phase).toBe("run");
    expect(state.z - runStep.state.z).toBeCloseTo(nubby.runMps / 60, 6);

    // Advance until Nubby enters walk range (between followDistanceMetres and runThresholdMetres) and then settles to idle
    let sawWalk = false;
    let sawIdle = false;
    state = runStep.state;
    for (let t = 0; t < 120; t++) {
      const step = stepNubby(state, { players: farParty, bounds: ROOM_BOUNDS });
      state = step.state;
      if (state.phase === "walk") sawWalk = true;
      if (state.phase === "idle") {
        sawIdle = true;
        break;
      }
    }
    expect(sawWalk).toBe(true);
    expect(sawIdle).toBe(true);
    expect(Math.hypot(state.x - 0, state.z - -6)).toBeCloseTo(
      nubby.followDistanceMetres,
      2,
    );
  });

  test("never stands inside a hero (uses bodyRadiusMetres + heroBodyRadiusMetres) while respecting the per-tick step limit", () => {
    let state = createNubby();
    const minSep = nubby.bodyRadiusMetres + nubby.heroBodyRadiusMetres;
    const maxStep = nubby.runMps / 60;
    // Hero stands right on top of Nubby's spawn position
    const overlapping: readonly Player[] = [
      { slot: 1, x: state.x, z: state.z, dodgeTicks: 0 },
    ];
    for (let t = 0; t < 10; t++) {
      const prev = { x: state.x, z: state.z };
      state = stepNubby(state, { players: overlapping, bounds: ROOM_BOUNDS }).state;
      expect(Math.hypot(state.x - prev.x, state.z - prev.z)).toBeLessThanOrEqual(
        maxStep + 1e-6,
      );
    }
    const dist = Math.hypot(
      state.x - overlapping[0].x,
      state.z - overlapping[0].z,
    );
    expect(dist).toBeGreaterThanOrEqual(minSep - 1e-6);
  });

  test("stays inside walkable bounds inset by bodyRadiusMetres even in a corner", () => {
    const cornerBounds: WalkableBounds = {
      minX: -2,
      maxX: 2,
      minZ: -4,
      maxZ: 0,
    };
    const r = nubby.bodyRadiusMetres;
    let state = createNubby();
    // Push hero into the far (-2, -4) corner so Nubby runs into the corner
    const cornerHero: readonly Player[] = [
      { slot: 1, x: -2, z: -4, dodgeTicks: 0 },
    ];
    for (let t = 0; t < 90; t++) {
      state = stepNubby(state, { players: cornerHero, bounds: cornerBounds }).state;
      expect(state.x - r).toBeGreaterThanOrEqual(cornerBounds.minX - 1e-9);
      expect(state.x + r).toBeLessThanOrEqual(cornerBounds.maxX + 1e-9);
      expect(state.z - r).toBeGreaterThanOrEqual(cornerBounds.minZ - 1e-9);
      expect(state.z + r).toBeLessThanOrEqual(cornerBounds.maxZ + 1e-9);
    }

    // Inverted bounds rejected
    expect(() =>
      stepNubby(state, {
        players: cornerHero,
        bounds: { minX: 5, maxX: -5, minZ: -9, maxZ: 0 },
      }),
    ).toThrow(RangeError);
  });

  test("emits partySplit once when heroes split past partySplitDistanceMetres and follows the nearer hero", () => {
    let state = createNubby(); // spawns at (0, -2)
    // Slot 2 is nearer to (0, -2) at (1.5, -2); Slot 1 is far away at (-5, -2) -> gap = 6.5 m > 6.0 m
    const splitParty: readonly Player[] = [
      { slot: 1, x: -5, z: -2, dodgeTicks: 0 },
      { slot: 2, x: 1.5, z: -2, dodgeTicks: 0 },
    ];
    const events: NubbyEvent[] = [];
    for (let t = 0; t < 15; t++) {
      const step = stepNubby(state, { players: splitParty, bounds: ROOM_BOUNDS });
      state = step.state;
      events.push(...step.events);
    }
    const splitEvents = events.filter((e) => e.type === "partySplit");
    expect(splitEvents).toHaveLength(1);
    expect(splitEvents[0]).toEqual(
      expect.objectContaining({
        type: "partySplit",
        followingSlot: 2,
      }),
    );
    expect(state.x).toBeGreaterThan(0);
    expect(state.partySplitActive).toBe(true);
  });

  test("sits near the ore without blocking the swing while a hero mines, rests for miningRestTicks, and stands after", () => {
    const oreProps = [
      { propId: "ore-1", material: "ore", minMm: { x: -256, y: 550, z: -4256 } },
    ] as const;
    const orePos = { x: 0, z: -4 };
    const players: readonly Player[] = [
      { slot: 1, x: 0, z: -3.1, dodgeTicks: 0 },
    ];

    let miningState = createMining(oreProps);
    let state = { ...createNubby(), x: 0.9, z: -3.8 };
    let satDuringSwing = false;

    const totalSwing =
      mining.windupTicks + mining.strikeTicks + mining.recoverTicks;
    for (let tick = 0; tick <= totalSwing + nubby.miningRestTicks + 5; tick++) {
      const mStep = stepMining(miningState, oreProps, [
        {
          slot: 1,
          x: 0,
          z: -3.1,
          facingX: 0,
          facingZ: -1,
          hasPickaxe: true,
          swingPressed: tick === 0,
          swingId: "nubby-sit-swing",
        },
      ]);
      miningState = mStep.state;

      const nStep = stepNubby(state, {
        players,
        bounds: ROOM_BOUNDS,
        mining: { swings: miningState.swings, orePosition: orePos },
      });
      state = nStep.state;
      if (miningState.swings[0].phase !== "idle" && state.phase === "sit") {
        satDuringSwing = true;
        // Must sit to the side of the ore, not blocking the (0, -3.1) -> (0, -4) swing line
        expect(Math.abs(state.x)).toBeGreaterThan(0.5);
      }
    }

    expect(satDuringSwing).toBe(true);
    // After the swing + miningRestTicks end, Nubby stands up (no longer sitting)
    expect(state.phase).not.toBe("sit");
  });

  test("punches an enemy in range on the art cue tick (16), drops one coin per hit, and respects recovery and cooldown", () => {
    let state = createNubby(); // (0, -2)
    const enemy = { id: "enemy-1", x: 0, z: -2.9, radius: 0.4 };
    const players: readonly Player[] = [
      { slot: 1, x: -2.5, z: -2, dodgeTicks: 0 },
    ];

    const punchTicks: number[] = [];
    const coinDropTicks: number[] = [];

    // Tick 0 starts punch (punchAge = 0); tick 16 hits (punchAge === 16); tick 38 recovers.
    for (let tick = 0; tick <= nubby.punchTotalTicks + nubby.punchCooldownTicks; tick++) {
      const step = stepNubby(state, {
        players,
        enemies: [enemy],
        bounds: ROOM_BOUNDS,
      });
      state = step.state;
      for (const ev of step.events) {
        if (ev.type === "nubbyPunch") {
          expect(ev.enemyId).toBe("enemy-1");
          punchTicks.push(tick);
        }
        if (ev.type === "coinDropped" && ev.coin.source === "punch") {
          coinDropTicks.push(tick);
        }
      }
    }

    expect(punchTicks).toEqual([nubbyArt.cues.Punch.hit]);
    expect(coinDropTicks).toEqual([nubbyArt.cues.Punch.hit]);
    expect(state.coins).toHaveLength(1);
  });

  test("coin pickup goes to the nearer hero and lower slot on a tie, and coins respect cap (24) and expiry", () => {
    // Part A: Nearer hero wins, tie goes to lower slot (slot 1)
    let state = createNubby();
    const enemy = { id: "e1", x: 0, z: -2.8, radius: 0.4 };
    // Run until punch drops a coin (hero far away so it stays on the floor)
    const farPlayers: readonly Player[] = [
      { slot: 1, x: -4, z: -2, dodgeTicks: 0 },
      { slot: 2, x: 4, z: -2, dodgeTicks: 0 },
    ];
    for (let t = 0; t <= nubby.punchHitTick; t++) {
      state = stepNubby(state, {
        players: farPlayers,
        enemies: [enemy],
        bounds: ROOM_BOUNDS,
      }).state;
    }
    expect(state.coins).toHaveLength(1);
    const coin = state.coins[0];

    // Slot 2 nearer than Slot 1 -> Slot 2 picks it up
    const slot2Near: readonly Player[] = [
      { slot: 1, x: coin.x - 0.5, z: coin.z, dodgeTicks: 0 },
      { slot: 2, x: coin.x + 0.2, z: coin.z, dodgeTicks: 0 },
    ];
    const pick2 = stepNubby(state, { players: slot2Near, bounds: ROOM_BOUNDS });
    expect(pick2.events).toContainEqual({
      type: "goldGained",
      slot: 2,
      amount: nubby.coinDropValue,
      reason: "nubby_coin",
      propId: "nubby",
      hitId: coin.id,
      playerGold: nubby.coinDropValue,
      partyGold: nubby.coinDropValue,
      position: { x: coin.x, z: coin.z },
    });
    expect(pick2.state.coins).toHaveLength(0);
    expect(pick2.state.goldBySlot).toEqual({ 1: 0, 2: nubby.coinDropValue });
    expect(pick2.state.partyGold).toBe(nubby.coinDropValue);

    // Exact distance tie -> lower slot (Slot 1) picks it up!
    const tiePlayers: readonly Player[] = [
      { slot: 2, x: coin.x + 0.3, z: coin.z, dodgeTicks: 0 },
      { slot: 1, x: coin.x - 0.3, z: coin.z, dodgeTicks: 0 },
    ];
    const pickTie = stepNubby(state, { players: tiePlayers, bounds: ROOM_BOUNDS });
    expect(pickTie.events).toContainEqual(
      expect.objectContaining({
        type: "goldGained",
        slot: 1,
        propId: "nubby",
        hitId: coin.id,
        playerGold: nubby.coinDropValue,
        partyGold: nubby.coinDropValue,
      }),
    );

    // Part B: Coin cap (maxFloorCoins = 24) and expiry
    const fastCoins = readNubby({
      ...nubby,
      coinWalkDropTicks: 2,
      coinWalkDropDistanceMetres: 0.05,
      coinExpiryTicks: 100,
      maxFloorCoins: 24,
    });
    let capState = createNubby(fastCoins);
    // Keep party genuinely walking ahead so Nubby keeps walking and dropping coins (30 drops -> capped at 24)
    for (let t = 0; t < 64; t++) {
      const movingPlayers: readonly Player[] = [
        { slot: 1, x: capState.x, z: -6 - t * 0.1, dodgeTicks: 0 },
      ];
      capState = stepNubby(
        capState,
        { players: movingPlayers },
        fastCoins,
      ).state;
      expect(capState.coins.length).toBeLessThanOrEqual(24);
    }
    expect(capState.coins).toHaveLength(24);
    // Oldest coin was evicted so coin-1 is no longer present
    expect(capState.coins.some((c) => c.id === "nubby-coin-1")).toBe(false);

    // Advance past coinExpiryTicks with Nubby idle -> all coins expire cleanly
    for (let t = 0; t < fastCoins.coinExpiryTicks + 5; t++) {
      capState = stepNubby(capState, { players: [] }, fastCoins).state;
    }
    expect(capState.coins).toHaveLength(0);
  });

  test("a Nubby punch on the secret slime's red side is always safeHit (never redHit, never needsFriend) with 1 or 2 heroes, including Blocker 1 near-tie watch switch", () => {
    for (const [label, players, nubbyZ] of [
      // Case 1: Solo hero in front (-Z), Nubby behind (+Z) punching the red side -> safeHit, NO needsFriend
      ["solo", [{ slot: 1 as const, x: 0, z: -5.5, dodgeTicks: 0 }], -3.1],
      // Case 2: Blocker 1 from review: heroes at z = -2.0 (slot 1) and z = -2.05 (slot 2), slime at (0, -4), Nubby behind at -4.9 WITHOUT watchedSlot
      [
        "blocker1-close-duo",
        [
          { slot: 1 as const, x: 0, z: -2.0, dodgeTicks: 0 },
          { slot: 2 as const, x: 0, z: -2.05, dodgeTicks: 0 },
        ],
        -4.9,
      ],
    ] as const) {
      let slimeState = createSlime();
      for (let t = 0; t <= slime.wakeTicks; t++) {
        slimeState = stepSlime(slimeState, players, [], ROOM_BOUNDS).state;
      }
      expect(slimeState.phase).toBe("idle");

      let nubbyState = { ...createNubby(), x: 0, z: nubbyZ };
      let sawSafeHit = false;
      let sawRedHit = false;
      let sawExploded = false;
      let sawNeedsFriend = false;

      for (let tick = 0; tick <= nubby.punchHitTick + 2; tick++) {
        const nStep = stepNubby(nubbyState, {
          players,
          enemies: [
            {
              id: "secret-slime",
              x: slimeState.x,
              z: slimeState.z,
              radius: slimeState.bodyRadius,
            },
          ],
          bounds: ROOM_BOUNDS,
        });
        nubbyState = nStep.state;

        const allyStrikes = nStep.events
          .filter((e) => e.type === "nubbyPunch")
          .map((e) => e.strike);

        const sStep = stepSlime(
          slimeState,
          players,
          allyStrikes,
          ROOM_BOUNDS,
        );
        slimeState = sStep.state;
        for (const ev of sStep.events) {
          if (ev.type === "safeHit") sawSafeHit = true;
          if (ev.type === "redHit") sawRedHit = true;
          if (ev.type === "exploded") sawExploded = true;
          if (ev.type === "needsFriend") sawNeedsFriend = true;
        }
      }

      expect({ label, sawSafeHit }).toEqual({ label, sawSafeHit: true });
      expect({ label, sawRedHit }).toEqual({ label, sawRedHit: false });
      expect({ label, sawExploded }).toEqual({ label, sawExploded: false });
      expect({ label, sawNeedsFriend }).toEqual({ label, sawNeedsFriend: false });
      expect(slimeState.exploded).toBe(false);
    }
  });

  test("blocker 2: Nubby squeezed between two heroes at (+/-0.5, -5) separates to >= 0.72 m from both without exceeding runMps/60 per tick", () => {
    const minSep = nubby.bodyRadiusMetres + nubby.heroBodyRadiusMetres; // 0.72 m
    const maxStep = nubby.runMps / 60;
    const pinchingHeroes: readonly Player[] = [
      { slot: 1, x: -0.5, z: -5, dodgeTicks: 0 },
      { slot: 2, x: 0.5, z: -5, dodgeTicks: 0 },
    ];
    let state = { ...createNubby(), x: 0, z: -5 };
    for (let t = 0; t < 10; t++) {
      const prev = { x: state.x, z: state.z };
      state = stepNubby(state, {
        players: pinchingHeroes,
        bounds: ROOM_BOUNDS,
      }).state;
      expect(Math.hypot(state.x - prev.x, state.z - prev.z)).toBeLessThanOrEqual(
        maxStep + 1e-6,
      );
    }
    for (const hero of pinchingHeroes) {
      const dist = Math.hypot(state.x - hero.x, state.z - hero.z);
      expect(dist).toBeGreaterThanOrEqual(minSep - 1e-6);
    }
  });

  test("blocker 3: a scare after punch hit preserves punchCooldown (cannot hit again on tick 34)", () => {
    let state = createNubby(); // (0, -2)
    const enemy = { id: "e1", x: 0, z: -2.9, radius: 0.4 };
    const players: readonly Player[] = [
      { slot: 1, x: -3.5, z: -2, dodgeTicks: 0 },
    ];

    const punchTicks: number[] = [];
    for (let tick = 0; tick <= 45; tick++) {
      // Trigger a brief 1-tick scare right after the punch hits on tick 16
      const warnings =
        tick === nubby.punchHitTick + 1
          ? [{ id: "brief-scare", x: state.x, z: state.z, radius: 1.0 }]
          : [];
      const step = stepNubby(state, {
        players,
        enemies: [enemy],
        warnings,
        bounds: ROOM_BOUNDS,
      });
      state = step.state;
      if (step.events.some((e) => e.type === "nubbyPunch")) {
        punchTicks.push(tick);
      }
    }

    // Must hit on tick 16, and NOT hit a second time on tick 34
    expect(punchTicks).toEqual([nubby.punchHitTick]);
    expect(state.punchCooldown).toBeGreaterThan(0);
  });

  test("blocker 4: never punches an enemy that fled out of range (6 m) or vanished mid-windup", () => {
    const players: readonly Player[] = [
      { slot: 1, x: -3.5, z: -2, dodgeTicks: 0 },
    ];

    // Case A: Enemy flees to 6 m away on tick 5 (before hit tick 16)
    let fleeState = createNubby();
    const fleeEvents: NubbyEvent[] = [];
    for (let tick = 0; tick <= nubby.punchTotalTicks; tick++) {
      const enemy =
        tick < 5
          ? { id: "runner", x: 0, z: -2.9, radius: 0.4 }
          : { id: "runner", x: 0, z: -8.0, radius: 0.4 }; // 6 m away!
      const step = stepNubby(fleeState, {
        players,
        enemies: [enemy],
        bounds: ROOM_BOUNDS,
      });
      fleeState = step.state;
      fleeEvents.push(...step.events);
    }
    expect(fleeEvents.filter((e) => e.type === "nubbyPunch")).toEqual([]);
    expect(
      fleeEvents.filter((e) => e.type === "coinDropped" && e.coin.source === "punch"),
    ).toEqual([]);

    // Case B: Enemy vanishes completely on tick 5 (before hit tick 16)
    let vanishState = createNubby();
    const vanishEvents: NubbyEvent[] = [];
    for (let tick = 0; tick <= nubby.punchTotalTicks; tick++) {
      const enemies =
        tick < 5 ? [{ id: "ghost", x: 0, z: -2.9, radius: 0.4 }] : [];
      const step = stepNubby(vanishState, {
        players,
        enemies,
        bounds: ROOM_BOUNDS,
      });
      vanishState = step.state;
      vanishEvents.push(...step.events);
    }
    expect(vanishEvents.filter((e) => e.type === "nubbyPunch")).toEqual([]);
    expect(
      vanishEvents.filter((e) => e.type === "coinDropped" && e.coin.source === "punch"),
    ).toEqual([]);
  });

  test("moves out of an enemy attack warning, emits nubbyScared once per warning, and takes no damage", () => {
    let state = createNubby(); // (0, -2)
    const warning = { id: "sweep-1", x: 0, z: -2, radius: 1.5 };
    const events: NubbyEvent[] = [];

    for (let t = 0; t < 40; t++) {
      const step = stepNubby(state, {
        players: [{ slot: 1, x: -4, z: -2, dodgeTicks: 0 }],
        warnings: [warning],
        bounds: ROOM_BOUNDS,
      });
      state = step.state;
      events.push(...step.events);
    }

    const scaredEvents = events.filter((e) => e.type === "nubbyScared");
    expect(scaredEvents).toHaveLength(1);
    expect(scaredEvents[0]).toEqual(
      expect.objectContaining({ type: "nubbyScared", warningId: "sweep-1" }),
    );
    // Nubby has moved safely outside the warning radius + bodyRadius
    expect(Math.hypot(state.x - warning.x, state.z - warning.z)).toBeGreaterThanOrEqual(
      warning.radius + nubby.bodyRadiusMetres - 1e-6,
    );
  });

  test("resetNubby, replayNubby, immutability, and NaN skipping", () => {
    const initial = createNubby();
    const ticks: NubbyTickInput[] = [];
    let live = initial;
    const liveEvents: NubbyEvent[] = [];

    for (let t = 0; t < 50; t++) {
      const input: NubbyTickInput = {
        players: [
          { slot: 1, x: Number.NaN, z: -2, dodgeTicks: 0 },
          { slot: 2, x: 0, z: -5, dodgeTicks: 0 },
        ],
        enemies:
          t >= 10
            ? [{ id: "e1", x: Number.NaN, z: -3, radius: 0.5 }]
            : [],
        bounds: ROOM_BOUNDS,
      };
      ticks.push(input);
      const step = stepNubby(live, input);
      live = step.state;
      liveEvents.push(...step.events);
    }

    expect(Number.isFinite(live.x)).toBe(true);
    expect(Number.isFinite(live.z)).toBe(true);
    const replayed = replayNubby(ticks);
    expect(replayed.state).toEqual(live);
    expect(replayed.events).toEqual(liveEvents);
    expect(resetNubby()).toEqual(initial);

    // Immutability on frozen inputs
    const frozenState = Object.freeze({
      ...initial,
      facing: Object.freeze({ ...initial.facing }),
      coins: Object.freeze([...initial.coins]),
      seenWarningIds: Object.freeze([...initial.seenWarningIds]),
    });
    const frozenInput: NubbyTickInput = Object.freeze({
      players: Object.freeze([
        Object.freeze({ slot: 1 as const, x: 0, z: -5, dodgeTicks: 0 }),
      ]),
      bounds: Object.freeze({ ...ROOM_BOUNDS }),
    });
    const res = stepNubby(frozenState, frozenInput);
    expect(res.state).not.toBe(frozenState);
    expect(frozenState.phase).toBe("idle");
  });

  test("an alternate validated data profile makes Nubby follow one hero without a code change", () => {
    const followSlot1Config = readNubby({
      ...nubby,
      followTargetSlot: 1,
    });
    // Slot 1 stands at (-3, -2), Slot 2 stands at (+3, -2) -> party midpoint is (0, -2) (Nubby's spawn!)
    const players: readonly Player[] = [
      { slot: 1, x: -3, z: -2, dodgeTicks: 0 },
      { slot: 2, x: 3, z: -2, dodgeTicks: 0 },
    ];

    // Under default config (followTargetSlot = 0), Nubby stays idle at midpoint (0, -2)
    const partyStep = stepNubby(createNubby(), {
      players,
      bounds: ROOM_BOUNDS,
    });
    expect(partyStep.state.phase).toBe("idle");
    expect(partyStep.state.x).toBeCloseTo(0, 6);

    // Under alternate config (followTargetSlot = 1), Nubby runs toward Slot 1 (-X) with zero code change!
    let soloFollow = createNubby(followSlot1Config);
    for (let t = 0; t < 20; t++) {
      soloFollow = stepNubby(
        soloFollow,
        { players, bounds: ROOM_BOUNDS },
        followSlot1Config,
      ).state;
    }
    expect(soloFollow.x).toBeLessThan(-1);
  });
});

describe("issue #148 follow-ups and 8 Nubby rules moved from view", () => {
  test("item 1 & rule 8: NubbyPunchEvent exposes only safe SlimeAllyStrike (no raw segment), and slime ignores ally hits in loneSafeHitsBySlot", () => {
    const players: readonly Player[] = [
      { slot: 1, x: 0, z: -5.5, dodgeTicks: 0 },
    ];
    let slimeState = createSlime();
    for (let t = 0; t <= slime.wakeTicks; t++) {
      slimeState = stepSlime(slimeState, players, [], ROOM_BOUNDS).state;
    }

    let nubbyState = { ...createNubby(), x: 0, z: -3.1 };
    let punchEvent: NubbyEvent | null = null;
    for (let tick = 0; tick <= nubby.punchHitTick; tick++) {
      const step = stepNubby(nubbyState, {
        players,
        enemies: [
          {
            id: "secret-slime",
            x: slimeState.x,
            z: slimeState.z,
            radius: slimeState.bodyRadius,
          },
        ],
        bounds: ROOM_BOUNDS,
      });
      nubbyState = step.state;
      const p = step.events.find((e) => e.type === "nubbyPunch");
      if (p) punchEvent = p;
    }

    expect(punchEvent?.type).toBe("nubbyPunch");
    if (punchEvent?.type === "nubbyPunch") {
      // Raw `segment` footgun is removed from NubbyPunchEvent
      expect("segment" in punchEvent).toBe(false);
      expect(punchEvent.strike.kind).toBe("ally");

      // Feeding the ally strike to stepSlime emits safeHit with isAlly: true and does NOT increment loneSafeHitsBySlot
      const allyRes = stepSlime(slimeState, players, [punchEvent.strike], ROOM_BOUNDS);
      const safe = allyRes.events.find((e) => e.type === "safeHit");
      expect(safe?.type).toBe("safeHit");
      if (safe?.type === "safeHit") {
        expect(safe.isAlly).toBe(true);
      }
      expect(allyRes.state.loneSafeHitsBySlot).toEqual({ 1: 0, 2: 0 });
      slimeState = allyRes.state;

      // By contrast, a lone hero's own safe hit sets isAlly: false and increments loneSafeHitsBySlot[1]
      const heroRes = stepSlime(
        slimeState,
        players,
        [
          {
            attackId: "hero-safe-1",
            slot: 1,
            startMm: { x: 0, y: 400, z: -5500 },
            endMm: { x: 0, y: 400, z: -3800 },
          },
        ],
        ROOM_BOUNDS,
      );
      const heroSafe = heroRes.events.find((e) => e.type === "safeHit");
      expect(heroSafe?.type).toBe("safeHit");
      if (heroSafe?.type === "safeHit") {
        expect(heroSafe.isAlly).toBe(false);
      }
      expect(heroRes.state.loneSafeHitsBySlot[1]).toBe(1);
    }
  });

  test("item 2: walking in place drops 0 coins over 60 seconds, and punch coins cap at maxPunchCoinsPerEnemy per enemy", () => {
    // Part A: Heroes stationary at (+/-1.35, -5) and Nubby at (3, -5) -> 0 walk coins in 3,600 ticks
    const stationaryHeroes: readonly Player[] = [
      { slot: 1, x: -1.35, z: -5, dodgeTicks: 0 },
      { slot: 2, x: 1.35, z: -5, dodgeTicks: 0 },
    ];
    let walkState = { ...createNubby(), x: 3, z: -5 };
    let walkCoins = 0;
    for (let t = 0; t < 3600; t++) {
      const step = stepNubby(walkState, {
        players: stationaryHeroes,
        bounds: ROOM_BOUNDS,
      });
      walkState = step.state;
      walkCoins += step.events.filter((e) => e.type === "coinDropped").length;
    }
    expect(walkCoins).toBe(0);

    // Part B: Punching a live enemy repeatedly caps at maxPunchCoinsPerEnemy (3 coins = 15 gold)
    let punchState = createNubby();
    const enemy = { id: "live-tree", x: 0, z: -2.9, radius: 0.4 };
    const nearHero: readonly Player[] = [{ slot: 1, x: 0, z: -1.1, dodgeTicks: 0 }];
    let punchCount = 0;
    let punchCoinCount = 0;
    for (let t = 0; t < 600; t++) {
      const step = stepNubby(punchState, {
        players: nearHero,
        enemies: [enemy],
        bounds: ROOM_BOUNDS,
      });
      punchState = step.state;
      punchCount += step.events.filter((e) => e.type === "nubbyPunch").length;
      punchCoinCount += step.events.filter((e) => e.type === "coinDropped").length;
    }
    expect(punchCount).toBeGreaterThan(nubby.maxPunchCoinsPerEnemy);
    expect(punchCoinCount).toBe(nubby.maxPunchCoinsPerEnemy);
  });

  test("item 3: neverHurt: 0 records nubbyHurt and hurtCount on warnings, and impCount: 2 creates and steps two non-overlapping imps", () => {
    const vulnerableCfg = readNubby({ ...nubby, neverHurt: 0 });
    const warn = [{ id: "hurt-warn", x: 0, z: -2, radius: 1.0 }];
    const hurtStep = stepNubby(
      createNubby(vulnerableCfg),
      { players: [], warnings: warn },
      vulnerableCfg,
    );
    expect(hurtStep.state.hurtCount).toBe(1);
    expect(hurtStep.events).toContainEqual(
      expect.objectContaining({ type: "nubbyHurt", warningId: "hurt-warn" }),
    );

    const safeStep = stepNubby(createNubby(), { players: [], warnings: warn });
    expect(safeStep.state.hurtCount).toBe(0);
    expect(safeStep.events.some((e) => e.type === "nubbyHurt")).toBe(false);

    const twoImpsCfg = readNubby({ ...nubby, impCount: 2 });
    let imps = createNubbyParty(twoImpsCfg);
    expect(imps).toHaveLength(2);
    expect(Math.hypot(imps[0].x - imps[1].x, imps[0].z - imps[1].z)).toBeGreaterThanOrEqual(
      twoImpsCfg.bodyRadiusMetres * 2 - 1e-6,
    );
    const heroes: readonly Player[] = [{ slot: 1, x: 0, z: -6, dodgeTicks: 0 }];
    for (let t = 0; t < 20; t++) {
      imps = stepNubbyParty(imps, { players: heroes, bounds: ROOM_BOUNDS }, twoImpsCfg).states;
    }
    expect(Math.hypot(imps[0].x - imps[1].x, imps[0].z - imps[1].z)).toBeGreaterThanOrEqual(
      twoImpsCfg.bodyRadiusMetres * 2 - 0.15,
    );
  });

  test("item 6: a scare after punch hit preserves remaining recovery + cooldown (minimum punch gap >= 80 ticks)", () => {
    let state = createNubby();
    const enemy = { id: "e1", x: 0, z: -2.9, radius: 0.4 };
    const players: readonly Player[] = [{ slot: 1, x: 0, z: -1.1, dodgeTicks: 0 }];
    const punchTicks: number[] = [];

    for (let tick = 0; tick <= 120; tick++) {
      const warnings =
        tick === nubby.punchHitTick + 1
          ? [{ id: "scare-recover", x: state.x, z: state.z, radius: 1.0 }]
          : [];
      const step = stepNubby(state, {
        players,
        enemies: [enemy],
        warnings,
        bounds: ROOM_BOUNDS,
      });
      state = step.state;
      if (step.events.some((e) => e.type === "nubbyPunch")) {
        punchTicks.push(tick);
      }
    }

    expect(punchTicks.length).toBeGreaterThanOrEqual(2);
    expect(punchTicks[1] - punchTicks[0]).toBeGreaterThanOrEqual(
      nubby.punchTotalTicks + nubby.punchCooldownTicks,
    );
  });

  test("rules 1-7: distances in data, basket wake, portal mat wait, single-pass floor & doorway block, warning alarm lead, and party gold total", () => {
    // Rule 1: distances and rest time live in nubby.json and are validated
    expect(nubby.miningRestTicks).toBe(45);
    expect(nubby.miningWatchRadiusMetres).toBe(4.5);
    expect(nubby.miningElbowMarginMetres).toBe(0.3);
    expect(nubby.basketWakeDistanceMetres).toBe(9.0);
    expect(nubby.warningAlarmTicksBeforeImpact).toBe(30);
    expect(nubby.coinWalkDropDistanceMetres).toBe(9.0);
    expect(nubby.maxPunchCoinsPerEnemy).toBe(3);
    expect(() => readNubby({ ...nubby, miningWatchRadiusMetres: 0 })).toThrow();
    expect(() => readNubby({ ...nubby, basketWakeDistanceMetres: 0 })).toThrow();
    expect(() => readNubby({ ...nubby, coinWalkDropDistanceMetres: 0 })).toThrow();

    // Rule 3a: wake from basket only when all active heroes leave basketWakeDistanceMetres
    const basket = { x: 0, z: 0 };
    let sleepy = createNubby(nubby, { asleep: true, x: 0, z: 0 });
    expect(sleepy.asleep).toBe(true);
    expect(sleepy.target).toBe("basket");
    sleepy = stepNubby(sleepy, {
      players: [{ slot: 1, x: 5, z: 0, dodgeTicks: 0 }],
      basketPosition: basket,
    }).state;
    expect(sleepy.asleep).toBe(true);
    sleepy = stepNubby(sleepy, {
      players: [{ slot: 1, x: 10, z: 0, dodgeTicks: 0 }],
      basketPosition: basket,
    }).state;
    expect(sleepy.asleep).toBe(false);

    // Rule 3b: crossingPortal moves Nubby to portalMatPosition with target === "mat"
    let matState = { ...createNubby(), x: 0, z: -2 };
    for (let t = 0; t < 20; t++) {
      matState = stepNubby(matState, {
        players: [{ slot: 1, x: 0, z: -2, dodgeTicks: 0 }],
        crossingPortal: true,
        portalMatPosition: { x: 2, z: -2 },
      }).state;
    }
    expect(matState.target).toBe("mat");
    expect(matState.x).toBeGreaterThan(0.5);

    // Rules 4 & 5: single-pass floor input, pathfinding around a wall, and waiting when doorway is blocked
    const wallAtX0 = (a: { x: number; z: number }, b: { x: number; z: number }) =>
      !(Math.min(a.x, b.x) < 0 && Math.max(a.x, b.x) > 0 && Math.min(a.z, b.z) < 2);
    const corner = findNubbyPathCorner(
      { x: -1, z: 0 },
      { x: 1, z: 0 },
      [{ x: -1, z: 3 }, { x: 1, z: 3 }],
      wallAtX0,
    );
    expect(corner?.at).toEqual({ x: -1, z: 3 });

    // Doorway blocked (sees === false and no path corner): Nubby waits (phase: "idle") and drops 0 coins
    let blocked = { ...createNubby(), x: -1, z: 0 };
    let blockedCoins = 0;
    for (let t = 0; t < 200; t++) {
      const step = stepNubby(blocked, {
        players: [{ slot: 1, x: 3, z: 0, dodgeTicks: 0 }],
        floor: {
          walk: (_from, to) => to,
          stands: () => true,
          sees: () => false,
          nextCorner: () => null,
        },
      });
      blocked = step.state;
      blockedCoins += step.events.filter((e) => e.type === "coinDropped").length;
    }
    expect(blocked.phase).toBe("idle");
    expect(blocked.x).toBeCloseTo(-1, 6);
    expect(blockedCoins).toBe(0);

    // Rule 6: warning alarm lead time (stays calm while ticksUntilImpact > 30, scared at <= 30)
    const calm = stepNubby(createNubby(), {
      players: [],
      warnings: [{ id: "early-tree", x: 0, z: -2, radius: 1.5, ticksUntilImpact: 45 }],
    });
    expect(calm.state.phase).not.toBe("scared");
    expect(calm.events.some((e) => e.type === "nubbyScared")).toBe(false);

    const alarmed = stepNubby(calm.state, {
      players: [],
      warnings: [{ id: "early-tree", x: 0, z: -2, radius: 1.5, ticksUntilImpact: 30 }],
    });
    expect(alarmed.state.phase).toBe("scared");
    expect(alarmed.events.some((e) => e.type === "nubbyScared")).toBe(true);

    // Rule 7: pure party gold total
    expect(computePartyGold(65, 25)).toBe(90);
    expect(computePartyGold(-10, Number.NaN)).toBe(0);
  });
});
