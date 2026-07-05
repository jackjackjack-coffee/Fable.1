# FLASHPOINT: COMMAND

**A modern-era operational war simulator for the browser.** Six theaters, combined-arms
combat on a hex map, fog of war, supply lines, amphibious invasions, off-map air power,
weather, and an AI opponent that fights for objectives — in the tradition of operational
wargames like *Flashpoint Campaigns*, *WARNO*'s Army General, and *Command: Modern Operations*.

No build step, no dependencies, no assets to download. Open it and play.

![Main menu](docs/screenshots/01_menu.png)

## Running the game

```bash
# from the repo root — any static server works
python3 -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` directly from disk also works in most browsers; a local server is
recommended so saved games persist reliably.)

## The six operations

Scenario situations are grounded in published defense wargaming — the same flashpoints
professional wargamers study:

| # | Operation | Theater | Inspiration |
|---|-----------|---------|-------------|
| 1 | **Border Flashpoint** | Training range | Guided tutorial with per-turn advisor tips |
| 2 | **Corridor of Iron** | Suwałki Gap, Baltics | RAND's Baltic defense wargames — can NATO keep the corridor open against a two-pincer attack from Kaliningrad and Belarus? |
| 3 | **Strait of Fire** | Taiwan | CSIS *"The First Battle of the Next War"* — an amphibious armada, missile umbrellas, typhoon-season air power, and a defense trading ground for time |
| 4 | **Thunder in the North** | Korean DMZ | Massed artillery against a capital within range of the border; infiltrators already south of the line |
| 5 | **Desert Lance** | Strait of Hormuz | A closed chokepoint, coastal missile batteries, island outposts, and naval task forces |
| 6 | **Azure Shore** | Black Sea coast | You command the *landing*: naval gunfire, beachheads, a river line, and a race against operational reserves |

Every scenario is playable from **either side**, at three difficulty levels, with its own
victory conditions, reinforcement schedules, and weather patterns.

![Taiwan invasion](docs/screenshots/06_taiwan_landing.png)

## What's simulated

- **Combined arms** — 16 unit types: infantry, mechanized, MBTs, recon, tube & rocket
  artillery, SAM/SPAA, attack helicopters, special forces, engineers, HQs, destroyers,
  cruisers, landing ships, and militia. Damage depends on attack vs. the target's class
  (soft / hard / air / naval), strength, veterancy, terrain, and entrenchment.
- **NATO-style symbology** — units render as proper APP-6-flavored counters with strength
  bars, veterancy pips, and dig-in chevrons.
- **Terrain that matters** — forests, hills, cities and mountains protect; rivers and
  marshes kill; roads double your pace; mountains stop wheeled vehicles cold.
- **Fog of war** — you see what your units see. Recon sees far, special forces stay hidden
  until adjacent, drones buy you a window anywhere on the map. Hidden units cause
  surprise-contact stops.
- **Supply** — trace to an HQ, a friendly objective, or a landing ship offshore. Cut-off
  units fight at 40% penalty and bleed strength. Deep-recon teams live off the land.
- **Off-map support** — spend Command Points on airstrikes, SEAD, all-weather cruise
  missiles, drone recon, and emergency resupply. SAM umbrellas degrade air missions;
  storms ground them entirely.
- **Naval & amphibious war** — shore bombardment, fleet air defense, and landing ships
  that carry two units onto hostile beaches (the AI runs its own landings).
- **Zones of control, retreats, morale, experience** — units gain veterancy in combat,
  break and fall back when mauled, and die in pockets when there's nowhere to run.
- **Decisive objectives** — seize the enemy capital and hold it through a full enemy turn
  to end the war at a stroke; otherwise win on victory points at the time limit.
- **Weather** — clear / overcast / storm fronts shift each turn and choke air power.
- **Auto-save** — progress is saved every turn; continue from the main menu.

![Korean winter front](docs/screenshots/scn_korea.png)

## Controls

| Input | Action |
|-------|--------|
| Left-click | Select unit / move / attack / target missions |
| Right-click or `Esc` | Cancel / deselect |
| Drag | Pan the map |
| Scroll wheel | Zoom |
| `E` | End turn |
| `N` | Next unit with orders remaining |
| `H` | Field manual |

## Architecture

Plain HTML5/Canvas/JS — no frameworks, no build.

```
index.html          screens & field manual
css/style.css       command-console theme
js/hex.js           hex math: odd-r offset grid, Dijkstra reachability, ZOC stops
js/map.js           terrain definitions, theme palettes (temperate/winter/desert/tropical)
js/data_units.js    unit type catalog
js/data_scenarios.js six scenarios: ASCII maps, orders of battle, objectives, reinforcements
js/game.js          simulation engine: turns, combat, fog, supply, transport, missions, victory
js/ai.js            AI commander: artillery doctrine, objective play, amphibious landings
js/render.js        canvas renderer: terrain, counters, overlays, weather, combat FX
js/ui.js            HUD, input, briefings, AI-turn pacing, tutorial advisor
js/audio.js         synthesized sound effects (WebAudio, zero assets)
tools/validate.js   scenario data linter (node tools/validate.js)
```

## Testing

- `node tools/validate.js` — checks hex math plus every scenario for unknown terrain,
  out-of-bounds/stacked/impassable unit placements, unreachable objectives, bad
  reinforcement schedules, and starting supply coverage.
- The game has been exercised end-to-end in headless Chromium (menu → briefing → combat →
  support missions → AI turns → save/load → all six scenarios → AI amphibious landings →
  full AI-vs-AI runs to completion) with zero console errors.

## Design sources

Scenario situations were researched from public wargaming literature:

- CSIS, [*The First Battle of the Next War: Wargaming a Chinese Invasion of Taiwan*](https://www.csis.org/analysis/first-battle-next-war-wargaming-chinese-invasion-taiwan)
- CSIS, [*Lights Out? Wargaming a Chinese Blockade of Taiwan*](https://www.csis.org/analysis/lights-out-wargaming-chinese-blockade-taiwan)
- CSIS, [Wargaming and Scenarios research hub](https://www.csis.org/topics/wargaming-and-scenarios)
- Genre references: [WARNO campaigns](https://warno.fandom.com/wiki/Campaigns_and_missions),
  [Command: Modern Operations community scenarios](https://command.matrixgames.com/?p=5199)

*FLASHPOINT: COMMAND is a work of fiction for entertainment; unit rosters and outcomes are
abstractions, not predictions.*
