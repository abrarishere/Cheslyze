import type { Dispatch, SetStateAction } from "react";
import { Check, Upload } from "lucide-react";
import {
  ANNOTATION_COLOR_OPTIONS,
  type AnnotationColor,
} from "../../analysis/logic/types";
import { ColorControl, ToggleRow } from "../SettingsControls";
import { CUSTOM_PIECE_SLOTS, type CustomPieceSlot } from "../useSettingsAssets";
import type {
  AppSettings,
  BoardSquareColor,
  BoardTheme,
} from "../settingsModel";
import BoardImageSettings from "./BoardImageSettings";

const BOARD_THEMES: Array<{
  id: BoardTheme;
  name: string;
  light: string;
  dark: string;
}> = [
  { id: "emerald", name: "Classic green", light: "#eeeed2", dark: "#769656" },
  { id: "wood", name: "Walnut", light: "#f0d9b5", dark: "#b58863" },
  { id: "custom", name: "Custom", light: "#f0eee3", dark: "#78917a" },
];

function annotationMarkLabel(color: AnnotationColor) {
  switch (color) {
    case "green":
      return "Default marks";
    case "yellow":
      return "Shift marks";
    case "red":
      return "Ctrl marks";
    case "blue":
      return "Alt marks";
  }
}

type Props = {
  settings: AppSettings;
  onUpdate: (updater: (previous: AppSettings) => AppSettings) => void;
  pieceUploads: Partial<Record<CustomPieceSlot, File>>;
  setPieceUploads: Dispatch<SetStateAction<Partial<Record<CustomPieceSlot, File>>>>;
  setAssetError: Dispatch<SetStateAction<string | null>>;
  importBoardTexture: (
    color: BoardSquareColor,
    file: File | undefined,
  ) => Promise<void>;
  clearBoardTexture: (color: BoardSquareColor) => Promise<void>;
  importBoardMosaic: (
    color: BoardSquareColor,
    file: File | undefined,
  ) => Promise<void>;
  clearBoardMosaic: (color: BoardSquareColor) => Promise<void>;
  clearPieceAtlas: () => Promise<void>;
  applyPieceUploads: () => void;
};

