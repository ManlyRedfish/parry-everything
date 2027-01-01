extends RefCounted

# GOBLIN TRAINING TEST (throwaway prototype, not the main game)
# The idea: the goblins are Frog's teachers first and enemies later,
# so the player learns to parry by living through Frog learning to parry.
#
# Each pattern has an array of impact offsets (seconds) and matching attack types.
# Offsets are relative to the first impact. Lead is the readable flight time.
#
# Extra keys this test adds. A level without them behaves exactly like 0.1, which
# is how the Goblin King stays untouched:
#   blocks : training level. Number of blocks that finishes the lesson. Nobody can
#            be hurt and nobody can fail; "hp" is ignored.
#   early  : seconds before impact in which a press counts (0.1 uses 0.185).
#   late   : seconds AFTER impact in which a press still counts as a normal parry
#            (0.1 has none, so pressing exactly on the hit often failed). It shrinks
#            level by level, 0.12 to 0, so the game gets stricter as you improve.
#   awaken : after the blocks are done, run the slow-motion first parry.
#   lines  : goblin speech, keyed by how many blocks the player has landed.
const LEVELS = [
	{
		"name": "Reed Crossing", "enemy": "Goblin Scout", "hp": 100, "reward": 30, "sprite": 4, "lead": 1.25,
		"blocks": 6, "early": 0.28, "late": 0.12,
		"lesson": "Lesson 1: block one stone", "hint": "The goblins take Frog in. They only know how to attack, so that is the lesson.",
		"tip": "Just block. Press when the ring around your shield turns green.",
		"lines": {0:"Goblin school! Lesson one: HIT.", 2:"Ha! Again!", 4:"Not bad, for a frog.", 5:"Last one!"},
		"patterns": [
			{"name":"Slow toss", "offsets":[0.0], "kinds":["stone"]},
			{"name":"Slow toss", "offsets":[0.0], "kinds":["stone"]},
			{"name":"Quicker toss", "offsets":[0.0], "kinds":["stone"], "lead":1.0}
		]
	},
	{
		# The club used to be drawn as a crescent flying across the gap, which read as
		# an arrow. "club" makes the goblin walk up and really swing. The swing itself
		# always takes the same time (CLUB_SWING in game.gd); only the wait before it
		# changes. So the delayed attack Jimmy wanted is still here, but it is fair:
		# ignore the wind-up, react to the drop.
		"name": "Mosswood Bridge", "enemy": "Club Goblin", "hp": 180, "reward": 35, "sprite": 5, "lead": 0.42,
		"blocks": 7, "early": 0.26, "late": 0.12,
		"lesson": "Lesson 2: wait for the club", "hint": "He holds the club up as long as he likes. Ignore that. Block when it drops.",
		"tip": "Wait while the club is up. Block when it comes down.",
		"lines": {0:"Big club. Watch it DROP.", 2:"Sometimes I wait...", 4:"Now two in a row!", 6:"You block good."},
		"patterns": [
			{"name":"Club swing", "offsets":[0.0], "kinds":["club"], "windup":1.2},
			{"name":"Club swing", "offsets":[0.0], "kinds":["club"], "windup":1.2},
			{"name":"Wait for it...", "offsets":[0.0], "kinds":["club"], "windup":2.1},
			{"name":"Club swing", "offsets":[0.0], "kinds":["club"], "windup":1.2},
			{"name":"Double swing", "offsets":[0.0,1.05], "kinds":["club","club"], "windup":1.1}
		]
	},
	{
		"name": "Thornwood Watch", "enemy": "Goblin Archer", "hp": 270, "reward": 46, "sprite": 6, "lead": 1.0,
		"blocks": 6, "early": 0.24, "late": 0.10, "awaken": true,
		"lesson": "Lesson 3: one block per arrow", "hint": "Block the arrows. Then the goblins have one more lesson for Frog.",
		"tip": "One press for each arrow.",
		"lines": {0:"Now arrows! Small ones.", 3:"You are learning, frog.", 5:"He is almost ready..."},
		"patterns": [
			{"name":"One arrow", "offsets":[0.0], "kinds":["arrow"]},
			{"name":"Two arrows", "offsets":[0.0,0.8], "kinds":["arrow","arrow"]},
			{"name":"Three arrows", "offsets":[0.0,0.75,1.5], "kinds":["arrow","arrow","arrow"]}
		]
	},
	{
		"name": "Witchlight Ruins", "enemy": "Goblin Hexer", "hp": 260, "reward": 58, "sprite": 7, "lead": 1.05,
		# First real fight, so it is softer than 0.1 (365 health, 0.98 s lead, no late presses).
		"late": 0.05,
		"lesson": "First real fight", "hint": "Your parries hurt now, and so do theirs. Orbs curve and accelerate. Read their approach, not the time since launch.",
		"patterns": [
			# Single orb first. 0.1 opened with three, which can take all three hearts
			# in about four seconds, too harsh right after lessons that cannot be failed.
			{"name":"One orb", "offsets":[0.0], "kinds":["orb"]},
			{"name":"Two orbs", "offsets":[0.0,0.9], "kinds":["orb","orb"]},
			{"name":"Hex spiral", "offsets":[0.0,0.68,1.07], "kinds":["orb","orb","orb"]},
			{"name":"Staggered curse", "offsets":[0.0,1.2,1.56], "kinds":["orb","stone","orb"],"lead":0.83},
			{"name":"Arcane feint", "offsets":[0.0,0.44], "kinds":["orb","orb"],"windup":1.35}
		]
	},
	{
		"name": "The Goblin Throne", "enemy": "Goblin King", "hp": 740, "reward": 85, "sprite": 3, "lead": 0.82,
		"lesson": "Boss • Two phases", "hint": "The King combines every lesson. Break his guard and parry his final crown smash.",
		"patterns": [
			{"name":"Royal hammer", "offsets":[0.0,0.84], "kinds":["slash","slash"],"windup":1.1},
			{"name":"Royal volley", "offsets":[0.0,0.43,0.86], "kinds":["arrow","arrow","arrow"]},
			{"name":"Greedy hex", "offsets":[0.0,0.57,1.36], "kinds":["orb","stone","orb"]}
		],
		"phase2": [
			{"name":"KING'S FURY", "offsets":[0.0,0.34,0.68,1.53], "kinds":["slash","slash","slash","crown"],"windup":0.9},
			{"name":"Crown barrage", "offsets":[0.0,0.36,1.07,1.39], "kinds":["arrow","orb","arrow","orb"],"lead":0.69},
			{"name":"Royal deception", "offsets":[0.0,0.95,1.27], "kinds":["crown","slash","slash"],"windup":1.45}
		]
	}
]

const SHIELD_NAMES = ["Battered shield", "Iron-rimmed shield", "Knight's shield", "Royal shield"]
const ARMOR_NAMES = ["Tattered tunic", "Iron helm", "Steel armor", "Royal armor"]
const SHIELD_COSTS = [28, 52, 88]
const ARMOR_COSTS = [30, 55, 90]
