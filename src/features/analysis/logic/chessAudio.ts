import type { AppSettings, SoundType } from "../../settings/settingsModel";
import {
  DEFAULT_SOUND_CHOICES,
  getBuiltInSoundPreset,
} from "../../settings/soundPresets";

type MoveSoundSettings = Pick<
  AppSettings,
  | "soundEnabled"
  | "soundMove"
  | "soundCapture"
  | "soundCheck"
  | "soundVolume"
  | "soundFiles"
  | "soundChoices"
>;

type CachedSound = {
  choice: string;
  audio: HTMLAudioElement;
};

const builtInAudio: Partial<Record<SoundType, CachedSound>> = {};

export function playBrilliantMoveSound(
  enabled = true,
  volume = 0.8,
  customSound: string | null = null,
  soundChoice = DEFAULT_SOUND_CHOICES.brilliant,
) {
  playChessSound("brilliant", enabled, volume, customSound, soundChoice);
}

export function testChessSound(
  type: SoundType,
  volume = 0.8,
  soundChoice = DEFAULT_SOUND_CHOICES[type],
) {
  playChessSound(type, true, volume, null, soundChoice);
}

export function playMoveSound(
  move: { captured?: string },
  isCheck: boolean,
  settings: MoveSoundSettings,
) {
  const type: SoundType = isCheck ? "check" : move.captured ? "capture" : "move";
  const enabled =
    type === "check"
      ? settings.soundCheck
      : type === "capture"
        ? settings.soundCapture
        : settings.soundMove;

  playChessSound(
    type,
    settings.soundEnabled && enabled,
    settings.soundVolume / 100,
    settings.soundFiles[type],
    settings.soundChoices[type],
  );
}

export function playChessSound(
  type: SoundType,
  enabled = true,
  volume = 0.8,
  customSound: string | null = null,
  soundChoice = DEFAULT_SOUND_CHOICES[type],
) {
  if (!enabled || volume <= 0 || typeof Audio === "undefined") return;
  const normalizedVolume = Math.max(0, Math.min(1, volume));

  if (customSound) {
    try {
      const audio = new Audio(customSound);
      audio.volume = normalizedVolume;
      void audio.play().catch(() =>
        playBuiltInSound(type, normalizedVolume, soundChoice),
      );
      return;
    } catch {
      playBuiltInSound(type, normalizedVolume, soundChoice);
      return;
    }
  }

  playBuiltInSound(type, normalizedVolume, soundChoice);
}

function playBuiltInSound(type: SoundType, volume: number, soundChoice: string) {
  try {
    let cached = builtInAudio[type];
    if (!cached || cached.choice !== soundChoice) {
      cached = {
        choice: soundChoice,
        audio: new Audio(getBuiltInSoundPreset(type, soundChoice).source),
      };
      builtInAudio[type] = cached;
    }
    const { audio } = cached;
    audio.volume = volume;
    audio.currentTime = 0;
    void audio.play().catch(() => undefined);
  } catch {
    // Audio playback can be unavailable until the app has user interaction.
  }
}
