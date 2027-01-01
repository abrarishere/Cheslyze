import {
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Trash2,
} from "lucide-react";
import ScrollArea from "../../../shared/ui/ScrollArea";
import type { CollectionGame, EditingGame } from "./types";

export type CollectionGamesPage = {
  games: CollectionGame[];
  firstPosition: number | null;
  nextAfterPosition: number | null;
  hasMore: boolean;
};

type Props = {
  page: CollectionGamesPage | null;
  pageLoading: boolean;
  hasSearchFilters: boolean;
  canGoPrevious: boolean;
  firstDisplayedGame: number;
  lastDisplayedGame: number;
  totalGames: number;
  activeGameId: number | null;
  openingNamesByEco: Record<string, string>;
  collectionsCount: number;
  openingGameId: number | null;
  loadingEditGameId: number | null;
  exporting: "collection" | number | null;
  editingGame: EditingGame | null;
  movingGame: CollectionGame | null;
  collectionActionBusy: boolean;
  onOpenGame: (game: CollectionGame) => void;
  onEditGame: (game: CollectionGame) => void;
  onMoveGame: (game: CollectionGame) => void;
  onExportGame: (game: CollectionGame) => void;
  onDeleteGame: (game: CollectionGame) => void;
  onPreviousPage: () => void;
  onNextPage: (afterPosition: number) => void;
};

export default function CollectionGameList({
  page,
  pageLoading,
  hasSearchFilters,
  canGoPrevious,
  firstDisplayedGame,
  lastDisplayedGame,
  totalGames,
  activeGameId,
  openingNamesByEco,
  collectionsCount,
  openingGameId,
  loadingEditGameId,
  exporting,
  editingGame,
  movingGame,
  collectionActionBusy,
  onOpenGame,
  onEditGame,
  onMoveGame,
  onExportGame,
  onDeleteGame,
  onPreviousPage,
  onNextPage,
}: Props) {
  return (
    <>
      {pageLoading ? (
        <p className="py-4 text-center text-[9px] text-[var(--text-muted)]">
          Loading games…
        </p>
      ) : page && page.games.length > 0 ? (
        <ScrollArea className="mt-1 max-h-[60vh] overflow-y-auto overscroll-contain">
          {page.games.map((game) => {
            const openingName =
              game.opening?.trim() ||
              (game.eco ? openingNamesByEco[game.eco.toUpperCase()] : null);
            return (
              <div
                key={game.id}
                aria-current={activeGameId === game.id ? "true" : undefined}
                className={`flex min-w-0 items-center gap-0.5 border-b border-[var(--border-subtle)] pr-1 transition ${
                  activeGameId === game.id
                    ? "bg-[var(--bg-active)]"
                    : "hover:bg-[var(--bg-hover)]"
                }`}
              >
              <button
                type="button"
                disabled={
                  openingGameId !== null ||
                  loadingEditGameId !== null ||
                  exporting !== null ||
                  editingGame !== null
                }
                onClick={() => onOpenGame(game)}
                className="min-w-0 flex-1 px-2 py-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="block truncate text-[11px] font-medium text-[var(--text-main)]">
                  {game.white || "White"}
                  {game.whiteElo !== null ? (
                    <span className="ml-1 text-[9px] font-normal text-[var(--text-muted)]">
                      ({game.whiteElo})
                    </span>
                  ) : null}
                  <span className="mx-1.5 text-[var(--text-muted)]">vs</span>
                  {game.black || "Black"}
                  {game.blackElo !== null ? (
                    <span className="ml-1 text-[9px] font-normal text-[var(--text-muted)]">
                      ({game.blackElo})
                    </span>
                  ) : null}
                </span>
                {(openingName || game.eco) && (
                  <span className="mt-1 block truncate text-[10px] font-medium text-[var(--text-secondary)]">
                    {openingName ?? `ECO ${game.eco}`}
                    {openingName && game.eco ? ` · ${game.eco}` : ""}
                  </span>
                )}
                <span className="mt-0.5 block truncate text-[9px] text-[var(--text-muted)]">
                  {[
                    game.event,
                    game.gameDate,
                    game.result,
                    game.timeControl ? `TC ${game.timeControl}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || `Game ${game.position + 1}`}
                  {openingGameId === game.id ? " · Opening…" : ""}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Edit metadata for ${game.white || "White"} vs ${game.black || "Black"}`}
                title="Edit game metadata"
                disabled={
                  openingGameId !== null ||
                  loadingEditGameId !== null ||
                  exporting !== null ||
                  editingGame !== null
                }
                onClick={() => onEditGame(game)}
                className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                aria-label={`Move ${game.white || "White"} vs ${game.black || "Black"} to another PGN file`}
                title="Move game to another PGN file"
                disabled={
                  collectionsCount < 2 ||
                  collectionActionBusy ||
                  openingGameId !== null ||
                  loadingEditGameId !== null ||
                  exporting !== null ||
                  editingGame !== null ||
                  movingGame !== null
                }
                onClick={() => onMoveGame(game)}
                className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowRightLeft size={12} />
              </button>
              <button
                type="button"
                aria-label={`Export ${game.white || "White"} vs ${game.black || "Black"} as PGN`}
                title="Export game as PGN"
                disabled={
                  openingGameId !== null ||
                  loadingEditGameId !== null ||
                  exporting !== null ||
                  editingGame !== null
                }
                onClick={() => onExportGame(game)}
                className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download size={12} />
              </button>
              <button
                type="button"
                aria-label={`Remove ${game.white || "White"} vs ${game.black || "Black"} from this PGN file`}
                title="Remove game from PGN file"
                disabled={
                  collectionActionBusy ||
                  openingGameId !== null ||
                  loadingEditGameId !== null ||
                  exporting !== null ||
                  editingGame !== null
                }
                onClick={() => onDeleteGame(game)}
                className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-danger)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 size={12} />
              </button>
              </div>
            );
          })}
        </ScrollArea>
      ) : (
        <p className="py-4 text-center text-[10px] text-[var(--text-muted)]">
          {hasSearchFilters ? "No games match these filters." : "This PGN file has no games."}
        </p>
      )}

      {page && (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
          <span className="text-[9px] tabular-nums text-[var(--text-muted)]">
            {hasSearchFilters
              ? `Results ${page.games.length}${page.hasMore ? "+" : ""}`
              : `${firstDisplayedGame}–${lastDisplayedGame} of ${totalGames}`}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous games"
              disabled={
                pageLoading ||
                openingGameId !== null ||
                !canGoPrevious
              }
              onClick={onPreviousPage}
              className="grid size-7 place-items-center rounded text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="Next games"
              disabled={
                pageLoading ||
                openingGameId !== null ||
                !page.hasMore ||
                page.nextAfterPosition === null
              }
              onClick={() => {
                if (page.nextAfterPosition !== null) {
                  onNextPage(page.nextAfterPosition);
                }
              }}
              className="grid size-7 place-items-center rounded text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
