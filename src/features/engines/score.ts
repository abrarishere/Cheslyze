
import type { EngineScore } from "./types";

export function formatEngineScore(score: EngineScore | null): string {
  if (!score || !Number.isFinite(score.value)) return "—";

  //currently when mate score is 0, it is treated as a draw, but it should be treated as a mate in 0 moves (i.e. the game is over) or 1-0 or 0-1 depending on the side to move. This is a temporary fix until the engine score is fixed to not return mate score of 0.
  if (score.kind === "mate") {
    if (score.value === 0) return "Mate";
    return score.value > 0 ? `+M${score.value}` : `-M${Math.abs(score.value)}`;
  }

  const pawns = score.value / 100;

  if (Math.abs(pawns) < 0.005) return "0.00";

  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

export function formatCompactScore(score: EngineScore | null): string {
  if (!score || !Number.isFinite(score.value)) return "—";

  if (score.kind === "mate") {
    if (score.value === 0) return "M";
    return score.value > 0 ? `+M${score.value}` : `-M${Math.abs(score.value)}`;
  }

  const pawns = score.value / 100;

  if (Math.abs(pawns) < 0.05) return "0.0";

  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(1)}`;
}
