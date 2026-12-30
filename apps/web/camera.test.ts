import { expect, test } from "bun:test";
import {
  FRAME_LIMIT_NDC,
  HIGH_DISTANCE_M,
  HIGH_PITCH_RADIANS,
  LOCKED_YAW_RADIANS,
  LOW_DISTANCE_M,
  LOW_PITCH_RADIANS,
  MAX_DISTANCE_M,
  MAX_PITCH_RADIANS,
  MIN_DISTANCE_M,
  MIN_PITCH_RADIANS,
  PLAYER_DEPTH_M,
  PLAYER_HEIGHT_M,
  PLAYER_WIDTH_M,
  TARGET_HEIGHT_M,
  VERTICAL_FOV_RADIANS,
  solveCamera,
  type CameraMode,
  type SolveCameraInput,
  type Vec3,
} from "./src/camera";

const DEG = Math.PI / 180;

type Player = { x: number; z: number; y?: number };

function solve(overrides: Partial<SolveCameraInput> = {}) {
  return solveCamera({
    players: [
      { x: -1, z: 0 },
      { x: 1, z: 0 },
    ],
    yaw: 0,
    pitch: 35 * DEG,
    distance: 12,
    aspect: 16 / 9,
    mode: "free",
    ...overrides,
  });
}

function eyeDistance(eye: Vec3, target: Vec3): number {
  return Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z);
}

function eyePitch(eye: Vec3, target: Vec3): number {
  return Math.asin((eye.y - target.y) / eyeDistance(eye, target));
}

/**
 * Project a world point into normalised device coordinates for the
 * solved camera, independently of the solver's own basis math:
 * forward is eye -> target, right is forward x world-up, and the
 * 50 degree vertical FOV (plus aspect) sets the frustum extents.
 * |ndc| <= 1 is on screen; the solver promises |ndc| <= 0.88.
 */
function project(point: Vec3, eye: Vec3, target: Vec3, aspect: number) {
  const fx = target.x - eye.x;
  const fy = target.y - eye.y;
  const fz = target.z - eye.z;
  const fLen = Math.hypot(fx, fy, fz);
  const forward = { x: fx / fLen, y: fy / fLen, z: fz / fLen };
  // right = forward x (0, 1, 0), normalised (pitch never reaches 90
  // degrees, so this never degenerates).
  const rLen = Math.hypot(forward.z, forward.x);
  const right = { x: -forward.z / rLen, y: 0, z: forward.x / rLen };
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };
  const vx = point.x - eye.x;
  const vy = point.y - eye.y;
  const vz = point.z - eye.z;
  const depth = vx * forward.x + vy * forward.y + vz * forward.z;
  const tanV = Math.tan(VERTICAL_FOV_RADIANS / 2);
  return {
    depth,
    ndcX: (vx * right.x + vy * right.y + vz * right.z) / (depth * tanV * aspect),
    ndcY: (vx * up.x + vy * up.y + vz * up.z) / (depth * tanV),
  };
}

/**
 * Full-body bound corners for one player: the wider adventurer's
 * footprint (PLAYER_WIDTH_M x PLAYER_DEPTH_M) at foot and head
 * height, rotated through several facing angles. The solver frames
 * a conservative square around this, so every corner must land
 * inside the margin at any facing.
 */
function bodyCorners(player: Player): Vec3[] {
  const footY = player.y ?? 0;
  const corners: Vec3[] = [];
  for (const y of [footY, footY + PLAYER_HEIGHT_M]) {
    for (const facing of [0, Math.PI / 4, Math.PI / 2]) {
      const cos = Math.cos(facing);
      const sin = Math.sin(facing);
      for (const side of [-1, 1]) {
        for (const depth of [-1, 1]) {
          const localX = (side * PLAYER_WIDTH_M) / 2;
          const localZ = (depth * PLAYER_DEPTH_M) / 2;
          corners.push({
            x: player.x + localX * cos - localZ * sin,
            y,
            z: player.z + localX * sin + localZ * cos,
          });
        }
      }
    }
  }
  return corners;
}

