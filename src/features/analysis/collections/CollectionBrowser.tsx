import { useEffect, useMemo, useState, type FormEvent } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import {
  Check,
  Download,
  FolderOpen,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { parsePgn, serializePgn } from "../logic/pgn";
import type { PgnGameLocation } from "../logic/pgnLibrary";
import {
  GameMetadataDialog,
  MoveGameDialog,
} from "./CollectionDialogs";
import CollectionGameList, {
  type CollectionGamesPage,
} from "./CollectionGameList";
import CollectionSearchPanel, {
  EMPTY_FILTERS,
  type SearchFilters,
} from "./CollectionSearchPanel";
import type {
  CollectionGame,
  CollectionSummary,
  EditingGame,
  SelectedCollection,
} from "./types";

export type { SelectedCollection } from "./types";

type PositionIndexStatus = {
  totalGames: number;
  completedGames: number;
  failedGames: number;
  status: "indexing" | "complete";
  message: string | null;
};

type Props = {
  refreshToken: number;
  libraryRefreshToken: number;
  preferredCollectionId: number | null;
  currentFen: string;
  onCollectionSelectionChange: (collection: SelectedCollection) => void;
  onIndexingChange: (indexing: boolean) => void;
  onDeleteSavedGame: (gameId: number) => void;
  onMoveSavedGame: (location: PgnGameLocation) => void;
  onLoad: (pgn: string, work: PgnGameLocation) => string | null;
};

const PAGE_SIZE = 20;
export default function CollectionBrowser({
  refreshToken,
  libraryRefreshToken,
  preferredCollectionId,
  currentFen,
  onCollectionSelectionChange,
  onIndexingChange,
  onDeleteSavedGame,
  onMoveSavedGame,
  onLoad,
}: Props) {
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<number | null>(
    null,
  );
  const [afterPositions, setAfterPositions] = useState<Array<number | null>>([
    null,
  ]);
  const [page, setPage] = useState<CollectionGamesPage | null>(null);
  const [openingNamesByEco, setOpeningNamesByEco] = useState<
    Record<string, string>
  >({});
  const [openingLookupError, setOpeningLookupError] = useState<string | null>(
    null,
  );
  const [collectionsLoading, setCollectionsLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [openingGameId, setOpeningGameId] = useState<number | null>(null);
  const [loadingEditGameId, setLoadingEditGameId] = useState<number | null>(null);
  const [exporting, setExporting] = useState<"collection" | number | null>(null);
  const [editingGame, setEditingGame] = useState<EditingGame | null>(null);
  const [movingGame, setMovingGame] = useState<CollectionGame | null>(null);
  const [moveTargetId, setMoveTargetId] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [gamesRefreshToken, setGamesRefreshToken] = useState(0);
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [collectionNameDraft, setCollectionNameDraft] = useState("");
  const [renamingCollection, setRenamingCollection] = useState(false);
  const [collectionActionBusy, setCollectionActionBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [activeGameId, setActiveGameId] = useState<number | null>(null);
  const [filters, setFilters] = useState<SearchFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<SearchFilters>(EMPTY_FILTERS);
  const [positionIndexStatus, setPositionIndexStatus] =
    useState<PositionIndexStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCollectionsLoading(true);
    setError(null);

    invoke<CollectionSummary[]>("list_collections")
      .then((result) => {
        if (cancelled) return;
        setCollections(result);
        const selectedId =
          result.find((collection) => collection.id === preferredCollectionId)?.id ??
          (selectedCollectionId !== null &&
          result.some((collection) => collection.id === selectedCollectionId)
            ? selectedCollectionId
            : (result[0]?.id ?? null));
        const selectedCollection =
          result.find((collection) => collection.id === selectedId) ?? null;
        setSelectedCollectionId(selectedId);
        setCollectionNameDraft(selectedCollection?.name ?? "");
        setRenamingCollection(false);
        onCollectionSelectionChange(selectedCollection);
        setAfterPositions([null]);
        setActiveGameId(null);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(`Could not load PGN files: ${errorMessage(reason)}`);
        }
      })
      .finally(() => {
        if (!cancelled) setCollectionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshToken, libraryRefreshToken, preferredCollectionId]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refreshStatus = () => {
      invoke<PositionIndexStatus>("get_position_index_status")
        .then((result) => {
          if (cancelled) return;
          setPositionIndexStatus(result);
          onIndexingChange(result.status === "indexing");
          if (result.status === "indexing" && timer === null) {
            timer = setTimeout(() => {
              timer = null;
              refreshStatus();
            }, 1500);
          } else if (result.status === "complete") {
            timer = null;
          }
        })
        .catch((reason: unknown) => {
          if (!cancelled) {
            setError(`Could not check position search status: ${errorMessage(reason)}`);
          }
        });
    };
    refreshStatus();
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [refreshToken]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedFilters(filters);
      setAfterPositions([null]);
    }, 250);
    return () => clearTimeout(timer);
  }, [filters]);

  const hasSearchFilters = useMemo(
    () =>
      Object.entries(appliedFilters).some(([key, value]) => {
        if (key === "sortBy") return value !== "position";
        if (key === "sortOrder") return value !== "asc";
        return value.trim().length > 0;
      }),
    [appliedFilters],
  );
  const searchPayload = useMemo(
    () => ({
      player: appliedFilters.player.trim() || null,
      event: appliedFilters.event.trim() || null,
      date: appliedFilters.date.trim() || null,
      result: appliedFilters.result || null,
      opening: appliedFilters.opening.trim() || null,
      positionFen: appliedFilters.positionFen.trim() || null,
      sortBy: appliedFilters.sortBy,
      sortOrder: appliedFilters.sortOrder,
    }),
    [appliedFilters],
  );

  useEffect(() => {
    if (selectedCollectionId === null) {
      setPage(null);
      setPageLoading(false);
      return;
    }

    let cancelled = false;
    setPage(null);
    setPageLoading(true);
    setError(null);
    const afterPosition = afterPositions[afterPositions.length - 1] ?? null;

    const loadPage = async () => {
      try {
        let openingEcos: string[] = [];
        if (hasSearchFilters && searchPayload.opening) {
          const { findOpeningEcosByName } = await import(
            "../../openings/openingCatalog"
          );
          openingEcos = await findOpeningEcosByName(searchPayload.opening);
        }
        if (cancelled) return;

        const result = await invoke<CollectionGamesPage>(
          hasSearchFilters ? "search_collection_games" : "list_collection_games",
          hasSearchFilters
            ? {
                collectionId: selectedCollectionId,
                filters: { ...searchPayload, openingEcos },
                afterPosition,
                limit: PAGE_SIZE,
              }
            : {
                collectionId: selectedCollectionId,
                afterPosition,
                limit: PAGE_SIZE,
              },
        );
        if (!cancelled) setPage(result);
      } catch (reason: unknown) {
        if (!cancelled) {
          setError(`Could not load games: ${errorMessage(reason)}`);
        }
      } finally {
        if (!cancelled) setPageLoading(false);
      }
    };
    void loadPage();

    return () => {
      cancelled = true;
    };
  }, [selectedCollectionId, afterPositions, hasSearchFilters, searchPayload, gamesRefreshToken]);

  useEffect(() => {
    let cancelled = false;
    const ecos = [
      ...new Set(
        (page?.games ?? [])
          .flatMap((game) =>
            !game.opening?.trim() && game.eco ? [game.eco.toUpperCase()] : [],
          ),
      ),
    ];
    if (ecos.length === 0) {
      setOpeningLookupError(null);
      return () => {
        cancelled = true;
      };
    }

    setOpeningLookupError(null);
    import("../../openings/openingCatalog")
      .then(({ findOpeningNameByEco }) =>
        Promise.all(
          ecos.map(async (eco) => [eco, await findOpeningNameByEco(eco)] as const),
        ),
      )
      .then((entries) => {
        if (cancelled) return;
        const resolved: Record<string, string> = {};
        for (const [eco, name] of entries) {
          if (name) resolved[eco] = name;
        }
        setOpeningNamesByEco((current) => ({ ...current, ...resolved }));
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setOpeningLookupError(errorMessage(reason));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [page]);

  const selectedCollection = collections.find(
    (collection) => collection.id === selectedCollectionId,
  );
  const firstPosition = page?.firstPosition ?? 0;
  const searchInputChanged = useMemo(
    () =>
      Object.entries(filters).some(([key, value]) => {
        if (key === "sortBy") return value !== "position";
        if (key === "sortOrder") return value !== "asc";
        return value.trim().length > 0;
      }),
    [filters],
  );
  const firstDisplayedGame = page?.games.length ? firstPosition + 1 : 0;
  const lastDisplayedGame = page?.games.length
    ? firstPosition + page.games.length
    : 0;

  async function openGame(game: CollectionGame) {
    if (!selectedCollection) return;

    setOpeningGameId(game.id);
    setError(null);
    setNotice(null);
    try {
      const pgn = await invoke<string>("load_collection_game", {
        collectionId: selectedCollection.id,
        gameId: game.id,
      });
      const loadError = onLoad(pgn, {
        gameId: game.id,
        collectionId: selectedCollection.id,
        collectionName: selectedCollection.name,
        position: game.position,
        indexWarning: null,
      });
      if (loadError) {
        setError(`Could not open the game: ${loadError}`);
        return;
      }

      setActiveGameId(game.id);
      setNotice(`Opened game ${game.position + 1}.`);
    } catch (reason) {
      setError(`Could not open the game: ${errorMessage(reason)}`);
    } finally {
      setOpeningGameId(null);
    }
  }

  async function editGame(game: CollectionGame) {
    if (!selectedCollection) return;
    setLoadingEditGameId(game.id);
    setEditError(null);
    setError(null);
    setNotice(null);
    try {
      const pgn = await invoke<string>("load_collection_game", {
        collectionId: selectedCollection.id,
        gameId: game.id,
      });
      const parsed = parsePgn(pgn);
      setEditingGame({
        game,
        collectionId: selectedCollection.id,
        headers: parsed.headers,
        tree: parsed.tree,
      });
    } catch (reason) {
      setError(`Could not edit game metadata: ${errorMessage(reason)}`);
    } finally {
      setLoadingEditGameId(null);
    }
  }

  async function deleteGame(game: CollectionGame) {
    if (!selectedCollection) return;
    if (
      !window.confirm(
        `Remove ${game.white || "White"} vs ${game.black || "Black"} from "${selectedCollection.name}"?`,
      )
    ) {
      return;
    }

    setCollectionActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke("delete_collection_game", {
        collectionId: selectedCollection.id,
        gameId: game.id,
      });
      setCollections((current) =>
        current.map((collection) =>
          collection.id === selectedCollection.id
            ? { ...collection, gameCount: Math.max(0, collection.gameCount - 1) }
            : collection,
        ),
      );
      setAfterPositions([null]);
      setActiveGameId((active) => (active === game.id ? null : active));
      onDeleteSavedGame(game.id);
      setNotice("Game removed from the PGN file.");
    } catch (reason) {
      setError(`Could not remove the game: ${errorMessage(reason)}`);
    } finally {
      setCollectionActionBusy(false);
    }
  }

  async function saveGameMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingGame) return;

    setSavingMetadata(true);
    setEditError(null);
    try {
      const pgn = serializePgn(editingGame.tree, editingGame.headers);
      await invoke("update_collection_game", {
        collectionId: editingGame.collectionId,
        gameId: editingGame.game.id,
        pgn,
        headers: editingGame.headers,
      });
      setEditingGame(null);
      setAfterPositions([null]);
      setNotice("Game metadata updated.");
    } catch (reason) {
      setEditError(`Could not update game metadata: ${errorMessage(reason)}`);
    } finally {
      setSavingMetadata(false);
    }
  }

  async function moveGame() {
    if (!selectedCollection || !movingGame || moveTargetId === null) return;
    setMoving(true);
    setMoveError(null);
    setNotice(null);
    try {
      const location = await invoke<PgnGameLocation>("move_collection_game", {
        sourceCollectionId: selectedCollection.id,
        targetCollectionId: moveTargetId,
        gameId: movingGame.id,
      });
      setCollections((current) =>
        current.map((collection) => {
          if (collection.id === selectedCollection.id) {
            return { ...collection, gameCount: Math.max(0, collection.gameCount - 1) };
          }
          if (collection.id === moveTargetId) {
            return { ...collection, gameCount: collection.gameCount + 1 };
          }
          return collection;
        }),
      );
      setMovingGame(null);
      setMoving(false);
      setGamesRefreshToken((token) => token + 1);
      setActiveGameId((active) => (active === movingGame.id ? null : active));
      onMoveSavedGame(location);
      setNotice(`Game moved to ${location.collectionName}.`);
    } catch (reason) {
      setMoveError(`Could not move the game: ${errorMessage(reason)}`);
      setMoving(false);
    }
  }

  async function renameCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCollection) return;
    const name = collectionNameDraft.trim();
    if (!name || name.length > 120) {
      setError("PGN file names must be between 1 and 120 characters.");
      return;
    }

    setCollectionActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke("rename_collection", {
        collectionId: selectedCollection.id,
        name,
      });
      setCollections((current) =>
        current.map((collection) =>
          collection.id === selectedCollection.id ? { ...collection, name } : collection,
        ),
      );
      onCollectionSelectionChange({ ...selectedCollection, name });
      setCollectionNameDraft(name);
      setRenamingCollection(false);
      setNotice("PGN file renamed.");
    } catch (reason) {
      setError(`Could not rename the PGN file: ${errorMessage(reason)}`);
    } finally {
      setCollectionActionBusy(false);
    }
  }

  async function deleteCollection() {
    if (!selectedCollection) return;
    if (
      !window.confirm(
        `Delete "${selectedCollection.name}" and all games in it? This cannot be undone.`,
      )
    ) {
      return;
    }

    setCollectionActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      await invoke("delete_collection", {
        collectionId: selectedCollection.id,
      });
      const remaining = collections.filter(
        (collection) => collection.id !== selectedCollection.id,
      );
      const nextCollection = remaining[0] ?? null;
      setCollections(remaining);
      setSelectedCollectionId(nextCollection?.id ?? null);
      setCollectionNameDraft(nextCollection?.name ?? "");
      setRenamingCollection(false);
      setAfterPositions([null]);
      setActiveGameId(null);
      onCollectionSelectionChange(nextCollection);
      setNotice(`Deleted PGN file "${selectedCollection.name}".`);
    } catch (reason) {
      setError(`Could not delete the PGN file: ${errorMessage(reason)}`);
    } finally {
      setCollectionActionBusy(false);
    }
  }

  async function exportCollection() {
    if (!selectedCollection || !isTauri()) {
      setError("PGN file export is only available in the desktop app.");
      return;
    }

    setExporting("collection");
    setError(null);
    setNotice(null);
    try {
      const destinationPath = await save({
        defaultPath: `${fileNamePart(selectedCollection.name)}.pgn`,
        filters: [{ name: "PGN files", extensions: ["pgn"] }],
      });
      if (destinationPath === null) return;
      setNotice("Exporting collection…");
      await invoke("export_collection_pgn", {
        collectionId: selectedCollection.id,
        destinationPath,
      });
      setNotice(`Exported ${selectedCollection.gameCount} games.`);
    } catch (reason) {
      setError(`Could not export the PGN file: ${errorMessage(reason)}`);
    } finally {
      setExporting(null);
    }
  }

  async function exportGame(game: CollectionGame) {
    if (!selectedCollection || !isTauri()) {
      setError("PGN file export is only available in the desktop app.");
      return;
    }

    setExporting(game.id);
    setError(null);
    setNotice(null);
    try {
      const destinationPath = await save({
        defaultPath: `${fileNamePart(`${game.white || "White"} - ${game.black || "Black"}`)}.pgn`,
        filters: [{ name: "PGN files", extensions: ["pgn"] }],
      });
      if (destinationPath === null) return;
      setNotice("Exporting game…");
      await invoke("export_collection_game_pgn", {
        collectionId: selectedCollection.id,
        gameId: game.id,
        destinationPath,
      });
      setNotice("Game exported.");
    } catch (reason) {
      setError(`Could not export the game: ${errorMessage(reason)}`);
    } finally {
      setExporting(null);
    }
  }

  return (
    <section className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
      <header className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <FolderOpen size={13} className="shrink-0 text-[var(--accent-engine)]" />
          <h3 className="text-[11px] font-semibold text-[var(--text-main)]">
            PGN files
          </h3>
        </div>
        <span className="text-[9px] text-[var(--text-muted)]">
          {collections.length} {collections.length === 1 ? "file" : "files"}
        </span>
      </header>

      {collectionsLoading && collections.length === 0 ? (
        <p className="py-2 text-[10px] text-[var(--text-muted)]">
          Loading PGN files…
        </p>
      ) : collections.length === 0 ? (
        <div className="flex items-start gap-2 py-2">
          <FolderOpen size={14} className="mt-0.5 shrink-0 text-[var(--text-muted)]" />
          <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">
            No PGN files. Import one or save a game.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(17rem,0.9fr)_minmax(0,2fr)]">
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <select
                  aria-label="PGN file"
                  value={selectedCollectionId ?? ""}
                  disabled={
                    collectionsLoading ||
                    openingGameId !== null ||
                    loadingEditGameId !== null ||
                    exporting !== null ||
                    editingGame !== null ||
                    collectionActionBusy
                  }
                  onChange={(event) => {
                    const nextId = Number(event.target.value);
                    setSelectedCollectionId(Number.isFinite(nextId) ? nextId : null);
                    const nextCollection =
                      collections.find((collection) => collection.id === nextId) ?? null;
                    setCollectionNameDraft(nextCollection?.name ?? "");
                    setRenamingCollection(false);
                    onCollectionSelectionChange(nextCollection);
                    setAfterPositions([null]);
                    setActiveGameId(null);
                    setError(null);
                    setNotice(null);
                  }}
                  className="h-9 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)] outline-none transition focus:border-[var(--accent-engine)] disabled:opacity-50"
                >
                  {collections.map((collection) => (
                    <option key={collection.id} value={collection.id}>
                      {collection.name} ({collection.gameCount})
                    </option>
                  ))}
                </select>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Export ${selectedCollection?.name ?? "PGN file"} as PGN`}
                    title="Export selected PGN file"
                    disabled={
                      !selectedCollection ||
                      selectedCollection.gameCount === 0 ||
                      exporting !== null ||
                      editingGame !== null
                    }
                    onClick={() => void exportCollection()}
                    className="grid size-8 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Rename ${selectedCollection?.name ?? "PGN file"}`}
                    title="Rename PGN file"
                    disabled={
                      !selectedCollection ||
                      collectionActionBusy ||
                      exporting !== null ||
                      editingGame !== null
                    }
                    onClick={() => {
                      if (!selectedCollection) return;
                      setCollectionNameDraft(selectedCollection.name);
                      setRenamingCollection((current) => !current);
                      setError(null);
                      setNotice(null);
                    }}
                    className="grid size-8 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${selectedCollection?.name ?? "PGN file"}`}
                    title="Delete PGN file and its games"
                    disabled={
                      !selectedCollection ||
                      collectionActionBusy ||
                      exporting !== null ||
                      editingGame !== null
                    }
                    onClick={() => void deleteCollection()}
                    className="grid size-8 shrink-0 place-items-center rounded text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent-danger)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {renamingCollection && selectedCollection && (
                <form
                  onSubmit={(event) => void renameCollection(event)}
                  className="mt-2 flex items-center gap-1.5"
                >
                  <input
                    aria-label="PGN file name"
                    autoFocus
                    maxLength={120}
                    value={collectionNameDraft}
                    onChange={(event) => setCollectionNameDraft(event.target.value)}
                    className="h-8 min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
                  />
                  <button
                    type="submit"
                    aria-label="Save PGN file name"
                    title="Save name"
                    disabled={collectionActionBusy || !collectionNameDraft.trim()}
                    className="grid size-8 shrink-0 place-items-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-engine)] disabled:opacity-40"
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label="Cancel collection rename"
                    title="Cancel"
                    disabled={collectionActionBusy}
                    onClick={() => {
                      setRenamingCollection(false);
                      setCollectionNameDraft(selectedCollection.name);
                    }}
                    className="grid size-8 shrink-0 place-items-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
                  >
                    <X size={13} />
                  </button>
                </form>
              )}

              <CollectionSearchPanel
                currentFen={currentFen}
                filters={filters}
                setFilters={setFilters}
              />

              {positionIndexStatus?.status === "indexing" &&
                searchInputChanged &&
                filters.positionFen.trim().length > 0 && (
                  <p
                    className="mt-2 text-[10px] leading-relaxed text-[var(--accent-warning)]"
                    role="status"
                  >
                    Position index building: {positionIndexStatus.completedGames}/
                    {positionIndexStatus.totalGames}. Results may be incomplete.
                  </p>
                )}
              {positionIndexStatus?.message && (
                <p
                  className="mt-2 text-[10px] leading-relaxed text-[var(--accent-warning)]"
                  role="status"
                >
                  {positionIndexStatus.message}
                </p>
              )}
            </div>

            <div className="min-w-0 border-t border-[var(--border-subtle)] pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-[12px] font-semibold text-[var(--text-main)]">
                  Games
                </h4>
                <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                  {hasSearchFilters
                    ? `${page?.games.length ?? 0}${page?.hasMore ? "+" : ""} results`
                    : `${selectedCollection?.gameCount ?? 0} games`}
                </span>
              </div>
              <CollectionGameList
                page={page}
                pageLoading={pageLoading}
                hasSearchFilters={hasSearchFilters}
                canGoPrevious={afterPositions.length > 1}
                firstDisplayedGame={firstDisplayedGame}
                lastDisplayedGame={lastDisplayedGame}
                totalGames={selectedCollection?.gameCount ?? 0}
                activeGameId={activeGameId}
                openingNamesByEco={openingNamesByEco}
                collectionsCount={collections.length}
                openingGameId={openingGameId}
                loadingEditGameId={loadingEditGameId}
                exporting={exporting}
                editingGame={editingGame}
                movingGame={movingGame}
                collectionActionBusy={collectionActionBusy}
                onOpenGame={(game) => void openGame(game)}
                onEditGame={(game) => void editGame(game)}
                onMoveGame={(game) => {
                  setMovingGame(game);
                  setMoveError(null);
                  setMoveTargetId(
                    collections.find((collection) => collection.id !== selectedCollectionId)?.id ?? null,
                  );
                  setError(null);
                  setNotice(null);
                }}
                onExportGame={(game) => void exportGame(game)}
                onDeleteGame={(game) => void deleteGame(game)}
                onPreviousPage={() => {
                  setAfterPositions((positions) =>
                    positions.length > 1 ? positions.slice(0, -1) : positions,
                  );
                }}
                onNextPage={(afterPosition) => {
                  setAfterPositions((positions) => [...positions, afterPosition]);
                }}
              />
            </div>
          </div>
        </>
      )}

      {(error || notice) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-2 text-[10px] leading-relaxed ${
            error
              ? "text-[var(--accent-danger)]"
              : "text-[var(--accent-primary)]"
          }`}
        >
          {error ?? notice}
        </p>
      )}
      {openingLookupError && (
        <p
          role="status"
          className="mt-2 text-[10px] leading-relaxed text-[var(--accent-warning)]"
        >
          Opening labels unavailable: {openingLookupError}
        </p>
      )}

      {editingGame && (
        <GameMetadataDialog
          game={editingGame}
          saving={savingMetadata}
          error={editError}
          onClose={() => {
            setEditingGame(null);
            setEditError(null);
          }}
          onHeadersChange={(headers) =>
            setEditingGame((current) => (current ? { ...current, headers } : current))
          }
          onSubmit={(event) => void saveGameMetadata(event)}
        />
      )}

      {movingGame && (
        <MoveGameDialog
          game={movingGame}
          collections={collections}
          selectedCollectionId={selectedCollectionId}
          targetCollectionId={moveTargetId}
          moving={moving}
          error={moveError}
          onTargetChange={setMoveTargetId}
          onClose={() => setMovingGame(null)}
          onMove={() => void moveGame()}
        />
      )}
    </section>
  );
}

function fileNamePart(value: string) {
  return (
    value
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
      .replace(/[. ]+$/g, "")
      .trim() || "chess-games"
  );
}

function errorMessage(reason: unknown) {
  if (typeof reason === "string") return reason;
  if (reason instanceof Error) return reason.message;
  return String(reason);
}
