# Parry up to the moon (throwaway escalation test)

A throwaway browser prototype. It is not the game, not an engine choice and not art direction.

**Question it answers:** does the core joke work? You start by parrying a sword and end by parrying the moon.

## Play

Open `index.html` in a browser. No install, no build, no network.

- **Space**, click or tap: parry. Press just before an attack lands.
- **1 to 4**: jump to a stage (sword, arrows, giant, moon). **R**: restart. **M**: mute.
- **Watch mode** parries for you, to show the escalation without playing.
- **Timing ring** and **Screen shake** can be switched off.

A clean run is about 1 minute 40 seconds.

## What is a placeholder

Everything. In particular, none of these are team decisions:

| Value | Now | Where |
| --- | --- | --- |
| Parry window | 160 ms before impact | `CFG.parryActiveMs` |
| Late grace | 40 ms after impact | `CFG.lateGraceMs` |
| Lockout after a whiff | 350 ms | `CFG.parryCooldownMs` |
| Hits allowed | 4 per stage, refilled each stage | `CFG.hearts` |
| Cost of failing | restart the current stage only | `action()` in the shell |
| Finishers | giant's stomp and last moon drop must be parried | `finisher` in `STAGES` |

The parry numbers match the sword and frog-fireball prototypes so the three can be compared. The stages follow the proposal in section 5 of `docs/GAME_DESIGN.md` and relate to issue #7. The frog hero is one teammate's vote, used here so there is something to look at.

## How it is built

One HTML file with two script blocks:

1. **Core**: the parry rule and the scripted stage timelines. No browser APIs, so it can be tested under Node at any frame rate.
2. **Shell**: input, canvas drawing and synthesised sound. It only shows what the core decided.

Scale is sold by pulling the camera back each stage while the frog stays the same size in the world, and by growing hit-stop, shake, flash and bass with each attack.

## Test

```
node test-timing.mjs
```

Checks that every attack can be parried at 20 to 240 frames per second, that early, late and mashed presses fail, and that a missed finisher fails the stage.

## Not verified

Checked by machine only: the timing tests, and a headless browser run through all four stages in watch mode plus the failure and retry screens. Nobody has judged the sound by ear, and touch input was not tried on a real phone.

## Assets and AI disclosure

No outside art, fonts, sound or libraries. All shapes are drawn in code and all sounds are synthesised in code. Written with Claude (Anthropic) at Eric's request.
