<p align="center">
  <img src="docs/banner.png" alt="Operation Silent Dawn" width="880">
</p>

# Command & Conquer — Operation Silent Dawn

**A browser-native C&C fan expansion by DRVsoft (2026), built on Aditya Ravi Shankar's open-source HTML5 engine.**

[**▶ PLAY NOW in your browser**](https://mylittlestories.github.io/operation-silent-dawn/) · [**⬇ Download**](https://github.com/Mylittlestories/operation-silent-dawn/releases/latest) (unzip, double-click `index.html` — **no server needed**) · ![build](https://github.com/Mylittlestories/operation-silent-dawn/actions/workflows/package.yml/badge.svg)

Two full campaigns (20 missions each), skirmish against a base-building AI, superweapons, air strikes, naval warfare, weather, cutscenes and an original synthesized soundtrack — all in one dependency-free static folder that runs in any modern browser.

## What's new in Engine v3

- **VTOL gunship** — a heavy attack aircraft that takes off, strafes and orbit-attacks targets
- **Naval minefields** — the enemy lays mines across the coastal lanes; gunboats that close the range come up in a flash
- **Mission editor + TEST MISSION** — Act II operations are JSON specs: tweak map, side, enemy tier, weather and launch it live
- **Replay library** — every battle is recorded automatically (seed + click stream) and re-runs tick-for-tick
- **Tiberium that grows** — veins regrow and spread to neighbouring land during the battle
- **Settings screen** — render scale, FX quality, ambient lighting, animated water, shadows, high-contrast selection; persisted
- **HiDPI render pipeline** — 2× supersampled rendering, crisp on retina/4K; gameplay speed verified identical on 60 Hz and 144 Hz
- **Stereo synthesized soundtrack** — three original tracks, a tenor-sax lead over an industrial rhythm bed, 100% procedural
- **SCUD doctrine** — a third skirmish enemy style: a mixed GDI/Nod force with its own unit mix

![Gameplay](docs/screenshots/gameplay.gif)

## Play it

Three ways, zero dependencies:

1. **Online:** https://mylittlestories.github.io/operation-silent-dawn/
2. **Download & double-click:** grab the zip from [Releases](https://github.com/Mylittlestories/operation-silent-dawn/releases/latest) (or the artifact on any [Actions run](https://github.com/Mylittlestories/operation-silent-dawn/actions)), unzip, open `index.html`. Team sprite variants are precomputed, so it runs straight from disk — no server, no build step.
3. **Clone & serve** (for development): `python3 -m http.server 8000`

## Screenshots

| Main menu | Theater map briefing |
|---|---|
| ![Menu](docs/screenshots/menu.png) | ![Theater map](docs/screenshots/theater-map.png) |

| Storm assault (Act II) | Night operations |
|---|---|
| ![Rain battle](docs/screenshots/battle-rain.png) | ![Night ops](docs/screenshots/night-ops.png) |

| Engine v2: before → after (same mission, same frame) |
|---|
| ![Render engine v2 before/after](docs/screenshots/engine-v2-compare.png) |

### Engine v3

| VTOL gunship over a burning base — selected, info card below | Enemy naval minefield in the coastal lane (fog cleared by the patrol) |
|---|---|
| ![VTOL gunship](docs/screenshots/vtol.png) | ![Naval minefield](docs/screenshots/mines.png) |

| Mine detonation — shockwave ring + white core | Mature tiberium veins glowing through the fog |
|---|---|
| ![Mine detonation](docs/screenshots/detonation.png) | ![Tiberium glow](docs/screenshots/tiberium.png) |

| SCUD mixed-force doctrine (skirmish) | Settings screen (persisted) |
|---|---|
| ![SCUD doctrine](docs/screenshots/scud.png) | ![Settings](docs/screenshots/settings.png) |

| Mission editor — Act II ops as JSON specs | Replay library — deterministic seed + click stream |
|---|---|
| ![Mission editor](docs/screenshots/editor.png) | ![Replays](docs/screenshots/replays.png) |

## Features

**Campaigns & modes**
- **GDI campaign — 20 missions**: from the Silent Dawn beach landing through warlord Vasska's rise and the return of the Black Hand
- **Nod campaign — 20 missions**: the Brotherhood's conquest of the Sarpedon Peninsula and the Long War against GDI's counter-offensive
- **Skirmish**: 6 maps, either faction, 3 difficulties, versus an AI commander that deploys, expands and rebuilds its own base
- **SCUD doctrine (skirmish)**: a third enemy style — a mixed GDI/Nod force with its own support structures and unit mix, chosen from the skirmish screen
- Animated intro/finale cutscenes, theater-map briefings with typewriter EVA transmissions, battle statistics, saved progress
- **Mission editor**: Act II operations are compact JSON operation specs — edit map, start side, enemy tier, navy size and weather, duplicate or delete entries, export/import the spec as JSON, and fire off a live **TEST MISSION** from the editor
- **Replay library**: every battle is recorded automatically as a seed + click stream and can be re-run tick-for-tick; keep up to 12 replays, save them as files, import them back, delete them

**Combat**
- 20+ unit and structure types: infantry (minigunners, grenadiers, rocket soldiers), light/medium/mammoth tanks, flame tanks, buggies, Hum-Vees, APCs, harvesters, gun turrets, guard towers and the **Obelisk of Light**
- **VTOL Gunship**: a heavy player attack aircraft (weapons factory, $1,200) — takes off, strafes and orbit-attacks targets, shown on the radar like other aircraft
- **Naval mines**: enemy minefields laid across the coastal lanes — gunboats that close the range come up in a flash
- **Superweapons**: GDI Ion Cannon and Nod Nuclear Strike, powered by your uplink — and the enemy fires back until you kill theirs
- **Air support**: Orca / Apache two-ship strafing runs on call
- **Navy**: gunboats patrol the coastal lanes and shell targets ashore
- **Tiberium that grows**: veins regrow stage by stage during the battle and slowly spread to neighbouring land — keep harvesting
- Unit **veterancy** (kills earn chevrons, damage and healing), a faction-aware wave AI, and per-mission tech trees

**Command & controls**
- **Unit info card**: selecting units shows their stats — health, cost, speed, damage, range, sight and current status
- **Tactical hotkeys**: `A` select all ground units, `T` hold position, `X` toggle sell mode, `ESC` clear selection
- **Touch controls**: an on-screen right-button (bottom right) for move/attack orders — tap to select, drag to pan
- **Settings screen** (from the main menu): render scale (auto / 1× / 2×), ambient lighting, animated water, unit shadows, FX quality (low / medium / high) and high-contrast selection — persisted between sessions

**Presentation**
- **HiDPI render pipeline** — the battle renders to a 2× supersampled offscreen buffer, then scales to the display's device-pixel size, so pixel art stays crisp *and* UI text is smooth on retina/4K; **fullscreen** (F) scales cleanly at any size
- **requestAnimationFrame rendering** with a fixed 50 ms logic tick — the battlefield redraws every display frame (smooth cursor, tooltips and panning at any refresh rate) while all game logic still steps at 20 Hz; unit movement and orders run **only** on the logic tick, so gameplay speed is identical on a 60 Hz and a 144 Hz display
- Explosion shockwaves (expanding ring + white core), one-time **scorch decals** under destroyed buildings, mission transition wipes
- **Radar minimap** with fog of war, click-to-scroll and rain static on storm missions
- Night, dusk and **storm** missions with gradient sky tints, drifting cloud shadows, two-depth particle rain with water splashes, double-strike lightning
- Layered **atmosphere**: vignette focus, night floodlight pools around structures and units on both sides, green **tiberium glow** on mature veins
- Tank tracks, scorch marks, battle smoke, muzzle flashes, hit flashes, soft radial drop shadows, contact-shadow under buildings, ship wake rings, animated water surface, screen shake
- Viewport culling keeps large battles at a steady frame rate
- **Original synthesized soundtrack** (3 tracks — a tenor-sax lead over an industrial rhythm bed, all generated procedurally — `M` mutes) plus synthesized weapon SFX and announcer voice alerts

## Controls

| Action | Input |
|---|---|
| Select / move / attack | Click, drag-select, Shift+click adds |
| Deploy MCV | Move it, then click it |
| Build | Sidebar tab (right edge); left column = structures, right = units |
| Select all / hold / sell / clear | A / T / X / ESC |
| Superweapon / airstrike | Charge buttons, top-left of battlefield |
| Scroll | Screen edge, arrow keys, or click the minimap |
| Control groups | Ctrl + 0–9 |
| Pause / music / fullscreen | P / M / F |
| Touch: move/attack order | On-screen right-button (bottom right) |

## Tech notes

- Pure JavaScript + Canvas 2D on jQuery 1.6 — one game file, no build system
- **Render pipeline (v2):** game drawing targets a 2× offscreen "world" buffer in the classic 640×535 logical space, presented to the visible canvas (sized to device pixels) each display frame. A `requestAnimationFrame` loop drives rendering while a fixed 50 ms accumulator keeps logic at 20 Hz, so animation speed and gameplay are refresh-rate independent. **Speed fix:** unit movement/orders previously ran on every display frame (units moved at refresh-rate speed — up to 3× on a 60 Hz monitor); they are now gated to the logic tick and verified A/B against the original engine (px-per-tick within ~1–2%)
- **Engine v3 — determinism & tooling:**
  - All randomness (level generation, AI, weather, tiberium growth) comes from a single seeded **mulberry32** PRNG — skirmishes store their seed, Act II ops derive theirs from the mission id
  - A fixed `game.tick` clock (20 Hz) drives the tick-based periodics — AI waves, mission status, tiberium growth, weapon reloads — instead of wall-clock intervals
  - **Replays** re-run a battle from the recorded seed + click stream and match the original run tick-for-tick (verified in the smoke test)
  - a `window.__probe` test hook exposes game state for automated checks
- Missions 8–20 of each campaign are produced by a **terrain-aware operation generator** (tiered bases, patrols, navies, weather) with hand-written briefings
- All new art (new vehicle sprites, infantry, aircraft, gunboat, obelisk, tactical map) is **generated procedurally** by the scripts in `tools/`, derived from the original sprite sheets or drawn from scratch
- Music and SFX are **synthesized from code** — the soundtrack (`tools/gen_music.py`) builds a phase-continuous additive tenor-sax voice (per-note vibrato, breath noise, legato portamento, slap-tongue chucks, 1.9 kHz "straw peak") over kick/snare/hat, bass and pad beds, with a loop-safe mid/side stereo master (click-free loop fades, a light Haas width layer on pads and hats plus a double-tap room echo on the sax that sums back to the exact mono mix for phones, and adaptive headroom so the vorbis decode never clips); weapon SFX live in `tools/gen_audio.py`. Both need ffmpeg on the PATH (`pip install imageio-ffmpeg` provides a static binary). No sampled audio was added
- **Smoke test** (`tools/smoke_test.js`): boots the game under jsdom and drives it end-to-end — menu, skirmish launch, AI behaviour, VTOL flight, mine detonation, tiberium growth, hotkeys, settings persistence, mission editor, replay determinism (27 checks): `cd tools && npm install && node smoke_test.js`

## Credits & legal

- Original HTML5 engine and demo: **[Aditya Ravi Shankar](https://www.adityaravishankar.com)** — [original repository](https://github.com/adityaravishankar/command-and-conquer)
- Campaign expansion, new systems and generated assets: **DRVsoft, 2026**
- Original Command & Conquer sprites and sounds are the property of **Electronic Arts / Westwood Studios**

This is a **non-commercial fan project and technical demonstration**, published in the same spirit and with the same disclaimers as the original 2011 repository. No commercial use is intended or permitted. If you are a rights holder and want something changed or removed, open an issue.
