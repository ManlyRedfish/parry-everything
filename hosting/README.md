# Frog Parries the Universe web hosting

The [stable game link](https://parry.manlyredfish.com/game/) redirects to the active release on the same hostname. The prototype hub serves eight entries and the Godot page uses its standard export shell. The `parry-prototypes` Worker routes only `/game` and `/game/*` to the dedicated `parry-game-ubuntu` tunnel. It returns a short 503 page if the origin fails. Worker-hosted prototype files keep their own routes.

On Ubuntu, `parry-game-web.service` and `parry-game-tunnel.service` run as the unprivileged `parry-game` user. The web service listens on `127.0.0.1:8139`, serves named Godot export files and returns 404 for directory listings. The boot-enabled tunnel maps only the game paths to that listener. Systemd supplies the root-owned credential from `/etc/parry-game/tunnel.token` to the tunnel process.

## Ship the next build

Use the new release commit in a hosting worktree with `export_presets.cfg`, Godot 4.8 stable and the matching Web export templates. Replace `godot` below with the Godot binary path if needed. Export to a new directory outside the repository.

```sh
release_dir="$(mktemp -d)"
godot --headless --editor --import --quit
godot --headless --export-release Web "$release_dir/index.html"
```

Copy the new export to an operator-owned staging folder on Ubuntu. Set `staged_export` to that folder on Ubuntu, then install 0.2 beside 0.1.

```sh
staged_export="$HOME/.cache/parry-game-0.2"
releases=/srv/parry-game/releases
sudo install -d -m 0755 "$releases/0.2"
sudo install -m 0644 "$staged_export"/index.* "$releases/0.2/"
```

Verify `/game/releases/0.2/` and the exported assets over HTTPS before changing `active`. The atomic rename keeps requests consistent during the switch. Change `0.2` to `0.1` in the `printf` command to switch back. Update the version text on the hub card and redeploy the two hub listings. The card and map link can continue using `/game/`.

```sh
releases=/srv/parry-game/releases
sudo sh -c 'printf "%s\n" "$1" > "$2/active.next" && mv -f "$2/active.next" "$2/active"' sh 0.2 "$releases"
curl --fail --silent --show-error --head https://parry.manlyredfish.com/game/
```

## Stop and resume

Run on Ubuntu. The hub and seven HTML prototypes stay available when the two services stop.

```sh
sudo systemctl stop parry-game-tunnel.service parry-game-web.service
sudo systemctl disable parry-game-tunnel.service parry-game-web.service
```

Resume and start on future boots.

```sh
sudo systemctl enable --now parry-game-web.service parry-game-tunnel.service
```

## Remove the game hosting

First restore the pre-game Worker version while that version is retained. Use the Cloudflare dashboard under `parry-prototypes` → Deployments or run the following with an authorized `CLOUDFLARE_API_TOKEN`. If the hub has received later changes, redeploy the current hub without the Godot card and game-only routes to preserve those changes.

```sh
curl -fsS -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  --json '{"strategy":"percentage","versions":[{"version_id":"543c2b37-680d-4c97-92d7-5f034a6461e6","percentage":100}]}' \
  https://api.cloudflare.com/client/v4/accounts/f4016711ffb73a515997779df219160b/workers/scripts/parry-prototypes/deployments
```

Verify that the game link is gone and that the seven prototypes still load. Then remove the Ubuntu services and release files.

```sh
sudo systemctl disable --now parry-game-tunnel.service parry-game-web.service
sudo rm -f /etc/systemd/system/parry-game-web.service /etc/systemd/system/parry-game-tunnel.service
sudo systemctl daemon-reload
sudo rm -rf /etc/parry-game /opt/parry-game /srv/parry-game
sudo userdel parry-game
if getent group parry-game >/dev/null; then sudo groupdel parry-game; fi
rm -rf "$HOME/.cache/parry-game-bootstrap"
```

With an authorized Cloudflare API token in `CLOUDFLARE_API_TOKEN`, these commands remove the dedicated DNS record and tunnel. The seven prototypes use a separate Worker hostname and do not depend on either resource.

```sh
cf_api=https://api.cloudflare.com/client/v4
cf_account=f4016711ffb73a515997779df219160b
cf_zone=d93e92468cbd185499c4b1c67ef32beb
cf_game_dns=53ef60c675d6e5a5d34f1574eed51ed2
cf_game_tunnel=e2843c3c-c5f3-4d9a-9af6-2f5ce872590b
curl -fsS -X DELETE -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  "$cf_api/zones/$cf_zone/dns_records/$cf_game_dns"
curl -fsS -X DELETE -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  "$cf_api/accounts/$cf_account/cfd_tunnel/$cf_game_tunnel"
```
