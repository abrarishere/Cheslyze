# Opening reference data

The generated JSON volumes in `data/` are derived from the five ECO TSV source tables in [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), pinned to commit [`3ba6b20d31b2e6125cb0e6a2e792f400717d9d39`](https://github.com/lichess-org/chess-openings/commit/3ba6b20d31b2e6125cb0e6a2e792f400717d9d39).

The upstream README states that the dataset is public domain and released under CC0 1.0. The upstream describes these entries as aggregated opening names with well-known or master-game-common move sequences. At the pinned revision, the five upstream TSV source tables total 395,077 bytes and contain 3,865 rows.

The generated position references are grouped by ECO volume. Continuations are position-sorted into small shards with a compact range manifest, so a lookup loads only the shard or shards containing that position. The data load when the Openings panel is opened or when the move list needs opening labels. The panel shows legal catalogued next moves, which can be played directly on the board. Run `node scripts/update-opening-catalog.mjs` to fetch the pinned source again; the script replays and validates every move line through `chess.js` before writing the generated JSON and shard manifest.

This is a compact reference, not an exhaustive record of every known variation and not an engine evaluation. The application preserves collection-based results and popularity separately; catalog lines are not ranked recommendations.
