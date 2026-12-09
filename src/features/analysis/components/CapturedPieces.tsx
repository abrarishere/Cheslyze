import type { PieceSymbol } from "chess.js";

type Props = {
  by: "White" | "Black";
  pieces: PieceSymbol[];
};

const ORDER: PieceSymbol[] = ["q", "r", "b", "n", "p"];
const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};
const GLYPHS: Record<string, string> = {
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
};

export default function CapturedPieces({ by, pieces }: Props) {
  const color = by === "White" ? "b" : "w";
  const sortedPieces = [...pieces].sort(
    (left, right) => ORDER.indexOf(left) - ORDER.indexOf(right),
  );
  const groupedPieces = ORDER.map((piece) => ({
    piece,
    count: pieces.filter((capturedPiece) => capturedPiece === piece).length,
  })).filter((group) => group.count > 0);
  const capturedColor = by === "White" ? "black" : "white";
  const description =
    `Pieces captured by ${by} on this analysis line: ${sortedPieces
      .map((piece) => `${capturedColor} ${PIECE_NAMES[piece]}`)
      .join(", ")}`;

  if (sortedPieces.length === 0) return null;

  return (
    <div
      role="img"
      aria-label={description}
      title={description}
      className="flex h-5 w-fit shrink-0 items-center gap-1 whitespace-nowrap text-[10px] text-[var(--text-muted)]"
    >
      <span className="flex items-center gap-0.5">
        {groupedPieces.map(({ piece, count }) => (
          <span key={piece} className="flex items-center gap-px">
            <span
              className={[
                "grid size-5 place-items-center font-[\"Segoe_UI_Symbol\",\"Apple_Color_Emoji\",\"Noto_Sans_Symbols\",serif] text-[17px] leading-none",
                color === "w"
                  ? "text-[#f1f5f9] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                  : "text-[#68695f] drop-shadow-[0_1px_1px_rgba(255,255,255,0.15)]",
              ].join(" ")}
            >
              {GLYPHS[`${color}${piece}`]}
            </span>
            {count > 1 && (
              <span className="text-[9px] tabular-nums font-semibold text-[var(--text-secondary)]">
                {count}
              </span>
            )}
          </span>
        ))}
      </span>
    </div>
  );
}
