import { memo, useMemo } from "react";
import type { Chess } from "chess.js";
import {
  getEngineArrows,
  getEngineLineArrows,
  type EngineArrowSquares,
} from "../logic/engineArrow";
import {
  ARROW_SHAFT_WIDTH,
  computeArrowGeometry,
} from "../logic/boardArrows";
import { useLiveEngineSnapshot } from "../../engines/liveEngineStore";

const ENGINE_ARROW_COLORS = [
  "#b3c79a",
  "#c89d50",
  "#9d7bb5",
  "#5a9a7a",
  "#c0727b",
];
const ENGINE_LINE_ARROW_COUNT = 4;

type Props = {
  game: Chess;
  fen: string;
  flipped: boolean;
  enabled: boolean;
  reviewBestMoveArrow: EngineArrowSquares | null;
  engineArrowColors: { primary: string; comparison: string };
  showContinuations: boolean;
};

function EngineBoardOverlay({
  game,
  fen,
  flipped,
  enabled,
  reviewBestMoveArrow,
  engineArrowColors,
  showContinuations,
}: Props) {
  const primary = useLiveEngineSnapshot("primary");
  const comparison = useLiveEngineSnapshot("comparison");

  const arrowGeometry = useMemo(() => {
    if (!enabled) return [];

    const primaryAnalysis =
      primary.fen === fen ? primary.boardAnalysis : null;
    const primaryLines = primary.fen === fen ? primary.analysisLines : [];
    const bestLine = primaryLines.find((line) => line.multiPv === 1);
    const primaryArrows = getEngineArrows(
      game,
      (primaryAnalysis?.principalVariations ?? []).filter(
        (variation) => variation.multiPv !== 1,
      ),
    ).map((arrow) => ({ ...arrow, color: engineArrowColors.primary }));
    const bestLineArrows = getEngineLineArrows(
      game,
      bestLine?.pv ?? [],
      showContinuations ? ENGINE_LINE_ARROW_COUNT : 1,
    ).map((arrow) => ({ ...arrow, color: engineArrowColors.primary }));

    const comparisonLines =
      comparison.fen === fen ? comparison.analysisLines : [];
    const comparisonArrows = getEngineArrows(
      game,
      comparisonLines.flatMap((line) => {
        const firstMove = line.pv[0];
        return firstMove
          ? [{ multiPv: line.multiPv ?? 1, firstMove }]
          : [];
      }),
    ).map((arrow) => ({ ...arrow, color: engineArrowColors.comparison }));

    const arrows = [
      ...bestLineArrows,
      ...primaryArrows,
      ...comparisonArrows,
      ...(reviewBestMoveArrow ? [reviewBestMoveArrow] : []),
    ];
    return [...arrows]
      .sort((left, right) => right.multiPv - left.multiPv)
      .map((arrow) => ({
        ...arrow,
        geometry: computeArrowGeometry(arrow.from, arrow.to, flipped),
      }));
  }, [
    comparison.analysisLines,
    comparison.fen,
    enabled,
    engineArrowColors.comparison,
    engineArrowColors.primary,
    fen,
    flipped,
    game,
    primary.analysisLines,
    primary.fen,
    primary.boardAnalysis,
    reviewBestMoveArrow,
    showContinuations,
  ]);

  return (
    <g>
      {arrowGeometry.map((arrow, index) => {
        const { geometry, multiPv } = arrow;
        if (!geometry.shaftPath) return null;
        const color =
          arrow.color ??
          ENGINE_ARROW_COLORS[multiPv - 1] ??
          ENGINE_ARROW_COLORS[4];
        return (
          <g key={`engine-arrow-${index}`} opacity="0.60">
            <path
              d={geometry.shaftPath}
              fill="none"
              stroke="#171812"
              strokeWidth={ARROW_SHAFT_WIDTH + 4}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.25"
            />
            <path
              d={geometry.shaftPath}
              fill="none"
              stroke={color}
              strokeWidth={ARROW_SHAFT_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={arrow.ply && arrow.ply > 0 ? 0.55 : 1}
            />
            <path
              d={geometry.headPath}
              fill={color}
              opacity={arrow.ply && arrow.ply > 0 ? 0.55 : 1}
            />
          </g>
        );
      })}
    </g>
  );
}

export default memo(EngineBoardOverlay);
