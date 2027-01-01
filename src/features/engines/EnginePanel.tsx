import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ENGINE_LIBRARY_CHANGED_EVENT,
  loadEngineLibrary,
  MAX_ACTIVE_ENGINE_LIMIT,
  saveEngineLibrary,
  type EngineAnalysisPreferences,
  type EngineLibrary,
  type EngineProfile,
  type UciOptionValue,
} from "./engineLibrary";
import type {
  EngineAnalysisEvent,
  EngineBoardAnalysis,
  EngineLogEntry,
} from "./types";
import EngineLogs from "./EngineLogs";
import NumberInput from "../../shared/NumberInput";
import { useEngineSession } from "./useEngineSession";
import EngineGameControls from "./EngineGameControls";
import EngineProfileCard from "./EngineProfileCard";
import {
  getLiveEngineSnapshot,
  subscribeToLiveEngine,
  type EngineSlot,
} from "./liveEngineStore";
import type { MoveSequencePreview } from "../analysis/logic/movePreview";
import type {
  EngineSearchClock,
  GameMode,
  TimeControl,
} from "./engineGameTypes";

export type { EngineBoardAnalysis, EngineScore } from "./types";
export type { GameMode, TimeControl } from "./engineGameTypes";

type EnginePanelView = "engine" | "play";
const EMPTY_UCI_OPTIONS: UciOptionValue[] = [];

function getErrorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function getAnalysisContextKey(
  slot: "primary" | "comparison",
  profile: EngineProfile | null | undefined,
  preferences: EngineAnalysisPreferences,
): string {
  return JSON.stringify({
    slot,
    profileId: profile?.id,
    executablePath: profile?.executablePath,
    threads: profile?.threads,
    hashMb: profile?.hashMb,
    uciOptions: profile?.uciOptions,
    optionValues: profile?.optionValues,
    preferences,
  });
}

