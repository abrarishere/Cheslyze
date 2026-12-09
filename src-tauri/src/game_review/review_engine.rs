use crate::engine::{
    emit_engine_debug, parse_uci_option_line, validate_custom_uci_options_for_specs, UciOptionSpec,
    UciOptionValue,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    io::{BufRead, BufReader, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, RecvTimeoutError},
    },
    thread,
    time::{Duration, Instant},
};
use tauri::AppHandle;

const SEARCH_TIMEOUT: Duration = Duration::from_secs(60);
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
// Ignore small depth-to-depth score noise, but don't treat a half-pawn swing as stable.
const STABLE_SCORE_CP_DELTA: i32 = 50;
// Keep win chance consistent with review classification; mate outcomes remain categorical.
const WIN_CHANCE_SLOPE: f64 = 0.00368208;
// Per-move accuracy is clamp(103.1668 * exp(-0.04354 * loss) - 2.1669, 0, 100).
const ACCURACY_CURVE_SCALE: f64 = 103.1668;
const ACCURACY_CURVE_DECAY: f64 = 0.04354;
const ACCURACY_CURVE_OFFSET: f64 = 2.1669;

pub(super) struct UciReviewEngine {
    child: Child,
    stdin: ChildStdin,
    output: Receiver<String>,
    app: Option<AppHandle>,
    review_id: String,
}

// Keeping mates distinct prevents fake centipawn values from skewing review scores.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(tag = "kind", content = "value", rename_all = "lowercase")]
pub(super) enum ReviewScore {
    Cp(i32),
    Mate(i32),
}

impl ReviewScore {
    fn for_white(self, side_to_move: &str) -> Self {
        if side_to_move == "w" {
            self
        } else {
            self.negated()
        }
    }

    pub(super) fn for_mover(self, side: &str) -> Self {
        if side == "w" {
            self
        } else {
            self.negated()
        }
    }

    fn negated(self) -> Self {
        match self {
            Self::Cp(value) => Self::Cp(value.saturating_neg()),
            Self::Mate(value) => Self::Mate(value.saturating_neg()),
        }
    }

    pub(super) fn win_percentage(self) -> f64 {
        match self {
            Self::Cp(value) => win_percentage(value),
            Self::Mate(value) if value > 0 => 100.0,
            Self::Mate(value) if value < 0 => 0.0,
            Self::Mate(_) => 50.0,
        }
    }

    pub(super) fn display_centipawns(self) -> i32 {
        match self {
            Self::Cp(value) => value,
            Self::Mate(0) => 0,
            Self::Mate(value) => {
                let magnitude = 30_000_i32.saturating_sub(value.unsigned_abs().min(1_000) as i32);
                if value >= 0 {
                    magnitude
                } else {
                    -magnitude
                }
            }
        }
    }

    pub(super) fn mate_distance(self) -> Option<i32> {
        match self {
            Self::Mate(value) => Some(value),
            Self::Cp(_) => None,
        }
    }
}

pub(super) fn win_percentage_loss(before: ReviewScore, after: ReviewScore) -> f64 {
    if matches!(before, ReviewScore::Mate(value) if value > 0)
        && !matches!(after, ReviewScore::Mate(value) if value > 0)
    {
        return 100.0;
    }
    (before.win_percentage() - after.win_percentage()).max(0.0)
}

pub(super) fn move_accuracy_from_win_percentage_loss(loss: f64) -> Option<f64> {
    if !loss.is_finite() {
        return None;
    }
    let bounded_loss = loss.clamp(0.0, 100.0);
    Some(
        (ACCURACY_CURVE_SCALE * (-ACCURACY_CURVE_DECAY * bounded_loss).exp()
            - ACCURACY_CURVE_OFFSET)
            .clamp(0.0, 100.0),
    )
}

fn win_percentage(centipawns: i32) -> f64 {
    let score = centipawns.clamp(-30_000, 30_000) as f64;
    100.0 / (1.0 + (-WIN_CHANCE_SLOPE * score).exp())
}

