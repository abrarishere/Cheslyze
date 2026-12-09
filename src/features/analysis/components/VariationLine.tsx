import { memo, useMemo, useState } from "react";
import { getEngineVariationMoves } from "../logic/variationMoves";
import type { MoveSequencePreview } from "../logic/movePreview";

type Props = {
  fen: string;
  moves: string[];
  onPreviewMoves?: (preview: MoveSequencePreview | null) => void;
  previewSourceFen?: string;
  onMoveClick?: (moves: string[]) => string | null | void;
  onAddLine?: (moves: string[]) => string | null | void;
  addLineLabel?: string;
};

function VariationLine({
  fen,
  moves,
  onPreviewMoves,
  previewSourceFen,
  onMoveClick,
  onAddLine,
  addLineLabel = "Add line",
}: Props) {
  const [actionError, setActionError] = useState<string | null>(null);
  const validMoves = useMemo(
    () => getEngineVariationMoves(fen, moves),
    [fen, moves],
  );

  if (validMoves.length === 0) return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <div className="min-w-0 break-words font-mono text-[11px] leading-snug text-[var(--text-secondary)]">
        {validMoves.map((move, index) => {
          const prefix = validMoves
            .slice(0, index + 1)
            .map(({ uci }) => uci);
          const preview = {
            fen,
            moves: prefix,
            ...(previewSourceFen ? { sourceFen: previewSourceFen } : {}),
          };
          const canInteract = onMoveClick !== undefined || onPreviewMoves !== undefined;
          if (!canInteract) {
            return (
              <span key={`${index}-${move.uci}`}>
                {index > 0 ? " " : ""}
                {move.san}
              </span>
            );
          }

          return (
            <span key={`${index}-${move.uci}`}>
              {index > 0 ? " " : ""}
              <button
                type="button"
                aria-label={`${onMoveClick ? "Add through" : "Preview"} ${move.san}, move ${index + 1}`}
                title="Hover to preview this continuation"
                onClick={() => {
                  if (onMoveClick) {
                    setActionError(onMoveClick(prefix) ?? null);
                  } else {
                    onPreviewMoves?.(preview);
                  }
                }}
                onMouseEnter={() => onPreviewMoves?.(preview)}
                onMouseLeave={() => onPreviewMoves?.(null)}
                onFocus={() => onPreviewMoves?.(preview)}
                onBlur={() => onPreviewMoves?.(null)}
                className="rounded-sm px-0.5 py-px transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-engine)]"
              >
                {move.san}
              </button>
            </span>
          );
        })}
      </div>
      {onAddLine && (
        <button
          type="button"
          onClick={() =>
            setActionError(onAddLine(validMoves.map(({ uci }) => uci)) ?? null)
          }
          className="shrink-0 rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-engine)]/50 hover:text-[var(--accent-engine)]"
        >
          {addLineLabel}
        </button>
      )}
      {actionError && (
        <p role="alert" className="basis-full text-[9px] text-[var(--accent-danger)]">
          {actionError}
        </p>
      )}
    </div>
  );
}

export default memo(VariationLine);
