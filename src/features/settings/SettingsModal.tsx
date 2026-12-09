import { useEffect, useRef, useState } from "react";
import {
  Cpu,
  Database,
  Eye,
  Keyboard,
  Palette,
  RotateCcw,
  Sliders,
  Volume2,
  X,
  Download,
  Upload,
} from "lucide-react";
import type { AppSettings, SoundType } from "./settingsModel";
import { playChessSound } from "../analysis/logic/chessAudio";
import ScrollArea from "../../shared/ui/ScrollArea";
import useDismissableLayer from "../../shared/ui/useDismissableLayer";
import { BUILT_IN_SOUND_PRESETS } from "./soundPresets";
import EngineLibrarySettings from "../engines/EngineLibrarySettings";
import {
  CheckboxRow,
  ColorControl,
  SectionButton,
  ToggleRow,
  ToggleSwitch,
} from "./SettingsControls";
import { useSettingsAssets } from "./useSettingsAssets";
import BoardSettingsSection from "./sections/BoardSettingsSection";
import BoardInteractionSettingsSection from "./sections/BoardInteractionSettingsSection";
import InterfaceSettingsSection from "./sections/InterfaceSettingsSection";
import AppThemeSettingsSection from "./sections/AppThemeSettingsSection";
import KeyboardShortcutsSettingsSection from "./sections/KeyboardShortcutsSettingsSection";

export {
  DEFAULT_SETTINGS,
  loadSavedSettings,
  normalizeSettings,
  saveSettings,
} from "./settingsModel";
export type { AppSettings, AppTheme, BoardTheme } from "./settingsModel";

type SettingsSection =
  | "themes"
  | "sound"
  | "boardInterface"
  | "engine"
  | "shortcuts"
  | "data";

type Props = {
  isOpen: boolean;
  initialSection?: SettingsSection;
  settings: AppSettings;
  onUpdate: (updater: (prev: AppSettings) => AppSettings) => void;
  onClose: () => void;
  onOpenLibrary: () => void;
  persistenceError: string | null;
  customFontError: string | null;
};