#[derive(Clone, Debug)]
pub(super) struct ReviewEvaluation {
    pub score: ReviewScore,
    pub best_move: Option<String>,
    // Keep MultiPV's second move with its score so equal engine choices can be recognized.
    pub second_best_move: Option<String>,
    pub second_score: Option<ReviewScore>,
    pub principal_variation: Vec<String>,
    // Keep a short alternative line so the UI can show the engine's next choice.
    pub second_principal_variation: Vec<String>,
    pub depth: u16,
    // None means the engine did not provide two depths to compare.
    pub score_stable: Option<bool>,
    // Preserve the UCI-reported count so review results can show actual search effort.
    pub nodes: Option<u64>,
}

impl UciReviewEngine {
    pub(super) fn start(
        executable_path: &str,
        app: AppHandle,
        review_id: &str,
    ) -> Result<Self, String> {
        Self::start_inner(executable_path, Some(app), review_id)
    }

    fn start_inner(
        executable_path: &str,
        app: Option<AppHandle>,
        review_id: &str,
    ) -> Result<Self, String> {
        let path = Path::new(executable_path.trim());
        if path.as_os_str().is_empty() {
            return Err("Select a local UCI engine before reviewing a game.".to_owned());
        }
        let metadata = std::fs::metadata(path).map_err(|error| {
            format!(
                "The review engine \"{}\" could not be accessed: {error}",
                path.display()
            )
        })?;
        if !metadata.is_file() {
            return Err(format!(
                "The review engine path \"{}\" is not a file.",
                path.display()
            ));
        }

        let mut command = Command::new(path);
        if let Some(directory) = path.parent().filter(|value| !value.as_os_str().is_empty()) {
            command.current_dir(directory);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| format!("Could not start the review engine: {error}"))?;
        let stdin = match child.stdin.take() {
            Some(stdin) => stdin,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("The review engine did not provide standard input.".to_owned());
            }
        };
        let stdout = match child.stdout.take() {
            Some(stdout) => stdout,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("The review engine did not provide standard output.".to_owned());
            }
        };
        let (sender, output) = mpsc::channel();
        if let Err(error) = thread::Builder::new()
            .name("game-review-engine-output".to_owned())
            .spawn(move || {
                for result in BufReader::new(stdout).lines() {
                    match result {
                        Ok(line) => {
                            if sender.send(line).is_err() {
                                return;
                            }
                        }
                        _ => return,
                    }
                }
            })
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!(
                "Could not start the review engine output reader: {error}"
            ));
        }

        Ok(Self {
            child,
            stdin,
            output,
            app,
            review_id: review_id.to_owned(),
        })
    }

    pub(super) fn configure(
        &mut self,
        threads: u8,
        hash_mb: u16,
        options: &[UciOptionValue],
    ) -> Result<(), String> {
        self.send("uci")?;
        let handshake = self.wait_for("uciok", HANDSHAKE_TIMEOUT)?;
        let supported_options = handshake
            .iter()
            .filter_map(|line| parse_uci_option_line(line))
            .map(|option| (option.name.clone(), option))
            .collect::<HashMap<String, UciOptionSpec>>();
        validate_custom_uci_options_for_specs(options, &supported_options)?;
        for command in review_option_commands(&supported_options, threads, hash_mb, options) {
            self.send(&command)?;
        }
        self.send("isready")?;
        self.wait_for("readyok", HANDSHAKE_TIMEOUT).map(|_| ())
    }

    pub(super) fn evaluate(
        &mut self,
        fen: &str,
        side_to_move: &str,
        depth: u8,
        move_time_ms: Option<u16>,
        node_limit: Option<u64>,
        cancelled: &AtomicBool,
    ) -> Result<ReviewEvaluation, String> {
        self.send(&format!("position fen {fen}"))?;
        self.send(&review_go_command(depth, move_time_ms, node_limit))?;

        let deadline = Instant::now() + SEARCH_TIMEOUT;
        let mut lines_by_depth = BTreeMap::<u16, HashMap<u16, ParsedReviewLine>>::new();
        loop {
            if cancelled.load(Ordering::Relaxed) {
                self.send("stop")?;
                let _ = self.wait_for("bestmove", Duration::from_secs(2));
                return Err("Game review was cancelled.".to_owned());
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                self.send("stop")?;
                return Err("The review engine timed out on a position.".to_owned());
            }
            match self
                .output
                .recv_timeout(remaining.min(Duration::from_millis(100)))
            {
                Ok(line) => {
                    if !line.starts_with("info ") {
                        self.emit_debug("in", &line);
                    }
                    if line.starts_with("info ") {
                        if let Some((depth, multi_pv, line)) =
                            parse_review_score(&line, side_to_move)
                        {
                            lines_by_depth
                                .entry(depth)
                                .or_default()
                                .insert(multi_pv, line);
                        }
                    } else if line.starts_with("bestmove ") {
                        let best_move = line
                            .split_whitespace()
                            .nth(1)
                            .filter(|value| *value != "(none)" && *value != "0000")
                            .map(str::to_owned);
                        let (depth, lines) = lines_by_depth
                            .iter()
                            .rev()
                            .find(|(_, lines)| lines.contains_key(&1))
                            .ok_or_else(|| {
                                "The review engine returned no evaluation score.".to_owned()
                            })?;
                        let main_line = lines.get(&1).ok_or_else(|| {
                            "The review engine returned no primary-line score.".to_owned()
                        })?;
                        let second_line = lines.get(&2);
                        let score_stable = lines_by_depth
                            .range(..*depth)
                            .rev()
                            .find_map(|(_, depth_lines)| depth_lines.get(&1))
                            .map(|previous| review_evaluation_is_stable(previous, main_line));
                        return Ok(ReviewEvaluation {
                            score: main_line.score,
                            best_move,
                            second_best_move: second_line.and_then(|line| line.pv.first().cloned()),
                            second_score: second_line.map(|line| line.score),
                            principal_variation: main_line.pv.clone(),
                            second_principal_variation: second_line
                                .map(|line| line.pv.iter().take(12).cloned().collect())
                                .unwrap_or_default(),
                            depth: *depth,
                            score_stable,
                            nodes: main_line.nodes,
                        });
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => {
                    return Err("The review engine closed its output unexpectedly.".to_owned());
                }
            }
        }
    }

    fn send(&mut self, command: &str) -> Result<(), String> {
        writeln!(self.stdin, "{command}")
            .and_then(|()| self.stdin.flush())
            .map_err(|error| format!("Could not send a command to the review engine: {error}"))?;
        self.emit_debug("out", command);
        Ok(())
    }

    fn emit_debug(&self, direction: &str, line: &str) {
        if let Some(app) = &self.app {
            emit_engine_debug(app, &self.review_id, "review", direction, line);
        }
    }

    fn wait_for(&self, expected: &str, timeout: Duration) -> Result<Vec<String>, String> {
        let deadline = Instant::now() + timeout;
        let mut lines = Vec::new();
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(format!(
                    "The review engine did not respond with {expected}."
                ));
            }
            match self.output.recv_timeout(remaining) {
                Ok(line) => {
                    if !line.starts_with("info ") {
                        self.emit_debug("in", &line);
                    }
                    let found = line.split_whitespace().any(|token| token == expected);
                    lines.push(line);
                    if found {
                        return Ok(lines);
                    }
                }
                Err(RecvTimeoutError::Timeout) => {
                    return Err(format!(
                        "The review engine did not respond with {expected}."
                    ));
                }
                Err(RecvTimeoutError::Disconnected) => {
                    return Err("The review engine closed its output unexpectedly.".to_owned());
                }
            }
        }
    }
}

