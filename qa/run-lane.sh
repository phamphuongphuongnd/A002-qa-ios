#!/usr/bin/env bash
# One lane's Maestro flows on its OWN fresh simulator (qa-ios.yml): bash qa/run-lane.sh <lane> <out dir>
#   env APP (the .app), DEVICE (device type name), FLOW_TIMEOUT (s per flow, default 900).
#   - simulator created, booted, app installed; optional qa/maestro/<lane>/prepare.sh first (env UDID, BUNDLE, DATA =
#     the app's data container): seed files…
#   - flows qa/maestro/<lane>/*.yaml in file-name order; *.dark.yaml in dark appearance, *.xxxl.yaml with the largest
#     Dynamic Type, others light / large. Each writes <out>/<flow>/ (Maestro 2 puts takeScreenshot files in
#     --test-output-dir) + its debug output; every PNG is also copied flat to <out>/png/.
#   - optional qa/maestro/<lane>/check.sh last (env UDID, BUNDLE, DATA, OUT): the lane's own checks of what the app wrote.
#   - <out>/summary.txt: one line. The simulator is deleted afterwards (the next lane starts clean).
# Exit 1 when a flow / check failed or the app crashed.
# Every step that can hang (boot, prepare.sh, each flow, check.sh) runs capped by run_capped: its own process group,
# killed whole at the limit. (`perl alarm; exec maestro` only ended the maestro shell script: its java child and the
# `tee` pipe kept the job until GitHub cancelled it — run 48275818514.)
set -u

# run_capped <seconds> <log file> <command…>: output to the log (shown afterwards, no pipe that a leftover child can
# hold open); exit code of the command, or 142 when it was still running at the limit (TERM, then KILL, to the group).
# The process and all its descendants (pgrep -P), deepest first — collected BEFORE any kill (a killed parent's
# children are re-parented and could no longer be found).
tree_pids() {
  local c
  for c in $(pgrep -P "$1" 2>/dev/null); do tree_pids "$c"; done
  echo "$1"
}

run_capped() {
  local secs="$1" log="$2"; shift 2
  set -m
  "$@" > "$log" 2>&1 < /dev/null &
  local pid=$!
  set +m
  local waited=0 code
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$waited" -ge "$secs" ]; then
      local all
      all=$(tree_pids "$pid")
      kill -TERM -- "-$pid" 2>/dev/null
      kill -TERM $all 2>/dev/null
      sleep 10
      kill -KILL -- "-$pid" 2>/dev/null
      kill -KILL $all 2>/dev/null
      wait "$pid" 2>/dev/null
      cat "$log"
      echo "::error::timed out after $secs s: $*"
      return 142
    fi
    sleep 2
    waited=$((waited + 2))
  done
  wait "$pid"; code=$?
  cat "$log"
  return "$code"
}
LANE="$1"; OUT="$2"; DIR="qa/maestro/$LANE"
mkdir -p "$OUT/png"
BUNDLE=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")
EXE=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Info.plist")
RUNTIME_ID=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; r=[x for x in json.load(sys.stdin)['runtimes'] if x['platform']=='iOS' and x['isAvailable']]; print(r[-1]['identifier'])")
TYPE=$(xcrun simctl list devicetypes -j | python3 -c "import json,sys,os; d=[x for x in json.load(sys.stdin)['devicetypes'] if x['name']==os.environ['DEVICE']]; print(d[0]['identifier'] if d else '')")
if [ -z "$TYPE" ]; then TYPE=$(xcrun simctl list devicetypes -j | python3 -c "import json,sys; d=[x for x in json.load(sys.stdin)['devicetypes'] if x['name'].startswith('iPhone')]; print(d[-1]['identifier'])"); fi
# Only this lane's simulator runs (a previous lane's leftovers would slow this one down).
xcrun simctl shutdown all 2>/dev/null || true
UDID=$(xcrun simctl create "qa-$LANE" "$TYPE" "$RUNTIME_ID")
xcrun simctl boot "$UDID"
run_capped 600 "$OUT/boot.log" xcrun simctl bootstatus "$UDID" -b || echo "::warning::$LANE: bootstatus did not finish"
run_capped 300 "$OUT/install.log" xcrun simctl install "$UDID" "$APP" || { echo "::error::$LANE: install failed"; xcrun simctl delete "$UDID"; exit 1; }
DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)
START=$(date +%s)
FAILS=0
if [ -f "$DIR/prepare.sh" ]; then
  run_capped 300 "$OUT/prepare.log" env UDID="$UDID" BUNDLE="$BUNDLE" DATA="$DATA" bash "$DIR/prepare.sh"     || { FAILS=$((FAILS+1)); echo "::error::$LANE prepare.sh failed"; }
