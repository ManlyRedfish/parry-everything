extends RefCounted

# Anonymous gameplay stats, used to tune the difficulty (for example, which level
# people die on, and whether their presses are early or late).
#
# This file only announces what happened to the web page around the game. It never
# contacts a server. The page at parry.manlyredfish.com decides what to record, and
# any other page ignores it. It uses the same two hooks as the team's earlier browser
# prototypes, so one recorder on the site can handle all of them:
#   window "parry-prototype-event"      (a CustomEvent, with the event in .detail)
#   window.parryPrototypeTrack(detail)  (called only if the page defines it)
#
# Send gameplay facts only: no names, no device details, nothing a player typed.

# Lets the recorder tell this game apart from the throwaway prototypes.
const GAME_ID = "frog-parries-the-universe"

# event:    what happened ("start", "parry", "hit", ...; README.md lists them all).
# level:    0 to 3 for the goblins, 4 for the Goblin King.
# time_sec: seconds into the fight on the combat clock, which stops during hit-stop
#           and pause. Sent as milliseconds because the prototypes use milliseconds.
# data:     extra facts for this event. Numbers, text, true/false and null only.
static func report(event: String, level: int, time_sec: float, data: Dictionary = {}) -> void:
	# JavaScriptBridge only works in a browser export. Stopping here keeps the editor,
	# the Windows build and the automated tests exactly as they were.
	if not OS.has_feature("web"): return
	var window = JavaScriptBridge.get_interface("window")
	var js_json = JavaScriptBridge.get_interface("JSON")
	if window == null or js_json == null: return
	# Going through JSON turns a Godot dictionary into a plain JavaScript object.
	# This avoids JavaScriptBridge.eval(), which strict website settings can block.
	var detail = js_json.parse(JSON.stringify({
		"prototype": GAME_ID,
		# Read from the project settings, so stats from 0.1 and 0.2 stay separate
		# as long as the version there is raised for each release.
		"version": str(ProjectSettings.get_setting("application/config/version", "")),
		"name": event,
		"level": level + 1,
		"t": roundi(time_sec * 1000.0),
		"data": data
	}))
	var options = JavaScriptBridge.create_object("Object")
	options.detail = detail
	window.dispatchEvent(JavaScriptBridge.create_object("CustomEvent", "parry-prototype-event", options))
	if window.parryPrototypeTrack != null: window.parryPrototypeTrack(detail)
