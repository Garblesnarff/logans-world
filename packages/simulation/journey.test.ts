import { describe, expect, test } from "bun:test";
import { journey, readJourney } from "@logans-world/content";
import {
  ARRIVAL_PAD_SPOT,
  bossBeaten,
  createJourney,
  fromSave,
  getJourneyLeader,
  isPortalAwake,
  replayJourney,
  resetJourney,
  stepJourney,
  toSave,
  type JourneyConfig,
  type JourneyEvent,
  type JourneyState,
  type JourneyTickInput,
} from "./src/journey";

function walkToPortalRoom(
  initial: JourneyState,
  config: JourneyConfig = journey,
): JourneyState {
  let state = initial;
  for (const nextPlace of ["road", "stairs", config.portalRoomPlace]) {
    state = stepJourney(state, { moveToPlace: nextPlace }, config).state;
  }
  return state;
}

function holdPortal(
  initial: JourneyState,
  portalId: string,
  ticks: number,
  config: JourneyConfig = journey,
) {
  let state = initial;
  const events: JourneyEvent[] = [];
  for (let t = 0; t < ticks; t++) {
    const step = stepJourney(
      state,
      { standingOn: { 1: portalId, 2: portalId } },
      config,
    );
    state = step.state;
    events.push(...step.events);
  }
  return { state, events };
}

describe("journey.json content validation", () => {
  test("loads and freezes packages/content/data/journey.json with all 11 places", () => {
    expect(Object.isFrozen(journey)).toBe(true);
    expect(journey.version).toBe(1);
    expect(journey.saveVersion).toBe(1);
    expect(journey.places.map((p) => p.id)).toEqual([
      "hut",
      "road",
      "stairs",
      "portalRoom",
      "treeDungeon",
      "marsDungeon",
      "iceDungeon",
      "raid",
      "deep1",
      "deep2",
      "deep3",
    ]);
    expect(journey.soloBossIds).toEqual(["tree", "mars", "ice"]);
  });

  test("rejects invalid journey balance records", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...journey, version: 2 },
      { ...journey, extra: true },
      { ...journey, saveVersion: 0 },
      { ...journey, startPlace: "missing" },
      { ...journey, homePlace: "missing" },
      { ...journey, leaderRule: "random" },
      { ...journey, homeTrigger: "instant" },
      { ...journey, portalHoldTicks: 0 },
      { ...journey, homeHoldTicks: 0 },
      { ...journey, maxHealthPips: 0 },
      { ...journey, soloBossIds: [] },
      { ...journey, soloBossIds: ["tree", "tree"] },
      { ...journey, soloBossIds: ["tree", "raid"] },
      {
        ...journey,
        places: [{ id: "hut", links: ["nowhere"] }],
      },
      {
        ...journey,
        portals: [
          {
            id: "p1",
            fromPlace: "portalRoom",
            toPlace: "unknown",
            requires: "always",
          },
        ],
      },
    ];

    for (const bad of invalidInputs) {
      expect(() => readJourney(bad)).toThrow();
    }
  });
});

