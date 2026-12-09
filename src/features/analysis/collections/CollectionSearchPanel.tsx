import type { Dispatch, SetStateAction } from "react";
import { ChevronDown, RotateCcw, Search } from "lucide-react";

export type SearchFilters = {
  player: string;
  event: string;
  date: string;
  result: string;
  opening: string;
  positionFen: string;
  sortBy: "position" | "date" | "white" | "black" | "event" | "result" | "opening";
  sortOrder: "asc" | "desc";
};

export const EMPTY_FILTERS: SearchFilters = {
  player: "",
  event: "",
  date: "",
  result: "",
  opening: "",
  positionFen: "",
  sortBy: "position",
  sortOrder: "asc",
};

type Props = {
  currentFen: string;
  filters: SearchFilters;
  setFilters: Dispatch<SetStateAction<SearchFilters>>;
};

export default function CollectionSearchPanel({
  currentFen,
  filters,
  setFilters,
}: Props) {
  const activeFilterCount = [
    filters.event,
    filters.date,
    filters.result,
    filters.opening,
    filters.positionFen,
  ].filter((value) => value.trim().length > 0).length;
  const hasActiveFilters =
    filters.player.trim().length > 0 ||
    activeFilterCount > 0 ||
    filters.sortBy !== EMPTY_FILTERS.sortBy ||
    filters.sortOrder !== EMPTY_FILTERS.sortOrder;
  const dateParts = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(filters.date);

  return (
    <section className="mt-2">
      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-[var(--text-secondary)]">
        <Search size={11} className="text-[var(--text-muted)]" />
        <label htmlFor="collection-player-search">Search</label>
        {hasActiveFilters && (
          <button
            type="button"
            aria-label="Clear search and filters"
            title="Clear search and filters"
            onClick={() => setFilters(EMPTY_FILTERS)}
            className="ml-auto inline-flex items-center gap-1 rounded px-1 text-[9px] text-[var(--text-muted)] transition hover:text-[var(--text-main)]"
          >
            <RotateCcw size={10} />
            Clear
          </button>
        )}
      </div>
      <input
        id="collection-player-search"
        aria-label="Search selected PGN by player"
        value={filters.player}
        onChange={(event) =>
          setFilters((current) => ({ ...current, player: event.target.value }))
        }
        placeholder="Player name"
        className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--accent-engine)]"
      />

      <details className="group mt-2 border-t border-[var(--border-subtle)] pt-1.5">
        <summary className="flex min-h-7 cursor-pointer list-none items-center gap-1.5 text-[9px] font-medium text-[var(--text-muted)] transition hover:text-[var(--text-main)]">
          <span>More filters &amp; sorting</span>
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-[var(--bg-active)] px-1.5 py-0.5 text-[9px] tabular-nums text-[var(--text-main)]">
              {activeFilterCount} active
            </span>
          )}
          <ChevronDown
            size={12}
            className="ml-auto text-[var(--text-muted)] transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          <SearchInput
            label="Event"
            value={filters.event}
            onChange={(value) => setFilters((current) => ({ ...current, event: value }))}
          />
          <label className="block min-w-0 text-[9px] text-[var(--text-muted)]">
            Date
            <input
              type="date"
              aria-label="Filter by date"
              value={
                dateParts
                  ? `${dateParts[1]}-${dateParts[2]}-${dateParts[3]}`
                  : ""
              }
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  date: event.target.value.replace(/-/g, "."),
                }))
              }
              className="mt-1 h-7 w-full min-w-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            />
          </label>
          <label className="block min-w-0 text-[10px] text-[var(--text-muted)]">
            Result
            <select
              aria-label="Filter by result"
              value={filters.result}
              onChange={(event) =>
                setFilters((current) => ({ ...current, result: event.target.value }))
              }
              className="mt-1 h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[9px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            >
              <option value="">Any result</option>
              <option value="1-0">White wins</option>
              <option value="0-1">Black wins</option>
              <option value="1/2-1/2">Draw</option>
              <option value="*">Unfinished</option>
            </select>
          </label>
          <SearchInput
            label="Opening / ECO"
            value={filters.opening}
            onChange={(value) =>
              setFilters((current) => ({ ...current, opening: value }))
            }
          />
          <label className="block min-w-0 text-[10px] text-[var(--text-muted)]">
            Sort by
            <select
              aria-label="Sort games by"
              value={filters.sortBy}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  sortBy: event.target.value as SearchFilters["sortBy"],
                }))
              }
              className="mt-1 h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[9px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            >
              <option value="position">Collection order</option>
              <option value="date">Game date</option>
              <option value="white">White player</option>
              <option value="black">Black player</option>
              <option value="event">Event</option>
              <option value="result">Result</option>
              <option value="opening">Opening</option>
            </select>
          </label>
          <label className="block min-w-0 text-[10px] text-[var(--text-muted)]">
            Direction
            <select
              aria-label="Sort direction"
              value={filters.sortOrder}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  sortOrder: event.target.value as SearchFilters["sortOrder"],
                }))
              }
              className="mt-1 h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[9px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </label>
          <div className="col-span-2 flex min-w-0 items-end gap-1.5">
            <label className="block min-w-0 flex-1 text-[9px] text-[var(--text-muted)]">
              Position FEN
              <input
                aria-label="Filter by position FEN"
                value={filters.positionFen}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    positionFen: event.target.value,
                  }))
                }
                placeholder="Paste an exact position"
                className="mt-1 h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[9px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                setFilters((current) => ({ ...current, positionFen: currentFen }))
              }
              className="h-7 shrink-0 rounded border border-[var(--border-subtle)] px-1.5 text-[9px] text-[var(--accent-primary)] transition hover:bg-[var(--bg-hover)]"
            >
              Use current position
            </button>
          </div>
        </div>
      </details>
    </section>
  );
}

function SearchInput({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0 text-[9px] text-[var(--text-muted)]">
      {label}
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 h-7 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 text-[9px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
      />
    </label>
  );
}
