extends RefCounted

# Each pattern has an array of impact offsets and corresponding attack types.
# Offsets are relative to the first impact. Lead is the readable flight time.
const LEVELS = [
	{
		"name": "Reed Crossing", "enemy": "Goblin Scout", "hp": 100, "reward": 30, "sprite": 4, "lead": 0.92,
		"lesson": "Single strikes", "hint": "Watch the stone approach. Press parry just before it touches your shield.",
		"patterns": [
			{"name":"Sling stone", "offsets":[0.0], "kinds":["stone"]},
			{"name":"Quick toss", "offsets":[0.0], "kinds":["stone"], "lead":0.72}
		]
	},
	{
		"name": "Mosswood Bridge", "enemy": "Club Goblin", "hp": 180, "reward": 35, "sprite": 5, "lead": 0.84,
		"lesson": "Delayed strikes", "hint": "Ignore the wind-up. Wait for the club's actual impact. Some swings arrive late.",
		"patterns": [
			{"name":"Heavy swing", "offsets":[0.0], "kinds":["slash"], "windup":0.9},
			{"name":"False wind-up", "offsets":[0.0], "kinds":["slash"], "windup":1.75, "lead":0.54},
			{"name":"Double swing", "offsets":[0.0,0.77], "kinds":["slash","slash"], "windup":0.62}
		]
	},
	{
		"name": "Thornwood Watch", "enemy": "Goblin Archer", "hp": 270, "reward": 46, "sprite": 6, "lead": 0.77,
		"lesson": "Rapid volleys", "hint": "Tap once for every arrow. A successful parry lets you react to the next attack.",
		"patterns": [
			{"name":"Triple volley", "offsets":[0.0,0.46,0.92], "kinds":["arrow","arrow","arrow"]},
			{"name":"Broken volley", "offsets":[0.0,0.38,1.22], "kinds":["arrow","arrow","arrow"]},
			{"name":"Charged shot", "offsets":[0.0], "kinds":["arrow"], "windup":1.1,"lead":0.5}
		]
	},
	{
		"name": "Witchlight Ruins", "enemy": "Goblin Hexer", "hp": 365, "reward": 58, "sprite": 7, "lead": 0.98,
		"lesson": "Variable rhythm", "hint": "Orbs curve and accelerate. Read their approach, not the time since launch.",
		"patterns": [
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
