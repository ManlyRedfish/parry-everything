# Parry Everything — Game Design Document

**Status — Proposed, awaiting team discussion**  
This is the kickoff proposal. Record decisions here after the team agrees, including the date and rationale. Track discussion and implementation work in GitHub Issues and Projects.

## 1. Pitch

A one-button action game about parrying increasingly impossible attacks. Start with a sword and build toward a spectacular final challenge. The player watches an attack windup, presses parry near impact, and gets immediate feedback.

### Design pillars

- **Readable timing** — Every attack has a visible cue and a fair opportunity to respond.
- **Satisfying impact** — Use brief flashes, sound, hit-stop and optional screen shake.
- **Escalating absurdity** — Introduce new challenges through a small set of reusable attack patterns.
- **Accessible play** — The game remains playable with sound muted.

## 2. Core loop

1. Observe the enemy windup.
2. Press parry near impact.
3. Receive clear success or failure feedback.
4. Continue through the encounter or restart after failure.

**Proposed** — A successful parry interrupts the attack and advances the encounter. A mistimed input leaves the player vulnerable. Decide whether failure costs health or immediately restarts the encounter.

## 3. Parry mechanics

- One input triggers a short active window.
- Holding the input should not continuously parry.
- Attack impact timing and parry windows should be configurable for playtesting.
- Start with a repeatable sword attack and tune the cue against the impact.

**Open questions**

- Keyboard and mouse only, or controller support too?
- How forgiving should the initial timing window be?
- Should a perfect parry award a score bonus?

## 4. Rhythm and audio direction

**Proposed — awaiting team feedback**

| Option | Description | Relative workload |
| --- | --- | --- |
| A — Visual timing | Parry using attack cues, with basic sound effects. | Low |
| B — Beat-assisted | Schedule attacks on a fixed tempo while retaining visual cues. | Medium |
| C — Full rhythm | Judge timing against music and score beat accuracy. | High |

**Recommendation** — Start with A and keep attack timing flexible for B. Audio experience on the team is unknown.

Initial sound needs are parry success, failure, windup, impact and encounter completion. Use original or properly licensed effects and record their sources. Music is optional until the team agrees on a direction.

## 5. Encounters and progression

**Proposed** — One arena with a sequence of encounters. Introduce each pattern slowly, then combine patterns or vary windups.

| Stage | Concept | Purpose |
| --- | --- | --- |
| 1 | Sword | Teach the parry and visual cue. |
| 2 | Arrows or fireballs | Introduce ranged impact timing. |
| 3 | Giant strike or falling structure | Increase scale and vary windup. |
| Finale | Moon or another impossible attack | Deliver a memorable finish. |

Choose the final sequence after testing. The jam requires at least 15 minutes of gameplay with a clear beginning and ending. Repeated runs can count. Validate actual playtime through playtesting.

## 6. Visual direction

**Options for discussion**

- **Pixel art** — Small sprites and readable silhouettes.
- **Stylized shapes** — Simple geometry, strong outlines and impact effects.
- **Illustrated sprites** — More detailed artwork with a larger animation workload.

**Proposed** — Prototype with simple shapes and a limited palette. Choose the final style based on team art experience. Keep windup cues distinct from background effects.

## 7. Difficulty and accessibility

**Proposed** — Increase challenge through varied timing before narrowing the parry window. Test with new players and adjust based on missed cues.

- Provide a restart option and a controls reminder.
- Make screen shake adjustable or disableable.
- Provide independent audio controls.
- Avoid relying on color or sound alone for critical timing cues.

## 8. Scope

### First playable

- One arena and a simple player representation
- One sword enemy and a repeatable attack
- Parry input, success and failure feedback
- Restart flow and configurable timing

### Submission target

- Escalating encounters and a clear ending
- At least 15 minutes of playable content or repeatable runs
- Tested export, credits and asset/AI disclosures
- Compliant trailer and official submission

### Stretch goals

- Beat-assisted attacks
- Additional enemy types and visual effects
- Scoring, ranks or alternate challenges

## 9. Engine and publishing

**Open** — Select an engine based on team familiarity, timing support and standalone Windows or browser exports. Godot, Unity and a browser implementation are candidates.

**Open** — Compare itch.io and Spawn publishing and verification requirements before choosing a host. Confirm the export path early.

## 10. Jam requirements

See the [official rules](https://joinaigamejam.com/#/rules) for current details.

- Submission deadline — January 28, 2027, 11:59 PM CT
- Free Windows or browser game published on itch.io or Spawn
- Trailer at most 60 seconds, including at least 30 seconds of unedited gameplay
- Disclose AI tools and confirm rights to all assets
- Confirm individual eligibility, team consent and platform ownership verification
- Avoid using Asmongold's name, likeness, voice or marks in the game without prior written permission

## 11. Kickoff decisions

- [ ] Agree on core scope and failure conditions
- [ ] Choose rhythm and audio direction
- [ ] Choose visual style
- [ ] Select engine and export target
- [ ] Assign roles and confirm availability
- [ ] Agree on credits, asset rights and prize sharing
- [ ] Set playtest and trailer capture dates

## 12. Decision log

No team decisions have been recorded yet. Add each agreed decision here with its date, rationale and related GitHub issue.
