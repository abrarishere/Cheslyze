use super::collections::{collection_games_page, ensure_collection_exists};
use super::*;
use rusqlite::{params_from_iter, types::Value};

impl DatabaseManager {
    pub(crate) fn search_collection_games(
        &self,
        collection_id: i64,
        filters: GameSearchFilters,
        after_position: Option<i64>,
        limit: Option<u32>,
    ) -> Result<CollectionGamesPage, String> {
        if after_position.is_some_and(|position| position < 0) {
            return Err("The collection search cursor cannot be negative.".to_owned());
        }
        let limit = limit.unwrap_or(20);
        if limit == 0 || limit > 100 {
            return Err("Search page size must be between 1 and 100.".to_owned());
        }

        let connection = self
            .connection
            .lock()
            .map_err(|_| "The application database lock was poisoned.".to_owned())?;
        ensure_collection_exists(&connection, collection_id)?;

        let player = filters
            .player
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());
        let event = filters
            .event
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());
        let date = filters
            .date
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());
        let opening = filters
            .opening
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());
        let opening_ecos = filters.opening_ecos.unwrap_or_default();
        if opening_ecos.len() > 512 {
            return Err("The opening search matched too many ECO codes.".to_owned());
        }
        let opening_ecos = opening_ecos
            .into_iter()
            .map(|eco| {
                let eco = eco.to_ascii_uppercase();
                let bytes = eco.as_bytes();
                if bytes.len() != 3
                    || !matches!(bytes[0], b'A'..=b'E')
                    || !bytes[1].is_ascii_digit()
                    || !bytes[2].is_ascii_digit()
                {
                    return Err("The opening search contains an invalid ECO code.".to_owned());
                }
                Ok(eco)
            })
            .collect::<Result<Vec<_>, _>>()?;
        let sort_by = filters.sort_by.as_deref().unwrap_or("position");
        let sort_order = filters.sort_order.as_deref().unwrap_or("asc");
        let sort_column = match sort_by {
            "position" => "cg.position",
            "date" => "COALESCE(g.game_date, '')",
            "white" => "g.white COLLATE NOCASE",
            "black" => "g.black COLLATE NOCASE",
            "event" => "g.event COLLATE NOCASE",
            "result" => "g.result",
            "opening" => "COALESCE(g.opening, g.eco, '') COLLATE NOCASE",
            _ => return Err("Choose a valid game sort field.".to_owned()),
        };
        let order = match sort_order {
            "asc" => "ASC",
            "desc" => "DESC",
            _ => return Err("Choose ascending or descending sort order.".to_owned()),
        };
        let offset_pagination = sort_by != "position" || sort_order != "asc";
        let mut driver = None;
        for (field, value) in [("player", player), ("event", event), ("date", date)] {
            if let Some(value) = value {
                if search_candidate_count(&connection, field, value)?
                    <= SEARCH_INDEX_DRIVER_THRESHOLD
                {
                    driver = Some(field);
                    break;
                }
            }
        }
        let mut query = String::from(
            "SELECT g.id, cg.position, g.white, g.black, g.event, g.game_date,
                    g.result, g.opening, g.eco, g.time_control, g.white_elo, g.black_elo",
        );
        let mut values = Vec::new();
        match (driver, player, event, date) {
            (Some("player"), Some(player), _, _) => {
                let player = search_prefix(player, "player")?;
                query.push_str(
                    " FROM (
                        SELECT id FROM games
                        WHERE white >= ? COLLATE NOCASE AND white < ? COLLATE NOCASE
                        UNION
                        SELECT id FROM games
                        WHERE black >= ? COLLATE NOCASE AND black < ? COLLATE NOCASE
                     ) matches
                     CROSS JOIN games g ON g.id = matches.id
                     CROSS JOIN collection_games cg ON cg.game_id = g.id
                     WHERE cg.collection_id = ?",
                );
                push_prefix(&mut values, &player);
                push_prefix(&mut values, &player);
                values.push(Value::Integer(collection_id));
            }
            (Some("event"), _, Some(event), _) => {
                let event = search_prefix(event, "event")?;
                query.push_str(
                    " FROM (
                        SELECT id FROM games
                        WHERE event >= ? COLLATE NOCASE AND event < ? COLLATE NOCASE
                     ) matches
                     CROSS JOIN games g ON g.id = matches.id
                     CROSS JOIN collection_games cg ON cg.game_id = g.id
                     WHERE cg.collection_id = ?",
                );
                push_prefix(&mut values, &event);
                values.push(Value::Integer(collection_id));
            }
            (Some("date"), _, _, Some(date)) => {
                let date = search_prefix(date, "date")?;
                query.push_str(
                    " FROM (
                        SELECT id FROM games
                        WHERE game_date >= ? COLLATE NOCASE AND game_date < ? COLLATE NOCASE
                     ) matches
                     CROSS JOIN games g ON g.id = matches.id
                     CROSS JOIN collection_games cg ON cg.game_id = g.id
                     WHERE cg.collection_id = ?",
                );
                push_prefix(&mut values, &date);
                values.push(Value::Integer(collection_id));
            }
            _ => {
                query.push_str(
                    " FROM collection_games cg
                     JOIN games g ON g.id = cg.game_id
                     WHERE cg.collection_id = ?",
                );
                values.push(Value::Integer(collection_id));
            }
        }
        if !offset_pagination {
            if let Some(position) = after_position {
                query.push_str(" AND cg.position > ?");
                values.push(Value::Integer(position));
            }
        }
        if driver != Some("player") {
            if let Some(player) = player {
                let (lower, upper) = search_prefix(player, "player")?;
                query.push_str(
                    " AND (
                        (g.white >= ? COLLATE NOCASE AND g.white < ? COLLATE NOCASE)
                        OR (g.black >= ? COLLATE NOCASE AND g.black < ? COLLATE NOCASE)
                     )",
                );
                push_prefix(&mut values, &(lower.clone(), upper.clone()));
                push_prefix(&mut values, &(lower, upper));
            }
        }
        if driver != Some("event") {
            if let Some(event) = event {
                let prefix = search_prefix(event, "event")?;
                query.push_str(" AND g.event >= ? COLLATE NOCASE AND g.event < ? COLLATE NOCASE");
                push_prefix(&mut values, &prefix);
            }
        }
        if driver != Some("date") {
            if let Some(date) = date {
                let prefix = search_prefix(date, "date")?;
                query.push_str(
                    " AND g.game_date >= ? COLLATE NOCASE AND g.game_date < ? COLLATE NOCASE",
                );
                push_prefix(&mut values, &prefix);
            }
        }
        if let Some(result) = filters
            .result
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if !matches!(result, "1-0" | "0-1" | "1/2-1/2" | "*") {
                return Err("Choose a valid game result.".to_owned());
            }
            query.push_str(" AND g.result = ?");
            values.push(Value::Text(result.to_owned()));
        }
        if let Some(opening) = opening {
            validate_search_term(opening, "opening")?;
            query.push_str(
                " AND (
                    instr(lower(COALESCE(g.opening, '')), lower(?)) > 0
                    OR instr(lower(COALESCE(g.eco, '')), lower(?)) > 0",
            );
            values.push(Value::Text(opening.to_owned()));
            values.push(Value::Text(opening.to_owned()));
            if !opening_ecos.is_empty() {
                let placeholders = std::iter::repeat("?")
                    .take(opening_ecos.len())
                    .collect::<Vec<_>>()
                    .join(", ");
                query.push_str(" OR upper(COALESCE(g.eco, '')) IN (");
                query.push_str(&placeholders);
                query.push(')');
                values.extend(opening_ecos.iter().cloned().map(Value::Text));
            }
            query.push(')');
        }
        if let Some(fen) = filters
            .position_fen
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if fen.len() > 256 {
                return Err("The position FEN is too long.".to_owned());
            }
            let key = crate::position_index::position_key_from_fen(fen)?;
            query.push_str(" AND EXISTS (SELECT 1 FROM game_positions gp WHERE gp.game_id = g.id AND gp.position_key = ?)");
            values.push(Value::Blob(key.to_vec()));
        }
        query.push_str(&format!(" ORDER BY {sort_column} {order}"));
        if offset_pagination {
            query.push_str(", cg.position ASC");
        }
        query.push_str(" LIMIT ?");
        values.push(Value::Integer(i64::from(limit) + 1));
        if offset_pagination {
            query.push_str(" OFFSET ?");
            values.push(Value::Integer(after_position.unwrap_or(0)));
        }

        let mut statement = connection
            .prepare(&query)
            .map_err(|error| format!("Could not prepare the game search: {error}"))?;
        let rows = statement
            .query_map(params_from_iter(values.iter()), |row| {
                Ok(CollectionGame {
                    id: row.get(0)?,
                    position: row.get(1)?,
                    white: row.get(2)?,
                    black: row.get(3)?,
                    event: row.get(4)?,
                    game_date: row.get(5)?,
                    result: row.get(6)?,
                    opening: row.get(7)?,
                    eco: row.get(8)?,
                    time_control: row.get(9)?,
                    white_elo: row.get(10)?,
                    black_elo: row.get(11)?,
                })
            })
            .map_err(|error| format!("Could not search games in the collection: {error}"))?;
        let games = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("Could not read the game search results: {error}"))?;
        let mut page = collection_games_page(games, limit);
        if offset_pagination {
            let offset = after_position.unwrap_or(0);
            page.first_position = Some(offset);
            page.next_after_position = page.has_more.then_some(offset + i64::from(limit));
        }
        Ok(page)
    }
}

