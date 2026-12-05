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
npm run sim -- 20 6 1   # headless games: [games] [clans] [first seed] [--neutral-turmoil]
```

## Layout

```
assets/        board art and click mask (served at the site root)
data/          map.json, clans.json, units.json, rules.json (all tunables),
               cards.era1-3.json, cards.clan.json, events.json
src/engine/    rules engine: pure TypeScript, no UI imports
src/ui/        React UI (board, panels, modals, menu)
src/ai/        AI players (placeholder bot for now)
scripts/       headless simulation
tests/         Vitest suites
```

### Engine rules of thumb

- `GameState` is one plain JSON object. Change it only through `applyAction(state, action)`, which returns a new state and never mutates its input.
- All randomness comes from the seeded RNG stored in the state, so a game replays exactly from its seed and action list.
- When the engine needs a choice mid-flow (upkeep disbanding, the Kyoto holder going first, battle support, tactic cards, daimyo rerolls, casualties, retreats, draft picks, the card kept at an era's end, alliance offers and Winter exits) it puts a `Decision` in `state.pending`; the next action must answer it. `defaultResponse(state)` gives a sensible answer to any of them.
- `estimateBattle(state, data, attack)` gives the odds the battle screen shows (500 simulated battles, no hidden information).
- Rules code never checks whether a clan is human or AI.
- Numbers live in `data/rules.json`, not in code. Cards and events are data too: each is a list of typed effects (`addDice`, `castleCancel`, `musterFree`, `noMarchInto`…) read by a small set of handlers, so there is no code per card.
- `createGame({ seed, players, options })`: `options.cards` and `options.events` (both on by default) switch the card and event systems off; the core-rules tests use that.

## Playing

Pick a clan, the number of AI opponents and a difficulty, then Begin.

- **Your turn:** click a province with your units, choose how many to send, then click a highlighted province (white: move, red: battle; you see the odds first). *Sea March* lands units via chains of your ships. Click a sea zone with your ships to sail them. Click one of your castles to muster or fortify. *Rest* and *Sell* are below.
- **Cards:** each era opens with a draft (keep 6 of 8, passing the rest), then you get your clan card. Your hand is in the sidebar: reveal agendas when they're ready (free), Develop upgrades (your action). Tactics are offered when you fight. The market sells leftover cards (Trade, your action); prices drop each season. At an era's end you keep one card.
- **Events:** each season's event shows under the season name.
- **Alliances:** click *ally?* next to a clan in the table to propose (your action). You'll be asked in Winter whether to stay allied.
- **Decisions:** support, tactics, daimyo rerolls, casualties, retreats, upkeep, draft picks and alliance offers appear as dialogs when they're yours.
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
| Turmoil track | 0–15 (spec: 12), so eras last longer (`turmoil.max`) |
| Taking a neutral castle | doesn't raise turmoil; only castles taken from a clan do (`turmoil.neutralCastleCounts`) |
| Fallen pile at 6 | the whole pile returns to the pools; neutral units don't count |
| Daimyo with home lost | returns at the clan's first castle in map order |
| Draft picks | everyone chooses, then all picks apply and packets pass; "left" is the next seat in seat order |
| Draft leftovers | fill the market up to 6 at 3 money; the rest are discarded; a full market drops its cheapest card for a Nanban arrival |
| Tactic cards | attacker chooses first, then the defender, both face down; revealed just before the roll; cancelling happens first |
| Extra dice from tactics | roll as samurai (ships in naval battles) |
| Rally | stands up the defender's routed units (the attacking army is never routed) |
| Turncoat (Eras I–II) / Turncoat III, Sekigahara | cancels the dice of / flips the enemy supporter with the most units in the battle |
| Ruthless Pursuit | destroys the most valuable routed enemy units from this battle (never a daimyo) |
| Ordered Retreat | the beaten defender's units, routed ones included, retreat standing |
| Kawanakajima ("enemy daimyo is routed even if not last") | read as: if you win, the enemy daimyo in the battle is killed |
| Itsukushima, Lightning Strike | the beaten defender's units are all destroyed, routed ones included |
| Three Arrows | a Mōri stack of 3+ units in one place isn't routed (battles, Typhoon, Murakami Pirates) |
| Archers' Practice | your ashigaru also hit on 4 when defending |
| Agendas | revealed as a free action on your own turn, any number per turn |
| Salt to the Enemy ("in Winter") | any time on your turn: there are no turns in Winter |
| Tenka Fubu ("Kyoto + 2 adjacent castles") | Kyoto + 2 castles within two provinces of it: only Ōmi is next to Kyoto on this map |
| Tenka Fubu, Castle Lord, Unify Kyūshū "free units" | free samurai (as many as the pool allows) |
| Envoy to the Capital | units next to Kyoto at the end of any season this era make it ready; the +1 die is used up by your next battle in Kyoto |
| Years as a Hostage | 4 season ends in a row in the same alliance |
| Battles won (Proven in Battle, Humble the Mighty) | attacker or defender only, not supporters; "the clan with the most provinces" counts ties |
| Harsh Winter ("+1 per army outside your own provinces") | +1 rice per province with your land units that isn't one of your castles (you always control a province you stand in alone, so the literal reading never applies) |
| Famine | a clan short on upkeep disbands one land unit more |
| Ikkō-ikki Uprising | picks Echizen or Kii at random; if it's held, the rebels take that holder's weakest empty province (non-castle, least income first); with none empty the rising fails |
| Plague in Camp | the largest stack loses its cheapest unit, back to the pool (no turmoil) |
| Ties for Tax Revolt / Court Intrigue | every tied leader pays / the first in turn order pays |
| Peasant Levy, Ronin for Hire | up to 2 ashigaru free of rice / up to 2 samurai paid in money instead of rice, per Muster |

## Milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Engine core: state, setup, map, seasons/months, turn order, Harvest, Upkeep | Done |
| M2 | Movement and battles | Done |
| M3 | Cards and eras: draft, market, tactics, agendas, upgrades, clan cards, events, alliances, era change | Done |
| M4 | Board UI | Done (AI clans use a placeholder bot until M5) |
| M5 | AI and headless simulation | |
| M6 | Polish for playtest | |
