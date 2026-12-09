use std::{
    fs,
    path::{Path, PathBuf},
};

use tauri::{AppHandle, Manager};

const MAX_SOUND_BYTES: usize = 250_000;
const MAX_ATLAS_BYTES: usize = 1_000_000;
const MAX_FONT_BYTES: usize = 2_000_000;
const AUDIO_EXTENSIONS: [&str; 3] = ["mp3", "ogg", "wav"];
const FONT_EXTENSIONS: [&str; 4] = ["ttf", "otf", "woff", "woff2"];

#[derive(Clone, Copy)]
enum MediaAsset {
    MoveSound,
    CaptureSound,
    CheckSound,
    BrilliantSound,
    PieceAtlas,
    LightSquareTexture,
    DarkSquareTexture,
    LightBoardMosaic,
    DarkBoardMosaic,
    UiFont,
}

impl MediaAsset {
    fn parse(key: &str) -> Result<Self, String> {
        match key {
            "sound-move" => Ok(Self::MoveSound),
            "sound-capture" => Ok(Self::CaptureSound),
            "sound-check" => Ok(Self::CheckSound),
            "sound-brilliant" => Ok(Self::BrilliantSound),
            "piece-atlas" => Ok(Self::PieceAtlas),
            "board-light" => Ok(Self::LightSquareTexture),
            "board-dark" => Ok(Self::DarkSquareTexture),
            "board-mosaic-light" => Ok(Self::LightBoardMosaic),
            "board-mosaic-dark" => Ok(Self::DarkBoardMosaic),
            "ui-font" => Ok(Self::UiFont),
            _ => Err("The requested media asset is not supported.".to_owned()),
        }
    }

    fn stem(self) -> &'static str {
        match self {
            Self::MoveSound => "move",
            Self::CaptureSound => "capture",
            Self::CheckSound => "check",
            Self::BrilliantSound => "brilliant",
            Self::PieceAtlas => "piece-atlas",
            Self::LightSquareTexture => "board-light",
            Self::DarkSquareTexture => "board-dark",
            Self::LightBoardMosaic => "board-mosaic-light",
            Self::DarkBoardMosaic => "board-mosaic-dark",
            Self::UiFont => "ui-font",
        }
    }

    fn extensions(self) -> &'static [&'static str] {
        match self {
            Self::MoveSound | Self::CaptureSound | Self::CheckSound | Self::BrilliantSound => {
                &AUDIO_EXTENSIONS
            }
            Self::PieceAtlas
            | Self::LightSquareTexture
            | Self::DarkSquareTexture
            | Self::LightBoardMosaic
            | Self::DarkBoardMosaic => &["png"],
            Self::UiFont => &FONT_EXTENSIONS,
        }
    }

    fn extension_for_mime(self, mime_type: &str) -> Result<&'static str, String> {
        match (self, mime_type) {
            (
                Self::MoveSound | Self::CaptureSound | Self::CheckSound | Self::BrilliantSound,
                "audio/mpeg",
            ) => Ok("mp3"),
            (
                Self::MoveSound | Self::CaptureSound | Self::CheckSound | Self::BrilliantSound,
                "audio/ogg",
            ) => Ok("ogg"),
            (
                Self::MoveSound | Self::CaptureSound | Self::CheckSound | Self::BrilliantSound,
                "audio/wav",
            ) => Ok("wav"),
            (
                Self::PieceAtlas
                | Self::LightSquareTexture
                | Self::DarkSquareTexture
                | Self::LightBoardMosaic
                | Self::DarkBoardMosaic,
                "image/png",
            ) => Ok("png"),
            (Self::UiFont, "font/ttf") => Ok("ttf"),
            (Self::UiFont, "font/otf") => Ok("otf"),
            (Self::UiFont, "font/woff") => Ok("woff"),
            (Self::UiFont, "font/woff2") => Ok("woff2"),
            _ => Err("The media type does not match the selected asset.".to_owned()),
        }
    }

    fn maximum_size(self) -> usize {
        match self {
            Self::MoveSound | Self::CaptureSound | Self::CheckSound | Self::BrilliantSound => {
                MAX_SOUND_BYTES
            }
            Self::PieceAtlas
            | Self::LightSquareTexture
            | Self::DarkSquareTexture
            | Self::LightBoardMosaic
            | Self::DarkBoardMosaic => MAX_ATLAS_BYTES,
            Self::UiFont => MAX_FONT_BYTES,
        }
    }
}

#[tauri::command]
pub async fn save_user_media(
    app: AppHandle,
    key: String,
    mime_type: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let asset = MediaAsset::parse(&key)?;
        let extension = asset.extension_for_mime(&mime_type)?;
        save_user_media_sync(&media_directory(&app)?, asset, extension, &bytes)
    })
    .await
    .map_err(|error| format!("The media save worker failed: {error}"))?
}

#[tauri::command]
pub async fn get_user_media(app: AppHandle, key: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let asset = MediaAsset::parse(&key)?;
        let directory = media_directory(&app)?;
        for extension in asset.extensions() {
            let path = directory.join(format!("{}.{}", asset.stem(), extension));
            if path.is_file() {
                return Ok(Some(path.to_string_lossy().into_owned()));
            }
        }
        Ok(None)
    })
    .await
    .map_err(|error| format!("The media lookup worker failed: {error}"))?
}

#[tauri::command]
pub async fn delete_user_media(app: AppHandle, key: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let asset = MediaAsset::parse(&key)?;
        let directory = media_directory(&app)?;
        delete_user_media_sync(&directory, asset)
    })
    .await
    .map_err(|error| format!("The media removal worker failed: {error}"))?
}

fn media_directory(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("media"))
        .map_err(|error| format!("Could not locate the application data directory: {error}"))
}

fn save_user_media_sync(
    directory: &Path,
    asset: MediaAsset,
    extension: &str,
    bytes: &[u8],
) -> Result<String, String> {
    if bytes.is_empty() || bytes.len() > asset.maximum_size() {
        return Err(format!(
            "The media file must be between 1 byte and {} bytes.",
            asset.maximum_size()
        ));
    }

    fs::create_dir_all(directory)
        .map_err(|error| format!("Could not create the media directory: {error}"))?;
    let destination = directory.join(format!("{}.{}", asset.stem(), extension));
    fs::write(&destination, bytes)
        .map_err(|error| format!("Could not save the media file: {error}"))?;

    for previous_extension in asset.extensions() {
        if *previous_extension == extension {
            continue;
        }
        let previous_path = directory.join(format!("{}.{}", asset.stem(), previous_extension));
        remove_if_present(&previous_path)?;
    }

    Ok(destination.to_string_lossy().into_owned())
}

fn delete_user_media_sync(directory: &Path, asset: MediaAsset) -> Result<(), String> {
    for extension in asset.extensions() {
        let path = directory.join(format!("{}.{}", asset.stem(), extension));
        remove_if_present(&path)?;
    }
    Ok(())
}

fn remove_if_present(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not remove an old media file: {error}")),
    }
}
