type Props = {
  wins: number;
  draws: number;
  losses: number;
  total?: number;
  height?: "thin" | "compact" | "regular";
  className?: string;
  ariaLabel?: string;
};

const HEIGHT_CLASSES = {
  thin: "h-1.5",
  compact: "h-2",
  regular: "h-3",
} as const;

export default function ResultBar({
  wins,
  draws,
  losses,
  total = wins + draws + losses,
  height = "compact",
  className = "",
  ariaLabel = `Results: ${wins} wins, ${draws} draws, ${losses} losses`,
}: Props) {
  const width = (count: number) => `${total > 0 ? (count / total) * 100 : 0}%`;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={`result-bar flex ${HEIGHT_CLASSES[height]} overflow-hidden rounded-full bg-[var(--bg-input)] ${className}`}
    >
      <span className="bg-[var(--accent-engine)]" style={{ width: width(wins) }} />
      <span className="bg-[var(--accent-engine)] opacity-60" style={{ width: width(draws) }} />
      <span className="bg-[var(--accent-engine)] opacity-30" style={{ width: width(losses) }} />
    </div>
  );
}
