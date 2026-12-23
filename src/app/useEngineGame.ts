import { useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Move, type Square } from "chess.js";
import type { WorkspaceTool } from "../features/analysis/components/WorkspaceToolsPanel";
import { playMoveSound } from "../features/analysis/logic/chessAudio";
import type { PromotionPiece } from "../features/analysis/logic/types";
import {
  formatGameClock,
  applyEnginePremove,
  applyUciMove,
  getGameResult,
  moveToUci,
  type EngineGame,
  type EnginePremove,
} from "../features/engines/engineGame";
import type { RecordedMove } from "../features/analysis/logic/appendMovesToTree";
import type { GameMode, TimeControl } from "../features/engines/EnginePanel";
import type { UciOptionValue } from "../features/engines/engineLibrary";
import type { AppSettings } from "../features/settings/settingsModel";

type Props = {
  startingFen: string;
  startingNodeId: string;
  settings: AppSettings;
  movePiece: (
    from: Square,
    to: Square,
    promotion?: PromotionPiece,
  ) => void;
  setActiveWorkspaceTool: (tool: WorkspaceTool) => void;
  updateDockVisibility: (visible: boolean) => void;
  setSaveStatus: (status: string) => void;
  onRecordMoves: (
    moves: RecordedMove[],
    result: string | null,
    fromNodeId: string,
  ) => string;
  onGameStart: (game: {
    mode: GameMode;
    whiteName: string | null;
    blackName: string | null;
    timeControl: TimeControl;
  }) => void;
};

