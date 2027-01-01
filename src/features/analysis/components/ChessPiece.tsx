import { memo } from "react";
import type { SetupPiece } from "../logic/types";
import type { PieceSet } from "../../settings/settingsModel";

type Props = {
  color: SetupPiece["color"];
  type: SetupPiece["type"];
  pieceSet: PieceSet;
  spriteSheet: string | null;
};

const UNICODE_PIECES: Record<string, string> = {
  wk: "♔",
  wq: "♕",
  wr: "♖",
  wb: "♗",
  wn: "♘",
  wp: "♙",
  bk: "♚",
  bq: "♛",
  br: "♜",
  bb: "♝",
  bn: "♞",
  bp: "♟",
};

const PIECE_COLUMNS: Record<SetupPiece["type"], number> = {
  k: 0,
  q: 1,
  r: 2,
  b: 3,
  n: 4,
  p: 5,
};

function ChessPiece({
  color,
  type,
  pieceSet,
  spriteSheet,
}: Props) {
  const key = `${color}${type}`;

  if (pieceSet === "custom" && spriteSheet) {
    return (
      <span className="flex size-full items-center justify-center">
        <span
          aria-hidden="true"
          className="block size-[72%] bg-no-repeat"
          style={{
            backgroundImage: `url("${spriteSheet}")`,
            backgroundSize: "600% 200%",
            backgroundPosition: `${PIECE_COLUMNS[type] * 20}% ${color === "w" ? 0 : 100}%`,
            transform: "scale(var(--piece-scale, 1))",
          }}
        />
      </span>
    );
  }

  if (pieceSet === "unicode") {
    return (
      <span
        aria-hidden="true"
        className="text-[1em] leading-none"
        style={{
          fontFamily:
            '"Segoe UI Symbol", "Apple Color Emoji", "Noto Sans Symbols", serif',
          transform: "scale(var(--piece-scale, 1))",
        }}
      >
        {UNICODE_PIECES[key]}
      </span>
    );
  }

  if (pieceSet === "cburnett") {
    return (
      <img
        aria-hidden="true"
        draggable={false}
        src={`/pieces/cburnett/${color}${type.toUpperCase()}.svg`}
        className="size-full select-none object-contain"
        style={{ transform: "scale(var(--piece-scale, 1))" }}
      />
    );
  }

  const fill = color === "w" ? "#f5f2eb" : "#292a25";
  const outline = color === "w" ? "#3d4037" : "#f5f2eb";

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className="size-[84%] overflow-visible"
      fill={fill}
      stroke={outline}
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      style={{ transform: "scale(var(--piece-scale, 1))" }}
    >
      <path d="M12 56h40l-3-6H15z" />
      <path d="M17 49h30l-3-5H20z" />
      {pieceShape(type, outline)}
    </svg>
  );
}

export default memo(ChessPiece);

function pieceShape(type: SetupPiece["type"], outline: string) {
  switch (type) {
    case "k":
      return (
        <>
          <path d="M32 5v10M27 10h10" strokeWidth="3" />
          <path d="M23 23 19 43h26l-4-20-9-5z" />
          <path d="M19 28h26M24 37h16" fill="none" strokeWidth="1.5" />
        </>
      );
    case "q":
      return (
        <>
          <circle cx="18" cy="17" r="3" />
          <circle cx="32" cy="12" r="3" />
          <circle cx="46" cy="17" r="3" />
          <path d="m18 21 4 22h20l4-22-10 10-4-15-4 15z" />
          <path d="M21 36h22M23 43h18" fill="none" strokeWidth="1.5" />
        </>
      );
    case "r":
      return (
        <>
          <path d="M18 15h8v6h12v-6h8v12H18z" />
          <path d="m20 28 3 16h18l3-16M23 35h18" fill="none" strokeWidth="1.5" />
        </>
      );
    case "b":
      return (
        <>
          <path d="M32 12c-8 8-11 13-9 19l-5 13h28l-5-13c2-6-1-11-9-19z" />
          <path d="m28 22 8 9M24 36h16" fill="none" strokeWidth="2" />
        </>
      );
    case "n":
      return (
        <>
          <path d="M18 44c1-8 1-13 6-17l-3-8 8 4 6-10 5 12c6 5 8 11 7 19z" />
          <path d="M30 30c5 0 9 2 12 6M37 24h.5" fill="none" strokeWidth="2" />
          <circle cx="38" cy="23" r="1.5" fill={outline} stroke="none" />
        </>
      );
    case "p":
      return (
        <>
          <circle cx="32" cy="20" r="7" />
          <path d="M27 29c0 6-7 9-8 15h26c-1-6-8-9-8-15z" />
          <path d="M23 38h18" fill="none" strokeWidth="1.5" />
        </>
      );
  }
}
