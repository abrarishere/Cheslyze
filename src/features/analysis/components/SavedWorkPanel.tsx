import { isTauri } from "@tauri-apps/api/core";
import type { PgnGameLocation } from "../logic/pgnLibrary";
import CollectionBrowser from "../collections/CollectionBrowser";
import type { SelectedCollection } from "../collections/types";
import PanelCard from "../../../shared/ui/PanelCard";

export type LoadedWork = PgnGameLocation;

type Props = {
  currentFen: string;
  refreshToken: number;
  isDirty: boolean;
  autoSave: boolean;
  savedWork: LoadedWork | null;
  libraryRefreshToken: number;
  onDeleteSavedGame: (gameId: number) => void;
  onMoveSavedGame: (location: PgnGameLocation) => void;
  saveStatus: string | null;
  onCollectionSelectionChange: (collection: SelectedCollection) => void;
  onIndexingChange: (indexing: boolean) => void;
  onLoad: (pgn: string, work: LoadedWork) => string | null;
};

export default function SavedWorkPanel({
  currentFen,
  refreshToken,
  isDirty,
  autoSave,
  savedWork,
  libraryRefreshToken,
  onDeleteSavedGame,
  onMoveSavedGame,
  saveStatus,
  onCollectionSelectionChange,
  onIndexingChange,
  onLoad,
}: Props) {
  if (!isTauri()) {
    return (
      <p className="text-xs text-[var(--text-muted)]">
        Desktop app only.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <PanelCard as="section" className="space-y-1.5">
        <p aria-live="polite" className="min-h-4 text-[11px] text-[var(--text-muted)]">
          {(saveStatus?.startsWith("Save failed:") ? saveStatus : null) ??
            (isDirty
              ? autoSave
                ? "Unsaved changes — autosave is on."
                : "Unsaved changes. Use Save in the top bar."
              : saveStatus ??
                (savedWork
                  ? `Saved in ${savedWork.collectionName}.`
                  : "New games are saved to My PGNs."))}
        </p>
      </PanelCard>

      <CollectionBrowser
        refreshToken={refreshToken}
        preferredCollectionId={savedWork?.collectionId ?? null}
        libraryRefreshToken={libraryRefreshToken}
        currentFen={currentFen}
        onCollectionSelectionChange={onCollectionSelectionChange}
        onIndexingChange={onIndexingChange}
        onDeleteSavedGame={onDeleteSavedGame}
        onMoveSavedGame={onMoveSavedGame}
        onLoad={(loadedPgn, work) => {
          return onLoad(loadedPgn, work);
        }}
      />
    </div>
  );
}
