import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Chess,
  DEFAULT_POSITION,
  type PieceSymbol,
  type Square,
  validateFen,
} from "chess.js";
import {
  createDefaultPgnHeaders,
  parsePgn,
  removeMoveBranch,
  serializePgn,
} from "../features/analysis/logic/pgn";
import {
  formatPgnClock,
  getRecordedClocksAtPosition,
} from "../features/analysis/logic/pgnClock";
import {
  playChessSound,
  playMoveSound,
} from "../features/analysis/logic/chessAudio";
import { addEngineVariationToTree } from "../features/analysis/logic/engineVariation";
import {
  getMoveNavigationTarget,
  promoteMoveToMainLine,
  ROOT_POSITION_ID,
  type NavigationDirection,
} from "../features/analysis/logic/navigation";
import {
  buildLiveMoveClassificationInputs,
  buildMoveClassificationContexts,
  indexMoveClassificationContexts,
  type ReviewClassification,
} from "../features/analysis/logic/gameReview";
import { cacheCompletedEvaluation } from "../features/analysis/logic/evaluationCache";
import {
  appendMovesToTree,
  type RecordedMove,
} from "../features/analysis/logic/appendMovesToTree";
import { getMaterialBalance } from "../features/analysis/logic/material";
import { getCapturedPiecesAtPosition } from "../features/analysis/logic/capturedPieces";
import {
  createSetupDraft,
  setupDraftToFen,
  toggleCastlingRight,
} from "../features/analysis/logic/boardSetup";
import type {
  PositionNode,
  PositionTree,
  PromotionPiece,
  SetupPiece,
  SetupPositionDraft,
} from "../features/analysis/logic/types";
import type { PgnGameLocation } from "../features/analysis/logic/pgnLibrary";
import type { EngineBoardAnalysis } from "../features/engines/types";
import type { AppSettings } from "../features/settings/settingsModel";

