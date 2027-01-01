use std::{
    collections::{BTreeMap, HashMap},
    io::{BufRead, BufReader, Write},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc::{Receiver, RecvTimeoutError},
        Arc, Condvar, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

mod config;
mod protocol;

pub use config::{UciOptionSpec, UciOptionValue};
use protocol::{
    parse_uci_info, validate_analysis_request, validate_analysis_time, validate_engine_path,
    validate_engine_resources,
};

const ENGINE_STATUS_EVENT: &str = "engine-status";
const ENGINE_ANALYSIS_EVENT: &str = "engine-analysis";
const ENGINE_DEBUG_EVENT: &str = "engine-debug";
const ENGINE_HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
const ENGINE_STOP_TIMEOUT: Duration = Duration::from_secs(2);
const ANALYSIS_STOP_TIMEOUT: Duration = Duration::from_secs(2);
const ANALYSIS_EVENT_INTERVAL: Duration = Duration::from_millis(50);
const MAX_ACTIVE_ENGINES: u8 = u8::MAX;
const MAX_ENGINE_CLOCK_MS: u32 = 10_800_000;
const MAX_ENGINE_INCREMENT_MS: u32 = 60_000;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineSearchClock {
    white_time_ms: u32,
    black_time_ms: u32,
    increment_ms: u32,
}

struct EngineStartConfig {
    engine_id: String,
    app: AppHandle,
    executable_path: String,
    threads: u8,
    hash_mb: u16,
    uci_options: Vec<UciOptionValue>,
    max_active_engines: u8,
}

#[derive(Clone, Copy)]
struct EngineSearchConfig<'a> {
    fen: &'a str,
    depth: u8,
    multi_pv: u8,
    time_limit_ms: Option<u16>,
    node_limit: Option<u64>,
    infinite: bool,
    clock: Option<&'a EngineSearchClock>,
    max_depth: Option<u8>,
    uci_options: &'a [UciOptionValue],
    search_id: u64,
}

#[derive(Default)]
pub struct EngineManager {
    sessions: Mutex<HashMap<String, Arc<EngineSession>>>,
}

struct EngineSession {
    engine_id: String,
    child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
    state: Mutex<EngineState>,
    analysis_command: Mutex<()>,
    search_finished: Condvar,
    latest_search_id: AtomicU64,
    app: AppHandle,
    threads: u8,
    hash_mb: u16,
    uci_option_values: Vec<UciOptionValue>,
    stopping: AtomicBool,
}

