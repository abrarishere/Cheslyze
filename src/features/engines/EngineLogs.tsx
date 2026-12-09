import { useEffect, useRef, useState } from "react";
import type { EngineLogEntry } from "./types";
import ScrollArea from "../../shared/ui/ScrollArea";

const LOG_ROW_HEIGHT = 18;
const LOG_VIEWPORT_HEIGHT = 160;
const LOG_OVERSCAN = 8;

export default function EngineLogs({
  logs,
  error,
  onClear,
}: {
  logs: EngineLogEntry[];
  error: string | null;
  onClear: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <details
      className="border-t border-[var(--border-subtle)] pt-2"
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-[10px] font-medium text-[var(--text-secondary)]">
        Engine logs ({logs.length})
      </summary>
      {isOpen && (
        <>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[9px] text-[var(--text-muted)]">
              Engine and review UCI messages
            </span>
            <button
              type="button"
              disabled={logs.length === 0}
              onClick={onClear}
              className="rounded px-1.5 py-0.5 text-[9px] text-[var(--text-muted)] hover:bg-white/[0.05] hover:text-[var(--text-main)] disabled:opacity-40"
            >
              Clear
            </button>
          </div>
          {error && (
            <p role="status" className="mt-1 text-[9px] text-[var(--accent-danger)]">
              Could not capture engine logs: {error}
            </p>
          )}
          {logs.length > 0 ? (
            <VirtualLogList logs={logs} />
          ) : (
            <p className="mt-2 rounded-md bg-[var(--bg-input)] p-2 text-[9px] text-[var(--text-muted)]">
              {error ? "Engine logs are unavailable." : "No engine messages yet."}
            </p>
          )}
        </>
      )}
    </details>
  );
}

function VirtualLogList({ logs }: { logs: EngineLogEntry[] }) {
  const [scrollTop, setScrollTop] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const followsTail = useRef(true);
  const firstVisible = Math.max(
    0,
    Math.floor(scrollTop / LOG_ROW_HEIGHT) - LOG_OVERSCAN,
  );
  const lastVisible = Math.min(
    logs.length,
    Math.ceil((scrollTop + LOG_VIEWPORT_HEIGHT) / LOG_ROW_HEIGHT) +
      LOG_OVERSCAN,
  );
  const visibleLogs = logs.slice(firstVisible, lastVisible);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !followsTail.current) return;
    viewport.scrollTop = viewport.scrollHeight;
    setScrollTop(viewport.scrollTop);
  }, [logs.length]);

  return (
    <ScrollArea
      ref={viewportRef}
      className="mt-2 overflow-auto rounded-md bg-[var(--bg-input)] font-mono text-[9px] text-[var(--text-muted)]"
      style={{ height: LOG_VIEWPORT_HEIGHT }}
      onScroll={(event) => {
        const viewport = event.currentTarget;
        followsTail.current =
          viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 24;
        setScrollTop(viewport.scrollTop);
      }}
    >
      <div
        className="relative"
        style={{ height: logs.length * LOG_ROW_HEIGHT }}
      >
        {visibleLogs.map((entry, index) => {
          const row = firstVisible + index;
          return (
            <div
              key={`${entry.receivedAt}-${row}`}
              className="absolute inset-x-0 truncate px-2 leading-[18px]"
              style={{
                height: LOG_ROW_HEIGHT,
                transform: `translateY(${row * LOG_ROW_HEIGHT}px)`,
              }}
              title={entry.line}
            >
              {new Date(entry.receivedAt).toLocaleTimeString()} [{entry.operation}]{" "}
              {entry.direction === "out" ? ">" : "<"} {entry.line}
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
}
