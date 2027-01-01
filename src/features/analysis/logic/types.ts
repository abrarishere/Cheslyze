
import type { Square } from "chess.js";
import type { EngineScore } from "../../engines/types";

export type AnnotationColor = "green" | "yellow" | "red" | "blue";

export const ANNOTATION_COLOR_OPTIONS: readonly AnnotationColor[] = [
  "green",
  "yellow",
  "red",
  "blue",
];

export const DEFAULT_ANNOTATION_COLORS: Record<AnnotationColor, string> = {
  green: "#22c55e",
  yellow: "#facc15",
  red: "#ef4444",
  blue: "#3b82f6",
};

export type BoardArrow = {
  from: Square;
  to: Square;
  color: AnnotationColor;
};

export type BoardHighlight = {
  square: Square;
  color: AnnotationColor;
};

export type SetupPiece = {
  color: "w" | "b";
  type: import("chess.js").PieceSymbol;
};

export type SetupPositionDraft = {
  pieces: Record<Square, SetupPiece | null>;
  turn: "w" | "b";
  castlingRights: string[];
};

export type PositionNode = {
  id: string;
  fen: string;
  san: string | null;
  parentId: string | null;
  children: string[];
  comment?: string;
  engineEvaluations?: PgnEngineEvaluation[];
  clock?: string;
  annotations?: string[];
  arrows?: BoardArrow[];
  highlights?: BoardHighlight[];
};

export type PgnEngineEvaluation = {
  score: EngineScore;
  depth: number | null;
  engine: string | null;
};

export type PositionTree = Record<string, PositionNode>;

export type PromotionPiece = "q" | "r" | "b" | "n";
