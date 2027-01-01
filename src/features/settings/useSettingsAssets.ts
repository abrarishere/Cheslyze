import { useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  exportSettingsBundle,
  parseSettingsBundle,
  type AppSettings,
  type SoundType,
} from "./settingsModel";
import {
  clearUserMedia,
  deleteUserMedia,
  importSettingsMedia,
  inlineUserMedia,
  saveUserMedia,
} from "./userMedia";
import {
  audioMimeType,
  canvasToPng,
  errorMessage,
  fontMimeType,
  isAudioFile,
  isPng,
  loadPngImage,
} from "./settingsAssetUtils";

export const CUSTOM_PIECE_SLOTS = [
  { id: "w_king", color: "w", colorLabel: "White", name: "King" },
  { id: "w_queen", color: "w", colorLabel: "White", name: "Queen" },
  { id: "w_rook", color: "w", colorLabel: "White", name: "Rook" },
  { id: "w_bishop", color: "w", colorLabel: "White", name: "Bishop" },
  { id: "w_knight", color: "w", colorLabel: "White", name: "Knight" },
  { id: "w_pawn", color: "w", colorLabel: "White", name: "Pawn" },
  { id: "b_king", color: "b", colorLabel: "Black", name: "King" },
  { id: "b_queen", color: "b", colorLabel: "Black", name: "Queen" },
  { id: "b_rook", color: "b", colorLabel: "Black", name: "Rook" },
  { id: "b_bishop", color: "b", colorLabel: "Black", name: "Bishop" },
  { id: "b_knight", color: "b", colorLabel: "Black", name: "Knight" },
  { id: "b_pawn", color: "b", colorLabel: "Black", name: "Pawn" },
] as const;

export type CustomPieceSlot = (typeof CUSTOM_PIECE_SLOTS)[number]["id"];

const MAX_SQUARE_TEXTURE_BYTES = 1_000_000;

type Props = {
  settings: AppSettings;
  onUpdate: (updater: (previous: AppSettings) => AppSettings) => void;
};

