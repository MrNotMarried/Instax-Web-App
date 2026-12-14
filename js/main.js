import {
  FORMATS, FORMAT_ORDER, PX_PER_MM, FILM_BASE, FILMS, LENSES, STYLES, MODES, GELS, BODIES, THEMES, DEVELOP_SPEEDS, byId,
  VIDEO_MAX_SECONDS, STAMP_MODES, STAMP_POSITIONS, STAMP_FORMATS, DEFAULT_STAMP_FORMAT, DEFAULT_DEGREE,
} from './presets.js';
import { Renderer, cropFor } from './renderer.js';
import { Camera } from './camera.js';
import {
  composePrint, geometry, photoWindow, photoWindowFrac, FRAMES, canvasToBlob, printToBlob, ensureFonts, captionFontName, setCaptionFont, formatStamp, stampOf,
} from './print.js';
import { ClipRecorder, renderVideoPrint, videoSupported, extFor } from './video.js';
import { album } from './album.js';
import { sound, unlockAudio, playShutter, playMotor, playBeep, playClick } from './sound.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mod = (a, n) => ((a % n) + n) % n;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const has = (list, id) => list.some((x) => x.id === id);

// ---------------- State ----------------
const DEFAULTS = {
  format: 'mini', film: 'normal', lens: 'normal', degrees: {}, mode: 'auto', flash: 'auto', gel: 'none',
  timer: 0, exposure: 0, frame: 'classic', style: 'normal', stamp: 'datetime', stampPos: 'photo', stampFmt: DEFAULT_STAMP_FORMAT,
  body: 'everyday', theme: 'black', develop: 'quick', pack: false, packLeft: 10, mirror: true, grid: false,
  sound: true, haptic: true, facing: 'environment', capture: 'photo', videoSound: true, autoPrint: false,
};
const state = Object.assign({}, DEFAULTS, (() => { try { return JSON.parse(localStorage.getItem('pocket-instant') || '{}'); } catch { return {}; } })());
// Migrations from earlier versions.
if ('dateStamp' in state) { if (state.dateStamp) state.stamp = 'date'; delete state.dateStamp; }
if (state.mode === 'double') { state.lens = 'double'; state.mode = 'auto'; }
if (state.film === 'natural' || !has(FILMS, state.film)) state.film = 'normal';
if (state.lens === 'standard' || !has(LENSES, state.lens)) state.lens = 'normal';
if (!has(MODES, state.mode)) state.mode = 'auto';
if (!has(THEMES, state.theme)) state.theme = 'black';
if (!has(STYLES, state.style)) state.style = 'normal';
// Earlier versions persisted the old default even before stamps were enabled.
if (!has(STAMP_FORMATS, state.stampFmt) || (!state.stampFormatVersion && state.stampFmt === 'yy')) {
  state.stampFmt = DEFAULT_STAMP_FORMAT;
}
// Older installs saved "off" on first launch. Upgrade that default only once.
if ((state.stampFormatVersion ?? 0) < 3 && state.body === 'everyday' &&
    state.stamp === 'off' && state.stampPos === 'photo' && state.stampFmt === DEFAULT_STAMP_FORMAT) {
  state.stamp = DEFAULTS.stamp;
}
state.stampFormatVersion = 3;
if (!state.degrees || typeof state.degrees !== 'object') state.degrees = {};
if (!FORMATS[state.format]) state.format = 'mini';
delete state.tab;
delete state.halfLayout;
const save = () => { try { localStorage.setItem('pocket-instant', JSON.stringify(state)); } catch {} };
save();
sound.enabled = state.sound;

// ---------------- Runtime ----------------
const video = $('video');
const viewCanvas = $('view');
let renderer = null;
const camera = new Camera(video);
let sourceKind = 'none';        // 'camera' | 'image' | 'none'
let importCanvas = null;
let uploadedSrc = null;
let zoom = 1;
let busy = false;
let firstShot = null;           // first exposure for double exposure / half-frame
let bulb = null;                // long-exposure accumulator
let sessionSeed = Math.random();
let sample = false;
let startingCamera = false;
let previewDirty = true;
let clip = null;                // active video recording
let pending = null;             // last shot, waiting for the print lever
let shotsLeft = null;           // free storage, in shots
let lensDial = null, filmDial = null;
const OVERLAY_PX = 12;          // px/mm for video-print frames
const COLLODION_CSS = 'grayscale(1) sepia(.45) contrast(1.2) brightness(.95)';

// ---------------- Helpers ----------------
function toast(msg, ms = 2400) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
function haptic(p) { if (state.haptic && navigator.vibrate) try { navigator.vibrate(p); } catch {} }
function blink(strength = 0.7) {
  const f = $('flashOverlay');
  f.style.opacity = String(strength);
  f.classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => { f.classList.remove('on'); f.style.opacity = ''; }));
}

const fmt = () => FORMATS[state.format] || FORMATS.mini;
const imgAspect = () => fmt().img[0] / fmt().img[1];
const mode = () => byId(MODES, state.mode);
const lens = () => byId(LENSES, state.lens);
const film = () => byId(FILMS, state.film);
const degree = (id = state.lens) => clamp(state.degrees[id] ?? DEFAULT_DEGREE, 0, 1);
// Double exposure (1) and half-frame (2) take two shots; videos ignore them.
const twoKind = () => (state.capture === 'photo' ? lens().two || 0 : 0);

function effectiveZoom(id = state.lens) {
  return zoom * (mode().zoom || 1) * (id === 'closeup' ? 1 + 0.45 * degree(id) : 1);
}
function currentSource() {
  if (bulb) return bulb.canvas;
  if (sourceKind === 'camera') return video;
  if (sourceKind === 'image') return importCanvas;
  return null;
}
function srcDims(src) {
  if (!src) return [0, 0];
  if (src instanceof HTMLVideoElement) return [src.videoWidth, src.videoHeight];
  return [src.width, src.height];
}
function isMirrored() {
  return sourceKind === 'camera' && camera.facing === 'user' && state.mirror;
}

function buildParams(extra = {}, l = lens(), stock = film()) {
  const m = mode();
  if (state.capture === 'video' && l.two) l = LENSES[0];
  const deg = degree(l.id);
  const p = { ...FILM_BASE, ...stock.p };
  p.shadow = [...p.shadow]; p.highlight = [...p.highlight];
  const a = m.adj || {};
  p.exposure += (a.exposure || 0) + state.exposure * 0.4;
  p.contrast *= a.contrast || 1;
  p.saturation *= a.saturation || 1;
  p.temp += a.temp || 0;
  p.fade += a.fade || 0;
  p.vignette += a.vignette || 0;
  p.deg = deg;
  if (l.id === 'vignette') p.vignette += 0.2 + 0.9 * deg;
  if (l.id === 'leak') p.leak = 1.25 * deg;
  if (l.hue !== undefined) p.partialHue = l.hue;
  p.lens = l.id;
  p.seed = sessionSeed;
  p.two = l.two || 0;

  // Each half spans the full print width and half its height.
  const aspect = p.two === 2 ? imgAspect() * 2 : imgAspect();
  const [sw, sh] = srcDims(currentSource());
  p.crop = cropFor(sw, sh, aspect, effectiveZoom(l.id));
  p.mirror = isMirrored();
  if (p.two && firstShot && l.id === state.lens) {
    p.hasB = true;
    p.cropB = cropFor(firstShot.w, firstShot.h, aspect, firstShot.zoom);
    p.mirrorB = firstShot.mirror;
    p.ghost = 0.6;
  }
  return Object.assign(p, extra);
}

// ---------------- Screen ----------------
function fitFinder() {
  const area = $('screenArea');
  const aw = area.clientWidth, ah = area.clientHeight;
  previewDirty = true;
  const R = 0.76;
  let bw = Math.min(aw, ah * R), bh = bw / R;
  bw = Math.floor(bw); bh = Math.floor(bh);
  const bezel = $('bezel');
  bezel.style.width = bw + 'px';
  bezel.style.height = bh + 'px';
  const pad = parseFloat(getComputedStyle(bezel).paddingLeft) || 0;
  const lw = bw - 2 * pad, lh = bh - 2 * pad;
  const lcd = $('lcd');
  lcd.classList.toggle('narrow', lw < 300);
  lcd.classList.toggle('compact', lw < 245);
  const ar = imgAspect();
  let w = lw, h = lw / ar;
  if (h > lh) { h = lh; w = lh * ar; }
  w = Math.max(60, Math.floor(w)); h = Math.max(60, Math.floor(h));
  const finder = $('finder');
  finder.style.width = w + 'px';
  finder.style.height = h + 'px';
  finder.style.setProperty('--stamp-fs', Math.max(9, Math.min(20, w * 0.05)).toFixed(1) + 'px');
  let dpr = sourceKind === 'image' ? 2 : Math.min(window.devicePixelRatio || 1, 2);
  const maxPixels = 1.3e6;
  if (w * h * dpr * dpr > maxPixels) dpr = Math.sqrt(maxPixels / (w * h));
  viewCanvas.width = Math.round(w * dpr);
  viewCanvas.height = Math.round(h * dpr);
}

function loop() {
  requestAnimationFrame(loop);
  if (!renderer || document.hidden) return;
  const src = currentSource();
  if (!src) return;
  if (src === video && (video.readyState < 2 || !video.videoWidth)) return;
  // A static negative only needs another pass after a control or size change.
  if (src === importCanvas && src === uploadedSrc && !previewDirty) return;
  if (bulb) accumulateBulb();
  if (src === video || src !== uploadedSrc || bulb) {
    if (!renderer.uploadSource(src)) return;
    uploadedSrc = src;
  }
  renderer.draw(buildParams());
  previewDirty = false;
  if (clip && !clip.stopping) clipFrame();
}

// ---------------- Camera ----------------
function showFinderMsg(text, showEnable = true) {
  $('finderMsgText').textContent = text;
  $('btnEnableCam').hidden = !showEnable;
  $('finderMsg').hidden = false;
}

