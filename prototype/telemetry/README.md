# Hosted prototype stats

The host is `parry.manlyredfish.com`. A dedicated Cloudflare Worker serves eight HTML prototypes and writes small batches to D1. The production bundle contains the landing pages, the eight HTML games, and their shared recorder. The ninth card, Frog Parries the Universe, uses `/game/` through the same Worker and plays from Ubuntu without submitting stats. The tenth card, Goblin training, is a Godot export served as Worker assets, with its engine gzipped to fit the 25 MiB file limit. It submits no stats.

## What a session records

Each start or restart gets a new random UUID in memory. A session measures foreground play time in milliseconds from start to win, loss, restart, or the last saved checkpoint. It includes the prototype name and version, successful parries, hits taken, non-successful accepted presses, and tuning snapshots. Offsets are in milliseconds relative to impact. Negative is early, positive is late, and a blank JSON offset (`null`) means there was no relevant impact. Cooldown-rejected presses are excluded because they never opened a parry window. A missed press may occur without taking damage, and a player can take damage without pressing.

Tuning snapshots include the settings at the start and any changes observed at attempts, hits, checkpoints, or the end. Each snapshot has its own elapsed play time. The frog and Surrounded CSV rows include the starting difficulty, with later Custom settings in the snapshots. Swarm exports the selected rules and pattern mode in dedicated columns. A single successful Swarm press can have several signed fly offsets and counts as one successful press. Boss exports an ordered `boss_events` column with boss, phase, gear, elapsed time, and signed offsets for parries. Pond exports ordered `pond_events` with phase, the duck boss flag, elapsed time, and signed offsets for parries. Surrounded exports ordered `surrounded_events` with the crowd, flow at each parry and strike, signed parry offsets, and points banked, lost or scored. Volume records the slider value. Browser credentials and referrers are omitted from stats requests. D1 stores no names, emails, addresses, fingerprints, cookies, or user-agent strings.

The recorder checkpoints every 20 seconds, when a run ends or restarts, and when the page is hidden or left. Upload failures can leave partial sessions. `run_ended` shows whether the run ended before the last save, and `missing_batches` counts gaps through the last received batch. An abrupt exit can lose the final batch. A prolonged outage can exhaust the in-memory retry queue. Gameplay continues through both. Moon and Pond buffer stats until the run ends or the player leaves. Turning on Watch mode discards the current Moon or Pond run in full. In Boss, Watch mode ends the current manual segment, and switching it off starts a new manual segment. In Surrounded, Watch fights are never recorded. Automated inputs and their delayed parry outcomes are excluded.

The API accepts same-origin JSON POST requests up to 16 KiB. The Worker rate limit is approximately 90 accepted requests per minute per Cloudflare location, with one shared key across all eight games and their sessions at that location. Request logging and tracing are disabled for this Worker. Cloudflare can separately retain IP addresses in standard network and security logs.

## Local setup and checks

Use a standalone Node.js 24 installation with npm. From the repository root:

```sh
npm ci
npx cf d1 migrations apply 00000000-0000-4000-8000-000000000001 --dir prototype/telemetry/migrations --local
npm run dev -- -- --host 127.0.0.1
npm test
npm run build -- --mode development
```

Open the localhost URL printed by Vite and play all eight games. To verify saved runs, use the same exporter as production with local D1:

```sh
node prototype/telemetry/export-csv.mjs --local > parry-stats-local.csv
```

## Private CSV export

Use a Cloudflare CLI profile authorized to read the D1 database. Run `npx cf auth login` once if you have no active profile. From the repository root, with the provisioned database UUID:

```sh
(umask 077 && node prototype/telemetry/export-csv.mjs "$PARRY_STATS_DATABASE_ID" > parry-stats.csv)
```

There is one row per session, with ordered JSON in the parry attempts and slider settings columns. The exporter reads directly from D1 through Cloudflare account authorization and has no website route. The database UUID identifies the database. Cloudflare CLI authentication credentials belong in the CLI profile or environment.

## After deployment approval

1. Set `PARRY_STATS_DATABASE_ID` to the existing `parry-prototype-stats` D1 database UUID in the account for `manlyredfish.com`.
2. When there are new schema migrations, run `npx cf d1 migrations apply "$PARRY_STATS_DATABASE_ID" --dir prototype/telemetry/migrations`.
3. Run `npm run build -- --mode production`, then `npx cf deploy --prebuilt --mode production --dry-run`. Check that the build includes only the prototype assets and targets the dedicated `parry.manlyredfish.com` host.
4. Deploy with `npx cf deploy --prebuilt --mode production`. Verify both hub listings, all ten game links, the stats notices on the eight HTML prototypes, and private export. Roll back to the previous Worker version from its Deployments page if needed.

Expected added cost is $0 within [Workers](https://developers.cloudflare.com/workers/platform/pricing/) and [D1](https://developers.cloudflare.com/d1/platform/pricing/) free allowances. The prototype links stay out of the official jam Discord. Do not ask jam members to playtest.

Codex added hosting and telemetry to the original Claude Code prototypes from PRs 18, 23, and 24.