export default function BoardSettingsSection({
  settings,
  onUpdate,
  pieceUploads,
  setPieceUploads,
  setAssetError,
  importBoardTexture,
  clearBoardTexture,
  importBoardMosaic,
  clearBoardMosaic,
  clearPieceAtlas,
  applyPieceUploads,
}: Props) {
  return (
              <div className="space-y-3">
                <div>
                  <h3 className="text-[12px] font-semibold text-[var(--text-main)]">
                    Board theme
                  </h3>
                </div>

                {/* Grid of Board Themes */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {BOARD_THEMES.map((theme) => {
                    const isSelected = settings.boardTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() =>
                          onUpdate((s) => ({ ...s, boardTheme: theme.id }))
                        }
                        className={[
                          "flex flex-col items-start gap-2 rounded-lg border p-2.5 text-left transition",
                          isSelected
                            ? "border-[var(--accent-engine)] bg-[var(--bg-active)] shadow-sm ring-1 ring-[var(--accent-engine)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-white/20 hover:bg-white/[0.04]",
                        ].join(" ")}
                      >
                        {/* Mini 2x2 preview board */}
                        <div className="grid size-12 grid-cols-2 overflow-hidden rounded border border-white/20 shadow-sm">
                          <div
                            style={{
                              backgroundColor:
                                theme.id === "custom"
                                  ? settings.customBoardLight
                                  : theme.light,
                            }}
                          />
                          <div
                            style={{
                              backgroundColor:
                                theme.id === "custom"
                                  ? settings.customBoardDark
                                  : theme.dark,
                            }}
                          />
                          <div
                            style={{
                              backgroundColor:
                                theme.id === "custom"
                                  ? settings.customBoardDark
                                  : theme.dark,
                            }}
                          />
                          <div
                            style={{
                              backgroundColor:
                                theme.id === "custom"
                                  ? settings.customBoardLight
                                  : theme.light,
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-main)]">
                            {theme.name}
                            {isSelected && (
                              <Check
                                size={12}
                                className="text-[var(--accent-engine)]"
                              />
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {settings.boardTheme === "custom" && (
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                    <ColorControl
                      label="Light squares"
                      value={settings.customBoardLight}
                      onChange={(value) =>
                        onUpdate((s) => ({ ...s, customBoardLight: value }))
                      }
                    />
                    <ColorControl
                      label="Dark squares"
                      value={settings.customBoardDark}
                      onChange={(value) =>
                        onUpdate((s) => ({ ...s, customBoardDark: value }))
                      }
                    />
                  </div>
                )}

                <BoardImageSettings
                  boardTextures={settings.boardTextures}
                  boardMosaics={settings.boardMosaics}
                  onImportTexture={importBoardTexture}
                  onClearTexture={clearBoardTexture}
                  onImportMosaic={importBoardMosaic}
                  onClearMosaic={clearBoardMosaic}
                />

                <section className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--text-main)]">
                      Pieces
                    </h4>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      Choose a set or upload a PNG for each piece.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        ["cburnett", "Cburnett"],
                        ["vector", "Vector"],
                        ["unicode", "Unicode"],
                        ["custom", "Custom"],
                      ] as const
                    ).map(([pieceSet, label]) => (
                      <button
                        key={pieceSet}
                        type="button"
                        title={pieceSet === "cburnett" ? "Cburnett chess pieces" : label}
                        aria-pressed={settings.pieceSet === pieceSet}
                        disabled={pieceSet === "custom" && !settings.customPieceAtlas}
                        onClick={() => onUpdate((s) => ({ ...s, pieceSet }))}
                        className={[
                          "h-9 min-w-0 truncate rounded-md border px-2 text-xs font-medium",
                          settings.pieceSet === pieceSet
                            ? "border-[var(--accent-engine)] bg-[var(--bg-active)] text-[var(--accent-engine)]"
                            : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
                          pieceSet === "custom" && !settings.customPieceAtlas
                            ? "cursor-not-allowed opacity-45"
                            : "",
                        ].join(" ")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(["w", "b"] as const).map((color) => (
                      <div key={color} className="space-y-1.5">
                        <div className="text-[10px] font-semibold text-[var(--text-secondary)]">
                          {color === "w" ? "White" : "Black"}
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {CUSTOM_PIECE_SLOTS.filter(
                            (slot) => slot.color === color,
                          ).map((slot) => (
                            <label
                              key={slot.id}
                              className="flex min-w-0 cursor-pointer items-center gap-1.5 rounded border border-[var(--border-subtle)] px-2 py-1.5 text-[10px] hover:bg-[var(--bg-hover)]"
                            >
                              <span className="shrink-0 text-[var(--text-secondary)]">
                                {slot.name}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-right text-[var(--text-muted)]">
                                {pieceUploads[slot.id]?.name ?? "Add PNG"}
                              </span>
                              <input
                                type="file"
                                accept="image/png,.png"
                                aria-label={`${slot.colorLabel} ${slot.name}`}
                                className="sr-only"
                                onChange={(event) => {
                                  const file = event.currentTarget.files?.[0];
                                  if (file) {
                                    setAssetError(null);
                                    setPieceUploads((current) => ({
                                      ...current,
                                      [slot.id]: file,
                                    }));
                                  }
                                  event.currentTarget.value = "";
                                }}
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {Object.keys(pieceUploads).length}/12 selected
                    </span>
                    <button
                      type="button"
                      disabled={
                        !CUSTOM_PIECE_SLOTS.every(({ id }) => pieceUploads[id])
                      }
                      onClick={applyPieceUploads}
                      className="inline-flex h-8 items-center gap-2 rounded-md border border-[var(--border-subtle)] px-3 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Upload size={13} />
                      Apply pieces
                    </button>
                  </div>
                  {settings.customPieceAtlas && (
                    <button
                      type="button"
                      onClick={() => void clearPieceAtlas()}
                      className="ml-2 h-8 rounded-md px-2 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-main)]"
                    >
                      Remove custom pieces
                    </button>
                  )}
                  <label className="block space-y-1.5 text-xs text-[var(--text-secondary)]">
                    <span className="flex items-center justify-between">
                      <span>Piece size</span>
                      <span className="font-mono text-[var(--text-muted)]">
                        {settings.pieceScale}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min="60"
                      max="100"
                      step="5"
                      aria-label="Piece size"
                      value={settings.pieceScale}
                      onChange={(event) =>
                        onUpdate((current) => ({
                          ...current,
                          pieceScale: Number(event.target.value),
                        }))
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[var(--bg-input)] accent-[var(--accent-engine)]"
                    />
                  </label>
                </section>

                {/* Board Toggles */}
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2 space-y-2">
                  <div className="text-sm font-semibold text-[var(--text-main)]">
                    Board display
                  </div>
                  <div className="space-y-2">
                    <ToggleRow
                      label="Show board coordinates"
                      desc="Rank numbers (1–8) and file letters (a–h) along edges"
                      checked={settings.showCoordinates}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, showCoordinates: checked }))
                      }
                    />
                    <ToggleRow
                      label="Highlight last move"
                      desc="Highlight origin and destination squares of the previous move"
                      checked={settings.highlightLastMove}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, highlightLastMove: checked }))
                      }
                    />
                    <ToggleRow
                      label="Legal move targets"
                      desc="Show hint dots on legal empty squares"
                      checked={settings.showLegalMoveHints}
                      onChange={(checked) =>
                        onUpdate((s) => ({ ...s, showLegalMoveHints: checked }))
                      }
                    />
                  </div>
                </div>

                <section className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
                  <div>
                    <h4 className="text-sm font-semibold text-[var(--text-main)]">
                      Annotations
                    </h4>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Hold Shift, Ctrl/⌘, or Alt while drawing to change color.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {ANNOTATION_COLOR_OPTIONS.map((color) => (
                      <ColorControl
                        key={color}
                        label={annotationMarkLabel(color)}
                        value={settings.annotationColors[color]}
                        onChange={(value) =>
                          onUpdate((previous) => ({
                            ...previous,
                            annotationColors: {
                              ...previous.annotationColors,
                              [color]: value,
                            },
                          }))
                        }
                      />
                    ))}
                  </div>
                  <ToggleRow
                    label="Clear board annotations on left-click"
                    desc="Click an unmarked square to clear your highlights and drawn arrows. Engine arrows stay."
                    checked={settings.clearAnnotationsOnLeftClick}
                    onChange={(clearAnnotationsOnLeftClick) =>
                      onUpdate((previous) => ({
                        ...previous,
                        clearAnnotationsOnLeftClick,
                      }))
                    }
                  />
                </section>
              </div>
  );
}
