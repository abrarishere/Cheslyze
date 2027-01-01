import { memo } from "react";
import type { EngineBoardAnalysis, EngineScore } from "../../engines/types";
import { useLiveEngineSnapshot } from "../../engines/liveEngineStore";
import EvaluationBar from "./EvaluationBar";

type Props = {
  fen: string;
  flipped: boolean;
  cachedAnalysis: EngineBoardAnalysis | null;
  savedEvaluation: EngineScore | null;
  savedEvaluationDepth: number | null;
};

function LiveEvaluationBar({
  fen,
  flipped,
  cachedAnalysis,
  savedEvaluation,
  savedEvaluationDepth,
}: Props) {
  const primarySnapshot = useLiveEngineSnapshot("primary");
  const comparisonSnapshot = useLiveEngineSnapshot("comparison");
  const primaryAnalysis =
    primarySnapshot.fen === fen ? primarySnapshot.boardAnalysis : null;
  const comparisonAnalysis =
    comparisonSnapshot.fen === fen ? comparisonSnapshot.boardAnalysis : null;
  const liveAnalysis = primaryAnalysis ?? comparisonAnalysis;
  const displayedAnalysis =
    liveAnalysis?.score !== null && liveAnalysis?.score !== undefined
      ? liveAnalysis
      : cachedAnalysis?.fen === fen
        ? cachedAnalysis
        : liveAnalysis;

  return (
    <EvaluationBar
      score={displayedAnalysis?.score ?? savedEvaluation}
      flipped={flipped}
      isSearching={liveAnalysis?.isSearching ?? false}
      depth={displayedAnalysis?.depth ?? savedEvaluationDepth}
    />
  );
}

export default memo(LiveEvaluationBar);
