import { Play, Square } from "lucide-react";
import EngineLines from "./EngineLines";
import EngineSearchSettings from "./EngineSearchSettings";
import type {
  EngineAnalysisPreferences,
  EngineProfile,
} from "./engineLibrary";
import type { EngineStatus } from "./useEngineSession";
import type { EngineAnalysisEvent } from "./types";
import type { MoveSequencePreview } from "../analysis/logic/movePreview";
import {
  useLiveEngineSnapshot,
  type EngineSlot,
} from "./liveEngineStore";
import { formatEngineScore } from "./score";

type Props = {
  label: string;
  profileId: string | null;
  profiles: EngineProfile[];
  engineName: string | null;
  status: EngineStatus;
  isRunning: boolean;
  eventsAvailable: boolean;
  error: string | null;
  slot: EngineSlot;
  fallbackLines?: EngineAnalysisEvent[];
  lineSource?: string;
  fen: string;
  color: string;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  onAddEngineVariation?: (moves: string[]) => string | null;
  disabled?: boolean;
  onAnalysisPreferencesChange: (
    preferences: EngineAnalysisPreferences,
  ) => void;
  onSelectProfile: (id: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
};

export default function EngineProfileCard({
  label,
  profileId,
  profiles,
  engineName,
  status,
  isRunning,
  eventsAvailable,
  error,
  slot,
  fallbackLines = [],
  lineSource,
  fen,
  color,
  onPreviewMoves,
  onAddEngineVariation,
  disabled = false,
  onAnalysisPreferencesChange,
  onSelectProfile,
  onConnect,
  onDisconnect,
}: Props) {
  const selectedProfile = profiles.find((profile) => profile.id === profileId);
  const preferences = selectedProfile?.analysisPreferences;

  return (
    <section
      className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-subtle)] p-2"
      style={{ borderLeftColor: color, borderLeftWidth: 3 }}
    >
      <header className="flex min-w-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {label}
          </h3>
          <p className="truncate text-xs font-semibold text-[var(--text-main)]">
            {engineName ?? profiles.find((profile) => profile.id === profileId)?.name ?? "Choose an engine"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <EngineLiveMetrics slot={slot} profileId={profileId} fen={fen} />
          {selectedProfile && preferences && (
            <EngineSearchSettings
              label={label}
              preferences={preferences}
              onPreferencesChange={onAnalysisPreferencesChange}
            />
          )}
          {isRunning ? (
            <button
              type="button"
              onClick={onDisconnect}
              aria-label={`Stop ${label}`}
              className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-[var(--border-medium)] px-2 text-[10px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
            >
              <Square size={10} />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              disabled={!profileId || !eventsAvailable}
              aria-label={`Start ${label}`}
              className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-[var(--accent-engine)]/40 bg-[var(--accent-engine-subtle)] px-2 text-[10px] font-semibold text-[var(--accent-engine)] transition hover:bg-[var(--accent-engine)]/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play size={10} />
              Start
            </button>
          )}
        </div>
      </header>

      <div className="flex gap-2">
        <select
          aria-label={`${label} profile`}
          value={profileId ?? ""}
          disabled={disabled || isRunning}
          onChange={(event) => onSelectProfile(event.target.value)}
          className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
        >
          <option value="">Select engine</option>
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" className="text-[9px] leading-relaxed text-[var(--accent-danger)]">
          {error}
        </p>
      )}
      <EngineProfileLines
        slot={slot}
        profileId={profileId}
        fen={fen}
        status={status}
        fallbackLines={fallbackLines}
        lineSource={lineSource}
        onAddEngineVariation={onAddEngineVariation}
        onPreviewMoves={onPreviewMoves}
      />
    </section>
  );
}

function EngineLiveMetrics({
  slot,
  profileId,
  fen,
}: {
  slot: EngineSlot;
  profileId: string | null;
  fen: string;
}) {
  const snapshot = useLiveEngineSnapshot(slot, profileId);
  const current =
    snapshot.engineId === profileId && snapshot.fen === fen;
  const line = current
    ? snapshot.analysisLines.find((item) => item.multiPv === 1) ??
      snapshot.analysisLines[0]
    : undefined;
  const analysis = current ? snapshot.boardAnalysis : null;
  const score = line?.score ?? analysis?.score;
  const depth = line?.depth ?? analysis?.depth;

  if (!score && depth == null && line?.nps == null) return null;

  return (
    <div className="flex items-center gap-1 font-mono text-[10px] tabular-nums">
      {score && (
        <span className="rounded border border-[var(--accent-engine)]/20 bg-[var(--accent-engine-subtle)] px-1.5 py-0.5 font-semibold text-[var(--accent-engine)]">
          {formatEngineScore(score)}
        </span>
      )}
      {depth != null && (
        <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-0.5 text-[var(--text-secondary)]">
          d{depth}
        </span>
      )}
      {line?.nps != null && (
        <span
          title={`${line.nps.toLocaleString()} nodes per second`}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1.5 py-0.5 text-[var(--text-muted)]"
        >
          {new Intl.NumberFormat(undefined, {
            notation: "compact",
            maximumFractionDigits: 1,
          }).format(line.nps)}{" "}
          NPS
        </span>
      )}
    </div>
  );
}

function EngineProfileLines({
  slot,
  profileId,
  fen,
  status,
  fallbackLines,
  lineSource,
  onAddEngineVariation,
  onPreviewMoves,
}: {
  slot: EngineSlot;
  profileId: string | null;
  fen: string;
  status: EngineStatus;
  fallbackLines: EngineAnalysisEvent[];
  lineSource?: string;
  onAddEngineVariation?: (moves: string[]) => string | null;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
}) {
  const snapshot = useLiveEngineSnapshot(slot, profileId);
  const liveLines =
    snapshot.engineId === profileId && snapshot.fen === fen
      ? snapshot.analysisLines
      : [];
  const lines = liveLines.length > 0 ? liveLines : fallbackLines;

  if (lines.length === 0) {
    return (
      <p className="text-[9px] text-[var(--text-muted)]">
        {status === "ready"
          ? "Waiting for analysis…"
          : "Engine lines appear here after analysis."}
      </p>
    );
  }

  return (
    <>
      {lineSource && liveLines.length === 0 && (
        <p className="text-[9px] font-medium text-[var(--text-muted)]">
          {lineSource} · saved best line
        </p>
      )}
      <EngineLines
        lines={lines}
        fen={fen}
        onAddLine={onAddEngineVariation}
        onPreviewMoves={onPreviewMoves}
      />
    </>
  );
}
