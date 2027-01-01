# Sword parry prototype (throwaway)

A one-file browser toy for feeling out the core of Parry Everything: one arena, one sword enemy with a readable windup, one parry button, hit and miss feedback, and a restart.

A sibling version with a frog and a reflected fireball is in [`../frog-fireball/`](../frog-fireball/).

**This is not the game and does not choose the engine.** It exists so the team has something to play and argue about while the decisions in `docs/GAME_DESIGN.md` are still open. Delete the folder once it has served that purpose.

## Play

Play it in the browser at <https://manlyredfish.github.io/parry-everything/prototype/sword-parry/> (served by GitHub Pages from this branch while the prototype is under discussion).

Or download `index.html` and open it in any modern browser. There is nothing to install or build.

| Input | Action |
| --- | --- |
| Space, left click, or tap the arena | Start, parry, play again |
| R | Restart |
| M | Mute |

Press just as the blade reaches you. Parry five attacks to win; take three hits and you lose.

## Tune

Everything under the arena is a live slider, remembered per browser. The ones most worth arguing about:

- **Parry window** (default 160 ms): how early a press may be and still count.
- **Late grace** (default 40 ms): how long after impact a press still counts.
- **Cooldown after a press** (default 350 ms): presses are ignored for this long. This is what stops mashing and what an early press costs.
- **Player health** (default 3): set to 1 for "any miss restarts the encounter".
- **Windup length and variation**: how long the attack is telegraphed and how much it changes between attacks.
- **Closing ring cue**: turn it off to test whether the sword animation is readable on its own.
- **Developer timing bar**: shows the parry window and where you pressed.

The "Last attempts" list reports each press in milliseconds relative to impact. The box at the bottom holds the current settings as text, so a playtester can paste the values they liked into an issue.

All defaults are placeholders picked to be forgiving. None are team decisions.

## What it covers

It is meant as something to react to for issues #1, #3, #4 and #5, not as their implementation:

- One press opens a short parry window; holding does nothing more, and mashing is blocked by the cooldown.
- Early, on-time and late presses are judged from timestamps, not frames, so results are the same at any frame rate.
- The enemy has idle, windup, swing and recovery states and reels when parried.
- Cues do not rely on colour or sound alone: the sword pose, a "!" at windup start, a closing ring, and text results. Screen shake and volume are adjustable.

## Check the timing rules

```
node prototype/sword-parry/test-timing.mjs
```

This needs only Node 18 or newer. It replays scripted presses at 20 to 240 frames per second and checks that the outcome never changes, that holding and mashing cannot guarantee a parry, and that attack speed is a setting.

## Assets and AI disclosure

- No external assets. Shapes are drawn in code and sounds are synthesised with the Web Audio API, so there is nothing to license.
- Written with Claude Code (Anthropic) at Eric's request. Record this with the jam's AI tool disclosure if any of it survives into the real game.
