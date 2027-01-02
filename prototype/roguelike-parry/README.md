# Bounce back: a parry-only roguelike (MVP 1)

An early test build of one whole run. "Bounce back" is a placeholder name, and the team has not voted on this direction, the scope or the engine.

Frog has no attack. Parrying is the only way to hurt anything, so you walk toward danger on purpose.

- **Move** with WASD or the arrow keys, **parry** with a left click or Space. On a phone, drag on the left and tap on the right.
- **Red fills up, then it lands.** Frog's ring turns yellow when a press will catch something.
- A bounce goes to the enemy you are walking toward, or back to the sender if you stand still. Standing still and clicking sends it where the mouse points.
- Six waves: goblins, archers, pot throwers, boar riders, a giant, the moon. You pick one of three upgrades after each.
- Eight upgrades with five levels each. Every one has a cost, and they all combine. Strong combinations are left in on purpose. Without a stacked build the moon should be close to impossible.
- **Perfect parries earn** is a switch to compare two ideas: a full meter gives extra cards, or one stronger card.

## Files

- `index.html`: everything. The `core` script holds the rules and uses no browser features, so it can move to another engine. The last script draws, plays sound and reads input.
- `test-rules.mjs`: run `node test-rules.mjs` for timing, frame rates and every pair of upgrades. Add `players` for simulated players.

On parry.manlyredfish.com the game records anonymous stats, described in `../telemetry/README.md`. Opened anywhere else it sends nothing.

All art and sound are made in code, so there are no asset licenses. Built with Claude. Not in yet: a shop, coins, a training space and story.

Every number is a first guess, and only Chrome has been tested.
