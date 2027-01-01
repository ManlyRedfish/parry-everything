# Frog and fireball prototype (throwaway)

The [sword parry prototype](../sword-parry/) with two team ideas swapped in so they can be tried before anyone votes: a **frog protagonist** and a **ranged attack that is reflected back at the enemy**.

**Nothing here is decided.** The frog, the art style and the engine are all still open. This folder can be deleted without touching anything else.

## Play

In the browser: <https://manlyredfish.github.io/parry-everything/prototype/frog-fireball/> (served by GitHub Pages from this branch while the prototypes are under discussion).

Or download `index.html` and open it. Space, left click or tap to start and to reflect; R restarts; M mutes.

## What is different from the sword version

- The enemy charges a fireball at the tip of a staff, then throws it. The ball flies in a straight line at constant speed and reaches the frog's shield exactly at impact time.
- A successful parry sends the ball back (drawn blue-white, flying the other way) and it knocks the enemy back when it lands.
- New slider: **Fireball flight time**. Short means a long charge then a fast shot; long means a slow ball to track. The rest of the windup is the charge.
- Default windup is 1200 ms instead of 900 ms, because a ranged attack has two beats to show.

## Feel experiments (all on sliders, none decided)

- **Perfect reflect**: a press within the perfect window (default 50 ms) does 2 damage instead of 1, with a longer freeze, a bigger flash and a bigger returning fireball. Set "Perfect damage" to 1 to switch the bonus off.
- **Combo counter**: counts reflects in a row. Taking a hit resets it. The best combo shows on the result screen.
- **Speed-up**: each reflect in the combo makes the next attack 8% faster, down to a floor of 450 ms. A hit resets the speed along with the combo, so the game eases off when the player is struggling. Set "Speed-up per combo" to 0 to switch it off.
- The enemy now has a health bar (default 10) instead of five pips, so a run lasts long enough to feel the speed-up.

## Difficulty levels

Easy, Normal, Hard and Evil buttons sit under the arena (keys 1 to 4 also switch). A difficulty is only a named set of slider values, so the team can see exactly what each one means and change it. Moving any of those sliders afterwards shows the difficulty as Custom. Difficulty never changes screen shake, volume or the ring cue.

| | Easy | Normal | Hard | Evil |
| --- | --- | --- | --- | --- |
| Parry window | 220 ms | 160 ms | 110 ms | 70 ms |
| Late grace | 60 ms | 40 ms | 30 ms | 20 ms |
| Charge plus flight | 1400 ms | 1200 ms | 1050 ms | 900 ms |
| Windup variation | 80 ms | 150 ms | 250 ms | 350 ms |
| Speed-up per combo | 4% | 8% | 10% | 14% |
| Fastest attack | 700 ms | 450 ms | 380 ms | 300 ms |
| Cooldown after a press | 250 ms | 350 ms | 450 ms | 550 ms |
| Player health | 5 | 3 | 3 | 1 |
| Enemy health | 8 | 10 | 12 | 15 |

These numbers are first guesses, not playtested and not decided.

The timing rules started as the same code as the sword version, and the shared test covers this file too, including the three additions above:

```
node prototype/sword-parry/test-timing.mjs prototype/frog-fireball/index.html
```

## Art and AI disclosure

- The frog and the caster are plain shapes drawn in code for this file. They do not use or trace the team's concept picture, whose source and rights have not been confirmed.
- Sounds are synthesised with the Web Audio API. No external assets.
- Written with Claude Code (Anthropic) at Eric's request.
