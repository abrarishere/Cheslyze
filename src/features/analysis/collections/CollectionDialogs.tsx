import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { PgnHeaders } from "../logic/pgn";
import type {
  CollectionGame,
  CollectionSummary,
  EditingGame,
} from "./types";

const EDITABLE_HEADERS = [
  ["White", "White player"],
  ["Black", "Black player"],
  ["Event", "Event"],
  ["Site", "Site"],
  ["Date", "Date"],
  ["Round", "Round"],
  ["Result", "Result"],
  ["WhiteElo", "White rating"],
  ["BlackElo", "Black rating"],
  ["TimeControl", "Time control"],
  ["ECO", "ECO"],
  ["Opening", "Opening"],
  ["Player", "Play as"],
] as const;

type GameMetadataDialogProps = {
  game: EditingGame;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onHeadersChange: (headers: PgnHeaders) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export function GameMetadataDialog({
  game,
  saving,
  error,
  onClose,
  onHeadersChange,
  onSubmit,
}: GameMetadataDialogProps) {
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-game-title"
        onSubmit={onSubmit}
        className="w-full max-w-lg rounded-xl border border-[var(--border-medium)] bg-[var(--bg-panel)] p-3 shadow-2xl"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="edit-game-title"
              className="text-sm font-semibold text-[var(--text-main)]"
            >
              Edit game metadata
            </h2>
            <p className="mt-1 truncate text-[10px] text-[var(--text-muted)]">
              {game.headers.White || "White"} vs {game.headers.Black || "Black"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close metadata editor"
            disabled={saving}
            onClick={onClose}
            className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
          >
            <X size={15} />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EDITABLE_HEADERS.map(([key, label]) => (
            <label
              key={key}
              className="block min-w-0 text-[10px] text-[var(--text-secondary)]"
            >
              {label}
              {key === "Result" || key === "Player" ? (
                <select
                  aria-label={label}
                  value={
                    key === "Result"
                      ? game.headers[key] ?? "*"
                      : game.headers[key] === "Black"
                        ? "Black"
                        : "White"
                  }
                  onChange={(event) =>
                    onHeadersChange({
                      ...game.headers,
                      [key]: event.target.value,
                    })
                  }
                  className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
                >
                  {key === "Result" ? (
                    <>
                      <option value="1-0">1-0</option>
                      <option value="0-1">0-1</option>
                      <option value="1/2-1/2">1/2-1/2</option>
                      <option value="*">*</option>
                    </>
                  ) : (
                    <>
                      <option value="White">White</option>
                      <option value="Black">Black</option>
                    </>
                  )}
                </select>
              ) : (
                <input
                  aria-label={label}
                  value={game.headers[key] ?? ""}
                  onChange={(event) =>
                    onHeadersChange({
                      ...game.headers,
                      [key]: event.target.value,
                    })
                  }
                  className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
                />
              )}
            </label>
          ))}
        </div>
        {error && (
          <p
            role="alert"
            className="mt-3 text-[10px] leading-relaxed text-[var(--accent-danger)]"
          >
            {error}
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-8 rounded-md px-3 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-8 rounded-md border border-[var(--accent-primary)] bg-[var(--accent-primary)] px-3 text-[10px] font-medium text-[var(--accent-primary-foreground)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-wait disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save metadata"}
          </button>
        </div>
      </form>
    </div>
  );
}

type MoveGameDialogProps = {
  game: CollectionGame;
  collections: CollectionSummary[];
  selectedCollectionId: number | null;
  targetCollectionId: number | null;
  moving: boolean;
  error: string | null;
  onTargetChange: (collectionId: number) => void;
  onClose: () => void;
  onMove: () => void;
};

export function MoveGameDialog({
  game,
  collections,
  selectedCollectionId,
  targetCollectionId,
  moving,
  error,
  onTargetChange,
  onClose,
  onMove,
}: MoveGameDialogProps) {
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-game-title"
        className="w-full max-w-sm rounded-xl border border-[var(--border-medium)] bg-[var(--bg-panel)] p-3 shadow-2xl"
      >
        <h2
          id="move-game-title"
          className="text-sm font-semibold text-[var(--text-main)]"
        >
          Move game to another PGN file
        </h2>
        <p className="mt-1 truncate text-[10px] text-[var(--text-muted)]">
          {game.white || "White"} vs {game.black || "Black"}
        </p>
        <label className="mt-3 block text-[10px] text-[var(--text-secondary)]">
          Destination
          <select
            aria-label="Destination PGN file"
            value={targetCollectionId ?? ""}
            onChange={(event) => onTargetChange(Number(event.target.value))}
            disabled={moving}
            className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          >
            {collections
              .filter((collection) => collection.id !== selectedCollectionId)
              .map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
          </select>
        </label>
        {error && (
          <p
            role="alert"
            className="mt-2 text-[10px] leading-relaxed text-[var(--accent-danger)]"
          >
            {error}
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            disabled={moving}
            onClick={onClose}
            className="h-8 rounded-md px-3 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={moving || targetCollectionId === null}
            onClick={onMove}
            className="h-8 rounded-md border border-[var(--accent-primary)] bg-[var(--accent-primary)] px-3 text-[10px] font-medium text-[var(--accent-primary-foreground)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-wait disabled:opacity-50"
          >
            {moving ? "Moving…" : "Move game"}
          </button>
        </div>
      </section>
    </div>
  );
}
