import { useEffect, useRef, useState } from "react";
import { Settings2 } from "lucide-react";
import NumberInput from "../../shared/NumberInput";
import useDismissableLayer from "../../shared/ui/useDismissableLayer";
import type { EngineAnalysisPreferences } from "./engineLibrary";

type Props = {
  label: string;
  preferences: EngineAnalysisPreferences;
  onPreferencesChange: (preferences: EngineAnalysisPreferences) => void;
};

export default function EngineSearchSettings({
  label,
  preferences,
  onPreferencesChange,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useDismissableLayer({
    enabled: isOpen,
    containerRef: popoverRef,
    onDismiss: () => setIsOpen(false),
    onEscape: (event) => {
      event.preventDefault();
      event.stopPropagation();
      triggerRef.current?.focus();
    },
  });
  useEffect(() => {
    if (!isOpen) return;
    popoverRef.current?.querySelector<HTMLElement>("select, input")?.focus();
  }, [isOpen]);

  return (
    <div ref={popoverRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label} search settings`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title="Search settings"
        onClick={() => setIsOpen((open) => !open)}
        className="grid size-7 cursor-pointer place-items-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
      >
        <Settings2 size={13} />
      </button>
      {isOpen && (
        <div
          role="dialog"
          aria-label={`${label} search settings`}
          className="absolute right-0 top-full z-30 mt-1 max-h-[60vh] w-64 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2 shadow-xl"
        >
          <h4 className="mb-2 text-[10px] font-semibold text-[var(--text-main)]">
            Search settings
          </h4>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[9px] font-medium text-[var(--text-secondary)]">
              Search mode
              <select
                aria-label={`${label} search mode`}
                value={preferences.searchMode}
                onChange={(event) =>
                  onPreferencesChange({
                    ...preferences,
                    searchMode: event.target.value as EngineAnalysisPreferences["searchMode"],
                  })
                }
                className="mt-1 h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[9px] text-[var(--text-main)]"
              >
                <option value="depth">Depth</option>
                <option value="time">Time</option>
                <option value="nodes">Nodes</option>
                <option value="infinite">Infinite</option>
              </select>
            </label>
            <label className="text-[9px] font-medium text-[var(--text-secondary)]">
              Lines / Multi-PV
              <NumberInput
                label={`${label} Multi-PV lines`}
                value={preferences.multiPv}
                min={1}
                max={255}
                onChange={(multiPv) =>
                  onPreferencesChange({ ...preferences, multiPv })
                }
                className="mt-1 h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[9px] text-[var(--text-main)]"
              />
            </label>
            {preferences.searchMode === "depth" && (
              <label className="col-span-2 text-[9px] font-medium text-[var(--text-secondary)]">
                Depth
                <NumberInput
                  label={`${label} analysis depth`}
                  value={preferences.depth}
                  min={1}
                  max={255}
                  onChange={(depth) =>
                    onPreferencesChange({ ...preferences, depth })
                  }
                  className="mt-1 h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[9px] text-[var(--text-main)]"
                />
              </label>
            )}
            {preferences.searchMode === "time" && (
              <label className="col-span-2 text-[9px] font-medium text-[var(--text-secondary)]">
                Time per position (ms)
                <NumberInput
                  label={`${label} analysis time per position`}
                  value={preferences.timeLimitMs}
                  min={1}
                  max={65535}
                  step={50}
                  onChange={(timeLimitMs) =>
                    onPreferencesChange({
                      ...preferences,
                      timeLimitMs,
                    })
                  }
                  className="mt-1 h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[9px] text-[var(--text-main)]"
                />
              </label>
            )}
            {preferences.searchMode === "nodes" && (
              <label className="col-span-2 text-[9px] font-medium text-[var(--text-secondary)]">
                Node limit
                <NumberInput
                  label={`${label} node limit`}
                  value={preferences.nodeLimit}
                  min={1}
                  max={Number.MAX_SAFE_INTEGER}
                  step={1}
                  onChange={(nodeLimit) =>
                    onPreferencesChange({ ...preferences, nodeLimit })
                  }
                  className="mt-1 h-7 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[9px] text-[var(--text-main)]"
                />
              </label>
            )}
            {preferences.searchMode === "infinite" && (
              <p className="col-span-2 self-center text-[9px] text-[var(--text-muted)]">
                Runs until you change position or stop the engine.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
