# Launch Kit — Operation Silent Dawn (Engine v3)

Everything below is ready to copy-paste. Post the GIF everywhere — it does the selling.
The v3 wave leads with three new things: **VTOL air power, naval minefields, and the replay/mission-editor tooling** — plus the new **stereo sax soundtrack**.

Live: https://mylittlestories.github.io/operation-silent-dawn/
Source: https://github.com/Mylittlestories/operation-silent-dawn

---

## 1) GitHub repo (already done — keep it fresh)

- **Description:** `Browser-native C&C fan expansion: 40-mission dual campaign, VTOL air power, naval mines, mission editor, replays and a synthesized stereo sax soundtrack — pure JS/Canvas, no install.`
- **Topics:** `command-and-conquer` `tiberian-dawn` `real-time-strategy` `rts` `html5-game` `canvas` `javascript-game` `fan-game` `procedural-generation` `retro-gaming` `browser-game` `game-development`
- **Pages:** deployed from `main` — every push updates the live site automatically.
- **Releases:** version tags `v*` auto-build the downloadable zip via the `Package game` workflow.
- Pin the repo on your profile; keep the playable link in the About homepage field.

## 2) Show HN (Hacker News) — best single traffic source for this

**Title:**
`Show HN: I turned a 2011 HTML5 Command & Conquer demo into a 40-mission RTS with air power and replays`

**Text (first comment):**
> In 2011 Aditya Ravi Shankar open-sourced a proof-of-concept C&C clone in pure JS/Canvas. I picked it up and kept going. Today it is a 40-mission dual campaign (GDI and Nod) with briefings and cutscenes, skirmish against an AI that builds its own base, ion cannon/nuke superweapons, VTOL gunships, naval minefields, weather, and a radar minimap — still one static folder with no build step (jQuery 1.6 and all).
>
> This release is about engineering: a fully deterministic tick engine (replays re-run any battle tick-for-tick from a seed + click stream), a mission editor where Act II missions are JSON specs you can tweak and launch live, and a HiDPI render pipeline that renders at 2× supersampling with gameplay speed verified identical on 60 Hz and 144 Hz.
>
> Everything new is procedural — the sprites are derived from the original sheets with PIL, missions 8–20 come from a terrain-aware generator, and the soundtrack (three tracks, tenor-sax lead) is synthesized from numpy. Playable link + source in the repo. Non-commercial fan project; original assets belong to EA.

Post Tue–Thu, 14:00–16:00 UTC. Stay in the thread for 3–4 hours answering questions — HN rewards engaged authors.

## 3) Reddit (spread over several days, don't shotgun)

**r/commandandconquer** (day 1 — your core audience):
> Title: `I spent months expanding that old open-source HTML5 C&C demo — now it has 40 missions, VTOL aircraft, naval mines, replays and a mission editor. Free in your browser.`
> Attach the gameplay GIF. First comment: playable link + repo + "all feedback welcome, especially balance".

**r/webgames** (day 2): `Operation Silent Dawn v3 — a full RTS in your browser, no install. GDI & Nod campaigns, VTOL gunships, minefields, ion cannons, replays.` + link.

**r/javascript or r/gamedev** (day 3–4, technical angle): `What I learned extending a 2011 jQuery-era canvas RTS to 40 missions: deterministic tick engine, replay system, procedural sprite pipeline, and a synthesized saxophone.` — write 3–4 paragraphs of genuine technical detail (PRNG seeding strategy, 20 Hz logic / rAF render split, the additive synthesis of the sax voice), link repo at the end. Technical subs punish drive-by links but love war stories.

**r/pcgaming / r/retrogames** (week 2, if traction): repost GIF with the fan-project framing.

## 4) X / Twitter thread

1. `Command & Conquer in your browser. 40 missions. Two campaigns. VTOL gunships. Naval mines. Replays. No install. 🎮⬇️` + GIF
2. `Built on the open-source HTML5 engine Aditya Ravi Shankar released in 2011 — we added infantry, superweapons, air strikes, gunboats, minefields, weather, cutscenes and a fully synthesized stereo sax soundtrack.` + night-ops screenshot
3. `Everything new is procedural: the sprites, the maps, the music, the missions (terrain-aware generator) — and now a mission editor + replay system so every battle is deterministic and re-runnable.` + editor screenshot
4. `Play free: [Pages link] — source: [repo link]. Fan project, non-commercial. #gamedev #javascript #CnC #RTS`

Tag `#commandandconquer` — that community actively retweets fan projects.

## 5) Other channels worth one post each

- **itch.io** — create a free "HTML playable in browser" page; itch traffic is passive but steady. Reuse README text + screenshots.
- **CnCNet forums / C&C fan Discords** — the most concentrated C&C fans anywhere; post in fan-projects channels. Lead with the minefield + VTOL screenshots.
- **Hackaday tips line** (tips@hackaday.com) — "40-mission RTS with a deterministic replay engine, built on a 2011 jQuery codebase" is exactly their kind of story.
- **dev.to / Hashnode** — republish the technical write-up from the Reddit gamedev post.

## 6) Rules of engagement

- **Lead with the GIF**, always. Text second, links last.
- Credit the original author prominently in every post — the story "I continued someone's 2011 open-source project" is more likable *and* more shareable than "I made this".
- Keep it clearly **non-commercial**: no donations link on this project, no ads on the Pages site. EA has historically tolerated non-commercial C&C fan works; don't give anyone a reason to reconsider.
- Answer every comment in the first 24h. Ship one small update in week 1 ("you asked, hotkeys added") — follow-up posts ride the first wave.
- Track the traffic: GitHub → Insights → Traffic shows which channel actually delivered.
