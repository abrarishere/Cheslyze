import { useRef } from "react";
import { ChartNoAxesColumn, X } from "lucide-react";
import type { OnlineAccount, PlayerStats, Provider } from "./types";
import AccountGameInsights from "./AccountGameInsights";
import ScrollArea from "../../../shared/ui/ScrollArea";
import ResultBar from "../../../shared/ui/ResultBar";
import useDismissableLayer from "../../../shared/ui/useDismissableLayer";

const TIME_CONTROL_NAMES: Record<string, string> = {
  rapid: "Rapid",
  blitz: "Blitz",
  bullet: "Bullet",
  daily: "Daily",
  classical: "Classical",
  ultraBullet: "Ultrabullet",
  chess960: "Chess960",
  correspondence: "Correspondence",
};

export default function AccountInsightsDialog({
  account,
  stats,
  onClose,
}: {
  account: OnlineAccount;
  stats: PlayerStats;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  useDismissableLayer({
    enabled: true,
    containerRef: dialogRef,
    onDismiss: onClose,
  });

  const winRate = stats.totalGames > 0
    ? `${Math.round((stats.wins / stats.totalGames) * 100)}%`
    : "—";
  const drawRate = stats.totalGames > 0
    ? `${Math.round((stats.draws / stats.totalGames) * 100)}%`
    : "—";
  const lossRate = stats.totalGames > 0
    ? `${Math.round((stats.losses / stats.totalGames) * 100)}%`
    : "—";
  const scoreRate = stats.totalGames > 0
    ? `${Math.round(((stats.wins + stats.draws / 2) / stats.totalGames) * 100)}%`
    : "—";
  const decisiveGames = stats.wins + stats.losses;
  const decisiveWinRate = decisiveGames > 0
    ? `${Math.round((stats.wins / decisiveGames) * 100)}%`
    : "—";
  const outcomeTotal = stats.wins + stats.draws + stats.losses;
  const mostPlayed = stats.timeControls.reduce<typeof stats.timeControls[number] | null>(
    (best, item) =>
      item.totalGames !== null &&
      item.totalGames > (best?.totalGames ?? -1)
        ? item
        : best,
    null,
  );
  const highestReportedRating = stats.timeControls.reduce<number | null>(
    (best, item) => {
      const rating = item.peakRating ?? item.currentRating;
      return rating !== null && rating > (best ?? -1) ? rating : best;
    },
    null,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-insights-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
    >
      <section
        ref={dialogRef}
        className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-[var(--bg-panel)] shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <ChartNoAxesColumn
              size={18}
              className="shrink-0 text-[var(--accent-engine)]"
            />
            <div className="min-w-0">
              <h2
                id="account-insights-title"
                className="truncate text-base font-semibold text-[var(--text-main)]"
              >
                {account.username} · {providerName(account.provider)}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close account insights"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-md text-[var(--text-muted)] hover:bg-white/[0.06] hover:text-[var(--text-main)]"
          >
            <X size={15} />
          </button>
        </header>

        <ScrollArea className="min-h-0 space-y-3 overflow-y-auto p-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-7">
            <SummaryCard label="Games" value={stats.totalGames.toLocaleString()} />
            <SummaryCard label="Win rate" value={winRate} />
            <SummaryCard label="Draw rate" value={drawRate} />
            <SummaryCard label="Loss rate" value={lossRate} />
            <SummaryCard label="Score" value={scoreRate} />
            <SummaryCard label="Decisive win rate" value={decisiveWinRate} />
            <SummaryCard label="Puzzle rating" value={formatRating(stats.puzzleRating)} />
          </div>

          <div className="grid gap-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <section className="rounded-lg bg-white/[0.025] p-2">
              <div className="mb-2">
                <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Results
                </h3>
              </div>
              <ResultBar
                wins={stats.wins}
                draws={stats.draws}
                losses={stats.losses}
                total={outcomeTotal}
                height="regular"
                ariaLabel={`Results: ${winRate} wins, ${drawRate} draws, ${lossRate} losses`}
              />
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--text-muted)]">
                <span>
                  Win <strong className="text-[var(--text-secondary)]">{stats.wins.toLocaleString()}</strong>
                </span>
                <span>
                  Draw <strong className="text-[var(--text-secondary)]">{stats.draws.toLocaleString()}</strong>
                </span>
                <span>
                  Loss <strong className="text-[var(--text-secondary)]">{stats.losses.toLocaleString()}</strong>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/[0.06] pt-2 text-[12px] text-[var(--text-muted)]">
                <span>
                  Most played: <strong className="text-[var(--text-secondary)]">
                    {mostPlayed
                      ? `${TIME_CONTROL_NAMES[mostPlayed.timeControl] ?? mostPlayed.timeControl} · ${formatCount(mostPlayed.totalGames)}`
                      : "—"}
                  </strong>
                </span>
                <span>
                  Highest rating: <strong className="font-mono text-[var(--text-secondary)]">
                    {formatRating(highestReportedRating)}
                  </strong>
                </span>
              </div>
            </section>

            <section className="rounded-lg bg-white/[0.025] p-2">
              <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Activity
              </h3>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
                <InsightValue
                  label="Rated games"
                  value={formatCount(stats.ratedGames)}
                />
                <InsightValue
                  label="Time played"
                  value={formatPlayTime(stats.totalPlayTimeSeconds)}
                />
                <InsightValue
                  label="Member since"
                  value={formatDate(stats.accountCreatedAt)}
                />
                <InsightValue
                  label="Last active"
                  value={formatDate(stats.lastOnlineAt)}
                />
              </div>
            </section>
          </div>

          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                By time control
              </h3>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {stats.timeControls.map((performance) => (
                <article
                  key={performance.timeControl}
                  className="rounded-lg bg-white/[0.025] p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-[12px] font-semibold text-[var(--text-main)]">
                      {TIME_CONTROL_NAMES[performance.timeControl] ??
                        performance.timeControl}
                    </h4>
                    <strong className="font-mono text-sm tabular-nums text-[var(--accent-engine)]">
                      {formatRating(performance.currentRating)}
                    </strong>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
                    <InsightValue
                      label="Games"
                      value={formatCount(performance.totalGames)}
                    />
                    <InsightValue
                      label="Peak"
                      value={formatRating(performance.peakRating)}
                    />
                    <InsightValue
                      label="Peak date"
                      value={formatDate(performance.peakRatingAchievedAt)}
                    />
                    <InsightValue
                      label="Updated"
                      value={formatDate(performance.currentRatingUpdatedAt)}
                    />
                    {performance.ratingProgress !== null && (
                      <InsightValue
                        label="Progress"
                        value={`${performance.ratingProgress > 0 ? "+" : ""}${performance.ratingProgress}`}
                        tone={performance.ratingProgress >= 0 ? "text-emerald-300" : "text-rose-300"}
                      />
                    )}
                    {performance.wins !== null &&
                      performance.draws !== null &&
                      performance.losses !== null && (
                        <div className="col-span-2 mt-1 border-t border-white/[0.06] pt-2">
                          <div className="flex justify-between text-[12px] text-[var(--text-muted)]">
                            <span>Win {performance.wins.toLocaleString()}</span>
                            <span>Draw {performance.draws.toLocaleString()}</span>
                            <span>Loss {performance.losses.toLocaleString()}</span>
                          </div>
                          <ResultBar
                            wins={performance.wins}
                            draws={performance.draws}
                            losses={performance.losses}
                            height="thin"
                            className="mt-1.5"
                          />
                        </div>
                      )}
                  </div>
                </article>
              ))}
              {stats.timeControls.length === 0 && (
                <p className="col-span-full rounded-lg bg-white/[0.025] p-3 text-center text-[12px] text-[var(--text-muted)]">
                  No stats.
                </p>
              )}
            </div>
          </section>

          <AccountGameInsights account={account} />
        </ScrollArea>
      </section>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone = "text-[var(--text-main)]",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg bg-white/[0.025] p-3">
      <div className={`font-mono text-lg font-semibold tabular-nums ${tone}`}>
        {value}
      </div>
      <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">{label}</div>
    </div>
  );
}

function InsightValue({
  label,
  value,
  tone = "text-[var(--text-secondary)]",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-[var(--text-muted)]">{label}</div>
      <div
        className={`truncate font-mono text-sm font-medium tabular-nums ${tone}`}
        title={value}
      >
        {value}
      </div>
    </div>
  );
}

function formatRating(rating: number | null) {
  return rating === null ? "—" : rating.toLocaleString();
}

function formatCount(count: number | null) {
  return count === null ? "—" : count.toLocaleString();
}

function formatDate(timestamp: number | null) {
  if (timestamp === null || !Number.isFinite(timestamp)) return "—";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(timestamp);
}

function formatPlayTime(seconds: number | null) {
  if (seconds === null) return "—";
  const hours = Math.floor(seconds / 3600);
  const days = Math.floor(hours / 24);
  const remainderHours = hours % 24;
  return days > 0 ? `${days}d ${remainderHours}h` : `${hours}h`;
}

function providerName(provider: Provider) {
  return provider === "chesscom" ? "Chess.com" : "Lichess";
}