/** Assert both players' full bodies fit inside the margin. */
function expectFramed(
  players: readonly Player[],
  input: Partial<SolveCameraInput>,
) {
  const aspect = input.aspect ?? 16 / 9;
  const { eye, target } = solve({ ...input, players });
  for (const player of players) {
    for (const corner of bodyCorners(player)) {
      const { depth, ndcX, ndcY } = project(corner, eye, target, aspect);
      const context = JSON.stringify({ players, input, player, corner, depth, ndcX, ndcY });
      if (!(depth > 0)) throw new Error(`body corner behind camera: ${context}`);
      if (Math.abs(ndcX) > FRAME_LIMIT_NDC + 1e-9) {
        throw new Error(`body corner outside horizontal margin: ${context}`);
      }
      if (Math.abs(ndcY) > FRAME_LIMIT_NDC + 1e-9) {
        throw new Error(`body corner outside vertical margin: ${context}`);
      }
    }
  }
  return { eye, target };
}

test("target is the players' midpoint at mid-height", () => {
  const { target } = solve({
    players: [
      { x: -3, z: 2 },
      { x: 5, z: -4 },
    ],
  });
  expect(target.x).toBeCloseTo(1, 12);
  expect(target.z).toBeCloseTo(-1, 12);
  expect(target.y).toBeCloseTo(TARGET_HEIGHT_M, 12);
  expect(TARGET_HEIGHT_M).toBeCloseTo(0.865, 12);
});

test("a player raised 1.5 m still frames at close range and low pitch", () => {
  // Regression case from issue #14: with elevation ignored, the
  // raised player's head projects near NDC y = +1.081, off the top
  // of the screen. Elevation-aware framing must keep both players'
  // full bodies within |NDC| <= 0.88.
  const players = [
    { x: -1, z: 0 },
    { x: 1, z: 0, y: 1.5 },
  ];
  const { eye, target } = expectFramed(players, {
    yaw: 0,
    pitch: 10 * DEG,
    distance: 5,
    aspect: 16 / 9,
    mode: "free",
  });
  // XZ midpoint is preserved; the vertical target sits at the mean
  // foot elevation plus mid-height: (0 + 1.5) / 2 + 0.865 = 1.615 m.
  expect(target.x).toBeCloseTo(0, 12);
  expect(target.z).toBeCloseTo(0, 12);
  expect(target.y).toBeCloseTo(1.615, 12);
  // The raised target centres the raised head and the low feet, so
  // the requested 5 m already frames both: no pull-back needed, the
  // eye simply sits higher than it would on flat ground.
  expect(eyeDistance(eye, target)).toBeCloseTo(5, 12);
  expect(eye.y).toBeCloseTo(1.615 + 5 * Math.sin(10 * DEG), 12);
});

test("elevation frames at both locks, portrait and landscape", () => {
  const layouts: Player[][] = [
    [
      { x: -1, z: 0 },
      { x: 1, z: 0, y: 1.5 },
    ],
    [
      { x: -6, z: 0, y: 0 },
      { x: 6, z: 0, y: 3 },
    ],
    [
      { x: 0, z: -6, y: 2.5 },
      { x: 0, z: 6, y: -0.5 },
    ],
  ];
  for (const players of layouts) {
    for (const mode of ["low", "high"] as CameraMode[]) {
      for (const aspect of [9 / 16, 16 / 9]) {
        expectFramed(players, { mode, aspect, distance: 1 });
      }
    }
  }
});

test("negative elevations frame and pull the target down", () => {
  const bothLow = [
    { x: -3, z: 0, y: -4 },
    { x: 3, z: 0, y: -4 },
  ];
  for (const mode of ["free", "low", "high"] as CameraMode[]) {
    for (const aspect of [9 / 16, 16 / 9]) {
      const { target } = expectFramed(bothLow, { mode, aspect, distance: 1 });
      expect(target.y).toBeCloseTo(-4 + TARGET_HEIGHT_M, 12);
    }
  }
  // One in a dip, one on a rise: mean elevation 0, flat target height.
  const mixed = [
    { x: -3, z: 0, y: -1.5 },
    { x: 3, z: 0, y: 1.5 },
  ];
  const { target } = expectFramed(mixed, { mode: "low", aspect: 9 / 16 });
  expect(target.y).toBeCloseTo(TARGET_HEIGHT_M, 12);
});

