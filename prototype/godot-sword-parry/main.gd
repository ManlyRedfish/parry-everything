extends Node2D
## Godot sword parry test (throwaway).
##
## One enemy winds up a sword swing; the player presses Space, clicks or taps
## to parry as it lands. The rules and timing values copy the HTML5 prototype
## in `prototype/sword-parry/` so the two can be played side by side and the
## only difference is the engine.
##
## The point of this file is measurement, not game design. While you play, the
## bottom-left panel reports what the engine comparison could not know without
## an export: how long the browser takes to hand a press to Godot, what sound
## delay Godot reports, the frame rate, and how long the page took to start.
##
## Everything lives in this one script and is drawn with `_draw()`, so there
## are no art or sound files to license and nothing to learn about the scene
## editor before reading it.

# ---------------------------------------------------------------------------
# Tuning values. All times are milliseconds. They are the defaults of the
# HTML5 prototype, copied on purpose: none of them is a team decision.
# ---------------------------------------------------------------------------

## Start of the sword raise until the blade lands. Longer is easier to read;
## under about 400 ms is close to pure reaction time.
const WINDUP_MS := 900.0
## Each windup is lengthened or shortened by up to this much, so the player
## must watch the sword instead of learning one rhythm.
const WINDUP_JITTER_MS := 150.0
## How long the final downward swing takes on screen. Visual only: it is the
## last part of the windup, not extra time.
const SWING_MS := 160.0
## Calm gap between attacks, plus or minus the jitter.
const IDLE_MS := 900.0
const IDLE_JITTER_MS := 300.0
## How long the enemy takes to reset after landing a hit.
const RECOVERY_MS := 500.0
## How long the enemy reels after being parried.
const STAGGER_MS := 800.0
## One press protects the player for this long, so a press may come at most
## this long BEFORE impact. The main difficulty dial.
const PARRY_ACTIVE_MS := 160.0
## A press this soon AFTER impact still counts. Screens and keyboards add
## delay the player cannot see, so a small grace makes unfair-feeling misses
## rarer. The hit is held back this long while we wait, so keep it small.
const LATE_GRACE_MS := 40.0
## After the active window closes, presses are ignored for this long. This is
## what stops mashing, and it is the cost of pressing too early.
const PARRY_COOLDOWN_MS := 350.0
## A press within this distance of the exact impact is labelled PERFECT.
const PERFECT_MS := 50.0
## Hits the player can take, and parries needed to win.
const PLAYER_HEALTH := 3
const PARRIES_TO_WIN := 5
## The game clock freezes this long on a parry or a hit. The pause is what
## makes an impact feel heavy.
const HIT_STOP_PARRY_MS := 90.0
const HIT_STOP_HIT_MS := 50.0
## After a run ends, ignore presses this long so the press that was meant as a
## parry does not instantly start the next run.
const RESTART_GUARD_MS := 400.0

# ---------------------------------------------------------------------------
# Layout, in the 960x540 viewport set in project.godot.
# ---------------------------------------------------------------------------
const VIEW := Vector2(960, 540)
const FLOOR_Y := 400.0
const PLAYER_POS := Vector2(330, FLOOR_Y)
const ENEMY_REST_X := 650.0
## Where the enemy stands when the blade lands: close enough to reach.
const ENEMY_STRIKE_X := 470.0
## Sword angles in radians, measured from straight up, positive toward the
## player. Rest is a low guard pointing at the ground in front, raised is the
## readable "about to swing" pose up and back over the shoulder, and strike is
## almost level, reaching the player. Going from raised to strike passes
## through straight up, which reads as an overhead chop.
const ANGLE_REST := 2.0
const ANGLE_RAISED := -0.7
const ANGLE_STRIKE := 1.45

enum Run { TITLE, PLAYING, WON, LOST }
enum Phase { IDLE, WINDUP, GRACE, RECOVERY, STAGGER }

