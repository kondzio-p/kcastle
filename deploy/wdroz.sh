#!/bin/sh
# Wdrożenie KCastle na serwerze: zbuduj obraz, uruchom, poczekaj aż usługa będzie zdrowa.
set -eu
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "wdrozenie: brak .env (skopiuj .env.example)"; exit 1; }

echo "wdrozenie: budowanie obrazu"
docker compose build app
docker compose up -d

proba=0
while [ "$proba" -lt 45 ]; do
  stan=$(docker inspect --format '{{.State.Health.Status}}' kcastle 2>/dev/null || echo brak)
  if [ "$stan" = healthy ]; then
    echo "wdrozenie: gotowe, KCastle zdrowa"
    exit 0
  fi
  proba=$((proba + 1))
  sleep 2
done
echo "wdrozenie: KCastle nie zgłosiła się jako zdrowa w 90 sekund"
docker compose logs --tail 40 app
exit 1
