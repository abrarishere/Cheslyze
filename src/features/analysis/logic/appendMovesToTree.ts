import { Chess, type Square } from "chess.js";
import type { PositionNode, PositionTree, PromotionPiece } from "./types";

export type RecordedMove = {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
  clock?: string;
};

export function appendMovesToTree(
  tree: PositionTree,
  currentNodeId: string,
  moves: RecordedMove[],
  nextId: number,
) {
  const startingNode = tree[currentNodeId];
  if (!startingNode) throw new Error("The current move-list position is missing.");

  let nextTree = tree;
  let nodeId = currentNodeId;
  let nextNodeId = nextId;
  const board = new Chess(startingNode.fen);

  for (const move of moves) {
    const played = board.move({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    });
    const fen = board.fen();
    const parent = nextTree[nodeId];
    const existingChildId = parent.children.find(
      (childId) => nextTree[childId]?.fen === fen,
    );

    if (existingChildId) {
      const existingChild = nextTree[existingChildId];
      if (move.clock && existingChild && existingChild.clock !== move.clock) {
        if (nextTree === tree) nextTree = { ...tree };
        nextTree[existingChildId] = { ...existingChild, clock: move.clock };
      }
      nodeId = existingChildId;
      continue;
    }

    const id = `position-${++nextNodeId}`;
    if (nextTree === tree) nextTree = { ...tree };
    nextTree[nodeId] = { ...parent, children: [...parent.children, id] };
    const node: PositionNode = {
      id,
      fen,
      san: played.san,
      parentId: nodeId,
      children: [],
      ...(move.clock ? { clock: move.clock } : {}),
    };
    nextTree[id] = node;
    nodeId = id;
  }

  return { tree: nextTree, currentNodeId: nodeId, nextId: nextNodeId };
}