impl Drop for UciReviewEngine {
    fn drop(&mut self) {
        let _ = self.send("quit");
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn review_go_command(depth: u8, move_time_ms: Option<u16>, node_limit: Option<u64>) -> String {
    // UCI node limits bound only the optional deeper pass, without changing user-selected main searches.
    let mut command = format!("go depth {depth}");
    if let Some(milliseconds) = move_time_ms {
        command.push_str(&format!(" movetime {milliseconds}"));
    }
    if let Some(nodes) = node_limit {
        command.push_str(&format!(" nodes {nodes}"));
    }
    command
}

fn review_evaluation_is_stable(previous: &ParsedReviewLine, current: &ParsedReviewLine) -> bool {
    let same_best_move = previous
        .pv
        .first()
        .zip(current.pv.first())
        .is_some_and(|(previous_move, current_move)| previous_move == current_move);
    let similar_score = match (previous.score, current.score) {
        (ReviewScore::Cp(previous), ReviewScore::Cp(current)) => {
            previous.abs_diff(current) <= STABLE_SCORE_CP_DELTA as u32
        }
        (ReviewScore::Mate(previous), ReviewScore::Mate(current)) => {
            previous.signum() == current.signum() && previous.abs_diff(current) <= 1
        }
        _ => false,
    };
    same_best_move && similar_score
}

fn review_option_commands(
    supported_options: &HashMap<String, UciOptionSpec>,
    threads: u8,
    hash_mb: u16,
    options: &[UciOptionValue],
) -> Vec<String> {
    let mut commands = Vec::new();

    for (name, requested) in [
        ("MultiPV", 2),
        ("Threads", i64::from(threads)),
        ("Hash", i64::from(hash_mb)),
    ] {
        if let Some(command) = spin_option_command(supported_options, name, requested) {
            commands.push(command);
        }
    }

    for option in options {
        if matches!(
            option.name.to_ascii_lowercase().as_str(),
            "threads" | "hash" | "multipv" | "syzygypath"
        ) {
            continue;
        }
        if let Some(advertised) = advertised_option_name(supported_options, &option.name) {
            commands.push(format!(
                "setoption name {advertised} value {}",
                option.value
            ));
        }
    }
    commands
}

fn spin_option_command(
    supported_options: &HashMap<String, UciOptionSpec>,
    name: &str,
    requested: i64,
) -> Option<String> {
    let (advertised, spec) = supported_options
        .iter()
        .find(|(candidate, _)| candidate.eq_ignore_ascii_case(name))?;
    if !spec.kind.eq_ignore_ascii_case("spin")
        || spec
            .min
            .zip(spec.max)
            .is_some_and(|(minimum, maximum)| minimum > maximum)
    {
        return None;
    }

    let value = requested
        .max(spec.min.unwrap_or(i64::MIN))
        .min(spec.max.unwrap_or(i64::MAX));
    Some(format!("setoption name {advertised} value {value}"))
}

fn advertised_option_name<'a>(
    supported_options: &'a HashMap<String, UciOptionSpec>,
    name: &str,
) -> Option<&'a str> {
    supported_options
        .keys()
        .find(|candidate| candidate.eq_ignore_ascii_case(name))
        .map(String::as_str)
}

