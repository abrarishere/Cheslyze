import type { PlayerStats } from "./types";

export type CachedPlayerStats = {
  stats: PlayerStats;
  updatedAt: number;
};

export function parsePlayerStatsCache(source: string | null): Record<string, CachedPlayerStats> {
  if (!source) return {};
  try {
    const parsed: unknown = JSON.parse(source);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, CachedPlayerStats] =>
          isCachedStats(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

function isCachedStats(value: unknown): value is CachedPlayerStats {
  if (!isRecord(value) || !isRecord(value.stats)) return false;
  const stats = value.stats;
  return (
    typeof value.updatedAt === "number" &&
    Number.isFinite(value.updatedAt) &&
    (stats.provider === "chesscom" || stats.provider === "lichess") &&
    typeof stats.username === "string" &&
    typeof stats.totalGames === "number" &&
    typeof stats.wins === "number" &&
    typeof stats.draws === "number" &&
    typeof stats.losses === "number" &&
    isOptionalNumber(stats.rapidRating) &&
    isOptionalNumber(stats.blitzRating) &&
    isOptionalNumber(stats.bulletRating) &&
    isOptionalNumber(stats.puzzleRating) &&
    isOptionalNumber(stats.ratedGames) &&
    isOptionalNumber(stats.accountCreatedAt) &&
    isOptionalNumber(stats.lastOnlineAt) &&
    isOptionalNumber(stats.totalPlayTimeSeconds) &&
    Array.isArray(stats.timeControls) &&
    stats.timeControls.every(isTimeControlStats)
  );
}

function isTimeControlStats(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.timeControl === "string" &&
    isOptionalNumber(value.totalGames) &&
    isOptionalNumber(value.wins) &&
    isOptionalNumber(value.draws) &&
    isOptionalNumber(value.losses) &&
    isOptionalNumber(value.currentRating) &&
    isOptionalNumber(value.peakRating) &&
    isOptionalNumber(value.ratingProgress) &&
    isOptionalNumber(value.currentRatingUpdatedAt) &&
    isOptionalNumber(value.peakRatingAchievedAt)
  );
}

function isOptionalNumber(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
