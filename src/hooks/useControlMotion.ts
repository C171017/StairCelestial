import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import { MathUtils, Vector3 } from "three";
import { RIBBON_CRUISE_SPEED, type RibbonMotionSnapshot } from "@/lib/ribbonMotion";
import type { SanctuaryAtmosphere } from "@/lib/sanctuaryAtmosphere";

export const CONTROL_SPIN_AXIS = new Vector3(0.25, 1, 0.12).normalize();

/** Both sculptures sway with ribbon speed and fade from black at noon to white at midnight. */
export function useControlMotion(
  active: boolean,
  ribbonMotion?: RefObject<RibbonMotionSnapshot>,
  atmosphere?: RefObject<SanctuaryAtmosphere>,
) {
  const motion = useRef({ reduced: false, speed: 0, angle: 0, sway: 0, shade: 0 });
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => { motion.current.reduced = query.matches; };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useFrame((_, dt) => {
    const state = motion.current;
    state.shade = (1 - Math.cos(atmosphere?.current.solarPhase ?? 0)) / 2;
    if (active && !state.reduced) {
      const ribbonSpeed = Math.abs(ribbonMotion?.current.velocity ?? 0);
      const spinSpeed = 0.045 + 0.025 * ribbonSpeed / RIBBON_CRUISE_SPEED;
      const step = Math.min(dt, 0.05);
      state.speed = MathUtils.damp(state.speed, spinSpeed, 0.8, step);
      state.angle += step * state.speed;
    }
    state.sway = state.reduced ? 0 : Math.sin(state.angle) * 0.26;
  });
  return motion;
}
