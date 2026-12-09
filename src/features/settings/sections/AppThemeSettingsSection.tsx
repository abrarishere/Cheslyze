import { Check } from "lucide-react";
import type { AppSettings, AppTheme } from "../settingsModel";
import { ColorControl } from "../SettingsControls";

const APP_THEMES: Array<{
  id: AppTheme;
  name: string;
  bg: string;
  panel: string;
  accent: string;
  border: string;
}> = [
  {
    id: "default",
    name: "Default",
    bg: "#10110f",
    panel: "#1a1b18",
    accent: "#b3c79a",
    border: "rgba(179,199,154,0.18)",
  },
  {
    id: "oled",
    name: "Pure Black",
    bg: "#000000",
    panel: "#080808",
    accent: "#b3c79a",
    border: "rgba(255,255,255,0.18)",
  },
  {
    id: "custom",
    name: "Custom",
    bg: "#10110f",
    panel: "#1a1b18",
    accent: "#b3c79a",
    border: "rgba(179,199,154,0.18)",
  },
];

export default function AppThemeSettingsSection({
  settings,
  onUpdate,
}: {
  settings: AppSettings;
  onUpdate: (updater: (previous: AppSettings) => AppSettings) => void;
}) {
  return (
    <section className="space-y-3">
      <h3 className="text-[12px] font-semibold text-[var(--text-main)]">
        App theme
      </h3>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {APP_THEMES.map((theme) => {
          const isSelected = settings.appTheme === theme.id;
          const background =
            theme.id === "custom" ? settings.customAppBackground : theme.bg;
          const panel =
            theme.id === "custom" ? settings.customPanelBackground : theme.panel;
          const accent =
            theme.id === "custom" ? settings.customAccent : theme.accent;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => onUpdate((previous) => ({ ...previous, appTheme: theme.id }))}
              className={[
                "flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition",
                isSelected
                  ? "border-[var(--accent-engine)] bg-[var(--bg-active)] shadow-sm ring-1 ring-[var(--accent-engine)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-white/20 hover:bg-white/[0.04]",
              ].join(" ")}
            >
              <div
                className="relative size-10 shrink-0 overflow-hidden rounded-lg border p-1"
                style={{ backgroundColor: background, borderColor: theme.border }}
              >
                <div
                  className="h-4 rounded-sm"
                  style={{ backgroundColor: panel }}
                />
                <div className="mt-1 flex gap-1">
                  <span
                    className="h-1.5 flex-1 rounded-sm"
                    style={{ backgroundColor: accent }}
                  />
                  <span className="h-1.5 w-3 rounded-sm bg-white/25" />
                </div>
              </div>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold text-[var(--text-main)]">
                {theme.name}
                {isSelected && (
                  <Check size={12} className="text-[var(--accent-engine)]" />
                )}
              </span>
            </button>
          );
        })}
      </div>
      {settings.appTheme === "custom" && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
          <ColorControl
            label="App background"
            value={settings.customAppBackground}
            onChange={(customAppBackground) =>
              onUpdate((previous) => ({ ...previous, customAppBackground }))
            }
          />
          <ColorControl
            label="Panels and surfaces"
            value={settings.customPanelBackground}
            onChange={(customPanelBackground) =>
              onUpdate((previous) => ({ ...previous, customPanelBackground }))
            }
          />
          <ColorControl
            label="Accent color"
            value={settings.customAccent}
            onChange={(customAccent) =>
              onUpdate((previous) => ({ ...previous, customAccent }))
            }
          />
          <ColorControl
            label="Primary text"
            value={settings.customText}
            onChange={(customText) =>
              onUpdate((previous) => ({ ...previous, customText }))
            }
          />
          <ColorControl
            label="Secondary text"
            value={settings.customTextSecondary}
            onChange={(customTextSecondary) =>
              onUpdate((previous) => ({ ...previous, customTextSecondary }))
            }
          />
        </div>
      )}
    </section>
  );
}
