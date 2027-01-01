export const MIN_DOCK_WIDTH = 300;
export const MAX_DOCK_WIDTH = 520;
export const MIN_BOARD_WIDTH = 320;
export const RESIZE_HANDLE_WIDTH = 8;
export const APP_SIDEBAR_WIDTH = 64;
export const DEFAULT_DOCK_WIDTH = 520;

export function getDockWidthBounds(viewportWidth: number) {
  const max = Math.min(
    MAX_DOCK_WIDTH,
    viewportWidth -
      APP_SIDEBAR_WIDTH -
      MIN_BOARD_WIDTH -
      RESIZE_HANDLE_WIDTH,
  );
  return {
    min: MIN_DOCK_WIDTH,
    max: Math.max(MIN_DOCK_WIDTH, max),
  };
}

export function clampDockWidth(width: number, viewportWidth: number) {
  const { min, max } = getDockWidthBounds(viewportWidth);
  const validWidth = Number.isFinite(width) ? width : DEFAULT_DOCK_WIDTH;
  return Math.round(Math.max(min, Math.min(max, validWidth)));
}
