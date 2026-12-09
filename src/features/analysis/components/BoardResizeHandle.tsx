import { useRef } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { MoveDiagonal2 } from "lucide-react";

const MIN_BOARD_SIZE = 60;
const MAX_BOARD_SIZE = 100;

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startValue: number;
  boardWidth: number;
  outwardX: number;
  outwardY: number;
  lastValue: number;
};

type Props = {
  value: number;
  onResize: (value: number) => void;
  onResizeEnd: (value: number) => void;
};

function clampBoardSize(value: number) {
  return Math.round(Math.max(MIN_BOARD_SIZE, Math.min(MAX_BOARD_SIZE, value)));
}

export default function BoardResizeHandle({
  value,
  onResize,
  onResizeEnd,
}: Props) {
  const dragState = useRef<DragState | null>(null);
  const resizeFrame = useRef<number | null>(null);

  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const board = event.currentTarget.parentElement;
    const boardBounds = board?.getBoundingClientRect();
    if (!boardBounds || boardBounds.width <= 0) return;

    const handleBounds = event.currentTarget.getBoundingClientRect();
    const boardCenterX = boardBounds.left + boardBounds.width / 2;
    const boardCenterY = boardBounds.top + boardBounds.height / 2;
    const handleCenterX = handleBounds.left + handleBounds.width / 2;
    const handleCenterY = handleBounds.top + handleBounds.height / 2;

    event.preventDefault();
    event.stopPropagation();
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startValue: value,
      boardWidth: boardBounds.width,
      outwardX: handleCenterX < boardCenterX ? -1 : 1,
      outwardY: handleCenterY < boardCenterY ? -1 : 1,
      lastValue: value,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function resize(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragState.current;
    event.stopPropagation();
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    const dominantDelta =
      Math.abs(deltaX) > Math.abs(deltaY)
        ? deltaX * drag.outwardX
        : deltaY * drag.outwardY;
    const nextValue = clampBoardSize(
      drag.startValue + (dominantDelta / drag.boardWidth) * drag.startValue,
    );
    drag.lastValue = nextValue;
    if (resizeFrame.current === null) {
      resizeFrame.current = window.requestAnimationFrame(() => {
        resizeFrame.current = null;
        const latestValue = dragState.current?.lastValue;
        if (latestValue !== undefined) onResize(latestValue);
      });
    }
  }

  function finishResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.stopPropagation();
    const drag = dragState.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    dragState.current = null;
    if (resizeFrame.current !== null) {
      window.cancelAnimationFrame(resizeFrame.current);
      resizeFrame.current = null;
    }
    onResize(drag.lastValue);
    onResizeEnd(drag.lastValue);
  }

  function resizeByKeyboard(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 5 : 1;
    let nextValue: number;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextValue = clampBoardSize(value + step);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextValue = clampBoardSize(value - step);
    } else if (event.key === "Home") {
      nextValue = MIN_BOARD_SIZE;
    } else if (event.key === "End") {
      nextValue = MAX_BOARD_SIZE;
    } else {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    onResize(nextValue);
    onResizeEnd(nextValue);
  }

  return (
    <div
      role="slider"
      aria-label="Resize board"
      aria-orientation="horizontal"
      aria-valuemin={MIN_BOARD_SIZE}
      aria-valuemax={MAX_BOARD_SIZE}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      title="Drag to resize the board; use arrow keys when focused"
      tabIndex={0}
      onPointerDown={startResize}
      onPointerMove={resize}
      onPointerUp={finishResize}
      onPointerCancel={finishResize}
      onKeyDown={resizeByKeyboard}
      className="absolute -right-7 bottom-1 z-30 grid size-6 cursor-nwse-resize touch-none place-items-center rounded-md bg-black/55 text-white/80 opacity-70 shadow-sm transition hover:bg-black/75 hover:text-white hover:opacity-100 focus-visible:opacity-100 max-[759px]:right-1 max-[759px]:bottom-auto max-[759px]:-top-7"
    >
      <MoveDiagonal2 size={15} aria-hidden="true" />
    </div>
  );
}