async function startCamera(facing = state.facing) {
  if (startingCamera || busy || clip) return false;
  startingCamera = true;
  const previous = importCanvas;
  try {
    if (!Camera.supported()) throw new Error('Camera unavailable');
    await camera.start(facing);
    if (document.hidden || previous !== importCanvas) {
      camera.stop();
      return false;
    }
    if (sourceKind === 'image') {
      zoom = 1;
      if (twoKind() !== 2) firstShot = null;
      hideReview();
    }
    sourceKind = 'camera';
    fitFinder();
    importCanvas = null;
    sample = false;
    uploadedSrc = null;
    state.facing = camera.facing;
    save();
    $('finderMsg').hidden = true;
    updateUI();
    return true;
  } catch (e) {
    camera.stop();
    const denied = ['NotAllowedError', 'SecurityError'].includes(e.name);
    const message = !window.isSecureContext ? 'Use HTTPS to enable the camera.'
      : denied ? 'Allow camera access in your browser settings, then try again.'
      : 'Camera unavailable. You can still import a photo.';
    if (importCanvas) toast(message, 3500);
    else {
      sourceKind = 'none';
      await loadSample();
      if (!importCanvas) showFinderMsg(message);
    }
    return false;
  } finally {
    startingCamera = false;
  }
}

async function loadSample() {
  try {
    const response = await fetch('sample.webp');
    if (!response.ok) throw new Error('Sample unavailable');
    await importFile(await response.blob(), true);
  } catch {
    if (!currentSource()) showFinderMsg('Use your camera or choose a photo.');
  }
}

function sceneBrightness() {
  const src = currentSource();
  if (!src) return 0.5;
  const c = sceneBrightness.c || (sceneBrightness.c = Object.assign(document.createElement('canvas'), { width: 24, height: 24 }));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  try {
    ctx.drawImage(src, 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return s / (d.length / 4) / 255;
  } catch { return 0.5; }
}

function resolvedFlash() {
  return mode().flash || state.flash;
}

// Fire the flash. Returns its strength (0 = no flash) and a function that turns it off.
async function fireFlash() {
  const f = resolvedFlash();
  const fire = f === 'on' || (f === 'auto' && sceneBrightness() < 0.3);
  if (!fire) return { power: 0, off: async () => {} };
  if (sourceKind === 'camera' && camera.facing === 'user') {
    const ov = $('flashOverlay');
    const gel = byId(GELS, state.gel);
    ov.style.background = gel.id === 'none' ? '#fff' : gel.css;
    ov.style.opacity = '1';
    ov.classList.add('on');
    await wait(260);
    return { power: 1, off: async () => { ov.classList.remove('on'); ov.style.opacity = ''; setTimeout(() => { ov.style.background = ''; }, 300); } };
  }
  if (sourceKind === 'camera' && camera.hasTorch) {
    await camera.setTorch(true);
    await wait(380);
    return { power: 1, off: async () => { await camera.setTorch(false); } };
  }
  return { power: 1, off: async () => { blink(0.9); } };
}

// ---------------- Capture ----------------
function renderCapture(extra = {}) {
  const f = fmt();
  const w = Math.round(f.img[0] * PX_PER_MM), h = Math.round(f.img[1] * PX_PER_MM);
  const src = currentSource();
  renderer.uploadSource(src);
  uploadedSrc = src;
  const p = buildParams(extra);
  if (p.hasB) p.ghost = 1;
  p.gel = byId(GELS, state.gel).rgb;
  return renderer.capture(p, w, h);
}

async function countdown(sec) {
  const el = $('countdown');
  el.hidden = false;
  for (let i = sec; i > 0; i--) {
    el.textContent = i;
    el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
    playBeep(i <= 2);
    haptic(15);
    await wait(1000);
  }
  el.hidden = true;
}

function hasSource() {
  const s = currentSource();
  if (!s) return false;
  if (s === video) return video.readyState >= 2 && video.videoWidth > 0;
  return true;
}

function checkPack() {
  if (state.pack && state.packLeft <= 0) { openPack(); return false; }
  return true;
}

async function shoot() {
  if (busy || bulb) return;
  hideReview();
  if (!hasSource()) { toast('Start the camera or import a photo first'); return; }
  if (!checkPack()) return;
  busy = true;
  $('btnShutter').classList.add('busy');
  try {
    if (state.timer && sourceKind === 'camera') await countdown(state.timer);
    if (twoKind() && !firstShot) {
      takeFirstExposure();
      return;
    }
    const flash = await fireFlash();
    playShutter();
    haptic(35);
    const photo = renderCapture({ flash: flash.power });
    await flash.off();
    if (!flash.power) blink(0.55);
    firstShot = null;
    await finishShot(photo);
  } catch (e) {
    console.error(e);
    toast('Something went wrong taking that photo');
  } finally {
    busy = false;
    $('btnShutter').classList.remove('busy');
    updateUI();
  }
}

function takeFirstExposure() {
  const src = currentSource();
  const [w, h] = srcDims(src);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0, w, h);
  firstShot = { canvas: c, w, h, zoom: effectiveZoom(), mirror: isMirrored() };
  renderer.uploadSecond(c);
  playShutter();
  haptic(25);
  blink(0.5);
  toast(twoKind() === 2 ? 'Top half captured. Frame the bottom half' : 'First exposure done. Now frame the second shot');
  updateUI();
}

// ---- Bulb (long exposure) ----
function startBulb() {
  if (busy || bulb) return;
  hideReview();
  if (sourceKind !== 'camera' || !hasSource()) { toast('Bulb mode needs the camera'); return; }
  if (!checkPack()) return;
  busy = true;
  const [w, h] = srcDims(video);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(video, 0, 0, w, h);
  bulb = { canvas: c, ctx, w, h, start: performance.now() };
  $('bulbMeter').hidden = false;
  playClick();
  haptic(20);
}
function accumulateBulb() {
  const b = bulb;
  if (video.readyState >= 2) {
    b.ctx.globalCompositeOperation = 'lighten';
    b.ctx.drawImage(video, 0, 0, b.w, b.h);
  }
  const t = (performance.now() - b.start) / 10000;
  $('bulbMeter').firstElementChild.style.width = clamp(t * 100, 0, 100) + '%';
  if (t >= 1) finishBulb();
}
async function finishBulb() {
  if (!bulb) return;
  const elapsed = performance.now() - bulb.start;
  $('bulbMeter').hidden = true;
  if (elapsed < 120) {
    // A quick tap: treat as a normal shot.
    bulb = null; busy = false; uploadedSrc = null;
    return shoot();
  }
  try {
    playShutter();
    haptic(35);
    if (twoKind() && !firstShot) {
      takeFirstExposure();
      bulb = null;
      uploadedSrc = null;
      return;
    }
    const photo = renderCapture();
    bulb = null;
    uploadedSrc = null;
    firstShot = null;
    await finishShot(photo);
  } catch (e) {
    console.error(e);
    toast('Something went wrong with that exposure');
  } finally {
    bulb = null;
    busy = false;
    updateUI();
  }
}

function newRecord(type, created, photoBlob) {
  return {
    type, created, format: state.format, film: state.film, lens: state.lens, deg: degree(), mode: state.mode,
    frame: state.frame, style: state.style, caption: '', stamp: state.stamp, stampPos: state.stampPos, stampFmt: state.stampFmt,
    seed: (Math.random() * 1e9) | 0, photo: photoBlob,
  };
}

// Saved to the album straight away; printing happens with the lever (or right away with auto-print).
async function storeShot(rec, photo) {
  const printCanvas = await composePrint({ ...rec, photo, date: rec.created });
  rec.print = await printToBlob(printCanvas);
  try { rec.id = await album.add(rec); } catch (e) { console.warn('Album save failed', e); toast('Couldn\'t save to the album (storage full?)'); }
  if (state.pack) { state.packLeft = Math.max(0, state.packLeft - 1); save(); }
  sessionSeed = Math.random();
  refreshAlbumButton();
  requestPersistence();
  updateShotsLeft();
  if (state.autoPrint) {
    pending = null;
    await openPrint(rec, { photo, printCanvas, animate: true });
  } else {
    pending = { rec, photo, printCanvas };
    showReview(photo);
    updateUI();
  }
}

async function finishShot(photoCanvas) {
  const created = Date.now();
  const photoBlob = await canvasToBlob(photoCanvas, 'image/jpeg', 0.93);
  await storeShot(newRecord('photo', created, photoBlob), photoCanvas);
}

// ---------------- Review on the LCD ----------------
function showReview(src) {
  const rc = $('review');
  rc.width = viewCanvas.width; rc.height = viewCanvas.height;
  const ctx = rc.getContext('2d');
  const sw = src.width, sh = src.height, ra = rc.width / rc.height;
  let cw = sw, ch = sh;
  if (sw / sh > ra) cw = sh * ra; else ch = sw / ra;
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, rc.width, rc.height);
  rc.hidden = false;
  $('reviewTag').hidden = false;
  clearTimeout(showReview._t);
  showReview._t = setTimeout(hideReview, 6000);
}
function hideReview() {
  clearTimeout(showReview._t);
  $('review').hidden = true;
  $('reviewTag').hidden = true;
}

// ---------------- Print lever ----------------
let leverBusy = false;
async function pullLever() {
  if (leverBusy || overlayStack.length) return;
  leverBusy = true;
  const lever = $('btnLever');
  lever.classList.add('pulled');
  playClick();
  haptic(25);
  await wait(280);
  lever.classList.remove('pulled');
  try {
    let target = pending;
    if (!target) {
      const list = await album.all();
      if (list.length) target = { rec: list[0] };
    }
    if (!target) { toast('Take a photo first, then pull the lever to print it'); return; }
    pending = null;
    hideReview();
    const photo = target.photo || await blobToImage(target.rec.photo);
    const printCanvas = target.printCanvas || await blobToImage(target.rec.print);
    await openPrint(target.rec, { photo, printCanvas, animate: true });
  } catch (e) {
    console.error(e);
    toast('Couldn\'t print that one');
  } finally {
    leverBusy = false;
    updateUI();
  }
}

