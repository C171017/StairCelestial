"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { useSiteAudio } from "@/hooks/useSiteAudio";
import type { RibbonMotionSnapshot } from "@/lib/ribbonMotion";
import { AUDIO_CONSENT_TIMING } from "@/lib/audioConsentTiming";
import {
  getArtworkViewportSize,
  getPlayControlMobileSizeScale,
  getPlayCubeEdgeLength,
  getPlayDockScale,
  getPlayIntroScale,
  getPlayTetrahedronRadius,
  PLAY_INNER_RING_LOCAL_RADIUS,
  PLAY_IRIS_LOCAL_RADIUS,
  PLAY_PRIMARY_RING_LOCAL_RADIUS,
  svgRadiusToLocal,
} from "@/lib/eyeControlMetrics";
import {
  PLAY_DOCK_NDC,
  PLAY_DOCK_TILT,
  PLAY_DOCK_VIEW_DISTANCE,
  PLAY_INTRO_NDC,
  PLAY_INTRO_VIEW_DISTANCE,
} from "@/lib/playControlLayout";
import { usePortfolioStore } from "@/lib/store";
import {
  setInteractiveHoverScale,
  setPointerCursor,
} from "@/lib/interactiveHoverZoom";
import { CloudPlayShape } from "./CloudPlayShape";
import type { SanctuaryAtmosphere } from "@/lib/sanctuaryAtmosphere";
import { advanceControlEntranceTime, CONTROL_ENTRANCE_SECONDS, CONTROL_SHAPE_FORMED_SECONDS, sampleControlEntrance } from "@/lib/controlEntrance";
import { spiralControlAnchor } from "@/lib/spiralControlAnchor";
import { getViewportAnchorPosition } from "@/lib/viewportAnchor";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const _faceA = new THREE.Vector3();
const _faceB = new THREE.Vector3();
const _faceC = new THREE.Vector3();
const _faceAb = new THREE.Vector3();
const _faceAc = new THREE.Vector3();
const _faceNormal = new THREE.Vector3();
const _faceTarget = new THREE.Vector3(0, 0, -1);
const PLAY_FACE_ICON_ROTATION = -Math.PI / 2 + 0.22;
const CLOUD_CONTROL_FINAL_SCALE = 12.25;

/**
 * Rotate geometry so one equilateral face lies in XY (normal -Z).
 * Parent `lookAt(camera)` points local -Z at the camera, so the play state
 * shows that real tetrahedron face head-on as a triangle.
 */
function alignTetrahedronFaceToBillboard(geo: THREE.BufferGeometry) {
  const index = geo.getIndex();
  const pos = geo.getAttribute("position");
  if (!pos) return;

  let bestDot = Infinity;
  const bestNormal = new THREE.Vector3(0, 0, 1);

  const faceCount = (index?.count ?? pos.count) / 3;
  for (let f = 0; f < faceCount; f++) {
    const a = index ? index.getX(f * 3) : f * 3;
    const b = index ? index.getX(f * 3 + 1) : f * 3 + 1;
    const c = index ? index.getX(f * 3 + 2) : f * 3 + 2;
    _faceA.fromBufferAttribute(pos, a);
    _faceB.fromBufferAttribute(pos, b);
    _faceC.fromBufferAttribute(pos, c);
    _faceAb.subVectors(_faceB, _faceA);
    _faceAc.subVectors(_faceC, _faceA);
    _faceNormal.crossVectors(_faceAb, _faceAc).normalize();
    const dot = _faceNormal.z;
    if (dot < bestDot) {
      bestDot = dot;
      bestNormal.copy(_faceNormal);
    }
  }

  const q = new THREE.Quaternion().setFromUnitVectors(bestNormal, _faceTarget);
  geo.applyQuaternion(q);
  // Vertex toward +X so the silhouette reads as play ▶.
  geo.rotateZ(-Math.PI / 2 + PLAY_FACE_ICON_ROTATION);
  geo.computeVertexNormals();
}

