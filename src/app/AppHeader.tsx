import {
  PanelRight,
  Plus,
  Save,
  Settings,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ReactNode } from "react";
import type { AppSettings } from "../features/settings/settingsModel";
import Button from "../shared/ui/Button";
import IconButton from "../shared/ui/IconButton";
import WindowControls from "./WindowControls";

type Props = {
  gameTitle: string;
  gameSubtitle: string;
  gameStatus?: ReactNode;
  settings: AppSettings;
  autoSave: boolean;
  hasUnsavedChanges: boolean;
  saveStatus: string | null;
  onSaveGame: () => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onNewGame: () => void;
  dockVisible: boolean;
  onToggleDock: () => void;
};

export default function AppHeader({
  gameTitle,
  gameSubtitle,
  gameStatus,
  settings,
  autoSave,
  saveStatus,
  onSaveGame,
  onToggleSound,
  onOpenSettings,
  onNewGame,
  dockVisible,
  onToggleDock,
  hasUnsavedChanges,
}: Props) {
  return (
    <header
      data-tauri-drag-region
      className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-3 sm:px-4"
    >
      <div
        data-tauri-drag-region
        className="flex min-w-0 flex-1 items-center gap-2"
      >
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="max-w-[min(45vw,480px)] truncate text-sm font-semibold text-[var(--text-main)]">
            {gameTitle}
          </h1>
          {gameSubtitle && gameSubtitle !== "Standard position" && (
            <span className="hidden truncate rounded-md border border-[var(--border-subtle)] bg-white/[0.03] px-2 py-1 text-[10px] text-[var(--text-muted)] lg:inline">
              {gameSubtitle}
            </span>
          )}
          {gameStatus}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {saveStatus && (
          <span
            role="status"
            title={saveStatus}
            className="hidden min-w-0 max-w-[min(32vw,420px)] truncate text-[10px] text-[var(--text-muted)] md:block"
          >
            {saveStatus}
          </span>
        )}
        <IconButton
          label={settings.soundEnabled ? "Mute sounds" : "Enable sounds"}
          title={
            settings.soundEnabled
              ? "Mute sounds (Hotkey: M)"
              : "Enable sounds (Hotkey: M)"
          }
          onClick={onToggleSound}
        >
          {settings.soundEnabled ? (
            <Volume2 size={15} className="text-[var(--accent-engine)]" />
          ) : (
            <VolumeX size={15} className="text-[var(--text-muted)]" />
          )}
        </IconButton>
        <div className="app-header-settings">
          <IconButton
            label="Settings"
            title="Settings: appearance, sound, engine, library data"
            onClick={onOpenSettings}
          >
            <Settings size={15} />
          </IconButton>
        </div>
        {!autoSave && hasUnsavedChanges && (
          <Button
            variant="primary"
            size="sm"
            aria-label="Save game"
            title={saveStatus ?? "Save game"}
            onClick={onSaveGame}
          >
            <Save size={12} />
            <span className="hidden sm:inline">Save</span>
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          aria-label="Start a new analysis"
          onClick={onNewGame}
        >
          <Plus size={12} />
          <span className="hidden sm:inline">New</span>
        </Button>
        <IconButton
          label={dockVisible ? "Hide tools panel" : "Show tools panel"}
          onClick={onToggleDock}
        >
          <PanelRight size={14} />
        </IconButton>
        <WindowControls />
      </div>
    </header>
  );
}