// ---------------- Video (8 s clips with the same lenses & films) ----------------
async function getMic() {
  if (!state.videoSound) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
  } catch (e) {
    toast('No microphone access, so recording without sound');
    return null;
  }
}

async function toggleVideo() {
  if (clip) { if (clip.rec.elapsed >= 1) stopVideo(); return; }
  if (busy) return;
  hideReview();
  if (!videoSupported()) { toast('This browser can\'t record video'); return; }
  if (sourceKind !== 'camera' || !hasSource()) { toast('Video needs the camera. Tap ⟲ on the screen to switch back'); return; }
  if (!checkPack()) return;
  busy = true;
  try {
    if (state.timer) await countdown(state.timer);
    if (lens().two || state.mode === 'bulb') toast(`${lens().two ? lens().name : mode().name} is for photos, so recording without it`);
    const audio = await getMic();
    let torch = false;
    if (resolvedFlash() === 'on' && camera.facing !== 'user' && camera.hasTorch) torch = await camera.setTorch(true);
    const rec = new ClipRecorder(imgAspect());
    rec.start(audio);
    clip = { rec, audio, torch, startedAt: Date.now() };
    playBeep(true);
    haptic(30);
    $('btnShutter').classList.add('recording');
    $('btnShutter').setAttribute('aria-label', 'Stop recording');
    $('recTime').textContent = '0:00';
    $('recBadge').hidden = false;
    $('lcd').classList.add('recording');
  } catch (e) {
    console.error(e);
    toast('Couldn\'t start recording');
    clip = null;
    busy = false;
  }
}

function clipFrame() {
  const c = clip;
  c.rec.draw(viewCanvas);
  const t = c.rec.elapsed;
  $('btnShutter').querySelector('.ring circle').style.strokeDashoffset = (295.3 * (1 - clamp(t / VIDEO_MAX_SECONDS, 0, 1))).toFixed(1);
  $('recTime').textContent = '0:0' + Math.min(VIDEO_MAX_SECONDS, Math.floor(t));
  if (t >= VIDEO_MAX_SECONDS) stopVideo();
}

async function stopVideo() {
  const c = clip;
  if (!c || c.stopping) return;
  c.stopping = true;
  const sh = $('btnShutter');
  sh.classList.remove('recording');
  sh.querySelector('.ring circle').style.strokeDashoffset = '';
  $('recBadge').hidden = true;
  $('lcd').classList.remove('recording');
  playBeep(false);
  haptic(20);
  let result = null;
  try { result = await c.rec.stop(); } catch (e) { console.error(e); }
  if (c.audio) c.audio.getTracks().forEach((t) => t.stop());
  if (c.torch) camera.setTorch(false);
  clip = null;
  try {
    if (!result || !result.blob.size) throw new Error('Empty recording');
    await finishVideo(result, c.rec.poster || c.rec.canvas, c.startedAt);
  } catch (e) {
    console.error(e);
    toast('That recording didn\'t work. Please try again');
  } finally {
    busy = false;
    updateUI();
  }
}

async function finishVideo({ blob, mime, duration }, poster, created) {
  const photoBlob = await canvasToBlob(poster, 'image/jpeg', 0.9);
  const rec = newRecord('video', created, photoBlob);
  if (lens().two) { rec.lens = 'normal'; rec.deg = DEFAULT_DEGREE; }
  Object.assign(rec, { clip: blob, clipType: mime, duration: Math.min(VIDEO_MAX_SECONDS, Math.round(duration * 10) / 10) });
  await storeShot(rec, poster);
}

// ---------------- Overlays & history (Android back button) ----------------
const overlayStack = [];
function pushOverlay(el, onClose) {
  el.hidden = false;
  overlayStack.push({ el, onClose });
  history.pushState({ overlay: overlayStack.length }, '');
}
function closeTopOverlay() { if (overlayStack.length) history.back(); }
window.addEventListener('popstate', () => {
  const top = overlayStack.pop();
  if (top) { top.el.hidden = true; top.onClose && top.onClose(); }
});

// ---------------- Print view ----------------
let current = null;
let developState = null;

function blobToImage(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); rej(e); };
    img.src = url;
  });
}

function setPrintImage(blob) {
  if (!current) return;
  if (current.url) URL.revokeObjectURL(current.url);
  current.url = URL.createObjectURL(blob);
  $('printImg').src = current.url;
}

const placeAt = (el, fr) => {
  const s = el.style;
  s.left = fr.left * 100 + '%'; s.top = fr.top * 100 + '%';
  s.width = fr.width * 100 + '%'; s.height = fr.height * 100 + '%';
};

function layoutPrint() {
  if (!current) return;
  const rec = current.rec;
  const g = geometry(rec.format, 1);
  const stage = $('printStage');
  const availW = Math.min(window.innerWidth, stage.clientWidth || window.innerWidth) - 48;
  const availH = Math.max(160, stage.clientHeight - 50);
  let w = availW, h = w * g.H / g.W;
  if (h > availH) { h = availH; w = h * g.W / g.H; }
  const el = $('printEl');
  el.style.width = Math.round(w) + 'px';
  el.style.height = Math.round(h) + 'px';
  placeAt($('developPhoto'), g.frac);
  placeAt($('developVeil'), g.frac);
  const v = $('printVideo');
  placeAt(v, photoWindowFrac(rec.format, rec.style || 'normal'));
  v.style.filter = rec.style === 'collodion' ? COLLODION_CSS : '';
}

function markActive(container, id) {
  for (const el of container.children) el.classList.toggle('active', el.dataset.id === id);
}

function buildPrintStrips() {
  const strip = $('frameStrip');
  strip.innerHTML = '';
  for (const f of FRAMES) {
    const b = document.createElement('button');
    b.className = 'frame-sw';
    b.style.background = f.swatch;
    b.title = f.name;
    b.setAttribute('aria-label', f.name + ' frame');
    b.dataset.id = f.id;
    b.addEventListener('click', () => {
      if (!current) return;
      current.rec.frame = f.id;
      state.frame = f.id; save();
      markActive(strip, f.id);
      finishDevelop();
      rerenderPrint();
    });
    strip.appendChild(b);
  }
  for (const button of document.querySelectorAll('.edit-modes button')) {
    button.addEventListener('click', () => {
      for (const item of button.parentElement.children) {
        const panel = $(item.getAttribute('aria-controls'));
        item.setAttribute('aria-pressed', String(item === button));
        panel.hidden = item !== button;
      }
      layoutPrint();
      if (!$('captionRow').hidden) $('captionInput').focus();
    });
  }
  const ss = $('styleStrip');
  ss.innerHTML = '';
  for (const s of STYLES) {
    const b = document.createElement('button');
    b.className = 'style-sw';
    b.dataset.id = s.id;
    b.textContent = s.name;
    b.addEventListener('click', () => {
      if (!current) return;
      current.rec.style = s.id;
      state.style = s.id; save();
      markActive(ss, s.id);
      finishDevelop();
      layoutPrint();
      rerenderPrint();
      updateUI();
    });
    ss.appendChild(b);
  }
}

function rerenderPrint() {
  if (!current) return;
  current.rendering = renderEdit();
}

async function renderEdit() {
  if (!current) return;
  const cur = current;
  const token = (cur.token = (cur.token || 0) + 1);
  const rec = cur.rec;
  // Video prints: refresh the frame over the playing clip right away.
  if (rec.type === 'video') { cur.exported = null; prepareOverlay(cur); }
  const pc = await composePrint({ ...rec, photo: cur.photo, date: rec.created });
  if (token !== cur.token) return;
  const blob = await printToBlob(pc);
  if (token !== cur.token) return;
  rec.print = blob;
  if (current === cur) setPrintImage(blob);
  if (pending && pending.rec.id === rec.id) {
    pending = null;
    updateUI();
  }
  if (rec.id != null) {
    try {
      await album.put(rec);
      if (!current && !$('albumView').hidden) renderAlbum();
    } catch { toast('Could not save those edits to your album'); }
  }
}

function syncPrintTools(rec) {
  markActive($('frameStrip'), rec.frame);
  markActive($('styleStrip'), rec.style || 'normal');
  $('captionInput').value = rec.caption || '';
  const st = stampOf(rec);
  $('stampSel').value = st.mode;
  $('stampPosSel').value = st.pos;
  $('stampFmtSel').value = st.fmt;
}

async function openPrint(rec, opts = {}) {
  current = { rec, photo: opts.photo || await blobToImage(rec.photo), fromAlbum: !!opts.fromAlbum };
  setPrintImage(rec.print);
  current.thumb = URL.createObjectURL(rec.photo);
  $('frameStrip').style.setProperty('--thumb', `url("${current.thumb}")`);
  syncPrintTools(rec);
  $('btnDelete').hidden = !opts.fromAlbum;
  setupPrintVideo(current);
  $('developHint').textContent = '';
  const el = $('printEl');
  el.classList.remove('ejecting', 'settled');
  $('developPhoto').hidden = true;
  $('developVeil').hidden = true;
  pushOverlay($('printView'), onPrintClosed);
  document.querySelector('.edit-modes button').click();
  $('frameStrip').querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (opts.animate) startDevelop(opts.printCanvas || await blobToImage(rec.print));
  else { el.classList.add('settled'); playPrintVideo(); }
}

// Video prints: the clip plays behind a frame overlay that has a transparent window.
function setupPrintVideo(cur) {
  const isVideo = cur.rec.type === 'video';
  const v = $('printVideo');
  v.pause();
  v.hidden = true;
  $('printOverlay').hidden = true;
  $('btnPrintSound').hidden = !isVideo;
  $('btnDownload').lastChild.textContent = isVideo ? 'Save video' : 'Save';
  if (!isVideo) { v.removeAttribute('src'); v.load(); return; }
  cur.clipUrl = URL.createObjectURL(cur.rec.clip);
  v.muted = true;
  $('btnPrintSound').textContent = '🔇';
  v.src = cur.clipUrl;
  prepareOverlay(cur);
}

