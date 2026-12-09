import {
  DEFAULT_ANNOTATION_COLORS,
  type AnnotationColor,
} from "../analysis/logic/types";
import {
  DEFAULT_SOUND_CHOICES,
  isBuiltInSoundChoice,
} from "./soundPresets";
import type { SoundType } from "./soundPresets";
import {
  DEFAULT_UI_FONT_FAMILY,
  normalizeCustomFontName,
  normalizeUiFontFamily,
  type UiFontFamily,
} from "./typography";

export type AppTheme = "default" | "oled" | "custom";
export type BoardTheme = "emerald" | "wood" | "custom";
export type BoardSquareColor = "light" | "dark";
export type PieceSet = "cburnett" | "vector" | "unicode" | "custom";
export type { SoundType } from "./soundPresets";
export type KeyboardShortcutAction =
  | "previousMove"
  | "nextMove"
  | "firstMove"
  | "lastMove"
  | "flipBoard"
  | "toggleSound"
  | "toggleDock"
  | "openSettings"
  | "toggleCoordinates"
  | "toggleLegalMoveHints"
  | "toggleEngineArrow"
  | "toggleEvaluationBar"
  | "playBestMove"
  | "openShortcutHelp";
export type KeyboardShortcuts = Record<KeyboardShortcutAction, string[]>;

export type AppSettings = {
  soundEnabled: boolean;
  soundVolume: number;
  soundMove: boolean;
  soundCapture: boolean;
  soundCheck: boolean;
  soundBrilliant: boolean;
  soundFiles: Record<SoundType, string | null>;
  soundChoices: Record<SoundType, string>;
  boardTheme: BoardTheme;
  customBoardLight: string;
  customBoardDark: string;
  boardTextures: Record<BoardSquareColor, string | null>;
  boardMosaics: Record<BoardSquareColor, string | null>;
  showCoordinates: boolean;
  highlightLastMove: boolean;
  showLegalMoveHints: boolean;
  clearAnnotationsOnLeftClick: boolean;
  annotationColors: Record<AnnotationColor, string>;
  appTheme: AppTheme;
  customAppBackground: string;
  customPanelBackground: string;
  customAccent: string;
  customText: string;
  customTextSecondary: string;
  pieceSet: PieceSet;
  customPieceAtlas: string | null;
  pieceScale: number;
  autoQueen: boolean;
  premoveEnabled: boolean;
  showEngineArrow: boolean;
  showEngineContinuationArrows: boolean;
  includeEngineLinesInSavedPgn: boolean;
  reviewShowBestMoveArrow: boolean;
  engineArrowColors: { primary: string; comparison: string };
  persistentEvalBar: boolean;
  dragToMove: boolean;
  boardAnimationDurationMs: number;
  uiFontFamily: UiFontFamily;
  uiCustomFontName: string;
  uiCustomFontFile: string | null;
  uiFontScale: number;
  highContrast: boolean;
  keyboardShortcuts: KeyboardShortcuts;
  autoSavePgn: boolean;
  workspaceDockWidth: number;
  workspaceDockVisible: boolean | null;
  workspaceBoardSize: number;
};

const SETTINGS_BUNDLE_FORMAT = "chess-desktop-settings";
const SETTINGS_BUNDLE_VERSION = 1;
const MAX_SETTINGS_BUNDLE_CHARS = 5_000_000;

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: false,
  soundVolume: 40,
  soundMove: true,
  soundCapture: true,
  soundCheck: true,
  soundBrilliant: true,
  soundFiles: { move: null, capture: null, check: null, brilliant: null },
  soundChoices: DEFAULT_SOUND_CHOICES,
  boardTheme: "emerald",
  customBoardLight: "#eeeed2",
  customBoardDark: "#769656",
  boardTextures: { light: null, dark: null },
  boardMosaics: { light: null, dark: null },
  showCoordinates: true,
  highlightLastMove: true,
  showLegalMoveHints: true,
  clearAnnotationsOnLeftClick: false,
  annotationColors: DEFAULT_ANNOTATION_COLORS,
  appTheme: "default",
  customAppBackground: "#10110f",
  customPanelBackground: "#1a1b18",
  customAccent: "#b3c79a",
  customText: "#f4f1e8",
  customTextSecondary: "#c1bdad",
  pieceSet: "cburnett",
  customPieceAtlas: null,
  pieceScale: 90,
  autoQueen: false,
  premoveEnabled: true,
  showEngineArrow: true,
  showEngineContinuationArrows: true,
  includeEngineLinesInSavedPgn: false,
  reviewShowBestMoveArrow: true,
  engineArrowColors: { primary: "#b3c79a", comparison: "#c89d50" },
  persistentEvalBar: true,
  dragToMove: true,
  boardAnimationDurationMs: 150,
  uiFontFamily: DEFAULT_UI_FONT_FAMILY,
  uiCustomFontName: "",
  uiCustomFontFile: null,
  uiFontScale: 100,
  highContrast: false,
  keyboardShortcuts: {
    previousMove: ["ArrowLeft"],
    nextMove: ["ArrowRight"],
    firstMove: ["ArrowUp", "Home"],
    lastMove: ["ArrowDown", "End"],
    flipBoard: ["f"],
    toggleSound: ["m"],
    toggleDock: ["d"],
    openSettings: ["s"],
    toggleCoordinates: ["c"],
    toggleLegalMoveHints: ["h"],
    toggleEngineArrow: ["a"],
    toggleEvaluationBar: ["v"],
    playBestMove: ["Space"],
    openShortcutHelp: ["?"],
  },
  autoSavePgn: false,
  workspaceDockWidth: 520,
  workspaceDockVisible: null,
  workspaceBoardSize: 100,
};

