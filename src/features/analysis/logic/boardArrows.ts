import type { Square } from "chess.js";

export const FILES = "abcdefgh";
export const ARROW_SHAFT_WIDTH = 19;

export type ArrowRenderData = {
  isKnight: boolean;
  shaftPath: string;
  headPath: string;
};

export function getSquareCenter(
  square: Square,
  flipped: boolean,
): { x: number; y: number } {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  return {
    x: (flipped ? 7 - file : file) * 100 + 50,
    y: (flipped ? rank : 7 - rank) * 100 + 50,
  };
}

export function isKnightMove(from: Square, to: Square): boolean {
  const file1 = FILES.indexOf(from[0]);
  const rank1 = Number(from[1]) - 1;
  const file2 = FILES.indexOf(to[0]);
  const rank2 = Number(to[1]) - 1;
  const df = Math.abs(file2 - file1);
  const dr = Math.abs(rank2 - rank1);
  return (df === 1 && dr === 2) || (df === 2 && dr === 1);
}

export function computeArrowGeometry(
  from: Square,
  to: Square,
  flipped: boolean,
): ArrowRenderData {
  const p1 = getSquareCenter(from, flipped);
  const p2 = getSquareCenter(to, flipped);
  const knight = isKnightMove(from, to);

  const headLength = 36;
  const headHalfWidth = 22;
  const headBackInset = 3;

  if (knight) {
    const rank1 = Number(from[1]) - 1;
    const rank2 = Number(to[1]) - 1;
    const dr = Math.abs(rank2 - rank1);

    // Turn at corner: 2 squares first, then 1 square
    const corner = dr === 2 ? { x: p1.x, y: p2.y } : { x: p2.x, y: p1.y };

    const v1x = corner.x - p1.x;
    const v1y = corner.y - p1.y;
    const d1 = Math.hypot(v1x, v1y) || 1;
    const u1x = v1x / d1;
    const u1y = v1y / d1;

    const v2x = p2.x - corner.x;
    const v2y = p2.y - corner.y;
    const d2 = Math.hypot(v2x, v2y) || 1;
    const u2x = v2x / d2;
    const u2y = v2y / d2;
    const n2x = -u2y;
    const n2y = u2x;

    const startX = p1.x + u1x * 30;
    const startY = p1.y + u1y * 30;

    const bendRadius = Math.min(24, d1 / 3, d2 / 3);
    const k1x = corner.x - u1x * bendRadius;
    const k1y = corner.y - u1y * bendRadius;
    const k2x = corner.x + u2x * bendRadius;
    const k2y = corner.y + u2y * bendRadius;

    const tipX = p2.x - u2x * 14;
    const tipY = p2.y - u2y * 14;

    const baseCenterX = tipX - u2x * (headLength - headBackInset);
    const baseCenterY = tipY - u2y * (headLength - headBackInset);

    const leftX = tipX - u2x * headLength + n2x * headHalfWidth;
    const leftY = tipY - u2y * headLength + n2y * headHalfWidth;

    const rightX = tipX - u2x * headLength - n2x * headHalfWidth;
    const rightY = tipY - u2y * headLength - n2y * headHalfWidth;

    const shaftPath = `M ${startX.toFixed(1)} ${startY.toFixed(1)} L ${k1x.toFixed(1)} ${k1y.toFixed(1)} Q ${corner.x.toFixed(1)} ${corner.y.toFixed(1)} ${k2x.toFixed(1)} ${k2y.toFixed(1)} L ${baseCenterX.toFixed(1)} ${baseCenterY.toFixed(1)}`;
    const headPath = `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${leftX.toFixed(1)} ${leftY.toFixed(1)} Q ${baseCenterX.toFixed(1)} ${baseCenterY.toFixed(1)} ${rightX.toFixed(1)} ${rightY.toFixed(1)} Z`;

    return { isKnight: true, shaftPath, headPath };
  }

  // Linear move
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 10) {
    return { isKnight: false, shaftPath: "", headPath: "" };
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  const startX = p1.x + ux * 30;
  const startY = p1.y + uy * 30;

  const tipX = p2.x - ux * 14;
  const tipY = p2.y - uy * 14;

  const baseCenterX = tipX - ux * (headLength - headBackInset);
  const baseCenterY = tipY - uy * (headLength - headBackInset);

  const leftX = tipX - ux * headLength + nx * headHalfWidth;
  const leftY = tipY - uy * headLength + ny * headHalfWidth;

  const rightX = tipX - ux * headLength - nx * headHalfWidth;
  const rightY = tipY - uy * headLength - ny * headHalfWidth;

  const shaftPath = `M ${startX.toFixed(1)} ${startY.toFixed(1)} L ${baseCenterX.toFixed(1)} ${baseCenterY.toFixed(1)}`;
  const headPath = `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${leftX.toFixed(1)} ${leftY.toFixed(1)} Q ${baseCenterX.toFixed(1)} ${baseCenterY.toFixed(1)} ${rightX.toFixed(1)} ${rightY.toFixed(1)} Z`;

  return { isKnight: false, shaftPath, headPath };
}
