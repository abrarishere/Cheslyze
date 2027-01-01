import type { UciOptionValue } from "./engineLibrary";

export type GameMode = "human" | "engine" | "engineEngine";

export function isEnginePlayingTurn(
  mode: GameMode | null,
  sideToMove: string | undefined,
  engineSide: "w" | "b",
  isPrimary: boolean,
  playerColor: "w" | "b" | null,
): boolean {
  if (mode === "engineEngine") return sideToMove === engineSide;
  return (
    mode === "engine" &&
    isPrimary &&
    playerColor !== null &&
    sideToMove !== playerColor
  );
}

export type TimeControl = {
  initialMilliseconds: number | null;
  incrementMilliseconds: number;
};

export type EngineGameStrength = {
  depthLimit: number;
  uciOptions: UciOptionValue[];
};

export function formatPgnTimeControl(timeControl: TimeControl): string {
  if (timeControl.initialMilliseconds === null) return "-";
  return `${timeControl.initialMilliseconds / 1000}+${timeControl.incrementMilliseconds / 1000}`;
}

export type EngineSearchClock = {
  whiteTimeMs: number;
  blackTimeMs: number;
  incrementMs: number;
};

export function createCustomTimeControl(
  minutes: number,
  seconds: number,
  incrementSeconds: number,
): TimeControl | null {
  if (
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 180 ||
    !Number.isInteger(seconds) ||
    seconds < 0 ||
    seconds > 59 ||
    !Number.isInteger(incrementSeconds) ||
    incrementSeconds < 0 ||
    incrementSeconds > 60
  ) {
    return null;
  }
  const initialSeconds = minutes * 60 + seconds;
  if (initialSeconds < 1 || initialSeconds > 180 * 60) return null;
  return {
    initialMilliseconds: initialSeconds * 1000,
    incrementMilliseconds: incrementSeconds * 1000,
  };
}
