import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import {
  BookOpen,
  ClipboardCheck,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  FolderOpen,
  List,
  MessageSquareText,
  Play,
  Settings2,
  Users,
  X,
} from "lucide-react";
import type { PgnHeaders } from "../logic/pgn";
import MoveList from "./MoveList";
import AnalysisDetails from "./AnalysisDetails";
import type { PositionNode, PositionTree } from "../logic/types";
import type { GameMode, TimeControl } from "../../engines/EnginePanel";
import type { EngineSearchClock } from "../../engines/engineGameTypes";
import type { UciOptionValue } from "../../engines/engineLibrary";
import FenPanel from "./FenPanel";
import type { LoadedWork } from "./SavedWorkPanel";
import type { PgnGameLocation } from "../logic/pgnLibrary";
import type { SelectedCollection } from "../collections/types";
import BoardSetupPanel from "./BoardSetupPanel";
import type { SetupPiece, SetupPositionDraft } from "../logic/types";
import type {
  EngineAnalysisEvent,
  EngineBoardAnalysis,
  EngineDebugEvent,
  EngineLogEntry,
} from "../../engines/types";
import type { NavigationDirection } from "../logic/navigation";
import type { AppSettings, PieceSet } from "../../settings/settingsModel";
import ScrollArea from "../../../shared/ui/ScrollArea";
import useDismissableLayer from "../../../shared/ui/useDismissableLayer";
import {
  NavigationButton,
  WorkspaceSectionResizeHandle,
} from "./WorkspacePanelControls";
import type { ReviewClassification, ReviewedMove } from "../logic/gameReview";
import { getReviewedMoveForPosition } from "../logic/gameReview";
import type { MoveSequencePreview } from "../logic/movePreview";

const EnginePanel = lazy(() => import("../../engines/EnginePanel"));
const OpeningsPanel = lazy(() => import("./OpeningsPanel"));
const PgnPanel = lazy(() => import("./PgnPanel"));
const SavedWorkPanel = lazy(() => import("./SavedWorkPanel"));
const GameReviewPanel = lazy(() => import("../review/GameReviewPanel"));
const OnlineAccountsPanel = lazy(() => import("./OnlineAccountsPanel"));
const MAX_ENGINE_LOG_ENTRIES = 5000;

type Props = {
  tree: PositionTree;
  fen: string;
  pgn: string;
  currentNodeId: string;
  currentNode: PositionNode;
  headers: PgnHeaders;
  savedWork: PgnGameLocation | null;
  libraryRefreshToken: number;
  onDeleteSavedGame: (gameId: number) => void;
  onMoveSavedGame: (location: PgnGameLocation) => void;
  isDirty: boolean;
  autoSave: boolean;
  saveStatus: string | null;
  moveCount: number;
  variationCount: number;
  moveNumber: number;
  setupDraft: SetupPositionDraft | null;
  setupSelectedPiece: SetupPiece | null;
  onStartSetup: () => void;
  onCancelSetup: () => void;
  onSelectSetupPiece: (piece: SetupPiece | null) => void;
  onSetupTurnChange: (turn: "w" | "b") => void;
  onSetupCastlingChange: (right: string, enabled: boolean) => void;
  onApplySetup: () => string | null;
  onEngineBoardAnalysisChange: (analysis: EngineBoardAnalysis | null) => void;
  onEngineAnalysisLinesChange: (
    fen: string,
    lines: EngineAnalysisEvent[],
    engine: "primary" | "comparison" | "additional",
    engineId?: string,
  ) => void;
  playColor: "w" | "b" | null;
  gameMode: GameMode | null;
  engineClock: EngineSearchClock | null;
  gameDepthLimit: number | null;
  gameNodeLimit: number | null;
  engineGameOptions: UciOptionValue[];
  gameActive: boolean;
  onStartGame: (
    mode: GameMode,
    playerColor: "w" | "b",
    timeControl: TimeControl,
    engineDepthLimit: number | null,
    engineNodeLimit: number | null,
    strengthOptions: UciOptionValue[],
  ) => void;
  onEndGame: () => void;
  onEnginePlayMove: (uciMove: string) => void;
  onMoveNavigation: (direction: NavigationDirection) => void;
  onNavigate: (nodeId: string) => void;
  onDeleteMove: (nodeId: string) => void;
  onPromoteMove: (nodeId: string) => void;
  onAddEngineVariation?: (
    moves: string[],
    fromNodeId?: string,
  ) => string | null;
  onUpdateNode: (
    nodeId: string,
    updates: Pick<
      PositionNode,
      "comment" | "annotations" | "arrows" | "highlights"
    >,
  ) => void;
  onUpdateHeaders: (headers: PgnHeaders) => void;
  onImportFen: (fen: string) => string | null;
  onImportPgn: (pgn: string) => string | null;
  onApplyPgnEdit: (pgn: string) => string | null;
  onPlayOpeningMove: (san: string) => string | null;
  onPreviewMoves: (preview: MoveSequencePreview | null) => void;
  onLoadSavedWork: (pgn: string, work: LoadedWork) => string | null;
  pieceSet: PieceSet;
  pieceSpriteSheet: string | null;
  engineArrowColors: AppSettings["engineArrowColors"];
  dockVisible: boolean;
  settingsModalOpen: boolean;
  collectionsOpen: boolean;
  onCloseCollections: () => void;
  dockWidth?: number;
  activeTool: WorkspaceTool;
  onActiveToolChange: (tool: WorkspaceTool) => void;
  onCloseDock: () => void;
  reviewClassifications: Record<string, ReviewClassification> | null;
  reviewMoves: Record<string, ReviewedMove> | null;
  onOpeningMoveIdsChange: (nodeIds: string[]) => void;
  onReviewMoves: (moves: Record<string, ReviewedMove> | null) => void;
  onReviewClassifications: (
    classifications: Record<string, ReviewClassification> | null,
  ) => void;
};

