use super::*;
use rusqlite::OptionalExtension;
use sha2::{Digest, Sha256};

fn is_accuracy_header(line: &str) -> bool {
    ["[WhiteAccuracy ", "[BlackAccuracy "]
        .iter()
        .any(|prefix| line.trim_start().starts_with(prefix))
}

fn game_fingerprint(pgn: &str) -> String {
    let mut without_accuracy = String::with_capacity(pgn.len());
    let mut had_accuracy = false;
    for line in pgn.split_inclusive('\n') {
        if is_accuracy_header(line.trim_end_matches(['\r', '\n'])) {
            had_accuracy = true;
        } else {
            without_accuracy.push_str(line);
        }
    }
    let source = if had_accuracy {
        without_accuracy.as_bytes()
    } else {
        pgn.as_bytes()
    };
    format!("{:x}", Sha256::digest(source))
}

fn merge_accuracy_headers(existing: &str, incoming: &str) -> Option<String> {
    let incoming_headers = incoming
        .lines()
        .map(str::trim)
        .filter(|line| is_accuracy_header(line))
        .filter(|line| {
            line.split_once('"')
                .and_then(|(_, value)| value.split_once('"').map(|(value, _)| value))
                .and_then(|value| value.parse::<f64>().ok())
                .is_some_and(|value| value.is_finite() && (0.0..=100.0).contains(&value))
        })
        .collect::<Vec<_>>();
    if incoming_headers.is_empty() {
        return None;
    }

    let (separator, line_ending) = if let Some(index) = existing.find("\r\n\r\n") {
        (index, "\r\n")
    } else if let Some(index) = existing.find("\n\n") {
        (index, "\n")
    } else {
        return None;
    };
    let existing_header = &existing[..separator];
    let updated_tags = incoming_headers
        .iter()
        .map(|line| {
            line.split_whitespace()
                .next()
                .unwrap_or_default()
                .to_owned()
        })
        .collect::<std::collections::HashSet<_>>();
    let mut header_lines = existing_header
        .lines()
        .filter(|line| {
            !updated_tags.contains(
                line.trim_start()
                    .split_whitespace()
                    .next()
                    .unwrap_or_default(),
            )
        })
        .map(str::to_owned)
        .collect::<Vec<_>>();
    let mut changed = false;
    for incoming_header in &incoming_headers {
        let tag = incoming_header
            .split_whitespace()
            .next()
            .unwrap_or_default();
        if !existing_header
            .lines()
            .any(|line| line.trim_start().starts_with(tag) && line.trim() == *incoming_header)
        {
            changed = true;
        }
    }
    if !changed {
        return None;
    }
    header_lines.extend(incoming_headers.into_iter().map(str::to_owned));
    Some(format!(
        "{}{}",
        header_lines.join(line_ending),
        &existing[separator..]
    ))
}

impl DatabaseManager {
    pub fn open(app_data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir).map_err(|error| {
            format!(
                "Could not create the application data directory \"{}\": {error}",
                app_data_dir.display()
            )
        })?;

        let path = app_data_dir.join(DATABASE_FILE);
        let mut connection = Connection::open(&path).map_err(|error| {
            format!(
                "Could not open the application database \"{}\": {error}",
                path.display()
            )
        })?;
        connection
            .busy_timeout(Duration::from_secs(30))
            .map_err(|error| format!("Could not configure database wait timeout: {error}"))?;
        connection
            .execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
            .map_err(|error| format!("Could not configure database settings: {error}"))?;
        initialize_schema(&mut connection).map_err(|error| {
            format!(
                "Could not initialize the application database \"{}\": {error}",
                path.display()
            )
        })?;

