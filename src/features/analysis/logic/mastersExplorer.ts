export type MastersExplorerMove = {
  san: string;
  uci: string;
  gameCount: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  averageRating: number | null;
};

export type MastersExplorerResult = {
  gameCount: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  opening: { eco: string; name: string } | null;
  moves: MastersExplorerMove[];
};

const ENDPOINT = "https://explorer.lichess.ovh/masters";
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 128;
const cache = new Map<
  string,
  { expiresAt: number; result: MastersExplorerResult }
>();

export async function fetchMastersExplorer(
  fen: string,
  signal?: AbortSignal,
): Promise<MastersExplorerResult> {
  const normalizedFen = normalizeExplorerFen(fen);
  const cached = cache.get(normalizedFen);
  if (cached && cached.expiresAt > Date.now()) {
    cache.delete(normalizedFen);
    cache.set(normalizedFen, cached);
    return cached.result;
  }
  if (cached) cache.delete(normalizedFen);

  const url = new URL(ENDPOINT);
  url.searchParams.set("variant", "standard");
  url.searchParams.set("fen", normalizedFen);
  url.searchParams.set("moves", "8");
  url.searchParams.set("topGames", "0");
  url.searchParams.set("recentGames", "0");

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Lichess Masters returned HTTP ${response.status}`);
  }

  const result = parseMastersExplorerResponse(await response.json());
  cache.set(normalizedFen, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    result,
  });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  return result;
}

export function normalizeExplorerFen(fen: string) {
  const fields = fen.trim().split(/\s+/);
  if (fields.length < 4 || (fields[1] !== "w" && fields[1] !== "b")) {
    throw new Error("The current position has an invalid FEN.");
  }
  return `${fields.slice(0, 4).join(" ")} 0 1`;
}

function parseMastersExplorerResponse(value: unknown): MastersExplorerResult {
  if (!isRecord(value) || !Array.isArray(value.moves)) {
    throw new Error("Lichess Masters returned an invalid response.");
  }

  const whiteWins = readCount(value.white, "white");
  const draws = readCount(value.draws, "draws");
  const blackWins = readCount(value.black, "black");
  const moves = value.moves.map((move, index) => parseMove(move, index));

  return {
    gameCount: whiteWins + draws + blackWins,
    whiteWins,
    draws,
    blackWins,
    opening: parseOpening(value.opening),
    moves,
  };
}

function parseMove(value: unknown, index: number): MastersExplorerMove {
  if (!isRecord(value) || typeof value.san !== "string" || !value.san) {
    throw new Error(`Lichess Masters returned an invalid move at index ${index}.`);
  }

  const whiteWins = readCount(value.white, `moves[${index}].white`);
  const draws = readCount(value.draws, `moves[${index}].draws`);
  const blackWins = readCount(value.black, `moves[${index}].black`);
  const averageRating =
    value.averageRating === null || value.averageRating === undefined
      ? null
      : readCount(value.averageRating, `moves[${index}].averageRating`);

  return {
    san: value.san,
    uci: typeof value.uci === "string" ? value.uci : "",
    gameCount: whiteWins + draws + blackWins,
    whiteWins,
    draws,
    blackWins,
    averageRating,
  };
}

function parseOpening(value: unknown): MastersExplorerResult["opening"] {
  if (value === null || value === undefined) return null;
  if (
    !isRecord(value) ||
    typeof value.eco !== "string" ||
    typeof value.name !== "string"
  ) {
    throw new Error("Lichess Masters returned invalid opening metadata.");
  }
  return { eco: value.eco, name: value.name };
}

function readCount(value: unknown, field: string) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new Error(`Lichess Masters returned an invalid ${field} count.`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
