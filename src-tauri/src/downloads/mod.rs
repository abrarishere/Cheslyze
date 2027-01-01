use std::{
    fs::{self, File},
    io::{BufWriter, Read, Write},
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use reqwest::{blocking::Client, header::ACCEPT, Url};
use serde::{Deserialize, Serialize};
use tauri::{ipc::Channel, AppHandle, Manager};

const MAX_PGN_DOWNLOAD_BYTES: u64 = 20 * 1024 * 1024 * 1024;

pub(crate) mod online_stats;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
}

#[derive(Clone, Copy)]
enum GamePlatform {
    ChessCom,
    Lichess,
}

impl GamePlatform {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "chesscom" => Ok(Self::ChessCom),
            "lichess" => Ok(Self::Lichess),
            _ => Err("Choose Chess.com or Lichess.".to_owned()),
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::ChessCom => "chesscom",
            Self::Lichess => "lichess",
        }
    }
}

#[derive(Deserialize)]
struct ChessComArchives {
    archives: Vec<String>,
}

#[derive(Deserialize)]
struct ChessComArchive {
    games: Vec<ChessComGame>,
}

#[derive(Deserialize)]
struct ChessComGame {
    pgn: String,
    accuracies: Option<ChessComAccuracies>,
}

#[derive(Deserialize)]
struct ChessComAccuracies {
    white: Option<f64>,
    black: Option<f64>,
}

const MAX_CHESSCOM_ARCHIVE_JSON_BYTES: u64 = 100 * 1024 * 1024;

#[tauri::command]
pub async fn download_player_games(
    app: AppHandle,
    provider: String,
    username: String,
    since: Option<u64>,
    progress: Channel<DownloadProgress>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        download_player_games_sync(&app, &provider, &username, since, progress)
    })
    .await
    .map_err(|error| format!("The player games download worker failed: {error}"))?
}

#[tauri::command]
pub async fn download_pgn_file(
    app: AppHandle,
    url: String,
    progress: Channel<DownloadProgress>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || download_pgn_file_sync(&app, &url, progress))
        .await
        .map_err(|error| format!("The PGN download worker failed: {error}"))?
}

fn download_player_games_sync(
    app: &AppHandle,
    provider: &str,
    username: &str,
    since: Option<u64>,
    progress: Channel<DownloadProgress>,
) -> Result<Option<String>, String> {
    let platform = GamePlatform::parse(provider)?;
    let username = username.trim();
    validate_player_name(username)?;
    let since = validate_sync_timestamp(since)?;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate the application data directory: {error}"))?;
    let directory = app_data_dir.join("downloads").join("pgn");
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create the PGN download directory: {error}"))?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not read the system clock: {error}"))?
        .as_millis();
    let stem = sanitize_file_stem(&format!("{}-{username}", platform.name()));
    let destination = directory.join(format!("{stem}-{timestamp}.pgn"));
    let temporary_path = destination.with_extension("pgn.partial");
    let result = match platform {
        GamePlatform::ChessCom => {
            download_chesscom_games(username, &temporary_path, since, progress)
        }
        GamePlatform::Lichess => download_lichess_games(username, &temporary_path, since, progress),
    };

    match result {
        Ok(false) => {
            if temporary_path.exists() {
                fs::remove_file(&temporary_path).map_err(|error| {
                    format!("Could not remove the empty incremental PGN: {error}")
                })?;
            }
            Ok(None)
        }
        Ok(true) => {
            if let Err(error) = fs::rename(&temporary_path, &destination) {
                let message = format!("Could not finalize the downloaded PGN: {error}");
                if temporary_path.exists() {
                    fs::remove_file(&temporary_path).map_err(|cleanup_error| {
                        format!("{message}; could not remove the incomplete PGN: {cleanup_error}")
                    })?;
                }
                return Err(message);
            }
            Ok(Some(destination.to_string_lossy().into_owned()))
        }
        Err(error) => {
            if temporary_path.exists() {
                fs::remove_file(&temporary_path).map_err(|cleanup_error| {
                    format!("{error}; could not remove the incomplete PGN: {cleanup_error}")
                })?;
            }
            Err(error)
        }
    }
}

