#!/usr/bin/env bash
set -euo pipefail
source .env.local

if [ $# -ge 1 ]; then
  CODE="$1"
else
  read -r -p "Paste the NEW Zoho code: " CODE
fi
CODE="$(printf '%s' "$CODE" | tr -d '[:space:]')"

OUT=""
for d in accounts.zoho.com accounts.zoho.eu; do
  RESP=$(curl -s -X POST "https://$d/oauth/v2/token" \
    -H "Content-Type: application/x-www-form-urlencoded" \
    --data-urlencode "client_id=$ZOHO_CLIENT_ID" \
    --data-urlencode "client_secret=$ZOHO_CLIENT_SECRET" \
    --data-urlencode "grant_type=authorization_code" \
    --data-urlencode "code=$CODE")
  echo "$d => $RESP"
  echo "$(date -u +%FT%TZ) $d $(printf '%s' "$RESP" | tr -d '\n')" >> zoho_exchange.log
  if printf '%s' "$RESP" | grep -q '"refresh_token"'; then
    OUT="$RESP"
    echo "$d" > zoho_token_dc.txt
    break
  fi
done

if [ -n "$OUT" ]; then
  printf '%s' "$OUT" > zoho_token.json
  echo "OK: token saved to zoho_token.json"
else
  echo "FAILED: no refresh_token returned"
  exit 1
fi
