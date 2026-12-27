# Convoy Watch

A small browser game: defend a North Atlantic convoy in 1985, then watch the battle again from the Soviet side.

Run `python3 server.py`, then open http://127.0.0.1:8037. The tools in `tools/` need Node. See CLAUDE.md for the layout.

## Install as a service

The game has no login, so it listens on localhost only. These steps, for Debian, make it reachable privately with Tailscale Serve:

```sh
sudo apt-get install --no-install-recommends nodejs
sudo useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin convoy
sudo install -d -o "$USER" /srv/convoy-watch
git clone https://github.com/mgax-agent/convoy-watch.git /srv/convoy-watch
cd /srv/convoy-watch
sudo chown convoy:convoy games feedback
sudo cp convoy-watch.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now convoy-watch
sudo tailscale serve --bg --http=80 8037
```

Tailscale already encrypts the traffic. Plain HTTP also avoids an HTTPS certificate, which would put the machine's name in public certificate logs.