export default function EnginePanel({
  fen,
  reviewEngineLine,
  activeTool = "engine",
  onBoardAnalysisChange,
  onAnalysisLinesChange,
  playColor = null,
  gameMode = null,
  engineClock = null,
  gameDepthLimit = null,
  gameNodeLimit = null,
  engineGameOptions = EMPTY_UCI_OPTIONS,
  onEnginePlayMove,
  onStartGame,
  onEndGame,
  onPreviewMoves,
  onAddEngineVariation,
  gameActive = false,
  engineLogs,
  engineLogsError,
  onClearEngineLogs,
  engineArrowColors,
}: {
  fen: string;
  reviewEngineLine: EngineAnalysisEvent | null;
  activeTool?: EnginePanelView;
  engineLogs: EngineLogEntry[];
  engineLogsError: string | null;
  onClearEngineLogs: () => void;
  engineArrowColors: { primary: string; comparison: string };
  onBoardAnalysisChange?: (analysis: EngineBoardAnalysis | null) => void;
  onAnalysisLinesChange?: (
    fen: string,
    lines: EngineAnalysisEvent[],
    engine: EngineSlot,
    engineId?: string,
  ) => void;
  playColor?: "w" | "b" | null;
  gameMode?: GameMode | null;
  engineClock?: EngineSearchClock | null;
  gameDepthLimit?: number | null;
  gameNodeLimit?: number | null;
  engineGameOptions?: UciOptionValue[];
  onEnginePlayMove?: (uciMove: string) => void;
  onStartGame?: (
    mode: GameMode,
    playerColor: "w" | "b",
    timeControl: TimeControl,
    engineDepthLimit: number | null,
    engineNodeLimit: number | null,
    strengthOptions: UciOptionValue[],
    whiteName?: string,
    blackName?: string,
  ) => void;
  onEndGame: () => void;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  onAddEngineVariation?: (moves: string[]) => string | null;
  gameActive?: boolean;
}) {
  const [library, setLibrary] = useState<EngineLibrary>(loadEngineLibrary);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [primaryIsWhite, setPrimaryIsWhite] = useState(true);
  const [additionalRunningIds, setAdditionalRunningIds] = useState<string[]>([]);
  const { depth, multiPv, searchMode, timeLimitMs, nodeLimit } =
    library.analysisPreferences;
  const selectedProfile = library.profiles.find(
    (profile) => profile.id === library.selectedProfileId,
  );
  const comparisonProfile =
    library.profiles.find(
      (profile) => profile.id === library.comparisonProfileId,
    ) ?? null;
  const gameStrengthOptions = useMemo(
    () =>
      (selectedProfile?.uciOptions ?? [])
        .filter(
          (option) =>
            /skill|strength|elo|difficulty|weak|limitstrength/i.test(
              option.name,
            ) &&
            ["check", "spin", "combo"].includes(option.kind),
        )
        .flatMap((spec) => {
          const value =
            selectedProfile?.optionValues[spec.name] ??
            spec.defaultValue ??
            (spec.kind === "check"
              ? "false"
              : spec.kind === "spin"
                ? (spec.min?.toString() ?? null)
                : spec.choices[0] ?? null);
          return value === null ? [] : [{ spec, value }];
        }),
    [selectedProfile],
  );
  const primaryPreferences =
    selectedProfile?.analysisPreferences ?? library.analysisPreferences;
  const comparisonPreferences =
    comparisonProfile?.analysisPreferences ?? library.analysisPreferences;
  const primaryAnalysisContextKey = getAnalysisContextKey(
    "primary",
    selectedProfile,
    primaryPreferences,
  );
  const comparisonAnalysisContextKey = getAnalysisContextKey(
    "comparison",
    comparisonProfile,
    comparisonPreferences,
  );
  const primarySession = useEngineSession({
    profile: selectedProfile ?? null,
    fen,
    depth: primaryPreferences.depth,
    multiPv: primaryPreferences.multiPv,
    timeLimitMs:
      primaryPreferences.searchMode === "time"
        ? primaryPreferences.timeLimitMs
        : 0,
    nodeLimit:
      primaryPreferences.searchMode === "nodes"
        ? primaryPreferences.nodeLimit
        : null,
    infinite: primaryPreferences.searchMode === "infinite",
    maxActiveEngines: library.maxActiveEngines,
    slot: "primary",
    isPrimary: true,
    engineSide: primaryIsWhite ? "w" : "b",
    playColor,
    gameMode,
    engineClock,
    gameDepthLimit,
    gameNodeLimit,
    gameUciOptions: engineGameOptions,
    onEnginePlayMove,
  });
  const comparisonSession = useEngineSession({
    profile: comparisonProfile,
    fen,
    depth: comparisonPreferences.depth,
    multiPv: comparisonPreferences.multiPv,
    timeLimitMs:
      comparisonPreferences.searchMode === "time"
        ? comparisonPreferences.timeLimitMs
        : 0,
    nodeLimit:
      comparisonPreferences.searchMode === "nodes"
        ? comparisonPreferences.nodeLimit
        : null,
    infinite: comparisonPreferences.searchMode === "infinite",
    maxActiveEngines: library.maxActiveEngines,
    slot: "comparison",
    isPrimary: false,
    engineSide: primaryIsWhite ? "b" : "w",
    playColor,
    gameMode,
    engineClock,
    gameDepthLimit,
    gameNodeLimit,
    gameUciOptions: EMPTY_UCI_OPTIONS,
    onEnginePlayMove,
  });
  useEffect(() => {
    let previousAnalysisKey: string | null = null;
    const publishAnalysis = () => {
      const primary = getLiveEngineSnapshot("primary");
      const comparison = getLiveEngineSnapshot("comparison");
      const source = primary.fen === fen && primary.boardAnalysis?.score
        ? "primary"
        : comparison.fen === fen && comparison.boardAnalysis?.score
          ? "comparison"
          : primary.fen === fen && primary.boardAnalysis
            ? "primary"
            : comparison.fen === fen && comparison.boardAnalysis
              ? "comparison"
              : null;
      const analysis =
        source === "primary"
          ? primary.boardAnalysis
          : source === "comparison"
            ? comparison.boardAnalysis
            : null;
      const sourceKey =
        source === "primary"
          ? `${source}:${primary.engineId ?? ""}:${primaryAnalysisContextKey}`
          : source === "comparison"
            ? `${source}:${comparison.engineId ?? ""}:${comparisonAnalysisContextKey}`
            : null;
      const secondLine = analysis?.principalVariations.find(
        (line) => line.multiPv === 2,
      );
      const analysisKey = analysis
        ? [
            sourceKey,
            analysis.fen,
            analysis.searchId,
            analysis.isSearching,
            analysis.depth,
            analysis.score?.kind,
            analysis.score?.value,
            analysis.bestMove,
            secondLine?.firstMove,
            secondLine?.score?.kind,
            secondLine?.score?.value,
          ].join(":")
        : `${fen}:empty`;
      if (analysisKey === previousAnalysisKey) return;
      previousAnalysisKey = analysisKey;
      onBoardAnalysisChange?.(
        analysis && sourceKey ? { ...analysis, sourceKey } : null,
      );
    };

    publishAnalysis();
    const unsubscribePrimary = subscribeToLiveEngine(
      "primary",
      publishAnalysis,
    );
    const unsubscribeComparison = subscribeToLiveEngine(
      "comparison",
      publishAnalysis,
    );
    return () => {
      unsubscribePrimary();
      unsubscribeComparison();
    };
  }, [
    comparisonAnalysisContextKey,
    fen,
    onBoardAnalysisChange,
    primaryAnalysisContextKey,
  ]);

  useEffect(() => {
    const subscribeLines = (
      slot: EngineSlot,
      engineId: string | undefined,
    ) => {
      const publishLines = () => {
        const snapshot = getLiveEngineSnapshot(
          slot,
          slot === "additional" ? engineId : undefined,
        );
        onAnalysisLinesChange?.(
          snapshot.fen || fen,
          snapshot.analysisLines,
          slot,
          snapshot.engineId ?? engineId,
        );
      };
      publishLines();
      return subscribeToLiveEngine(
        slot,
        publishLines,
        slot === "additional" ? engineId : undefined,
      );
    };

    const unsubscribePrimary = subscribeLines(
      "primary",
      selectedProfile?.id,
    );
    const unsubscribeComparison = subscribeLines(
      "comparison",
      comparisonProfile?.id ?? undefined,
    );
    return () => {
      unsubscribePrimary();
      unsubscribeComparison();
    };
  }, [
    comparisonProfile?.id,
    fen,
    onAnalysisLinesChange,
    selectedProfile?.id,
  ]);

  useEffect(() => {
    const refreshLibrary = () => setLibrary(loadEngineLibrary());
    window.addEventListener(ENGINE_LIBRARY_CHANGED_EVENT, refreshLibrary);
    window.addEventListener("storage", refreshLibrary);
    return () => {
      window.removeEventListener(ENGINE_LIBRARY_CHANGED_EVENT, refreshLibrary);
      window.removeEventListener("storage", refreshLibrary);
    };
  }, []);

  function updateLibrary(updated: EngineLibrary, failureMessage: string) {
    try {
      saveEngineLibrary(updated);
      setLibrary(updated);
      setPanelError(null);
    } catch (reason) {
      setPanelError(`${failureMessage}: ${getErrorMessage(reason)}`);
    }
  }

  function updateAnalysisPreference<
    Key extends keyof EngineAnalysisPreferences,
  >(key: Key, value: EngineAnalysisPreferences[Key]) {
    updateLibrary(
      {
        ...library,
        analysisPreferences: {
          ...library.analysisPreferences,
          [key]: value,
        },
      },
      "Could not save engine analysis settings",
    );
  }

  function updateProfileAnalysisPreferences(
    profileId: string,
    preferences: EngineAnalysisPreferences,
  ) {
    updateLibrary(
      {
        ...library,
        profiles: library.profiles.map((profile) =>
          profile.id === profileId
            ? { ...profile, analysisPreferences: preferences }
            : profile,
        ),
      },
      "Could not save engine analysis settings",
    );
  }

  function selectProfile(id: string) {
    const profile = library.profiles.find((item) => item.id === id);
    updateLibrary(
      {
        ...library,
        selectedProfileId: profile?.id ?? null,
        comparisonProfileId:
          library.comparisonProfileId === profile?.id
            ? null
            : library.comparisonProfileId,
        additionalProfileIds: library.additionalProfileIds.filter(
          (profileId) => profileId !== profile?.id,
        ),
      },
      "Could not save engine selection",
    );
  }

  function selectComparisonProfile(id: string) {
    updateLibrary(
      {
        ...library,
        comparisonProfileId:
          id && id !== library.selectedProfileId ? id : null,
        additionalProfileIds: library.additionalProfileIds.filter(
          (profileId) => profileId !== id,
        ),
      },
      "Could not save second engine selection",
    );
  }

  const primaryIsConnected = primarySession.status === "ready";
  const comparisonIsConnected = comparisonSession.status === "ready";
  const onAdditionalRunningChange = useCallback(
    (profileId: string, isRunning: boolean) => {
      setAdditionalRunningIds((current) => {
        if (isRunning) {
          return current.includes(profileId) ? current : [...current, profileId];
        }
        return current.filter((id) => id !== profileId);
      });
    },
    [],
  );
  const primaryFallbackLines =
    !primarySession.isRunning && reviewEngineLine ? [reviewEngineLine] : [];
  const playControls = (
    <div className={activeTool === "play" ? "" : "hidden"}>
      <EngineGameControls
        connected={primaryIsConnected}
        comparisonConnected={comparisonIsConnected}
        primaryEngineName={selectedProfile?.name ?? "Engine 1"}
        comparisonEngineName={comparisonProfile?.name ?? null}
        defaultSearchMode={
          selectedProfile?.analysisPreferences.searchMode === "nodes" ||
            (!selectedProfile && searchMode === "nodes")
            ? "nodes"
            : "depth"
        }
        defaultNodeLimit={
          selectedProfile?.analysisPreferences.searchMode === "nodes"
            ? selectedProfile.analysisPreferences.nodeLimit
            : nodeLimit
        }
        strengthOptions={gameStrengthOptions}
        primaryIsWhite={primaryIsWhite}
        onPrimaryIsWhiteChange={setPrimaryIsWhite}
        gameActive={gameActive}
        preferredSide={playColor}
        onEndGame={onEndGame}
        onStartGame={onStartGame}
      />
    </div>
  );

  const occupiedProfileIds = new Set(
    [
      library.selectedProfileId,
      library.comparisonProfileId,
      ...library.additionalProfileIds,
    ].filter((id): id is string => id !== null),
  );
  const availableAdditionalProfiles = library.profiles.filter(
    (profile) => !occupiedProfileIds.has(profile.id),
  );

  function addEngine(profileId: string) {
    if (!profileId) return;
    if (!library.selectedProfileId) {
      updateLibrary(
        { ...library, selectedProfileId: profileId },
        "Could not add engine",
      );
      return;
    }
    if (!library.comparisonProfileId) {
      updateLibrary(
        { ...library, comparisonProfileId: profileId },
        "Could not add engine",
      );
      return;
    }
    updateLibrary(
      {
        ...library,
        additionalProfileIds: [...library.additionalProfileIds, profileId],
      },
      "Could not add engine",
    );
  }

  return (
    <div className="space-y-2.5">
      {playControls}
      <header className="flex items-center justify-between">
        <span className="text-[10px] text-[var(--text-muted)]">
          {Number(primarySession.isRunning) +
            Number(comparisonSession.isRunning) +
            additionalRunningIds.length}{" "}
          running
        </span>
      </header>

      {library.selectedProfileId && (
        <EngineProfileCard
          label={gameMode === "engineEngine" ? (primaryIsWhite ? "White" : "Black") : "Engine 1"}
          profileId={library.selectedProfileId}
          profiles={library.profiles.filter(
            (profile) =>
              profile.id !== library.comparisonProfileId &&
              !library.additionalProfileIds.includes(profile.id),
          )}
          engineName={primarySession.engineName}
          status={primarySession.status}
          isRunning={primarySession.isRunning}
          eventsAvailable={primarySession.eventsAvailable}
          error={primarySession.error}
          slot="primary"
          fallbackLines={primaryFallbackLines}
          lineSource={primaryFallbackLines.length > 0 ? "Game review" : undefined}
          fen={fen}
          color={engineArrowColors.primary}
          onPreviewMoves={onPreviewMoves}
          onAddEngineVariation={onAddEngineVariation}
          disabled={primarySession.isRunning}
          onAnalysisPreferencesChange={(preferences) => {
            if (selectedProfile) {
              updateProfileAnalysisPreferences(selectedProfile.id, preferences);
            }
          }}
          onSelectProfile={selectProfile}
          onConnect={() => void primarySession.connect()}
          onDisconnect={() => void primarySession.disconnect()}
        />
      )}

      {library.comparisonProfileId && (
        <EngineProfileCard
          label={gameMode === "engineEngine" ? (primaryIsWhite ? "Black" : "White") : "Engine 2"}
          profileId={library.comparisonProfileId}
          profiles={library.profiles.filter(
            (profile) =>
              profile.id !== library.selectedProfileId &&
              !library.additionalProfileIds.includes(profile.id),
          )}
          engineName={comparisonSession.engineName}
          status={comparisonSession.status}
          isRunning={comparisonSession.isRunning}
          eventsAvailable={comparisonSession.eventsAvailable}
          error={comparisonSession.error}
          slot="comparison"
          fen={fen}
          color={engineArrowColors.comparison}
          onPreviewMoves={onPreviewMoves}
          onAddEngineVariation={onAddEngineVariation}
          disabled={comparisonSession.isRunning}
          onAnalysisPreferencesChange={(preferences) => {
            if (comparisonProfile) {
              updateProfileAnalysisPreferences(
                comparisonProfile.id,
                preferences,
              );
            }
          }}
          onSelectProfile={selectComparisonProfile}
          onConnect={() => void comparisonSession.connect()}
          onDisconnect={() => void comparisonSession.disconnect()}
        />
      )}

      {panelError && (
        <p role="alert" className="text-[10px] text-[var(--accent-danger)]">
          {panelError}
        </p>
      )}

      {library.additionalProfileIds.map((profileId, index) => {
        const profile = library.profiles.find((item) => item.id === profileId);
        if (!profile) return null;
        const extraOccupiedIds = new Set(
          [
            library.selectedProfileId,
            library.comparisonProfileId,
            ...library.additionalProfileIds.filter((id) => id !== profileId),
          ].filter((id): id is string => id !== null),
        );
        return (
          <AdditionalEngineSession
            key={profileId}
            label={`Engine ${index + 3}`}
            profile={profile}
            profiles={library.profiles.filter(
              (item) => !extraOccupiedIds.has(item.id),
            )}
            fen={fen}
            maxActiveEngines={library.maxActiveEngines}
            onAnalysisLinesChange={onAnalysisLinesChange}
            onAnalysisPreferencesChange={updateProfileAnalysisPreferences}
            color={["#a78bfa", "#34d399", "#fb7185", "#fbbf24"][index % 4]}
            onSelectProfile={(nextId) =>
              updateLibrary(
                {
                  ...library,
                  additionalProfileIds: library.additionalProfileIds.map(
                    (id) => (id === profileId ? nextId : id),
                  ),
                },
                "Could not save additional engine selection",
              )
            }
            onRemove={async () => {
              updateLibrary(
                {
                  ...library,
                  additionalProfileIds: library.additionalProfileIds.filter(
                    (id) => id !== profileId,
                  ),
                },
                "Could not remove additional engine",
              );
            }}
            onRunningChange={onAdditionalRunningChange}
            onPreviewMoves={onPreviewMoves}
            onAddEngineVariation={onAddEngineVariation}
          />
        );
      })}
      {availableAdditionalProfiles.length > 0 &&
        occupiedProfileIds.size < MAX_ACTIVE_ENGINE_LIMIT && (
          <label className="block text-[10px] font-medium text-[var(--text-secondary)]">
            Add engine
            <select
              aria-label="Add engine"
              value=""
              onChange={(event) => addEngine(event.target.value)}
              className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
            >
              <option value="">Choose an engine</option>
              {availableAdditionalProfiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name}
                </option>
              ))}
            </select>
          </label>
        )}
      {library.profiles.length === 0 && (
        <p className="text-[10px] text-[var(--text-muted)]">
          Add an engine profile in Settings to begin.
        </p>
      )}

      <details className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card-subtle)]">
        <summary className="cursor-pointer px-3 py-2.5 text-[11px] font-semibold text-[var(--text-main)]">
          New engine defaults & logs
        </summary>
        <div className="space-y-2 border-t border-[var(--border-subtle)] p-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] font-medium text-[var(--text-secondary)]">
              New engine search mode
              <select
                aria-label="New engine search mode"
                value={searchMode}
                onChange={(event) =>
                  updateAnalysisPreference(
                    "searchMode",
                    event.target.value as
                      | "depth"
                      | "time"
                      | "nodes"
                      | "infinite",
                  )
                }
                className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
              >
                <option value="depth">Depth</option>
                <option value="time">Time</option>
                <option value="nodes">Nodes</option>
                <option value="infinite">Infinite</option>
              </select>
            </label>
            <label className="text-[10px] font-medium text-[var(--text-secondary)]">
              New engine lines / Multi-PV
              <NumberInput
                label="New engine Multi-PV lines"
                value={multiPv}
                min={1}
                max={255}
                onChange={(value) =>
                  updateAnalysisPreference("multiPv", value)
                }
                className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
              />
            </label>
            {searchMode === "depth" && (
              <label className="col-span-2 text-[10px] font-medium text-[var(--text-secondary)]">
                New engine depth
                <NumberInput
                  label="New engine analysis depth"
                  value={depth}
                  min={1}
                  max={255}
                  onChange={(value) => updateAnalysisPreference("depth", value)}
                  className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
                />
              </label>
            )}
            {searchMode === "time" && (
              <label className="col-span-2 text-[10px] font-medium text-[var(--text-secondary)]">
                New engine time per position (ms)
                <NumberInput
                  label="New engine analysis time per position"
                  value={timeLimitMs}
                  min={1}
                  max={65535}
                  step={50}
                  onChange={(value) =>
                    updateAnalysisPreference("timeLimitMs", value)
                  }
                  className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
                />
              </label>
            )}
            {searchMode === "nodes" && (
              <label className="col-span-2 text-[10px] font-medium text-[var(--text-secondary)]">
                New engine node limit
                <NumberInput
                  label="New engine node limit"
                  value={nodeLimit}
                  min={1}
                  max={Number.MAX_SAFE_INTEGER}
                  step={1}
                  onChange={(value) =>
                    updateAnalysisPreference("nodeLimit", value)
                  }
                  className="mt-1 h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-[10px] text-[var(--text-main)]"
                />
              </label>
            )}
            {searchMode === "infinite" && (
              <p className="col-span-2 self-center text-[10px] text-[var(--text-muted)]">
                Keeps running until the position changes or you stop it.
              </p>
            )}
          </div>

          <EngineLogs
            logs={engineLogs}
            error={engineLogsError}
            onClear={onClearEngineLogs}
          />
        </div>
      </details>
    </div>
  );
}

