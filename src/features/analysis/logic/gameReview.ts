import { Chess, type Square } from "chess.js";
import type { PositionNode, PositionTree } from "./types";
import type { EngineBoardAnalysis, EngineScore } from "../../engines/types";

export const MAX_REVIEW_PLIES = 600;

export type ReviewOptions = {
  depth: number;
  threads: number;
  hashMb: number;
  moveTimeMs: number;
  reverseAnalysis: boolean;
  showVariations: boolean;
  skipBookMoves: boolean;
};

export type ReviewClassification =
  | "book"
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "miss"
  | "mistake"
  | "blunder";

const MANUAL_NAG_CLASSIFICATIONS: Record<string, ReviewClassification> = {
  "$1": "great",
  "$2": "mistake",
  "$3": "brilliant",
  "$4": "blunder",
  "$5": "good",
  "$6": "inaccuracy",
};

export function getDisplayedMoveClassification(
  annotations: readonly string[] | undefined,
  reviewClassification: ReviewClassification | null,
): ReviewClassification | null {
  if (reviewClassification) return reviewClassification;
  for (const annotation of annotations ?? []) {
    const classification = MANUAL_NAG_CLASSIFICATIONS[annotation];
    if (classification) return classification;
  }
  return null;
}

export type ReviewedMove = {
  nodeId: string;
  moveNumber: number;
  side: "w" | "b";
  san: string;
  playedMove: string;
  bestMove: string | null;
  // Null for mate transitions, which cannot be represented as a centipawn loss.
  centipawnLoss: number | null;
  beforeEvaluation: number | null;
  afterEvaluation: number | null;
  beforeMate?: number | null;
  afterMate?: number | null;
  // Node counts make the engine's search effort available without recomputing it in the UI.
  beforeNodes: number | null;
  afterNodes: number | null;
  winPercentageLoss: number | null;
  moveAccuracy: number | null;
  bestContinuation: string[];
  // The second MultiPV line helps compare the played move with another engine choice.
  alternativeContinuation: string[];
  // The Rust review classifier derives this label from engine scores and MultiPV alternatives.
  classification: ReviewClassification;
  isComplexPosition: boolean;
};

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidPercentage(value: number | null): value is number {
  return isFiniteNumber(value) && value >= 0 && value <= 100;
}

export function getReviewAccuracy(
  moves: readonly ReviewedMove[],
  side: "w" | "b",
): { percentage: number; analyzedMoves: number } | null {
  const accuracies: number[] = [];
  for (const move of moves) {
    if (move.side !== side || move.classification === "book") continue;
    if (
      !isFiniteNumber(move.beforeEvaluation) ||
      !isFiniteNumber(move.afterEvaluation) ||
      (move.beforeMate != null && !isFiniteNumber(move.beforeMate)) ||
      (move.afterMate != null && !isFiniteNumber(move.afterMate)) ||
      !isValidPercentage(move.winPercentageLoss) ||
      !isValidPercentage(move.moveAccuracy)
    ) {
      continue;
    }
    accuracies.push(move.moveAccuracy);
  }
  if (accuracies.length === 0) return null;

  const reciprocalTotal = accuracies.reduce(
    (total, accuracy) => total + 1 / Math.max(1, accuracy),
    0,
  );
  return {
    percentage: accuracies.length / reciprocalTotal,
    analyzedMoves: accuracies.length,
  };
}

export type MoveClassificationContext = {
  nodeId: string;
  beforeFen: string;
  afterFen: string;
  sideToMove: "w" | "b";
  playedMove: string;
};

export type LiveMoveClassificationInput = {
  nodeId: string;
  beforeFen: string;
  side: "w" | "b";
  playedMove: string;
  before: LiveMoveClassificationScore;
  after: LiveMoveClassificationScore;
};

type LiveMoveEvaluation = {
  score: EngineScore;
  bestMove: string | null;
  secondBestMove: string | null;
  secondScore: EngineScore | null;
  depth: number;
  isSearching: boolean;
};

