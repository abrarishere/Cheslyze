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
    pub(super) rating_trend: RatingTrend,
    pub(super) session_summary: SessionSummary,
    pub(super) time_of_day: Vec<ResultBreakdown>,
    pub(super) weekdays: Vec<ResultBreakdown>,
    pub(super) session_positions: Vec<ResultBreakdown>,
    pub(super) session_lengths: Vec<ResultBreakdown>,
    pub(super) after_results: Vec<ResultBreakdown>,
    pub(super) opponent_rating_bands: Vec<ResultBreakdown>,
    pub(super) endings: Vec<ResultBreakdown>,
    pub(super) clock: ClockInsights,
    pub(super) accuracy: AccuracyInsights,
    pub(super) openings: Vec<OpeningGameInsights>,
    pub(super) white_openings: Vec<OpeningGameInsights>,
    pub(super) black_openings: Vec<OpeningGameInsights>,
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
    pub(super) rating_at_end: Option<u32>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RatingTrend {
    pub(super) first: Option<u32>,
    pub(super) last: Option<u32>,
    pub(super) peak: Option<u32>,
    pub(super) low: Option<u32>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub(super) count: u64,
    pub(super) average_games: Option<f64>,
    pub(super) median_games: Option<f64>,
    pub(super) longest_games: u64,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultBreakdown {
    pub(super) label: String,
    pub(super) games: u64,
    pub(super) wins: u64,
    pub(super) draws: u64,
    pub(super) losses: u64,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClockInsights {
    pub(super) games: u64,
    pub(super) move_10_median_seconds: Option<f64>,
    pub(super) move_20_median_seconds: Option<f64>,
    pub(super) move_30_median_seconds: Option<f64>,
    pub(super) under_10_seconds: ResultBreakdown,
    pub(super) never_under_10_seconds: ResultBreakdown,
    pub(super) timeout_games: u64,
    pub(super) timeout_median_moves: Option<f64>,
    pub(super) slower_opening: ResultBreakdown,
    pub(super) faster_opening: ResultBreakdown,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccuracyInsights {
    pub(super) games: u64,
    pub(super) average: Option<f64>,
    pub(super) wins_average: Option<f64>,
    pub(super) losses_average: Option<f64>,
    pub(super) by_session_position: Vec<AccuracyBreakdown>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccuracyBreakdown {
    pub(super) label: String,
    pub(super) average: f64,
    pub(super) games: u64,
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
    pub(super) month_ratings: BTreeMap<String, u32>,
    pub(super) white_openings: BTreeMap<String, OpeningRecord>,
    pub(super) black_openings: BTreeMap<String, OpeningRecord>,
    pub(super) played_games: Vec<PlayedGame>,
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
    pub(super) played_at: Option<i64>,
    pub(super) game_day: Option<i64>,
    pub(super) termination: Option<String>,
    pub(super) clocks: Vec<f64>,
    pub(super) accuracy: Option<f64>,
}

#[derive(Clone)]
pub(super) struct PlayedGame {
    pub(super) played_at: Option<i64>,
    pub(super) game_day: Option<i64>,
    pub(super) result: Option<GameResult>,
    pub(super) player_elo: Option<u32>,
    pub(super) opponent_elo: Option<u32>,
    pub(super) moves: u64,
    pub(super) termination: Option<String>,
    pub(super) clocks: Vec<f64>,
    pub(super) accuracy: Option<f64>,
    pub(super) month: Option<String>,
    pub(super) order: u64,
}

#[derive(Clone, Copy)]
pub(super) enum GameResult {
    Win,
    Draw,
    Loss,
}
