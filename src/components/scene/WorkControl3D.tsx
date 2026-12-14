"use client";

import { Html } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import type gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { CONTROL_SPIN_AXIS, useControlMotion } from "@/hooks/useControlMotion";
import { entranceTurnProgress } from "@/lib/controlEntrance";
import { spiralControlAnchor } from "@/lib/spiralControlAnchor";
import { setLocalMaterialOpacity } from "@/lib/materialReveal";
import { setInteractiveHoverScale, setPointerCursor } from "@/lib/interactiveHoverZoom";
import type { RibbonMotionSnapshot } from "@/lib/ribbonMotion";
import type { SanctuaryAtmosphere } from "@/lib/sanctuaryAtmosphere";

function questionMarkGeometry() {
  // A single extrusion keeps the hook and square dot on the same rotation axis.
  const hook = new THREE.Shape();
  hook.moveTo(-0.34, 0.19);
  hook.bezierCurveTo(-0.33, 0.39, -0.2, 0.5, 0.01, 0.5);
  hook.bezierCurveTo(0.21, 0.5, 0.34, 0.39, 0.34, 0.22);
  hook.bezierCurveTo(0.34, 0.01, 0.1, 0.01, 0.1, -0.14);
  hook.lineTo(0.1, -0.17);
  hook.lineTo(-0.1, -0.17);
  hook.lineTo(-0.1, -0.12);
  hook.bezierCurveTo(-0.1, 0.07, 0.12, 0.09, 0.12, 0.22);
  hook.bezierCurveTo(0.12, 0.36, -0.12, 0.37, -0.12, 0.19);
  hook.closePath();
  const dot = new THREE.Shape();
  dot.moveTo(-0.105, -0.5);
  dot.lineTo(-0.105, -0.29);
  dot.lineTo(0.105, -0.29);
  dot.lineTo(0.105, -0.5);
  dot.closePath();
  return new THREE.ExtrudeGeometry([hook, dot], {
    depth: 0.19, curveSegments: 16,
    // Three r175 triangulates the end caps from the first bevel ring.
    bevelSegments: 1, bevelSize: 0.006, bevelThickness: 0.006,
  }).center();
}

export function WorkControl3D({ active, warming, ribbonMotion, atmosphere, ribbonFrame }: {
  active: boolean;
  warming: boolean;
  ribbonMotion: RefObject<RibbonMotionSnapshot>;
  atmosphere: RefObject<SanctuaryAtmosphere>;
  ribbonFrame: RefObject<THREE.Group | null>;
}) {
  const motion = useControlMotion(active, ribbonMotion, atmosphere);
  const geometry = useMemo(questionMarkGeometry, []);
  const anchor = useRef<THREE.Group>(null);
  const hover = useRef<THREE.Group>(null);
  const tween = useRef<gsap.core.Tween | null>(null);
  const mark = useRef<THREE.Mesh>(null);
  const face = useRef<THREE.MeshBasicMaterial>(null);
  const side = useRef<THREE.MeshBasicMaterial>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const entrance = useRef(0);
  const hit = useRef<THREE.Mesh>(null);
  const hovered = useRef(false);
  useEffect(() => () => {
    tween.current?.kill();
    if (hovered.current) setPointerCursor(false);
  }, []);

  // Let nearer doors win the normal scene hit test. Marble is decorative,
  // so also check the ribbon itself before accepting a hit through it.
  const raycast = useCallback<THREE.Mesh["raycast"]>(function (this: THREE.Mesh, ray, hits) {
    if (!link.current || link.current.hidden) return;
    const first = hits.length;
    THREE.Mesh.prototype.raycast.call(this, ray, hits);
    if (hits.length === first) return;
    const stone = ribbonFrame.current?.getObjectByName("porcelain-ribbon");
    if (stone && ray.intersectObject(stone)[0]?.distance < hits[first].distance) hits.length = first;
  }, [ribbonFrame]);

  useFrame(({ camera, size }, delta) => {
    if (!anchor.current || !mark.current || !face.current || !side.current) return;
    const { reduced, shade, sway } = motion.current;
    const step = Math.min(delta, 0.08);
    if (active) entrance.current = reduced ? 1 : Math.min(1, entrance.current + step / 1.65);
    const reveal = THREE.MathUtils.smoothstep(entrance.current, 0, 0.85);

    // Two heights on the very same world axis, including during door focus.
    const frame = ribbonFrame.current;
    frame?.updateWorldMatrix(true, false);
    spiralControlAnchor(frame?.matrixWorld, 0, anchor.current.position);
    anchor.current.quaternion.copy(camera.quaternion);
    mark.current.scale.setScalar(1.72 * (0.65 + 0.35 * reveal));
    if (hit.current) {
      // Account for the camera zoom used on tall phone canvases.
      const distance = camera.position.distanceTo(anchor.current.position);
      const minSize = 44 * 2 * distance / (size.height * camera.projectionMatrix.elements[5]);
      hit.current.scale.set(Math.max(1.3, minSize), Math.max(1.85, minSize), 1);
    }
    const turn = entranceTurnProgress(entrance.current) * Math.PI * 2;
    mark.current.quaternion.setFromAxisAngle(CONTROL_SPIN_AXIS, turn - 0.36 - sway);
    face.current.color.setRGB(shade, shade, shade, THREE.SRGBColorSpace);
    const edge = THREE.MathUtils.lerp(0.18, 0.78, shade);
    side.current.color.setRGB(edge, edge, edge, THREE.SRGBColorSpace);
    setLocalMaterialOpacity(face.current, reveal);
    setLocalMaterialOpacity(side.current, reveal);
    mark.current.visible = warming || reveal > 0;
    const hidden = reveal < 0.35;
    if (link.current && link.current.hidden !== hidden) link.current.hidden = hidden;
  });

  function syncHover() {
    const highlighted = hovered.current || !!link.current?.matches(":focus-visible");
    setInteractiveHoverScale(hover.current, highlighted, tween);
  }

  function setHovered(value: boolean) {
    if (hovered.current === value) return;
    hovered.current = value;
    setPointerCursor(value);
    syncHover();
  }

  function handlePointer(e: ThreeEvent<PointerEvent>) {
    const front = e.intersections[0]?.object === e.object;
    if (front) e.stopPropagation();
    setHovered(front);
  }

  return <group ref={anchor}>
    <group ref={hover}>
      <mesh ref={mark} geometry={geometry} visible={false}>
        <meshBasicMaterial ref={face} attach="material-0" alphaHash stencilWrite stencilRef={0} stencilFunc={THREE.EqualStencilFunc} fog={false} toneMapped={false} />
        <meshBasicMaterial ref={side} attach="material-1" alphaHash stencilWrite stencilRef={0} stencilFunc={THREE.EqualStencilFunc} fog={false} toneMapped={false} />
      </mesh>
    </group>
    <mesh ref={hit} visible={false} raycast={raycast}
      onPointerMove={handlePointer} onPointerOut={() => setHovered(false)}
      onPointerDown={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation();
        if (e.delta < 8 && e.intersections[0]?.object === e.object) link.current?.click();
      }}>
      <planeGeometry />
    </mesh>
    <Html center style={{ pointerEvents: "none" }} zIndexRange={[25, 21]}>
      <a ref={link} hidden href="https://work.c171017.com/" target="_blank" rel="noopener noreferrer"
        aria-label="Explore my work (opens in a new tab)" className="work-control"
        onFocus={syncHover} onBlur={syncHover} />
    </Html>
  </group>;
}
