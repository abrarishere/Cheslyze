import { useEffect } from "react";
import type { NavigationDirection } from "../features/analysis/logic/navigation";
import {
  normalizeShortcutKey,
  type KeyboardShortcuts,
} from "../features/settings/settingsModel";

type Options = {
  shortcuts: KeyboardShortcuts;
  disabled: boolean;
  navigateLine: (direction: NavigationDirection) => void;
  flipBoard: () => void;
  toggleSound: () => void;
  toggleDock: () => void;
  openSettings: () => void;
  playBestMove: () => void;
  openShortcutHelp: () => void;
  toggleCoordinates: () => void;
  toggleLegalMoveHints: () => void;
  toggleEngineArrow: () => void;
  toggleEvaluationBar: () => void;
};

export default function useAppKeyboardShortcuts({
  shortcuts,
  disabled,
  navigateLine,
  flipBoard,
  toggleSound,
  toggleDock,
  openSettings,
  playBestMove,
  openShortcutHelp,
  toggleCoordinates,
  toggleLegalMoveHints,
  toggleEngineArrow,
  toggleEvaluationBar,
}: Options) {
  useEffect(() => {
    if (disabled) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const key = normalizeShortcutKey(event.key);
      if (!key || (event.shiftKey && key.length === 1 && key !== "?")) return;
      const action = Object.entries(shortcuts).find(([, keys]) =>
        keys.includes(key),
      )?.[0];
      if (!action) return;

      event.preventDefault();
      switch (action) {
        case "previousMove":
          navigateLine("previous");
          break;
        case "nextMove":
          navigateLine("next");
          break;
        case "firstMove":
          navigateLine("first");
          break;
        case "lastMove":
          navigateLine("last");
          break;
        case "flipBoard":
          flipBoard();
          break;
        case "toggleSound":
          toggleSound();
          break;
        case "toggleDock":
          toggleDock();
          break;
        case "openSettings":
          openSettings();
          break;
        case "toggleCoordinates":
          toggleCoordinates();
          break;
        case "toggleLegalMoveHints":
          toggleLegalMoveHints();
          break;
        case "toggleEngineArrow":
          toggleEngineArrow();
          break;
        case "toggleEvaluationBar":
          toggleEvaluationBar();
          break;
        case "playBestMove":
          playBestMove();
          break;
        case "openShortcutHelp":
          openShortcutHelp();
          break;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    disabled,
    flipBoard,
    navigateLine,
    openShortcutHelp,
    openSettings,
    playBestMove,
    shortcuts,
    toggleCoordinates,
    toggleDock,
    toggleEngineArrow,
    toggleEvaluationBar,
    toggleLegalMoveHints,
    toggleSound,
  ]);
}
