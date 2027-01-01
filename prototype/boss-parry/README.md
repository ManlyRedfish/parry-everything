# Themed boss parry (throwaway prototype)

A one-button browser test of Soc's structure idea (Discord, 2027-01-01): instead of one long
escalation, cluster it into themed bosses, with a beat between them.

- **Boss 1, a necromancer:** dancing skeletons, big ghosts, huge zombies, then he casts at you himself.
- **A beat:** pick one piece of gear. This part follows Jimmy's idea of simple upgrades that show on the
  character: helmet (+2 hearts), big shield (parry window 160 to 220 ms), quick gloves (lockout after a
  bad press 350 to 120 ms), or nothing.
- **Boss 2, a projectile boss (not named yet):** wimpy arrows, cowboys, a machine gun, a battleship.

Each phase repeats one short named pattern three times, a little faster each time, which is Jimmy's
"rhythm with increased pacing and patterns, not to the beat of a song". Narrator lines are on-screen
text standing in for the voiced narrator Jimmy has in mind.

Nothing here is a team decision. Bosses, patterns, gear, numbers and look are placeholders.

## Play

Open `index.html` in a browser. Space, click or tap to parry. A clean run is about
2 minutes 20 seconds and 118 parries. Buttons under the game jump to any phase or to the gear pick,
and a dropdown sets gear for testing. Watch mode plays a clean run for you.

## Rules in this test (all placeholders)

- Parry numbers match the sword, frog and moon prototypes: 160 ms window, 40 ms late grace, 350 ms
  lockout after a bad press.
- 4 hearts per phase. Running out restarts only that phase. A boss's last attack must be parried.
- Gear lasts for the rest of the run.

## Stats hook

Same two channels as the swarm prototype. The hosted page subscribes with the shared anonymous recorder.
`window.dispatchEvent(new CustomEvent('parry-prototype-event', { detail }))` and
`window.parryPrototypeTrack(detail)` if defined, with
`detail = { prototype: 'boss-parry', name, boss, phase, gear, watch, t, data }` and
`name` is one of `start`, `phase`, `parry`, `hit`, `failed`, `gear`, `won`, or `press` for an accepted input.
The `press` event includes its provisional signed offset. `watch` is true during autoplay and on parries
triggered by autoplay that land after it is switched off. The hosted recorder only saves manual play
segments. Phase jumps and resuming after Watch mode start new sessions.

## Checks

`node test-timing.mjs` checks that every attack can be parried at 20 to 240 fps with no gear, that
early, late and mashed presses fail, that a missed finisher fails the phase, and that each piece of
gear changes only its own number.

## Credits

All shapes are drawn in code and all sounds are synthesised in the page. No outside assets. Written
with Claude (AI), to be listed in the jam's AI tool disclosure.