# ---------------------------------------------------------------------------
# Game clock.
#
# Nothing is judged "per frame". An attack stores the exact game time its
# blade lands and a press stores the exact game time it happened, and a parry
# succeeds when
#
#     impact - PARRY_ACTIVE_MS <= press <= impact + LATE_GRACE_MS
#
# A slow frame can delay WHEN we notice a result but never WHAT it is. That is
# why `_process` ignores its `delta` argument (Godot smooths and caps it) and
# reads the real clock instead, and why a press first advances the game to the
# moment of the press before it is judged.
#
# Game time is real time minus the hit-stop pauses.
# ---------------------------------------------------------------------------
var _sim := 0.0               # game time now, ms
var _last_real := 0.0         # real time of the last clock update, ms
var _freeze_until_real := 0.0 # hit stop: game time stands still until then

var _run := Run.TITLE
var _phase := Phase.IDLE
var _phase_start := 0.0       # game time the current phase began
var _phase_end := 0.0         # game time of the next scheduled change
var _windup_start := 0.0
var _impact_at := 0.0
var _press_at := -INF         # game time of the last accepted press
var _locked_until := -INF     # presses before this game time are ignored
var _health := PLAYER_HEALTH
var _parries := 0
var _ended_real := -INF       # real time the run ended, for the restart guard

# Feedback that fades in real time, so it keeps moving during hit stop.
var _flash := 0.0
var _flash_color := Color.WHITE
var _shake := 0.0
var _popup_text := ""
var _popup_sub := ""
var _popup_color := Color.WHITE
var _popup_life := 0.0
var _attempts: Array[String] = []

# Measurements shown in the panel. -1 means "not measured yet".
var _on_web := false
var _ready_ms := -1.0            # page open until this script started
var _input_delay_last := -1.0    # browser event until Godot's _input, ms
var _input_delay_sum := 0.0
var _input_delay_max := 0.0
var _input_delay_count := 0
var _frame_ms_avg := 16.7
var _frame_ms_worst := 0.0

var _sounds := {}                # name -> AudioStreamPlayer
var _muted := false
var _font: Font


func _ready() -> void:
	_font = ThemeDB.fallback_font
	_on_web = OS.has_feature("web")
	_last_real = _now_real()
	_build_sounds()
	if _on_web:
		# `performance.now()` counts from when the page started loading, so
		# reading it here gives "time until the game could be played".
		_ready_ms = float(JavaScriptBridge.eval("performance.now()", true))
		# Record the browser's own timestamp for every press. Comparing it
		# with the time Godot handles the same press is the only way to see
		# delay added between the browser and the game. `true` as the third
		# argument means "capture": run before Godot's own listeners, so
		# the timestamp is stored by the time `_input` asks for it.
		# `timeStamp` and `performance.now()` share one clock.
		JavaScriptBridge.eval("""
			window.__parryDown = -1;
			window.__parryLog = [];
			for (const type of ['keydown', 'mousedown', 'touchstart']) {
				window.addEventListener(type, (e) => {
					if (!e.repeat) window.__parryDown = e.timeStamp;
				}, true);
			}
		""", true)


## Real time in milliseconds since the engine started, from the system clock.
func _now_real() -> float:
	return Time.get_ticks_usec() / 1000.0


# ---------------------------------------------------------------------------
# Input
# ---------------------------------------------------------------------------

func _input(event: InputEvent) -> void:
	var is_parry := false
	if event is InputEventKey and event.pressed and not event.echo:
		match event.keycode:
			KEY_SPACE:
				is_parry = true
			KEY_R:
				_start_run()
			KEY_M:
				_muted = not _muted
			KEY_T:
				_toggle_audio_mode()
	elif event is InputEventMouseButton and event.pressed \
			and event.button_index == MOUSE_BUTTON_LEFT:
		# Godot turns a touch into a left click by default ("emulate mouse
		# from touch"), so this branch covers phones too. Handling
		# InputEventScreenTouch as well would count every tap twice.
		is_parry = true
	if not is_parry:
		return

	# Measured in this export: the browser does not hand a press to Godot at
	# once. Godot's web build collects input and delivers it at the start of
	# the next frame, so at 60 frames per second a press arrives 0 to 17 ms
	# late (about 8 ms on average), and later still if a frame is slow. The
	# browser stamped the press when it really happened, so subtract the wait
	# and judge the press at its true time. Without this the parry window
	# would in effect slide later by a random part of a frame.
	var real := _now_real() - _measure_input_delay()
	if _run == Run.PLAYING:
		_press(real)
	elif real - _ended_real >= RESTART_GUARD_MS:
		_start_run()


