export type SaveCollection = {
  id: number;
  name: string;
  gameCount: number;
};

type Props = {
  isOpen: boolean;
  loading: boolean;
  error: string | null;
  collections: SaveCollection[];
  collectionId: string;
  onCollectionChange: (id: string) => void;
  onClose: () => void;
  onSave: () => void;
};

export default function SaveDestinationDialog({
  isOpen,
  loading,
  error,
  collections,
  collectionId,
  onCollectionChange,
  onClose,
  onSave,
}: Props) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-destination-title"
        className="w-full max-w-sm rounded-xl border border-[var(--border-medium)] bg-[var(--bg-panel)] p-3 shadow-2xl"
      >
        <h2
          id="save-destination-title"
          className="text-sm font-semibold text-[var(--text-main)]"
        >
          Save game to
        </h2>
        {loading ? (
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Loading collections…
          </p>
        ) : (
          <label className="mt-2 block text-[10px] text-[var(--text-secondary)]">
            Collection
            <select
              aria-label="Save game collection"
              value={collectionId}
              onChange={(event) => onCollectionChange(event.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-xs text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            >
              {!collections.some((collection) => collection.name === "My PGNs") && (
                <option value="my-pgns">My PGNs</option>
              )}
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name} ({collection.gameCount})
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p
            role="alert"
            className="mt-3 text-[10px] leading-relaxed text-[var(--accent-danger)]"
          >
            Could not save game: {error}
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="h-8 rounded-md px-3 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={onSave}
            className="h-8 rounded-md border border-[var(--accent-primary)] bg-[var(--accent-primary)] px-3 text-[10px] font-medium text-[var(--accent-primary-foreground)] transition hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save game
          </button>
        </div>
      </section>
    </div>
  );
}
