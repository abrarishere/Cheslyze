import type { PositionNode, PositionTree } from "./types";

export type RecordedClocks = {
  white: string | null;
  black: string | null;
};

export function parsePgnClock(value: string): string | null {
  const clock = value.trim();
  if (!clock || clock.length > 32) return null;

  const parts = clock.split(":");
  if (parts.length !== 2 && parts.length !== 3) return null;

  const secondMatch = parts[parts.length - 1].match(/^(\d{1,2})(\.\d+)?$/);
  if (!secondMatch || Number(secondMatch[1]) > 59) return null;

  const minutePart = parts[parts.length - 2];
  if (!/^\d{1,9}$/.test(minutePart)) return null;
  if (parts.length === 3 && Number(minutePart) > 59) return null;
  if (parts.length === 3 && !/^\d{1,9}$/.test(parts[0])) return null;

  return clock;
}

export function formatPgnClock(value: string): string | null {
  const clock = parsePgnClock(value);
  if (!clock) return null;

  const parts = clock.split(":"); 
  const hasHours = parts.length === 3;
  const minutes = parts[hasHours ? 1 : 0];
  const seconds = parts[parts.length - 1];
  const minuteValue = Number(minutes);
  const [wholeSeconds, fraction] = seconds.split(".");
  const secondsText = `${wholeSeconds.padStart(2, "0")}${fraction ? `.${fraction}` : ""}`;

  if (hasHours && Number(parts[0]) > 0) {
    return `${Number(parts[0])}:${minutes.padStart(2, "0")}:${secondsText}`;
  }
  return `${minuteValue}:${secondsText}`;
}

export function getMoveElapsedMilliseconds(
  tree: PositionTree,
  node: PositionNode,
  timeControl: string | null,
): number | null {
  if (!node.clock || !node.parentId) return null;
  const clockAfterMove = clockMilliseconds(node.clock);
  if (clockAfterMove === null) return null;

  const sideToMove = tree[node.parentId]?.fen.split(/\s+/)[1];
  if (sideToMove !== "w" && sideToMove !== "b") return null;
  const increment = timeControlIncrement(timeControl);
  if (increment === null) return null;

  let cursor = tree[node.parentId];
  let previousClock: number | null = null;
  let earlierMoveBySide = false;
  while (cursor?.parentId) {
    const grandparent = tree[cursor.parentId];
    if (!grandparent) break;
    if (grandparent.fen.split(/\s+/)[1] === sideToMove) {
      earlierMoveBySide = true;
      if (cursor.clock) previousClock = clockMilliseconds(cursor.clock);
      break;
    }
    cursor = grandparent;
  }

  let clockBeforeMove = previousClock;
  if (!earlierMoveBySide) {
    let root = tree[node.parentId];
    while (root?.parentId) {
      root = tree[root.parentId];
    }
    const rootFields = root?.fen.split(/\s+/);
    if (rootFields?.[1] !== "w" || Number(rootFields[5]) !== 1) return null;
    clockBeforeMove = timeControlInitialMilliseconds(timeControl);
  }
  if (clockBeforeMove === null) return null;

  const elapsed = clockBeforeMove + increment - clockAfterMove;
  return elapsed >= 0 ? Math.max(100, Math.round(elapsed)) : null;
}

export function formatMoveElapsedTime(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return "";
  const totalSeconds = Math.floor(milliseconds / 1000);
  if (totalSeconds < 10) {
    return `${(milliseconds / 1000).toFixed(1)}s`;
  }
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function clockMilliseconds(value: string): number | null {
  const clock = parsePgnClock(value);
  if (!clock) return null;
  const parts = clock.split(":").map(Number);
  const seconds = parts.pop();
  const minutes = parts.pop();
  const hours = parts.length > 0 ? parts[0] : 0;
  if (seconds === undefined || minutes === undefined) return null;
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

function timeControlInitialMilliseconds(value: string | null): number | null {
  const stage = value?.split(":")[0];
  if (!stage || stage === "-") return null;
  const base = stage.includes("/") ? stage.slice(stage.indexOf("/") + 1) : stage;
  const seconds = Number(base.split("+")[0]);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

function timeControlIncrement(value: string | null): number | null {
  const stage = value?.split(":")[0];
  if (!stage || stage === "-") return null;
  const increment = Number(stage.split("+")[1] ?? 0);
  return Number.isFinite(increment) && increment >= 0
    ? increment * 1000
    : null;
}

export function getRecordedClocksAtPosition(
  tree: PositionTree,
  currentNodeId: string,
): RecordedClocks {
  const path: PositionNode[] = [];
  let node = tree[currentNodeId];

  while (node?.parentId) {
    path.push(node);
    node = tree[node.parentId];
  }

  let white: string | null = null;
  let black: string | null = null;

  for (const move of path.reverse()) {
    if (!move.clock || !move.parentId) continue;
    const turn = tree[move.parentId]?.fen.split(" ")[1];
    if (turn === "w") white = move.clock;
    if (turn === "b") black = move.clock;
  }

  return { white, black };
}
