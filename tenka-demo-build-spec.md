# Tenka — Playable Demo Build Spec (for Claude Code)

> **Purpose:** the handoff for a Claude Code session to build the first playable demo of Tenka: **one human player against up to five computer-controlled clans**, on one device.
> **Status:** v0.1 build spec, 2026-12-03. Based on the Tenka GDD v0.7 (`tenka/tenka-gdd.md` in the Game Development project). Where the GDD left a value open, this spec fixes a **demo default** so the game can be built and played. Every number marked *[tunable]* lives in `rules.json`, not in code.
> **Companion files** (put them in the repo's `/assets` and `/data` folders): `tenka_map_v02.png` (board art, 1200×1500), `tenka_map_v02_regions.png` (click mask), `map.json` (provinces, sea zones, borders, label anchors).

---

## 1. What the demo is

A digital board game of clan warfare in Sengoku-era Japan. Players lead historical clans, draft cards each era, spend 3 actions a season, fight dice-and-card battles, and race to take and hold **Kyoto**.

### In scope
| Feature | Notes |
|---|---|
| 1 human + 1–5 AI clans | Human picks a clan; AI fills the rest. Default: 6 clans. |
| Full game loop | Setup → 3 eras of seasons/years → victory check |
| All core systems | Actions, muster, march (land and sea), battles with support and tactics, rout, turmoil, eras, draft, market, alliances, upkeep, events, victory |
| Clan passives and clan cards | All 6 clans, Eras I–III |
| Data-driven content | Map, units, cards, events, clans, rules in JSON |
| Game log | Every action, roll and result in readable text |
| Save / load | Serialize game state to JSON (local storage + file export) |
| Debug panel | Reveal AI hands, add resources, set turmoil, jump to era, set RNG seed, export state |
| Headless simulation | AI-vs-AI games from the command line for balance stats |

### Out of scope (later)
- Online multiplayer and hot-seat (keep the engine multiplayer-ready: no "the human" special cases in rules code).
- Roads (no road network defined yet).
- Tribute and bribe diplomacy (only alliances in the demo).
- Final art, music, animation beyond simple moves and dice.
- Steam packaging and achievements.

### Tech **[confirm at the start of the session]**
- **TypeScript + Vite**, desktop browser first. Render with **React + SVG/Canvas** over the board PNG (or Phaser if preferred).
- **Rules engine is pure TypeScript with no UI imports.** State is one serializable object; every action is a pure function `(state, action) → state`. This gives save/load, replays, tests and headless sims for free.
- **Seeded RNG** for dice, shuffles and AI choices. A game replays exactly from `seed + action list`.
- **Vitest** unit tests for setup, each action, battle resolution, turmoil and victory.
- Electron or Tauri later for Steam.

---

## 2. Components and data

### Map (`map.json`)
- **30 land provinces**, **16 castles**, **10 sea zones**. Each province has: `id, name, region, type (rice|money|both), rice, money, castle, coast, port (sea zone id or null), home (clan id or null), neighbors[], seaZones[], anchor [x,y], maskColor`.
- Each sea zone has: `id, name, openOcean, trade (nanban|sakai|sado|null), coastalProvinces[], neighbors[], anchor, maskColor`.
- **Click detection:** sample `tenka_map_v02_regions.png` at the pointer. Red channel = province index + 1 (order of `provinces[]`); green channel = sea zone index + 1 (order of `seaZones[]`).
- **Anchors** are the best spot inside each region (board pixel coords) for placing unit stacks and labels.
- S1 and S5 are **open-ocean** zones: no coastline, no trade, no blockade.
- Tosa and Sado are islands: reachable only by sea.

### Clans
| Clan id | Name | Home | Color (RGB) |
|---|---|---|---|
| oda | Oda | owari | 178,40,38 |
| tokugawa | Tokugawa | mikawa | 74,122,58 |
| takeda | Takeda | shinano | 214,120,32 |
| uesugi | Uesugi | echigo | 108,74,150 |
| mori | Mōri | aki | 48,86,140 |
| shimazu | Shimazu | satsuma | 58,54,52 |

With fewer than 6 clans, unused clans' homes start **neutral** with a 3-ashigaru garrison *[demo default; GDD says regions are blocked off — revisit]*.

### Units *[tunable]*
| Unit | Cost | Hits on | Casualty on | Dice | Notes |
|---|---|---|---|---|---|
| Ashigaru | 1 rice | 5 | 6 | 1 | |
| Samurai | 2 rice | 4–5 | 6 | 1 | |
| Cavalry | 3 rice | 4–5 | 6 | 1 (2 when attacking) | |
| Arquebusier | 2 rice + 1 money | 4–5 | 5–6 | 1 | Unlocked by an Era II/III upgrade card or event |
| Ship | 2 money | 4–5 | 6 | 1 | Lives in sea zones; carries up to 3 land units |
| Daimyo | free, 1 per clan | — | — | adds 2 | Adds 2 dice + 1 reroll to his battle; see rules |

**Piece limits per clan (hard cap):** 10 ashigaru, 6 samurai, 4 cavalry, 4 arquebusiers, 4 ships, 1 daimyo *[tunable]*.

### Resources
- **Rice** and **money**, tracked per clan. No upper limit.
- Rice can be sold to the bank at **2 rice → 1 money** as a free action once per season *[tunable]*.

---

## 3. Setup

1. Human chooses a clan and the number of AI opponents (1–5) and AI difficulty.
2. Each clan starts with: **home province controlled** (castle, fortify level 1), **daimyo + 2 samurai + 3 ashigaru** at home, **3 rice + 2 money**, and **1 ship** in its home port's sea zone if it has a port. Takeda (no port) gets **1 cavalry** instead *[tunable]*.
3. Every other province is **neutral**. Neutral castles hold **2 neutral ashigaru**; **Kyoto holds 3**. Neutral provinces without castles are empty.
4. Turmoil = 0. Era = I. Year = 1. First player chosen at random.
5. **Era I draft** (Section 8). Each player also receives their **Era I clan card**.
6. Begin Year 1, Spring.

---

## 4. Turn structure

### Year and seasons
| Season | Steps |
|---|---|
| Spring | Draw Spring event → 3 action rounds |
| Summer | Draw Summer event → 3 action rounds |
| Autumn | Draw Autumn event → 3 action rounds → **Harvest** |
| Winter | Draw Winter event → **Upkeep** → turmoil +1 → peaceful alliance exits → era check → advance year |

- **Action rounds ("months"):** in turn order, each player takes **1 action**; repeat 3 times per season.
- **Turn order:** first player rotates one seat clockwise each season. At the start of each season, the **holder of Kyoto may choose to go first** instead; the rest keep their rotated order.
- **Victory check** at the end of every season (Section 10).
- **Routed units stand up** at the start of each season.

### Harvest (end of Autumn)
- Each clan gains the `rice` and `money` of every province it controls.
- **Trade:** each clan with a ship in a trade zone (`S2`, `S3`, `S9`) that also controls a port province on that zone gains **+2 money** per trade zone, unless an **enemy ship** is in the same zone (blockade) *[tunable]*.
- **Alliances:** each allied clan gains **1 rice + 1 money** (Tokugawa: 2 + 2).
- Upgrade cards that pay at Harvest pay now.

### Upkeep (Winter)
- Each clan pays **1 rice per 2 land units** on the board, rounded up; the daimyo is free *[tunable]*. Ships cost **1 money per 2 ships**, rounded up.
- If a clan can't pay, it removes units of its choice (AI: cheapest first) until it can. Removed units go back to the pool and **do not** count as casualties for turmoil.

---

## 5. Actions (one per month)

| Action | Rules |
|---|---|
| **March** | Move any number of units from one province you have units in to **one adjacent province**. Entering a province with enemy or neutral units starts a **battle**. Entering an empty province takes control of it. |
| **Sea March** | Move units from a coastal province through a chain of connected sea zones that **each contain at least one of your ships**, landing in a coastal province on the last zone. Capacity: 3 land units per ship in the **first** zone. Battle on landing as normal. |
| **Naval Move** | Move any number of ships from one sea zone to an adjacent zone. Entering a zone with enemy ships starts a **naval battle**. |
| **Muster** | At one castle you control: recruit up to **(fortify level + 1)** units, paying each unit's cost. Ships only at a castle with a `port`; they appear in that port's sea zone. Respects piece limits. |
| **Fortify** | Raise one controlled castle's fortify level by 1 (max 3) for **3 money** *[tunable]*. |
| **Develop** | Play a clan upgrade card from hand, paying its cost. It stays in play. |
| **Trade** | Buy one card from the market at its current price. |
| **Form Alliance** | Propose to another clan. It must accept (AI decides). Not allowed if either clan is already allied or the proposer is barred for betrayal. |
| **Play Agenda** | Reveal a completed secret agenda from hand and take its reward. *[demo default: revealing is a free action at any time on your turn]* |
| **Rest** | Gain 1 rice. |

**Control:** a province is controlled by the last clan to occupy it alone. Control stays when units leave. Units of different non-allied clans can never share a province (they fight). Allied units may pass through but **not end** a March in an ally's province.

---

## 6. Battles

### Who can be involved
- **Attacker:** the moving army. **Defender:** units in the province (or neutral garrison).
- **Support:** each other clan with **unrouted** units in a province **adjacent** to the battle (or ships in an adjacent sea zone for coastal battles) may support either side. Declared in turn order, before tactics. Daimyo can't support. Neutral garrisons get no support and play no tactics.

### Sequence
1. **Support** declarations.
2. **Tactics:** attacker and defender each choose one tactic card face down (or none); reveal together.
3. **Roll:** each unit rolls its dice (supporters roll too). Daimyo adds 2 dice and allows **one reroll** of any number of his side's dice, once.
4. **Defense:** each **Guard (1)** cancels one enemy **casualty (6)**. A defending castle cancels **hits equal to its fortify level** (applies only to the defender's side).
5. **Casualties:** each uncancelled casualty destroys one unit on the other side. Owners choose which (human: pick; AI: cheapest first, daimyo last). Supporting units can be chosen.
6. **Result:** count hits (4–5 for most units; 5 for ashigaru) **plus** casualties. More wins; **ties go to the defender**.
7. **Rout:** the loser's surviving units in the battle province are **routed** and retreat to an adjacent province they control or that is empty; if none, they're destroyed. The loser's supporters are routed in place. If the attacker loses, its army returns routed to the province it came from.
8. The winner holds or takes the province.

### Dice faces (d6)
| Roll | Result |
|---|---|
| 6 | Casualty (also counts as a hit) |
| 4–5 | Hit (ashigaru: 5 only) |
| 2–3 | Miss |
| 1 | Guard: cancels one enemy casualty |

### Routed units
- Shown tipped (greyed). They can't march, attack, support or roll.
- If attacked while routed and their side loses, they are **destroyed**.
- They stand up at the start of the next season.

### Daimyo
- Can be routed. Can only be **killed** if he is the **last unit** of his side in the battle when a casualty must be assigned.
- If killed: turmoil +2; he returns at the home castle next Spring (if the home is enemy-held, at any castle the clan controls; if none, the clan is eliminated from the race for Kyoto but keeps playing).

### Naval battles
Same dice and rules. Losing ships are routed and retreat to an adjacent zone (open ocean allowed).

### UI requirement
Before the human commits a March into battle, show **estimated win odds** (simulate 500 battles with the known information, no hidden tactics).

---

## 7. Turmoil and eras

- **Track:** 0–12 *[tunable]*. When it reaches 12, the **era ends at the end of the current season** (finish the season, then do Winter steps if it's Winter).
- **Triggers:**

| Event | Turmoil |
|---|---|
| A castle changes hands | +1 (Kyoto +2) |
| Fallen pile reaches 6 destroyed units (then the pile empties back to owners' pools) | +1 |
| A daimyo is killed | +2 |
| An alliance is betrayed | +2 |
| Every Winter | +1 |
| Event or card effects | ±1 as printed |

- **Era end:** discard all hands except **one card each** (player's choice; AI: highest value), clear the market, reset turmoil to 0, then run the next era's draft. Played upgrades stay.
- **Game end:** the end of **Era III**, or the end of **Winter of Year 5**, whichever comes first *[tunable]*.

---

## 8. Cards

### Draft (start of each era)
1. Shuffle that era's deck. Deal **8** to each player.
2. Each player keeps 1 and passes the rest left (era II: right; era III: left). Repeat until each player has kept **6**.
3. Leftover cards go to the **market** (max 6 slots; extra discarded).
4. Add each player's **clan card** for that era to their hand (7 cards).
5. A carried-over card from the last era is added too.

**Market:** buying costs the Trade action and money. A card enters at **3 money** and drops **1 per season** unbought (min 1). The Settsu (Sakai) controller pays **1 less** (min 1).

### Card types
- **Tactic:** played face down in a battle you fight in (attacker or defender only), then discarded.
- **Agenda:** kept secret; reveal when its condition is true for the reward; then discard.
- **Upgrade:** played with the Develop action; permanent.

### Era decks (48 cards each) *[tunable; values shown as Era I / II / III]*
**Tactics (25 per era; Era III adds Lightning Strike = 26)**

| Card | Copies | Effect (I / II / III) | Who |
|---|---|---|---|
| Spear Wall (yari-busuma) | 4 | +1 / +2 / +3 guards | Either |
| Fierce Assault | 3 | +1 / +2 / +3 dice | Attacker |
| Hold the Castle | 2 | Castle cancels +1 / +2 / +3 extra hits | Defender in a castle |
| Ambush | 3 | Your 5s also count as casualties; +0 / +1 / +2 dice | Either |
| Cavalry Charge | 3 | Your cavalry roll +1 / +1 / +2 dice each and their casualties resolve before the enemy's guards | Either |
| Ordered Retreat | 3 | If you lose, your units retreat without being routed; +0 / +1 / +1 guards | Defender |
| Ruthless Pursuit | 3 | If you win, destroy 1 / 2 / 3 routed enemy units | Either |
| Rally | 2 | Stand up your routed units in the battle; +0 / +1 / +2 dice | Either |
| Turncoat | 2 | Cancel one enemy supporter's dice; Era III: that supporter switches to your side | Either |
| **Lightning Strike** | Era III only, 1 | The defender can't retreat: if the defender loses, all its surviving units are destroyed. Cancels Ordered Retreat. | Attacker |

**Agendas (12 per era)**

| Card | Copies | Condition (I / II / III) | Reward (I / II / III) |
|---|---|---|---|
| Coastal Lord | 2 | Control 3 / 4 / 5 coastal provinces | 3 / 4 / 5 money |
| Breadbasket | 2 | Control 3 / 4 / 5 rice-producing provinces | 4 / 5 / 6 rice |
| Merchant Prince | 2 | Control 2 / 3 / 4 money provinces | 4 / 5 / 6 money |
| Castle Lord | 2 | Control 3 / 4 / 5 castles | Muster 2 / 2 / 3 free samurai at one castle |
| Proven in Battle | 2 | Win 2 / 3 / 3 battles this era | Turmoil −1 and 2 / 3 / 4 money |
| Humble the Mighty | 1 | Win a battle against the clan with the most provinces | Take any market card free |
| Envoy to the Capital | 1 | Have units in a province next to Kyoto at the end of a season | 2 / 3 / 4 money and +1 die in your next battle in Kyoto |

**Upgrades (11 per era)**

| Card | Copies | Cost | Effect (I / II / III) |
|---|---|---|---|
| Granary | 2 | 2 money | Winter upkeep −1 / −2 / −3 rice |
| Mint | 2 | 3 money | +1 / +2 / +2 money at Harvest |
| Training Grounds | 2 | 2 money | Samurai cost 1 less rice; Era III: cavalry too |
| Shipyard | 1 | 2 money | Ships cost 1 less money; Muster at a port may add +1 ship |
| Stone Walls | 2 | 3 money | Your castles cancel +1 hit (Era III: +2) |
| Archers' Practice / Arquebus Corps | 2 | 2 / 3 / 3 money | Era I: your ashigaru hit on 4–5 when defending. Era II–III: unlock arquebusiers |

### Clan passives and clan cards
| Clan | Passive | Era I | Era II | Era III |
|---|---|---|---|---|
| Oda | Market cards cost 1 less money | **Okehazama** (Tactic, attacker): defender's tactic and supporters are cancelled | **Nagashino Volley** (Tactic): your units cause casualties on 5–6 | **Tenka Fubu** (Agenda): control Kyoto + 2 adjacent castles → muster 1 free unit at every castle you control |
| Takeda | Cavalry may March 2 provinces (through empty or own provinces) | **Fūrinkazan** (Tactic): your cavalry roll 3 dice each | **Kai Gold Mines** (Upgrade, 2 money): +2 money at Harvest | **Mountain Fortress** (Upgrade, 3 money): your castles cancel +1 hit |
| Uesugi | Daimyo adds 3 dice instead of 2 | **Salt to the Enemy** (Agenda): in Winter, give a rival 2 rice → turmoil −1 and take any market card free | **Kawanakajima** (Tactic): if you win, the enemy daimyo is routed even if not last | **Echigo Levy** (Upgrade, 2 money): each Muster at your home adds 1 free ashigaru |
| Tokugawa | Alliance pays 2 rice + 2 money instead of 1 + 1 | **Years as a Hostage** (Agenda): stay in one alliance for 4 consecutive seasons → 3 money + 1 free samurai | **Mikawa Retainers** (Upgrade, 2 money): samurai cost 1 less rice | **Sekigahara** (Tactic): one enemy supporter switches to your side |
| Mōri | Ships cost 1 less money; ships roll 2 dice | **Itsukushima** (Tactic, attacker by Sea March): if the defender loses, its units are destroyed instead of routed | **Three Arrows** (Upgrade, 3 money): your stacks of 3+ units can't be routed | **Murakami Pirates** (Agenda): ships in 2 trade zones → enemy ships there routed, +3 money |
| Shimazu | +1 money whenever a Nanban event is drawn | **Tsurinobuse** (Tactic): reroll all your misses once | **Tanegashima Muskets** (Upgrade, 3 money): unlock arquebusiers; they cost 1 less money | **Unify Kyūshū** (Agenda): control Satsuma, Higo and Hizen plus 1 more province → turmoil −2, muster 3 free units |

---

## 9. Events (one deck per season, 8 cards each, reshuffled when empty)

| Season | Cards |
|---|---|
| **Spring** | Calm ×3; Planting Rains (rice provinces +1 rice next Harvest); Late Frost (−1 rice per clan next Harvest, min 0); Peasant Levy (ashigaru cost 0 rice this season, max 2 per Muster); Pilgrims to Ise (Ise controller +2 money); Spring Floods (no March into Mino, Owari or Ise this season) |
| **Summer** | Calm ×2; Typhoon (no Sea March or Naval Move this season; ships in S1, S5, S4 are routed); Drought (−1 rice per clan next Harvest); Ikkō-ikki Uprising (2 neutral ashigaru appear in Echizen or Kii if uncontrolled, else in the controller's weakest province, which becomes contested; turmoil +1); Plague in Camp (each clan's largest stack loses 1 unit); Summer Festival (all clans +1 rice); Sea Lanes Open (trade income +1 this year) |
| **Autumn** | Calm ×2; Bountiful Harvest (+1 rice per controlled rice province this Harvest); Poor Harvest (−1 rice per clan this Harvest); Nanban Ships Arrive (Hizen controller +3 money; an Arquebus Corps card is added to the market); Tax Revolt (the clan with the most provinces loses 2 money); Merchant Guilds (market prices −1 this season); Ronin for Hire (any clan may muster up to 2 samurai for money instead of rice this season) |
| **Winter** | Calm ×2; Harsh Winter (+1 upkeep per army outside your own provinces); Heavy Snow (no March into Echigo, Dewa, Mutsu, Etchū or Shinano next Spring); Mild Winter (upkeep −1); Imperial Edict (Kyoto holder gains 2 money; turmoil +1); Famine (any clan short on upkeep loses 1 extra unit); Court Intrigue (the clan with most money pays 2 to the clan with least) |

---

## 10. Victory

- **Domination:** at the end of any season, a clan controlling **Kyoto + 12 other provinces** wins immediately *[tunable]*.
- **Shogunate:** when the game ends (Era III ends or Winter of Year 5), the clan controlling **Kyoto** wins.
- If nobody controls Kyoto: most provinces wins; tie → most castles → most money.
- Only one winner. Allies don't share a win.

---

## 11. Alliances

- Formed with the Form Alliance action; the target must accept. **One alliance per clan.**
- Benefits: Harvest income (Section 4); allies may move through each other's provinces; allies don't fight.
- **Peaceful exit:** either ally may end it during Winter (no penalty).
- **Betrayal:** attacking an ally or supporting against them ends the alliance at once: turmoil +2, and the betrayer can't form an alliance until the next era.

---

## 12. AI players

Rule-based, seeded, readable in the log. Aim: beatable on Easy, a real fight on Normal.

### Action choice (each month)
Score every legal action with a utility function and take the best (ties broken by seeded RNG; Easy adds noise):

| Priority | Heuristic |
|---|---|
| 1. Defend | If an enemy army adjacent to one of my castles has more strength than my defenders, Muster there or March reinforcements in. |
| 2. Win now | If Domination is reachable this season, go for it. |
| 3. Kyoto | From Era II on, weight Kyoto heavily; attack it when estimated win chance ≥ 60% (Normal), 50% (Hard). |
| 4. Expand | March into empty neutral provinces adjacent to my territory; prefer castles, then money if money < 3, else rice. |
| 5. Attack | Attack a neutral garrison or enemy province when estimated win chance ≥ 65% (Normal). Prefer the clan leading in provinces. |
| 6. Build | Muster when upkeep stays affordable next Winter; Fortify a frontier castle; Develop an upgrade when affordable. |
| 7. Economy | Trade for a strong market card; otherwise Rest. |

**Strength estimate:** expected hits from the dice of each unit (ashigaru 0.33, samurai/cavalry/ship 0.5 per die), plus castle hits, plus 1 per likely supporter.

### Other AI decisions
- **Draft:** score cards for its clan and situation (tactics by power, agendas by how close it is, upgrades by economic value); keep the best.
- **Tactics in battle:** play the card that most raises win chance; keep Lightning Strike for Kyoto or a home castle.
- **Support:** support the side that isn't the province leader, never against an ally; skip if its supporting units would likely be destroyed.
- **Alliances:** propose to a non-adjacent clan in Era I; accept if the proposer isn't the leader; betray when the ally blocks a winning move or holds Kyoto.
- **Casualties:** cheapest units first, daimyo last.

### Difficulty
| Level | Income | Decision noise |
|---|---|---|
| Easy | ×0.75 | High |
| Normal | ×1.0 | Low |
| Hard | ×1.25 | None, plus looks one action ahead for battles |

---

## 13. UI and screens

1. **Main menu:** New Game (clan, number of AI, difficulty, seed), Continue, Load, Debug Sandbox.
2. **Board view:** the map PNG, unit stacks at province anchors (counts by type, routed shown tipped/grey), control markers in clan colors, castle fortify levels, ships in sea zones, the turmoil track, season/year/era banner.
3. **Clan panel:** rice, money, income preview, upkeep preview, piece pools, upgrades in play, alliance.
4. **Hand:** the human's cards; agendas show progress; drag or click to use.
5. **Action bar:** the legal actions this month; click a province or sea zone to target.
6. **Battle modal:** sides, supporters, odds before committing, tactic pick, dice animation, guards/casualties breakdown, result.
7. **Draft modal:** cards to pick, what's been kept.
8. **Market panel:** cards and prices.
9. **Event banner** at the start of each season.
10. **Game log:** every action and resolution step.
11. **End screen:** winner, how, stats, export log.
12. **Debug panel** (toggle).

**AI pacing:** AI turns animate with a short delay (adjustable, with an instant option).

---

## 14. Data files

```
/assets
  tenka_map_v02.png           board art 1200x1500
  tenka_map_v02_regions.png   click mask (R = province index+1, G = sea zone index+1)
/data
  map.json        provinces, sea zones, borders, anchors (provided)
  clans.json      id, name, home, color, passive, clan cards per era
  units.json      stats and costs, piece limits
  cards.era1.json cards.era2.json cards.era3.json
  events.json     4 seasonal decks
  rules.json      all tunables: start resources/forces, action count, upkeep, turmoil track and triggers,
                  draft sizes, market prices, victory thresholds, year cap, AI difficulty multipliers
```

Effects use a small set of typed handlers rather than code per card, for example: `addDice, addGuards, castleCancel, casualtyOn, noRout, destroyRouted, cancelTactic, cancelSupport, flipSupporter, preventRetreat, rerollMisses, standUp, gainRice, gainMoney, costModifier, upkeepModifier, unlockUnit, turmoil, marketFree, musterFree`.

Example card:
```json
{
  "id": "spear_wall_2", "name": "Spear Wall II", "type": "tactic", "era": 2, "copies": 4,
  "side": "either",
  "effects": [{ "type": "addGuards", "amount": 2 }],
  "text": "+2 guards. Ashigaru spear hedge (yari-busuma)."
}
```

---

## 15. Build milestones

| # | Milestone | Done when |
|---|---|---|
| M1 | Engine core | State model, setup, map loading, seasons/months, turn order, Harvest, Upkeep; tests pass |
| M2 | Movement and battles | March, Sea March, Naval Move, battle sequence, support, rout, daimyo, Fallen pile; tests for each step |
| M3 | Cards and eras | Draft, market, tactics, agendas, upgrades, clan cards, events, turmoil, era change, game end |
| M4 | Board UI | Map renders from data with click mask; human can take every action; log works |
| M5 | AI | AI plays a full game; headless 6-AI simulation runs from the CLI |
| M6 | Polish for playtest | Battle odds, save/load, debug panel, end screen |

**Demo definition:** M1–M6 done; a 1-human vs 5-AI game runs start to finish in roughly 2–4 hours (faster with instant AI).

**Simulation report:** win rate by clan, win type (Domination vs Shogunate), average game length in years, average eras, battles per game, most-picked cards. Flag any clan winning more than 25% of 6-player games.

---

## 16. Open questions (decide during or after the demo)

- [ ] Roads: define them, or drop "two provinces along a road"
- [ ] Fewer than 6 players: block regions (GDD) vs neutral garrisons (demo default)
- [ ] Unify Kyūshū difficulty (demo: Kyūshū + 1 province)
- [ ] Tribute and bribe diplomacy
- [ ] Final card balance and counts, all costs and numbers
- [ ] Hot-seat and online multiplayer
- [ ] Final title and art