async function prepareOverlay(cur) {
  const token = (cur.overlayToken = (cur.overlayToken || 0) + 1);
  const ov = await composePrint({ ...cur.rec, photo: cur.photo, hole: true, px: OVERLAY_PX, date: cur.rec.created });
  if (token !== cur.overlayToken || current !== cur) return;
  cur.overlay = ov;
  const oc = $('printOverlay');
  oc.width = ov.width; oc.height = ov.height;
  const octx = oc.getContext('2d');
  octx.clearRect(0, 0, oc.width, oc.height);
  octx.drawImage(ov, 0, 0);
}

function playPrintVideo() {
  if (!current || current.rec.type !== 'video' || developState) return;
  const v = $('printVideo');
  v.hidden = false;
  $('printOverlay').hidden = false;
  v.play().catch(() => {});
}

function onPrintClosed() {
  finishDevelop(true);
  const v = $('printVideo');
  v.pause(); v.removeAttribute('src'); v.load(); v.hidden = true;
  $('printOverlay').hidden = true;
  if (current) for (const k of ['url', 'clipUrl', 'thumb']) if (current[k]) URL.revokeObjectURL(current[k]);
  current = null;
  if (!$('albumView').hidden) renderAlbum();
}

function startDevelop(printCanvas) {
  const g = geometry(current.rec.format, printCanvas.width / geometry(current.rec.format, 1).W);
  const dp = $('developPhoto');
  const scale = Math.min(1, 480 / g.iw);
  dp.width = Math.round(g.iw * scale); dp.height = Math.round(g.ih * scale);
  dp.getContext('2d').drawImage(printCanvas, g.ix, g.iy, g.iw, g.ih, 0, 0, dp.width, dp.height);
  dp.hidden = false;
  const veil = $('developVeil');
  veil.hidden = false; veil.style.opacity = '1';
  dp.style.filter = 'grayscale(1) contrast(.3) brightness(1.6)';
  const el = $('printEl');
  const ejectDur = 1.5;
  el.style.setProperty('--eject-dur', ejectDur + 's');
  el.classList.add('ejecting');
  playMotor(ejectDur);
  haptic([20, 40, 20, 40, 20]);
  const dur = (DEVELOP_SPEEDS[state.develop] || 8) * 1000;
  const ds = developState = { start: performance.now() + ejectDur * 1000, dur, raf: 0, shook: false };
  $('developHint').textContent = 'Developing… tap the print to skip';
  const step = () => {
    if (developState !== ds) return;
    const t = clamp((performance.now() - ds.start) / ds.dur, 0, 1);
    const sm = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    const veilO = 1 - sm(0.0, 0.5, t);
    const p = sm(0.12, 1.0, t);
    veil.style.opacity = veilO.toFixed(3);
    dp.style.filter = `grayscale(${(1 - p).toFixed(3)}) contrast(${(0.3 + 0.7 * p).toFixed(3)}) brightness(${(1.6 - 0.6 * p).toFixed(3)}) sepia(${(0.25 * (1 - p)).toFixed(3)})`;
    if (t >= 1) return finishDevelop();
    ds.raf = requestAnimationFrame(step);
  };
  ds.raf = requestAnimationFrame(step);
}

function finishDevelop(silent) {
  if (!developState) return;
  cancelAnimationFrame(developState.raf);
  developState = null;
  $('developPhoto').hidden = true;
  $('developVeil').hidden = true;
  const el = $('printEl');
  el.classList.remove('ejecting');
  el.classList.add('settled');
  if (!silent) { $('developHint').textContent = ''; playPrintVideo(); }
}

// Playful response to shaking a developing print.
window.addEventListener('devicemotion', (e) => {
  if (!developState || developState.shook) return;
  const a = e.acceleration || e.accelerationIncludingGravity;
  if (!a) return;
  const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  if (mag > (e.acceleration ? 18 : 28)) {
    developState.shook = true;
    toast('Psst… no need to shake it. It develops all on its own 😉', 3200);
  }
});

const stampName = (rec) => new Date(rec.created).toISOString().slice(0, 19).replace(/[:T]/g, '-');

// What gets shared/saved: the framed print, or for videos the framed video print.
function shareable() {
  const rec = current.rec;
  if (rec.type === 'video') {
    const ex = current.exported;
    return ex && { blob: ex.blob, name: `instant-video-${stampName(rec)}.${extFor(ex.mime)}`, type: ex.mime };
  }
  return { blob: rec.print, name: `instant-${stampName(rec)}.jpg`, type: 'image/jpeg' };
}

function setActionsDisabled(on) {
  for (const id of ['btnShare', 'btnDownload', 'btnDelete']) $(id).disabled = on;
}

// Renders the video print (in real time, ~8 s). Returns true when it was already ready.
async function ensureVideoExport() {
  const cur = current;
  if (cur.exported) return true;
  if (cur.exporting) return false;
  cur.exporting = true;
  setActionsDisabled(true);
  const hint = $('developHint');
  try {
    if (!cur.overlay) await prepareOverlay(cur);
    const style = cur.rec.style || 'normal';
    const res = await renderVideoPrint({
      clipUrl: cur.clipUrl, overlay: cur.overlay,
      rect: photoWindow(cur.rec.format, style, OVERLAY_PX),
      filter: style === 'collodion' ? COLLODION_CSS : '',
      onProgress: (p) => { if (current === cur) hint.textContent = `Making your video print… ${Math.round(p * 100)}%`; },
    });
    cur.exported = res;
    if (current === cur) hint.textContent = '';
  } catch (e) {
    console.error(e);
    toast('Couldn\'t make the video print');
    if (current === cur) hint.textContent = '';
  } finally {
    cur.exporting = false;
    setActionsDisabled(false);
  }
  return false;
}

async function sharePrint() {
  const cur = current;
  if (!cur) return;
  if (cur.rendering) await cur.rendering;
  if (current !== cur) return true;
  if (current.rec.type === 'video' && !current.exported) {
    await ensureVideoExport();
    if (current && current.exported) toast('Video print ready. Tap Share again', 3000);
    return true;
  }
  const { blob, name, type } = shareable();
  const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Instant print' }); }
    catch (e) { if (e.name !== 'AbortError') toast('Sharing failed'); }
    return true;
  }
  return false;
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function savePrint() {
  const cur = current;
  if (!cur) return;
  if (cur.rendering) await cur.rendering;
  if (current !== cur) return;
  if (current.rec.type === 'video' && !current.exported) {
    const wasReady = await ensureVideoExport();
    if (!current || !current.exported) return;
    // Sharing needs a fresh tap; a plain download doesn't.
    if (isIOS && !wasReady) { toast('Video print ready. Tap Save again', 3000); return; }
  }
  // On iOS the share sheet's "Save Image/Video" is the way into Photos.
  if (isIOS && await sharePrint()) return;
  const { blob, name } = shareable();
  downloadBlob(blob, name);
  toast('Saved to your downloads');
}

// ---------------- Album ----------------
let albumUrls = [];
async function refreshAlbumButton() {
  try {
    const n = await album.count();
    $('albumCount').hidden = !n;
    $('albumCount').textContent = n > 999 ? '999+' : n;
  } catch (e) { console.warn(e); }
}

async function renderAlbum() {
  albumUrls.forEach((u) => URL.revokeObjectURL(u));
  albumUrls = [];
  const grid = $('albumGrid');
  grid.innerHTML = '';
  let list = [];
  try { list = await album.all(); } catch (e) { toast('Couldn\'t open the album'); }
  $('albumEmpty').hidden = list.length > 0;
  $('albumTotal').textContent = list.length ? `· ${list.length}` : '';
  for (const rec of list) {
    const b = document.createElement('button');
    b.className = 'album-item';
    b.style.setProperty('--rot', (((rec.seed % 7) - 3) * 0.7).toFixed(1) + 'deg');
    const img = document.createElement('img');
    const u = URL.createObjectURL(rec.print);
    albumUrls.push(u);
    img.src = u; img.alt = rec.caption || 'Instant print'; img.loading = 'lazy';
    b.appendChild(img);
    if (rec.type === 'video') {
      const vb = document.createElement('span');
      vb.className = 'vid-badge';
      vb.textContent = `▶ ${Math.round(rec.duration || 8)}s`;
      b.appendChild(vb);
    }
    b.addEventListener('click', () => openPrint(rec, { fromAlbum: true }));
    grid.appendChild(b);
  }
}

function openAlbum() {
  hideReview();
  pushOverlay($('albumView'), () => { albumUrls.forEach((u) => URL.revokeObjectURL(u)); albumUrls = []; });
  renderAlbum();
}

// ---------------- Lens & film selection ----------------
const TWO_TIPS = {
  1: 'Double exposure: take two shots, layered on one print. Degree sets the blend',
  2: 'Take the top photo first, then the bottom photo',
};
function setLens(id, quiet) {
  if (state.lens === id) return;
  const prevTwo = lens().two || 0;
  state.lens = id;
  save();
  if (firstShot && (lens().two || 0) !== prevTwo) firstShot = null;
  if (!lens().two) firstShot = null;
  updateUI();
  if (!quiet) lensTip();
}
function lensTip() {
  const l = lens();
  if (l.two && state.capture === 'photo') toast(TWO_TIPS[l.two], 3000);
  else if (l.two) toast(`${l.name} is for photos. Videos record without it`, 2600);
}
function setFilm(id) {
  if (state.film === id) return;
  state.film = id;
  save();
  updateUI();
}
function setDegree(v) {
  state.degrees[state.lens] = Math.round(clamp(v, 0, 1) * 100) / 100;
  clearTimeout(setDegree._t);
  setDegree._t = setTimeout(save, 250);
  updateUI();
}
function resetDials() {
  const changed = state.lens !== 'normal' || state.film !== 'normal';
  state.lens = 'normal';
  state.film = 'normal';
  firstShot = null;
  save();
  updateUI();
  playClick();
  haptic([10, 30, 10]);
  toast(changed ? 'Lens and film dials reset to Normal' : 'Dials are already on Normal', 1600);
}

