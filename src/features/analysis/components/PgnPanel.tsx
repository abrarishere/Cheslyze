import { useEffect, useRef, useState, type FormEvent } from "react";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Square,
} from "lucide-react";
import { DisclosurePanel } from "../../../shared/ui";

type Props = {
  pgn: string;
  onImport: (pgn: string) => string | null;
  onApplyEdit: (pgn: string) => string | null;
  onImportFinished: () => void;
};

type PanelView = "import" | "export";
type PgnImportStatus = "running" | "complete" | "cancelled" | "failed";

type PgnImportProgress = {
  jobId: number;
  fileName: string;
  collectionName: string;
  status: PgnImportStatus;
  bytesRead: number;
  totalBytes: number;
  gamesImported: number;
  gamesAlreadyPresent: number;
  gamesSkipped: number;
  issues: string[];
  message: string | null;
};

type PgnDownloadProgress = {
  downloadedBytes: number;
  totalBytes: number | null;
};

export default function PgnPanel({
  pgn,
  onImport,
  onApplyEdit,
  onImportFinished,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<PanelView>("import");
  const [draft, setDraft] = useState("");
  const [editDraft, setEditDraft] = useState(pgn);
  const [editError, setEditError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [fileImporting, setFileImporting] = useState(false);
  const [fileImportError, setFileImportError] = useState<string | null>(null);
  const [databaseUrl, setDatabaseUrl] = useState(defaultLichessDatabaseUrl);
  const [databaseDownloading, setDatabaseDownloading] = useState(false);
  const [databaseDownloadError, setDatabaseDownloadError] =
    useState<string | null>(null);
  const [archiveLinkError, setArchiveLinkError] = useState<string | null>(null);
  const [databaseDownloadProgress, setDatabaseDownloadProgress] =
    useState<PgnDownloadProgress | null>(null);
  const [fileImportProgress, setFileImportProgress] =
    useState<PgnImportProgress | null>(null);
  const [activeImportId, setActiveImportId] = useState<number | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);
  const fileImportProgressRef = useRef<PgnImportProgress | null>(null);
  const currentPgnRef = useRef(pgn);
  currentPgnRef.current = pgn;

  useEffect(() => {
    setCopied(false);
    setCopyError(null);
    setEditDraft(pgn);
    setEditError(null);
  }, [pgn]);

  async function copyPgn() {
    const pgnToCopy = pgn;
    setCopyError(null);
    setCopied(false);

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this window.");
      }

      await navigator.clipboard.writeText(pgnToCopy);
      if (currentPgnRef.current !== pgnToCopy) return;
      setCopied(true);
    } catch (reason) {
      if (currentPgnRef.current !== pgnToCopy) return;
      setCopyError(
        reason instanceof Error
          ? `Could not copy PGN: ${reason.message}`
          : "Could not copy PGN.",
      );
      setExpanded(true);
      setView("export");
    }
  }

  function loadPgn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCopyError(null);
    setCopied(false);

    const message = onImport(draft);
    if (message) {
      setError(message);
      return;
    }

    setDraft("");
    setView("export");
  }

  function applyPgnEdit() {
    setEditError(null);
    const message = onApplyEdit(editDraft);
    if (message) {
      setEditError(message);
      return;
    }
    setView("export");
  }

  async function importPgnAtPath(selectedPath: string) {
    setFileImportError(null);
    setFileImporting(true);
    setCancelRequested(false);
    setActiveImportId(null);
    setFileImportProgress(null);
    fileImportProgressRef.current = null;

    try {
      const channel = new Channel<PgnImportProgress>();
      channel.onmessage = (progress) => {
        fileImportProgressRef.current = progress;
        setFileImportProgress(progress);
        if (progress.status !== "running") {
          setFileImporting(false);
          setActiveImportId(null);
          setCancelRequested(false);
          onImportFinished();
        }
      };

      const jobId = await invoke<number>("start_pgn_import", {
        path: selectedPath,
        collectionName: null,
        deduplicate: false,
        progress: channel,
      });
      if (importHasNotFinished(fileImportProgressRef.current)) {
        setActiveImportId(jobId);
      }
    } catch (reason) {
      setFileImportError(errorMessage(reason, "Could not start the PGN import."));
      setFileImporting(false);
      setActiveImportId(null);
    }
  }

  async function importPgnFile() {
    setFileImportError(null);
    if (!isTauri()) {
      setFileImportError("File import is only available in the desktop app.");
      return;
    }

    try {
      const selectedPath = await open({
        multiple: false,
        filters: [{ name: "PGN files", extensions: ["pgn", "pgn.zst"] }],
      });
      if (selectedPath === null) return;
      if (typeof selectedPath !== "string") {
        throw new Error("Choose one PGN file at a time.");
      }
      await importPgnAtPath(selectedPath);
    } catch (reason) {
      setFileImportError(errorMessage(reason, "Could not start the PGN import."));
      setFileImporting(false);
      setActiveImportId(null);
    }
  }

  async function downloadAndImportDatabase() {
    setDatabaseDownloadError(null);
    if (!isTauri()) {
      setDatabaseDownloadError(
        "Online database downloads are available in the Tauri desktop app.",
      );
      return;
    }
    setDatabaseDownloading(true);
    setDatabaseDownloadProgress(null);
    try {
      const progress = new Channel<PgnDownloadProgress>();
      progress.onmessage = setDatabaseDownloadProgress;
      const path = await invoke<string>("download_pgn_file", {
        url: databaseUrl.trim(),
        progress,
      });
      setDatabaseDownloading(false);
      await importPgnAtPath(path);
    } catch (reason) {
      setDatabaseDownloadError(
        errorMessage(reason, "Could not download the PGN database."),
      );
    } finally {
      setDatabaseDownloading(false);
    }
  }

  async function cancelPgnFileImport() {
    if (activeImportId === null) return;

    setCancelRequested(true);
    try {
      await invoke("cancel_pgn_import", { jobId: activeImportId });
    } catch (reason) {
      setCancelRequested(false);
      setFileImportError(errorMessage(reason, "Could not cancel the PGN import."));
    }
  }

  return (
    <DisclosurePanel
      title="PGN"
      description="Import / export"
      expanded={expanded}
      contentId="pgn-editor"
      onToggle={() => setExpanded((open) => !open)}
      action={
        <button
          type="button"
          onClick={copyPgn}
          aria-label={copied ? "PGN copied" : "Copy current PGN"}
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
          {expanded ? "Select the PGN text below to copy it manually." : "Open PGN to copy it manually."}
        </p>
      )}

      {expanded && (
        <div id="pgn-editor" className="border-t border-white/[0.08] p-3">
          <div className="mb-3 flex gap-1 rounded-lg bg-[var(--bg-card-subtle)] p-1">
            {(["import", "export"] as const).map((panelView) => (
              <button
                key={panelView}
                type="button"
                onClick={() => {
                  setView(panelView);
                  setError(null);
                }}
                aria-pressed={view === panelView}
                className={[
                  "h-7 flex-1 rounded-md px-2 text-[10px] font-medium capitalize transition",
                  view === panelView
                    ? "bg-[var(--accent-engine-subtle)] text-[var(--accent-engine)] font-semibold shadow-sm"
                    : "text-[var(--text-muted)] hover:bg-white/[0.04] hover:text-[var(--text-main)]",
                ].join(" ")}
              >
                {panelView}
              </button>
            ))}
          </div>

          {view === "import" ? (
            <form onSubmit={loadPgn}>
              <div className="mb-3 rounded-lg border border-white/10 bg-[var(--bg-card-subtle)] p-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-[var(--text-main)]">
                      Import a PGN file
                    </p>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-[var(--text-muted)]">
                      Imports to a new collection; current analysis stays unchanged.
                    </p>
                  </div>
                  {fileImporting ? (
                    <button
                      type="button"
                      onClick={cancelPgnFileImport}
                      disabled={activeImportId === null || cancelRequested}
                      className="flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 text-[9px] font-medium text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Square size={11} />
                      {cancelRequested ? "Stopping…" : "Cancel"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={importPgnFile}
                      disabled={databaseDownloading}
                      className="flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-2 text-[9px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
                    >
                      <FolderOpen size={12} />
                      Choose file
                    </button>
                  )}
                </div>

                {fileImportError && (
                  <p role="alert" className="mt-2 text-[9px] leading-relaxed text-[var(--accent-danger)]">
                    {fileImportError}
                  </p>
                )}

                {fileImportProgress && (
                  <div className="mt-2 border-t border-white/[0.08] pt-2">
                    <div className="flex items-center justify-between gap-2 text-[9px]">
                      <span className="min-w-0 truncate text-[var(--text-secondary)]">
                        {fileImportProgress.fileName}
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                        {fileImportProgress.gamesImported} imported
                        {fileImportProgress.gamesAlreadyPresent > 0 &&
                          ` · ${fileImportProgress.gamesAlreadyPresent} already present`}
                        {fileImportProgress.gamesSkipped > 0 &&
                          ` · ${fileImportProgress.gamesSkipped} skipped`}
                      </span>
                    </div>
                    {fileImportProgress.status === "running" && (
                      <div
                        role="progressbar"
                        aria-label={`Reading ${fileImportProgress.fileName}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={
                          fileImportProgress.totalBytes > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (fileImportProgress.bytesRead /
                                    fileImportProgress.totalBytes) *
                                    100,
                                ),
                              )
                            : undefined
                        }
                        aria-valuetext={
                          fileImportProgress.totalBytes > 0
                            ? undefined
                            : "Progress is indeterminate for compressed PGN files"
                        }
                        className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10"
                      >
                        <div
                          className={`h-full rounded-full bg-[var(--accent-engine)] transition-[width] ${
                            fileImportProgress.totalBytes > 0
                              ? ""
                              : "w-2/5 animate-pulse"
                          }`}
                          style={{
                            width:
                              fileImportProgress.totalBytes > 0
                                ? `${Math.min(
                                      100,
                                      (fileImportProgress.bytesRead /
                                        fileImportProgress.totalBytes) *
                                        100,
                                    )}%`
                                : undefined,
                          }}
                        />
                      </div>
                    )}
                    {fileImportProgress.message && (
                      <p
                        role={
                          fileImportProgress.status === "failed"
                            ? "alert"
                            : "status"
                        }
                        className={`mt-1.5 text-[9px] leading-relaxed ${
                          fileImportProgress.status === "failed"
                            ? "text-[var(--accent-danger)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {fileImportProgress.message}
                      </p>
                    )}
                    {fileImportProgress.issues.length > 0 && (
                      <ul className="mt-1.5 space-y-1 text-[9px] leading-relaxed text-[var(--accent-danger)]">
                        {fileImportProgress.issues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <details className="mb-3 rounded-lg border border-white/10 bg-[var(--bg-card-subtle)] p-2.5">
                <summary className="cursor-pointer text-[10px] font-medium text-[var(--text-main)]">
                  Download a public database
                </summary>
                <div className="mt-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="mt-0.5 text-[9px] leading-relaxed text-[var(--text-muted)]">
                      Direct .pgn or .pgn.zst URL.{" "}
                      <a
                        href="https://database.lichess.org/standard/"
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => {
                          if (!isTauri()) return;
                          event.preventDefault();
                          setArchiveLinkError(null);
                          void openUrl("https://database.lichess.org/standard/").catch(
                            (reason: unknown) => {
                              setArchiveLinkError(
                                errorMessage(
                                  reason,
                                  "Could not open the Lichess archive page.",
                                ),
                              );
                            },
                          );
                        }}
                        className="text-[var(--accent-engine)] hover:underline"
                      >
                        Browse Lichess CC0 archives
                      </a>
                    </p>
                    {archiveLinkError && (
                      <p role="alert" className="mt-1 text-[9px] text-[var(--accent-danger)]">
                        {archiveLinkError}
                      </p>
                    )}
                  </div>
                </div>
                <label
                  htmlFor="online-pgn-url"
                  className="mt-2 block text-[9px] font-medium text-[var(--text-secondary)]"
                >
                  Direct database URL
                  <input
                    id="online-pgn-url"
                    type="text"
                    inputMode="url"
                    value={databaseUrl}
                    onChange={(event) => {
                      setDatabaseUrl(event.target.value);
                      setDatabaseDownloadError(null);
                    }}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="url"
                    disabled={
                      databaseDownloading ||
                      fileImporting
                    }
                    className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 font-mono text-[9px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)] disabled:opacity-50"
                  />
                </label>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="min-w-0 text-[9px] text-[var(--text-muted)]">
                    Defaults to the latest complete Lichess rated month.
                  </span>
                  <button
                    type="button"
                    onClick={() => void downloadAndImportDatabase()}
                    disabled={
                      databaseDownloading ||
                      fileImporting ||
                      !databaseUrl.trim()
                    }
                    className="flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-2 text-[9px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Download size={12} />
                    {databaseDownloading ? "Downloading…" : "Download & import"}
                  </button>
                </div>
                {databaseDownloading && databaseDownloadProgress && (
                  <div className="mt-2">
                    <div className="flex justify-between text-[9px] tabular-nums text-[var(--text-muted)]">
                      <span>
                        {(databaseDownloadProgress.downloadedBytes / 1_048_576).toFixed(1)} MB
                        downloaded
                      </span>
                      <span>
                        {databaseDownloadProgress.totalBytes
                          ? `${(
                              databaseDownloadProgress.totalBytes / 1_048_576
                            ).toFixed(1)} MB`
                          : "Size unknown"}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Downloading PGN database"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={
                        databaseDownloadProgress.totalBytes
                          ? Math.min(
                              100,
                              Math.round(
                                (databaseDownloadProgress.downloadedBytes /
                                  databaseDownloadProgress.totalBytes) *
                                  100,
                              ),
                            )
                          : 0
                      }
                      className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"
                    >
                      <div
                        className="h-full rounded-full bg-[var(--accent-engine)]"
                        style={{
                          width: databaseDownloadProgress.totalBytes
                            ? `${Math.min(
                                100,
                                (databaseDownloadProgress.downloadedBytes /
                                  databaseDownloadProgress.totalBytes) *
                                  100,
                              )}%`
                            : "0%",
                        }}
                      />
                    </div>
                  </div>
                )}
                {databaseDownloadError && (
                  <p role="alert" className="mt-2 text-[9px] leading-relaxed text-[var(--accent-danger)]">
                    {databaseDownloadError}
                  </p>
                )}
                </div>
              </details>

              <label htmlFor="pgn-input" className="mb-1.5 block text-[10px] font-medium text-[var(--text-secondary)]">
                PGN text
              </label>
              <textarea
                id="pgn-input"
                aria-describedby={error ? "pgn-help pgn-error" : "pgn-help"}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setError(null);
                }}
                rows={6}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                placeholder={'[Event "Casual Game"]\n\n1. e4 e5 2. Nf3 Nc6 *'}
                className="w-full resize-y rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 py-2 font-mono text-[10px] leading-relaxed text-[var(--text-main)] outline-none transition placeholder:text-[var(--text-faint)] focus:border-[var(--accent-engine)]"
              />
              <p id="pgn-help" className="mt-1.5 text-[9px] leading-relaxed text-[var(--text-muted)]">
                Replaces current analysis. One game at a time.
              </p>
              {error && (
                <p id="pgn-error" role="alert" className="mt-2 text-[10px] leading-relaxed text-[var(--accent-danger)]">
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
          ) : (
            <div>
              <label htmlFor="pgn-output" className="mb-1.5 block text-[10px] font-medium text-[var(--text-secondary)]">
                Current analysis PGN
              </label>
              <textarea
                id="pgn-output"
                value={editDraft}
                onChange={(event) => {
                  setEditDraft(event.target.value);
                  setEditError(null);
                }}
                rows={6}
                spellCheck={false}
                className="w-full resize-y rounded-md border border-white/10 bg-[var(--bg-input)] px-2.5 py-2 font-mono text-[10px] leading-relaxed text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
              />
              <p className="mt-1.5 text-[9px] leading-relaxed text-[var(--text-muted)]">
                Apply edits to update analysis. Custom starts use SetUp/FEN tags.
              </p>
              {editError && (
                <p role="alert" className="mt-2 text-[10px] leading-relaxed text-[var(--accent-danger)]">
                  Could not update PGN: {editError}
                </p>
              )}
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  disabled={editDraft === pgn}
                  onClick={applyPgnEdit}
                  className="h-8 rounded-lg border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-3 text-[10px] font-medium text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Apply PGN edits
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <span className="sr-only" aria-live="polite">
        {copied ? "Current PGN copied to clipboard." : ""}
      </span>
    </DisclosurePanel>
  );
}

function errorMessage(reason: unknown, fallback: string) {
  if (typeof reason === "string") return reason;
  if (reason instanceof Error) return reason.message;
  return fallback;
}

function defaultLichessDatabaseUrl() {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 1);
  const month = `${date.getUTCFullYear()}-${String(
    date.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
  return `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`;
}

function importHasNotFinished(progress: PgnImportProgress | null) {
  return progress === null || progress.status === "running";
}
