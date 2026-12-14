# Pocket Instant 📷

An instant-film camera you can install on any phone. Shoot through a live, filtered viewfinder. Then watch your shot eject as a framed print and develop on screen.

It's a Progressive Web App: no app store and no build step, and it works offline. Photos never leave your device.

See **[PLAN.md](PLAN.md)** for the full design and feature plan.

## Features

- **3 film formats** with real print proportions: Mini (54×86 mm), Square (72×86 mm) and Wide (108×86 mm).
- **14 lens effects**: Standard, Vignette, Soft Focus, Fisheye, Kaleidoscope, Mirror, Partial Colour (red, yellow, green or blue), Light Leak, Zoom Blur, Tunnel and Close-up.
- **15 film effects**: Natural, Vivid, Monochrome, Noir, Sepia, Retro, Faded Green, Soft Magenta, Warm Tone, Cool Blue, Pale, Hi-Key, Cross-Process, Expired and Night.
- **8 shooting modes**: Auto, Hi-Key, Party (forced flash), Landscape, Macro, Selfie, Double Exposure and Bulb (hold for long exposure).
- **Flash** (Auto/On/Off) using the torch, a screen flash, or a flash look; **6 coloured flash gels**.
- **Lighten/darken dial**, **self-timer** (2 s/10 s), pinch-to-zoom, front/back camera, grid.
- **8 one-tap camera "bodies"**, e.g. Retro Analog, Party Cam, Lo-Fi Toy, Wide Explorer.
- **8-second videos** with all the same lenses, films and modes. Videos play as "living prints" inside the frame, with optional sound. **Save/Share** exports a framed video (MP4 or WebM) with your caption and date/time burned in.
- **21 print frames** and handwritten captions.
- **Date & time imprint**: Off / Date / Date & time, either as the retro orange imprint on the photo or printed on the border. You can preview it live in the viewfinder.
- **Eject and develop animation** with synthesised motor/shutter sounds and haptics.
- **Album** of photos and videos stored on the device (IndexedDB), with re-framing, re-captioning, **Share** (to Photos, WhatsApp, Instagram…), **Save** and **Delete**.
- **Fully offline once installed**: every file is cached by the service worker. The app asks the browser for persistent storage so your album isn't cleared automatically. Settings shows how much is saved and whether offline mode is ready.
- **Print from library**: run any existing photo through the lenses and films.
- **Film pack mode**: 10 shots per pack, just like the real thing.
- **7 camera-body colours**: Blush, Mint, Sky, Lilac, Lemon, Cloud and Charcoal.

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
css/app.css           Styles + camera colour themes
js/main.js            UI, shooting flow, print view, album, settings
js/renderer.js        WebGL shader: lenses, films, flash, double/bulb
js/presets.js         Formats, films, lenses, modes, gels, bodies, themes
js/print.js           Print composition: frames, caption, date imprint
js/camera.js          Camera access, flip, torch
js/album.js           IndexedDB storage
js/sound.js           WebAudio sounds
js/video.js           Video recording and framed video-print export
fonts/                Caveat handwriting font (SIL OFL)
icons/                App icons
```

## Notes

- The app is inspired by instant cameras in general. It doesn't use any manufacturer's brand or model names.
- Video uses `MediaRecorder` (iOS 14.3+, Android Chrome). Phones that support it record H.264 MP4; otherwise WebM.
- On iOS, each installed home-screen app has its own storage, separate from Safari, so prints taken in Safari don't appear in the installed app.
- The torch flash only works where the browser exposes it (mostly Android Chrome). Elsewhere you get a screen flash (front camera) or a simulated flash look.
