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
 * - Units are metres, Y is up. A player position locates the feet:
 *   `x`/`z` are the horizontal position and the optional `y` is the
 *   foot elevation on a slope, defaulting to 0 on flat ground.
 *   Height sampling belongs to the caller; this module only frames
 *   the elevations it is given, at full precision. World coordinates
 *   are never quantized here — pixelation is a rendering choice, and
 *   snapping the camera or the players to a grid would make slopes
 *   step instead of glide.
 * - Each player is framed as a full body, not a point: the wider
 *   adventurer is {@link PLAYER_WIDTH_M} wide, {@link PLAYER_DEPTH_M}
 *   deep and {@link PLAYER_HEIGHT_M} tall, feet at their elevation
 *   `y`. Elevations may be negative (a dip or pit below the
 *   reference height).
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
 * - Enclosed descent (the blue stairs, issue #95): when both
 *   players are far north (z < -20) and below the meadow
 *   reference (mean foot elevation under 1.5 m, falling to
 *   -2.28 m at the landing), the high view blends toward the
 *   low view — pitch 55 -> 28 degrees, base distance 14 -> 9 m,
 *   target looking 2.5 m ahead down the stairs — so the tunnel
 *   roof stops covering the picture and the player can see
 *   where the stairs go. The blend is a smoothstep of mean
 *   elevation, so it glides with no snap, and framing still
 *   wins: the look-ahead target is framed around, not past.
 *   In `free` mode the same enclosure caps the eye under the
 *   roof: eye height may not exceed mean foot elevation +
 *   4.5 m, by flattening the eye toward the target. This
 *   deliberately overrides the free-view 10 degree minimum
 *   pitch at the landing (35 degrees at distance 12 becomes
 *   about 17.6 degrees; some inputs reach about 7 degrees):
 *   staying out of the roof wins over the pitch floor, and
 *   only inside the enclosure. The look-ahead also moves
 *   the target up to 2.5 m from the players' midpoint while
 *   enclosed; outside the enclosure the target is exactly
 *   the midpoint described below.
 *
 * Framing guarantee
 * -----------------
 * The target is the players' midpoint: the XZ midpoint horizontally,
 * and vertically the mean foot elevation plus mid-height
 * ({@link TARGET_HEIGHT_M}, 0.865 m). For two players that is also
 * the midpoint between the lowest feet and the highest head, so a
 * player up a slope raises the target by half their elevation gain
 * and the eye rises with it.
 * The effective distance is never less than the exact distance at
 * which every player's conservative full-body bounds, at their
 * actual elevations, project inside {@link FRAME_LIMIT_NDC} in
 * normalised device
 * coordinates (0.88, which leaves 6% of the full viewport dimension
 * clear at every edge) under the 50 degree vertical FOV. Framing
 * wins over zoom: if the players separate far enough, the camera
 * pulls back beyond the requested distance, and beyond the 28 m
 * zoom bound if
 * that is what keeping both players on screen requires. The zoom
 * bound limits what the player can ask for, not how far the shared
 * camera will retreat to avoid losing someone.
 *
 * The required distance is a maximum of linear functions of the
 * player positions (elevation included), so it changes continuously
 * as players move or climb: the locked views track smoothly and
 * never snap.
 *
 * Pixel-resolution readability is a consequence, not a constraint:
 * this solver never crops a player or caps the distance to make
 * sprites bigger. Full-body framing pulls the camera back farther
 * than the old feet/head-point framing did, especially in portrait,
 * so at wide separations the framed players get smaller at low
 * internal resolutions (the test suite pins the projected heights
 * and body edge clearance at 640x360 and 360x640). If they read too
 * small, that is an art/arena decision for the caller, flagged
 * rather than hidden by clipping someone at the edge. When the
 * bounds already fit at the requested zoom, the requested distance
 * is preserved exactly.
 *
 * Invalid input (non-finite numbers, a non-positive aspect, an empty
 * player list) falls back to safe defaults instead of producing NaN
 * eye positions, so a bad frame of input cannot blank the game.
 */

const DEG = Math.PI / 180;

/**
 * Height of the taller adventurer in metres; feet at their
 * elevation `y` (default 0), head at `y + 1.73`.
 */
export const PLAYER_HEIGHT_M = 1.73;

/** Width of the wider adventurer in metres. */
export const PLAYER_WIDTH_M = 1.28;

/** Depth of the wider adventurer in metres. */
export const PLAYER_DEPTH_M = 0.81;

/**
 * Conservative horizontal body radius in metres: half the diagonal
 * of the wider adventurer's width/depth footprint. Framing a square
 * of this half-extent around each player, in the camera's right and
 * forward axes, contains the body at any facing angle.
 */
export const PLAYER_BODY_RADIUS_M =
  Math.hypot(PLAYER_WIDTH_M, PLAYER_DEPTH_M) / 2;

/**
 * Height of the look-at target above the players' mean foot
 * elevation: mid-height, 0.865 m. On flat ground the target is at
 * y = 0.865 m.
 */
export const TARGET_HEIGHT_M = PLAYER_HEIGHT_M / 2;

/** Vertical field of view, in radians (50 degrees). */
export const VERTICAL_FOV_RADIANS = 50 * DEG;

/**
 * Full-body bounds are kept within this fraction of the screen
 * half-extent in normalised device coordinates. 0.88 leaves 0.12 of
 * the half-extent clear at each edge, which is 6% of the full
 * viewport dimension per edge (e.g. 21.6 px at 360 px wide, 38.4 px
 * at 640 px wide) when a point sits exactly on the limit.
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

/** Pitch the high view blends to at the bottom of the enclosed descent. */
export const STAIRS_PITCH_RADIANS = 28 * DEG;
/** Base distance the high view blends to on the enclosed descent. */
export const STAIRS_DISTANCE_M = 9;
/** Metres the target looks ahead (toward -Z) at full enclosure. */
export const STAIRS_LOOK_AHEAD_M = 2.5;
/** Free-view eye ceiling above mean foot elevation while enclosed. */
export const STAIRS_CEILING_M = 4.5;

export type CameraMode = "free" | "low" | "high";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraPlayerPosition {
  /** Horizontal position in metres. */
  x: number;
  z: number;
  /**
   * Foot elevation in metres (terrain height under the player).
   * Optional; defaults to 0. May be negative. A non-finite value is
   * treated as 0.
   */
  y?: number;
}

export interface SolveCameraInput {
  /** Player foot positions in metres. Two players expected. */
  players: readonly CameraPlayerPosition[];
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
  const players = input.players
    .filter(
      (player) => Number.isFinite(player.x) && Number.isFinite(player.z),
    )
    .map((player) => ({
      x: player.x,
      // Foot elevation; omitted or non-finite means flat ground.
      y: finiteOr(player.y ?? 0, 0),
      z: player.z,
    }));
  const framed = players.length > 0 ? players : [{ x: 0, y: 0, z: 0 }];

  // Target: the players' midpoint (centroid, which is the midpoint
  // for two players). Horizontally that is the XZ midpoint;
  // vertically it is the mean foot elevation plus mid-height, so
  // the target (and with it the eye) rises by half of one player's
  // elevation gain on a slope.
  let midX = 0;
  let midY = 0;
  let midZ = 0;
  for (const player of framed) {
    midX += player.x;
    midY += player.y;
    midZ += player.z;
  }
  midX /= framed.length;
  midY /= framed.length;
  midZ /= framed.length;
  const target: Vec3 = { x: midX, y: midY + TARGET_HEIGHT_M, z: midZ };

  // Enclosed-descent factor: 0 on the meadow/terrace, 1 at the
  // landing. Gated on far-north z so ordinary dips elsewhere
  // never trigger it; smoothstep of mean elevation so the
  // blend glides as the players descend.
  const smooth = (amount: number) => {
    const t = clamp(amount, 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Get below the arch before mid-flight. Fade the spatial boundaries
  // as well so a split party crossing them cannot snap the camera.
  // The first room (z < -40.6) is wider than the stairs. Its side walls
  // must not tilt the camera, so the x range opens with depth there.
  const roomWide = 6 * smooth((-40 - midZ) / 2);
  const enclosure =
    smooth((1.5 - midY) / 1.6) *
    smooth((-20 - midZ) / 6) *
    smooth(Math.min(midX - 4, 11 - midX) + roomWide);
  if (input.mode !== "low") target.z -= STAIRS_LOOK_AHEAD_M * enclosure;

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
    pitch =
      input.mode === "low"
        ? LOW_PITCH_RADIANS
        : HIGH_PITCH_RADIANS +
          (STAIRS_PITCH_RADIANS - HIGH_PITCH_RADIANS) * enclosure;
    baseDistance =
      input.mode === "low"
        ? LOW_DISTANCE_M
        : HIGH_DISTANCE_M + (STAIRS_DISTANCE_M - HIGH_DISTANCE_M) * enclosure;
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

  const fit = (pitch: number): Vec3 => {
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
    // Horizontal forward axis (target toward eye, flattened). Body
    // bounds are a square of PLAYER_BODY_RADIUS_M half-extent in the
    // camera's right/forward axes at foot and head height: eight
    // corners per player. The radius is half the footprint diagonal,
    // so the square contains the wider adventurer (1.28 x 0.81 m) at
    // any facing angle, including depth toward the camera. That is
    // deliberately conservative — a point-framed camera clipped
    // bodies at portrait edges (issue #28) — and it is still a
    // maximum of linear functions, so distance stays continuous as
    // players move, climb or orbit.
    const forward = { x: sinYaw, z: cosYaw };
    let requiredDistance = 0;
    for (const player of framed) {
      for (const y of [player.y, player.y + PLAYER_HEIGHT_M]) {
        for (const side of [-1, 1]) {
          for (const depth of [-1, 1]) {
            const vx =
              player.x +
              side * PLAYER_BODY_RADIUS_M * right.x +
              depth * PLAYER_BODY_RADIUS_M * forward.x -
              target.x;
            const vy = y - target.y;
            const vz =
              player.z +
              side * PLAYER_BODY_RADIUS_M * right.z +
              depth * PLAYER_BODY_RADIUS_M * forward.z -
              target.z;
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
      }
    }

    // Framing wins over zoom: never sit closer than the distance that
    // keeps both players' full bodies inside the margin. When the
    // bounds already fit, the requested/base distance is preserved.
    const distance = Math.max(baseDistance, requiredDistance);

    const eye: Vec3 = {
      x: target.x + distance * back.x,
      y: target.y + distance * back.y,
      z: target.z + distance * back.z,
    };
    return eye;
  };
  const eye = fit(pitch);
  if (input.mode !== "free" || !enclosure) return { eye, target };

  // Lowering pitch changes the projection of both bodies. Refit the
  // distance for each candidate instead of tilting a solved camera.
  const ceiling = midY + STAIRS_CEILING_M;
  if (eye.y <= ceiling) return { eye, target };
  const limit = eye.y + (ceiling - eye.y) * enclosure;
  let lo = 0, hi = pitch, safe = fit(0);
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const candidate = fit(mid);
    if (candidate.y <= limit) {
      safe = candidate;
      lo = mid;
    } else hi = mid;
  }
  return { eye: safe, target };
}
