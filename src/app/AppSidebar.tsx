import {
  ChartNoAxesColumnIncreasing,
  FileText,
  FolderOpen,
  MessageSquareText,
  Play,
  Settings,
  Settings2,
  Users,
} from "lucide-react";
import type { WorkspaceTool } from "../features/analysis/components/WorkspaceToolsPanel";
import Button from "../shared/ui/Button";
import ScrollArea from "../shared/ui/ScrollArea";

type Props = {
  activeTool: WorkspaceTool;
  collectionsOpen: boolean;
  onNavigate: (tool: WorkspaceTool | "collections") => void;
  onOpenSettings: () => void;
};

const NAV_ITEMS: Array<{
  id: WorkspaceTool | "collections";
  label: string;
  icon: typeof ChartNoAxesColumnIncreasing;
}> = [
  { id: "moves", label: "Analysis", icon: ChartNoAxesColumnIncreasing },
  { id: "notes", label: "Notes", icon: MessageSquareText },
  { id: "play", label: "Play", icon: Play },
  { id: "setup", label: "Board setup", icon: Settings2 },
  { id: "accounts", label: "Accounts", icon: Users },
  { id: "importExport", label: "Import / export", icon: FileText },
  { id: "collections", label: "Collections", icon: FolderOpen },
];

export default function AppSidebar({
  activeTool,
  collectionsOpen,
  onNavigate,
  onOpenSettings,
}: Props) {
  return (
    <aside className="app-sidebar flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      <div className="app-brand flex h-14 shrink-0 items-center justify-center">
        <img
          src="/compressed.png"
          alt="Cheslyze"
          className="size-9 rounded-xl bg-[#f3eedc11] p-0.5 shadow-[0_4px_18px_var(--accent-engine-glow)]"
        />
      </div>

      <ScrollArea
        as="nav"
        aria-label="Main navigation"
        className="app-nav flex min-h-0 flex-1 flex-col items-center gap-1 overflow-x-hidden overflow-y-auto px-2 py-3"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = id === "collections"
            ? collectionsOpen
            : id === "moves"
              ? ["moves", "review", "related", "openings"].includes(
                  activeTool,
                )
              : activeTool === id;
          return (
            <Button
              key={id}
              size="nav"
              variant={active ? "selected" : "ghost"}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              title={label}
              onClick={() => onNavigate(id)}
              className="app-nav-item group relative shrink-0 text-left"
            >
              {active && (
                <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-[var(--accent-engine)]" />
              )}
              <Icon
                size={17}
                strokeWidth={active ? 2.2 : 1.8}
                className="shrink-0"
              />
              <span className="app-nav-label">{label}</span>
            </Button>
          );
        })}
      </ScrollArea>

      <div className="app-sidebar-footer p-2">
        <Button
          variant="ghost"
          size="nav"
          aria-label="Settings"
          title="Settings"
          onClick={onOpenSettings}
          className="app-nav-item text-[var(--text-muted)]"
        >
          <Settings size={17} strokeWidth={1.8} className="shrink-0" />
        </Button>
      </div>
    </aside>
  );
}
