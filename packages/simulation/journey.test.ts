import { describe, expect, test } from "bun:test";
import { journey, readJourney } from "@logans-world/content";
import {
  ARRIVAL_PAD_SPOT,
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
  test("loads and freezes packages/content/data/journey.json with portalRoom linked only to stairs by walking", () => {
    expect(Object.isFrozen(journey)).toBe(true);
    expect(journey.version).toBe(1);
    expect(journey.saveVersion).toBe(1);
    expect(journey.soloPortalAllowed).toBe(true);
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
    const portalRoom = journey.places.find((p) => p.id === "portalRoom");
    expect(portalRoom?.links).toEqual(["stairs"]);
    expect(journey.soloBossIds).toEqual(["tree", "mars", "ice"]);
  });

  test("rejects invalid journey records (duplicate portal link, no way home, two portals to one place, missing raid portal, dead resetOnHome fields)", () => {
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
      { ...journey, soloPortalAllowed: "yes" },
      { ...journey, homeTrigger: "instant" },
      { ...journey, portalHoldTicks: 0 },
      { ...journey, homeHoldTicks: 0 },
      { ...journey, maxHealthPips: 0 },
      { ...journey, soloBossIds: [] },
      { ...journey, soloBossIds: ["tree", "tree"] },
      { ...journey, soloBossIds: ["tree", "raid"] },
      // Walking link duplicates a portal (portalRoom -> raid)
      {
        ...journey,
        places: journey.places.map((p) =>
          p.id === "portalRoom" ? { id: "portalRoom", links: ["stairs", "raid"] } : p,
        ),
      },
      // Place with no way home (dead-end trap)
      {
        ...journey,
        places: [...journey.places, { id: "trap", links: [] }],
      },
      // Two portals to one destination place
      {
        ...journey,
        portals: [
          ...journey.portals,
          {
            id: "portal-tree-2",
            fromPlace: "stairs",
            toPlace: "treeDungeon",
            requires: "always",
          },
        ],
      },
      // Multiple solo bosses with no raid portal
      {
        ...journey,
        portals: journey.portals.filter((p) => p.requires !== "all_solo_bosses"),
      },
      // Removed dead resetOnHome fields rejected
      {
        ...journey,
        resetOnHome: { runBosses: true, portalHold: true, homeHold: true },
      },
    ];

    for (const bad of invalidInputs) {
      expect(() => readJourney(bad)).toThrow();
    }
  });
});

