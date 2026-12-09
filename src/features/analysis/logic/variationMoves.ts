import { Chess } from "chess.js";

const MAX_CACHED_VARIATIONS = 512;
const variationCache = new Map<string, Array<{ san: string; uci: string }>>();

export function getEngineVariationMoves(fen: string, moves: string[]) {
  const cacheKey = `${fen}\0${moves.join(" ")}`;
  const cached = variationCache.get(cacheKey);
  if (cached) {
    variationCache.delete(cacheKey);
    variationCache.set(cacheKey, cached);
    return cached;
  }

  try {
    const game = new Chess(fen);
    const sanMoves: Array<{ san: string; uci: string }> = [];
    for (const uci of moves) {
      const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(uci);
      if (!match) break;
      const played = game.move({
        from: match[1].toLowerCase(),
        to: match[2].toLowerCase(),
        ...(match[3]
          ? { promotion: match[3].toLowerCase() as "q" | "r" | "b" | "n" }
          : {}),
      });
      sanMoves.push({ san: played.san, uci });
    }

    variationCache.set(cacheKey, sanMoves);
    if (variationCache.size > MAX_CACHED_VARIATIONS) {
      const oldestKey = variationCache.keys().next().value;
      if (oldestKey !== undefined) variationCache.delete(oldestKey);
    }
    return sanMoves;
  } catch {
    variationCache.set(cacheKey, []);
    if (variationCache.size > MAX_CACHED_VARIATIONS) {
      const oldestKey = variationCache.keys().next().value;
      if (oldestKey !== undefined) variationCache.delete(oldestKey);
    }
    return [];
  }
}
