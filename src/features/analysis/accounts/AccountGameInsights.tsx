import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Activity, LoaderCircle, Trophy } from "lucide-react";
import ResultBar from "../../../shared/ui/ResultBar";
import type {
  AccountGameInsights as AccountGameInsightsData,
  OnlineAccount,
  ResultBreakdown,
  TimeControlGameInsights,
} from "./types";

const CATEGORY_NAMES: Record<string, string> = {
  all: "All",
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rapid",
  classical: "Classical",
  daily: "Daily",
  other: "Other",
};
type OpeningWithEco = TimeControlGameInsights["openings"][number] & {
  eco: string;
};

export default function AccountGameInsights({
  account,
}: {
  account: OnlineAccount;
}) {
  const [data, setData] = useState<AccountGameInsightsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("all");

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setLoading(true);
    setError(null);
    invoke<AccountGameInsightsData>("get_account_game_insights", {
      provider: account.provider,
      username: account.username,
      utcOffsetMinutes: -new Date().getTimezoneOffset(),
    })
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setSelectedCategory(mostPlayedCategory(result));
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(errorMessage(reason));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [account.provider, account.username]);

  const category = data?.timeControls.find(
    (item) => item.timeControl === selectedCategory,
  );

  return (
    <section className="space-y-2">
      <header className="flex items-center gap-2">
        <Activity size={16} className="text-[var(--accent-engine)]" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          Synced games
        </h3>
        {data && (
          <span className="ml-auto text-[12px] tabular-nums text-[var(--text-muted)]">
            {data.totalGames.toLocaleString()} games
          </span>
        )}
      </header>

      {loading ? (
        <div role="status" className="flex items-center gap-2 py-4 text-[12px] text-[var(--text-muted)]">
          <LoaderCircle size={13} className="animate-spin" />
          Calculating stats…
        </div>
      ) : error ? (
        <p role="alert" className="rounded-lg bg-rose-400/10 p-3 text-[12px] text-rose-200">
          Could not calculate synced game stats: {error}
        </p>
      ) : !data || data.totalGames === 0 ? (
        <p className="rounded-lg bg-white/[0.025] p-3 text-[12px] text-[var(--text-muted)]">
          Sync games to view detailed stats.
        </p>
      ) : (
        <>
          <div
            role="tablist"
            aria-label="Game insight time control"
            className="flex flex-wrap gap-1"
          >
            {data.timeControls.map((item) => (
              <button
                key={item.timeControl}
                type="button"
                role="tab"
                aria-selected={selectedCategory === item.timeControl}
                onClick={() => setSelectedCategory(item.timeControl)}
                className={[
                  "min-h-9 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition",
                  selectedCategory === item.timeControl
                    ? "bg-[var(--accent-engine-subtle)] text-[var(--accent-engine)]"
                    : "text-[var(--text-muted)] hover:bg-white/[0.05] hover:text-[var(--text-main)]",
                ].join(" ")}
              >
                {CATEGORY_NAMES[item.timeControl] ?? item.timeControl}
                <span className="ml-1.5 font-mono tabular-nums opacity-70">
                  {item.games.toLocaleString()}
                </span>
              </button>
            ))}
          </div>

          {category ? (
            <CategoryDetail category={category} provider={account.provider} />
          ) : (
            <p className="py-3 text-[12px] text-[var(--text-muted)]">
              No games in this category.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function CategoryDetail({
  category,
  provider,
}: {
  category: TimeControlGameInsights;
  provider: OnlineAccount["provider"];
}) {
  const score = category.games
    ? Math.round(((category.wins + category.draws / 2) / category.games) * 100)
    : 0;
  const winRate = category.games
    ? Math.round((category.wins / category.games) * 100)
    : 0;
  const ratingGap =
    category.averagePlayerRating !== null &&
    category.averageOpponentRating !== null
      ? category.averagePlayerRating - category.averageOpponentRating
      : null;
  const higherRatedScore = category.higherRatedGames
    ? Math.round(
        (category.winsAgainstHigherRated / category.higherRatedGames) * 100,
      )
    : null;
  const currentStreak =
    category.currentWinStreak > 0
      ? `${category.currentWinStreak} win${category.currentWinStreak === 1 ? "" : "s"}`
      : category.currentLossStreak > 0
        ? `${category.currentLossStreak} loss${category.currentLossStreak === 1 ? "" : "es"}`
        : "None";
  return (
    <div role="tabpanel" className="space-y-2 rounded-lg bg-white/[0.025] p-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[12px] text-[var(--text-muted)]">Score</div>
          <strong className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-main)]">
            {score}%
          </strong>
        </div>
        <div className="text-right">
          <div className="text-[12px] text-[var(--text-muted)]">
            {category.games.toLocaleString()} games
          </div>
          <div className="mt-1 flex gap-2 font-mono text-[12px] tabular-nums">
            <span className="text-[var(--text-secondary)]">{category.wins}W</span>
            <span className="text-[var(--text-secondary)]">{category.draws}D</span>
            <span className="text-[var(--text-secondary)]">{category.losses}L</span>
          </div>
        </div>
      </div>
      <ResultBar
        wins={category.wins}
        draws={category.draws}
        losses={category.losses}
        total={category.games}
        height="regular"
      />

      <details className="border-t border-white/[0.06] pt-2">
        <summary className="cursor-pointer text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-main)]">
          More stats
        </summary>
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Metric label="Win rate" value={`${winRate}%`} />
            <Metric
              label="Avg. your rating"
              value={formatRating(category.averagePlayerRating)}
            />
            <Metric
              label="Avg. opponent"
              value={formatRating(category.averageOpponentRating)}
            />
            <Metric
              label="Avg. moves"
              value={
                category.averagePlies === null
                  ? "—"
                  : (category.averagePlies / 2).toFixed(1)
              }
            />
            <Metric
              label="Rating gap"
              value={ratingGap === null ? "—" : formatSigned(ratingGap)}
            />
            <Metric
              label="Best win streak"
              value={category.bestWinStreak.toLocaleString()}
            />
            <Metric
              label="Best loss streak"
              value={category.bestLossStreak.toLocaleString()}
            />
            <Metric label="Current streak" value={currentStreak} />
            <Metric
              label="Longest unbeaten run"
              value={category.longestUnbeatenStreak.toLocaleString()}
            />
            <Metric
              label="Date range"
              value={formatDateRange(
                category.firstGameDate,
                category.lastGameDate,
              )}
            />
            <Metric label="Rating first" value={formatRating(category.ratingTrend.first)} />
            <Metric label="Rating last" value={formatRating(category.ratingTrend.last)} />
            <Metric label="Rating peak" value={formatRating(category.ratingTrend.peak)} />
            <Metric label="Rating low" value={formatRating(category.ratingTrend.low)} />
            <Metric label="Sessions" value={category.sessionSummary.count.toLocaleString()} />
            <Metric
              label="Games per session (avg / median)"
              value={`${formatDecimal(category.sessionSummary.averageGames)} / ${formatDecimal(category.sessionSummary.medianGames)}`}
            />
            <Metric
              label="Longest session"
              value={`${category.sessionSummary.longestGames.toLocaleString()} games`}
            />
          </div>

          <div className="grid gap-2 lg:grid-cols-2">
            <div className="space-y-2">
              <div>
                <h4 className="mb-2 text-[12px] font-semibold text-[var(--text-secondary)]">
                  Results by color
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <ColorResults label="White" record={category.white} />
                  <ColorResults label="Black" record={category.black} />
                </div>
              </div>
              <div className="flex items-center gap-2 rounded-md bg-white/[0.025] px-3 py-2">
                <Trophy size={13} className="shrink-0 text-amber-300" />
                <span className="text-[12px] text-[var(--text-muted)]">
                  Wins vs. higher-rated
                </span>
                <strong className="ml-auto font-mono text-[12px] text-[var(--text-main)]">
                  {category.winsAgainstHigherRated} / {category.higherRatedGames}
                  {higherRatedScore === null ? "" : ` · ${higherRatedScore}%`}
                </strong>
              </div>
            </div>
            <div className="space-y-3">
              <MonthlyForm months={category.monthlyResults} />
              <OpeningTable title="Openings as White" openings={category.whiteOpenings} />
              <OpeningTable title="Openings as Black" openings={category.blackOpenings} />
            </div>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            <BreakdownTable title="Results by local time" items={category.timeOfDay} />
            <BreakdownTable title="Results by weekday" items={category.weekdays} />
            <BreakdownTable title="Game number in session" items={category.sessionPositions} />
            <BreakdownTable title="Session length" items={category.sessionLengths} />
            <BreakdownTable title="After previous results" items={category.afterResults} />
            <BreakdownTable title="Opponent rating difference" items={category.opponentRatingBands} />
            <BreakdownTable title="How games ended" items={category.endings} />
          </div>

          <ClockStats clock={category.clock} />
          <AccuracyStats
            accuracy={category.accuracy}
            provider={provider}
          />
        </div>
      </details>
    </div>
  );
}

function BreakdownTable({
  title,
  items,
}: {
  title: string;
  items: ResultBreakdown[];
}) {
  return (
    <section className="rounded-md bg-white/[0.025] p-2">
      <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {title}
      </h4>
      {items.length > 0 ? (
        <div className="space-y-1.5">
          {items.map((item) => (
            <div
              key={item.label}
              className="grid grid-cols-[minmax(0,1fr)_52px_72px] items-center gap-2 text-[12px]"
            >
              <span className="truncate text-[var(--text-secondary)]">{item.label}</span>
              <span className="text-right font-mono tabular-nums text-[var(--text-muted)]">
                {item.games.toLocaleString()}
              </span>
              <span className="text-right font-mono tabular-nums text-[var(--text-main)]">
                {formatWinRate(item)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-[var(--text-muted)]">
          No usable game data in this group.
        </p>
      )}
    </section>
  );
}

function ClockStats({
  clock,
}: {
  clock: TimeControlGameInsights["clock"];
}) {
  if (clock.games === 0) {
    return (
      <section className="rounded-md bg-white/[0.025] p-2">
        <h4 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Clock and time trouble
        </h4>
        <p className="text-[12px] text-[var(--text-muted)]">
          Synced PGNs have no clock annotations to analyze.
        </p>
      </section>
    );
  }
  return (
    <section className="space-y-2 rounded-md bg-white/[0.025] p-2">
      <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Clock and time trouble · {clock.games.toLocaleString()} games with clock data
      </h4>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="Time at move 10" value={formatSeconds(clock.move10MedianSeconds)} />
        <Metric label="Time at move 20" value={formatSeconds(clock.move20MedianSeconds)} />
        <Metric label="Time at move 30" value={formatSeconds(clock.move30MedianSeconds)} />
        <Metric
          label="Timeouts"
          value={`${clock.timeoutGames.toLocaleString()} · ${clock.timeoutMedianMoves === null ? "—" : `${clock.timeoutMedianMoves.toFixed(0)} moves median`}`}
        />
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        <BreakdownTable
          title="Results after clock drops below 10s"
          items={[clock.under10Seconds, clock.neverUnder10Seconds]}
        />
        <BreakdownTable
          title="Move-10 time vs median"
          items={[clock.slowerOpening, clock.fasterOpening]}
        />
      </div>
    </section>
  );
}

function AccuracyStats({
  accuracy,
  provider,
}: {
  accuracy: TimeControlGameInsights["accuracy"];
  provider: OnlineAccount["provider"];
}) {
  return (
    <section className="space-y-2 rounded-md bg-white/[0.025] p-2">
      <h4 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Accuracy
      </h4>
      {accuracy.games > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Metric label="Average" value={formatAccuracy(accuracy.average)} />
            <Metric label="In wins" value={formatAccuracy(accuracy.winsAverage)} />
            <Metric label="In losses" value={formatAccuracy(accuracy.lossesAverage)} />
          </div>
          {accuracy.bySessionPosition.length > 0 && (
            <div className="space-y-1">
              <h5 className="text-[12px] font-medium text-[var(--text-secondary)]">
                Accuracy by game number in session
              </h5>
              {accuracy.bySessionPosition.map((item) => (
                <div
                  key={item.label}
                  className="flex justify-between gap-2 text-[12px] text-[var(--text-muted)]"
                >
                  <span>Games {item.label}</span>
                  <span>{item.average.toFixed(1)}% · {item.games} games</span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-[12px] text-[var(--text-muted)]">
          {provider === "chesscom"
            ? "Chess.com provides accuracy through its API only for reviewed games returned during sync."
            : "Accuracy is unavailable in this provider's synced game data."}
        </p>
      )}
    </section>
  );
}

function mostPlayedCategory(data: AccountGameInsightsData) {
  return data.timeControls
    .filter((item) => item.timeControl !== "all")
    .reduce(
      (mostPlayed, item) =>
        !mostPlayed || item.games > mostPlayed.games ? item : mostPlayed,
      null as TimeControlGameInsights | null,
    )?.timeControl ?? "all";
}

function ColorResults({
  label,
  record,
}: {
  label: string;
  record: TimeControlGameInsights["white"];
}) {
  const points = record.wins + record.draws * 0.5;
  const score = record.games
    ? Math.round((points / record.games) * 100)
    : 0;
  return (
    <div className="rounded-md bg-white/[0.025] p-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
          {label}
        </span>
        <span className="font-mono text-[12px] text-[var(--text-main)]">
          {score}% score
        </span>
      </div>
      <ResultBar
        wins={record.wins}
        draws={record.draws}
        losses={record.losses}
        total={record.games}
        className="mt-1.5"
      />
      <div className="mt-1.5 text-[12px] tabular-nums text-[var(--text-muted)]">
        {record.games.toLocaleString()} games · {record.wins}W {record.draws}D {record.losses}L
      </div>
    </div>
  );
}

function MonthlyForm({
  months,
}: {
  months: TimeControlGameInsights["monthlyResults"];
}) {
  return (
    <div>
      <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Monthly form
      </h4>
      {months.length > 0 ? (
        <div className="space-y-1.5">
          {months.map((month) => (
            <div key={month.month} className="grid grid-cols-[54px_minmax(0,1fr)_56px_52px] items-center gap-2">
              <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                {formatMonth(month.month)}
              </span>
              <ResultBar
                wins={month.wins}
                draws={month.draws}
                losses={month.losses}
                total={month.games}
                ariaLabel={`${month.month}: ${month.wins} wins, ${month.draws} draws, ${month.losses} losses`}
              />
              <span className="text-right text-[12px] tabular-nums text-[var(--text-muted)]">
                {month.games} games
              </span>
              <span
                className="text-right font-mono text-[12px] tabular-nums text-[var(--text-secondary)]"
                title="Rating after the last rated game of the month"
              >
                {formatRating(month.ratingAtEnd)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-[var(--text-muted)]">No dated games.</p>
      )}
    </div>
  );
}

function OpeningTable({
  title,
  openings,
}: {
  title: string;
  openings: TimeControlGameInsights["openings"];
}) {
  const [openingNames, setOpeningNames] = useState<
    Record<string, { exact: string | null; family: string | null }>
  >({});
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const withEco = openings
      .map((opening) => ({ ...opening, eco: openingEco(opening) }))
      .filter((opening): opening is OpeningWithEco => opening.eco !== null);
    if (withEco.length === 0) {
      setOpeningNames({});
      setLookupError(null);
      return;
    }

    setOpeningNames({});
    setLookupError(null);
    import("../../openings/openingCatalog")
      .then(async ({ findOpeningNameByEco, findOpeningNameFromPgn }) => {
        const names = await Promise.all(
          withEco.map(async (opening) => {
            const exact = await findOpeningNameFromPgn(opening.samplePgn, opening.eco);
            const family = exact
              ? null
              : await findOpeningNameByEco(opening.eco);
            return [openingKey(opening), { exact, family }] as const;
          }),
        );
        if (!cancelled) {
          setOpeningNames(Object.fromEntries(names));
          setLookupError(null);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setLookupError(
            reason instanceof Error ? reason.message : String(reason),
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [openings]);

  return (
    <div>
      <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {title}
      </h4>
      {lookupError && (
        <p role="status" className="mb-1 text-[12px] text-[var(--text-muted)]">
          Could not resolve ECO opening names: {lookupError}
        </p>
      )}
      {openings.length > 0 ? (
        <div>
          <div className="mb-2 grid grid-cols-[minmax(0,1fr)_44px_88px_44px] gap-2 text-[12px] text-[var(--text-faint)]">
            <span>Opening</span>
            <span className="text-right">Games</span>
            <span className="text-right">W / D / L</span>
            <span className="text-right">Score</span>
          </div>
          <div className="space-y-1">
          {openings.map((opening) => (
            <div
              key={openingKey(opening)}
              className="grid grid-cols-[minmax(0,1fr)_44px_88px_44px] items-center gap-2 text-[12px]"
              title={`${opening.wins} wins, ${opening.draws} draws, ${opening.losses} losses`}
            >
              <span className="truncate text-[var(--text-secondary)]">
                {formatOpeningName(opening, openingNames[openingKey(opening)])}
              </span>
              <span className="text-right font-mono tabular-nums text-[var(--text-muted)]">
                {opening.games}
              </span>
              <span className="text-right font-mono tabular-nums text-[var(--text-muted)]">
                {opening.wins}W {opening.draws}D {opening.losses}L
              </span>
              <span className="text-right font-mono tabular-nums text-[var(--text-secondary)]">
                {Math.round(
                  ((opening.wins + opening.draws / 2) / opening.games) * 100,
                )}%
              </span>
            </div>
          ))}
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-[var(--text-muted)]">Opening tags unavailable.</p>
      )}
    </div>
  );
}

function openingKey(opening: TimeControlGameInsights["openings"][number]) {
  return `${opening.name}\0${openingEco(opening) ?? ""}`;
}

function openingEco(opening: TimeControlGameInsights["openings"][number]) {
  const eco = opening.eco?.trim();
  if (eco && /^[A-E]\d{2}$/i.test(eco)) return eco.toUpperCase();
  return (
    opening.name.trim().match(/^\(?([A-E]\d{2})\)?$/i)?.[1]?.toUpperCase() ??
    null
  );
}

function formatOpeningName(
  opening: TimeControlGameInsights["openings"][number],
  resolved: { exact: string | null; family: string | null } | undefined,
) {
  if (resolved?.exact) return resolved.exact;
  const eco = openingEco(opening);
  if (eco) {
    const family = resolved?.family;
    const name = /^\(?[A-E]\d{2}\)?$/i.test(opening.name.trim())
      ? family ?? "Opening"
      : opening.name;
    return `${name} (${eco})`;
  }
  return opening.name;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md bg-white/[0.025] px-2 py-1.5">
      <div className="truncate text-[12px] text-[var(--text-muted)]">{label}</div>
      <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums text-[var(--text-main)]">
        {value}
      </div>
    </div>
  );
}

function formatRating(rating: number | null) {
  return rating === null ? "—" : rating.toLocaleString();
}

function formatSigned(value: number) {
  return `${value > 0 ? "+" : ""}${value.toLocaleString()}`;
}

function formatDecimal(value: number | null) {
  return value === null ? "—" : value.toFixed(1);
}

function formatSeconds(value: number | null) {
  return value === null ? "—" : `${Math.round(value)}s`;
}

function formatAccuracy(value: number | null) {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

function formatWinRate(item: ResultBreakdown) {
  if (item.games === 0) return "—";
  const wins = item.wins / item.games;
  const margin = 1.96 * Math.sqrt(Math.max(wins * (1 - wins), 0.0001) / item.games);
  return `${Math.round(wins * 100)}% ±${Math.round(margin * 100)}%`;
}

function formatDateRange(first: string | null, last: string | null) {
  if (!first && !last) return "—";
  if (!first || first === last) return first ?? last ?? "—";
  return `${first} – ${last}`;
}

function formatMonth(month: string) {
  const [year, value] = month.split("-");
  const monthNumber = Number(value);
  if (monthNumber < 1 || monthNumber > 12) return month;
  return new Intl.DateTimeFormat(undefined, { month: "short" }).format(
    new Date(Number(year), monthNumber - 1, 1),
  );
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason);
}
