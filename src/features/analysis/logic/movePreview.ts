import { Chess, type Square } from "chess.js";

export type MoveSequencePreview = {
  fen: string;
  moves: string[];
  sourceFen?: string;
};

export function isPreviewApplicable(
  preview: MoveSequencePreview,
  currentFen: string,
) {
  return (
    preview.moves.length === 0 ||
    preview.fen === currentFen ||
    preview.sourceFen === currentFen
  );
}

export function createPreviewGame(preview: MoveSequencePreview): Chess | null {
  let game: Chess;
  try {
    game = new Chess(preview.fen);
  } catch {
    return null;
  }

  for (const rawUci of preview.moves) {
    const uci = rawUci.toLowerCase();
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;

    const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
    if (!match) return null;
    try {
      game.move({
        from: match[1] as Square,
        to: match[2] as Square,
        ...(match[3]
          ? { promotion: match[3] as "q" | "r" | "b" | "n" }
          : {}),
      });
    } catch {
      return null;
    }
  }

  return game;
}
