import { Chess, type PieceSymbol } from "chess.js";
import type { PositionNode, PositionTree } from "./types";

export type CapturedPieces = { white: PieceSymbol[]; black: PieceSymbol[] };

const capturedPiecesCache = new WeakMap<PositionNode, CapturedPieces>();

export function getCapturedPiecesAtPosition(
  tree: PositionTree,
  position: PositionNode,
): CapturedPieces {
  const pending: PositionNode[] = [];
  let ancestor: PositionNode | undefined = position;
  while (ancestor && !capturedPiecesCache.has(ancestor)) {
    pending.push(ancestor);
    ancestor = ancestor.parentId ? tree[ancestor.parentId] : undefined;
  }

  let captured: CapturedPieces;
  let replay: Chess;
  if (ancestor) {
    const cached = capturedPiecesCache.get(ancestor);
    if (!cached) throw new Error("Captured-piece cache entry is missing.");
    if (pending.length === 0) return cached;
    captured = cached;
    replay = new Chess(ancestor.fen);
  } else {
    const root = pending.pop();
    if (!root) throw new Error("Could not find the position's root.");
    captured = { white: [], black: [] };
    capturedPiecesCache.set(root, captured);
    replay = new Chess(root.fen);
  }

  for (const node of pending.reverse()) {
    if (node.san) {
      const move = replay.move(node.san, { strict: false });
      if (move.captured) {
        captured =
          move.color === "w"
            ? { white: [...captured.white, move.captured], black: captured.black }
            : { white: captured.white, black: [...captured.black, move.captured] };
      }
    }
    capturedPiecesCache.set(node, captured);
  }

  const result = capturedPiecesCache.get(position);
  if (!result) throw new Error("Could not calculate captured pieces.");
  return result;
}
