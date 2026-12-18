# The sample data's files (qa/ios-sample + a recorded clip) in the app's Caches/qa. Saving the sample MOVES them (the
# originals are deleted once stored, A003 B-08), so run-lane.sh runs this again before a retry of the flow.
set -e
mkdir -p "$DATA/Library/Caches/qa"
cp qa/ios-sample/* "$DATA/Library/Caches/qa/"
# Evidence only: a missing clip is a ::warning:: (record-clip.sh), not a failed lane.
bash qa/record-clip.sh "$UDID" "$DATA/Library/Caches/qa/r2.mp4" || true
ls -la "$DATA/Library/Caches/qa"
