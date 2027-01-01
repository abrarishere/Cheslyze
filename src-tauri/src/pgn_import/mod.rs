use std::{
    fs::File,
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle, Manager, State};

use crate::database::{DatabaseManager, ImportedGame};
mod parser;
use parser::{parse_pgn_game, scan_line_for_result, ScanState};

const IMPORT_PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
const IMPORT_BATCH_INTERVAL: Duration = Duration::from_millis(250);
const IMPORT_BATCH_GAME_LIMIT: usize = 500;
const IMPORT_BATCH_BYTE_LIMIT: usize = 4 * 1024 * 1024;
const MAX_GAME_BYTES: usize = 16 * 1024 * 1024;
const MAX_REPORTED_ISSUES: usize = 5;

#[derive(Default)]
pub struct ImportManager {
    next_job_id: AtomicU64,
    active: Mutex<Option<ActiveImport>>,
}

struct ActiveImport {
    job_id: u64,
    cancelled: Arc<AtomicBool>,
}

impl ImportManager {
    fn begin(&self) -> Result<(u64, Arc<AtomicBool>), String> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| "The PGN import manager lock was poisoned.".to_owned())?;
        if active.is_some() {
            return Err("A PGN file is already being imported.".to_owned());
        }

        let job_id = self.next_job_id.fetch_add(1, Ordering::Relaxed) + 1;
        let cancelled = Arc::new(AtomicBool::new(false));
        *active = Some(ActiveImport {
            job_id,
            cancelled: Arc::clone(&cancelled),
        });
        Ok((job_id, cancelled))
    }

    fn cancel(&self, job_id: u64) -> Result<(), String> {
        let active = self
            .active
            .lock()
            .map_err(|_| "The PGN import manager lock was poisoned.".to_owned())?;
        let current = active
            .as_ref()
            .filter(|import| import.job_id == job_id)
            .ok_or_else(|| format!("PGN import {job_id} is no longer running."))?;
        current.cancelled.store(true, Ordering::Relaxed);
        Ok(())
    }

    fn finish(&self, job_id: u64) -> Result<(), String> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| "The PGN import manager lock was poisoned.".to_owned())?;
        if active
            .as_ref()
            .map(|import| import.job_id == job_id)
            .unwrap_or(false)
        {
            *active = None;
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum ImportStatus {
    Running,
    Complete,
    Cancelled,
    Failed,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgnImportProgress {
    job_id: u64,
    file_name: String,
    collection_name: String,
    status: ImportStatus,
    bytes_read: u64,
    total_bytes: u64,
    games_imported: u64,
    games_already_present: u64,
    games_skipped: u64,
    issues: Vec<String>,
    message: Option<String>,
}

struct ImportRunRequest<'a> {
    database: &'a DatabaseManager,
    path: &'a Path,
    file_name: String,
    collection_name: String,
    deduplicate: bool,
    job_id: u64,
    cancelled: &'a AtomicBool,
    channel: Channel<PgnImportProgress>,
}

#[tauri::command]
pub fn start_pgn_import(
    path: String,
    collection_name: Option<String>,
    deduplicate: bool,
    progress: Channel<PgnImportProgress>,
    app: AppHandle,
    imports: State<'_, ImportManager>,
) -> Result<u64, String> {
    let path = PathBuf::from(path);
    if !is_supported_pgn_file(&path) {
        return Err("Choose a .pgn or .pgn.zst file.".to_owned());
    }
    if collection_name
        .as_deref()
        .is_some_and(|name| name.trim().is_empty())
    {
        return Err("The PGN collection name cannot be empty.".to_owned());
    }

    let (job_id, cancelled) = imports.begin()?;
    let thread_app = app.clone();
    let spawn_result = thread::Builder::new()
        .name("pgn-file-import".to_owned())
        .spawn(move || {
            let file_name = path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("PGN file")
                .to_owned();
            let collection_name = collection_name.unwrap_or_else(|| pgn_collection_name(&path));
            let database = thread_app.state::<DatabaseManager>();
            if let Err(error) = run_import(ImportRunRequest {
                database: &database,
                path: &path,
                file_name,
                collection_name,
                deduplicate,
                job_id,
                cancelled: &cancelled,
                channel: progress,
            }) {
                eprintln!("PGN import {job_id} stopped: {error}");
            }
            if let Err(error) = thread_app.state::<ImportManager>().finish(job_id) {
                eprintln!("Could not finish PGN import {job_id}: {error}");
            }
        });

    if let Err(error) = spawn_result {
        imports.finish(job_id)?;
        return Err(format!("Could not start the PGN import worker: {error}"));
    }

    Ok(job_id)
}

fn is_supported_pgn_file(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .map(|name| {
            let name = name.to_ascii_lowercase();
            name.ends_with(".pgn") || name.ends_with(".pgn.zst")
        })
        .unwrap_or(false)
}

fn pgn_collection_name(path: &Path) -> String {
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("Imported PGN");
    let name = if file_name.to_ascii_lowercase().ends_with(".pgn.zst") {
        &file_name[..file_name.len() - ".pgn.zst".len()]
    } else if file_name.to_ascii_lowercase().ends_with(".pgn") {
        &file_name[..file_name.len() - ".pgn".len()]
    } else {
        file_name
    };
    let name = name.trim();
    if name.is_empty() {
        "Imported PGN".to_owned()
    } else {
        name.to_owned()
    }
}

#[tauri::command]
pub fn cancel_pgn_import(job_id: u64, imports: State<'_, ImportManager>) -> Result<(), String> {
    imports.cancel(job_id)
}

#[derive(Clone)]
enum StreamEvent {
    BytesRead(u64),
    Game(String),
    Skipped(String),
}

struct ImportWorker<'a, F>
where
    F: FnMut(&PgnImportProgress) -> Result<(), String>,
{
    database: &'a DatabaseManager,
    collection_name: &'a str,
    deduplicate: bool,
    report_progress: &'a mut F,
    progress: &'a mut PgnImportProgress,
    pending: Vec<ImportedGame>,
    pending_bytes: usize,
    games_seen: u64,
    last_progress: Instant,
    last_batch: Instant,
}

impl<F> ImportWorker<'_, F>
where
    F: FnMut(&PgnImportProgress) -> Result<(), String>,
{
    fn handle_event(&mut self, event: StreamEvent) -> Result<(), String> {
        match event {
            StreamEvent::BytesRead(bytes_read) => {
                self.progress.bytes_read = bytes_read;
                if self.last_batch.elapsed() >= IMPORT_BATCH_INTERVAL {
                    self.flush_batch()?;
                }
                self.report_progress_if_due()
            }
            StreamEvent::Game(pgn) => {
                self.games_seen += 1;
                match parse_pgn_game(pgn) {
                    Ok(game) => {
                        let game_bytes = game.pgn.len();
                        if !self.pending.is_empty()
                            && (self.pending.len() >= IMPORT_BATCH_GAME_LIMIT
                                || self.pending_bytes + game_bytes > IMPORT_BATCH_BYTE_LIMIT)
                        {
                            self.flush_batch()?;
                        }
                        self.pending_bytes += game_bytes;
                        self.pending.push(game);
                        if self.pending.len() >= IMPORT_BATCH_GAME_LIMIT
                            || self.pending_bytes >= IMPORT_BATCH_BYTE_LIMIT
                        {
                            self.flush_batch()?;
                        }
                    }
                    Err(error) => {
                        self.record_issue(format!("Game {}: {error}", self.games_seen));
                        self.progress.games_skipped += 1;
                    }
                }
                self.report_progress_if_due()
            }
            StreamEvent::Skipped(reason) => {
                self.games_seen += 1;
                self.progress.games_skipped += 1;
                self.record_issue(format!("Game {}: {reason}", self.games_seen));
                self.report_progress_if_due()
            }
        }
    }

    fn flush_batch(&mut self) -> Result<(), String> {
        if self.pending.is_empty() {
            return Ok(());
        }

        let batch = std::mem::take(&mut self.pending);
        self.pending_bytes = 0;
        if self.deduplicate {
            let imported = self
                .database
                .import_games_deduplicated(self.collection_name, &batch)?;
            self.progress.games_imported += imported;
            self.progress.games_already_present += batch.len() as u64 - imported;
        } else {
            self.database.import_games(self.collection_name, &batch)?;
            self.progress.games_imported += batch.len() as u64;
        }
        self.last_batch = Instant::now();
        Ok(())
    }

    fn report_progress_if_due(&mut self) -> Result<(), String> {
        if self.last_progress.elapsed() < IMPORT_PROGRESS_INTERVAL {
            return Ok(());
        }
        (self.report_progress)(self.progress)?;
        self.last_progress = Instant::now();
        Ok(())
    }

    fn record_issue(&mut self, issue: String) {
        if self.progress.issues.len() < MAX_REPORTED_ISSUES {
            self.progress.issues.push(issue);
        }
    }
}

fn run_import(request: ImportRunRequest<'_>) -> Result<(), String> {
    let ImportRunRequest {
        database,
        path,
        file_name,
        collection_name,
        deduplicate,
        job_id,
        cancelled,
        channel,
    } = request;
    let mut progress = PgnImportProgress {
        job_id,
        file_name,
        collection_name: collection_name.clone(),
        status: ImportStatus::Running,
        bytes_read: 0,
        total_bytes: 0,
        games_imported: 0,
        games_already_present: 0,
        games_skipped: 0,
        issues: Vec::new(),
        message: None,
    };
    channel
        .send(progress.clone())
        .map_err(|error| format!("Could not start PGN import progress reporting: {error}"))?;

    let import_result = {
        let mut report_progress = |update: &PgnImportProgress| {
            channel
                .send(update.clone())
                .map_err(|error| format!("Could not send PGN import progress: {error}"))
        };
        import_file(
            database,
            path,
            &collection_name,
            deduplicate,
            cancelled,
            &mut report_progress,
            &mut progress,
        )
    };
    match import_result {
        Ok((true, _)) => {
            progress.status = ImportStatus::Cancelled;
            progress.message = Some(format!(
                "Import cancelled. {} games were saved to \"{}\".",
                progress.games_imported, collection_name
            ));
        }
        Ok((_, 0)) => {
            progress.status = ImportStatus::Failed;
            progress.message = Some("No PGN games were found in this file.".to_owned());
        }
        Ok((_, _)) => {
            progress.status = ImportStatus::Complete;
            progress.message = Some(format!(
                "Added {} games to \"{}\"; {} were already present and {} invalid games were skipped.",
                progress.games_imported,
                collection_name,
                progress.games_already_present,
                progress.games_skipped
            ));
        }
        Err(error) => {
            progress.status = ImportStatus::Failed;
            progress.message = Some(format!(
                "Import stopped after saving {} games: {error}",
                progress.games_imported
            ));
        }
    }

    channel
        .send(progress)
        .map_err(|error| format!("Could not report the PGN import result: {error}"))
}

fn import_file<F>(
    database: &DatabaseManager,
    path: &Path,
    collection_name: &str,
    deduplicate: bool,
    cancelled: &AtomicBool,
    report_progress: &mut F,
    progress: &mut PgnImportProgress,
) -> Result<(bool, u64), String>
where
    F: FnMut(&PgnImportProgress) -> Result<(), String>,
{
    let metadata = std::fs::metadata(path).map_err(|error| {
        format!(
            "Could not read the selected PGN file \"{}\": {error}",
            path.display()
        )
    })?;
    let compressed = path
        .file_name()
        .and_then(|name| name.to_str())
        .map(|name| name.to_ascii_lowercase().ends_with(".pgn.zst"))
        .unwrap_or(false);
    progress.total_bytes = if compressed { 0 } else { metadata.len() };

    let file = File::open(path).map_err(|error| {
        format!(
            "Could not open the selected PGN file \"{}\": {error}",
            path.display()
        )
    })?;
    let mut reader: BufReader<Box<dyn Read>> = if compressed {
        let decoder = zstd::stream::read::Decoder::new(file)
            .map_err(|error| format!("Could not decompress the selected PGN file: {error}"))?;
        BufReader::new(Box::new(decoder))
    } else {
        BufReader::new(Box::new(file))
    };
    let mut worker = ImportWorker {
        database,
        collection_name,
        deduplicate,
        report_progress,
        progress,
        pending: Vec::new(),
        pending_bytes: 0,
        games_seen: 0,
        last_progress: Instant::now(),
        last_batch: Instant::now(),
    };
    let was_cancelled = stream_pgn_games(&mut reader, cancelled, &mut |event| {
        worker.handle_event(event)
    })?;
    worker.flush_batch()?;
    Ok((was_cancelled, worker.games_seen))
}

fn stream_pgn_games<R, F>(
    reader: &mut R,
    cancelled: &AtomicBool,
    on_event: &mut F,
) -> Result<bool, String>
where
    R: BufRead,
    F: FnMut(StreamEvent) -> Result<(), String>,
{
    let mut current_game = String::new();
    let mut current_too_large = false;
    let mut has_headers = false;
    let mut header_block_ended = false;
    let mut has_movetext = false;
    let mut result_seen = false;
    let mut scan_state = ScanState::default();
    let mut line = String::new();
    let mut bytes_read = 0u64;

    loop {
        if cancelled.load(Ordering::Relaxed) {
            return Ok(true);
        }

        line.clear();
        let line_bytes = reader.read_line(&mut line).map_err(|error| {
            format!("Could not read the PGN file near byte {bytes_read}: {error}")
        })?;
        if line_bytes == 0 {
            break;
        }
        bytes_read += line_bytes as u64;

        let trimmed = line.trim().trim_start_matches('\u{feff}').trim_start();
        let is_header = trimmed.starts_with('[');
        let is_comment = trimmed.starts_with(';') || trimmed.starts_with('{');
        let is_next_body_after_result =
            result_seen && !trimmed.is_empty() && !is_header && !is_comment;
        let is_next_header = is_header && (has_movetext || header_block_ended);
        if is_next_header || is_next_body_after_result {
            flush_game(&mut current_game, &mut current_too_large, on_event)?;
            has_headers = false;
            header_block_ended = false;
            has_movetext = false;
            result_seen = false;
            scan_state = ScanState::default();
        }

        if !current_too_large {
            if current_game.len().saturating_add(line.len()) > MAX_GAME_BYTES {
                current_game.clear();
                current_too_large = true;
            } else {
                current_game.push_str(&line);
            }
        }

        if is_header {
            has_headers = true;
        } else if trimmed.is_empty() {
            if has_headers {
                header_block_ended = true;
            }
        } else {
            has_movetext = true;
            if !is_header && scan_line_for_result(&line, &mut scan_state) {
                result_seen = true;
            }
        }

        on_event(StreamEvent::BytesRead(bytes_read))?;
    }

    flush_game(&mut current_game, &mut current_too_large, on_event)?;
    on_event(StreamEvent::BytesRead(bytes_read))?;
    Ok(false)
}

fn flush_game<F>(
    current_game: &mut String,
    current_too_large: &mut bool,
    on_event: &mut F,
) -> Result<(), String>
where
    F: FnMut(StreamEvent) -> Result<(), String>,
{
    if *current_too_large {
        on_event(StreamEvent::Skipped(format!(
            "game exceeds the {} MiB size limit",
            MAX_GAME_BYTES / (1024 * 1024)
        )))?;
    } else if !current_game.trim().is_empty() {
        on_event(StreamEvent::Game(std::mem::take(current_game)))?;
    }
    current_game.clear();
    *current_too_large = false;
    Ok(())
}
