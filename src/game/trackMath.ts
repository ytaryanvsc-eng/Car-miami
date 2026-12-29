/**
 * Deterministic endless 6-lane Miami coastal highway spline.
 * Forward travel direction is toward -Z.
 * Right side (+X) faces Biscayne Bay / Ocean & sandy beach.
 * Left side (-X) faces Ocean Drive Art Deco Historic District & skyline towers.
 */

export const LANE_WIDTH = 3.75;
export const SHOULDER_WIDTH = 1.45;
export const LANE_COUNT = 6;
export const ROAD_WIDTH = LANE_COUNT * LANE_WIDTH + SHOULDER_WIDTH * 2; // 25.4m
export const HALF_ROAD = ROAD_WIDTH * 0.5; // 12.7m

// Lane indices 0..5 from left (-X) to right (+X):
// 0, 1, 2: Oncoming carriageway (moving +Z toward player)
// 3, 4, 5: Forward carriageway (moving -Z with player)
export const LANE_OFFSETS = [
  -LANE_WIDTH * 2.5, // -9.375 (far left oncoming fast)
  -LANE_WIDTH * 1.5, // -5.625 (middle oncoming)
  -LANE_WIDTH * 0.5, // -1.875 (inner oncoming)
  LANE_WIDTH * 0.5,  // +1.875 (inner forward fast)
  LANE_WIDTH * 1.5,  // +5.625 (middle forward)
  LANE_WIDTH * 2.5,  // +9.375 (far right forward cruising)
];

export const CURB_WIDTH = 0.7;
export const SIDEWALK_WIDTH = 5.6;

/**
 * Smooth lateral centerline offset X(z) with gentle Miami coastal sweepers.
 */
export function roadCenterX(z: number): number {
  const introRamp = Math.min(1, Math.abs(z) / 180);
  const w = introRamp * introRamp * (3 - 2 * introRamp);
  const x =
    Math.sin(z * 0.0026) * 32 +
    Math.sin(z * 0.0062 + 1.1) * 13 +
    Math.cos(z * 0.0014 - 0.6) * 18 -
    Math.cos(-0.6) * 18;
  return x * w;
}

/**
 * Numerical derivative dX/dZ for tangent & road heading angle.
 */
export function roadSlopeX(z: number): number {
  const eps = 0.5;
  return (roadCenterX(z + eps) - roadCenterX(z - eps)) / (2 * eps);
}

/**
 * Road heading angle in radians around Y axis, pointing along -Z travel.
 */
export function roadYaw(z: number): number {
  const dx = roadCenterX(z - 1) - roadCenterX(z + 1);
  return Math.atan2(dx, -2);
}

/**
 * Gentle second derivative curvature used for chevron markers & camera roll.
 */
export function roadCurvature(z: number): number {
  const eps = 2.0;
  return (roadCenterX(z + eps) - 2 * roadCenterX(z) + roadCenterX(z - eps)) / (eps * eps);
}

/**
 * Subtle elevation undulations like coastal causeways & bridge rises.
 */
export function roadHeightY(z: number): number {
  const introRamp = Math.min(1, Math.abs(z) / 220);
  const w = introRamp * introRamp * (3 - 2 * introRamp);
  const h =
    (Math.sin(z * 0.0041) * 0.5 + 0.5) * 3.0 +
    (Math.cos(z * 0.0095 + 0.7) * 0.5 + 0.5) * 1.0;
  return h * w;
}

export function roadSlopeY(z: number): number {
  const eps = 0.5;
  return (roadHeightY(z + eps) - roadHeightY(z - eps)) / (2 * eps);
}

/**
 * Deterministic hash (0..1) for endless repeatable procedural placement.
 */
export function hash1D(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function hash2D(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Endless coastal highway tunnels along -Z (first tunnel starts early at z = -230)
export const TUNNEL_FIRST_Z = -230;
export const TUNNEL_PERIOD = 620;
export const TUNNEL_LENGTH = 170;

/**
 * Returns true if world coordinate z lies inside any coastal tunnel span (with optional margin).
 */
export function isInTunnel(z: number, margin = 0): boolean {
  if (z > TUNNEL_FIRST_Z + margin) return false;
  const distPastFirst = TUNNEL_FIRST_Z - z;
  const cyclePos = ((distPastFirst % TUNNEL_PERIOD) + TUNNEL_PERIOD) % TUNNEL_PERIOD;
  return cyclePos <= TUNNEL_LENGTH + margin || cyclePos >= TUNNEL_PERIOD - margin;
}

/**
 * Smooth 0..1 enclosure factor inside tunnels for lighting, rain shelter, and fog blending.
 */
export function tunnelFactor(z: number): number {
  if (z > TUNNEL_FIRST_Z) return 0;
  const distPastFirst = TUNNEL_FIRST_Z - z;
  const cyclePos = ((distPastFirst % TUNNEL_PERIOD) + TUNNEL_PERIOD) % TUNNEL_PERIOD;
  if (cyclePos > TUNNEL_LENGTH) return 0;
  const fade = 16;
  const enter = Math.min(1, cyclePos / fade);
  const exit = Math.min(1, (TUNNEL_LENGTH - cyclePos) / fade);
  const t = Math.min(enter, exit);
  return t * t * (3 - 2 * t);
}

/**
 * Returns the nearest tunnel entrance Z coordinate at or behind a given anchorZ.
 */
export function getTunnelStartZ(index: number): number {
  return TUNNEL_FIRST_Z - index * TUNNEL_PERIOD;
}
