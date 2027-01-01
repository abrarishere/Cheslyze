use super::*;

impl DatabaseManager {
    pub(super) fn update_collection_game(
        &self,
        collection_id: i64,
        game_id: i64,
        pgn: &str,
        headers: &HashMap<String, String>,
    ) -> Result<(), String> {
        let result = header(headers, "Result").unwrap_or_else(|| "*".to_owned());
        if !matches!(result.as_str(), "1-0" | "0-1" | "1/2-1/2" | "*") {
            return Err("Choose a valid PGN result.".to_owned());
        }

        let white_elo = header(headers, "WhiteElo").and_then(|value| value.parse::<i64>().ok());
        let black_elo = header(headers, "BlackElo").and_then(|value| value.parse::<i64>().ok());
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let updated = connection
            .execute(
                "UPDATE games SET white = ?1, black = ?2, event = ?3, site = ?4,
                    game_date = ?5, round = ?6, result = ?7, time_control = ?8,
                    white_elo = ?9, black_elo = ?10, eco = ?11, opening = ?12,
                    pgn = ?13, updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?14 AND EXISTS (
                    SELECT 1 FROM collection_games
                    WHERE collection_games.collection_id = ?15
                        AND collection_games.game_id = games.id
                 )",
                rusqlite::params![
                    header(headers, "White").unwrap_or_default(),
                    header(headers, "Black").unwrap_or_default(),
                    header(headers, "Event").unwrap_or_default(),
                    header(headers, "Site").unwrap_or_default(),
                    header(headers, "Date").unwrap_or_default(),
                    header(headers, "Round").unwrap_or_default(),
                    result,
                    header(headers, "TimeControl").unwrap_or_default(),
                    white_elo,
                    black_elo,
                    header(headers, "ECO").unwrap_or_default(),
                    header(headers, "Opening").unwrap_or_default(),
                    pgn,
                    game_id,
                    collection_id,
                ],
            )
            .map_err(|error| format!("Could not update game {game_id}: {error}"))?;
        if updated == 0 {
            return Err(format!(
                "Game {game_id} is no longer in collection {collection_id}."
            ));
        }
        connection
            .execute(
                "UPDATE collections SET updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
                [collection_id],
            )
            .map_err(|error| format!("Could not update collection {collection_id}: {error}"))?;
        Ok(())
    }

