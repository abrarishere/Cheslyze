import { useEffect, useRef, type RefObject } from "react";

export type DismissReason = "outside" | "escape";

type Options<T extends HTMLElement> = {
  enabled: boolean;
  containerRef: RefObject<T | null>;
  onDismiss: (reason: DismissReason) => void;
  onEscape?: (event: KeyboardEvent) => void;
  dismissOnOutside?: boolean;
  dismissOnEscape?: boolean;
};

export default function useDismissableLayer<T extends HTMLElement>({
  enabled,
  containerRef,
  onDismiss,
  onEscape,
  dismissOnOutside = true,
  dismissOnEscape = true,
}: Options<T>) {
  const callbacks = useRef({ onDismiss, onEscape });
  callbacks.current = { onDismiss, onEscape };

  useEffect(() => {
    if (!enabled) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !containerRef.current?.contains(event.target)
      ) {
        callbacks.current.onDismiss("outside");
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      callbacks.current.onDismiss("escape");
      callbacks.current.onEscape?.(event);
    };

    if (dismissOnOutside) {
      document.addEventListener("pointerdown", handleOutsidePointerDown);
    }
    if (dismissOnEscape) document.addEventListener("keydown", handleEscape);
    return () => {
      if (dismissOnOutside) {
        document.removeEventListener("pointerdown", handleOutsidePointerDown);
      }
      if (dismissOnEscape) document.removeEventListener("keydown", handleEscape);
    };
  }, [containerRef, dismissOnEscape, dismissOnOutside, enabled]);
}
