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
set -u
LANE="$1"; OUT="$2"; DIR="qa/maestro/$LANE"
mkdir -p "$OUT/png"
BUNDLE=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")
RUNTIME_ID=$(xcrun simctl list runtimes -j | python3 -c "import json,sys; r=[x for x in json.load(sys.stdin)['runtimes'] if x['platform']=='iOS' and x['isAvailable']]; print(r[-1]['identifier'])")
TYPE=$(xcrun simctl list devicetypes -j | python3 -c "import json,sys,os; d=[x for x in json.load(sys.stdin)['devicetypes'] if x['name']==os.environ['DEVICE']]; print(d[0]['identifier'] if d else '')")
if [ -z "$TYPE" ]; then TYPE=$(xcrun simctl list devicetypes -j | python3 -c "import json,sys; d=[x for x in json.load(sys.stdin)['devicetypes'] if x['name'].startswith('iPhone')]; print(d[-1]['identifier'])"); fi
UDID=$(xcrun simctl create "qa-$LANE" "$TYPE" "$RUNTIME_ID")
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)
START=$(date +%s)
FAILS=0
if [ -f "$DIR/prepare.sh" ]; then
  UDID="$UDID" BUNDLE="$BUNDLE" DATA="$DATA" bash "$DIR/prepare.sh" 2>&1 | tee "$OUT/prepare.log"
  [ "${PIPESTATUS[0]}" = "0" ] || { FAILS=$((FAILS+1)); echo "::error::$LANE prepare.sh failed"; }
fi
for FLOW in $(ls "$DIR"/*.yaml | sort); do
  NAME=$(basename "$FLOW" .yaml)
  case "$NAME" in *.dark) LOOK=dark; SIZE=large ;; *.xxxl) LOOK=light; SIZE=accessibility-extra-extra-extra-large ;; *) LOOK=light; SIZE=large ;; esac
  xcrun simctl ui "$UDID" appearance "$LOOK"; xcrun simctl ui "$UDID" content_size "$SIZE"
  mkdir -p "$OUT/$NAME"
  echo "::group::$LANE · maestro $NAME ($LOOK, $SIZE)"
  # Each flow is capped (FLOW_TIMEOUT s): a stuck XCTest driver must not hold the macOS runner until the job limit.
  # macOS has no `timeout`; perl alarm survives exec and ends maestro with SIGALRM (exit 142).
  perl -e 'alarm shift; exec @ARGV' "${FLOW_TIMEOUT:-900}" maestro --device "$UDID" test --test-output-dir "$OUT/$NAME" --debug-output "$OUT/$NAME/debug" "$FLOW" 2>&1 | tee "$OUT/$NAME/maestro.log"
  CODE=${PIPESTATUS[0]}
  echo "::endgroup::"
  if [ "$CODE" = "142" ]; then echo "::error::$LANE: maestro flow timed out after ${FLOW_TIMEOUT:-900} s: $NAME"; fi
  if [ "$CODE" != "0" ]; then FAILS=$((FAILS+1)); echo "::error::$LANE: maestro flow failed: $NAME"; fi
done
xcrun simctl ui "$UDID" appearance light; xcrun simctl ui "$UDID" content_size large
if [ -f "$DIR/check.sh" ]; then
  UDID="$UDID" BUNDLE="$BUNDLE" DATA="$DATA" OUT="$OUT" bash "$DIR/check.sh" 2>&1 | tee "$OUT/check.log"
  [ "${PIPESTATUS[0]}" = "0" ] || { FAILS=$((FAILS+1)); echo "::error::$LANE check.sh failed"; }
fi
find "$OUT" -name '*.png' -not -path "$OUT/png/*" -exec cp {} "$OUT/png/" \;
ls "$OUT/png" > "$OUT/png-list.txt"
RUNNING=$(xcrun simctl spawn "$UDID" launchctl list | grep -c "UIKitApplication:$BUNDLE")
CRASHES=$(find ~/Library/Logs/DiagnosticReports -newermt "@$START" \( -name '*.ips' -o -name '*.crash' \) 2>/dev/null | xargs -r grep -l "$BUNDLE" 2>/dev/null | tee "$OUT/crash-reports.txt" | wc -l | tr -d ' ')
echo "$LANE: flows/checks failed $FAILS · app running $RUNNING · crash reports $CRASHES · screenshots $(wc -l < "$OUT/png-list.txt" | tr -d ' ')" | tee "$OUT/summary.txt"
xcrun simctl shutdown "$UDID" || true
xcrun simctl delete "$UDID" || true
if [ "$CRASHES" != "0" ]; then echo "::error::the app crashed during the $LANE flows"; exit 1; fi
[ "$FAILS" = "0" ]
