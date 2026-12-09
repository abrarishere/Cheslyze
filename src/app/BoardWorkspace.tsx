import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Chess, type PieceSymbol, type Square } from "chess.js";
import {
  FlipHorizontal2,
  PencilLine,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { EngineBoardAnalysis } from "../features/engines/types";
import ChessBoard from "../features/analysis/components/ChessBoard";
import {
  getDisplayedMoveClassification,
  type ReviewClassification,
} from "../features/analysis/logic/gameReview";
import type { EngineArrowSquares } from "../features/analysis/logic/engineArrow";
import PlayerInfoBar from "../features/analysis/components/PlayerInfoBar";
import type { NavigationDirection } from "../features/analysis/logic/navigation";
import type {
  PositionNode,
  PromotionPiece,
  SetupPositionDraft,
} from "../features/analysis/logic/types";
import type { AppSettings } from "../features/settings/settingsModel";
import MoveNavigationOverlay from "./MoveNavigationOverlay";

type PlayerView = {
  side: "White" | "Black";
  name: string;
  rating: string | null;
  clock: string | null;
  captured: PieceSymbol[];
  materialAdvantage: number | null;
  toMove: boolean;
};

type Props = {
  game: Chess;
  boardSize: number;
  onBoardSizeChange: (size: number) => void;
  movePiece: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  boardFlipped: boolean;
  currentNode: PositionNode;
  setupDraft: SetupPositionDraft | null;
  engineArrowsEnabled: boolean;
  cachedEngineAnalysis: EngineBoardAnalysis | null;
  reviewBestMoveArrow?: EngineArrowSquares | null;
  moveQuality: ReviewClassification | null; 
  evaluationActive: boolean;
  lastMove: { from: Square; to: Square } | null;
  suppressMoveAnimation?: boolean;
  checkSquare: Square | null;
  settings: AppSettings;
  topPlayer: PlayerView;
  bottomPlayer: PlayerView;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  isCheck: boolean;
  allowPositionEdit?: boolean;
  premoveColor?: "w" | "b" | null;
  premoveMove?: { from: Square; to: Square } | null;
  onPremove?: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  onMoveNavigation?: ((direction: NavigationDirection) => void) | null;
  canGoPrevious?: boolean;
  canGoNext?: boolean;
  onFlipBoard: () => void;
  onClearBoard: () => void;
  onResetToStart: () => void;
  onStartSetup: () => void;
  onCancelSetup: () => void;
  onSetupSquareClick: (square: Square) => void;
  onUpdateNode: (
    nodeId: string,
    updates: Pick<PositionNode, "comment" | "annotations" | "arrows" | "highlights">,
  ) => void;
};

export default function BoardWorkspace({
  game,
  boardSize,
  onBoardSizeChange,
  movePiece,
  boardFlipped,
  currentNode,
  setupDraft,
  engineArrowsEnabled,
  cachedEngineAnalysis,
  reviewBestMoveArrow = null,
  moveQuality,
  evaluationActive,
  lastMove,
  suppressMoveAnimation = false,
  checkSquare,
  settings,
  topPlayer,
  bottomPlayer,
  isCheckmate,
  isStalemate,
  isDraw,
  isCheck,
  allowPositionEdit = true,
  premoveColor = null,
  premoveMove = null,
  onPremove,
  onMoveNavigation,
  canGoPrevious = false,
  canGoNext = false,
  onFlipBoard,
  onClearBoard,
  onResetToStart,
  onStartSetup,
  onCancelSetup,
  onSetupSquareClick,
  onUpdateNode,
}: Props) {
  const [previewBoardSize, setPreviewBoardSize] = useState(boardSize);
  const [replayBrilliantSoundNodeId, setReplayBrilliantSoundNodeId] =
    useState<string | null>(null);
  const previousNodeId = useRef(currentNode.id);
  const classifiedBrilliantNodeIds = useRef(new Set<string>());

  useEffect(() => {
    setPreviewBoardSize(boardSize);
  }, [boardSize]);

  const displayedMoveQuality = getDisplayedMoveClassification(
    currentNode.annotations,
    moveQuality,
  );

  useEffect(() => {
    if (previousNodeId.current !== currentNode.id) {
      setReplayBrilliantSoundNodeId(
        classifiedBrilliantNodeIds.current.has(currentNode.id)
          ? currentNode.id
          : null,
      );
      previousNodeId.current = currentNode.id;
    }

    if (displayedMoveQuality === "brilliant") {
      classifiedBrilliantNodeIds.current.add(currentNode.id);
    }
  }, [currentNode.id, displayedMoveQuality]);

  return (
    <section
      className="board-workspace relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-panel)]"
      style={{ containerType: "size" } as CSSProperties}
    >
      <div className="flex h-full w-full min-h-0 min-w-0 items-center justify-center p-0 sm:p-0.5">
        <div
          className="board-workspace-frame flex h-full min-h-0 min-w-0 flex-col items-center justify-center"
          style={{
            "--board-workspace-desktop-width": evaluationActive
              ? "min(100%, calc(min(calc(100cqi - 72px), calc(100cqb - 56px)) + 72px))"
              : "min(100%, calc(min(calc(100cqi - 36px), calc(100cqb - 56px)) + 36px))",
            "--board-workspace-mobile-evaluation-offset": evaluationActive
              ? "36px"
              : "0px",
            "--board-workspace-desktop-player-offset": evaluationActive
              ? "72px"
              : "36px",
            "--board-workspace-mobile-player-offset": evaluationActive
              ? "36px"
              : "0px",
            maxWidth: `${previewBoardSize}%`,
          } as CSSProperties}
        >
          <div className="board-workspace-player">
            <PlayerInfoBar {...topPlayer} />
          </div>
          <div className="board-workspace-middle flex min-h-0 min-w-0 w-full flex-1 items-center justify-center">
            <div className="board-workspace-board-layout flex h-full min-h-0 w-full max-w-full items-center justify-center gap-1">
              <div className="board-workspace-actions flex shrink-0 flex-col items-center gap-1">
                <BoardAction
                  label="Flip board orientation"
                  title="Flip board (F)"
                  active={boardFlipped}
                  onClick={onFlipBoard}
                >
                  <FlipHorizontal2 size={15} />
                </BoardAction>
                {allowPositionEdit && (
                  <>
                    <BoardAction
                      label={
                        setupDraft ? "Cancel position editing" : "Edit position"
                      }
                      title={setupDraft ? "Cancel position edit" : "Edit position"}
                      active={Boolean(setupDraft)}
                      onClick={setupDraft ? onCancelSetup : onStartSetup}
                    >
                      {setupDraft ? <X size={15} /> : <PencilLine size={15} />}
                    </BoardAction>
                    <BoardAction
                      label="Clear board"
                      title="Clear board"
                      active={false}
                      onClick={onClearBoard}
                    >
                      <Trash2 size={15} />
                    </BoardAction>
                    <BoardAction
                      label="Reset to starting position"
                      title="Starting position"
                      active={false}
                      onClick={onResetToStart}
                    >
                      <RotateCcw size={15} />
                    </BoardAction>
                  </>
                )}
              </div>
              <ChessBoard
                game={game}
                onMove={movePiece}
                onPremove={onPremove}
                premoveColor={premoveColor}
                premoveMove={premoveMove}
                flipped={boardFlipped}
                arrows={currentNode.arrows ?? []}
                highlights={currentNode.highlights ?? []}
                moveQuality={displayedMoveQuality}
                setupDraft={setupDraft}
                engineArrowsEnabled={engineArrowsEnabled}
                reviewBestMoveArrow={reviewBestMoveArrow}
                engineArrowColors={settings.engineArrowColors}
                showEngineContinuations={settings.showEngineContinuationArrows}
                cachedEngineAnalysis={cachedEngineAnalysis}
                savedEvaluation={currentNode.engineEvaluations?.[0]?.score ?? null}
                savedEvaluationDepth={
                  currentNode.engineEvaluations?.[0]?.depth ?? null
                }
                evaluationActive={evaluationActive}
                lastMove={lastMove}
                suppressMoveAnimation={suppressMoveAnimation}
                checkSquare={checkSquare}
                showCoordinates={settings.showCoordinates}
                highlightLastMove={settings.highlightLastMove}
                showLegalMoveHints={settings.showLegalMoveHints}
                clearAnnotationsOnLeftClick={settings.clearAnnotationsOnLeftClick}
                autoQueen={settings.autoQueen}
                dragToMove={settings.dragToMove}
                boardAnimationDurationMs={settings.boardAnimationDurationMs}
                brilliantSoundEnabled={
                  settings.soundEnabled && settings.soundBrilliant
                }
                brilliantSoundVolume={settings.soundVolume}
                brilliantSoundFile={settings.soundFiles.brilliant}
                brilliantSoundChoice={settings.soundChoices.brilliant}
                playBrilliantSoundOnReplay={
                  replayBrilliantSoundNodeId === currentNode.id
                }
                boardResizeValue={previewBoardSize}
                onBoardResize={setPreviewBoardSize}
                onBoardResizeEnd={onBoardSizeChange}
                showEngineArrow={settings.showEngineArrow}
                annotationColors={settings.annotationColors}
                pieceSet={settings.pieceSet}
                pieceSpriteSheet={settings.customPieceAtlas}
                boardTextures={settings.boardTextures}
                boardMosaics={settings.boardMosaics}
                onSetupSquareClick={onSetupSquareClick}
                onAnnotate={(annotations) =>
                  onUpdateNode(currentNode.id, annotations)
                }
              />
            </div>
          </div>
          <div className="board-workspace-player">
            <PlayerInfoBar {...bottomPlayer}>
              {(isCheckmate || isStalemate || isDraw || isCheck) && (
                <span
                  className={[
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 ui-text-micro font-semibold",
                    isCheckmate
                      ? "border border-red-500/30 bg-red-500/20 text-red-300"
                      : isCheck
                        ? "border border-amber-500/30 bg-amber-500/20 text-amber-300"
                        : "border border-white/15 bg-white/10 text-[var(--text-main)]",
                  ].join(" ")}
                >
                  <span
                    className={[
                      "size-1.5 rounded-full",
                      isCheckmate
                        ? "bg-red-400"
                        : isCheck
                          ? "bg-amber-400"
                          : "bg-[var(--accent-primary)]",
                    ].join(" ")}
                  />
                  {isCheckmate
                    ? "Checkmate"
                    : isStalemate
                      ? "Stalemate"
                      : isDraw
                        ? "Draw"
                        : "Check"}
                </span>
              )}
            </PlayerInfoBar>
          </div>
        </div>
      </div>
      {onMoveNavigation && (
        <MoveNavigationOverlay
          canGoPrevious={canGoPrevious}
          canGoNext={canGoNext}
          onNavigate={onMoveNavigation}
        />
      )}
    </section>
  );
}

function BoardAction({
  label,
  title,
  active,
  onClick,
  children,
}: {
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] aria-pressed:bg-[var(--accent-engine-subtle)] aria-pressed:text-[var(--accent-engine)]"
    >
      {children}
    </button>
  );
}
