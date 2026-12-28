/**
 * Shared two-player camera math for Logan's World.
 *
 * Pure TypeScript: no dependencies, no rendering, no browser APIs.
 * Controls, camera collision and Three.js integration live elsewhere;
 * this module only answers "where should the eye be, and what should
 * it look at?" for a given pair of players and camera request.
 *
 * Conventions
 * -----------
 * - Units are metres, Y is up, players stand on y = 0.
 * - Each player is {@link PLAYER_HEIGHT_M} tall: feet at y = 0,
 *   head at y = 1.7. Only horizontal positions are supplied.
 * - Angles are radians. Pitch is measured above the horizontal, so a
 *   larger pitch puts the eye higher and looks down more steeply.
 * - Yaw 0 puts the eye on the +Z side of the target, looking toward
 *   -Z. Positive yaw swings the eye toward +X (yaw = +90 degrees puts
 *   the eye on the +X side, looking toward -X).
 * - The vertical field of view is 50 degrees. The horizontal field of
 *   view follows from the supplied aspect ratio (width / height).
 *
 * Modes and chosen limits
 * -----------------------
 * - `free`: orbit with the supplied yaw; pitch is clamped to
 *   10..70 degrees and the requested distance (zoom) is clamped to
 *   5..28 m.
 * - `low`: locked view. Yaw is fixed at 0 and pitch at 20 degrees;
 *   the supplied yaw, pitch and distance are ignored. Distance adapts
 *   to keep both players framed, starting from a 9 m base.
 * - `high`: locked view. Yaw is fixed at 0 and pitch at 55 degrees;
 *   the supplied yaw, pitch and distance are ignored. Distance adapts
 *   to keep both players framed, starting from a 14 m base.
 *
 * Framing guarantee
 * -----------------
 * The target is the players' midpoint at mid-height (y = 0.85 m).
 * The effective distance is never less than the exact distance at
 * which every player's feet and head project inside
 * {@link FRAME_LIMIT_NDC} of the screen edge (0.88, i.e. a 12% margin
 * on every side) under the 50 degree vertical FOV. Framing wins over
 * zoom: if the players separate far enough, the camera pulls back
 * beyond the requested distance, and beyond the 28 m zoom bound if
 * that is what keeping both players on screen requires. The zoom
 * bound limits what the player can ask for, not how far the shared
 * camera will retreat to avoid losing someone.
 *
 * The required distance is a maximum of linear functions of the
 * player positions, so it changes continuously as players move: the
 * locked views track smoothly and never snap.
 *
 * Invalid input (non-finite numbers, a non-positive aspect, an empty
 * player list) falls back to safe defaults instead of producing NaN
 * eye positions, so a bad frame of input cannot blank the game.
 */

const DEG = Math.PI / 180;

/** Height of each player in metres; feet at y = 0, head at y = 1.7. */
export const PLAYER_HEIGHT_M = 1.7;

/** Height of the look-at target: the players' mid-height. */
export const TARGET_HEIGHT_M = PLAYER_HEIGHT_M / 2;

/** Vertical field of view, in radians (50 degrees). */
export const VERTICAL_FOV_RADIANS = 50 * DEG;

/**
 * Feet and heads are kept within this fraction of the screen
 * half-extent in normalised device coordinates: 0.88 leaves a 12%
 * margin between a player's head or feet and every screen edge.
 */
export const FRAME_LIMIT_NDC = 0.88;

/** Closest requested zoom in `free` mode, in metres. */
export const MIN_DISTANCE_M = 5;

/** Farthest requested zoom in `free` mode, in metres. */
export const MAX_DISTANCE_M = 28;

/** Distance used when the requested distance is not a finite number. */
export const DEFAULT_DISTANCE_M = 12;

/** Lowest eye pitch in `free` mode, in radians (10 degrees). */
export const MIN_PITCH_RADIANS = 10 * DEG;

/** Highest eye pitch in `free` mode, in radians (70 degrees). */
export const MAX_PITCH_RADIANS = 70 * DEG;

/** Pitch used when the requested pitch is not a finite number (35 degrees). */
export const DEFAULT_PITCH_RADIANS = 35 * DEG;

/** Fixed yaw for the locked `low` and `high` views, in radians. */
export const LOCKED_YAW_RADIANS = 0;

/** Fixed pitch for the locked `low` view, in radians (20 degrees). */
export const LOW_PITCH_RADIANS = 20 * DEG;

/** Fixed pitch for the locked `high` view, in radians (55 degrees). */
export const HIGH_PITCH_RADIANS = 55 * DEG;

/** Base distance for the `low` view before framing pulls it back, in metres. */
export const LOW_DISTANCE_M = 9;

/** Base distance for the `high` view before framing pulls it back, in metres. */
export const HIGH_DISTANCE_M = 14;

