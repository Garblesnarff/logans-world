# Logan's World

A browser-first cooperative action RPG. Explore a world based on Logan's drawing, including a dragon on Mars.

## Project layout

- apps/web — camera, rendering, input and browser UI
- packages/content — validated balance data
- packages/simulation — shared game rules and combat
- assets — game art and sound
- docs — design decisions

Windfall Meadow is a local two-player movement prototype. Logan chose pixelated 3D. See [visual direction](docs/design.md#visual-direction).

## Development

Use Bun 1.4.4 from the repository root. After installation, launch with `bun run dev` and open the address it prints.

- `bun install --frozen-lockfile` installs all workspaces.
- `bun run check` type-checks sources, runs tests and builds the Three.js game in apps/web/dist/.

- `bun run test:e2e` plays the built game in a browser. Run `bun run build` first, and `bunx playwright install chromium` once, or set `CHROME_PATH`. Set `ARENA_SWIFTSHADER=1` on a machine without a graphics card.

GitHub runs both checks on every pull request.

The web workspace imports the simulation directly. Keep game rules free of browser APIs.
Press H for controls. Move together with WASD and arrows. Dodge with Space and right Shift. Drag to orbit, scroll to zoom, C to cycle locks, R to recenter and Enter to reset. Standard gamepads join with A. The first takes player two, the second takes player one. V passes camera control. A disconnected pad pauses play.

[Playtest evidence](docs/playtests/arena/README.md) · The tree has its own fight, see below.

[Design direction](docs/design.md)

## Content and rendering

See [architecture and balance settings](docs/architecture.md). Run `bun run validate:content` to check the game data.

**Picture HUD** · No words in normal play. H opens a help page for a grown-up. `?debug` shows the words of a developer. See [the HUD](docs/playtests/hud/README.md).

**Sweep drill** · T enters or leaves practice. F3 toggles trainer details. Enter resets both players. See [controls and evidence](docs/playtests/trainer/README.md).

**Beat the tree** · Press B, or throw at the tree in the meadow from near. Three team hits win the golden pickaxe. M mutes. See [rules and evidence](docs/playtests/treefight/README.md).

**Dig for gold** · Go down the blue stairs with the golden pickaxe. E (P1) or K (P2) swings at the gold wall and at the pillars. See [the first room](docs/playtests/first-room/README.md).

**Secret slime** · It hides in the bushes on the left of the meadow. One hero stands before it, the other hits its red side. It gives silver. The place is a proposal. See [the slime](docs/playtests/slime/README.md).

**Blue stairs** · Walk past the tree on the right and follow the pale road. The gate opens by itself. See [route and evidence](docs/playtests/route/README.md).
