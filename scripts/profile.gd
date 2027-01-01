extends RefCounted

# Own save file, so trying this test never changes progress in the real 0.1 build.
const PATH = "user://frog_goblin_training_save.json"
var coins: int = 0
var unlocked: int = 0
var shield: int = 0
var armor: int = 0
var cleared: Array = [false,false,false,false,false]
var best: Array = [0,0,0,0,0]
var mute: bool = false
var test_mode: bool = false

func load_profile() -> void:
	if test_mode or not FileAccess.file_exists(PATH):
		return
	var file = FileAccess.open(PATH, FileAccess.READ)
	if file == null:
		return
	var data = JSON.parse_string(file.get_as_text())
	if not data is Dictionary:
		return
	coins = clampi(int(data.get("coins",0)),0,999999)
	unlocked = clampi(int(data.get("unlocked",0)),0,4)
	shield = clampi(int(data.get("shield",0)),0,3)
	armor = clampi(int(data.get("armor",0)),0,3)
	mute = bool(data.get("mute",false))
	var wins = data.get("cleared",[])
	var records = data.get("best",[])
	for i in range(5):
		if wins is Array and i < wins.size(): cleared[i] = bool(wins[i])
		if records is Array and i < records.size(): best[i] = maxi(0,int(records[i]))
	# Unlocks are monotonic and derived from cleared levels.
	unlocked = 0
	for i in range(4):
		if cleared[i]: unlocked = maxi(unlocked, i + 1)

func save_profile() -> void:
	if test_mode: return
	var file = FileAccess.open(PATH, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify({"coins":coins,"unlocked":unlocked,"shield":shield,"armor":armor,"cleared":cleared,"best":best,"mute":mute}))

func reset() -> void:
	coins = 0
	unlocked = 0
	shield = 0
	armor = 0
	cleared = [false,false,false,false,false]
	best = [0,0,0,0,0]
	save_profile()

func damage() -> int:
	return 10 + shield * 4

func hearts() -> int:
	return 3 + armor
