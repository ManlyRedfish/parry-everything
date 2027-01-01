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

## Who strikes next

Playtesters could not tell which enemy was swinging, or from where. So the next attacker has a white outline and an arrow overhead (two arrows mean two blows), and a path on the sand shows the side they come from. The path turns yellow when a tap counts, and a hit leaves a red path where it came from. The waiting crowd is paler, and attackers behind the frog stop further out so its hat does not hide them.

None of this changes the rules or the timing. "Light up who strikes next" under Tuning turns the cues off for comparison.

## How it tries to be more than reflexes

- Each parry adds one **flow** and puts points at risk. More flow brings attackers faster.
- **Holding** for about a third of a second spends the flow on a strike: it banks points x flow, drops half as many enemies as your flow, and calms the crowd.
- A blow that lands during the hold hits you. Any hit costs a heart, plus half the flow and unbanked points on Normal, or all of them on Hard.
- So the player keeps choosing: cash in now, or ride it a little longer. Each run of attacks ends in a longer gap, the safest moment to hold.
- A perfect parry drops the attacker. A looser one only pushes them back into the crowd.

## What to compare

| Switch | Options |
| --- | --- |
| Difficulty | **Normal** (default): a 380 ms parry window, twice Hard's 190, a slower first crowd, smaller crowds. **Hard**: the first version, which a playtester called unforgiving. |
| Pace | **Flow**: gaps shrink as flow builds (1350 to 620 ms on Normal, 1050 to 480 on Hard). **Read each one**: steady gaps, but some attackers stall mid-swing. |
| Music | **Off** (default). **Synth and lute**: blows land on the beat at 120 BPM, layers join as flow builds, drums drop out while you hold, and the strike is the drop. |

Also try turning off the closing circle under Tuning, to fight by watching bodies and swords. All numbers are first guesses.

## Check the rules

```
node prototype/surrounded-parry/test-timing.mjs
```

Needs Node 18 or newer. It checks that an accurate player is never hit, that results match at 20, 60 and 240 frames per second, that blows are never closer than one button can answer, that attackers keep changing sides, the window edges, the hold, and that idling and mashing lose.

It also plays simulated fights with imperfect timing. On Hard, with steady hands (+/-30 ms), striking at 10 flow scores about three times as much as striking at 3, and never striking scores worst. With shaky hands (+/-60 ms), riding to 10 wins less often (35% against 42%). With looser hands (+/-90 ms), Normal is won 89% of the time and Hard never. Simulated players don't get flustered, so the real risk is probably bigger.

Not covered: whether it is fun, and how the music sounds. Nobody had listened to it when this was written.

## Stats hook

Same shape as the other prototypes: window event `parry-prototype-event`, and `window.parryPrototypeTrack(detail)` if defined. `detail` is `{ prototype: 'surrounded-parry', name, pace, music, watch, crowd, t, data }`. Names: `start`, `phase`, `press` (every accepted press, with its offset from the nearest blow), `parry`, `whiff`, `hit`, `strike`, `gameOver`, `won`. `strike` is new in this prototype. `watch: true` marks fights played by the Watch button. The file itself sends nothing anywhere.

## Assets and AI disclosure

- No external assets. Shapes are drawn in code; sound and music are synthesised and the tune is original. Nothing to license.
- Written with Claude Code (Anthropic) at Eric's request.
