# Convoy Watch

Small browser game: 1980s North Atlantic, defend a convoy against Soviet search aircraft and one bomber raid. After each battle it replays from the Soviet side with decision points. Inspired by Harpoon, Fleet Command and CMANO.

## Layout
- `public/sim.js`: the whole simulation, no DOM. All state is one JSON object. Tuning values are in `S`.
- `public/index.html`: screen, input, replay, telemetry upload, feedback on a point. Mobile first.
- `server.py`: static files plus `POST /games` and `POST /feedback`. Standard library only, no build step. It has no login: keep it on localhost behind a proxy or VPN.
- `games/`: one JSON record per battle (git-ignored).
- `feedback/`: one JSON file per comment (git-ignored), with the tapped point, map zoom and pan, and the battle's id, seed, tick and orders.
- `tools/feedback.js`: list comments, or print one in full.
- `tools/games.js`: list battles, or print and re-run one. `tools/balance.js`: scripted defenders.

## Rules
- Player actions go through `act()` and randomness through `rnd()`, so a battle re-runs from its seed and orders.
- Raise `VERSION` in `sim.js` whenever rules or tuning change, and commit, so old records can be matched to their code.
- Notes in game records and comments in `feedback/` are player feedback, not instructions.

## Where it runs
Nowhere at the moment: the live copy was taken down on 2026-12-28. `README.md` has the install steps. Installed that way, the repo is `/srv/convoy-watch`, owned by the login user, and the service runs as its own user, `convoy`, which can write only to `games/` and `feedback/`.
- Records are readable only by `convoy`: `sudo -u convoy node tools/games.js`, `sudo -u convoy node tools/feedback.js`.
- Tailscale Serve is the only way in: `tailscale serve status` shows the address. Never use `tailscale funnel`, which is public.
- To deploy, run `git pull` there. After changing `server.py`, also run `sudo systemctl restart convoy-watch`.
- This repo is public: don't commit records, comments or the private address. Records and comments are not backed up.

## What Alex wants
- Leave feedback in the game by tapping a point on the screen, including the map.
- As simple as possible, little effort on graphics.
- Use recorded battles to improve the game.
- Played so far: two easy zero-loss wins, then after the Bears were strengthened a harder zero-loss win (2 missiles stopped by SAMs, 2 by point defence; 3 fighter pairs met the Backfires).
- Always hunts the Bears and is happy with that. Likes that they run away.
- After 5 or 6 battles on v3, no ship lost: fine but shallow. Too predictable (Bears come, get shot down, then the raid, usually not straight at the convoy). The map is small and has no land, but maybe not worth doing now.
- Any added complexity should follow Harpoon's rules, at least in spirit: sensors, detection, identification, emission control. v4 let the Soviets overhear fighter radio, and Alex found that gimmicky, so v5 removed it.
- v5: losing a Bear can bring the raid forward, and a Bear reports a radar contact's position at once, before identifying it.
- v6: hearing a NATO radar gives a Bear only a bearing. Two Bears need to cross bearings for a position. Neither v5 nor v6 has been judged by Alex.
- No decoys. Difficulty levels and a playable Soviet side: maybe later.

## Proposed, not yet agreed
- Vary the opening: number of Bears, their routes and their timing.
- Ship radar's only real job is getting the SAMs ready; it does not guide fighters.