    pub(super) fn save_pgn_game(
        &self,
        collection_id: Option<i64>,
        game_id: Option<i64>,
        pgn: &str,
        headers: &HashMap<String, String>,
    ) -> Result<PgnGameLocation, String> {
        match (collection_id, game_id) {
            (Some(collection_id), Some(game_id)) => {
                self.update_collection_game(collection_id, game_id, pgn, headers)?;
                let connection = self
                    .connection
                    .lock()
                    .map_err(|_| "The application database lock was poisoned.".to_owned())?;
                let location = connection
                    .query_row(
                        "SELECT collections.name, collection_games.position
                         FROM collection_games
                         JOIN collections ON collections.id = collection_games.collection_id
                         WHERE collection_games.collection_id = ?1
                           AND collection_games.game_id = ?2",
                        rusqlite::params![collection_id, game_id],
                        |row| {
                            Ok(PgnGameLocation {
                                game_id,
                                collection_id,
                                collection_name: row.get(0)?,
                                position: row.get(1)?,
                                index_warning: None,
                            })
                        },
                    )
                    .map_err(|error| {
                        format!("Could not find the saved game after updating it: {error}")
                    })?;
                drop(connection);
                Ok(self.index_saved_pgn_game(location, pgn))
            }
            (None, Some(_)) => Err("A saved game must belong to a PGN collection.".to_owned()),
            (collection_id, None) => {
                let mut connection = self
                    .connection
                    .lock()
                    .map_err(|_| "The application database lock was poisoned.".to_owned())?;
                let transaction = connection
                    .transaction()
                    .map_err(|error| format!("Could not start saving the PGN game: {error}"))?;
                let collection_id = match collection_id {
                    Some(id) => {
                        let name = transaction
                            .query_row("SELECT name FROM collections WHERE id = ?1", [id], |row| {
                                row.get::<_, String>(0)
                            })
                            .optional()
                            .map_err(|error| {
                                format!("Could not verify the selected PGN collection: {error}")
                            })?
                            .ok_or_else(|| format!("PGN collection {id} no longer exists."))?;
                        (id, name)
                    }
                    None => {
                        transaction
                            .execute(
                                "INSERT INTO collections (name) VALUES ('My PGNs')
                                 ON CONFLICT(name) DO NOTHING",
                                [],
                            )
                            .map_err(|error| {
                                format!("Could not create the My PGNs collection: {error}")
                            })?;
                        let id = transaction
                            .query_row(
                                "SELECT id FROM collections WHERE name = 'My PGNs'",
                                [],
                                |row| row.get::<_, i64>(0),
                            )
                            .map_err(|error| {
                                format!("Could not find the My PGNs collection: {error}")
                            })?;
                        (id, "My PGNs".to_owned())
                    }
                };
                let position = transaction
                    .query_row(
                        "SELECT COALESCE(MAX(position) + 1, 0)
                         FROM collection_games WHERE collection_id = ?1",
                        [collection_id.0],
                        |row| row.get::<_, i64>(0),
                    )
                    .map_err(|error| {
                        format!("Could not determine the next PGN position: {error}")
                    })?;
                let result = header(headers, "Result").unwrap_or_else(|| "*".to_owned());
                if !matches!(result.as_str(), "1-0" | "0-1" | "1/2-1/2" | "*") {
                    return Err("Choose a valid PGN result.".to_owned());
                }
                let game_date = header(headers, "Date");
                let round = header(headers, "Round");
                let time_control = header(headers, "TimeControl");
                let white_elo =
                    header(headers, "WhiteElo").and_then(|value| value.parse::<i64>().ok());
                let black_elo =
                    header(headers, "BlackElo").and_then(|value| value.parse::<i64>().ok());
                let eco = header(headers, "ECO");
                let opening = header(headers, "Opening");
                transaction
                    .execute(
                        "INSERT INTO games (
                            white, black, event, site, game_date, round, result,
                            time_control, white_elo, black_elo, eco, opening, pgn
                         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                        rusqlite::params![
                            header(headers, "White").unwrap_or_default(),
                            header(headers, "Black").unwrap_or_default(),
                            header(headers, "Event").unwrap_or_default(),
                            header(headers, "Site").unwrap_or_default(),
                            game_date,
                            round,
                            result,
                            time_control,
                            white_elo,
                            black_elo,
                            eco,
                            opening,
                            pgn,
                        ],
                    )
                    .map_err(|error| format!("Could not save the PGN game: {error}"))?;
                let game_id = transaction.last_insert_rowid();
                transaction
                    .execute(
                        "INSERT INTO collection_games (collection_id, game_id, position)
                         VALUES (?1, ?2, ?3)",
                        rusqlite::params![collection_id.0, game_id, position],
                    )
                    .map_err(|error| format!("Could not add the game to its PGN file: {error}"))?;
                transaction
                    .execute(
                        "UPDATE collections SET updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
                        [collection_id.0],
                    )
                    .map_err(|error| format!("Could not update the PGN file timestamp: {error}"))?;
                transaction
                    .commit()
                    .map_err(|error| format!("Could not finish saving the PGN game: {error}"))?;
                drop(connection);
                let location = PgnGameLocation {
                    game_id,
                    collection_id: collection_id.0,
                    collection_name: collection_id.1,
                    position,
                    index_warning: None,
                };
                Ok(self.index_saved_pgn_game(location, pgn))
            }
        }
    }

    pub(super) fn index_saved_pgn_game(
        &self,
        mut location: PgnGameLocation,
        pgn: &str,
    ) -> PgnGameLocation {
        let positions = match crate::position_index::index_pgn(pgn) {
            Ok(positions) => positions,
            Err(error) => {
                location.index_warning = Some(error);
                return location;
            }
        };
        if let Err(error) = self.save_position_indexes(&[GamePositionIndex {
            game_id: location.game_id,
            positions,
            error: None,
        }]) {
            location.index_warning = Some(format!(
                "The game saved, but its position search index could not update: {error}"
            ));
        }
        location
    }
}
