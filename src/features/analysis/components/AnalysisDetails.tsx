import { useEffect, useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import type { PgnHeaders } from "../logic/pgn";
import type { PositionNode } from "../logic/types";

type Props = {
  node: PositionNode;
  headers: PgnHeaders;
  onUpdateNode: (
    nodeId: string,
    updates: Pick<PositionNode, "comment" | "annotations">,
  ) => void;
  onUpdateHeaders: (headers: PgnHeaders) => void;
};

const HEADER_FIELDS = [
  "Event",
  "Site",
  "Date",
  "Time",
  "Round",
  "White",
  "Black",
  "WhiteElo",
  "BlackElo",
  "ECO",
  "TimeControl",
] as const;
const RESULTS = ["*", "1-0", "0-1", "1/2-1/2"] as const;
const SIDES = ["White", "Black"] as const;

const QUICK_NAGS = [
  { symbol: "!", code: "$1", label: "Great" },
  { symbol: "?", code: "$2", label: "Mistake" },
  { symbol: "!!", code: "$3", label: "Brilliant" },
  { symbol: "??", code: "$4", label: "Blunder" },
  { symbol: "!?", code: "$5", label: "Interesting" },
  { symbol: "?!", code: "$6", label: "Dubious" },
] as const;

const SYMBOL_TO_NAG: Record<string, string> = {
  "!": "$1",
  "?": "$2",
  "!!": "$3",
  "??": "$4",
  "!?": "$5",
  "?!": "$6",
};

export default function AnalysisDetails({
  node,
  headers,
  onUpdateNode,
  onUpdateHeaders,
}: Props) {
  const [headerDraft, setHeaderDraft] = useState(headers);
  const [commentDraft, setCommentDraft] = useState(node.comment ?? "");
  const [annotationDraft, setAnnotationDraft] = useState(
    (node.annotations ?? []).join(", "),
  );
  const [annotationError, setAnnotationError] = useState<string | null>(null);

  useEffect(() => {
    setHeaderDraft(headers);
  }, [headers]);

  useEffect(() => {
    setCommentDraft(node.comment ?? "");
    setAnnotationDraft((node.annotations ?? []).join(", "));
    setAnnotationError(null);
  }, [node.id, node.comment, node.annotations]);

  function saveHeaders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onUpdateHeaders(headerDraft);
  }

  function parseAnnotations(raw: string): { valid: string[]; error: string | null } {
    const tokens = raw
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const converted: string[] = [];
    for (const token of tokens) {
      const code = SYMBOL_TO_NAG[token] ?? token;
      if (/^\$\d+$/.test(code)) {
        if (!converted.includes(code)) converted.push(code);
      } else {
        return {
          valid: [],
          error: `Unrecognized annotation "${token}". Use !, ?, !!, ??, !?, ?! or numeric codes like $1, $2.`,
        };
      }
    }
    return { valid: converted, error: null };
  }

  function saveMoveNotes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { valid, error } = parseAnnotations(annotationDraft);
    if (error) {
      setAnnotationError(error);
      return;
    }

    setAnnotationError(null);
    onUpdateNode(node.id, {
      comment: commentDraft.trim() ? commentDraft : undefined,
      annotations: valid.length > 0 ? valid : undefined,
    });
  }

  function toggleQuickNag(code: string) {
    const currentList = (node.annotations ?? []);
    const nextList = currentList.includes(code)
      ? currentList.filter((c) => c !== code)
      : [...currentList, code];

    setAnnotationDraft(nextList.join(", "));
    setAnnotationError(null);
    onUpdateNode(node.id, {
      comment: commentDraft.trim() ? commentDraft : undefined,
      annotations: nextList.length > 0 ? nextList : undefined,
    });
  }

  return (
    <div className="space-y-3 p-3">


      {node.san && (
        <div className="space-y-1.5 rounded-lg border border-white/10 bg-[var(--bg-card-subtle)] p-2">
          <span className="block text-[9px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            Quick annotations
          </span>
          <div className="grid grid-cols-6 gap-1">
            {QUICK_NAGS.map(({ symbol, code, label }) => {
              const active = (node.annotations ?? []).includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  title={`${symbol} (${label})`}
                  aria-pressed={active}
                  onClick={() => toggleQuickNag(code)}
                  className={[
                    "flex h-7 items-center justify-center rounded-md font-mono text-[11px] font-bold transition",
                    active
                      ? "border border-[var(--accent-engine)] bg-[var(--accent-engine-subtle)] text-[var(--accent-engine)] shadow-sm"
                      : "border border-white/10 bg-white/[0.03] text-[var(--text-secondary)] hover:border-white/20 hover:text-[var(--text-main)]",
                  ].join(" ")}
                >
                  {symbol}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <form onSubmit={saveMoveNotes} className="space-y-2.5">
        <label htmlFor="move-comment" className="block text-[10px] font-medium text-[var(--text-secondary)]">
          Comment
          <textarea
            id="move-comment"
            value={commentDraft}
            onChange={(event) => setCommentDraft(event.target.value)}
            rows={3}
            placeholder="Add a note about this position..."
            className="mt-1 w-full resize-y rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--text-main)] outline-none transition placeholder:text-[var(--text-faint)] focus:border-[var(--accent-engine)]"
          />
        </label>
        {node.san && (
          <label htmlFor="move-annotations" className="block text-[10px] font-medium text-[var(--text-secondary)]">
            NAG annotations
            <input
              id="move-annotations"
              value={annotationDraft}
              onChange={(event) => {
                setAnnotationDraft(event.target.value);
                setAnnotationError(null);
              }}
              placeholder="!, ?, !!, $1, $2"
              className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 font-mono text-[10px] text-[var(--text-main)] outline-none transition placeholder:text-[var(--text-faint)] focus:border-[var(--accent-engine)]"
            />
          </label>
        )}
        {annotationError && (
          <p role="alert" className="text-[10px] leading-relaxed text-[var(--accent-danger)]">
            {annotationError}
          </p>
        )}
        <div className="flex justify-end">
          <button
            type="submit"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-3 text-[10px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-engine)]"
          >
            <Save size={13} />
            Save notes
          </button>
        </div>
      </form>

      <details className="border-t border-white/[0.08] pt-2">
        <summary className="cursor-pointer py-2 text-[10px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-main)]">
          Edit game details
        </summary>
        <form onSubmit={saveHeaders} className="space-y-2.5 pb-2">
          <div className="grid grid-cols-2 gap-2">
            {HEADER_FIELDS.map((field) => (
              <label key={field} className="block text-[10px] font-medium text-[var(--text-secondary)]">
                {field}
                <input
                  value={headerDraft[field] ?? ""}
                  onChange={(event) =>
                    setHeaderDraft((current) => ({ ...current, [field]: event.target.value }))
                  }
                  className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none transition focus:border-[var(--accent-engine)]"
                />
              </label>
            ))}
          </div>
          <label className="block text-[10px] font-medium text-[var(--text-secondary)]">
            Play as
            <select
              value={headerDraft.Player === "Black" ? "Black" : "White"}
              onChange={(event) =>
                setHeaderDraft((current) => ({ ...current, Player: event.target.value }))
              }
              className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            >
              {SIDES.map((side) => (
                <option key={side} value={side}>{side}</option>
              ))}
            </select>
          </label>
          <label className="block text-[10px] font-medium text-[var(--text-secondary)]">
            Result
            <select
              value={headerDraft.Result ?? "*"}
              onChange={(event) =>
                setHeaderDraft((current) => ({ ...current, Result: event.target.value }))
              }
              className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
            >
              {RESULTS.map((result) => (
                <option key={result} value={result}>{result}</option>
              ))}
            </select>
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              className="h-8 rounded-lg border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-3 text-[10px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-engine)]"
            >
              Save game details
            </button>
          </div>
        </form>
      </details>
    </div>
  );
}