/** Regular tetrahedron: loading phase shows one face (triangle); fly-away shows full 3D. */
function createPlayTetrahedronGeometry() {
  const geo = new THREE.TetrahedronGeometry(getPlayTetrahedronRadius(), 0);
  alignTetrahedronFaceToBillboard(geo);
  return geo;
}

type FlyPose = {
  ndcX: number;
  ndcY: number;
  distance: number;
  scale: number;
  tiltX: number;
  tiltY: number;
  tiltZ: number;
  billboard: number;
};

export function PlayControl3D({ theme = "original", ribbonMotion, ribbonFrame, anchorHeight, atmosphere }: {
  theme?: "original" | "cloud";
  ribbonMotion?: RefObject<RibbonMotionSnapshot>;
  ribbonFrame?: RefObject<THREE.Group | null>;
  anchorHeight?: number;
  atmosphere?: RefObject<SanctuaryAtmosphere>;
}) {
  const cloud = theme === "cloud";
  const groupRef = useRef<THREE.Group>(null);
  const hoverVisualRef = useRef<THREE.Group>(null);
  const hoverTweenRef = useRef<gsap.core.Tween | null>(null);
  const hitRef = useRef<THREE.Mesh>(null);
  const chromeGroupRef = useRef<THREE.Group>(null);
  const riseTime = useRef(0);
  const entranceRef = useRef(sampleControlEntrance(0));
  const playMeshRef = useRef<THREE.Mesh>(null);
  const playEdgeRef = useRef<THREE.LineSegments>(null);
  const cubeMeshRef = useRef<THREE.Mesh>(null);
  const cubeEdgeRef = useRef<THREE.LineSegments>(null);
  const introScaleRef = useRef(1);
  const dockScaleRef = useRef(0.4);
  const mobileShapeScaleRef = useRef(1);
  const flyPoseRef = useRef<FlyPose>({
    ndcX: PLAY_INTRO_NDC.x,
    ndcY: PLAY_INTRO_NDC.y,
    distance: PLAY_INTRO_VIEW_DISTANCE,
    scale: 1,
    tiltX: 0,
    tiltY: 0,
    tiltZ: 0,
    billboard: 1,
  });
  const enterStartedRef = useRef(false);
  const awaitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const awaitStartMsRef = useRef(0);
  const reducedMotionRef = useRef(prefersReducedMotion());

  const ndcScratch = useMemo(() => new THREE.Vector3(), []);
  const rayScratch = useMemo(() => new THREE.Vector3(), []);
  const worldPos = useMemo(() => new THREE.Vector3(), []);
  const axisAnchor = useMemo(() => new THREE.Vector3(), []);
  const worldOrientation = useMemo(() => new THREE.Quaternion(), []);
  const lookTarget = useMemo(() => new THREE.Vector3(), []);
  const faceOnQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const dockQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const dockEuler = useMemo(() => new THREE.Euler(), []);

  const { camera, size } = useThree();
  const introPlayPhase = usePortfolioStore((s) => s.introPlayPhase);
  const {
    soundEnabled,
    setSoundEnabled,
    toggleSound,
    unlockFromGesture,
    playConsentSting,
    fadeAmbientIn,
    fadeAmbientOut,
  } = useSiteAudio();

  const tetrahedronGeometry = useMemo(() => createPlayTetrahedronGeometry(), []);
  const controlBodyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: cloud ? "#ccdde2" : "#d2c8b7",
        emissive: cloud ? "#728e98" : "#8a7d68",
        emissiveIntensity: cloud ? 0.08 : 0.3,
        roughness: cloud ? 0.26 : 0.8,
        metalness: cloud ? 0.22 : 0,
        depthTest: !cloud,
        depthWrite: !cloud,
        flatShading: true,
      }),
    [cloud],
  );
  const controlEdgeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: cloud ? "#7697a1" : "#79d4df",
        depthTest: !cloud,
        opacity: 0.46,
        transparent: true,
        toneMapped: false,
      }),
    [cloud],
  );
  const tetrahedronEdgeGeometry = useMemo(
    () => new THREE.EdgesGeometry(tetrahedronGeometry, 24),
    [tetrahedronGeometry],
  );
  const hitGeometry = useMemo(
    () => new THREE.SphereGeometry(cloud ? 0.17 : PLAY_IRIS_LOCAL_RADIUS, 12, 8),
    [cloud],
  );
  const innerRingGeometry = useMemo(
    () =>
      new THREE.TorusGeometry(
        PLAY_INNER_RING_LOCAL_RADIUS,
        svgRadiusToLocal(0.35),
        8,
        64,
      ),
    [],
  );
  const innerRingMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: cloud ? "#7697a1" : "#79d4df",
        depthTest: !cloud,
        transparent: true,
        opacity: 0.58,
        toneMapped: false,
      }),
    [cloud],
  );
  const softRingGeometry = useMemo(
    () =>
      new THREE.TorusGeometry(
        PLAY_PRIMARY_RING_LOCAL_RADIUS,
        svgRadiusToLocal(0.45),
        8,
        64,
      ),
    [],
  );
  const softRingMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: cloud ? "#b4a58c" : "#59636a",
        depthTest: !cloud,
        transparent: true,
        opacity: 0.55,
      }),
    [cloud],
  );

  const cubeGeometry = useMemo(() => {
    const edge = getPlayCubeEdgeLength();
    return new THREE.BoxGeometry(edge, edge, edge);
  }, []);
  const cubeEdgeGeometry = useMemo(
    () => new THREE.EdgesGeometry(cubeGeometry, 24),
    [cubeGeometry],
  );

  const syncShapeVisibility = useCallback((playing: boolean) => {
    if (playMeshRef.current) {
      playMeshRef.current.visible = !playing;
    }
    if (playEdgeRef.current) {
      playEdgeRef.current.visible = !playing;
    }
    if (cubeMeshRef.current) {
      cubeMeshRef.current.visible = playing;
    }
    if (cubeEdgeRef.current) {
      cubeEdgeRef.current.visible = playing;
    }
  }, []);

  const applyMobileShapeScale = useCallback(() => {
    const scale = mobileShapeScaleRef.current;
    if (playMeshRef.current) playMeshRef.current.scale.setScalar(scale);
    if (playEdgeRef.current) playEdgeRef.current.scale.setScalar(scale);
    if (cubeMeshRef.current) cubeMeshRef.current.scale.setScalar(scale);
    if (cubeEdgeRef.current) cubeEdgeRef.current.scale.setScalar(scale);
    if (hitRef.current) hitRef.current.scale.setScalar(scale);
  }, []);

  const runMainReveal = useCallback(
    (duration: number, onComplete: () => void) => {
      const run = () => {
        const revealState = {
          main: usePortfolioStore.getState().introMainOpacity,
          shooting: usePortfolioStore.getState().introShootingStarIntensity,
          stars: usePortfolioStore.getState().introStarsOpacity,
        };
        gsap.to(revealState, {
          main: 1,
          shooting: 1,
          stars: 1,
          duration,
          ease: "sine.inOut",
          onUpdate: () => {
            usePortfolioStore.getState().setIntroReveal({
              introMainOpacity: revealState.main,
              introShootingStarIntensity: revealState.shooting,
              introStarsOpacity: revealState.stars,
            });
          },
          onComplete,
        });
      };

      if (!usePortfolioStore.getState().sceneBootstrapped) {
        const unsub = usePortfolioStore.subscribe((state) => {
          if (state.sceneBootstrapped) {
            unsub();
            run();
          }
        });
        return;
      }
      run();
    },
    [],
  );

  const syncScaleFromViewport = useCallback(() => {
    if (!size.width || !size.height) return;
    const cam = camera as THREE.PerspectiveCamera;
    const controlViewport = getArtworkViewportSize(size.width, size.height);
    introScaleRef.current = getPlayIntroScale(
      cam,
      PLAY_INTRO_VIEW_DISTANCE,
      size.width,
      size.height,
      controlViewport.width,
      controlViewport.height,
    );
    if (!cloud) {
      dockScaleRef.current = getPlayDockScale(
        cam,
        PLAY_DOCK_VIEW_DISTANCE,
        size.width,
        size.height,
        controlViewport.width,
        controlViewport.height,
      );
      mobileShapeScaleRef.current = getPlayControlMobileSizeScale(
        controlViewport.width,
        controlViewport.height,
      );
      applyMobileShapeScale();
    }
    const phase = usePortfolioStore.getState().introPlayPhase;
    if (phase === "hidden" || phase === "awaitClick") {
      flyPoseRef.current.scale = introScaleRef.current;
    }
  }, [applyMobileShapeScale, camera, cloud, size.height, size.width]);

  useLayoutEffect(() => {
    syncScaleFromViewport();
  }, [syncScaleFromViewport, introPlayPhase]);

  useEffect(() => {
    if (cloud) return;

    const viewport = window.visualViewport;
    const handleViewportChange = () => {
      syncScaleFromViewport();
    };

    window.addEventListener("resize", handleViewportChange);
    viewport?.addEventListener("resize", handleViewportChange);
    viewport?.addEventListener("scroll", handleViewportChange);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      viewport?.removeEventListener("resize", handleViewportChange);
      viewport?.removeEventListener("scroll", handleViewportChange);
    };
  }, [cloud, syncScaleFromViewport]);

  const runFlyTween = useCallback((duration: number) => {
    const pose = flyPoseRef.current;
    gsap.to(pose, {
      ndcX: PLAY_DOCK_NDC.x,
      ndcY: PLAY_DOCK_NDC.y,
      distance: PLAY_DOCK_VIEW_DISTANCE,
      scale: dockScaleRef.current,
      tiltX: PLAY_DOCK_TILT[0],
      tiltY: PLAY_DOCK_TILT[1],
      tiltZ: PLAY_DOCK_TILT[2],
      billboard: 0,
      duration,
      ease: "power2.inOut",
    });
  }, []);

  const beginEnter = useCallback(
    (byClick: boolean) => {
      if (enterStartedRef.current) return;
      enterStartedRef.current = true;

      if (awaitTimeoutRef.current) {
        clearTimeout(awaitTimeoutRef.current);
        awaitTimeoutRef.current = null;
      }

      const t = AUDIO_CONSENT_TIMING;
      const reduced = reducedMotionRef.current;
      const flyDur = reduced ? t.reducedFlyDuration : t.flyDuration;
      usePortfolioStore.getState().setIntroPlayPhase("entering", {
        enteredByClick: byClick,
      });

      if (byClick) {
        unlockFromGesture();
        playConsentSting();
        setSoundEnabled(true);
        syncShapeVisibility(true);
      }

      if (reduced) {
        const pose = flyPoseRef.current;
        pose.ndcX = PLAY_DOCK_NDC.x;
        pose.ndcY = PLAY_DOCK_NDC.y;
        pose.distance = PLAY_DOCK_VIEW_DISTANCE;
        pose.scale = dockScaleRef.current;
        pose.tiltX = PLAY_DOCK_TILT[0];
        pose.tiltY = PLAY_DOCK_TILT[1];
        pose.tiltZ = PLAY_DOCK_TILT[2];
        pose.billboard = 0;
      } else if (!cloud) {
        runFlyTween(flyDur);
      }

      if (cloud) return; // The visible rise and ribbon reveal share the frame clock below.
      runMainReveal(reduced ? t.reducedMainReveal : t.mainRevealDuration, () => {
        usePortfolioStore.getState().setIntroPlayPhase("active");
        fadeAmbientIn();
      });
    },
    [
      cloud,
      fadeAmbientIn,
      playConsentSting,
      runFlyTween,
      runMainReveal,
      setSoundEnabled,
      syncShapeVisibility,
      unlockFromGesture,
    ],
  );

  const startAwaitTimer = useCallback(() => {
    const t = AUDIO_CONSENT_TIMING;
    const reduced = reducedMotionRef.current;
    const awaitDurationMs =
      (cloud ? (reduced ? 0 : 0.5) : reduced ? t.reducedClickAwait : t.clickAwaitDuration) * 1000;

    awaitStartMsRef.current = performance.now();
    enterStartedRef.current = false;

    awaitTimeoutRef.current = setTimeout(() => {
      beginEnter(false);
    }, awaitDurationMs);
  }, [beginEnter, cloud]);

  useEffect(() => {
    if (introPlayPhase !== "awaitClick") return;
    startAwaitTimer();
    return () => {
      if (awaitTimeoutRef.current) {
        clearTimeout(awaitTimeoutRef.current);
        awaitTimeoutRef.current = null;
      }
    };
  }, [introPlayPhase, startAwaitTimer]);

  useEffect(() => {
    if (introPlayPhase === "hidden") return;
    syncShapeVisibility(soundEnabled);
  }, [introPlayPhase, soundEnabled, syncShapeVisibility]);

  const handleClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      const phase = usePortfolioStore.getState().introPlayPhase;
      if (phase === "awaitClick") {
        beginEnter(true);
        return;
      }
      if (phase !== "active" && !(cloud && phase === "entering")) return;

      const next = toggleSound();
      syncShapeVisibility(next);
      if (next) {
        unlockFromGesture();
        fadeAmbientIn();
      } else {
        fadeAmbientOut();
      }
    },
    [
      beginEnter,
      cloud,
      fadeAmbientIn,
      fadeAmbientOut,
      toggleSound,
      syncShapeVisibility,
      unlockFromGesture,
    ],
  );

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const phase = usePortfolioStore.getState().introPlayPhase;
    if (phase === "hidden") {
      group.visible = false;
      return;
    }

    group.visible = true;
    const chrome = chromeGroupRef.current;
    if (chrome) {
      chrome.visible = !cloud && phase === "awaitClick";
    }
    const pose = flyPoseRef.current;
    if (cloud) {
      if (phase !== "active") {
        const store = usePortfolioStore.getState();
        const reduced = reducedMotionRef.current;
        riseTime.current = advanceControlEntranceTime(riseTime.current, delta, store.ribbonReady);
        entranceRef.current = sampleControlEntrance(riseTime.current, reduced);
        if (phase === "entering" && store.ribbonReady) {
          const opacity = reduced ? 1 : THREE.MathUtils.smoothstep(riseTime.current, CONTROL_SHAPE_FORMED_SECONDS, CONTROL_ENTRANCE_SECONDS);
          if (opacity !== store.introMainOpacity) store.setIntroReveal({ introMainOpacity: opacity });
          if (opacity === 1) {
            store.setIntroPlayPhase("active");
            fadeAmbientIn();
          }
        }
      } else if (entranceRef.current.travel < 1) {
        entranceRef.current = sampleControlEntrance(CONTROL_ENTRANCE_SECONDS, reducedMotionRef.current);
      }
      // Once docked, keep the audio target clear of the question mark below.
      if (hitRef.current) hitRef.current.scale.setScalar(phase === "active" ? 0.78 : 1);
      const entrance = entranceRef.current;
      // The intro matches the SVG after camera zoom. The settled control shares
      // the ribbon and portals' world scale and responsive projection.
      const introScale = introScaleRef.current / (camera as THREE.PerspectiveCamera).zoom;
      pose.scale = THREE.MathUtils.lerp(introScale, CLOUD_CONTROL_FINAL_SCALE, entrance.travel);
      pose.billboard = 1 - entrance.travel;

    }
    getViewportAnchorPosition(
      camera,
      cloud ? PLAY_INTRO_NDC : { x: pose.ndcX, y: pose.ndcY },
      cloud ? PLAY_INTRO_VIEW_DISTANCE : pose.distance,
      worldPos,
      ndcScratch,
      rayScratch,
    );
    // The ribbon focus runs first. Resolve its actual world axis rather than
    // pinning the control to the viewport or the untransformed scene origin.
    if (cloud) {
      const frame = ribbonFrame?.current;
      frame?.updateWorldMatrix(true, false);
      spiralControlAnchor(frame?.matrixWorld, anchorHeight ?? camera.position.y, axisAnchor);
      worldPos.lerp(axisAnchor, 1 - pose.billboard);
    }
    group.position.copy(worldPos);

    const baseScale = pose.scale;
    let motionScale = 1;
    let motionRotZ = 0;

    if (!cloud && phase === "awaitClick" && !reducedMotionRef.current) {
      const t = state.clock.elapsedTime;
      const period = AUDIO_CONSENT_TIMING.idleMotionPeriod;
      const wobble = Math.sin((t / period) * Math.PI * 2);
      const elapsedAwait =
        awaitStartMsRef.current > 0
          ? (performance.now() - awaitStartMsRef.current) / 1000
          : 0;
      const idleBlend = THREE.MathUtils.smoothstep(
        elapsedAwait,
        AUDIO_CONSENT_TIMING.eyeVanishAfterOpen,
        AUDIO_CONSENT_TIMING.eyeVanishAfterOpen + 0.45,
      );
      motionRotZ = wobble * AUDIO_CONSENT_TIMING.idleRotateAmplitude * idleBlend;
      motionScale =
        1 + wobble * AUDIO_CONSENT_TIMING.idleScalePulse * idleBlend;
    }

    group.scale.setScalar(baseScale * motionScale);

    // Face-on to camera: one actual tetrahedron face reads as the play triangle.
    lookTarget.copy(camera.position);
    group.lookAt(lookTarget);
    if (!cloud && phase === "awaitClick" && !reducedMotionRef.current) {
      group.rotateZ(motionRotZ);
    }
    // Only the entrance is billboarded. The settled sculpture has a world
    // orientation, so orbiting changes the faces and reflections we see.
    if (cloud) group.quaternion.slerp(worldOrientation, 1 - pose.billboard);
    faceOnQuaternion.copy(group.quaternion);

    if (phase !== "awaitClick" && !cloud) {
      dockEuler.set(pose.tiltX, pose.tiltY, pose.tiltZ);
      dockQuaternion.setFromEuler(dockEuler);
      group.quaternion
        .copy(faceOnQuaternion)
        .slerp(dockQuaternion, 1 - pose.billboard);
    }
  });

  const pointerHandlers = {
    // A touch pointerdown is not a Safari audio activation gesture. Wait for
    // the completed tap; this also keeps swipe navigation from toggling audio.
    onClick: handleClick,
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setPointerCursor(true);
      setInteractiveHoverScale(hoverVisualRef.current, true, hoverTweenRef);
    },
    onPointerOut: () => {
      setPointerCursor(false);
      setInteractiveHoverScale(hoverVisualRef.current, false, hoverTweenRef);
    },
  };

  return (
    <group ref={groupRef} visible={false}>
      <group ref={hoverVisualRef}>
        <group ref={chromeGroupRef}>
          <mesh geometry={softRingGeometry} material={softRingMaterial} />
          <mesh geometry={innerRingGeometry} material={innerRingMaterial} />
        </group>

        {cloud &&
          <CloudPlayShape playing={soundEnabled} active={introPlayPhase === "active"}
            entrance={entranceRef} ribbonMotion={ribbonMotion} atmosphere={atmosphere} />
        }
        <group visible={!cloud}>
        <mesh
          ref={playMeshRef}
          geometry={tetrahedronGeometry}
          material={controlBodyMaterial}
        />
        <lineSegments
          ref={playEdgeRef}
          geometry={tetrahedronEdgeGeometry}
          material={controlEdgeMaterial}
        />

        <mesh
          ref={cubeMeshRef}
          geometry={cubeGeometry}
          material={controlBodyMaterial}
          visible={false}
        />
        <lineSegments
          ref={cubeEdgeRef}
          geometry={cubeEdgeGeometry}
          material={controlEdgeMaterial}
          visible={false}
        />
        </group>
      </group>

      <mesh ref={hitRef} geometry={hitGeometry} {...pointerHandlers}>
        <meshBasicMaterial
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
