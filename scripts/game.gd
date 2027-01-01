extends Node2D

const Data = preload("res://scripts/levels.gd")
const Profile = preload("res://scripts/profile.gd")
const Stats = preload("res://scripts/stats.gd")
const POND = preload("res://assets/pond.png")
const THRONE = preload("res://assets/throne.png")
const BRIDGE = preload("res://assets/bridge.png")
const WATCH = preload("res://assets/watch.png")
const RUINS = preload("res://assets/ruins.png")
const ARENA_TEXTURES = [POND, BRIDGE, WATCH, RUINS, THRONE]
const GROUND_HEIGHTS = [400.0, 390.0, 401.0, 387.0, 393.0]
const WORLD = preload("res://assets/world_preview.png")
const GEAR = preload("res://assets/gear_concept.png")
const ATLAS = preload("res://assets/characters.png")
const FONT = preload("res://assets/ui.ttf")
const BOLD = preload("res://assets/ui_bold.ttf")
const TITLE = preload("res://assets/title.ttf")
const W = 960.0
const H = 540.0
const GOLD = Color("#ffc975")
const CREAM = Color("#f6e7c6")
const MUTED = Color("#c0cbd0")
const GREEN = Color("#a3d87a")
const DARK = Color("#121e29")
const RED = Color("#f28a81")
const PARRY_WINDOW = 0.185
const PERFECT_WINDOW = 0.075
const WHIFF_RECOVERY = 0.34
const NORMAL_RECOVERY = 0.10
# Stats only, never gameplay: a press this soon (in seconds) after an unanswered hit is
# reported as "late". Kept under 0.155, because the fastest volley lands hits 0.34 apart
# and a press after that could be a real parry of the next one (0.34 - PARRY_WINDOW).
const STATS_LATE_LIMIT = 0.15

var profile = Profile.new()
var screen: String = "title"
var current_level: int = 0
var selected: int = 0
var clock: float = 0.0
var real_clock: float = 0.0
var hp: int = 3
var enemy_hp: int = 0
var enemy_max: int = 0
var combo: int = 0
var best_combo: int = 0
var perfect_count: int = 0
var normal_count: int = 0
var miss_count: int = 0
var damage_done: int = 0
var parry_time: float = -99.0
var ready_at: float = 0.0
var active_parry: bool = false
# These two exist only for the anonymous stats and never affect the fight.
# parry_time can't be reused, because it still holds the previous press when someone
# parries one arrow and then doesn't press at all for the next.
var stats_press: float = -99.0
var stats_missed_at: float = -99.0
var attack_queue: Array[Dictionary] = []
var cycle_next: float = 0.0
var pattern_index: int = 0
var phase: int = 1
var finale: bool = false
var pattern_name: String = ""
var frog_x: float = 193.0
var frog_y: float = 0.0
var jump_v: float = 0.0
var enemy_x: float = 745.0
var enemy_visual_x: float = 745.0
var freeze: float = 0.0
var shake: float = 0.0
var flash: float = 0.0
var hurt_flash: float = 0.0
var enemy_flash: float = 0.0
var impact_fx: float = 0.0
var feedback: String = ""
var feedback_color: Color = CREAM
var feedback_time: float = 0.0
var gain: int = 0
var bonus: int = 0
var base_gain: int = 0
var was_replay: bool = false
var result_timer: float = 0.0
var particles: Array[Dictionary] = []
var reflected: Array[Dictionary] = []
var regions: Array[Rect2] = []
var sounds: Dictionary = {}
var ui: Control
var audio_players: Array[AudioStreamPlayer] = []
var test_mode: bool = false
var tab_return: String = "map"

func _ready() -> void:
	texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	test_mode = "--frog-test" in OS.get_cmdline_user_args()
	profile.test_mode = test_mode
	profile.load_profile()
	prepare_atlas()
	ui = Control.new()
	ui.name = "UI"
	ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(ui)
	for key in ["parry","perfect","hurt","swing","hit","coin","click","whiff"]:
		sounds[key] = load("res://assets/%s.wav" % key)
	for i in range(8):
		var player = AudioStreamPlayer.new()
		player.volume_db = -8
		add_child(player)
		audio_players.append(player)
	selected = profile.unlocked
	set_screen("title")

func prepare_atlas() -> void:
	# Explicit cell boundaries match the generated sheet; use alpha bounds within each cell.
	var img: Image = ATLAS.get_image()
	var xs: Array[int] = [0, 443, 884, 1300, img.get_width()]
	var rows: Array[int] = [0, 447, img.get_height()]
	for row in range(2):
		for col in range(4):
			var cell := Rect2i(xs[col],rows[row],xs[col+1]-xs[col],rows[row+1]-rows[row])
			var part: Image = img.get_region(cell)
			var bounds: Rect2i = part.get_used_rect()
			if bounds.size.x > 0:
				regions.append(Rect2(Vector2(cell.position+bounds.position),Vector2(bounds.size)))
			else:
				regions.append(Rect2(cell))

func sound(key: String, pitch: float = 1.0) -> void:
	if profile.mute or test_mode: return
	for player in audio_players:
		if not player.playing:
			player.stream = sounds[key]
			player.pitch_scale = pitch
			player.play()
			return

func button(label_text: String, rect: Rect2, action: Callable, disabled: bool = false, primary: bool = false) -> void:
	var b := Button.new()
	b.text = label_text
	b.position = rect.position
	b.size = rect.size
	b.focus_mode = Control.FOCUS_NONE
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	b.disabled = disabled
	b.add_theme_font_override("font", BOLD)
	b.add_theme_font_size_override("font_size",16)
	b.add_theme_color_override("font_color", DARK if primary else CREAM)
	b.add_theme_color_override("font_hover_color", DARK if primary else Color.WHITE)
	b.add_theme_color_override("font_pressed_color", DARK if primary else GOLD)
	b.add_theme_color_override("font_disabled_color", Color("#78868b"))
	for state in ["normal","hover","pressed","disabled","focus"]:
		var box := StyleBoxFlat.new()
		box.bg_color = Color("#d9a757") if primary else Color("#233744")
		if state == "hover": box.bg_color = Color("#ffe19d") if primary else Color("#365762")
		if state == "pressed": box.bg_color = Color("#b78442") if primary else Color("#162732")
		if state == "disabled": box.bg_color = Color("#16232d")
		box.border_color = GOLD if primary else Color("#607e7c")
		if state == "disabled": box.border_color = Color("#3c4c54")
		box.set_border_width_all(2)
		box.set_corner_radius_all(5)
		b.add_theme_stylebox_override(state,box)
	b.pressed.connect(func(): sound("click"); action.call())
	ui.add_child(b)