test("swapping the players solves identically, elevation included", () => {
  const players = [
    { x: -4, z: 1, y: 2 },
    { x: 5, z: -2, y: -1 },
  ];
  const swapped = [players[1], players[0]];
  for (const mode of ["free", "low", "high"] as CameraMode[]) {
    for (const aspect of [9 / 16, 16 / 9]) {
      expect(solve({ players: swapped, mode, aspect })).toEqual(
        solve({ players, mode, aspect }),
      );
    }
  }
});

test("raising both players translates the camera up unchanged", () => {
  const flat = [
    { x: -4, z: 1 },
    { x: 4, z: -1 },
  ];
  for (const lift of [3, -2]) {
    const raised = flat.map((p) => ({ ...p, y: lift }));
    for (const mode of ["free", "low", "high"] as CameraMode[]) {
      const before = solve({ players: flat, mode });
      const after = solve({ players: raised, mode });
      expect(after.target.y - before.target.y).toBeCloseTo(lift, 12);
      expect(after.eye.y - before.eye.y).toBeCloseTo(lift, 12);
      expect(after.eye.x).toBeCloseTo(before.eye.x, 12);
      expect(after.eye.z).toBeCloseTo(before.eye.z, 12);
    }
  }
});

test("requested zoom is preserved when full bodies already fit", () => {
  const players = [
    { x: -1, z: 0 },
    { x: 1, z: 0 },
  ];
  const pinned = solve({ players, yaw: 0.7, pitch: 0.61, distance: 12 });
  // Bounds fit at the requested 12 m, so the distance is preserved
  // exactly; only the target height moved with the taller body
  // (0.865 m mid-height).
  expect(eyeDistance(pinned.eye, pinned.target)).toBeCloseTo(12, 12);
  expect(pinned.eye.x).toBeCloseTo(6.336381004864469, 12);
  expect(pinned.eye.y).toBeCloseTo(0.865 + 12 * Math.sin(0.61), 12);
  expect(pinned.eye.z).toBeCloseTo(7.522816593267984, 12);
  expect(pinned.target).toEqual({ x: 0, y: TARGET_HEIGHT_M, z: 0 });

  const explicit = solve({
    players: players.map((p) => ({ ...p, y: 0 })),
    yaw: 0.7,
    pitch: 0.61,
    distance: 12,
  });
  expect(explicit).toEqual(pinned);

  // A non-finite elevation is treated as flat ground, not NaN.
  const nanY = solve({
    players: [
      { x: -1, z: 0, y: Number.NaN },
      { x: 1, z: 0 },
    ],
    yaw: 0.7,
    pitch: 0.61,
    distance: 12,
  });
  expect(nanY).toEqual(pinned);
});

/**
 * Pixel-space readability metrics for a flat, side-by-side pair in a
 * locked view. Projected height is the on-screen length in pixels of
 * the smaller player's feet-to-head segment; edge clearance is the
 * smallest distance in pixels from any full-body bound corner to
 * any viewport edge. Internal render resolution is the viewport here:
 * these are the pixels Logan actually gets before upscale.
 */
function pixelMetrics(
  width: number,
  height: number,
  separation: number,
  mode: CameraMode,
) {
  const players = [
    { x: -separation / 2, z: 0 },
    { x: separation / 2, z: 0 },
  ];
  const { eye, target } = solve({ players, mode, aspect: width / height });
  let minHeightPx = Infinity;
  let minClearancePx = Infinity;
  for (const player of players) {
    const points = [0, PLAYER_HEIGHT_M].map((y) => {
      const { ndcX, ndcY } = project(
        { x: player.x, y, z: player.z },
        eye,
        target,
        width / height,
      );
      return { px: ((ndcX + 1) / 2) * width, py: ((1 - ndcY) / 2) * height };
    });
    minHeightPx = Math.min(
      minHeightPx,
      Math.hypot(points[1].px - points[0].px, points[1].py - points[0].py),
    );
    for (const corner of bodyCorners(player)) {
      const { ndcX, ndcY } = project(corner, eye, target, width / height);
      const px = ((ndcX + 1) / 2) * width;
      const py = ((1 - ndcY) / 2) * height;
      minClearancePx = Math.min(minClearancePx, px, width - px, py, height - py);
    }
  }
  return { minHeightPx, minClearancePx };
}

