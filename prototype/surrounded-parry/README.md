# Surrounded parry prototype (throwaway)

A one-file browser toy for a piece of playtest feedback from 2027-01-01: what we have is "a reflex test, not a game", and it should feel like being surrounded, with attackers coming from every direction while you parry them all.

**This is not the game and decides nothing.** It is one more prototype, equal to the others. Delete the folder once it has served its purpose.

## Play

Open `index.html` in any modern browser. Nothing to install or build.

| Input | Action |
| --- | --- |
| Tap Space, click or touch | Parry |
| Hold the same button | Strike, once you have 3 flow |
| R / M | Restart / mute |

A frog stands in a ring of hooded rats. They step in one after another, each from a different side, and the frog turns to face them by itself. Clear three crowds to win. "Watch it play" shows both uses of the button.

## How it tries to be more than reflexes

- Each parry adds one **flow** and puts points at risk. More flow brings attackers faster.
- **Holding** for 420 ms spends the flow on a strike: it banks points x flow, drops half as many enemies as your flow, and calms the crowd.
- A blow that lands during the hold hits you. Any hit costs a heart, all flow and every unbanked point.
- So the player keeps choosing: cash in now, or ride it a little longer. Each run of attacks ends in a longer gap, the safest moment to hold.
- A perfect parry drops the attacker. A looser one only pushes them back into the crowd.

## What to compare

| Switch | Options |
| --- | --- |
| Pace | **Flow**: gaps shrink from 1050 to 480 ms as flow builds. **Read each one**: steady 950 ms gaps, but some attackers stall mid-swing. |
| Music | **Off** (default). **Synth and lute**: blows land on the beat at 120 BPM, layers join as flow builds, drums drop out while you hold, and the strike is the drop. |

Also try turning off the closing circle under Tuning, to fight by watching bodies and swords. All numbers are first guesses.

## Check the rules

```
node prototype/surrounded-parry/test-timing.mjs
```

Needs Node 18 or newer. It checks that an accurate player is never hit, that results match at 20, 60 and 240 frames per second, that blows are never closer than one button can answer, that attackers keep changing sides, the window edges, the hold, and that idling and mashing lose.

It also plays 4,800 simulated fights with imperfect timing. With steady hands (+/-30 ms), striking at 10 flow scores about three times as much as striking at 3, and never striking scores worst. With shaky hands (+/-60 ms), riding to 10 wins less often (35% against 42%). Simulated players don't get flustered, so the real risk is probably bigger.

Not covered: whether it is fun, and how the music sounds. Nobody had listened to it when this was written.

## Stats hook

Same shape as the other prototypes: window event `parry-prototype-event`, and `window.parryPrototypeTrack(detail)` if defined. `detail` is `{ prototype: 'surrounded-parry', name, pace, music, watch, crowd, t, data }`. Names: `start`, `phase`, `press` (every accepted press, with its offset from the nearest blow), `parry`, `whiff`, `hit`, `strike`, `gameOver`, `won`. `strike` is new in this prototype. `watch: true` marks fights played by the Watch button. The file itself sends nothing anywhere.

`site-stats.patch` adds this prototype, its hub card and its stats to the hosted site on branch `codex/parry-prototype-telemetry`. It lives here only until it has been applied there.

## Assets and AI disclosure

- No external assets. Shapes are drawn in code; sound and music are synthesised and the tune is original. Nothing to license.
- Written with Claude Code (Anthropic) at Eric's request.
