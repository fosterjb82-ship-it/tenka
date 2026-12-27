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
npm run sim -- 20 6 1   # headless AI games: [games] [clans] [first seed] [--difficulty=easy,normal,hard] [--neutral-turmoil] [--quiet]
```

## Layout

```
assets/        board art and click mask, map v0.3 (served at the site root)
art/           source art (map v0.2) that scripts/build-map-v03.py builds the board from
data/          map.json, clans.json, units.json, rules.json (all tunables),
               cards.era1-3.json, cards.clan.json, events.json
src/engine/    rules engine: pure TypeScript, no UI imports
src/ui/        React UI (board, panels, modals, menu)
src/ui/audio/  synthesized music and sound effects (Web Audio, no audio files)
src/ai/        AI players (ai.ts: one pure function from state to action)
scripts/       headless simulation; build-map-v03.py (rebuilds the board art, mask and map.json coordinates)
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

- **Your turn:** the *Your turn* panel lists every action as a button: Move, Sea March, Sail, Muster, Fortify, Trade, Develop, Diplomacy and Rest. Ones you can't take now are greyed out with the reason. *Diplomacy* lists every other clan with its provinces, castles, army and ally; you propose to one with a button, and clans that can't be asked say why. Pick one and it walks you through its steps (for Move: choose the starting province, how many units, then the destination; if units stay behind you can *Send another group* from the same province somewhere else, then *March* — all groups move as one action, and only one may attack), highlighting on the map what you can click at each step; you can also choose from the list in the panel. *Back* steps back, *Cancel* (or Esc) starts over. Free actions (selling rice, revealing a finished agenda) sit below and don't use your turn. Click a province for its tile, which has buttons to start a Move, Sail, Muster or Fortify there.
- **Cards:** each era opens with a draft (keep 6 of 8, passing the rest), then you get your clan card. Your hand is in the sidebar: reveal agendas when they're ready (free), Develop upgrades (your action). Tactics are offered when you fight. The market sells leftover cards (Trade, your action); prices drop each season. At an era's end you keep one card.
- **Events:** each season's event shows under the season name.
- **Alliances:** click *ally?* next to a clan in the table to propose (your action). You'll be asked in Winter whether to stay allied.
- **Turn banner:** the bar across the top says whose turn it is and what they're doing (the AI's reason, or the decision it's making), plus any battle under way. *Watch other players' turns* (on by default) plays the other clans slowly and draws each move on the map as an arrow in the clan's colour; turn it off and they play instantly.
- **Status bar:** under the banner, your clan at a glance: rice and money in large numbers (with what the Harvest brings and the Upkeep costs, marked in red if you'll come up short), your army and how many units are left to muster, castles and provinces (👑 if you hold Kyoto), cards, upgrades and ally. Every season-card effect still in force is shown on the right as a chip, naming the card and how long it lasts (hover for details). The bar lights up on your turn.
- **Pauses:** play stops for every new season card (shown big, with its art) and for every battle, yours included (the battlefield, the full result and dice; your own say *Victory!* or *Defeat*). Press *Continue* to go on.
- **Battlefield:** each battle dialog names the two sides in large plates in their colours, with crossed swords between them (supporters listed underneath), and crossed swords pulse on the map where the fighting is. Every battle is drawn as the two sides facing off, one figure per unit under its clan's banners, with supporters under their own banners, the castle and its walls behind the defenders, and ships for a landing from the sea. Each side's label gives its size. When the dice are settled the scene plays out: the armies clash, the fallen drop (ships sink), the routed and the beaten army flee, and the winner's banner is stamped across the field. *↻ Replay* plays it again.
- **Rolling the dice:** in a battle you're part of (attacking, defending or supporting) the dice lie face down until you press *🎲 Roll the dice!*; they tumble, land on their faces, and only then do the result, the battlefield animation and the next choice (reroll, casualties, retreat, *Continue*) appear. Other clans' battles roll by themselves. The dice and the victory or defeat sound play as the dice land.
- **Tactic cards in battle:** once the dice are rolled, each side's tactic shows as a picture chip (struck through if it was cancelled). Hover it for the full card and *In this battle*: what it actually did, such as the extra dice rolled, how many 5s it turned into casualties, whose support or dice it cancelled, who switched sides, units rallied or destroyed while fleeing, or why it had no effect.
- **Chronicle:** the game told as a story, era by era, written from the game log: season cards, battles, castles taken, Kyoto, alliances, betrayals, fallen lords, upgrades and the victory. *The story so far* opens when you continue a saved game; *📜 Chronicle* in the footer opens it at any time, and the end screen offers the whole tale. *Save as text* keeps a copy. In the Claude artifact, *Retell it with Claude* asks Claude for a freer telling of the same facts. *▶ Listen* reads the chronicle (or Claude's retelling) aloud, in a Claude voice in the artifact and with your browser's own voice elsewhere; the paragraph being read is highlighted and kept in view, the music drops while it speaks, and *Pause*, *Resume* and *Stop* control it.
- **Since your last turn:** at the start of your turn a short report lists what the other clans did: castles and provinces taken (red when they were yours), battles, upgrades and agendas (hover for the card), alliances, betrayals and fallen daimyo. Hovering a line lights up the place on the map.
- **Province tiles:** click any province or sea zone for its tile: a picture of the place as it is now (its land, castle and walls, port, and the troops standing there under their banners) with its details. Where your army or castle is, the tile has buttons to Move, Sea March, Sail, Muster or Fortify from there.
- **View map:** every dialog, battle results included, has *View map*, which tucks it into a bar so you can zoom and pan the map, then *Show again*.
- **Artwork:** every card, season event and action has a woodblock-style picture (SVG, in `src/ui/art/`); upgrades in play show as picture chips in your clan panel.
- **Decisions:** support (including bringing your own neighbouring units into your battle), tactics, daimyo rerolls, casualties, retreats, upkeep, draft picks and alliance offers appear as dialogs when they're yours.
- **Zoom:** mouse wheel or trackpad zooms at the pointer (up to 5×) any time; drag to pan when zoomed. Also the +, − and ⤢ buttons at the map's top right, the + / − / 0 keys, or pinch on a touch screen.
- **Legend:** the ? button (or L) opens a full legend: map symbols, clan colours, unit icons, routed units, fortify levels and highlight colours. Resting the pointer on the legend printed on the map opens it too.
- **Details:** rest the pointer for a second on a province or sea, a unit stack, a card, a clan (table or turn order), a unit type when choosing units, or the season's event, and a detail popup opens: income, castle, borders and armies; unit stats; full card rules and price; clan power and holdings.
- **Board:** chips show each army as unit icons with counts: kabuto helmet = daimyo, katana = samurai, straw hat and spear = ashigaru, horse = cavalry, matchlock = arquebusiers, sail ship = ships (the same icons appear in every panel and dialog; `src/ui/UnitIcon.tsx`). Dashed chips with ↯ are routed. Dark squares are castle fortify levels. Hover for details.
- **Sound:** music and effects start on your first click. *♪ Music* and *🔊 Sounds* (with volume sliders) are in the sidebar and on the menu; the settings are remembered.
- The game autosaves in the browser (Continue on the menu); Save/Load file and Export log are at the bottom of the sidebar.

## AI

`aiAction(state, data)` in `src/ai/ai.ts` picks the active clan's move, or answers its pending decision. It never looks at face-down tactic cards, and AI games replay exactly; its "noise" is a hash of the state, not extra randomness. Each move is checked with `validateAction` and falls back to Rest, and its reason is written to the log ("Oda (AI): attacks Mino (72% to win)").

- **Scoring:** every legal-looking march, Sea March, naval move, muster, fortify, card play, alliance and Rest gets a score; the best wins. Attacks are judged with the same battle simulator the odds display uses.
- **Priorities:** keep castles garrisoned against nearby threats, expand into empty provinces (money first when poor), attack when the odds clear the profile's threshold, push toward Kyoto from Era II, gang up on the province leaders, and take any move that wins on the spot. Island clans build fleets to reach the mainland. In its own battles it brings in neighbouring units when they raise its odds by 5 points or more (losing routs them). It doesn't split Moves yet: each AI Move sends one group.
- **Cards:** drafts by card value for its own clan and situation; picks tactics by re-running the battle odds with each one; develops and trades when it can afford to; reveals agendas as soon as they're met.

| Difficulty | Income | Behaviour |
|---|---|---|
| Easy | ×0.75 | lots of noise in its choices, attacks only at 70%+ odds, rough odds (60 simulated battles) |
| Normal | ×1 | a little noise, attacks at 65%+, 120 simulated battles |
| Hard | ×1.25 | no noise, attacks at 60%+, 250 simulated battles; knows when the game is about to end (final era with turmoil near the cap, or the last year) and then holds or storms Kyoto at almost any odds |

Simulation (`npm run sim`): 360 six-clan games with easy, normal and hard seats rotated: Hard wins 39%, Normal 32%, Easy 29%. With all-Normal tables no clan wins more than 25% (240 games: Oda 21%, Shimazu 21%, Tokugawa 16%, Mōri 15%, Uesugi 15%, Takeda 12%); games last about 3 years and 49 battles, and most are won by holding Kyoto at the end.

## Sound

Everything is synthesized in the browser with the Web Audio API (`src/ui/audio/`), so there are no audio files to license or load.

- **Instruments** (`synth.ts`): koto (plucked string, Karplus-Strong), shakuhachi (breathy flute with bends and vibrato), taiko, temple bell, wind chime, hyōshigi clappers, horagai conch horn, plus footsteps, waves, armour, coins, paper and hammering.
- **Music** (`music.ts`): made up as it plays in the *in* scale (D, E♭, G, A, B♭). *Peace*: slow koto phrases over a low drone, with silences and the odd shakuhachi line and temple bell. *War*: taiko patterns, a driving koto ostinato and shakuhachi calls. War plays while you are in a battle (or confirming an attack) and for a few seconds after.
- **Effects** (`cues.ts`): new log lines are mapped to cues (battle horn, dice, your battle won/lost, capture, march, sail, muster, fortify, cards, coins, season chime, events, alliances, betrayal, a fallen daimyo, turmoil at its cap, era gong, victory/defeat). At most three play per update, most important first, so fast AI turns don't pile up.

## Map v0.3

The board is cropped tighter around Japan than the v0.2 art (1030×1270 instead of 1200×1500), so the land fills about 19% of the map instead of 14% and shows about 18% larger. The open-ocean strips (S1 west, S5 east) were rebuilt at the new edges, and S5 now also touches S7 (Eastern Ocean: S4, S6, S7). Sea zones have anchors in open water, so fleets in every zone are drawn on the map. `python3 scripts/build-map-v03.py` regenerates everything from `art/` and checks that the sea zones that touch on the map are exactly the ones `map.json` lists as neighbours.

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
| Supporting your own battle | the attacker and the defender may each add their own ready (not routed) units next to the battle, like any supporter (no daimyo; ships next to a coastal battle). They roll with that side, can be casualties, and rout in place if it loses. Turncoat never flips a clan's own support |
| Splitting a Move | one Move may send several groups from one province to different destinations (`also` in the action). At most one group may start a battle; the peaceful moves happen first, so their units can support the battle |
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
| M4 | Board UI | Done |
| M5 | AI and headless simulation | Done |
| M6 | Polish for playtest | |
