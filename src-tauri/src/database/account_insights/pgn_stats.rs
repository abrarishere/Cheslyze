pub(super) struct PgnStats {
    pub(super) played_at: Option<i64>,
    pub(super) game_day: Option<i64>,
    pub(super) termination: Option<String>,
    pub(super) clocks: Vec<f64>,
    pub(super) white_accuracy: Option<f64>,
    pub(super) black_accuracy: Option<f64>,
}

pub(super) fn parse(pgn: &str, fallback_date: Option<&str>) -> PgnStats {
    let mut date = None;
    let mut time = None;
    let mut termination = None;
    let mut white_accuracy = None;
    let mut black_accuracy = None;

    for line in pgn.lines().map(str::trim) {
        if !line.starts_with('[') {
            if !line.is_empty() {
                break;
            }
            continue;
        }
        let Some((name, value)) = parse_tag(line) else {
            continue;
        };
        match name.as_str() {
            "UTCDate" => date = Some(value),
            "UTCTime" => time = Some(value),
            "Date" if date.is_none() => date = Some(value),
            "EndTime" => {
                if time.is_none() {
                    time = Some(value);
                }
            }
            "Termination" => termination = Some(value),
            "WhiteAccuracy" => white_accuracy = value.parse::<f64>().ok(),
            "BlackAccuracy" => black_accuracy = value.parse::<f64>().ok(),
            _ => {}
        }
    }

    let date = date.as_deref().or(fallback_date);
    PgnStats {
        played_at: time.as_deref().and_then(|time| timestamp(date, Some(time))),
        game_day: timestamp(date, Some("12:00:00")).map(|value| value.div_euclid(86_400)),
        termination,
        clocks: parse_clocks(pgn),
        white_accuracy: white_accuracy.filter(|value| (0.0..=100.0).contains(value)),
        black_accuracy: black_accuracy.filter(|value| (0.0..=100.0).contains(value)),
    }
}

fn parse_tag(line: &str) -> Option<(String, String)> {
    let mut chars = line.chars().peekable();
    if chars.next()? != '[' {
        return None;
    }
    let mut name = String::new();
    while chars
        .peek()
        .is_some_and(|character| !character.is_whitespace())
    {
        name.push(chars.next()?);
    }
    if name.is_empty() || !chars.next()?.is_whitespace() {
        return None;
    }
    while chars
        .peek()
        .is_some_and(|character| character.is_whitespace())
    {
        chars.next();
    }
    if chars.next()? != '"' {
        return None;
    }

    let mut value = String::new();
    let mut escaped = false;
    loop {
        let character = chars.next()?;
        if escaped {
            value.push(character);
            escaped = false;
        } else if character == '\\' {
            escaped = true;
        } else if character == '"' {
            break;
        } else {
            value.push(character);
        }
    }
    Some((name, value))
}

fn parse_clocks(pgn: &str) -> Vec<f64> {
    let mut clocks = Vec::new();
    let mut remaining = pgn;
    while let Some(start) = remaining.find("[%clk") {
        remaining = &remaining[start + 5..];
        let Some(end) = remaining.find(']') else {
            break;
        };
        let value = remaining[..end].trim();
        if let Some(seconds) = parse_clock(value) {
            clocks.push(seconds);
        }
        remaining = &remaining[end + 1..];
    }
    clocks
}

fn parse_clock(value: &str) -> Option<f64> {
    let mut parts = value.split(':');
    let first = parts.next()?.parse::<f64>().ok()?;
    let second = parts.next()?.parse::<f64>().ok()?;
    let third = parts
        .next()
        .map(str::parse::<f64>)
        .transpose()
        .ok()?
        .unwrap_or(0.0);
    if parts.next().is_some()
        || first < 0.0
        || !(0.0..60.0).contains(&second)
        || (value.matches(':').count() == 2 && !(0.0..60.0).contains(&third))
    {
        return None;
    }
    Some(if value.matches(':').count() == 2 {
        first * 3600.0 + second * 60.0 + third
    } else {
        first * 60.0 + second
    })
}

fn timestamp(date: Option<&str>, time: Option<&str>) -> Option<i64> {
    let date = date?;
    let mut date_parts = date.split(['.', '-']);
    let year = date_parts.next()?.parse::<i64>().ok()?;
    let month = date_parts.next()?.parse::<u32>().ok()?;
    let day = date_parts.next()?.parse::<u32>().ok()?;
    if date_parts.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }

    let mut time_parts = time?.split(':');
    let hour = time_parts.next()?.parse::<i64>().ok()?;
    let minute = time_parts.next()?.parse::<i64>().ok()?;
    let second = time_parts
        .next()
        .unwrap_or("0")
        .split('.')
        .next()?
        .parse::<i64>()
        .ok()?;
    if time_parts.next().is_some() || hour > 23 || minute > 59 || second > 59 {
        return None;
    }

    let adjusted_year = year - i64::from(month <= 2);
    let era = adjusted_year.div_euclid(400);
    let year_of_era = adjusted_year - era * 400;
    let shifted_month = i64::from(month) + if month > 2 { -3 } else { 9 };
    let day_of_year = (153 * shifted_month + 2) / 5 + i64::from(day) - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let days = era * 146_097 + day_of_era - 719_468;
    Some(days * 86_400 + hour * 3600 + minute * 60 + second)
}
