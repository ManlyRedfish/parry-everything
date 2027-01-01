extends SceneTree

const Profile = preload("res://scripts/profile.gd")
func _initialize() -> void:
	# Run with a temporary XDG_DATA_HOME (or another isolated user directory).
	var profile = Profile.new()
	profile.reset()
	profile.cleared[0] = true
	profile.unlocked = 1
	profile.coins = 52
	profile.shield = 1
	profile.armor = 2
	profile.best[0] = 6
	profile.mute = true
	profile.save_profile()
	var reloaded = Profile.new()
	reloaded.load_profile()
	var good: bool = reloaded.cleared[0] and reloaded.unlocked==1 and reloaded.coins==52 and reloaded.shield==1 and reloaded.armor==2 and reloaded.best[0]==6 and reloaded.mute
	print("SAVE ROUNDTRIP: ", "PASS" if good else "FAIL")
	profile.reset()
	quit(0 if good else 1)