test("portrait full bodies stay inside the margin, slopes included", () => {
  // Issue #28 regression: point framing put body corners past the
  // portrait edge (NDC about 1.01, negative clearance) at 10 m
  // separation. Full-body bounds must keep every corner inside
  // |NDC| <= 0.88 in free and both locks, flat and on a slope, and
  // for opposite (depth) separation.
  const layouts: Player[][] = [
    [
      { x: -5, z: 0 },
      { x: 5, z: 0 },
    ],
    [
      { x: -5, z: 0 },
      { x: 5, z: 0, y: 1.5 },
    ],
    [
      { x: 0, z: -8, y: 1.5 },
      { x: 0, z: 8 },
    ],
    [
      { x: -10, z: 0, y: -1 },
      { x: 10, z: 0, y: 2 },
    ],
  ];
  for (const players of layouts) {
    for (const mode of ["free", "low", "high"] as CameraMode[]) {
      for (const aspect of [9 / 16, 16 / 9]) {
        expectFramed(players, {
          mode,
          aspect,
          yaw: 0.7,
          pitch: 0.61,
          distance: 5,
        });
      }
    }
  }
  // Zoom is preserved when bounds already fit: close pair, wide
  // aspect, requested distance and lock bases unchanged.
  const close = [
    { x: -1, z: 0 },
    { x: 1, z: 0 },
  ];
  expect(
    eyeDistance(
      solve({ players: close, distance: 12 }).eye,
      solve({ players: close, distance: 12 }).target,
    ),
  ).toBeCloseTo(12, 12);
  const low = solve({ players: close, mode: "low", aspect: 9 / 16 });
  expect(eyeDistance(low.eye, low.target)).toBeCloseTo(LOW_DISTANCE_M, 12);
});

test("pixel readability at 640x360 and 360x640 is pinned for Codex", () => {
  // [width, height, mode, separation m, min projected height px,
  //  min full-body edge clearance px]. Pinned so a limits change
  // that makes players smaller on screen is a deliberate, reviewed
  // change. Full-body framing (issue #28) pulls framing-limited
  // rows back until body corners clear the 6% margin; because the
  // solver's bound is conservative, actual body clearance lands
  // above 38.4 px at 640 wide and 21.6 px at 360 wide.
  const table: [number, number, CameraMode, number, number, number][] = [
    [640, 360, "low", 2, 69.9, 132.2],
    [640, 360, "low", 10, 71.2, 58.4],
    [640, 360, "low", 20, 40.9, 47.6],
    [640, 360, "high", 2, 27.6, 149.0],
    [640, 360, "high", 10, 30.8, 149.0],
    [640, 360, "high", 20, 32.5, 45.2],
    [360, 640, "low", 2, 124.2, 40.4],
    [360, 640, "low", 10, 43.1, 25.5],
    [360, 640, "low", 20, 23.5, 23.7],
    [360, 640, "high", 2, 49.0, 89.6],
    [360, 640, "high", 10, 27.1, 24.2],
    [360, 640, "high", 20, 14.9, 23.0],
  ];
  for (const [width, height, mode, separation, heightPx, clearancePx] of table) {
    const metrics = pixelMetrics(width, height, separation, mode);
    expect(metrics.minHeightPx).toBeCloseTo(heightPx, 0);
    expect(metrics.minClearancePx).toBeCloseTo(clearancePx, 0);
    // The 0.88 NDC limit guarantees at least 6% of the smaller
    // viewport dimension clear at every edge: 21.6 px here.
    expect(metrics.minClearancePx).toBeGreaterThanOrEqual(21.6 - 1e-6);
  }

  // Flagged for Codex, not fixed by cropping: full-body framing
  // makes wide-separation sprites smaller still — portrait high at
  // 10 m is already under 32 px, 20 m portrait is 15-24 px, and
  // the high view foreshortens players to 28 px even at 2 m
  // separation in landscape. The solver keeps both full bodies on
  // screen regardless; arena separation limits or a higher internal
  // resolution are the readability levers.
  expect(pixelMetrics(360, 640, 20, "high").minHeightPx).toBeLessThan(32);
  expect(pixelMetrics(360, 640, 10, "high").minHeightPx).toBeLessThan(32);
  expect(pixelMetrics(360, 640, 20, "low").minHeightPx).toBeLessThan(32);
  expect(pixelMetrics(640, 360, 2, "high").minHeightPx).toBeLessThan(32);
});

