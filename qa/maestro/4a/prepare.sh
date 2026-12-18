# QA-4A (A003 lessons): add-only Photos access. The sample files are put in place by 10-setup.pre.sh (before each run of it).
set -e
xcrun simctl privacy "$UDID" grant photos-add "$BUNDLE" || echo "privacy grant photos-add failed"
