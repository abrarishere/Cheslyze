use super::types::GameResult;

pub(super) fn player_result(result: &str, is_white: bool) -> Option<GameResult> {
    match (result, is_white) {
        ("1-0", true) | ("0-1", false) => Some(GameResult::Win),
        ("1/2-1/2", _) => Some(GameResult::Draw),
        ("0-1", true) | ("1-0", false) => Some(GameResult::Loss),
        _ => None,
    }
}

pub(super) fn classify_time_control(value: Option<&str>, provider: &str) -> &'static str {
    let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) else {
        return "other";
    };
    let (base, increment) = value.split_once('+').unwrap_or((value, "0"));
    let base_seconds = if base.contains('/') || base.contains(':') {
        base.split(':')
            .filter_map(|segment| segment.rsplit('/').next()?.parse::<u64>().ok())
            .fold(0_u64, u64::saturating_add)
    } else {
        base.parse::<u64>().unwrap_or(0)
    };
    let increment = increment.parse::<u64>().unwrap_or(0);
    let estimated_seconds = base_seconds.saturating_add(increment.saturating_mul(40));
    if estimated_seconds >= 86_400 {
        return "daily";
    }
    if estimated_seconds == 0 {
        return "other";
    }
    let (bullet_limit, blitz_limit, rapid_limit) = if provider == "lichess" {
        (180, 480, 1_500)
    } else {
        (180, 600, 1_800)
    };
    if estimated_seconds < bullet_limit {
        "bullet"
    } else if estimated_seconds <= blitz_limit {
        "blitz"
    } else if estimated_seconds <= rapid_limit {
        "rapid"
    } else {
        "classical"
    }
}

pub(super) fn month_from_date(date: &str) -> Option<String> {
    let bytes = date.as_bytes();
    if bytes.len() < 7
        || !bytes[..4].iter().all(u8::is_ascii_digit)
        || !matches!(bytes[4], b'.' | b'-')
        || !bytes[5..7].iter().all(u8::is_ascii_digit)
    {
        return None;
    }
    Some(format!("{}-{}", &date[..4], &date[5..7]))
}

pub(super) fn average(sum: u64, count: u64) -> Option<u32> {
    (count > 0).then(|| (sum / count).min(u64::from(u32::MAX)) as u32)
}