## Web only: returns how many milliseconds ago the browser stamped the press
## being handled now, and records it for the panel. Returns 0 outside the
## browser or when no timestamp is available. This is the delay the engine
## adds on top of keyboard and screen delay.
func _measure_input_delay() -> float:
	if not _on_web:
		return 0.0
	var d := float(JavaScriptBridge.eval(
			"window.__parryDown < 0 ? -1 : performance.now() - window.__parryDown", true))
	# Anything outside 0 to 100 ms is not a wait for the next frame but a
	# stale or odd timestamp (some browsers round or shift event times).
	# Trusting it would move the press by a nonsense amount, so ignore it.
	if d < 0.0 or d > 100.0:
		return 0.0
	_input_delay_last = d
	_input_delay_sum += d
	_input_delay_count += 1
	_input_delay_max = maxf(_input_delay_max, d)
	return d


## Handles one parry press at real time `real` while a run is in progress.
## Side effects: may resolve the current attack, starts the cooldown, plays a
## sound. Presses during the cooldown are ignored rather than restarting the
## window; that is the anti-mash rule.
func _press(real: float) -> void:
	# A press is usually handled at the start of a frame but happened a few
	# milliseconds earlier (see `_input`), so its true time often lies
	# before the last clock update. The clock cannot run backwards, so keep
	# the game where it is and judge the press at a game time moved back by
	# the same amount. If the blade landed inside that gap the attack is
	# still waiting in its late grace, so the press can still save the
	# player; nothing has been decided yet that would need undoing.
	var backdate := maxf(0.0, _last_real - real)
	# When the press is not in the past, bring the game up to it first so
	# it is judged against the state at that moment, not the last frame's.
	_advance(maxf(real, _last_real))
	if _run != Run.PLAYING:
		return
	var t := _sim - backdate
	if t < _locked_until:
		_play("locked")
		_log_event("locked", 0.0)
		return
	_press_at = t
	_locked_until = t + PARRY_ACTIVE_MS + PARRY_COOLDOWN_MS
	_play("whiff")
	if _phase == Phase.GRACE:
		# The blade has already landed but the late grace is still open, so
		# this press saves the player right now.
		_resolve_parried()
	elif _phase != Phase.WINDUP or _impact_at - t > PARRY_ACTIVE_MS:
		# Too early (or nothing to parry): the window will close before the
		# blade arrives. Say so immediately instead of leaving the player
		# to wonder why the later hit was not blocked.
		if _phase == Phase.WINDUP:
			_add_attempt("Too early by %d ms" % roundi(_impact_at - t - PARRY_ACTIVE_MS))
			_log_event("early", _impact_at - t)


# ---------------------------------------------------------------------------
# Rules
# ---------------------------------------------------------------------------

func _start_run() -> void:
	_run = Run.PLAYING
	_health = PLAYER_HEALTH
	_parries = 0
	_press_at = -INF
	_locked_until = -INF
	_attempts.clear()
	_popup_life = 0.0
	_freeze_until_real = 0.0
	_last_real = _now_real()
	_enter_idle(_sim)
	_log_event("start")


func _enter_idle(t: float) -> void:
	_phase = Phase.IDLE
	_phase_start = t
	_phase_end = t + _jitter(IDLE_MS, IDLE_JITTER_MS)


## `base` plus or minus up to `spread`, never below 200 ms so an attack can
## always be seen coming.
func _jitter(base: float, spread: float) -> float:
	return maxf(200.0, base + randf_range(-spread, spread))


## True when the last accepted press protects the player at the impact.
func _press_covers_impact() -> bool:
	return _press_at >= _impact_at - PARRY_ACTIVE_MS \
			and _press_at <= _impact_at + LATE_GRACE_MS


