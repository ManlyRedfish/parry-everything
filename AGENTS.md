# Agent Guide

## Project

Parry Everything is a proposed one-button, rhythm-inspired action game for the 2027 AI Game Jam. Players time parries against increasingly spectacular attacks.

Keep the first playable slice small. Prioritize responsive timing, readable telegraphs, and satisfying feedback. Engine selection and final scope require team agreement.

## Repository

- Read `README.md` for the concept and roadmap.
- Read `docs/GAME_DESIGN.md` for proposed mechanics, scope, open decisions and the decision log. Check decision status before implementing.
- Read `KICKOFF.md` for historical discussion and proposed decisions if present.
- Check GitHub Issues and Projects for current assignments and acceptance criteria.
- Preserve existing work and inspect `git status` before editing.
- There is no main game yet. The Godot project in the top folder and everything in `prototype/` are equal prototypes, and the engine is not decided. Do not treat any of them as the final game.

## Development

- Work on the requested issue and keep changes focused.
- Prefer simple, reusable attack timing and parry logic with configurable timing values.
- Use elapsed time for timing behavior and test across frame rates.
- Keep attack cues readable and provide reduced screen shake and audio controls where practical.
- Use original or properly licensed assets. Record asset sources, licenses, and AI tools used.
- Avoid committing credentials, local settings, generated caches, or build exports. Update `.gitignore` when the engine is chosen.

## Code comments and explanations

This project is maintained by people and multiple coding agents. Explanatory comments are required in all new or substantially changed code.

- Explain **why** an approach was chosen, including the problem it solves and relevant tradeoffs. Give enough context for someone unfamiliar with the conversation to maintain it.
- Add comments before non-obvious algorithms, state transitions, timing calculations, collision checks, and workarounds. Describe the assumptions and what would break if they changed.
- Explain gameplay tuning values and units, especially parry windows, windups, cooldowns, and hit-stop. Note how they affect player experience.
- Document public functions and interfaces with their purpose, inputs, outputs, side effects, and relevant edge cases.
- Use short inline comments for tricky steps. Prefer a brief paragraph above a complex block when more context is needed.
- Explain surprising engine behavior and link to relevant documentation or issues when available. Record why a workaround is still needed.
- Update comments whenever behavior changes. Remove stale explanations and avoid guessing at the history behind a decision.
- Avoid comments that merely repeat the syntax. Simple code can be self-explanatory, but any meaningful design choice should have a rationale nearby.
- During review, check that another person or agent can understand the implementation without access to the original chat.

## Verification

- Run the relevant tests and build/export checks available in the repository.
- For gameplay changes, verify early, successful, and late parries, restart behavior, and attack readability.
- If a check cannot be run, state what remains unverified.
- Document setup and test commands once the engine is selected.

## Jam requirements

Consult the [official rules](https://joinaigamejam.com/#/rules) before release. Current rules specify at least 15 minutes of gameplay with a clear beginning and ending, a free Windows or browser game on itch.io or Spawn, and a trailer of at most 60 seconds containing at least 30 seconds of unedited gameplay. The submission deadline is January 28, 2027 at 11:59 PM CT.

Disclose all AI tools used. Do not use Asmongold's name, likeness, voice, or marks in the game without prior written permission. Keep development evidence and check current rules for packaging and submission details.

## Collaboration

- Use GitHub Issues and Projects for work tracking.
- Use a feature branch and pull request for implementation work.
- Do not commit, push, merge, publish, or submit to the jam without explicit authorization.
- Record unresolved decisions in the relevant issue. Hosting platform and engine remain open until agreed.
