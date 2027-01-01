import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

const MIN_WORKSPACE_PANE_SIZE = 10;
const MAX_WORKSPACE_PANE_SIZE = 90;

type NavigationButtonProps = {
  label: string;
  title: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
};

export function NavigationButton({
  label,
  title,
  disabled,
  onClick,
  children,
}: NavigationButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-30"
    >
      {children}
    </button>
  );
}

export function WorkspaceSectionResizeHandle({
  value,
  onResize,
  onResizeEnd,
  reverse,
}: {
  value: number;
  onResize: (value: number) => void;
  onResizeEnd: (value: number) => void;
  reverse: boolean;
}) {
  const dragState = useRef<{
    pointerId: number;
    startY: number;
    startValue: number;
    workspaceHeight: number;
  } | null>(null);
  const resizeFrame = useRef<number | null>(null);
  const pendingValue = useRef<number | null>(null);

  function startResize(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const workspace = event.currentTarget.parentElement;
    const workspaceHeight = workspace?.getBoundingClientRect().height ?? 0;
    if (workspaceHeight <= 0) return;

    event.preventDefault();
    dragState.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startValue: value,
      workspaceHeight,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function resize(event: PointerEvent<HTMLDivElement>) {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();

    const direction = reverse ? -1 : 1;
    pendingValue.current = Math.max(
      MIN_WORKSPACE_PANE_SIZE,
      Math.min(
        MAX_WORKSPACE_PANE_SIZE,
        drag.startValue +
          ((event.clientY - drag.startY) / drag.workspaceHeight) *
            100 *
            direction,
      ),
    );
    if (resizeFrame.current === null) {
      resizeFrame.current = window.requestAnimationFrame(() => {
        resizeFrame.current = null;
        if (pendingValue.current !== null) onResize(pendingValue.current);
      });
    }
  }

  function finishResize(event: PointerEvent<HTMLDivElement>) {
    resize(event);
    if (dragState.current?.pointerId === event.pointerId) {
      if (resizeFrame.current !== null) {
        window.cancelAnimationFrame(resizeFrame.current);
        resizeFrame.current = null;
      }
      if (pendingValue.current !== null) {
        onResize(pendingValue.current);
        onResizeEnd(pendingValue.current);
      }
      pendingValue.current = null;
      dragState.current = null;
    }
  }

  function resizeByKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 5 : 1;
    const direction = reverse ? -1 : 1;
    let nextValue: number;
    if (event.key === "ArrowDown") {
      nextValue = Math.max(
        MIN_WORKSPACE_PANE_SIZE,
        Math.min(MAX_WORKSPACE_PANE_SIZE, value + step * direction),
      );
    } else if (event.key === "ArrowUp") {
      nextValue = Math.max(
        MIN_WORKSPACE_PANE_SIZE,
        Math.min(MAX_WORKSPACE_PANE_SIZE, value - step * direction),
      );
    } else if (event.key === "Home") {
      nextValue = MIN_WORKSPACE_PANE_SIZE;
    } else if (event.key === "End") {
      nextValue = MAX_WORKSPACE_PANE_SIZE;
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
      role="separator"
      aria-label="Resize engine and tools panels"
      aria-orientation="horizontal"
      aria-controls="workspace-engine-pane workspace-tool-panel"
      aria-valuemin={MIN_WORKSPACE_PANE_SIZE}
      aria-valuemax={MAX_WORKSPACE_PANE_SIZE}
      aria-valuenow={Math.round(value)}
      title="Drag to resize the engine and tools panels; use arrow keys when focused"
      tabIndex={0}
      onPointerDown={startResize}
      onPointerMove={resize}
      onPointerUp={finishResize}
      onPointerCancel={finishResize}
      onKeyDown={resizeByKeyboard}
      style={{ order: 2 }}
      className="group z-10 flex h-2 w-full shrink-0 cursor-row-resize touch-none items-center justify-center outline-none transition-colors hover:bg-white/[0.025] active:bg-[var(--accent-engine-subtle)] focus-visible:bg-[var(--bg-active)]"
    >
      <span className="h-px w-full bg-[var(--border-subtle)] transition-colors group-hover:bg-[var(--accent-engine)]/70 group-active:bg-[var(--accent-engine)]" />
    </div>
  );
}