export default function useEngineGame({
  startingFen,
  startingNodeId,
  settings,
  movePiece,
  setActiveWorkspaceTool,
  updateDockVisibility,
  setSaveStatus,
  onRecordMoves,
  onGameStart,
}: Props) {
  const [engineGame, setEngineGame] = useState<EngineGame | null>(null);
  const [engineGamePremove, setEngineGamePremove] =
    useState<EnginePremove | null>(null);
  const engineGamePremoveRef = useRef<EnginePremove | null>(null);
  const recordedResult = useRef<string | null>(null);
  const recordedNodeId = useRef<string | null>(null);
  const clockTickAt = useRef<number | null>(null);

  const engineGameBoard = useMemo(() => {
    if (!engineGame) return null;
    const board = new Chess(engineGame.startingFen);
    for (const move of engineGame.moves) applyUciMove(board, move);
    return board;
  }, [engineGame?.moves, engineGame?.startingFen]);
  const engineGameMoves = useMemo(
    () => engineGameBoard?.history({ verbose: true }) ?? [],
    [engineGameBoard],
  );

  useEffect(() => {
    if (settings.premoveEnabled) return;
    engineGamePremoveRef.current = null;
    setEngineGamePremove(null);
  }, [settings.premoveEnabled]);

  useEffect(() => {
    if (!engineGame || engineGame.result === null) return;
    if (recordedResult.current === engineGame.result) return;
    recordedResult.current = engineGame.result;
    recordGameMoves([], engineGame.result);
  }, [engineGame?.result, onRecordMoves]);

  useEffect(() => {
    if (
      !engineGame ||
      !engineGameBoard ||
      engineGame.initialMilliseconds === null ||
      engineGame.result !== null ||
      engineGameBoard.isGameOver()
    ) {
      return;
    }

    let previousTick = Date.now();
    clockTickAt.current = previousTick;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = now - previousTick;
      previousTick = now;
      clockTickAt.current = now;
      setEngineGame((current) => {
        if (
          !current ||
          current.result !== null ||
          current.initialMilliseconds === null
        ) {
          return current;
        }
        const clockKey =
          engineGameBoard.turn() === "w"
            ? "whiteClockMilliseconds"
            : "blackClockMilliseconds";
        const remaining = current[clockKey];
        if (remaining === null) return current;
        const nextRemaining = Math.max(0, remaining - elapsed);
        if (nextRemaining === 0) {
          return {
            ...current,
            [clockKey]: 0,
            result: engineGameBoard.turn() === "w" ? "0-1" : "1-0",
          };
        }
        return { ...current, [clockKey]: nextRemaining };
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [
    engineGameBoard,
    engineGame?.initialMilliseconds,
    engineGame?.moves.length,
    engineGame?.result,
    engineGame?.startingFen,
  ]);

  function clearEngineGame() {
    setEngineGame(null);
    recordedNodeId.current = null;
    engineGamePremoveRef.current = null;
    setEngineGamePremove(null);
  }

  function endGame() {
    clearEngineGame();
    setActiveWorkspaceTool("engine");
    updateDockVisibility(true);
  }

  function startGame(
    mode: GameMode,
    playerColor: "w" | "b",
    timeControl: TimeControl,
    engineDepthLimit: number | null,
    engineNodeLimit: number | null,
    engineStrengthOptions: UciOptionValue[],
    whiteName?: string,
    blackName?: string,
  ) {
    engineGamePremoveRef.current = null;
    setEngineGamePremove(null);
    recordedNodeId.current = startingNodeId;
    setEngineGame({
      startingFen,
      moves: [],
      playerColor,
      mode,
      whiteName: whiteName ?? null,
      blackName: blackName ?? null,
      engineDepthLimit,
      engineNodeLimit,
      engineStrengthOptions,
      suppressLastMoveAnimation: false,
      initialMilliseconds: timeControl.initialMilliseconds,
      incrementMilliseconds: timeControl.incrementMilliseconds,
      whiteClockMilliseconds: timeControl.initialMilliseconds,
      blackClockMilliseconds: timeControl.initialMilliseconds,
      result: null,
      flipped: playerColor === "b",
    });
    recordedResult.current = null;
    clockTickAt.current = Date.now();
    if (mode === "engineEngine") {
      onGameStart({
        mode,
        whiteName: whiteName ?? "Engine 1",
        blackName: blackName ?? "Engine 2",
        timeControl,
      });
    }
    setActiveWorkspaceTool("play");
    updateDockVisibility(true);
  }

  function flipEngineGameBoard() {
    setEngineGame((current) =>
      current ? { ...current, flipped: !current.flipped } : current,
    );
  }

  function playBoardMove(
    from: Square,
    to: Square,
    promotion?: PromotionPiece,
  ) {
    if (!engineGame || !engineGameBoard) {
      movePiece(from, to, promotion);
      return;
    }
    if (
      engineGameBoard.isGameOver() ||
      engineGame.result !== null ||
      (engineGame.mode !== "human" &&
        engineGameBoard.turn() !== engineGame.playerColor)
    ) {
      return;
    }
    try {
      const move = engineGameBoard.move({ from, to, promotion });
      engineGamePremoveRef.current = null;
      setEngineGamePremove(null);
      playMoveSound(move, engineGameBoard.isCheck(), settings);
      const result = getGameResult(engineGameBoard);
      const clockSnapshot = recordGameMoves([move], result);
      setEngineGame((current) =>
        current
          ? appendEngineGameMoves(current, [move], result, clockSnapshot)
          : current,
      );
    } catch {
      // The board only submits legal moves.
    }
  }

  function applyEngineMove(uciMove: string) {
    if (
      !engineGame ||
      !engineGameBoard ||
      engineGameBoard.isGameOver() ||
      engineGame.result !== null ||
      engineGame.mode === "human" ||
      (engineGame.mode === "engine" &&
        engineGameBoard.turn() === engineGame.playerColor)
    ) {
      return;
    }
    try {
      const move = applyUciMove(engineGameBoard, uciMove);
      playMoveSound(move, engineGameBoard.isCheck(), settings);
      const playedMoves = [move];
      let result = getGameResult(engineGameBoard);
      const queuedPremove = engineGamePremoveRef.current;
      let premoveFailed = false;
      if (
        result === null &&
        engineGame.mode === "engine" &&
        settings.premoveEnabled &&
        queuedPremove &&
        engineGameBoard.turn() === engineGame.playerColor
      ) {
        const premove = applyEnginePremove(engineGameBoard, queuedPremove);
        if (premove) {
          playedMoves.push(premove);
          playMoveSound(premove, engineGameBoard.isCheck(), settings);
          result = getGameResult(engineGameBoard);
        } else {
          premoveFailed = true;
        }
      }
      const clockSnapshot = recordGameMoves(playedMoves, result);
      engineGamePremoveRef.current = null;
      setEngineGamePremove(null);
      if (premoveFailed) {
        setSaveStatus("Premove canceled because it was no longer legal.");
      }
      setEngineGame((current) =>
        current
          ? appendEngineGameMoves(current, playedMoves, result, clockSnapshot)
          : current,
      );
    } catch (reason) {
      engineGamePremoveRef.current = null;
      setEngineGamePremove(null);
      setSaveStatus(
        `Engine returned an invalid move: ${reason instanceof Error ? reason.message : String(reason)}`,
      );
    }
  }

  function recordGameMoves(
    moves: Move[],
    result: string | null,
  ): EngineGameClockSnapshot | null {
    const fromNodeId = recordedNodeId.current ?? startingNodeId;
    const clockSnapshot =
      engineGame?.initialMilliseconds === null || !engineGame
        ? null
        : getClockSnapshot(engineGame, moves, clockTickAt.current);
    const nextNodeId = onRecordMoves(
      moves.map((move, index) => ({
        ...toRecordedMove(move),
        ...(clockSnapshot?.moveClocks[index]
          ? { clock: clockSnapshot.moveClocks[index] }
          : {}),
      })),
      result,
      fromNodeId,
    );
    if (moves.length > 0) recordedNodeId.current = nextNodeId;
    if (result !== null) recordedResult.current = result;
    return clockSnapshot;
  }

  function queueEnginePremove(
    from: Square,
    to: Square,
    promotion?: PromotionPiece,
  ) {
    if (
      !settings.premoveEnabled ||
      engineGame?.mode !== "engine" ||
      !engineGameBoard ||
      engineGameBoard.turn() === engineGame.playerColor
    ) {
      return;
    }
    const premove = { from, to, promotion };
    engineGamePremoveRef.current = premove;
    setEngineGamePremove(premove);
  }

  return {
    engineGame,
    setEngineGame,
    engineGameBoard,
    engineGameMoves,
    engineGamePremove,
    startGame,
    playBoardMove,
    applyEngineMove,
    queueEnginePremove,
    clearEngineGame,
    endGame,
    flipEngineGameBoard,
  };
}

function toRecordedMove(move: Move): RecordedMove {
  const promotion = move.promotion;
  return {
    from: move.from,
    to: move.to,
    ...(promotion === "q" ||
    promotion === "r" ||
    promotion === "b" ||
    promotion === "n"
      ? { promotion }
      : {}),
  };
}

type EngineGameClockSnapshot = {
  white: number | null;
  black: number | null;
  moveClocks: Array<string | null>;
};

function getClockSnapshot(
  game: EngineGame,
  moves: Move[],
  clockTickAt: number | null,
): EngineGameClockSnapshot | null {
  if (
    game.whiteClockMilliseconds === null ||
    game.blackClockMilliseconds === null
  ) {
    return null;
  }

  let white = game.whiteClockMilliseconds;
  let black = game.blackClockMilliseconds;
  const elapsed = clockTickAt === null ? 0 : Math.max(0, Date.now() - clockTickAt);
  const moveClocks = moves.map((move, index) => {
    const remaining = move.color === "w" ? white : black;
    const afterMove =
      Math.max(0, remaining - (index === 0 ? elapsed : 0)) +
      game.incrementMilliseconds;
    if (move.color === "w") white = afterMove;
    else black = afterMove;
    return formatGameClock(afterMove);
  });

  return { white, black, moveClocks };
}

function appendEngineGameMoves(
  current: EngineGame,
  moves: Move[],
  result: string | null,
  clockSnapshot: EngineGameClockSnapshot | null,
): EngineGame {
  const next = {
    ...current,
    moves: [...current.moves, ...moves.map(moveToUci)],
    result,
    suppressLastMoveAnimation: moves.length > 1,
  };
  if (current.initialMilliseconds === null) return next;
  if (clockSnapshot) {
    return {
      ...next,
      whiteClockMilliseconds: clockSnapshot.white,
      blackClockMilliseconds: clockSnapshot.black,
    };
  }
  const whiteIncrements = moves.filter((playedMove) => playedMove.color === "w").length;
  const blackIncrements = moves.length - whiteIncrements;
  return {
    ...next,
    whiteClockMilliseconds:
      (current.whiteClockMilliseconds ?? 0) +
      whiteIncrements * current.incrementMilliseconds,
    blackClockMilliseconds:
      (current.blackClockMilliseconds ?? 0) +
      blackIncrements * current.incrementMilliseconds,
  };
}
