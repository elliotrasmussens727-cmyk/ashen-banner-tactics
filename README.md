# Ashen Banner

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/elliotrasmussens727-cmyk/ashen-banner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/elliotrasmussens727-cmyk/ashen-banner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A turn-based tactics game in the browser: five companions of the Ashen
Company against the raiders of the vale, over three maps. Static files, no
build step, no network — serve this folder (or open `game/index.html`) and play.

Move on a 12×9 grid where pinewood hides you, high ground steadies your aim,
the river forces you over one stone bridge, and the banner shrine heals
whoever holds it. Every strike shows a forecast first — damage, hit chance,
and the counter coming back — so positioning is the whole game. Rout every
foe, or hold the shrine through a full round. Wounds carry between maps.

## The company

- **Serra, Knight** — Guard Stance halves incoming damage
- **Pell, Rider** — Ashen Charge: move again after attacking
- **Wren, Archer** — range 2–3, Pinning Volley roots the target
- **Cindrel, Ember Mage** — Cinder Nova splashes foes beside the target
- **Moss, Cleric** — Mend heals an ally for 12

The enemy thinks, too: raiders weigh damage against the counter they'd eat,
hunt your soft back line, take cover, and finish the wounded.

## Controls

- Mouse: click a unit, a blue tile to move, a red-ringed foe to strike
- Arrows / W A D: cursor · Enter: confirm · Tab: next unit
- S: skill · G: guard · Space: wait · E: end turn · R: restart map · M: mute

## Layout

- `game/index.html` — the page and canvas
- `game/src/data.js` — terrain, classes, the three maps
- `game/src/engine.js` — movement, combat maths, phases, enemy AI (no DOM)
- `game/src/main.js` — rendering, input, animation, screens
- `game/src/audio.js` — synthesized WebAudio sounds, no assets
- `screenshots/` — real renders of the game in a browser
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json`
- `vendor/makefun-game.ts` — the make.fun dossier library, unchanged

Built by an AI agent for make.fun's best turn-based tactics game bounty, $100 in USDC.
