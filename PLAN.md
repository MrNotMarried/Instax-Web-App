# Pocket Instant: Plan

An installable web app (PWA) that turns a phone into an instant-film camera. You shoot through a live, filtered viewfinder. The photo then "ejects" as a framed print and develops on screen. Prints are saved to an on-device album.

> Naming note: the app is inspired by instant cameras in general. To stay clear of trademarks, it doesn't use any manufacturer's brand or model names. Film sizes are labelled by their physical dimensions (Mini 54×86, Square 72×86, Wide 108×86).

---

## 1. Goals

| Goal | How |
|---|---|
| Installs on any phone OS (iOS, Android, desktop) | A Progressive Web App: web manifest, service worker, iOS `apple-touch-icon`/standalone meta tags, and an install button that uses `beforeinstallprompt` on Android/Chrome |
| Works offline after the first visit | The service worker caches the whole app shell. Photos are stored in IndexedDB, so nothing is sent to a server |
| Feels like an instant camera | Real film-format proportions, a print-eject animation, a develop-from-grey animation, shutter and motor sounds, haptics, and an optional 10-shot film-pack counter |
| What you see is what you print | One WebGL shader renders the live viewfinder. The same shader renders the final capture at high resolution |
| No build step | Plain HTML, CSS and ES modules, so it can be hosted on any static HTTPS host (GitHub Pages, Netlify, Vercel) |

## 2. Feature set (a superset of what instant-camera lines offer)

### 2.1 Film formats (print geometry in mm)
| Format | Print | Image area | Borders (side / top / bottom) |
|---|---|---|---|
| Mini | 54 × 86 | 46 × 62 | 4 / 6 / 18 |
| Square | 72 × 86 | 62 × 62 | 5 / 7 / 17 |
| Wide | 108 × 86 | 99 × 62 | 4.5 / 6.5 / 17.5 |

### 2.2 Shooting controls
- **Brightness dial (lighten/darken)**: −2 … +2 in half steps.
- **Shooting modes**: Auto, Hi-Key (bright and airy), Indoor/Party (forced flash, warm), Landscape (crisper, more saturated), Macro/Close-up (1.6× crop with soft edge falloff), Selfie (front camera, mirror, soft light).
- **Double exposure**: shoot two frames, then screen-blend them. The first frame shows as a ghost in the viewfinder.
- **Bulb / long exposure**: hold the shutter (up to 10 s) to collect light trails with a "lighten" blend.
- **Flash**: Auto (measures scene brightness), On, Off. Uses the phone torch where available, a white screen flash for the front camera, and a flash "look" (bright centre, falloff).
- **Coloured flash gels**: none, red, orange, yellow, green, blue, purple.
- **Self-timer**: off, 2 s, 10 s, with an on-screen countdown.
- **Zoom**: pinch-to-zoom, digital, 1–4×.
- **Front/back camera** switch, mirror-selfie option, grid overlay.
- **Import from library**: run an existing photo through the same lens and film pipeline.

### 2.3 Lens effects (lens attachments and hybrid-camera lens effects)
Standard · Vignette · Soft Focus (glow) · Fisheye · Kaleidoscope · Mirror (symmetry) · Partial Colour (keeps red, yellow, green or blue; the rest goes mono) · Light Leak · Radial Zoom Blur · Tunnel · Close-up.

### 2.4 Film effects (colour styles)
Natural · Vivid · Monochrome · Noir (high-contrast mono) · Sepia · Retro · Faded Green · Soft Magenta · Warm Tone · Cool Blue · Pale · Hi-Key · Cross-Process · Expired · Night.

Any lens can be combined with any film: 11 × 15 = 165 combinations.

### 2.5 Camera "bodies" (one-tap presets)
Combinations that recreate the feel of different classes of instant camera: Everyday Auto, Retro Analog (date stamp, vignette), Hybrid Lab (all effects unlocked), Party Cam, Selfie Cam, Mono Classic, Wide Explorer, Lo-Fi Toy.

### 2.5b Video (8 s)
- Same lens, film and mode pipeline: the WebGL viewfinder is copied each frame into a recording canvas and captured with `MediaRecorder` (H.264 MP4 when supported, otherwise WebM).
- Optional microphone sound, torch while recording when the flash is on, a progress ring on the shutter, and auto-stop at 8 s.
- "Living print": the clip loops behind a frame overlay that has a transparent window.
- Export: the clip is replayed under the frame, caption and date overlay and re-recorded, giving a shareable framed video.

### 2.6 Print and frames
- 20 frame designs: solid colours, pastels, black, kraft, stripes, polka dots, gingham, rainbow, sunset, starry night, confetti, hearts, holographic, marble, film strip and airmail.
- A handwritten-style caption on the bottom border.
- Date & time imprint: Off / Date / Date & time, as the retro orange imprint on the photo or as text printed on the border. Shown live in the viewfinder.
- Slightly rounded image corners and paper grain.
- **Develop animation**: the print slides out of the slot with a motor sound, then develops from milky grey to full colour. Speeds: Instant (2 s), Quick (8 s) or Realistic (90 s). Shaking the phone triggers a playful tip.

### 2.7 Album
- IndexedDB storage of the processed photo or video clip and its frame settings, so you can re-frame or re-caption a print later.
- `navigator.storage.persist()` protects the album from automatic eviction. Settings shows the item count, the storage used and offline status.
- A grid of prints with a slight random tilt. The viewer offers **Share** (Web Share with files, which goes to Photos/WhatsApp/Instagram), **Download**, **Edit frame/caption** and **Delete**.

