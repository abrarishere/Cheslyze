import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

type Props = {
  title: string;
  description: string;
  expanded: boolean;
  contentId: string;
  onToggle: () => void;
  action: ReactNode;
  children: ReactNode;
};

export default function DisclosurePanel({
  title,
  description,
  expanded,
  contentId,
  onToggle,
  action,
  children,
}: Props) {
  return (
    <section className="shrink-0 overflow-hidden border-b border-[var(--border-subtle)] bg-transparent">
      <div className="flex h-10 items-center justify-between gap-2 px-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? contentId : undefined}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="text-xs font-semibold text-[var(--text-main)]">
            {title}
          </span>
          <span className="truncate text-[10px] text-[var(--text-muted)]">
            {description}
          </span>
          <ChevronDown
            size={14}
            className={`ml-auto shrink-0 text-[var(--text-muted)] transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
        {action}
      </div>
      {children}
    </section>
  );
}