test("climbing a slope glides without quantization steps", () => {
  // Fractional elevations are preserved at full precision: the
  // camera never snaps world coordinates to a pixel grid.
  const fractional = solve({
    players: [
      { x: -1, z: 0, y: 0.123456789 },
      { x: 1, z: 0 },
    ],
    mode: "low",
  });
  expect(fractional.target.y).toBeCloseTo(0.123456789 / 2 + TARGET_HEIGHT_M, 12);

  // One player climbs 0 to 3 m in 0.1 m steps in the locked low
  // view, portrait: the eye moves proportionally each step, never
  // by a discontinuous jump, and framing holds throughout.
  let previous: Vec3 | undefined;
  for (let y = 0; y <= 3.0001; y += 0.1) {
    const players = [
      { x: -5, z: 0 },
      { x: 5, z: 0, y },
    ];
    const { eye } = expectFramed(players, { mode: "low", aspect: 9 / 16 });
    if (previous) {
      const step = Math.hypot(
        eye.x - previous.x,
        eye.y - previous.y,
        eye.z - previous.z,
      );
      expect(step).toBeLessThan(0.5);
    }
    previous = eye;
  }
});

test("yaw 0 looks toward -Z and positive yaw puts the eye toward +X", () => {
  const players = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  const north = solve({ players, yaw: 0 });
  expect(north.eye.x).toBeCloseTo(north.target.x, 12);
  expect(north.eye.z).toBeGreaterThan(north.target.z);
  expect(north.target.z - north.eye.z).toBeLessThan(0); // looking toward -Z
  expect(north.eye.y).toBeGreaterThan(north.target.y); // pitch above horizontal

  const east = solve({ players, yaw: 90 * DEG });
  expect(east.eye.x).toBeGreaterThan(east.target.x);
  expect(east.eye.z).toBeCloseTo(east.target.z, 12);

  const west = solve({ players, yaw: -90 * DEG });
  expect(west.eye.x).toBeLessThan(west.target.x);
});

test("coincident players frame in every mode, portrait and landscape", () => {
  const players = [
    { x: 3, z: -2 },
    { x: 3, z: -2 },
  ];
  for (const mode of ["free", "low", "high"] as CameraMode[]) {
    for (const aspect of [9 / 16, 1, 16 / 9]) {
      const { eye, target } = expectFramed(players, { mode, aspect, distance: 1 });
      expect(target.x).toBeCloseTo(3, 12);
      expect(target.z).toBeCloseTo(-2, 12);
      expect(Number.isFinite(eye.x + eye.y + eye.z)).toBe(true);
    }
  }
});

test("opposite separation frames along X, Z and the diagonal", () => {
  const layouts: Player[][] = [
    [
      { x: -8, z: 0 },
      { x: 8, z: 0 },
    ],
    [
      { x: 0, z: -8 },
      { x: 0, z: 8 },
    ],
    [
      { x: -6, z: -6 },
      { x: 6, z: 6 },
    ],
    [
      { x: -6, z: 6 },
      { x: 6, z: -6 },
    ],
  ];
  for (const players of layouts) {
    for (const mode of ["free", "low", "high"] as CameraMode[]) {
      for (const aspect of [9 / 16, 16 / 9]) {
        expectFramed(players, { mode, aspect, distance: 1 });
      }
    }
  }
});

test("full bodies fit with margin across a sweep of requests", () => {
  const layouts: Player[][] = [
    [
      { x: 0, z: 0 },
      { x: 0, z: 0 },
    ],
    [
      { x: -1, z: 0 },
      { x: 1, z: 0 },
    ],
    [
      { x: -8, z: 0 },
      { x: 8, z: 0 },
    ],
    [
      { x: 0, z: -8 },
      { x: 0, z: 8 },
    ],
    [
      { x: -7, z: 3 },
      { x: 5, z: -6 },
    ],
    [
      { x: 40, z: -25 },
      { x: 44, z: -21 },
    ],
    // Slopes: one player raised, one lowered, both raised.
    [
      { x: -8, z: 0, y: 0 },
      { x: 8, z: 0, y: 3 },
    ],
    [
      { x: 0, z: -8, y: 2 },
      { x: 0, z: 8, y: -1 },
    ],
    [
      { x: -2, z: -2, y: 4 },
      { x: 2, z: 2, y: 4 },
    ],
  ];
  for (const players of layouts) {
    for (const mode of ["free", "low", "high"] as CameraMode[]) {
      for (const aspect of [0.46, 9 / 16, 1, 16 / 9, 21 / 9]) {
        for (const yaw of [0, 45 * DEG, 90 * DEG, 179 * DEG, -120 * DEG]) {
          for (const pitch of [0, 20 * DEG, 45 * DEG, 80 * DEG]) {
            for (const distance of [0.5, 12, 100]) {
              expectFramed(players, { mode, aspect, yaw, pitch, distance });
            }
          }
        }
      }
    }
  }
});