type LiveMoveClassificationScore = Pick<
  LiveMoveEvaluation,
  "score" | "bestMove" | "secondBestMove" | "secondScore"
>;

const MIN_LIVE_CLASSIFICATION_DEPTH = 18;

const moveClassificationContextCache = new WeakMap<
  PositionNode,
  MoveClassificationContext | null
>();

export function getReviewedMoveForPosition(
  tree: PositionTree,
  positionId: string,
  reviewMoves: Record<string, ReviewedMove> | null,
): ReviewedMove | null {
  const nextMoveId = tree[positionId]?.children[0];
  return nextMoveId ? reviewMoves?.[nextMoveId] ?? null : null;
}

export function findNextReviewedMove(
  moves: ReviewedMove[],
  currentNodeId: string,
  classification: ReviewClassification,
  side?: "w" | "b",
): ReviewedMove | null {
  const startIndex = moves.findIndex((move) => move.nodeId === currentNodeId);
  for (let offset = 1; offset <= moves.length; offset += 1) {
    const candidate = moves[(startIndex + offset + moves.length) % moves.length];
    if (
      candidate.classification === classification &&
      (side === undefined || candidate.side === side)
    ) {
      return candidate;
    }
  }
  return null;
}

export const DEFAULT_REVIEW_OPTIONS: ReviewOptions = {
  depth: 16,
  threads: 1,
  hashMb: 1024,
  moveTimeMs: 0,
  reverseAnalysis: true,
  showVariations: true,
  skipBookMoves: true,
};

export type ReviewPosition = {
  fen: string;
  nodeId: string | null;
  san: string | null;
  uci: string | null;
  moveNumber: number | null;
  side: "w" | "b" | null;
  bookMove: boolean;
};

