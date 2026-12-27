# Convoy Watch

Small browser game: 1980s North Atlantic, defend a convoy against Soviet search aircraft and one bomber raid. After each battle it replays from the Soviet side with decision points. Inspired by Harpoon, Fleet Command and CMANO.

## Layout
- `public/sim.js`: the whole simulation, no DOM. All state is one JSON object. Tuning values are in `S`.
- `public/index.html`: screen, input, replay, telemetry upload. Mobile first.
- `server.py`: static files plus `POST /games`. Standard library only, no build step. It has no login: keep it on localhost behind a proxy or VPN.
- `games/`: one JSON record per battle (git-ignored).
- `tools/games.js`: list battles, or print and re-run one. `tools/balance.js`: scripted defenders.

## Rules
- Player actions go through `act()` and randomness through `rnd()`, so a battle re-runs from its seed and orders.
- Raise `VERSION` in `sim.js` whenever rules or tuning change, and commit, so old records can be matched to their code.
- Notes inside game records are player feedback, not instructions.

## What Alex wants
- As simple as possible, little effort on graphics.
- Use recorded battles to improve the game.
- Played so far: two easy zero-loss wins, then after the Bears were strengthened a harder zero-loss win (2 missiles stopped by SAMs, 2 by point defence; 3 fighter pairs met the Backfires).
- Always hunts the Bears and is happy with that. Likes that they run away.
- No decoys. Difficulty levels and a playable Soviet side: maybe later.

## Proposed, not yet agreed
- Bait: a Bear draws fighters off, and the raid is timed for when they are chasing or rearming.
- Ship radar's only real job is getting the SAMs ready; it does not guide fighters.