test("portrait pulls back farther than landscape for side-by-side players", () => {
  const players = [
    { x: -6, z: 0 },
    { x: 6, z: 0 },
  ];
  const portrait = solve({ players, aspect: 9 / 16, distance: 1 });
  const landscape = solve({ players, aspect: 16 / 9, distance: 1 });
  expect(eyeDistance(portrait.eye, portrait.target)).toBeGreaterThan(
    eyeDistance(landscape.eye, landscape.target),
  );
});

test("yaw wraparound solves identically", () => {
  const base = solve({ yaw: 0.7 });
  for (const yaw of [0.7 + 2 * Math.PI, 0.7 - 2 * Math.PI, 0.7 + 8 * Math.PI]) {
    const wrapped = solve({ yaw });
    expect(wrapped.eye.x).toBeCloseTo(base.eye.x, 9);
    expect(wrapped.eye.y).toBeCloseTo(base.eye.y, 9);
    expect(wrapped.eye.z).toBeCloseTo(base.eye.z, 9);
  }
  const plusPi = solve({ yaw: Math.PI });
  const minusPi = solve({ yaw: -Math.PI });
  expect(minusPi.eye.x).toBeCloseTo(plusPi.eye.x, 12);
  expect(minusPi.eye.z).toBeCloseTo(plusPi.eye.z, 12);
});

test("free zoom is bounded when framing does not need more room", () => {
  const players = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  const tooClose = solve({ players, distance: 0 });
  expect(eyeDistance(tooClose.eye, tooClose.target)).toBeCloseTo(MIN_DISTANCE_M, 12);

  const tooFar = solve({ players, distance: 1000 });
  expect(eyeDistance(tooFar.eye, tooFar.target)).toBeCloseTo(MAX_DISTANCE_M, 12);

  const inRange = solve({ players, distance: 12 });
  expect(eyeDistance(inRange.eye, inRange.target)).toBeCloseTo(12, 12);
});

test("framing wins over zoom when players separate", () => {
  const players = [
    { x: -8, z: 0 },
    { x: 8, z: 0 },
  ];
  // Asking for the closest zoom still pulls back far enough to frame.
  const pulled = expectFramed(players, { distance: MIN_DISTANCE_M, aspect: 16 / 9 });
  expect(eyeDistance(pulled.eye, pulled.target)).toBeGreaterThan(MIN_DISTANCE_M);

  // Extreme separation in portrait pulls back past the zoom bound
  // rather than losing a player off the edge of the screen.
  const extreme = expectFramed(
    [
      { x: -15, z: 0 },
      { x: 15, z: 0 },
    ],
    { distance: MAX_DISTANCE_M, aspect: 9 / 16 },
  );
  expect(eyeDistance(extreme.eye, extreme.target)).toBeGreaterThan(MAX_DISTANCE_M);
});

test("free pitch is clamped to the chosen limits", () => {
  const players = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  const flat = solve({ players, pitch: -45 * DEG });
  expect(eyePitch(flat.eye, flat.target)).toBeCloseTo(MIN_PITCH_RADIANS, 12);

  const steep = solve({ players, pitch: 89 * DEG });
  expect(eyePitch(steep.eye, steep.target)).toBeCloseTo(MAX_PITCH_RADIANS, 12);

  const inRange = solve({ players, pitch: 40 * DEG });
  expect(eyePitch(inRange.eye, inRange.target)).toBeCloseTo(40 * DEG, 12);
});

