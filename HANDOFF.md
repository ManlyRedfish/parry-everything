# Parry Everything hosting handoff

[The hub](https://parry.manlyredfish.com/) lists seven HTML prototypes and [Frog Parries the Universe 0.1](https://parry.manlyredfish.com/game/). The Cloudflare hub and stats source lives on [`codex/parry-prototype-telemetry`](https://github.com/ManlyRedfish/parry-everything/tree/codex/parry-prototype-telemetry). This branch contains the Godot Web preset and [Ubuntu hosting instructions](hosting/README.md).

## Deploy the hub

From the telemetry branch, use Node.js 24 and an authorized Cloudflare CLI profile. Set `PARRY_STATS_DATABASE_ID` in your shell to the existing `parry-prototype-stats` database UUID from the dashboard.

```sh
npm ci
npx cf auth login
npm test
npm run build -- --mode production
npx cf deploy --prebuilt --mode production --dry-run
npx cf deploy --prebuilt --mode production
```

Check `/`, `/prototype/`, `/game/`, the HTML game links and private CSV access. The Worker forwards `/game/` to the dedicated Ubuntu tunnel and displays a short offline message if the origin fails. Roll back using the previous `parry-prototypes` Worker version in Cloudflare Deployments.

## Add an HTML prototype

Add `prototype/<slug>/index.html`, add its card to `prototype/index.html`, and add its slug to `prototype/telemetry/stage-assets.mjs`. Update the hub count. If the game records stats, wire the shared recorder, update the accepted fields in `worker.js` and the CSV mapping as needed, and include the notice on the prototype page. Run the timing and telemetry checks before deploying.

## Swap the Godot release

Export the new source commit with matching Godot and Web templates, and keep `variant/thread_support=false` and `preview/` and `tests/` excluded. Install the output in a new `/srv/parry-game/releases/<version>/` directory, test its versioned HTTPS URL, then atomically change `active` using the commands in the [Ubuntu guide](hosting/README.md). Update the hub card version on the telemetry branch and redeploy. Keep the previous release for rollback. The map and hub can keep linking to `/game/`.

## Export the private stats CSV

From the telemetry branch, use the same D1 UUID with a Cloudflare profile that has D1 read access.

```sh
(umask 077 && node prototype/telemetry/export-csv.mjs "$PARRY_STATS_DATABASE_ID" > parry-stats.csv)
```

The CSV is ignored by Git. It contains one row per received session. The Godot build sends no gameplay stats.

## Unfinished

The map card is Eric’s update. Browser QA covered a full level in Chrome and Safari and touch in a phone-sized Chrome viewport. Physical-phone testing and Godot gameplay stats remain outside this release. Stop and removal commands are in the [Ubuntu guide](hosting/README.md).
