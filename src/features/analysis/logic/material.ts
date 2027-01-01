import type { Chess, PieceSymbol } from "chess.js";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function getMaterialBalance(game: Chess): number {
  let balance = 0;

  for (const rank of game.board()) {
    for (const piece of rank) {
      if (!piece) continue;
      const value = PIECE_VALUES[piece.type];
      balance += piece.color === "w" ? value : -value;
    }
  }

  return balance;
}
