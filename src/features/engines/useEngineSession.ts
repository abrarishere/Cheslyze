import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  getProfileUciOptionValues,
  type UciOptionValue,
  type EngineProfile,
} from "./engineLibrary";
import type {
  EngineAnalysisEvent,
  EngineBoardAnalysis,
} from "./types";
import {
  publishLiveEngineSnapshot,
  type EngineSlot,
} from "./liveEngineStore";
import {
  isEnginePlayingTurn,
  type EngineSearchClock,
} from "./engineGameTypes";

const ANALYSIS_UI_UPDATE_INTERVAL_MS = 50;
const ANALYSIS_POSITION_CHANGE_DEBOUNCE_MS = 120;

function isStockfishEngine(profile: EngineProfile, engineName: string | null) {
  return /stockfish/i.test(
    [engineName, profile.name, profile.executablePath].filter(Boolean).join(" "),
  );
}

export type EngineStatus =
  | "idle"
  | "starting"
  | "ready"
  | "stopping"
  | "stopped"
  | "error";

type EngineStatusEvent = {
  engineId: string;
  status: EngineStatus;
  engineName: string | null;
  message: string | null;
};

type Props = {
  profile: EngineProfile | null;
  fen: string;
  depth: number;
  multiPv: number;
  timeLimitMs: number;
  nodeLimit: number | null;
  infinite: boolean;
  maxActiveEngines: number;
  slot: EngineSlot;
  isPrimary: boolean;
  engineSide: "w" | "b";
  playColor: "w" | "b" | null;
  gameMode: "human" | "engine" | "engineEngine" | null;
  engineClock: EngineSearchClock | null;
  gameDepthLimit: number | null;
  gameNodeLimit: number | null;
  gameUciOptions: UciOptionValue[];
  onEnginePlayMove?: (uciMove: string) => void;
};

