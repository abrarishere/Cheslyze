import { useEffect, useState, type FormEvent } from "react";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { Download, Plus, RefreshCw, Trash2 } from "lucide-react";
import AccountInsightsDialog from "../accounts/AccountInsightsDialog";
import type { OnlineAccount, PlayerStats, Provider } from "../accounts/types";
import {
  parsePlayerStatsCache,
  type CachedPlayerStats,
} from "../accounts/playerStatsCache";
type DownloadProgress = {
  downloadedBytes: number;
  totalBytes: number | null;
};
type ImportProgress = {
  status: "running" | "complete" | "cancelled" | "failed";
  bytesRead: number;
  totalBytes: number;
  gamesImported: number;
  gamesAlreadyPresent: number;
  gamesSkipped: number;
  message: string | null;
};
type SyncProgress =
  | { stage: "download"; value: DownloadProgress }
  | { stage: "import"; value: ImportProgress };

const ACCOUNTS_STORAGE_KEY = "chess-online-accounts";
const PLAYER_STATS_STORAGE_KEY = "chess-online-player-stats";

export default function OnlineAccountsPanel({
  onImportFinished,
}: {
  onImportFinished: () => void;
}) {
  const [accounts, setAccounts] = useState<OnlineAccount[]>(loadAccounts);
  const [provider, setProvider] = useState<Provider>("chesscom");
  const [username, setUsername] = useState("");
  const [stats, setStats] = useState<Record<string, CachedPlayerStats>>(() =>
    loadPlayerStats(),
  );
  const [statsLoading, setStatsLoading] = useState<string | null>(null);
  const [expandedAccountId, setExpandedAccountId] = useState<string | null>(null);
  const [syncingAccount, setSyncingAccount] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [syncMessages, setSyncMessages] = useState<Record<string, string>>({});
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
      localStorage.setItem(PLAYER_STATS_STORAGE_KEY, JSON.stringify(stats));
      setStorageError(null);
    } catch (reason) {
      setStorageError(errorMessage(reason, "Could not save your accounts."));
    }
  }, [accounts, stats]);

  useEffect(() => {
    let cancelled = false;
    for (const account of accounts) {
      void invoke<PlayerStats>("get_online_player_stats", {
        provider: account.provider,
        username: account.username,
      })
        .then((result) => {
          if (!cancelled) {
            cachePlayerStats(account.id, result);
            setErrors((current) => ({ ...current, [account.id]: "" }));
          }
        })
        .catch((reason: unknown) => {
          if (!cancelled) {
            setErrors((current) => ({
              ...current,
              [account.id]: errorMessage(reason, "Could not load player stats."),
            }));
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [accounts]);

  function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = username.trim();
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(trimmed)) {
      setStorageError("Use a 2–30 character username with letters, numbers, _ or -.");
      return;
    }
    const id = accountId(provider, trimmed);
    if (accounts.some((account) => account.id === id)) {
      setStorageError("This account is already added.");
      return;
    }
    setStorageError(null);
    setAccounts((current) => [
      ...current,
      { id, provider, username: trimmed },
    ]);
    setUsername("");
  }

  async function refreshStats(account: OnlineAccount) {
    setStatsLoading(account.id);
    setErrors((current) => ({ ...current, [account.id]: "" }));
    try {
      const result = await invoke<PlayerStats>("get_online_player_stats", {
        provider: account.provider,
        username: account.username,
      });
      cachePlayerStats(account.id, result);
    } catch (reason) {
      setErrors((current) => ({
        ...current,
        [account.id]: errorMessage(reason, "Could not load player stats."),
      }));
    } finally {
      setStatsLoading(null);
    }
  }

  async function syncGames(account: OnlineAccount) {
    if (!isTauri()) {
      setErrors((current) => ({
        ...current,
        [account.id]: "Game sync is available in the desktop app.",
      }));
      return;
    }
    const syncStartedAt = Date.now();
    setSyncingAccount(account.id);
    setSyncProgress(null);
    setErrors((current) => ({ ...current, [account.id]: "" }));
    setSyncMessages((current) => ({ ...current, [account.id]: "" }));
    try {
      const downloadChannel = new Channel<DownloadProgress>();
      downloadChannel.onmessage = (value) =>
        setSyncProgress({ stage: "download", value });
      const path = await invoke<string | null>("download_player_games", {
        provider: account.provider,
        username: account.username,
        since: account.lastSyncedAt ?? null,
        progress: downloadChannel,
      });
      if (!path) {
        setSyncingAccount(null);
        setSyncProgress(null);
        setSyncMessages((current) => ({
          ...current,
          [account.id]: "No new games since the last sync.",
        }));
        setAccounts((current) =>
          current.map((item) =>
            item.id === account.id
              ? { ...item, lastSyncedAt: syncStartedAt }
              : item,
          ),
        );
        return;
      }
      const importChannel = new Channel<ImportProgress>();
      importChannel.onmessage = (value) => {
        setSyncProgress({ stage: "import", value });
        if (value.status !== "running") {
          setSyncingAccount(null);
          onImportFinished();
          if (value.status === "complete") {
            setSyncMessages((current) => ({
              ...current,
              [account.id]: value.message ?? "Game sync complete.",
            }));
            setAccounts((current) =>
              current.map((item) =>
                item.id === account.id
                  ? { ...item, lastSyncedAt: syncStartedAt }
                  : item,
              ),
            );
          }
          if (value.status === "cancelled") {
            setSyncMessages((current) => ({
              ...current,
              [account.id]: value.message ?? "Game sync cancelled.",
            }));
          }
          if (value.status === "failed") {
            setErrors((current) => ({
              ...current,
              [account.id]: value.message ?? "Could not update this account's games.",
            }));
          }
        }
      };
      await invoke<number>("start_pgn_import", {
        path,
        collectionName: collectionName(account),
        deduplicate: true,
        progress: importChannel,
      });
    } catch (reason) {
      setSyncingAccount(null);
      setErrors((current) => ({
        ...current,
        [account.id]: errorMessage(reason, "Could not update this account's games."),
      }));
    }
  }

  return (
    <section className="space-y-3 p-3">
      <header>
        <h3 className="text-xs font-semibold text-[var(--text-main)]">
          Online accounts
        </h3>
      </header>

      <form
        onSubmit={addAccount}
        className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto] items-end gap-2 rounded-lg border border-white/[0.08] bg-white/[0.025] p-2.5"
      >
        <label className="min-w-0 text-[9px] font-medium text-[var(--text-muted)]">
          Platform
          <select
            value={provider}
            onChange={(event) => setProvider(event.target.value as Provider)}
            className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          >
            <option value="chesscom">Chess.com</option>
            <option value="lichess">Lichess</option>
          </select>
        </label>
        <label className="min-w-0 text-[9px] font-medium text-[var(--text-muted)]">
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            maxLength={30}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 h-8 w-full rounded-md border border-white/10 bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)] outline-none focus:border-[var(--accent-engine)]"
          />
        </label>
        <button
          type="submit"
          aria-label="Add account"
          className="grid size-8 place-items-center rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] text-[var(--accent-engine)] hover:bg-[var(--accent-engine)]/20"
        >
          <Plus size={14} />
        </button>
      </form>

      {(storageError || !isTauri()) && (
        <p
          role={storageError ? "alert" : "status"}
          className="text-[9px] text-[var(--text-muted)]"
        >
          {storageError ?? "Desktop app only."}
        </p>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-[10px] text-[var(--text-muted)]">
          Add a Chess.com or Lichess account.
        </div>
      ) : (
        <div className="space-y-2">
          {accounts.map((account) => {
            const cachedStats = stats[account.id];
            const playerStats = cachedStats?.stats;
            const isSyncing = syncingAccount === account.id;
            return (
              <article
                key={account.id}
                className="min-w-0 rounded-lg border border-white/[0.08] bg-white/[0.025] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={profileUrl(account)}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 truncate text-[11px] font-semibold text-[var(--text-main)] hover:text-[var(--accent-engine)]"
                  >
                    {providerLabel(account.provider)} · {account.username}
                  </a>
                  <button
                    type="button"
                    aria-label={`Remove ${account.username}`}
                    title="Remove account (keeps imported games)"
                    onClick={() => {
                      setExpandedAccountId(null);
                      setAccounts((current) =>
                        current.filter((entry) => entry.id !== account.id),
                      );
                    }}
                    className="grid size-7 shrink-0 place-items-center rounded text-[var(--text-muted)] hover:bg-white/[0.06] hover:text-[var(--accent-danger)]"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                {playerStats && (
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[9px] text-[var(--text-secondary)]">
                    <span>Games <strong className="ml-1 font-mono text-[var(--text-main)]">{playerStats.totalGames.toLocaleString()}</strong></span>
                    <span>W / D / L <strong className="ml-1 font-mono text-[var(--text-main)]">{playerStats.wins} / {playerStats.draws} / {playerStats.losses}</strong></span>
                    <span>Rapid <strong className="ml-1 font-mono text-[var(--text-main)]">{formatRating(playerStats.rapidRating)}</strong></span>
                    <span>Blitz <strong className="ml-1 font-mono text-[var(--text-main)]">{formatRating(playerStats.blitzRating)}</strong></span>
                    <span>Bullet <strong className="ml-1 font-mono text-[var(--text-main)]">{formatRating(playerStats.bulletRating)}</strong></span>
                  </div>
                )}
                {cachedStats && (
                  <p className="mt-1 ui-text-micro text-[var(--text-muted)]">
                    Saved stats · refreshed {new Date(cachedStats.updatedAt).toLocaleDateString()}
                    {errors[account.id] ? " · offline" : ""}
                  </p>
                )}
                {account.lastSyncedAt && (
                  <p className="mt-1 ui-text-micro text-[var(--text-muted)]">
                    Last synced {new Date(account.lastSyncedAt).toLocaleDateString()}
                  </p>
                )}

                {errors[account.id] && (
                  <p role="alert" className="mt-2 text-[9px] leading-relaxed text-[var(--accent-danger)]">
                    {errors[account.id]}
                  </p>
                )}
                {syncMessages[account.id] && (
                  <p role="status" className="mt-2 text-[9px] leading-relaxed text-[var(--text-secondary)]">
                    {syncMessages[account.id]}
                  </p>
                )}
                {isSyncing && syncProgress && (
                  <p role="status" className="mt-2 text-[9px] text-[var(--text-muted)]">
                    {syncProgress.stage === "download"
                      ? `${(syncProgress.value.downloadedBytes / 1_048_576).toFixed(1)} MB downloaded`
                      : syncProgress.value.message ?? `${syncProgress.value.gamesImported} new games imported`}
                  </p>
                )}

                <div className="mt-2 flex justify-end gap-1">
                  {playerStats && (
                    <button
                      type="button"
                      onClick={() => setExpandedAccountId((current) => current === account.id ? null : account.id)}
                      className="flex h-7 items-center gap-1 rounded-md px-2 text-[9px] text-[var(--text-secondary)] hover:bg-white/[0.06]"
                    >
                      Insights
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshStats(account)}
                    disabled={statsLoading === account.id || isSyncing}
                    className="flex h-7 items-center gap-1 rounded-md px-2 text-[9px] text-[var(--text-secondary)] hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    <RefreshCw size={11} />
                    Stats
                  </button>
                  <button
                    type="button"
                    onClick={() => void syncGames(account)}
                    disabled={syncingAccount !== null}
                    className="flex h-7 items-center gap-1 rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-2 text-[9px] font-medium text-[var(--accent-engine)] hover:bg-[var(--accent-engine)]/20 disabled:opacity-50"
                  >
                    <Download size={11} />
                    {isSyncing
                      ? "Updating…"
                      : account.lastSyncedAt
                        ? "Sync new"
                        : "Download"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {expandedAccountId && stats[expandedAccountId] && (
        <AccountInsightsDialog
          account={
            accounts.find((account) => account.id === expandedAccountId) ??
            {
              id: expandedAccountId,
              provider: stats[expandedAccountId].stats.provider,
              username: stats[expandedAccountId].stats.username,
            }
          }
          stats={stats[expandedAccountId].stats}
          onClose={() => setExpandedAccountId(null)}
        />
      )}
    </section>
  );

  function cachePlayerStats(accountId: string, result: PlayerStats) {
    setStats((current) => ({
      ...current,
      [accountId]: { stats: result, updatedAt: Date.now() },
    }));
  }
}

function loadPlayerStats() {
  try {
    return parsePlayerStatsCache(
      localStorage.getItem(PLAYER_STATS_STORAGE_KEY),
    );
  } catch {
    return {};
  }
}

function loadAccounts(): OnlineAccount[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(ACCOUNTS_STORAGE_KEY) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OnlineAccount =>
        typeof item === "object" &&
        item !== null &&
        (item as OnlineAccount).provider !== undefined &&
        ["chesscom", "lichess"].includes((item as OnlineAccount).provider) &&
        typeof (item as OnlineAccount).username === "string" &&
        typeof (item as OnlineAccount).id === "string",
    );
  } catch {
    return [];
  }
}

function accountId(provider: Provider, username: string) {
  return `${provider}:${username.toLocaleLowerCase()}`;
}

function collectionName(account: OnlineAccount) {
  return `${providerLabel(account.provider)} - ${account.username}`;
}

function providerLabel(provider: Provider) {
  return provider === "chesscom" ? "Chess.com" : "Lichess";
}

function profileUrl(account: OnlineAccount) {
  return account.provider === "chesscom"
    ? `https://www.chess.com/member/${encodeURIComponent(account.username)}`
    : `https://lichess.org/@/${encodeURIComponent(account.username)}`;
}

function formatRating(rating: number | null) {
  return rating === null ? "—" : rating.toLocaleString();
}

function errorMessage(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}
