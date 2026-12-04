# Tenka

A digital board game of clan warfare in Sengoku-era Japan: one human against up to five AI clans.
See [`tenka-demo-build-spec.md`](tenka-demo-build-spec.md) for the full demo spec.

## Stack

TypeScript + Vite + React (SVG over the board image), Vitest for tests, npm.

## Running

```bash
npm install
npm run dev        # app (M1: engine preview page only)
npm test           # unit tests
npm run typecheck
npm run sim -- 20 6 1   # headless games: [games] [clans] [first seed]
```

## Layout

```
assets/        board art and click mask (served at the site root)
data/          map.json, clans.json, units.json, rules.json (all tunables)
src/engine/    rules engine: pure TypeScript, no UI imports
src/ui/        React UI
scripts/       headless simulation
tests/         Vitest suites
```

### Engine rules of thumb

- `GameState` is one plain JSON object. Change it only through `applyAction(state, action)`, which returns a new state and never mutates its input.
- All randomness comes from the seeded RNG stored in the state, so a game replays exactly from its seed and action list.
- When the engine needs a choice mid-flow (e.g. upkeep disbanding, the Kyoto holder going first) it puts a `Decision` in `state.pending`; the next action must answer it.
- Rules code never checks whether a clan is human or AI.
- Numbers live in `data/rules.json`, not in code.

## Milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Engine core: state, setup, map, seasons/months, turn order, Harvest, Upkeep | Done |
| M2 | Movement and battles | |
| M3 | Cards and eras | |
| M4 | Board UI | |
| M5 | AI and headless simulation | |
| M6 | Polish for playtest | |
