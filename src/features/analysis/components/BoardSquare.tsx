import { memo, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { Square } from "chess.js";
import type { BoardHighlight, SetupPiece } from "../logic/types";
import { boardMosaicBackgroundStyle } from "../logic/boardMosaic";
import type { ReviewClassification } from "../logic/gameReview";
import type { PieceSet } from "../../settings/settingsModel";
import BrilliantMoveEffect from "./BrilliantMoveEffect";
import ChessPiece from "./ChessPiece";
import MoveQualityBadge from "./MoveQualityBadge";

type Props = {
  square: Square;
  file: string;
  rankNumber: number;
  light: boolean;
  squareTexture: string | null;
  squareMosaic: string | null;
  piece: SetupPiece | null;
  setupMode: boolean;
  dragging: boolean;
  selected: boolean;
  beingDragged: boolean;
  isLegalTarget: boolean;
  isDragTarget: boolean;
  isInvalidDrop: boolean;
  isLastMoveSquare: boolean;
  isKingInCheck: boolean;
  isPremoveSquare: boolean;
  highlight: BoardHighlight | undefined;
  annotationColor: string;
  showCoordinates: boolean;
  showRankCoordinate: boolean;
  showFileCoordinate: boolean;
  highlightLastMove: boolean;
  showLegalMoveHints: boolean;
  boardAnimationDurationMs: number;
  lastMoveFrom: Square | null;
  lastMoveTo: Square | null;
  skipPieceMoveAnimation: boolean;
  moveAnimationOffset: { x: number; y: number } | null;
  moveQuality: ReviewClassification | null;
  showBrilliantEffect: boolean;
  currentMoveKey: string | null;
  brilliantSoundEnabled: boolean;
  brilliantSoundVolume: number;
  brilliantSoundFile: string | null;
  brilliantSoundChoice: string;
  playBrilliantSoundOnReplay: boolean;
  pieceSet: PieceSet;
  pieceSpriteSheet: string | null;
  onClick: (square: Square) => void;
  onPointerDown: (
    event: ReactPointerEvent<HTMLButtonElement>,
    square: Square,
  ) => void;
  onPointerUp: (
    event: ReactPointerEvent<HTMLButtonElement>,
    square: Square,
  ) => void;
  onPointerCancel: () => void;
};

function BoardSquare({
  square,
  file,
  rankNumber,
  light,
  squareTexture,
  squareMosaic,
  piece,
  setupMode,
  dragging,
  selected,
  beingDragged,
  isLegalTarget,
  isDragTarget,
  isInvalidDrop,
  isLastMoveSquare,
  isKingInCheck,
  isPremoveSquare,
  highlight,
  annotationColor,
  showCoordinates,
  showRankCoordinate,
  showFileCoordinate,
  highlightLastMove,
  showLegalMoveHints,
  boardAnimationDurationMs,
  lastMoveFrom,
  lastMoveTo,
  skipPieceMoveAnimation,
  moveAnimationOffset,
  moveQuality,
  showBrilliantEffect,
  currentMoveKey,
  brilliantSoundEnabled,
  brilliantSoundVolume,
  brilliantSoundFile,
  brilliantSoundChoice,
  playBrilliantSoundOnReplay,
  pieceSet,
  pieceSpriteSheet,
  onClick,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
}: Props) {
  return (
    <button
      type="button"
      className={[
        "relative flex aspect-square min-h-0 min-w-0 touch-none select-none items-center justify-center bg-center bg-cover bg-no-repeat",
        dragging ? "" : "transition-[filter] duration-150 hover:brightness-105",
        light ? "bg-[var(--board-light)]" : "bg-[var(--board-dark)]",
        selected ? "z-10 shadow-[inset_0_0_0_3px_var(--board-select)]" : "",
      ].join(" ")}
      style={{
        transitionDuration: `${boardAnimationDurationMs}ms`,
        ...(squareMosaic
          ? boardMosaicBackgroundStyle(squareMosaic, square)
          : squareTexture
            ? { backgroundImage: `url("${squareTexture}")` }
            : {}),
      }}
      onClick={() => onClick(square)}
      onPointerDown={(event) => onPointerDown(event, square)}
      onPointerUp={(event) => onPointerUp(event, square)}
      onPointerCancel={onPointerCancel}
      aria-label={`Square ${square}`}
    >
      {highlightLastMove && isLastMoveSquare && !selected && (
        <span
          aria-hidden="true"
          className={[
            "board-last-move-enter pointer-events-none absolute inset-0 z-[1]",
            showBrilliantEffect && lastMoveTo === square
              ? "bg-[var(--board-brilliant-last-move)]"
              : "bg-[var(--board-last-move)]",
          ].join(" ")}
          style={{ animationDuration: `${boardAnimationDurationMs}ms` }}
        />
      )}

      {isKingInCheck && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] bg-[var(--board-check)] shadow-[inset_0_0_14px_rgba(239,68,68,0.85)]"
        />
      )}

      {highlight && (
        <span
          className="pointer-events-none absolute inset-0 z-[3] opacity-70"
          style={{ backgroundColor: annotationColor }}
        />
      )}

      {isPremoveSquare && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[4] bg-amber-300/20 ring-2 ring-inset ring-amber-300/75"
        />
      )}

      {showCoordinates && showRankCoordinate && (
        <span className="pointer-events-none absolute left-1 top-0.5 z-20 rounded-sm bg-black/55 px-0.5 py-0.5 text-[9px] font-bold leading-none text-white shadow-sm">
          {rankNumber}
        </span>
      )}

      {showCoordinates && showFileCoordinate && (
        <span className="pointer-events-none absolute bottom-0.5 right-1 z-20 rounded-sm bg-black/55 px-0.5 py-0.5 text-[9px] font-bold leading-none text-white shadow-sm">
          {file}
        </span>
      )}

      {!setupMode && showLegalMoveHints && isLegalTarget && !piece && (
        <span className="pointer-events-none absolute z-10 size-[24%] rounded-full bg-black/35 shadow-sm" />
      )}

      {!setupMode && showLegalMoveHints && isLegalTarget && piece && (
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute inset-[12%] z-[10] rounded-full border",
            light ? "border-black/20" : "border-white/20",
          ].join(" ")}
        />
      )}

      {(isDragTarget || isInvalidDrop) && (
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute inset-[3px] z-[19] rounded-[3px]",
            isInvalidDrop ? "board-invalid-drop" : "board-drag-target",
          ].join(" ")}
        />
      )}

      {piece && !beingDragged && (
        <span
          key={
            !setupMode && lastMoveTo === square && lastMoveFrom
              ? `${lastMoveFrom}-${lastMoveTo}`
              : `${piece.color}-${piece.type}`
          }
          className={[
            "relative z-20 flex size-full items-center justify-center text-[10cqi]",
            !setupMode && lastMoveTo === square && !skipPieceMoveAnimation
              ? "board-piece-move-enter"
              : "",
            piece.color === "w" && pieceSet !== "cburnett"
              ? "text-[#faf8f5] drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]"
              : piece.color === "b" && pieceSet !== "cburnett"
                ? "text-[#292a25] drop-shadow-[0_1px_1px_rgba(255,255,255,0.4)]"
                : "",
          ].join(" ")}
          style={{
            animationDuration: `${boardAnimationDurationMs}ms`,
            ...(moveAnimationOffset &&
            lastMoveTo === square &&
            !skipPieceMoveAnimation
              ? ({
                  "--piece-move-x": `${moveAnimationOffset.x * 100}%`,
                  "--piece-move-y": `${moveAnimationOffset.y * 100}%`,
                } as CSSProperties)
              : {}),
          }}
        >
          <ChessPiece
            color={piece.color}
            type={piece.type}
            pieceSet={pieceSet}
            spriteSheet={pieceSpriteSheet}
          />
        </span>
      )}

      {(moveQuality || showBrilliantEffect) &&
        !setupMode &&
        lastMoveTo === square &&
        piece &&
        (showBrilliantEffect ? (
          <>
            <MoveQualityBadge
              key={`${currentMoveKey}-brilliant`}
              classification="brilliant"
              size="large"
              className="brilliant-move-final-badge pointer-events-none absolute -right-1 -top-1 z-30"
            />
            <BrilliantMoveEffect
              key={`${currentMoveKey}-brilliant`}
              playOnReplay={playBrilliantSoundOnReplay}
              soundEnabled={brilliantSoundEnabled}
              soundVolume={brilliantSoundVolume}
              soundFile={brilliantSoundFile}
              soundChoice={brilliantSoundChoice}
            />
          </>
        ) : moveQuality ? (
          <MoveQualityBadge
            classification={moveQuality}
            size="large"
            className="quality-badge-fast pointer-events-none absolute -right-1 -top-1 z-30"
          />
        ) : null)}
    </button>
  );
}

export default memo(BoardSquare);