describe("createJourney, stepJourney, bossBeaten, toSave, and fromSave", () => {
  test("leader rule: golden pickaxe holder leads; without pickaxe lower slot (1) leads; take_turns rule works via data", () => {
    let state = createJourney();
    // Nobody holds pickaxe -> lower slot (1) leads
    expect(state.pickaxeHolder).toBeNull();
    expect(state.leader).toBe(1);
    expect(getJourneyLeader(state)).toBe(1);

    // Give golden pickaxe to Slot 2 -> Slot 2 leads
    state = stepJourney(state, { pickaxeHolder: 2 }).state;
    expect(state.leader).toBe(2);
    expect(getJourneyLeader(state)).toBe(2);

    // Give golden pickaxe to Slot 1 -> Slot 1 leads
    state = stepJourney(state, { pickaxeHolder: 1 }).state;
    expect(state.leader).toBe(1);

    // Remove pickaxe -> falls back to lower slot (1)
    state = stepJourney(state, { pickaxeHolder: null }).state;
    expect(state.leader).toBe(1);

    // Data-driven alternate leaderRule ("take_turns") alternates leader after portal entry
    const turnsConfig = readJourney({
      ...journey,
      leaderRule: "take_turns",
      portalHoldTicks: 2,
    });
    let turnState = walkToPortalRoom(createJourney(turnsConfig), turnsConfig);
    expect(turnState.leader).toBe(1);
    const entered = holdPortal(turnState, "portal-tree", 2, turnsConfig);
    expect(entered.state.place).toBe("treeDungeon");
    expect(entered.state.leader).toBe(2);
  });

  test("a portal needs both heroes (leader chooses, both hold for portalHoldTicks, stepping off resets)", () => {
    let state = walkToPortalRoom(
      stepJourney(createJourney(), { pickaxeHolder: 2 }).state,
    );
    expect(state.place).toBe("portalRoom");
    expect(state.leader).toBe(2);

    // Non-leader (Slot 1) standing alone cannot choose or enter a portal
    const nonLeaderOnly = stepJourney(state, {
      standingOn: { 1: "portal-tree", 2: null },
    });
    expect(nonLeaderOnly.state.chosenPortalId).toBeNull();
    expect(nonLeaderOnly.events).toEqual([]);

    // Leader (Slot 2) standing alone emits portalChosen once, but never enters
    const leaderOnlyEvents: JourneyEvent[] = [];
    for (let t = 0; t < journey.portalHoldTicks + 5; t++) {
      const step = stepJourney(state, {
        standingOn: { 1: null, 2: "portal-tree" },
      });
      state = step.state;
      leaderOnlyEvents.push(...step.events);
    }
    expect(leaderOnlyEvents.filter((e) => e.type === "portalChosen")).toHaveLength(1);
    expect(leaderOnlyEvents[0]).toEqual({
      type: "portalChosen",
      portalId: "portal-tree",
      toPlace: "treeDungeon",
      chosenBy: 2,
    });
    expect(leaderOnlyEvents.filter((e) => e.type === "portalEntered")).toEqual([]);
    expect(state.place).toBe("portalRoom");

    // Both hold for portalHoldTicks - 1, then partner steps off -> hold resets to 0
    state = holdPortal(state, "portal-tree", journey.portalHoldTicks - 1).state;
    expect(state.place).toBe("portalRoom");
    expect(state.portalHoldTicks).toBe(journey.portalHoldTicks - 1);
    state = stepJourney(state, {
      standingOn: { 1: null, 2: "portal-tree" },
    }).state;
    expect(state.portalHoldTicks).toBe(0);

    // Both hold for full portalHoldTicks -> enters treeDungeon and emits portalEntered
    const entered = holdPortal(state, "portal-tree", journey.portalHoldTicks);
    expect(entered.state.place).toBe("treeDungeon");
    expect(entered.events).toContainEqual({
      type: "portalEntered",
      portalId: "portal-tree",
      fromPlace: "portalRoom",
      toPlace: "treeDungeon",
      leader: 2,
    });
  });

  test("a sleeping portal cannot be entered even when both heroes stand on it", () => {
    const state = walkToPortalRoom(createJourney());
    expect(isPortalAwake(state, "portal-raid")).toBe(false);
    expect(isPortalAwake(state, "portal-secret-door")).toBe(false);

    const raidAttempt = holdPortal(state, "portal-raid", journey.portalHoldTicks + 10);
    expect(raidAttempt.state.place).toBe("portalRoom");
    expect(raidAttempt.events).toEqual([]);

    const doorAttempt = holdPortal(
      state,
      "portal-secret-door",
      journey.portalHoldTicks + 10,
    );
    expect(doorAttempt.state.place).toBe("portalRoom");
    expect(doorAttempt.events).toEqual([]);
  });

  test("the raid wakes only after all three solo bosses are beaten, and the secret door opens once after the raid", () => {
    let state = walkToPortalRoom(createJourney());

    // Beat 1st and 2nd solo bosses -> raid stays asleep
    state = bossBeaten(state, "tree").state;
    expect(state.raidAwake).toBe(false);
    expect(isPortalAwake(state, "portal-raid")).toBe(false);

    state = bossBeaten(state, "mars").state;
    expect(state.raidAwake).toBe(false);
    expect(isPortalAwake(state, "portal-raid")).toBe(false);

    // Beat 3rd solo boss -> raid wakes and emits raidAwake once
    const third = bossBeaten(state, "ice");
    state = third.state;
    expect(state.raidAwake).toBe(true);
    expect(isPortalAwake(state, "portal-raid")).toBe(true);
    expect(third.events).toContainEqual({ type: "raidAwake" });
    expect(state.secretDoorOpen).toBe(false);

    // Enter raid portal now that it is awake
    const enteredRaid = holdPortal(state, "portal-raid", journey.portalHoldTicks);
    state = enteredRaid.state;
    expect(state.place).toBe("raid");

    // Beat raid -> emits secretDoorOpened once and wakes portal-secret-door
    const raidWin = bossBeaten(state, "raid");
    state = raidWin.state;
    expect(state.secretDoorOpen).toBe(true);
    expect(isPortalAwake(state, "portal-secret-door")).toBe(true);
    expect(raidWin.events.filter((e) => e.type === "secretDoorOpened")).toEqual([
      { type: "secretDoorOpened", toPlace: "deep1" },
    ]);

    // Beating raid again does NOT emit a second secretDoorOpened
    const raidRematch = bossBeaten(state, "raid");
    expect(
      raidRematch.events.filter((e) => e.type === "secretDoorOpened"),
    ).toEqual([]);

    // Return to portalRoom, enter secret door to deep1, and descend deep1 -> deep2 -> deep3
    state = stepJourney(state, { moveToPlace: "portalRoom" }).state;
    state = holdPortal(state, "portal-secret-door", journey.portalHoldTicks).state;
    expect(state.place).toBe("deep1");
    state = stepJourney(state, { moveToPlace: "deep2" }).state;
    expect(state.place).toBe("deep2");
    state = stepJourney(state, { moveToPlace: "deep3" }).state;
    expect(state.place).toBe("deep3");
  });

  test("returning home heals and revives knocked-out heroes once per visit, and keeps gold, silver, pickaxe, and beaten bosses", () => {
    // Initial hut visit emits healed once, then never again while staying at hut
    let state = createJourney();
    const visit1 = stepJourney(state, {});
    state = visit1.state;
    expect(visit1.events).toEqual([
      { type: "healed", visit: 1, revivedSlots: [] },
    ]);
    const stayAtHut = stepJourney(state, {});
    state = stayAtHut.state;
    expect(stayAtHut.events).toEqual([]);

    // Go out to treeDungeon, earn gold + silver, get pickaxe, beat tree, take damage & KO Slot 2
    state = walkToPortalRoom(state);
    state = holdPortal(state, "portal-tree", journey.portalHoldTicks).state;
    state = stepJourney(state, {
      pickaxeHolder: 2,
      goldDelta: 65,
      silverDelta: 40,
      bossesBeaten: ["tree"],
      damageBySlot: { 1: 2, 2: journey.maxHealthPips },
    }).state;
    expect(state.heroes[1].health).toBe(journey.maxHealthPips - 2);
    expect(state.heroes[2].health).toBe(0);
    expect(state.heroes[2].knockedOut).toBe(true);
    expect(state.beatenBossesThisRun).toEqual(["tree"]);
    expect(state.beatenBossesForever).toEqual(["tree"]);

    // Hold both heroes on arrival_pad for homeHoldTicks -> returns home, heals + revives Slot 2 once
    const homeEvents: JourneyEvent[] = [];
    for (let t = 0; t < journey.homeHoldTicks; t++) {
      const step = stepJourney(state, {
        standingOn: { 1: ARRIVAL_PAD_SPOT, 2: ARRIVAL_PAD_SPOT },
      });
      state = step.state;
      homeEvents.push(...step.events);
    }

    expect(state.place).toBe("hut");
    expect(state.hutVisitCount).toBe(2);
    expect(state.heroes[1]).toEqual({
      slot: 1,
      health: journey.maxHealthPips,
      knockedOut: false,
    });
    expect(state.heroes[2]).toEqual({
      slot: 2,
      health: journey.maxHealthPips,
      knockedOut: false,
    });
    expect(homeEvents.filter((e) => e.type === "healed")).toEqual([
      { type: "healed", visit: 2, revivedSlots: [2] },
    ]);

    // Staying at hut does not emit a second healed event on visit 2
    const extraStay = stepJourney(state, {});
    expect(extraStay.events.filter((e) => e.type === "healed")).toEqual([]);

    // Run persistence: gold, silver, pickaxe, and beatenBossesForever stay; beatenBossesThisRun resets
    expect(state.gold).toBe(65);
    expect(state.silver).toBe(40);
    expect(state.pickaxeHolder).toBe(2);
    expect(state.beatenBossesForever).toEqual(["tree"]);
    expect(state.beatenBossesThisRun).toEqual([]);
  });

  test("toSave produces versioned plain JSON, fromSave restores identical state, and wrong versions are rejected", () => {
    let state = walkToPortalRoom(createJourney());
    state = stepJourney(state, {
      pickaxeHolder: 2,
      goldDelta: 120,
      silverDelta: 55,
      bossesBeaten: ["tree", "mars", "ice", "raid"],
      damageBySlot: { 1: 3 },
    }).state;

    const saveObj = toSave(state);
    expect(saveObj.version).toBe(journey.saveVersion);
    const jsonString = JSON.stringify(saveObj);
    const restored = fromSave(jsonString);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.state).toEqual(state);
    }

    // Wrong save version is rejected with a clear reason
    const wrongVersion = fromSave({ ...saveObj, version: 99 });
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.reason).toContain("unsupported_save_version");
    }

    // Unknown place and malformed JSON are rejected
    expect(fromSave({ ...saveObj, place: "moon" }).ok).toBe(false);
    expect(fromSave("{bad json").ok).toBe(false);
    expect(fromSave(null).ok).toBe(false);
  });

  test("resetJourney, replayJourney, and immutability on frozen inputs", () => {
    const initial = createJourney();
    const ticks: JourneyTickInput[] = [
      { pickaxeHolder: 2, goldDelta: 10 },
      { moveToPlace: "road" },
      { moveToPlace: "stairs" },
      { moveToPlace: "portalRoom" },
      { bossesBeaten: ["tree"] },
      { returnHome: true },
    ];

    let live = initial;
    const liveEvents: JourneyEvent[] = [];
    for (const tick of ticks) {
      const step = stepJourney(live, tick);
      live = step.state;
      liveEvents.push(...step.events);
    }

    const replayed = replayJourney(ticks);
    expect(replayed.state).toEqual(live);
    expect(replayed.events).toEqual(liveEvents);
    expect(resetJourney()).toEqual(initial);

    // Immutability check on frozen state and input
    const frozenState = Object.freeze({
      ...initial,
      heroes: Object.freeze({
        1: Object.freeze({ ...initial.heroes[1] }),
        2: Object.freeze({ ...initial.heroes[2] }),
      }),
      beatenBossesThisRun: Object.freeze([...initial.beatenBossesThisRun]),
      beatenBossesForever: Object.freeze([...initial.beatenBossesForever]),
    });
    const frozenInput: JourneyTickInput = Object.freeze({
      pickaxeHolder: 2 as const,
      goldDelta: 15,
      moveToPlace: "road",
    });
    const next = stepJourney(frozenState, frozenInput);
    expect(next.state).not.toBe(frozenState);
    expect(frozenState.place).toBe("hut");
    expect(frozenState.gold).toBe(0);
  });

  test("an alternate validated data profile with two bosses wakes the raid after two bosses without a code change", () => {
    const twoBossConfig = readJourney({
      ...journey,
      soloBossIds: ["tree", "ice"],
      portalHoldTicks: 2,
      portals: journey.portals.filter((p) => p.id !== "portal-mars"),
    });

    let state = walkToPortalRoom(createJourney(twoBossConfig), twoBossConfig);
    expect(state.raidAwake).toBe(false);

    state = bossBeaten(state, "tree", twoBossConfig).state;
    expect(state.raidAwake).toBe(false);

    const second = bossBeaten(state, "ice", twoBossConfig);
    state = second.state;
    expect(state.raidAwake).toBe(true);
    expect(isPortalAwake(state, "portal-raid", twoBossConfig)).toBe(true);
    expect(second.events).toContainEqual({ type: "raidAwake" });

    // Enter raid and beat it -> secret door opens
    state = holdPortal(state, "portal-raid", 2, twoBossConfig).state;
    expect(state.place).toBe("raid");
    const win = bossBeaten(state, "raid", twoBossConfig);
    expect(win.state.secretDoorOpen).toBe(true);
    expect(win.events).toContainEqual({
      type: "secretDoorOpened",
      toPlace: "deep1",
    });
  });
});
