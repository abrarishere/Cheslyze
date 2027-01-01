use super::*;

pub(super) fn compact_collection_positions(
    transaction: &rusqlite::Transaction<'_>,
    collection_id: i64,
    removed_position: i64,
    maximum_position: i64,
    overflow_message: &str,
    reorder_message: &str,
    finish_message: &str,
) -> Result<(), String> {
    if removed_position >= maximum_position {
        return Ok(());
    }

    let offset = maximum_position
        .checked_add(1)
        .ok_or_else(|| overflow_message.to_owned())?;
    if maximum_position
        .checked_mul(2)
        .and_then(|value| value.checked_add(1))
        .is_none()
    {
        return Err(overflow_message.to_owned());
    }

    transaction
        .execute(
            "UPDATE collection_games SET position = position + ?1
             WHERE collection_id = ?2 AND position > ?3",
            rusqlite::params![offset, collection_id, removed_position],
        )
        .map_err(|error| format!("{reorder_message}: {error}"))?;
    transaction
        .execute(
            "UPDATE collection_games SET position = position - ?1 - 1
             WHERE collection_id = ?2 AND position > ?3",
            rusqlite::params![offset, collection_id, maximum_position],
        )
        .map_err(|error| format!("{finish_message}: {error}"))?;
    Ok(())
}

pub(super) fn ensure_collection_exists(
    connection: &Connection,
    collection_id: i64,
) -> Result<(), String> {
    let exists = connection
        .query_row(
            "SELECT 1 FROM collections WHERE id = ?1",
            [collection_id],
            |row| row.get::<_, i64>(0),
        )
        .optional()
        .map_err(|error| format!("Could not verify the game collection: {error}"))?;

    if exists.is_none() {
        return Err(format!("Game collection {collection_id} no longer exists."));
    }

    Ok(())
}

pub(super) fn collection_games_page(
    mut games: Vec<CollectionGame>,
    limit: u32,
) -> CollectionGamesPage {
    let has_more = games.len() > limit as usize;
    if has_more {
        games.pop();
    }

    let first_position = games.first().map(|game| game.position);
    let next_after_position = if has_more {
        games.last().map(|game| game.position)
    } else {
        None
    };

    CollectionGamesPage {
        games,
        first_position,
        next_after_position,
        has_more,
    }
}

impl DatabaseManager {
    pub(super) fn list_collections(&self) -> Result<Vec<GameCollection>, String> {
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let mut statement = connection
            .prepare(
                "SELECT collections.id, collections.name, COUNT(collection_games.game_id),
                        collections.updated_at
                 FROM collections
                 LEFT JOIN collection_games
                    ON collection_games.collection_id = collections.id
                 GROUP BY collections.id
                 ORDER BY collections.updated_at DESC, collections.id DESC",
            )
            .map_err(|error| format!("Could not prepare the collections list: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                Ok(GameCollection {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    game_count: row.get(2)?,
                    updated_at: row.get(3)?,
                })
            })
            .map_err(|error| format!("Could not list game collections: {error}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Could not read game collections: {error}"))
    }

    pub(super) fn rename_collection(&self, collection_id: i64, name: &str) -> Result<(), String> {
        let name = name.trim();
        if name.is_empty() || name.len() > 120 {
            return Err("Collection names must be between 1 and 120 characters.".to_owned());
        }

        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let changed = connection
            .execute(
                "UPDATE collections
                 SET name = ?1, updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?2",
                rusqlite::params![name, collection_id],
            )
            .map_err(|error| {
                if error.sqlite_error_code() == Some(rusqlite::ErrorCode::ConstraintViolation) {
                    "A collection with that name already exists.".to_owned()
                } else {
                    format!("Could not rename the PGN collection: {error}")
                }
            })?;
        if changed == 0 {
            return Err("The selected PGN collection no longer exists.".to_owned());
        }
        Ok(())
    }

    pub(super) fn delete_collection(&self, collection_id: i64) -> Result<(), String> {
        let mut connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not start deleting the PGN collection: {error}"))?;
        let deleted = transaction
            .execute("DELETE FROM collections WHERE id = ?1", [collection_id])
            .map_err(|error| format!("Could not delete the PGN collection: {error}"))?;
        if deleted == 0 {
            return Err("The selected PGN collection no longer exists.".to_owned());
        }
        transaction
            .execute(
                "DELETE FROM games
                 WHERE NOT EXISTS (
                    SELECT 1 FROM collection_games
                    WHERE collection_games.game_id = games.id
                 )",
                [],
            )
            .map_err(|error| format!("Could not remove unreferenced collection games: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("Could not finish deleting the PGN collection: {error}"))
    }
}
