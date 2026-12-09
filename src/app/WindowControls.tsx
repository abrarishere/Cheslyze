import { useEffect, useMemo, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Maximize, Minus, Minimize2, X } from "lucide-react";

export default function WindowControls() {
  if (!isTauri()) return null;
  return <DesktopWindowControls />;
}

function DesktopWindowControls() {
  const currentWindow = useMemo(() => getCurrentWindow(), []);
  const [maximized, setMaximized] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function updateMaximized() {
      try {
        const value = await currentWindow.isMaximized();
        if (!disposed) setMaximized(value);
      } catch (reason) {
        if (!disposed) reportError(reason);
      }
    }

    void updateMaximized();
    currentWindow
      .onResized(() => void updateMaximized())
      .then((stopListening) => {
        if (disposed) stopListening();
        else unlisten = stopListening;
      })
      .catch(reportError);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [currentWindow]);

  function reportError(reason: unknown) {
    const message = reason instanceof Error ? reason.message : String(reason);
    console.error("Window control failed:", reason);
    setControlError(`Window control failed: ${message}`);
  }

  function runWindowAction(action: () => Promise<void>) {
    setControlError(null);
    void action().catch(reportError);
  }

  return (
    <div className="ml-1 flex shrink-0 items-center gap-0.5 border-l border-[var(--border-subtle)] pl-1.5">
      {controlError && (
        <span role="alert" className="sr-only">
          {controlError}
        </span>
      )}
      <button
        type="button"
        aria-label="Minimize window"
        onClick={() => runWindowAction(() => currentWindow.minimize())}
        className="grid size-8 place-items-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
      >
        <Minus size={14} />
      </button>
      <button
        type="button"
        aria-label={maximized ? "Restore window" : "Maximize window"}
        onClick={() => runWindowAction(() => currentWindow.toggleMaximize())}
        className="grid size-8 place-items-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
      >
        {maximized ? <Minimize2 size={13} /> : <Maximize size={13} />}
      </button>
      <button
        type="button"
        aria-label="Close window"
        onClick={() => runWindowAction(() => currentWindow.close())}
        className="grid size-8 place-items-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--accent-danger)] hover:text-white"
      >
        <X size={14} />
      </button>
    </div>
  );
}
