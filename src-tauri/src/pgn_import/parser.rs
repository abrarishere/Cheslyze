use std::collections::HashMap;

use super::ImportedGame;

#[derive(Default)]
pub(super) struct ScanState {
    in_brace_comment: bool,
    variation_depth: usize,
}

pub(super) fn scan_line_for_result(line: &str, state: &mut ScanState) -> bool {
    let mut token = String::new();
    let mut found_result = false;
    for character in line.chars() {
        if state.in_brace_comment {
            if character == '}' {
                state.in_brace_comment = false;
            }
            continue;
        }

        match character {
            '{' => {
                found_result |= is_result_marker(&token);
                token.clear();
                state.in_brace_comment = true;
            }
            ';' => {
                found_result |= is_result_marker(&token);
                break;
            }
            '(' => {
                found_result |= is_result_marker(&token);
                token.clear();
                state.variation_depth += 1;
            }
            ')' => {
                found_result |= state.variation_depth == 0 && is_result_marker(&token);
                token.clear();
                state.variation_depth = state.variation_depth.saturating_sub(1);
            }
            character if character.is_whitespace() => {
                found_result |= state.variation_depth == 0 && is_result_marker(&token);
                token.clear();
            }
            _ if state.variation_depth == 0 => token.push(character),
            _ => {}
        }
    }
    found_result |= state.variation_depth == 0 && is_result_marker(&token);
    found_result
}

fn is_result_marker(token: &str) -> bool {
    matches!(token, "1-0" | "0-1" | "1/2-1/2" | "*")
}

pub(super) fn parse_pgn_game(pgn: String) -> Result<ImportedGame, String> {
    let pgn = pgn.trim().trim_start_matches('\u{feff}').to_owned();
    if pgn.is_empty() {
        return Err("game is empty".to_owned());
    }

    let mut headers = HashMap::new();
    let mut saw_movetext = false;
    for (index, line) in pgn.lines().enumerate() {
        let trimmed = line.trim().trim_start_matches('\u{feff}').trim_start();
        if trimmed.is_empty() {
            continue;
        }
        if !saw_movetext && trimmed.starts_with('[') {
            let (key, value) = parse_tag_pair(trimmed)
                .map_err(|error| format!("invalid tag on line {}: {error}", index + 1))?;
            headers.insert(key, value);
        } else {
            saw_movetext = true;
        }
    }

    let result = header(&headers, "Result").unwrap_or_else(|| "*".to_owned());
    if !matches!(result.as_str(), "1-0" | "0-1" | "1/2-1/2" | "*") {
        return Err(format!("unsupported Result tag {result:?}"));
    }
    let (positions, position_index_error) = match crate::position_index::index_pgn(&pgn) {
        Ok(positions) => (positions, None),
        Err(error) => (Vec::new(), Some(error)),
    };
    Ok(ImportedGame {
        white: header(&headers, "White").unwrap_or_default(),
        black: header(&headers, "Black").unwrap_or_default(),
        event: header(&headers, "Event").unwrap_or_default(),
        site: header(&headers, "Site").unwrap_or_default(),
        game_date: header(&headers, "Date"),
        round: header(&headers, "Round"),
        result,
        time_control: header(&headers, "TimeControl"),
        white_elo: header(&headers, "WhiteElo").and_then(|value| parse_elo(&value)),
        black_elo: header(&headers, "BlackElo").and_then(|value| parse_elo(&value)),
        eco: header(&headers, "ECO"),
        opening: header(&headers, "Opening"),
        pgn,
        positions,
        position_index_error,
    })
}

fn parse_tag_pair(line: &str) -> Result<(String, String), String> {
    let mut characters = line.chars().peekable();
    if characters.next() != Some('[') {
        return Err("tag must start with '['".to_owned());
    }

    let mut key = String::new();
    while let Some(&character) = characters.peek() {
        if character.is_whitespace() {
            break;
        }
        if character == ']' {
            return Err("tag name is missing".to_owned());
        }
        key.push(character);
        characters.next();
    }
    if key.is_empty() {
        return Err("tag name is missing".to_owned());
    }
    if !characters.next().map(char::is_whitespace).unwrap_or(false) {
        return Err("tag name and value must be separated by whitespace".to_owned());
    }
    while characters.peek().map(|character| character.is_whitespace()) == Some(true) {
        characters.next();
    }
    if characters.next() != Some('"') {
        return Err("tag value must be quoted".to_owned());
    }

    let mut value = String::new();
    let mut escaped = false;
    let mut closed_quote = false;
    for character in characters.by_ref() {
        if escaped {
            value.push(character);
            escaped = false;
        } else if character == '\\' {
            escaped = true;
        } else if character == '"' {
            closed_quote = true;
            break;
        } else {
            value.push(character);
        }
    }
    if escaped || !closed_quote {
        return Err("tag value has an unterminated escape or quote".to_owned());
    }

    while characters.peek().map(|character| character.is_whitespace()) == Some(true) {
        characters.next();
    }
    if characters.next() != Some(']') {
        return Err("tag must end with ']'".to_owned());
    }
    if characters.any(|character| !character.is_whitespace()) {
        return Err("unexpected text after tag".to_owned());
    }

    Ok((key, value))
}

fn parse_elo(value: &str) -> Option<i64> {
    value.parse::<i64>().ok().filter(|elo| *elo >= 0)
}

fn header(headers: &HashMap<String, String>, key: &str) -> Option<String> {
    headers.get(key).cloned().filter(|value| !value.is_empty())
}
