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
  PLAYER_HEIGHT_M,
  TARGET_HEIGHT_M,
  VERTICAL_FOV_RADIANS,
  solveCamera,
  type CameraMode,
  type SolveCameraInput,
  type Vec3,
} from "./src/camera";

const DEG = Math.PI / 180;

type Player = { x: number; z: number };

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

/** Assert both players' feet and heads fit inside the margin. */
function expectFramed(
  players: readonly Player[],
  input: Partial<SolveCameraInput>,
) {
  const aspect = input.aspect ?? 16 / 9;
  const { eye, target } = solve({ ...input, players });
  for (const player of players) {
    for (const y of [0, PLAYER_HEIGHT_M]) {
      const { depth, ndcX, ndcY } = project(
        { x: player.x, y, z: player.z },
        eye,
        target,
        aspect,
      );
      const context = JSON.stringify({ players, input, player, y, depth, ndcX, ndcY });
      if (!(depth > 0)) throw new Error(`point behind camera: ${context}`);
      if (Math.abs(ndcX) > FRAME_LIMIT_NDC + 1e-9) {
        throw new Error(`point outside horizontal margin: ${context}`);
      }
      if (Math.abs(ndcY) > FRAME_LIMIT_NDC + 1e-9) {
        throw new Error(`point outside vertical margin: ${context}`);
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
  expect(TARGET_HEIGHT_M).toBeCloseTo(0.85, 12);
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

test("feet and heads fit with margin across a sweep of requests", () => {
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
