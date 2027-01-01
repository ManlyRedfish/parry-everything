#!/bin/bash
set -euo pipefail

# Only this initial install needs an administrator. The two services share a
# dedicated system identity, and the tunnel token is installed as a credential.
if [[ $EUID != 0 || $# != 1 ]]; then
    echo "Usage: sudo bash install-ubuntu.sh /absolute/path/to/bootstrap" >&2
    exit 1
fi
bundle=$1
for required in serve.py tunnel.token cloudflared 0.1/index.html 0.1/index.wasm 0.1/index.js 0.1/index.pck; do
    test -s "$bundle/$required"
done

# Fail before making changes if any installation path or the dedicated user
# is already in use. Updating a release does not require rerunning this script.
for destination in /opt/parry-game /etc/parry-game /srv/parry-game \
    /etc/systemd/system/parry-game-web.service /etc/systemd/system/parry-game-tunnel.service; do
    if [[ -e $destination || -L $destination ]]; then
        echo "Already exists: $destination" >&2
        exit 1
    fi
done
if getent passwd parry-game >/dev/null || getent group parry-game >/dev/null; then
    echo "The parry-game account or group already exists." >&2
    exit 1
fi
if [[ -n $(ss -H -ltn 'sport = :8139') ]]; then
    echo "Port 8139 is already in use." >&2
    exit 1
fi

adduser --system --group --no-create-home --home /nonexistent --shell /usr/sbin/nologin parry-game
install -d -m 0755 /opt/parry-game /srv/parry-game/releases/0.1
install -d -m 0700 /etc/parry-game
install -m 0644 "$bundle/serve.py" /opt/parry-game/serve.py
install -m 0755 "$bundle/cloudflared" /opt/parry-game/cloudflared
install -m 0600 "$bundle/tunnel.token" /etc/parry-game/tunnel.token
install -m 0644 "$bundle"/0.1/index.* /srv/parry-game/releases/0.1/
printf '0.1\n' >/srv/parry-game/releases/active

cat >/etc/systemd/system/parry-game-web.service <<'UNIT'
[Unit]
Description=Parry Godot game static files

[Service]
User=parry-game
Group=parry-game
ExecStart=/usr/bin/python3 /opt/parry-game/serve.py /srv/parry-game/releases
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_UNIX
IPAddressDeny=any
IPAddressAllow=localhost

[Install]
WantedBy=multi-user.target
UNIT

cat >/etc/systemd/system/parry-game-tunnel.service <<'UNIT'
[Unit]
Description=Dedicated Cloudflare Tunnel for the Parry Godot game
Wants=network-online.target parry-game-web.service
After=network-online.target parry-game-web.service

[Service]
User=parry-game
Group=parry-game
LoadCredential=tunnel-token:/etc/parry-game/tunnel.token
ExecStart=/opt/parry-game/cloudflared tunnel --no-autoupdate run --token-file %d/tunnel-token
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now parry-game-web.service parry-game-tunnel.service
systemctl is-active parry-game-web.service parry-game-tunnel.service
# The repository has no token, and systemd now reads the root-owned copy.
rm -f -- "$bundle/tunnel.token"
