# Logan's World

A browser-first cooperative action RPG. Explore a world based on Logan's drawing, including a dragon on Mars.

## Project layout

- apps/web — camera, rendering, input and browser UI
- packages/content — validated balance data
- packages/simulation — shared game rules and combat
- assets — game art and sound
- docs — design decisions

Initial scaffold only. The first playtest should cover two-player movement, free camera rotation, zoom and locked views. Logan chose pixelated 3D. See [visual direction](docs/design.md#visual-direction).

## Development

Use Bun 1.4.4 from the repository root.

- `bun install --frozen-lockfile` installs all workspaces.
- `bun run check` type-checks sources, runs tests and builds the browser module in dist/.

The web workspace imports the simulation directly. Keep game rules free of browser APIs.
This scaffold has no playable screen or development server yet.

[Design direction](docs/design.md)

## Content and rendering

See [architecture and balance settings](docs/architecture.md). Run `bun run validate:content` to check the game data.
