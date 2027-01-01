# Rhythm parry prototype (throwaway)

A one-file browser toy for one question: **do attacks that land on a musical beat feel better than visual timing alone?** Jimmy first pitched the game as a "rhythm parry game", and `docs/GAME_DESIGN.md` section 4 (issue #13) lists three audio directions. This lets the team feel them before voting.

**This is not the game and decides nothing.** It does not choose an audio direction or an engine. Delete the folder once it has served its purpose.

## Play

Open `index.html` in any modern browser. Nothing to install or build.

| Input | Action |
| --- | --- |
| Space, click, or tap the arena | Start, parry, play again |
| R | Restart |
| M | Mute |

Attacks fly along a lane and land on the ring in front of you. Press as each one arrives. A round is 12 bars (about 26 seconds at the default tempo), then you get a score.

It is fully playable with the sound off: attacks move at constant speed, beat lines scroll with them, the ring and four lamps pulse on the beat, and there is a visual count-in.

## What to compare

The four buttons under the arena set up the main comparison. Every round uses the same attack pattern, so only the thing you changed is different.

| Button | What it tests | Design doc option |
| --- | --- | --- |
| On the beat, with music | Beat-assisted parrying | B (and a taste of C) |
| On the beat, silent | Is the rhythm still felt through visuals alone? | B, muted |
| Off the beat, with music | Music as background only; does it help or distract? | A with a soundtrack |
| Off the beat, silent | Pure visual timing, the control group | A |

Then try:

- **Tempo** (default 110 BPM): 70 to 170.
- **Judging**: Loose (perfect ±70 ms, good ±150 ms), Normal (±45, ±110), Strict (±25, ±60). The strip under the arena shows both windows to scale and where your presses landed.
- **Attack density**: 1 calm, 2 steady, 3 adds attacks between beats (drawn as orange squares).
- **Warning time**: how many beats an attack is visible before it lands.
- **Sound delay fix**: wireless headphones play late. If the results say you are always late by a similar amount, raise this by that amount.

The box at the bottom holds the last result and settings as text for pasting into a note.

All defaults are placeholders. None are team decisions.

## How it judges

- Timing is symmetric around the beat: early and late count the same. (The sword prototype used a long early window and short late grace; that suits reacting to a blade, this suits anticipating a beat.)
- One press parries one attack. A press that hits nothing locks the button for 300 ms by default.
- Honest limit: mashing still catches some attacks as "good". Each empty press costs score, so mashing ends near 0%, but it does not guarantee being hit. Whether that is strict enough is a design question for the team.

## How the music is built

The first playtest said the music needed better design, so the second pass is built around four ideas. Each has a checkbox or can be heard directly, so the team can judge them one at a time.

- **You play the tune.** The backing track is drums, bass and soft chords only. The melody is written into the attacks: each one carries the melody note for its beat, and parrying plays it. A clean streak performs the tune; a miss leaves a hole.
- **Call and answer.** When an attack launches, the enemy plays the same note an octave lower. Your parry answers it. The gap between call and answer is always the warning time, so it can be learned by ear. Checkbox: "Enemy calls the note, you answer it".
- **The track grows with your streak.** At a streak of 4 an arpeggio and open hi-hat come in; at 10 a higher layer and claps. Being hit strips it back and briefly dips the volume. Checkbox: "Music builds with your streak".
- **An eight-bar song, not a one-bar loop.** A minor, chords Am F C G then Am F Dm E, with a drum fill and crash every four bars so there is a sense of going somewhere.

The ring is also now the same size as an attack. In the first playtest presses averaged 39 ms early, most likely because a wider ring was touched by the attack's edge before the beat.

## Check the timing rules

```
node prototype/rhythm-parry/test-timing.mjs
```

Needs Node 18 or newer. It checks that on-beat attacks sit exactly on the grid, that rounds are repeatable, that results are identical from 20 to 240 frames per second, the window edges, the empty-press lock, and that mashing scores far below playing in time.

Not covered by automated checks: how the music sounds and how the timing feels on real speakers. That needs human ears.

## Assets and AI disclosure

- No external assets. Shapes are drawn in code. The backing beat and all effects are synthesised with the Web Audio API from a pattern written for this prototype, so there is nothing to license.
- Written with Claude Code (Anthropic) at Eric's request. Record this with the jam's AI tool disclosure if any of it survives into the real game.
