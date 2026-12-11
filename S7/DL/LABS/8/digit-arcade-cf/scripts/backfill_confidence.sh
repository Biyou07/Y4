#!/usr/bin/env bash
# Fill in verifier confidence for samples saved without it (players on an old cached page,
# or phones where the model hadn't loaded). Runs the exact LeNet code from public/app.js.
# Usage: CLOUDFLARE_ACCOUNT_ID=... scripts/backfill_confidence.sh
set -euo pipefail
cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
npx --yes wrangler d1 execute ensia-arcade-db --remote --json \
  --command "SELECT id, label, mnist_b64, detail FROM samples WHERE ai_probs IS NULL ORDER BY id" > "$TMP/rows.json"
python3 -I scripts/decode_mnist.py "$TMP/rows.json" "$TMP/pixels.json"
node scripts/score_confidence.js public/app.js public/assets/lenet5v2_meta.json public/assets/lenet5v2_weights.bin \
  "$TMP/pixels.json" "$TMP/rows.json" "$TMP/update.sql"
if [ -s "$TMP/update.sql" ]; then
  # Plain queries in chunks: `--file` uses D1's import mode, which blocks live players' saves while it runs.
  split -l 200 "$TMP/update.sql" "$TMP/chunk_"
  for f in "$TMP"/chunk_*; do
    npx --yes wrangler d1 execute ensia-arcade-db --remote --command "$(cat "$f")" > /dev/null
  done
  echo "Backfilled $(wc -l < "$TMP/update.sql") samples."
else
  echo "Nothing to backfill."
fi