fn download_chesscom_games(
    username: &str,
    destination: &Path,
    since: Option<u64>,
    progress: Channel<DownloadProgress>,
) -> Result<bool, String> {
    let client = game_http_client(Duration::from_secs(60 * 30))?;
    let archives_url = Url::parse(&format!(
        "https://api.chess.com/pub/player/{username}/games/archives"
    ))
    .map_err(|error| format!("Could not create the Chess.com archive URL: {error}"))?;
    let response = client
        .get(archives_url)
        .send()
        .map_err(|error| format!("Could not load Chess.com game archives: {error}"))?;
    let response = successful_response(response, "Chess.com")?;
    let archive_bytes = response
        .bytes()
        .map_err(|error| format!("Could not read the Chess.com archive list: {error}"))?;
    if archive_bytes.len() > 5_000_000 {
        return Err("The Chess.com archive list exceeds the supported size limit.".to_owned());
    }
    let archives: ChessComArchives = serde_json::from_slice(&archive_bytes)
        .map_err(|error| format!("Chess.com returned an invalid archive list: {error}"))?;
    let archives = if let Some(since) = since {
        let cutoff = utc_year_month(since / 1000)?;
        archives
            .archives
            .into_iter()
            .filter_map(|archive| match chesscom_archive_month(&archive) {
                Ok(month) if month >= cutoff => Some(Ok(archive)),
                Ok(_) => None,
                Err(error) => Some(Err(error)),
            })
            .collect::<Result<Vec<_>, _>>()?
    } else {
        archives.archives
    };
    if archives.is_empty() {
        return Ok(false);
    }

    let mut output = BufWriter::new(
        File::create(destination)
            .map_err(|error| format!("Could not create the downloaded PGN: {error}"))?,
    );
    let mut downloaded_bytes = 0_u64;
    let mut output_bytes = 0_u64;
    for archive in &archives {
        let archive = Url::parse(archive)
            .map_err(|error| format!("Chess.com returned an invalid archive URL: {error}"))?;
        if archive.scheme() != "https" || archive.host_str() != Some("api.chess.com") {
            return Err("Chess.com returned an unsupported archive URL.".to_owned());
        }

        let response = client
            .get(archive)
            .header(ACCEPT, "application/json")
            .send()
            .map_err(|error| format!("Could not download a Chess.com game archive: {error}"))?;
        let response = successful_response(response, "Chess.com")?;
        let archive_bytes = read_limited_response(
            response,
            MAX_CHESSCOM_ARCHIVE_JSON_BYTES,
            "Chess.com game archive",
            &mut downloaded_bytes,
            &progress,
        )?;
        let archive: ChessComArchive = serde_json::from_slice(&archive_bytes)
            .map_err(|error| format!("Chess.com returned an invalid game archive: {error}"))?;
        for game in archive.games {
            if game.pgn.trim().is_empty() {
                continue;
            }
            let pgn = add_chesscom_accuracy_headers(&game.pgn, game.accuracies.as_ref());
            if output_bytes > 0 {
                output.write_all(b"\n\n").map_err(|error| {
                    format!("Could not combine Chess.com game archives: {error}")
                })?;
                output_bytes = output_bytes.saturating_add(2);
            }
            let bytes = pgn.as_bytes();
            output_bytes = output_bytes.saturating_add(bytes.len() as u64);
            if output_bytes > MAX_PGN_DOWNLOAD_BYTES {
                return Err("The player’s PGN archive exceeds the 20 GB size limit.".to_owned());
            }
            output
                .write_all(bytes)
                .map_err(|error| format!("Could not save the downloaded PGN: {error}"))?;
        }
    }

    finish_download(output, output_bytes)?;
    Ok(true)
}

