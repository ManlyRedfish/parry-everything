# Swarm parry prototype (throwaway)

A one-file browser toy for one question from the team chat on 2027-01-01: **rhythm game, or swarms? And one-hit KO, or combos, damage and score?** It lets everyone feel the options with the same one button before anyone votes.

**This is not the game and decides nothing.** Not the hero, not the rules, not the engine. Delete the folder once it has served its purpose.

## Play

Open `index.html` in any modern browser. Nothing to install or build.

| Input | Action |
| --- | --- |
| Space, click, or tap the arena | Start, parry, play again |
| R | Restart |
| M | Mute |

Flies close in on a frog from all sides. Press as a group reaches the ring. **One press parries everything that lands inside its window**, so a well-timed press clears a whole group. A press that catches nothing leaves the frog open for a moment.

## What to compare

Two rows of buttons under the arena. Any combination works.

| Rules | What it is |
| --- | --- |
| One hit ends it | Survival. Every group is guaranteed to fit in one press, so a hit is always your timing. |
| Health, combo and score | 5 health. Parries in a row raise a multiplier, and catching several with one press pays a bonus (count squared times 5). Yellow stragglers follow some groups: a late press can catch both, otherwise you choose. |

| Pattern | What it is |
| --- | --- |
| Random swarms | Groups arrive at uneven times and get bigger and closer together. Panic. |
| Learnable patterns | Rhythm with no song behind it. Short named patterns (Steady, Triple, Quick-quick-slow, Gallop, Fake-out, Long wait) are taught one at a time, then come back at random, faster and with less rest between them until they run together. In a Fake-out one group turns back just before landing; pressing on it is an empty press. |

The "Learnable patterns" mode follows a teammate's view that the game should be "rhythm with increased pacing and patterns", not playing to the beat of a song. There is no music and no metronome in it.

Then try the sliders. The ones most worth arguing about:

- **Parry window** (130 ms) and **Late forgiveness** (40 ms): how generous one press is.
- **Wait after an empty press** (380 ms): the anti-mash rule. Set it to 0 and mashing gets much further.
- **Speed-up** (4% per wave or per pattern): where the tension comes from.
- **Chance of a straggler** (25%, health rules only).
- **Show the name of each pattern**: turn it off to test whether the shapes can be read without help.

The box at the bottom holds the last result and all settings as text for pasting into Discord or an issue. All defaults are placeholders.

## How it judges

- Each fly has a landing time. It is parried if a press came no earlier than one parry window before it and no later than the late forgiveness after it. Only times are compared, so the result is the same at any frame rate.
- While a window is open, or during the wait after it, further presses are ignored.
- In health rules, after a hit the frog is safe for 600 ms, so a missed group costs one health, not one per fly.

## Check the rules

```
node prototype/swarm-parry/test-timing.mjs
```

Needs Node 18 or newer. It checks that a careful player is never hit in one-hit rules in either pattern, that the event log is identical from 20 to 240 frames per second, that every one-hit group fits in one press even with the sliders at awkward values, the window edges, that a missed group costs one health, that a late press can catch a group and its straggler, that pressing on a fake-out is an empty press, and that a button masher dies quickly and scores far below a careful player.

Measured with the defaults: a masher lasts about 0.3 waves in one-hit rules and about 5 waves in health rules.

Not covered by the script: whether any of this is fun, and whether the patterns can be told apart by eye at speed. That needs people.

## Stats hook

Every gameplay event leaves the page through one function, `reportEvent`, so a stats script can listen without reading the game code:

```js
window.addEventListener('parry-prototype-event', function (e) { console.log(e.detail); });
// or
window.parryPrototypeTrack = function (detail) { /* ... */ };
```

`detail` is `{ prototype: 'swarm-parry', name, rules, pattern, t, data }`. Names: `start`, `wave`, `press` (accepted input with the provisional signed `offsetMs`), `catch` (one per fly, with its exact signed `offsetMs`), `parry` (once per press that caught something, with the count), `whiff` (empty press), `hit`, `restart`, and `gameOver` (with the run summary). The hosted copy subscribes with the shared anonymous recorder. Standalone and GitHub Pages copies do not upload stats.

## Assets and AI disclosure

- No external assets. All shapes are drawn in code and all sounds are synthesised with the Web Audio API, so there is nothing to license. The frog is made of plain ellipses for this file and does not copy the team's concept picture.
- Written with Claude Code (Anthropic) at Eric's request. Record this with the jam's AI tool disclosure if any of it survives into the real game.