// A knurled dial: drag around it to turn, tap to pick from a list, scroll or use arrow keys.
class Dial {
  constructor(el, { items, get, set, onTap, onSettle, ringWidth = 0, onRing }) {
    this.el = el;
    this.knob = el.querySelector('.knob');
    this.items = items;
    this.get = get; this.set = set; this.onTap = onTap; this.onSettle = onSettle;
    this.ringWidth = ringWidth; this.onRing = onRing;
    this.step = 360 / items.length;
    this.rot = 0;
    const marks = this.knob.querySelector('.marks');
    marks.innerHTML = '';
    items.forEach((it, i) => {
      const m = document.createElement('i');
      m.className = i === 0 ? 'n' : it.extra ? 'x' : '';
      m.style.transform = `rotate(${-i * this.step}deg)`;
      marks.appendChild(m);
    });
    this.sync(false);
    this._bind();
  }
  index() { return Math.max(0, this.items.findIndex((x) => x.id === this.get())); }
  _apply() { this.knob.style.setProperty('--rot', this.rot.toFixed(2) + 'deg'); }
  sync() {
    if (this.drag) return;
    const target = this.index() * this.step;
    const k = Math.round((this.rot - target) / 360);
    this.rot = target + k * 360;
    this._apply();
    this.el.setAttribute('aria-valuemin', 0);
    this.el.setAttribute('aria-valuemax', this.items.length - 1);
    this.el.setAttribute('aria-valuenow', this.index());
    this.el.setAttribute('aria-valuetext', this.items[this.index()].name);
  }
  turn(by) {
    const i = mod(this.index() + by, this.items.length);
    this.set(this.items[i].id, true);
    playClick(); haptic(6);
    this.sync();
    clearTimeout(this._st);
    this._st = setTimeout(() => this.onSettle && this.onSettle(), 500);
  }
  _angle(e) {
    const r = this.el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = e.clientX - cx, dy = e.clientY - cy;
    return { a: Math.atan2(dx, -dy) * 180 / Math.PI, dist: Math.hypot(dx, dy), R: r.width / 2 };
  }
  _bind() {
    const el = this.el;
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      unlockAudio();
      const { a, dist, R } = this._angle(e);
      const ring = this.onRing && lens().id !== 'normal' && dist > R - Math.min(this.ringWidth, R * 0.28);
      this.drag = { id: e.pointerId, last: a, total: 0, rot0: this.rot, x: e.clientX, y: e.clientY, moved: false, ring, idx: this.index() };
      if (ring) this.drag.deg0 = degree();
      try { el.setPointerCapture(e.pointerId); } catch {}
      el.classList.add('dragging');
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const { a } = this._angle(e);
      let delta = a - d.last;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      d.last = a;
      d.total += delta;
      if (!d.moved && (Math.abs(d.total) > 5 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8)) d.moved = true;
      if (!d.moved) return;
      if (d.ring) {
        if (lens().id === 'normal') return;
        const prev = Math.round(degree() * 20);
        setDegree(d.deg0 + d.total / 270);
        if (Math.round(degree() * 20) !== prev) { playClick(); haptic(4); }
        return;
      }
      this.rot = d.rot0 + d.total;
      this._apply();
      const i = mod(Math.round(this.rot / this.step), this.items.length);
      if (i !== d.idx) {
        d.idx = i;
        this.set(this.items[i].id, true);
        playClick(); haptic(6);
      }
    });
    const end = (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      el.classList.remove('dragging');
      this.tapped = !d.moved && e.type === 'pointerup';
      this.tappedRing = d.ring;
      if (!d.moved) return;
      if (d.ring) { toast(`Degree ${Math.round(degree() * 100)}%`, 900); return; }
      this.rot = Math.round(this.rot / this.step) * this.step;
      this.sync();
      this.onSettle && this.onSettle();
    };
    // Wait for the browser's click so a touch cannot also pick the option
    // that appears under the finger when the sheet opens.
    el.addEventListener('click', (e) => {
      if (this.tapped || !e.detail) this.onTap?.(this.tappedRing);
      this.tapped = false;
    });
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.shiftKey && this.onRing) { setDegree(degree() + (e.deltaY < 0 ? 0.05 : -0.05)); return; }
      this.turn(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); this.turn(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); this.turn(-1); }
      else if (this.onRing && (e.key === '+' || e.key === '=')) setDegree(degree() + 0.05);
      else if (this.onRing && e.key === '-') setDegree(degree() - 0.05);
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.onTap && this.onTap(false); }
    });
  }
}

// ---------------- Camera menu ----------------
let sheetBuild = null;
function openSheet(title, build) {
  hideReview();
  $('sheetTitle').textContent = title;
  sheetBuild = build;
  renderSheet();
  if ($('sheet').hidden) pushOverlay($('sheet'), () => { sheetBuild = null; });
}
function renderSheet() {
  if (!sheetBuild) return;
  const body = $('sheetBody');
  const top = body.scrollTop;
  body.innerHTML = '';
  sheetBuild(body);
  body.scrollTop = top;
}
function secTitle(parent, text) {
  const h = document.createElement('div');
  h.className = 'sec-title';
  h.textContent = text;
  parent.appendChild(h);
}
function optGrid(parent, list, { isActive, onPick, sw, swStyle, sub, wide }) {
  const grid = document.createElement('div');
  grid.className = 'opts';
  for (const it of list) {
    const b = document.createElement('button');
    b.className = 'opt' + (isActive(it) ? ' active' : '') + (it.extra ? ' extra' : '') + (wide ? ' wide-opt' : '');
    b.dataset.id = it.id;
    const s = document.createElement('span');
    s.className = 'sw';
    const t = sw ? sw(it) : '';
    if (t) s.textContent = t;
    const st = swStyle && swStyle(it);
    if (st) Object.assign(s.style, st);
    const n = document.createElement('span');
    n.textContent = it.name;
    const sb = sub && sub(it);
    if (sb) { const sm = document.createElement('small'); sm.textContent = sb; n.appendChild(sm); }
    b.append(s, n);
    b.addEventListener('click', () => { playClick(); haptic(8); onPick(it); renderSheet(); });
    grid.appendChild(b);
  }
  parent.appendChild(grid);
}
function sliderRow(parent, { label, min, max, step, value, fmt: show, onInput, disabled }) {
  const row = document.createElement('div');
  row.className = 'slider-row';
  const l = document.createElement('label');
  l.textContent = label;
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, step, value, disabled: !!disabled });
  input.setAttribute('aria-label', label);
  const out = document.createElement('output');
  out.textContent = show(value);
  input.addEventListener('input', () => { const v = parseFloat(input.value); onInput(v); out.textContent = show(v); });
  row.append(l, input, out);
  parent.appendChild(row);
}
const degreeSlider = (parent) => sliderRow(parent, {
  label: 'Degree', min: 0, max: 1, step: 0.05, value: degree(), disabled: state.lens === 'normal',
  fmt: (v) => (state.lens === 'normal' ? '--' : Math.round(v * 100) + '%'), onInput: setDegree,
});
const evText = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1);
const exposureSlider = (parent) => sliderRow(parent, {
  label: 'Brightness', min: -2, max: 2, step: 0.5, value: state.exposure, fmt: evText, onInput: setExposure,
});

// Snap the active effect under the centre of the strip. Keep the finder live
// while the controls underneath it are replaced by the picker.
function openEffects(kind) {
  if (overlayStack.length || busy) return;
  hideReview();
  const isLens = kind === 'lens';
  const items = isLens ? LENSES : FILMS;
  const picker = $('effects');
  const strip = $('effectStrip');
  const controls = picker.parentElement;
  const dial = $(kind + 'Dial');
  const original = state[kind];
  const heldShot = firstShot;
  let index = items.findIndex(item => item.id === original);
  let frame;
  const events = new AbortController();
  const { signal } = events;
  $('effectKind').textContent = isLens ? 'Lens' : 'Film';
  $('effectDegree').hidden = !isLens;
  strip.replaceChildren();
  const buttons = items.map((item, i) => {
    const button = document.createElement('button');
    button.className = 'effect-option';
    button.dataset.id = item.id;
    button.setAttribute('aria-label', item.name);
    const thumb = document.createElement('span');
    thumb.className = 'effect-thumb';
    if (item.swatch) thumb.style.background = item.swatch;
    else thumb.textContent = item.icon;
    button.append(thumb, document.createTextNode(item.name));
    button.addEventListener('click', () => jump(i), { signal });
    strip.appendChild(button);
    return button;
  });

  function updateSelection() {
    const item = items[index];
    $('effectName').textContent = item.name;
    $('effectPrev').disabled = index === 0;
    $('effectNext').disabled = index === items.length - 1;
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === index));
      button.tabIndex = i === index ? 0 : -1;
    });
    if (isLens) {
      $('effectDegree').replaceChildren();
      degreeSlider($('effectDegree'));
    }
  }

  function select(i) {
    if (i === index) return;
    index = i;
    // Browsing past another lens must not discard an unfinished half-frame
    // if the user comes back to it before closing the picker.
    state[kind] = items[i].id;
    if (isLens) firstShot = state.lens === original ? heldShot : null;
    updateUI();
    updateSelection();
    haptic(5);
  }

  const step = () => buttons[1].offsetLeft - buttons[0].offsetLeft;
  function jump(i) {
    select(clamp(i, 0, items.length - 1));
    strip.scrollLeft = index * step();
  }
  function onScroll() {
    if (!picker.hidden) select(clamp(Math.round(strip.scrollLeft / step()), 0, items.length - 1));
  }

  // Render only nearby thumbnails, spreading GPU readback over multiple frames.
  function drawNext() {
    if (!renderer || !uploadedSrc) return;
    const i = [0, -1, 1, -2, 2, -3, 3].map(d => index + d)
      .find(i => buttons[i] && !buttons[i].querySelector('canvas'));
    if (i === undefined) return;
    const params = isLens ? buildParams({}, items[i]) : buildParams({}, lens(), items[i]);
    const thumb = renderer.capture(params, Math.round(112 * imgAspect()), 112);
    buttons[i].firstChild.replaceChildren(thumb);
    frame = requestAnimationFrame(drawNext);
  }
  function queuePreviews() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(drawNext);
  }

  strip.addEventListener('scroll', () => { onScroll(); queuePreviews(); }, { signal });
  $('effectDegree').addEventListener('change', () => {
    buttons[index].querySelector('canvas')?.remove();
    queuePreviews();
  }, { signal });
  strip.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    jump(index + Math.sign(e.deltaY));
  }, { signal, passive: false });
  $('effectPrev').addEventListener('click', () => jump(index - 1), { signal });
  $('effectNext').addEventListener('click', () => jump(index + 1), { signal });
  $('effectDone').addEventListener('click', closeTopOverlay, { signal });
  $('effectScrim').addEventListener('click', closeTopOverlay, { signal });
  picker.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeTopOverlay();
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      jump(index + (e.key === 'ArrowRight' ? 1 : -1));
      buttons[index].focus({ preventScroll: true });
    }
  }, { signal });
  window.addEventListener('resize', () => jump(index), { signal });
  controls.classList.add('choosing');
  pushOverlay(picker, () => {
    events.abort();
    cancelAnimationFrame(frame);
    strip.replaceChildren();
    controls.classList.remove('choosing');
    save();
    dial.focus({ preventScroll: true });
    if (isLens && state.lens !== original) lensTip();
  });
  updateSelection();
  jump(index);
  buttons[index].focus({ preventScroll: true });
  queuePreviews();
}

