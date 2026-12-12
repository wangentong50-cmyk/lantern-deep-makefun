# lantern-deep-makefun

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/wangentong50-cmyk/lantern-deep-makefun/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/wangentong50-cmyk/lantern-deep-makefun/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Deep** — twelve procedurally generated maze depths, one lantern, and a map you draw by surviving. Find each key in the dead ends, open its locked door, dodge five kinds of hunters, fill in the map, grab the Depth Relic, and reach the glowing way down before your oil runs out.

## What's inside

- **12 depths, 3 maze generators** — recursive backtracker, Kruskal and Prim, braided with loops so chases can be escaped; each depth has its own biome palette, lore line, size, darkness and hunter mix, from The Sunken Steps to The Heart of the Maze.
- **Keys and locked doors, always solvable** — bronze and silver doors sit on the solution path; each key hides in the region reachable before its door.
- **Five hunter AIs** — patrolling Lantern Wardens, pathfinding Hollow Stalkers, fast light-fearing Cinder Spiders, wall-blinking Oil Wisps that drink your oil, and Gate Brutes that guard keys and charge.
- **Lantern oil and fog of war** — light radius shrinks as oil burns; the sidebar map fills in only where your lantern has been (full chart on `M`).
- **Loot and systems** — gems, coins, oil, flares, bombs for cracked walls, healing draughts, survey scrolls, chests, a Depth Relic, loot combos, spike and gas traps, rune teleporters, pressure plates with iron gates, and shrines.
- **Roguelite perks** — choose 1 of 3 blessings at shrines and after every cleared depth; they stack for the run.
- **Timed, counted, saved** — per-depth timer, explored %, score breakdown (loot + time + exploration + untouched + relic), depth select, best scores, 8 achievements, 3 difficulties, a daily-seed mode, and a localStorage save.
- **Synthesized sound** — WebAudio footsteps, keys, doors, alerts, flares, bombs and a depth-deepening ambient drone; no audio files, no network requests, no libraries.

## Controls

WASD / arrows or click a tile to pathfind · Shift sprint · Space dash · `F` flare · `B` bomb · `Q` heal · `M` map · `H` help · `P` pause · `N` mute. Touch drag also moves.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` through any static file server. The make.fun entry program is `main.ts` (Node 22): `MAKEFUN_OUTPUT_DIR=out node main.ts` writes the dossier and copies `game/` and `screenshots/` to `out/`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=4sf28k82&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