fn read_limited_response(
    mut response: reqwest::blocking::Response,
    max_bytes: u64,
    description: &str,
    downloaded_bytes: &mut u64,
    progress: &Channel<DownloadProgress>,
) -> Result<Vec<u8>, String> {
    if response
        .content_length()
        .is_some_and(|length| length > max_bytes)
    {
        return Err(format!(
            "{description} exceeds the supported size limit of {} MB.",
            max_bytes / (1024 * 1024)
        ));
    }
    let mut bytes = Vec::new();
    let mut buffer = vec![0_u8; 64 * 1024];
    let mut last_reported_bytes = *downloaded_bytes;
    let mut last_reported_at = std::time::Instant::now();
    loop {
        let count = response
            .read(&mut buffer)
            .map_err(|error| format!("Could not read {description}: {error}"))?;
        if count == 0 {
            break;
        }
        if bytes.len() as u64 + count as u64 > max_bytes {
            return Err(format!(
                "{description} exceeds the supported size limit of {} MB.",
                max_bytes / (1024 * 1024)
            ));
        }
        bytes.extend_from_slice(&buffer[..count]);
        *downloaded_bytes = downloaded_bytes.saturating_add(count as u64);
        if *downloaded_bytes - last_reported_bytes >= 1024 * 1024
            || last_reported_at.elapsed() >= Duration::from_millis(500)
        {
            report_download_progress(progress, *downloaded_bytes, None)?;
            last_reported_bytes = *downloaded_bytes;
            last_reported_at = std::time::Instant::now();
        }
    }
    if *downloaded_bytes != last_reported_bytes {
        report_download_progress(progress, *downloaded_bytes, None)?;
    }
    Ok(bytes)
}

fn add_chesscom_accuracy_headers(pgn: &str, accuracies: Option<&ChessComAccuracies>) -> String {
    let Some(accuracies) = accuracies else {
        return pgn.to_owned();
    };
    let values = [
        ("WhiteAccuracy", accuracies.white),
        ("BlackAccuracy", accuracies.black),
    ]
    .into_iter()
    .filter_map(|(tag, value)| {
        value
            .filter(|value| value.is_finite() && (0.0..=100.0).contains(value))
            .map(|value| format!("[{tag} \"{value}\"]"))
    })
    .collect::<Vec<_>>();
    if values.is_empty() {
        return pgn.to_owned();
    }

    let (separator, line_ending) = if let Some(index) = pgn.find("\r\n\r\n") {
        (index, "\r\n")
    } else if let Some(index) = pgn.find("\n\n") {
        (index, "\n")
    } else {
        return pgn.to_owned();
    };
    format!(
        "{}{}{}{}",
        &pgn[..separator],
        line_ending,
        values.join(line_ending),
        &pgn[separator..]
    )
}

fn download_lichess_games(
    username: &str,
    destination: &Path,
    since: Option<u64>,
    progress: Channel<DownloadProgress>,
) -> Result<bool, String> {
    let client = game_http_client(Duration::from_secs(60 * 30))?;
    let mut url = Url::parse(&format!("https://lichess.org/api/games/user/{username}"))
        .map_err(|error| format!("Could not create the Lichess games URL: {error}"))?;
    if let Some(since) = since {
        url.query_pairs_mut()
            .append_pair("since", &since.to_string());
    }
    let response = client
        .get(url)
        .header(ACCEPT, "application/x-chess-pgn")
        .send()
        .map_err(|error| format!("Could not download Lichess games: {error}"))?;
    let mut response = successful_response(response, "Lichess")?;
    let total_bytes = response.content_length();
    let mut output = BufWriter::new(
        File::create(destination)
            .map_err(|error| format!("Could not create the downloaded PGN: {error}"))?,
    );
    let downloaded_bytes =
        stream_pgn_response(&mut response, &mut output, 0, total_bytes, &progress)?;
    if downloaded_bytes == 0 {
        return Ok(false);
    }
    finish_download(output, downloaded_bytes)?;
    Ok(true)
}

