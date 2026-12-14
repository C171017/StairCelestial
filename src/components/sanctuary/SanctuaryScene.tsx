"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { useRibbonMotion } from "@/hooks/useRibbonMotion";
import { initialRenderQualityTier, renderQualityBudget, type RenderQualityHints } from "@/lib/renderQuality";
import { MOBILE_SCROLL_QUERY } from "@/lib/nativeRibbonScroll";
import { type RibbonMotionSnapshot } from "@/lib/ribbonMotion";
import { advanceRibbonFocus, createRibbonFocus } from "@/lib/ribbonFocus";
import { getDoorAperture } from "@/lib/doorAperture";
import { chooseRibbonFocusSide } from "@/lib/ribbonFocusVisibility";
import { createRibbonSections, RIBBON_PITCH, RIBBON_RADIUS, RIBBON_TURNS, RIBBON_WIDTH } from "@/lib/ribbonGeometry";
import { sanctuaryProjects } from "@/lib/sanctuaryContent";
import { doorModelUrl } from "@/lib/doorStudies";
import { doorPlacement, doorShapeIndex } from "@/lib/doorPlacement";
import { ORBIT_FOV, ORBIT_HEIGHT, ORBIT_RADIUS, ribbonOrbitAngle } from "@/lib/ribbonOrbit";
import { IntroSceneReveal } from "@/components/scene/IntroSceneReveal";
import { WorkControl3D } from "@/components/scene/WorkControl3D";
import { PlayControl3D } from "@/components/scene/PlayControl3D";
import { usePortfolioStore } from "@/lib/store";
import { preloadStoneTextures, useStoneTextures } from "./useStoneTextures";
import { PorcelainRibbon } from "./PorcelainRibbon";
import { ProjectArtifact } from "./ProjectArtifact";
import { StudioLight } from "./SceneEnvironment";
import { OrbitSky } from "./OrbitSky";
import { OrbitCamera } from "./OrbitCamera";
import { FLOATING_DOOR_COUNT, readReviewSeed } from "@/lib/floatingDoor";
import { doorLocalToRibbon, doorRotation, fitDoorSupport, getDoorBase } from "@/lib/doorSupport";
import { doorPresentationSamples, type PhonePortalFraming } from "@/lib/portalPresentation";
import type { SanctuaryAtmosphere } from "@/lib/sanctuaryAtmosphere";
import type { StoneTextures } from "@/lib/mineralFinish";
import { AdaptiveQuality } from "./AdaptiveQuality";

const FOCUS_POSITION = { x: 0, y: 2.3, z: 4.2 };
const FOCUS_CAMERA = new THREE.Vector3(0, ORBIT_HEIGHT, ORBIT_RADIUS);
const FOCUS_SCALE = 1.7;

const doorModelUrls = sanctuaryProjects.map(project => doorModelUrl(project.study));

export type Selection = { index: number; turn: number; occurrence: number };
type Props = {
  active: boolean; selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
  onReady: () => void; onPlaceholder: (name: string) => void;
};

/** Compile the mounted scene, then actually draw it once behind the eye.
 * compileAsync alone misses the shadow and glass transmission passes. */
function useSceneWarmup(ready: boolean, onReady: () => void, textures: StoneTextures) {
  const gl = useThree(state => state.gl);
  const scene = useThree(state => state.scene);
  const camera = useThree(state => state.camera);
  const pending = useMemo(() => [textures.color, textures.roughness, textures.height], [textures]);
  const uploaded = useRef(0);
  const compiled = useRef(false);
  const [warming, setWarming] = useState(false);
  const drawn = useRef(false);
  const sent = useRef(false);
  const [failure, setFailure] = useState<Error | null>(null);
  useEffect(() => {
    if (!ready || sent.current) return;
    let cancelled = false;
    compiled.current = false;
    gl.compileAsync(scene, camera).then(() => {
      if (!cancelled) compiled.current = true;
    }).catch((error: unknown) => {
      if (!cancelled) setFailure(error instanceof Error ? error : new Error("Scene preparation failed"));
    });
    return () => { cancelled = true; };
  }, [ready, gl, scene, camera]);
  useFrame(() => {
    if (sent.current) return;
    // Upload one map per loading frame, overlapping shader compilation.
    if (uploaded.current < pending.length) {
      gl.initTexture(pending[uploaded.current++]);
      return;
    }
    if (!compiled.current) return;
    if (!warming) { setWarming(true); return; }
    // useFrame runs before the renderer. Wait until the next frame to release
    // the eye so the first draw cannot consume any of the entrance clock.
    if (!drawn.current) { drawn.current = true; return; }
    sent.current = true;
    setWarming(false);
    onReady();
  });
  if (failure) throw failure;
  return warming;
}

