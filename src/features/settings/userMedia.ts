import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import type {
  AppSettings,
  BoardSquareColor,
  SoundType,
} from "./settingsModel";

export type UserMediaKey =
  | `sound-${SoundType}`
  | `board-${BoardSquareColor}`
  | `board-mosaic-${BoardSquareColor}`
  | "piece-atlas"
  | "ui-font";

const SOUND_TYPES: SoundType[] = ["move", "capture", "check", "brilliant"];
const BOARD_SQUARE_COLORS: BoardSquareColor[] = ["light", "dark"];

export async function saveUserMedia(
  key: UserMediaKey,
  mimeType: string,
  bytes: Uint8Array,
): Promise<string> {
  if (!isTauri()) return dataUrl(mimeType, bytes);

  const path = await invoke<string>("save_user_media", {
    key,
    mimeType,
    bytes: Array.from(bytes),
  });
  return assetUrl(path);
}

export async function loadUserMedia(key: UserMediaKey): Promise<string | null> {
  if (!isTauri()) return null;
  const path = await invoke<string | null>("get_user_media", { key });
  return path ? assetUrl(path) : null;
}

export async function deleteUserMedia(key: UserMediaKey): Promise<void> {
  if (isTauri()) await invoke("delete_user_media", { key });
}

export async function clearUserMedia(): Promise<void> {
  await Promise.all([
    ...SOUND_TYPES.map((type) => deleteUserMedia(`sound-${type}`)),
    deleteUserMedia("piece-atlas"),
    deleteUserMedia("ui-font"),
    ...BOARD_SQUARE_COLORS.map((color) => deleteUserMedia(`board-${color}`)),
    ...BOARD_SQUARE_COLORS.map((color) =>
      deleteUserMedia(`board-mosaic-${color}`),
    ),
  ]);
}

export async function restoreUserMedia(
  settings: AppSettings,
): Promise<AppSettings> {
  if (!isTauri()) return settings;

  const soundFiles = { ...settings.soundFiles };
  await Promise.all(
    SOUND_TYPES.map(async (type) => {
      soundFiles[type] = await restoreAsset(
        `sound-${type}`,
        settings.soundFiles[type],
      );
    }),
  );
  const customPieceAtlas = await restoreAsset(
    "piece-atlas",
    settings.customPieceAtlas,
  );
  const uiCustomFontFile = await restoreAsset(
    "ui-font",
    settings.uiCustomFontFile,
  );
  const boardTextures = { ...settings.boardTextures };
  const boardMosaics = { ...settings.boardMosaics };
  await Promise.all(
    BOARD_SQUARE_COLORS.map(async (color) => {
      boardTextures[color] = await restoreAsset(
        `board-${color}`,
        settings.boardTextures[color],
      );
      boardMosaics[color] = await restoreAsset(
        `board-mosaic-${color}`,
        settings.boardMosaics[color],
      );
    }),
  );

  return {
    ...settings,
    soundFiles,
    customPieceAtlas,
    uiCustomFontFile,
    boardTextures,
    boardMosaics,
  };
}

export async function importSettingsMedia(
  settings: AppSettings,
): Promise<AppSettings> {
  if (!isTauri()) return settings;

  const soundFiles = { ...settings.soundFiles };
  for (const type of SOUND_TYPES) {
    const sound = soundFiles[type];
    if (sound?.startsWith("data:")) {
      soundFiles[type] = await saveUserMedia(
        `sound-${type}`,
        mimeTypeFromDataUrl(sound),
        bytesFromDataUrl(sound),
      );
    } else {
      await deleteUserMedia(`sound-${type}`);
      soundFiles[type] = null;
    }
  }

  const customPieceAtlas = settings.customPieceAtlas?.startsWith("data:")
    ? await saveUserMedia(
        "piece-atlas",
        "image/png",
        bytesFromDataUrl(settings.customPieceAtlas),
      )
    : null;
  if (!customPieceAtlas) await deleteUserMedia("piece-atlas");
  const uiCustomFontFile = settings.uiCustomFontFile?.startsWith("data:")
    ? await saveUserMedia(
        "ui-font",
        mimeTypeFromDataUrl(settings.uiCustomFontFile),
        bytesFromDataUrl(settings.uiCustomFontFile),
      )
    : null;
  if (!uiCustomFontFile) await deleteUserMedia("ui-font");

  const boardTextures = { ...settings.boardTextures };
  const boardMosaics = { ...settings.boardMosaics };
  for (const color of BOARD_SQUARE_COLORS) {
    const texture = boardTextures[color];
    if (texture?.startsWith("data:")) {
      boardTextures[color] = await saveUserMedia(
        `board-${color}`,
        "image/png",
        bytesFromDataUrl(texture),
      );
    } else {
      await deleteUserMedia(`board-${color}`);
      boardTextures[color] = null;
    }

    const mosaic = boardMosaics[color];
    if (mosaic?.startsWith("data:")) {
      boardMosaics[color] = await saveUserMedia(
        `board-mosaic-${color}`,
        "image/png",
        bytesFromDataUrl(mosaic),
      );
    } else {
      await deleteUserMedia(`board-mosaic-${color}`);
      boardMosaics[color] = null;
    }
  }

  return {
    ...settings,
    soundFiles,
    customPieceAtlas,
    uiCustomFontFile,
    boardTextures,
    boardMosaics,
  };
}

