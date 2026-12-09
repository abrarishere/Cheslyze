import { Chess, type Square } from "chess.js";
import type { PositionTree, PromotionPiece } from "./types";

type EngineVariationResult =
  | {
      tree: PositionTree;
      targetNodeId: string;
      nextId: number;
      added: boolean;
    }
  | { error: string };

export function addEngineVariationToTree(
  tree: PositionTree,
  currentNodeId: string,
  moves: string[],
  nextId: number,
): EngineVariationResult {
  const start = tree[currentNodeId];
  if (!start) return { error: "The current position is no longer available." };
  if (moves.length === 0) return { error: "The engine line contains no moves." };

  const position = new Chess(start.fen);
  let nextTree = tree;
  let parentId = currentNodeId;
  let targetNodeId: string | null = null;
  let lastId = nextId;
  let added = false;

  for (const move of moves) {
    const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(move);
    if (!match) {
      return { error: "The engine line contains an invalid move." };
    }

    let played;
    try {
      played = position.move({
        from: match[1].toLowerCase() as Square,
        to: match[2].toLowerCase() as Square,
        ...(match[3]
          ? { promotion: match[3].toLowerCase() as PromotionPiece }
          : {}),
      });
    } catch {
      return { error: "The engine line contains an illegal move." };
    }

    if (!played) return { error: "The engine line contains an illegal move." };

    const parent = nextTree[parentId];
    const existingId = parent.children.find(
      (childId) => nextTree[childId]?.fen === position.fen(),
    );
    if (existingId) {
      parentId = existingId;
    } else {
      const id = `position-${++lastId}`;
      nextTree = {
        ...nextTree,
        [parentId]: { ...parent, children: [...parent.children, id] },
        [id]: {
          id,
          fen: position.fen(),
          san: played.san,
          parentId,
          children: [],
        },
      };
      parentId = id;
      added = true;
    }

    targetNodeId = parentId;
  }

  if (!targetNodeId) return { error: "The engine line contains no moves." };

  return {
    tree: nextTree,
    targetNodeId,
    nextId: lastId,
    added,
  };
}
