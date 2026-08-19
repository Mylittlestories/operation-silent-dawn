# Contributing to Operation Silent Dawn

Thanks for stopping by, Commander. This is a non-commercial fan project — contributions of every size are welcome.

## Easy ways to help
- **Play and report**: balance feedback, bugs, broken missions → open an issue with the mission name and what happened
- **Design a mission**: describe a mission idea in an issue (map, tier, story hook) — good ones get built with the operation generator and shipped with credit
- **Code**: the whole game is one readable file, `js/cnc-campaign.js`. No build step: clone, `python3 -m http.server`, edit, refresh

## Ground rules
- Keep it non-commercial. Original C&C assets belong to EA/Westwood; new assets must be original or procedurally generated (see `tools/`)
- Test before PR: boot at least one mission of each campaign and a skirmish
- One feature per PR, keep the ES5 style of the codebase

## Project layout
| Path | What |
|---|---|
| `js/cnc-campaign.js` | The entire game |
| `tools/` | Python generators: sprites, audio, maps, team sheets |
| `images/`, `audio/` | Assets (originals + generated) |
| `docs/screenshots/` | README media |
