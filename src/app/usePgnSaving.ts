import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { PgnGameLocation } from "../features/analysis/logic/pgnLibrary";
import type { PgnHeaders } from "../features/analysis/logic/pgn";

type SavedWork = Pick<PgnGameLocation, "collectionId" | "gameId"> | null;
type SavePgnGame = (
  copyToCollectionId?: number,
  automatic?: boolean,
) => Promise<PgnGameLocation>;

type Options = {
  pgn: string;
  getPgnForSave?: () => string;
  headers: PgnHeaders;
  savedWork: SavedWork;
  editRevision: number;
  workGeneration: number;
  isDirty: boolean;
  autoSave: boolean;
  rememberSavedWork: (
    location: PgnGameLocation,
    revision: number,
    generation: number,
  ) => void;
};

export default function usePgnSaving({
  pgn,
  getPgnForSave,
  headers,
  savedWork,
  editRevision,
  workGeneration,
  isDirty,
  autoSave,
  rememberSavedWork,
}: Options) {
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [libraryRefreshToken, setLibraryRefreshToken] = useState(0);
  const saveInProgress = useRef<Promise<PgnGameLocation> | null>(null);
  const pendingAutomaticSave = useRef(false);
  const savePgnGameRef = useRef<SavePgnGame | null>(null);
  const autoSaveState = useRef({ autoSave, isDirty });
  autoSaveState.current = { autoSave, isDirty };
  const refreshLibrary = useCallback(
    () => setLibraryRefreshToken((token) => token + 1),
    [],
  );

  const savePgnGame = useCallback(
    (copyToCollectionId?: number, automatic = false) => {
      if (!isTauri()) {
        return Promise.reject(
          new Error("Saving is available in the desktop app."),
        );
      }
      if (saveInProgress.current) {
        if (automatic) {
          pendingAutomaticSave.current = true;
          return saveInProgress.current;
        }
        return Promise.reject(
          new Error("A save is already in progress. Try again in a moment."),
        );
      }

      const revision = editRevision;
      const generation = workGeneration;
      const creatingGame =
        savedWork === null || copyToCollectionId !== undefined;
      const request = (async () => {
        try {
          const location = await invoke<PgnGameLocation>("save_pgn_game", {
            collectionId:
              copyToCollectionId ?? savedWork?.collectionId ?? null,
            gameId:
              copyToCollectionId === undefined
                ? savedWork?.gameId ?? null
                : null,
            pgn: getPgnForSave?.() ?? pgn,
            headers,
          });
          rememberSavedWork(location, revision, generation);
          if (!automatic || creatingGame) {
            setLibraryRefreshToken((token) => token + 1);
          }
          setSaveStatus(
            location.indexWarning
              ? `Game saved. ${location.indexWarning}`
              : automatic
                ? `Saved automatically to ${location.collectionName}.`
                : `Saved to ${location.collectionName}.`,
          );
          return location;
        } catch (reason) {
          setSaveStatus(
            reason instanceof Error
              ? `Save failed: ${reason.message}`
              : `Save failed: ${String(reason)}`,
          );
          throw reason;
        } finally {
          saveInProgress.current = null;
          if (pendingAutomaticSave.current) {
            pendingAutomaticSave.current = false;
            window.setTimeout(() => {
              if (
                !autoSaveState.current.autoSave ||
                !autoSaveState.current.isDirty
              ) {
                return;
              }
              const saveLatest = savePgnGameRef.current;
              if (saveLatest) {
                void saveLatest(undefined, true).catch(() => undefined);
              }
            }, 0);
          }
        }
      })();
      saveInProgress.current = request;
      return request;
    },
    [
      editRevision,
      workGeneration,
      pgn,
      getPgnForSave,
      headers,
      rememberSavedWork,
      savedWork,
    ],
  );
  savePgnGameRef.current = savePgnGame;

  useEffect(() => {
    if (!autoSave || !isDirty) return;
    const timer = window.setTimeout(() => {
      void savePgnGame(undefined, true).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [autoSave, isDirty, pgn, headers, savePgnGame]);

  return {
    savePgnGame,
    saveStatus,
    setSaveStatus,
    libraryRefreshToken,
    refreshLibrary,
  };
}
