import type { EngineBoardAnalysis } from "../../engines/types";

export function cacheCompletedEvaluation(
  cache: Record<string, EngineBoardAnalysis>,
  analysis: EngineBoardAnalysis,
): Record<string, EngineBoardAnalysis> {
  if (analysis.isSearching || analysis.score === null) return cache;
  return { ...cache, [analysis.fen]: analysis };
}