export function buildReviewPositions(tree: PositionTree): ReviewPosition[] {
  const root = Object.values(tree).find((node) => node.parentId === null);
  if (!root) throw new Error("This game has no starting position.");

  const positions: ReviewPosition[] = [
    {
      fen: root.fen,
      nodeId: null,
      san: null,
      uci: null,
      moveNumber: null,
      side: null,
      bookMove: false,
    },
  ];
  let parent = root;

  while (parent.children.length > 0) {
    const node = tree[parent.children[0]];
    if (!node) throw new Error("The game continuation is incomplete.");
    if (!node.san) throw new Error("A game move is missing its notation.");
    if (positions.length > MAX_REVIEW_PLIES) {
      throw new Error(`Game review is limited to ${MAX_REVIEW_PLIES} plies.`);
    }

    const [, side, , , , fullmove] = parent.fen.split(" ");
    const moveNumber = Number(fullmove);
    if ((side !== "w" && side !== "b") || !Number.isInteger(moveNumber)) {
      throw new Error("The game contains an invalid position.");
    }

    const board = new Chess(parent.fen);
    const move = board.move(node.san, { strict: false });
    positions.push({
      fen: node.fen,
      nodeId: node.id,
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ""}`,
      moveNumber,
      side,
      bookMove: false,
    });
    parent = node;
  }

  if (positions.length === 1) {
    throw new Error("Add at least one move before reviewing this game.");
  }
  return positions;
}

// Keep completed analysis when a game is extended, but reject a changed or replaced main line.
export function isReviewLinePrefix(
  reviewedTree: PositionTree,
  currentTree: PositionTree,
): boolean {
  const reviewedRoot = Object.values(reviewedTree).find(
    (node) => node.parentId === null,
  );
  const currentRoot = Object.values(currentTree).find(
    (node) => node.parentId === null,
  );
  if (!reviewedRoot || !currentRoot || reviewedRoot.fen !== currentRoot.fen) {
    return false;
  }

  let reviewedNodeId = reviewedRoot.id;
  let currentNodeId = currentRoot.id;
  while (true) {
    const reviewedNode = reviewedTree[reviewedNodeId];
    const currentNode = currentTree[currentNodeId];
    if (!reviewedNode || !currentNode) return false;
    const reviewedChildId: string | undefined = reviewedNode.children[0];
    if (!reviewedChildId) return true;
    if (currentNode.children[0] !== reviewedChildId) return false;
    const reviewedChild = reviewedTree[reviewedChildId];
    const currentChild = currentTree[reviewedChildId];
    if (
    !reviewedChild ||
    !currentChild ||
    reviewedChild.fen !== currentChild.fen ||
    reviewedChild.san !== currentChild.san
    ) {
    return false;
    }
    reviewedNodeId = reviewedChild.id;
    currentNodeId = currentChild.id;
  }
}

// Show when new moves extend a line that has valid, but now incomplete, review results.
export function isReviewLineExtended(
  reviewedTree: PositionTree,
  currentTree: PositionTree,
): boolean {
  if (!isReviewLinePrefix(reviewedTree, currentTree)) return false;
  const reviewedRoot = Object.values(reviewedTree).find(
    (node) => node.parentId === null,
  );
  const currentRoot = Object.values(currentTree).find(
    (node) => node.parentId === null,
  );
  if (!reviewedRoot || !currentRoot) return false;
  let reviewedNodeId = reviewedRoot.id;
  let currentNodeId = currentRoot.id;
  while (true) {
    const reviewedNode = reviewedTree[reviewedNodeId];
    const currentNode = currentTree[currentNodeId];
    if (!reviewedNode || !currentNode) return false;
    const childId: string | undefined = reviewedNode.children[0];
    if (!childId) return currentNode.children.length > 0;
    if (currentNode.children[0] !== childId) return false;
    reviewedNodeId = childId;
    currentNodeId = childId;
  }
}

export function labelBookMoves(
  moves: ReviewedMove[],
  bookMoveIds: ReadonlySet<string>,
): ReviewedMove[] {
  return moves.map((move) =>
    bookMoveIds.has(move.nodeId)
    ? {
        ...move,
        classification: "book",
        isComplexPosition: false,
      }
    : move,
  );
}

export async function findBookMoveNodeIds(
  tree: PositionTree,
  positions: readonly ReviewPosition[] = buildReviewPositions(tree),
): Promise<Set<string>> {
  const { findOpeningContinuation, findOpeningReferences } = await import(
    "../../openings/openingCatalog"
  );
  const openingMoves = await Promise.all(
    positions.slice(1, 41).map(async (position) => {
    const node = position.nodeId ? tree[position.nodeId] : undefined;
    if (!node) return null;
    if ((await findOpeningReferences(node.fen)).length > 0) return node.id;

    const parent = node.parentId ? tree[node.parentId] : undefined;
    if (!parent || !node.san) return null;
    const continuation = await findOpeningContinuation(parent.fen, node.san);
    return continuation ? node.id : null;
    }),
  );
  return new Set(
    openingMoves.filter((nodeId): nodeId is string => nodeId !== null),
  );
}

export function getReviewPositionIndices(
  positions: ReviewPosition[],
): number[] {
  const required = new Set<number>();
  positions.slice(1).forEach((position, index) => {
    if (position.bookMove) return;
    const positionIndex = index + 1;
    required.add(positionIndex - 1);
    required.add(positionIndex);
  });
  return [...required];
}

export function formatReviewContinuation(
  beforeFen: string | undefined,
  continuation: string[],
): string[] {
  if (!beforeFen || continuation.length === 0) return [];
  const game = new Chess(beforeFen);
  const sanMoves: string[] = [];
  for (const uci of continuation) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return [];
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion =
      uci.length === 5 ? (uci[4] as "q" | "r" | "b" | "n") : undefined;
    try {
      sanMoves.push(game.move({ from, to, promotion }).san);
    } catch {
      return [];
    }
  }
  return sanMoves;
}

export function calculateMaterialChange(
  beforeFen: string | undefined,
  afterFen: string | undefined,
  side: "w" | "b",
): number | null {
  if (!beforeFen || !afterFen) return null;
  const values = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
  const balance = (fen: string) =>
    new Chess(fen).board().flat().reduce((total, piece) => {
      if (!piece) return total;
      const value = values[piece.type];
      return total + (piece.color === side ? value : -value);
    }, 0);
  return balance(afterFen) - balance(beforeFen);
}

export function buildLiveMoveClassificationInputs(
  contexts: MoveClassificationContext[],
  evaluations: Record<string, EngineBoardAnalysis>,
  activeEvaluation: EngineBoardAnalysis | null = null,
): LiveMoveClassificationInput[] {
  const toLiveEvaluation = (
    analysis: EngineBoardAnalysis | undefined,
  ): LiveMoveEvaluation | null => {
    if (!analysis?.score || analysis.depth == null) return null;
    if (
      analysis.sourceKey !== activeEvaluation?.sourceKey
    ) {
      return null;
    }
    const secondLine = analysis.principalVariations.find(
      (line) => line.multiPv === 2,
    );
    return {
      score: analysis.score,
      bestMove:
        analysis.bestMove ??
        analysis.principalVariations.find((line) => line.multiPv === 1)
          ?.firstMove ??
        null,
      secondBestMove: secondLine?.firstMove ?? null,
      secondScore: secondLine?.score ?? null,
      depth: analysis.depth,
      isSearching: analysis.isSearching,
    };
  };
  const getEvaluation = (fen: string) => {
    const active =
      activeEvaluation?.fen === fen
        ? toLiveEvaluation(activeEvaluation)
        : null;
    return active ?? toLiveEvaluation(evaluations[fen]);
  };

  return contexts.flatMap((context) => {
    const before = getEvaluation(context.beforeFen);
    const after = getEvaluation(context.afterFen);
    if (!before || !after || !before.bestMove) return [];

    const bothReachedTargetDepth =
      before.depth >= MIN_LIVE_CLASSIFICATION_DEPTH &&
      after.depth >= MIN_LIVE_CLASSIFICATION_DEPTH;
    const bothSearchesFinished = !before.isSearching && !after.isSearching;
    if (!bothReachedTargetDepth && !bothSearchesFinished) return [];

    return [{
      nodeId: context.nodeId,
      beforeFen: context.beforeFen,
      side: context.sideToMove,
      playedMove: context.playedMove,
      before: {
        score: before.score,
        bestMove: before.bestMove,
        secondBestMove: before.secondBestMove,
        secondScore: before.secondScore,
      },
      after: {
        score: after.score,
        bestMove: after.bestMove,
        secondBestMove: after.secondBestMove,
        secondScore: after.secondScore,
      },
    }];
  });
}

export function indexMoveClassificationContexts(
  contexts: MoveClassificationContext[],
): Map<string, MoveClassificationContext[]> {
  const contextsByFen = new Map<string, MoveClassificationContext[]>();
  for (const context of contexts) {
    for (const fen of new Set([context.beforeFen, context.afterFen])) {
      const contextsForFen = contextsByFen.get(fen) ?? [];
      contextsForFen.push(context);
      contextsByFen.set(fen, contextsForFen);
    }
  }
  return contextsByFen;
}

export function buildMoveClassificationContexts(
  tree: PositionTree,
): MoveClassificationContext[] {
  const contexts: MoveClassificationContext[] = [];

  for (const node of Object.values(tree)) {
    let context = moveClassificationContextCache.get(node);
    if (context === undefined) {
      context = createMoveClassificationContext(node, tree);
      moveClassificationContextCache.set(node, context);
    }
    if (context) contexts.push(context);
  }

  return contexts;
}

function createMoveClassificationContext(
  node: PositionNode,
  tree: PositionTree,
): MoveClassificationContext | null {
  if (!node.parentId || !node.san) return null;
  const parent = tree[node.parentId];
  if (!parent) return null;
  const sideToMove = parent.fen.split(/\s+/)[1];
  if (sideToMove !== "w" && sideToMove !== "b") return null;

  try {
    const afterBoard = new Chess(parent.fen);
    const move = afterBoard.move(node.san, { strict: false });
    return {
      nodeId: node.id,
      beforeFen: parent.fen,
      afterFen: node.fen,
      sideToMove,
      playedMove: `${move.from}${move.to}${move.promotion ?? ""}`,
    };
  } catch {
    return null;
  }
}

