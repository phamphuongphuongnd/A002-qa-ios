set -u
mkdir -p "$OUT/clips"
for f in /tmp/qa2c/*.mp4; do [ -f "$f" ] && cp "$f" "$OUT/clips/" && python3 -I qa/mp4info.py "$f" | tee -a "$OUT/mp4info.txt"; done
[ -s /tmp/qa2c/synth.mp4 ] && [ -s /tmp/qa2c/rec1.mp4 ]
