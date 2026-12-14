# Pocket Instant 📷

An instant-film camera you can install on any phone. Shoot through a live, filtered viewfinder. Then watch your shot eject as a framed print and develop on screen.

It's a Progressive Web App: no app store and no build step, and it works offline. Photos never leave your device.

See **[PLAN.md](PLAN.md)** for the full design and feature plan.

## The camera

The whole screen is a camera back you hold in your hands:

- **Two-tone body**: brushed satin-silver top and bottom plates around a pebbled leatherette grip (7 grip colours).
- **Recessed 3.5:4 screen** in a glossy black bezel, with an on-screen display: `LENS: FISHEYE · FILM: RETRO · DEGREE: 75%` plus the remaining-shots counter. Tap the flash, timer, format, photo/video and camera-flip readouts to change them.
- **Knurled LENS and FILM dials** with a red index tick. Drag them round to turn them (they click through each position), scroll them, use the arrow keys, or tap them for a list.
- **Degree ring** around the lens dial: turn it to set how strong the current lens effect is (0–100 %).
- **MENU/OK** opens shooting modes, film styles, brightness, flash gels and camera presets. **C** snaps both dials back to Normal. **▶** opens the album. **+** prints a photo from your library.
- **Thumbwheel** on the right edge sets brightness (−2 to +2).
- **Chrome shutter**, and a **PRINT lever**. After a shot, the photo is saved and shown on the screen. Pull the lever (it swings 45°) to print it. Or turn on "Print right after each shot" in Settings.
- **Portrait phones** get the vertical camera back with the dials under your thumbs. **Landscape / tablet / desktop** get the classic rangefinder layout: screen on the left, dials and shutter on the right.

## Features

- **3 film formats** with real print proportions: Mini (54×86 mm), Square (72×86 mm) and Wide (108×86 mm).
- **15 lens effects** on the dial: Normal, Vignette, Soft Focus, Soft Glow, Blur, Monochrome Blur, Fisheye, Color Shift, Color Gradient, Light Leak, Light Prism, Beam Flare, Mirror, Double Exposure and Half-Frame. All 15 react to the degree ring. There are **8 more** after them: Kaleidoscope, Partial Red/Yellow/Green/Blue, Zoom Blur, Tunnel and Close-up.
- **10 film effects** on the dial: Normal, Vivid, Pale, Canvas, Monochrome, Sepia, Yellow, Red, Blue and Retro. There are **9 more** after them: Noir, Faded Green, Soft Magenta, Warm Tone, Cool Blue, Hi-Key, Cross-Process, Expired and Night.
- **6 film styles** (print layouts): Normal, Cinematic (letterbox with subtitle-style caption), Date Stamp (typewriter date on the border), Collodion (wet-plate silver tone with poured edges), Contact Sheet (film rebate with neighbouring frames) and Film Strip (sprocket holes). You can change the style of any print afterwards.
- **Double Exposure and Half-Frame** take two shots. You can switch cameras between them.
- **7 shooting modes**: Auto, Hi-Key, Party (forced flash), Landscape, Macro, Selfie and Bulb (hold for a long exposure).
- **Flash** (Auto/On/Off) using the torch, a screen flash, or a flash look; **6 coloured flash gels**.
- **Self-timer** (2 s/10 s), pinch-to-zoom on the screen, front/back camera, grid.
- **9 one-tap camera presets**, e.g. Retro Analog, Cinema, Tintype, Darkroom, Lo-Fi Toy and Wide Explorer.
- **8-second videos** with the same lenses, films and styles. Videos play as "living prints" inside the frame, with optional sound. **Save/Share** exports a framed video (MP4 or WebM) with your caption and date/time burned in.
- **22 print frames** and handwritten captions.
- **Date & time imprint**: Off / Date / Date & time. It appears either as an orange seven-segment LCD imprint on the photo or printed on the border. Formats: `'26 12 14`, `2026. 12. 14`, `14. 12. 2026` or `12. 14. 2026`. You can preview it live on the screen.
- **Eject and develop animation** with synthesised motor/shutter sounds and haptics.
- **Album** of photos and videos stored on the device (IndexedDB), with re-styling, re-framing, re-captioning, **Share** (to Photos, WhatsApp, Instagram…), **Save** and **Delete**.
- **Fully offline once installed**: every file is cached by the service worker. The app asks the browser for persistent storage so your album isn't cleared automatically. Settings shows how much is saved and whether offline mode is ready.
- **Film pack mode**: 10 shots per pack, just like the real thing.

Keyboard (desktop): Space = shutter, P = print lever, C = reset dials, M = menu.

## Run locally

Any static file server works. The camera needs `https://` or `localhost`.

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

To try it on your phone over your local network, you need HTTPS. Two options:
- a tunnel such as `npx localtunnel --port 8080` or `cloudflared tunnel --url http://localhost:8080`
- deploy it (below).

## Deploy (free, HTTPS)

- **GitHub Pages**: Settings → Pages → Deploy from branch → pick the branch, root folder.
- **Netlify / Vercel / Cloudflare Pages**: point them at this repo. There's no build command; the publish directory is `/`.

After deploying, bump `VERSION` in `sw.js` whenever you change files, so phones pick up the update.

## Install on a phone

- **iPhone / iPad**: open the site in **Safari** → Share → **Add to Home Screen**.
- **Android**: open in Chrome → tap **Install app** in Settings, or use the browser menu ⋮ → **Install app**.

## Project layout

```
index.html            App shell
manifest.webmanifest  PWA manifest
sw.js                 Offline service worker
css/app.css           Camera body, dials, screen, sheets, themes
js/main.js            Dials, lever, shooting flow, print view, album, settings
js/renderer.js        WebGL shader: lenses (with degree), films, flash, double/half/bulb
js/presets.js         Formats, films, lenses, styles, modes, gels, presets, themes
js/print.js           Print composition: frames, film styles, caption, LCD date imprint
js/camera.js          Camera access, flip, torch
js/album.js           IndexedDB storage
js/sound.js           WebAudio sounds
js/video.js           Video recording and framed video-print export
fonts/                Caveat handwriting font (SIL OFL)
icons/                App icons
```

## Notes

- The app is inspired by hybrid instant cameras in general. It doesn't use any manufacturer's brand, logo or model names.
- Video uses `MediaRecorder` (iOS 14.3+, Android Chrome). Phones that support it record H.264 MP4; otherwise WebM.
- On iOS, each installed home-screen app has its own storage, separate from Safari, so prints taken in Safari don't appear in the installed app.
- The torch flash only works where the browser exposes it (mostly Android Chrome). Elsewhere you get a screen flash (front camera) or a simulated flash look.