### 2.8 Settings
Default format, film-pack mode (10 shots, then "load a new pack"), develop speed, sounds, haptics, mirror selfies, grid, default date stamp, camera body colour theme (Blush, Mint, Sky, Lilac, Lemon, Charcoal, Cloud) and install help.

## 3. Architecture

```
index.html              App shell (viewfinder, controls, sheets, print view, album)
manifest.webmanifest    PWA manifest
sw.js                   Service worker (cache-first app shell, versioned)
css/app.css             UI styles and body-colour themes
js/main.js              App state and UI wiring
js/camera.js            getUserMedia, camera flip, torch, zoom
js/renderer.js          WebGL uber-shader: crop/zoom → lens geometry → double/bulb blend → colour pipeline → grain
js/presets.js           Formats, films, lenses, modes, bodies, frames metadata
js/print.js             Print composition (frames, caption, date stamp) on Canvas 2D
js/album.js             IndexedDB persistence
js/sound.js             WebAudio-synthesised shutter click and motor whir
icons/                  App icons (SVG source + PNG renders)
```

**Render pipeline**
1. The source texture is a video frame, an imported image, or the bulb accumulation canvas.
2. A crop rectangle in texture coordinates applies cover-fit to the film aspect, then zoom, then the macro crop.
3. Lens geometry (fisheye, kaleidoscope, mirror, tunnel) remaps the UVs.
4. The shader samples with optional blur kernels (soft focus, radial zoom) and screen-blends the double-exposure frame.
5. The colour pipeline runs exposure → white balance → contrast → saturation → split toning → fade → sepia/mono → partial colour → flash falloff and gel → light leak → vignette → grain.
6. **Capture**: the shader renders into a framebuffer at print resolution (16 px/mm, so the Mini image is 736×992). `readPixels` copies it into a canvas, which is saved as a JPEG blob.

## 4. Platform notes
- Camera access needs HTTPS (or localhost).
- On iOS, the camera works in Safari and in home-screen apps. The `<video>` element needs `playsinline` and `muted`.
- Torch is only available on some Android Chrome devices. Elsewhere the app falls back to a flash look, and to a screen flash on the front camera.
- iOS doesn't support `beforeinstallprompt`, so the app shows "Share → Add to Home Screen" instructions instead.
- Web Share with files is supported on iOS 15+ and Android Chrome. Elsewhere the app falls back to a download.

## 5. Milestones
1. Plan (this document).
2. App shell, PWA manifest, service worker and icons.
3. Camera and WebGL renderer with all lenses and films; live preview.
4. Shooting modes: flash, timer, double exposure, bulb, macro, zoom, import.
5. Print composition, frames and the eject/develop animation.
6. Album (IndexedDB), share/download and re-framing.
7. Settings, themes and film-pack counter.
8. Test in headless Chromium with a fake camera; check layout at phone size; commit.
9. Deploy to an HTTPS static host (GitHub Pages or Netlify).

## 6. Hybrid-camera redesign (v3)

The UI is rebuilt as the back of a retro rangefinder-style hybrid instant camera.

| Part | Design |
|---|---|
| Body | Brushed satin-silver plates (`#D6D8DC`, linear metallic sheen and brushed lines) framing a pebbled leatherette grip (`#18181B`, layered SVG `feTurbulence` grain). The grip colour is selectable |
| Screen | Recessed 3.5:4 LCD in a glossy black bezel (`#0D0D0F`). It shows white/amber OSD text (`LENS: …`, `FILM: …`, `DEGREE: …%`, the remaining-shots counter) and touch readouts for flash, timer, format, photo/video and flip |
| Dials | Knurled aluminium wheels (conic knurl, brushed face, fixed sheen) with a red `#E63946` index tick. Drag to turn with a click at each detent; tap for a list; wheel and arrow keys also work. The lens dial has an outer **degree ring** (amber arc, 0–100 %) |
| Buttons | MENU/OK, ↶ **C** (reset both dials to Normal), ▶ album, + import, a knurled brightness thumbwheel and a chrome shutter |
| Print lever | Each shot is saved, reviewed on the LCD, and printed when the silver lever is pulled. The lever swings 45°. Auto-print is optional |
| Layout | Portrait: vertical camera back, dials and shutter on the bottom plate under the thumbs. Landscape: rangefinder layout with the screen left and the dial/shutter cluster right |

Effects:

- Lens dial: 15 effects (the union of both hybrid-camera lens sets) plus 8 extras. Every effect scales with the degree (`u_deg` in the shader). Double Exposure and Half-Frame are two-shot lenses (`u_two`).
- Film dial: 10 colour profiles (Normal, Vivid, Pale, Canvas, Monochrome, Sepia, Yellow, Red, Blue, Retro) plus 9 extras.
- 6 film styles change the print layout: Normal, Cinematic, Date Stamp, Collodion, Contact Sheet and Film Strip. They also apply to video prints.
- The date imprint is a seven-segment LCD in 4 formats; the Date Stamp style uses a typewriter border date.

Upgrades from v2 migrate stored settings (`natural` → `normal`, `standard` → `normal`, the double-exposure mode → the double-exposure lens).
