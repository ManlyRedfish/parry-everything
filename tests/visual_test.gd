extends SceneTree

var game
var out_dir: String = "user://visual_tests"

func _initialize() -> void:
	call_deferred("run")

func capture(name: String) -> void:
	await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(out_dir + "/" + name + ".png")

func click_at(p: Vector2) -> void:
	# Feed mouse events in window coordinates through the engine's GUI pipeline.
	var point: Vector2 = root.get_stretch_transform() * p
	var down := InputEventMouseButton.new()
	down.button_index= MOUSE_BUTTON_LEFT
	down.position = point
	down.global_position = point
	down.pressed = true
	Input.parse_input_event(down)
	await process_frame
	var up := InputEventMouseButton.new()
	up.button_index = MOUSE_BUTTON_LEFT
	up.position = point
	up.global_position = point
	up.pressed = false
	Input.parse_input_event(up)
	await process_frame

func run() -> void:
	DirAccess.make_dir_recursive_absolute(out_dir)
	game = load("res://main.tscn").instantiate()
	root.add_child(game)
	game.set_process(false)
	await capture("01_title")
	await click_at(Vector2(193,368))
	if game.screen!="map":
		push_error("Title mouse input failed: "+game.screen)
		quit(1)
		return
	await capture("02_map")
	game.profile.coins=84
	await click_at(Vector2(670,505))
	if game.screen!="shop":
		push_error("Map shop mouse input failed: "+game.screen)
		quit(1)
		return
	await capture("03_shop")
	await click_at(Vector2(845,505))
	if game.screen!="combat":
		push_error("Shop enter level mouse input failed: "+game.screen)
		quit(1)
		return
	while game.attack_queue.is_empty(): game.step_combat(0.01)
	while float(game.attack_queue[0]["hit"])-game.clock>0.19: game.step_combat(0.01)
	await capture("04_combat")
	game.profile.unlocked=4
	for stage in [1,2,3]:
		game.start_level(stage)
		while game.attack_queue.is_empty(): game.step_combat(0.01)
		while float(game.attack_queue[0]["hit"])-game.clock>0.19: game.step_combat(0.01)
		await capture("04_stage_%d" % (stage+1))
	game.profile.shield=2
	game.profile.armor=2
	game.start_level(4)
	while game.attack_queue.is_empty(): game.step_combat(0.01)
	while float(game.attack_queue[0]["hit"])-game.clock>0.05: game.step_combat(0.005)
	game.attempt_parry()
	while game.enemy_hp==game.enemy_max: game.step_combat(0.005)
	await capture("05_king_parry")
	var last_time: float = -1
	while game.screen=="combat":
		if not game.attack_queue.is_empty() and game.freeze<=0:
			var hit: float = float(game.attack_queue[0]["hit"])
			if hit-game.clock<=0.05 and hit-game.clock>=0 and hit!=last_time:
				game.attempt_parry()
				last_time=hit
		game.step_combat(0.005)
	await capture("06_victory")
	print("Captures saved to ",ProjectSettings.globalize_path(out_dir))
	quit()