export function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem("chess-app-settings");
    const saved: unknown = raw ? JSON.parse(raw) : {};
    return normalizeSettings(saved);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function normalizeSettings(value: unknown): AppSettings {
  if (!isRecord(value)) return DEFAULT_SETTINGS;
  const saved = value;
  const soundFiles = isRecord(saved.soundFiles) ? saved.soundFiles : {};
  const soundChoices = isRecord(saved.soundChoices) ? saved.soundChoices : {};
  const boardTextures = isRecord(saved.boardTextures) ? saved.boardTextures : {};
  const boardMosaics = isRecord(saved.boardMosaics) ? saved.boardMosaics : {};
  const annotationColors = isRecord(saved.annotationColors)
    ? saved.annotationColors
    : {};
  const engineArrowColors = isRecord(saved.engineArrowColors)
    ? saved.engineArrowColors
    : {};
  const customPieceAtlas = imageDataUrl(saved.customPieceAtlas)
    ? saved.customPieceAtlas
    : null;

  return {
    soundEnabled: booleanOrDefault(saved.soundEnabled, DEFAULT_SETTINGS.soundEnabled),
    soundVolume: boundedNumber(saved.soundVolume, 0, 100, DEFAULT_SETTINGS.soundVolume),
    soundMove: booleanOrDefault(saved.soundMove, DEFAULT_SETTINGS.soundMove),
    soundCapture: booleanOrDefault(saved.soundCapture, DEFAULT_SETTINGS.soundCapture),
    soundCheck: booleanOrDefault(saved.soundCheck, DEFAULT_SETTINGS.soundCheck),
    soundBrilliant: booleanOrDefault(
      saved.soundBrilliant,
      DEFAULT_SETTINGS.soundBrilliant,
    ),
    soundFiles: {
      move: audioDataUrl(soundFiles.move) ? soundFiles.move : null,
      capture: audioDataUrl(soundFiles.capture) ? soundFiles.capture : null,
      check: audioDataUrl(soundFiles.check) ? soundFiles.check : null,
      brilliant: audioDataUrl(soundFiles.brilliant) ? soundFiles.brilliant : null,
    },
    soundChoices: {
      move: normalizeSoundChoice("move", soundChoices.move),
      capture: normalizeSoundChoice("capture", soundChoices.capture),
      check: normalizeSoundChoice("check", soundChoices.check),
      brilliant: normalizeSoundChoice("brilliant", soundChoices.brilliant),
    },
    boardTheme: boardTheme(saved.boardTheme),
    customBoardLight: color(saved.customBoardLight, DEFAULT_SETTINGS.customBoardLight),
    customBoardDark: color(saved.customBoardDark, DEFAULT_SETTINGS.customBoardDark),
    boardTextures: {
      light: imageDataUrl(boardTextures.light) ? boardTextures.light : null,
      dark: imageDataUrl(boardTextures.dark) ? boardTextures.dark : null,
    },
    boardMosaics: {
      light: imageDataUrl(boardMosaics.light) ? boardMosaics.light : null,
      dark: imageDataUrl(boardMosaics.dark) ? boardMosaics.dark : null,
    },
    showCoordinates: booleanOrDefault(
      saved.showCoordinates,
      DEFAULT_SETTINGS.showCoordinates,
    ),
    highlightLastMove: booleanOrDefault(
      saved.highlightLastMove,
      DEFAULT_SETTINGS.highlightLastMove,
    ),
    showLegalMoveHints: booleanOrDefault(
      saved.showLegalMoveHints,
      DEFAULT_SETTINGS.showLegalMoveHints,
    ),
    clearAnnotationsOnLeftClick: booleanOrDefault(
      saved.clearAnnotationsOnLeftClick,
      DEFAULT_SETTINGS.clearAnnotationsOnLeftClick,
    ),
    annotationColors: {
      green: color(annotationColors.green, DEFAULT_ANNOTATION_COLORS.green),
      yellow: color(annotationColors.yellow, DEFAULT_ANNOTATION_COLORS.yellow),
      red: color(annotationColors.red, DEFAULT_ANNOTATION_COLORS.red),
      blue: color(annotationColors.blue, DEFAULT_ANNOTATION_COLORS.blue),
    },
    appTheme: appTheme(saved.appTheme),
    customAppBackground: color(
      saved.customAppBackground,
      DEFAULT_SETTINGS.customAppBackground,
    ),
    customPanelBackground: color(
      saved.customPanelBackground,
      DEFAULT_SETTINGS.customPanelBackground,
    ),
    customAccent: color(saved.customAccent, DEFAULT_SETTINGS.customAccent),
    customText: color(saved.customText, DEFAULT_SETTINGS.customText),
    customTextSecondary: color(
      saved.customTextSecondary,
      DEFAULT_SETTINGS.customTextSecondary,
    ),
    pieceSet:
      saved.pieceSet === "custom" && customPieceAtlas
        ? "custom"
        : saved.pieceSet === "cburnett"
          ? "cburnett"
          : saved.pieceSet === "unicode"
            ? "unicode"
            : saved.pieceSet === "vector"
              ? "vector"
              : "cburnett",
    customPieceAtlas,
    pieceScale: boundedNumber(saved.pieceScale, 70, 100, DEFAULT_SETTINGS.pieceScale),
    autoQueen: booleanOrDefault(saved.autoQueen, DEFAULT_SETTINGS.autoQueen),
    premoveEnabled: booleanOrDefault(
      saved.premoveEnabled,
      DEFAULT_SETTINGS.premoveEnabled,
    ),
    showEngineArrow: booleanOrDefault(
      saved.showEngineArrow,
      DEFAULT_SETTINGS.showEngineArrow,
    ),
    showEngineContinuationArrows: booleanOrDefault(
      saved.showEngineContinuationArrows,
      DEFAULT_SETTINGS.showEngineContinuationArrows,
    ),
    includeEngineLinesInSavedPgn: booleanOrDefault(
      saved.includeEngineLinesInSavedPgn,
      DEFAULT_SETTINGS.includeEngineLinesInSavedPgn,
    ),
    reviewShowBestMoveArrow: booleanOrDefault(
      saved.reviewShowBestMoveArrow,
      DEFAULT_SETTINGS.reviewShowBestMoveArrow,
    ),
    engineArrowColors: {
      primary: color(
        engineArrowColors.primary,
        DEFAULT_SETTINGS.engineArrowColors.primary,
      ),
      comparison: color(
        engineArrowColors.comparison,
        DEFAULT_SETTINGS.engineArrowColors.comparison,
      ),
    },
    persistentEvalBar: booleanOrDefault(
      saved.persistentEvalBar,
      DEFAULT_SETTINGS.persistentEvalBar,
    ),
    dragToMove: booleanOrDefault(saved.dragToMove, DEFAULT_SETTINGS.dragToMove),
    boardAnimationDurationMs: boundedNumber(
      saved.boardAnimationDurationMs,
      0,
      400,
      DEFAULT_SETTINGS.boardAnimationDurationMs,
    ),
    uiFontFamily: normalizeUiFontFamily(saved.uiFontFamily),
    uiCustomFontName: normalizeCustomFontName(saved.uiCustomFontName),
    uiCustomFontFile: fontDataUrl(saved.uiCustomFontFile)
      ? saved.uiCustomFontFile
      : null,
    uiFontScale: boundedNumber(saved.uiFontScale, 80, 130, DEFAULT_SETTINGS.uiFontScale),
    highContrast: booleanOrDefault(saved.highContrast, DEFAULT_SETTINGS.highContrast),
    keyboardShortcuts: normalizeKeyboardShortcuts(saved.keyboardShortcuts),
    autoSavePgn: booleanOrDefault(saved.autoSavePgn, DEFAULT_SETTINGS.autoSavePgn),
    workspaceDockWidth: boundedNumber(
      saved.workspaceDockWidth,
      300,
      520,
      DEFAULT_SETTINGS.workspaceDockWidth,
    ),
    workspaceDockVisible:
      typeof saved.workspaceDockVisible === "boolean"
        ? saved.workspaceDockVisible
        : null,
    workspaceBoardSize: boundedNumber(
      saved.workspaceBoardSize,
      60,
      100,
      DEFAULT_SETTINGS.workspaceBoardSize,
    ),
  };
}

