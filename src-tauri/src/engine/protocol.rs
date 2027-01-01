use std::{
    fs,
    path::{Path, PathBuf},
};

use super::{EngineAnalysisEvent, EngineScore};

pub(super) fn validate_engine_path(value: &str) -> Result<PathBuf, String> {
    let path = Path::new(value.trim());
    if path.as_os_str().is_empty() {
        return Err("Select a UCI engine executable first.".to_owned());
    }

    let metadata = fs::metadata(path).map_err(|error| {
        format!(
            "The UCI engine executable \"{}\" could not be accessed: {error}",
            path.display()
        )
    })?;
    if !metadata.is_file() {
        return Err(format!(
            "The UCI engine path \"{}\" is not a file.",
            path.display()
        ));
    }

    Ok(path.to_path_buf())
}

pub(super) fn validate_analysis_request(
    fen: &str,
    depth: u8,
    multi_pv: u8,
) -> Result<bool, String> {
    if fen.contains('\n') || fen.contains('\r') {
        return Err("The position must be a valid single-line FEN string.".to_owned());
    }

    let fields = fen.split_whitespace().collect::<Vec<_>>();
    if fields.len() != 6 {
        return Err("The position must include all six FEN fields.".to_owned());
    }

    let white_to_move = match fields[1] {
        "w" => true,
        "b" => false,
        _ => return Err("The FEN side-to-move field must be 'w' or 'b'.".to_owned()),
    };
    if depth == 0 {
        return Err("Analysis depth must be at least 1.".to_owned());
    }
    if multi_pv == 0 {
        return Err("Multi-PV must be at least 1.".to_owned());
    }

    Ok(white_to_move)
}

pub(super) fn validate_analysis_time(time_limit_ms: Option<u16>) -> Result<(), String> {
    if time_limit_ms.is_some_and(|value| value == 0) {
        return Err("Analysis time must be at least 1 ms.".to_owned());
    }
    Ok(())
}

pub(super) fn validate_engine_resources(threads: u8, hash_mb: u16) -> Result<(), String> {
    if !(1..=64).contains(&threads) {
        return Err("Engine threads must be between 1 and 64.".to_owned());
    }
    if !(16..=4096).contains(&hash_mb) {
        return Err("Engine hash must be between 16 and 4096 MB.".to_owned());
    }
    Ok(())
}

pub(super) fn parse_uci_info(
    line: &str,
    engine_id: &str,
    search_id: u64,
    white_to_move: bool,
) -> Option<EngineAnalysisEvent> {
    let tokens = line
        .strip_prefix("info ")?
        .split_whitespace()
        .collect::<Vec<_>>();
    let value_after = |key: &str| {
        tokens
            .windows(2)
            .find(|window| window[0] == key)
            .map(|window| window[1])
    };
    let depth = value_after("depth").and_then(|value| value.parse::<u16>().ok());
    let nps = value_after("nps").and_then(|value| value.parse::<u64>().ok());
    let multi_pv = Some(
        value_after("multipv")
            .and_then(|value| value.parse::<u8>().ok())
            .unwrap_or(1),
    );
    let score = tokens
        .windows(3)
        .find(|window| window[0] == "score")
        .and_then(|window| {
            let value = window[2].parse::<i32>().ok()?;
            let value = if white_to_move {
                value
            } else {
                value.saturating_neg()
            };
            match window[1] {
                "cp" => Some(EngineScore::Cp(value)),
                "mate" => Some(EngineScore::Mate(value)),
                _ => None,
            }
        });
    let pv = tokens
        .iter()
        .position(|token| *token == "pv")
        .map(|index| {
            tokens[index + 1..]
                .iter()
                .map(|move_text| (*move_text).to_owned())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    if depth.is_none() && score.is_none() && pv.is_empty() {
        return None;
    }

    Some(EngineAnalysisEvent {
        engine_id: engine_id.to_owned(),
        search_id,
        depth,
        nps,
        multi_pv,
        score,
        pv,
        best_move: None,
    })
}
