#!/usr/bin/env bash
# A short H.264 clip for the lanes' prepare.sh (a stand-in "recorded" video):
#   bash qa/record-clip.sh <udid> <out.mp4> [seconds=4]
# Evidence only: exit 1 + a ::warning:: when no clip came out — the caller goes on (run-lane.sh puts warnings in
# summary.txt; a missing clip never fails a lane by itself).
#
# Why it sometimes came out empty (run 48483348508, lane 3d): the simulator was not fully up (bootstatus ended on
# "Waiting on System App", status -1) and the screen did not change — `simctl io recordVideo` writes frames only when the
# screen changes, so a static / not-yet-drawn screen gives no file. Now: wait for "Recording started", make the screen
# change (appearance dark/light) while recording, up to 3 attempts; then a clip synthesized with AVFoundation
# (qa/make-clip.swift, no simulator involved).
#
# recordVideo stops (and writes the file) on SIGINT. In a non-interactive bash a background job IGNORES SIGINT unless
# job control is on (set -m): run 48275818514 hung 2 h 40 min here. So: own process group, SIGINT to the group,
# bounded wait, then SIGKILL.
set -u
UDID="$1"; OUT="$2"; SECS="${3:-4}"
LOG="$(mktemp -t recclip)"

record_once() {
  rm -f "$OUT"; : > "$LOG"
  set -m
  xcrun simctl io "$UDID" recordVideo --codec h264 --force "$OUT" > "$LOG" 2>&1 &
  local rec=$!
  set +m
  local i
  for i in $(seq 1 30); do
    grep -qi "recording started" "$LOG" && break
    kill -0 "$rec" 2>/dev/null || break
    sleep 0.5
  done
  # Frames only come when the screen changes: flip the appearance a few times.
  for i in $(seq 1 "$SECS"); do
    if [ $((i % 2)) = 1 ]; then xcrun simctl ui "$UDID" appearance dark; else xcrun simctl ui "$UDID" appearance light; fi
    sleep 1
  done
  xcrun simctl ui "$UDID" appearance light
  sleep 0.5
  kill -INT -- "-$rec" 2>/dev/null || kill -INT "$rec" 2>/dev/null
  for i in $(seq 1 30); do kill -0 "$rec" 2>/dev/null || break; sleep 1; done
  if kill -0 "$rec" 2>/dev/null; then
    echo "recordVideo did not stop on SIGINT: killing it"
    kill -KILL -- "-$rec" 2>/dev/null || kill -KILL "$rec" 2>/dev/null
  fi
  wait "$rec" 2>/dev/null || true
  sed 's/^/  recordVideo: /' "$LOG"
  [ -s "$OUT" ]
}

for attempt in 1 2 3; do
  if record_once; then echo "clip: recorded (attempt $attempt)"; ls -la "$OUT"; rm -f "$LOG"; exit 0; fi
  echo "clip: attempt $attempt gave no file"
  sleep 3
done
rm -f "$LOG"

# Fallback: synthesize one (capped: swift compiles the script first).
rm -f "$OUT"
xcrun swift "$(dirname "$0")/make-clip.swift" "$OUT" &
SW=$!
for _ in $(seq 1 180); do kill -0 "$SW" 2>/dev/null || break; sleep 1; done
kill -0 "$SW" 2>/dev/null && { echo "make-clip.swift still running after 180 s: killing it"; kill -KILL "$SW" 2>/dev/null; }
wait "$SW" 2>/dev/null || true
if [ -s "$OUT" ]; then
  echo "::warning::clip: recordVideo gave no file in 3 attempts; using a synthesized clip ($OUT)"
  ls -la "$OUT"
  exit 0
fi
echo "::warning::no clip recorded ($OUT)"
exit 1
