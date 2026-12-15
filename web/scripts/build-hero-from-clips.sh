#!/usr/bin/env bash
# Builds the hero video from REAL footage: six clips in story order
# (sunrise, clouds, storm, rain, fog, smog). Each is trimmed to 5 s, cropped to 16:9 at 1920x1080,
# colour-matched lightly, crossfaded, and the last scene fades back into the first frame so the loop is seamless.
#
#   ./scripts/build-hero-from-clips.sh sunrise.mp4 clouds.mp4 storm.mp4 rain.mp4 fog.mp4 smog.mp4
#   START=2 ./scripts/build-hero-from-clips.sh ...     # skip the first 2 s of every clip
#
# Output: public/videos/hero-1080.mp4 + hero-720.mp4 (+ posters). Scene timing matches HeroVideo.tsx (3.8 s per scene).
set -euo pipefail
[[ $# -eq 6 ]] || { echo "usage: $0 sunrise clouds storm rain fog smog (6 video files)"; exit 1; }
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/videos"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"
FPS=30; DUR=5; XF=1.2; W=1920; H=1080; START="${START:-0}"
i=0
for f in "$@"; do
  i=$((i + 1))
  ffmpeg -v error -y -ss "$START" -i "$f" -t $DUR -an \
    -vf "scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},fps=$FPS,format=yuv420p" \
    -c:v libx264 -preset veryfast -crf 14 "$TMP/c$i.mp4"
  got=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$TMP/c$i.mp4")
  awk -v g="$got" -v d="$DUR" 'BEGIN { exit !(g + 0.05 < d) }' && { echo "clip $i ($f) is shorter than ${DUR}s after START=$START"; exit 1; }
done
# closing still = first frame of clip 1, so the loop point is invisible
ffmpeg -v error -y -i "$TMP/c1.mp4" -frames:v 1 "$TMP/first.png"
ffmpeg -v error -y -loop 1 -framerate $FPS -t $XF -i "$TMP/first.png" -vf format=yuv420p -c:v libx264 -preset veryfast -crf 14 "$TMP/c7.mp4"
STEP=$(echo "$DUR - $XF" | bc); FILTER=""; PREV="0:v"
for k in 1 2 3 4 5 6; do
  OFF=$(echo "$STEP * $k" | bc)
  FILTER+="[$PREV][$k:v]xfade=transition=fade:duration=$XF:offset=$OFF[v$k];"; PREV="v$k"
done
ffmpeg -v error -y $(for k in 1 2 3 4 5 6 7; do printf -- "-i %s " "$TMP/c$k.mp4"; done) \
  -filter_complex "${FILTER%;}" -map "[$PREV]" -an \
  -c:v libx264 -profile:v high -level 4.1 -pix_fmt yuv420p -preset slow -crf 25 -maxrate 3500k -bufsize 7000k -g 60 \
  -movflags +faststart "$OUT/hero-1080.mp4"
ffmpeg -v error -y -i "$OUT/hero-1080.mp4" -vf scale=1280:-2 -an -c:v libx264 -profile:v high -pix_fmt yuv420p -crf 28 -maxrate 1100k -bufsize 2200k -g 60 -movflags +faststart "$OUT/hero-720.mp4"
ffmpeg -v error -y -i "$TMP/first.png" -vf "scale=1280:-2" -q:v 4 "$OUT/hero-poster.jpg"
ffmpeg -v error -y -i "$TMP/first.png" -vf "scale=1280:-2" -quality 78 "$OUT/hero-poster.webp"
ffmpeg -v error -y -i "$TMP/first.png" -vf "scale=828:-2" -quality 78 "$OUT/hero-poster-mobile.webp"
ls -la "$OUT"
echo "Now run: npm run build"
