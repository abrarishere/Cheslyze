use std::{
    collections::{HashMap, HashSet},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};

use serde::{Deserialize, Serialize};
use shakmaty::{fen::Fen, uci::UciMove, CastlingMode, Chess, Color, Move, Position, Role, Square};
use tauri::{ipc::Channel, AppHandle, State};

use crate::engine::{self, UciOptionValue};

#[path = "review_engine.rs"]
mod review_engine;
use review_engine::{
    move_accuracy_from_win_percentage_loss, win_percentage_loss, ReviewEvaluation, ReviewScore,
    UciReviewEngine,
};

const MAX_REVIEW_PLIES: usize = 600;
const MAX_REVIEW_VERIFICATION_POSITIONS: usize = 8;
// Cap each optional deeper check so uncertainty analysis remains CPU-bounded.
const MAX_REVIEW_VERIFICATION_NODES: u64 = 2_000_000;
static NEXT_REVIEW_LOG_ID: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
type ReviewEvaluationCacheKey = (String, u16, Option<u16>);

#[derive(Default)]
pub struct GameReviewManager {
    active: Mutex<Option<Arc<AtomicBool>>>,
}

impl GameReviewManager {
    fn begin(&self) -> Result<Arc<AtomicBool>, String> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| "The game review state lock was poisoned.".to_owned())?;
        if active.is_some() {
            return Err("A game review is already running.".to_owned());
        }
        let cancelled = Arc::new(AtomicBool::new(false));
        *active = Some(Arc::clone(&cancelled));
        Ok(cancelled)
    }

    fn cancel(&self) -> Result<(), String> {
        let active = self
            .active
            .lock()
            .map_err(|_| "The game review state lock was poisoned.".to_owned())?;
        let review = active
            .as_ref()
            .ok_or_else(|| "No game review is running.".to_owned())?;
        review.store(true, Ordering::Relaxed);
        Ok(())
    }

    fn finish(&self, review: &Arc<AtomicBool>) -> Result<(), String> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| "The game review state lock was poisoned.".to_owned())?;
        if active
            .as_ref()
            .map(|current| Arc::ptr_eq(current, review))
            .unwrap_or(false)
        {
            *active = None;
        }
        Ok(())
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewPosition {
    fen: String,
    node_id: Option<String>,
    san: Option<String>,
    uci: Option<String>,
    move_number: Option<u16>,
    side: Option<String>,
    #[serde(default)]
    book_move: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameReviewProgress {
    completed_positions: usize,
    total_positions: usize,
}

struct GameReviewRunRequest<'a> {
    review_id: &'a str,
    executable_path: &'a str,
    positions: &'a [ReviewPosition],
    depth: u8,
    threads: u8,
    hash_mb: u16,
    uci_options: Vec<UciOptionValue>,
    move_time_ms: Option<u16>,
    reverse_analysis: bool,
    show_variations: bool,
    progress: &'a Channel<GameReviewProgress>,
    cancelled: &'a AtomicBool,
}

struct MoveClassificationInput<'a> {
    before: ReviewScore,
    after: ReviewScore,
    best_move: &'a str,
    second_best_move: Option<&'a str>,
    second_score: Option<ReviewScore>,
    played_move: &'a str,
    material_sacrifice: bool,
    is_capture: bool,
    side: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewedMove {
    node_id: String,
    move_number: u16,
    side: String,
    san: String,
    played_move: String,
    best_move: Option<String>,
    // Mate transitions have no centipawn delta; None avoids reporting a false zero.
    centipawn_loss: Option<i32>,
    before_evaluation: Option<i32>,
    after_evaluation: Option<i32>,
    before_mate: Option<i32>,
    after_mate: Option<i32>,
    before_nodes: Option<u64>,
    after_nodes: Option<u64>,
    win_percentage_loss: Option<f64>,
    move_accuracy: Option<f64>,
    best_continuation: Vec<String>,
    alternative_continuation: Vec<String>,
    // The classification is derived deterministically from engine scores and MultiPV alternatives.
    classification: String,
    is_complex_position: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveMoveClassification {
    node_id: String,
    before_fen: String,
    side: String,
    played_move: String,
    before: Option<LiveMoveEvaluation>,
    after: Option<LiveMoveEvaluation>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LiveMoveEvaluation {
    score: ReviewScore,
    best_move: Option<String>,
    // Preserve MultiPV line 2's move so live labels can detect equal engine choices.
    second_best_move: Option<String>,
    second_score: Option<ReviewScore>,
}

#[tauri::command]
pub async fn classify_live_moves(
    moves: Vec<LiveMoveClassification>,
) -> Result<HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || classify_live_moves_blocking(moves))
        .await
        .map_err(|error| format!("The live classification worker failed: {error}"))?
}

