use super::collections::ensure_collection_exists;
use super::*;

impl DatabaseManager {
    pub(super) fn get_position_explorer(
        &self,
        collection_id: i64,
        position_fen: &str,
    ) -> Result<PositionExplorerStats, String> {
        let position_fen = position_fen.trim();
        if position_fen.len() > 256 {
            return Err("The position FEN is too long.".to_owned());
        }
        let key = crate::position_index::position_key_from_fen(position_fen)?;
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        ensure_collection_exists(&connection, collection_id)?;

        let mut statement = connection
            .prepare(
                "WITH position_games AS MATERIALIZED (
                    SELECT DISTINCT g.id, g.result, g.opening, g.eco, gp.next_move
                    FROM collection_games cg
                    JOIN games g ON g.id = cg.game_id
                    JOIN game_positions gp ON gp.game_id = g.id
                    WHERE cg.collection_id = ?1 AND gp.position_key = ?2
                 ),
                 totals AS (
                    SELECT COUNT(DISTINCT id),
                           COUNT(DISTINCT CASE WHEN result = '1-0' THEN id END),
                           COUNT(DISTINCT CASE WHEN result = '1/2-1/2' THEN id END),
                           COUNT(DISTINCT CASE WHEN result = '0-1' THEN id END)
                    FROM position_games
                 ),
                 best_opening AS (
                    SELECT opening, eco
                    FROM (
                        SELECT opening, eco, COUNT(DISTINCT id) AS game_count
                        FROM position_games
                        WHERE NULLIF(TRIM(opening), '') IS NOT NULL
                            OR NULLIF(TRIM(eco), '') IS NOT NULL
                        GROUP BY opening, eco
                    )
                    ORDER BY game_count DESC, opening COLLATE NOCASE
                    LIMIT 1
                 ),
                 book_moves AS (
                    SELECT next_move, COUNT(DISTINCT id) AS game_count,
                           COUNT(DISTINCT CASE WHEN result = '1-0' THEN id END) AS white_wins,
                           COUNT(DISTINCT CASE WHEN result = '1/2-1/2' THEN id END) AS draws,
                           COUNT(DISTINCT CASE WHEN result = '0-1' THEN id END) AS black_wins
                    FROM position_games
                    WHERE next_move IS NOT NULL
                    GROUP BY next_move
                    ORDER BY game_count DESC, next_move
                    LIMIT 12
                 )
                 SELECT totals.*, best_opening.opening, best_opening.eco,
                        book_moves.next_move, book_moves.game_count,
                        book_moves.white_wins, book_moves.draws, book_moves.black_wins
                 FROM totals
                 LEFT JOIN best_opening ON 1 = 1
                 LEFT JOIN book_moves ON 1 = 1",
            )
            .map_err(|error| format!("Could not prepare position explorer statistics: {error}"))?;
        let rows = statement
            .query_map(rusqlite::params![collection_id, key.as_slice()], |row| {
                let san = row.get::<_, Option<String>>(6)?;
                let book_move = san
                    .map(|san| {
                        Ok::<_, rusqlite::Error>(ExplorerMove {
                            san,
                            game_count: row.get::<_, i64>(7)? as u64,
                            white_wins: row.get::<_, i64>(8)? as u64,
                            draws: row.get::<_, i64>(9)? as u64,
                            black_wins: row.get::<_, i64>(10)? as u64,
                        })
                    })
                    .transpose()?;
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, i64>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    book_move,
                ))
            })
            .map_err(|error| format!("Could not query position explorer statistics: {error}"))?;
        let mut result_rows = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Could not read position explorer statistics: {error}"))?;
        if result_rows.is_empty() {
            return Err("The position explorer returned no statistics.".to_owned());
        }
        let (game_count, white_wins, draws, black_wins, opening_name, eco, first_move) =
            result_rows.remove(0);
        let book_moves = first_move
            .into_iter()
            .chain(result_rows.into_iter().filter_map(|row| row.6))
            .collect();

        Ok(PositionExplorerStats {
            opening_name: opening_name.filter(|name| !name.trim().is_empty()),
            eco: eco.filter(|code| !code.trim().is_empty()),
            game_count: game_count as u64,
            white_wins: white_wins as u64,
            draws: draws as u64,
            black_wins: black_wins as u64,
            book_moves,
        })
    }
}
