import { Chess, type Square } from "chess.js";
import type { SetupPositionDraft, SetupPiece } from "./types";

const FILES = "abcdefgh";
const CASTLING_ORDER = ["K", "Q", "k", "q"];

export function createSetupDraft(fen: string): SetupPositionDraft {
  const game = new Chess(fen);
  const pieces = {} as SetupPositionDraft["pieces"];

  for (let rank = 1; rank <= 8; rank += 1) {
    for (const file of FILES) {
      const square = `${file}${rank}` as Square;
      const piece = game.get(square);
      pieces[square] = piece
        ? { color: piece.color, type: piece.type }
        : null;
    }
  }

  const [, turn, castling] = game.fen().split(" ");
  return {
    pieces,
    turn: turn as "w" | "b",
    castlingRights: [...castling].filter((right) => CASTLING_ORDER.includes(right)),
  };
}

export function setupDraftToFen(draft: SetupPositionDraft): string {
  const ranks: string[] = [];

  for (let rank = 8; rank >= 1; rank -= 1) {
    let fenRank = "";
    let emptyCount = 0;
    for (const file of FILES) {
      const piece = draft.pieces[`${file}${rank}` as Square];
      if (!piece) {
        emptyCount += 1;
        continue;
      }
      if (emptyCount > 0) {
        fenRank += String(emptyCount);
        emptyCount = 0;
      }
      fenRank += fenPiece(piece);
    }
    if (emptyCount > 0) fenRank += String(emptyCount);
    ranks.push(fenRank);
  }

  const castling = CASTLING_ORDER.filter((right) =>
    draft.castlingRights.includes(right),
  ).join("");
  return `${ranks.join("/")} ${draft.turn} ${castling || "-"} - 0 1`;
}

export function toggleCastlingRight(
  castlingRights: string[],
  right: string,
): string[] {
  if (!CASTLING_ORDER.includes(right)) {
    throw new Error(`Unsupported castling right "${right}".`);
  }
  return castlingRights.includes(right)
    ? castlingRights.filter((current) => current !== right)
    : CASTLING_ORDER.filter(
        (current) => current === right || castlingRights.includes(current),
      );
}

function fenPiece(piece: SetupPiece): string {
  return piece.color === "w" ? piece.type.toUpperCase() : piece.type;
}
