import { useState } from "react";
import {
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronsLeftRight,
} from "lucide-react";
import type { ReactNode } from "react";
import type { NavigationDirection } from "../features/analysis/logic/navigation";

type Props = {
  canGoPrevious: boolean;
  canGoNext: boolean;
  onNavigate: (direction: NavigationDirection) => void;
};

export default function MoveNavigationOverlay({
  canGoPrevious,
  canGoNext,
  onNavigate,
}: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="absolute right-2 top-2 z-30">
      {expanded ? (
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/95 p-1 shadow-lg backdrop-blur">
          <NavigationAction
            label="First move"
            disabled={!canGoPrevious}
            onClick={() => onNavigate("first")}
          >
            <ChevronFirst size={15} />
          </NavigationAction>
          <NavigationAction
            label="Last move"
            disabled={!canGoNext}
            onClick={() => onNavigate("last")}
          >
            <ChevronLast size={15} />
          </NavigationAction>
          <NavigationAction
            label="Previous move"
            disabled={!canGoPrevious}
            onClick={() => onNavigate("previous")}
          >
            <ChevronLeft size={15} />
          </NavigationAction>
          <NavigationAction
            label="Next move"
            disabled={!canGoNext}
            onClick={() => onNavigate("next")}
          >
            <ChevronRight size={15} />
          </NavigationAction>
          <button
            type="button"
            aria-label="Hide move navigation"
            aria-expanded={true}
            onClick={() => setExpanded(false)}
            className="col-span-2 grid h-7 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
          >
            <ChevronDown size={14} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-label="Show move navigation"
          aria-expanded={false}
          onClick={() => setExpanded(true)}
          className="grid size-8 place-items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]/90 text-[var(--text-secondary)] shadow-md backdrop-blur hover:text-[var(--text-main)]"
        >
          <ChevronsLeftRight size={16} />
        </button>
      )}
    </div>
  );
}

function NavigationAction({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)] disabled:opacity-30"
    >
      {children}
    </button>
  );
}
