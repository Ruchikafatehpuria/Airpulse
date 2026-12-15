#!/usr/bin/env bash
# Builds the AIRPULSE hero from six REAL, freely licensed clips (see public/videos/CREDITS.md).
# Per clip: trim 5 s, crop/scale to 1920x1080, slow camera drift, exposure match, shared cinematic grade.
# Then 1.2 s crossfades, closing on clip 1's first frame so the 24 s loop is seamless.
# Outputs public/videos/hero-1080.mp4 (desktop), hero-720.mp4 (slow connections), hero-portrait.mp4 (phones), posters.
set -euo pipefail
WEB="$(cd "$(dirname "$0")/.." && pwd)"; SRC="$WEB/footage/originals"; OUT="$WEB/public/videos"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT; mkdir -p "$OUT"
FPS=30; DUR=5; XF=1.2
# name | start s | crop before scaling (w:h:x:y, or "-") | exposure/colour match
CLIPS=(
  "1-sunrise-mam-tor.webm|6|-|eq=contrast=1.04:saturation=1.05"
  "2-aerial-chicago.webm|181|-|eq=contrast=1.06:saturation=1.12"
  "3-supercell-dusk.webm|4|1600:900:160:110|eq=contrast=1.06:gamma=1.12:saturation=0.98"
  "4-rain-window.webm|20|-|eq=contrast=1.25:gamma=0.62:saturation=0.85,colorbalance=rs=-0.12:bs=0.16:rm=-0.08:bm=0.12:rh=-0.06:bh=0.08,curves=all='0/0 0.5/0.44 1/0.86'"
  "5-fog-vetla.ogv|2|-|eq=contrast=1.1:saturation=1.12"
  "9-orbit-earth.webm|280.4|3440:1935:200:112|eq=contrast=1.08:saturation=1.1"
)
# shared grade: clean and bright; slight teal/warm split, vibrance, gentle S-curve that lifts highlights
GRADE="colorbalance=rs=-0.02:bs=0.03:rh=0.03:bh=-0.02,vibrance=intensity=0.18,curves=all='0/0 0.25/0.24 0.75/0.80 1/1'"
i=0
for c in "${CLIPS[@]}"; do
  IFS='|' read -r f ss crop match <<<"$c"; i=$((i + 1))
  pre=""; [[ "$crop" != "-" ]] && pre="crop=$crop,"
  # scale to 104% and drift the 1920x1080 window across it (alternating direction) for a slow camera move
  dir=$(( i % 2 == 0 ? 1 : -1 ))
  drift="crop=1920:1080:x='(iw-ow)/2+$dir*(iw-ow)/2*(t/$DUR*2-1)':y='(ih-oh)/2'"
  ffmpeg -v error -y -ss "$ss" -i "$SRC/$f" -t $DUR -an \
    -vf "${pre}scale=2000:1125:force_original_aspect_ratio=increase:flags=lanczos,crop=2000:1125,fps=$FPS,$drift,$match,$GRADE,format=yuv420p" \
    -c:v libx264 -preset veryfast -crf 12 "$TMP/c$i.mp4"
done
ffmpeg -v error -y -i "$TMP/c1.mp4" -frames:v 1 "$TMP/first.png"
ffmpeg -v error -y -loop 1 -framerate $FPS -t $XF -i "$TMP/first.png" -vf format=yuv420p -c:v libx264 -preset veryfast -crf 12 "$TMP/c7.mp4"
F=""; P="0:v"
for k in 1 2 3 4 5 6; do OFF=$(echo "($DUR - $XF) * $k" | bc); F+="[$P][$k:v]xfade=transition=fade:duration=$XF:offset=$OFF[v$k];"; P="v$k"; done
ffmpeg -v error -y $(for k in 1 2 3 4 5 6 7; do printf -- "-i %s " "$TMP/c$k.mp4"; done) -filter_complex "${F%;}" -map "[$P]" -an \
  -c:v libx264 -preset slow -crf 12 "$TMP/master.mp4"
enc() { ffmpeg -v error -y -i "$TMP/master.mp4" -vf "scale=$1:-2:flags=lanczos" -an -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -preset slow -tune film -crf "$2" -maxrate "$3" -bufsize "$4" -g 60 -movflags +faststart "$OUT/$5"; }
enc 1920 23 3800k 7600k hero-1080.mp4
enc 1280 25 1500k 3000k hero-720.mp4
# portrait phones: centre 9:16 slice of the 1080p master, so nothing is upscaled from 720p
ffmpeg -v error -y -i "$TMP/master.mp4" -vf "crop=608:1080" -an -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -preset slow -tune film -crf 24 -maxrate 1900k -bufsize 3800k -g 60 -movflags +faststart "$OUT/hero-portrait.mp4"
ffmpeg -v error -y -i "$TMP/first.png" -vf "scale=1920:-2" -q:v 3 "$OUT/hero-poster.jpg"
ffmpeg -v error -y -i "$TMP/first.png" -vf "scale=1920:-2" -quality 80 "$OUT/hero-poster.webp"
ffmpeg -v error -y -i "$TMP/first.png" -vf "crop=608:1080" -quality 78 "$OUT/hero-poster-mobile.webp"
ls -la "$OUT"