export default function useAnalysisSession(settings: AppSettings) {
  const nextId = useRef(0);
  const editRevision = useRef(0);
  const workGeneration = useRef(0);
  const [tree, setTree] = useState<PositionTree>(() => {
    const fen = new Chess().fen();
    return {
      [ROOT_POSITION_ID]: {
        id: ROOT_POSITION_ID,
        fen,
        san: null,
        parentId: null,
        children: [],
      },
    };
  });
  const [currentNodeId, setCurrentNodeId] = useState(ROOT_POSITION_ID);
  const [pgnHeaders, setPgnHeadersState] = useState(createDefaultPgnHeaders);
  const [savedWork, setSavedWork] = useState<PgnGameLocation | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [setupDraft, setSetupDraft] = useState<SetupPositionDraft | null>(null);
  const [setupSelectedPiece, setSetupSelectedPiece] =
    useState<SetupPiece | null>(null);
  const [engineBoardAnalysis, setEngineBoardAnalysis] =
    useState<EngineBoardAnalysis | null>(null);
  const [evaluationCache, setEvaluationCache] = useState<
    Record<string, EngineBoardAnalysis>
  >({});
  const [engineHasRun, setEngineHasRun] = useState(false);
  const [liveMoveClassifications, setLiveMoveClassifications] = useState<
    Record<string, ReviewClassification>
  >({});
  const classificationGeneration = useRef(0);
  const pendingClassificationNodes = useRef(new Map<string, number>());
  const previousClassificationSourceKey = useRef<string | null>(null);

  function markDirty() {
    editRevision.current += 1;
    setIsDirty(true);
  }

  function resetWorkAnalysis() {
    classificationGeneration.current += 1;
    pendingClassificationNodes.current.clear();
    previousClassificationSourceKey.current = null;
    setEngineBoardAnalysis(null);
    setEvaluationCache({});
    setEngineHasRun(false);
    setLiveMoveClassifications({});
  }

  function setPgnHeaders(headers: typeof pgnHeaders) {
    setPgnHeadersState(headers);
    markDirty();
  }

  const currentNode = tree[currentNodeId];
  const deferredTree = useDeferredValue(tree);
  const deferredPgnHeaders = useDeferredValue(pgnHeaders);
  const deferredEvaluationCache = useDeferredValue(evaluationCache);

  useEffect(() => {
    const sourceKey = engineBoardAnalysis?.sourceKey;
    if (!sourceKey) return;

    const previousSourceKey = previousClassificationSourceKey.current;
    previousClassificationSourceKey.current = sourceKey;
    if (previousSourceKey && previousSourceKey !== sourceKey) {
      classificationGeneration.current += 1;
      pendingClassificationNodes.current.clear();
      setEvaluationCache({});
      setLiveMoveClassifications({});
    }
  }, [engineBoardAnalysis?.sourceKey]);

  useEffect(() => {
    if (
      engineBoardAnalysis === null ||
      engineBoardAnalysis.isSearching ||
      engineBoardAnalysis.score === null
    ) {
      return;
    }

    setEngineHasRun(true);
    setEvaluationCache((previous) =>
      cacheCompletedEvaluation(previous, engineBoardAnalysis),
    );
  }, [engineBoardAnalysis]);

  const pgn = useMemo(
    () => serializePgn(deferredTree, deferredPgnHeaders),
    [deferredPgnHeaders, deferredTree],
  );
  const game = useMemo(() => new Chess(currentNode.fen), [currentNode.fen]);
  const materialBalance = useMemo(() => getMaterialBalance(game), [game]);

  const path = useMemo(() => {
    const result: string[] = [];
    let node = currentNode;

    while (node.parentId) {
      result.push(node.id);
      node = tree[node.parentId];
    }

    result.reverse();
    return result;
  }, [currentNode, tree]);

  const lastMove = useMemo<{ from: Square; to: Square } | null>(() => {
    if (!currentNode.parentId || !currentNode.san) return null;
    const parentNode = tree[currentNode.parentId];
    if (!parentNode) return null;

    try {
      const replay = new Chess(parentNode.fen);
      const move = replay.move(currentNode.san, { strict: false });
      return move ? { from: move.from as Square, to: move.to as Square } : null;
    } catch {
      return null;
    }
  }, [currentNode.parentId, currentNode.san, tree]);

  const checkSquare = useMemo<Square | null>(() => {
    if (!game.isCheck()) return null;
    const turn = game.turn();
    const board = game.board();
    for (let row = 0; row < 8; row += 1) {
      for (let column = 0; column < 8; column += 1) {
        const piece = board[row][column];
        if (piece?.type === "k" && piece.color === turn) {
          return `${"abcdefgh"[column]}${8 - row}` as Square;
        }
      }
    }
    return null;
  }, [game]);

  const capturedPieces = useMemo(
    () => getCapturedPiecesAtPosition(tree, currentNode),
    [currentNode, tree],
  );

  const recordedClocks = useMemo(
    () => getRecordedClocksAtPosition(tree, currentNodeId),
    [currentNodeId, tree],
  );
  const whiteClock = recordedClocks.white
    ? formatPgnClock(recordedClocks.white)
    : null;
  const blackClock = recordedClocks.black
    ? formatPgnClock(recordedClocks.black)
    : null;

  const engineAnalysisAtPosition = useMemo(() => {
    if (engineBoardAnalysis?.fen === currentNode.fen) {
      return engineBoardAnalysis;
    }
    return evaluationCache[currentNode.fen] ?? null;
  }, [engineBoardAnalysis, currentNode.fen, evaluationCache]);
  const moveClassificationContexts = useMemo(
    () => buildMoveClassificationContexts(deferredTree),
    [deferredTree],
  );
  const moveClassificationContextsByFen = useMemo(
    () => indexMoveClassificationContexts(moveClassificationContexts),
    [moveClassificationContexts],
  );
  const classificationNodeIds = useMemo(
    () => new Set(moveClassificationContexts.map(({ nodeId }) => nodeId)),
    [moveClassificationContexts],
  );
  const classificationNodeIdsRef = useRef(classificationNodeIds);
  classificationNodeIdsRef.current = classificationNodeIds;
  const contextsForActiveEvaluation = useMemo(() => {
    if (!engineBoardAnalysis?.fen) return moveClassificationContexts;
    return moveClassificationContextsByFen.get(engineBoardAnalysis.fen) ?? [];
  }, [
    engineBoardAnalysis?.fen,
    moveClassificationContexts,
    moveClassificationContextsByFen,
  ]);
  const unclassifiedMoveContexts = useMemo(
    () =>
      contextsForActiveEvaluation.filter(
        ({ nodeId }) =>
          !liveMoveClassifications[nodeId] &&
          !pendingClassificationNodes.current.has(nodeId),
      ),
    [contextsForActiveEvaluation, liveMoveClassifications],
  );
  const liveMoveClassificationInputs = useMemo(
    () =>
      buildLiveMoveClassificationInputs(
        unclassifiedMoveContexts,
        deferredEvaluationCache,
        engineBoardAnalysis,
      ),
    [deferredEvaluationCache, engineBoardAnalysis, unclassifiedMoveContexts],
  );

  useEffect(() => {
    setLiveMoveClassifications((previous) => {
      const retained = Object.fromEntries(
        Object.entries(previous).filter(([nodeId]) =>
          classificationNodeIds.has(nodeId),
        ),
      );
      return Object.keys(retained).length === Object.keys(previous).length
        ? previous
        : retained;
    });
  }, [classificationNodeIds]);

  useEffect(() => {
    if (!isTauri() || moveClassificationContexts.length === 0) {
      classificationGeneration.current += 1;
      pendingClassificationNodes.current.clear();
      setLiveMoveClassifications((previous) =>
        Object.keys(previous).length === 0 ? previous : {},
      );
      return;
    }
    if (liveMoveClassificationInputs.length === 0) return;

    const requestGeneration = classificationGeneration.current;
    const requestedNodeIds = liveMoveClassificationInputs.map(
      ({ nodeId }) => nodeId,
    );
    const timeout = setTimeout(() => {
      if (classificationGeneration.current !== requestGeneration) return;
      for (const nodeId of requestedNodeIds) {
        pendingClassificationNodes.current.set(nodeId, requestGeneration);
      }

      void invoke<Record<string, ReviewClassification>>("classify_live_moves", {
        moves: liveMoveClassificationInputs,
      }).then(
        (classifications) => {
          for (const nodeId of requestedNodeIds) {
            if (
              pendingClassificationNodes.current.get(nodeId) ===
              requestGeneration
            ) {
              pendingClassificationNodes.current.delete(nodeId);
            }
          }
          if (classificationGeneration.current !== requestGeneration) return;
          setLiveMoveClassifications((previous) => {
            const next = Object.fromEntries(
              Object.entries(previous).filter(([nodeId]) =>
                classificationNodeIdsRef.current.has(nodeId),
              ),
            );
            for (const [nodeId, classification] of Object.entries(
              classifications,
            )) {
              if (
                classificationNodeIdsRef.current.has(nodeId) &&
                !next[nodeId]
              ) {
                next[nodeId] = classification;
              }
            }
            return next;
          });
        },
        (reason: unknown) => {
          for (const nodeId of requestedNodeIds) {
            if (
              pendingClassificationNodes.current.get(nodeId) ===
              requestGeneration
            ) {
              pendingClassificationNodes.current.delete(nodeId);
            }
          }
          if (classificationGeneration.current === requestGeneration) {
            console.error("Could not classify analyzed moves.", reason);
          }
        },
      );
    }, 100);

    return () => {
      clearTimeout(timeout);
    };
  }, [
    liveMoveClassificationInputs,
    moveClassificationContexts.length,
  ]);

  const showEvaluationBar = useMemo(() => {
    if (setupDraft) return false;
    if (settings.persistentEvalBar) {
      return (
        Boolean(currentNode.engineEvaluations?.length) ||
        engineAnalysisAtPosition !== null ||
        Boolean(engineBoardAnalysis?.isSearching) ||
        (engineHasRun && Object.keys(evaluationCache).length > 0)
      );
    }
    return (
      engineAnalysisAtPosition !== null &&
      engineAnalysisAtPosition.score !== null &&
      (engineAnalysisAtPosition.isSearching ||
        Boolean(engineBoardAnalysis?.isSearching))
    );
  }, [
    setupDraft,
    settings.persistentEvalBar,
    currentNode.engineEvaluations?.length,
    engineAnalysisAtPosition,
    engineBoardAnalysis?.isSearching,
    engineHasRun,
    evaluationCache,
  ]);
  const isCheckmate = game.isCheckmate();
  const isStalemate = game.isStalemate();
  const isDraw = game.isDraw();
  const isCheck = game.isCheck();
  const status = isCheckmate
    ? `Checkmate — ${game.turn() === "w" ? "Black" : "White"} wins`
    : isStalemate
      ? "Draw — Stalemate"
      : isDraw
        ? "Draw"
        : isCheck
          ? `${game.turn() === "w" ? "White" : "Black"} to move — Check`
          : `${game.turn() === "w" ? "White" : "Black"} to move`;

  function movePiece(
    from: Square,
    to: Square,
    promotion: PromotionPiece = "q",
  ) {
    const next = new Chess(currentNode.fen);
    const piece = next.get(from);

    try {
      const played = next.move({
        from,
        to,
        ...(piece?.type === "p" && (to.endsWith("8") || to.endsWith("1"))
          ? { promotion }
          : {}),
      });
      if (!played) return;

      playMoveSound(played, next.isCheck(), settings);

      const nextFen = next.fen();
      const existingChild = currentNode.children
        .map((id) => tree[id])
        .find((node): node is PositionNode => Boolean(node) && node.fen === nextFen);

      if (existingChild) {
        setCurrentNodeId(existingChild.id);
        return;
      }

      const id = `position-${++nextId.current}`;
      setTree((previous) => ({
        ...previous,
        [currentNodeId]: {
          ...previous[currentNodeId],
          children: [...previous[currentNodeId].children, id],
        },
        [id]: {
          id,
          fen: nextFen,
          san: played.san,
          parentId: currentNodeId,
          children: [],
        },
      }));
      setCurrentNodeId(id);
      setPgnHeadersState((headers) => ({ ...headers, Result: "*" }));
      markDirty();
    } catch {
      // The board only submits legal moves; reject any stale or invalid move.
    }
  }

  function recordGameMoves(
    moves: RecordedMove[],
    result: string | null,
    fromNodeId = currentNodeId,
  ) {
    const updated = appendMovesToTree(
      tree,
      fromNodeId,
      moves,
      nextId.current,
    );
    nextId.current = updated.nextId;
    if (updated.tree !== tree) setTree(updated.tree);
    if (updated.currentNodeId !== currentNodeId) {
      setCurrentNodeId(updated.currentNodeId);
    }

    const nextResult = result ?? "*";
    if (
      updated.tree !== tree ||
      updated.currentNodeId !== currentNodeId ||
      pgnHeaders.Result !== nextResult
    ) {
      setPgnHeadersState((headers) => ({ ...headers, Result: nextResult }));
      markDirty();
    }
    return updated.currentNodeId;
  }

  function playSanMove(san: string): string | null {
    const replay = new Chess(currentNode.fen);
    try {
      const played = replay.move(san);
      if (!played) return "That continuation is not legal from this position.";
      movePiece(
        played.from,
        played.to,
        isPromotionPiece(played.promotion) ? played.promotion : undefined,
      );
      return null;
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "That continuation is not legal from this position.";
    }
  }

  function navigate(nodeId: string) {
    if (!tree[nodeId]) return;
    playChessSound(
      "move",
      settings.soundEnabled && settings.soundMove,
      settings.soundVolume / 100,
      settings.soundFiles.move,
    );
    setCurrentNodeId(nodeId);
  }

  function updateNode(
    nodeId: string,
    updates: Pick<
      PositionNode,
      "comment" | "annotations" | "arrows" | "highlights"
    >,
  ) {
    if (tree[nodeId]) markDirty();
    setTree((previous) => {
      const node = previous[nodeId];
      return node ? { ...previous, [nodeId]: { ...node, ...updates } } : previous;
    });
  }

  function navigateLine(direction: NavigationDirection) {
    const target = getMoveNavigationTarget(tree, currentNodeId, direction);
    if (target) navigate(target);
  }

  function addEngineVariation(
    moves: string[],
    fromNodeId = currentNodeId,
  ): string | null {
    const result = addEngineVariationToTree(
      tree,
      fromNodeId,
      moves,
      nextId.current,
    );
    if ("error" in result) return result.error;

    nextId.current = result.nextId;
    if (result.added) {
      setTree(result.tree);
      setPgnHeadersState((headers) => ({ ...headers, Result: "*" }));
      markDirty();
    }
    setCurrentNodeId(result.targetNodeId);
    return null;
  }

  function newGame() {
    workGeneration.current += 1;
    editRevision.current += 1;
    setIsDirty(false);
    setSavedWork(null);
    const fen = new Chess().fen();
    nextId.current = 0;
    setTree({
      [ROOT_POSITION_ID]: {
        id: ROOT_POSITION_ID,
        fen,
        san: null,
        parentId: null,
        children: [],
      },
    });
    setCurrentNodeId(ROOT_POSITION_ID);
    setPgnHeadersState(createDefaultPgnHeaders());
    setSetupDraft(null);
    setSetupSelectedPiece(null);
    resetWorkAnalysis();
  }

  function startSetup() {
    setSetupDraft(createSetupDraft(currentNode.fen));
    setSetupSelectedPiece(null);
  }

  function clearSetupBoard() {
    const draft = createSetupDraft(currentNode.fen);
    for (const square of Object.keys(draft.pieces) as Square[]) {
      draft.pieces[square] = null;
    }
    setSetupDraft(draft);
    setSetupSelectedPiece(null);
  }

  function editSetupSquare(square: Square) {
    if (!setupDraft) return;
    setSetupDraft((draft) =>
      draft
        ? { ...draft, pieces: { ...draft.pieces, [square]: setupSelectedPiece } }
        : draft,
    );
  }

  function changeSetupCastlingRight(right: string, enabled: boolean) {
    setSetupDraft((draft) => {
      if (!draft) return draft;
      const current = draft.castlingRights.includes(right);
      return current === enabled
        ? draft
        : {
            ...draft,
            castlingRights: toggleCastlingRight(draft.castlingRights, right),
          };
    });
  }

  function importFen(value: string): string | null {
    const fen = value.trim();
    const validation = validateFen(fen);
    if (!validation.ok) {
      return validation.error ?? "Enter a valid FEN position.";
    }

    try {
      const canonicalFen = new Chess(fen).fen();
      nextId.current = 0;
      setTree({
        [ROOT_POSITION_ID]: {
          id: ROOT_POSITION_ID,
          fen: canonicalFen,
          san: null,
          parentId: null,
          children: [],
        },
      });
      setCurrentNodeId(ROOT_POSITION_ID);
      setPgnHeadersState(createDefaultPgnHeaders(canonicalFen));
      setSavedWork(null);
      workGeneration.current += 1;
      markDirty();
      setSetupDraft(null);
      setSetupSelectedPiece(null);
      resetWorkAnalysis();
      return null;
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "The FEN position could not be loaded.";
    }
  }

  function applySetup(): string | null {
    if (!setupDraft) return "Start position setup before applying.";
    const error = importFen(setupDraftToFen(setupDraft));
    if (!error) {
      setSetupDraft(null);
      setSetupSelectedPiece(null);
    }
    return error;
  }

  function importPgn(value: string): string | null {
    try {
      const imported = parsePgn(value);
      nextId.current = Object.keys(imported.tree).length - 1;
      setTree(imported.tree);
      setCurrentNodeId(ROOT_POSITION_ID);
      setPgnHeadersState(imported.headers);
      setSavedWork(null);
      workGeneration.current += 1;
      markDirty();
      setSetupDraft(null);
      setSetupSelectedPiece(null);
      resetWorkAnalysis();
      return null;
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "The PGN could not be loaded.";
    }
  }

  function restoreSession(
    value: string,
    movePath: string[],
    work: PgnGameLocation | null,
    dirty: boolean,
  ): string | null {
    try {
      const imported = parsePgn(value);
      let restoredNodeId = ROOT_POSITION_ID;
      let positionRestored = true;

      for (const san of movePath) {
        const parent = imported.tree[restoredNodeId];
        const nextId = parent?.children.find(
          (childId) => imported.tree[childId]?.san === san,
        );
        if (!nextId) {
          positionRestored = false;
          break;
        }
        restoredNodeId = nextId;
      }

      nextId.current = Object.keys(imported.tree).length - 1;
      setTree(imported.tree);
      setCurrentNodeId(restoredNodeId);
      setPgnHeadersState(imported.headers);
      setSavedWork(work);
      setIsDirty(dirty);
      editRevision.current += 1;
      workGeneration.current += 1;
      setSetupDraft(null);
      setSetupSelectedPiece(null);
      resetWorkAnalysis();
      return positionRestored
        ? null
        : "The game was restored, but its previous position was not found.";
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "The previous session could not be restored.";
    }
  }

  function applyPgnEdit(value: string): string | null {
    try {
      const imported = parsePgn(value);
      nextId.current = Object.keys(imported.tree).length - 1;
      setTree(imported.tree);
      setCurrentNodeId(ROOT_POSITION_ID);
      setPgnHeadersState(imported.headers);
      markDirty();
      setSetupDraft(null);
      setSetupSelectedPiece(null);
      resetWorkAnalysis();
      return null;
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "The PGN could not be updated.";
    }
  }

  function deleteMove(nodeId: string) {
    const node = tree[nodeId];
    if (!node?.parentId) return;

    let isMainLineMove = true;
    let cursor = node;
    while (cursor.parentId) {
      if (tree[cursor.parentId]?.children[0] !== cursor.id) {
        isMainLineMove = false;
        break;
      }
      cursor = tree[cursor.parentId];
    }

    const parentId = node.parentId;
    const nextTree = removeMoveBranch(tree, nodeId);
    if (!nextTree[currentNodeId]) setCurrentNodeId(parentId);
    setTree(nextTree);
    if (isMainLineMove) {
      setPgnHeadersState((headers) => ({ ...headers, Result: "*" }));
    }
    markDirty();
  }

  function promoteMove(nodeId: string) {
    const nextTree = promoteMoveToMainLine(tree, nodeId);
    if (nextTree === tree) return;
    setTree(nextTree);
    setPgnHeadersState((headers) => ({ ...headers, Result: "*" }));
    markDirty();
  }

  function loadSavedWork(value: string, work: PgnGameLocation): string | null {
    const error = importPgn(value);
    if (error) return error;
    setSavedWork(work);
    setIsDirty(false);
    return null;
  }

  function markSaved(
    work: PgnGameLocation,
    revision = editRevision.current,
    generation = workGeneration.current,
  ) {
    if (generation !== workGeneration.current) return;
    setSavedWork(work);
    if (editRevision.current === revision) setIsDirty(false);
  }

  function forgetDeletedGame(gameId: number) {
    if (savedWork?.gameId !== gameId) return;
    setSavedWork(null);
  }

  function updateSavedWorkLocation(work: PgnGameLocation) {
    if (savedWork?.gameId === work.gameId) setSavedWork(work);
  }

  const variationCount = useMemo(
    () =>
      Object.values(deferredTree).reduce(
        (count, node) => count + Math.max(0, node.children.length - 1),
        0,
      ),
    [deferredTree],
  );
  const moveCount = useMemo(() => {
    let displayedMoves = path.length;
    let tail = currentNode;
    while (tail.children.length > 0) {
      const next = tree[tail.children[0]];
      if (!next) break;
      displayedMoves += 1;
      tail = next;
    }
    return Math.ceil(displayedMoves / 2);
  }, [currentNode, path.length, tree]);

  const whiteName = usableTag(pgnHeaders.White);
  const blackName = usableTag(pgnHeaders.Black);
  const whiteRating = usableTag(pgnHeaders.WhiteElo);
  const blackRating = usableTag(pgnHeaders.BlackElo);
  const eventName = usableTag(pgnHeaders.Event);
  const customStart = tree[ROOT_POSITION_ID].fen !== DEFAULT_POSITION;
  const whiteDisplay = `${whiteName ?? "White"}${whiteRating ? ` (${whiteRating})` : ""}`;
  const blackDisplay = `${blackName ?? "Black"}${blackRating ? ` (${blackRating})` : ""}`;
  const gameTitle =
    whiteName || blackName || whiteRating || blackRating
      ? `${whiteDisplay} vs ${blackDisplay}`
      : eventName ?? "Untitled game";
  const gameSubtitle =
    [
      ...(whiteName || blackName ? [eventName] : []),
      usableTag(pgnHeaders.Site),
      usableTag(pgnHeaders.Round),
      usableTag(pgnHeaders.Date),
      usableTag(pgnHeaders.Time),
      usableTag(pgnHeaders.TimeControl),
      customStart ? "Custom starting position" : null,
    ]
      .filter((value): value is string => value !== null)
      .join(" · ") || "Standard position";

  return {
    tree,
    startingFen: tree[ROOT_POSITION_ID].fen,
    currentNodeId,
    currentNode,
    pgnHeaders,
    setPgnHeaders,
    savedWork,
    isDirty,
    editRevision: editRevision.current,
    workGeneration: workGeneration.current,
    pgn,
    game,
    materialBalance,
    path,
    lastMove,
    checkSquare,
    capturedPieces,
    whiteClock,
    blackClock,
    engineBoardAnalysis,
    setEngineBoardAnalysis,
    engineAnalysisAtPosition,
    liveMoveClassifications,
    showEvaluationBar,
    isCheckmate,
    isStalemate,
    isDraw,
    isCheck,
    status,
    movePiece,
    recordGameMoves,
    playSanMove,
    navigate,
    navigateLine,
    addEngineVariation,
    updateNode,
    newGame,
    startSetup,
    clearSetupBoard,
    editSetupSquare,
    changeSetupCastlingRight,
    setupDraft,
    setSetupDraft,
    setupSelectedPiece,
    setSetupSelectedPiece,
    applySetup,
    importFen,
    importPgn,
    restoreSession,
    applyPgnEdit,
    deleteMove,
    promoteMove,
    loadSavedWork,
    rememberSavedWork: markSaved,
    forgetDeletedGame,
    updateSavedWorkLocation,
    variationCount,
    moveCount,
    whiteName,
    blackName,
    whiteRating,
    blackRating,
    eventName,
    gameTitle,
    gameSubtitle,
  };
}

function isPromotionPiece(piece: PieceSymbol | undefined): piece is PromotionPiece {
  return piece === "q" || piece === "r" || piece === "b" || piece === "n";
}

function usableTag(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && !/^\?+(?:[.:]\?+)*$/.test(trimmed) ? trimmed : null;
}
