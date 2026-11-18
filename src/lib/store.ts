import { create } from "zustand";
import {
  CLIMB_SCALE,
  DOOR_POOL_SIZE,
  LOOP_LENGTH,
  SCROLL_START_OFFSET,
} from "./spiral";
import type { DoorFocusTarget } from "./doorCameraFocus";
import type { Project } from "./projects";

const INITIAL_VIRTUAL_STAIR_INDEX = SCROLL_START_OFFSET * CLIMB_SCALE;
const INITIAL_SCROLL_PROGRESS =
  ((INITIAL_VIRTUAL_STAIR_INDEX % LOOP_LENGTH) + LOOP_LENGTH) %
  LOOP_LENGTH /
  LOOP_LENGTH;

export type IntroPlayPhase = "hidden" | "awaitClick" | "entering" | "active";

/** Stairs, doors, and scroll input unlock only after the main reveal finishes. */
export function isPortfolioSceneInteractive(phase: IntroPlayPhase): boolean {
  return phase === "active";
}

type PortfolioState = {
  activeDoorId: string | null;
  openedDoorId: string | null;
  currentProject: Project | null;
  scrollProgress: number;
  virtualStairIndex: number;
  introStarsOpacity: number;
  introMainOpacity: number;
  introShootingStarIntensity: number;
  /** Per pool slot: virtual stair index for door, or -1 if hidden */
  doorPoolVirtualIndices: number[];
  focusedDoorId: string | null;
  doorFocusTarget: DoorFocusTarget | null;
  /** Door stair index the camera zooms toward */
  focusVirtualIndex: number | null;
  /** Camera scroll index when focus started — scroll delta clears focus */
  focusScrollAnchor: number | null;
  sceneBootstrapped: boolean;
  ribbonReady: boolean;
  /** Wall-clock ms when the consent intro started (scroll + stars stay in sync). */
  introEpochMs: number | null;
  /** Seconds since introEpochMs; updated while the scene runs. */
  introAtmosphereElapsed: number;
  introPlayPhase: IntroPlayPhase;
  introPlayEnteredByClick: boolean;
  setActiveDoor: (doorId: string | null) => void;
  setOpenedDoor: (doorId: string | null, project: Project | null) => void;
  setScrollProgress: (progress: number) => void;
  setVirtualStairIndex: (index: number) => void;
  setDoorPoolVirtualIndices: (indices: number[]) => void;
  setDoorFocus: (
    doorId: string,
    target: DoorFocusTarget,
    virtualIndex: number,
  ) => void;
  clearDoorFocus: () => void;
  resetDoors: () => void;
  setSceneBootstrapped: (bootstrapped: boolean) => void;
  setIntroEpochMs: (epochMs: number) => void;
  setIntroAtmosphereElapsed: (elapsed: number) => void;
  setIntroReveal: (
    reveal: Partial<
      Pick<
        PortfolioState,
        "introStarsOpacity" | "introMainOpacity" | "introShootingStarIntensity"
      >
    >,
  ) => void;
  setIntroPlayPhase: (
    phase: IntroPlayPhase,
    options?: { enteredByClick?: boolean },
  ) => void;
};

export const usePortfolioStore = create<PortfolioState>((set) => ({
  activeDoorId: null,
  openedDoorId: null,
  currentProject: null,
  scrollProgress: INITIAL_SCROLL_PROGRESS,
  virtualStairIndex: INITIAL_VIRTUAL_STAIR_INDEX,
  introStarsOpacity: 0,
  introMainOpacity: 0,
  introShootingStarIntensity: 0,
  doorPoolVirtualIndices: Array.from({ length: DOOR_POOL_SIZE }, () => -1),
  focusedDoorId: null,
  doorFocusTarget: null,
  focusVirtualIndex: null,
  focusScrollAnchor: null,
  sceneBootstrapped: false,
  ribbonReady: false,
  introEpochMs: null,
  introAtmosphereElapsed: 0,
  introPlayPhase: "hidden",
  introPlayEnteredByClick: false,
  setActiveDoor: (doorId) => set({ activeDoorId: doorId }),
  setOpenedDoor: (doorId, project) =>
    set({
      openedDoorId: doorId,
      currentProject: project,
      activeDoorId: doorId,
    }),
  setScrollProgress: (scrollProgress) => set({ scrollProgress }),
  setVirtualStairIndex: (virtualStairIndex) => set({ virtualStairIndex }),
  setDoorPoolVirtualIndices: (doorPoolVirtualIndices) =>
    set({ doorPoolVirtualIndices }),
  setDoorFocus: (doorId, doorFocusTarget, focusVirtualIndex) =>
    set((state) => ({
      focusedDoorId: doorId,
      doorFocusTarget,
      focusVirtualIndex,
      focusScrollAnchor: state.virtualStairIndex,
    })),
  clearDoorFocus: () =>
    set({
      focusedDoorId: null,
      doorFocusTarget: null,
      focusVirtualIndex: null,
      focusScrollAnchor: null,
    }),
  resetDoors: () =>
    set({
      activeDoorId: null,
      openedDoorId: null,
      currentProject: null,
      focusedDoorId: null,
      doorFocusTarget: null,
      focusVirtualIndex: null,
      focusScrollAnchor: null,
    }),
  setSceneBootstrapped: (sceneBootstrapped) => set({ sceneBootstrapped }),
  setIntroEpochMs: (introEpochMs) => set({ introEpochMs }),
  setIntroAtmosphereElapsed: (introAtmosphereElapsed) =>
    set({ introAtmosphereElapsed }),
  setIntroReveal: (reveal) => set(reveal),
  setIntroPlayPhase: (phase, options) =>
    set({
      introPlayPhase: phase,
      ...(options?.enteredByClick !== undefined
        ? { introPlayEnteredByClick: options.enteredByClick }
        : {}),
    }),
}));