export default function SettingsModal({
  isOpen,
  initialSection = "themes",
  settings,
  onUpdate,
  onClose,
  onOpenLibrary,
  persistenceError,
  customFontError,
}: Props) {
  const [activeSection, setActiveSection] =
    useState<SettingsSection>(initialSection);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) setActiveSection(initialSection);
  }, [initialSection, isOpen]);

  function updateSoundChoice(type: SoundType, choice: string) {
    onUpdate((previous) => ({
      ...previous,
      soundChoices: { ...previous.soundChoices, [type]: choice },
    }));
  }

  const {
    assetError,
    setAssetError,
    importInputKey,
    pieceUploads,
    setPieceUploads,
    bundleInputRef,
    importSound,
    importCustomFont,
    importBoardTexture,
    importBoardMosaic,
    clearSound,
    clearCustomFont,
    clearPieceAtlas,
    clearBoardTexture,
    clearBoardMosaic,
    applyPieceUploads,
    resetAllSettings,
    importBundle,
    downloadSettings,
  } = useSettingsAssets({ settings, onUpdate });

  useDismissableLayer({
    enabled: isOpen,
    containerRef: dialogRef,
    onDismiss: onClose,
    dismissOnOutside: false,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-dialog-title"
      className="ui-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        className="ui-dialog-panel flex h-[min(680px,92dvh)] w-full max-w-[900px] flex-col overflow-hidden rounded-2xl border border-[var(--border-medium)] bg-[var(--bg-panel)] shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
      >
        {/* Modal Header */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--text-main)]">
            <Sliders size={16} className="text-[var(--accent-engine)]" />
            <h2 id="settings-dialog-title" className="tracking-wide">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="grid size-7 place-items-center rounded-md text-[var(--text-muted)] transition hover:bg-white/[0.08] hover:text-[var(--text-main)]"
          >
            <X size={15} />
          </button>
        </header>

        {/* Modal Body: Sidebar Tabs + Content Area */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Navigation Sidebar */}
          <nav className="flex w-12 shrink-0 flex-col gap-1 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-1 sm:w-44 sm:p-2">
            <SectionButton
              active={activeSection === "sound"}
              onClick={() => setActiveSection("sound")}
              icon={<Volume2 size={15} />}
              label="Sound & Audio"
            />
            <SectionButton
              active={activeSection === "themes"}
              onClick={() => setActiveSection("themes")}
              icon={<Palette size={15} />}
              label="Appearance"
            />
            <SectionButton
              active={activeSection === "boardInterface"}
              onClick={() => setActiveSection("boardInterface")}
              icon={<Eye size={15} />}
              label="Interface"
            />
            <SectionButton
              active={activeSection === "engine"}
              onClick={() => setActiveSection("engine")}
              icon={<Cpu size={15} />}
              label="Engine & Play"
            />
            <SectionButton
              active={activeSection === "shortcuts"}
              onClick={() => setActiveSection("shortcuts")}
              icon={<Keyboard size={15} />}
              label="Shortcuts"
            />
            <SectionButton
              active={activeSection === "data"}
              onClick={() => setActiveSection("data")}
              icon={<Database size={15} />}
              label="Library & data"
            />

            <div className="mt-auto border-t border-[var(--border-subtle)] pt-2">
              <button
                type="button"
                onClick={() => {
                  if (
                    !window.confirm(
                      "Reset all preferences and delete imported sounds, pieces, and board images?",
                    )
                  ) {
                    return;
                  }
                  setAssetError(null);
                  void resetAllSettings();
                }}
                aria-label="Reset all settings"
                title="Reset all settings to default values"
                className="flex h-8 w-full items-center justify-center gap-2 rounded-md text-[10px] text-[var(--text-muted)] transition hover:bg-white/[0.06] hover:text-[var(--text-main)] sm:justify-start sm:px-2"
              >
                <RotateCcw size={12} />
                <span className="hidden sm:inline">Reset Defaults</span>
              </button>
            </div>
          </nav>

          {/* Tab Content Panel */}
          <ScrollArea
            as="main"
            className="min-w-0 flex-1 overflow-y-auto p-3 overscroll-contain"
          >
            {(persistenceError || assetError || customFontError) && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
              >
                {assetError ?? customFontError ?? persistenceError}
              </p>
            )}
            {/* SOUND TAB */}
            {activeSection === "sound" && (
              <div className="space-y-4">

                {/* Master Sound Toggle */}
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <div className="text-sm font-medium text-[var(--text-main)]">
                      Sound effects
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.soundEnabled}
                    ariaLabel="Sound effects"
                    onChange={(checked) =>
                      onUpdate((s) => ({ ...s, soundEnabled: checked }))
                    }
                  />
                </div>

                {/* Volume Slider */}
                <div className="space-y-2 border-b border-[var(--border-subtle)] pb-3">
                  <div className="flex items-center justify-between text-[11px] font-medium">
                    <span className="text-sm text-[var(--text-main)]">Volume</span>
                    <span className="font-mono text-[var(--accent-engine)]">
                      {settings.soundVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    disabled={!settings.soundEnabled}
                    value={settings.soundVolume}
                    onChange={(e) =>
                      onUpdate((s) => ({
                        ...s,
                        soundVolume: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[var(--bg-input)] accent-[var(--accent-engine)] disabled:opacity-40"
                  />
                </div>

                {/* Sound Triggers */}
                <div className="space-y-2">
                  <div className="text-sm font-semibold text-[var(--text-main)]">
                    Sound types
                  </div>
                  <div className="space-y-2">
                    <CheckboxRow
                      label="Moves"
                      desc="Play a sound after a move"
                      checked={settings.soundMove}
                      disabled={!settings.soundEnabled}
                      customSound={settings.soundFiles.move}
                      soundChoice={settings.soundChoices.move}
                      soundOptions={BUILT_IN_SOUND_PRESETS.move}
                      onImport={(file) => importSound("move", file)}
                      onClear={() => void clearSound("move")}
                      onSoundChoiceChange={(choice) =>
                        updateSoundChoice("move", choice)
                      }
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, soundMove: checked }))
                      }
                      onTest={() =>
                        playChessSound(
                          "move",
                          true,
                          settings.soundVolume / 100,
                          settings.soundFiles.move,
                          settings.soundChoices.move,
                        )
                      }
                    />
                    <CheckboxRow
                      label="Captures"
                      desc="Play a sound after a capture"
                      checked={settings.soundCapture}
                      disabled={!settings.soundEnabled}
                      customSound={settings.soundFiles.capture}
                      soundChoice={settings.soundChoices.capture}
                      soundOptions={BUILT_IN_SOUND_PRESETS.capture}
                      onImport={(file) => importSound("capture", file)}
                      onClear={() => void clearSound("capture")}
                      onSoundChoiceChange={(choice) =>
                        updateSoundChoice("capture", choice)
                      }
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, soundCapture: checked }))
                      }
                      onTest={() =>
                        playChessSound(
                          "capture",
                          true,
                          settings.soundVolume / 100,
                          settings.soundFiles.capture,
                          settings.soundChoices.capture,
                        )
                      }
                    />
                    <CheckboxRow
                      label="Brilliant moves"
                      desc="Play a special sound for a brilliant move"
                      checked={settings.soundBrilliant}
                      disabled={!settings.soundEnabled}
                      customSound={settings.soundFiles.brilliant}
                      soundChoice={settings.soundChoices.brilliant}
                      soundOptions={BUILT_IN_SOUND_PRESETS.brilliant}
                      onImport={(file) => importSound("brilliant", file)}
                      onClear={() => void clearSound("brilliant")}
                      onSoundChoiceChange={(choice) =>
                        updateSoundChoice("brilliant", choice)
                      }
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, soundBrilliant: checked }))
                      }
                      onTest={() =>
                        playChessSound(
                          "brilliant",
                          true,
                          settings.soundVolume / 100,
                          settings.soundFiles.brilliant,
                          settings.soundChoices.brilliant,
                        )
                      }
                    />
                    <CheckboxRow
                      label="Check"
                      desc="Play a sound when the king is in check"
                      checked={settings.soundCheck}
                      disabled={!settings.soundEnabled}
                      customSound={settings.soundFiles.check}
                      soundChoice={settings.soundChoices.check}
                      soundOptions={BUILT_IN_SOUND_PRESETS.check}
                      onImport={(file) => importSound("check", file)}
                      onClear={() => void clearSound("check")}
                      onSoundChoiceChange={(choice) =>
                        updateSoundChoice("check", choice)
                      }
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, soundCheck: checked }))
                      }
                      onTest={() =>
                        playChessSound(
                          "check",
                          true,
                          settings.soundVolume / 100,
                          settings.soundFiles.check,
                          settings.soundChoices.check,
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === "themes" && (
              <div className="space-y-3">
                <BoardSettingsSection
                  settings={settings}
                  onUpdate={onUpdate}
                  pieceUploads={pieceUploads}
                  setPieceUploads={setPieceUploads}
                  setAssetError={setAssetError}
                  importBoardTexture={importBoardTexture}
                  clearBoardTexture={clearBoardTexture}
                  importBoardMosaic={importBoardMosaic}
                  clearBoardMosaic={clearBoardMosaic}
                  clearPieceAtlas={clearPieceAtlas}
                  applyPieceUploads={applyPieceUploads}
                />
                <AppThemeSettingsSection
                  settings={settings}
                  onUpdate={onUpdate}
                />
              </div>
            )}

            {activeSection === "boardInterface" && (
              <div className="space-y-3">
                <BoardInteractionSettingsSection
                  settings={settings}
                  onUpdate={onUpdate}
                />
                <InterfaceSettingsSection
                  settings={settings}
                  onUpdate={onUpdate}
                  onImportCustomFont={(file) =>
                    void importCustomFont(file)
                  }
                  onClearCustomFont={() => void clearCustomFont()}
                />
              </div>
            )}

            {/* ENGINE & GAMEPLAY TAB */}
            {activeSection === "engine" && (
              <div className="space-y-3">

                <EngineLibrarySettings />

                <div className="space-y-2">
                  <div className="space-y-2">
                    <ToggleRow
                      label="Enable premoves"
                      desc="Queue a move during the engine's turn"
                      checked={settings.premoveEnabled}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, premoveEnabled: checked }))
                      }
                    />
                    <ToggleRow
                      label="Promote to queen automatically"
                      desc="Skip the promotion choice dialog"
                      checked={settings.autoQueen}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, autoQueen: checked }))
                      }
                    />
                    <ToggleRow
                      label="Keep the evaluation bar visible"
                      desc="Keep the last evaluation visible between engine searches"
                      checked={settings.persistentEvalBar}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, persistentEvalBar: checked }))
                      }
                    />
                    <ToggleRow
                      label="Show engine variation arrows"
                      desc="Display the engine's suggested move on the board"
                      checked={settings.showEngineArrow}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, showEngineArrow: checked }))
                      }
                    />
                    <ToggleRow
                      label="Show follow-up arrows"
                      desc="Show moves after the best move. Turn off to keep only first-move suggestions."
                      checked={settings.showEngineContinuationArrows}
                      onChange={(checked) =>
                        onUpdate((s) => ({
                          ...s,
                          showEngineContinuationArrows: checked,
                        }))
                      }
                    />
                    <ToggleRow
                      label="Include engine lines in saved PGNs"
                      desc="Save analyzed engine variations automatically. Evaluations are only available for positions the engine analyzed."
                      checked={settings.includeEngineLinesInSavedPgn}
                      onChange={(checked) =>
                        onUpdate((s) => ({
                          ...s,
                          includeEngineLinesInSavedPgn: checked,
                        }))
                      }
                    />
                  </div>
                  <div className="border-t border-[var(--border-subtle)] pt-2">
                    <h4 className="mb-2 text-xs font-semibold text-[var(--text-main)]">
                      Game review
                    </h4>
                    <div className="space-y-2">
                      <ToggleRow
                        label="Show best-move board arrow"
                        desc="Show the engine's top move on the board while reviewing."
                        checked={settings.reviewShowBestMoveArrow}
                        onChange={(reviewShowBestMoveArrow) =>
                          onUpdate((previous) => ({
                            ...previous,
                            reviewShowBestMoveArrow,
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="border-t border-[var(--border-subtle)] pt-2">
                    <h4 className="mb-2 text-xs font-semibold text-[var(--text-main)]">
                      Engine colors
                    </h4>
                    <div className="space-y-2">
                      <ColorControl
                        label="Engine 1"
                        value={settings.engineArrowColors.primary}
                        onChange={(primary) =>
                          onUpdate((previous) => ({
                            ...previous,
                            engineArrowColors: {
                              ...previous.engineArrowColors,
                              primary,
                            },
                          }))
                        }
                      />
                      <ColorControl
                        label="Engine 2"
                        value={settings.engineArrowColors.comparison}
                        onChange={(comparison) =>
                          onUpdate((previous) => ({
                            ...previous,
                            engineArrowColors: {
                              ...previous.engineArrowColors,
                              comparison,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* KEYBOARD SHORTCUTS TAB */}
            {activeSection === "shortcuts" && (
              <KeyboardShortcutsSettingsSection
                settings={settings}
                onUpdate={onUpdate}
              />
            )}

            {activeSection === "data" && (
              <div className="space-y-3">
                <div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    PGNs use local SQLite. Preferences and media stay on this device.
                  </p>
                </div>
                <section className="border-b border-[var(--border-subtle)] pb-4">
                  <div className="flex items-start gap-3">
                    <Database
                      size={18}
                      className="mt-0.5 shrink-0 text-[var(--accent-engine)]"
                    />
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-[var(--text-main)]">
                        Manage PGN files
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                        Browse, export, or remove local PGN files in the Library.
                      </p>
                      <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
                        <ToggleRow
                          label="Autosave games"
                          desc="Save edits to the open game automatically."
                          checked={settings.autoSavePgn}
                          onChange={(autoSavePgn) =>
                            onUpdate((previous) => ({
                              ...previous,
                              autoSavePgn,
                            }))
                          }
                        />
                      </div>
                      <button
                        type="button"
                        onClick={onOpenLibrary}
                        className="mt-2 inline-flex h-8 items-center rounded-lg bg-[var(--accent-engine)] px-3 text-xs font-semibold text-[var(--accent-engine-foreground)] transition hover:brightness-110"
                      >
                        Open Library
                      </button>
                    </div>
                  </div>
                </section>
                <section className="pb-2">
                  <h4 className="text-sm font-semibold text-[var(--text-main)]">
                    Preferences backup
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    Settings and imported assets are bundled locally.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={downloadSettings}
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--bg-hover)]"
                    >
                      <Download size={14} />
                      Export settings
                    </button>
                    <button
                      type="button"
                      onClick={() => bundleInputRef.current?.click()}
                      className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--bg-hover)]"
                    >
                      <Upload size={14} />
                      Import settings
                    </button>
                    <input
                      key={importInputKey}
                      ref={bundleInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      onChange={(event) => {
                        void importBundle(event.target.files?.[0]);
                      }}
                    />
                  </div>
                </section>
              </div>
            )}
          </ScrollArea>
        </div>

        {/* Modal Footer */}
        <footer className="flex h-10 shrink-0 items-center justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] px-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-main)] transition hover:bg-white/[0.08]"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
