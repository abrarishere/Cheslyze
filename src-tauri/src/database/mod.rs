use std::{
    collections::HashMap,
    fs::{self, File},
    io::{BufWriter, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

const DATABASE_FILE: &str = "chess-desktop.sqlite3";
const POSITION_INDEX_VERSION: i64 = 2;
const SEARCH_INDEX_DRIVER_THRESHOLD: i64 = 1_000;

pub struct DatabaseManager {
    connection: Mutex<Connection>,
    database_path: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameCollection {
    id: i64,
    name: String,
    game_count: i64,
    updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PgnGameLocation {
    game_id: i64,
    collection_id: i64,
    collection_name: String,
    position: i64,
    index_warning: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionGame {
    pub(crate) id: i64,
    pub(crate) position: i64,
    pub(crate) white: String,
    pub(crate) black: String,
    pub(crate) event: String,
    pub(crate) game_date: Option<String>,
    pub(crate) result: String,
    pub(crate) opening: Option<String>,
    pub(crate) eco: Option<String>,
    pub(crate) time_control: Option<String>,
    pub(crate) white_elo: Option<i64>,
    pub(crate) black_elo: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionGamesPage {
    pub(crate) games: Vec<CollectionGame>,
    pub(crate) first_position: Option<i64>,
    pub(crate) next_after_position: Option<i64>,
    pub(crate) has_more: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GameSearchFilters {
    pub(crate) player: Option<String>,
    pub(crate) event: Option<String>,
    pub(crate) date: Option<String>,
    pub(crate) result: Option<String>,
    pub(crate) opening: Option<String>,
    pub(crate) opening_ecos: Option<Vec<String>>,
    pub(crate) position_fen: Option<String>,
    pub(crate) sort_by: Option<String>,
    pub(crate) sort_order: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionIndexStatus {
    total_games: u64,
    completed_games: u64,
    failed_games: u64,
    status: String,
    message: Option<String>,
}

pub(crate) struct UnindexedGame {
    pub game_id: i64,
    pub pgn: String,
}

pub(crate) struct GamePositionIndex {
    pub game_id: i64,
    pub positions: Vec<IndexedPosition>,
    pub error: Option<String>,
}

#[derive(Debug)]
pub(crate) struct IndexedPosition {
    pub position_key: [u8; 16],
    pub next_move: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionExplorerStats {
    pub opening_name: Option<String>,
    pub eco: Option<String>,
    pub game_count: u64,
    pub white_wins: u64,
    pub draws: u64,
    pub black_wins: u64,
    pub book_moves: Vec<ExplorerMove>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExplorerMove {
    pub san: String,
    pub game_count: u64,
    pub white_wins: u64,
    pub draws: u64,
    pub black_wins: u64,
}

#[derive(Debug)]
pub(crate) struct ImportedGame {
    pub white: String,
    pub black: String,
    pub event: String,
    pub site: String,
    pub game_date: Option<String>,
    pub round: Option<String>,
    pub result: String,
    pub time_control: Option<String>,
    pub white_elo: Option<i64>,
    pub black_elo: Option<i64>,
    pub eco: Option<String>,
    pub opening: Option<String>,
    pub pgn: String,
    pub positions: Vec<IndexedPosition>,
    pub position_index_error: Option<String>,
}

#[path = "account_insights.rs"]
mod account_insights;
#[path = "collection_explorer.rs"]
mod collection_explorer;
#[path = "collection_game_persistence.rs"]
mod collection_game_persistence;
#[path = "collection_games.rs"]
mod collection_games;
#[path = "collection_search.rs"]
mod collection_search;
#[path = "collections.rs"]
mod collections;
#[path = "index.rs"]
mod index;
#[path = "storage.rs"]
mod storage;

fn export_collection_pgn_from_database(
    database_path: &Path,
    collection_id: i64,
    destination_path: &Path,
) -> Result<(), String> {
    ensure_export_destination(database_path, destination_path)?;
    let connection =
        Connection::open_with_flags(database_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|error| format!("Could not open the database for PGN export: {error}"))?;
    connection
        .busy_timeout(Duration::from_secs(30))
        .map_err(|error| format!("Could not configure PGN export timeout: {error}"))?;
    let collection_exists = connection
        .query_row(
            "SELECT 1 FROM collections WHERE id = ?1",
            [collection_id],
            |row| row.get::<_, i64>(0),
        )
        .optional()
        .map_err(|error| format!("Could not verify collection {collection_id}: {error}"))?;
    if collection_exists.is_none() {
        return Err(format!("Game collection {collection_id} no longer exists."));
    }

    let mut statement = connection
        .prepare(
            "SELECT games.pgn
             FROM collection_games
             JOIN games ON games.id = collection_games.game_id
             WHERE collection_games.collection_id = ?1
             ORDER BY collection_games.position",
        )
        .map_err(|error| format!("Could not prepare collection PGN export: {error}"))?;
    let mut rows = statement
        .query([collection_id])
        .map_err(|error| format!("Could not read the collection for PGN export: {error}"))?;
    let file = File::create(destination_path).map_err(|error| {
        format!(
            "Could not create the PGN export file \"{}\": {error}",
            destination_path.display()
        )
    })?;
    let mut output = BufWriter::new(file);
    let mut first_game = true;
    while let Some(row) = rows
        .next()
        .map_err(|error| format!("Could not read a game during PGN export: {error}"))?
    {
        let pgn = row
            .get::<_, String>(0)
            .map_err(|error| format!("Could not read a game's PGN for export: {error}"))?;
        if !first_game {
            output.write_all(b"\n\n").map_err(|error| {
                format!("Could not write a separator in the PGN export: {error}")
            })?;
        }
        output
            .write_all(pgn.trim_end_matches(['\r', '\n']).as_bytes())
            .map_err(|error| format!("Could not write a game to the PGN export: {error}"))?;
        first_game = false;
    }
    if !first_game {
        output
            .write_all(b"\n")
            .map_err(|error| format!("Could not finish the PGN export: {error}"))?;
    }
    output
        .flush()
        .map_err(|error| format!("Could not finish the PGN export: {error}"))
}

fn ensure_export_destination(database_path: &Path, destination_path: &Path) -> Result<(), String> {
    if destination_path == database_path {
        return Err("The PGN export path cannot be the application database.".to_owned());
    }
    if destination_path.exists() {
        let destination = fs::canonicalize(destination_path).map_err(|error| {
            format!(
                "Could not verify the PGN export path \"{}\": {error}",
                destination_path.display()
            )
        })?;
        let database = fs::canonicalize(database_path)
            .map_err(|error| format!("Could not verify the application database path: {error}"))?;
        if destination == database {
            return Err("The PGN export path cannot be the application database.".to_owned());
        }
    }
    Ok(())
}

fn header(headers: &HashMap<String, String>, key: &str) -> Option<String> {
    headers.get(key).cloned().filter(|value| !value.is_empty())
}

#[tauri::command]
pub fn list_collections(
    database: State<'_, DatabaseManager>,
) -> Result<Vec<GameCollection>, String> {
    database.list_collections()
}

#[tauri::command]
pub fn get_account_game_insights(
    database: State<'_, DatabaseManager>,
    provider: String,
    username: String,
    utc_offset_minutes: i16,
) -> Result<account_insights::AccountGameInsights, String> {
    account_insights::get_account_game_insights(database, provider, username, utc_offset_minutes)
}

#[tauri::command]
pub fn rename_collection(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    name: String,
) -> Result<(), String> {
    database.rename_collection(collection_id, &name)
}

#[tauri::command]
pub fn delete_collection(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
) -> Result<(), String> {
    database.delete_collection(collection_id)
}

#[tauri::command]
pub fn list_collection_games(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    after_position: Option<i64>,
    limit: Option<u32>,
) -> Result<CollectionGamesPage, String> {
    database.list_collection_games(collection_id, after_position, limit)
}

#[tauri::command]
pub fn search_collection_games(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    filters: GameSearchFilters,
    after_position: Option<i64>,
    limit: Option<u32>,
) -> Result<CollectionGamesPage, String> {
    database.search_collection_games(collection_id, filters, after_position, limit)
}

#[tauri::command]
pub fn get_position_explorer(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    position_fen: String,
) -> Result<PositionExplorerStats, String> {
    database.get_position_explorer(collection_id, &position_fen)
}

#[tauri::command]
pub fn get_position_index_status(
    database: State<'_, DatabaseManager>,
) -> Result<PositionIndexStatus, String> {
    database.position_index_status()
}

#[tauri::command]
pub fn load_collection_game(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    game_id: i64,
) -> Result<String, String> {
    database.load_collection_game(collection_id, game_id)
}

#[tauri::command]
pub fn delete_collection_game(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    game_id: i64,
) -> Result<(), String> {
    database.delete_collection_game(collection_id, game_id)
}

#[tauri::command]
pub fn move_collection_game(
    database: State<'_, DatabaseManager>,
    source_collection_id: i64,
    target_collection_id: i64,
    game_id: i64,
) -> Result<PgnGameLocation, String> {
    database.move_collection_game(source_collection_id, target_collection_id, game_id)
}

#[tauri::command]
pub fn update_collection_game(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    game_id: i64,
    pgn: String,
    headers: HashMap<String, String>,
) -> Result<(), String> {
    database.update_collection_game(collection_id, game_id, &pgn, &headers)
}

#[tauri::command]
pub fn save_pgn_game(
    database: State<'_, DatabaseManager>,
    collection_id: Option<i64>,
    game_id: Option<i64>,
    pgn: String,
    headers: HashMap<String, String>,
) -> Result<PgnGameLocation, String> {
    database.save_pgn_game(collection_id, game_id, &pgn, &headers)
}

#[tauri::command]
pub fn export_collection_game_pgn(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    game_id: i64,
    destination_path: String,
) -> Result<(), String> {
    database.export_collection_game_pgn(collection_id, game_id, Path::new(&destination_path))
}

#[tauri::command]
pub async fn export_collection_pgn(
    database: State<'_, DatabaseManager>,
    collection_id: i64,
    destination_path: String,
) -> Result<(), String> {
    let database_path = database.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        export_collection_pgn_from_database(
            &database_path,
            collection_id,
            Path::new(&destination_path),
        )
    })
    .await
    .map_err(|error| format!("The collection export task failed: {error}"))?
}

fn initialize_schema(connection: &mut Connection) -> Result<(), String> {
    let has_collections_table = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'collections')",
            [],
            |row| row.get::<_, bool>(0),
        )
        .map_err(|error| format!("Could not check whether the database is initialized: {error}"))?;
    if has_collections_table {
        return Ok(());
    }

    let transaction = connection
        .transaction()
        .map_err(|error| format!("Could not initialize the database: {error}"))?;
    transaction
        .execute_batch(include_str!("schema.sql"))
        .map_err(|error| format!("Could not create the fresh database schema: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Could not finish creating the database schema: {error}"))
}
