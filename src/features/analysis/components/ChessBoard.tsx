import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Chess, type Square } from "chess.js";
import { DEFAULT_ANNOTATION_COLORS } from "../logic/types";
import type {
  AnnotationColor,
  BoardArrow,
  BoardHighlight,
  PromotionPiece,
  SetupPositionDraft,
} from "../logic/types";
import { computeArrowGeometry, FILES } from "../logic/boardArrows";
import type { EngineArrowSquares } from "../logic/engineArrow";
import EngineBoardOverlay from "./EngineBoardOverlay";
import BoardSquare from "./BoardSquare";
import LiveEvaluationBar from "./LiveEvaluationBar";
import ChessPiece from "./ChessPiece";
import BoardResizeHandle from "./BoardResizeHandle";
import type { ReviewClassification } from "../logic/gameReview";
import type { EngineBoardAnalysis, EngineScore } from "../../engines/types";
import type {
  BoardSquareColor,
  PieceSet,
} from "../../settings/settingsModel";
import useChessBoardInteraction from "./useChessBoardInteraction";

const PROMOTIONS: PromotionPiece[] = ["q", "r", "b", "n"];
const BRILLIANT_ANIMATION_DURATION_MS = 1150;
const PROMOTION_NAMES: Record<PromotionPiece, string> = {
  q: "queen",
  r: "rook",
  b: "bishop",
  n: "knight",
};

function squareGridPosition(square: Square, flipped: boolean) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  if (file < 0 || rank < 1 || rank > 8) return null;

  return flipped
    ? { column: 7 - file, row: rank - 1 }
    : { column: file, row: 8 - rank };
}

type Props = {
  game: Chess;
  onMove: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  onPremove?: (from: Square, to: Square, promotion?: PromotionPiece) => void;
  premoveColor?: "w" | "b" | null;
  premoveMove?: { from: Square; to: Square } | null;
  flipped: boolean;
  arrows: BoardArrow[];
  highlights: BoardHighlight[];
  setupDraft: SetupPositionDraft | null;
  engineArrowsEnabled: boolean;
  reviewBestMoveArrow: EngineArrowSquares | null;
  engineArrowColors: { primary: string; comparison: string };
  cachedEngineAnalysis: EngineBoardAnalysis | null;
  savedEvaluation: EngineScore | null;
  savedEvaluationDepth: number | null;
  evaluationActive: boolean;
  moveQuality?: ReviewClassification | null;
  lastMove?: { from: Square; to: Square } | null;
  suppressMoveAnimation?: boolean;
  checkSquare?: Square | null;
  showCoordinates?: boolean;
  highlightLastMove?: boolean;
  showLegalMoveHints?: boolean;
  clearAnnotationsOnLeftClick?: boolean;
  autoQueen?: boolean;
  dragToMove?: boolean;
  boardAnimationDurationMs?: number;
  brilliantSoundEnabled?: boolean;
  brilliantSoundVolume?: number;
  brilliantSoundFile?: string | null;
  brilliantSoundChoice?: string;
  playBrilliantSoundOnReplay?: boolean;
  boardResizeValue: number;
  onBoardResize: (value: number) => void;
  onBoardResizeEnd: (value: number) => void;
  showEngineArrow?: boolean;
  showEngineContinuations?: boolean;
  annotationColors?: Record<AnnotationColor, string>;
  pieceSet: PieceSet;
  pieceSpriteSheet: string | null;
  boardTextures?: Record<BoardSquareColor, string | null>;
  boardMosaics?: Record<BoardSquareColor, string | null>;
  onSetupSquareClick: (square: Square) => void;
  onAnnotate: (annotations: {
    arrows: BoardArrow[];
    highlights: BoardHighlight[];
  }) => void;
};

