import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Chess } from "chess.js";
import { BookOpen, RotateCw } from "lucide-react";
import SegmentedControl from "../../../shared/ui/SegmentedControl";
import ScrollArea from "../../../shared/ui/ScrollArea";
import type { MoveSequencePreview } from "../logic/movePreview";
import type {
  OpeningContinuation,
  OpeningReference,
} from "../../openings/openingCatalog";
import {
  fetchMastersExplorer,
  type MastersExplorerResult,
} from "../logic/mastersExplorer";

type BookMove = {
  san: string;
  gameCount: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
};

type ExplorerStats = {
  openingName: string | null;
  eco: string | null;
  gameCount: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  bookMoves: BookMove[];
};

type ExplorerTab = "masters" | "collection" | "book";

type Props = {
  collectionId: number | null;
  currentFen: string;
  indexing: boolean;
  onPlayMove: (san: string) => string | null;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
};

const EXPLORER_TABS = [
  { value: "masters", label: "Masters" },
  { value: "collection", label: "My games" },
  { value: "book", label: "Book lines" },
] as const;

export default function PositionExplorer({
  collectionId,
  currentFen,
  indexing,
  onPlayMove,
  onPreviewMoves,
}: Props) {
  const [stats, setStats] = useState<ExplorerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catalogMatches, setCatalogMatches] = useState<OpeningReference[]>([]);
  const [catalogContinuations, setCatalogContinuations] = useState<
    OpeningContinuation[]
  >([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);
  const [masters, setMasters] = useState<MastersExplorerResult | null>(null);
  const [mastersLoading, setMastersLoading] = useState(true);
  const [mastersError, setMastersError] = useState<string | null>(null);
  const [mastersRetry, setMastersRetry] = useState(0);
  const [activeTab, setActiveTab] = useState<ExplorerTab>("masters");

  useEffect(() => {
    let cancelled = false;
    setCatalogMatches([]);
    setCatalogContinuations([]);
    setCatalogLoading(true);
    setCatalogError(null);
    setPlayError(null);
    import("../../openings/openingCatalog")
      .then(({ findOpeningReferences, findOpeningContinuations }) =>
        Promise.all([
          findOpeningReferences(currentFen),
          findOpeningContinuations(currentFen),
        ]),
      )
      .then(([matches, continuations]) => {
        if (!cancelled) {
          setCatalogMatches(matches);
          setCatalogContinuations(continuations);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setCatalogError(errorMessage(reason));
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentFen]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setMasters(null);
    setMastersLoading(true);
    setMastersError(null);

    const timer = setTimeout(() => {
      fetchMastersExplorer(currentFen, controller.signal)
        .then((result) => {
          if (!cancelled) setMasters(result);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setMastersError(errorMessage(reason));
        })
        .finally(() => {
          if (!cancelled) setMastersLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [currentFen, mastersRetry]);

  useEffect(() => {
    let cancelled = false;
    setStats(null);
    setError(null);
    setLoading(true);
    if (collectionId === null) {
      setLoading(false);
      return;
    }

    const timer = setTimeout(() => {
      invoke<ExplorerStats>("get_position_explorer", {
        collectionId,
        positionFen: currentFen,
      })
        .then((result) => {
          if (!cancelled) setStats(result);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(errorMessage(reason));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [collectionId, currentFen, indexing]);

  const primaryMatch = catalogMatches[0];
  const openingLabel =
    primaryMatch?.name || masters?.opening?.name || stats?.openingName;
  const openingEco = primaryMatch?.eco || masters?.opening?.eco || stats?.eco;
  const openingLoading =
    catalogLoading || mastersLoading || (collectionId !== null && loading);
  const masterSummary = mastersError
    ? "Master data unavailable"
    : mastersLoading
      ? "Checking master games"
      : `${masters?.gameCount.toLocaleString() ?? 0} master games`;
  const openingSummary =
    collectionId === null
      ? masterSummary
      : loading
        ? "Checking your games"
        : `${stats?.gameCount.toLocaleString() ?? 0} in your games · ${masterSummary}`;
  const continuationGroups = groupContinuations(catalogContinuations);

  function playMove(san: string) {
    setPlayError(onPlayMove(san));
  }

  function previewMove(san: string | null) {
    if (san === null) {
      onPreviewMoves(null);
      return;
    }
    try {
      const move = new Chess(currentFen).move(san);
      onPreviewMoves({
        fen: currentFen,
        moves: [`${move.from}${move.to}${move.promotion ?? ""}`],
      });
    } catch {
      onPreviewMoves(null);
    }
  }

  return (
    <div className="space-y-3">
      <section className="border-b border-[var(--border-subtle)] pb-2">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 shrink-0 text-[var(--accent-engine)]">
            <BookOpen size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold text-[var(--text-main)]">
              {openingLabel || (openingLoading ? "Identifying opening…" : "Opening not identified")}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {openingEco && (
                <span className="font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                  {openingEco}
                </span>
              )}
              <span className="text-[10px] text-[var(--text-muted)]">
                {openingSummary}
              </span>
            </div>
          </div>
        </div>
        {indexing && (
          <p className="mt-2 text-[10px] text-[var(--accent-engine)]">
            Your collection index is still building.
          </p>
        )}
      </section>

      <SegmentedControl
        label="Opening data source"
        behavior="tabs"
        value={activeTab}
        options={EXPLORER_TABS}
        onChange={setActiveTab}
        className="w-full"
      />

      {activeTab === "masters" && (
        <section className="space-y-2">
          {mastersError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[var(--accent-danger)]/20 bg-[var(--accent-danger)]/5 p-2.5 text-[10px] leading-relaxed text-[var(--accent-danger)]"
            >
              <p className="min-w-0 flex-1">
                Could not load Lichess Masters: {mastersError}
              </p>
              <button
                type="button"
                onClick={() => setMastersRetry((attempt) => attempt + 1)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)]"
              >
                <RotateCw size={11} aria-hidden="true" />
                Retry
              </button>
            </div>
          )}
          {mastersLoading && !masters && (
            <LoadingCard label="Loading master-game data…" />
          )}
          {masters && masters.gameCount > 0 && (
            <>
              <OutcomeDistribution
                total={masters.gameCount}
                whiteWins={masters.whiteWins}
                draws={masters.draws}
                blackWins={masters.blackWins}
              />
              <div className="space-y-0">
                <div className="flex items-center justify-between px-0.5">
                  <h4 className="text-[10px] font-semibold text-[var(--text-secondary)]">
                    Popular next moves
                  </h4>
                </div>
                {masters.moves.slice(0, 6).map((move) => (
                  <MoveStatButton
                    key={move.uci || move.san}
                    san={move.san}
                    gameCount={move.gameCount}
                    whiteWins={move.whiteWins}
                    draws={move.draws}
                    blackWins={move.blackWins}
                    averageRating={move.averageRating}
                    onClick={() => playMove(move.san)}
                    onPreviewMove={previewMove}
                  />
                ))}
                {masters.moves.length === 0 && (
                  <p className="text-[10px] text-[var(--text-muted)]">
                    No next moves found for this position.
                  </p>
                )}
              </div>
            </>
          )}
          {masters && masters.gameCount === 0 && !mastersLoading && (
            <EmptyState
              title="No master games for this position"
              description="Try another move to explore a position with historical games."
            />
          )}
          {!masters && !mastersLoading && !mastersError && (
            <EmptyState
              title="No Masters data available"
              description="The explorer returned no data for this position."
            />
          )}
        </section>
      )}

      {activeTab === "collection" && (
        <section className="space-y-2">
          {collectionId === null && (
            <EmptyState
              title="No collection selected"
              description="Import or select a PGN collection to compare your own games and move choices."
            />
          )}
          {collectionId !== null && loading && (
            <LoadingCard label="Searching your collection…" />
          )}
          {collectionId !== null && error && (
            <p
              role="alert"
              className="rounded-lg border border-[var(--accent-danger)]/20 bg-[var(--accent-danger)]/5 p-2.5 text-[10px] leading-relaxed text-[var(--accent-danger)]"
            >
              Could not load your opening statistics: {error}
            </p>
          )}
          {collectionId !== null && stats && stats.gameCount > 0 && (
            <>
              <OutcomeDistribution
                total={stats.gameCount}
                whiteWins={stats.whiteWins}
                draws={stats.draws}
                blackWins={stats.blackWins}
              />
              <div className="space-y-0">
                <h4 className="px-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                  Most played next moves
                </h4>
                {stats.bookMoves.slice(0, 6).map((move) => (
                  <MoveStatButton
                    key={move.san}
                    san={move.san}
                    gameCount={move.gameCount}
                    whiteWins={move.whiteWins}
                    draws={move.draws}
                    blackWins={move.blackWins}
                    onClick={() => playMove(move.san)}
                    onPreviewMove={previewMove}
                  />
                ))}
                {stats.bookMoves.length === 0 && (
                  <p className="text-[10px] text-[var(--text-muted)]">
                    No next moves from your games are indexed here.
                  </p>
                )}
                <p className="px-0.5 pt-1 text-[10px] text-[var(--text-muted)]">
                  By frequency, not engine ranking.
                </p>
              </div>
            </>
          )}
          {collectionId !== null &&
            !loading &&
            !error &&
            stats?.gameCount === 0 && (
              <EmptyState
                title="No matching games"
                description="Your collection has no games from this position yet."
              />
            )}
        </section>
      )}

      {activeTab === "book" && (
        <section className="space-y-2">
          {catalogError && (
            <p
              role="alert"
              className="rounded-lg border border-[var(--accent-danger)]/20 bg-[var(--accent-danger)]/5 p-2.5 text-[10px] leading-relaxed text-[var(--accent-danger)]"
            >
              Could not load the opening reference: {catalogError}
            </p>
          )}
          {catalogLoading && (
            <LoadingCard label="Searching opening references…" />
          )}
          {!catalogLoading && !catalogError && (
            <>
              {catalogMatches.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="px-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                    Matching lines
                  </h4>
                  {catalogMatches.slice(0, 5).map((match) => (
                    <div
                      key={`${match.eco}-${match.name}-${match.line}`}
                      className="border-b border-[var(--border-subtle)] py-2"
                      title={match.line}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)]">
                          {match.eco}
                        </span>
                        <span className="min-w-0 truncate text-[10px] font-medium text-[var(--text-main)]">
                          {match.name}
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono text-[10px] text-[var(--text-muted)]">
                        {match.line}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {continuationGroups.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="px-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                    Try a book move
                  </h4>
                  <ScrollArea
                    as="ul"
                    className="max-h-72 divide-y divide-[var(--border-subtle)] overflow-y-auto pr-0.5"
                  >
                    {continuationGroups.map(({ san, references }) => {
                      const destinationNames = references
                        .slice(0, 2)
                        .map(({ name }) => name);
                      const titleLines = references
                        .slice(0, 5)
                        .map(({ name }) => name);
                      if (references.length > titleLines.length) {
                        titleLines.push(
                          `+${references.length - titleLines.length} more`,
                        );
                      }
                      return (
                        <li key={san}>
                          <button
                            type="button"
                            onClick={() => playMove(san)}
                            onMouseEnter={() => previewMove(san)}
                            onMouseLeave={() => previewMove(null)}
                            onFocus={() => previewMove(san)}
                            onBlur={() => previewMove(null)}
                            aria-label={`Play ${san}; found in ${references.length} opening classifications`}
                            title={titleLines.join("\n")}
                            className="flex min-h-10 w-full items-center gap-2 px-1.5 py-2 text-left transition hover:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
                          >
                            <span className="w-9 shrink-0 text-center font-mono text-xs font-semibold text-[var(--accent-engine)]">
                              {san}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[10px] text-[var(--text-secondary)]">
                              {destinationNames.join(" · ")}
                            </span>
                            <span className="shrink-0 text-[10px] tabular-nums text-[var(--text-muted)]">
                              {references.length}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ScrollArea>
                  <p className="px-0.5 text-[10px] text-[var(--text-muted)]">
                    Reference catalog, not ranked moves.
                  </p>
                </div>
              )}
              {catalogMatches.length === 0 &&
                continuationGroups.length === 0 && (
                  <EmptyState
                    title="No catalogued opening lines"
                    description="This position is outside the opening reference catalog."
                  />
                )}
            </>
          )}
        </section>
      )}

      {playError && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--accent-danger)]/20 bg-[var(--accent-danger)]/5 p-2.5 text-[10px] text-[var(--accent-danger)]"
        >
          Could not play that move: {playError}
        </p>
      )}
    </div>
  );
}

function OutcomeDistribution({
  total,
  whiteWins,
  draws,
  blackWins,
}: {
  total: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
}) {
  const whitePercent = percent(whiteWins, total);
  const drawPercent = percent(draws, total);
  const blackPercent = percent(blackWins, total);

  return (
    <div className="space-y-1.5 border-b border-[var(--border-subtle)] pb-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-medium text-[var(--text-secondary)]">
          Game results
        </span>
        <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
          {total.toLocaleString()} games
        </span>
      </div>
      <div
        aria-hidden="true"
        className="result-bar flex h-2 overflow-hidden rounded-full bg-[var(--bg-input)]"
      >
        <OutcomeBar
          total={total}
          whiteWins={whiteWins}
          draws={draws}
          blackWins={blackWins}
        />
      </div>
      <div className="grid grid-cols-3 text-[10px] tabular-nums">
        <span className="text-[var(--text-secondary)]">White win {whitePercent}%</span>
        <span className="text-center text-[var(--text-secondary)]">Draw {drawPercent}%</span>
        <span className="text-right text-[var(--text-secondary)]">Black win {blackPercent}%</span>
      </div>
    </div>
  );
}

function MoveStatButton({
  san,
  gameCount,
  whiteWins,
  draws,
  blackWins,
  averageRating,
  onClick,
  onPreviewMove,
}: {
  san: string;
  gameCount: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  averageRating?: number | null;
  onClick: () => void;
  onPreviewMove: (san: string | null) => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => onPreviewMove(san)}
      onMouseLeave={() => onPreviewMove(null)}
      onFocus={() => onPreviewMove(san)}
      onBlur={() => onPreviewMove(null)}
      className="group w-full border-b border-[var(--border-subtle)] px-1.5 py-2 text-left transition hover:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
    >
      <span className="flex items-center gap-2">
        <span className="min-w-10 text-center font-mono text-xs font-semibold text-[var(--accent-engine)]">
          {san}
        </span>
        <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-[var(--text-main)]">
          {gameCount.toLocaleString()} games
        </span>
        {averageRating != null && (
          <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
            avg {averageRating.toLocaleString()} Elo
          </span>
        )}
      </span>
      <div className="mt-1 flex items-center gap-2">
        <OutcomeBar
          total={gameCount}
          whiteWins={whiteWins}
          draws={draws}
          blackWins={blackWins}
        />
        <span className="shrink-0 text-[10px] tabular-nums text-[var(--text-muted)]">
          {percent(whiteWins, gameCount)} / {percent(draws, gameCount)} /{" "}
          {percent(blackWins, gameCount)}
        </span>
      </div>
    </button>
  );
}

function OutcomeBar({
  total,
  whiteWins,
  draws,
  blackWins,
}: {
  total: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
}) {
  return (
    <span className="result-bar flex h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--bg-input)]">
      <span
        style={{ width: `${percent(whiteWins, total)}%` }}
        className="bg-[var(--accent-engine)]"
      />
      <span
        style={{ width: `${percent(draws, total)}%` }}
        className="bg-[var(--accent-engine)] opacity-60"
      />
      <span
        style={{ width: `${percent(blackWins, total)}%` }}
        className="bg-[var(--accent-engine)] opacity-30"
      />
    </span>
  );
}

function LoadingCard({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="py-2 text-[10px] text-[var(--text-muted)]"
    >
      <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-[var(--accent-engine)]" />
      {label}
    </div>
  );
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="px-2 py-4 text-center">
      <p className="text-[10px] font-medium text-[var(--text-secondary)]">
        {title}
      </p>
      <p className="mx-auto mt-1 max-w-56 text-[10px] leading-relaxed text-[var(--text-muted)]">
        {description}
      </p>
    </div>
  );
}

function groupContinuations(continuations: OpeningContinuation[]) {
  const groups = new Map<string, OpeningContinuation[]>();
  for (const continuation of continuations) {
    const matches = groups.get(continuation.san) ?? [];
    matches.push(continuation);
    groups.set(continuation.san, matches);
  }
  return [...groups.entries()].map(([san, references]) => ({
    san,
    references,
  }));
}

function percent(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function errorMessage(reason: unknown) {
  if (typeof reason === "string") return reason;
  if (reason instanceof Error) return reason.message;
  return String(reason);
}
