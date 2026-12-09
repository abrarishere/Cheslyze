use super::*;

impl DatabaseManager {
    pub(super) fn position_index_status(&self) -> Result<PositionIndexStatus, String> {
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let (total_games, completed_games, failed_games) = connection
            .query_row(
                "SELECT
                    (SELECT COUNT(DISTINCT game_id) FROM collection_games),
                    (SELECT COUNT(DISTINCT cg.game_id)
                     FROM collection_games cg
                     JOIN game_position_index i ON i.game_id = cg.game_id
                     WHERE i.index_version >= ?1),
                    (SELECT COUNT(DISTINCT cg.game_id)
                     FROM collection_games cg
                     JOIN game_position_index i ON i.game_id = cg.game_id
                     WHERE i.index_version >= ?1 AND i.error IS NOT NULL)",
                [POSITION_INDEX_VERSION],
                |row| {
                    Ok((
                        row.get::<_, i64>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, i64>(2)?,
                    ))
                },
            )
            .map_err(|error| format!("Could not read position indexing progress: {error}"))?;
        let status = if completed_games < total_games {
            "indexing"
        } else {
            "complete"
        };
        let message = (failed_games > 0)
            .then(|| format!("{failed_games} games could not be indexed for position search. It could be just different format like atomic or chess960, or a corrupted PGN."));
        Ok(PositionIndexStatus {
            total_games: total_games as u64,
            completed_games: completed_games as u64,
            failed_games: failed_games as u64,
            status: status.to_owned(),
            message,
        })
    }

    pub(crate) fn unindexed_games(
        &self,
        limit: usize,
        byte_limit: usize,
    ) -> Result<Vec<UnindexedGame>, String> {
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let mut statement = connection
            .prepare(
                "SELECT g.id, g.pgn
                 FROM games g
                 WHERE EXISTS (
                    SELECT 1 FROM collection_games cg WHERE cg.game_id = g.id
                 )
                 AND NOT EXISTS (
                   SELECT 1 FROM game_position_index i
                   WHERE i.game_id = g.id AND i.index_version >= ?2
                 )
                 ORDER BY g.id
                 LIMIT ?1",
            )
            .map_err(|error| format!("Could not prepare pending PGN position indexing: {error}"))?;
        let rows = statement
            .query_map(
                rusqlite::params![limit as i64, POSITION_INDEX_VERSION],
                |row| {
                    Ok(UnindexedGame {
                        game_id: row.get(0)?,
                        pgn: row.get(1)?,
                    })
                },
            )
            .map_err(|error| format!("Could not load PGNs for position indexing: {error}"))?;
        let mut games = Vec::new();
        let mut total_bytes = 0usize;
        for game in rows {
            let game = game
                .map_err(|error| format!("Could not read a PGN for position indexing: {error}"))?;
            if !games.is_empty() && total_bytes.saturating_add(game.pgn.len()) > byte_limit {
                break;
            }
            total_bytes = total_bytes.saturating_add(game.pgn.len());
            games.push(game);
        }
        Ok(games)
    }

    pub(crate) fn save_position_indexes(
        &self,
        indexes: &[GamePositionIndex],
    ) -> Result<(), String> {
        if indexes.is_empty() {
            return Ok(());
        }
        let mut connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start saving PGN position indexes: {error}"))?;
        let mut insert_status = transaction
            .prepare_cached(
                "INSERT INTO game_position_index (game_id, error, index_version)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(game_id) DO UPDATE SET
                    error = excluded.error,
                    index_version = excluded.index_version",
            )
            .map_err(|error| {
                format!("Could not prepare the position index status insert: {error}")
            })?;
        let mut insert_position = transaction
            .prepare_cached(
                "INSERT INTO game_positions (game_id, ply, position_key, next_move)
                 VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|error| format!("Could not prepare a position index insert: {error}"))?;
        for index in indexes {
            let inserted = insert_status
                .execute(rusqlite::params![
                    index.game_id,
                    index.error,
                    POSITION_INDEX_VERSION
                ])
                .map_err(|error| format!("Could not save position index status: {error}"))?;
            if inserted == 0 {
                continue;
            }
            transaction
                .execute(
                    "DELETE FROM game_positions WHERE game_id = ?1",
                    [index.game_id],
                )
                .map_err(|error| format!("Could not replace the game position index: {error}"))?;
            if index.error.is_some() {
                continue;
            }
            for (ply, position) in index.positions.iter().enumerate() {
                insert_position
                    .execute(rusqlite::params![
                        index.game_id,
                        ply as i64,
                        position.position_key.as_slice(),
                        position.next_move.as_deref()
                    ])
                    .map_err(|error| format!("Could not save a game position: {error}"))?;
            }
        }
        drop(insert_status);
        drop(insert_position);
        transaction
            .commit()
            .map_err(|error| format!("Could not finish saving PGN position indexes: {error}"))
    }
}
