#!/usr/bin/env bash
# Short seamless background loops for each page header, cut from the same real footage as the home hero.
# Each loop: L seconds, whose last F seconds crossfade into its own first frame (no visible jump).
# Output: public/videos/pages/<page>.mp4 (1920x816 band, ~1 MB) + <page>.webp poster.
set -euo pipefail
WEB="$(cd "$(dirname "$0")/.." && pwd)"; SRC="$WEB/footage/originals"; OUT="$WEB/public/videos/pages"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT; mkdir -p "$OUT"
GRADE="colorbalance=rs=-0.02:bs=0.03:rh=0.03:bh=-0.02,vibrance=intensity=0.18,curves=all='0/0 0.25/0.24 0.75/0.80 1/1'"
# page | source | start | loop length | fade | pre-crop ("-" = none) | band centre (0..1 of frame height) | exposure
PAGES=(
  "dashboard|1-sunrise-mam-tor.webm|12|8|1.5|-|0.42|eq=contrast=1.05:saturation=1.1"
  "map|2-aerial-chicago.webm|179|6|1.3|-|0.5|eq=contrast=1.06:saturation=1.12"
  "forecast|3-supercell-dusk.webm|12|8|1.5|-|0.58|eq=contrast=1.06:gamma=1.12:saturation=0.98"
  "analytics|5-fog-vetla.ogv|10|8|1.5|-|0.42|eq=contrast=1.1:saturation=1.12"
  "model|4-rain-window.webm|40|8|1.5|-|0.5|eq=contrast=1.25:gamma=0.62:saturation=0.85,colorbalance=rs=-0.12:bs=0.16:rm=-0.08:bm=0.12:rh=-0.06:bh=0.08,curves=all='0/0 0.5/0.44 1/0.86'"
  "health|6-smoke-calgary.webm|10|8|1.5|1600:900:40:120|0.6|eq=contrast=1.08:saturation=1.2"
  "alerts|7-dusk-clouds.webm|7|8|1.5|-|0.5|eq=contrast=1.06:saturation=1.15:gamma=1.05"
  "about|8-sunrise-mountains.webm|18|8|1.5|-|0.45|eq=contrast=1.06:saturation=1.15:gamma=1.04"
)
for row in "${PAGES[@]}"; do
  IFS='|' read -r page f ss L F crop c match <<<"$row"
  [[ -n "$ONLY" && "$page" != "$ONLY" ]] && continue
  pre=""; [[ "$crop" != "-" ]] && pre="crop=$crop,"
  y=$(python3 -c "print(max(0,min(264,round($c*1080-408))))")
  total=$(echo "$L + $F" | bc)
  ffmpeg -v error -y -ss "$ss" -i "$SRC/$f" -t "$total" -an \
    -vf "${pre}scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,crop=1920:816:0:$y,fps=30,$match,$GRADE,format=yuv420p" \
    -c:v libx264 -preset veryfast -crf 14 "$TMP/seg.mp4"
  # a = seg[F, F+L], b = seg[0, F]; fading a's end into b means the loop ends on seg[F] == a's first frame
  ffmpeg -v error -y -i "$TMP/seg.mp4" -filter_complex \
    "[0:v]split[x][y];[x]trim=start=$F:end=$total,setpts=PTS-STARTPTS[a];[y]trim=start=0:end=$F,setpts=PTS-STARTPTS[b];[a][b]xfade=transition=fade:duration=$F:offset=$(echo "$L - $F" | bc)[v]" \
    -map "[v]" -an -c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow -crf 29 -maxrate 1400k -bufsize 2800k -g 60 -movflags +faststart "$OUT/$page.mp4"
  ffmpeg -v error -y -i "$OUT/$page.mp4" -frames:v 1 -vf scale=1280:-2 -quality 74 "$OUT/$page.webp"
  echo "$page $(stat -f%z "$OUT/$page.mp4") bytes, $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/$page.mp4") s"
done
