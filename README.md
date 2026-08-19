# Command & Conquer — Operation Silent Dawn

**A browser-native C&C fan expansion by DRVsoft (2026), built on Aditya Ravi Shankar's open-source HTML5 engine.**

Two full campaigns (20 missions each), skirmish against a base-building AI, superweapons, air strikes, naval gunboats, weather, cutscenes and an original synthesized soundtrack — all in one dependency-free static folder that runs in any modern browser.

![Gameplay](docs/screenshots/gameplay.gif)

## Play it

Any static file server works — no build step, no dependencies:

```bash
git clone https://github.com/YOURNAME/operation-silent-dawn.git
cd operation-silent-dawn
python3 -m http.server 8000
# open http://localhost:8000
```

Or enable **GitHub Pages** (Settings → Pages → deploy from `main`, root) and play it straight from your repo URL.

## Screenshots

| Main menu | Theater map briefing |
|---|---|
| ![Menu](docs/screenshots/menu.png) | ![Theater map](docs/screenshots/theater-map.png) |

| Storm assault (Act II) | Night operations |
|---|---|
| ![Rain battle](docs/screenshots/battle-rain.png) | ![Night ops](docs/screenshots/night-ops.png) |

## Features

**Campaigns & modes**
- **GDI campaign — 20 missions**: from the Silent Dawn beach landing through warlord Vasska's rise and the return of the Black Hand
- **Nod campaign — 20 missions**: the Brotherhood's conquest of the Sarpedon Peninsula and the Long War against GDI's counter-offensive
- **Skirmish**: 6 maps, either faction, 3 difficulties, versus an AI commander that deploys, expands and rebuilds its own base
- Animated intro/finale cutscenes, theater-map briefings with typewriter EVA transmissions, battle statistics, saved progress

**Combat**
- 20+ unit and structure types: infantry (minigunners, grenadiers, rocket soldiers), light/medium/mammoth tanks, flame tanks, buggies, Hum-Vees, APCs, harvesters, gun turrets, guard towers and the **Obelisk of Light**
- **Superweapons**: GDI Ion Cannon and Nod Nuclear Strike, powered by your uplink — and the enemy fires back until you kill theirs
- **Air support**: Orca / Apache two-ship strafing runs on call
- **Navy**: gunboats patrol the coastal lanes and shell targets ashore
- Unit **veterancy** (kills earn chevrons, damage and healing), a faction-aware wave AI, and per-mission tech trees

**Presentation**
- Crisp 1.5× pixel-scaled display with **fullscreen** (F)
- **Radar minimap** with fog of war and click-to-scroll
- Night, dusk and **storm** missions with animated rain and lightning
- Tank tracks, scorch marks, battle smoke, muzzle flashes, hit flashes, drop shadows, screen shake, water shimmer
- **Original synthesized soundtrack** (3 tracks, generated procedurally — `M` mutes) plus synthesized weapon SFX and announcer voice alerts

## Controls

| Action | Input |
|---|---|
| Select / move / attack | Click, drag-select, Shift+click adds |
| Deploy MCV | Move it, then click it |
| Build | Sidebar tab (right edge); left column = structures, right = units |
| Superweapon / airstrike | Charge buttons, top-left of battlefield |
| Scroll | Screen edge, arrow keys, or click the minimap |
| Control groups | Ctrl + 0–9 |
| Pause / music / fullscreen | P / M / F |

## Tech notes

- Pure JavaScript + Canvas 2D on jQuery 1.6 — one game file, no build system
- Missions 8–20 of each campaign are produced by a **terrain-aware operation generator** (tiered bases, patrols, navies, weather) with hand-written briefings
- All new art (new vehicle sprites, infantry, aircraft, gunboat, obelisk, tactical map) is **generated procedurally** by the scripts in `tools/`, derived from the original sprite sheets or drawn from scratch
- Music and SFX are **synthesized from code** (`tools/gen_audio.py`) — no sampled audio was added

## Credits & legal

- Original HTML5 engine and demo: **[Aditya Ravi Shankar](https://www.adityaravishankar.com)** — [original repository](https://github.com/adityaravishankar/command-and-conquer)
- Campaign expansion, new systems and generated assets: **DRVsoft, 2026**
- Original Command & Conquer sprites and sounds are the property of **Electronic Arts / Westwood Studios**

This is a **non-commercial fan project and technical demonstration**, published in the same spirit and with the same disclaimers as the original 2011 repository. No commercial use is intended or permitted. If you are a rights holder and want something changed or removed, open an issue.
