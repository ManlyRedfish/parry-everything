# Parry Everything

A one-button action game about parrying increasingly absurd attacks, made by a small team for the 2027 AI Game Jam. It is due January 28, 2027, 11:59 PM CT.

**We are still prototyping.** There are twelve small prototypes, all equal, and none of them is the final game. The engine, art style, story and size are not decided.

- **Play them all:** https://parry.manlyredfish.com/
- **See the ideas and open questions:** [game map](https://claude.ai/artifact/GartZUrs2jMNRFXiRWAqHq)
- **Find something to do:** [task board](https://github.com/users/ManlyRedfish/projects/2)
- **Read the proposal:** [design document](docs/GAME_DESIGN.md)

## What is in this repository

| Where | What |
|---|---|
| Top folder | Frog Parries the Universe 0.1, a Godot prototype. Its guide is below. |
| `prototype/` | The other prototypes, one folder each, and the code for the site that hosts them |
| `docs/` | The design proposal and the decision log |
| `AGENTS.md` | Rules for anyone, or any AI tool, changing the code |

Goblin training is a changed copy of 0.1. Its source is in [pull request 28](https://github.com/ManlyRedfish/parry-everything/pull/28).

Frog Parries Survival is a separate Godot build. Only its browser export is here, in `prototype/frog-survival/`; its source is not in this repository yet.

---

# Frog Parries the Universe — Version 0.1

An editable Godot 4 prototype of the first act, The Pond. The frog knight begins with a battered shield and torn tunic and fights everything by parrying incoming attacks. Four encounters teach distinct patterns, then the Goblin King combines them.

## Run

1. Extract the ZIP to a new folder.
2. Launch Godot 4 (tested in Godot 4.8, Compatibility renderer).
3. Click Import, select the extracted `FrogParriesTheUniverse/project.godot`, and open the project.
4. Press F6 only if the main scene is open, or **F5** to launch the whole project.
5. Click Begin Journey. Select Reed Crossing and Enter Level.

No add-ons, external services, or downloads are needed to run the project beyond Godot itself. This archive contains the editable project, not a standalone Windows executable.

## Controls

- A/D or left/right arrows: move within the left side of the arena.
- W or Up: jump.
- Space, left mouse click, J, or K: parry (all trigger the same action).
- Escape: pause or return from menus.
- Enter: start the selected encounter or retry after failure.

There is no regular attack or riposte button. Incoming attacks track the frog's shield position; movement is optional positioning in this version and does not dodge attacks. The bright projectile tip and shrinking ring show when the attack is arriving.

## Act I

| Level | Enemy | Mechanics |
|---|---|---|
| 1-1 Reed Crossing | Goblin Scout | Single stones; two speeds |
| 1-2 Mosswood Bridge | Club Goblin | Delayed wind-ups, double swings |
| 1-3 Thornwood Watch | Goblin Archer | Triplets, irregular volleys |
| 1-4 Witchlight Ruins | Goblin Hexer | Curving, accelerating orbs and staggered hits |
| 1-5 The Goblin Throne | Goblin King | Two phases with combined attack patterns, faster second phase, final crown smash |

A regular parry blocks the attack and reflects base damage. A perfect parry in the final 75 ms doubles it and increases the consecutive-perfect combo. Normal parries reset the perfect combo. Whiffs and misses reset it as well. A successful normal parry has only 100 ms of recovery; perfect parries reset the recovery immediately. A missed impact costs one heart. The maximum early parry window is 185 ms.

## Progression

- First clear: level reward plus three coins per highest consecutive perfect combo.
- Replays remain available at 40% of the base reward, plus the combo bonus.
- Shield ranks add four reflected damage per rank.
- Armor ranks add one heart per rank.
- Upgrades persist, and every fight restores all hearts.
- Three visual gear silhouettes represent the increasing rank. The highest tier also has a gold aura.
- The entire act can be beaten with starting gear. Upgrades shorten the fights and allow more mistakes.
- The map records completed stages and best perfect combos, with the next stage unlocking on a successful clear.
- Reset on the world map resets saved progress after confirmation.

The Goblin King must be finished with one last crown parry after his health is depleted. Missing it costs a heart and lets him attempt it again.

## Design scope

Version 0.1 includes Act I only. The world overview and gear concept art show the future direction of the game. Visuals are original AI-assisted pixel-art backgrounds and a sprite atlas with procedural movement, effects, particles and hit-stop. Character animation uses idle, recoil and movement transforms rather than full hand-animated frames. Sound effects are included; no soundtrack is installed yet.

## Project structure

- `main.tscn`: Main game scene.
- `scripts/game.gd`: Screen flow, core combat, input, rendering and effects.
- `scripts/levels.gd`: Encounter health, pattern sequences, prices and rewards.
- `scripts/profile.gd`: Upgrade stats and save data.
- `assets/`: Art, original sound effects and fonts.
- `tests/smoke_test.gd`: Automated start-to-finish campaign, parry timing, upgrades and failure/reset checks.
- `tests/save_test.gd`: Save roundtrip test. Use isolated user data as noted below.
- `tests/visual_test.gd`: Captures rendered screens when run with a graphical display.
- `licenses/`: Font license notices.

## Automated testing

From the project directory, run:

```sh
godot --headless --editor --import --quit
godot --headless --script res://tests/smoke_test.gd -- --frog-test
```

The smoke test uses a temporary in-memory profile. It completes every level both with upgrades and in starting gear. It also checks normal and perfect timing, early misses, defeat, locked stages, navigation, rewards, upgrade prices, replay rewards, the boss final strike, and reset.

For a save/load roundtrip, use an isolated Godot user-data folder because the test overwrites the game's save within that folder. On Linux:

```sh
XDG_DATA_HOME="$(mktemp -d)" godot --headless --script res://tests/save_test.gd
```

The game was also rendered and visually checked using the Compatibility renderer. Balance and feel remain prototype values for human playtesting.

## Credits

Developed as an original game concept with AI-assisted code, art and sound effects. Fraunces and DejaVu font notices are included in the licenses folder.