## Moves the game clock to real time `real`, firing every scheduled change
## (end of idle, impact, end of grace, end of recovery) at its exact game
## time on the way. Stepping from one scheduled moment to the next, instead
## of adding one frame's worth of time, is what makes the outcome the same
## at 20 and at 240 frames per second.
func _advance(real: float) -> void:
	# Only the part of the elapsed real time that lies after the hit stop
	# moves the game clock.
	var unfrozen_from := maxf(_last_real, _freeze_until_real)
	var target := _sim + maxf(0.0, real - unfrozen_from)
	_last_real = real
	while _run == Run.PLAYING and _phase_end <= target:
		# Real time at which this scheduled moment happened, needed to
		# start a hit stop from the right instant.
		var real_of_event := real - (target - _phase_end)
		_sim = _phase_end
		_fire_scheduled(real_of_event)
		if _freeze_until_real > real_of_event:
			# A hit stop began at this moment. The game clock only gets
			# whatever real time is left after the freeze ends.
			target = _sim + maxf(0.0, real - _freeze_until_real)
	_sim = maxf(_sim, target)


## Runs the change that is due at game time `_sim`.
func _fire_scheduled(real_of_event: float) -> void:
	match _phase:
		Phase.IDLE:
			_phase = Phase.WINDUP
			_phase_start = _sim
			_windup_start = _sim
			_impact_at = _sim + _jitter(WINDUP_MS, WINDUP_JITTER_MS)
			_phase_end = _impact_at
			_play("windup")
			if _on_web:
				# No hit stop can start during a windup, so game time and
				# real time run together until the impact and the impact can
				# be named on the browser's clock in advance.
				_log_event("windup", 0.0, {"impactAtMs": _real_to_page_ms(
						real_of_event + _impact_at - _windup_start)})
		Phase.WINDUP:
			if _press_covers_impact():
				_resolve_parried(real_of_event)
			else:
				# Wait out the late grace before calling it a hit.
				_phase = Phase.GRACE
				_phase_start = _sim
				_phase_end = _impact_at + LATE_GRACE_MS
		Phase.GRACE:
			_resolve_hit(real_of_event)
		Phase.RECOVERY, Phase.STAGGER:
			_enter_idle(_sim)


## The attack was parried. `real_of_event` is the real time it happened;
## leave it out when it is happening right now.
func _resolve_parried(real_of_event := -1.0) -> void:
	if real_of_event < 0.0:
		real_of_event = _last_real
	# Positive = pressed before impact, negative = pressed in the late grace.
	var offset := _impact_at - _press_at
	var perfect := absf(offset) <= PERFECT_MS
	_parries += 1
	# A clean parry clears the cooldown. Otherwise success would lock the
	# player out of the next attack just like a mistake does.
	_locked_until = _sim
	_phase = Phase.STAGGER
	_phase_start = _sim
	_phase_end = _sim + STAGGER_MS
	_freeze_until_real = real_of_event + HIT_STOP_PARRY_MS
	_flash = 0.55
	_flash_color = Color(1, 1, 1)
	_shake = 7.0
	var when := "%d ms %s impact" % [roundi(absf(offset)), "before" if offset >= 0.0 else "after"]
	_show_popup("PERFECT" if perfect else "PARRY", when, Color(1.0, 0.86, 0.35))
	_add_attempt(("Perfect: " if perfect else "Parry: ") + when)
	_play("perfect" if perfect else "parry")
	_log_event("perfect" if perfect else "parry", offset)
	if _parries >= PARRIES_TO_WIN:
		_end_run(Run.WON, real_of_event)


func _resolve_hit(real_of_event: float) -> void:
	_health -= 1
	_phase = Phase.RECOVERY
	_phase_start = _sim
	_phase_end = _sim + RECOVERY_MS
	_freeze_until_real = real_of_event + HIT_STOP_HIT_MS
	_flash = 0.5
	_flash_color = Color(1.0, 0.25, 0.25)
	_shake = 12.0
	var sub := "no press"
	if _press_at >= _windup_start:
		var early := _impact_at - _press_at
		sub = "pressed %d ms before impact" % roundi(early) if early >= 0.0 \
				else "pressed %d ms after impact" % roundi(-early)
	_show_popup("HIT", sub, Color(1.0, 0.45, 0.45))
	_add_attempt("Hit: " + sub)
	_play("hit")
	_log_event("hit", _impact_at - _press_at)
	if _health <= 0:
		_end_run(Run.LOST, real_of_event)


