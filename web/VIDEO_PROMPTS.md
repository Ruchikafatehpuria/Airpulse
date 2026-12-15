# Hero video

**Current hero:** a 24 s edit of six real clips from Wikimedia Commons (sunrise, Chicago skyline at golden hour, thunderstorm,
monsoon rain, fog, smoke haze), built by `scripts/build-hero-real.sh` from `footage/originals/` into
`public/videos/`. Credits and licences: `public/videos/CREDITS.md`. No GIF or illustration is used.

To replace a scene (for example with licensed India Gate drone footage), put the new file in `footage/originals/`,
edit its line in the CLIPS list of `build-hero-real.sh`, update the caption in `src/components/HeroVideo.tsx`
and the credits, then run the script and `npm run build`.

The notes below cover other ways to source footage.

---

# Hero video: how it is made and how to upgrade it

The homepage hero plays `public/media/hero-delhi.mp4` (served at `/media/hero-delhi.mp4`), with
`public/media/hero-delhi-poster.webp` / `.jpg` as the fallback image.

## Current video

Built by `scripts/build-hero-video.sh` from the six clean frames of
*"Delhi Weather: Sun to Smog Animation.gif"*:

| # | Scene | Time in loop |
|---|-------|--------------|
| 1 | Sunrise over India Gate, blue sky | 0.0 s |
| 2 | Clouds gathering | 3.8 s |
| 3 | Thunderstorm with lightning flashes | 7.6 s |
| 4 | Monsoon downpour | 11.4 s |
| 5 | Dense winter fog | 15.2 s |
| 6 | Smog and haze | 19.0 s |

Slow camera drift on each still, 1.2 s crossfades, seamless 24 s loop, H.264 High profile,
1280×720, 30 fps, no audio, `faststart` for quick streaming, about 4 MB.
The satellite scan (radar sweep and scan line) is drawn in code on top of the video, so it stays sharp.

Frames 7–9 of the GIF were **left out on purpose**: they contain made-up readings
("AQI 287 Poor", "26 °C", "24–32 °C") that would contradict the live data shown on the page.

**Limitation:** the GIF is only 501×337 pixels, so the video is an upscale and looks soft on
large screens (the dark overlay and film grain hide most of it). For a truly premium look,
generate real footage with the prompts below.

## Upgrading to real footage (recommended)

**Fastest route: free real clips from Pexels (2 commands).**
1. Get a free API key at https://www.pexels.com/api/ (sign up, then "Your API key").
2. Run:
   ```bash
   cd web
   PEXELS_API_KEY=your_key node scripts/fetch-pexels-clips.mjs      # downloads 6 clips to web/footage/
   ./scripts/build-hero-from-clips.sh footage/1-sunrise.mp4 footage/2-clouds.mp4 footage/3-storm.mp4 \
       footage/4-rain.mp4 footage/5-fog.mp4 footage/6-smog.mp4
   npm run build
   ```
   Watch the downloaded clips first; to swap one, rerun with e.g. `SCENE_1="india gate sunrise"`.
   Credits are saved in `web/footage/CREDITS.md`.

**Your own or AI-generated clips:** put any six clips (at least 5 s each, in story order) through
`scripts/build-hero-from-clips.sh` the same way. It trims, crops to 1920×1080, crossfades and makes the loop seamless.

### Manual route

1. Generate the six clips below (Google Flow / Veo, Kling, Runway or similar), 16:9, 1080p or 4K, 5–6 s each.
2. Join them with crossfades (any video editor, or adapt step 3 of `build-hero-video.sh`),
   making the last clip fade back into the first frame so the loop is seamless.
3. Export **H.264 MP4, 1920×1080, 24–30 fps, no audio, about 4–8 Mbps**, then optimise:
   ```bash
   ffmpeg -i edit.mp4 -an -c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow -crf 23 \
     -movflags +faststart public/media/hero-delhi.mp4
   ffmpeg -i public/media/hero-delhi.mp4 -frames:v 1 -q:v 4 public/media/hero-delhi-poster.jpg
   ffmpeg -i public/media/hero-delhi.mp4 -frames:v 1 -quality 78 public/media/hero-delhi-poster.webp
   ```
4. If your scene lengths differ, update `STEP` and `SCENES` in `src/components/HeroVideo.tsx`
   (the scene captions follow the video time).
5. `npm run build`.

Free stock alternative: search Pexels or Pixabay videos for "Delhi skyline", "India Gate",
"monsoon rain city", "fog city morning", "smog city". Both allow free use; check each clip's licence.

### Prompts

Shared style (append to every prompt):
> Photorealistic cinematic footage, 16:9, 4K, shot on ARRI Alexa, 35mm lens, slow steady dolly-in,
> natural colour grade with deep blues, gentle film grain, no text, no logos, no people in close-up,
> no on-screen numbers or user interface, consistent camera position on India Gate and Rajpath, New Delhi.

1. **Sunrise.** Golden sunrise behind India Gate, New Delhi; clear deep-blue sky with scattered
   white cumulus clouds; warm light on the sandstone arch; long shadows across Rajpath; birds in the distance;
   the Delhi skyline soft in the haze.
2. **Clouds gathering.** Time-lapse of cumulus clouds building and drifting quickly over India Gate;
   sunlight dimming; cloud shadows sweeping across the lawns; the sky turning from blue to grey.
3. **Thunderstorm.** Dark, towering storm clouds over India Gate; forked lightning striking behind the
   skyline; wind bending the trees; the first heavy drops hitting the wet road; dramatic, moody lighting.
4. **Monsoon rain.** Heavy monsoon downpour at India Gate; sheets of rain lit by street lamps; reflections
   on the flooded road; car headlights moving slowly through the rain; mist rising from the ground.
5. **Winter fog.** Dense December fog swallowing India Gate at dawn; visibility under 100 metres; street
   lamps glowing as soft orbs; silhouettes of trees; cold, still blue-grey air.
6. **Smog.** Thick brown-orange winter smog over New Delhi; a pale sun disc barely visible; India Gate faded
   in the haze; distant chimneys and traffic; oppressive, low-visibility atmosphere.
7. **Satellite (optional, if you prefer real footage to the coded scan).** A weather satellite in low Earth
   orbit above northern India at night; city lights of the Delhi region below; a thin cyan scanning beam
   sweeping the atmosphere; Earth's limb glowing blue. No text, no data panels.