const MODE_TIPS = {
  bulb: 'Bulb: press and hold the shutter to keep it open (up to 10s)',
  macro: 'Macro: get close, about 30 to 50 cm from your subject',
  party: 'Party: the flash always fires',
  selfie: 'Selfie: front camera, mirrored, softly brightened',
  hikey: 'Hi-Key: bright, airy and soft',
  landscape: 'Landscape: crisper and more saturated, for distant scenes',
};
function setMode(id) {
  const prev = state.mode;
  state.mode = id;
  save();
  updateUI();
  if (MODE_TIPS[id] && prev !== id) toast(MODE_TIPS[id], 3000);
  const m = mode();
  if (m.facing && sourceKind === 'camera' && camera.facing !== m.facing) startCamera(m.facing);
  else if (prev === 'selfie' && id !== 'selfie' && sourceKind === 'camera' && camera.facing === 'user') startCamera('environment');
}

function applyBody(b) {
  state.body = b.id;
  const s = b.set;
  for (const k of ['film', 'lens', 'flash', 'gel', 'stamp', 'stampPos', 'frame', 'style']) if (k in s) state[k] = s[k];
  firstShot = null;
  if (s.format && s.format !== state.format) { state.format = s.format; zoom = 1; fitFinder(); }
  save();
  setMode(s.mode || 'auto');
  toast(`${b.name}: ${b.desc}`);
}

function openMenu() {
  openSheet('Menu', (body) => {
    secTitle(body, 'Shooting mode');
    optGrid(body, MODES, { isActive: (m) => m.id === state.mode, onPick: (m) => setMode(m.id), sw: (m) => m.icon });
    secTitle(body, 'Film style · how the print is laid out');
    optGrid(body, STYLES, { isActive: (s) => s.id === state.style, onPick: (s) => { state.style = s.id; save(); updateUI(); }, sw: (s) => s.icon });
    secTitle(body, 'Brightness & degree');
    exposureSlider(body);
    degreeSlider(body);
    secTitle(body, 'Flash colour gel');
    optGrid(body, GELS, {
      isActive: (g) => g.id === state.gel,
      onPick: (g) => {
        state.gel = g.id; save(); updateUI();
        if (g.id !== 'none' && resolvedFlash() === 'off') toast('Gels colour the flash. Turn the flash on to use them');
      },
      sw: (g) => (g.id === 'none' ? '∅' : ''),
      swStyle: (g) => (g.id === 'none' ? null : { background: `radial-gradient(circle at 35% 30%, #fff, ${g.css} 60%)` }),
    });
    secTitle(body, 'Camera presets');
    optGrid(body, BODIES, { isActive: (b) => b.id === state.body, onPick: applyBody, sw: (b) => b.name, sub: (b) => b.desc, wide: true });
    secTitle(body, 'More');
    const row = document.createElement('div');
    row.className = 'menu-row';
    const mk = (text, fn) => { const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = text; b.addEventListener('click', fn); row.appendChild(b); };
    mk('Print a photo from your library', () => { closeTopOverlay(); setTimeout(pickFile, 50); });
    mk('Settings', () => { closeTopOverlay(); setTimeout(openSettings, 50); });
    body.appendChild(row);
  });
}

// ---------------- Brightness thumbwheel ----------------
function setExposure(v) {
  state.exposure = clamp(Math.round(v * 2) / 2, -2, 2);
  save();
  updateUI();
}
function bindThumbwheel() {
  const tw = $('thumbwheel');
  let drag = null;
  tw.addEventListener('pointerdown', (e) => {
    drag = { id: e.pointerId, y: e.clientY, ev: state.exposure, off: parseFloat(tw.style.getPropertyValue('--off')) || 0 };
    try { tw.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
  });
  tw.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dy = drag.y - e.clientY;     // up = brighter
    tw.style.setProperty('--off', (drag.off - dy) + 'px');
    const v = clamp(Math.round((drag.ev + dy / 22 * 0.5) * 2) / 2, -2, 2);
    if (v !== state.exposure) { setExposure(v); playClick(); haptic(5); }
  });
  const end = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
  tw.addEventListener('pointerup', end);
  tw.addEventListener('pointercancel', end);
  const nudge = (d) => {
    const v = clamp(state.exposure + d, -2, 2);
    tw.style.setProperty('--off', ((parseFloat(tw.style.getPropertyValue('--off')) || 0) - d * 22) + 'px');
    if (v !== state.exposure) { setExposure(v); playClick(); haptic(5); }
  };
  tw.addEventListener('wheel', (e) => { e.preventDefault(); nudge(e.deltaY < 0 ? 0.5 : -0.5); }, { passive: false });
  tw.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); nudge(0.5); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); nudge(-0.5); }
  });
  tw.addEventListener('dblclick', () => { setExposure(0); toast('Brightness reset', 1000); });
}

// ---------------- Screen display & controls state ----------------
function updateUI() {
  previewDirty = true;
  const flash = resolvedFlash();
  $('flashLabel').textContent = flash === 'auto' ? 'A' : flash.toUpperCase();
  $('btnFlash').classList.toggle('on', flash === 'on');
  $('timerLabel').textContent = state.timer ? state.timer + 'S' : '';
  $('btnTimer').classList.toggle('on', !!state.timer);
  $('formatLabel').textContent = fmt().name.toUpperCase();
  $('fmtGlyph').className = 'fmt-glyph ' + state.format;
  const isVideo = state.capture === 'video';
  $('captureLabel').textContent = isVideo ? 'VIDEO' : '';
  $('useCamera').hidden = sourceKind !== 'image';
  $('btnFlip').hidden = sourceKind !== 'camera';
  $('btnTimer').setAttribute('aria-label', 'Self-timer ' + (state.timer ? state.timer + ' seconds' : 'off'));
  $('btnFlash').setAttribute('aria-label', 'Flash ' + flash);
  $('btnCapture').setAttribute('aria-pressed', String(isVideo));
  $('sourceLabel').textContent = sample ? 'SAMPLE' : sourceKind === 'image' ? 'LIBRARY' : '';
  $('btnCapture').classList.toggle('video', isVideo);
  $('hudShots').textContent = state.pack ? `▤ ${state.packLeft}/10`
    : shotsLeft == null ? '[ -- ]' : `[${shotsLeft > 999 ? '999+' : shotsLeft}]`;
  $('gridOverlay').hidden = !state.grid;

  const l = lens(), f = film(), deg = degree();
  const noDeg = l.id === 'normal';
  $('hudDeg').textContent = noDeg ? '' : Math.round(deg * 100) + '%';
  $('lensName').textContent = l.name;
  $('filmName').textContent = f.name;
  $('degArc').style.setProperty('--deg', noDeg ? 0 : deg);
  $('lensDial').classList.toggle('no-degree', noDeg);
  $('lensDial').setAttribute('aria-valuetext', `${l.name}, degree ${noDeg ? 'not used' : Math.round(deg * 100) + '%'}`);
  if (lensDial) lensDial.sync();
  if (filmDial) filmDial.sync();
  $('expLabel').textContent = state.exposure ? Math.abs(state.exposure).toFixed(1) : '0';
  $('expLabel').parentElement.firstChild.textContent = state.exposure > 0 ? '+' : state.exposure < 0 ? '−' : '±';
  $('thumbwheel').setAttribute('aria-valuenow', state.exposure);

  const shutter = $('btnShutter');
  const two = twoKind();
  shutter.classList.toggle('video', isVideo);
  shutter.classList.toggle('bulb', !isVideo && state.mode === 'bulb');
  shutter.classList.toggle('second', !!two && !!firstShot);
  if (!clip) shutter.setAttribute('aria-label', isVideo ? 'Record video' : 'Take photo');
  $('btnLever').classList.toggle('ready', !!pending);
  updateFinderStamp();

  const badges = [];
  if (state.mode !== 'auto') badges.push([mode().name]);
  if (two === 1) badges.push([firstShot ? 'Exposure 2/2' : 'Exposure 1/2', firstShot ? 'hot' : '']);
  $('finder').classList.toggle('half-frame', two === 2);
  $('finder').classList.toggle('bottom-half', two === 2 && !!firstShot);
  if (two === 2) badges.push([firstShot ? 'Bottom half' : 'Top half', firstShot ? 'hot' : '']);
  if (state.style !== 'normal') badges.push([byId(STYLES, state.style).name]);
  if (state.gel !== 'none') badges.push([byId(GELS, state.gel).name + ' gel']);
  if (state.exposure) badges.push([evText(state.exposure) + ' EV']);
  const z = effectiveZoom();
  if (z > 1.01) badges.push([z.toFixed(1) + '×']);
  const bc = $('badges');
  bc.innerHTML = '';
  for (const [t, cls] of badges) {
    const s = document.createElement('span');
    s.className = 'badge' + (cls ? ' ' + cls : '');
    s.textContent = t;
    bc.appendChild(s);
  }
}

