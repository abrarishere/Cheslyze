import { memo, useId, useMemo, useState } from "react";
import type { ReviewClassification } from "../logic/gameReview";

type EvaluationPoint = {
  nodeId: string;
  score: number;
  mate?: number | null;
  label?: string;
  classification?: ReviewClassification;
};

type EvaluationCoordinate = { x: number; y: number };

function smoothPath(coordinates: EvaluationCoordinate[]) {
  if (coordinates.length === 0) return "";
  let path = `M${coordinates[0].x.toFixed(2)} ${coordinates[0].y.toFixed(2)}`;
  for (let index = 0; index < coordinates.length - 1; index += 1) {
    const previous = coordinates[Math.max(0, index - 1)];
    const start = coordinates[index];
    const end = coordinates[index + 1];
    const next = coordinates[Math.min(coordinates.length - 1, index + 2)];
    const control1 = {
      x: start.x + (end.x - previous.x) / 6,
      y: start.y + (end.y - previous.y) / 6,
    };
    const control2 = {
      x: end.x - (next.x - start.x) / 6,
      y: end.y - (next.y - start.y) / 6,
    };
    path += ` C${control1.x.toFixed(2)} ${control1.y.toFixed(2)} ${control2.x.toFixed(2)} ${control2.y.toFixed(2)} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }
  return path;
}

function scoreY(score: number) {
  const clampedScore = Math.max(-3000, Math.min(3000, score));
  const whiteAdvantage = 2 / (1 + Math.exp(-0.004 * clampedScore)) - 1;
  return 50 - whiteAdvantage * 42;
}

function markerColor(classification: ReviewClassification) {
  switch (classification) {
    case "brilliant":
      return "var(--accent-purple)";
    case "great":
    case "best":
    case "excellent":
      return "var(--accent-engine)";
    case "good":
      return "var(--text-muted)";
    case "blunder":
      return "var(--accent-danger)";
    case "mistake":
    case "inaccuracy":
      return "var(--accent-warning)";
    case "miss":
      return "var(--accent-purple)";
    case "book":
      return null;
    default:
      return null;
  }
}

const EvaluationMarkers = memo(function EvaluationMarkers({
  points,
  coordinates,
}: {
  points: EvaluationPoint[];
  coordinates: EvaluationCoordinate[];
}) {
  return (
    <>
      {points.map((point, index) => {
        const color = point.classification
          ? markerColor(point.classification)
          : null;
        const coordinate = coordinates[index];
        if (!color || !coordinate) return null;
        return (
          <circle
            key={point.nodeId}
            cx={coordinate.x}
            cy={coordinate.y}
            r="2.5"
            fill={color}
            stroke="var(--bg-panel)"
            strokeWidth="1"
          />
        );
      })}
    </>
  );
});

export default function ReviewEvaluationGraph({
  points,
  currentNodeId,
  onNavigate,
}: {
  points: EvaluationPoint[];
  currentNodeId: string;
  onNavigate: (nodeId: string) => void;
}) {
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(
    null,
  );
  const clipId = useId().replace(/:/g, "");
  const graph = useMemo(() => {
    if (points.length < 2) {
      return {
        nodeIndexById: new Map<string, number>(),
        coordinates: [],
        path: "",
        areaPath: "",
      };
    }

    const nodeIndexById = new Map<string, number>();
    const coordinates = points.map(({ nodeId, score }, index) => {
      nodeIndexById.set(nodeId, index);
      return {
        x: 10 + (index / (points.length - 1)) * 580,
        y: scoreY(score),
      };
    });

    const path = smoothPath(coordinates);
    const areaPath = `${path} L590 50 L10 50 Z`;
    return {
      nodeIndexById,
      coordinates,
      path,
      areaPath,
    };
  }, [points]);
  if (points.length < 2) return null;

  const activePointIndex = Math.max(
    0,
    graph.nodeIndexById.get(currentNodeId) ?? 0,
  );
  const activePoint = graph.coordinates[activePointIndex];
  const scrubPoint =
    hoveredPointIndex === null
      ? activePoint
      : graph.coordinates[hoveredPointIndex] ?? activePoint;
  const hoveredPoint =
    hoveredPointIndex === null ? null : points[hoveredPointIndex] ?? null;
  const activeEvaluation = hoveredPoint ?? points[activePointIndex];
  const evaluationLabel = activeEvaluation
    ? activeEvaluation.mate != null
      ? `${activeEvaluation.mate > 0 ? "+" : activeEvaluation.mate < 0 ? "-" : ""}M${Math.abs(activeEvaluation.mate)}`
      : `${activeEvaluation.score > 0 ? "+" : ""}${(activeEvaluation.score / 100).toFixed(2)}`
    : "";
  const evaluationNode =
    activeEvaluation?.label ??
    (activeEvaluation?.nodeId === points[0].nodeId
      ? "Start"
      : `Position ${(hoveredPointIndex ?? activePointIndex) + 1}`);
  const evaluationClassification =
    activeEvaluation?.classification &&
    markerColor(activeEvaluation.classification)
      ? activeEvaluation.classification
      : null;

  return (
    <section className="min-w-0 w-full">
      <div
        className="relative h-[58px] w-full focus-within:ring-1 focus-within:ring-[var(--accent-engine)]"
        title={`${evaluationNode}${evaluationLabel ? ` · ${evaluationLabel}` : ""}${evaluationClassification ? ` · ${evaluationClassification}` : ""}`}
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const ratio = Math.max(
            0,
            Math.min(1, (event.clientX - bounds.left) / bounds.width),
          );
          setHoveredPointIndex(
            Math.round(ratio * (points.length - 1)),
          );
        }}
        onPointerLeave={() => setHoveredPointIndex(null)}
      >
        <svg
          viewBox="0 0 600 100"
          role="img"
          aria-label={`Engine evaluation across the game. ${evaluationNode} ${evaluationLabel}${evaluationClassification ? `, ${evaluationClassification}` : ""}. Higher positions favor White.`}
          preserveAspectRatio="none"
          className="pointer-events-none block h-full w-full min-w-0"
        >
          <defs>
            <linearGradient id={`${clipId}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="var(--accent-engine)"
                stopOpacity="0.2"
              />
              <stop
                offset="50%"
                stopColor="var(--accent-engine)"
                stopOpacity="0.025"
              />
              <stop
                offset="50%"
                stopColor="var(--accent-danger)"
                stopOpacity="0.025"
              />
              <stop
                offset="100%"
                stopColor="var(--accent-danger)"
                stopOpacity="0.18"
              />
            </linearGradient>
          </defs>
          <path
            d={graph.areaPath}
            fill={`url(#${clipId}-area)`}
          />
          <path
            d="M10 50 H590"
            stroke="currentColor"
            opacity="0.2"
          />
          <path
            d={graph.path}
            fill="none"
            stroke="var(--text-secondary)"
            strokeWidth="1.25"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <EvaluationMarkers
            points={points}
            coordinates={graph.coordinates}
          />
          {scrubPoint && (
            <path
              d={`M${scrubPoint.x.toFixed(2)} 5 V95`}
              stroke="var(--text-main)"
              opacity={hoveredPointIndex === null ? 0.3 : 0.55}
              strokeDasharray="2 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {activePoint && (
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4"
              fill="var(--accent-engine)"
              stroke="var(--bg-panel)"
              strokeWidth="2"
            />
          )}
          {hoveredPointIndex !== null && scrubPoint && (
            <circle
              cx={scrubPoint.x}
              cy={scrubPoint.y}
              r="4"
              fill="var(--bg-panel)"
              stroke="var(--text-main)"
              strokeWidth="1.5"
            />
          )}
        </svg>
        <input
          type="range"
          min={0}
          max={points.length - 1}
          value={activePointIndex}
          aria-label="Navigate reviewed positions"
          title="Click or drag to navigate the game"
          onChange={(event) => {
            const point = points[Number(event.target.value)];
            if (point) onNavigate(point.nodeId);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setHoveredPointIndex(null);
          }}
          className="absolute inset-0 m-0 h-full w-full cursor-ew-resize appearance-none opacity-0"
        />
      </div>
    </section>
  );
}
