import type { ReviewClassification } from "../logic/gameReview";

const QUALITY: Record<
  ReviewClassification,
  {
    label: string;
    image: string;
  }
> = {
  book: { label: "Book", image: "book" },
  brilliant: { label: "Brilliant", image: "brilliant" },
  great: { label: "Great", image: "great" },
  best: { label: "Best", image: "best" },
  excellent: { label: "Excellent", image: "better" },
  good: { label: "Good", image: "good" },
  inaccuracy: { label: "Inaccuracy", image: "inaccuracy" },
  miss: { label: "Miss", image: "miss" },
  mistake: { label: "Mistake", image: "mistake" },
  blunder: { label: "Blunder", image: "blunder" },
};

export default function MoveQualityBadge({
  classification,
  showLabel = false,
  size = "small",
  className = "",
}: {
  classification: ReviewClassification;
  showLabel?: boolean;
  size?: "small" | "large";
  className?: string;
}) {
  const { label, image } = QUALITY[classification];
  const imageSize = size === "large" ? "size-6" : "size-4";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`quality-badge-enter inline-flex shrink-0 items-center gap-1 ${className}`}
    >
      <img
        src={`/move-quality/${image}.png`}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={`${imageSize} shrink-0 object-contain`}
      />
      {showLabel && <span className="capitalize">{label}</span>}
    </span>
  );
}
