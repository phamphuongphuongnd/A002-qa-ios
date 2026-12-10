# QA-2C (test lane only, not on dev): record-clip.sh right after boot + install (as 3c/3d do), twice; then the
# synthesized fallback alone. check.sh inspects the files.
set -u
mkdir -p /tmp/qa2c
for n in 1 2; do bash qa/record-clip.sh "$UDID" /tmp/qa2c/rec$n.mp4 || true; done
S=$(date +%s); xcrun swift qa/make-clip.swift /tmp/qa2c/synth.mp4; echo "make-clip.swift took $(( $(date +%s) - S )) s"
ls -la /tmp/qa2c
