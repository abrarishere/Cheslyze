# Cheslyze

> A lightweight, customizable chess-analysis desk, inspired in part by [En Croissant](https://github.com/franciscobsalgueiro/en-croissant).

Screenshots are captured at 60% zoom to show more of the interface vertically. Their theme is custom too. You can change it in Settings.

<table>
  <tr>
    <td><img src="screenshots/analysis.png" width="420" alt="Analysis workspace"></td>
    <td><img src="screenshots/game-review.png" width="420" alt="Game review"></td>
  </tr>
  <tr>
    <td><img src="screenshots/settings.png" width="420" alt="Customization settings"></td>
  </tr>
</table>

### Inside Cheslyze

- **Analyze** games with local UCI engines, review moves, and explore lines.
- **Keep context** with the move explorer visible while using engine, notes, or opening tools.
- **Explore** openings from your game collection; import, organize, and export PGNs.
- **Make it yours** with themes, board, engine, and workspace settings.

*A personal project, still early:* it feels lightweight in my use, but large databases aren't tested. Puzzle training isn't included yet; expect rough edges and report any lag or bugs.

## Releases

Check the [GitHub Releases](https://github.com/abrarishere/cheslyze/releases) page for downloadable builds.

## Development

Requires Node.js, pnpm, Rust, and the Tauri prerequisites for your platform.

```sh
pnpm install
pnpm tauri dev
```