fi
for FLOW in $(ls "$DIR"/*.yaml | sort); do
  NAME=$(basename "$FLOW" .yaml)
  case "$NAME" in *.dark) LOOK=dark; SIZE=large ;; *.xxxl) LOOK=light; SIZE=accessibility-extra-extra-extra-large ;; *) LOOK=light; SIZE=large ;; esac
  xcrun simctl ui "$UDID" appearance "$LOOK"; xcrun simctl ui "$UDID" content_size "$SIZE"
  mkdir -p "$OUT/$NAME"
  echo "::group::$LANE · maestro $NAME ($LOOK, $SIZE)"
  # Each flow is capped (FLOW_TIMEOUT s): a stuck XCTest driver must not hold the macOS runner until the job limit.
  run_capped "${FLOW_TIMEOUT:-900}" "$OUT/$NAME/maestro.log" maestro --device "$UDID" test --test-output-dir "$OUT/$NAME" --debug-output "$OUT/$NAME/debug" "$FLOW"
  CODE=$?
  echo "::endgroup::"
  if [ "$CODE" = "142" ]; then
    echo "::error::$LANE: maestro flow timed out after ${FLOW_TIMEOUT:-900} s: $NAME"
    pkill -f "maestro.*--device $UDID" 2>/dev/null || true
  fi
  if [ "$CODE" != "0" ]; then
    FAILS=$((FAILS+1)); echo "::error::$LANE: maestro flow failed: $NAME"
    # What is on screen right now (Maestro's own debug output has the failed step; a timeout has none): picture +
    # the visible texts, small enough for the qa-ios-small artifact.
    xcrun simctl io "$UDID" screenshot "$OUT/$NAME/FAIL-screen.png" >/dev/null 2>&1 || true
    run_capped 120 "$OUT/$NAME/FAIL-hierarchy.json" maestro --device "$UDID" hierarchy >/dev/null 2>&1 || true
    python3 -I qa/hierarchy-texts.py "$OUT/$NAME/FAIL-hierarchy.json" > "$OUT/$NAME/FAIL-texts.txt" 2>&1 || true
    head -40 "$OUT/$NAME/FAIL-texts.txt"
    # The app's own log lines of the last 3 minutes (JS console + native), small: device-simulator.log is 100+ MB.
    run_capped 120 "$OUT/$NAME/FAIL-applog.txt" xcrun simctl spawn "$UDID" log show --last 3m --style compact       --predicate "process == \"$EXE\"" >/dev/null 2>&1 || true
    tail -60 "$OUT/$NAME/FAIL-applog.txt"
  fi
done
xcrun simctl ui "$UDID" appearance light; xcrun simctl ui "$UDID" content_size large
if [ -f "$DIR/check.sh" ]; then
  run_capped 300 "$OUT/check.log" env UDID="$UDID" BUNDLE="$BUNDLE" DATA="$DATA" OUT="$OUT" bash "$DIR/check.sh"     || { FAILS=$((FAILS+1)); echo "::error::$LANE check.sh failed"; }
fi
find "$OUT" -name '*.png' -not -path "$OUT/png/*" -exec cp {} "$OUT/png/" \;
ls "$OUT/png" > "$OUT/png-list.txt"
RUNNING=$(xcrun simctl spawn "$UDID" launchctl list | grep -c "UIKitApplication:$BUNDLE")
CRASHES=$(find ~/Library/Logs/DiagnosticReports -newermt "@$START" \( -name '*.ips' -o -name '*.crash' \) 2>/dev/null | xargs -r grep -l "$BUNDLE" 2>/dev/null | tee "$OUT/crash-reports.txt" | wc -l | tr -d ' ')
echo "$LANE: flows/checks failed $FAILS · app running $RUNNING · crash reports $CRASHES · screenshots $(wc -l < "$OUT/png-list.txt" | tr -d ' ')" | tee "$OUT/summary.txt"
xcrun simctl shutdown "$UDID" || true
# Maestro's iOS driver runs `xcodebuild test-without-building` for this device on the host: end whatever still names it.
pkill -f "$UDID" 2>/dev/null || true
xcrun simctl delete "$UDID" || true
if [ "$CRASHES" != "0" ]; then echo "::error::the app crashed during the $LANE flows"; exit 1; fi
[ "$FAILS" = "0" ]
