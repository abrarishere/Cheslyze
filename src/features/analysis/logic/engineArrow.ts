import { Chess, type Square } from "chess.js";
import type { EnginePrincipalVariation } from "../../engines/types";

export type EngineArrowSquares = {
  from: Square;
  to: Square;
  multiPv: number;
  color?: string;
  ply?: number;
};

function playEngineMove(game: Chess, uciMove: string | null) {
  const match = uciMove?.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  if (!match) return null;

  try {
    const move = game.move({
      from: match[1] as Square,
      to: match[2] as Square,
      ...(match[3] ? { promotion: match[3] as "q" | "r" | "b" | "n" } : {}),
    });
    return { from: move.from, to: move.to };
  } catch {
    return null;
  }
}

export function getEngineArrow(
  game: Chess,
  uciMove: string | null,
): Omit<EngineArrowSquares, "multiPv"> | null {
  return playEngineMove(new Chess(game.fen()), uciMove);
}

export function getEngineArrows(
  game: Chess,
  variations: EnginePrincipalVariation[],
): EngineArrowSquares[] {
  const probe = new Chess(game.fen());
  return [...variations]
    .sort((left, right) => left.multiPv - right.multiPv)
    .flatMap((variation) => {
      const arrow = playEngineMove(probe, variation.firstMove);
      if (!arrow) return [];
      probe.undo();
      return [{ ...arrow, multiPv: variation.multiPv }];
    });
}

export function getEngineLineArrows(
  game: Chess,
  moves: string[],
  maxMoves: number,
): EngineArrowSquares[] {
  const probe = new Chess(game.fen());
  const arrows: EngineArrowSquares[] = [];
  for (const [index, uciMove] of moves.slice(0, maxMoves).entries()) {
    const arrow = playEngineMove(probe, uciMove);
    if (!arrow) break;
    arrows.push({ ...arrow, multiPv: 1, ply: index });
  }
  return arrows;
}
