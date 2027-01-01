import { memo, useCallback } from "react";
import type { MoveSequencePreview } from "../analysis/logic/movePreview";
import { getEngineVariationMoves } from "../analysis/logic/variationMoves";
import type { EngineAnalysisEvent } from "./types";
import { formatEngineScore } from "./score";
import VariationLine from "../analysis/components/VariationLine";

export { getEngineVariationMoves };

export default function EngineLines({
  lines,
  fen,
  onAddLine,
  onPreviewMoves,
}: {
  lines: EngineAnalysisEvent[];
  fen: string;
  onAddLine?: (moves: string[]) => string | null;
  onPreviewMoves?: (preview: MoveSequencePreview | null) => void;
}) {
  const handleMoveClick = useCallback(
    (moves: string[]) => onAddLine?.(moves) ?? null,
    [onAddLine],
  );
  const visibleLines = lines.filter((line) => line.pv.length > 0);
  if (visibleLines.length === 0) return null;

  return (
    <section
      aria-label="Engine principal variations"
      className="space-y-px px-1.5 py-0.5"
    >
      {visibleLines.map((line) => (
        <EngineLineRow
          key={`${line.engineId}-${line.multiPv}`}
          line={line}
          fen={fen}
          onPreviewMoves={onPreviewMoves}
          onMoveClick={onAddLine ? handleMoveClick : undefined}
        />
      ))}
    </section>
  );
}

const EngineLineRow = memo(function EngineLineRow({
  line,
  fen,
  onPreviewMoves,
  onMoveClick,
}: {
  line: EngineAnalysisEvent;
  fen: string;
  onPreviewMoves?: (preview: MoveSequencePreview | null) => void;
  onMoveClick?: (moves: string[]) => string | null;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[24px_48px_36px_minmax(0,1fr)] items-start gap-1.5 rounded px-1.5 py-1 hover:bg-[var(--bg-hover)]">
      <span
        aria-label={`Principal variation ${line.multiPv ?? 1}`}
        className="font-mono text-[10px] tabular-nums text-[var(--text-faint)]"
      >
        {String(line.multiPv ?? 1).padStart(2, "0")}
      </span>
      <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--accent-engine)]">
        {formatEngineScore(line.score)}
      </span>
      <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
        {line.depth == null ? "—" : `d${line.depth}`}
      </span>
      <VariationLine
        fen={fen}
        moves={line.pv}
        onPreviewMoves={onPreviewMoves}
        onMoveClick={onMoveClick}
      />
    </div>
  );
});

export function formatEngineVariation(fen: string, moves: string[]) {
  return getEngineVariationMoves(fen, moves)
    .map((move) => move.san)
    .join(" ");
}