        Ok(Self {
            connection: Mutex::new(connection),
            database_path: path,
        })
    }

    pub(crate) fn import_games(
        &self,
        collection_name: &str,
        games: &[ImportedGame],
    ) -> Result<(), String> {
        self.import_games_inner(collection_name, games, false)
            .map(|_| ())
    }

    pub(crate) fn import_games_deduplicated(
        &self,
        collection_name: &str,
        games: &[ImportedGame],
    ) -> Result<u64, String> {
        self.import_games_inner(collection_name, games, true)
    }

    fn import_games_inner(
        &self,
        collection_name: &str,
        games: &[ImportedGame],
        deduplicate: bool,
    ) -> Result<u64, String> {
        if games.is_empty() {
            return Ok(0);
        }

        let collection_name = collection_name.trim();
        if collection_name.is_empty() {
            return Err("The PGN collection name cannot be empty.".to_owned());
        }

        let mut connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start saving the PGN batch: {error}"))?;

        transaction
            .execute(
                "INSERT INTO collections (name) VALUES (?1)
                 ON CONFLICT(name) DO NOTHING",
                [collection_name],
            )
            .map_err(|error| format!("Could not create the PGN collection: {error}"))?;
        let collection_id = transaction
            .query_row(
                "SELECT id FROM collections WHERE name = ?1",
                [collection_name],
                |row| row.get::<_, i64>(0),
            )
            .map_err(|error| format!("Could not find the PGN collection: {error}"))?;
        let mut next_position = transaction
            .query_row(
                "SELECT COALESCE(MAX(position) + 1, 0) FROM collection_games
                 WHERE collection_id = ?1",
                [collection_id],
                |row| row.get::<_, i64>(0),
            )
            .map_err(|error| format!("Could not find the next collection position: {error}"))?;

        let mut insert_game = transaction
            .prepare_cached(
                "INSERT INTO games (
                    white, black, event, site, game_date, round, result, time_control,
                    white_elo, black_elo, eco, opening, pgn
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            )
            .map_err(|error| format!("Could not prepare the PGN game insert: {error}"))?;
        let mut link_game = transaction
            .prepare_cached(
                "INSERT INTO collection_games (collection_id, game_id, position, fingerprint)
                 VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|error| format!("Could not prepare the PGN collection link: {error}"))?;
        let mut fingerprint_exists = transaction
            .prepare_cached(
                "SELECT g.id, g.pgn
                 FROM collection_games cg
                 JOIN games g ON g.id = cg.game_id
                 WHERE cg.collection_id = ?1 AND cg.fingerprint = ?2",
            )
            .map_err(|error| format!("Could not prepare the game duplicate check: {error}"))?;
        let mut update_existing_pgn = transaction
            .prepare_cached(
                "UPDATE games SET pgn = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = ?2",
            )
            .map_err(|error| format!("Could not prepare the synced game update: {error}"))?;
        let mut mark_index = transaction
            .prepare_cached(
                "INSERT INTO game_position_index (game_id, error, index_version)
                 VALUES (?1, ?2, ?3)",
            )
            .map_err(|error| {
                format!("Could not prepare the position index status insert: {error}")
            })?;
        let mut insert_position = transaction
            .prepare_cached(
                "INSERT INTO game_positions (game_id, ply, position_key, next_move)
                 VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|error| format!("Could not prepare a game position insert: {error}"))?;

        let mut imported_count = 0;
        let mut refreshed_count = 0;
        for game in games {
            let fingerprint = deduplicate.then(|| game_fingerprint(&game.pgn));
            if let Some(fingerprint) = fingerprint.as_deref() {
                let existing = fingerprint_exists
                    .query_row(rusqlite::params![collection_id, fingerprint], |row| {
                        Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
                    })
                    .optional()
                    .map_err(|error| format!("Could not check for a duplicate game: {error}"))?;
                if let Some((game_id, existing_pgn)) = existing {
                    if let Some(updated_pgn) = merge_accuracy_headers(&existing_pgn, &game.pgn) {
                        update_existing_pgn
                            .execute(rusqlite::params![updated_pgn, game_id])
                            .map_err(|error| {
                                format!("Could not update accuracy for game {game_id}: {error}")
                            })?;
                        refreshed_count += 1;
                    }
                    continue;
                }
            }
            insert_game
                .execute(rusqlite::params![
                    game.white,
                    game.black,
                    game.event,
                    game.site,
                    game.game_date,
                    game.round,
                    game.result,
                    game.time_control,
                    game.white_elo,
                    game.black_elo,
                    game.eco,
                    game.opening,
                    game.pgn,
                ])
                .map_err(|error| format!("Could not save an imported PGN game: {error}"))?;
            let game_id = transaction.last_insert_rowid();
            link_game
                .execute(rusqlite::params![
                    collection_id,
                    game_id,
                    next_position,
                    fingerprint,
                ])
                .map_err(|error| format!("Could not add a game to its PGN collection: {error}"))?;
            next_position += 1;
            imported_count += 1;
            mark_index
                .execute(rusqlite::params![
                    game_id,
                    game.position_index_error,
                    POSITION_INDEX_VERSION
                ])
                .map_err(|error| format!("Could not mark the game position index: {error}"))?;
            if game.position_index_error.is_none() {
                for (ply, position) in game.positions.iter().enumerate() {
                    insert_position
                        .execute(rusqlite::params![
                            game_id,
                            ply as i64,
                            position.position_key.as_slice(),
                            position.next_move.as_deref(),
                        ])
                        .map_err(|error| format!("Could not index a game position: {error}"))?;
                }
            }
        }

        drop(insert_game);
        drop(link_game);
        drop(fingerprint_exists);
        drop(update_existing_pgn);
        drop(mark_index);
        drop(insert_position);
        if imported_count > 0 || refreshed_count > 0 {
            transaction
                .execute(
                    "UPDATE collections SET updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
                    [collection_id],
                )
                .map_err(|error| {
                    format!("Could not update the PGN collection timestamp: {error}")
                })?;
        }
        transaction
            .commit()
            .map_err(|error| format!("Could not finish saving the PGN batch: {error}"))?;
        Ok(imported_count)
    }
}
