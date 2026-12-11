export interface JoystickVector {
  dx: number;
  dy: number;
  knobX: number;
  knobY: number;
  active: boolean;
}

/**
 * Convert pointer offset from joystick center into normalized movement vector
 * and clamped visual thumbstick coordinates.
 */
export function computeJoystickVector(
  dxPx: number,
  dyPx: number,
  maxRadius: number,
  deadzoneRatio = 0.12,
): JoystickVector {
  if (
    !Number.isFinite(dxPx) ||
    !Number.isFinite(dyPx) ||
    !Number.isFinite(maxRadius) ||
    maxRadius <= 0
  ) {
    return { dx: 0, dy: 0, knobX: 0, knobY: 0, active: false };
  }

  const dist = Math.hypot(dxPx, dyPx);
  const deadzonePx = maxRadius * Math.max(0, Math.min(0.9, deadzoneRatio));
  if (dist <= deadzonePx || dist === 0) {
    return { dx: 0, dy: 0, knobX: 0, knobY: 0, active: false };
  }

  const clampedDist = Math.min(dist, maxRadius);
  const nx = dxPx / dist;
  const ny = dyPx / dist;
  const mag = clampedDist / maxRadius;

  return {
    dx: nx * mag,
    dy: ny * mag,
    knobX: nx * clampedDist,
    knobY: ny * clampedDist,
    active: true,
  };
}