#[derive(Debug, PartialEq, Eq)]
struct ParsedReviewLine {
    score: ReviewScore,
    pv: Vec<String>,
    // Engines may omit this UCI field, so callers must tolerate None.
    nodes: Option<u64>,
}

fn parse_review_score(line: &str, side_to_move: &str) -> Option<(u16, u16, ParsedReviewLine)> {
    let tokens = line.split_whitespace().collect::<Vec<_>>();
    let depth = tokens.windows(2).find(|window| window[0] == "depth")?[1]
        .parse::<u16>()
        .ok()?;
    let multi_pv = tokens
        .windows(2)
        .find(|window| window[0] == "multipv")
        .map_or(Some(1), |window| window[1].parse::<u16>().ok())?;
    let score = tokens.windows(3).find(|window| window[0] == "score")?;
    let value = score[2].parse::<i32>().ok()?;
    let score = match score[1] {
        "cp" => ReviewScore::Cp(value),
        "mate" => ReviewScore::Mate(value),
        _ => return None,
    };
    let white_score = score.for_white(side_to_move);
    let pv = tokens
        .iter()
        .position(|token| *token == "pv")
        .map(|index| {
            tokens[index + 1..]
                .iter()
                .take_while(|move_token| is_uci_move(move_token))
                .map(|move_token| (*move_token).to_owned())
                .collect()
        })
        .unwrap_or_default();
    let nodes = tokens
        .windows(2)
        .find(|window| window[0] == "nodes")
        .and_then(|window| window[1].parse::<u64>().ok());
    Some((
        depth,
        multi_pv,
        ParsedReviewLine {
            score: white_score,
            pv,
            nodes,
        },
    ))
}

fn is_uci_move(value: &&str) -> bool {
    let bytes = value.as_bytes();
    matches!(bytes.len(), 4 | 5)
        && (b'a'..=b'h').contains(&bytes[0])
        && (b'1'..=b'8').contains(&bytes[1])
        && (b'a'..=b'h').contains(&bytes[2])
        && (b'1'..=b'8').contains(&bytes[3])
        && (bytes.len() == 4 || matches!(bytes[4], b'q' | b'r' | b'b' | b'n'))
}