describe("createJourney, stepJourney, toSave, and fromSave", () => {
  test("leader rule: golden pickaxe holder leads; without pickaxe lower slot (1) leads; take_turns rule works via data", () => {
    let state = createJourney();
    expect(state.pickaxeHolder).toBeNull();
    expect(state.leader).toBe(1);
    expect(getJourneyLeader(state)).toBe(1);

    state = stepJourney(state, { pickaxeHolder: 2 }).state;
    expect(state.leader).toBe(2);
    expect(getJourneyLeader(state)).toBe(2);

    state = stepJourney(state, { pickaxeHolder: 1 }).state;
    expect(state.leader).toBe(1);

    state = stepJourney(state, { pickaxeHolder: null }).state;
    expect(state.leader).toBe(1);

    const turnsConfig = readJourney({
      ...journey,
      leaderRule: "take_turns",
      portalHoldTicks: 2,
    });
    const turnState = walkToPortalRoom(createJourney(turnsConfig), turnsConfig);
    expect(turnState.leader).toBe(1);
    const entered = holdPortal(turnState, "portal-tree", 2, turnsConfig);
    expect(entered.state.place).toBe("treeDungeon");
    expect(entered.state.leader).toBe(2);
  });

  test("blocker 1: portals cannot be walked around from portalRoom", () => {
    const atPortals = walkToPortalRoom(createJourney());
    expect(atPortals.place).toBe("portalRoom");
    for (const blocked of ["treeDungeon", "marsDungeon", "iceDungeon", "raid", "deep1"]) {
      const attempt = stepJourney(atPortals, { moveToPlace: blocked });
      expect(attempt.state.place).toBe("portalRoom");
      expect(attempt.events).toEqual([]);
    }
    // Walking back up to stairs still works
    const backStairs = stepJourney(atPortals, { moveToPlace: "stairs" });
    expect(backStairs.state.place).toBe("stairs");
  });

  test("a portal needs both heroes on their feet (leader chooses, both hold, stepping off resets, KO blocks, solo session allowed by data)", () => {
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

    // Leader (Slot 2) standing alone in a 2-hero session emits portalChosen once, never enters
    const leaderOnlyEvents: JourneyEvent[] = [];
    for (let t = 0; t < journey.portalHoldTicks + 5; t++) {
      const step = stepJourney(state, {
        standingOn: { 1: null, 2: "portal-tree" },
      });
      state = step.state;
      leaderOnlyEvents.push(...step.events);
    }
    expect(leaderOnlyEvents.filter((e) => e.type === "portalChosen")).toHaveLength(1);
    expect(leaderOnlyEvents.filter((e) => e.type === "portalEntered")).toEqual([]);
    expect(state.place).toBe("portalRoom");

    // Knocked-out partner cannot hold a portal
    const koPartner = stepJourney(state, {
      damageBySlot: { 1: journey.maxHealthPips },
      standingOn: { 1: "portal-tree", 2: "portal-tree" },
    });
    expect(koPartner.state.heroes[1].knockedOut).toBe(true);
    expect(koPartner.state.portalHoldTicks).toBe(0);
    const koHold = holdPortal(koPartner.state, "portal-tree", journey.portalHoldTicks + 5);
    expect(koHold.state.place).toBe("portalRoom");

    // Knocked-out leader cannot choose or hold a portal
    const koLeader = stepJourney(state, {
      damageBySlot: { 2: journey.maxHealthPips },
      standingOn: { 1: "portal-tree", 2: "portal-tree" },
    });
    expect(koLeader.state.chosenPortalId).toBeNull();
    expect(koLeader.state.portalHoldTicks).toBe(0);

    // One-player session opens a portal for one hero on their feet when soloPortalAllowed is true
    let soloState = walkToPortalRoom(createJourney());
    for (let t = 0; t < journey.portalHoldTicks; t++) {
      soloState = stepJourney(soloState, {
        sessionHeroCount: 1,
        standingOn: { 1: "portal-tree", 2: null },
      }).state;
    }
    expect(soloState.place).toBe("treeDungeon");

    // Alternate data profile with soloPortalAllowed: false blocks single-hero entry
    const noSoloCfg = readJourney({ ...journey, soloPortalAllowed: false });
    let blockedSolo = walkToPortalRoom(createJourney(noSoloCfg), noSoloCfg);
    for (let t = 0; t < noSoloCfg.portalHoldTicks + 5; t++) {
      blockedSolo = stepJourney(
        blockedSolo,
        { sessionHeroCount: 1, standingOn: { 1: "portal-tree", 2: null } },
        noSoloCfg,
      ).state;
    }
    expect(blockedSolo.place).toBe("portalRoom");

    // Both heroes on their feet hold for full portalHoldTicks -> enters treeDungeon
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

  test("blocker 2 & unknown bosses: raid wakes after all 3 solo bosses, secret door needs raid awake AND party in raid, unknown boss rejected, boss report does not reset active hold", () => {
    // Beating raid on a fresh journey (not awake, not in raid) is rejected and never opens secret door
    const earlyRaid = stepJourney(createJourney(), { bossesBeaten: ["raid"] });
    expect(earlyRaid.state.secretDoorOpen).toBe(false);
    expect(earlyRaid.events).toContainEqual({
      type: "bossRejected",
      bossId: "raid",
      reason: "raid_not_awake",
    });

    // Unknown boss id is rejected and never recorded
    const unknown = stepJourney(createJourney(), { bossesBeaten: ["bogus-boss"] });
    expect(unknown.state.beatenBossesThisRun).toEqual([]);
    expect(unknown.state.beatenBossesForever).toEqual([]);
    expect(unknown.events).toContainEqual({
      type: "bossRejected",
      bossId: "bogus-boss",
      reason: "unknown_boss",
    });

    let state = walkToPortalRoom(createJourney());
    // Beat 1st and 2nd solo bosses -> raid still asleep
    state = stepJourney(state, { bossesBeaten: ["tree", "mars"] }).state;
    expect(state.raidAwake).toBe(false);

    // Beat 3rd solo boss while holding portal-tree -> wakes raid AND does NOT reset the hold in progress!
    state = holdPortal(state, "portal-tree", 5).state;
    expect(state.portalHoldTicks).toBe(5);
    const third = stepJourney(state, {
      bossesBeaten: ["ice"],
      standingOn: { 1: "portal-tree", 2: "portal-tree" },
    });
    state = third.state;
    expect(state.raidAwake).toBe(true);
    expect(state.portalHoldTicks).toBe(6);
    expect(third.events).toContainEqual({ type: "raidAwake" });

    // Even with raidAwake === true, beating "raid" while still in portalRoom is rejected!
    const wrongPlaceRaid = stepJourney(state, { bossesBeaten: ["raid"] });
    expect(wrongPlaceRaid.state.secretDoorOpen).toBe(false);
    expect(wrongPlaceRaid.events).toContainEqual({
      type: "bossRejected",
      bossId: "raid",
      reason: "not_in_raid_place",
    });

    // Enter raid portal, then beat raid -> emits secretDoorOpened once!
    state = holdPortal(state, "portal-raid", journey.portalHoldTicks).state;
    expect(state.place).toBe("raid");
    const raidWin = stepJourney(state, { bossesBeaten: ["raid"] });
    state = raidWin.state;
    expect(state.secretDoorOpen).toBe(true);
    expect(raidWin.events.filter((e) => e.type === "secretDoorOpened")).toEqual([
      { type: "secretDoorOpened", toPlace: "deep1" },
    ]);

    // Beating raid again does NOT emit a second secretDoorOpened
    const raidRematch = stepJourney(state, { bossesBeaten: ["raid"] });
    expect(
      raidRematch.events.filter((e) => e.type === "secretDoorOpened"),
    ).toEqual([]);

    // Return to portalRoom, enter secret door to deep1, descend deep1 -> deep2 -> deep3
    state = stepJourney(state, { moveToPlace: "portalRoom" }).state;
    state = holdPortal(state, "portal-secret-door", journey.portalHoldTicks).state;
    expect(state.place).toBe("deep1");
    state = stepJourney(state, { moveToPlace: "deep2" }).state;
    expect(state.place).toBe("deep2");
    state = stepJourney(state, { moveToPlace: "deep3" }).state;
    expect(state.place).toBe("deep3");
  });

  test("returning home heals and revives knocked-out heroes once per visit, and keeps gold, silver, pickaxe, and beaten bosses", () => {
    let state = createJourney();
    const visit1 = stepJourney(state, {});
    state = visit1.state;
    expect(visit1.events).toEqual([
      { type: "healed", visit: 1, revivedSlots: [] },
    ]);
    expect(stepJourney(state, {}).events).toEqual([]);

    state = walkToPortalRoom(state);
    state = holdPortal(state, "portal-tree", journey.portalHoldTicks).state;
    state = stepJourney(state, {
      pickaxeHolder: 2,
      goldDelta: 65,
      silverDelta: 40,
      bossesBeaten: ["tree"],
      damageBySlot: { 1: 2, 2: journey.maxHealthPips },
    }).state;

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
    expect(stepJourney(state, {}).events.filter((e) => e.type === "healed")).toEqual([]);
    expect(state.gold).toBe(65);
    expect(state.silver).toBe(40);
    expect(state.pickaxeHolder).toBe(2);
    expect(state.beatenBossesForever).toEqual(["tree"]);
    expect(state.beatenBossesThisRun).toEqual([]);
  });

  test("blocker 3, blocker 4 & save decisions: fromSave never throws, clamps gold/silver at MAX_SAFE_INTEGER, resets holds on restore, and rejects open door without beaten raid or unknown boss ids", () => {
    // Blocker 3: hostile version object with non-callable toString must not throw
    const hostile = fromSave('{"version":{"toString":1}}');
    expect(hostile.ok).toBe(false);
    if (!hostile.ok) {
      expect(hostile.reason).toContain("unsupported_save_version");
    }

    // Blocker 4: gold and silver clamp to MAX_SAFE_INTEGER so every state saves and loads
    let rich = createJourney();
    rich = stepJourney(rich, {
      goldDelta: Number.MAX_SAFE_INTEGER,
      silverDelta: Number.MAX_SAFE_INTEGER,
    }).state;
    rich = stepJourney(rich, { goldDelta: 10, silverDelta: 10 }).state;
    expect(rich.gold).toBe(Number.MAX_SAFE_INTEGER);
    expect(rich.silver).toBe(Number.MAX_SAFE_INTEGER);
    const richRestore = fromSave(JSON.stringify(toSave(rich)));
    expect(richRestore.ok).toBe(true);
    if (richRestore.ok) {
      expect(richRestore.state.gold).toBe(Number.MAX_SAFE_INTEGER);
      expect(richRestore.state.silver).toBe(Number.MAX_SAFE_INTEGER);
    }

    // Save in the middle of a portal hold -> restore starts holds at 0
    let midHold = walkToPortalRoom(createJourney());
    midHold = holdPortal(midHold, "portal-tree", 10).state;
    expect(midHold.portalHoldTicks).toBe(10);
    expect(midHold.chosenPortalId).toBe("portal-tree");
    const restoredHold = fromSave(toSave(midHold));
    expect(restoredHold.ok).toBe(true);
    if (restoredHold.ok) {
      expect(restoredHold.state.portalHoldTicks).toBe(0);
      expect(restoredHold.state.homeHoldTicks).toBe(0);
      expect(restoredHold.state.chosenPortalId).toBeNull();
    }

    // Reject open secret door with no beaten bosses
    const baseSave = toSave(createJourney());
    const forgedDoor = fromSave({ ...baseSave, secretDoorOpen: true });
    expect(forgedDoor.ok).toBe(false);
    if (!forgedDoor.ok) {
      expect(forgedDoor.reason).toBe("secret_door_requires_beaten_raid");
    }

    // Reject unknown boss ids in save
    const unknownBossSave = fromSave({
      ...baseSave,
      beatenBossesForever: ["tree", "not-a-boss"],
    });
    expect(unknownBossSave.ok).toBe(false);
    if (!unknownBossSave.ok) {
      expect(unknownBossSave.reason).toBe("unknown_boss_id");
    }

    // Wrong version, unknown place, malformed JSON
    expect(fromSave({ ...baseSave, version: 99 }).ok).toBe(false);
    expect(fromSave({ ...baseSave, place: "moon" }).ok).toBe(false);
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

    state = stepJourney(state, { bossesBeaten: ["tree"] }, twoBossConfig).state;
    expect(state.raidAwake).toBe(false);

    const second = stepJourney(state, { bossesBeaten: ["ice"] }, twoBossConfig);
    state = second.state;
    expect(state.raidAwake).toBe(true);
    expect(isPortalAwake(state, "portal-raid", twoBossConfig)).toBe(true);
    expect(second.events).toContainEqual({ type: "raidAwake" });

    state = holdPortal(state, "portal-raid", 2, twoBossConfig).state;
    expect(state.place).toBe("raid");
    const win = stepJourney(state, { bossesBeaten: ["raid"] }, twoBossConfig);
    expect(win.state.secretDoorOpen).toBe(true);
    expect(win.events).toContainEqual({
      type: "secretDoorOpened",
      toPlace: "deep1",
    });
  });
});
