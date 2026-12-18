# Home-screen background video

`backdrop.mp4` plays muted and looping behind the home screen, under a pale veil so the buttons stay readable.
`backdrop-poster.jpg` is its first frame: shown while the clip loads, and instead of it when the phone asks to
reduce motion, data saver is on, or the player switched "الخلفية المتحركة" off in الإعدادات.

The clip that ships is drawn from the game's own map by `scripts/backdrop/render.py` (a slow drift over the world while
lands change hands, clouds pass, ships sail). It loops seamlessly. To redraw it: edit `scripts/backdrop/scene.html`,
then run `python3 scripts/backdrop/render.py` (needs Python + Playwright + ffmpeg).

## Using a Higgsfield clip instead

1. Make a vertical **9:16**, **8 to 12 second**, **silent** clip. Prompt to start from:

   > Top-down aerial drift over a stylized flat-colour world map in a bright sticker illustration style: continents in
   > red, green, blue and yellow with thick navy outlines and a soft drop shadow, on a light-blue sea with small white
   > wave marks. Territories flip colour one by one with a quick white flash. Tiny castles with waving flags, small
   > sailing ships, soft white clouds drifting past. Slow gentle camera drift, bright daylight, cheerful, no text, no
   > people, no logos. Seamless loop.

   For a loop with no jump, give the model the same picture as first and last frame (a model that accepts both
   `start_image` and `end_image`, such as Seedance 2.5 in reference mode). Turn audio off. Photorealistic output
   clashes with the flat artwork of the game, so keep "flat colour, sticker style" in the prompt.
2. Shrink it for phones (about 540 px wide, under 2 MB) and replace the two files:

   ```bash
   ffmpeg -i higgsfield.mp4 -vf "scale=540:-2,fps=24" -c:v libx264 -profile:v main -crf 28 \
          -pix_fmt yuv420p -movflags +faststart -an assets/video/backdrop.mp4
   ffmpeg -i assets/video/backdrop.mp4 -frames:v 1 -q:v 4 assets/video/backdrop-poster.jpg
   ```
3. Rebuild the web version and the apps. Nothing else changes.

## Refining the app icon with Higgsfield

Give `assets/icon.png` to an image model as the reference, with a prompt like:

> Refine this app icon into a polished high-resolution sticker-style illustration: three crenellated castle towers
> (green, blue and a taller red one with a yellow flag) on a yellow island, thick navy outlines, soft drop shadow, light
> blue sea with white wave marks. Keep the composition and colours. Square 1024x1024, no text.

Save the result over `assets/icon.png` and `assets/splash-icon.png` (keep the transparent versions
`android-icon-foreground.png` and `android-icon-monochrome.png` as they are, or redo them from a cut-out).
