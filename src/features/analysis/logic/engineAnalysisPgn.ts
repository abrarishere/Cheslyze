import type { EngineAnalysisEvent } from "../../engines/types";
import type { PgnHeaders } from "./pgn";
import { serializePgn } from "./pgn";
import type { PositionTree } from "./types";
import { addEngineVariationToTree } from "./engineVariation";

export type EngineLineCache = Map<
  string,
  Map<string, EngineAnalysisEvent[]>
>;

export function updateEngineLineCache(
  cache: EngineLineCache,
  fen: string,
  engineId: string,
  lines: EngineAnalysisEvent[],
) {
  const cachedLines = cache.get(fen);
  if (lines.length === 0) {
    if (!cachedLines) return;
    cachedLines.delete(engineId);
    if (cachedLines.size === 0) cache.delete(fen);
    return;
  }

  cache.set(fen, new Map(cachedLines).set(engineId, lines));
}

export function removeEngineLineSource(
  cache: EngineLineCache,
  engineId: string,
) {
  for (const [fen, cachedLines] of cache) {
    if (!cachedLines.has(engineId)) continue;
    const remainingLines = new Map(cachedLines);
    remainingLines.delete(engineId);
    if (remainingLines.size === 0) cache.delete(fen);
    else cache.set(fen, remainingLines);
  }
}

export function serializePgnWithEngineLines(
  tree: PositionTree,
  headers: PgnHeaders,
  engineLinesByFen: EngineLineCache,
) {
  let analyzedTree = tree;
  let nextId = Object.keys(tree).reduce((max, id) => {
    const match = /^position-(\d+)$/.exec(id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  for (const node of Object.values(tree)) {
    const cached = engineLinesByFen.get(node.fen);
    if (!cached) continue;

    const engineEntries = [...cached.entries()];
    const lines = engineEntries.flatMap(([, engineLines]) => engineLines)
      .filter((line) => line.pv.length > 0);
    if (lines.length === 0) continue;

    const engineEvaluations = engineEntries.flatMap(([, engineLines], index) => {
      const line =
        engineLines.find((item) => item.multiPv === 1 && item.score) ??
        engineLines.find((item) => item.score);
      if (!line?.score) return [];
      return [
        {
          score: line.score,
          depth: line.depth,
          engine: String(index + 1),
        },
      ];
    });
    if (engineEvaluations.length > 0) {
      const nodeCopy = analyzedTree[node.id];
      if (nodeCopy && !nodeCopy.engineEvaluations?.length) {
        analyzedTree = {
          ...analyzedTree,
          [node.id]: {
            ...nodeCopy,
            engineEvaluations,
          },
        };
      }
    }

    const seenLines = new Set<string>();
    for (const line of lines) {
      const key = line.pv.join(" ");
      if (seenLines.has(key)) continue;
      seenLines.add(key);
      const result = addEngineVariationToTree(
        analyzedTree,
        node.id,
        line.pv,
        nextId,
      );
      if ("error" in result) continue;
      analyzedTree = result.tree;
      nextId = result.nextId;
    }
  }

  return serializePgn(analyzedTree, headers);
}
