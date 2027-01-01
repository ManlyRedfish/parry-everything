extends SceneTree

var game
var failures: int = 0

func check(condition: bool, message: String) -> void:
	if not condition:
		failures += 1
		push_error("FAIL: "+message)
	else:
		print("PASS: "+message)

func _initialize() -> void:
	call_deferred("run")

func step(dt: float = 0.005) -> void:
	game.step_combat(dt)

func wait_for_attack() -> void:
	var count: int = 0
	while game.attack_queue.is_empty() and game.screen=="combat" and count<1500:
		step()
		count += 1

# Presses `offset` seconds from the next impact (negative is early), then lets the
# attack settle, including the longest late allowance.
func press_at(offset: float) -> void:
	wait_for_attack()
	var hit: float = float(game.attack_queue[0]["hit"])
	while game.clock<hit+offset: step()
	game.attempt_parry()
	while game.clock<hit+0.13: step()

func clear_fight(idx: int, perfect: bool = true) -> void:
	game.start_level(idx)
	var count: int = 0
	var last_time: float = -1
	while game.screen=="combat" and count<50000:
		# Level 3 ends in slow motion, which ignores presses until the words have appeared.
		if game.awaken==game.AWAKEN_SLOW: game.attempt_parry()
		if not game.attack_queue.is_empty() and game.freeze<=0:
			var attack: Dictionary = game.attack_queue[0]
			var target: float = float(attack["hit"])
			var remaining: float = target-game.clock
			var window: float = 0.045 if perfect else 0.15
			if remaining<=window and remaining>=0 and target!=last_time:
				game.attempt_parry()
				last_time = target
		step()
		count += 1
	check(game.screen==("victory" if idx==4 else "reward"),"level %d completed (%s)" % [idx+1,game.screen])
	check(game.hp == game.profile.hearts(),"level %d no damage taken" % [idx+1])
	check(game.best_combo>0 if perfect else (game.best_combo==0 or game.training()),"combo tracks perfect parries")
	print("  fight duration ",game.clock," sec; perfect ",game.perfect_count," normal ",game.normal_count," reward ",game.gain)

func run() -> void:
	game = load("res://main.tscn").instantiate()
	root.add_child(game)
	game.set_process(false)
	check(game.test_mode,"test mode enabled")
	check(game.regions.size()==8,"all eight character atlas regions loaded")
	check(game.profile.unlocked == 0 and game.profile.coins==0,"new campaign starts with first stage")
	game.set_screen("map")
	check(game.ui.get_child_count()==10,"map draws all navigation buttons")
	game.profile.unlocked=4
	game.set_screen("map")
	game.ui.get_child(6).pressed.emit()
	check(game.selected==2,"map buttons select the intended level")
	game.profile.unlocked=0
	game.selected=0
	game.set_screen("map")
	game.start_level(4)
	check(game.screen=="map","locked boss cannot start")
	# --- Training: blocks count, nothing hurts, late presses are allowed. ---
	game.start_level(0)
	check(game.intro,"level 1 opens with the story card")
	game.attempt_parry()
	check(not game.intro,"a press closes the story card")
	press_at(-0.15)
	check(game.normal_count==1 and game.enemy_hp==5 and game.hp==3,"early-side press blocks in training")
	press_at(0.08)
	check(game.normal_count==2 and game.combo==2,"late press (80 ms) still blocks and keeps the streak")
	press_at(-0.40)
	check(game.miss_count==1 and game.hp==3 and game.combo==0,"too early is a miss but costs no heart")
	press_at(0.20)
	check(game.miss_count==2 and game.hp==3,"200 ms late is a miss")
	for i in range(8000): step()
	check(game.screen=="combat" and game.hp==3,"training can never be failed")
	# --- First parry: presses are ignored while the words appear, a miss gives a retry. ---
	game.profile.unlocked=4
	game.start_level(2)
	game.enemy_hp=0
	var guard: int = 0
	while game.awaken!=game.AWAKEN_SLOW and guard<5000:
		game.attempt_parry() # mash, to prove that it cannot spoil the scene
		step()
		guard+=1
	check(game.awaken==game.AWAKEN_SLOW,"time slows before the big swing")
	game.attempt_parry()
	check(game.awaken==game.AWAKEN_SLOW,"press while the words appear is ignored")
	guard=0
	while game.awaken==game.AWAKEN_SLOW and guard<5000:
		step()
		guard+=1
	print("  real seconds from slow-down to miss ",guard*0.005)
	check(game.awaken==game.AWAKEN_TEACHER and game.hp==3,"missing the big swing gives another try")
	while game.awaken!=game.AWAKEN_SLOW: step()
	while game.slow_real<game.SLOW_HOLD+0.1: step()
	game.attempt_parry()
	for i in range(30): step()
	check(game.perfect_count==1 and game.result_timer>0,"first parry always lands perfect")
	while game.screen=="combat": step()
	check(game.screen=="reward","first parry completes level 3")
	# --- Real fights. The Hexer allows 50 ms late; the King is exactly 0.1. ---
	game.start_level(3)
	press_at(-0.15)
	check(game.normal_count==1 and game.enemy_hp==250 and game.hp==3,"parries hurt from level 4")
	press_at(-0.05)
	check(game.perfect_count==1 and game.enemy_hp==230 and game.combo==1,"perfect parry doubles damage")
	press_at(0.03)
	check(game.normal_count==2 and game.combo==0 and game.hp==3,"30 ms late is a normal parry, not perfect")
	while game.screen=="combat": step()
	check(game.screen=="fail","misses eventually defeat the player")
	game.start_level(4)
	press_at(0.03)
	check(game.miss_count==1 and game.hp==2,"King still has no late allowance")
	game.start_level(4)
	press_at(-0.20)
	check(game.miss_count==1,"King keeps the 185 ms window")
	game.profile.reset()
	game.start_level(0)
	game.attempt_parry()
	game.set_screen("pause")
	var before: float = game.clock
	await process_frame
	check(game.clock==before,"paused fight does not advance")

	for idx in range(5):
		clear_fight(idx,true)
		check(game.profile.cleared[idx],"clear recorded")
		check(game.profile.unlocked == mini(idx+1,4),"next level unlocks")
		if idx==0:
			check(game.gain==30+3*game.best_combo,"reward includes highest combo bonus")
			check(game.can_buy("shield"),"first clear funds first shield upgrade")
			var coins_before: int = game.profile.coins
			game.buy("shield")
			check(game.profile.shield==1 and game.profile.damage()==14 and game.profile.coins==coins_before-28,"shield upgrades damage and deducts correct price")
		if idx==1:
			game.buy("armor")
			check(game.profile.armor==1 and game.profile.hearts()==4,"armor upgrade adds heart")
	check(game.finale and game.phase==2,"boss reached both phases and final crown counter")
	check(game.profile.cleared.all(func(x): return x),"all five levels cleared")
	var money: int = game.profile.coins
	clear_fight(0,false)
	check(game.was_replay and game.base_gain==12 and game.profile.coins==money+game.gain,"replays give reduced clear reward")
	game.set_screen("shop")
	check(game.ui.get_child_count()==5,"shop navigable")
	game.profile.reset()
	check(game.profile.coins==0 and game.profile.shield==0 and game.profile.unlocked==0 and not game.profile.cleared[0],"reset clears progress")
	# Clear the whole act without equipment to verify gear remains a soft check.
	for idx in range(5):
		clear_fight(idx,true)
	check(game.profile.shield==0 and game.profile.armor==0 and game.screen=="victory","entire act beatable without equipment")
	print("TEST FAILURES: ",failures)
	quit(0 if failures==0 else 1)