function RibbonWorld({
  active, selection, onSelect, motion, orbit, ribbonFrame, phoneFraming, mobileArtwork, atmosphere, ready, onReady,
}: Pick<Props, "active" | "selection" | "onSelect" | "onReady"> & {
  ready: boolean;
  atmosphere: RefObject<SanctuaryAtmosphere>;
  mobileArtwork: boolean;
  motion: RefObject<RibbonMotionSnapshot>;
  orbit: RefObject<RibbonMotionSnapshot>;
  ribbonFrame: RefObject<THREE.Group | null>;
  phoneFraming: RefObject<PhonePortalFraming>;
}) {
  // Prepare every shape before entry so scrolling into another occurrence
  // cannot suspend the visible world.
  const doorModels = useGLTF(doorModelUrls);
  const textures = useStoneTextures(mobileArtwork);
  const warming = useSceneWarmup(ready, onReady, textures);
  const bases = useMemo(() => doorModels.map(model => getDoorBase(model.scene)), [doorModels]);
  const apertures = useMemo(() => doorModels.map(model => getDoorAperture(model.scene)), [doorModels]);
  const compact = useThree(state => state.size.width < 650);
  const focusObstacle = useMemo(() => {
    // Opaque marble can batch half-turns while retaining every bevel and normal.
    const sections = createRibbonSections(RIBBON_RADIUS, RIBBON_WIDTH, RIBBON_TURNS, 96);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const group = new THREE.Group().add(...sections.map(section => {
      section.boundsTree = new MeshBVH(section);
      const mesh = new THREE.Mesh(section, material);
      mesh.raycast = acceleratedRaycast;
      return mesh;
    }));
    return { group, sections, material };
  }, []);
  useEffect(() => () => {
    focusObstacle.sections.forEach(section => section.dispose()); focusObstacle.material.dispose();
  }, [focusObstacle]);
  const transform = ribbonFrame;
  const scrollGroup = useRef<THREE.Group>(null);
  const [cycle, setCycle] = useState(0);
  const cycleRef = useRef(0);
  const anchor = useMemo(() => new THREE.Vector3(), []);
  const focus = useRef(createRibbonFocus());
  const viewRotation = useMemo(() => new THREE.Quaternion(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  // A fresh visit gets a new arrangement; rerenders and reverse scrolling keep
  // every existing occurrence intact, including its focus target.
  const [arrangementSeed] = useState(readReviewSeed);
  const reduced = useRef(false);
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => { reduced.current = query.matches; };
    update(); query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const slots = useMemo(() => Array.from({ length: FLOATING_DOOR_COUNT }, (_, i) => i - 9), []);
  const doors = useMemo(() => slots.map(slot => {
    const occurrence = slot + cycle * 3;
    const placement = doorPlacement(occurrence, arrangementSeed);
    const studyIndex = doorShapeIndex(occurrence, sanctuaryProjects.length, arrangementSeed);
    const support = fitDoorSupport({ ...placement, turn: placement.turn - cycle }, bases[studyIndex], RIBBON_RADIUS, RIBBON_WIDTH, false, true);
    const presentationSamples = doorPresentationSamples(support, apertures[studyIndex]);
    return { slot, occurrence, placement, studyIndex, support, presentationSamples, anchor: doorLocalToRibbon(support, new THREE.Vector3(0, 1.45, 0)) };
  }), [slots, cycle, arrangementSeed, bases, apertures]);
  const selectedOccurrence = selection?.occurrence;
  const selectedDoor = doors.find(door => door.occurrence === selectedOccurrence);
  const focusSide = useMemo(() => selectedDoor ? chooseRibbonFocusSide(
    focusObstacle.group, selectedDoor.support, apertures[selectedDoor.studyIndex],
    { focusScale: FOCUS_SCALE, focusPosition: FOCUS_POSITION, cameraPosition: FOCUS_CAMERA },
  ).side : 1, [selectedDoor, focusObstacle, apertures]);
  useFrame((_, delta) => {
    if (!transform.current || !scrollGroup.current) return;
    const position = motion.current.position;
    const nextCycle = Math.floor(position);
    if (cycleRef.current !== nextCycle) { cycleRef.current = nextCycle; setCycle(nextCycle); }
    scrollGroup.current.position.y = -(position - cycle) * RIBBON_PITCH;
    if (selectedDoor) {
      anchor.copy(selectedDoor.anchor);
      anchor.y -= (position - cycle) * RIBBON_PITCH;
    }
    advanceRibbonFocus(focus.current, selectedDoor ? anchor : null, delta, {
      focusScale: FOCUS_SCALE, reducedMotion: reduced.current,
      // Frame the selected door; the audio control follows the transformed spiral axis.
      focusPosition: FOCUS_POSITION,
      doorYaw: (selectedDoor?.support.yaw ?? 0) + (focusSide === -1 ? Math.PI : 0),
      cameraPosition: FOCUS_CAMERA,
      viewYaw: ribbonOrbitAngle(orbit.current.position),
    });
    transform.current.position.set(focus.current.x, focus.current.y, focus.current.z);
    transform.current.scale.setScalar(focus.current.scale);
    transform.current.rotation.set(focus.current.pitch, focus.current.yaw, 0);
    transform.current.quaternion.premultiply(viewRotation.setFromAxisAngle(up, focus.current.viewYaw));
  }, -0.5);
  const ribbon = <group ref={transform}><group ref={scrollGroup} position={[0, -(motion.current.position - cycle) * RIBBON_PITCH, 0]}>
    <PorcelainRibbon textures={textures} sections={focusObstacle.sections} cycle={cycle} />
    {doors.map(({ occurrence, placement, studyIndex, support, presentationSamples }) => {
      const project = sanctuaryProjects[studyIndex];
      const selected = selection?.occurrence === occurrence;
      // Preserve animation and material state when an occurrence moves to a
      // new pool slot. Modulo IDs stay unique across the contiguous pool.
      const maskId = ((occurrence % slots.length) + slots.length) % slots.length + 1;
      return <group key={occurrence} position={support.position} rotation={doorRotation(support)} scale={support.scale}>
        <ProjectArtifact doorScene={doorModels[studyIndex].scene} aperture={apertures[studyIndex]} focusSide={focusSide} maskId={maskId} study={project.study} project={project} selected={selected} enabled={active && (!selection || selected)} dimmed={!!selection && !selected}
          presentation={{ obstacle: focusObstacle.group, root: scrollGroup, samples: presentationSamples, phoneFraming }}
          compact={compact} onSelect={() => {
            if (selected) window.open(project.url, "_blank", "noopener,noreferrer");
            else onSelect({ index: studyIndex, turn: placement.turn, occurrence });
          }} />
      </group>;
    })}
  </group></group>;
  return <>
    <IntroSceneReveal warming={warming}>{ribbon}</IntroSceneReveal>
    <WorkControl3D active={active} warming={warming} ribbonMotion={motion} atmosphere={atmosphere} ribbonFrame={ribbonFrame} />
  </>;
}

function Content(props: Props & { touchViewport: boolean; hints: RenderQualityHints }) {
  const [skyReady, setSkyReady] = useState(false);
  const handleSkyReady = useCallback(() => setSkyReady(true), []);
  const [environmentReady, setEnvironmentReady] = useState(false);
  const handleEnvironmentReady = useCallback(() => setEnvironmentReady(true), []);
  const ribbonFrame = useRef<THREE.Group>(null);
  const phoneFraming = useRef<PhonePortalFraming>({ amount: 0, canvasToViewportY: 1 });
  const preparingInteriors = usePortfolioStore(state => state.introPlayPhase !== "hidden");
  const [mobileArtwork] = useState(() => props.touchViewport);
  useEffect(() => { preloadStoneTextures(mobileArtwork); }, [mobileArtwork]);
  useEffect(() => {
    if (preparingInteriors) sanctuaryProjects.forEach(project => useGLTF.preload(`/models/sanctuary/${project.model}.glb`));
  }, [preparingInteriors]);
  const reflectionScene = useRef<THREE.Scene | null>(null);
  const { active, selection, onSelect } = props;
  const onNavigate = useCallback(() => onSelect(null), [onSelect]);
  const { motion, orbit, atmosphere } = useRibbonMotion({ enabled: active, paused: selection !== null, onUserNavigate: onNavigate });
  return <>
    <AdaptiveQuality enabled={active} hints={props.hints} />
    <OrbitCamera orbit={orbit} touchViewport={props.touchViewport} phoneFraming={phoneFraming} />
    <StudioLight mobile={mobileArtwork} atmosphere={atmosphere} reflectionScene={reflectionScene} onReady={handleEnvironmentReady} />
    <PlayControl3D theme="cloud" anchorHeight={2.8} ribbonMotion={motion} ribbonFrame={ribbonFrame} atmosphere={atmosphere} />
    <Suspense fallback={null}>
      {/* Finish the immutable sky before allowing the entrance to reveal it. */}
      <OrbitSky mobile={mobileArtwork} onReady={handleSkyReady} atmosphere={atmosphere} reflectionScene={reflectionScene} />
    </Suspense>
    <Suspense fallback={null}>
      <RibbonWorld {...props} ready={skyReady && environmentReady} motion={motion} orbit={orbit}
        ribbonFrame={ribbonFrame} phoneFraming={phoneFraming} mobileArtwork={mobileArtwork} atmosphere={atmosphere} />
    </Suspense>
  </>;
}

export function SanctuaryScene(props: Props) {
  const [nativeViewport, setNativeViewport] = useState(() => window.matchMedia(MOBILE_SCROLL_QUERY).matches);
  const [hints] = useState<RenderQualityHints>(() => ({
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    denseTouchDisplay: nativeViewport && window.devicePixelRatio >= 2,
  }));
  const initialBudget = renderQualityBudget(initialRenderQualityTier(hints), window.devicePixelRatio);
  useEffect(() => {
    const query = window.matchMedia(MOBILE_SCROLL_QUERY);
    const update = () => setNativeViewport(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  // Mobile's canvas is pinned; scroll cannot change its dimensions.
  // ResizeObserver still handles orientation and actual size changes.
  return <Canvas camera={{ position: [0, ORBIT_HEIGHT, ORBIT_RADIUS], fov: ORBIT_FOV, near: 0.1, far: 2400 }} dpr={initialBudget.dpr} shadows
    resize={{ scroll: !nativeViewport }}
    gl={{ antialias: true, alpha: false, stencil: true, powerPreference: "high-performance" }}
    onCreated={({ camera, gl }) => {
      camera.lookAt(0, 0, 0);
      gl.toneMapping = THREE.ACESFilmicToneMapping;
      gl.toneMappingExposure = 1.0;
      gl.transmissionResolutionScale = initialBudget.transmissionScale;
      gl.setClearColor("#dceaf0");
    }}><Content {...props} hints={hints} touchViewport={nativeViewport} /></Canvas>;
}
