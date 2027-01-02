import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const source = new URL('../', import.meta.url);
const assets = new URL('../../.cloudflare/parry-assets/', import.meta.url);
const games = ['sword-parry', 'frog-fireball', 'rhythm-parry', 'moon-parry', 'swarm-parry', 'boss-parry', 'pond-act', 'surrounded-parry', 'roguelike-parry'];

// Only the games, their shared scripts and the landing page are public.
for (const path of ['index.html', 'telemetry/session.js', 'telemetry/feedback.js', 'telemetry/rank.js', ...games.map(game => game + '/index.html')]) {
  const output = new URL('prototype/' + path, assets);
  await mkdir(new URL('.', output), { recursive: true });
  await copyFile(new URL(path, source), output);
}

// These are Godot exports, so every file in their folders is public.
const godotGames = ['goblin-training', 'frog-survival'];
for (const game of godotGames) {
  await cp(new URL(game + '/', source), new URL('prototype/' + game + '/', assets), { recursive: true });
}

// Use the same landing page on the bare hostname while keeping its original
// relative links working on GitHub Pages and under /prototype/.
const landing = await readFile(new URL('index.html', source), 'utf8');
const gameLink = new RegExp('href="(' + [...games, ...godotGames].join('|') + ')/"', 'g');
await writeFile(new URL('index.html', assets), landing
  .replace(gameLink, 'href="./prototype/$1/"')
  .replaceAll('src="telemetry/', 'src="./prototype/telemetry/'));
