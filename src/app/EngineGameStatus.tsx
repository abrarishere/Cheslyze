import type { GameMode } from "../features/engines/EnginePanel";

type Props = {
  mode: GameMode;
  playerColor: "w" | "b";
  engineDepthLimit: number | null;
  engineNodeLimit: number | null;
  moveCount: number;
  result: string | null;
};

export default function EngineGameStatus({
  mode,
  playerColor,
  engineDepthLimit,
  engineNodeLimit,
  moveCount,
  result,
}: Props) {
  const description =
    mode === "human"
      ? "Local player vs player"
      : mode === "engineEngine"
        ? "Engine vs engine"
        : `Playing as ${playerColor === "w" ? "White" : "Black"}`;
  const strengthDescription =
    mode === "engine"
      ? engineNodeLimit !== null
        ? `Node cap ${engineNodeLimit.toLocaleString()}`
        : engineDepthLimit === null
          ? "Full engine"
          : `Depth cap ${engineDepthLimit}`
      : null;
  const resultDescription = result
    ? ` · ${result === "1-0" ? "White wins" : result === "0-1" ? "Black wins" : "Draw"}`
    : null;

  return (
    <span
      role="status"
      title={[
        description,
        strengthDescription,
        `${moveCount} plies`,
        resultDescription?.replace(/^ · /, ""),
      ].filter(Boolean).join(" · ")}
      className="min-w-0 max-w-[min(42vw,520px)] truncate rounded-md border border-[var(--border-subtle)] bg-white/[0.03] px-2 py-1 text-[10px] text-[var(--text-muted)]"
    >
      {description}
      {strengthDescription ? ` · ${strengthDescription}` : ""}
      {` · ${moveCount} plies`}
      {resultDescription}
    </span>
  );
}
