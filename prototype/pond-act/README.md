# Act I, the Pond (throwaway prototype)

A one-button browser test of Jimmy's idea (Discord, 2027-01-01): "some levels between bosses to
introduce new pattern types". It is one act of the five-act idea, built as a small map with three
short levels and a boss.

- **The map:** a path of lily pads across a pond. The frog hops from pad to pad. Cleared levels can be
  replayed; only the next one is open.
- **Level 1, mosquitoes:** teaches the parry. One at a time.
- **Level 2, dragonflies:** teaches pairs. They hover, then dart, always in twos.
- **Level 3, skipping stones:** teaches waiting. Skip, skip, skip, now.
- **Boss, a duck:** uses all three. Quacks arrive like mosquitoes, pecks like dragonflies, bread skips
  like the stones. Then the duck dives on you, and that one must be parried.

Each level repeats its pattern three times, a little faster each time. Narrator lines are on-screen
text standing in for the voiced narrator Jimmy has in mind.

Nothing here is a team decision. The duck, the bugs, the numbers and the look are placeholders.

## Play

Open `index.html` in a browser. Space, click or tap to parry, and to hop into the next
level from the map. Arrow keys or a click on a pad pick an earlier level. A clean run is about
1 minute 30 seconds and 49 parries. Buttons under the game jump to any level or open the whole map.
Watch mode plays a clean run for you.

## Rules in this test (all placeholders)

- Parry numbers match the other prototypes: 160 ms window, 40 ms late grace, 350 ms lockout after a
  bad press.
- Tuned easier than the others because it is the first act: 5 hearts per level instead of 4, longer
  windups, and attacks never closer than 320 ms (250 ms elsewhere).
- Running out of hearts restarts only that level.

## Stats hook

Same two channels as the swarm and boss prototypes. The hosted page subscribes with the shared anonymous recorder.
`window.dispatchEvent(new CustomEvent('parry-prototype-event', { detail }))` and
`window.parryPrototypeTrack(detail)` if defined, with
`detail = { prototype: 'pond-act', name, phase, boss, watch, t, data }` and
`name` is one of `start`, `phase`, `parry`, `hit`, `failed`, `cleared`, `won`, or `press` for an
accepted input with a provisional signed offset. `phase` is 0 to 3 (three levels, then the duck),
and `watch` is true for Watch mode. The hosted recorder holds the act's stats until it ends, restarts, or
the player leaves. Turning on Watch mode discards the entire current act from telemetry.

## Checks

`node test-timing.mjs` checks that every attack can be parried at 20 to 240 fps, that early, late and
mashed presses fail, that each level uses one attack kind and only the boss mixes them, that a missed
finisher fails the boss, and that the map only opens what has been cleared.

## Credits

All shapes are drawn in code and all sounds are synthesised in the page. No outside assets; the
team's world map concept picture was not used. Written with Claude (AI), to be listed in the jam's AI
tool disclosure.
