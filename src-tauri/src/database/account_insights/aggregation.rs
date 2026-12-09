use super::{
    classification::average,
    types::{
        Aggregate, GameResult, GameRow, MonthlyGameInsights, MutableRecord, OpeningGameInsights,
        OpeningRecord, TimeControlGameInsights, MAX_OPENING_SAMPLE_PGN_CHARS,
    },
};
use std::collections::BTreeMap;

impl Aggregate {
    #[allow(clippy::too_many_arguments)]
    pub(super) fn update(
        &mut self,
        game: &GameRow,
        result: Option<GameResult>,
        is_white: bool,
        player_elo: Option<u32>,
        opponent_elo: Option<u32>,
        opening: Option<&str>,
        month: Option<&str>,
    ) {
        self.games += 1;
        if self.first_game_date.is_none() {
            self.first_game_date = game.game_date.clone();
        }
        if game.game_date.is_some() {
            self.last_game_date = game.game_date.clone();
        }

        let color = if is_white {
            &mut self.white
        } else {
            &mut self.black
        };
        color.games += 1;
        match result {
            Some(GameResult::Win) => {
                self.wins += 1;
                color.wins += 1;
                self.current_win_streak += 1;
                self.best_win_streak = self.best_win_streak.max(self.current_win_streak);
                self.current_loss_streak = 0;
                self.current_unbeaten_streak += 1;
                self.longest_unbeaten_streak = self
                    .longest_unbeaten_streak
                    .max(self.current_unbeaten_streak);
            }
            Some(GameResult::Draw) => {
                self.draws += 1;
                color.draws += 1;
                self.current_win_streak = 0;
                self.current_loss_streak = 0;
                self.current_unbeaten_streak += 1;
                self.longest_unbeaten_streak = self
                    .longest_unbeaten_streak
                    .max(self.current_unbeaten_streak);
            }
            Some(GameResult::Loss) => {
                self.losses += 1;
                color.losses += 1;
                self.current_win_streak = 0;
                self.current_loss_streak += 1;
                self.best_loss_streak = self.best_loss_streak.max(self.current_loss_streak);
                self.current_unbeaten_streak = 0;
            }
            None => {
                self.current_win_streak = 0;
                self.current_loss_streak = 0;
                self.current_unbeaten_streak = 0;
            }
        }

        if let (Some(player), Some(opponent)) = (player_elo, opponent_elo) {
            self.games_with_ratings += 1;
            self.player_rating_sum += u64::from(player);
            self.player_rating_count += 1;
            self.opponent_rating_sum += u64::from(opponent);
            self.opponent_rating_count += 1;
            if opponent > player {
                self.higher_rated_games += 1;
                if matches!(result, Some(GameResult::Win)) {
                    self.wins_against_higher_rated += 1;
                }
            }
        }
        if game.indexed_plies > 0 {
            self.plies_sum += game.indexed_plies.saturating_sub(1);
            self.plies_count += 1;
        }

        if let Some(name) = opening {
            let eco = game
                .eco
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_owned);
            let key = format!("{name}\0{}", eco.as_deref().unwrap_or_default());
            let opening = self.openings.entry(key).or_insert_with(|| OpeningRecord {
                name: name.to_owned(),
                eco,
                sample_pgn: game
                    .pgn
                    .chars()
                    .take(MAX_OPENING_SAMPLE_PGN_CHARS)
                    .collect(),
                results: MutableRecord::default(),
            });
            opening.results.games += 1;
            opening.results.record(result);
        }
        if let Some(month) = month {
            let month = self.months.entry(month.to_owned()).or_default();
            month.games += 1;
            month.record(result);
        }
    }

    pub(super) fn finish(self) -> TimeControlGameInsights {
        let openings = sorted_openings(self.openings, 5)
            .into_iter()
            .map(|opening| OpeningGameInsights {
                name: opening.name,
                eco: opening.eco,
                sample_pgn: opening.sample_pgn,
                games: opening.results.games,
                wins: opening.results.wins,
                draws: opening.results.draws,
                losses: opening.results.losses,
            })
            .collect();
        let mut months = self.months.into_iter().collect::<Vec<_>>();
        if months.len() > 12 {
            months.drain(..months.len() - 12);
        }
        let monthly_results = months
            .into_iter()
            .map(|(month, record)| MonthlyGameInsights {
                month,
                games: record.games,
                wins: record.wins,
                draws: record.draws,
                losses: record.losses,
            })
            .collect();
        TimeControlGameInsights {
            time_control: self.time_control,
            games: self.games,
            wins: self.wins,
            draws: self.draws,
            losses: self.losses,
            games_with_ratings: self.games_with_ratings,
            white: self.white,
            black: self.black,
            higher_rated_games: self.higher_rated_games,
            wins_against_higher_rated: self.wins_against_higher_rated,
            average_player_rating: average(self.player_rating_sum, self.player_rating_count),
            average_opponent_rating: average(self.opponent_rating_sum, self.opponent_rating_count),
            average_plies: average(self.plies_sum, self.plies_count),
            best_win_streak: self.best_win_streak,
            best_loss_streak: self.best_loss_streak,
            current_win_streak: self.current_win_streak,
            current_loss_streak: self.current_loss_streak,
            longest_unbeaten_streak: self.longest_unbeaten_streak,
            first_game_date: self.first_game_date,
            last_game_date: self.last_game_date,
            openings,
            monthly_results,
        }
    }
}

impl MutableRecord {
    fn record(&mut self, result: Option<GameResult>) {
        match result {
            Some(GameResult::Win) => self.wins += 1,
            Some(GameResult::Draw) => self.draws += 1,
            Some(GameResult::Loss) => self.losses += 1,
            None => {}
        }
    }
}

pub(super) fn sorted_openings(
    records: BTreeMap<String, OpeningRecord>,
    limit: usize,
) -> Vec<OpeningRecord> {
    let mut records = records.into_values().collect::<Vec<_>>();
    records.sort_by(|left, right| {
        right
            .results
            .games
            .cmp(&left.results.games)
            .then_with(|| left.name.cmp(&right.name))
            .then_with(|| left.eco.cmp(&right.eco))
    });
    records.truncate(limit);
    records
}

pub(super) fn category_order(category: &str) -> u8 {
    match category {
        "all" => 0,
        "bullet" => 1,
        "blitz" => 2,
        "rapid" => 3,
        "classical" => 4,
        "daily" => 5,
        _ => 6,
    }
}
