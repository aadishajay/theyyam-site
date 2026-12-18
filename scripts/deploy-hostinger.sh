#!/usr/bin/env bash
# Build for theyyamtrips.com (site root) and upload dist/ to the Hostinger web folder over SSH.
#   scripts/deploy-hostinger.sh              keeps pages noindex
#   INDEXABLE=1 scripts/deploy-hostinger.sh  launch build: fails while placeholders remain
# Settings: the env file (.env.production, else .env.local; see .env.example) is read by the build and uploaded as private/.env, outside the web root, for the PHP endpoints.
# rsync --delete makes the server folder match dist/ exactly, so only use it for this site's public_html.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV_FILE=.env.production; [[ -f "$ENV_FILE" ]] || ENV_FILE=.env.local
[[ -f "$ENV_FILE" ]] || { echo "missing .env.production / .env.local (see .env.example)" >&2; exit 1; }
for k in TRIP_SYNC_API_AUTH CART_API_KEY; do grep -Eq "^$k=.+" "$ENV_FILE" || { echo "$ENV_FILE has no $k" >&2; exit 1; }; done
set -a; . "./$ENV_FILE"; set +a
SITE=https://theyyamtrips.com BASE=/ npm run build
node scripts/check-placeholders.mjs
scripts/make-webp.py
node scripts/picturefy.mjs
rsync -az --delete -e "ssh -p 65002 -o BatchMode=yes" dist/ u444028149@217.21.90.3:~/domains/theyyamtrips.com/public_html/
# private/.env: only the keys the endpoints use, not web-reachable, owner-only
SSH="ssh -p 65002 -o BatchMode=yes u444028149@217.21.90.3"
grep -E '^(TRIP_SYNC_API_AUTH|TRIP_SYNC_API_URL|CART_API_KEY|CART_API_URL)=' "$ENV_FILE" | $SSH 'mkdir -p ~/domains/theyyamtrips.com/private/cache && umask 077 && cat > ~/domains/theyyamtrips.com/private/.env && chmod 600 ~/domains/theyyamtrips.com/private/.env && chmod 700 ~/domains/theyyamtrips.com/private/cache'
echo "uploaded dist/ and private/.env to theyyamtrips.com"
