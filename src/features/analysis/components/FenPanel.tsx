import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy } from "lucide-react";
import { DisclosurePanel } from "../../../shared/ui";

type Props = {
  fen: string;
  onImport: (fen: string) => string | null;
};

export default function FenPanel({ fen, onImport }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(fen);
  const [error, setError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const currentFenRef = useRef(fen);
  currentFenRef.current = fen;

  useEffect(() => {
    setDraft(fen);
    setError(null);
    setCopyError(null);
    setCopied(false);
  }, [fen]);

  async function copyFen() {
    const fenToCopy = fen;
    setCopyError(null);
    setCopied(false);

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this window.");
      }

      await navigator.clipboard.writeText(fenToCopy);
      if (currentFenRef.current !== fenToCopy) return;
      setCopied(true);
    } catch (reason) {
      if (currentFenRef.current !== fenToCopy) return;
      setCopyError(
        reason instanceof Error
          ? `Could not copy FEN: ${reason.message}`
          : "Could not copy FEN.",
      );
      setExpanded(true);
    }
  }

  function loadFen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCopyError(null);
    setCopied(false);

    const message = onImport(draft);
    if (message) {
      setError(message);
      return;
    }

    setDraft(draft.trim());
    setExpanded(false);
  }

  return (
    <DisclosurePanel
      title="FEN"
      description="Import / export"
      expanded={expanded}
      contentId="fen-editor"
      onToggle={() => setExpanded((open) => !open)}
      action={
        <button
          type="button"
          onClick={copyFen}
          aria-label={copied ? "FEN copied" : "Copy current FEN"}
          className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-white/[0.08] hover:text-[var(--accent-engine)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
        >
          {copied ? <Check size={13} className="text-[var(--accent-green)]" /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      }
    >
      {copyError && (
        <p role="alert" className="border-t border-white/[0.08] px-3 py-2 text-[10px] leading-relaxed text-[var(--accent-danger)]">
          {copyError}{" "}
          {expanded ? "Select the FEN text below to copy it manually." : "Open FEN to copy it manually."}
        </p>
      )}

      {error && !expanded && (
        <p role="alert" className="border-t border-white/[0.08] px-3 py-2 text-[10px] text-[var(--accent-danger)]">
          {error}
        </p>
      )}

      {expanded && (
        <form id="fen-editor" onSubmit={loadFen} className="border-t border-white/[0.08] p-3">
          <label htmlFor="fen-input" className="mb-1.5 block text-[10px] font-medium text-[var(--text-secondary)]">
            Position FEN
          </label>
          <textarea
            id="fen-input"
            aria-describedby={error ? "fen-help fen-error" : "fen-help"}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
            rows={3}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            className="w-full resize-y rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 py-2 font-mono text-[10px] leading-relaxed text-[var(--text-main)] outline-none transition placeholder:text-[var(--text-faint)] focus:border-[var(--accent-engine)]"
          />
          <p id="fen-help" className="mt-1.5 text-[9px] leading-relaxed text-[var(--text-muted)]">
            Replaces this line and its variations.
          </p>
          {error && (
            <p id="fen-error" role="alert" className="mt-2 text-[10px] leading-relaxed text-[var(--accent-danger)]">
              {error}
            </p>
          )}
          <div className="mt-2.5 flex justify-end">
            <button
              type="submit"
              className="h-8 rounded-lg border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-3 text-[10px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
            >
              Load as new analysis
            </button>
          </div>
        </form>
      )}
      <span className="sr-only" aria-live="polite">
        {copied ? "Current FEN copied to clipboard." : ""}
      </span>
    </DisclosurePanel>
  );
}