export function useEngineSession({
  profile,
  fen,
  depth,
  multiPv,
  timeLimitMs,
  nodeLimit,
  infinite,
  maxActiveEngines,
  slot,
  isPrimary,
  engineSide,
  playColor,
  gameMode,
  engineClock,
  gameDepthLimit,
  gameNodeLimit,
  gameUciOptions,
  onEnginePlayMove,
}: Props) {
  const [status, setStatus] = useState<EngineStatus>("idle");
  const [sessionActive, setSessionActive] = useState(false);
  const [engineName, setEngineName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [eventsAvailable, setEventsAvailable] = useState(false);
  const searchId = useRef(0);
  const enginePlaySearchId = useRef<number | null>(null);
  const enginePlaySearchFen = useRef<string | null>(null);
  const sessionId = useRef<string | null>(null);
  const analysisByRank = useRef(new Map<number, EngineAnalysisEvent>());
  const analysisLines = useRef<EngineAnalysisEvent[]>([]);
  const boardAnalysis = useRef<EngineBoardAnalysis | null>(null);
  const evaluationsByFen = useRef(
    new Map<string, EngineBoardAnalysis["score"]>(),
  );
  const profileId = useRef(profile?.id ?? null);
  const previousProfileId = useRef(profile?.id ?? null);
  const currentFen = useRef(fen);
  const previousSearchFen = useRef<string | null>(null);
  const mounted = useRef(true);
  const startPending = useRef(false);
  const playColorRef = useRef(playColor);
  const engineSideRef = useRef(engineSide);
  const gameModeRef = useRef(gameMode);
  const engineClockRef = useRef(engineClock);
  const onEnginePlayMoveRef = useRef(onEnginePlayMove);

  if (
    gameModeRef.current !== gameMode ||
    (enginePlaySearchFen.current !== null &&
      enginePlaySearchFen.current !== fen)
  ) {
    enginePlaySearchId.current = null;
    enginePlaySearchFen.current = null;
  }
  currentFen.current = fen;
  profileId.current = profile?.id ?? null;
  engineSideRef.current = engineSide;
  playColorRef.current = playColor;
  gameModeRef.current = gameMode;
  engineClockRef.current = engineClock;
  onEnginePlayMoveRef.current = onEnginePlayMove;

  function publishTelemetry() {
    publishLiveEngineSnapshot(slot, {
      engineId: profileId.current,
      fen: currentFen.current,
      analysisLines: analysisLines.current,
      boardAnalysis: boardAnalysis.current,
    }, profileId.current);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      publishLiveEngineSnapshot(slot, {
        engineId: null,
        fen: currentFen.current,
        analysisLines: [],
        boardAnalysis: null,
      }, profileId.current);
      const activeId = sessionId.current;
      if (!activeId || startPending.current) return;
      void invoke("engine_shutdown", { engineId: activeId }).catch(
        (reason: unknown) => {
          console.error(
            `Could not stop engine session ${activeId} after its panel closed:`,
            reason,
          );
        },
      );
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlistenStatus: UnlistenFn | undefined;
    let unlistenAnalysis: UnlistenFn | undefined;
    const pendingAnalysisByRank = new Map<number, EngineAnalysisEvent>();
    let analysisTimer: number | null = null;

    function processAnalysis(
      payload: EngineAnalysisEvent,
      publish = true,
    ) {
      if (
        payload.engineId !== sessionId.current ||
        payload.searchId !== searchId.current
      ) {
        return;
      }

      const sideToMove = currentFen.current.split(/\s+/)[1];
      const engineIsPlayingThisTurn = isEnginePlayingTurn(
        gameModeRef.current,
        sideToMove,
        engineSideRef.current,
        isPrimary,
        playColorRef.current,
      );
      if (payload.bestMove) {
        const bestMove = payload.bestMove;
        if (bestMove === "(none)" || bestMove === "0000") return;
        if (
          engineIsPlayingThisTurn &&
          enginePlaySearchId.current === payload.searchId &&
          enginePlaySearchFen.current === currentFen.current
        ) {
          onEnginePlayMoveRef.current?.(bestMove);
        }
        const finalMainLine = analysisByRank.current.get(1);
        const score =
          finalMainLine?.score ??
          evaluationsByFen.current.get(currentFen.current) ??
          null;
        if (score) evaluationsByFen.current.set(currentFen.current, score);
        const principalVariations = [...analysisByRank.current.values()]
          .sort((left, right) => (left.multiPv ?? 1) - (right.multiPv ?? 1))
          .flatMap((line) => {
            const firstMove = line.pv[0];
            return firstMove
              ? [{
                  multiPv: line.multiPv ?? 1,
                  firstMove,
                  score: line.score,
                }]
              : [];
          });
        const current = boardAnalysis.current;
        boardAnalysis.current = {
          fen: currentFen.current,
          searchId: payload.searchId,
          depth:
            finalMainLine?.depth ??
            (current?.searchId === payload.searchId ? current.depth : null),
          score,
          bestMove,
          principalVariations:
            principalVariations.length > 0
              ? principalVariations
              : [{ multiPv: 1, firstMove: bestMove }],
          isSearching: false,
        };
        if (publish) publishTelemetry();
        return;
      }
      if (payload.multiPv === null) return;

      if (
        payload.pv.length > 0 ||
        !analysisByRank.current.has(payload.multiPv)
      ) {
        analysisByRank.current.set(payload.multiPv, payload);
      }
      const orderedLines = [...analysisByRank.current.values()].sort(
        (left, right) => (left.multiPv ?? 1) - (right.multiPv ?? 1),
      );
      const principalVariations = orderedLines.flatMap((line) => {
        const firstMove = line.pv[0];
        return firstMove
          ? [{
              multiPv: line.multiPv ?? 1,
              firstMove,
              score: line.score,
            }]
          : [];
      });
      if (payload.multiPv === 1 && payload.score) {
        evaluationsByFen.current.set(currentFen.current, payload.score);
      }
      analysisLines.current = orderedLines;
      const current = boardAnalysis.current;
      boardAnalysis.current = {
        fen: currentFen.current,
        searchId: payload.searchId,
        depth: engineIsPlayingThisTurn
          ? current?.searchId === payload.searchId
            ? current.depth
            : null
          : payload.multiPv === 1
            ? payload.depth
            : current?.searchId === payload.searchId
              ? current.depth
              : null,
        score: engineIsPlayingThisTurn
          ? current?.searchId === payload.searchId
            ? current.score
            : evaluationsByFen.current.get(currentFen.current) ?? null
          : payload.multiPv === 1
            ? payload.score
            : current?.searchId === payload.searchId
              ? current.score
              : null,
        bestMove:
          principalVariations.find((line) => line.multiPv === 1)?.firstMove ??
          (current?.searchId === payload.searchId ? current.bestMove : null),
        principalVariations,
        isSearching: true,
      };
      if (publish) publishTelemetry();
    }

    function flushPendingAnalysis() {
      analysisTimer = null;
      const pending = [...pendingAnalysisByRank.values()];
      pendingAnalysisByRank.clear();
      for (const payload of pending) processAnalysis(payload, false);
      if (pending.length > 0) publishTelemetry();
    }

    async function subscribe() {
      if (!isTauri()) {
        setError("Engine controls are available in the Tauri desktop app.");
        return;
      }

      try {
        unlistenStatus = await listen<EngineStatusEvent>(
          "engine-status",
          ({ payload }) => {
            if (payload.engineId !== sessionId.current) return;
            setStatus(payload.status);
            setEngineName(payload.engineName);
            if (payload.status === "stopped") setSessionActive(false);
            setError(payload.status === "error" ? payload.message : null);
          },
        );
        unlistenAnalysis = await listen<EngineAnalysisEvent>(
          "engine-analysis",
          ({ payload }) => {
            if (
              payload.engineId !== sessionId.current ||
              payload.searchId !== searchId.current
            ) {
              return;
            }
            if (payload.bestMove) {
              if (analysisTimer !== null) {
                window.clearTimeout(analysisTimer);
                analysisTimer = null;
              }
              flushPendingAnalysis();
              processAnalysis(payload);
              return;
            }
            if (payload.multiPv === null) return;
            pendingAnalysisByRank.set(payload.multiPv, payload);
            if (analysisTimer === null) {
              analysisTimer = window.setTimeout(
                flushPendingAnalysis,
                ANALYSIS_UI_UPDATE_INTERVAL_MS,
              );
            }
          },
        );
        if (disposed) {
          unlistenStatus();
          unlistenAnalysis();
          return;
        }
        setEventsAvailable(true);
      } catch (reason) {
        unlistenStatus?.();
        unlistenAnalysis?.();
        if (!disposed) {
          setError(
            `Could not connect to native engine events: ${errorMessage(reason)}`,
          );
        }
      }
    }

    void subscribe();
    return () => {
      disposed = true;
      if (analysisTimer !== null) {
        window.clearTimeout(analysisTimer);
      }
      pendingAnalysisByRank.clear();
      unlistenStatus?.();
      unlistenAnalysis?.();
    };
  }, [isPrimary]);

  useEffect(() => {
    if (previousProfileId.current !== profile?.id) {
      publishLiveEngineSnapshot(
        slot,
        {
          engineId: null,
          fen: currentFen.current,
          analysisLines: [],
          boardAnalysis: null,
        },
        previousProfileId.current,
      );
      previousProfileId.current = profile?.id ?? null;
    }
    searchId.current += 1;
    analysisByRank.current.clear();
    evaluationsByFen.current.clear();
    analysisLines.current = [];
    boardAnalysis.current = null;
    publishTelemetry();
    setEngineName(null);
    setError(null);
    if (!profile) {
      setStatus("idle");
      setSessionActive(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    const activeId = sessionId.current;
    if (!activeId || activeId === profile?.id) return;
    sessionId.current = null;
    setSessionActive(false);
    setStatus("stopping");
    void invoke("engine_shutdown", { engineId: activeId })
      .then(() => {
        setEngineName(null);
        setStatus("stopped");
      })
      .catch((reason: unknown) => {
        setStatus("error");
        setError(errorMessage(reason));
      });
  }, [profile?.id]);

  useEffect(() => {
    if (
      !eventsAvailable ||
      status !== "ready" ||
      !profile ||
      sessionId.current !== profile.id
    ) {
      boardAnalysis.current = null;
      if (status === "stopping" || status === "stopped" || status === "error") {
        searchId.current += 1;
        analysisLines.current = [];
        analysisByRank.current.clear();
      }
      publishTelemetry();
      return;
    }

    const positionChanged =
      previousSearchFen.current !== null && previousSearchFen.current !== fen;
    previousSearchFen.current = fen;
    const requestId = ++searchId.current;
    const sideToMove = fen.split(/\s+/)[1];
    if (gameMode === "engineEngine" && sideToMove !== engineSide) {
      analysisLines.current = [];
      boardAnalysis.current = null;
      publishTelemetry();
      return;
    }
    const engineIsPlayingThisTurn = isEnginePlayingTurn(
      gameMode,
      sideToMove,
      engineSide,
      isPrimary,
      playColor,
    );
    enginePlaySearchId.current =
      engineIsPlayingThisTurn && gameMode !== null ? requestId : null;
    enginePlaySearchFen.current =
      enginePlaySearchId.current === null ? null : fen;
    const isPlayerVsEngineTurn =
      gameMode === "engine" && engineIsPlayingThisTurn;
    const activeGameDepthLimit = isPlayerVsEngineTurn
      ? gameNodeLimit !== null
        ? null
        : gameDepthLimit ?? (engineClockRef.current ? null : 12)
      : gameMode === "engine"
        ? 1
        : null;
    const clock =
      engineIsPlayingThisTurn ? engineClockRef.current : null;
    const useAnalysisLimit = gameMode === null;
    analysisByRank.current.clear();
    analysisLines.current = [];
    boardAnalysis.current = {
      fen,
      searchId: requestId,
      score: evaluationsByFen.current.get(fen) ?? null,
      bestMove: null,
      principalVariations: [],
      isSearching: true,
    };
    publishTelemetry();
    setError(null);
    const startAnalysis = () => {
      if (searchId.current !== requestId) return;
      void invoke("engine_analyze", {
        engineId: profile.id,
        fen,
        depth: activeGameDepthLimit ?? depth,
        maxDepth: activeGameDepthLimit,
        multiPv,
        timeLimitMs: useAnalysisLimit ? timeLimitMs || null : null,
        nodeLimit: isPlayerVsEngineTurn
          ? gameNodeLimit
          : useAnalysisLimit
            ? nodeLimit
            : null,
        infinite: useAnalysisLimit && infinite,
        clock,
        searchId: requestId,
        uciOptions:
          gameMode === "engine" && engineIsPlayingThisTurn
            ? gameUciOptions
            : getProfileUciOptionValues(profile),
      }).catch((reason: unknown) => {
        if (searchId.current === requestId) {
          if (boardAnalysis.current) {
            boardAnalysis.current = {
              ...boardAnalysis.current,
              isSearching: false,
            };
            publishTelemetry();
          }
          setError(errorMessage(reason));
        }
      });
    };
    const analysisTimer =
      gameMode === null &&
      positionChanged &&
      isStockfishEngine(profile, engineName)
        ? window.setTimeout(
            startAnalysis,
            ANALYSIS_POSITION_CHANGE_DEBOUNCE_MS,
          )
        : null;
    if (analysisTimer === null) startAnalysis();
    return () => {
      if (analysisTimer !== null) window.clearTimeout(analysisTimer);
    };
  }, [
    depth,
    eventsAvailable,
    engineSide,
    fen,
    gameMode,
    gameDepthLimit,
    gameNodeLimit,
    gameUciOptions,
    engineName,
    infinite,
    multiPv,
    nodeLimit,
    playColor,
    profile?.id,
    status,
    timeLimitMs,
  ]);

  async function connect() {
    if (!profile) {
      setError("Save or select an engine profile before connecting.");
      return;
    }
    if (!eventsAvailable) {
      setError("Engine events are not available in this app session.");
      return;
    }
    setError(null);
    setSessionActive(false);
    setStatus("starting");
    setEngineName(null);
    analysisLines.current = [];
    analysisByRank.current.clear();
    boardAnalysis.current = null;
    publishTelemetry();
    sessionId.current = profile.id;
    const engineId = profile.id;
    startPending.current = true;

    try {
      await invoke("engine_start", {
        engineId,
        executablePath: profile.executablePath,
        threads: profile.threads,
        hashMb: profile.hashMb,
        uciOptions: getProfileUciOptionValues(profile),
        maxActiveEngines,
      });
      startPending.current = false;
      if (!mounted.current) {
        await invoke("engine_shutdown", { engineId });
        sessionId.current = null;
        return;
      }
      if (sessionId.current === engineId) setSessionActive(true);
    } catch (reason) {
      startPending.current = false;
      if (!mounted.current) return;
      if (sessionId.current !== engineId) return;
      sessionId.current = null;
      setSessionActive(false);
      setStatus("error");
      setError(errorMessage(reason));
    }
  }

  async function disconnect() {
    const engineId = sessionId.current ?? profile?.id;
    if (!engineId) return;
    setError(null);
    setStatus("stopping");
    try {
      await invoke("engine_shutdown", { engineId });
      if (sessionId.current !== engineId) return;
      sessionId.current = null;
      setSessionActive(false);
      setStatus("stopped");
      setEngineName(null);
    } catch (reason) {
      if (sessionId.current !== engineId) return;
      setStatus("error");
      setError(errorMessage(reason));
    }
  }

  return {
    status,
    sessionActive,
    engineName,
    error,
    eventsAvailable,
    isRunning:
      sessionActive || status === "starting" || status === "stopping",
    connect,
    disconnect,
  };
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}