export function saveSettings(settings: AppSettings, mediaStoredExternally = false) {
  const savedSettings = mediaStoredExternally
    ? {
        ...settings,
        soundFiles: { move: null, capture: null, check: null, brilliant: null },
        customPieceAtlas: null,
        uiCustomFontFile: null,
        boardTextures: { light: null, dark: null },
        boardMosaics: { light: null, dark: null },
      }
    : settings;
  localStorage.setItem("chess-app-settings", JSON.stringify(savedSettings));
}

export function exportSettingsBundle(settings: AppSettings): string {
  return JSON.stringify(
    {
      format: SETTINGS_BUNDLE_FORMAT,
      version: SETTINGS_BUNDLE_VERSION,
      settings,
    },
    null,
    2,
  );
}

export function parseSettingsBundle(source: string): AppSettings {
  if (source.length > MAX_SETTINGS_BUNDLE_CHARS) {
    throw new Error("Settings file is larger than 5 MB.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error("This is not a valid settings JSON file.");
  }

  if (
    !isRecord(parsed) ||
    parsed.format !== SETTINGS_BUNDLE_FORMAT ||
    parsed.version !== SETTINGS_BUNDLE_VERSION ||
    !isRecord(parsed.settings)
  ) {
    throw new Error("This file is not a supported Cheslyze settings bundle.");
  }

  return normalizeSettings(parsed.settings);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function booleanOrDefault(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeSoundChoice(type: SoundType, value: unknown) {
  return isBuiltInSoundChoice(type, value) ? value : DEFAULT_SOUND_CHOICES[type];
}

function boundedNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function color(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value)
    ? value
    : fallback;
}

function appTheme(value: unknown): AppTheme {
  return value === "oled" || value === "custom" || value === "default"
    ? value
    : "default";
}

function boardTheme(value: unknown): BoardTheme {
  return value === "wood" || value === "custom"
    ? value
    : "emerald";
}

function imageDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 1_400_000 &&
    /^data:image\/png;base64,[\da-z+/]+=*$/i.test(value)
  );
}

function audioDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 360_000 &&
    /^data:audio\/(?:mpeg|ogg|wav);base64,[\da-z+/]+=*$/i.test(value)
  );
}

function fontDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 2_800_000 &&
    /^data:font\/(?:ttf|otf|woff|woff2);base64,[\da-z+/]+=*$/i.test(value)
  );
}

function normalizeKeyboardShortcuts(value: unknown): KeyboardShortcuts {
  const saved = isRecord(value) ? value : {};
  const used = new Set<string>();
  const shortcuts = {} as KeyboardShortcuts;

  for (const action of Object.keys(DEFAULT_SETTINGS.keyboardShortcuts) as KeyboardShortcutAction[]) {
    const savedValues = Array.isArray(saved[action]) ? saved[action] : null;
    const values = savedValues ?? DEFAULT_SETTINGS.keyboardShortcuts[action];
    const normalized = values
      .map(normalizeShortcutKey)
      .filter((key): key is string => key !== null && !used.has(key))
      .filter((key) => {
        used.add(key);
        return true;
      });
    shortcuts[action] =
      savedValues !== null && savedValues.length === 0
        ? []
        : normalized.length > 0
          ? normalized
          : DEFAULT_SETTINGS.keyboardShortcuts[action].filter((key) => {
              if (used.has(key)) return false;
              used.add(key);
              return true;
            });
  }

  return shortcuts;
}

export function normalizeShortcutKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (/^[a-z0-9]$/i.test(value)) return value.toLowerCase();
  if (value === " " || value === "Space") return "Space";
  if (value === "?") return "?";
  return [
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
    "PageUp",
    "PageDown",
  ].includes(value)
    ? value
    : null;
}
