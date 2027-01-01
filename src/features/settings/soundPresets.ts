export type SoundType = "move" | "capture" | "check" | "brilliant";

export type SoundPreset = {
  id: string;
  label: string;
  source: string;
};

export const BUILT_IN_SOUND_PRESETS: Record<
  SoundType,
  readonly SoundPreset[]
> = {
  move: [
    { id: "move-1", label: "Move 1", source: "/sounds/move%201.wav" },
  ],
  capture: [
    { id: "capture-1", label: "Capture 1", source: "/sounds/capture%201.wav" },
  ],
  check: [
    { id: "check-1", label: "Check 1", source: "/sounds/check%201.wav" },
  ],
  brilliant: [
    { id: "brilliant-1", label: "Brilliant 1", source: "/sounds/brilliant%201.wav" },
  ],
};

export const DEFAULT_SOUND_CHOICES: Record<SoundType, string> = {
  move: "move-1",
  capture: "capture-1",
  check: "check-1",
  brilliant: "brilliant-1",
};

export function isBuiltInSoundChoice(
  type: SoundType,
  value: unknown,
): value is string {
  return (
    typeof value === "string" &&
    BUILT_IN_SOUND_PRESETS[type].some((preset) => preset.id === value)
  );
}

export function getBuiltInSoundPreset(type: SoundType, choice: string) {
  return (
    BUILT_IN_SOUND_PRESETS[type].find((preset) => preset.id === choice) ??
    BUILT_IN_SOUND_PRESETS[type][0]
  );
}
