import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
  type CSSProperties,
} from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import WorkspaceToolsPanel, {
  type WorkspaceTool,
} from "../features/analysis/components/WorkspaceToolsPanel";
import {
  getCheckSquare,
} from "../features/engines/engineGame";
import { formatPgnTimeControl } from "../features/engines/engineGameTypes";
import { getMaterialBalance } from "../features/analysis/logic/material";
import { parsePgn, serializePgn } from "../features/analysis/logic/pgn";
import type {
  ReviewClassification,
  ReviewedMove,
} from "../features/analysis/logic/gameReview";
import type { EngineAnalysisEvent } from "../features/engines/types";
import type { UciOptionValue } from "../features/engines/engineLibrary";
import {
  getEngineArrow,
} from "../features/analysis/logic/engineArrow";
import { getBoardPlayerPresentation } from "./boardPlayerPresentation";
import { getCustomThemeColors } from "./customThemeColors";
import {
  createPreviewGame,
  isPreviewApplicable,
  type MoveSequencePreview,
} from "../features/analysis/logic/movePreview";
import {
  removeEngineLineSource,
  serializePgnWithEngineLines,
  type EngineLineCache,
  updateEngineLineCache,
} from "../features/analysis/logic/engineAnalysisPgn";
import EngineGameStatus from "./EngineGameStatus";
import SaveDestinationDialog, {
  type SaveCollection,
} from "./SaveDestinationDialog";
import {
  loadSavedSettings,
  saveSettings,
  type AppSettings,
} from "../features/settings/settingsModel";
import { getUiFontStack } from "../features/settings/typography";
import { restoreUserMedia } from "../features/settings/userMedia";
import AppHeader from "./AppHeader";
import AppSidebar from "./AppSidebar";
import BoardWorkspace from "./BoardWorkspace";
import DockResizeHandle from "./DockResizeHandle";
import useAnalysisSession from "./useAnalysisSession";
import useEngineGame from "./useEngineGame";
import useAppKeyboardShortcuts from "./useAppKeyboardShortcuts";
import usePgnSaving from "./usePgnSaving";
import { loadResumeSession, saveResumeSession } from "./resumeSession";
import { clampDockWidth, DEFAULT_DOCK_WIDTH } from "./workspaceLayout";

