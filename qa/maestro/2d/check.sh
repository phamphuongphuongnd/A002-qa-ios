# QA-2D, after the flows (env UDID, BUNDLE, DATA, OUT): the camera-less self-test writes Caches/2d-selftest.json
# (its "video" entry a moment after "done"); copy the report, the MP4s and the line art out, inspect the MP4s.
# Fails (exit 1) unless the report says "result": "ok".
set -e
J="$DATA/Library/Caches/2d-selftest.json"
for i in $(seq 1 12); do
  if [ -f "$J" ] && grep -q '"video"' "$J"; then break; fi
  sleep 5
done
cp "$J" "$OUT/" 2>/dev/null || { echo "::error::no 2D self-test report"; exit 1; }
cp "$DATA"/Library/Caches/selftest-*.mp4 "$OUT/" 2>/dev/null || true
mkdir -p "$OUT/png"
cp "$DATA"/Library/Caches/lineart-test/*.png "$OUT/png/" 2>/dev/null || true
cat "$OUT/2d-selftest.json"
for f in "$OUT"/*.mp4; do [ -f "$f" ] && python3 -I qa/mp4info.py "$f" | tee -a "$OUT/mp4info.txt"; done
grep -q '"result": "ok"' "$OUT/2d-selftest.json" || { echo "::error::2D self-test did not pass"; exit 1; }
