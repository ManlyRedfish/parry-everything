# Godot sword parry test (throwaway)

One sword attack and one parry button, built in Godot 4.8 and exported for the browser, to get facts for the team's engine vote. It copies the rules and timing values of the HTML5 prototype in [`../sword-parry/`](../sword-parry/) so the only difference between the two is the engine.

**This is not the game and does not choose the engine.** It is a measuring tool and a working starting point for anyone trying Godot. Delete the folder once it has served that purpose.

## Play

| Input | Action |
| --- | --- |
| Space, left click, or tap | Start, parry, play again |
| R | Restart |
| M | Mute |
| T | Switch sound between "Sample" and "Stream" playback (see below) |

The green panel at the bottom shows live measurements on your own machine: frame rate, how long the page took to start, how long each press waited before Godot saw it, and the sound delay Godot reports.

A browser export cannot be opened by double-clicking `index.html`; it has to come from a web server. Either open the project in Godot 4.8 and press the "Run in browser" button (top right), or export it and serve the folder:

```
godot --headless --path . --export-release Web build/index.html
python3 -m http.server --directory build 8000     # then open http://localhost:8000
```

## What was measured (2027-01-01)

Godot 4.8-stable, single-threaded web export, headless Chromium 159 on a cloud Linux machine. Repeat with `node measure.mjs` (needs Node 18+ and a global Playwright).

| Question | Result |
| --- | --- |
| Download size | 9.3 MB gzip-compressed (30.9 MB on disk), almost all of it the engine. The HTML5 prototype is 0.05 MB. |
| Time to start | 0.7 to 1.3 s to unpack and start the engine once downloaded. Download time comes on top: about 1.5 s at 50 Mbit/s, about 7.5 s at 10 Mbit/s. |
| Frame rate | Steady 60 frames per second. |
| Input timing | Godot receives each press at the start of the next frame, so 1 to 17 ms late at 60 frames per second (more when frames are slow). With the correction in `main.gd` the game's judgement matched the browser's own timestamps to within 0.2 ms, and still within 3 ms with the CPU slowed six times. |
| Timing rules | Early, on-time, late-grace, too-late and no-press cases all gave the expected verdict, at full speed and with the CPU slowed six times. |
| Sound delay | Press to sound leaving the page: 22 to 37 ms typical in "Sample" mode (Godot's web default), about 70 ms in "Stream" mode. The HTML5 prototype measured 17 to 23 ms the same way. |
| Errors | None in the browser console. |

### What this does not tell you

- Only Chromium was tested. Firefox, Safari, phones and tablets were not available and need a person to try them.
- The sound numbers stop where sound leaves the page. Speakers, and especially Bluetooth headphones, add their own delay on top for every engine.
- Headless Chromium draws in software. A real graphics card may behave differently, for better or worse.
- Whether it *feels* responsive and whether the sounds line up to your ear are for people to judge. Play this and the HTML5 prototype back to back.

## Notes for anyone starting a Godot prototype

Things that worked, and things that went wrong on the way:

1. **Renderer:** browsers only run the Compatibility renderer. It is set in `project.godot`.
2. **Single-threaded export:** `variant/thread_support=false` in `export_presets.cfg`. A threaded export needs special server headers that GitHub Pages cannot send.
3. **Export templates:** the official templates file is 1.3 GB because it covers every platform. A browser export only needs `web_nothreads_release.zip` and `web_nothreads_debug.zip` from it (about 10 MB each). In the editor, "Manage Export Templates" downloads the lot.
4. **Do not export into a plain folder inside the project.** Godot imported the exported icons as game assets and packed them into the next export. The empty `build/.gdignore` file prevents that.
5. **Presses arrive a frame late.** See `_input` in `main.gd`: a few lines of JavaScript record the browser's timestamp for each press and the game subtracts the wait. Without it, a parry window in effect slides later by a random part of a frame.
6. **Do not time with `delta`.** Godot smooths and caps it. `main.gd` reads `Time.get_ticks_usec()` and steps from one scheduled moment to the next, so results are the same at any frame rate.
7. **Sound:** use WAV sounds and leave playback on the web default ("Sample"), where the browser plays the sound directly. Switching to "Stream", where Godot mixes it, added about 45 ms here. The Godot documentation lists what Sample playback cannot do (audio effects, for one), so check it before designing sound around those: <https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html>
8. **Taps count twice if you handle both touch and mouse.** Godot turns a touch into a left click by default, so handle the click only.
9. **Boot splash:** the default logo stays up briefly after the engine is ready. It is turned off in `project.godot`.
10. **Git:** ignore `.godot/` and the export folder; commit the `.uid` files Godot creates next to scripts.

## Assets and AI disclosure

- No external assets. Shapes are drawn in code and sounds are generated in code at startup, so there is nothing to license.
- Written with Claude Code (Anthropic) at Eric's request. Record this with the jam's AI tool disclosure if any of it survives into the real game.