func _end_run(result: Run, real_of_event: float) -> void:
	_run = result
	_ended_real = real_of_event
	_play("won" if result == Run.WON else "lost")
	_log_event("won" if result == Run.WON else "lost")


func _show_popup(text: String, sub: String, color: Color) -> void:
	_popup_text = text
	_popup_sub = sub
	_popup_color = color
	_popup_life = 1.0


func _add_attempt(line: String) -> void:
	_attempts.push_front(line)
	if _attempts.size() > 5:
		_attempts.pop_back()


## Web only: appends one line to `window.__parryLog` so an automated browser
## test (measure.mjs) can read what the game decided without scraping pixels.
## `offset_ms` is impact minus press. `extra` adds fields for one kind of line.
func _log_event(kind: String, offset_ms := 0.0, extra := {}) -> void:
	if not _on_web:
		return
	var line := {
		"kind": kind,
		"offsetMs": offset_ms if is_finite(offset_ms) else null,
		"inputDelayMs": _input_delay_last,
		"atMs": _real_to_page_ms(_now_real()),
	}
	line.merge(extra)
	JavaScriptBridge.eval("window.__parryLog.push(%s)" % JSON.stringify(line), true)


## Web only: converts a time on Godot's clock to the browser's
## `performance.now()` clock, so the test can compare the game's idea of an
## impact with the browser's own timestamps for key presses.
func _real_to_page_ms(real: float) -> float:
	return real + float(JavaScriptBridge.eval("performance.now()", true)) - _now_real()


# ---------------------------------------------------------------------------
# Frame update
# ---------------------------------------------------------------------------

func _process(_delta: float) -> void:
	var real := _now_real()
	var frame_ms := real - _last_real
	_advance(real)
	# Feedback fades on the real clock so it still animates during hit stop.
	var dt := frame_ms / 1000.0
	_flash = maxf(0.0, _flash - dt * 3.0)
	_shake = maxf(0.0, _shake - dt * 40.0)
	_popup_life = maxf(0.0, _popup_life - dt * 0.9)
	# Smoothed frame time for the panel, plus the worst frame so a stutter
	# that the average hides is still visible.
	_frame_ms_avg = lerpf(_frame_ms_avg, frame_ms, 0.05)
	_frame_ms_worst = maxf(_frame_ms_worst * 0.995, frame_ms)
	queue_redraw()


# ---------------------------------------------------------------------------
# Sound
#
# Every sound is synthesised at startup into a short WAV held in memory, so
# there are no audio files, sources or licences to record. WAV matters for
# the browser: Godot can hand short WAV sounds straight to the browser's own
# audio engine ("Sample" playback, the web default since Godot 4.3), which
# avoids the extra buffering of mixing inside a single-threaded export. The
# T key switches to "Stream" playback, where Godot mixes the sound itself, so
# the two can be compared by ear.
# https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html
# ---------------------------------------------------------------------------

const SOUND_RATE := 44100

var _audio_mode := AudioServer.PLAYBACK_TYPE_SAMPLE


func _build_sounds() -> void:
	# Each entry is a list of tones: [wave, start Hz, end Hz, seconds, gain,
	# delay seconds]. The recipes are the HTML5 prototype's, so both builds
	# make the same noises.
	var recipes := {
		"windup": [["triangle", 320, 520, 0.09, 0.15, 0.0]],
		"whiff": [["sine", 500, 300, 0.06, 0.08, 0.0]],
		"locked": [["square", 140, 120, 0.04, 0.04, 0.0]],
		"parry": [["square", 1900, 1500, 0.16, 0.12, 0.0], ["triangle", 2900, 2500, 0.28, 0.12, 0.0]],
		"perfect": [["square", 1900, 1500, 0.16, 0.12, 0.0], ["triangle", 2900, 2500, 0.28, 0.12, 0.0],
				["sine", 3900, 3900, 0.4, 0.1, 0.03]],
		"hit": [["sine", 150, 45, 0.28, 0.5, 0.0], ["sawtooth", 90, 40, 0.14, 0.18, 0.0]],
		"won": [["triangle", 523, 523, 0.25, 0.16, 0.35], ["triangle", 659, 659, 0.25, 0.16, 0.46],
				["triangle", 784, 784, 0.25, 0.16, 0.57], ["triangle", 1047, 1047, 0.25, 0.16, 0.68]],
		"lost": [["triangle", 330, 330, 0.3, 0.16, 0.35], ["triangle", 262, 262, 0.3, 0.16, 0.51],
				["triangle", 196, 196, 0.3, 0.16, 0.67]],
	}
	for sound_name: String in recipes:
		var player := AudioStreamPlayer.new()
		player.stream = _synth(recipes[sound_name])
		player.playback_type = _audio_mode
		add_child(player)
		_sounds[sound_name] = player


