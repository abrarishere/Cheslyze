use serde::Serialize;
use std::collections::BTreeMap;

pub(super) const MAX_OPENING_SAMPLE_PGN_CHARS: usize = 16_384;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountGameInsights {
    pub(super) total_games: u64,
    pub(super) games_with_ratings: u64,
    pub(super) time_controls: Vec<TimeControlGameInsights>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeControlGameInsights {
    pub(super) time_control: String,
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
    pub(super) games_with_ratings: u64,
    pub(super) white: ColorGameInsights,
    pub(super) black: ColorGameInsights,
    pub(super) higher_rated_games: u64,
    pub(super) wins_against_higher_rated: u64,
    pub(super) average_player_rating: Option<u32>,
    pub(super) average_opponent_rating: Option<u32>,
    pub(super) average_plies: Option<u32>,
    pub(super) best_win_streak: u64,
    pub(super) best_loss_streak: u64,
    pub(super) current_win_streak: u64,
    pub(super) current_loss_streak: u64,
    pub(super) longest_unbeaten_streak: u64,
    pub(super) first_game_date: Option<String>,
    pub(super) last_game_date: Option<String>,
    pub(super) openings: Vec<OpeningGameInsights>,
    pub(super) monthly_results: Vec<MonthlyGameInsights>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorGameInsights {
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpeningGameInsights {
    pub(super) name: String,
    pub(super) eco: Option<String>,
    pub(super) sample_pgn: String,
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyGameInsights {
    pub(super) month: String,
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
}

#[derive(Default)]
pub(super) struct Aggregate {
    pub(super) time_control: String,
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
    pub(super) white: ColorGameInsights,
    pub(super) black: ColorGameInsights,
    pub(super) higher_rated_games: u64,
    pub(super) wins_against_higher_rated: u64,
    pub(super) player_rating_sum: u64,
    pub(super) player_rating_count: u64,
    pub(super) opponent_rating_sum: u64,
    pub(super) opponent_rating_count: u64,
    pub(super) games_with_ratings: u64,
    pub(super) plies_sum: u64,
    pub(super) plies_count: u64,
    pub(super) current_win_streak: u64,
    pub(super) best_win_streak: u64,
    pub(super) current_loss_streak: u64,
    pub(super) best_loss_streak: u64,
    pub(super) current_unbeaten_streak: u64,
    pub(super) longest_unbeaten_streak: u64,
    pub(super) first_game_date: Option<String>,
    pub(super) last_game_date: Option<String>,
    pub(super) openings: BTreeMap<String, OpeningRecord>,
    pub(super) months: BTreeMap<String, MutableRecord>,
}

#[derive(Default)]
pub(super) struct OpeningRecord {
    pub(super) name: String,
    pub(super) eco: Option<String>,
    pub(super) sample_pgn: String,
    pub(super) results: MutableRecord,
}

#[derive(Default)]
pub(super) struct MutableRecord {
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
}

#[derive(Debug)]
pub(super) struct GameRow {
    pub(super) white: String,
    pub(super) black: String,
    pub(super) result: String,
    pub(super) time_control: Option<String>,
    pub(super) white_elo: Option<u32>,
    pub(super) black_elo: Option<u32>,
    pub(super) game_date: Option<String>,
    pub(super) opening: Option<String>,
    pub(super) eco: Option<String>,
    pub(super) pgn: String,
    pub(super) indexed_plies: u64,
}

#[derive(Clone, Copy)]
pub(super) enum GameResult {
    Win,
    Draw,
    Loss,
}
