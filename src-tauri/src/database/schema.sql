CREATE TABLE games (
    id INTEGER PRIMARY KEY,
    white TEXT NOT NULL DEFAULT '',
    black TEXT NOT NULL DEFAULT '',
    event TEXT NOT NULL DEFAULT '',
    site TEXT NOT NULL DEFAULT '',
    game_date TEXT,
    round TEXT,
    result TEXT NOT NULL DEFAULT '*',
    time_control TEXT,
    white_elo INTEGER CHECK (white_elo IS NULL OR white_elo >= 0),
    black_elo INTEGER CHECK (black_elo IS NULL OR black_elo >= 0),
    eco TEXT,
    opening TEXT,
    pgn TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX games_white_idx ON games(white COLLATE NOCASE);
CREATE INDEX games_black_idx ON games(black COLLATE NOCASE);
CREATE INDEX games_event_idx ON games(event COLLATE NOCASE);
CREATE INDEX games_date_idx ON games(game_date COLLATE NOCASE);
CREATE INDEX games_result_idx ON games(result);
CREATE INDEX games_eco_idx ON games(eco COLLATE NOCASE);
CREATE INDEX games_opening_idx ON games(opening COLLATE NOCASE);

CREATE TABLE collections (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE collection_games (
    collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    fingerprint TEXT,
    PRIMARY KEY (collection_id, game_id),
    UNIQUE (collection_id, position)
);

CREATE INDEX collection_games_game_id_idx ON collection_games(game_id);

CREATE UNIQUE INDEX collection_games_fingerprint_idx
    ON collection_games(collection_id, fingerprint)
    WHERE fingerprint IS NOT NULL;

CREATE TABLE game_position_index (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    error TEXT,
    index_version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE game_positions (
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL CHECK (ply >= 0),
    position_key BLOB NOT NULL CHECK (length(position_key) = 16),
    next_move TEXT,
    PRIMARY KEY (game_id, ply)
);

CREATE INDEX game_positions_key_idx ON game_positions(position_key, game_id);
CREATE INDEX game_position_index_error_idx
    ON game_position_index(error) WHERE error IS NOT NULL;