export function useSettingsAssets({ settings, onUpdate }: Props) {
  const [assetError, setAssetError] = useState<string | null>(null);
  const [importInputKey, setImportInputKey] = useState(0);
  const [pieceUploads, setPieceUploads] = useState<
    Partial<Record<CustomPieceSlot, File>>
  >({});
  const bundleInputRef = useRef<HTMLInputElement>(null);

  async function importSound(type: SoundType, file: File | undefined) {
    if (!file) return;
    setAssetError(null);
    if (file.size > 250_000 || !isAudioFile(file)) {
      setAssetError("Choose a WAV, MP3, or OGG sound file smaller than 250 KB.");
      return;
    }

    try {
      const sound = await saveUserMedia(
        `sound-${type}`,
        audioMimeType(file),
        new Uint8Array(await file.arrayBuffer()),
      );
      onUpdate((previous) => ({
        ...previous,
        soundFiles: { ...previous.soundFiles, [type]: sound },
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not read the selected sound."));
    }
  }

  async function importCustomFont(file: File | undefined) {
    if (!file) return;
    setAssetError(null);
    const mimeType = fontMimeType(file);
    if (!mimeType || file.size === 0 || file.size > 2_000_000) {
      setAssetError("Choose a TTF, OTF, WOFF, or WOFF2 font smaller than 2 MB.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      if (typeof FontFace === "undefined") {
        throw new Error("Font validation is unavailable in this app window.");
      }
      const validationFace = new FontFace(
        "Cheslyze Font Validation",
        `url("${objectUrl}")`,
      );
      await validationFace.load();
      const font = await saveUserMedia(
        "ui-font",
        mimeType,
        new Uint8Array(await file.arrayBuffer()),
      );
      const familyName =
        file.name.replace(/\.(ttf|otf|woff2?)$/i, "").trim() || "Custom font";
      onUpdate((previous) => ({
        ...previous,
        uiFontFamily: "custom",
        uiCustomFontName: familyName.slice(0, 80),
        uiCustomFontFile: font,
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not load the selected font."));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function clearCustomFont() {
    setAssetError(null);
    try {
      await deleteUserMedia("ui-font");
      onUpdate((previous) => ({ ...previous, uiCustomFontFile: null }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not remove the custom font."));
    }
  }

  async function importBoardTexture(
    color: "light" | "dark",
    file: File | undefined,
  ) {
    if (!file) return;
    setAssetError(null);
    if (file.size > MAX_SQUARE_TEXTURE_BYTES) {
      setAssetError("Choose a PNG texture at most 1 MB.");
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isPng(bytes)) {
        setAssetError("Choose a valid PNG texture.");
        return;
      }
      await loadPngImage(file);
      const texture = await saveUserMedia(
        `board-${color}`,
        "image/png",
        bytes,
      );
      onUpdate((previous) => ({
        ...previous,
        boardTextures: { ...previous.boardTextures, [color]: texture },
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not read the selected texture."));
    }
  }

  async function importBoardMosaic(
    color: "light" | "dark",
    file: File | undefined,
  ) {
    if (!file) return;
    setAssetError(null);
    if (file.size > MAX_SQUARE_TEXTURE_BYTES) {
      setAssetError("Choose a square PNG image at most 1 MB.");
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isPng(bytes)) {
        setAssetError("Choose a valid square PNG image.");
        return;
      }
      const image = await loadPngImage(file);
      if (image.naturalWidth !== image.naturalHeight) {
        setAssetError("Board mosaic images must be square PNG files.");
        return;
      }
      const mosaic = await saveUserMedia(
        `board-mosaic-${color}`,
        "image/png",
        bytes,
      );
      onUpdate((previous) => ({
        ...previous,
        boardMosaics: { ...previous.boardMosaics, [color]: mosaic },
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not read the selected image."));
    }
  }

  async function importPieceFiles(files: File[]) {
    setAssetError(null);
    if (
      files.length !== CUSTOM_PIECE_SLOTS.length ||
      files.some((file) => file.type !== "image/png" && !/\.png$/i.test(file.name))
    ) {
      setAssetError("Choose one PNG image for each of the 12 piece slots.");
      return;
    }

    try {
      const images = await Promise.all(files.map(loadPngImage));
      const tileSize = 256;
      const canvas = document.createElement("canvas");
      canvas.width = tileSize * 6;
      canvas.height = tileSize * 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the custom piece atlas.");

      images.forEach((image, index) => {
        const scale = Math.min(tileSize / image.width, tileSize / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        const column = index % 6;
        const row = Math.floor(index / 6);
        context.drawImage(
          image,
          column * tileSize + (tileSize - width) / 2,
          row * tileSize + (tileSize - height) / 2,
          width,
          height,
        );
      });

      const atlasFile = await canvasToPng(canvas);
      if (atlasFile.size > 1_000_000) {
        throw new Error("The combined piece images must be smaller than 1 MB.");
      }
      const atlas = await saveUserMedia(
        "piece-atlas",
        "image/png",
        new Uint8Array(await atlasFile.arrayBuffer()),
      );
      onUpdate((previous) => ({
        ...previous,
        pieceSet: "custom",
        customPieceAtlas: atlas,
      }));
      setPieceUploads({});
      setAssetError(null);
    } catch (reason) {
      setAssetError(
        errorMessage(
          reason,
          "Could not combine the selected piece images into an atlas.",
        ),
      );
    }
  }

  async function clearSound(type: SoundType) {
    setAssetError(null);
    try {
      await deleteUserMedia(`sound-${type}`);
      onUpdate((previous) => ({
        ...previous,
        soundFiles: { ...previous.soundFiles, [type]: null },
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not remove the custom sound."));
    }
  }

  async function clearPieceAtlas() {
    setAssetError(null);
    try {
      await deleteUserMedia("piece-atlas");
      onUpdate((previous) => ({
        ...previous,
        pieceSet: "cburnett",
        customPieceAtlas: null,
      }));
      setPieceUploads({});
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not remove the custom piece atlas."));
    }
  }

  async function clearBoardTexture(color: "light" | "dark") {
    setAssetError(null);
    try {
      await deleteUserMedia(`board-${color}`);
      onUpdate((previous) => ({
        ...previous,
        boardTextures: { ...previous.boardTextures, [color]: null },
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not remove the square texture."));
    }
  }

  async function clearBoardMosaic(color: "light" | "dark") {
    setAssetError(null);
    try {
      await deleteUserMedia(`board-mosaic-${color}`);
      onUpdate((previous) => ({
        ...previous,
        boardMosaics: { ...previous.boardMosaics, [color]: null },
      }));
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not remove the board mosaic."));
    }
  }

  function applyPieceUploads() {
    const files: File[] = [];
    for (const { id } of CUSTOM_PIECE_SLOTS) {
      const file = pieceUploads[id];
      if (!file) return;
      files.push(file);
    }
    void importPieceFiles(files);
  }

  async function resetAllSettings() {
    setAssetError(null);
    try {
      await clearUserMedia();
      onUpdate(() => DEFAULT_SETTINGS);
      setPieceUploads({});
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not remove custom media files."));
    }
  }

  async function importBundle(file: File | undefined) {
    if (!file) return;
    setAssetError(null);
    if (file.size > 5_000_000) {
      setAssetError("Settings file is larger than 5 MB.");
      setImportInputKey((key) => key + 1);
      return;
    }
    try {
      const source = await file.text();
      const imported = parseSettingsBundle(source);
      const restored = await importSettingsMedia(imported);
      onUpdate(() => restored);
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not import this settings file."));
    } finally {
      setImportInputKey((key) => key + 1);
    }
  }

  async function downloadSettings() {
    try {
      const portableSettings = await inlineUserMedia(settings);
      const blob = new Blob([exportSettingsBundle(portableSettings)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "cheslyze-settings.json";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setAssetError(errorMessage(reason, "Could not export settings."));
    }
  }

  return {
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
  };
}
