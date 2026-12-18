#!/usr/bin/env bash
# TC-153 (Step 4): a My design whose image file is gone. Stops the app, inserts a user_designs row (id 900) whose PNG
# does not exist (designs/qa-missing.png), so S-05 / S-06 must show "Couldn't open this design". Env: UDID, BUNDLE, DATA.
set -eu
xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
DB=$(find "$DATA/Documents" -name 'hennatrace.db' | head -1)
[ -n "$DB" ] || { echo "no hennatrace.db under $DATA/Documents"; exit 1; }
sqlite3 "$DB" "INSERT OR REPLACE INTO user_designs (id, name, file_path, width, height, mode, detail, inverted) VALUES (900, 'QA missing file', 'designs/qa-missing.png', 800, 1000, 'lines', 5, 0);"
sqlite3 "$DB" "SELECT id, name, file_path FROM user_designs WHERE id = 900;"
ls "$DATA/Documents/designs" 2>/dev/null | grep -c qa-missing || true