export default function ChessBoard({
  game,
  onMove,
  onPremove,
  premoveColor = null,
  premoveMove = null,
  flipped,
  arrows,
  highlights,
  setupDraft,
  engineArrowsEnabled,
  reviewBestMoveArrow,
  engineArrowColors,
  cachedEngineAnalysis,
  savedEvaluation,
  savedEvaluationDepth,
  evaluationActive,
  moveQuality = null,
  lastMove,
  suppressMoveAnimation = false,
  checkSquare,
  showCoordinates = true,
  highlightLastMove = true,
  showLegalMoveHints = true,
  clearAnnotationsOnLeftClick = false,
  autoQueen = false,
  dragToMove = true,
  boardAnimationDurationMs = 150,
  brilliantSoundEnabled = false,
  brilliantSoundVolume = 40,
  brilliantSoundFile = null,
  brilliantSoundChoice = "brilliant-1",
  playBrilliantSoundOnReplay = false,
  boardResizeValue,
  onBoardResize,
  onBoardResizeEnd,
  showEngineArrow = true,
  showEngineContinuations = true,
  annotationColors = DEFAULT_ANNOTATION_COLORS,
  pieceSet,
  pieceSpriteSheet,
  boardTextures = { light: null, dark: null },
  boardMosaics = { light: null, dark: null },
  onSetupSquareClick,
  onAnnotate,
}: Props) {
  const setupMode = setupDraft !== null;
  const currentFen = game.fen();
  const lastMoveKey = lastMove ? `${lastMove.from}-${lastMove.to}` : null;
  const currentMoveKey = lastMove
    ? `${currentFen}:${lastMove.from}-${lastMove.to}`
    : null;
  const [heldBrilliantMoveKey, setHeldBrilliantMoveKey] = useState<string | null>(
    null,
  );
  const heldBrilliantMoveKeyRef = useRef<string | null>(null);
  const brilliantAnimationTimer = useRef<number | null>(null);
  const {
    selected,
    pendingPromotion,
    dragPreview,
    dragTargetSquare,
    invalidDropSquare,
    drawingPreviewVisible,
    legalTargets,
    boardRef,
    dragPreviewRef,
    annotationPreviewRef,
    annotationPreviewSquareRef,
    annotationPreviewShaftRef,
    annotationPreviewHeadRef,
    handlePointerMove,
    handlePointerDown,
    handlePointerUp,
    handlePointerCancel,
    handleSquareClick,
    choosePromotion,
    skipPieceMoveAnimation,
  } = useChessBoardInteraction({
    game,
    premoveColor,
    setupMode,
    flipped,
    onMove,
    onPremove,
    autoQueen,
    dragToMove,
    clearAnnotationsOnLeftClick,
    arrows,
    highlights,
    annotationColors,
    onSetupSquareClick,
    onAnnotate,
    lastMoveKey,
  });
  const showBrilliantEffect =
    moveQuality === "brilliant" ||
    (currentMoveKey !== null && heldBrilliantMoveKey === currentMoveKey);

  useEffect(() => {
    if (moveQuality === "brilliant" && currentMoveKey) {
      if (heldBrilliantMoveKeyRef.current === currentMoveKey) return;
      if (brilliantAnimationTimer.current !== null) {
        window.clearTimeout(brilliantAnimationTimer.current);
      }

      heldBrilliantMoveKeyRef.current = currentMoveKey;
      setHeldBrilliantMoveKey(currentMoveKey);
      brilliantAnimationTimer.current = window.setTimeout(() => {
        if (heldBrilliantMoveKeyRef.current === currentMoveKey) {
          heldBrilliantMoveKeyRef.current = null;
          setHeldBrilliantMoveKey(null);
        }
        brilliantAnimationTimer.current = null;
      }, BRILLIANT_ANIMATION_DURATION_MS);
      return;
    }

    if (
      heldBrilliantMoveKeyRef.current &&
      heldBrilliantMoveKeyRef.current !== currentMoveKey
    ) {
      if (brilliantAnimationTimer.current !== null) {
        window.clearTimeout(brilliantAnimationTimer.current);
        brilliantAnimationTimer.current = null;
      }
      heldBrilliantMoveKeyRef.current = null;
      setHeldBrilliantMoveKey(null);
    }
  }, [currentMoveKey, moveQuality]);

  useEffect(
    () => () => {
      if (brilliantAnimationTimer.current !== null) {
        window.clearTimeout(brilliantAnimationTimer.current);
      }
    },
    [],
  );

  const displayRows = useMemo(() => {
    const raw = game.board();
    const rows = flipped ? [...raw].reverse() : raw;
    return rows.map((rank) => (flipped ? [...rank].reverse() : rank));
  }, [flipped, game]);
  const userArrowGeometry = useMemo(
    () =>
      arrows
        .map((arrow, index) => ({
          ...arrow,
          index,
          geometry: computeArrowGeometry(arrow.from, arrow.to, flipped),
        })),
    [arrows, flipped],
  );
  const premoveArrowGeometry = useMemo(
    () =>
      premoveMove
        ? computeArrowGeometry(premoveMove.from, premoveMove.to, flipped)
        : null,
    [flipped, premoveMove],
  );

  const showEvaluation = evaluationActive && !setupDraft;
  const boardSize = showEvaluation
    ? "min(calc(100cqi - 36px), 100cqb)"
    : "min(100cqi, 100cqb)";
  const moveAnimationOffset = useMemo(() => {
    if (!lastMove) return null;
    const from = squareGridPosition(lastMove.from, flipped);
    const to = squareGridPosition(lastMove.to, flipped);
    if (!from || !to) return null;
    return {
      x: from.column - to.column,
      y: from.row - to.row,
    };
  }, [flipped, lastMove?.from, lastMove?.to]);

  return (
    <div
      className="relative flex h-full w-full min-h-0 min-w-0 flex-1 items-center justify-center overflow-visible p-0.5"
      style={{ containerType: "size" } as CSSProperties}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className="flex max-h-full max-w-full items-center justify-center gap-2"
        style={{
          height: boardSize,
        }}
      >
        {showEvaluation && (
          <LiveEvaluationBar
            fen={currentFen}
            flipped={flipped}
            cachedAnalysis={cachedEngineAnalysis}
            savedEvaluation={savedEvaluation}
            savedEvaluationDepth={savedEvaluationDepth}
          />
        )}

        <div
          className="relative max-h-full max-w-full"
          style={{ width: boardSize, height: boardSize }}
        >
          <div
            ref={boardRef}
            onPointerMove={handlePointerMove}
            className={`@container relative grid aspect-square h-full w-full max-h-full max-w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-sm shadow-2xl ring-1 ring-white/10 ${setupDraft ? "ring-2 ring-[var(--accent-engine)]" : ""}`}
          >
            {displayRows.flatMap((rank, row) =>
              rank.map((piece, col) => {
                const file = FILES[flipped ? 7 - col : col];
                const rankNumber = flipped ? row + 1 : 8 - row;
                const square = `${file}${rankNumber}` as Square;
                const light = (row + col) % 2 === 0;
                const squareColor = light ? "light" : "dark";
                const isLastMoveSquare =
                  !setupDraft &&
                  Boolean(lastMove && (lastMove.from === square || lastMove.to === square));
                const isKingInCheck = !setupDraft && checkSquare === square;
                const isPremoveSquare =
                  premoveMove?.from === square || premoveMove?.to === square;
                const highlight = setupDraft
                  ? undefined
                  : highlights.find((item) => item.square === square);

                return (
                  <BoardSquare
                    key={square}
                    square={square}
                    file={file}
                    rankNumber={rankNumber}
                    light={light}
                    squareTexture={boardTextures[squareColor]}
                    squareMosaic={boardMosaics[squareColor]}
                    piece={setupDraft ? setupDraft.pieces[square] : piece}
                    setupMode={setupMode}
                    dragging={dragPreview !== null}
                    selected={selected === square}
                    beingDragged={dragPreview?.square === square}
                    isLegalTarget={legalTargets.has(square)}
                    isDragTarget={
                      dragPreview !== null &&
                      dragTargetSquare === square &&
                      dragPreview.square !== square
                    }
                    isInvalidDrop={invalidDropSquare === square}
                    isLastMoveSquare={isLastMoveSquare}
                    isKingInCheck={isKingInCheck}
                    isPremoveSquare={isPremoveSquare}
                    highlight={highlight}
                    annotationColor={
                      highlight ? annotationColors[highlight.color] : ""
                    }
                    showCoordinates={showCoordinates}
                    showRankCoordinate={col === 0}
                    showFileCoordinate={row === 7}
                    highlightLastMove={highlightLastMove}
                    showLegalMoveHints={showLegalMoveHints}
                    boardAnimationDurationMs={boardAnimationDurationMs}
                    lastMoveFrom={lastMove?.from ?? null}
                    lastMoveTo={lastMove?.to ?? null}
                    skipPieceMoveAnimation={
                      skipPieceMoveAnimation || suppressMoveAnimation
                    }
                    moveAnimationOffset={moveAnimationOffset}
                    moveQuality={moveQuality}
                    showBrilliantEffect={showBrilliantEffect}
                    currentMoveKey={currentMoveKey}
                    brilliantSoundEnabled={brilliantSoundEnabled}
                    brilliantSoundVolume={brilliantSoundVolume}
                    brilliantSoundFile={brilliantSoundFile}
                    brilliantSoundChoice={brilliantSoundChoice}
                    playBrilliantSoundOnReplay={playBrilliantSoundOnReplay}
                    pieceSet={pieceSet}
                    pieceSpriteSheet={pieceSpriteSheet}
                    onClick={handleSquareClick}
                    onPointerDown={handlePointerDown}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                  />
                );
              }),
            )}

        {dragPreview && (
          <div
            ref={dragPreviewRef}
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-40 grid place-items-center"
            style={{ willChange: "transform" }}
          >
            <span
              className={[
                "flex size-full items-center justify-center text-[10cqi]",
                dragPreview.piece.color === "w" && pieceSet !== "cburnett"
                  ? "text-[#faf8f5] drop-shadow-[0_3px_5px_rgba(0,0,0,0.55)]"
                  : dragPreview.piece.color === "b" && pieceSet !== "cburnett"
                    ? "text-[#292a25] drop-shadow-[0_2px_3px_rgba(255,255,255,0.35)]"
                    : "",
              ].join(" ")}
            >
              <ChessPiece
                color={dragPreview.piece.color}
                type={dragPreview.piece.type}
                pieceSet={pieceSet}
                spriteSheet={pieceSpriteSheet}
              />
            </span>
          </div>
        )}

        {/* Sleek Vector Arrows (Linear & Knight L-shaped) */}
        {!setupDraft &&
          (arrows.length > 0 ||
            (showEngineArrow && engineArrowsEnabled) ||
              premoveArrowGeometry ||
            drawingPreviewVisible) && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 size-full"
            viewBox="0 0 800 800"
          >
            {drawingPreviewVisible && (
              <g
                ref={annotationPreviewRef}
                opacity="0.45"
                style={{ display: "none" }}
              >
                <rect
                  ref={annotationPreviewSquareRef}
                  width="100"
                  height="100"
                  fill="transparent"
                  style={{ display: "none" }}
                />
                <path
                  ref={annotationPreviewShaftRef}
                  fill="none"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ display: "none" }}
                />
                <path
                  ref={annotationPreviewHeadRef}
                  style={{ display: "none" }}
                />
              </g>
            )}

            {/* User annotation arrows */}
            {userArrowGeometry.map((arrow) => {
              const { geometry: geo, index } = arrow;
              if (!geo.shaftPath) return null;
              const color = annotationColors[arrow.color];
              return (
                <g
                  key={`arrow-${arrow.from}-${arrow.to}-${index}`}
                  opacity="0.8"
                >
                  <path
                    d={geo.shaftPath}
                    fill="none"
                    stroke={color}
                    strokeWidth="11"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path d={geo.headPath} fill={color} />
                </g>
              );
            })}

            <EngineBoardOverlay
              game={game}
              fen={currentFen}
              flipped={flipped}
              enabled={showEngineArrow && engineArrowsEnabled}
              reviewBestMoveArrow={reviewBestMoveArrow}
              engineArrowColors={engineArrowColors}
              showContinuations={showEngineContinuations}
            />

            {premoveArrowGeometry?.shaftPath && (
              <g opacity="0.85">
                <path
                  d={premoveArrowGeometry.shaftPath}
                  fill="none"
                  stroke="#171812"
                  strokeWidth="16"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.35"
                />
                <path
                  d={premoveArrowGeometry.shaftPath}
                  fill="none"
                  stroke="#facc15"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="16 10"
                />
                <path d={premoveArrowGeometry.headPath} fill="#facc15" />
              </g>
            )}
          </svg>
        )}

        {/* Promotion Chooser Dialog */}
        {pendingPromotion && (
          <div
            role="group"
            aria-label="Choose a promotion piece. Press Escape to cancel."
            className="absolute z-30 w-[min(220px,55%)] rounded-xl border border-white/15 bg-[var(--bg-card)] p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)]"
            style={{
              left: `clamp(0px, calc(${((flipped ? 7 - FILES.indexOf(pendingPromotion.to[0]) : FILES.indexOf(pendingPromotion.to[0])) + 0.5) * 12.5}% - 110px), calc(100% - min(220px, 55%)))`,
              top:
                (pendingPromotion.color === "w") !== flipped
                  ? "0.5rem"
                  : undefined,
              bottom:
                (pendingPromotion.color === "w") === flipped
                  ? "0.5rem"
                  : undefined,
            }}
          >
            <div className="mb-2 flex items-center justify-between px-0.5">
              <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-[var(--text-main)]">
                Promote to
              </span>
              <span className="text-[9px] text-[var(--text-muted)]">Esc to cancel</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {PROMOTIONS.map((promotion, index) => (
                <button
                  key={promotion}
                  type="button"
                  autoFocus={index === 0}
                  aria-label={`Promote to ${PROMOTION_NAMES[promotion]}`}
                  title={`Promote to ${PROMOTION_NAMES[promotion]}`}
                  onClick={() => choosePromotion(promotion)}
                  className="grid aspect-square place-items-center rounded-lg border border-white/10 bg-[var(--bg-card-subtle)] text-3xl transition hover:border-[var(--accent-engine)] hover:bg-[var(--bg-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent-engine)]"
                >
                  <ChessPiece
                    color={pendingPromotion.color}
                    type={promotion}
                    pieceSet={pieceSet}
                    spriteSheet={pieceSpriteSheet}
                  />
                </button>
              ))}
            </div>
          </div>
        )}
          </div>
          {!pendingPromotion && (
            <BoardResizeHandle
              value={boardResizeValue}
              onResize={onBoardResize}
              onResizeEnd={onBoardResizeEnd}
            />
          )}
        </div>
      </div>
    </div>
  );
}