// ---------------- Import from library ----------------
function pickFile() { unlockAudio(); $('fileInput').click(); }
async function importFile(file, isSample = false) {
  if (!file || !renderer || busy) return;
  try {
    const img = await blobToImage(file);
    const max = Math.min(2048, renderer ? renderer.maxSize : 2048);
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    if (isSample && currentSource()) return;
    sample = isSample;
    importCanvas = c;
    if (state.capture === 'video') {
      state.capture = 'photo';
      if (!isSample) save();
    }
    camera.stop();
    sourceKind = 'image';
    fitFinder();
    uploadedSrc = null;
    if (twoKind() !== 2) firstShot = null;
    zoom = 1;
    hideReview();
    $('finderMsg').hidden = true;
    updateUI();
    if (!isSample) toast('Turn the lens & film dials, then press the shutter');
  } catch (e) {
    if (isSample) showFinderMsg('Use your camera or choose a photo.');
    else toast('Couldn\'t open that image');
  }
}

// ---------------- Film pack ----------------
function openPack() {
  $('packView').querySelector('.pack-card').classList.remove('loading');
  pushOverlay($('packView'));
}

// ---------------- Settings ----------------
function applyTheme() {
  document.body.dataset.theme = state.theme;
}

function buildSettings() {
  const tr = $('themeRow');
  tr.innerHTML = '';
  for (const t of THEMES) {
    const b = document.createElement('button');
    b.className = 'theme-sw';
    b.style.background = t.css;
    b.title = t.name;
    b.setAttribute('aria-label', t.name + ' grip');
    b.dataset.id = t.id;
    b.addEventListener('click', () => { state.theme = t.id; save(); applyTheme(); markActive(tr, t.id); });
    tr.appendChild(b);
  }
  const fs = $('formatSeg');
  fs.innerHTML = '';
  for (const id of FORMAT_ORDER) {
    const f = FORMATS[id];
    const b = document.createElement('button');
    b.dataset.v = id;
    b.textContent = `${f.name} · ${f.dims}`;
    b.addEventListener('click', () => { setFormat(id); syncSettings(); });
    fs.appendChild(b);
  }
  for (const b of $('devSeg').children) b.addEventListener('click', () => { state.develop = b.dataset.v; save(); syncSettings(); });

  const bind = (id, key, after) => {
    const el = $(id);
    el.addEventListener('change', () => { state[key] = el.checked; save(); after && after(); updateUI(); });
  };
  bind('setAutoPrint', 'autoPrint');
  bind('setPack', 'pack', () => { if (state.pack && state.packLeft <= 0) state.packLeft = 10; });
  bind('setVideoSound', 'videoSound');
  const seg = (elId, list, key, label = (it) => it.name) => {
    const el = $(elId);
    el.innerHTML = '';
    for (const it of list) {
      const b = document.createElement('button');
      b.dataset.v = it.id;
      b.textContent = label(it);
      b.addEventListener('click', () => { state[key] = it.id; save(); syncSettings(); updateUI(); });
      el.appendChild(b);
    }
  };
  $('chooseFont').addEventListener('click', () => $('fontFile').click());
  $('fontFile').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) await changeCaptionFont(file);
  });
  $('resetFont').addEventListener('click', () => changeCaptionFont(null));
  seg('stampSeg', STAMP_MODES, 'stamp');
  seg('stampPosSeg', STAMP_POSITIONS, 'stampPos');
  seg('stampFmtSeg', STAMP_FORMATS, 'stampFmt', (it) => formatStamp(new Date(), 'date', 'lcd', it.id));
  bind('setMirror', 'mirror');
  bind('setGrid', 'grid');
  bind('setSound', 'sound', () => { sound.enabled = state.sound; });
  bind('setHaptic', 'haptic');
}

function syncCaptionFont() {
  const name = captionFontName();
  $('fontInfo').textContent = name ? name + ' · Saved on this device' : 'Choose a TTF or OTF file to use on this device.';
  $('resetFont').hidden = !name;
}

async function changeCaptionFont(file) {
  $('chooseFont').disabled = $('resetFont').disabled = true;
  try {
    await setCaptionFont(file);
    syncCaptionFont();
    toast(file ? 'Caption font saved on this device' : 'Default caption font restored');
  } catch {
    toast(file ? 'Could not save that font. Try a TTF or OTF file.' : 'Could not remove the font');
  } finally {
    $('chooseFont').disabled = $('resetFont').disabled = false;
  }
}

function syncSettings() {
  ensureFonts().then(syncCaptionFont);
  markActive($('themeRow'), state.theme);
  for (const b of $('formatSeg').children) b.classList.toggle('active', b.dataset.v === state.format);
  for (const b of $('devSeg').children) b.classList.toggle('active', b.dataset.v === state.develop);
  for (const [id, key] of [['stampSeg', 'stamp'], ['stampPosSeg', 'stampPos'], ['stampFmtSeg', 'stampFmt']]) {
    for (const b of $(id).children) b.classList.toggle('active', b.dataset.v === state[key]);
  }
  $('setAutoPrint').checked = state.autoPrint;
  $('setPack').checked = state.pack;
  $('setVideoSound').checked = state.videoSound;
  $('setMirror').checked = state.mirror;
  $('setGrid').checked = state.grid;
  $('setSound').checked = state.sound;
  $('setHaptic').checked = state.haptic;
  updateStorageInfo();
  syncInstallUI();
}
function openSettings() {
  hideReview();
  syncSettings();
  pushOverlay($('settingsView'));
}

function setFormat(id) {
  state.format = id;
  zoom = 1;
  firstShot = null;
  save();
  fitFinder();
  hideReview();
  updateUI();
}

// ---------------- Install prompt ----------------
const installIntro = $('installIntro');
let deferredInstall = null;
let installed = isStandalone();

function syncInstallUI() {
  const canPrompt = !installed && !!deferredInstall;
  $('btnInstall').hidden = $('installNow').hidden = !canPrompt;
  $('iosSteps').hidden = !isIOS || canPrompt;
  $('androidSteps').hidden = !isAndroid || canPrompt;
  const help = $('installHelp');
  if (installed) help.textContent = 'Pocket Instant is installed.';
  else if (isIOS) help.textContent = 'In Safari, tap Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.';
  else if (isAndroid) help.textContent = 'In Chrome, open the ⋮ menu and choose Add to Home screen or Install app.';
  else help.textContent = 'Use the install icon in your browser’s address bar if available.';
}

function showInstallIntro() {
  if (installed || state.installIntroSeen || !(isIOS || isAndroid) || !installIntro.showModal) return;
  syncInstallUI();
  installIntro.showModal();
  state.installIntroSeen = true;
  save();
}

async function installApp() {
  if (!deferredInstall) return;
  const prompt = deferredInstall;
  deferredInstall = null;
  try {
    await prompt.prompt();
    if (installIntro.open) installIntro.close();
  } catch {
    // Keep the manual Home Screen steps available if the browser refuses.
    if (!installIntro.open) toast('Use the install instructions in Settings');
  }
  syncInstallUI();
}

// Chrome can offer installation after the first screen is already visible.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  syncInstallUI();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  deferredInstall = null;
  state.installIntroSeen = true;
  save();
  if (installIntro.open) installIntro.close();
  syncInstallUI();
  toast('Installed! Find Pocket Instant on your home screen');
});

