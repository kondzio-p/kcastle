#!/bin/sh
# Wystawia panel tylko w sieci Tailscale (tailnet only): http://<host>:8300.
set -eu
sudo tailscale serve --bg --http 8300 http://127.0.0.1:8300
sudo tailscale serve status
