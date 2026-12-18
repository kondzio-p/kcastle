#!/bin/sh
# Instaluje jail "kcastle" w fail2ban hosta (wymaga sudo). Uruchom z katalogu repozytorium: sh agent/fail2ban/install.sh
set -eu
dir="$(dirname "$0")"
sudo install -m 644 "$dir/filter-kcastle.conf" /etc/fail2ban/filter.d/kcastle.conf
sudo install -m 644 "$dir/jail-kcastle.conf" /etc/fail2ban/jail.d/kcastle.conf
sudo touch /var/log/kcastle-fail2ban.log
sudo fail2ban-client -t
sudo fail2ban-client reload
sudo fail2ban-client status kcastle
