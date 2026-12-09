import type { ReactNode } from "react";
import type { PieceSymbol } from "chess.js";
import { Clock3 } from "lucide-react";
import CapturedPieces from "./CapturedPieces";

type Props = {
  side: "White" | "Black";
  name: string;
  rating: string | null;
  clock: string | null;
  captured: PieceSymbol[];
  materialAdvantage: number | null;
  toMove: boolean;
  children?: ReactNode;
};

export default function PlayerInfoBar({
  side,
  name,
  rating,
  clock,
  captured,
  materialAdvantage,
  toMove,
  children,
}: Props) {
  const clockDescription = clock
    ? `Last recorded ${side.toLowerCase()} clock: ${clock}`
    : `No ${side.toLowerCase()} clock recorded`;

  return (
    <div
      className={[
        "flex h-[26px] w-full min-w-0 shrink-0 items-center justify-between gap-1.5 px-2 transition-colors duration-150",
        toMove
          ? "border-l-2 border-[var(--accent-engine)] bg-[var(--accent-engine-subtle)]"
          : "border-l-2 border-transparent bg-transparent",
      ].join(" ")}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          aria-label={side}
          title={side}
          className={[
            "grid size-4 shrink-0 place-items-center rounded ui-text-micro font-bold shadow-xs",
            side === "White"
              ? "bg-[#f2efe4] text-[#10110f]"
              : "bg-[#292a25] text-[#f4f1e8]",
          ].join(" ")}
        >
          {side[0]}
        </span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[10px] font-semibold text-[var(--text-main)]">
            {name}
          </span>
          {rating && (
            <span className="shrink-0 text-[9px] font-normal text-[var(--text-muted)]">
              ({rating})
            </span>
          )}
          {toMove && (
            <span
              className="size-1.5 shrink-0 rounded-full bg-[var(--accent-engine)] shadow-[0_0_6px_var(--accent-engine)]"
              title={`${side} to move`}
              aria-hidden="true"
            />
          )}
          {(captured.length > 0 || materialAdvantage !== null) && (
            <div className="flex min-w-0 items-center gap-1 pl-1">
              <CapturedPieces by={side} pieces={captured} />
              {materialAdvantage !== null && (
                <span
                  aria-label={`${side} material advantage: ${materialAdvantage} points`}
                  title={`${side} material advantage`}
                  className="font-mono text-[9px] font-bold tabular-nums text-[var(--accent-primary)]"
                >
                  +{materialAdvantage}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {clock && (
          <div
            title={clockDescription}
            className="flex shrink-0 items-center gap-1 rounded border border-white/10 bg-black/40 px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums text-[var(--text-main)] shadow-xs"
          >
            <Clock3 size={10} aria-hidden="true" className="text-[var(--accent-engine)]" />
            <time aria-label={clockDescription}>{clock}</time>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
