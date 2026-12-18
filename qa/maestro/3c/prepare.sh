# QA-3C: a sample photo + a recorded MP4 per results flow into the app's Caches/qa (a save copies the file into the app),
# then the flows' __QA__ marker becomes the URL-encoded file:// folder (the data container path is only known here).
set -e
Q="$DATA/Library/Caches/qa"; mkdir -p "$Q"
# The clip is evidence only: without one the photo flows still run (record-clip.sh prints the ::warning::).
bash qa/record-clip.sh "$UDID" /tmp/qa3c.mp4 || true
for L in light dark xxxl save; do cp qa/ios-sample/r1.jpg "$Q/photo-$L.jpg"; if [ -s /tmp/qa3c.mp4 ]; then cp /tmp/qa3c.mp4 "$Q/video-$L.mp4"; fi; done
ENC=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote('file://' + sys.argv[1], safe=''))" "$Q")
sed -i '' "s|__QA__|$ENC|g" qa/maestro/3c/*.yaml
ls -la "$Q"