func set_screen(to: String) -> void:
	screen = to
	for child in ui.get_children():
		ui.remove_child(child)
		child.queue_free()
	if screen == "title":
		button("CONTINUE" if profile.unlocked > 0 or profile.coins > 0 else "BEGIN JOURNEY",Rect2(58,346,270,47),func(): selected=profile.unlocked; set_screen("map"),false,true)
		button("HOW TO PLAY",Rect2(58,403,270,42),func(): set_screen("help"))
		button("WORLD OVERVIEW",Rect2(58,455,270,38),func(): tab_return="title"; set_screen("world"))
		button("SOUND: OFF" if profile.mute else "SOUND: ON",Rect2(795,486,142,35),toggle_mute)
	elif screen == "map":
		button("TITLE",Rect2(25,488,105,34),func(): set_screen("title"))
		button("WORLD MAP",Rect2(140,488,126,34),func(): tab_return="map"; set_screen("world"))
		button("BLACKSMITH",Rect2(594,488,150,34),func(): set_screen("shop"))
		button("ENTER LEVEL",Rect2(755,488,180,34),func(): start_level(selected),selected>profile.unlocked,true)
		for i in range(5):
			var x: float = 112 + 184 * i
			button("SELECT" if i != selected else "SELECTED",Rect2(x-47,299,94,32),func(idx=i): selected=idx; set_screen("map"),i>profile.unlocked)
		button("RESET",Rect2(820,13,115,32),func(): set_screen("reset"))
	elif screen == "shop":
		button("BACK TO MAP",Rect2(27,488,175,36),func(): set_screen("map"))
		button("GEAR CONCEPT",Rect2(216,488,175,36),func(): tab_return="shop"; set_screen("concept"))
		button("UPGRADE SHIELD",Rect2(410,323,228,42),func(): buy("shield"),not can_buy("shield"),true)
		button("UPGRADE ARMOR",Rect2(664,323,228,42),func(): buy("armor"),not can_buy("armor"),true)
		button("ENTER LEVEL",Rect2(755,488,180,36),func(): start_level(selected),selected>profile.unlocked,true)
	elif screen == "combat":
		button("PAUSE",Rect2(840,12,97,31),func(): set_screen("pause"))
	elif screen == "pause":
		button("RESUME",Rect2(370,240,220,43),func(): set_screen("combat"),false,true)
		button("RESTART FIGHT",Rect2(370,293,220,43),func(): start_level(current_level))
		button("WORLD MAP",Rect2(370,346,220,43),func(): set_screen("map"))
		button("SOUND: OFF" if profile.mute else "SOUND: ON",Rect2(370,399,220,37),toggle_mute)
	elif screen in ["reward","victory"]:
		button("WORLD MAP",Rect2(260,454,200,42),func(): set_screen("map"))
		button("BLACKSMITH",Rect2(470,454,200,42),func(): set_screen("shop"))
		if screen=="reward":
			button("NEXT LEVEL",Rect2(680,454,222,42),func(): start_level(selected),false,true)
		else:
			button("REPLAY BOSS",Rect2(680,454,222,42),func(): start_level(4),false,true)
	elif screen == "fail":
		button("TRY AGAIN",Rect2(371,320,218,43),func(): start_level(current_level),false,true)
		button("BLACKSMITH",Rect2(371,374,218,40),func(): set_screen("shop"))
		button("WORLD MAP",Rect2(371,425,218,40),func(): set_screen("map"))
	elif screen == "help":
		button("BACK",Rect2(55,466,170,42),func(): set_screen("title"))
		button("BEGIN JOURNEY",Rect2(705,466,200,42),func(): set_screen("map"),false,true)
	elif screen in ["world","concept"]:
		button("BACK",Rect2(18,485,111,38),func(): set_screen(tab_return))
	elif screen == "reset":
		button("CANCEL",Rect2(290,324,170,42),func(): set_screen("map"),false,true)
		button("RESET ALL",Rect2(500,324,170,42),func(): profile.reset(); selected=0; set_screen("map"))
	queue_redraw()

func toggle_mute() -> void:
	profile.mute = not profile.mute
	if profile.mute:
		for player in audio_players: player.stop()
	profile.save_profile()
	set_screen(screen)

func can_buy(which: String) -> bool:
	var rank: int = profile.shield if which == "shield" else profile.armor
	if rank >= 3: return false
	var costs: Array = Data.SHIELD_COSTS if which == "shield" else Data.ARMOR_COSTS
	return profile.coins >= int(costs[rank])

func buy(which: String) -> void:
	if not can_buy(which): return
	if which == "shield":
		profile.coins -= Data.SHIELD_COSTS[profile.shield]
		profile.shield += 1
	else:
		profile.coins -= Data.ARMOR_COSTS[profile.armor]
		profile.armor += 1
	profile.save_profile()
	Stats.report("upgrade",selected,0.0,{"item":which,"rank":profile.shield if which == "shield" else profile.armor})
	sound("coin")
	set_screen("shop")

func start_level(idx: int) -> void:
	if idx < 0 or idx > profile.unlocked or idx >= Data.LEVELS.size(): return
	current_level = idx
	selected = idx
	clock = 0.0
	hp = profile.hearts()
	enemy_max = int(Data.LEVELS[idx]["hp"])
	enemy_hp = enemy_max
	combo = 0
	best_combo = 0
	perfect_count = 0
	normal_count = 0
	miss_count = 0
	damage_done = 0
	parry_time = -99.0
	stats_press = -99.0
	stats_missed_at = -99.0
	ready_at = 0.0
	active_parry = false
	attack_queue.clear()
	particles.clear()
	reflected.clear()
	cycle_next = 0.85
	pattern_index = 0
	phase = 1
	finale = false
	pattern_name = "GET READY"
	frog_x = 193
	enemy_visual_x = enemy_x
	frog_y = 0
	jump_v = 0
	freeze = 0
	shake = 0
	flash = 0
	hurt_flash = 0
	enemy_flash = 0
	impact_fx = 0
	feedback = ""
	feedback_time = 0
	result_timer = 0
	gain = 0
	bonus = 0
	base_gain = 0
	was_replay = bool(profile.cleared[idx])
	set_screen("combat")
	Stats.report("start",idx,0.0,{"hearts":hp,"shield":profile.shield,"armor":profile.armor,"replay":was_replay})

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_ESCAPE:
			if screen == "combat" and result_timer <= 0: set_screen("pause")
			elif screen == "pause": set_screen("combat")
			elif screen in ["shop","help","world","concept","reset"]: set_screen("map" if screen=="shop" or screen=="reset" else ("title" if screen=="help" else tab_return))
			elif screen == "map": set_screen("title")
			return
		if screen == "combat":
			if event.physical_keycode in [KEY_SPACE,KEY_J,KEY_K]:
				attempt_parry()
				get_viewport().set_input_as_handled()
			elif event.physical_keycode in [KEY_W,KEY_UP] and frog_y <= 0.1:
				jump_v = 315.0
		elif screen == "title" and event.physical_keycode == KEY_ENTER: set_screen("map")
		elif screen == "map" and event.physical_keycode == KEY_ENTER: start_level(selected)
		elif screen == "fail" and event.physical_keycode == KEY_ENTER: start_level(current_level)
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and screen == "combat":
		attempt_parry()
		get_viewport().set_input_as_handled()

