import { useEffect, useState } from "react";
import type {
  AppSettings,
  KeyboardShortcutAction,
} from "../settingsModel";
import { DEFAULT_SETTINGS, normalizeShortcutKey } from "../settingsModel";

const SHORTCUT_ACTIONS: Array<{
  id: KeyboardShortcutAction;
  label: string;
}> = [
  { id: "previousMove", label: "Previous move" },
  { id: "nextMove", label: "Next move" },
  { id: "firstMove", label: "First move" },
  { id: "lastMove", label: "Last move" },
  { id: "flipBoard", label: "Flip board" },
  { id: "toggleSound", label: "Toggle sound" },
  { id: "toggleDock", label: "Toggle tools panel" },
  { id: "openSettings", label: "Open settings" },
  { id: "toggleCoordinates", label: "Toggle board coordinates" },
  { id: "toggleLegalMoveHints", label: "Toggle legal move hints" },
  { id: "toggleEngineArrow", label: "Toggle engine arrows" },
  { id: "toggleEvaluationBar", label: "Toggle persistent evaluation bar" },
  { id: "playBestMove", label: "Play best engine move" },
  { id: "openShortcutHelp", label: "Open keyboard shortcuts" },
];

export default function KeyboardShortcutsSettingsSection({
  settings,
  onUpdate,
}: {
  settings: AppSettings;
  onUpdate: (updater: (previous: AppSettings) => AppSettings) => void;
}) {
  const [capturing, setCapturing] = useState<KeyboardShortcutAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const action = capturing;
    function captureKey(event: KeyboardEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setCapturing(null);
        setError(null);
        return;
      }
      const isQuestionMark = event.key === "?";
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.shiftKey && !isQuestionMark)
      ) {
        setError("Use a single key without modifiers.");
        return;
      }

      const key = normalizeShortcutKey(event.key);
      if (!key) {
        setError("Use a letter, number, Space, ?, arrow, Home, End, or Page key.");
        return;
      }
      const conflict = SHORTCUT_ACTIONS.find(
        ({ id }) =>
          id !== action && settings.keyboardShortcuts[id].includes(key),
      );
      if (conflict) {
        setError(`${formatShortcutAction(conflict.id)} already uses that key.`);
        return;
      }

      onUpdate((previous) => ({
        ...previous,
        keyboardShortcuts: {
          ...previous.keyboardShortcuts,
          [action]: previous.keyboardShortcuts[action].includes(key)
            ? previous.keyboardShortcuts[action]
            : [...previous.keyboardShortcuts[action], key],
        },
      }));
      setCapturing(null);
      setError(null);
    }

    window.addEventListener("keydown", captureKey, true);
    return () => window.removeEventListener("keydown", captureKey, true);
  }, [capturing, onUpdate, settings.keyboardShortcuts]);

  function removeShortcut(action: KeyboardShortcutAction, key: string) {
    onUpdate((previous) => ({
      ...previous,
      keyboardShortcuts: {
        ...previous.keyboardShortcuts,
        [action]: previous.keyboardShortcuts[action].filter(
          (shortcut) => shortcut !== key,
        ),
      },
    }));
  }

  return (
    <div className="space-y-3">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[12px] font-semibold text-[var(--text-main)]">
            Keyboard shortcuts
          </h3>
          <p           className="mt-0.5 text-[10px] text-[var(--text-muted)]">
            Add single-key bindings or restore the defaults. Shortcuts pause while typing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onUpdate((previous) => ({
              ...previous,
              keyboardShortcuts: DEFAULT_SETTINGS.keyboardShortcuts,
            }));
            setCapturing(null);
            setError(null);
          }}
          className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          Reset shortcuts
        </button>
      </header>

      <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3">
        {SHORTCUT_ACTIONS.map(({ id, label }) => (
          <div
            key={id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span className="text-[10px] text-[var(--text-main)]">{label}</span>
            <div className="flex flex-wrap items-center justify-end gap-1">
              {settings.keyboardShortcuts[id].map((key) => (
                <span
                  key={key}
                  className="flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-1 font-mono text-[9px]"
                >
                  {formatKey(key)}
                  <button
                    type="button"
                    aria-label={`Remove ${formatKey(key)} from ${label}`}
                    onClick={() => removeShortcut(id, key)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  >
                    ×
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setCapturing(id);
                }}
                className="rounded border border-dashed border-[var(--border-subtle)] px-2 py-1 text-[9px] text-[var(--text-muted)] hover:border-[var(--accent-engine)] hover:text-[var(--accent-engine)]"
              >
                {capturing === id ? "Press a key…" : "Add key"}
              </button>
            </div>
          </div>
        ))}
      </div>
      {capturing && (
        <p role="status" className="text-[10px] text-[var(--accent-engine)]">
          Press a supported key. Press Escape to cancel.
        </p>
      )}
      {error && (
        <p role="alert" className="text-[10px] text-[var(--accent-danger)]">
          {error}
        </p>
      )}
    </div>
  );
}

function formatKey(key: string) {
  if (key.startsWith("Arrow")) return key.slice(5);
  if (key === "PageUp") return "Page Up";
  if (key === "PageDown") return "Page Down";
  if (key === "Space") return "Space";
  return key.length === 1 ? key.toUpperCase() : key;
}

function formatShortcutAction(action: KeyboardShortcutAction) {
  return SHORTCUT_ACTIONS.find((item) => item.id === action)?.label ?? action;
}
