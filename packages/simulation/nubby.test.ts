import { describe, expect, test } from "bun:test";
import { mining, nubby, readNubby, slime } from "@logans-world/content";
import nubbyArt from "../../assets/models/nubby/nubby.json";
import { createMining, stepMining } from "./src/mining";
import {
  createNubby,
  replayNubby,
  resetNubby,
  stepNubby,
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

  test("never stands inside a hero (uses bodyRadiusMetres + heroBodyRadiusMetres)", () => {
    const initial = createNubby();
    const minSep = nubby.bodyRadiusMetres + nubby.heroBodyRadiusMetres;
    // Hero stands right on top of Nubby's spawn position
    const overlapping: readonly Player[] = [
      { slot: 1, x: initial.x, z: initial.z, dodgeTicks: 0 },
    ];
    const step = stepNubby(initial, { players: overlapping, bounds: ROOM_BOUNDS });
    const dist = Math.hypot(
      step.state.x - overlapping[0].x,
      step.state.z - overlapping[0].z,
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

  test("sits near the ore without blocking the swing while a hero mines, and stands after", () => {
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
    for (let tick = 0; tick <= totalSwing + 5; tick++) {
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
    // After the swing ends, Nubby stands up (no longer sitting)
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
      hitId: coin.id,
      amount: nubby.coinDropValue,
      reason: "nubby_coin",
      position: { x: coin.x, z: coin.z },
    });
    expect(pick2.state.coins).toHaveLength(0);

    // Exact distance tie -> lower slot (Slot 1) picks it up!
    const tiePlayers: readonly Player[] = [
      { slot: 2, x: coin.x + 0.3, z: coin.z, dodgeTicks: 0 },
      { slot: 1, x: coin.x - 0.3, z: coin.z, dodgeTicks: 0 },
    ];
    const pickTie = stepNubby(state, { players: tiePlayers, bounds: ROOM_BOUNDS });
    expect(pickTie.events).toContainEqual(
      expect.objectContaining({ type: "goldGained", slot: 1, hitId: coin.id }),
    );

    // Part B: Coin cap (maxFloorCoins = 24) and expiry
    const fastCoins = readNubby({
      ...nubby,
      coinWalkDropTicks: 2,
      coinExpiryTicks: 100,
      maxFloorCoins: 24,
    });
    let capState = createNubby(fastCoins);
    // Keep party far ahead so Nubby keeps walking and dropping coins (30 drops -> capped at 24)
    for (let t = 0; t < 62; t++) {
      const movingPlayers: readonly Player[] = [
        { slot: 1, x: capState.x, z: capState.z - 4, dodgeTicks: 0 },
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

  test("a Nubby punch on the secret slime's red side is always safeHit (never redHit, never counts as second hero) with 1 or 2 heroes", () => {
    for (const players of [
      // Case 1: Solo hero in front (-Z), Nubby behind (+Z) punching the red side
      [{ slot: 1 as const, x: 0, z: -5.5, dodgeTicks: 0 }],
      // Case 2: Two heroes (Slot 1 closer in front so slime watches Slot 1; Slot 2 farther away), Nubby punching the red side
      [
        { slot: 1 as const, x: 0, z: -5.2, dodgeTicks: 0 },
        { slot: 2 as const, x: 3.5, z: -5.2, dodgeTicks: 0 },
      ],
    ]) {
      let slimeState = createSlime();
      for (let t = 0; t <= slime.wakeTicks; t++) {
        slimeState = stepSlime(slimeState, players, [], ROOM_BOUNDS).state;
      }
      expect(slimeState.phase).toBe("idle");
      expect(slimeState.facing.z).toBeCloseTo(-1, 6); // red side is +Z

      // Put Nubby right behind the slime on the red side (+Z at z = -3.1)
      let nubbyState = { ...createNubby(), x: 0, z: -3.1 };
      let sawSafeHit = false;
      let sawRedHit = false;
      let sawExploded = false;

      for (let tick = 0; tick <= nubby.punchHitTick + 2; tick++) {
        const nStep = stepNubby(nubbyState, {
          players,
          enemies: [
            {
              id: "secret-slime",
              x: slimeState.x,
              z: slimeState.z,
              radius: slimeState.bodyRadius,
              watchedSlot: slimeState.targetSlot,
            },
          ],
          bounds: ROOM_BOUNDS,
        });
        nubbyState = nStep.state;

        const punchSegments = nStep.events
          .filter((e) => e.type === "nubbyPunch")
          .map((e) => e.segment);

        const sStep = stepSlime(
          slimeState,
          players,
          punchSegments,
          ROOM_BOUNDS,
        );
        slimeState = sStep.state;
        for (const ev of sStep.events) {
          if (ev.type === "safeHit") sawSafeHit = true;
          if (ev.type === "redHit") sawRedHit = true;
          if (ev.type === "exploded") sawExploded = true;
        }
      }

      expect(sawSafeHit).toBe(true);
      expect(sawRedHit).toBe(false);
      expect(sawExploded).toBe(false);
      expect(slimeState.exploded).toBe(false);
    }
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