## Renders a list of tones into one 16-bit mono WAV. Each tone slides from
## its start to its end frequency and fades out exponentially, which is what
## gives the short "blip" and "clang" shapes.
func _synth(tones: Array) -> AudioStreamWAV:
	var seconds := 0.0
	for tone: Array in tones:
		seconds = maxf(seconds, tone[3] + tone[5])
	var count := int(seconds * SOUND_RATE) + 1
	var mix := PackedFloat32Array()
	mix.resize(count)
	for tone: Array in tones:
		var wave: String = tone[0]
		var f0: float = tone[1]
		var f1: float = tone[2]
		var dur: float = tone[3]
		var gain: float = tone[4]
		var first := int(float(tone[5]) * SOUND_RATE)
		var length := int(dur * SOUND_RATE)
		var phase := 0.0
		for i in length:
			var k := float(i) / length
			# The pitch is accumulated sample by sample because it changes
			# during the tone; sin(2*pi*f*t) with a moving f would warble.
			phase += f0 * pow(f1 / f0, k) / SOUND_RATE
			var p := fposmod(phase, 1.0)
			var v := 0.0
			match wave:
				"sine": v = sin(p * TAU)
				"square": v = 1.0 if p < 0.5 else -1.0
				"sawtooth": v = 2.0 * p - 1.0
				"triangle": v = 4.0 * absf(p - 0.5) - 1.0
			# Fade from `gain` to near silence, with a 1 ms fade-in so the
			# sound starts without a click but still starts at once.
			var env := gain * pow(0.0001 / gain, k) * minf(1.0, i / (0.001 * SOUND_RATE))
			mix[first + i] += v * env
	var bytes := PackedByteArray()
	bytes.resize(count * 2)
	for i in count:
		bytes.encode_s16(i * 2, int(clampf(mix[i], -1.0, 1.0) * 32767.0))
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = SOUND_RATE
	wav.stereo = false
	wav.data = bytes
	return wav


func _play(sound_name: String) -> void:
	if not _muted:
		(_sounds[sound_name] as AudioStreamPlayer).play()


## Switches every sound between the browser's audio engine (Sample) and
## Godot's own mixer (Stream). Outside the browser only Stream exists, so the
## switch changes nothing there.
func _toggle_audio_mode() -> void:
	_audio_mode = AudioServer.PLAYBACK_TYPE_STREAM \
			if _audio_mode == AudioServer.PLAYBACK_TYPE_SAMPLE \
			else AudioServer.PLAYBACK_TYPE_SAMPLE
	for player: AudioStreamPlayer in _sounds.values():
		player.stop()
		player.playback_type = _audio_mode
	_log_event("audioMode", 0.0, {"mode": "sample" if _audio_mode == AudioServer.PLAYBACK_TYPE_SAMPLE else "stream"})


# ---------------------------------------------------------------------------
# Drawing. Plain shapes only; cues never rely on colour or sound alone (sword
# pose, "!" at windup start, closing ring, and text results).
# ---------------------------------------------------------------------------

func _draw() -> void:
	var shake := Vector2(randf_range(-_shake, _shake), randf_range(-_shake, _shake))
	draw_set_transform(shake)
	draw_rect(Rect2(-40, FLOOR_Y, VIEW.x + 80, VIEW.y - FLOOR_Y + 40), Color(0.13, 0.15, 0.2))
	draw_line(Vector2(-40, FLOOR_Y), Vector2(VIEW.x + 40, FLOOR_Y), Color(0.3, 0.34, 0.44), 2.0)
	_draw_ring()
	_draw_player()
	_draw_enemy()
	draw_set_transform(Vector2.ZERO)

	if _flash > 0.0:
		draw_rect(Rect2(Vector2.ZERO, VIEW), Color(_flash_color, _flash * 0.6))
	_draw_status()
	_draw_panel()


