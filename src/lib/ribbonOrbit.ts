import * as THREE from "three";
import type { RibbonMotionSnapshot } from "./ribbonMotion";

/** Half the previous scroll rotation; idle makes one orbit in 160 seconds. */
export const RIBBON_ORBIT_RATIO = 0.25;

export function syncRibbonOrbit(motion: RibbonMotionSnapshot, orbit: RibbonMotionSnapshot) {
  orbit.position = motion.position * RIBBON_ORBIT_RATIO;
  orbit.velocity = motion.velocity * RIBBON_ORBIT_RATIO;
}

export const ORBIT_RADIUS = 24;
export const ORBIT_HEIGHT = 5.2;
export const ORBIT_FOV = 42;

/** Blend out the phone framing as a touch viewport opens toward tablet size. */
export function getPhoneFraming(viewportWidth: number, viewportHeight: number, touchViewport: boolean) {
  return touchViewport ? 1 - THREE.MathUtils.smoothstep(Math.min(viewportWidth, viewportHeight), 440, 740) : 0;
}

/** Frame against the shorter side so rotation preserves object sizes. */
export function getRibbonCameraZoom(viewportWidth: number, viewportHeight: number, canvasHeight: number, phoneFraming = 0) {
  const shortSide = Math.min(viewportWidth, viewportHeight);
  // Leave room for the outer edge of the spiral at the widest orbit angles.
  return shortSide / canvasHeight * (1 + 0.10 * phoneFraming);
}

/** Wrap only the trigonometric input, never the accumulated navigation state. */
export function ribbonOrbitAngle(turns: number) {
  return -(turns % 1) * Math.PI * 2;
}

export function ribbonOrbitPosition(turns: number, target = new THREE.Vector3()) {
  const angle = ribbonOrbitAngle(turns);
  return target.set(Math.sin(angle) * ORBIT_RADIUS, ORBIT_HEIGHT, Math.cos(angle) * ORBIT_RADIUS);
}