test("low and high are fixed-angle presets with adaptive distance", () => {
  const players = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  const low = solve({ players, mode: "low", yaw: 2, pitch: 1, distance: 100 });
  expect(eyePitch(low.eye, low.target)).toBeCloseTo(LOW_PITCH_RADIANS, 12);
  expect(eyeDistance(low.eye, low.target)).toBeCloseTo(LOW_DISTANCE_M, 12);
  // Locked yaw: eye stays on the +Z side, aligned with the target in X.
  expect(LOCKED_YAW_RADIANS).toBe(0);
  expect(low.eye.x).toBeCloseTo(low.target.x, 12);
  expect(low.eye.z).toBeGreaterThan(low.target.z);

  const high = solve({ players, mode: "high", yaw: -2, pitch: 0, distance: 1 });
  expect(eyePitch(high.eye, high.target)).toBeCloseTo(HIGH_PITCH_RADIANS, 12);
  expect(eyeDistance(high.eye, high.target)).toBeCloseTo(HIGH_DISTANCE_M, 12);
  expect(high.eye.x).toBeCloseTo(high.target.x, 12);
  expect(high.eye.y).toBeGreaterThan(low.eye.y);

  // Adaptive: separating players pull both locked views back. The
  // separation is wide enough that framing, not the base distance,
  // sets the distance in both presets.
  const apart = [
    { x: -12, z: 0 },
    { x: 12, z: 0 },
  ];
  for (const mode of ["low", "high"] as CameraMode[]) {
    const near = solve({ players, mode });
    const far = expectFramed(apart, { mode, aspect: 16 / 9 });
    expect(eyeDistance(far.eye, far.target)).toBeGreaterThan(
      eyeDistance(near.eye, near.target),
    );
  }
});

test("lock stability: locked views ignore orbit and zoom input", () => {
  const players = [
    { x: -4, z: 1 },
    { x: 4, z: -1 },
  ];
  for (const mode of ["low", "high"] as CameraMode[]) {
    const first = solve({ players, mode, yaw: 0, pitch: 0.3, distance: 6 });
    const second = solve({ players, mode, yaw: 2.5, pitch: 1.2, distance: 90 });
    expect(second.eye).toEqual(first.eye);
    expect(second.target).toEqual(first.target);
  }
});

test("lock stability: translating both players translates the camera", () => {
  const players = [
    { x: -4, z: 1 },
    { x: 4, z: -1 },
  ];
  const moved = players.map((p) => ({ x: p.x + 7, z: p.z - 3 }));
  for (const mode of ["free", "low", "high"] as CameraMode[]) {
    const before = solve({ players, mode });
    const after = solve({ players: moved, mode });
    expect(after.target.x - before.target.x).toBeCloseTo(7, 12);
    expect(after.target.z - before.target.z).toBeCloseTo(-3, 12);
    expect(after.eye.x - before.eye.x).toBeCloseTo(7, 12);
    expect(after.eye.y - before.eye.y).toBeCloseTo(0, 12);
    expect(after.eye.z - before.eye.z).toBeCloseTo(-3, 12);
  }
});

test("lock stability: distance grows smoothly as players separate", () => {
  for (const mode of ["low", "high"] as CameraMode[]) {
    let previous = 0;
    for (let half = 0; half <= 12; half += 0.1) {
      const { eye, target } = solve({
        players: [
          { x: -half, z: 0 },
          { x: half, z: 0 },
        ],
        mode,
        aspect: 9 / 16,
      });
      const distance = eyeDistance(eye, target);
      // Monotonic, and no snap: a 0.1 m step per player moves the
      // camera proportionally (portrait framing slope is steepest,
      // about 4.4 m of camera per metre of half-separation), never
      // by a discontinuous jump.
      expect(distance).toBeGreaterThanOrEqual(previous - 1e-12);
      if (previous > 0) expect(distance - previous).toBeLessThan(0.6);
      previous = distance;
    }
  }
});

test("a single player and an empty player list still solve finitely", () => {
  const single = expectFramed([{ x: 2, z: 3 }], { mode: "low", aspect: 9 / 16 });
  expect(single.target.x).toBeCloseTo(2, 12);
  expect(single.target.z).toBeCloseTo(3, 12);

  const empty = solve({ players: [] });
  expect(empty.target).toEqual({ x: 0, y: TARGET_HEIGHT_M, z: 0 });
  expect(Number.isFinite(empty.eye.x + empty.eye.y + empty.eye.z)).toBe(true);
});