## Fraction of the current windup that has passed, 0 to 1.
func _windup_progress() -> float:
	if _impact_at <= _windup_start:
		return 0.0
	return clampf((_sim - _windup_start) / (_impact_at - _windup_start), 0.0, 1.0)


## A ring that shrinks onto the player and touches exactly at impact: a
## second timing cue for anyone who finds the sword alone hard to read.
func _draw_ring() -> void:
	if _run != Run.PLAYING or (_phase != Phase.WINDUP and _phase != Phase.GRACE):
		return
	var center := PLAYER_POS + Vector2(0, -55)
	var radius := lerpf(150.0, 52.0, _windup_progress())
	draw_arc(center, 52.0, 0.0, TAU, 48, Color(1, 1, 1, 0.25), 2.0, true)
	draw_arc(center, radius, 0.0, TAU, 64, Color(1.0, 0.86, 0.35, 0.9), 3.0, true)


func _draw_player() -> void:
	var guarding := _run == Run.PLAYING and _sim - _press_at <= PARRY_ACTIVE_MS
	var body := Color(0.35, 0.65, 1.0)
	draw_rect(Rect2(PLAYER_POS + Vector2(-22, -100), Vector2(44, 100)), body)
	draw_circle(PLAYER_POS + Vector2(0, -122), 20.0, body)
	# The shield lights up while a press is protecting the player, so the
	# player can see their window and not just feel it.
	var shield := Color(1.0, 0.95, 0.6) if guarding else Color(0.6, 0.7, 0.85)
	draw_rect(Rect2(PLAYER_POS + Vector2(26, -95), Vector2(12 if guarding else 8, 70)), shield)


func _draw_enemy() -> void:
	var x := ENEMY_REST_X
	var angle := ANGLE_REST
	if _run == Run.PLAYING:
		match _phase:
			Phase.WINDUP:
				var total := _impact_at - _windup_start
				var swing_start := _impact_at - minf(SWING_MS, total * 0.5)
				if _sim < swing_start:
					# Raise over the first 300 ms, then hold the pose so
					# the length of the hold is what the jitter changes.
					var raise := minf(300.0, swing_start - _windup_start)
					var k := clampf((_sim - _windup_start) / raise, 0.0, 1.0)
					angle = lerpf(ANGLE_REST, ANGLE_RAISED, 1.0 - pow(1.0 - k, 3.0))
				else:
					# Swing: accelerate into the impact so the blade lands
					# exactly when the clock says it does.
					var k := clampf((_sim - swing_start) / (_impact_at - swing_start), 0.0, 1.0)
					angle = lerpf(ANGLE_RAISED, ANGLE_STRIKE, k * k)
					x = lerpf(ENEMY_REST_X, ENEMY_STRIKE_X, k * k)
			Phase.GRACE, Phase.RECOVERY:
				angle = ANGLE_STRIKE
				x = ENEMY_STRIKE_X
			Phase.STAGGER:
				# Knocked back and sword flung up, easing home.
				var k := clampf((_sim - _phase_start) / STAGGER_MS, 0.0, 1.0)
				x = lerpf(ENEMY_STRIKE_X + 60.0, ENEMY_REST_X, k)
				angle = lerpf(ANGLE_RAISED, ANGLE_REST, k)
	var body := Color(0.9, 0.35, 0.35)
	draw_rect(Rect2(Vector2(x - 24, FLOOR_Y - 110), Vector2(48, 110)), body)
	draw_circle(Vector2(x, FLOOR_Y - 132), 21.0, body)
	# The sword pivots at the hand. Angle 0 points straight up and positive
	# angles lean toward the player on the left, hence the minus sign.
	var hand := Vector2(x - 26, FLOOR_Y - 80)
	var tip := hand + Vector2(-sin(angle), -cos(angle)) * 120.0
	draw_line(hand, tip, Color(0.92, 0.94, 1.0), 7.0, true)
	# "!" for the first 250 ms of a windup, so noticing the start of an
	# attack never depends on hearing the windup sound.
	if _run == Run.PLAYING and _phase == Phase.WINDUP and _sim - _windup_start < 250.0:
		_text(Vector2(x, FLOOR_Y - 175), "!", 44, Color(1.0, 0.86, 0.35), true)