export type CameraMode = "free" | "low" | "high";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SolveCameraInput {
  /** Horizontal player positions in metres. Two players expected. */
  players: readonly { x: number; z: number }[];
  /** Orbit angle in radians; 0 looks toward -Z, positive toward +X eye. */
  yaw: number;
  /** Eye elevation above the horizontal, in radians. */
  pitch: number;
  /** Requested eye-to-target distance (zoom) in metres. */
  distance: number;
  /** Viewport aspect ratio, width / height. */
  aspect: number;
  mode: CameraMode;
}

export interface CameraSolution {
  eye: Vec3;
  target: Vec3;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Wrap an angle to (-PI, PI] so equivalent yaws solve identically. */
function wrapAngle(angle: number): number {
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  // atan2 returns -PI for an input of -PI; normalise to +PI so that
  // yaw = PI and yaw = -PI give bit-identical results.
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

/**
 * Solve the shared camera for the given players and request.
 *
 * See the module comment for conventions, mode behaviour, the chosen
 * limits and the framing guarantee.
 */
export function solveCamera(input: SolveCameraInput): CameraSolution {
  const players = input.players.filter(
    (player) => Number.isFinite(player.x) && Number.isFinite(player.z),
  );
  const framed = players.length > 0 ? players : [{ x: 0, z: 0 }];

  // Target: the players' midpoint (centroid, which is the midpoint
  // for two players) at mid-height.
  let midX = 0;
  let midZ = 0;
  for (const player of framed) {
    midX += player.x;
    midZ += player.z;
  }
  midX /= framed.length;
  midZ /= framed.length;
  const target: Vec3 = { x: midX, y: TARGET_HEIGHT_M, z: midZ };

  const aspect =
    Number.isFinite(input.aspect) && input.aspect > 0 ? input.aspect : 16 / 9;

  let yaw: number;
  let pitch: number;
  let baseDistance: number;
  if (input.mode === "low" || input.mode === "high") {
    // Locked views: fixed angle, adaptive distance. The supplied
    // yaw, pitch and distance are deliberately ignored so the view
    // is stable no matter what the controls last asked for.
    yaw = LOCKED_YAW_RADIANS;
    pitch = input.mode === "low" ? LOW_PITCH_RADIANS : HIGH_PITCH_RADIANS;
    baseDistance = input.mode === "low" ? LOW_DISTANCE_M : HIGH_DISTANCE_M;
  } else {
    yaw = wrapAngle(finiteOr(input.yaw, 0));
    pitch = clamp(
      finiteOr(input.pitch, DEFAULT_PITCH_RADIANS),
      MIN_PITCH_RADIANS,
      MAX_PITCH_RADIANS,
    );
    baseDistance = clamp(
      finiteOr(input.distance, DEFAULT_DISTANCE_M),
      MIN_DISTANCE_M,
      MAX_DISTANCE_M,
    );
  }

  // Camera basis. `back` points from the target toward the eye;
  // `right` and `up` span the image plane. With yaw 0 the eye sits
  // toward +Z looking toward -Z; positive yaw moves it toward +X.
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const back = {
    x: cosPitch * sinYaw,
    y: sinPitch,
    z: cosPitch * cosYaw,
  };
  const right = { x: cosYaw, y: 0, z: -sinYaw };
  const up = {
    x: -sinPitch * sinYaw,
    y: cosPitch,
    z: -sinPitch * cosYaw,
  };

  // Exact framing distance. For a point P, writing v = P - target,
  // its depth in front of an eye at target + d * back is
  // d - dot(v, back), and its image-plane coordinates are dot(v,
  // right) and dot(v, up), independent of d. Keeping the projected
  // point within FRAME_LIMIT_NDC of the edge therefore needs
  //   d >= dot(v, back) + |dot(v, right)| / (limit * tanH)
  //   d >= dot(v, back) + |dot(v, up)|    / (limit * tanV)
  // where tanV is the tangent of half the vertical FOV and tanH the
  // same for the horizontal FOV implied by the aspect ratio.
  const tanV = Math.tan(VERTICAL_FOV_RADIANS / 2);
  const tanH = tanV * aspect;
  let requiredDistance = 0;
  for (const player of framed) {
    for (const y of [0, PLAYER_HEIGHT_M]) {
      const vx = player.x - target.x;
      const vy = y - target.y;
      const vz = player.z - target.z;
      const alongBack = vx * back.x + vy * back.y + vz * back.z;
      const alongRight = vx * right.x + vy * right.y + vz * right.z;
      const alongUp = vx * up.x + vy * up.y + vz * up.z;
      const needed =
        alongBack +
        Math.max(
          Math.abs(alongRight) / (FRAME_LIMIT_NDC * tanH),
          Math.abs(alongUp) / (FRAME_LIMIT_NDC * tanV),
        );
      if (needed > requiredDistance) {
        requiredDistance = needed;
      }
    }
  }

  // Framing wins over zoom: never sit closer than the distance that
  // keeps both players' feet and heads inside the margin.
  const distance = Math.max(baseDistance, requiredDistance);

  return {
    eye: {
      x: target.x + distance * back.x,
      y: target.y + distance * back.y,
      z: target.z + distance * back.z,
    },
    target,
  };
}