#[derive(Default)]
struct EngineState {
    engine_name: Option<String>,
    uci_options: HashMap<String, UciOptionSpec>,
    ready: bool,
    searching: bool,
    search_id: u64,
    white_to_move: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EngineStatusEvent {
    engine_id: String,
    status: String,
    engine_name: Option<String>,
    message: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", content = "value", rename_all = "lowercase")]
enum EngineScore {
    Cp(i32),
    Mate(i32),
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct EngineAnalysisEvent {
    engine_id: String,
    search_id: u64,
    depth: Option<u16>,
    nps: Option<u64>,
    multi_pv: Option<u8>,
    score: Option<EngineScore>,
    pv: Vec<String>,
    best_move: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct EngineDebugEvent {
    engine_id: String,
    operation: String,
    direction: String,
    line: String,
}

pub(crate) fn emit_engine_debug(
    app: &AppHandle,
    engine_id: &str,
    operation: &str,
    direction: &str,
    line: &str,
) {
    if let Err(error) = app.emit(
        ENGINE_DEBUG_EVENT,
        EngineDebugEvent {
            engine_id: engine_id.to_owned(),
            operation: operation.to_owned(),
            direction: direction.to_owned(),
            line: line.to_owned(),
        },
    ) {
        eprintln!("Could not report UCI engine diagnostics: {error}");
    }
}

impl EngineSession {
    fn emit_status(&self, status: &str, message: Option<String>) {
        let engine_name = match self.state.lock() {
            Ok(state) => state.engine_name.clone(),
            Err(error) => {
                eprintln!("Could not read UCI engine state: {error}");
                None
            }
        };
        let payload = EngineStatusEvent {
            engine_id: self.engine_id.clone(),
            status: status.to_owned(),
            engine_name,
            message,
        };
        if let Err(error) = self.app.emit(ENGINE_STATUS_EVENT, payload) {
            eprintln!("Could not report UCI engine status: {error}");
        }
    }

    fn send_command(&self, command: &str) -> Result<(), String> {
        let mut stdin = self
            .stdin
            .lock()
            .map_err(|_| "The UCI engine input lock was poisoned.".to_owned())?;
        writeln!(stdin, "{command}")
            .and_then(|()| stdin.flush())
            .map_err(|error| format!("Could not send a command to the UCI engine: {error}"))?;
        self.emit_debug("out", command);
        Ok(())
    }

    fn emit_debug(&self, direction: &str, line: &str) {
        emit_engine_debug(&self.app, &self.engine_id, "engine", direction, line);
    }

    fn analyze(&self, request: EngineSearchConfig<'_>) -> Result<(), String> {
        let EngineSearchConfig {
            fen,
            depth,
            multi_pv,
            time_limit_ms,
            node_limit,
            infinite,
            clock,
            max_depth,
            uci_options,
            search_id,
        } = request;
        let white_to_move = validate_analysis_request(fen, depth, multi_pv)?;
        validate_analysis_time(time_limit_ms)?;
        validate_analysis_search_limit(time_limit_ms, node_limit, infinite)?;
        validate_engine_depth_limit(max_depth, infinite)?;
        let supported_options = self
            .state
            .lock()
            .map_err(|_| "The UCI engine state lock was poisoned.".to_owned())?
            .uci_options
            .clone();
        config::validate_uci_option_values_for_specs(uci_options, &supported_options)?;
        if let Some(clock) = clock {
            validate_engine_clock(clock)?;
        }
        self.latest_search_id.fetch_max(search_id, Ordering::SeqCst);

        let _command = self
            .analysis_command
            .lock()
            .map_err(|_| "The UCI analysis command lock was poisoned.".to_owned())?;
        if search_id < self.latest_search_id.load(Ordering::SeqCst) {
            return Ok(());
        }

        let ready = self
            .state
            .lock()
            .map_err(|_| "The UCI engine state lock was poisoned.".to_owned())?
            .ready;
        if !ready {
            return Err("The UCI engine is not ready to analyze positions.".to_owned());
        }

        let searching = self
            .state
            .lock()
            .map_err(|_| "The UCI engine state lock was poisoned.".to_owned())?
            .searching;
        if searching {
            self.send_command("stop")?;
            self.wait_for_search_to_finish()?;
        }

        if search_id < self.latest_search_id.load(Ordering::SeqCst) {
            return Ok(());
        }

        {
            let mut state = self
                .state
                .lock()
                .map_err(|_| "The UCI engine state lock was poisoned.".to_owned())?;
            state.search_id = search_id;
            state.white_to_move = white_to_move;
            state.searching = true;
        }

        let go_command =
            engine_search_command(depth, time_limit_ms, node_limit, infinite, clock, max_depth);
        let result = self
            .send_command(&format!("setoption name MultiPV value {multi_pv}"))
            .and_then(|()| {
                for option in uci_options {
                    if is_managed_uci_option_name(&option.name) {
                        continue;
                    }
                    self.send_command(&format!(
                        "setoption name {} value {}",
                        option.name, option.value
                    ))?;
                }
                Ok(())
            })
            .and_then(|()| self.send_command(&format!("position fen {}", fen.trim())))
            .and_then(|()| self.send_command(&go_command));
        if let Err(error) = result {
            if let Ok(mut state) = self.state.lock() {
                state.searching = false;
            }
            self.search_finished.notify_all();
            return Err(error);
        }

        Ok(())
    }

    fn wait_for_search_to_finish(&self) -> Result<(), String> {
        let state = self
            .state
            .lock()
            .map_err(|_| "The UCI engine state lock was poisoned.".to_owned())?;
        let (state, _) = self
            .search_finished
            .wait_timeout_while(state, ANALYSIS_STOP_TIMEOUT, |state| state.searching)
            .map_err(|_| "The UCI engine state lock was poisoned.".to_owned())?;
        if state.searching {
            return Err("The UCI engine did not stop its current analysis in time.".to_owned());
        }
        Ok(())
    }
}

impl EngineManager {
    fn start(&self, config: EngineStartConfig) -> Result<(), String> {
        let EngineStartConfig {
            engine_id,
            app,
            executable_path,
            threads,
            hash_mb,
            uci_options,
            max_active_engines,
        } = config;
        validate_engine_id(&engine_id)?;
        let path = validate_engine_path(&executable_path)?;
        validate_engine_resources(threads, hash_mb)?;
        config::validate_uci_option_values(&uci_options)?;
        let mut active = self
            .sessions
            .lock()
            .map_err(|_| "The UCI engine manager lock was poisoned.".to_owned())?;

        validate_session_capacity(
            active.len(),
            active.contains_key(&engine_id),
            max_active_engines,
        )?;
        if let Some(previous) = active.remove(&engine_id) {
            stop_session(&previous)?;
        }

        let mut command = Command::new(&path);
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
            .map_err(|error| {
                format!("Could not start UCI engine \"{}\": {error}", path.display())
            })?;

        let stdin = match child.stdin.take() {
            Some(stdin) => stdin,
            None => {
                let _ = child.kill();
                return Err("The UCI engine process did not provide standard input.".to_owned());
            }
        };
        let stdout = match child.stdout.take() {
            Some(stdout) => stdout,
            None => {
                let _ = child.kill();
                return Err("The UCI engine process did not provide standard output.".to_owned());
            }
        };

        let session = Arc::new(EngineSession {
            engine_id: engine_id.clone(),
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            state: Mutex::new(EngineState::default()),
            analysis_command: Mutex::new(()),
            search_finished: Condvar::new(),
            latest_search_id: AtomicU64::new(0),
            app,
            threads,
            hash_mb,
            uci_option_values: uci_options,
            stopping: AtomicBool::new(false),
        });

        active.insert(engine_id.clone(), Arc::clone(&session));
        session.emit_status("starting", None);

        let reader_session = Arc::clone(&session);
        if let Err(error) = thread::Builder::new()
            .name("uci-engine-output".to_owned())
            .spawn(move || read_engine_output(reader_session, stdout))
        {
            active.remove(&engine_id);
            let _ = stop_session(&session);
            return Err(format!(
                "Could not start the UCI engine output reader: {error}"
            ));
        }

        if let Err(error) = session.send_command("uci") {
            active.remove(&engine_id);
            let _ = stop_session(&session);
            return Err(error);
        }

        let watchdog_session = Arc::clone(&session);
        if let Err(error) = thread::Builder::new()
            .name("uci-engine-handshake".to_owned())
            .spawn(move || monitor_engine_handshake(watchdog_session))
        {
            active.remove(&engine_id);
            let _ = stop_session(&session);
            return Err(format!(
                "Could not start the UCI engine handshake monitor: {error}"
            ));
        }

        Ok(())
    }

    fn shutdown(&self, engine_id: &str) -> Result<(), String> {
        validate_engine_id(engine_id)?;
        let session = self
            .sessions
            .lock()
            .map_err(|_| "The UCI engine manager lock was poisoned.".to_owned())?
            .remove(engine_id);
        if let Some(session) = session {
            stop_session(&session)?;
        }
        Ok(())
    }

    fn analyze(&self, engine_id: &str, request: EngineSearchConfig<'_>) -> Result<(), String> {
        validate_engine_id(engine_id)?;
        let session = self
            .sessions
            .lock()
            .map_err(|_| "The UCI engine manager lock was poisoned.".to_owned())?
            .get(engine_id)
            .cloned()
            .ok_or_else(|| "Connect a UCI engine before requesting analysis.".to_owned())?;
        session.analyze(request)
    }
}

fn validate_engine_clock(clock: &EngineSearchClock) -> Result<(), String> {
    if clock.white_time_ms > MAX_ENGINE_CLOCK_MS || clock.black_time_ms > MAX_ENGINE_CLOCK_MS {
        return Err("Engine game clocks cannot exceed 180 minutes.".to_owned());
    }
    if clock.increment_ms > MAX_ENGINE_INCREMENT_MS {
        return Err("Engine game increments cannot exceed 60 seconds.".to_owned());
    }
    Ok(())
}

fn validate_engine_depth_limit(max_depth: Option<u8>, infinite: bool) -> Result<(), String> {
    if max_depth.is_some_and(|value| !(1..=64).contains(&value)) {
        return Err("Engine depth limit must be between 1 and 64.".to_owned());
    }
    if infinite && max_depth.is_some() {
        return Err("An engine depth limit cannot be combined with infinite analysis.".to_owned());
    }
    Ok(())
}

fn engine_search_command(
    depth: u8,
    time_limit_ms: Option<u16>,
    node_limit: Option<u64>,
    infinite: bool,
    clock: Option<&EngineSearchClock>,
    max_depth: Option<u8>,
) -> String {
    if let Some(clock) = clock {
        let mut command = format!(
            "go wtime {} btime {} winc {} binc {}",
            clock.white_time_ms, clock.black_time_ms, clock.increment_ms, clock.increment_ms
        );
        if let Some(max_depth) = max_depth {
            command.push_str(&format!(" depth {max_depth}"));
        }
        if let Some(node_limit) = node_limit {
            command.push_str(&format!(" nodes {node_limit}"));
        }
        command
    } else if infinite && max_depth.is_none() {
        "go infinite".to_owned()
    } else if let Some(node_limit) = node_limit {
        append_depth_limit(format!("go nodes {node_limit}"), max_depth)
    } else if let Some(time_limit_ms) = time_limit_ms {
        append_depth_limit(format!("go movetime {time_limit_ms}"), max_depth)
    } else {
        format!("go depth {}", max_depth.unwrap_or(depth))
    }
}

fn append_depth_limit(command: String, max_depth: Option<u8>) -> String {
    match max_depth {
        Some(depth) => format!("{command} depth {depth}"),
        None => command,
    }
}

fn validate_analysis_search_limit(
    time_limit_ms: Option<u16>,
    node_limit: Option<u64>,
    infinite: bool,
) -> Result<(), String> {
    let active_limits = usize::from(time_limit_ms.is_some())
        + usize::from(node_limit.is_some())
        + usize::from(infinite);
    if active_limits > 1 {
        return Err("Choose only one engine search limit.".to_owned());
    }
    if node_limit.is_some_and(|nodes| nodes == 0) {
        return Err("Engine node limit must be at least 1.".to_owned());
    }
    Ok(())
}

fn validate_session_capacity(
    active_count: usize,
    replacing: bool,
    max_active_engines: u8,
) -> Result<(), String> {
    if !(1..=MAX_ACTIVE_ENGINES).contains(&max_active_engines) {
        return Err(format!(
            "The active engine limit must be between 1 and {MAX_ACTIVE_ENGINES}."
        ));
    }
    if !replacing && active_count >= usize::from(max_active_engines) {
        return Err(format!(
            "The configured limit of {max_active_engines} active UCI engines has been reached."
        ));
    }
    Ok(())
}

fn validate_engine_id(engine_id: &str) -> Result<(), String> {
    if engine_id.trim().is_empty()
        || engine_id.len() > 100
        || engine_id.contains('\n')
        || engine_id.contains('\r')
    {
        return Err("The engine profile ID is invalid.".to_owned());
    }
    Ok(())
}

impl Drop for EngineManager {
    fn drop(&mut self) {
        match self.sessions.get_mut() {
            Ok(sessions) => {
                for (_, session) in sessions.drain() {
                    if let Err(error) = stop_session(&session) {
                        eprintln!("Could not stop the UCI engine during shutdown: {error}");
                    }
                }
            }
            Err(error) => eprintln!("Could not access UCI engine during shutdown: {error}"),
        }
    }
}

fn read_uci_until(
    receiver: &Receiver<String>,
    expected: &str,
    timeout: Duration,
) -> Result<Vec<String>, String> {
    let deadline = Instant::now() + timeout;
    let mut lines = Vec::new();
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(format!("The UCI engine did not respond with {expected}."));
        }
        match receiver.recv_timeout(remaining) {
            Ok(line) if line.split_whitespace().any(|token| token == expected) => {
                if line.len() > 8192 || lines.len() >= 4096 {
                    return Err("The UCI engine returned an oversized handshake.".to_owned());
                }
                lines.push(line);
                return Ok(lines);
            }
            Ok(line) => {
                if line.len() > 8192 || lines.len() >= 4096 {
                    return Err("The UCI engine returned an oversized handshake.".to_owned());
                }
                lines.push(line);
            }
            Err(RecvTimeoutError::Timeout) => {
                return Err(format!("The UCI engine did not respond with {expected}."));
            }
            Err(RecvTimeoutError::Disconnected) => {
                return Err("The UCI engine closed its output unexpectedly.".to_owned());
            }
        }
    }
}

fn emit_analysis(session: &EngineSession, event: EngineAnalysisEvent) {
    if let Err(error) = session.app.emit(ENGINE_ANALYSIS_EVENT, event) {
        eprintln!("Could not report UCI engine analysis: {error}");
    }
}

fn flush_pending_analysis(
    session: &EngineSession,
    pending: &mut BTreeMap<u8, EngineAnalysisEvent>,
) {
    for (_, event) in std::mem::take(pending) {
        emit_analysis(session, event);
    }
}

fn queue_analysis(pending: &mut BTreeMap<u8, EngineAnalysisEvent>, event: EngineAnalysisEvent) {
    pending.insert(event.multi_pv.unwrap_or(1), event);
}

fn monitor_engine_handshake(session: Arc<EngineSession>) {
    let deadline = Instant::now() + ENGINE_HANDSHAKE_TIMEOUT;
    loop {
        if session.stopping.load(Ordering::Relaxed) {
            return;
        }

        match session.state.lock() {
            Ok(state) if state.ready => return,
            Ok(_) => {}
            Err(error) => {
                session.emit_status(
                    "error",
                    Some(format!("Could not check UCI engine readiness: {error}")),
                );
                return;
            }
        }

        if Instant::now() >= deadline {
            session.emit_status(
                "error",
                Some(format!(
                    "The UCI engine did not complete its handshake within {} seconds.",
                    ENGINE_HANDSHAKE_TIMEOUT.as_secs()
                )),
            );
            return;
        }

        thread::sleep(Duration::from_millis(100));
    }
}

fn read_engine_output(session: Arc<EngineSession>, stdout: impl std::io::Read) {
    let mut initialized = false;
    let mut pending_analysis = BTreeMap::new();
    let mut logged_analysis_depths = BTreeMap::new();
    let mut logged_search_id = None;
    let mut last_analysis_emit = Instant::now()
        .checked_sub(ANALYSIS_EVENT_INTERVAL)
        .unwrap_or_else(Instant::now);
    for result in BufReader::new(stdout).lines() {
        if session.stopping.load(Ordering::Relaxed) {
            return;
        }

        let line = match result {
            Ok(line) => line,
            Err(error) => {
                session.emit_status(
                    "error",
                    Some(format!("Could not read UCI engine output: {error}")),
                );
                return;
            }
        };
        if !line.starts_with("info ") {
            session.emit_debug("in", &line);
        }

        if let Some(name) = line.strip_prefix("id name ") {
            match session.state.lock() {
                Ok(mut state) => state.engine_name = Some(name.trim().to_owned()),
                Err(error) => {
                    session.emit_status(
                        "error",
                        Some(format!("Could not update UCI engine details: {error}")),
                    );
                    return;
                }
            }
        } else if let Some(option) = config::parse_uci_option(&line) {
            match session.state.lock() {
                Ok(mut state) => {
                    state.uci_options.insert(option.name.clone(), option);
                }
                Err(error) => {
                    session.emit_status(
                        "error",
                        Some(format!("Could not update UCI engine options: {error}")),
                    );
                    return;
                }
            }
        } else if line.trim() == "uciok" {
            initialized = true;
            let supported_options = match session.state.lock() {
                Ok(state) => state.uci_options.clone(),
                Err(error) => {
                    session.emit_status(
                        "error",
                        Some(format!("Could not read UCI engine options: {error}")),
                    );
                    return;
                }
            };
            let configure_result = session
                .send_command(&format!("setoption name Threads value {}", session.threads))
                .and_then(|()| {
                    session.send_command(&format!("setoption name Hash value {}", session.hash_mb))
                })
                .and_then(|()| {
                    config::validate_uci_option_values_for_specs(
                        &session.uci_option_values,
                        &supported_options,
                    )?;
                    for option in &session.uci_option_values {
                        if is_managed_uci_option_name(&option.name) {
                            continue;
                        }
                        session.send_command(&format!(
                            "setoption name {} value {}",
                            option.name, option.value
                        ))?;
                    }
                    Ok(())
                })
                .and_then(|()| session.send_command("isready"));
            if let Err(error) = configure_result {
                session.stopping.store(true, Ordering::Relaxed);
                session.emit_status("error", Some(error));
                return;
            }
        } else if line.trim() == "readyok" {
            match session.state.lock() {
                Ok(mut state) => state.ready = true,
                Err(error) => {
                    session.emit_status(
                        "error",
                        Some(format!("Could not update UCI engine readiness: {error}")),
                    );
                    return;
                }
            }
            session.emit_status("ready", None);
        } else if line.starts_with("info ") {
            let event = match session.state.lock() {
                Ok(state) if state.searching => parse_uci_info(
                    &line,
                    &session.engine_id,
                    state.search_id,
                    state.white_to_move,
                ),
                Ok(_) => None,
                Err(error) => {
                    session.emit_status(
                        "error",
                        Some(format!("Could not read UCI analysis state: {error}")),
                    );
                    return;
                }
            };
            if let Some(event) = event {
                if let Some(depth) = event.depth {
                    if logged_search_id != Some(event.search_id) {
                        logged_analysis_depths.clear();
                        logged_search_id = Some(event.search_id);
                    }

                    let multi_pv = event.multi_pv.unwrap_or(1);
                    if logged_analysis_depths.get(&multi_pv) != Some(&depth) {
                        let score = match event.score {
                            Some(EngineScore::Cp(value)) => format!("cp {value}"),
                            Some(EngineScore::Mate(value)) => format!("mate {value}"),
                            None => "unknown".to_owned(),
                        };
                        let pv = event
                            .pv
                            .iter()
                            .take(8)
                            .cloned()
                            .collect::<Vec<_>>()
                            .join(" ");
                        session.emit_debug(
                            "in",
                            &format!(
                                "info depth {depth} multipv {multi_pv} score {score} nps {} pv {pv}",
                                event.nps.map_or_else(|| "unknown".to_owned(), |nps| nps.to_string()),
                            ),
                        );
                        logged_analysis_depths.insert(multi_pv, depth);
                    }
                }
                queue_analysis(&mut pending_analysis, event);
                if last_analysis_emit.elapsed() >= ANALYSIS_EVENT_INTERVAL {
                    flush_pending_analysis(&session, &mut pending_analysis);
                    last_analysis_emit = Instant::now();
                }
            }
        } else if line.starts_with("bestmove ") {
            let event = match session.state.lock() {
                Ok(mut state) if state.searching => {
                    state.searching = false;
                    Some(EngineAnalysisEvent {
                        engine_id: session.engine_id.clone(),
                        search_id: state.search_id,
                        depth: None,
                        nps: None,
                        multi_pv: None,
                        score: None,
                        pv: Vec::new(),
                        best_move: line.split_whitespace().nth(1).map(str::to_owned),
                    })
                }
                Ok(_) => None,
                Err(error) => {
                    session.emit_status(
                        "error",
                        Some(format!("Could not update UCI analysis state: {error}")),
                    );
                    return;
                }
            };
            session.search_finished.notify_all();
            if let Some(event) = event {
                flush_pending_analysis(&session, &mut pending_analysis);
                emit_analysis(&session, event);
            }
        }
    }

    flush_pending_analysis(&session, &mut pending_analysis);
    if session.stopping.load(Ordering::Relaxed) {
        return;
    }

    if initialized {
        session.emit_status(
            "error",
            Some("The UCI engine closed its output unexpectedly.".to_owned()),
        );
    } else {
        session.emit_status(
            "error",
            Some("The process exited before completing the UCI handshake.".to_owned()),
        );
    }
}

fn is_managed_uci_option_name(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "threads" | "hash" | "multipv" | "syzygypath"
    )
}

fn stop_session(session: &Arc<EngineSession>) -> Result<(), String> {
    session.stopping.store(true, Ordering::Relaxed);

    let mut child = session
        .child
        .lock()
        .map_err(|_| "The UCI engine process lock was poisoned.".to_owned())?;

    if child
        .try_wait()
        .map_err(|error| format!("Could not check the UCI engine process: {error}"))?
        .is_none()
    {
        let write_error = session.send_command("quit").err();
        let deadline = Instant::now() + ENGINE_STOP_TIMEOUT;
        loop {
            if child
                .try_wait()
                .map_err(|error| format!("Could not stop the UCI engine process: {error}"))?
                .is_some()
            {
                break;
            }
            if Instant::now() >= deadline {
                child
                    .kill()
                    .map_err(|error| format!("Could not terminate the UCI engine: {error}"))?;
                child.wait().map_err(|error| {
                    format!("Could not wait for the UCI engine to stop: {error}")
                })?;
                break;
            }
            thread::sleep(Duration::from_millis(25));
        }
        if let Some(error) = write_error {
            eprintln!("The UCI engine did not accept the quit command: {error}");
        }
    }

    session.emit_status("stopped", None);
    Ok(())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn engine_start(
    app: AppHandle,
    state: State<'_, EngineManager>,
    engine_id: String,
    executable_path: String,
    threads: u8,
    hash_mb: u16,
    uci_options: Vec<UciOptionValue>,
    max_active_engines: u8,
) -> Result<(), String> {
    state.start(EngineStartConfig {
        engine_id,
        app,
        executable_path,
        threads,
        hash_mb,
        uci_options,
        max_active_engines,
    })
}

#[tauri::command]
pub fn engine_shutdown(state: State<'_, EngineManager>, engine_id: String) -> Result<(), String> {
    state.shutdown(&engine_id)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn engine_analyze(
    state: State<'_, EngineManager>,
    engine_id: String,
    fen: String,
    depth: u8,
    multi_pv: u8,
    time_limit_ms: Option<u16>,
    node_limit: Option<u64>,
    infinite: bool,
    clock: Option<EngineSearchClock>,
    max_depth: Option<u8>,
    uci_options: Vec<UciOptionValue>,
    search_id: u64,
) -> Result<(), String> {
    state.analyze(
        &engine_id,
        EngineSearchConfig {
            fen: &fen,
            depth,
            multi_pv,
            time_limit_ms,
            node_limit,
            infinite,
            clock: clock.as_ref(),
            max_depth,
            uci_options: &uci_options,
            search_id,
        },
    )
}

#[tauri::command]
pub fn engine_probe_config(executable_path: String) -> Result<config::UciEngineConfig, String> {
    config::probe_engine_config(&executable_path)
}

pub(crate) fn validate_custom_uci_options(options: &[UciOptionValue]) -> Result<(), String> {
    config::validate_uci_option_values(options)
}

pub(crate) fn validate_custom_uci_options_for_specs(
    options: &[UciOptionValue],
    specs: &HashMap<String, UciOptionSpec>,
) -> Result<(), String> {
    config::validate_uci_option_values_for_specs(options, specs)
}

pub(crate) fn parse_uci_option_line(line: &str) -> Option<UciOptionSpec> {
    config::parse_uci_option(line)
}