// ---------------- Events ----------------
function bindEvents() {
  $('btnFlash').addEventListener('click', () => {
    if (mode().flash) { toast(`${mode().name} mode always uses the flash`); return; }
    const order = ['auto', 'on', 'off'];
    state.flash = order[(order.indexOf(state.flash) + 1) % order.length];
    save(); updateUI(); playClick();
  });
  $('btnTimer').addEventListener('click', () => {
    const order = [0, 2, 10];
    state.timer = order[(order.indexOf(state.timer) + 1) % order.length];
    save(); updateUI(); playClick();
  });
  $('btnFormat').addEventListener('click', () => {
    const i = FORMAT_ORDER.indexOf(state.format);
    setFormat(FORMAT_ORDER[(i + 1) % FORMAT_ORDER.length]);
    playClick();
    toast(`${fmt().name} film · ${fmt().dims} mm`, 1400);
  });
  $('btnCapture').addEventListener('click', async () => {
    if (clip || busy) return;
    if (sourceKind !== 'camera' && !(await startCamera())) return;
    state.capture = state.capture === 'video' ? 'photo' : 'video';
    firstShot = null;
    save(); playClick(); updateUI();
    if (state.capture === 'video') {
      if (!videoSupported()) toast('This browser can\'t record video');
      else toast('Video: press the shutter to record up to 8 seconds with your lens & film', 2600);
    }
  });
  $('btnFlip').addEventListener('click', async () => {
    playClick();
    if (sourceKind !== 'camera') return;
    zoom = 1;
    await startCamera(camera.facing === 'user' ? 'environment' : 'user');
  });

  $('btnSettings').addEventListener('click', openSettings);
  $('btnSettingsBack').addEventListener('click', closeTopOverlay);
  $('btnInstall').addEventListener('click', installApp);
  $('installNow').addEventListener('click', installApp);

  // Back buttons.
  $('btnMenu').addEventListener('click', () => { unlockAudio(); playClick(); openMenu(); });
  $('btnReset').addEventListener('click', resetDials);
  $('btnAlbum').addEventListener('click', openAlbum);
  $('btnImport').addEventListener('click', pickFile);
  $('btnImportAlt').addEventListener('click', pickFile);
  $('fileInput').addEventListener('change', (e) => { importFile(e.target.files[0]); e.target.value = ''; });
  $('useCamera').addEventListener('click', () => startCamera());
  $('reviewTag').addEventListener('click', pullLever);
  $('btnEnableCam').addEventListener('click', () => { unlockAudio(); startCamera(); });
  $('btnAlbumBack').addEventListener('click', closeTopOverlay);
  $('btnSheetClose').addEventListener('click', closeTopOverlay);
  $('sheetScrim').addEventListener('click', closeTopOverlay);

  // Print lever: rotates as you press it, prints when released.
  const lever = $('btnLever');
  lever.addEventListener('pointerdown', () => { unlockAudio(); if (!leverBusy) lever.classList.add('pulled'); });
  lever.addEventListener('pointerleave', () => { if (!leverBusy) lever.classList.remove('pulled'); });
  lever.addEventListener('click', pullLever);

  // Shutter.
  const sh = $('btnShutter');
  sh.addEventListener('pointerdown', (e) => {
    unlockAudio();
    sh.classList.add('pressed');
    if (state.capture === 'photo' && state.mode === 'bulb' && sourceKind === 'camera') {
      e.preventDefault();
      try { sh.setPointerCapture(e.pointerId); } catch {}
      startBulb();
    }
  });
  const release = () => { sh.classList.remove('pressed'); if (bulb) finishBulb(); };
  sh.addEventListener('pointerup', release);
  sh.addEventListener('pointercancel', release);
  sh.addEventListener('lostpointercapture', release);
  sh.addEventListener('click', () => {
    if (state.capture === 'video') { toggleVideo(); return; }
    if (state.mode === 'bulb' && sourceKind === 'camera') return;
    shoot();
  });
  sh.addEventListener('contextmenu', (e) => e.preventDefault());

  // Print view.
  $('printEl').addEventListener('click', () => { if (developState) finishDevelop(); });
  $('captionInput').addEventListener('input', (e) => {
    if (!current) return;
    current.rec.caption = e.target.value;
    finishDevelop();
    rerenderPrint();
  });
  $('captionInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  const fillSel = (el, list, label = (o) => o.name) => {
    el.innerHTML = '';
    for (const o of list) el.appendChild(new Option(label(o), o.id));
  };
  fillSel($('stampSel'), STAMP_MODES);
  fillSel($('stampPosSel'), STAMP_POSITIONS);
  fillSel($('stampFmtSel'), STAMP_FORMATS);
  const stampChanged = (key) => (e) => {
    if (!current) return;
    const rec = current.rec;
    rec[key] = state[key] = e.target.value;
    if (key !== 'stamp' && rec.stamp === 'off') { rec.stamp = state.stamp = 'date'; $('stampSel').value = 'date'; }
    rec.stamp = $('stampSel').value;
    rec.stampPos = $('stampPosSel').value;
    rec.stampFmt = $('stampFmtSel').value;
    save(); updateUI(); finishDevelop(); rerenderPrint();
  };
  $('stampSel').addEventListener('change', stampChanged('stamp'));
  $('stampPosSel').addEventListener('change', stampChanged('stampPos'));
  $('stampFmtSel').addEventListener('change', stampChanged('stampFmt'));
  $('btnPrintSound').addEventListener('click', (e) => {
    e.stopPropagation();
    const v = $('printVideo');
    v.muted = !v.muted;
    $('btnPrintSound').textContent = v.muted ? '🔇' : '🔊';
    if (v.paused) v.play().catch(() => {});
  });
  $('btnShare').addEventListener('click', async () => {
    if (!(await sharePrint())) { savePrint(); }
  });
  $('btnDownload').addEventListener('click', savePrint);
  $('btnDone').addEventListener('click', closeTopOverlay);
  $('btnDelete').addEventListener('click', async () => {
    if (!current || current.rec.id == null) return;
    if (!confirm('Delete this print?')) return;
    const cur = current;
    if (cur.rendering) await cur.rendering;
    if (current !== cur) return;
    await album.remove(cur.rec.id);
    if (pending && pending.rec.id === current.rec.id) pending = null;
    refreshAlbumButton();
    updateShotsLeft();
    closeTopOverlay();
    toast('Print deleted');
  });

  // Film pack.
  $('btnLoadPack').addEventListener('click', async () => {
    const card = $('packView').querySelector('.pack-card');
    card.classList.remove('loading'); void card.offsetWidth; card.classList.add('loading');
    playMotor(0.6);
    haptic([30, 30, 30]);
    state.packLeft = 10; save(); updateUI();
    await wait(650);
    closeTopOverlay();
    toast('Fresh pack loaded: 10 shots');
  });
  $('btnPackCancel').addEventListener('click', closeTopOverlay);

  // Screen: pinch to zoom, double-tap resets, tap dismisses the review.
  const lcd = $('lcd');
  const pts = new Map();
  let pinch = null;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  lcd.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) pinch = { d: dist(), z: zoom };
  });
  lcd.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      zoom = clamp(pinch.z * dist() / Math.max(1, pinch.d), 1, 4);
      updateUI();
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  lcd.addEventListener('pointerup', up);
  lcd.addEventListener('pointercancel', up);
  lcd.addEventListener('click', (e) => { if (!e.target.closest('button')) hideReview(); });
  lcd.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) { zoom = 1; updateUI(); } });
  lcd.addEventListener('wheel', (e) => { e.preventDefault(); zoom = clamp(zoom * (e.deltaY < 0 ? 1.08 : 0.926), 1, 4); updateUI(); }, { passive: false });

  const relayout = () => { fitFinder(); layoutPrint(); if (!$('review').hidden && pending) showReview(pending.photo); };
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', () => setTimeout(relayout, 300));

  // Release the camera in the background; resume on return.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (clip) stopVideo();
      if (sourceKind === 'camera') { camera.stop(); sourceKind = 'none'; }
    } else if (sourceKind === 'none' && renderer && $('finderMsg').hidden) {
      startCamera();
    }
  });

  // Keyboard (desktop): space/enter = shutter, P = print lever, C = reset dials, M = menu.
  window.addEventListener('keydown', (e) => {
    if (installIntro.open || overlayStack.length || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.target.classList && (e.target.classList.contains('dial') || e.target.classList.contains('thumbwheel'))) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      if (state.capture === 'video') toggleVideo(); else shoot();
    } else if (e.key === 'p' || e.key === 'P') pullLever();
    else if (e.key === 'c' || e.key === 'C') resetDials();
    else if (e.key === 'm' || e.key === 'M') openMenu();
  });
}

// ---------------- Date/time on the screen ----------------
function updateFinderStamp() {
  const el = $('finderStamp');
  const on = state.stamp !== 'off' && state.style !== 'datestamp';
  el.hidden = !on && state.style !== 'datestamp';
  if (state.style === 'datestamp') {
    el.classList.add('border');
    el.textContent = 'Date Stamp style: ' + formatStamp(new Date(), state.stamp === 'datetime' ? 'datetime' : 'date', 'print', state.stampFmt);
    return;
  }
  if (!on) return;
  const border = state.stampPos === 'border';
  el.classList.toggle('border', border);
  el.textContent = border
    ? 'On border: ' + formatStamp(new Date(), state.stamp, 'print', state.stampFmt)
    : formatStamp(new Date(), state.stamp, 'lcd', state.stampFmt);
}

// ---------------- Local storage & offline ----------------
async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {}
}

async function updateShotsLeft() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      shotsLeft = Math.max(0, Math.floor(((e.quota || 0) - (e.usage || 0)) / 450e3));
    }
  } catch { shotsLeft = null; }
  updateUI();
}

const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(0.1, b / 1e6).toFixed(1) + ' MB');
async function updateStorageInfo() {
  const el = $('storageInfo');
  const parts = [];
  try {
    const list = await album.all();
    const vids = list.filter((r) => r.type === 'video').length;
    parts.push(`${list.length - vids} photo print${list.length - vids === 1 ? '' : 's'} and ${vids} video${vids === 1 ? '' : 's'} saved in your album.`);
  } catch {}
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      parts.push(`Using ${mb(e.usage || 0)} of ${mb(e.quota || 0)} available.`);
    }
    if (navigator.storage && navigator.storage.persisted) {
      parts.push((await navigator.storage.persisted()) ? 'Protected from automatic clean-up ✓' : 'Tip: install the app to protect your album from automatic clean-up.');
    }
  } catch {}
  parts.push(navigator.serviceWorker && navigator.serviceWorker.controller ? 'Works offline ✓' : 'Offline mode will be ready next time you open the app.');
  el.textContent = parts.join(' ');
}

// ---------------- Boot ----------------
async function boot() {
  applyTheme();
  buildPrintStrips();
  buildSettings();
  bindEvents();
  bindThumbwheel();
  lensDial = new Dial($('lensDial'), {
    items: LENSES, get: () => state.lens, set: (id, quiet) => setLens(id, quiet),
    onTap: () => { playClick(); openEffects('lens'); }, onSettle: lensTip,
    ringWidth: 15, onRing: true,
  });
  filmDial = new Dial($('filmDial'), {
    items: FILMS, get: () => state.film, set: (id) => setFilm(id),
    onTap: () => { playClick(); openEffects('film'); },
  });
  fitFinder();
  updateUI();
  ensureFonts();
  refreshAlbumButton();
  updateShotsLeft();
  try {
    renderer = new Renderer(viewCanvas);
  } catch (e) {
    console.error(e);
    $('btnImportAlt').hidden = true;
    $('btnImport').disabled = true;
    showFinderMsg('Your browser doesn\'t support WebGL, which this camera needs for its effects.', false);
    return;
  }
  requestAnimationFrame(loop);
  setInterval(updateFinderStamp, 15000);
  if (installed) {
    if (!state.installIntroSeen) { state.installIntroSeen = true; save(); }
    requestPersistence();
  } else showInstallIntro();
  // Never block the first visit on a device permission prompt.
  let granted = false;
  try { granted = (await navigator.permissions.query({ name: 'camera' })).state === 'granted'; } catch {}
  if (granted && Camera.supported()) await startCamera(mode().facing || state.facing);
  else await loadSample();
}

boot();