func attempt_parry() -> void:
	# Checked before the line below, because a slightly late press is ignored by the
	# game and would otherwise never show up in the stats.
	if screen == "combat" and result_timer <= 0 and clock-stats_missed_at <= STATS_LATE_LIMIT:
		Stats.report("late",current_level,clock,{"offset":roundi((clock-stats_missed_at)*1000.0)})
		stats_missed_at = -99.0
	if screen != "combat" or result_timer > 0 or clock < ready_at: return
	parry_time = clock
	stats_press = clock
	ready_at = clock + WHIFF_RECOVERY
	active_parry = true
	sound("swing",1.15)

func schedule_pattern() -> void:
	var lev: Dictionary = Data.LEVELS[current_level]
	var patterns: Array = lev["phase2"] if phase==2 and current_level==4 else lev["patterns"]
	var pattern: Dictionary = patterns[pattern_index % patterns.size()]
	pattern_index += 1
	if finale:
		pattern = {"name":"THE FINAL CROWN SMASH","offsets":[0.0],"kinds":["crown"],"lead":1.10,"windup":1.5}
	var lead: float = float(pattern.get("lead",lev["lead"]))
	var windup: float = float(pattern.get("windup",0.48))
	var offsets: Array = pattern["offsets"]
	var types: Array = pattern["kinds"]
	pattern_name = str(pattern["name"])
	var first_hit: float = clock + windup + lead
	for i in range(offsets.size()):
		var kind: String = str(types[i])
		var travel: float = lead
		if kind == "crown": travel = maxf(lead,0.72)
		if kind == "arrow": travel = minf(lead,0.69)
		var hit_time: float = first_hit + float(offsets[i])
		attack_queue.append({"hit":hit_time,"launch":hit_time-travel,"kind":kind,"played":false,"done":false,"n":i})
	cycle_next = first_hit + float(offsets[-1]) + (0.72 if phase == 2 else 1.03)

func frog_target() -> Vector2:
	return Vector2(frog_x + 53, ground_y() - frog_y - 53)

func ground_y() -> float:
	return float(GROUND_HEIGHTS[current_level])

func attack_origin(kind: String) -> Vector2:
	return Vector2(enemy_x-70,ground_y()-(100 if current_level==4 else 64) - (25 if kind=="orb" else 0))

func projectile_pos(a: Dictionary) -> Vector2:
	var p: float = clampf((clock-float(a["launch"]))/(float(a["hit"])-float(a["launch"])),0,1)
	var kind: String = str(a["kind"])
	var t: float = p
	if kind == "orb": t = p*p
	if kind == "slash": t = p*p*(3-2*p)
	if kind == "crown": t = p*p
	var origin := attack_origin(kind)
	if kind == "crown": origin = Vector2(600,135)
	var out: Vector2 = origin.lerp(frog_target(),t)
	if kind == "stone": out.y -= sin(p*PI)*70
	if kind == "orb": out.y -= sin(p*PI)*80 + sin(p*TAU)*20
	if kind == "crown": out.y -= sin(p*PI)*55
	return out

func feedback_set(message: String, color: Color) -> void:
	feedback = message
	feedback_color = color
	feedback_time = 0.85

func burst(pos: Vector2, color: Color, count: int, force: float = 1.0) -> void:
	for i in range(count):
		var angle: float = randf_range(-PI,PI)
		var vel: Vector2 = Vector2.from_angle(angle)*randf_range(50.0,240.0)*force
		particles.append({"p":pos,"v":vel,"t":randf_range(0.18,0.48),"c":color,"s":randf_range(2,5)})

