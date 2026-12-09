use super::{game_http_client, validate_player_name, GamePlatform};
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlinePlayerStats {
    provider: String,
    username: String,
    total_games: u64,
    wins: u64,
    draws: u64,
    losses: u64,
    rapid_rating: Option<u32>,
    blitz_rating: Option<u32>,
    bullet_rating: Option<u32>,
    puzzle_rating: Option<u32>,
    rated_games: Option<u64>,
    account_created_at: Option<u64>,
    last_online_at: Option<u64>,
    total_play_time_seconds: Option<u64>,
    time_controls: Vec<OnlineTimeControlStats>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineTimeControlStats {
    time_control: String,
    total_games: Option<u64>,
    wins: Option<u64>,
    draws: Option<u64>,
    losses: Option<u64>,
    current_rating: Option<u32>,
    peak_rating: Option<u32>,
    rating_progress: Option<i32>,
    current_rating_updated_at: Option<u64>,
    peak_rating_achieved_at: Option<u64>,
}

#[tauri::command]
pub async fn get_online_player_stats(
    provider: String,
    username: String,
) -> Result<OnlinePlayerStats, String> {
    tauri::async_runtime::spawn_blocking(move || fetch_online_player_stats(&provider, &username))
        .await
        .map_err(|error| format!("The player stats request failed: {error}"))?
}

fn fetch_online_player_stats(provider: &str, username: &str) -> Result<OnlinePlayerStats, String> {
    let platform = GamePlatform::parse(provider)?;
    let username = username.trim();
    validate_player_name(username)?;
    let url = match platform {
        GamePlatform::ChessCom => {
            format!("https://api.chess.com/pub/player/{username}/stats")
        }
        GamePlatform::Lichess => format!("https://lichess.org/api/user/{username}"),
    };
    let response = game_http_client(Duration::from_secs(30))?
        .get(&url)
        .send()
        .map_err(|error| format!("Could not retrieve {provider} player stats: {error}"))?
        .error_for_status()
        .map_err(|error| format!("{provider} player stats request failed: {error}"))?;
    let value = response
        .json::<Value>()
        .map_err(|error| format!("Could not read the {provider} player stats response: {error}"))?;
    parse_online_player_stats(platform, username, &value)
}

pub(super) fn parse_online_player_stats(
    platform: GamePlatform,
    username: &str,
    value: &Value,
) -> Result<OnlinePlayerStats, String> {
    let mut stats = OnlinePlayerStats {
        provider: platform.name().to_owned(),
        username: username.to_owned(),
        total_games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        rapid_rating: None,
        blitz_rating: None,
        bullet_rating: None,
        puzzle_rating: None,
        rated_games: None,
        account_created_at: None,
        last_online_at: None,
        total_play_time_seconds: None,
        time_controls: Vec::new(),
    };
    match platform {
        GamePlatform::ChessCom => {
            for (time_control, category) in [
                ("rapid", "chess_rapid"),
                ("blitz", "chess_blitz"),
                ("bullet", "chess_bullet"),
                ("daily", "chess_daily"),
                ("chess960", "chess960"),
            ] {
                let category_stats = &value[category];
                if !category_stats.is_object() {
                    continue;
                }
                let record = &category_stats["record"];
                let wins = record["win"].as_u64().unwrap_or(0);
                let draws = record["draw"].as_u64().unwrap_or(0);
                let losses = record["loss"].as_u64().unwrap_or(0);
                stats.wins += wins;
                stats.draws += draws;
                stats.losses += losses;
                stats.total_games += wins + draws + losses;
                stats.time_controls.push(OnlineTimeControlStats {
                    time_control: time_control.to_owned(),
                    total_games: Some(wins + draws + losses),
                    wins: Some(wins),
                    draws: Some(draws),
                    losses: Some(losses),
                    current_rating: json_rating(&category_stats["last"]["rating"]),
                    peak_rating: json_rating(&category_stats["best"]["rating"]),
                    rating_progress: None,
                    current_rating_updated_at: json_timestamp_ms(&category_stats["last"]["date"]),
                    peak_rating_achieved_at: json_timestamp_ms(&category_stats["best"]["date"]),
                });
            }
            stats.rapid_rating = json_rating(&value["chess_rapid"]["last"]["rating"]);
            stats.blitz_rating = json_rating(&value["chess_blitz"]["last"]["rating"]);
            stats.bullet_rating = json_rating(&value["chess_bullet"]["last"]["rating"]);
            stats.puzzle_rating = json_rating(&value["tactics"]["highest"]["rating"]);
        }
        GamePlatform::Lichess => {
            let count = &value["count"];
            stats.total_games = count["all"].as_u64().unwrap_or(0);
            stats.rated_games = count["rated"].as_u64();
            stats.wins = count["win"].as_u64().unwrap_or(0);
            stats.draws = count["draw"].as_u64().unwrap_or(0);
            stats.losses = count["loss"].as_u64().unwrap_or(0);
            stats.account_created_at = value["createdAt"].as_u64();
            stats.last_online_at = value["seenAt"].as_u64();
            stats.total_play_time_seconds = value["playTime"]["total"].as_u64();
            stats.puzzle_rating = json_rating(&value["perfs"]["puzzle"]["rating"]);
            for time_control in [
                "rapid",
                "blitz",
                "bullet",
                "classical",
                "ultraBullet",
                "chess960",
                "correspondence",
            ] {
                let performance = &value["perfs"][time_control];
                if !performance.is_object() {
                    continue;
                }
                stats.time_controls.push(OnlineTimeControlStats {
                    time_control: time_control.to_owned(),
                    total_games: performance["games"].as_u64(),
                    wins: None,
                    draws: None,
                    losses: None,
                    current_rating: json_rating(&performance["rating"]),
                    peak_rating: None,
                    rating_progress: performance["prog"]
                        .as_i64()
                        .and_then(|progress| i32::try_from(progress).ok()),
                    current_rating_updated_at: None,
                    peak_rating_achieved_at: None,
                });
            }
            stats.rapid_rating = json_rating(&value["perfs"]["rapid"]["rating"]);
            stats.blitz_rating = json_rating(&value["perfs"]["blitz"]["rating"]);
            stats.bullet_rating = json_rating(&value["perfs"]["bullet"]["rating"]);
        }
    }
    Ok(stats)
}

fn json_rating(value: &Value) -> Option<u32> {
    value
        .as_f64()
        .filter(|rating| rating.is_finite() && *rating >= 0.0)
        .map(|rating| rating.round().min(u32::MAX as f64) as u32)
}

fn json_timestamp_ms(value: &Value) -> Option<u64> {
    let timestamp = value.as_u64()?;
    if timestamp < 100_000_000_000 {
        timestamp.checked_mul(1_000)
    } else {
        Some(timestamp)
    }
}
