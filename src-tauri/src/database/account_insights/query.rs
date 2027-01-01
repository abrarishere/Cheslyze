use super::DatabaseManager;
use super::{
    aggregation::category_order,
    classification::{classify_time_control, month_from_date, player_result},
    pgn_stats,
    types::{AccountGameInsights, Aggregate, GameRow},
};
use rusqlite::params;
use tauri::State;

impl DatabaseManager {
    pub(super) fn account_game_insights(
        &self,
        collection_name: &str,
        username: &str,
        provider: &str,
        utc_offset_minutes: i16,
    ) -> Result<AccountGameInsights, String> {
        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        let mut statement = connection
            .prepare(
                "SELECT g.white, g.black, g.result, g.time_control,
                        g.white_elo, g.black_elo, g.game_date, g.opening, g.eco,
                        g.pgn,
                        COUNT(gp.ply)
                 FROM collections c
                 JOIN collection_games cg ON cg.collection_id = c.id
                 JOIN games g ON g.id = cg.game_id
                 LEFT JOIN game_positions gp ON gp.game_id = g.id
                 WHERE c.name = ?1 COLLATE NOCASE
                 GROUP BY g.id
                 ORDER BY COALESCE(g.game_date, '') ASC, g.id ASC",
            )
            .map_err(|error| format!("Could not prepare account game insights: {error}"))?;
        let rows = statement
            .query_map(params![collection_name], |row| {
                Ok(GameRow {
                    white: row.get(0)?,
                    black: row.get(1)?,
                    result: row.get(2)?,
                    time_control: row.get(3)?,
                    white_elo: row.get(4)?,
                    black_elo: row.get(5)?,
                    game_date: row.get(6)?,
                    opening: row.get(7)?,
                    eco: row.get(8)?,
                    pgn: row.get(9)?,
                    indexed_plies: row.get::<_, i64>(10)?.max(0) as u64,
                    played_at: None,
                    game_day: None,
                    termination: None,
                    clocks: Vec::new(),
                    accuracy: None,
                })
            })
            .map_err(|error| format!("Could not query account game insights: {error}"))?;

        let mut aggregates = std::collections::BTreeMap::<String, Aggregate>::new();
        let username = username.to_lowercase();
        let mut order = 0;
        for row in rows {
            let mut game =
                row.map_err(|error| format!("Could not read account game insights: {error}"))?;
            let is_white = game.white.eq_ignore_ascii_case(&username);
            let is_black = game.black.eq_ignore_ascii_case(&username);
            if !is_white && !is_black {
                continue;
            }

            let parsed_pgn = pgn_stats::parse(&game.pgn, game.game_date.as_deref());
            game.played_at = parsed_pgn.played_at;
            game.game_day = parsed_pgn.game_day;
            game.termination = parsed_pgn.termination;
            game.clocks = parsed_pgn
                .clocks
                .iter()
                .skip(if is_white { 0 } else { 1 })
                .step_by(2)
                .copied()
                .collect();
            game.accuracy = if is_white {
                parsed_pgn.white_accuracy
            } else {
                parsed_pgn.black_accuracy
            };
            let category = classify_time_control(game.time_control.as_deref(), provider);
            let result = player_result(&game.result, is_white);
            let player_elo = if is_white {
                game.white_elo
            } else {
                game.black_elo
            };
            let opponent_elo = if is_white {
                game.black_elo
            } else {
                game.white_elo
            };
            let opening = game
                .opening
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .or_else(|| {
                    game.eco
                        .as_deref()
                        .map(str::trim)
                        .filter(|value| !value.is_empty())
                });
            let month = game.game_date.as_deref().and_then(month_from_date);
            let mut keys = vec!["all".to_owned(), category.to_owned()];
            keys.sort();
            keys.dedup();
            for key in keys {
                let aggregate = aggregates.entry(key.clone()).or_insert_with(|| Aggregate {
                    time_control: key,
                    ..Aggregate::default()
                });
                aggregate.update(
                    &game,
                    result,
                    is_white,
                    player_elo,
                    opponent_elo,
                    opening,
                    month.as_deref(),
                    order,
                );
            }
            order += 1;
        }

        let mut time_controls = aggregates
            .into_values()
            .map(|aggregate| aggregate.finish(utc_offset_minutes))
            .collect::<Vec<_>>();
        time_controls.sort_by_key(|item| category_order(&item.time_control));
        let total_games = time_controls
            .iter()
            .find(|item| item.time_control == "all")
            .map_or(0, |item| item.games);
        let games_with_ratings = time_controls
            .iter()
            .find(|item| item.time_control == "all")
            .map_or(0, |item| item.games_with_ratings);

        Ok(AccountGameInsights {
            total_games,
            games_with_ratings,
            time_controls,
        })
    }
}

pub fn get_account_game_insights(
    database: State<'_, DatabaseManager>,
    provider: String,
    username: String,
    utc_offset_minutes: i16,
) -> Result<AccountGameInsights, String> {
    let provider_label = match provider.as_str() {
        "chesscom" => "Chess.com",
        "lichess" => "Lichess",
        _ => return Err("Choose Chess.com or Lichess.".to_owned()),
    };
    let username = username.trim();
    if !(2..=30).contains(&username.len())
        || !username
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
    {
        return Err("The account username is invalid.".to_owned());
    }
    if !(-840..=840).contains(&utc_offset_minutes) {
        return Err(
            "The local timezone offset must be between UTC−14:00 and UTC+14:00.".to_owned(),
        );
    }
    database.account_game_insights(
        &format!("{provider_label} - {username}"),
        username,
        &provider,
        utc_offset_minutes,
    )
}
