"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, type RefObject } from "react";
import type { PerspectiveCamera } from "three";
import { getArtworkViewportSize } from "@/lib/eyeControlMetrics";
import type { PhonePortalFraming } from "@/lib/portalPresentation";
import type { RibbonMotionSnapshot } from "@/lib/ribbonMotion";
import { getPhoneFraming, getRibbonCameraZoom, ribbonOrbitPosition } from "@/lib/ribbonOrbit";

export function OrbitCamera({ orbit, touchViewport, phoneFraming }: {
  orbit: RefObject<RibbonMotionSnapshot>;
  touchViewport: boolean;
  phoneFraming: RefObject<PhonePortalFraming>;
}) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    const viewport = getArtworkViewportSize(size.width, size.height);
    const amount = getPhoneFraming(viewport.width, viewport.height, touchViewport);
    phoneFraming.current = { amount, canvasToViewportY: size.height / viewport.height };
    (camera as PerspectiveCamera).zoom = getRibbonCameraZoom(viewport.width, viewport.height, size.height, amount);
    camera.updateProjectionMatrix();
  }, [camera, phoneFraming, size.width, size.height, touchViewport]);

  // Input -> camera -> projection-dependent controls, all before rendering.
  useFrame(({ camera, gl }) => {
    ribbonOrbitPosition(orbit.current.position, camera.position);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    if (process.env.NODE_ENV === "development") {
      gl.domElement.dataset.orbitTurns = orbit.current.position.toFixed(4);
    }
  }, -1);
  return null;
}