export async function inlineUserMedia(
  settings: AppSettings,
): Promise<AppSettings> {
  if (!isTauri()) return settings;

  const soundFiles = { ...settings.soundFiles };
  await Promise.all(
    SOUND_TYPES.map(async (type) => {
      soundFiles[type] = await inlineAsset(
        settings.soundFiles[type],
        "audio/mpeg",
      );
    }),
  );
  const customPieceAtlas = await inlineAsset(
    settings.customPieceAtlas,
    "image/png",
  );
  const uiCustomFontFile = await inlineAsset(
    settings.uiCustomFontFile,
    "font/woff2",
    fontMimeTypeFromUrl(settings.uiCustomFontFile) ?? undefined,
  );
  const boardTextures = { ...settings.boardTextures };
  const boardMosaics = { ...settings.boardMosaics };
  await Promise.all(
    BOARD_SQUARE_COLORS.map(async (color) => {
      boardTextures[color] = await inlineAsset(
        settings.boardTextures[color],
        "image/png",
      );
      boardMosaics[color] = await inlineAsset(
        settings.boardMosaics[color],
        "image/png",
      );
    }),
  );

  return {
    ...settings,
    soundFiles,
    customPieceAtlas,
    uiCustomFontFile,
    boardTextures,
    boardMosaics,
  };
}

async function restoreAsset(
  key: UserMediaKey,
  savedUrl: string | null,
): Promise<string | null> {
  if (savedUrl?.startsWith("data:")) {
    return saveUserMedia(key, mimeTypeFromDataUrl(savedUrl), bytesFromDataUrl(savedUrl));
  }
  return loadUserMedia(key);
}

async function inlineAsset(
  savedUrl: string | null,
  fallbackMimeType: string,
  preferredMimeType?: string,
): Promise<string | null> {
  if (!savedUrl || savedUrl.startsWith("data:")) return savedUrl;

  const response = await fetch(savedUrl);
  if (!response.ok) {
    throw new Error(`Could not read the saved media file (HTTP ${response.status}).`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const contentType = response.headers.get("content-type")?.split(";")[0];
  return dataUrl(preferredMimeType || contentType || fallbackMimeType, bytes);
}

function assetUrl(path: string) {
  return `${convertFileSrc(path)}?v=${Date.now()}`;
}

function fontMimeTypeFromUrl(source: string | null) {
  const extension = source?.match(/\.(ttf|otf|woff2?)(?:[?#]|$)/i)?.[1].toLowerCase();
  switch (extension) {
    case "ttf":
      return "font/ttf";
    case "otf":
      return "font/otf";
    case "woff":
      return "font/woff";
    case "woff2":
      return "font/woff2";
    default:
      return null;
  }
}

function bytesFromDataUrl(source: string): Uint8Array {
  const separator = source.indexOf(",");
  if (separator < 0) throw new Error("The media data URL is invalid.");
  const binary = atob(source.slice(separator + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function mimeTypeFromDataUrl(source: string) {
  const match = /^data:([^;,]+);base64,/i.exec(source);
  if (!match) throw new Error("The media data URL is invalid.");
  return match[1];
}

function dataUrl(mimeType: string, bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}
