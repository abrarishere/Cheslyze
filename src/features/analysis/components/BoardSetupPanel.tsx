import { useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import type { SetupPiece, SetupPositionDraft } from "../logic/types";
import ChessPiece from "./ChessPiece";
import type { PieceSet } from "../../settings/settingsModel";

const PIECE_TYPES: SetupPiece["type"][] = ["k", "q", "r", "b", "n", "p"];
const COLORS: Array<{ value: SetupPiece["color"]; label: string }> = [
  { value: "w", label: "White" },
  { value: "b", label: "Black" },
];
const CASTLING_RIGHTS = [
  { value: "K", label: "White kingside" },
  { value: "Q", label: "White queenside" },
  { value: "k", label: "Black kingside" },
  { value: "q", label: "Black queenside" },
];
type Props = {
  draft: SetupPositionDraft | null;
  selectedPiece: SetupPiece | null;
  pieceSet: PieceSet;
  pieceSpriteSheet: string | null;
  onStart: () => void;
  onSelectPiece: (piece: SetupPiece | null) => void;
  onTurnChange: (turn: "w" | "b") => void;
  onCastlingChange: (right: string, enabled: boolean) => void;
  onApply: () => string | null;
  onCancel: () => void;
};

export default function BoardSetupPanel({
  draft,
  selectedPiece,
  pieceSet,
  pieceSpriteSheet,
  onStart,
  onSelectPiece,
  onTurnChange,
  onCastlingChange,
  onApply,
  onCancel,
}: Props) {
  const [error, setError] = useState<string | null>(null);

  function applySetup() {
    const message = onApply();
    setError(message);
  }

  if (!draft) {
    return (
      <div className="space-y-3 p-2">
        <button
          type="button"
          onClick={onStart}
          className="h-8 rounded-lg border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-3 text-[10px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20"
        >
          Set up current position
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-main)]">
            Board setup active
          </h2>
          <p className="mt-0.5 text-[9px] leading-relaxed text-[var(--text-muted)]">
            Select a piece, then click a square.
          </p>
        </div>
        <button
          type="button"
          aria-label="Reset setup to the current position"
          onClick={onStart}
          className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] hover:bg-white/[0.08] hover:text-[var(--text-main)]"
        >
          <RotateCcw size={13} />
        </button>
      </div>

      <div className="grid grid-cols-6 gap-1">
        {COLORS.flatMap(({ value, label }) =>
          PIECE_TYPES.map((type) => {
            const piece = { color: value, type };
            const selected =
              selectedPiece?.color === value && selectedPiece.type === type;
            return (
              <button
                key={`${value}${type}`}
                type="button"
                aria-label={`Place ${label.toLowerCase()} ${pieceName(type)}`}
                aria-pressed={selected}
                onClick={() => {
                  setError(null);
                  onSelectPiece(piece);
                }}
                className={`grid aspect-square place-items-center rounded-lg border p-1 text-2xl transition ${
                  selected
                    ? "border-[var(--accent-engine)] bg-[var(--accent-engine-subtle)] shadow-[0_0_8px_var(--accent-engine-glow)]"
                    : "border-white/10 bg-[var(--bg-card-subtle)] hover:border-white/20 hover:bg-white/[0.05]"
                }`}
              >
                <ChessPiece
                  color={value}
                  type={type}
                  pieceSet={pieceSet}
                  spriteSheet={pieceSpriteSheet}
                />
              </button>
            );
          }),
        )}
      </div>

      <button
        type="button"
        aria-pressed={selectedPiece === null}
        onClick={() => {
          setError(null);
          onSelectPiece(null);
        }}
        className={`h-7 w-full rounded-md border text-[9px] font-medium transition ${
          selectedPiece === null
            ? "border-[var(--accent-engine)] bg-[var(--accent-engine-subtle)] text-[var(--accent-engine)]"
            : "border-white/10 bg-[var(--bg-card-subtle)] text-[var(--text-secondary)] hover:bg-white/[0.05]"
        }`}
      >
        Remove piece
      </button>

      <label className="block text-[9px] font-medium text-[var(--text-muted)]">
        Side to move
        <select
          value={draft.turn}
          onChange={(event) => {
            setError(null);
            onTurnChange(event.target.value as "w" | "b");
          }}
          className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
        >
          <option value="w">White</option>
          <option value="b">Black</option>
        </select>
      </label>

      <fieldset className="space-y-1">
        <legend className="mb-1 text-[9px] font-medium text-[var(--text-muted)]">
          Castling rights
        </legend>
        <div className="grid grid-cols-2 gap-1">
          {CASTLING_RIGHTS.map(({ value, label }) => (
            <label
              key={value}
              className="flex items-center gap-1.5 rounded px-1 py-1 text-[9px] text-[var(--text-secondary)] hover:bg-white/[0.04]"
            >
              <input
                type="checkbox"
                checked={draft.castlingRights.includes(value)}
                onChange={(event) => {
                  setError(null);
                  onCastlingChange(value, event.target.checked);
                }}
                className="accent-[var(--accent-engine)]"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-[10px] leading-relaxed text-[var(--accent-danger)]">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-white/[0.08] pt-2">
        <button
          type="button"
          onClick={() => {
            setError(null);
            onCancel();
          }}
          className="flex h-8 items-center gap-1 rounded-md px-2 text-[10px] text-[var(--text-muted)] hover:bg-white/[0.05] hover:text-[var(--text-main)]"
        >
          <X size={12} />
          Cancel
        </button>
        <button
          type="button"
          onClick={applySetup}
          className="flex h-8 items-center gap-1 rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-3 text-[10px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20"
        >
          <Check size={12} />
          Apply position
        </button>
      </div>
    </div>
  );
}

function pieceName(type: SetupPiece["type"]) {
  return {
    k: "king",
    q: "queen",
    r: "rook",
    b: "bishop",
    n: "knight",
    p: "pawn",
  }[type];
}
