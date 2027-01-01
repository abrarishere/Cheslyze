import type { AppSettings } from "../features/settings/settingsModel";

type Rgb = { r: number; g: number; b: number };

const LIGHT_TEXT = "#f2f4f1";
const DARK_TEXT = "#171b18";

export function getCustomThemeColors(settings: AppSettings) {
  const { customAppBackground: app, customPanelBackground: panel } = settings;
  const text = readableColor(settings.customText, [app, panel], 4.5);
  const secondary = readableColor(settings.customTextSecondary, [app, panel], 3);
  const accent = readableAccent(settings.customAccent, [app, panel]);
  const lightSurface = luminance(panel) > 0.48;
  const warning = lightSurface ? "#805300" : "#e3b976";
  const danger = lightSurface ? "#a52b26" : "#e58a82";
  const purple = lightSurface ? "#674a91" : "#b3a0d4";

  return {
    colorScheme: lightSurface ? "light" : "dark",
    "--bg-app": app,
    "--bg-header": `color-mix(in srgb, ${panel}, ${app} 8%)`,
    "--bg-sidebar": `color-mix(in srgb, ${panel}, ${app} 20%)`,
    "--bg-panel": panel,
    "--bg-card": panel,
    "--bg-card-subtle": `color-mix(in srgb, ${panel}, ${app} 5%)`,
    "--bg-surface": `color-mix(in srgb, ${panel}, ${app} 5%)`,
    "--bg-input": `color-mix(in srgb, ${panel}, ${app} 24%)`,
    "--bg-hover": `color-mix(in srgb, ${text}, transparent 94%)`,
    "--bg-active": `color-mix(in srgb, ${accent}, transparent 86%)`,
    "--border-subtle": `color-mix(in srgb, ${secondary}, transparent ${settings.highContrast ? 78 : 89}%)`,
    "--border-medium": `color-mix(in srgb, ${secondary}, transparent ${settings.highContrast ? 62 : 79}%)`,
    "--text-main": text,
    "--text-secondary": secondary,
    "--text-muted": readableColor(settings.customTextSecondary, [app, panel], 3),
    "--text-faint": readableColor(settings.customTextSecondary, [app, panel], 2.2),
    "--accent-primary": accent,
    "--accent-primary-hover": `color-mix(in srgb, ${accent}, ${lightSurface ? "black" : "white"} 14%)`,
    "--accent-primary-subtle": `color-mix(in srgb, ${accent}, transparent 86%)`,
    "--accent-primary-foreground": accentForeground(accent),
    "--accent-engine": accent,
    "--accent-engine-hover": `color-mix(in srgb, ${accent}, ${lightSurface ? "black" : "white"} 14%)`,
    "--accent-engine-subtle": `color-mix(in srgb, ${accent}, transparent 86%)`,
    "--accent-engine-glow": `color-mix(in srgb, ${accent}, transparent 76%)`,
    "--accent-engine-foreground": accentForeground(accent),
    "--accent-green": lightSurface ? "#34754a" : "#8fb89b",
    "--accent-warning": warning,
    "--text-warning": warning,
    "--accent-danger": danger,
    "--accent-purple": purple,
    "--arrow-engine": lightSurface ? "#55724b" : "#b3c79a",
    "--arrow-green": lightSurface ? "#34754a" : "#8fb89b",
    "--arrow-blue": lightSurface ? "#766b55" : "#c2b59a",
    "--arrow-yellow": lightSurface ? "#805300" : "#d3aa70",
    "--arrow-red": lightSurface ? "#a52b26" : "#cf817a",
    "--border-focus": settings.customAccent,
  };
}

function readableColor(preferred: string, backgrounds: string[], threshold: number) {
  if (backgrounds.every((background) => contrast(preferred, background) >= threshold)) {
    return preferred;
  }
  const candidates = [DARK_TEXT, LIGHT_TEXT];
  return candidates.reduce((best, candidate) =>
    minimumContrast(candidate, backgrounds) > minimumContrast(best, backgrounds)
      ? candidate
      : best,
  );
}

function readableAccent(preferred: string, backgrounds: string[]) {
  if (backgrounds.every((background) => contrast(preferred, background) >= 3)) {
    return preferred;
  }
  const target = minimumContrast(DARK_TEXT, backgrounds) >= minimumContrast(LIGHT_TEXT, backgrounds)
    ? DARK_TEXT
    : LIGHT_TEXT;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 12; step += 1) {
    const amount = (low + high) / 2;
    const candidate = mix(preferred, target, amount);
    if (backgrounds.every((background) => contrast(candidate, background) >= 3)) {
      high = amount;
    } else {
      low = amount;
    }
  }
  return mix(preferred, target, high);
}

function mix(first: string, second: string, amount: number) {
  const start = parseColor(first);
  const end = parseColor(second);
  return `#${[start.r, start.g, start.b]
    .map((channel, index) =>
      Math.round((channel + ([end.r, end.g, end.b][index] - channel) * amount) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function minimumContrast(color: string, backgrounds: string[]) {
  return Math.min(...backgrounds.map((background) => contrast(color, background)));
}

function contrast(foreground: string, background: string) {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function luminance(color: string) {
  const { r, g, b } = parseColor(color);
  const linear = [r, g, b].map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function parseColor(color: string): Rgb {
  return {
    r: Number.parseInt(color.slice(1, 3), 16) / 255,
    g: Number.parseInt(color.slice(3, 5), 16) / 255,
    b: Number.parseInt(color.slice(5, 7), 16) / 255,
  };
}

function accentForeground(color: string) {
  return luminance(color) > 0.42 ? DARK_TEXT : LIGHT_TEXT;
}
