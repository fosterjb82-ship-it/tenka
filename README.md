# Tenka

A digital board game of clan warfare in Sengoku-era Japan: one human against up to five AI clans.
See [`tenka-demo-build-spec.md`](tenka-demo-build-spec.md) for the full demo spec.

## Stack

TypeScript + Vite + React (SVG over the board image), Vitest for tests, npm.

## Running

```bash
npm install
npm run dev        # play in the browser (http://localhost:5173)
npm run build      # static build in dist/ (runs from any folder or static host)
npm test           # unit tests
npm run typecheck
npm run sim -- 20 6 1   # headless games: [games] [clans] [first seed] [--no-neutral-turmoil]
```

## Layout

```
assets/        board art and click mask (served at the site root)
data/          map.json, clans.json, units.json, rules.json (all tunables)
src/engine/    rules engine: pure TypeScript, no UI imports
src/ui/        React UI (board, panels, modals, menu)
src/ai/        AI players (placeholder bot for now)
scripts/       headless simulation
tests/         Vitest suites
```

### Engine rules of thumb

- `GameState` is one plain JSON object. Change it only through `applyAction(state, action)`, which returns a new state and never mutates its input.
- All randomness comes from the seeded RNG stored in the state, so a game replays exactly from its seed and action list.
- When the engine needs a choice mid-flow (upkeep disbanding, the Kyoto holder going first, battle support, daimyo rerolls, casualties, retreats) it puts a `Decision` in `state.pending`; the next action must answer it. `defaultResponse(state)` gives a sensible answer to any of them.
- `estimateBattle(state, data, attack)` gives the odds the battle screen shows (500 simulated battles, no hidden information).
- Rules code never checks whether a clan is human or AI.
- Numbers live in `data/rules.json`, not in code.

## Playing

Pick a clan, the number of AI opponents and a difficulty, then Begin.

- **Your turn:** click a province with your units, choose how many to send, then click a highlighted province (white: move, red: battle; you see the odds first). *Sea March* lands units via chains of your ships. Click a sea zone with your ships to sail them. Click one of your castles to muster or fortify. *Rest* and *Sell* are below.
- **Decisions:** support, daimyo rerolls, casualties, retreats and upkeep appear as dialogs when they're yours.
- **Board:** chips show units (D daimyo, S samurai, A ashigaru, C cavalry, Q arquebusiers, ⛵ ships); dashed chips with ↯ are routed. Dark squares are castle fortify levels. Hover for details.
- The game autosaves in the browser (Continue on the menu); Save/Load file and Export log are at the bottom of the sidebar.

## Demo rule defaults (spec gaps)

Where the spec leaves a rule open, the engine uses these defaults. Most can be switched in `data/rules.json`.

| Rule | Default |
|---|---|
| Neutral castle fortify level | 1 |
| Difficulty income multiplier | applies to all Harvest income, rounded down |
| Tie after provinces, castles and money | earliest seat wins |
| Can't pay upkeep | remove exactly the shortfall |
| Guard-cancelled casualty | still scores as a plain hit, but kills nobody (`battle.guardCancelsScore`) |
| Castle cancelling | plain hits first, then casualties (`battle.castleCancelsCasualties`) |
| Daimyo bonus dice | roll like samurai |
| Who picks casualties | the attacker or defender picks for its whole side, supporters' units included |
| Defeated neutral garrison | destroyed (`battle.neutralLosersDestroyed`) |
| Retreat into an empty province | takes control (`battle.retreatTakesControl`) |
| Beaten Sea March landing | falls back, routed, to the province it sailed from |
| Naval battles | no support (`battle.navalSupport`) |
| Ships of different clans | may share a zone (Oda and Tokugawa start in S4); a Naval Move into enemy ships starts a battle |
| Marching into an ally's province | betrayal, then battle |
| Taking a neutral castle | counts as changing hands for turmoil (`turmoil.neutralCastleCounts`) |
| Fallen pile at 6 | the whole pile returns to the pools; neutral units don't count |
| Daimyo with home lost | returns at the clan's first castle in map order |

## Milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Engine core: state, setup, map, seasons/months, turn order, Harvest, Upkeep | Done |
| M2 | Movement and battles | Done |
| M3 | Cards and eras | |
| M4 | Board UI | Done (AI clans use a placeholder bot until M5) |
| M5 | AI and headless simulation | |
| M6 | Polish for playtest | |
