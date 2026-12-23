# Cheslyze

A lightweight, customizable chess-analysis desktop application.

Inspired in part by [En Croissant](https://github.com/franciscobsalgueiro/en-croissant).

<p align="center">
  <img src="public/compressed.png" width="96" alt="Cheslyze logo">
</p>

## Screenshots

<table>
  <tr>
    <td><img src="screenshots/analysis.png" alt="Analysis workspace"></td>
    <td><img src="screenshots/game-review.png" alt="Game review"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="screenshots/settings.png" alt="Customization settings"></td>
  </tr>
</table>

_Screenshots are captured at 60% zoom to show more of the interface._

## Features

- **Game analysis** — Analyze positions with local UCI chess engines.
- **Game review** — Review games, evaluate moves, and explore variations.
- **Opening explorer** — Explore chess openings and catalogued continuations.
- **Game collections** — Import, organize, search, and export PGN games.
- **Player insights** — Explore statistics from your game collections.
- **Customization** — Configure themes, board appearance, engines, and workspace layout.
- **Local-first** — Game collections and application data are stored locally.

## Installation

Download the latest Windows installer from [GitHub Releases](https://github.com/abrarishere/cheslyze/releases).

Choose either the `.exe` installer or `.msi` package and follow the installation instructions.

After installing, open Cheslyze and configure a UCI-compatible chess engine through the engine settings. Cheslyze does not include a chess engine.

## Development

### Requirements

- Node.js
- pnpm
- Rust (MSVC toolchain on Windows)
- Microsoft C++ Build Tools
- WebView2 Runtime
- Tauri platform prerequisites

### Setup

```bash
git clone https://github.com/abrarishere/cheslyze.git
cd cheslyze

pnpm install
pnpm tauri dev
```

### Production build

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm tauri build
```

Windows installers are generated under:

```text
src-tauri/target/release/bundle/
```

## Project structure

```text
src/
  app/          Application shell and workspace
  features/     Application features
  shared/       Shared UI components
  styles/       Global styles

src-tauri/
  src/          Rust backend
  icons/        Application icons
  capabilities/ Tauri permissions

public/         Static assets
scripts/        Development utilities
screenshots/    README screenshots
```

## Data and attribution

- Opening reference data is derived from [Lichess Chess Openings](https://github.com/lichess-org/chess-openings). See [SOURCE.md](src/features/openings/SOURCE.md).
- Chess piece artwork is by Colin M. L. Burnett, distributed under CC BY-SA 3.0. See [ATTRIBUTION.txt](public/pieces/cburnett/ATTRIBUTION.txt).

## Status

Cheslyze is an independent personal project. It is still evolving, and some functionality may have rough edges. Large database performance and broader compatibility have not been extensively tested.

Feedback and bug reports are welcome.

## Releases

[View all releases](https://github.com/abrarishere/cheslyze/releases)