pub(super) fn game_http_client(timeout: Duration) -> Result<Client, String> {
    Client::builder()
        .timeout(timeout)
        .user_agent(concat!("Cheslyze/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|error| format!("Could not configure the game download client: {error}"))
}

fn successful_response(
    response: reqwest::blocking::Response,
    provider: &str,
) -> Result<reqwest::blocking::Response, String> {
    if !response.status().is_success() {
        return Err(format!(
            "{provider} returned HTTP {}. Check the username and try again.",
            response.status()
        ));
    }
    if response.url().scheme() != "https" {
        return Err(format!("{provider} redirected to an insecure URL."));
    }
    Ok(response)
}

fn stream_pgn_response(
    response: &mut reqwest::blocking::Response,
    output: &mut BufWriter<File>,
    mut downloaded_bytes: u64,
    total_bytes: Option<u64>,
    progress: &Channel<DownloadProgress>,
) -> Result<u64, String> {
    let mut buffer = vec![0_u8; 64 * 1024];
    let mut last_reported_bytes = downloaded_bytes;
    let mut last_reported_at = std::time::Instant::now();
    loop {
        let count = response
            .read(&mut buffer)
            .map_err(|error| format!("The PGN download was interrupted: {error}"))?;
        if count == 0 {
            break;
        }
        downloaded_bytes = downloaded_bytes.saturating_add(count as u64);
        if downloaded_bytes > MAX_PGN_DOWNLOAD_BYTES {
            return Err("The player’s PGN archive exceeds the 20 GB size limit.".to_owned());
        }
        output
            .write_all(&buffer[..count])
            .map_err(|error| format!("Could not save the downloaded PGN: {error}"))?;
        if downloaded_bytes - last_reported_bytes >= 1024 * 1024
            || last_reported_at.elapsed() >= std::time::Duration::from_millis(500)
        {
            report_download_progress(progress, downloaded_bytes, total_bytes)?;
            last_reported_bytes = downloaded_bytes;
            last_reported_at = std::time::Instant::now();
        }
    }
    if downloaded_bytes != last_reported_bytes {
        report_download_progress(progress, downloaded_bytes, total_bytes)?;
    }
    Ok(downloaded_bytes)
}

fn report_download_progress(
    progress: &Channel<DownloadProgress>,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
) -> Result<(), String> {
    progress
        .send(DownloadProgress {
            downloaded_bytes,
            total_bytes,
        })
        .map_err(|_| "Could not report PGN download progress.".to_owned())
}

fn finish_download(mut output: BufWriter<File>, downloaded_bytes: u64) -> Result<(), String> {
    if downloaded_bytes == 0 {
        return Err("No games were found in this player’s public archive.".to_owned());
    }
    output
        .flush()
        .map_err(|error| format!("Could not finish saving the PGN: {error}"))?;
    output
        .get_ref()
        .sync_all()
        .map_err(|error| format!("Could not finish saving the PGN: {error}"))
}

fn validate_sync_timestamp(since: Option<u64>) -> Result<Option<u64>, String> {
    let Some(since) = since else {
        return Ok(None);
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not read the system clock: {error}"))?
        .as_millis();
    if u128::from(since) > now {
        return Err("The previous game-sync timestamp is in the future.".to_owned());
    }
    Ok(Some(since))
}

fn chesscom_archive_month(value: &str) -> Result<(i64, u32), String> {
    let url = Url::parse(value)
        .map_err(|error| format!("Chess.com returned an invalid archive URL: {error}"))?;
    if url.scheme() != "https" || url.host_str() != Some("api.chess.com") {
        return Err("Chess.com returned an unsupported archive URL.".to_owned());
    }
    let segments = url
        .path_segments()
        .ok_or_else(|| "Chess.com returned an invalid archive path.".to_owned())?
        .filter(|segment| !segment.is_empty())
        .collect::<Vec<_>>();
    let year = segments
        .get(segments.len().saturating_sub(2))
        .and_then(|value| value.parse::<i64>().ok());
    let month = segments.last().and_then(|value| value.parse::<u32>().ok());
    match (year, month) {
        (Some(year), Some(month)) if (1..=12).contains(&month) => Ok((year, month)),
        _ => Err("Chess.com returned an invalid archive month.".to_owned()),
    }
}

fn utc_year_month(timestamp_seconds: u64) -> Result<(i64, u32), String> {
    let days = i64::try_from(timestamp_seconds / 86_400)
        .map_err(|_| "The previous game-sync timestamp is out of range.".to_owned())?;
    let shifted_days = days
        .checked_add(719_468)
        .ok_or_else(|| "The previous game-sync timestamp is out of range.".to_owned())?;
    let era = shifted_days / 146_097;
    let day_of_era = shifted_days - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let mut year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let month = month_prime + if month_prime < 10 { 3 } else { -9 };
    if month <= 2 {
        year += 1;
    }
    Ok((year, u32::try_from(month).unwrap_or_default()))
}

fn validate_player_name(username: &str) -> Result<(), String> {
    if !(2..=30).contains(&username.len())
        || !username
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
    {
        return Err("Enter a 2–30 character username using letters, numbers, _ or -.".to_owned());
    }
    Ok(())
}

fn download_pgn_file_sync(
    app: &AppHandle,
    url: &str,
    progress: Channel<DownloadProgress>,
) -> Result<String, String> {
    let url = parse_https_url(url)?;
    let remote_name = url
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .filter(|name| !name.is_empty())
        .ok_or_else(|| "The download URL must end in a PGN filename.".to_owned())?;
    let remote_name_lower = remote_name.to_ascii_lowercase();
    let extension = if remote_name_lower.ends_with(".pgn.zst") {
        "pgn.zst"
    } else if remote_name_lower.ends_with(".pgn") {
        "pgn"
    } else {
        return Err("Choose a direct .pgn or .pgn.zst download URL.".to_owned());
    };

    let stem = remote_name
        .get(..remote_name.len() - extension.len() - 1)
        .unwrap_or("lichess-games");
    let safe_stem = sanitize_file_stem(stem);
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not read the system clock: {error}"))?
        .as_millis();
    let file_name = format!("{safe_stem}-{timestamp}.{extension}");
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate the application data directory: {error}"))?
        .join("downloads")
        .join("pgn");
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create the PGN download directory: {error}"))?;

    let destination = directory.join(file_name);
    download_to_path(&url, &destination, MAX_PGN_DOWNLOAD_BYTES, progress)?;
    Ok(destination.to_string_lossy().into_owned())
}

fn parse_https_url(value: &str) -> Result<Url, String> {
    let url = Url::parse(value.trim())
        .map_err(|error| format!("The download URL is invalid: {error}"))?;
    if url.scheme() != "https" || url.host_str().is_none() {
        return Err("Downloads must use a complete HTTPS URL.".to_owned());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Download URLs cannot contain embedded credentials.".to_owned());
    }
    Ok(url)
}

fn download_to_path(
    url: &Url,
    destination: &Path,
    max_bytes: u64,
    progress: Channel<DownloadProgress>,
) -> Result<(), String> {
    let client = game_http_client(Duration::from_secs(60 * 30))?;
    let mut response = client
        .get(url.clone())
        .send()
        .map_err(|error| format!("Could not download the file: {error}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "The download server returned HTTP {}.",
            response.status()
        ));
    }
    if response.url().scheme() != "https" {
        return Err("The download redirected to a non-HTTPS URL.".to_owned());
    }

    let total_bytes = response.content_length();
    if total_bytes.is_some_and(|size| size > max_bytes) {
        return Err("The download exceeds the supported file size limit.".to_owned());
    }
    let temporary_path = destination.with_file_name(format!(
        "{}.partial",
        destination
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("download")
    ));
    if temporary_path.exists() {
        fs::remove_file(&temporary_path)
            .map_err(|error| format!("Could not clear the incomplete download: {error}"))?;
    }

    let result = (|| {
        let mut file = File::create(&temporary_path)
            .map_err(|error| format!("Could not create the download file: {error}"))?;
        let mut buffer = vec![0_u8; 1024 * 1024];
        let mut downloaded_bytes = 0_u64;
        loop {
            let count = response
                .read(&mut buffer)
                .map_err(|error| format!("The download was interrupted: {error}"))?;
            if count == 0 {
                break;
            }
            downloaded_bytes = downloaded_bytes.saturating_add(count as u64);
            if downloaded_bytes > max_bytes {
                return Err("The download exceeds the supported file size limit.".to_owned());
            }
            file.write_all(&buffer[..count])
                .map_err(|error| format!("Could not save the downloaded file: {error}"))?;
            progress
                .send(DownloadProgress {
                    downloaded_bytes,
                    total_bytes,
                })
                .map_err(|_| "Could not report download progress.".to_owned())?;
        }
        file.sync_all()
            .map_err(|error| format!("Could not finish saving the download: {error}"))?;

        fs::rename(&temporary_path, destination)
            .map_err(|error| format!("Could not finalize the downloaded file: {error}"))?;
        Ok(())
    })();

    if result.is_err() && temporary_path.exists() {
        fs::remove_file(&temporary_path)
            .map_err(|error| format!("Could not remove the incomplete download: {error}"))?;
    }
    result
}

fn sanitize_file_stem(stem: &str) -> String {
    let sanitized = stem
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.') {
                character
            } else {
                '_'
            }
        })
        .collect::<String>();
    let sanitized = sanitized.trim_matches(['.', '_', '-']);
    if sanitized.is_empty() {
        "lichess-games".to_owned()
    } else {
        sanitized.chars().take(80).collect()
    }
}