export type WorkspaceTool =
  | "none"
  | "moves"
  | "review"
  | "related"
  | "notes"
  | "openings"
  | "setup"
  | "engine"
  | "play"
  | "accounts"
  | "importExport";

const WORKSPACE_TOOLS: Array<{ id: WorkspaceTool; label: string; icon: ReactNode }> = [
  { id: "moves", label: "Moves", icon: <List size={16} /> },
  { id: "review", label: "Game review", icon: <ClipboardCheck size={16} /> },
  { id: "related", label: "Related tools", icon: <BookOpen size={16} /> },
  { id: "notes", label: "Notes", icon: <MessageSquareText size={16} /> },
  { id: "openings", label: "Openings", icon: <BookOpen size={16} /> },
  { id: "setup", label: "Board setup", icon: <Settings2 size={16} /> },
  { id: "engine", label: "Engine", icon: <Cpu size={16} /> },
  { id: "play", label: "Play", icon: <Play size={16} /> },
  { id: "accounts", label: "Accounts", icon: <Users size={16} /> },
  { id: "importExport", label: "Import / export", icon: <FileText size={16} /> },
];
export default function WorkspaceToolsPanel({
  tree,
  fen,
  pgn,
  currentNodeId,
  currentNode,
  headers,
  savedWork,
  libraryRefreshToken,
  onDeleteSavedGame,
  onMoveSavedGame,
  isDirty,
  autoSave,
  saveStatus,
  moveCount,
  variationCount,
  moveNumber,
  setupDraft,
  setupSelectedPiece,
  onStartSetup,
  onCancelSetup,
  onSelectSetupPiece,
  onSetupTurnChange,
  onSetupCastlingChange,
  onApplySetup,
  onEngineBoardAnalysisChange,
  onEngineAnalysisLinesChange,
  playColor,
  gameMode,
  engineClock,
  gameDepthLimit,
  gameNodeLimit,
  engineGameOptions,
  gameActive,
  onStartGame,
  onEndGame,
  onEnginePlayMove,
  onMoveNavigation,
  onNavigate,
  onDeleteMove,
  onPromoteMove,
  onAddEngineVariation,
  onUpdateNode,
  onUpdateHeaders,
  onImportFen,
  onImportPgn,
  onApplyPgnEdit,
  onPlayOpeningMove,
  onPreviewMoves,
  onLoadSavedWork,
  pieceSet,
  pieceSpriteSheet,
  engineArrowColors,
  dockVisible,
  settingsModalOpen,
  collectionsOpen,
  onCloseCollections,
  dockWidth = 320,
  activeTool,
  onActiveToolChange,
  onCloseDock,
  reviewClassifications,
  reviewMoves,
  onOpeningMoveIdsChange,
  onReviewMoves,
  onReviewClassifications,
}: Props) {
  const [desktopDock, setDesktopDock] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 760px)").matches,
  );
  const [collectionsRefreshToken, setCollectionsRefreshToken] = useState(0);
  const [selectedCollection, setSelectedCollection] =
    useState<SelectedCollection>(null);
  const [positionIndexing, setPositionIndexing] = useState(false);
  const [openingsPanelOpened, setOpeningsPanelOpened] = useState(false);
  const [reviewPanelOpened, setReviewPanelOpened] = useState(false);
  const [enginePaneSize, setEnginePaneSize] = useState(38);
  const lastBottomTool = useRef<WorkspaceTool>("moves");
  const collectionsDialogRef = useRef<HTMLElement>(null);
  const [engineLogs, setEngineLogs] = useState<EngineLogEntry[]>([]);
  const [engineLogsError, setEngineLogsError] = useState<string | null>(null);
  const pendingEngineLogs = useRef<EngineLogEntry[]>([]);
  const engineLogFlushTimer = useRef<number | null>(null);
  const reviewedMoveAtPosition =
    currentNode.fen === fen && !gameActive
      ? getReviewedMoveForPosition(tree, currentNodeId, reviewMoves)
      : null;
  const reviewPv = reviewedMoveAtPosition
    ? reviewedMoveAtPosition.bestContinuation.length > 0
      ? reviewedMoveAtPosition.bestContinuation
      : reviewedMoveAtPosition.bestMove
        ? [reviewedMoveAtPosition.bestMove]
        : []
    : [];
  const reviewEngineLine: EngineAnalysisEvent | null =
    reviewedMoveAtPosition &&
    reviewedMoveAtPosition.beforeEvaluation !== null &&
    reviewPv.length > 0
      ? {
          engineId: "review",
          searchId: 0,
          depth: null,
          multiPv: 1,
          score: {
            kind: "cp",
            value: reviewedMoveAtPosition.beforeEvaluation,
          },
          pv: reviewPv,
          bestMove: reviewedMoveAtPosition.bestMove,
        }
      : null;

  useDismissableLayer({
    enabled: collectionsOpen,
    containerRef: collectionsDialogRef,
    onDismiss: onCloseCollections,
  });

  function clearEngineLogs() {
    pendingEngineLogs.current = [];
    if (engineLogFlushTimer.current !== null) {
      window.clearTimeout(engineLogFlushTimer.current);
      engineLogFlushTimer.current = null;
    }
    setEngineLogs([]);
  }

  useEffect(() => {
    if (!dockVisible) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (!desktopDock) onCloseDock();
      else if (activeTool !== "moves" && activeTool !== "none") {
        onActiveToolChange("moves");
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [
    activeTool,
    desktopDock,
    dockVisible,
    onActiveToolChange,
    onCloseDock,
  ]);

  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    void listen<EngineDebugEvent>("engine-debug", ({ payload }) => {
      pendingEngineLogs.current.push({ ...payload, receivedAt: Date.now() });
      if (engineLogFlushTimer.current !== null) return;
      engineLogFlushTimer.current = window.setTimeout(() => {
        const batch = pendingEngineLogs.current;
        pendingEngineLogs.current = [];
        engineLogFlushTimer.current = null;
        if (batch.length > 0) {
          setEngineLogs((entries) =>
            [...entries, ...batch].slice(-MAX_ENGINE_LOG_ENTRIES),
          );
        }
      }, 100);
    })
      .then((stopListening) => {
        if (disposed) stopListening();
        else unlisten = stopListening;
      })
      .catch((reason: unknown) => {
        if (!disposed) {
          setEngineLogsError(
            reason instanceof Error ? reason.message : String(reason),
          );
        }
      });

    return () => {
      disposed = true;
      unlisten?.();
      if (engineLogFlushTimer.current !== null) {
        window.clearTimeout(engineLogFlushTimer.current);
        engineLogFlushTimer.current = null;
      }
      pendingEngineLogs.current = [];
    };
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 760px)");
    const updateLayout = () => setDesktopDock(mediaQuery.matches);
    mediaQuery.addEventListener("change", updateLayout);
    return () => mediaQuery.removeEventListener("change", updateLayout);
  }, []);

  useEffect(() => {
    if (activeTool !== "play" && activeTool !== "engine") {
      lastBottomTool.current = activeTool;
    }
  }, [activeTool]);

  useEffect(() => {
    if (activeTool === "openings") {
      setOpeningsPanelOpened(true);
    } else if (activeTool === "related") {
      setOpeningsPanelOpened(true);
    } else if (activeTool === "review") {
      setReviewPanelOpened(true);
    }
  }, [activeTool]);

  const bottomTool = activeTool === "play" ? lastBottomTool.current : activeTool;
  const selectedPanel = WORKSPACE_TOOLS.find(
    (panel) => panel.id === bottomTool,
  ) ?? WORKSPACE_TOOLS[0];
  const relatedToolActive =
    bottomTool === "related" ||
    bottomTool === "openings";

  function focusEngineControls() {
    document
      .getElementById("workspace-engine-panel")
      ?.querySelector<HTMLElement>("select, button")
      ?.focus();
  }

  return (
    <>
      {collectionsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="collections-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 backdrop-blur-sm sm:p-4"
        >
          <section
            ref={collectionsDialogRef}
            className="flex h-[min(820px,96dvh)] w-full max-w-7xl flex-col overflow-hidden rounded-xl border border-[var(--border-medium)] bg-[var(--bg-panel)] shadow-2xl"
          >
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-main)]">
                <FolderOpen size={16} className="text-[var(--accent-engine)]" />
                <h2 id="collections-dialog-title">Collections</h2>
              </div>
              <button
                type="button"
                aria-label="Close collections"
                onClick={onCloseCollections}
                className="grid size-8 place-items-center rounded-md text-[var(--text-muted)] transition hover:bg-white/[0.06] hover:text-[var(--text-main)]"
              >
                <X size={15} />
              </button>
            </header>
            <ScrollArea className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
              <Suspense fallback={<PanelLoading />}>
                <SavedWorkPanel
                  currentFen={fen}
                  refreshToken={collectionsRefreshToken}
                  isDirty={isDirty}
                  autoSave={autoSave}
                  savedWork={savedWork}
                  libraryRefreshToken={libraryRefreshToken}
                  onDeleteSavedGame={onDeleteSavedGame}
                  onMoveSavedGame={onMoveSavedGame}
                  saveStatus={saveStatus}
                  onCollectionSelectionChange={setSelectedCollection}
                  onIndexingChange={setPositionIndexing}
                  onLoad={(loadedPgn, work) =>
                    onLoadSavedWork(loadedPgn, work)
                  }
                />
              </Suspense>
            </ScrollArea>
          </section>
        </div>
      )}
      {dockVisible && !desktopDock && (
        <button
          type="button"
          aria-label="Close tools panel"
          onClick={onCloseDock}
          className="fixed inset-0 z-30 cursor-default bg-black/20"
        />
      )}
      <section
        role={desktopDock ? "region" : "dialog"}
        aria-modal={!desktopDock && dockVisible}
        aria-hidden={!dockVisible}
        aria-label="Workspace tools"
        className={[
          "relative z-40 flex min-h-0 min-w-0 flex-col overflow-hidden border-[var(--border-subtle)] bg-[var(--bg-panel)]",
          !dockVisible ? "hidden" : "",
          desktopDock
            ? "relative h-full shrink-0 border-l"
            : "fixed inset-x-0 bottom-0 h-[min(48dvh,520px)] rounded-t-lg border-t shadow-[0_-8px_24px_rgba(0,0,0,0.22)]",
        ].join(" ")}
        style={desktopDock ? { width: dockWidth } : undefined}
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <section
            id="workspace-engine-pane"
            aria-label="Live engine"
            className="flex min-h-0 min-w-0 flex-col overflow-hidden"
            style={{ flex: `0 0 ${enginePaneSize}%`, order: 1 }}
          >
              <ScrollArea
                id="workspace-engine-panel"
                className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--bg-panel)]"
              >
                <Suspense fallback={<PanelLoading />}>
                  <EnginePanel
                    fen={fen}
                    reviewEngineLine={reviewEngineLine}
                    activeTool={activeTool === "play" ? "play" : "engine"}
                    engineLogs={engineLogs}
                    engineLogsError={engineLogsError}
                    onClearEngineLogs={clearEngineLogs}
                    onBoardAnalysisChange={onEngineBoardAnalysisChange}
                    onAnalysisLinesChange={onEngineAnalysisLinesChange}
                    onAddEngineVariation={onAddEngineVariation}
                    engineArrowColors={engineArrowColors}
                    playColor={playColor}
                    gameMode={gameMode}
                    engineClock={engineClock}
                    gameDepthLimit={gameDepthLimit}
                    gameNodeLimit={gameNodeLimit}
                    engineGameOptions={engineGameOptions}
                    gameActive={gameActive}
                    onStartGame={onStartGame}
                    onEndGame={onEndGame}
                    onEnginePlayMove={onEnginePlayMove}
                    onPreviewMoves={onPreviewMoves}
                  />
                </Suspense>
              </ScrollArea>
          </section>
          <WorkspaceSectionResizeHandle
            value={enginePaneSize}
            onResize={(size) => {
              const enginePane =
                document.getElementById("workspace-engine-pane");
              if (enginePane) enginePane.style.flex = `0 0 ${size}%`;
            }}
            onResizeEnd={setEnginePaneSize}
            reverse={false}
          />
          <section
            aria-label="Contextual tools"
            className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-[var(--border-subtle)]"
            style={{ order: 3 }}
          >
            <div
              role="tablist"
              aria-label="Analysis tools"
              className="flex h-10 shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-2"
            >
              {[
                { id: "moves" as const, label: "Moves", icon: <List size={14} /> },
                {
                  id: "review" as const,
                  label: "Game review",
                  icon: <ClipboardCheck size={14} />,
                },
                {
                  id: "related" as const,
                  label: "Related tools",
                  icon: <BookOpen size={14} />,
                },
              ].map(({ id, label, icon }) => {
                const selected =
                  id === "related"
                    ? relatedToolActive
                    : bottomTool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`workspace-tab-${id}`}
                    aria-selected={selected}
                    aria-controls={`workspace-tabpanel-${id}`}
                    onClick={() => onActiveToolChange(id)}
                    className={[
                      "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors",
                      selected
                        ? "border-[var(--border-medium)] bg-[var(--bg-panel)] text-[var(--text-main)] shadow-sm"
                        : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]",
                    ].join(" ")}
                  >
                    <span className={selected ? "text-[var(--accent-engine)]" : ""}>
                      {icon}
                    </span>
                    {label}
                  </button>
                );
              })}
            </div>
            <section
              aria-label={selectedPanel.label}
              className="flex min-h-0 min-w-0 flex-1 flex-col"
            >
              <ScrollArea
                id="workspace-tool-panel"
                className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--bg-panel)]"
              >
                <div
                  role="tabpanel"
                  id="workspace-tabpanel-moves"
                  aria-labelledby="workspace-tab-moves"
                  className={bottomTool === "moves" ? "" : "hidden"}
                >
                  <MoveList
                    tree={tree}
                    reviewClassifications={reviewClassifications}
                    onOpeningMoveIdsChange={onOpeningMoveIdsChange}
                    currentNodeId={currentNodeId}
                    timeControl={headers.TimeControl ?? null}
                    onNavigate={onNavigate}
                    onDeleteMove={onDeleteMove}
                    onPromoteMove={onPromoteMove}
                    onPreviewMoves={onPreviewMoves}
                    readOnly={gameActive}
                  />
                </div>
                <div
                  role="tabpanel"
                  id="workspace-tabpanel-review"
                  aria-labelledby="workspace-tab-review"
                  className={bottomTool === "review" ? "" : "hidden"}
                >
                  {reviewPanelOpened && (
                    <Suspense fallback={<PanelLoading />}>
                      <GameReviewPanel
                        tree={tree}
                        currentFen={fen}
                        currentNodeId={currentNodeId}
                        headers={headers}
                        gameActive={gameActive}
                        engineLogs={engineLogs}
                        engineLogsError={engineLogsError}
                        onClearEngineLogs={clearEngineLogs}
                        active={
                          dockVisible &&
                          bottomTool === "review" &&
                          !settingsModalOpen
                        }
                        onNavigate={onNavigate}
                        onAddEngineVariation={onAddEngineVariation}
                        onPreviewMoves={onPreviewMoves}
                        onConfigureEngine={focusEngineControls}
                        onReviewClassifications={onReviewClassifications}
                        onReviewMoves={onReviewMoves}
                      />
                    </Suspense>
                  )}
                </div>
                <div
                  role="tabpanel"
                  id="workspace-tabpanel-related"
                  aria-labelledby="workspace-tab-related"
                  className={relatedToolActive ? "" : "hidden"}
                >
                  {openingsPanelOpened && (
                    <Suspense fallback={<PanelLoading />}>
                      <OpeningsPanel
                        collection={selectedCollection}
                        currentFen={fen}
                        indexing={positionIndexing}
                        onPlayMove={onPlayOpeningMove}
                        onPreviewMoves={onPreviewMoves}
                      />
                    </Suspense>
                  )}
                </div>
                {bottomTool === "notes" && (
                  <AnalysisDetails
                    node={currentNode}
                    headers={headers}
                    onUpdateNode={onUpdateNode}
                    onUpdateHeaders={onUpdateHeaders}
                  />
                )}
                {bottomTool === "setup" && (
                  <BoardSetupPanel
                    draft={setupDraft}
                    selectedPiece={setupSelectedPiece}
                    pieceSet={pieceSet}
                    pieceSpriteSheet={pieceSpriteSheet}
                    onStart={onStartSetup}
                    onSelectPiece={onSelectSetupPiece}
                    onTurnChange={onSetupTurnChange}
                    onCastlingChange={onSetupCastlingChange}
                    onApply={onApplySetup}
                    onCancel={onCancelSetup}
                  />
                )}
                {bottomTool === "importExport" && (
                  <div className="space-y-2 p-2">
                    <FenPanel fen={fen} onImport={onImportFen} />
                    <Suspense fallback={<PanelLoading />}>
                      <PgnPanel
                        pgn={pgn}
                        onImport={onImportPgn}
                        onApplyEdit={onApplyPgnEdit}
                        onImportFinished={() =>
                          setCollectionsRefreshToken((token) => token + 1)
                        }
                      />
                    </Suspense>
                  </div>
                )}
                {bottomTool === "accounts" && (
                  <Suspense fallback={<PanelLoading />}>
                    <OnlineAccountsPanel
                      onImportFinished={() =>
                        setCollectionsRefreshToken((token) => token + 1)
                      }
                    />
                  </Suspense>
                )}
              </ScrollArea>
            </section>
          </section>
        </div>

        <footer className="flex h-11 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-header)] px-3">
          <div className="flex items-center gap-1">
              <NavigationButton
                label="First move"
                title="First move (Home / Up Arrow)"
                disabled={!currentNode.parentId}
                onClick={() => onMoveNavigation("first")}
              >
                <ChevronFirst size={16} />
              </NavigationButton>
              <NavigationButton
                label="Previous move"
                title="Previous move (Left Arrow)"
                disabled={!currentNode.parentId}
                onClick={() => onMoveNavigation("previous")}
              >
                <ChevronLeft size={16} />
              </NavigationButton>
              <NavigationButton
                label="Next move"
                title="Next move (Right Arrow)"
                disabled={currentNode.children.length === 0}
                onClick={() => onMoveNavigation("next")}
              >
                <ChevronRight size={16} />
              </NavigationButton>
              <NavigationButton
                label="Last move"
                title="Last move (End / Down Arrow)"
                disabled={currentNode.children.length === 0}
                onClick={() => onMoveNavigation("last")}
              >
                <ChevronLast size={16} />
              </NavigationButton>
          </div>
          <span
            aria-label={`Move ${moveNumber}, ${moveCount} moves, ${variationCount} branches`}
            className="truncate font-mono text-[10px] tabular-nums text-[var(--text-muted)]"
          >
            Move {moveNumber} · {moveCount} moves · {variationCount}{" "}
            {variationCount === 1 ? "branch" : "branches"}
          </span>
        </footer>
      </section>
    </>
  );
}

function PanelLoading() {
  return (
    <div
      role="status"
      className="p-4 text-xs text-[var(--text-muted)]"
    >
      Loading…
    </div>
  );
}