func resolve_attack(a: Dictionary) -> void:
	if result_timer > 0: return
	var delta: float = float(a["hit"]) - parry_time
	var safe: bool = active_parry and delta >= -0.0001 and delta <= PARRY_WINDOW
	if safe:
		var perfect: bool = delta <= PERFECT_WINDOW
		active_parry = false
		ready_at = clock if perfect else clock+NORMAL_RECOVERY
		var dmg: int = profile.damage() * (2 if perfect else 1)
		if perfect:
			combo += 1
			perfect_count += 1
			best_combo = maxi(best_combo,combo)
			feedback_set("PERFECT!  %dx" % combo,GOLD)
			sound("perfect",minf(1.32,1.0+combo*0.018))
		else:
			combo = 0
			normal_count += 1
			feedback_set("PARRIED",GREEN)
			sound("parry")
		damage_done += dmg
		# offset is press minus impact in milliseconds, so a negative number means early.
		Stats.report("parry",current_level,clock,{"offset":roundi(-delta*1000.0),"perfect":perfect,"kind":a["kind"],"pattern":pattern_name,"combo":combo})
		var color: Color = GOLD if perfect else GREEN
		impact_fx = 0.36
		flash = 0.12 if perfect else 0.04
		freeze = 0.045 if perfect else 0.028
		shake = 6.0 if perfect else 3.0
		burst(frog_target(),color,22 if perfect else 11)
		reflected.append({"from":frog_target(),"to":Vector2(enemy_visual_x-15,ground_y()-85),"age":0.0,"kind":a["kind"],"color":color,"damage":dmg})
		if finale:
			enemy_hp = 0
			flash = 0.28
			shake = 15.0
			impact_fx = 0.55
			burst(frog_target(),GOLD,65,1.7)
			feedback_set("CROWN SHATTERED!",GOLD)
			win()
		else:
			enemy_hp = maxi(0,enemy_hp-dmg)
			if current_level == 4 and enemy_hp <= 0:
				enemy_hp = 1
				finale = true
				attack_queue.clear()
				cycle_next = clock+1.15
				pattern_name = "ONE LAST ATTACK!"
				feedback_set("THE KING REFUSES TO FALL",GOLD)
			elif enemy_hp <= 0:
				win()
			elif current_level==4 and phase==1 and enemy_hp<=enemy_max/2:
				phase = 2
				pattern_index = 0
				attack_queue.clear()
				cycle_next = clock+1.1
				pattern_name = "PHASE II — THE KING'S FURY"
				feedback_set("THE KING IS ENRAGED!",RED)
				burst(Vector2(enemy_x,ground_y()-90),RED,30,1.5)
	else:
		active_parry = false
		hp -= 1
		miss_count += 1
		combo = 0
		ready_at = clock+0.07
		# offset is how early the press was, or null if there wasn't one. 0.65 is the
		# same limit the "TOO EARLY!" message below uses.
		var early: float = float(a["hit"])-stats_press
		var pressed: bool = early < 0.65
		if not pressed: stats_missed_at = float(a["hit"])
		Stats.report("hit",current_level,clock,{"offset":roundi(-early*1000.0) if pressed else null,"kind":a["kind"],"pattern":pattern_name,"hearts":hp})
		feedback_set("TOO EARLY!" if delta > PARRY_WINDOW and delta < 0.65 else "MISSED!",RED)
		hurt_flash = 0.28
		shake = 9
		sound("hurt")
		burst(frog_target(),RED,15)
		if hp <= 0:
			hp = 0
			result_timer = 0.65
			Stats.report("failed",current_level,clock,stats_summary())
			attack_queue.clear()
		elif finale:
			attack_queue.clear()
			cycle_next = clock+1.1
	# Each press belongs to one attack only, so it can't be blamed for the next one too.
	stats_press = -99.0

# Totals for the end of a fight, for the anonymous stats.
func stats_summary() -> Dictionary:
	return {"perfect":perfect_count,"normal":normal_count,"hits":miss_count,"bestCombo":best_combo,"enemyHp":enemy_hp,"enemyMax":enemy_max,"phase":phase}

func win() -> void:
	if result_timer > 0: return
	attack_queue.clear()
	result_timer = 0.85
	base_gain = int(Data.LEVELS[current_level]["reward"]) if not was_replay else int(Data.LEVELS[current_level]["reward"]*0.40)
	bonus = best_combo * 3
	gain = base_gain + bonus
	profile.coins += gain
	profile.cleared[current_level] = true
	profile.best[current_level] = maxi(int(profile.best[current_level]),best_combo)
	profile.unlocked = maxi(profile.unlocked,mini(4,current_level+1))
	selected = mini(4,current_level+1)
	profile.save_profile()
	Stats.report("won" if current_level==4 else "cleared",current_level,clock,stats_summary())
	sound("coin")
	burst(Vector2(enemy_x,ground_y()-65),GOLD,40,1.45)

func _process(dt: float) -> void:
	real_clock += dt
	if screen == "combat":
		step_combat(minf(dt,0.04))
	queue_redraw()

func step_combat(dt: float) -> void:
	if result_timer > 0:
		result_timer -= dt
		update_fx(dt)
		if result_timer <= 0:
			set_screen("fail" if hp<=0 else ("victory" if current_level==4 else "reward"))
		return
	if freeze > 0:
		freeze = maxf(0,freeze-dt)
		update_fx(dt)
		return
	clock += dt
	if active_parry and clock - parry_time > PARRY_WINDOW + 0.045:
		active_parry = false
		combo = 0
		if feedback_time <= 0.12: feedback_set("WHIFF",MUTED)
		sound("whiff")
	if not test_mode:
		var move := 0.0
		if Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT): move -= 1
		if Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT): move += 1
		frog_x = clampf(frog_x+move*165.0*dt,105,330)
	frog_y = maxf(0,frog_y+jump_v*dt)
	if frog_y > 0 or jump_v > 0: jump_v -= 900*dt
	else: jump_v = 0
	if clock >= cycle_next and attack_queue.is_empty(): schedule_pattern()
	# Impact resolution uses exact scheduled times. The queue can be cleared on
	# a phase transition or finish, so remove due events before resolving them.
	var due: Array[Dictionary] = []
	for a in attack_queue:
		if not bool(a["played"]) and clock >= float(a["launch"]):
			a["played"] = true
			sound("swing",0.8 if a["kind"]=="crown" else 1.05)
		if clock >= float(a["hit"]): due.append(a)
	for a in due:
		if not attack_queue.has(a): continue
		attack_queue.erase(a)
		resolve_attack(a)
		if result_timer > 0: break
	update_fx(dt)

func update_fx(dt: float) -> void:
	# The impact clock is independent of animation. Melee attackers rush forward
	# on a slash and recoil to their original position after the counter.
	var target_x: float = enemy_x
	if not attack_queue.is_empty() and current_level in [1,4]:
		var a: Dictionary = attack_queue[0]
		if str(a["kind"])=="slash" and clock >= float(a["launch"]):
			var p: float = clampf((clock-float(a["launch"]))/(float(a["hit"])-float(a["launch"])),0,1)
			target_x = lerpf(enemy_x,frog_x+(185 if current_level==4 else 125),p*p)
	enemy_visual_x = move_toward(enemy_visual_x,target_x,2200*dt)
	shake = move_toward(shake,0,dt*28)
	flash = maxf(0,flash-dt)
	hurt_flash = maxf(0,hurt_flash-dt)
	enemy_flash = maxf(0,enemy_flash-dt)
	impact_fx = maxf(0,impact_fx-dt)
	feedback_time = maxf(0,feedback_time-dt)
	for i in range(particles.size()-1,-1,-1):
		var p: Dictionary = particles[i]
		p["t"] = float(p["t"])-dt
		p["p"] = Vector2(p["p"])+Vector2(p["v"])*dt
		p["v"] = Vector2(p["v"])+Vector2(0,180*dt)
		if p["t"]<=0: particles.remove_at(i)
	for i in range(reflected.size()-1,-1,-1):
		var r: Dictionary = reflected[i]
		r["age"] = float(r["age"])+dt
		if r["age"] >= 0.24:
			enemy_flash = 0.22
			sound("hit")
			burst(Vector2(r["to"]),Color(r["color"]),12)
			reflected.remove_at(i)

