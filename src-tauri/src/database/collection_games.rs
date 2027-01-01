use super::collections::{
    collection_games_page, compact_collection_positions, ensure_collection_exists,
};
use super::*;

impl DatabaseManager {
    pub(super) fn list_collection_games(
        &self,
        collection_id: i64,
        after_position: Option<i64>,
        limit: Option<u32>,
    ) -> Result<CollectionGamesPage, String> {
        if after_position.is_some_and(|position| position < 0) {
            return Err("The collection page cursor cannot be negative.".to_owned());
        }
        let limit = limit.unwrap_or(20);
        if limit == 0 || limit > 100 {
            return Err("Collection page size must be between 1 and 100.".to_owned());
        }

        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        ensure_collection_exists(&connection, collection_id)?;

        let mut statement = connection
            .prepare(
                "SELECT games.id, collection_games.position, games.white, games.black,
                        games.event, games.game_date, games.result, games.opening, games.eco,
                        games.time_control, games.white_elo, games.black_elo
                 FROM collection_games
                 JOIN games ON games.id = collection_games.game_id
                 WHERE collection_games.collection_id = ?1
                    AND (?2 IS NULL OR collection_games.position > ?2)
                 ORDER BY collection_games.position
                 LIMIT ?3",
            )
            .map_err(|error| format!("Could not prepare the collection game page: {error}"))?;
        let rows = statement
            .query_map(
                rusqlite::params![collection_id, after_position, i64::from(limit) + 1],
                |row| {
                    Ok(CollectionGame {
                        id: row.get(0)?,
                        position: row.get(1)?,
                        white: row.get(2)?,
                        black: row.get(3)?,
                        event: row.get(4)?,
                        game_date: row.get(5)?,
                        result: row.get(6)?,
                        opening: row.get(7)?,
                        eco: row.get(8)?,
                        time_control: row.get(9)?,
                        white_elo: row.get(10)?,
                        black_elo: row.get(11)?,
                    })
                },
            )
            .map_err(|error| format!("Could not list games in the collection: {error}"))?;
        let games = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Could not read games in the collection: {error}"))?;
        Ok(collection_games_page(games, limit))
    }

    pub(super) fn load_collection_game(
        &self,
        collection_id: i64,
        game_id: i64,
    ) -> Result<String, String> {
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        connection
            .query_row(
                "SELECT games.pgn
                 FROM games
                 JOIN collection_games
                    ON collection_games.game_id = games.id
                 WHERE collection_games.collection_id = ?1 AND games.id = ?2",
                rusqlite::params![collection_id, game_id],
                |row| row.get(0),
            )
            .map_err(|error| match error {
                rusqlite::Error::QueryReturnedNoRows => {
                    format!("Game {game_id} is no longer in collection {collection_id}.")
                }
                error => format!("Could not load game {game_id}: {error}"),
            })
    }