test("non-finite input falls back instead of producing NaN", () => {
  const { eye, target } = solve({
    players: [
      { x: Number.NaN, z: 0 },
      { x: 1, z: 0 },
    ],
    yaw: Number.NaN,
    pitch: Number.POSITIVE_INFINITY,
    distance: Number.NaN,
    aspect: 0,
  });
  expect(Number.isFinite(eye.x + eye.y + eye.z)).toBe(true);
  expect(target.x).toBeCloseTo(1, 12);
});

test("high view blends toward low on the enclosed descent (issue #95)", () => {
  const terrace = [
    { x: 6.8, z: -27.5, y: 1.5 },
    { x: 8, z: -27.5, y: 1.5 },
  ];
  const landing = [
    { x: 6.8, z: -43.6, y: -2.28 },
    { x: 8, z: -43.6, y: -2.28 },
  ];
  const atTerrace = solve({ players: terrace, mode: "high" });
  expect(eyePitch(atTerrace.eye, atTerrace.target)).toBeCloseTo(
    HIGH_PITCH_RADIANS,
    12,
  );
  const atLanding = expectFramed(landing, { mode: "high", aspect: 16 / 9 });
  // Pitch and base distance blend down; target looks ahead.
  expect(eyePitch(atLanding.eye, atLanding.target)).toBeCloseTo(28 * DEG, 6);
  expect(atLanding.target.z).toBeCloseTo(-43.6 - 2.5, 9);
  expect(atLanding.eye.y).toBeLessThan(atTerrace.eye.y);
  // Mid-stairs is between, and the blend is continuous.
  let previousPitch = HIGH_PITCH_RADIANS;
  for (let y = 1.5; y >= -2.28; y -= 0.1) {
    const players = [
      { x: 6.8, z: -34, y },
      { x: 8, z: -34, y },
    ];
    const pitch = eyePitch(
      solve({ players, mode: "high" }).eye,
      solve({ players, mode: "high" }).target,
    );
    expect(pitch).toBeLessThanOrEqual(previousPitch + 1e-12);
    expect(previousPitch - pitch).toBeLessThan(3 * DEG);
    previousPitch = pitch;
  }
  // Same elevation outside the stairs x-range: no blend.
  const elsewhere = solve({
    players: [
      { x: 40, z: -43.6, y: -2.28 },
      { x: 44, z: -43.6, y: -2.28 },
    ],
    mode: "high",
  });
  expect(eyePitch(elsewhere.eye, elsewhere.target)).toBeCloseTo(
    HIGH_PITCH_RADIANS,
    12,
  );
});

test("free view eye stays under the roof near the landing (issue #95)", () => {
  const landing = [
    { x: 6.8, z: -43.6, y: -2.28 },
    { x: 8, z: -43.6, y: -2.28 },
  ];
  for (const pitch of [35 * DEG, 55 * DEG, 70 * DEG]) {
    for (const distance of [5, 12, 28]) {
      const { eye } = solve({ players: landing, mode: "free", pitch, distance });
      expect(eye.y).toBeLessThanOrEqual(-2.28 + 4.5 + 1e-9);
    }
  }
  // Outside the enclosure the ceiling does not apply.
  const meadow = solve({
    players: [
      { x: -1, z: 0 },
      { x: 1, z: 0 },
    ],
    mode: "free",
    pitch: 70 * DEG,
    distance: 28,
  });
  expect(meadow.eye.y).toBeGreaterThan(4.5);
});

test("free orbit keeps a split party inside the frame even under the roof", () => {
  const players = [
    { x: 7.4, z: -6, y: 1.5 },
    { x: 7.4, z: -43, y: -2.28 },
  ];
  for (const yaw of [4.2, 0, 1.4, 3, 5.6]) {
    for (const aspect of [16 / 9, 390 / 844]) {
      expectFramed(players, { mode: "free", aspect, yaw, pitch: 1.2, distance: 9 });
    }
  }
});

test("high view is below the arch by the middle of the descent", () => {
  const players = [6.8, 8].map(x => ({ x, y: -0.35, z: -34.2 }));
  const { eye, target } = expectFramed(players, { mode: "high" });
  expect(eyePitch(eye, target)).toBeCloseTo(28 * DEG, 6);
});
