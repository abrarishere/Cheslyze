import { Chess, type Move, type Square } from "chess.js";
import type { EngineGameStrength, GameMode } from "./engineGameTypes";

export type EnginePremove = {
  from: Square;
  to: Square;
  promotion?: "q" | "r" | "b" | "n";
};

export type EngineGame = {
  startingFen: string;
  moves: string[];
  playerColor: "w" | "b";
  mode: GameMode;
  whiteName: string | null;
  blackName: string | null;
  engineDepthLimit: number | null;
  engineNodeLimit: number | null;
  engineStrengthOptions: EngineGameStrength["uciOptions"];
  suppressLastMoveAnimation: boolean;
  initialMilliseconds: number | null;
  incrementMilliseconds: number;
  whiteClockMilliseconds: number | null;
  blackClockMilliseconds: number | null;
  result: string | null;
  flipped: boolean;
};

export function applyUciMove(board: Chess, uciMove: string) {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uciMove);
  if (!match) throw new Error(`Invalid UCI move "${uciMove}".`);
  return board.move({
    from: match[1] as Square,
    to: match[2] as Square,
    ...(match[3] ? { promotion: match[3] } : {}),
  });
}

export function applyEnginePremove(
  board: Chess,
  premove: EnginePremove,
): Move | null {
  try {
    return board.move(premove);
  } catch {
    return null;
  }
}

export function moveToUci(move: {
  from: string;
  to: string;
  promotion?: string;
}) {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
}

export function getGameStatus(board: Chess) {
  return board.isCheckmate()
    ? `Checkmate — ${board.turn() === "w" ? "Black" : "White"} wins`
    : board.isStalemate()
      ? "Draw — Stalemate"
      : board.isDraw()
        ? "Draw"
        : board.isCheck()
          ? `${board.turn() === "w" ? "White" : "Black"} to move — Check`
          : `${board.turn() === "w" ? "White" : "Black"} to move`;
}

export function getGameResult(board: Chess) {
  if (board.isCheckmate()) return board.turn() === "w" ? "0-1" : "1-0";
  if (board.isDraw()) return "1/2-1/2";
  return null;
}

export function formatGameClock(milliseconds: number | null) {
  if (milliseconds === null) return null;
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function getCheckSquare(board: Chess): Square | null {
  if (!board.isCheck()) return null;
  const turn = board.turn();
  const pieces = board.board();
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      if (pieces[row][column]?.type === "k" && pieces[row][column]?.color === turn) {
        return `${"abcdefgh"[column]}${8 - row}` as Square;
      }
    }
  }
  return null;
}