const loadSettingsModal = () => import("../features/settings/SettingsModal");
const SettingsModal = lazy(loadSettingsModal);
const EMPTY_UCI_OPTIONS: UciOptionValue[] = [];

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const initialSettings = useRef(settings);
  const [mediaStorageReady, setMediaStorageReady] = useState(() => !isTauri());
  const [externalMediaStorage, setExternalMediaStorage] = useState(() => !isTauri());
  const [mediaRestoreFailed, setMediaRestoreFailed] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsModalMounted, setSettingsModalMounted] = useState(false);
  const [settingsSectionToOpen, setSettingsSectionToOpen] =
    useState<"themes" | "sound" | "shortcuts">("themes");
  const [settingsPersistenceError, setSettingsPersistenceError] =
    useState<string | null>(null);
  const [customFontError, setCustomFontError] = useState<string | null>(null);
  const [resumeSessionReady, setResumeSessionReady] = useState(false);
  const resumeSessionStarted = useRef(false);
  const [activeWorkspaceTool, setActiveWorkspaceTool] =
    useState<WorkspaceTool>("moves");
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [dockVisible, setDockVisibleState] = useState(
    () =>
      settings.workspaceDockVisible ??
      (typeof window !== "undefined" &&
        window.matchMedia("(min-width: 1000px)").matches),
  );
  const updateDockVisibility = useCallback(
    (nextValue: SetStateAction<boolean>) => {
      const next =
        typeof nextValue === "function" ? nextValue(dockVisible) : nextValue;
      setDockVisibleState(next);
      setSettings((previous) =>
        previous.workspaceDockVisible === next
          ? previous
          : { ...previous, workspaceDockVisible: next },
      );
    },
    [dockVisible],
  );
  const toggleDock = useCallback(
    () => updateDockVisibility((visible) => !visible),
    [updateDockVisibility],
  );
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [saveDestinationOpen, setSaveDestinationOpen] = useState(false);
  const [saveDestinationLoading, setSaveDestinationLoading] = useState(false);
  const [saveDestinationError, setSaveDestinationError] = useState<string | null>(null);
  const [saveCollections, setSaveCollections] = useState<SaveCollection[]>([]);
  const [saveDestinationId, setSaveDestinationId] = useState("my-pgns");
  const [reviewClassifications, setReviewClassifications] = useState<
    Record<string, ReviewClassification> | null
  >(null);
  const [reviewMoves, setReviewMoves] = useState<Record<string, ReviewedMove> | null>(null);
  const engineLinesByFen = useRef<EngineLineCache>(new Map());
  const engineLineSourceByRole = useRef(
    new Map<"primary" | "comparison", string>(),
  );
  const [openingMoveIds, setOpeningMoveIds] = useState<string[]>([]);
  const [boardMovePreview, setBoardMovePreview] =
    useState<MoveSequencePreview | null>(null);
  const handleMovePreview = useCallback(
    (preview: MoveSequencePreview | null) => setBoardMovePreview(preview),
    [],
  );
  const toggleSound = useCallback(
    () =>
      setSettings((previous) => ({
        ...previous,
        soundEnabled: !previous.soundEnabled,
      })),
    [],
  );
  const toggleShortcutSetting = useCallback(
    (
      setting:
        | "showCoordinates"
        | "showLegalMoveHints"
        | "showEngineArrow"
        | "persistentEvalBar",
    ) =>
      setSettings((previous) => ({
        ...previous,
        [setting]: !previous[setting],
      })),
    [],
  );
  const toggleCoordinates = useCallback(
    () => toggleShortcutSetting("showCoordinates"),
    [toggleShortcutSetting],
  );
  const toggleLegalMoveHints = useCallback(
    () => toggleShortcutSetting("showLegalMoveHints"),
    [toggleShortcutSetting],
  );
  const toggleEngineArrow = useCallback(
    () => toggleShortcutSetting("showEngineArrow"),
    [toggleShortcutSetting],
  );
  const toggleEvaluationBar = useCallback(
    () => toggleShortcutSetting("persistentEvalBar"),
    [toggleShortcutSetting],
  );
  const cancelSetup = useCallback(() => {
    setSetupDraft(null);
    setSetupSelectedPiece(null);
  }, []);
  const [dockWidth, setDockWidth] = useState(
    settings.workspaceDockWidth ?? DEFAULT_DOCK_WIDTH,
  );
  useEffect(() => {
    void loadSettingsModal()
      .then(() => setSettingsModalMounted(true))
      .catch((reason: unknown) => {
        console.error("Could not preload settings.", reason);
      });
  }, []);

  const openSettingsSection = useCallback(
    (section: "themes" | "sound" | "shortcuts") => {
      setSettingsSectionToOpen(section);
      setSettingsModalMounted(true);
      setSettingsModalOpen(true);
    },
    [],
  );
  const openSettingsModal = useCallback(
    () => openSettingsSection("themes"),
    [openSettingsSection],
  );
  const openShortcutHelp = useCallback(
    () => openSettingsSection("shortcuts"),
    [openSettingsSection],
  );
  const session = useAnalysisSession(settings);
  const {
    tree,
    currentNodeId,
    currentNode,
    path,
    pgnHeaders,
    setPgnHeaders,
    pgn,
    game,
    materialBalance,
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
    applyPgnEdit,
    deleteMove,
    promoteMove,
    loadSavedWork,
    rememberSavedWork,
    updateSavedWorkLocation,
    savedWork,
    isDirty,
    editRevision,
    workGeneration,
    variationCount,
    moveCount,
    whiteName,
    blackName,
    whiteRating,
    blackRating,
    gameTitle,
    gameSubtitle,
  } = session;
  const engineLineWorkGeneration = useRef(workGeneration);
  useEffect(() => {
    if (engineLineWorkGeneration.current === workGeneration) return;
    engineLineWorkGeneration.current = workGeneration;
    engineLinesByFen.current.clear();
    engineLineSourceByRole.current.clear();
  }, [workGeneration]);
  const getPgnForSave = useCallback(
    () =>
      settings.includeEngineLinesInSavedPgn
        ? serializePgnWithEngineLines(tree, pgnHeaders, engineLinesByFen.current)
        : serializePgn(tree, pgnHeaders),
    [pgnHeaders, settings.includeEngineLinesInSavedPgn, tree],
  );
  const {
    savePgnGame,
    saveStatus,
    setSaveStatus,
    libraryRefreshToken,
  } = usePgnSaving({
    pgn,
    getPgnForSave,
    headers: pgnHeaders,
    savedWork,
    editRevision,
    workGeneration,
    isDirty,
    autoSave: settings.autoSavePgn,
    rememberSavedWork,
  });

  useEffect(() => {
    if (resumeSessionStarted.current) return;
    resumeSessionStarted.current = true;

    try {
      const snapshot = loadResumeSession();
      if (snapshot) {
        const warning = session.restoreSession(
          snapshot.pgn,
          snapshot.movePath,
          snapshot.savedWork,
          snapshot.isDirty,
        );
        if (warning) setSaveStatus(`Resume notice: ${warning}`);
        setBoardFlipped(snapshot.boardFlipped);
      }
    } catch (reason) {
      setSaveStatus(
        reason instanceof Error
          ? `Could not resume the previous session: ${reason.message}`
          : "Could not resume the previous session.",
      );
    } finally {
      setResumeSessionReady(true);
    }
  }, []);
  const {
    engineGame,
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
  } = useEngineGame({
    startingFen: currentNode.fen,
    startingNodeId: currentNodeId,
    settings,
    movePiece,
    onRecordMoves: recordGameMoves,
    onGameStart: ({ mode, whiteName: engineWhite, blackName: engineBlack, timeControl }) => {
      if (mode !== "engineEngine") return;
      setPgnHeaders({
        ...pgnHeaders,
        Event: "Engine vs Engine",
        White: engineWhite ?? "Engine 1",
        Black: engineBlack ?? "Engine 2",
        Result: "*",
        TimeControl: formatPgnTimeControl(timeControl),
      });
    },
    setActiveWorkspaceTool,
    updateDockVisibility,
    setSaveStatus,
  });

  useEffect(() => {
    if (!resumeSessionReady || engineGame) return;
    const movePath: string[] = [];
    for (const nodeId of path) {
      const san = tree[nodeId]?.san;
      if (!san) {
        setSaveStatus("Could not save the resume position: a move is missing.");
        return;
      }
      movePath.push(san);
    }

    try {
      saveResumeSession({
        pgn: getPgnForSave(),
        movePath,
        savedWork,
        isDirty,
        boardFlipped,
      });
    } catch (reason) {
      setSaveStatus(
        reason instanceof Error
          ? `Could not save the resume position: ${reason.message}`
          : "Could not save the resume position.",
      );
    }
  }, [
    boardFlipped,
    engineGame,
    getPgnForSave,
    isDirty,
    path,
    resumeSessionReady,
    savedWork,
    setSaveStatus,
    tree,
  ]);
  const displayedGame = engineGameBoard ?? game;
  const displayedFen = displayedGame.fen();
  useEffect(() => {
    setBoardMovePreview(null);
  }, [activeWorkspaceTool, displayedFen]);
  const previewGame = useMemo(
    () =>
      boardMovePreview &&
      isPreviewApplicable(boardMovePreview, displayedFen)
        ? createPreviewGame(boardMovePreview)
        : null,
    [boardMovePreview, displayedFen],
  );
  const boardDisplayGame = previewGame ?? displayedGame;
  const engineClock =
    engineGame &&
    engineGame.initialMilliseconds !== null &&
    engineGame.whiteClockMilliseconds !== null &&
    engineGame.blackClockMilliseconds !== null
      ? {
          whiteTimeMs: engineGame.whiteClockMilliseconds,
          blackTimeMs: engineGame.blackClockMilliseconds,
          incrementMs: engineGame.incrementMilliseconds,
        }
      : null;
  const displayedFlipped = engineGame?.flipped ?? boardFlipped;
  const reviewedMoveAtPosition =
    !engineGame ? reviewMoves?.[currentNodeId] : null;
  const reviewedMoveAfterPosition =
    !engineGame && currentNode.children.length > 0
      ? reviewMoves?.[currentNode.children[0]]
      : null;
  const reviewedEvaluation =
    reviewedMoveAtPosition?.afterEvaluation ??
    reviewedMoveAfterPosition?.beforeEvaluation ??
    null;
  const reviewedMate =
    reviewedMoveAtPosition?.afterMate ??
    reviewedMoveAfterPosition?.beforeMate ??
    null;
  const reviewedScore =
    reviewedMate !== null
      ? { kind: "mate" as const, value: reviewedMate }
      : reviewedEvaluation !== null
        ? { kind: "cp" as const, value: reviewedEvaluation }
        : null;
  const reviewBoardAnalysis = reviewedScore === null
    ? null
    : {
        fen: displayedFen,
        searchId: -1,
        score: reviewedScore,
        bestMove: settings.reviewShowBestMoveArrow
          ? reviewedMoveAfterPosition?.bestMove ?? null
          : null,
        principalVariations: [],
        isSearching: false,
      };
  const displayedAnalysis = reviewBoardAnalysis ??
    (engineBoardAnalysis?.fen === displayedFen
      ? engineBoardAnalysis
      : engineAnalysisAtPosition);
  const playBestMove = useCallback(() => {
    if (engineGame) {
      const bestMove =
        engineBoardAnalysis?.fen === displayedFen
          ? engineBoardAnalysis.bestMove
          : null;
      if (bestMove) applyEngineMove(bestMove);
      return;
    }

    if (displayedFen !== currentNode.fen) return;
    const bestMove =
      reviewedMoveAfterPosition?.bestMove ??
      engineAnalysisAtPosition?.bestMove;
    if (!bestMove) return;

    const error = addEngineVariation([bestMove], currentNodeId);
    if (error) setSaveStatus(`Could not add the best engine move: ${error}`);
  }, [
    addEngineVariation,
    applyEngineMove,
    currentNode.fen,
    currentNodeId,
    displayedFen,
    engineAnalysisAtPosition,
    engineBoardAnalysis,
    engineGame,
    reviewedMoveAfterPosition,
    setSaveStatus,
  ]);
  const displayedMaterialBalance =
    engineGameBoard
    ? getMaterialBalance(displayedGame)
    : materialBalance;
  const displayedCheckmate = displayedGame.isCheckmate();
  const displayedStalemate = displayedGame.isStalemate();
  const displayedDraw = displayedGame.isDraw();
  const displayedCheck = displayedGame.isCheck();
  const displayedLastMove = engineGameBoard
    ? engineGameMoves[engineGameMoves.length - 1] ?? null
    : lastMove;
  const previewHistory = previewGame?.history({ verbose: true }) ?? [];
  const boardLastMove = previewGame
    ? previewHistory[previewHistory.length - 1] ?? null
    : displayedLastMove;
  const boardMaterialBalance = previewGame
    ? getMaterialBalance(previewGame)
    : displayedMaterialBalance;
  const boardCheckmate = previewGame
    ? previewGame.isCheckmate()
    : displayedCheckmate;
  const boardStalemate = previewGame
    ? previewGame.isStalemate()
    : displayedStalemate;
  const boardDraw = previewGame ? previewGame.isDraw() : displayedDraw;
  const boardCheck = previewGame ? previewGame.isCheck() : displayedCheck;
  const boardCheckSquare = previewGame
    ? getCheckSquare(previewGame)
    : engineGame
      ? getCheckSquare(displayedGame)
      : checkSquare;

  const flipBoard = useCallback(() => {
    if (engineGame) {
      flipEngineGameBoard();
      return;
    }
    setBoardFlipped((flipped) => !flipped);
  }, [engineGame, flipEngineGameBoard]);

  const navigateWorkspace = useCallback(
    (tool: WorkspaceTool | "collections") => {
      if (tool === "collections") {
        setCollectionsOpen(true);
        return;
      }
      if (tool === "setup" && !setupDraft) startSetup();
      setActiveWorkspaceTool(tool);
      updateDockVisibility(true);
    },
    [setupDraft, startSetup, updateDockVisibility],
  );

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    void restoreUserMedia(initialSettings.current)
      .then((restored) => {
        if (!active) return;
        setSettings((previous) => ({
          ...previous,
          soundFiles: restored.soundFiles,
          customPieceAtlas: restored.customPieceAtlas,
          uiCustomFontFile: restored.uiCustomFontFile,
          boardTextures: restored.boardTextures,
          boardMosaics: restored.boardMosaics,
        }));
        setExternalMediaStorage(true);
        setSettingsPersistenceError(null);
      })
      .catch((reason) => {
        if (!active) return;
        setExternalMediaStorage(false);
        setMediaRestoreFailed(true);
        setSettingsPersistenceError(
          reason instanceof Error
            ? `Could not move custom media into app storage: ${reason.message}`
            : "Could not move custom media into app storage.",
        );
      })
      .finally(() => {
        if (active) setMediaStorageReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mediaStorageReady) return;
    try {
      saveSettings(settings, isTauri() && externalMediaStorage);
      if (!mediaRestoreFailed) setSettingsPersistenceError(null);
    } catch (reason) {
      setSettingsPersistenceError(
        reason instanceof Error
          ? `Could not save preferences: ${reason.message}`
          : "Could not save preferences in this app storage.",
      );
    }

  }, [settings, mediaStorageReady, externalMediaStorage, mediaRestoreFailed]);

  useEffect(() => {
    setDockWidth(settings.workspaceDockWidth);
  }, [settings.workspaceDockWidth]);

  useEffect(() => {
    if (settings.uiFontFamily !== "custom" || !settings.uiCustomFontFile) {
      setCustomFontError(null);
      return;
    }

    let active = true;
    const source = settings.uiCustomFontFile.replace(/["\\]/g, "\\$&");
    const fontFace = new FontFace(
      "Cheslyze Custom Font",
      `url("${source}")`,
    );
    void fontFace
      .load()
      .then((loadedFont) => {
        if (!active) return;
        document.fonts.add(loadedFont);
        setCustomFontError(null);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setCustomFontError(
          reason instanceof Error
            ? `Could not load custom font: ${reason.message}`
            : "Could not load custom font.",
        );
      });

    return () => {
      active = false;
      document.fonts.delete(fontFace);
    };
  }, [settings.uiFontFamily, settings.uiCustomFontFile]);

  useEffect(() => {
    if (settings.workspaceDockVisible !== null) {
      setDockVisibleState(settings.workspaceDockVisible);
      return;
    }
    const mediaQuery = window.matchMedia("(min-width: 1000px)");
    const syncVisibility = () => setDockVisibleState(mediaQuery.matches);
    syncVisibility();
    mediaQuery.addEventListener("change", syncVisibility);
    return () => mediaQuery.removeEventListener("change", syncVisibility);
  }, [settings.workspaceDockVisible]);

  useAppKeyboardShortcuts({
    shortcuts: settings.keyboardShortcuts,
    disabled: settingsModalOpen,
    navigateLine,
    flipBoard,
    toggleSound,
    toggleDock,
    openSettings: openSettingsModal,
    playBestMove,
    openShortcutHelp,
    toggleCoordinates,
    toggleLegalMoveHints,
    toggleEngineArrow,
    toggleEvaluationBar,
  });

  const handleEngineAnalysisLinesChange = useCallback(
    (
      fen: string,
      lines: EngineAnalysisEvent[],
      engine: "primary" | "comparison" | "additional",
      engineId?: string,
    ) => {
      if (engine === "primary" || engine === "comparison") {
        const previousEngineId = engineLineSourceByRole.current.get(engine);
        if (previousEngineId && previousEngineId !== engineId) {
          removeEngineLineSource(engineLinesByFen.current, previousEngineId);
        }
        if (engineId) engineLineSourceByRole.current.set(engine, engineId);
        else engineLineSourceByRole.current.delete(engine);
      }
      if (engineId) {
        updateEngineLineCache(engineLinesByFen.current, fen, engineId, lines);
      }
    },
    [],
  );

  async function handleSaveGame() {
    if (savedWork) {
      try {
        await savePgnGame();
        setCollectionsOpen(true);
      } catch {
        // The save hook displays the failure in the save status.
      }
      return;
    }

    setSaveDestinationOpen(true);
    setSaveDestinationLoading(true);
    setSaveDestinationError(null);
    try {
      if (!isTauri()) {
        throw new Error("Saving is available in the desktop app.");
      }
      const collections = await invoke<SaveCollection[]>("list_collections");
      setSaveCollections(collections);
      const defaultCollection = collections.find(
        (collection) => collection.name === "My PGNs",
      );
      setSaveDestinationId(defaultCollection?.id.toString() ?? "my-pgns");
    } catch (reason) {
      setSaveDestinationError(
        reason instanceof Error ? reason.message : String(reason),
      );
    } finally {
      setSaveDestinationLoading(false);
    }
  }

  async function saveToSelectedCollection() {
    setSaveDestinationError(null);
    try {
      const collectionId =
        saveDestinationId === "my-pgns" ? undefined : Number(saveDestinationId);
      await savePgnGame(collectionId);
      setSaveDestinationOpen(false);
      setCollectionsOpen(true);
    } catch (reason) {
      setSaveDestinationError(
        reason instanceof Error ? reason.message : String(reason),
      );
    }
  }

  function startNewAnalysis() {
    const unsavedWork = isDirty
      ? [engineGame ? "your game moves" : "your analysis"]
      : [];
    if (
      unsavedWork.length > 0 &&
      !window.confirm(
        `Start a new analysis without saving ${unsavedWork.join(" and ")}?\n\nUnsaved changes will be lost.`,
      )
    ) {
      return false;
    }
    if (engineGame) clearEngineGame();
    setBoardFlipped(false);
    newGame();
    return true;
  }

  const {
    topIsWhite,
    topSide,
    bottomSide,
    topName,
    bottomName,
    topRating,
    bottomRating,
    topClock,
    bottomClock,
    topCaptured,
    bottomCaptured,
    topMaterialAdvantage,
    bottomMaterialAdvantage,
  } = getBoardPlayerPresentation({
    engineGame,
    boardFlipped,
    whiteName,
    blackName,
    whiteRating,
    blackRating,
    whiteClock,
    blackClock,
    capturedPieces,
    materialBalance: boardMaterialBalance,
  });
  const displayNode = engineGame
    ? {
        id: "external-game-position",
        fen: displayedFen,
        san: null,
        parentId: null,
        children: [],
      }
    : currentNode;
  const boardCurrentNode = previewGame
    ? { ...displayNode, fen: previewGame.fen(), arrows: [], highlights: [] }
    : displayNode;
  const boardTopCaptured = previewGame ? [] : topCaptured;
  const boardBottomCaptured = previewGame ? [] : bottomCaptured;
  const customThemeColors =
    settings.appTheme === "custom" ? getCustomThemeColors(settings) : null;
  const appearanceStyle = {
    "--piece-scale": settings.pieceScale / 100,
    "--app-font-family": getUiFontStack(
      settings.uiFontFamily,
      settings.uiCustomFontName,
      Boolean(settings.uiCustomFontFile),
    ),
    "--ui-font-scale": settings.uiFontScale / 100,
    ...(customThemeColors ?? {}),
    ...(settings.boardTheme === "custom"
      ? {
          "--board-light": settings.customBoardLight,
          "--board-dark": settings.customBoardDark,
        }
      : {}),
  } as CSSProperties;

  return (
    <div
      data-app-theme={settings.appTheme}
      data-custom-theme-light={
        customThemeColors?.colorScheme === "light" ? "true" : undefined
      }
      data-board-theme={settings.boardTheme}
      data-high-contrast={settings.highContrast}
      style={appearanceStyle}
      className="app-shell flex h-dvh min-h-0 w-full overflow-hidden bg-[var(--bg-app)] text-[var(--text-main)]"
    >
      <AppSidebar
        activeTool={activeWorkspaceTool}
        collectionsOpen={collectionsOpen}
        onNavigate={navigateWorkspace}
        onOpenSettings={openSettingsModal}
      />
      <main className="app-main flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader
          gameTitle={engineGame
              ? engineGame.mode === "human"
                ? "Player vs Player"
                : engineGame.mode === "engineEngine"
                  ? "Engine vs Engine"
                  : "Play vs Engine"
              : gameTitle
          }
          gameSubtitle={engineGame ? "" : gameSubtitle}
          gameStatus={engineGame ? (
            <EngineGameStatus
              mode={engineGame.mode}
              playerColor={engineGame.playerColor}
              engineDepthLimit={engineGame.engineDepthLimit}
              engineNodeLimit={engineGame.engineNodeLimit}
              moveCount={engineGame.moves.length}
              result={engineGame.result}
            />
          ) : null}
          settings={settings}
          autoSave={settings.autoSavePgn}
          saveStatus={saveStatus}
          onSaveGame={() => void handleSaveGame()}
          onToggleSound={toggleSound}
          onOpenSettings={openSettingsModal}
          onNewGame={startNewAnalysis}
          dockVisible={dockVisible}
          onToggleDock={() => updateDockVisibility((visible) => !visible)}
          hasUnsavedChanges={isDirty}
        />

        <div className="app-workspace relative flex min-h-0 flex-1 overflow-hidden">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col min-[760px]:flex-row">
            <BoardWorkspace
              game={boardDisplayGame}
              boardSize={settings.workspaceBoardSize}
              onBoardSizeChange={(workspaceBoardSize) =>
                setSettings((previous) => ({
                  ...previous,
                  workspaceBoardSize,
                }))
              }
              movePiece={playBoardMove}
              boardFlipped={displayedFlipped}
              currentNode={boardCurrentNode}
              setupDraft={engineGame ? null : setupDraft}
              engineArrowsEnabled={!previewGame && !engineGame}
              cachedEngineAnalysis={displayedAnalysis}
              reviewBestMoveArrow={
                previewGame || !settings.reviewShowBestMoveArrow
                  ? null
                  : (() => {
                const nextMoveId = displayNode.children[0];
                const nextReview = nextMoveId ? reviewMoves?.[nextMoveId] : null;
                const arrow = nextReview
                  ? getEngineArrow(displayedGame, nextReview.bestMove)
                  : null;
                return arrow
                  ? {
                    ...arrow,
                    multiPv: 0,
                    color: settings.engineArrowColors.primary,
                  }
                  : null;
              })()}
              moveQuality={
                previewGame || engineGame
                  ? null
                  : reviewClassifications?.[currentNodeId] ??
                    (openingMoveIds.includes(currentNodeId) ? "book" : null) ??
                    liveMoveClassifications[currentNodeId] ??
                    null
              }
              evaluationActive={
                engineGame
                  ? Boolean(displayedAnalysis)
                  : showEvaluationBar || Boolean(reviewBoardAnalysis)
              }
              lastMove={
                boardLastMove
                  ? { from: boardLastMove.from, to: boardLastMove.to }
                  : null
              }
              suppressMoveAnimation={
                engineGame?.suppressLastMoveAnimation ?? false
              }
              checkSquare={boardCheckSquare}
              settings={settings}
              allowPositionEdit={!engineGame}
              premoveColor={
                engineGame?.mode === "engine" && settings.premoveEnabled
                  ? engineGame.playerColor
                  : null
              }
              premoveMove={engineGamePremove}
              onPremove={queueEnginePremove}
              onMoveNavigation={engineGame ? null : navigateLine}
              canGoPrevious={Boolean(currentNode.parentId)}
              canGoNext={currentNode.children.length > 0}
              onFlipBoard={flipBoard}
              onClearBoard={() => {
                if (engineGame) return;
                clearSetupBoard();
                setActiveWorkspaceTool("setup");
                updateDockVisibility(true);
              }}
              onResetToStart={() => {
                if (engineGame) return;
                newGame();
                setBoardFlipped(false);
              }}
              onStartSetup={() => {
                startSetup();
                setActiveWorkspaceTool("setup");
                updateDockVisibility(true);
              }}
              onCancelSetup={cancelSetup}
              topPlayer={{
                side: topSide,
                name: topName,
                rating: topRating,
                clock: topClock,
                captured: boardTopCaptured,
                materialAdvantage: topMaterialAdvantage,
                toMove: boardDisplayGame.turn() === (topIsWhite ? "w" : "b"),
              }}
              bottomPlayer={{
                side: bottomSide,
                name: bottomName,
                rating: bottomRating,
                clock: bottomClock,
                captured: boardBottomCaptured,
                materialAdvantage: bottomMaterialAdvantage,
                toMove: boardDisplayGame.turn() === (topIsWhite ? "b" : "w"),
              }}
              isCheckmate={boardCheckmate}
              isStalemate={boardStalemate}
              isDraw={boardDraw}
              isCheck={boardCheck}
              onSetupSquareClick={editSetupSquare}
              onUpdateNode={
                engineGame
                  ? () => undefined
                  : updateNode
              }
            />

            {dockVisible && (
              <DockResizeHandle
                width={dockWidth}
                onResize={setDockWidth}
                onResizeEnd={(width) =>
                  setSettings((previous) => ({
                    ...previous,
                    workspaceDockWidth: width,
                  }))
                }
              />
            )}

            <WorkspaceToolsPanel
              dockWidth={clampDockWidth(dockWidth, window.innerWidth)}
              dockVisible={dockVisible}
              settingsModalOpen={settingsModalOpen}
              collectionsOpen={collectionsOpen}
              onCloseCollections={() => setCollectionsOpen(false)}
              activeTool={activeWorkspaceTool}
              onActiveToolChange={setActiveWorkspaceTool}
              onCloseDock={() => updateDockVisibility(false)}
              pieceSet={settings.pieceSet}
              pieceSpriteSheet={settings.customPieceAtlas}
              engineArrowColors={settings.engineArrowColors}
              onEngineAnalysisLinesChange={handleEngineAnalysisLinesChange}
              onPreviewMoves={handleMovePreview}
              reviewClassifications={reviewClassifications}
              reviewMoves={reviewMoves}
              onOpeningMoveIdsChange={setOpeningMoveIds}
              onReviewMoves={setReviewMoves}
              onReviewClassifications={setReviewClassifications}
              tree={tree}
              fen={displayedFen}
              pgn={pgn}
              currentNodeId={currentNodeId}
              currentNode={currentNode}
              onPromoteMove={promoteMove}
              headers={pgnHeaders}
              savedWork={savedWork}
              libraryRefreshToken={libraryRefreshToken}
              onDeleteSavedGame={(gameId) => {
                session.forgetDeletedGame(gameId);
                setSaveStatus("Game removed from the Library.");
              }}
              onMoveSavedGame={(location) => {
                if (savedWork?.gameId === location.gameId) {
                  updateSavedWorkLocation(location);
                  setSaveStatus(`Game moved to ${location.collectionName}.`);
                }
              }}
              isDirty={isDirty}
              autoSave={settings.autoSavePgn}
              saveStatus={saveStatus}
              moveCount={moveCount}
              variationCount={variationCount}
              moveNumber={displayedGame.moveNumber()}
              setupDraft={setupDraft}
              setupSelectedPiece={setupSelectedPiece}
              onStartSetup={startSetup}
              onCancelSetup={cancelSetup}
              onSelectSetupPiece={setSetupSelectedPiece}
              onSetupTurnChange={(turn) =>
                setSetupDraft((draft) => (draft ? { ...draft, turn } : draft))
              }
              onSetupCastlingChange={changeSetupCastlingRight}
              onApplySetup={applySetup}
              onEngineBoardAnalysisChange={setEngineBoardAnalysis}
              playColor={
                engineGame?.playerColor ??
                (pgnHeaders.Player === "Black" ? "b" : "w")
              }
              gameMode={engineGame?.mode ?? null}
              engineClock={engineClock}
              gameDepthLimit={engineGame?.engineDepthLimit ?? null}
              gameNodeLimit={engineGame?.engineNodeLimit ?? null}
              engineGameOptions={
                engineGame?.engineStrengthOptions ?? EMPTY_UCI_OPTIONS
              }
              gameActive={Boolean(engineGame)}
              onStartGame={startGame}
              onEndGame={endGame}
              onEnginePlayMove={applyEngineMove}
              onMoveNavigation={navigateLine}
              onNavigate={navigate}
              onDeleteMove={deleteMove}
              onAddEngineVariation={
                engineGame ? undefined : addEngineVariation
              }
              onUpdateNode={updateNode}
              onUpdateHeaders={(headers) => {
                setPgnHeaders(headers);
                setBoardFlipped(headers.Player === "Black");
              }}
              onImportFen={(fen) => {
                const error = importFen(fen);
                if (!error) {
                  setBoardFlipped(false);
                }
                return error;
              }}
              onImportPgn={(source) => {
                const error = importPgn(source);
                if (!error) {
                  setBoardFlipped(parsePgn(source).headers.Player === "Black");
                }
                return error;
              }}
              onApplyPgnEdit={(source) => {
                const error = applyPgnEdit(source);
                if (!error) {
                  setBoardFlipped(parsePgn(source).headers.Player === "Black");
                }
                return error;
              }}
              onPlayOpeningMove={playSanMove}
              onLoadSavedWork={(source, work) => {
                const error = loadSavedWork(source, work);
                if (!error) {
                  clearEngineGame();
                  setBoardFlipped(parsePgn(source).headers.Player === "Black");
                  setActiveWorkspaceTool("moves");
                  setCollectionsOpen(false);
                }
                return error;
              }}
            />
          </div>
        </div>
      </main>

      <SaveDestinationDialog
        isOpen={saveDestinationOpen}
        loading={saveDestinationLoading}
        error={saveDestinationError}
        collections={saveCollections}
        collectionId={saveDestinationId}
        onCollectionChange={setSaveDestinationId}
        onClose={() => setSaveDestinationOpen(false)}
        onSave={() => void saveToSelectedCollection()}
      />

      {settingsModalMounted && (
        <Suspense fallback={null}>
          <SettingsModal
            isOpen={settingsModalOpen}
            initialSection={settingsSectionToOpen}
            settings={settings}
            onUpdate={setSettings}
            onClose={() => setSettingsModalOpen(false)}
            persistenceError={settingsPersistenceError}
            customFontError={customFontError}
            onOpenLibrary={() => {
              setSettingsModalOpen(false);
              setCollectionsOpen(true);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
