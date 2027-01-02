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
  resolveSplitPartyPlace,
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
      carriedSlots: [],
      arrivalSpots: { 1: "treeDungeon:arrival:1", 2: "treeDungeon:arrival:2" },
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

    // Return to portalRoom via return portal, re-arm by stepping off, enter secret door to deep1, descend deep1 -> deep2 -> deep3
    state = holdPortal(state, "portal-raid-back", journey.portalHoldTicks).state;
    expect(state.place).toBe("portalRoom");
    state = stepJourney(state, { standingOn: { 1: null, 2: null } }).state;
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
      places: journey.places.filter((p) => p.id !== "marsDungeon"),
      portals: journey.portals.filter(
        (p) => p.id !== "portal-mars" && p.id !== "portal-mars-back",
      ),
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

describe("issue #150 follow-ups and journey rules moved from view", () => {
  test("item 1a & rule 3: lone player in slot 2 without pickaxe leads and enters portal with activeSlots: [2]", () => {
    let state = walkToPortalRoom(createJourney());
    expect(state.pickaxeHolder).toBeNull();
    const events: JourneyEvent[] = [];
    for (let t = 0; t < journey.portalHoldTicks; t++) {
      const step = stepJourney(state, {
        activeSlots: [2],
        sessionHeroCount: 1,
        standingOn: { 2: "portal-tree" },
      });
      state = step.state;
      events.push(...step.events);
    }
    expect(state.place).toBe("treeDungeon");
    expect(state.leader).toBe(2);
    expect(events).toContainEqual({
      type: "portalEntered",
      portalId: "portal-tree",
      fromPlace: "portalRoom",
      toPlace: "treeDungeon",
      leader: 2,
      carriedSlots: [1],
      arrivalSpots: { 1: "treeDungeon:arrival:1", 2: "treeDungeon:arrival:2" },
    });
  });

  test("item 1b: lone player in slot 1 under take_turns is never stuck on a second portal or the home pad", () => {
    const turnsCfg = readJourney({
      ...journey,
      leaderRule: "take_turns",
      portalHoldTicks: 2,
      homeHoldTicks: 2,
    });
    let state = walkToPortalRoom(createJourney(turnsCfg), turnsCfg);

    // First portal: portal-tree -> treeDungeon
    for (let t = 0; t < 2; t++) {
      state = stepJourney(
        state,
        { activeSlots: [1], sessionHeroCount: 1, standingOn: { 1: "portal-tree" } },
        turnsCfg,
      ).state;
    }
    expect(state.place).toBe("treeDungeon");
    expect(state.leader).toBe(1);

    // Step off to re-arm, then take return portal back to portalRoom
    state = stepJourney(
      state,
      { activeSlots: [1], sessionHeroCount: 1, standingOn: { 1: null } },
      turnsCfg,
    ).state;
    for (let t = 0; t < 2; t++) {
      state = stepJourney(
        state,
        { activeSlots: [1], sessionHeroCount: 1, standingOn: { 1: "portal-tree-back" } },
        turnsCfg,
      ).state;
    }
    expect(state.place).toBe("portalRoom");
    expect(state.leader).toBe(1);

    // Step off to re-arm, then enter a second outgoing portal (portal-ice)
    state = stepJourney(
      state,
      { activeSlots: [1], sessionHeroCount: 1, standingOn: { 1: null } },
      turnsCfg,
    ).state;
    for (let t = 0; t < 2; t++) {
      state = stepJourney(
        state,
        { activeSlots: [1], sessionHeroCount: 1, standingOn: { 1: "portal-ice" } },
        turnsCfg,
      ).state;
    }
    expect(state.place).toBe("iceDungeon");

    // Return home via arrival pad with lone hero in slot 1
    for (let t = 0; t < 2; t++) {
      state = stepJourney(
        state,
        { activeSlots: [1], sessionHeroCount: 1, standingOn: { 1: ARRIVAL_PAD_SPOT } },
        turnsCfg,
      ).state;
    }
    expect(state.place).toBe("hut");
  });

  test("item 2: keepAcrossRuns.beatenBossesForever: false resets secretDoorOpen on going home so toSave always loads", () => {
    const resetBossesCfg = readJourney({
      ...journey,
      portalHoldTicks: 2,
      keepAcrossRuns: {
        ...journey.keepAcrossRuns,
        beatenBossesForever: false,
      },
    });

    let state = walkToPortalRoom(createJourney(resetBossesCfg), resetBossesCfg);
    state = stepJourney(
      state,
      { bossesBeaten: ["tree", "mars", "ice"] },
      resetBossesCfg,
    ).state;
    state = holdPortal(state, "portal-raid", 2, resetBossesCfg).state;
    state = stepJourney(state, { bossesBeaten: ["raid"] }, resetBossesCfg).state;
    expect(state.secretDoorOpen).toBe(true);

    // Go home -> beatenBossesForever wipes, so secretDoorOpen must also reset to false
    state = stepJourney(state, { returnHome: true }, resetBossesCfg).state;
    expect(state.place).toBe("hut");
    expect(state.beatenBossesForever).toEqual([]);
    expect(state.raidAwake).toBe(false);
    expect(state.secretDoorOpen).toBe(false);

    const restored = fromSave(toSave(state, resetBossesCfg), resetBossesCfg);
    expect(restored.ok).toBe(true);
  });

  test("item 3: fromSave rejects unreachable places (raid while raid asleep, deep3 while door shut) and accepts them when reachable", () => {
    const baseSave = toSave(createJourney());

    const unreachableRaid = fromSave({ ...baseSave, place: "raid" });
    expect(unreachableRaid).toEqual({ ok: false, reason: "unreachable_place" });

    const unreachableDeep3 = fromSave({ ...baseSave, place: "deep3" });
    expect(unreachableDeep3).toEqual({ ok: false, reason: "unreachable_place" });

    const reachableRaid = fromSave({
      ...baseSave,
      place: "raid",
      beatenBossesForever: ["tree", "mars", "ice"],
    });
    expect(reachableRaid.ok).toBe(true);

    const reachableDeep3 = fromSave({
      ...baseSave,
      place: "deep3",
      beatenBossesForever: ["tree", "mars", "ice", "raid"],
      secretDoorOpen: true,
    });
    expect(reachableDeep3.ok).toBe(true);
  });

  test("item 4: validator requires raid portal to target raidPlace and rejects walking links bypassing portals from any place", () => {
    // Any portal with all_solo_bosses that does not target raidPlace does not count as the raid portal
    const fakeRaidPortal = {
      ...journey,
      portals: journey.portals.map((p) =>
        p.id === "portal-raid"
          ? { id: "portal-raid", fromPlace: "portalRoom", toPlace: "treeDungeon", requires: "all_solo_bosses" }
          : p.id === "portal-tree"
            ? { id: "portal-tree", fromPlace: "portalRoom", toPlace: "raid", requires: "always" }
            : p,
      ),
    };
    expect(() => readJourney(fakeRaidPortal)).toThrow(/raid portal/i);

    // Walking link stairs -> raid bypasses portal-raid
    const stairsToRaid = {
      ...journey,
      places: journey.places.map((p) =>
        p.id === "stairs" ? { id: "stairs", links: ["road", "portalRoom", "raid"] } : p,
      ),
    };
    expect(() => readJourney(stairsToRaid)).toThrow(/bypasses portal/i);

    // Walking link treeDungeon -> raid bypasses portal-raid from another dungeon
    const dungeonToRaid = {
      ...journey,
      places: journey.places.map((p) =>
        p.id === "treeDungeon" ? { id: "treeDungeon", links: ["raid"] } : p,
      ),
    };
    expect(() => readJourney(dungeonToRaid)).toThrow(/bypasses portal/i);
  });

  test("rule 1: shipped journey.json includes return portals to portalRoom, passes validator, and returns party via portal", () => {
    const returnPortals = journey.portals.filter(
      (p) => p.toPlace === journey.portalRoomPlace,
    );
    expect(returnPortals.map((p) => p.id)).toEqual([
      "portal-tree-back",
      "portal-mars-back",
      "portal-ice-back",
      "portal-raid-back",
      "portal-secret-door-back",
    ]);
    for (const rp of returnPortals) {
      expect(rp.requires).toBe("always");
      const fromSpec = journey.places.find((pl) => pl.id === rp.fromPlace);
      expect(fromSpec?.links.includes(journey.portalRoomPlace)).toBe(false);
    }

    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });
    let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    state = holdPortal(state, "portal-tree", 2, fastCfg).state;
    expect(state.place).toBe("treeDungeon");
    // Walking directly back to portalRoom is disallowed
    expect(stepJourney(state, { moveToPlace: "portalRoom" }, fastCfg).state.place).toBe("treeDungeon");
    // Step off to re-arm, then take return portal back to portalRoom
    state = stepJourney(state, { standingOn: { 1: null, 2: null } }, fastCfg).state;
    const back = holdPortal(state, "portal-tree-back", 2, fastCfg);
    expect(back.state.place).toBe("portalRoom");
    expect(back.events).toContainEqual({
      type: "portalEntered",
      portalId: "portal-tree-back",
      fromPlace: "treeDungeon",
      toPlace: "portalRoom",
      leader: 1,
      carriedSlots: [],
      arrivalSpots: { 1: "portal-tree:stand:1", 2: "portal-tree:stand:2" },
    });
  });

  test("rule 2: activeSlots decides who counts as a player and who leads (empty defaults to hero 1)", () => {
    const base = createJourney();
    const withPickaxe1 = stepJourney(base, { pickaxeHolder: 1 }).state;
    expect(getJourneyLeader(withPickaxe1, journey, [])).toBe(1);
    expect(getJourneyLeader(withPickaxe1, journey, [2])).toBe(2);
    expect(getJourneyLeader(withPickaxe1, journey, [1, 2])).toBe(1);

    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });
    let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    state = stepJourney(state, { pickaxeHolder: 1 }, fastCfg).state;

    // With activeSlots: [2], hero 2 leads even though hero 1 holds the pickaxe
    for (let t = 0; t < 2; t++) {
      state = stepJourney(
        state,
        { activeSlots: [2], standingOn: { 1: null, 2: "portal-mars" } },
        fastCfg,
      ).state;
    }
    expect(state.place).toBe("marsDungeon");
    expect(state.leader).toBe(2);

    // With activeSlots: [1, 2], hero 2 standing alone cannot enter because hero 1 holds pickaxe
    let twoHero = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    twoHero = stepJourney(twoHero, { pickaxeHolder: 1 }, fastCfg).state;
    for (let t = 0; t < 5; t++) {
      twoHero = stepJourney(
        twoHero,
        { activeSlots: [1, 2], standingOn: { 1: null, 2: "portal-mars" } },
        fastCfg,
      ).state;
    }
    expect(twoHero.place).toBe("portalRoom");
    expect(twoHero.leader).toBe(1);
  });

  test("rule 4: carry-along reports off-mat hero in carriedSlots and publishes arrivalSpots for each slot", () => {
    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });
    let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);

    // Solo hero 1 enters portal-ice -> slot 2 is carried along
    const outEvents: JourneyEvent[] = [];
    for (let t = 0; t < 2; t++) {
      const step = stepJourney(
        state,
        { activeSlots: [1], standingOn: { 1: "portal-ice", 2: null } },
        fastCfg,
      );
      state = step.state;
      outEvents.push(...step.events);
    }
    expect(outEvents).toContainEqual({
      type: "portalEntered",
      portalId: "portal-ice",
      fromPlace: "portalRoom",
      toPlace: "iceDungeon",
      leader: 1,
      carriedSlots: [2],
      arrivalSpots: { 1: "iceDungeon:arrival:1", 2: "iceDungeon:arrival:2" },
    });

    // Step off and return with both heroes on the mat -> carriedSlots is empty, arrivalSpots are portal-ice stands
    state = stepJourney(state, { standingOn: { 1: null, 2: null } }, fastCfg).state;
    const back = holdPortal(state, "portal-ice-back", 2, fastCfg);
    expect(back.events).toContainEqual({
      type: "portalEntered",
      portalId: "portal-ice-back",
      fromPlace: "iceDungeon",
      toPlace: "portalRoom",
      leader: 1,
      carriedSlots: [],
      arrivalSpots: { 1: "portal-ice:stand:1", 2: "portal-ice:stand:2" },
    });
  });

  test("rule 5: portal cannot be used again after arrival until both heroes have stepped off its mat", () => {
    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });
    let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    state = holdPortal(state, "portal-tree", 2, fastCfg).state;
    expect(state.place).toBe("treeDungeon");
    expect(state.portalRearmSlots).toEqual([1, 2]);

    // Both stay on portal-tree-back -> cannot choose or enter
    for (let t = 0; t < 6; t++) {
      state = stepJourney(
        state,
        { standingOn: { 1: "portal-tree-back", 2: "portal-tree-back" } },
        fastCfg,
      ).state;
    }
    expect(state.place).toBe("treeDungeon");
    expect(state.chosenPortalId).toBeNull();

    // Only hero 1 steps off while hero 2 remains on the mat -> still disarmed!
    state = stepJourney(
      state,
      { standingOn: { 1: null, 2: "portal-tree-back" } },
      fastCfg,
    ).state;
    expect(state.portalRearmSlots).toEqual([2]);
    for (let t = 0; t < 6; t++) {
      state = stepJourney(
        state,
        { standingOn: { 1: "portal-tree-back", 2: "portal-tree-back" } },
        fastCfg,
      ).state;
    }
    expect(state.place).toBe("treeDungeon");

    // Hero 2 steps off -> now both have stepped off, portal is re-armed
    state = stepJourney(
      state,
      { standingOn: { 1: "portal-tree-back", 2: null } },
      fastCfg,
    ).state;
    expect(state.portalRearmSlots).toEqual([]);

    // Now holding both on portal-tree-back enters back to portalRoom
    state = holdPortal(state, "portal-tree-back", 2, fastCfg).state;
    expect(state.place).toBe("portalRoom");
  });

  test("rule 6: split party place along walkPath is decided by the deepest hero", () => {
    expect(resolveSplitPartyPlace({ 1: "hut", 2: "portalRoom" })).toBe("portalRoom");
    expect(resolveSplitPartyPlace({ 1: "stairs", 2: "road" })).toBe("stairs");
    expect(resolveSplitPartyPlace({ 1: "hut", 2: "hut" })).toBe("hut");

    // Party starts at hut; hero 2 is in portalRoom while hero 1 stays at hut -> walks one place per tick to portalRoom
    let state = createJourney();
    const places: string[] = [state.place];
    for (let t = 0; t < 4; t++) {
      state = stepJourney(state, {
        heroPlaces: { 1: "hut", 2: "portalRoom" },
      }).state;
      places.push(state.place);
    }
    expect(places).toEqual(["hut", "road", "stairs", "portalRoom", "portalRoom"]);

    // When both heroes return to hut, party walks back to hut and heals on arrival
    const events: JourneyEvent[] = [];
    for (let t = 0; t < 3; t++) {
      const step = stepJourney(state, {
        heroPlaces: { 1: "hut", 2: "hut" },
      });
      state = step.state;
      events.push(...step.events);
    }
    expect(state.place).toBe("hut");
    expect(events.some((e) => e.type === "healed")).toBe(true);
  });

  test("rule 7: portalMatRadiusMetres lives in journey.json and is validated", () => {
    expect(journey.portalMatRadiusMetres).toBe(0.88);
    expect(() => readJourney({ ...journey, portalMatRadiusMetres: 0 })).toThrow();
    expect(() => readJourney({ ...journey, portalMatRadiusMetres: -0.5 })).toThrow();
    expect(() => readJourney({ ...journey, portalMatRadiusMetres: Number.NaN })).toThrow();
    expect(() => readJourney({ ...journey, portalMatRadiusMetres: 15 })).toThrow();
  });

  test("fix first: lone hero 1 and lone hero 2 can come back through a return portal even while the idle hero stays on the mat", () => {
    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });
    for (const activeSlot of [1, 2] as const) {
      const idleSlot = activeSlot === 1 ? 2 : 1;
      let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);
      for (let t = 0; t < 2; t++) {
        state = stepJourney(
          state,
          { activeSlots: [activeSlot], standingOn: { [activeSlot]: "portal-tree" } },
          fastCfg,
        ).state;
      }
      expect(state.place).toBe("treeDungeon");

      // Active hero steps off while idle hero remains on portal-tree-back -> re-arms!
      state = stepJourney(
        state,
        {
          activeSlots: [activeSlot],
          standingOn: { [activeSlot]: null, [idleSlot]: "portal-tree-back" },
        },
        fastCfg,
      ).state;
      expect(state.portalRearmSlots).toEqual([]);

      // Active hero steps back onto portal-tree-back while idle hero stays on it -> returns to portalRoom!
      for (let t = 0; t < 2; t++) {
        state = stepJourney(
          state,
          {
            activeSlots: [activeSlot],
            standingOn: {
              [activeSlot]: "portal-tree-back",
              [idleSlot]: "portal-tree-back",
            },
          },
          fastCfg,
        ).state;
      }
      expect(state.place).toBe("portalRoom");
    }
  });

  test("mutation 1: split-party place respects activeSlots and ignores an inactive hero's place", () => {
    expect(
      resolveSplitPartyPlace({ 1: "road", 2: "portalRoom" }, journey, [1]),
    ).toBe("road");
    expect(
      resolveSplitPartyPlace({ 1: "portalRoom", 2: "stairs" }, journey, [2]),
    ).toBe("stairs");

    let state = createJourney();
    for (let t = 0; t < 5; t++) {
      state = stepJourney(state, {
        activeSlots: [1],
        heroPlaces: { 1: "road", 2: "portalRoom" },
      }).state;
    }
    expect(state.place).toBe("road");
  });

  test("mutation 2 & 3: walking to another place and going home both clear portalRearmSlots", () => {
    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });
    // Mutation 2: walking deep1 -> deep2 -> deep1 clears re-arm without stepping off a mat
    let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    state = stepJourney(state, { bossesBeaten: ["tree", "mars", "ice"] }, fastCfg).state;
    state = holdPortal(state, "portal-raid", 2, fastCfg).state;
    state = stepJourney(state, { bossesBeaten: ["raid"] }, fastCfg).state;
    state = stepJourney(state, { standingOn: { 1: null, 2: null } }, fastCfg).state;
    state = holdPortal(state, "portal-raid-back", 2, fastCfg).state;
    state = stepJourney(state, { standingOn: { 1: null, 2: null } }, fastCfg).state;
    state = holdPortal(state, "portal-secret-door", 2, fastCfg).state;
    expect(state.place).toBe("deep1");
    expect(state.portalRearmSlots).toEqual([1, 2]);

    state = stepJourney(state, { moveToPlace: "deep2" }, fastCfg).state;
    expect(state.place).toBe("deep2");
    expect(state.portalRearmSlots).toEqual([]);
    state = stepJourney(state, { moveToPlace: "deep1" }, fastCfg).state;
    state = holdPortal(state, "portal-secret-door-back", 2, fastCfg).state;
    expect(state.place).toBe("portalRoom");

    // Mutation 3: going home clears re-arm
    state = stepJourney(state, { standingOn: { 1: null, 2: null } }, fastCfg).state;
    state = holdPortal(state, "portal-tree", 2, fastCfg).state;
    expect(state.portalRearmSlots).toEqual([1, 2]);
    state = stepJourney(state, { returnHome: true }, fastCfg).state;
    expect(state.place).toBe("hut");
    expect(state.portalRearmSlots).toEqual([]);
  });

  test("mutation 4 & 5: validator rejects return portal with non-always requires and walkPath with unlinked steps", () => {
    // Mutation 4: return portal with requires !== "always"
    const gatedReturn = {
      ...journey,
      portals: journey.portals.map((p) =>
        p.id === "portal-tree-back" ? { ...p, requires: "all_solo_bosses" } : p,
      ),
    };
    expect(() => readJourney(gatedReturn)).toThrow(/always/i);

    // Mutation 5: walkPath skips road (hut -> stairs has no walking link)
    const unlinkedWalkPath = {
      ...journey,
      walkPath: ["hut", "stairs", "portalRoom"],
    };
    expect(() => readJourney(unlinkedWalkPath)).toThrow(/linked by walking/i);
  });

  test("small items: toSave/fromSave preserve portalRearmSlots and lone hero 2 leader, and sessionHeroCount: 1 infers lone hero 2 from heroPlaces", () => {
    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });

    // Restoring right after arrival preserves portalRearmSlots so the party cannot travel immediately
    let state = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    state = holdPortal(state, "portal-tree", 2, fastCfg).state;
    expect(state.portalRearmSlots).toEqual([1, 2]);
    const restored = fromSave(toSave(state, fastCfg), fastCfg);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.state.portalRearmSlots).toEqual([1, 2]);
      let after = restored.state;
      for (let t = 0; t < 4; t++) {
        after = stepJourney(
          after,
          { standingOn: { 1: "portal-tree-back", 2: "portal-tree-back" } },
          fastCfg,
        ).state;
      }
      expect(after.place).toBe("treeDungeon");
    }

    // Restoring a lone hero 2 (no pickaxe) preserves leader === 2
    let solo2 = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    solo2 = stepJourney(
      solo2,
      { activeSlots: [2], sessionHeroCount: 1, standingOn: { 2: "portal-tree" } },
      fastCfg,
    ).state;
    expect(solo2.leader).toBe(2);
    expect(solo2.pickaxeHolder).toBeNull();
    const restoredSolo2 = fromSave(toSave(solo2, fastCfg), fastCfg);
    expect(restoredSolo2.ok).toBe(true);
    if (restoredSolo2.ok) {
      expect(restoredSolo2.state.leader).toBe(2);
    }

    // With activeSlots: [2], hero 2 walking alone moves the party to portalRoom
    let walkingSolo2 = createJourney(fastCfg);
    for (let t = 0; t < 3; t++) {
      walkingSolo2 = stepJourney(
        walkingSolo2,
        { activeSlots: [2], sessionHeroCount: 1, heroPlaces: { 2: "portalRoom" } },
        fastCfg,
      ).state;
    }
    expect(walkingSolo2.place).toBe("portalRoom");
    expect(walkingSolo2.leader).toBe(2);
  });

  test("issue #148 journey follow-ups: no idle-hero bounce without activeSlots, 5 mutations, and duplicate slot rejection", () => {
    const fastCfg = readJourney({ ...journey, portalHoldTicks: 2 });

    // 1. With only sessionHeroCount: 1 and no activeSlots, an idle hero 2 standing on a mat is NOT taken for the player
    let noBounce = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    for (let t = 0; t < 6; t++) {
      noBounce = stepJourney(
        noBounce,
        { sessionHeroCount: 1, standingOn: { 1: null, 2: "portal-tree" } },
        fastCfg,
      ).state;
    }
    expect(noBounce.place).toBe("portalRoom");
    expect(noBounce.leader).toBe(1);

    // 2a. Mutation: [1, 2] in place of [...activeSlots] at portal entry
    let loneEnter = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    for (let t = 0; t < 2; t++) {
      loneEnter = stepJourney(
        loneEnter,
        { activeSlots: [2], standingOn: { 2: "portal-tree" } },
        fastCfg,
      ).state;
    }
    expect(loneEnter.place).toBe("treeDungeon");
    expect(loneEnter.portalRearmSlots).toEqual([2]);

    // 2b. Mutation: removing activeSlots.includes filter (2-hero entry -> 1-hero drop while idle stays on mat)
    let twoToOne = walkToPortalRoom(createJourney(fastCfg), fastCfg);
    twoToOne = holdPortal(twoToOne, "portal-tree", 2, fastCfg).state;
    expect(twoToOne.portalRearmSlots).toEqual([1, 2]);
    // Switch to activeSlots: [1]; slot 1 steps off while idle slot 2 stays on portal-tree-back
    twoToOne = stepJourney(
      twoToOne,
      { activeSlots: [1], standingOn: { 1: null, 2: "portal-tree-back" } },
      fastCfg,
    ).state;
    expect(twoToOne.portalRearmSlots).toEqual([]);
    for (let t = 0; t < 2; t++) {
      twoToOne = stepJourney(
        twoToOne,
        { activeSlots: [1], standingOn: { 1: "portal-tree-back", 2: "portal-tree-back" } },
        fastCfg,
      ).state;
    }
    expect(twoToOne.place).toBe("portalRoom");

    // 2c. Mutation: forwardFromPortalRoom counting any origin instead of portalRoomPlace
    expect(() =>
      readJourney({
        ...journey,
        places: [
          ...journey.places,
          { id: "sideBranch", links: [] },
        ],
        portals: [
          ...journey.portals,
          {
            id: "portal-deep-to-side",
            fromPlace: "deep2",
            toPlace: "sideBranch",
            requires: "always",
          },
          {
            id: "portal-side-back",
            fromPlace: "sideBranch",
            toPlace: "portalRoom",
            requires: "always",
          },
        ],
      }),
    ).toThrow(/no forward portal/i);

    // 2d & 2e & 3. fromSave rejects bad portalRearmSlots, bad leader, and duplicate slots in portalRearmSlots
    const baseSave = toSave(createJourney(fastCfg), fastCfg);
    expect(fromSave({ ...baseSave, portalRearmSlots: [3] }, fastCfg)).toEqual({
      ok: false,
      reason: "invalid_portal_rearm_slots",
    });
    expect(fromSave({ ...baseSave, portalRearmSlots: "bad" }, fastCfg)).toEqual({
      ok: false,
      reason: "invalid_portal_rearm_slots",
    });
    expect(fromSave({ ...baseSave, portalRearmSlots: [1, 1] }, fastCfg)).toEqual({
      ok: false,
      reason: "invalid_portal_rearm_slots",
    });
    expect(fromSave({ ...baseSave, leader: 3 }, fastCfg)).toEqual({
      ok: false,
      reason: "invalid_leader",
    });
  });

  test("small items: validator closes the four gaps (two return portals from one place, orphan return portal, arrival_pad portal id, walkPath ending at road)", () => {
    // 1. Two return portals from one place
    expect(() =>
      readJourney({
        ...journey,
        portals: [
          ...journey.portals,
          {
            id: "portal-tree-back-2",
            fromPlace: "treeDungeon",
            toPlace: "portalRoom",
            requires: "always",
          },
        ],
      }),
    ).toThrow(/Duplicate return portal/i);

    // 2. Return portal with no forward portal
    expect(() =>
      readJourney({
        ...journey,
        places: [...journey.places, { id: "orphan", links: [] }],
        portals: [
          ...journey.portals,
          {
            id: "portal-orphan-back",
            fromPlace: "orphan",
            toPlace: "portalRoom",
            requires: "always",
          },
        ],
      }),
    ).toThrow(/no forward portal/i);

    // 3. Portal with reserved id "arrival_pad"
    expect(() =>
      readJourney({
        ...journey,
        portals: journey.portals.map((p) =>
          p.id === "portal-tree" ? { ...p, id: "arrival_pad" } : p,
        ),
      }),
    ).toThrow(/arrival_pad/i);

    // 4. walkPath ending at "road" instead of portalRoomPlace
    expect(() =>
      readJourney({
        ...journey,
        walkPath: ["hut", "road"],
      }),
    ).toThrow(/portalRoomPlace/i);
  });
});
