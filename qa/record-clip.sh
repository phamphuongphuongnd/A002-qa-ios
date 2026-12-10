#!/usr/bin/env bash
# A short H.264 clip of the simulator screen (a stand-in "recorded" video for the lanes' prepare.sh):
#   bash qa/record-clip.sh <udid> <out.mp4> [seconds=4]
# recordVideo stops (and writes the file) on SIGINT. In a non-interactive bash a background job IGNORES SIGINT unless job
# control is on (set -m): run 48275818514 hung 2 h 40 min here. So: own process group, SIGINT to the group, bounded
# wait, then SIGKILL. Fails if no file came out.
set -u
UDID="$1"; OUT="$2"; SECS="${3:-4}"
rm -f "$OUT"
set -m
xcrun simctl io "$UDID" recordVideo --codec h264 --force "$OUT" &
REC=$!
set +m
sleep "$SECS"
kill -INT -- "-$REC" 2>/dev/null || kill -INT "$REC" 2>/dev/null
for _ in $(seq 1 30); do kill -0 "$REC" 2>/dev/null || break; sleep 1; done
if kill -0 "$REC" 2>/dev/null; then
  echo "recordVideo did not stop on SIGINT: killing it"
  kill -KILL -- "-$REC" 2>/dev/null || kill -KILL "$REC" 2>/dev/null
fi
wait "$REC" 2>/dev/null || true
if [ ! -s "$OUT" ]; then echo "::error::no clip recorded ($OUT)"; exit 1; fi
ls -la "$OUT"
