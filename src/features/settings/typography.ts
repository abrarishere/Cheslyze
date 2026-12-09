export const UI_FONT_OPTIONS = [
  {
    value: "inter",
    label: "Inter",
    stack: '"Inter Variable", system-ui, sans-serif',
  },
  {
    value: "trebuchet",
    label: "Trebuchet MS",
    stack: '"Trebuchet MS", "Segoe UI", sans-serif',
  },
  {
    value: "system",
    label: "System default",
    stack: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  },
  {
    value: "segoe",
    label: "Segoe UI",
    stack: '"Segoe UI", Tahoma, sans-serif',
  },
  {
    value: "arial",
    label: "Arial",
    stack: "Arial, Helvetica, sans-serif",
  },
  {
    value: "serif",
    label: "Georgia (serif)",
    stack: 'Georgia, "Times New Roman", serif',
  },
  {
    value: "custom",
    label: "Custom / installed font",
    stack: "system-ui, sans-serif",
  },
] as const;

export type UiFontFamily = (typeof UI_FONT_OPTIONS)[number]["value"];

export const DEFAULT_UI_FONT_FAMILY: UiFontFamily = "inter";

export function normalizeUiFontFamily(value: unknown): UiFontFamily {
  return (
    UI_FONT_OPTIONS.find((option) => option.value === value)?.value ??
    DEFAULT_UI_FONT_FAMILY
  );
}

export function getUiFontStack(
  value: UiFontFamily,
  customName = "",
  hasUploadedFont = false,
) {
  if (value === "custom") {
    if (hasUploadedFont) {
      return '"Cheslyze Custom Font", system-ui, sans-serif';
    }
    const name = normalizeCustomFontName(customName);
    if (name) {
      const quotedName = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return `"${quotedName}", system-ui, sans-serif`;
    }
  }

  return (
    UI_FONT_OPTIONS.find((option) => option.value === value)?.stack ??
    UI_FONT_OPTIONS[0].stack
  );
}

export function normalizeCustomFontName(value: unknown) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80)
    : "";
}
