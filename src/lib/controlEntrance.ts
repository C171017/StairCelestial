/** One clock carries the eye handoff, iris shaping and sculpture entrance.
 * Changing the interaction phase must never restart any of these motions. */
export const CONTROL_ENTRANCE_SECONDS = 2.4;
export const CONTROL_EYE_DISSOLVE_SECONDS = 0.42;
export const CONTROL_SHAPE_FORMED_SECONDS = 1.05;
export const CONTROL_ENTRANCE_TURNS = 1;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

/** While the ribbon prepares, ease toward the formed iris. Once the actual
 * world is ready, resume from the current pose on the next displayed frame. */
export function advanceControlEntranceTime(elapsed: number, delta: number, worldReady: boolean) {
  const step = Math.min(Math.max(0, delta), 0.08);
  const speed = worldReady ? 1 : clamp((CONTROL_SHAPE_FORMED_SECONDS - elapsed) / 0.4);
  return Math.min(CONTROL_ENTRANCE_SECONDS, elapsed + step * speed);
}

/** Integral of a gentle base speed plus sin² acceleration, with a soft landing.
 * It moves immediately, peaks halfway, and arrives with zero angular velocity. */
export function entranceTurnProgress(value: number) {
  const t = clamp(value);
  const accelerated = t - Math.sin(2 * Math.PI * t) / (2 * Math.PI);
  const slowStart = 2 * t - t * t;
  return 0.94 * accelerated + 0.06 * slowStart;
}

export function sampleControlEntrance(elapsed: number, reducedMotion = false) {
  if (reducedMotion) return {
    elapsed, reveal: 1, travel: 1, turn: 0, shapeMorph: 1,
  };
  // Shape, shading, and travel share a continuous clock with no sphere hold.
  const t = clamp(elapsed / CONTROL_ENTRANCE_SECONDS);
  const shapeMorph = smooth(elapsed / CONTROL_SHAPE_FORMED_SECONDS);
  return {
    elapsed,
    reveal: smooth(elapsed / CONTROL_EYE_DISSOLVE_SECONDS),
    shapeMorph,
    travel: entranceTurnProgress(t),
    turn: entranceTurnProgress(t) * Math.PI * 2 * CONTROL_ENTRANCE_TURNS
      * smooth(shapeMorph / 0.55),
  };
}

export type ControlEntrance = ReturnType<typeof sampleControlEntrance>;