function AdditionalEngineSession({
  label,
  profile,
  profiles,
  fen,
  maxActiveEngines,
  onAnalysisLinesChange,
  onAnalysisPreferencesChange,
  color,
  onSelectProfile,
  onRemove,
  onRunningChange,
  onPreviewMoves,
  onAddEngineVariation,
}: {
  label: string;
  profile: EngineProfile;
  profiles: EngineProfile[];
  fen: string;
  maxActiveEngines: number;
  onAnalysisLinesChange?: (
    fen: string,
    lines: EngineAnalysisEvent[],
    engine: EngineSlot,
    engineId?: string,
  ) => void;
  onAnalysisPreferencesChange: (
    profileId: string,
    preferences: EngineAnalysisPreferences,
  ) => void;
  color: string;
  onSelectProfile: (id: string) => void;
  onRemove: () => void;
  onRunningChange: (profileId: string, isRunning: boolean) => void;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  onAddEngineVariation?: (moves: string[]) => string | null;
}) {
  const session = useEngineSession({
    profile,
    fen,
    slot: "additional",
    depth: profile.analysisPreferences.depth,
    multiPv: profile.analysisPreferences.multiPv,
    timeLimitMs:
      profile.analysisPreferences.searchMode === "time"
        ? profile.analysisPreferences.timeLimitMs
        : 0,
    nodeLimit:
      profile.analysisPreferences.searchMode === "nodes"
        ? profile.analysisPreferences.nodeLimit
        : null,
    infinite: profile.analysisPreferences.searchMode === "infinite",
    maxActiveEngines,
    isPrimary: false,
    engineSide: "w",
    playColor: null,
    gameMode: null,
    engineClock: null,
    gameDepthLimit: null,
    gameNodeLimit: null,
    gameUciOptions: EMPTY_UCI_OPTIONS,
  });

  useEffect(() => {
    onRunningChange(profile.id, session.isRunning);
    return () => onRunningChange(profile.id, false);
  }, [onRunningChange, profile.id, session.isRunning]);

  useEffect(() => {
    const publishLines = () => {
      const snapshot = getLiveEngineSnapshot("additional", profile.id);
      onAnalysisLinesChange?.(
        snapshot.fen || fen,
        snapshot.analysisLines,
        "additional",
        snapshot.engineId ?? profile.id,
      );
    };
    publishLines();
    return subscribeToLiveEngine("additional", publishLines, profile.id);
  }, [fen, onAnalysisLinesChange, profile.id]);

  return (
    <div className="space-y-1">
      <EngineProfileCard
        label={label}
        profileId={profile.id}
        profiles={profiles}
        engineName={session.engineName}
        status={session.status}
        isRunning={session.isRunning}
        eventsAvailable={session.eventsAvailable}
        error={session.error}
        slot="additional"
        fen={fen}
        color={color}
        onPreviewMoves={onPreviewMoves}
        onAddEngineVariation={onAddEngineVariation}
        disabled={session.isRunning}
        onAnalysisPreferencesChange={(preferences) =>
          onAnalysisPreferencesChange(profile.id, preferences)
        }
        onSelectProfile={onSelectProfile}
        onConnect={() => void session.connect()}
        onDisconnect={() => void session.disconnect()}
      />
      <button
        type="button"
        disabled={session.isRunning}
        onClick={onRemove}
        className="ml-auto block rounded px-2 py-1 text-[9px] text-[var(--text-muted)] hover:text-[var(--accent-danger)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        Remove engine
      </button>
    </div>
  );
}
