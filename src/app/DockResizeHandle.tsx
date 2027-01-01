import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import {
  clampDockWidth,
  getDockWidthBounds,
} from "./workspaceLayout";

type Props = {
  width: number;
  onResize: (width: number) => void;
  onResizeEnd: (width: number) => void;
};

export default function DockResizeHandle({
  width,
  onResize,
  onResizeEnd,
}: Props) {
  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startWidth = width;
    let resizedWidth = clampDockWidth(width, window.innerWidth);

    function move(moveEvent: globalThis.PointerEvent) {
      if (moveEvent.pointerId !== pointerId) return;
      resizedWidth = clampDockWidth(
        startWidth + startX - moveEvent.clientX,
        window.innerWidth,
      );
      onResize(resizedWidth);
    }

    function finish() {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      onResizeEnd(resizedWidth);
    }

    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish, { once: true });
    handle.addEventListener("pointercancel", finish, { once: true });
    handle.setPointerCapture(pointerId);
  }

  function resizeByKeyboard(event: ReactKeyboardEvent<HTMLDivElement>) {
    const { min, max } = getDockWidthBounds(window.innerWidth);
    let nextWidth: number;
    if (event.key === "ArrowLeft") {
      nextWidth = clampDockWidth(width + 16, window.innerWidth);
    } else if (event.key === "ArrowRight") {
      nextWidth = clampDockWidth(width - 16, window.innerWidth);
    } else if (event.key === "Home") {
      nextWidth = min;
    } else if (event.key === "End") {
      nextWidth = max;
    } else {
      return;
    }

    event.preventDefault();
    onResize(nextWidth);
    onResizeEnd(nextWidth);
  }

  const { min, max } = getDockWidthBounds(window.innerWidth);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize tools panel"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clampDockWidth(width, window.innerWidth)}
      title="Drag or use arrow keys to resize tools"
      tabIndex={0}
      onPointerDown={startResize}
      onKeyDown={resizeByKeyboard}
      className="group relative z-10 hidden w-1.5 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none transition-colors hover:bg-white/[0.025] active:bg-[var(--accent-engine-subtle)] min-[760px]:flex focus-visible:bg-[var(--bg-active)]"
    >
      <span className="h-full w-px bg-[var(--border-subtle)] transition-colors group-hover:bg-[var(--accent-engine)]/70 group-active:bg-[var(--accent-engine)]" />
    </div>
  );
}
