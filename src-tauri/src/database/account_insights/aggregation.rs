use super::{
    classification::average,
    types::{
        AccuracyBreakdown, AccuracyInsights, Aggregate, ClockInsights, GameResult, GameRow,
        MonthlyGameInsights, MutableRecord, OpeningGameInsights, OpeningRecord, PlayedGame,
        RatingTrend, ResultBreakdown, SessionSummary, TimeControlGameInsights,
        MAX_OPENING_SAMPLE_PGN_CHARS,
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
        order: u64,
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
            update_opening(&mut self.openings, game, name, eco.as_deref(), result);
            update_opening(
                if is_white {
                    &mut self.white_openings
                } else {
                    &mut self.black_openings
                },
                game,
                name,
                eco.as_deref(),
                result,
            );
        }
        if let Some(month) = month {
            let record = self.months.entry(month.to_owned()).or_default();
            record.games += 1;
            record.record(result);
            if let Some(rating) = player_elo {
                self.month_ratings.insert(month.to_owned(), rating);
            }
        }
        self.played_games.push(PlayedGame {
            played_at: game.played_at,
            game_day: game.game_day,
            result,
            player_elo,
            opponent_elo,
            moves: if is_white {
                game.indexed_plies.saturating_sub(1).div_ceil(2)
            } else {
                game.indexed_plies.saturating_sub(1) / 2
            },
            termination: game.termination.clone(),
            clocks: game.clocks.clone(),
            accuracy: game.accuracy,
            month: month.map(str::to_owned),
            order,
        });
    }

    pub(super) fn finish(mut self, utc_offset_minutes: i16) -> TimeControlGameInsights {
        self.played_games
            .sort_by(|left, right| match (left.played_at, right.played_at) {
                (Some(left_time), Some(right_time)) => left_time
                    .cmp(&right_time)
                    .then(left.order.cmp(&right.order)),
                (Some(_), None) => std::cmp::Ordering::Less,
                (None, Some(_)) => std::cmp::Ordering::Greater,
                (None, None) => left.order.cmp(&right.order),
            });

        for game in &self.played_games {
            if let (Some(month), Some(rating)) = (&game.month, game.player_elo) {
                self.month_ratings.insert(month.clone(), rating);
            }
        }
        let openings = opening_insights(self.openings, 5);
        let white_openings = opening_insights(self.white_openings, 6);
        let black_openings = opening_insights(self.black_openings, 6);
        let mut months = self.months.into_iter().collect::<Vec<_>>();
        if months.len() > 12 {
            months.drain(..months.len() - 12);
        }
        let monthly_results = months
            .into_iter()
            .map(|(month, record)| MonthlyGameInsights {
                rating_at_end: self.month_ratings.get(&month).copied(),
                month,
                games: record.games,
                wins: record.wins,
                draws: record.draws,
                losses: record.losses,
            })
            .collect();

        let rating_trend = rating_trend(&self.played_games);
        let (session_summary, session_positions, session_lengths, after_results, accuracies) =
            session_insights(&self.played_games);
        let time_of_day = time_of_day(&self.played_games, utc_offset_minutes);
        let weekdays = weekdays(&self.played_games, utc_offset_minutes);
        let opponent_rating_bands = opponent_rating_bands(&self.played_games);
        let endings = endings(&self.played_games);
        let clock = clock_insights(&self.played_games);
        let accuracy = accuracy_insights(&self.played_games, accuracies);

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
            rating_trend,
            session_summary,
            time_of_day,
            weekdays,
            session_positions,
            session_lengths,
            after_results,
            opponent_rating_bands,
            endings,
            clock,
            accuracy,
            openings,
            white_openings,
            black_openings,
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

fn update_opening(
    openings: &mut BTreeMap<String, OpeningRecord>,
    game: &GameRow,
    name: &str,
    eco: Option<&str>,
    result: Option<GameResult>,
) {
    let key = format!("{name}\0{}", eco.unwrap_or_default());
    let opening = openings.entry(key).or_insert_with(|| OpeningRecord {
        name: name.to_owned(),
        eco: eco.map(str::to_owned),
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

fn opening_insights(
    records: BTreeMap<String, OpeningRecord>,
    limit: usize,
) -> Vec<OpeningGameInsights> {
    sorted_openings(records, limit)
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
        .collect()
}

fn rating_trend(games: &[PlayedGame]) -> RatingTrend {
    let ratings = games
        .iter()
        .filter_map(|game| game.player_elo)
        .collect::<Vec<_>>();
    RatingTrend {
        first: ratings.first().copied(),
        last: ratings.last().copied(),
        peak: ratings.iter().max().copied(),
        low: ratings.iter().min().copied(),
    }
}

fn session_insights(
    games: &[PlayedGame],
) -> (
    SessionSummary,
    Vec<ResultBreakdown>,
    Vec<ResultBreakdown>,
    Vec<ResultBreakdown>,
    Vec<(usize, &PlayedGame)>,
) {
    let mut sessions: Vec<Vec<&PlayedGame>> = Vec::new();
    let mut previous_time = None;
    for game in games.iter().filter(|game| game.played_at.is_some()) {
        let time = game.played_at.unwrap_or_default();
        let starts_new_session =
            previous_time.map_or(true, |previous| time.saturating_sub(previous) > 30 * 60);
        if starts_new_session {
            sessions.push(Vec::new());
        }
        if let Some(session) = sessions.last_mut() {
            session.push(game);
        }
        previous_time = Some(time);
    }

    let lengths = sessions
        .iter()
        .map(|session| session.len() as u64)
        .collect::<Vec<_>>();
    let average_games =
        (!lengths.is_empty()).then(|| lengths.iter().sum::<u64>() as f64 / lengths.len() as f64);
    let median_games = median(lengths.iter().map(|value| *value as f64).collect());
    let summary = SessionSummary {
        count: sessions.len() as u64,
        average_games,
        median_games,
        longest_games: lengths.iter().max().copied().unwrap_or_default(),
    };

    let mut positions = BTreeMap::<String, MutableRecord>::new();
    let mut session_lengths = BTreeMap::<String, MutableRecord>::new();
    let mut after = BTreeMap::<String, MutableRecord>::new();
    let mut accuracy_games = Vec::new();
    for session in &sessions {
        let length = session.len();
        for (index, game) in session.iter().enumerate() {
            let position = index + 1;
            let position_label = bucket(position, &[(1, 5), (6, 10), (11, 15), (16, 25)]);
            let length_label = bucket(length, &[(1, 5), (6, 12), (13, 25)]);
            record_result(positions.entry(position_label).or_default(), game.result);
            record_result(
                session_lengths.entry(length_label).or_default(),
                game.result,
            );
            if game.accuracy.is_some() {
                accuracy_games.push((position, *game));
            }

            if index == 0 {
                continue;
            }
            let previous = session[index - 1];
            if matches!(previous.result, Some(GameResult::Win)) {
                record_result(
                    after.entry("After a win".to_owned()).or_default(),
                    game.result,
                );
            }
            let previous_losses = session[..index]
                .iter()
                .rev()
                .take_while(|previous| matches!(previous.result, Some(GameResult::Loss)))
                .count();
            if previous_losses > 0 {
                record_result(
                    after.entry("After a loss".to_owned()).or_default(),
                    game.result,
                );
            }
            if previous_losses >= 2 {
                record_result(
                    after.entry("After 2 losses".to_owned()).or_default(),
                    game.result,
                );
            }
            if previous_losses >= 3 {
                record_result(
                    after.entry("After 3 losses".to_owned()).or_default(),
                    game.result,
                );
            }
        }
    }
    (
        summary,
        result_breakdowns(positions),
        result_breakdowns(session_lengths),
        result_breakdowns(after),
        accuracy_games,
    )
}

fn time_of_day(games: &[PlayedGame], utc_offset_minutes: i16) -> Vec<ResultBreakdown> {
    let mut records = BTreeMap::<String, MutableRecord>::new();
    for game in games {
        let Some(time) = game.played_at else {
            continue;
        };
        let local_hour = (time + i64::from(utc_offset_minutes) * 60)
            .div_euclid(3600)
            .rem_euclid(24) as u8;
        let start = local_hour / 4 * 4;
        let label = format!("{start:02}:00–{:02}:00", (start + 4) % 24);
        record_result(records.entry(label).or_default(), game.result);
    }
    result_breakdowns(records)
}

fn weekdays(games: &[PlayedGame], utc_offset_minutes: i16) -> Vec<ResultBreakdown> {
    let mut records = BTreeMap::<String, MutableRecord>::new();
    let names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    for game in games {
        let day = game
            .played_at
            .map(|time| (time + i64::from(utc_offset_minutes) * 60).div_euclid(86_400))
            .or(game.game_day);
        let Some(day) = day else {
            continue;
        };
        let weekday = (day + 3).rem_euclid(7) as usize;
        record_result(
            records.entry(names[weekday].to_owned()).or_default(),
            game.result,
        );
    }
    result_breakdowns(records)
}

fn opponent_rating_bands(games: &[PlayedGame]) -> Vec<ResultBreakdown> {
    let mut records = BTreeMap::<String, MutableRecord>::new();
    for game in games {
        let Some(difference) = game
            .opponent_elo
            .zip(game.player_elo)
            .map(|(opponent, player)| i64::from(opponent) - i64::from(player))
        else {
            continue;
        };
        let label = match difference {
            i64::MIN..=-100 => "100+ below",
            -99..=-30 => "30–100 below",
            -29..=29 => "Within 30",
            30..=99 => "30–100 above",
            _ => "100+ above",
        };
        record_result(records.entry(label.to_owned()).or_default(), game.result);
    }
    result_breakdowns(records)
}

fn endings(games: &[PlayedGame]) -> Vec<ResultBreakdown> {
    let mut records = BTreeMap::<String, MutableRecord>::new();
    for game in games {
        let Some(termination) = game.termination.as_deref() else {
            continue;
        };
        let normalized = termination.to_ascii_lowercase();
        let label = if normalized.contains("resign") {
            "Resignation"
        } else if normalized.contains("time") || normalized.contains("flag") {
            "Time"
        } else if normalized.contains("stalemate") {
            "Stalemate"
        } else if normalized.contains("checkmate") || normalized.contains("mate") {
            "Checkmate"
        } else if normalized.contains("agreement") || normalized.contains("draw") {
            "Draw agreement"
        } else {
            termination.trim()
        };
        record_result(records.entry(label.to_owned()).or_default(), game.result);
    }
    result_breakdowns(records)
}

fn clock_insights(games: &[PlayedGame]) -> ClockInsights {
    let with_clocks = games
        .iter()
        .filter(|game| !game.clocks.is_empty())
        .collect::<Vec<_>>();
    let mut under = MutableRecord::default();
    let mut over = MutableRecord::default();
    let mut slow = MutableRecord::default();
    let mut fast = MutableRecord::default();
    let mut openings = Vec::new();
    let mut timeouts = Vec::new();
    for game in &with_clocks {
        if game.clocks.iter().any(|seconds| *seconds < 10.0) {
            record_result(&mut under, game.result);
        } else {
            record_result(&mut over, game.result);
        }
        if game.clocks.len() > 9 {
            openings.push(game.clocks[9]);
        }
        if game.termination.as_deref().is_some_and(|value| {
            let value = value.to_ascii_lowercase();
            value.contains("time") || value.contains("flag")
        }) && matches!(game.result, Some(GameResult::Loss))
        {
            timeouts.push(game.moves as f64);
        }
    }
    let opening_median = median(openings);
    for game in &with_clocks {
        if let (Some(opening_median), Some(clock)) = (opening_median, game.clocks.get(9)) {
            if *clock < opening_median {
                record_result(&mut slow, game.result);
            } else {
                record_result(&mut fast, game.result);
            }
        }
    }

    ClockInsights {
        games: with_clocks.len() as u64,
        move_10_median_seconds: median(
            with_clocks
                .iter()
                .filter_map(|game| game.clocks.get(9).copied())
                .collect(),
        ),
        move_20_median_seconds: median(
            with_clocks
                .iter()
                .filter_map(|game| game.clocks.get(19).copied())
                .collect(),
        ),
        move_30_median_seconds: median(
            with_clocks
                .iter()
                .filter_map(|game| game.clocks.get(29).copied())
                .collect(),
        ),
        under_10_seconds: result_breakdown("Under 10 seconds", under),
        never_under_10_seconds: result_breakdown("Never under 10 seconds", over),
        timeout_games: timeouts.len() as u64,
        timeout_median_moves: median(timeouts),
        slower_opening: result_breakdown("Below median at move 10", slow),
        faster_opening: result_breakdown("At/above median at move 10", fast),
    }
}

fn accuracy_insights(
    games: &[PlayedGame],
    session_games: Vec<(usize, &PlayedGame)>,
) -> AccuracyInsights {
    let values = games
        .iter()
        .filter_map(|game| game.accuracy)
        .collect::<Vec<_>>();
    let wins = games
        .iter()
        .filter(|game| matches!(game.result, Some(GameResult::Win)))
        .filter_map(|game| game.accuracy)
        .collect::<Vec<_>>();
    let losses = games
        .iter()
        .filter(|game| matches!(game.result, Some(GameResult::Loss)))
        .filter_map(|game| game.accuracy)
        .collect::<Vec<_>>();
    let mut by_position = BTreeMap::<String, Vec<f64>>::new();
    for (position, game) in session_games {
        by_position
            .entry(bucket(position, &[(1, 5), (6, 10), (11, 15), (16, 25)]))
            .or_default()
            .push(game.accuracy.unwrap_or_default());
    }
    AccuracyInsights {
        games: values.len() as u64,
        average: mean(&values),
        wins_average: mean(&wins),
        losses_average: mean(&losses),
        by_session_position: by_position
            .into_iter()
            .filter_map(|(label, values)| {
                Some(AccuracyBreakdown {
                    label,
                    average: mean(&values)?,
                    games: values.len() as u64,
                })
            })
            .collect(),
    }
}

fn mean(values: &[f64]) -> Option<f64> {
    (!values.is_empty()).then(|| values.iter().sum::<f64>() / values.len() as f64)
}

fn median(mut values: Vec<f64>) -> Option<f64> {
    if values.is_empty() {
        return None;
    }
    values.sort_by(f64::total_cmp);
    let middle = values.len() / 2;
    Some(if values.len() % 2 == 0 {
        (values[middle - 1] + values[middle]) / 2.0
    } else {
        values[middle]
    })
}

fn bucket(value: usize, bands: &[(usize, usize)]) -> String {
    for (index, (minimum, maximum)) in bands.iter().enumerate() {
        if (*minimum..=*maximum).contains(&value) {
            return format!("{minimum}–{maximum}");
        }
        if index + 1 == bands.len() && value > *maximum {
            return format!("{minimum}+");
        }
    }
    "Other".to_owned()
}

fn result_breakdowns(records: BTreeMap<String, MutableRecord>) -> Vec<ResultBreakdown> {
    records
        .into_iter()
        .map(|(label, record)| result_breakdown(label, record))
        .collect()
}

fn result_breakdown(label: impl Into<String>, record: MutableRecord) -> ResultBreakdown {
    ResultBreakdown {
        label: label.into(),
        games: record.games,
        wins: record.wins,
        draws: record.draws,
        losses: record.losses,
    }
}

fn record_result(record: &mut MutableRecord, result: Option<GameResult>) {
    record.games += 1;
    record.record(result);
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
