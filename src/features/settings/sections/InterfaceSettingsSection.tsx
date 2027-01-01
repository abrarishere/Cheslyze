import type { AppSettings } from "../settingsModel";
import { RangeControl, ToggleRow } from "../SettingsControls";
import {
  getUiFontStack,
  normalizeCustomFontName,
  normalizeUiFontFamily,
  UI_FONT_OPTIONS,
} from "../typography";

export default function InterfaceSettingsSection({
  settings,
  onUpdate,
  onImportCustomFont,
  onClearCustomFont,
}: {
  settings: AppSettings;
  onUpdate: (updater: (previous: AppSettings) => AppSettings) => void;
  onImportCustomFont: (file: File | undefined) => void;
  onClearCustomFont: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
        <label
          htmlFor="interface-font"
          className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
        >
          Interface font
        </label>
        <select
          id="interface-font"
          value={settings.uiFontFamily}
          onChange={(event) => {
            const uiFontFamily = normalizeUiFontFamily(event.target.value);
            onUpdate((previous) => ({ ...previous, uiFontFamily }));
          }}
          className="h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
        >
          {UI_FONT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {settings.uiFontFamily === "custom" && (
          <div className="mt-3 space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Installed font name
              <input
                type="text"
                value={settings.uiCustomFontName}
                maxLength={80}
                autoComplete="off"
                onChange={(event) => {
                  const uiCustomFontName = normalizeCustomFontName(
                    event.target.value,
                  );
                  onUpdate((previous) => ({
                    ...previous,
                    uiCustomFontName,
                  }));
                }}
                placeholder="For example, Aptos"
                className="mt-1 h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
              />
            </label>
            <div className="flex items-center gap-2">
              <label className="flex h-8 cursor-pointer items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-secondary)] transition hover:border-[var(--accent-engine)] hover:text-[var(--accent-engine)]">
                {settings.uiCustomFontFile ? "Replace font file" : "Upload font file"}
                <input
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                  className="sr-only"
                  onChange={(event) => {
                    onImportCustomFont(event.target.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
              {settings.uiCustomFontFile && (
                <>
                  <span className="min-w-0 truncate text-[10px] text-[var(--text-muted)]">
                    {settings.uiCustomFontName || "Custom font"} loaded
                  </span>
                  <button
                    type="button"
                    onClick={onClearCustomFont}
                    className="shrink-0 rounded px-2 py-1 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
                  >
                    Remove file
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        <div
          className="mt-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card-subtle)] p-2.5 text-sm text-[var(--text-main)]"
          style={{
            fontFamily: getUiFontStack(
              settings.uiFontFamily,
              settings.uiCustomFontName,
              Boolean(settings.uiCustomFontFile),
            ),
          }}
        >
          <div>The quick brown fox jumps over the lazy dog.</div>
          <div className="mt-1 font-mono text-xs text-[var(--text-muted)]">
            1. e4 e5 2. Nf3 Nc6
          </div>
        </div>
      </div>
      <RangeControl
        label="Interface text size"
        value={settings.uiFontScale}
        min={60}
        max={130}
        step={5}
        valueLabel={`${settings.uiFontScale}%`}
        onChange={(uiFontScale) =>
          onUpdate((previous) => ({ ...previous, uiFontScale }))
        }
      />
      <section className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
        <ToggleRow
          label="High contrast"
          desc="Strengthen text and control borders."
          checked={settings.highContrast}
          onChange={(highContrast) =>
            onUpdate((previous) => ({ ...previous, highContrast }))
          }
        />
      </section>
    </div>
  );
}