fn classify_live_moves_blocking(
    moves: Vec<LiveMoveClassification>,
) -> Result<HashMap<String, String>, String> {
    for input in &moves {
        if input.node_id.is_empty() || !valid_uci_move(&input.played_move) {
            return Err("A live move has invalid classification metadata.".to_owned());
        }
        if !matches!(input.side.as_str(), "w" | "b") {
            return Err("A live move has an invalid side to move.".to_owned());
        }
        if input.before_fen.split_whitespace().nth(1) != Some(input.side.as_str()) {
            return Err("A live move's side does not match its starting position.".to_owned());
        }
    }
    let mut classifications = HashMap::new();
    for input in moves {
        if let Some((node_id, classification)) = classify_live_move(input)? {
            classifications.insert(node_id, classification);
        }
    }
    Ok(classifications)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn start_game_review(
    state: State<'_, GameReviewManager>,
    app: AppHandle,
    executable_path: String,
    positions: Vec<ReviewPosition>,
    depth: u8,
    threads: u8,
    hash_mb: u16,
    uci_options: Vec<UciOptionValue>,
    move_time_ms: Option<u16>,
    reverse_analysis: bool,
    show_variations: bool,
    progress: Channel<GameReviewProgress>,
) -> Result<Vec<ReviewedMove>, String> {
    let cancelled = state.begin()?;
    let thread_cancelled = Arc::clone(&cancelled);
    let review_id = format!(
        "review-{}",
        NEXT_REVIEW_LOG_ID.fetch_add(1, Ordering::Relaxed)
    );
    let task_result = tauri::async_runtime::spawn_blocking(move || {
        run_game_review(
            app,
            GameReviewRunRequest {
                review_id: &review_id,
                executable_path: &executable_path,
                positions: &positions,
                depth,
                threads,
                hash_mb,
                uci_options,
                move_time_ms,
                reverse_analysis,
                show_variations,
                progress: &progress,
                cancelled: &thread_cancelled,
            },
        )
    })
    .await
    .map_err(|error| format!("The game review worker failed: {error}"));
    state.finish(&cancelled)?;
    task_result?
}

#[tauri::command]
pub fn cancel_game_review(state: State<'_, GameReviewManager>) -> Result<(), String> {
    state.cancel()
}

fn run_game_review(
    app: AppHandle,
    request: GameReviewRunRequest<'_>,
) -> Result<Vec<ReviewedMove>, String> {
    let GameReviewRunRequest {
        review_id,
        executable_path,
        positions,
        depth,
        threads,
        hash_mb,
        uci_options,
        move_time_ms,
        reverse_analysis,
        show_variations,
        progress,
        cancelled,
    } = request;
    validate_review_request(positions, depth, threads, hash_mb, move_time_ms)?;
    let analysis_indices = required_review_position_indices(positions);
    if analysis_indices.is_empty() {
        return Ok(positions.iter().skip(1).map(book_reviewed_move).collect());
    }
    // Analyze sacrifices on the blocking worker instead of doing extra chess scans on the UI thread.
    let (material_sacrifices, capture_moves) = review_move_features(positions)?;
    engine::validate_custom_uci_options(&uci_options)?;
    let mut engine = UciReviewEngine::start(executable_path, app, review_id)?;
    let result = (|| {
        engine.configure(threads, hash_mb, &uci_options)?;
        let mut evaluations = vec![None; positions.len()];
        let mut evaluation_cache = HashMap::<ReviewEvaluationCacheKey, ReviewEvaluation>::new();
        let analysis_index_set = analysis_indices.iter().copied().collect::<HashSet<_>>();
        let analysis_order = review_position_order(positions.len(), reverse_analysis)
            .filter(|index| analysis_index_set.contains(index))
            .collect::<Vec<_>>();
        for (completed, index) in analysis_order.iter().copied().enumerate() {
            let position = &positions[index];
            if cancelled.load(Ordering::Relaxed) {
                return Err("Game review was cancelled.".to_owned());
            }
            let side_to_move = position
                .fen
                .split_whitespace()
                .nth(1)
                .ok_or_else(|| "A game position has no side-to-move field.".to_owned())?;
            let evaluation = cached_review_evaluation(
                &mut evaluation_cache,
                &position.fen,
                u16::from(depth),
                move_time_ms,
                || match terminal_position_score(&position.fen)? {
                    Some(score) => Ok(ReviewEvaluation {
                        score,
                        best_move: None,
                        second_best_move: None,
                        second_score: None,
                        principal_variation: Vec::new(),
                        second_principal_variation: Vec::new(),
                        depth: 0,
                        score_stable: Some(true),
                        nodes: None,
                    }),
                    None => engine.evaluate(
                        &position.fen,
                        side_to_move,
                        depth,
                        move_time_ms,
                        None,
                        cancelled,
                    ),
                },
            )?;
            evaluations[index] = Some(evaluation);
            progress
                .send(GameReviewProgress {
                    completed_positions: completed + 1,
                    total_positions: analysis_order.len(),
                })
                .map_err(|error| format!("Could not report game review progress: {error}"))?;
        }

        let verification_depth = depth.saturating_add(4).min(64);
        if verification_depth > depth {
            let verification_indices = verification_position_indices(
                positions,
                &evaluations,
                &material_sacrifices,
                u16::from(verification_depth),
                MAX_REVIEW_VERIFICATION_POSITIONS,
            );
            let total_positions = analysis_order.len() + verification_indices.len();
            if !verification_indices.is_empty() {
                progress
                    .send(GameReviewProgress {
                        completed_positions: analysis_order.len(),
                        total_positions,
                    })
                    .map_err(|error| format!("Could not report game review progress: {error}"))?;
            }
            for (offset, index) in verification_indices.into_iter().enumerate() {
                if cancelled.load(Ordering::Relaxed) {
                    return Err("Game review was cancelled.".to_owned());
                }
                let position = &positions[index];
                let side_to_move = position
                    .fen
                    .split_whitespace()
                    .nth(1)
                    .ok_or_else(|| "A game position has no side-to-move field.".to_owned())?;
                let evaluation = cached_review_evaluation(
                    &mut evaluation_cache,
                    &position.fen,
                    u16::from(verification_depth),
                    move_time_ms,
                    || match terminal_position_score(&position.fen)? {
                        Some(score) => Ok(ReviewEvaluation {
                            score,
                            best_move: None,
                            second_best_move: None,
                            second_score: None,
                            principal_variation: Vec::new(),
                            second_principal_variation: Vec::new(),
                            depth: 0,
                            score_stable: Some(true),
                            nodes: None,
                        }),
                        None => engine.evaluate(
                            &position.fen,
                            side_to_move,
                            verification_depth,
                            move_time_ms,
                            Some(MAX_REVIEW_VERIFICATION_NODES),
                            cancelled,
                        ),
                    },
                )?;
                evaluations[index] = Some(evaluation);
                progress
                    .send(GameReviewProgress {
                        completed_positions: analysis_order.len() + offset + 1,
                        total_positions,
                    })
                    .map_err(|error| format!("Could not report game review progress: {error}"))?;
            }
        }

        positions
            .iter()
            .enumerate()
            .skip(1)
            .map(|(index, position)| {
                if position.book_move {
                    return Ok(book_reviewed_move(position));
                }
                let side = position.side.as_deref().unwrap_or_default();
                let before = evaluations[index - 1]
                    .as_ref()
                    .ok_or_else(|| "A game position was not reviewed.".to_owned())?;
                let after = evaluations[index]
                    .as_ref()
                    .ok_or_else(|| "A game position was not reviewed.".to_owned())?;
                let mover_before = before.score.for_mover(side);
                let mover_after = after.score.for_mover(side);
                let win_percentage_loss = win_percentage_loss(mover_before, mover_after);
                let move_accuracy = move_accuracy_from_win_percentage_loss(win_percentage_loss)
                    .ok_or_else(|| "A reviewed move has an invalid win-chance loss.".to_owned())?;
                let loss = centipawn_loss(mover_before, mover_after);
                let played_move = position
                    .uci
                    .as_deref()
                    .ok_or_else(|| "A reviewed move has no UCI notation.".to_owned())?;
                let best_move = before.best_move.as_deref().ok_or_else(|| {
                    "The engine found no legal move before a played move.".to_owned()
                })?;
                let classification = classify_reviewed_move_with_capture(MoveClassificationInput {
                    before: before.score,
                    after: after.score,
                    best_move,
                    second_best_move: before.second_best_move.as_deref(),
                    second_score: before.second_score,
                    played_move,
                    material_sacrifice: material_sacrifices[index],
                    is_capture: capture_moves[index],
                    side,
                });
                Ok(ReviewedMove {
                    node_id: position
                        .node_id
                        .clone()
                        .ok_or_else(|| "A reviewed move has no board position.".to_owned())?,
                    move_number: position
                        .move_number
                        .ok_or_else(|| "A reviewed move has no move number.".to_owned())?,
                    side: side.to_owned(),
                    san: position
                        .san
                        .clone()
                        .ok_or_else(|| "A reviewed move has no notation.".to_owned())?,
                    played_move: played_move.to_owned(),
                    best_move: Some(best_move.to_owned()),
                    centipawn_loss: loss,
                    before_evaluation: Some(before.score.display_centipawns()),
                    after_evaluation: Some(after.score.display_centipawns()),
                    before_mate: before.score.mate_distance(),
                    after_mate: after.score.mate_distance(),
                    before_nodes: before.nodes,
                    after_nodes: after.nodes,
                    win_percentage_loss: Some(win_percentage_loss),
                    move_accuracy: Some(move_accuracy),
                    best_continuation: if show_variations {
                        before.principal_variation.clone()
                    } else {
                        Vec::new()
                    },
                    alternative_continuation: if show_variations {
                        before.second_principal_variation.clone()
                    } else {
                        Vec::new()
                    },
                    classification,
                    is_complex_position: is_complex_review_position(
                        before,
                        side,
                        material_sacrifices[index],
                    ),
                })
            })
            .collect()
    })();
    result
}

fn book_reviewed_move(position: &ReviewPosition) -> ReviewedMove {
    ReviewedMove {
        node_id: position.node_id.clone().unwrap_or_default(),
        move_number: position.move_number.unwrap_or_default(),
        side: position.side.clone().unwrap_or_default(),
        san: position.san.clone().unwrap_or_default(),
        played_move: position.uci.clone().unwrap_or_default(),
        best_move: None,
        centipawn_loss: None,
        before_evaluation: None,
        after_evaluation: None,
        before_mate: None,
        after_mate: None,
        before_nodes: None,
        after_nodes: None,
        win_percentage_loss: None,
        move_accuracy: None,
        best_continuation: Vec::new(),
        alternative_continuation: Vec::new(),
        classification: "book".to_owned(),
        is_complex_position: false,
    }
}

fn required_review_position_indices(positions: &[ReviewPosition]) -> Vec<usize> {
    let mut required = std::collections::BTreeSet::new();
    for (index, position) in positions.iter().enumerate().skip(1) {
        if !position.book_move {
            required.insert(index - 1);
            required.insert(index);
        }
    }
    required.into_iter().collect()
}

fn is_complex_review_position(
    before: &ReviewEvaluation,
    side: &str,
    material_sacrifice: bool,
) -> bool {
    if material_sacrifice || before.score_stable == Some(false) {
        return true;
    }
    before.second_score.is_some_and(|alternative| {
        (before.score.for_mover(side).win_percentage()
            - alternative.for_mover(side).win_percentage())
        .abs()
            <= 6.0
    })
}

fn review_evaluation_cache_key(
    fen: &str,
    depth: u16,
    move_time_ms: Option<u16>,
) -> ReviewEvaluationCacheKey {
    // Keep every FEN field (including move counters) to avoid reusing scores across draw states.
    // The cache is scoped to one configured review, so depth and time complete its search identity.
    (
        fen.split_whitespace().collect::<Vec<_>>().join(" "),
        depth,
        move_time_ms,
    )
}

fn cached_review_evaluation(
    cache: &mut HashMap<ReviewEvaluationCacheKey, ReviewEvaluation>,
    fen: &str,
    depth: u16,
    move_time_ms: Option<u16>,
    evaluate: impl FnOnce() -> Result<ReviewEvaluation, String>,
) -> Result<ReviewEvaluation, String> {
    let key = review_evaluation_cache_key(fen, depth, move_time_ms);
    if let Some(cached) = cache.get(&key) {
        return Ok(cached.clone());
    }

    // Cache only successful results; engine errors must remain visible to the caller.
    let evaluation = evaluate()?;
    cache.insert(key, evaluation.clone());
    Ok(evaluation)
}

fn review_position_order(
    position_count: usize,
    reverse_analysis: bool,
) -> Box<dyn Iterator<Item = usize>> {
    if reverse_analysis {
        Box::new((0..position_count).rev())
    } else {
        Box::new(0..position_count)
    }
}

fn review_move_features(positions: &[ReviewPosition]) -> Result<(Vec<bool>, Vec<bool>), String> {
    let mut sacrifices = vec![false; positions.len()];
    let mut captures = vec![false; positions.len()];
    for (index, position) in positions.iter().enumerate().skip(1) {
        if position.book_move {
            continue;
        }
        let before_fen = &positions[index - 1].fen;
        let uci_text = position
            .uci
            .as_deref()
            .ok_or_else(|| "A reviewed move has no UCI notation.".to_owned())?;
        (sacrifices[index], captures[index]) = move_features(before_fen, uci_text)?;
    }
    Ok((sacrifices, captures))
}

fn verification_position_indices(
    positions: &[ReviewPosition],
    evaluations: &[Option<ReviewEvaluation>],
    material_sacrifices: &[bool],
    verification_depth: u16,
    limit: usize,
) -> Vec<usize> {
    if limit == 0 {
        return Vec::new();
    }

    let mut candidates = Vec::new();
    for (index, position) in positions.iter().enumerate().skip(1) {
        let (Some(before), Some(after), Some(side)) = (
            evaluations.get(index - 1).and_then(Option::as_ref),
            evaluations.get(index).and_then(Option::as_ref),
            position.side.as_deref(),
        ) else {
            continue;
        };
        if !matches!(side, "w" | "b") {
            continue;
        }
        if position.book_move {
            continue;
        }
        let mover_before = before.score.for_mover(side);
        let mover_after = after.score.for_mover(side);
        let loss = centipawn_loss(mover_before, mover_after).unwrap_or_default();
        let win_percentage_loss = win_percentage_loss(mover_before, mover_after);
        let has_mate = matches!(before.score, ReviewScore::Mate(_))
            || matches!(after.score, ReviewScore::Mate(_));
        let score_stable = before.score_stable == Some(true) && after.score_stable == Some(true);
        let material_sacrifice = material_sacrifices[index];
        if !has_mate
            && !material_sacrifice
            && score_stable
            && loss < 75
            && win_percentage_loss < 5.0
        {
            continue;
        }
        let priority = if has_mate || loss >= 300 || win_percentage_loss >= 20.0 {
            3
        } else if material_sacrifice || loss >= 150 || win_percentage_loss >= 10.0 {
            2
        } else {
            1
        };
        candidates.push((priority, loss, index));
    }

    candidates.sort_by(|left, right| right.cmp(left));
    let mut selected = Vec::new();
    let mut seen_fens = std::collections::HashSet::new();
    for (_, _, move_index) in candidates {
        for index in [move_index - 1, move_index] {
            if evaluations[index]
                .as_ref()
                .is_some_and(|evaluation| evaluation.depth >= verification_depth)
            {
                continue;
            }
            if seen_fens.insert(positions[index].fen.as_str()) {
                selected.push(index);
                if selected.len() == limit {
                    return selected;
                }
            }
        }
    }
    selected
}

fn validate_review_request(
    positions: &[ReviewPosition],
    depth: u8,
    threads: u8,
    hash_mb: u16,
    move_time_ms: Option<u16>,
) -> Result<(), String> {
    if !(1..=64).contains(&depth) {
        return Err("Game review depth must be between 1 and 64.".to_owned());
    }
    if !(1..=64).contains(&threads) {
        return Err("Game review threads must be between 1 and 64.".to_owned());
    }
    if !(16..=4096).contains(&hash_mb) {
        return Err("Game review hash must be between 16 and 4096 MB.".to_owned());
    }
    if move_time_ms.is_some_and(|value| !(1..=60000).contains(&value)) {
        return Err("Game review time per position must be between 1 and 60000 ms.".to_owned());
    }
    if positions.len() < 2 {
        return Err("Add at least one move before reviewing this game.".to_owned());
    }
    if positions.len() > MAX_REVIEW_PLIES + 1 {
        return Err(format!(
            "Game review is limited to {MAX_REVIEW_PLIES} plies."
        ));
    }
    let mut parsed_positions = Vec::with_capacity(positions.len());
    for (index, position) in positions.iter().enumerate() {
        let fen = Fen::from_ascii(position.fen.as_bytes())
            .map_err(|_| format!("Position {} has an invalid FEN.", index + 1))?;
        let parsed: Chess = fen
            .into_position(CastlingMode::Chess960)
            .map_err(|_| format!("Position {} has an illegal FEN.", index + 1))?;
        parsed_positions.push(parsed);
        match index {
            0 if position.node_id.is_some()
                || position.san.is_some()
                || position.uci.is_some()
                || position.side.is_some()
                || position.move_number.is_some()
                || position.book_move =>
            {
                return Err("The starting position must not contain a move.".to_owned());
            }
            0 => {}
            _ => {
                let side = position.side.as_deref().unwrap_or_default();
                let previous_side = positions[index - 1].fen.split_whitespace().nth(1);
                if position.node_id.as_deref().unwrap_or_default().is_empty()
                    || position.san.as_deref().unwrap_or_default().is_empty()
                    || !valid_uci_move(position.uci.as_deref().unwrap_or_default())
                    || !matches!(side, "w" | "b")
                    || position.move_number.unwrap_or_default() == 0
                    || previous_side != Some(side)
                {
                    return Err(format!("Move {} has invalid review data.", index));
                }
            }
        }
    }
    for (index, position) in positions.iter().enumerate().skip(1) {
        let uci = UciMove::from_ascii(position.uci.as_deref().unwrap_or_default().as_bytes())
            .map_err(|_| format!("Move {} has invalid UCI notation.", index))?;
        let chess_move = uci
            .to_move(&parsed_positions[index - 1])
            .map_err(|_| format!("Move {} is illegal in its starting position.", index))?;
        let resulting_position = parsed_positions[index - 1]
            .clone()
            .play(chess_move)
            .map_err(|_| format!("Move {} is illegal in its starting position.", index))?;
        if resulting_position != parsed_positions[index] {
            return Err(format!(
                "Move {} does not lead to the supplied next position.",
                index
            ));
        }
    }
    Ok(())
}

fn valid_uci_move(value: &str) -> bool {
    let bytes = value.as_bytes();
    matches!(bytes.len(), 4 | 5)
        && (b'a'..=b'h').contains(&bytes[0])
        && (b'1'..=b'8').contains(&bytes[1])
        && (b'a'..=b'h').contains(&bytes[2])
        && (b'1'..=b'8').contains(&bytes[3])
        && (bytes.len() == 4 || matches!(bytes[4], b'q' | b'r' | b'b' | b'n'))
}

fn is_material_sacrifice_on_position(position: &Chess, chess_move: Move) -> Result<bool, String> {
    let from_square = chess_move
        .from()
        .ok_or_else(|| "A sacrifice candidate has no source square.".to_owned())?;
    let target_square = chess_move.to();
    let moved_piece = position
        .board()
        .piece_at(from_square)
        .ok_or_else(|| "A sacrifice candidate has no piece on its source square.".to_owned())?;
    if moved_piece.role == Role::King {
        return Ok(false);
    }

    let mover = position.turn();
    let before_balance = material_balance(position, mover);
    let after_move = position
        .clone()
        .play(chess_move)
        .map_err(|error| format!("Could not apply a sacrifice candidate: {error}"))?;

    for reply in after_move.legal_moves() {
        if reply.to() != target_square {
            continue;
        }
        let after_capture = after_move
            .clone()
            .play(reply)
            .map_err(|error| format!("Could not apply a sacrifice response: {error}"))?;
        let mut best_recovery = material_balance(&after_capture, mover);
        for recapture in after_capture.legal_moves() {
            if recapture.to() != target_square {
                continue;
            }
            let after_recapture = after_capture
                .clone()
                .play(recapture)
                .map_err(|error| format!("Could not apply a sacrifice recapture: {error}"))?;
            best_recovery = best_recovery.max(material_balance(&after_recapture, mover));
        }

        if before_balance - best_recovery >= 200 {
            return Ok(true);
        }
    }
    Ok(false)
}

fn is_capture_at_position(
    position: &Chess,
    target_square: Square,
    target_square_text: &str,
    en_passant_square: Option<&str>,
) -> bool {
    position.board().piece_at(target_square).is_some()
        || en_passant_square == Some(target_square_text)
}

fn move_features(before_fen: &str, uci_text: &str) -> Result<(bool, bool), String> {
    let en_passant_square = before_fen.split_whitespace().nth(3);
    let parsed_fen = Fen::from_ascii(before_fen.as_bytes())
        .map_err(|error| format!("Could not parse a move's starting position: {error}"))?;
    let before: Chess = parsed_fen
        .into_position(CastlingMode::Chess960)
        .map_err(|error| format!("Could not load a move's starting position: {error}"))?;
    let target_square_text = uci_text
        .get(2..4)
        .ok_or_else(|| "A move has an invalid destination.".to_owned())?;
    let uci = UciMove::from_ascii(uci_text.as_bytes())
        .map_err(|error| format!("Could not parse a move: {error}"))?;
    let chess_move = uci
        .to_move(&before)
        .map_err(|error| format!("Could not validate a move: {error}"))?;
    let is_capture = is_capture_at_position(
        &before,
        chess_move.to(),
        target_square_text,
        en_passant_square,
    );
    let is_sacrifice = is_material_sacrifice_on_position(&before, chess_move)?;
    Ok((is_sacrifice, is_capture))
}

fn material_balance(position: &Chess, perspective: Color) -> i32 {
    // Material balance detects net losses after captures and recaptures, not just the moved piece.
    Square::ALL
        .iter()
        .filter_map(|square| position.board().piece_at(*square))
        .map(|piece| {
            let value = match piece.role {
                Role::Pawn => 100,
                Role::Knight | Role::Bishop => 300,
                Role::Rook => 500,
                Role::Queen => 900,
                Role::King => 0,
            };
            if piece.color == perspective {
                value
            } else {
                -value
            }
        })
        .sum()
}

fn terminal_position_score(fen: &str) -> Result<Option<ReviewScore>, String> {
    let fen = Fen::from_ascii(fen.as_bytes())
        .map_err(|error| format!("Could not parse a game position: {error}"))?;
    let position: Chess = fen
        .into_position(CastlingMode::Chess960)
        .map_err(|error| format!("Could not load a game position: {error}"))?;
    if !position.legal_moves().is_empty() {
        return Ok(None);
    }
    if !position.is_check() {
        return Ok(Some(ReviewScore::Cp(0)));
    }
    Ok(Some(if position.turn() == Color::White {
        ReviewScore::Mate(-1)
    } else {
        ReviewScore::Mate(1)
    }))
}

fn classify_reviewed_move_with_capture(input: MoveClassificationInput<'_>) -> String {
    let MoveClassificationInput {
        before,
        after,
        best_move,
        second_best_move,
        second_score,
        played_move,
        material_sacrifice,
        is_capture,
        side,
    } = input;
    let mover_before = before.for_mover(side);
    let mover_after = after.for_mover(side);
    let win_percentage_loss = win_percentage_loss(mover_before, mover_after);
    let only_sound_move = second_score
        .is_some_and(|second| is_substantially_worse(mover_before, second.for_mover(side)));
    // A second MultiPV move is equally best only when its engine score exactly matches line 1.
    let is_best_move = played_move == best_move
        || (second_best_move == Some(played_move) && second_score == Some(before));
    let before_is_mate_win = matches!(mover_before, ReviewScore::Mate(value) if value > 0);
    let after_is_mate_win = matches!(mover_after, ReviewScore::Mate(value) if value > 0);
    let before_is_mate_loss = matches!(mover_before, ReviewScore::Mate(value) if value < 0);
    let after_is_mate_loss = matches!(mover_after, ReviewScore::Mate(value) if value < 0);
    let already_losing =
        before_is_mate_loss || matches!(mover_before, ReviewScore::Cp(value) if value <= -200);
    let already_winning = mover_before.win_percentage() >= 95.0;
    let critical_comeback = already_losing && mover_after.win_percentage() >= 45.0;
    let major_capture_swing =
        is_capture && mover_after.win_percentage() - mover_before.win_percentage() >= 15.0;
    let mate_distance_loss = match (mover_before, mover_after) {
        (ReviewScore::Mate(before), ReviewScore::Mate(after)) if before > 0 && after > 0 => {
            Some(after.saturating_sub(before))
        }
        (ReviewScore::Mate(before), ReviewScore::Mate(after)) if before < 0 && after < 0 => Some(
            before
                .saturating_abs()
                .saturating_sub(after.saturating_abs()),
        ),
        _ => None,
    };

    // A forced mate lost on the played move outweighs a conflicting best-move/PV report.
    if before_is_mate_win && !after_is_mate_win {
        "miss".to_owned()
    } else if after_is_mate_loss && !before_is_mate_loss {
        "blunder".to_owned()
    // Brilliant and Great labels require a sound top move and a meaningful position context.
    } else if is_best_move
        && material_sacrifice
        && win_percentage_loss <= 5.0
        && mover_after.win_percentage() >= 40.0
        && !already_losing
        && !already_winning
    {
        "brilliant".to_owned()
    } else if is_best_move
        && only_sound_move
        && win_percentage_loss <= 5.0
        && mover_after.win_percentage() >= 40.0
        && (!is_capture || major_capture_swing)
        && !already_winning
        && (!already_losing || critical_comeback)
    {
        "great".to_owned()
    } else if is_best_move {
        "best".to_owned()
    } else if same_decisive_outcome(mover_before, mover_after) {
        "good".to_owned()
    } else if let Some(distance_loss) = mate_distance_loss.filter(|loss| *loss > 0) {
        if distance_loss >= 6 {
            "blunder".to_owned()
        } else if distance_loss >= 3 {
            "mistake".to_owned()
        } else if distance_loss >= 2 {
            "inaccuracy".to_owned()
        } else {
            "good".to_owned()
        }
    } else if mover_before.win_percentage() >= 70.0
        && mover_after.win_percentage() >= 42.0
        && mover_after.win_percentage() < 70.0
        && win_percentage_loss >= 10.0
    {
        "miss".to_owned()
    } else if win_percentage_loss >= 20.0 {
        "blunder".to_owned()
    } else if win_percentage_loss >= 10.0 {
        "mistake".to_owned()
    } else if win_percentage_loss >= 5.0 {
        "inaccuracy".to_owned()
    } else if win_percentage_loss >= 2.0 {
        "good".to_owned()
    } else {
        "excellent".to_owned()
    }
}

fn same_decisive_outcome(before: ReviewScore, after: ReviewScore) -> bool {
    let before_win_chance = before.win_percentage();
    let after_win_chance = after.win_percentage();
    (before_win_chance >= 90.0 && after_win_chance >= 90.0)
        || (before_win_chance <= 10.0 && after_win_chance <= 10.0)
}

fn centipawn_loss(before: ReviewScore, after: ReviewScore) -> Option<i32> {
    match (before, after) {
        (ReviewScore::Cp(before), ReviewScore::Cp(after)) => {
            Some(before.saturating_sub(after).clamp(0, 3_000))
        }
        _ => None,
    }
}

fn is_substantially_worse(best: ReviewScore, alternative: ReviewScore) -> bool {
    match (best, alternative) {
        (ReviewScore::Mate(best), ReviewScore::Mate(alternative))
            if best > 0 && alternative > 0 =>
        {
            alternative.saturating_sub(best) >= 2
        }
        (ReviewScore::Mate(best), ReviewScore::Mate(alternative))
            if best < 0 && alternative < 0 =>
        {
            best.saturating_abs()
                .saturating_sub(alternative.saturating_abs())
                >= 2
        }
        _ => best.win_percentage() - alternative.win_percentage() >= 15.0,
    }
}

fn classify_live_move(input: LiveMoveClassification) -> Result<Option<(String, String)>, String> {
    let Some(before) = input.before else {
        return Ok(None);
    };
    let Some(after) = input.after else {
        return Ok(None);
    };
    let Some(best_move) = before.best_move.as_deref() else {
        return Ok(None);
    };
    let (material_sacrifice, is_capture) = move_features(&input.before_fen, &input.played_move)?;
    Ok(Some((
        input.node_id,
        classify_reviewed_move_with_capture(MoveClassificationInput {
            before: before.score,
            after: after.score,
            best_move,
            second_best_move: before.second_best_move.as_deref(),
            second_score: before.second_score,
            played_move: &input.played_move,
            material_sacrifice,
            is_capture,
            side: &input.side,
        }),
    )))
}
