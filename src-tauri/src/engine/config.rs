use std::{
    collections::{HashMap, HashSet},
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
    sync::mpsc,
    thread,
};

use serde::{Deserialize, Serialize};

use super::{protocol::validate_engine_path, read_uci_until, ENGINE_HANDSHAKE_TIMEOUT};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UciOptionSpec {
    pub name: String,
    pub kind: String,
    pub default_value: Option<String>,
    pub min: Option<i64>,
    pub max: Option<i64>,
    pub choices: Vec<String>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UciOptionValue {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UciEngineConfig {
    pub name: Option<String>,
    pub options: Vec<UciOptionSpec>,
}

pub(crate) fn probe_engine_config(executable_path: &str) -> Result<UciEngineConfig, String> {
    let path = validate_engine_path(executable_path)?;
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
        .map_err(|error| format!("Could not start UCI engine \"{}\": {error}", path.display()))?;

    let result = (|| {
        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| "The UCI engine did not provide standard input.".to_owned())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "The UCI engine did not provide standard output.".to_owned())?;
        let (sender, receiver) = mpsc::channel();
        thread::Builder::new()
            .name("uci-engine-config-reader".to_owned())
            .spawn(move || {
                for line in BufReader::new(stdout).lines() {
                    match line {
                        Ok(line) => {
                            if sender.send(line).is_err() {
                                return;
                            }
                        }
                        _ => return,
                    }
                }
            })
            .map_err(|error| format!("Could not start the UCI config reader: {error}"))?;

        writeln!(stdin, "uci")
            .and_then(|()| stdin.flush())
            .map_err(|error| format!("Could not request UCI engine options: {error}"))?;
        let lines = read_uci_until(&receiver, "uciok", ENGINE_HANDSHAKE_TIMEOUT)?;
        Ok(parse_engine_config(&lines))
    })();

    let _ = child.kill();
    let _ = child.wait();
    result
}

pub(crate) fn validate_uci_option_values(options: &[UciOptionValue]) -> Result<(), String> {
    if options.len() > 128 {
        return Err("An engine profile cannot set more than 128 UCI options.".to_owned());
    }

    let mut names = HashSet::new();
    for option in options {
        let name = option.name.trim();
        if name.is_empty()
            || name.len() > 128
            || name.contains('\n')
            || name.contains('\r')
            || name != option.name
            || option.value.len() > 1024
            || option.value.contains('\n')
            || option.value.contains('\r')
        {
            return Err("An engine UCI option contains invalid text.".to_owned());
        }
        if !names.insert(name) {
            return Err(format!("The UCI option \"{name}\" is set more than once."));
        }
    }

    Ok(())
}

pub(crate) fn validate_uci_option_values_for_specs(
    options: &[UciOptionValue],
    specs: &HashMap<String, UciOptionSpec>,
) -> Result<(), String> {
    for option in options {
        if matches!(
            option.name.to_ascii_lowercase().as_str(),
            "threads" | "hash" | "multipv" | "syzygypath"
        ) {
            continue;
        }
        let Some(spec) = specs.get(&option.name) else {
            return Err(format!(
                "The engine does not advertise the UCI option \"{}\".",
                option.name
            ));
        };
        let valid = match spec.kind.as_str() {
            "check" => option.value == "true" || option.value == "false",
            "spin" => option
                .value
                .parse::<i64>()
                .ok()
                .zip(spec.min)
                .zip(spec.max)
                .is_some_and(|((value, min), max)| min <= value && value <= max),
            "combo" => spec.choices.contains(&option.value),
            "button" => false,
            "string" | "filename" => true,
            _ => false,
        };
        if !valid {
            return Err(format!(
                "The value for UCI option \"{}\" is invalid.",
                option.name
            ));
        }
    }
    Ok(())
}

fn parse_engine_config(lines: &[String]) -> UciEngineConfig {
    let mut name = None;
    let mut options = Vec::new();

    for line in lines {
        if let Some(engine_name) = line.strip_prefix("id name ") {
            let engine_name = engine_name.trim();
            if !engine_name.is_empty() {
                name = Some(engine_name.to_owned());
            }
        } else if let Some(option) = parse_uci_option(line) {
            if !options
                .iter()
                .any(|existing: &UciOptionSpec| existing.name == option.name)
            {
                options.push(option);
                if options.len() == 256 {
                    break;
                }
            }
        }
    }

    UciEngineConfig { name, options }
}

pub(super) fn parse_uci_option(line: &str) -> Option<UciOptionSpec> {
    let rest = line.strip_prefix("option name ")?;
    let (name, definition) = rest.split_once(" type ")?;
    let name = name.trim();
    if name.is_empty() || name.len() > 128 {
        return None;
    }

    let mut tokens = definition.split_whitespace();
    let kind = tokens.next()?;
    if !matches!(
        kind,
        "check" | "spin" | "combo" | "button" | "string" | "filename"
    ) {
        return None;
    }
    let metadata = tokens.collect::<Vec<_>>();

    let mut default_value = None;
    let mut min = None;
    let mut max = None;
    let mut choices = Vec::new();
    let mut index = 0;
    while index < metadata.len() {
        match metadata[index] {
            "default" => {
                let end = next_metadata_keyword(&metadata, index + 1);
                default_value = Some(metadata[index + 1..end].join(" "));
                index = end;
            }
            "min" if index + 1 < metadata.len() => {
                min = metadata[index + 1].parse().ok();
                index += 2;
            }
            "max" if index + 1 < metadata.len() => {
                max = metadata[index + 1].parse().ok();
                index += 2;
            }
            "var" => {
                let end = next_metadata_keyword(&metadata, index + 1);
                let choice = metadata[index + 1..end].join(" ");
                if !choice.is_empty() {
                    choices.push(choice);
                }
                index = end;
            }
            _ => index += 1,
        }
    }

    if kind == "spin" {
        match min.zip(max) {
            Some((min, max)) if min <= max => {}
            _ => return None,
        }
    }
    if default_value
        .as_ref()
        .is_some_and(|value| value.len() > 1024)
        || choices.len() > 256
        || choices.iter().any(|choice| choice.len() > 256)
    {
        return None;
    }

    Some(UciOptionSpec {
        name: name.to_owned(),
        kind: kind.to_owned(),
        default_value,
        min,
        max,
        choices,
    })
}

fn next_metadata_keyword(tokens: &[&str], start: usize) -> usize {
    tokens[start..]
        .iter()
        .position(|token| matches!(*token, "default" | "min" | "max" | "var"))
        .map(|offset| start + offset)
        .unwrap_or(tokens.len())
}
