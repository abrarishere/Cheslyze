import type { AppSettings } from "../settingsModel";
import { RangeControl, ToggleRow } from "../SettingsControls";

export default function BoardInteractionSettingsSection({
  settings,
  onUpdate,
}: {
  settings: AppSettings;
  onUpdate: (updater: (previous: AppSettings) => AppSettings) => void;
}) {
  return (
    <div className="space-y-3">
      <header>
        <h3 className="text-[12px] font-semibold text-[var(--text-main)]">
          Board interaction
        </h3>
      </header>
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
        <ToggleRow
          label="Drag pieces to move"
          desc="Turn off to use click-to-select and click-to-move only."
          checked={settings.dragToMove}
          onChange={(dragToMove) =>
            onUpdate((previous) => ({ ...previous, dragToMove }))
          }
        />
      </section>
      <div className="space-y-1.5">
        <RangeControl
          label="Piece move animation"
          value={settings.boardAnimationDurationMs}
          min={0}
          max={400}
          step={5}
          valueLabel={
            settings.boardAnimationDurationMs === 0
              ? "Off"
              : `${settings.boardAnimationDurationMs} ms`
          }
          onChange={(boardAnimationDurationMs) =>
            onUpdate((previous) => ({ ...previous, boardAnimationDurationMs }))
          }
        />
        <p className="px-1 text-[0.6875rem] text-[var(--text-muted)]">
          Applies to click-to-move transitions; dragged pieces follow the pointer.
        </p>
      </div>
    </div>
  );
}