func label_at(s: String, pos: Vector2, size: int = 18, color: Color = CREAM, font: Font = FONT, align: int = 0) -> void:
	var x: float = pos.x
	var width: float = font.get_string_size(s,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x
	if align == 1: x -= width/2
	elif align == 2: x -= width
	draw_string(font,Vector2(x+1,pos.y+2),s,HORIZONTAL_ALIGNMENT_LEFT,-1,size,Color(0.015,0.02,0.03,0.85))
	draw_string(font,Vector2(x,pos.y),s,HORIZONTAL_ALIGNMENT_LEFT,-1,size,color)

func panel(rect: Rect2, tint: Color = Color(0.045,0.08,0.13,0.91), border: Color = Color("#607e7c")) -> void:
	draw_rect(rect,tint)
	draw_rect(rect,border,false,2)
	draw_rect(Rect2(rect.position+Vector2(4,4),rect.size-Vector2(8,8)),Color(border,0.23),false,1)

func bar(rect: Rect2, ratio: float, color: Color) -> void:
	draw_rect(rect,Color("#121b25"))
	draw_rect(Rect2(rect.position+Vector2(2,2),Vector2(maxf(0,(rect.size.x-4)*clampf(ratio,0,1)),rect.size.y-4)),color)
	draw_rect(rect,Color("#d5bb86"),false,1)

func sprite(idx: int, center: Vector2, height: float, flip: bool = false, tint: Color = Color.WHITE, stretch: float = 1.0) -> void:
	if idx < 0 or idx>=regions.size(): return
	var r: Rect2 = regions[idx]
	var width: float = height*r.size.x/r.size.y*stretch
	var d := Rect2(center.x-width/2,center.y-height,width,height)
	if flip: d = Rect2(center.x-width/2,center.y-height,-width,height)
	draw_texture_rect_region(ATLAS,d,r,tint)

func frog_sprite(center: Vector2, height: float, flash_color: Color = Color.WHITE, stretch: float = 1.0) -> void:
	var rank: int = mini(2,maxi(profile.shield,profile.armor))
	sprite(rank,center,height,false,flash_color,stretch)
	if profile.shield == 3 or profile.armor == 3:
		draw_arc(center-Vector2(0,height*0.56),height*0.59,0,TAU,48,Color(1.0,0.76,0.30,0.26),2,true)

func heart(pos: Vector2, filled: bool) -> void:
	var col: Color = Color("#ee6b72") if filled else Color("#34434f")
	var coords := PackedVector2Array([Vector2(0,4),Vector2(4,0),Vector2(9,0),Vector2(12,4),Vector2(15,0),Vector2(20,0),Vector2(24,4),Vector2(24,10),Vector2(12,22),Vector2(0,10)])
	for i in range(coords.size()): coords[i] += pos
	draw_colored_polygon(coords,col)
	var outline := coords.duplicate()
	outline.append(coords[0])
	draw_polyline(outline,Color("#182028"),2,true)
	if filled: draw_rect(Rect2(pos+Vector2(4,3),Vector2(4,3)),Color("#ffbdb2"))

func coin_at(pos: Vector2, number: int, size: int = 18) -> void:
	draw_circle(pos,10,Color("#9a6b39"))
	draw_circle(pos,8,GOLD)
	draw_arc(pos,5,0,TAU,14,Color("#ae743b"),2)
	label_at(str(number),pos+Vector2(16,6),size,GOLD,BOLD)

func backdrop(texture: Texture2D = POND, dim: float = 0.13) -> void:
	draw_texture_rect(texture,Rect2(0,0,W,H),false)
	if dim>0: draw_rect(Rect2(0,0,W,H),Color(0.025,0.035,0.055,dim))

func title_draw() -> void:
	backdrop(POND,0.30)
	draw_rect(Rect2(0,0,510,H),Color(0.035,0.06,0.09,0.82))
	label_at("A  K N I G H T ' S  T A L E",Vector2(57,78),14,GREEN,BOLD)
	label_at("FROG PARRIES",Vector2(53,143),53,GOLD,TITLE)
	label_at("THE UNIVERSE",Vector2(55,203),48,CREAM,TITLE)
	draw_line(Vector2(58,225),Vector2(478,225),Color("#ad8b54"),2)
	label_at("A tiny shield. An impossible journey.",Vector2(58,253),19,CREAM)
	label_at("Act I • The Pond",Vector2(58,287),17,MUTED)
	label_at("VERSION 0.1",Vector2(58,320),14,GOLD,BOLD)
	draw_ellipse_shadow(Vector2(714,402),124,11)
	frog_sprite(Vector2(708,403),265)
	draw_arc(Vector2(735,280),152,-0.8,1.15,42,Color(1.0,0.77,0.35,0.55),4,true)
	label_at("PRESS ENTER TO BEGIN",Vector2(714,469),14,CREAM,BOLD,1)

func draw_ellipse_shadow(pos: Vector2, rx: float, ry: float) -> void:
	var pts := PackedVector2Array()
	for i in range(36):
		var angle: float = float(i)/36*TAU
		pts.append(pos+Vector2(cos(angle)*rx,sin(angle)*ry))
	draw_colored_polygon(pts,Color(0.015,0.025,0.03,0.57))

func map_draw() -> void:
	backdrop(POND,0.36)
	panel(Rect2(18,54,924,416))
	label_at("ACT I",Vector2(32,31),16,GREEN,BOLD)
	label_at("THE POND  /  ROAD TO THE THRONE",Vector2(120,32),23,GOLD,TITLE)
	coin_at(Vector2(708,24),profile.coins)
	var ys: Array[float] = [177,143,184,146,170]
	for i in range(4):
		var a := Vector2(112+184*i,ys[i])
		var b := Vector2(112+184*(i+1),ys[i+1])
		draw_line(a,b,Color("#1a2d33"),11,true)
		draw_line(a,b,GOLD if i<profile.unlocked else Color("#536465"),3,true)
	for i in range(5):
		var x: float = 112+184*i
		var y: float = ys[i]
		var lev: Dictionary = Data.LEVELS[i]
		var unlocked: bool = i<=profile.unlocked
		var c: Color = GOLD if i==selected else (GREEN if profile.cleared[i] else (CREAM if unlocked else MUTED))
		draw_circle(Vector2(x,y),43 if i==4 else 38,Color("#182a30"))
		draw_arc(Vector2(x,y),43 if i==4 else 38,0,TAU,40,c,3,true)
		var h: float = 69 if i==4 else 61
		sprite(int(lev["sprite"]),Vector2(x,y+28),h,i in [1,2],Color.WHITE if unlocked else Color(0.42,0.48,0.49,0.8))
		label_at("BOSS" if i==4 else "1-%d" % (i+1),Vector2(x,y-51),14,c,BOLD,1)
		label_at(str(lev["name"]),Vector2(x,248),14,c,BOLD,1)
		label_at("CLEARED" if profile.cleared[i] else ("READY" if unlocked else "LOCKED"),Vector2(x,271),12,GREEN if profile.cleared[i] else MUTED,FONT,1)
	var lev: Dictionary = Data.LEVELS[selected]
	panel(Rect2(36,350,888,103),Color("#15252f"))
	label_at(str(lev["enemy"]),Vector2(53,378),24,GOLD,TITLE)
	label_at(str(lev["lesson"]),Vector2(53,402),15,GREEN,BOLD)
	label_at(str(lev["hint"]),Vector2(53,431),15,CREAM)
	label_at("BEST COMBO  %dx" % profile.best[selected],Vector2(907,378),14,GOLD,BOLD,2)

func shop_draw() -> void:
	backdrop(POND,0.59)
	label_at("THE BLACKSMITH",Vector2(27,48),33,GOLD,TITLE)
	label_at("Repair your gear. Prepare for the next fight.",Vector2(29,76),17,MUTED)
	coin_at(Vector2(817,39),profile.coins,22)
	panel(Rect2(25,95,355,365))
	frog_sprite(Vector2(202,349),200)
	label_at("FROG KNIGHT",Vector2(202,130),22,GOLD,TITLE,1)
	label_at("%d HEARTS   /   %d REFLECT DAMAGE" % [profile.hearts(),profile.damage()],Vector2(202,391),15,CREAM,BOLD,1)
	label_at("Equipment upgrades persist between fights.",Vector2(202,426),13,MUTED,FONT,1)
	panel(Rect2(398,95,250,365))
	panel(Rect2(657,95,278,365))
	label_at("SHIELD",Vector2(523,132),24,GOLD,TITLE,1)
	label_at("ARMOR",Vector2(796,132),24,GOLD,TITLE,1)
	label_at(Data.SHIELD_NAMES[profile.shield],Vector2(523,166),16,CREAM,BOLD,1)
	label_at(Data.ARMOR_NAMES[profile.armor],Vector2(796,166),16,CREAM,BOLD,1)
	label_at("RANK %d / 3" % profile.shield,Vector2(523,191),13,MUTED,FONT,1)
	label_at("RANK %d / 3" % profile.armor,Vector2(796,191),13,MUTED,FONT,1)
	for i in range(3):
		draw_rect(Rect2(462+i*42,211,36,8),GOLD if i<profile.shield else Color("#34444d"))
		draw_rect(Rect2(735+i*42,211,36,8),GOLD if i<profile.armor else Color("#34444d"))
	label_at("%d → %d DAMAGE" % [profile.damage(),profile.damage()+4] if profile.shield<3 else "%d DAMAGE • MAX" % profile.damage(),Vector2(523,251),17,GREEN,BOLD,1)
	label_at("%d → %d HEARTS" % [profile.hearts(),profile.hearts()+1] if profile.armor<3 else "%d HEARTS • MAX" % profile.hearts(),Vector2(796,251),17,GREEN,BOLD,1)
	label_at("Cost: %d coins" % Data.SHIELD_COSTS[profile.shield] if profile.shield<3 else "Fully upgraded",Vector2(523,302),15,GOLD,FONT,1)
	label_at("Cost: %d coins" % Data.ARMOR_COSTS[profile.armor] if profile.armor<3 else "Fully upgraded",Vector2(796,302),15,GOLD,FONT,1)
	label_at("Perfect parries deal double",Vector2(523,402),13,MUTED,FONT,1)
	label_at("reflected damage.",Vector2(523,421),13,MUTED,FONT,1)
	label_at("Health restores at the",Vector2(796,402),13,MUTED,FONT,1)
	label_at("start of every encounter.",Vector2(796,421),13,MUTED,FONT,1)

func draw_projectile(kind: String, p: Vector2, direction: Vector2, color: Color, reflected_attack: bool = false) -> void:
	var dir: Vector2 = direction.normalized()
	if dir.length()<0.1: dir=Vector2.LEFT
	var normal: Vector2 = dir.orthogonal()
	var c: Color = color
	var len: float = 70.0 if kind=="crown" else 43.0
	# The bright head is the actual contact point.
	draw_colored_polygon(PackedVector2Array([p,p-dir*len+normal*10,p-dir*len*0.75,p-dir*len-normal*10]),Color(c,0.32))
	if kind == "arrow":
		draw_line(p-dir*44,p,c,4,true)
		draw_colored_polygon(PackedVector2Array([p+dir*5,p-dir*9+normal*7,p-dir*9-normal*7]),Color("#fff4d2"))
		draw_line(p-dir*40,p-dir*47+normal*6,c,3)
		draw_line(p-dir*40,p-dir*47-normal*6,c,3)
	elif kind == "slash":
		var midpoint: Vector2 = p-dir*13
		draw_arc(midpoint,31,dir.angle()-0.85,dir.angle()+0.85,16,Color(c,0.35),10,true)
		draw_arc(midpoint,28,dir.angle()-0.85,dir.angle()+0.85,16,c,5,true)
		draw_arc(midpoint,24,dir.angle()-0.75,dir.angle()+0.75,16,Color("#fff2c3"),2,true)
		draw_circle(p,4,Color("#fff6d1"))
	elif kind == "crown":
		draw_circle(p-dir*18,31,Color(c,0.22))
		draw_rect(Rect2(p-dir*19-Vector2(18,18),Vector2(36,36)),Color("#ad6940"))
		draw_rect(Rect2(p-dir*19-Vector2(15,15),Vector2(30,30)),c,false,4)
		draw_circle(p,6,Color("#fff4c0"))
	elif kind == "stone":
		draw_circle(p-dir*8,13,Color("#3b3031"))
		draw_circle(p-dir*8,10,c)
		draw_rect(Rect2(p-dir*8+Vector2(-6,-6),Vector2(7,6)),Color("#fff0bd"))
		draw_circle(p,4,Color("#fff2bd"))
	else:
		draw_circle(p-dir*8,23,Color(c,0.21))
		draw_circle(p-dir*8,14,c)
		draw_circle(p-dir*8,8,Color("#fff5d0"))
		draw_arc(p-dir*8,22,real_clock*5,real_clock*5+PI*1.5,18,Color(c,0.8),3,true)
		draw_circle(p,4,Color.WHITE)
	if reflected_attack:
		draw_circle(p,19,Color(c,0.13))

func combat_draw() -> void:
	var shift := Vector2(sin(real_clock*110)*shake,cos(real_clock*117)*shake*0.35)
	draw_set_transform(shift)
	backdrop(ARENA_TEXTURES[current_level],0.10)
	if current_level==4 and phase==2: draw_rect(Rect2(0,90,W,310),Color(0.65,0.12,0.07,0.12))
	var ground: float = ground_y()
	var frog_pos := Vector2(frog_x,ground-frog_y)
	var en_pos := Vector2(enemy_visual_x,ground)
	draw_ellipse_shadow(Vector2(frog_x,ground+2),51,8)
	draw_ellipse_shadow(Vector2(enemy_visual_x,ground+2),80 if current_level==4 else 52,8)
	var windup: bool = not attack_queue.is_empty() and clock < float(attack_queue[0]["launch"])
	var enemy_size: float = 220 if current_level==4 else float(125+current_level*7)
	var en_offset := Vector2(sin(clock*4)*2,0)
	if windup: en_offset.x += 6 + sin(clock*15)*4
	if enemy_flash>0: en_offset.x += enemy_flash*45
	if enemy_hp<=0: en_offset.x += (0.85-result_timer)*80
	var tint := Color(1.3,0.72,0.64) if enemy_flash>0 else Color.WHITE
	if enemy_hp<=0: tint.a = clampf(result_timer,0.12,0.85)
	sprite(int(Data.LEVELS[current_level]["sprite"]),en_pos+en_offset,enemy_size,current_level in [1,2],tint)
	if windup:
		label_at("!",en_pos-Vector2(0,enemy_size+11),30,GOLD,BOLD,1)
		draw_arc(en_pos-Vector2(0,enemy_size*0.63),enemy_size*0.57,0,TAU,36,Color(1,0.55,0.25,0.28),2,true)
	var frog_tint := Color(1.35,0.48,0.48) if hurt_flash>0 else Color.WHITE
	if hp<=0: frog_tint.a = 0.48
	var h: float = 112.0 + sin(clock*5)*2.5
	if active_parry: h -= 4
	frog_sprite(frog_pos,h,frog_tint,1.05 if active_parry else 1.0)
	# Timing cue pulses exactly around the shield, with no hidden timing target.
	if not attack_queue.is_empty():
		var next: Dictionary = attack_queue[0]
		var remain: float = float(next["hit"])-clock
		if remain<0.36 and remain>0:
			var cue: Color = GOLD if remain<=PERFECT_WINDOW else Color("#f4b56a")
			draw_arc(frog_target(),15+remain*78,0,TAU,32,Color(cue,0.88),2,true)
			if remain<=PARRY_WINDOW: draw_circle(frog_target(),12,Color(cue,0.15))
	if active_parry:
		var p: Vector2 = frog_target()
		draw_arc(p-Vector2(22,0),43,-1.17,1.17,24,Color(1.0,0.85,0.5,0.9),5,true)
		draw_arc(p-Vector2(22,0),50,-1.10,1.10,24,Color(1.0,0.85,0.5,0.35),2,true)
	for a in attack_queue:
		if clock < float(a["launch"]): continue
		var kind: String = str(a["kind"])
		var p: Vector2 = projectile_pos(a)
		var c: Color = Color("#dca5ff") if kind=="orb" else Color("#ffb25f")
		if kind=="arrow": c=Color("#f2e0a3")
		draw_projectile(kind,p,frog_target()-p,c)
	for r in reflected:
		var t: float = clampf(float(r["age"])/0.24,0,1)
		var origin: Vector2 = r["from"]
		var dest: Vector2 = r["to"]
		var p: Vector2 = origin.lerp(dest,t)
		draw_projectile(str(r["kind"]),p,dest-origin,Color(r["color"]),true)
		label_at("-%d" % int(r["damage"]),dest+Vector2(0,-50*t),20,GOLD,BOLD,1)
	for p in particles:
		var a: float = clampf(float(p["t"])*4,0,1)
		draw_rect(Rect2(Vector2(p["p"]),Vector2.ONE*float(p["s"])),Color(Color(p["c"]),a))
	if impact_fx>0:
		draw_arc(frog_target(),18+(0.36-impact_fx)*180,0,TAU,36,Color(1,0.80,0.43,impact_fx*1.9),3,true)
	if finale and result_timer<=0:
		label_at("FINAL STRIKE",Vector2(480,120),20,GOLD,BOLD,1)
	if feedback_time>0:
		var opacity: float = minf(1.0,feedback_time*3)
		label_at(feedback,Vector2(frog_x,ground-frog_y-132-(0.85-feedback_time)*20),20,Color(feedback_color,opacity),BOLD,1)
	draw_set_transform(Vector2.ZERO)
	if flash>0: draw_rect(Rect2(0,0,W,H),Color(1,0.83,0.45,flash*0.75))
	if hurt_flash>0: draw_rect(Rect2(0,0,W,H),Color(0.9,0.13,0.1,hurt_flash*0.34))
	draw_combat_hud()

func draw_combat_hud() -> void:
	draw_rect(Rect2(0,0,W,91),Color(0.025,0.04,0.075,0.85))
	label_at("FROG KNIGHT",Vector2(23,27),16,GOLD,BOLD)
	for i in range(profile.hearts()):
		heart(Vector2(23+i*29,40),i<hp)
	label_at(str(Data.LEVELS[current_level]["enemy"]).to_upper(),Vector2(480,28),20,GOLD,TITLE,1)
	bar(Rect2(299,39,362,17),float(enemy_hp)/enemy_max,Color("#c75164") if phase==2 else Color("#c18456"))
	label_at("%d / %d" % [enemy_hp,enemy_max],Vector2(480,74),12,CREAM,FONT,1)
	label_at("%dx" % combo,Vector2(805,49),31,GOLD,BOLD,2)
	label_at("PERFECT COMBO",Vector2(810,70),12,MUTED,BOLD,2)
	draw_rect(Rect2(0,423,W,117),Color(0.025,0.04,0.07,0.89))
	label_at("1-%d  •  %s" % [current_level+1,Data.LEVELS[current_level]["name"]],Vector2(24,446),16,GOLD,BOLD)
	label_at("BEST  %dx    +%d BONUS COINS" % [best_combo,best_combo*3],Vector2(936,446),16,GOLD,BOLD,2)
	label_at(pattern_name,Vector2(480,446),17,RED if phase==2 else CREAM,BOLD,1)
	if clock < 1.9:
		panel(Rect2(182,104,596,57),Color(0.04,0.075,0.12,0.86))
		label_at(str(Data.LEVELS[current_level]["lesson"]).to_upper(),Vector2(480,126),15,GOLD,BOLD,1)
		var tips: Array[String] = ["Tap parry just before the stone reaches your shield.","Wait through the wind-up. React to the actual strike.","One parry for each arrow in the volley.","Watch the orb; it speeds up near impact.","The King knows every trick. Stay sharp!"]
		label_at(tips[current_level],Vector2(480,148),14,CREAM,FONT,1)
	var ready: bool = clock>=ready_at
	var ready_ratio: float = 1.0 if ready else 1.0-clampf((ready_at-clock)/WHIFF_RECOVERY,0,1)
	bar(Rect2(379,458,202,10),ready_ratio,GREEN if ready else GOLD)
	label_at("PARRY READY" if ready else ("SHIELD UP" if active_parry else "RECOVERING"),Vector2(480,485),14,GREEN if ready else MUTED,BOLD,1)
	label_at("A / D  Move    W  Jump    SPACE / CLICK  Parry",Vector2(24,515),15,CREAM,FONT)
	label_at("ESC  Pause",Vector2(935,515),15,MUTED,FONT,2)

func result_draw() -> void:
	backdrop(ARENA_TEXTURES[current_level],0.65)
	var won: bool = screen!="fail"
	panel(Rect2(56,57,848,357 if won else 421))
	if won:
		label_at("ACT I COMPLETE" if screen=="victory" else "ENCOUNTER CLEARED",Vector2(480,105),34,GOLD,TITLE,1)
		label_at("The Goblin King has fallen!" if screen=="victory" else str(Data.LEVELS[current_level]["enemy"])+" defeated!",Vector2(480,140),20,CREAM,BOLD,1)
		frog_sprite(Vector2(183,338),157)
		label_at("REWARD",Vector2(328,183),22,GOLD,TITLE)
		label_at("Base reward",Vector2(328,217),17,MUTED)
		label_at("+%d" % base_gain,Vector2(826,217),19,CREAM,BOLD,2)
		label_at("Best perfect combo  •  %dx" % best_combo,Vector2(328,250),17,MUTED)
		label_at("+%d" % bonus,Vector2(826,250),19,GOLD,BOLD,2)
		draw_line(Vector2(328,265),Vector2(826,265),Color("#607e7c"),1)
		label_at("TOTAL EARNED",Vector2(328,294),19,GREEN,BOLD)
		coin_at(Vector2(757,288),gain,24)
		label_at("Perfect: %d   Parried: %d   Hits taken: %d" % [perfect_count,normal_count,miss_count],Vector2(328,333),15,CREAM)
		label_at("Next act is coming in a future version." if screen=="victory" else "New level unlocked. Visit the blacksmith to upgrade.",Vector2(480,384),16,MUTED,FONT,1)
	else:
		label_at("THE KNIGHT HAS FALLEN",Vector2(480,123),35,RED,TITLE,1)
		frog_sprite(Vector2(480,261),116)
		label_at("Best combo %dx • %d damage reflected" % [best_combo,damage_done],Vector2(480,292),17,CREAM,FONT,1)

func help_draw() -> void:
	backdrop(POND,0.62)
	panel(Rect2(28,24,904,426))
	label_at("HOW TO PLAY",Vector2(52,72),35,GOLD,TITLE)
	label_at("Every enemy is defeated using its own attacks.",Vector2(54,102),19,CREAM)
	var items := [
		["1. WATCH THE ATTACK","Read the wind-up and the glowing projectile. The ring shrinks as impact nears."],
		["2. PARRY AT IMPACT","Tap SPACE or left click just before the bright tip reaches your shield."],
		["3. PERFECT TIMING","The last 75 ms grants double damage and a perfect streak. A normal parry still blocks."],
		["4. KEEP THE RHYTHM","A successful parry lets you counter the next attack. Random taps cause recovery."],
		["5. UPGRADE BETWEEN FIGHTS","Earn coins from clears and your highest consecutive perfect combo. Buy hearts or damage."]
	]
	for i in range(items.size()):
		var y: float = 139+i*61
		label_at(items[i][0],Vector2(54,y),16,GOLD,BOLD)
		label_at(items[i][1],Vector2(54,y+24),15,CREAM)
	label_at("A / D or arrows: move    W / Up: jump    SPACE / J / K / Click: parry    ESC: pause",Vector2(54,431),13,MUTED)

func _draw() -> void:
	if not is_node_ready(): return
	match screen:
		"title": title_draw()
		"map": map_draw()
		"shop": shop_draw()
		"combat": combat_draw()
		"reward","victory","fail": result_draw()
		"pause":
			combat_draw()
			draw_rect(Rect2(0,0,W,H),Color(0.015,0.025,0.04,0.72))
			panel(Rect2(320,143,320,313))
			label_at("PAUSED",Vector2(480,199),34,GOLD,TITLE,1)
		"help": help_draw()
		"world","concept":
			draw_texture_rect(WORLD if screen=="world" else GEAR,Rect2(0,0,W,H),false)
			panel(Rect2(140,485,800,38),Color(0.02,0.035,0.06,0.96))
			label_at("Concept preview • Only Act I is playable in v0.1" if screen=="world" else "Concept art • Only the first three armor silhouettes are implemented",Vector2(540,509),15,CREAM,FONT,1)
		"reset":
			map_draw()
			draw_rect(Rect2(0,0,W,H),Color(0,0,0,0.70))
			panel(Rect2(231,192,498,194))
			label_at("RESET JOURNEY?",Vector2(480,239),28,GOLD,TITLE,1)
			label_at("This removes coins, gear and level records.",Vector2(480,281),17,CREAM,FONT,1)