func _draw_status() -> void:
	match _run:
		Run.TITLE:
			_text(Vector2(VIEW.x / 2, 120), "Godot sword parry test", 34, Color.WHITE, true)
			_text(Vector2(VIEW.x / 2, 160), "Press Space, click or tap just as the blade reaches you.", 18, Color(0.8, 0.84, 0.92), true)
			_text(Vector2(VIEW.x / 2, 190), "Press now to start.", 18, Color(1.0, 0.86, 0.35), true)
		Run.WON:
			_text(Vector2(VIEW.x / 2, 130), "You win", 40, Color(1.0, 0.86, 0.35), true)
			_text(Vector2(VIEW.x / 2, 170), "Press to play again.", 18, Color.WHITE, true)
		Run.LOST:
			_text(Vector2(VIEW.x / 2, 130), "You lose", 40, Color(1.0, 0.45, 0.45), true)
			_text(Vector2(VIEW.x / 2, 170), "Press to try again.", 18, Color.WHITE, true)
	if _run != Run.TITLE:
		_text(Vector2(24, 36), "Health %d / %d" % [_health, PLAYER_HEALTH], 20, Color(0.35, 0.65, 1.0))
		_text(Vector2(VIEW.x - 24, 36), "Parries %d / %d" % [_parries, PARRIES_TO_WIN], 20, Color(0.9, 0.35, 0.35), false, true)
	if _popup_life > 0.0:
		var rise := (1.0 - _popup_life) * 30.0
		_text(Vector2(VIEW.x / 2, 250 - rise), _popup_text, 42, Color(_popup_color, _popup_life), true)
		_text(Vector2(VIEW.x / 2, 280 - rise), _popup_sub, 18, Color(1, 1, 1, _popup_life), true)
	for i in _attempts.size():
		_text(Vector2(VIEW.x - 24, 70 + i * 20), _attempts[i], 14, Color(0.8, 0.84, 0.92, 1.0 - i * 0.17), false, true)


## The measurement panel. These numbers are the reason this project exists.
func _draw_panel() -> void:
	var lines: Array[String] = []
	lines.append("Godot %s, %s" % [Engine.get_version_info().string,
			"browser export" if _on_web else "desktop"])
	lines.append("Frames: %d per second, slowest recent frame %.0f ms" % [
			roundi(1000.0 / maxf(_frame_ms_avg, 0.1)), _frame_ms_worst])
	if _on_web:
		lines.append("Ready %.1f s after the page opened" % (_ready_ms / 1000.0))
		if _input_delay_count > 0:
			lines.append("Press waited for Godot: last %.1f ms, average %.1f, worst %.1f (%d presses, corrected)" % [
					_input_delay_last, _input_delay_sum / _input_delay_count,
					_input_delay_max, _input_delay_count])
		else:
			lines.append("Press waited for Godot: press once to measure")
	lines.append("Sound: %s, engine reports %.0f ms output delay. T switches mode, M mutes%s" % [
			"Sample (browser plays it)" if _audio_mode == AudioServer.PLAYBACK_TYPE_SAMPLE else "Stream (Godot mixes it)",
			AudioServer.get_output_latency() * 1000.0,
			" (muted)" if _muted else ""])
	var top := VIEW.y - 14.0 - lines.size() * 18.0
	draw_rect(Rect2(12, top - 6, 640, lines.size() * 18.0 + 12), Color(0, 0, 0, 0.45))
	for i in lines.size():
		_text(Vector2(22, top + 14 + i * 18.0), lines[i], 13, Color(0.75, 0.95, 0.8))


## Draws one line of text. `centered` and `right` choose which point of the
## line `pos` refers to.
func _text(pos: Vector2, text: String, size: int, color: Color, centered := false, right := false) -> void:
	var offset := 0.0
	if centered or right:
		var width := _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
		offset = width / 2.0 if centered else width
	draw_string(_font, pos - Vector2(offset, 0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, color)