pub(super) fn search_prefix(value: &str, field: &str) -> Result<(String, String), String> {
    validate_search_term(value, field)?;
    let mut upper = None;
    for (index, character) in value.char_indices().rev() {
        let next = if character.is_ascii_alphabetic() {
            let folded = character.to_ascii_uppercase() as u8;
            Some(if folded == b'Z' {
                '['
            } else {
                char::from(folded + 1)
            })
        } else {
            let next_codepoint = character as u32 + 1;
            if (0xd800..=0xdfff).contains(&next_codepoint) {
                char::from_u32(0xe000)
            } else {
                char::from_u32(next_codepoint)
            }
        };
        if let Some(next) = next {
            upper = Some(format!("{}{next}", &value[..index]));
            break;
        }
    }
    let upper = upper.ok_or_else(|| format!("The {field} search prefix is not supported."))?;
    Ok((value.to_owned(), upper))
}

fn validate_search_term(value: &str, field: &str) -> Result<(), String> {
    if value.len() > 128 {
        return Err(format!("The {field} search is too long."));
    }
    Ok(())
}

fn search_candidate_count(
    connection: &Connection,
    field: &str,
    value: &str,
) -> Result<i64, String> {
    let mut values = Vec::new();
    let candidates = match field {
        "player" => {
            let prefix = search_prefix(value, field)?;
            let query = "SELECT id FROM games
                         WHERE white >= ? COLLATE NOCASE AND white < ? COLLATE NOCASE
                         UNION ALL
                         SELECT id FROM games
                         WHERE black >= ? COLLATE NOCASE AND black < ? COLLATE NOCASE";
            push_prefix(&mut values, &prefix);
            push_prefix(&mut values, &prefix);
            query
        }
        "event" => {
            let prefix = search_prefix(value, field)?;
            push_prefix(&mut values, &prefix);
            "SELECT id FROM games
             WHERE event >= ? COLLATE NOCASE AND event < ? COLLATE NOCASE"
        }
        "date" => {
            let prefix = search_prefix(value, field)?;
            push_prefix(&mut values, &prefix);
            "SELECT id FROM games
             WHERE game_date >= ? COLLATE NOCASE AND game_date < ? COLLATE NOCASE"
        }
        _ => return Err(format!("Unsupported game search index: {field}.")),
    };
    let query = format!("SELECT COUNT(*) FROM ({candidates} LIMIT ?)");
    values.push(Value::Integer(SEARCH_INDEX_DRIVER_THRESHOLD + 1));
    connection
        .query_row(&query, params_from_iter(values.iter()), |row| row.get(0))
        .map_err(|error| format!("Could not estimate game search selectivity: {error}"))
}

fn push_prefix(values: &mut Vec<Value>, (lower, upper): &(String, String)) {
    values.push(Value::Text(lower.clone()));
    values.push(Value::Text(upper.clone()));
}
