use std::{io::Cursor, ops::ControlFlow, thread};

use pgn_reader::{RawTag, Reader, SanPlus, Visitor};
use shakmaty::{fen::Fen, CastlingMode, Chess, EnPassantMode, Position};
use tauri::{AppHandle, Manager};

use crate::database::{DatabaseManager, GamePositionIndex, IndexedPosition};

const INDEX_BATCH_GAMES: usize = 20;
const INDEX_BATCH_BYTES: usize = 4 * 1024 * 1024;

#[derive(Default)]
struct PositionCollector;

struct Mainline {
    position: Chess,
    positions: Vec<IndexedPosition>,
}

impl Visitor for PositionCollector {
    type Tags = Option<Chess>;
    type Movetext = Mainline;
    type Output = Result<Vec<IndexedPosition>, String>;

    fn begin_tags(&mut self) -> ControlFlow<Self::Output, Self::Tags> {
        ControlFlow::Continue(None)
    }

    fn tag(
        &mut self,
        tags: &mut Self::Tags,
        name: &[u8],
        value: RawTag<'_>,
    ) -> ControlFlow<Self::Output> {
        if name == b"FEN" {
            let fen = match Fen::from_ascii(value.as_bytes()) {
                Ok(fen) => fen,
                Err(error) => {
                    return ControlFlow::Break(Err(format!("invalid FEN tag: {error}")));
                }
            };
            match fen.into_position(CastlingMode::Chess960) {
                Ok(position) => {
                    tags.replace(position);
                }
                Err(error) => {
                    return ControlFlow::Break(Err(format!("illegal FEN tag: {error}")));
                }
            }
        }
        ControlFlow::Continue(())
    }

    fn begin_movetext(&mut self, tags: Self::Tags) -> ControlFlow<Self::Output, Self::Movetext> {
        let position = tags.unwrap_or_default();
        let positions = vec![IndexedPosition {
            position_key: position_key(&position),
            next_move: None,
        }];
        ControlFlow::Continue(Mainline {
            position,
            positions,
        })
    }

    fn san(
        &mut self,
        mainline: &mut Self::Movetext,
        san_plus: SanPlus,
    ) -> ControlFlow<Self::Output> {
        let san = san_plus.san.to_string();
        let chess_move = match san_plus.san.to_move(&mainline.position) {
            Ok(chess_move) => chess_move,
            Err(error) => {
                return ControlFlow::Break(Err(format!("invalid mainline move: {error}")))
            }
        };
        if let Some(position) = mainline.positions.last_mut() {
            position.next_move = Some(san);
        }
        mainline.position.play_unchecked(chess_move);
        mainline.positions.push(IndexedPosition {
            position_key: position_key(&mainline.position),
            next_move: None,
        });
        ControlFlow::Continue(())
    }

    fn end_game(&mut self, mainline: Self::Movetext) -> Self::Output {
        Ok(mainline.positions)
    }
}

pub(crate) fn position_key_from_fen(fen: &str) -> Result<[u8; 16], String> {
    let fen = Fen::from_ascii(fen.as_bytes())
        .map_err(|error| format!("The position FEN is invalid: {error}"))?;
    let position: Chess = fen
        .into_position(CastlingMode::Chess960)
        .map_err(|error| format!("The position FEN is illegal: {error}"))?;
    Ok(position_key(&position))
}

fn position_key(position: &Chess) -> [u8; 16] {
    let fen = Fen::from_position(position, EnPassantMode::Legal).to_string();
    let mut hash = 0x6c62272e07bb014262b821756295c58du128;
    for (field_index, field) in fen.split_whitespace().take(4).enumerate() {
        if field_index > 0 {
            hash ^= b' ' as u128;
            hash = hash.wrapping_mul(0x0000000001000000000000000000013bu128);
        }
        for byte in field.bytes() {
            hash ^= byte as u128;
            hash = hash.wrapping_mul(0x0000000001000000000000000000013bu128);
        }
    }
    hash.to_le_bytes()
}

pub(crate) fn index_pgn(pgn: &str) -> Result<Vec<IndexedPosition>, String> {
    let mut reader = Reader::new(Cursor::new(pgn.as_bytes()));
    let mut collector = PositionCollector;
    reader
        .read_game(&mut collector)
        .map_err(|error| format!("Could not parse PGN for position indexing: {error}"))
        .and_then(|result| result.ok_or_else(|| "PGN contains no readable game.".to_owned())?)
}

fn index_game(game_id: i64, pgn: &str) -> GamePositionIndex {
    match index_pgn(pgn) {
        Ok(positions) => GamePositionIndex {
            game_id,
            positions,
            error: None,
        },
        Err(error) => GamePositionIndex {
            game_id,
            positions: Vec::new(),
            error: Some(error),
        },
    }
}

pub(crate) fn start_background_indexing(app: AppHandle) -> Result<(), String> {
    thread::Builder::new()
        .name("pgn-position-index".to_owned())
        .spawn(move || {
            let database = app.state::<DatabaseManager>();
            loop {
                let games = match database.unindexed_games(INDEX_BATCH_GAMES, INDEX_BATCH_BYTES) {
                    Ok(games) => games,
                    Err(error) => {
                        eprintln!("Could not load PGNs for position indexing: {error}");
                        break;
                    }
                };
                if games.is_empty() {
                    break;
                }

                let indexes = games
                    .iter()
                    .map(|game| index_game(game.game_id, &game.pgn))
                    .collect::<Vec<_>>();
                if let Err(error) = database.save_position_indexes(&indexes) {
                    eprintln!("Could not save the PGN position index: {error}");
                    break;
                }
            }
        })
        .map(|_| ())
        .map_err(|error| format!("Could not start the position index worker: {error}"))
}