    pub(super) fn delete_collection_game(
        &self,
        collection_id: i64,
        game_id: i64,
    ) -> Result<(), String> {
        let mut connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start deleting the game: {error}"))?;
        let position = transaction
            .query_row(
                "SELECT position FROM collection_games
                 WHERE collection_id = ?1 AND game_id = ?2",
                rusqlite::params![collection_id, game_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()
            .map_err(|error| format!("Could not find the game in its PGN file: {error}"))?
            .ok_or_else(|| format!("Game {game_id} is no longer in PGN file {collection_id}."))?;
        let maximum = transaction
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM collection_games
                 WHERE collection_id = ?1",
                [collection_id],
                |row| row.get::<_, i64>(0),
            )
            .map_err(|error| format!("Could not read the PGN file order: {error}"))?;
        transaction
            .execute(
                "DELETE FROM collection_games WHERE collection_id = ?1 AND game_id = ?2",
                rusqlite::params![collection_id, game_id],
            )
            .map_err(|error| format!("Could not remove the game from its PGN file: {error}"))?;
        compact_collection_positions(
            &transaction,
            collection_id,
            position,
            maximum,
            "The PGN file has too many games to reorder.",
            "Could not reorder games in the PGN file",
            "Could not finish reordering PGN games",
        )?;
        transaction
            .execute(
                "DELETE FROM games
                 WHERE id = ?1 AND NOT EXISTS (
                    SELECT 1 FROM collection_games WHERE game_id = ?1
                 )",
                [game_id],
            )
            .map_err(|error| format!("Could not delete the removed game record: {error}"))?;
        transaction
            .execute(
                "UPDATE collections SET updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
                [collection_id],
            )
            .map_err(|error| format!("Could not update the PGN file timestamp: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not finish deleting the game: {error}"))
    }

    pub(super) fn move_collection_game(
        &self,
        source_collection_id: i64,
        target_collection_id: i64,
        game_id: i64,
    ) -> Result<PgnGameLocation, String> {
        let mut connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start moving the game: {error}"))?;
        ensure_collection_exists(&transaction, source_collection_id)?;
        ensure_collection_exists(&transaction, target_collection_id)?;

        let source_position = transaction
            .query_row(
                "SELECT position FROM collection_games
                 WHERE collection_id = ?1 AND game_id = ?2",
                rusqlite::params![source_collection_id, game_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()
            .map_err(|error| format!("Could not find the game to move: {error}"))?
            .ok_or_else(|| {
                format!("Game {game_id} is no longer in collection {source_collection_id}.")
            })?;
        let target_name = transaction
            .query_row(
                "SELECT name FROM collections WHERE id = ?1",
                [target_collection_id],
                |row| row.get::<_, String>(0),
            )
            .map_err(|error| format!("Could not read the target collection: {error}"))?;
        let existing_target_position = transaction
            .query_row(
                "SELECT position FROM collection_games
                 WHERE collection_id = ?1 AND game_id = ?2",
                rusqlite::params![target_collection_id, game_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()
            .map_err(|error| format!("Could not check the target collection: {error}"))?;

        if source_collection_id == target_collection_id {
            transaction
                .commit()
                .map_err(|error| format!("Could not finish moving the game: {error}"))?;
            return Ok(PgnGameLocation {
                game_id,
                collection_id: target_collection_id,
                collection_name: target_name,
                position: source_position,
                index_warning: None,
            });
        }

        let source_maximum = transaction
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM collection_games
                 WHERE collection_id = ?1",
                [source_collection_id],
                |row| row.get::<_, i64>(0),
            )
            .map_err(|error| format!("Could not read the source collection order: {error}"))?;
        let target_position = match existing_target_position {
            Some(position) => position,
            None => transaction
                .query_row(
                    "SELECT COALESCE(MAX(position) + 1, 0) FROM collection_games
                     WHERE collection_id = ?1",
                    [target_collection_id],
                    |row| row.get::<_, i64>(0),
                )
                .map_err(|error| {
                    format!("Could not determine the target collection order: {error}")
                })?,
        };

        transaction
            .execute(
                "DELETE FROM collection_games WHERE collection_id = ?1 AND game_id = ?2",
                rusqlite::params![source_collection_id, game_id],
            )
            .map_err(|error| {
                format!("Could not remove the game from its source collection: {error}")
            })?;
        if existing_target_position.is_none() {
            transaction
                .execute(
                    "INSERT INTO collection_games (collection_id, game_id, position)
                     VALUES (?1, ?2, ?3)",
                    rusqlite::params![target_collection_id, game_id, target_position],
                )
                .map_err(|error| {
                    format!("Could not add the game to its target collection: {error}")
                })?;
        }

        compact_collection_positions(
            &transaction,
            source_collection_id,
            source_position,
            source_maximum,
            "The source collection has too many games to reorder.",
            "Could not reorder the source collection",
            "Could not finish reordering the source collection",
        )?;

        for collection_id in [source_collection_id, target_collection_id] {
            transaction
                .execute(
                    "UPDATE collections SET updated_at = CURRENT_TIMESTAMP WHERE id = ?1",
                    [collection_id],
                )
                .map_err(|error| format!("Could not update collection {collection_id}: {error}"))?;
        }
        transaction
            .commit()
            .map_err(|error| format!("Could not finish moving the game: {error}"))?;

        Ok(PgnGameLocation {
            game_id,
            collection_id: target_collection_id,
            collection_name: target_name,
            position: target_position,
            index_warning: None,
        })
    }

    pub(super) fn export_collection_game_pgn(
        &self,
        collection_id: i64,
        game_id: i64,
        destination_path: &Path,
    ) -> Result<(), String> {
        ensure_export_destination(&self.database_path, destination_path)?;
        let pgn = self.load_collection_game(collection_id, game_id)?;
        fs::write(destination_path, pgn).map_err(|error| {
            format!(
                "Could not write the exported PGN to \"{}\": {error}",
                destination_path.display()
            )
        })
    }
}
