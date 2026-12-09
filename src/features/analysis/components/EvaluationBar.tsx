
import { useRef } from "react";
import type { EngineScore } from "../../engines/types";
import { formatCompactScore } from "../../engines/score";

type EvaluationSnapshot = {
  score: EngineScore;
  depth: number | null;
};

type Props = {
  score: EngineScore | null;
  flipped: boolean;
  isSearching?: boolean;
  depth?: number | null;
  className?: string;
};

function isValidScore(score: EngineScore | null): score is EngineScore {
  return score !== null && Number.isFinite(score.value);
}

export function getDisplayedEvaluation(
  score: EngineScore | null,
  depth: number | null,
  previous: EvaluationSnapshot | null,
): EvaluationSnapshot | null {
  if (isValidScore(score)) return { score, depth };
  return previous;
}

// Visual estimate of White's winning share.
// This is not a calibrated win-probability model.
export function calculateWhiteShare(score: EngineScore | null): number {
  if (!score) return 0.5;

  if (score.kind === "mate") {
    return score.value > 0 ? 0.96 : score.value < 0 ? 0.04 : 0.5;
  }

  const centipawns = Math.max(-30_000, Math.min(30_000, score.value));
  const probability = 1 / (1 + Math.exp(-0.00368208 * centipawns));

  return Math.max(0.04, Math.min(0.96, probability));
}

function getEvaluationTooltip(
  score: EngineScore | null,
  share: number,
  isSearching: boolean,
  depth: number | null,
  isRetained: boolean,
): string {
  const depthText =
    depth !== null && Number.isFinite(depth) && depth > 0
      ? ` • Depth ${depth}`
      : "";

  if (!score) {
    return isSearching
      ? "Engine calculating position..."
      : "Evaluation: 0.00 (Equal)";
  }

  const retainedText = isRetained
    ? isSearching
      ? "Last completed evaluation; updating… "
      : "Last completed evaluation. "
    : "";

  if (score.kind === "mate") {
    if (score.value === 0) {
      return `${retainedText}Mate score: 0${depthText}`;
    }

    const side = score.value > 0 ? "White" : "Black";
    const moves = Math.abs(score.value);

    return `${retainedText}Mate in ${moves} for ${side}${depthText}`;
  }

  const pawns = (score.value / 100).toFixed(2);
  const sign = score.value > 0 ? "+" : "";
  const winPct = Math.round(share * 100);

  return `${retainedText}Evaluation: ${sign}${pawns} (${winPct}% estimated White winning share)${depthText}`;
}

export default function EvaluationBar({
  score,
  flipped,
  isSearching = false,
  depth = null,
  className = "",
}: Props) {
  const safeScore = isValidScore(score) ? score : null;
  const lastEvaluation = useRef<EvaluationSnapshot | null>(null);
  if (safeScore) lastEvaluation.current = { score: safeScore, depth };
  const displayedEvaluation = getDisplayedEvaluation(
    safeScore,
    depth,
    lastEvaluation.current,
  );
  const displayedScore = displayedEvaluation?.score ?? null;
  const displayedDepth = displayedEvaluation?.depth ?? depth;
  const isRetained = safeScore === null && displayedScore !== null;

  const share = calculateWhiteShare(displayedScore);
  const compactLabel = !displayedScore && isSearching
    ? "···"
    : formatCompactScore(displayedScore);

  const tooltip = getEvaluationTooltip(
    displayedScore,
    share,
    isSearching,
    displayedDepth,
    isRetained,
  );

  const isWhiteDominant = share >= 0.5;
  const isWhiteAtBottom = !flipped;

  const placeLabelAtBottom =
    (isWhiteDominant && isWhiteAtBottom) ||
    (!isWhiteDominant && !isWhiteAtBottom);

  return (
    <div
      role="meter"
      aria-label="Engine evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      aria-valuetext={tooltip}
      title={tooltip}
      className={[
        "evaluation-bar relative flex h-full w-7 shrink-0 flex-col overflow-hidden rounded-md border border-[#555650] bg-[#232420] shadow-md select-none",
        className,
      ].join(" ")}
    >
      <div className="absolute inset-0 bg-[#232420]" />

      <div
        className="absolute inset-0 bg-[#f2efe4] transition-transform duration-150 ease-out motion-reduce:transition-none"
        style={{
          transform: `scaleY(${share})`,
          transformOrigin: flipped ? "top center" : "bottom center",
        }}
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 items-center justify-between px-0.5"
      >
        <span className="h-1 w-0.5 rounded-full bg-white/40" />
        <span className="h-[1.5px] flex-1 bg-white/30 shadow-[0_0_2px_rgba(0,0,0,0.6)]" />
        <span className="h-1 w-0.5 rounded-full bg-white/40" />
      </div>

      {isSearching && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[15] bg-white/10"
        />
      )}

      <div
        className={[
          "pointer-events-none absolute inset-x-0 z-20 flex justify-center px-0.5 font-mono text-[9.5px] font-bold tracking-tight tabular-nums drop-shadow-sm",
          placeLabelAtBottom ? "bottom-2" : "top-2",
          isWhiteDominant ? "text-neutral-900" : "text-white",
        ].join(" ")}
      >
        {compactLabel}
      </div>
    </div>
  );
}
