import { bindCreator, MAX_CREATOR_PHOTOS } from './creator.js?v=51';
import { bindMediaSave, printFile } from './media-save.js?v=51';
import { editCrop } from './reframe.js?v=51';
import { drawThumbnail } from './numbered.js?v=51';
import {
  FORMATS, FORMAT_ORDER, PX_PER_MM, FILM_BASE, FILMS, FILM_GROUPS, LENSES, STYLES, MODES, GELS, BODIES, THEMES, DEVELOP_SPEEDS, byId,
  VIDEO_MAX_SECONDS, STAMP_MODES, STAMP_POSITIONS, STAMP_FORMATS, DEFAULT_STAMP_FORMAT, STAMP_SCALE, DEFAULT_DEGREE,
} from './presets.js?v=51';
import { Renderer, cropFor } from './renderer.js?v=51';
import { Camera } from './camera.js?v=51';
import {
  composePrint, geometry, photoWindow, photoWindowFrac, FRAMES, canvasToBlob, printToBlob, isInstantPrint, ensureFonts, captionFontName, setCaptionFont, formatStamp, stampOf, drawSevenSeg, sevenSegWidth,
} from './print.js?v=51';
import { ClipRecorder, renderVideoPrint, videoSupported } from './video.js?v=51';
import { album } from './album.js?v=51';
import { bindZine } from './zine.js?v=51';
import { sound, unlockAudio, playShutter, playMotor, playBeep, playClick } from './sound.js?v=51';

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
let libraryPrintFilm;
let libraryPrintId = null;      // print made from this particular import
let failedImport = false;
const libraryActive = () => sourceKind === 'image' && !sample;
let uploadedSrc = null;
let zoom = 1;
let focusX = .5, focusY = .5;
function resetComposition() { zoom = 1; focusX = focusY = .5; }
function changedComposition() {
  if (libraryActive()) { libraryPrintId = null; pending = null; }
  updateUI();
}
let busy = false;
let firstShot = null;           // first exposure for double exposure / half-frame
let bulb = null;                // long-exposure accumulator
let sessionSeed = Math.random();
let sample = false;
let startingCamera = false;
let previewDirty = true;
let clip = null;                // active video recording
let pending = null;             // last shot, waiting for the print lever
let cancelCountdown = null;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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
const filmGroup = () => Object.keys(FILM_GROUPS).find(key => has(FILM_GROUPS[key], state.film)) || 'Instant';
const dialFilms = () => FILM_GROUPS[filmGroup()];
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
  if (libraryActive()) {
    p.crop[0] = clamp(focusX-p.crop[2]/2,0,1-p.crop[2]);
    p.crop[1] = clamp(focusY-p.crop[3]/2,0,1-p.crop[3]);
  }
  p.mirror = isMirrored();
  if (p.two && firstShot && l.id === state.lens) {
    p.hasB = true;
    p.cropB = firstShot.crop || cropFor(firstShot.w, firstShot.h, aspect, firstShot.zoom);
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
  finder.style.setProperty("--stamp-scale", STAMP_SCALE);
  finder.style.setProperty('--stamp-fs', clamp(h * .039, 10, 20).toFixed(1) + 'px');
  finder.style.setProperty('--letterbox', Math.max(0, (lh - h) / 2) + 'px');
  let dpr = sourceKind === 'image' ? 2 : Math.min(window.devicePixelRatio || 1, 2);
  const maxPixels = 1.3e6;
  if (w * h * dpr * dpr > maxPixels) dpr = Math.sqrt(maxPixels / (w * h));
  viewCanvas.width = Math.round(w * dpr);
  viewCanvas.height = Math.round(h * dpr);
}

function loop() {
  requestAnimationFrame(loop);
  if (!renderer || document.hidden) return;
  if (!busy && (!$('review').hidden || (overlayStack.length && $('effects').hidden))) return;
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
  if (startingCamera || busy || clip || !initRenderer()) return false;
  startingCamera = true;
  $('useCamera').disabled = true;
  $('useCamera').querySelector('span').textContent = 'Opening…';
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
    libraryPrintId = null;
    failedImport = false;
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
    $('useCamera').disabled = false;
    $('useCamera').querySelector('span').textContent = 'Use camera';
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
  if (!renderer.uploadSource(src)) throw new Error('Could not load the current photo');
  uploadedSrc = src;
  const p = buildParams(extra);
  if (p.hasB) p.ghost = 1;
  p.gel = byId(GELS, state.gel).rgb;
  return renderer.capture(p, w, h);
}

// Keep the shutter available to cancel a timer or finish a recording.
function setBusy(value) {
  busy = value;
  for (const el of document.querySelectorAll('.top-plate, .hud, .controls > :not(.shutter-unit)')) {
    el.inert = value;
  }
}

function countdown(sec) {
  const el = $('countdown');
  const shutter = $('btnShutter');
  el.hidden = $('cancelTimer').hidden = false;
  shutter.setAttribute('aria-label', 'Cancel timer');
  return new Promise(resolve => {
    let timer;
    function end(completed) {
      clearTimeout(timer);
      cancelCountdown = null;
      el.hidden = $('cancelTimer').hidden = true;
      shutter.setAttribute('aria-label', state.capture === 'photo' ? 'Take photo' : 'Record video');
      resolve(completed);
    }
    cancelCountdown = () => end(false);
    function tick() {
      if (document.hidden || !hasSource()) return end(false);
      if (!sec) return end(true);
      el.textContent = sec;
      el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
      playBeep(sec <= 2);
      haptic(15);
      sec--;
      timer = setTimeout(tick, 1000);
    }
    tick();
  });
}

function shutterBlink() {
  if (reduceMotion.matches) return;
  $('finder').animate([{ opacity: .08 }, { opacity: 1 }], { duration: 155, easing: 'ease-in' });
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

async function shoot(printNow = false) {
  if (busy || bulb || startingCamera) return;
  hideReview();
  if (!hasSource()) { toast('Start the camera or import a photo first'); return; }
  if (!checkPack()) return;
  setBusy(true);
  $('btnShutter').classList.add('busy');
  try {
    if (state.timer && sourceKind === 'camera' && !(await countdown(state.timer))) return;
    if (twoKind() && !firstShot) {
      takeFirstExposure();
      return;
    }
    const flash = await fireFlash();
    playShutter();
    haptic(35);
    let photo;
    try { photo = renderCapture({ flash: flash.power }); }
    finally { await flash.off(); }
    if (!flash.power) shutterBlink();
    firstShot = null;
    await finishShot(photo, printNow);
  } catch (e) {
    console.error(e);
    toast('Something went wrong taking that photo');
  } finally {
    setBusy(false);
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
  firstShot = { crop: libraryActive() ? buildParams().crop : null, canvas: c, w, h, zoom: effectiveZoom(), mirror: isMirrored() };
  renderer.uploadSecond(c);
  playShutter();
  haptic(25);
  shutterBlink();
  toast(twoKind() === 2 ? 'Top half captured. Frame the bottom half' : 'First exposure done. Now frame the second shot');
  updateUI();
}

// ---- Bulb (long exposure) ----
function startBulb() {
  if (busy || bulb || startingCamera) return;
  hideReview();
  if (sourceKind !== 'camera' || !hasSource()) { toast('Bulb mode needs the camera'); return; }
  if (!checkPack()) return;
  setBusy(true);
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
    bulb = null; setBusy(false); uploadedSrc = null;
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
    setBusy(false);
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
async function storeShot(rec, photo, printNow = false) {
  const printCanvas = await composePrint({ ...rec, photo, date: rec.created });
  rec.print = await printToBlob(printCanvas);
  try {
    rec.id = await album.add(rec);
  } catch (e) {
    console.warn('Album save failed', e);
    toast('Album unavailable. Save a copy before leaving this print.', 4500);
  }
  // Always give an unsaved shot a chance to be exported. A six-second
  // review could disappear before someone notices the storage failure.
  const stored = rec.id != null;
  failedImport = false;
  if (libraryActive()) { libraryPrintId = rec.id ?? null; libraryPrintFilm = rec.film; }
  if (stored && state.pack) { state.packLeft = Math.max(0, state.packLeft - 1); save(); }
  sessionSeed = Math.random();
  refreshAlbumButton();
  requestPersistence();
  if (printNow || state.autoPrint || !stored) {
    pending = null;
    await openPrint(rec, { photo, printCanvas, animate: stored });
  } else {
    pending = { rec, photo, printCanvas };
    showReview(photo);
    updateUI();
  }
}

async function finishShot(photoCanvas, printNow = false) {
  const created = Date.now();
  const photoBlob = await canvasToBlob(photoCanvas, 'image/jpeg', 0.93);
  await storeShot(newRecord('photo', created, photoBlob), photoCanvas, printNow);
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
  $('reviewBar').hidden = false;
  $('lcd').classList.add('reviewing');
  $('reviewStatus').textContent = pending.rec.id != null ? '' : 'Unsaved';
  updateFinderStamp();
  clearTimeout(showReview._t);
  showReview._t = setTimeout(hideReview, 6000);
}
function hideReview() {
  if ($('review').hidden) return;
  clearTimeout(showReview._t);
  $('review').hidden = true;
  $('reviewBar').hidden = true;
  $('lcd').classList.remove('reviewing');
  updateFinderStamp();
}

// ---------------- Print lever ----------------
async function pullLever() {
  if (busy || overlayStack.length) return;
  if (failedImport) { toast('Choose another image or take a new shot first.'); return; }
  const lever = $('btnLever');
  lever.classList.add('pulled');
  playClick();
  haptic(25);
  clearTimeout(pullLever.release);
  pullLever.release = setTimeout(() => lever.classList.remove('pulled'), 280);
  // PRINT on a fresh import is a capture. A subsequent pull reopens that
  // print by ID, even if a different record is now newest in the album.
  if (libraryActive() && (libraryPrintId == null || firstShot)) {
    $('toast').classList.remove('show');
    return shoot(true);
  }
  setBusy(true);
  try {
    await wait(280);
    let target = pending;
    if (!target && libraryActive()) {
      const rec = await album.get(libraryPrintId);
      if (!rec) { libraryPrintId = null; toast('Print removed. Pull again to make a new copy.'); return; }
      target = { rec };
    } else if (!target) {
      const list = await album.all();
      if (list.length) target = { rec: list[0] };
    }
    if (!target) { toast('Take a photo first, then pull the lever to print it'); return; }
    hideReview();
    const photo = target.photo || await blobToImage(target.rec.photo);
    const printCanvas = target.printCanvas || await blobToImage(target.rec.print);
    await openPrint(target.rec, { photo, printCanvas, animate: true });
    pending = null;
  } catch (e) {
    console.error(e);
    toast('Couldn\'t print that one');
  } finally {
    setBusy(false);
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
  if (startingCamera) return;
  if (clip) { if (clip.rec.elapsed >= 1) stopVideo(); return; }
  if (busy) return;
  hideReview();
  if (!videoSupported()) { toast('This browser can\'t record video'); return; }
  if (sourceKind !== 'camera' || !hasSource()) { toast('Video needs the camera. Tap ⟲ on the screen to switch back'); return; }
  if (!checkPack()) return;
  setBusy(true);
  let audio = null, torch = false;
  try {
    if (state.timer && !(await countdown(state.timer))) {
      setBusy(false);
      return;
    }
    if (lens().two || state.mode === 'bulb') toast(`${lens().two ? lens().name : mode().name} is for photos, so recording without it`);
    audio = await getMic();
    if (document.hidden || !camera.active) throw new Error('Camera interrupted');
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
    audio?.getTracks().forEach(track => track.stop());
    if (torch) await camera.setTorch(false);
    toast('Couldn\'t start recording');
    clip = null;
    setBusy(false);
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
    setBusy(false);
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
  const previous = document.activeElement;
  const behind = el === $('effects')
    ? [$('screenArea'), document.querySelector('.top-plate')]
    : [overlayStack.at(-1)?.el || $('app')];
  for (const layer of behind) layer.inert = true;
  el.hidden = false;
  overlayStack.push({ el, onClose, behind, previous });
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  history.pushState({ overlay: overlayStack.length }, '');
}
function closeTopOverlay() { if (overlayStack.length) history.back(); }
window.addEventListener('popstate', () => {
  const top = overlayStack.pop();
  if (!top) return;
  top.el.hidden = true;
  for (const layer of top.behind) layer.inert = false;
  top.previous?.focus({ preventScroll: true });
  top.onClose?.();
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
  const availH = Math.max(80, stage.clientHeight - 86);
  let w = availW, h = w * g.H / g.W;
  if (h > availH) { h = availH; w = h * g.W / g.H; }
  const el = $('printEl');
  $('slot').style.width = Math.round(w) + 20 + 'px';
  el.style.width = Math.round(w) + 'px';
  el.style.height = Math.round(h) + 'px';
  positionCaptionTab(rec, g, w, h);
  placeAt($('developPhoto'), g.frac);
  placeAt($('developVeil'), g.frac);
  const v = $('printVideo');
  placeAt(v, photoWindowFrac(rec.format, rec.style || 'normal'));
  v.style.filter = rec.style === 'collodion' ? COLLODION_CSS : '';
}

// Leave a written caption or border date unobstructed. On small prints the
// button also uses the row below the paper to keep a full-size touch target.
function positionCaptionTab(rec, g, w, h) {
  const tab = $('captionTab');
  const stamp = stampOf(rec);
  const dated = rec.style === 'datestamp' || (stamp.mode !== 'off' && stamp.pos === 'border');
  const written = !!rec.caption?.trim();
  const borderHeight = h * g.bottom.h / g.H;
  const onPaper = !FRAMES.find(f => f.id === rec.frame)?.theme && !dated && !written && borderHeight >= 48 && w >= (rec.type === 'video' ? 232 : 152);
  const parent = onPaper ? $('printEl') : $('printStatus');
  if (tab.parentElement !== parent) parent.prepend(tab);
  const kind = diaryKind(rec);
  if (kind) {
    tab.setAttribute('aria-controls',kind+'Editor');
    tab.querySelector('span').textContent = (rec[kind] ? 'Edit ' : 'Add ') + kind;
    tab.style.bottom = '';
    return;
  }
  const review = rec.frame === 'food-review';
  tab.setAttribute('aria-controls', review ? 'foodEditor' : 'captionRow');
  tab.querySelector('span').textContent = review ? (rec.foodReview ? 'Edit review' : 'Add review') : written ? 'Edit caption' : 'Add caption';
  tab.style.bottom = (borderHeight - 44) / 2 + 'px';
}

function fitCaptionKeyboard() {
  const viewport = window.visualViewport;
  const view = $('printView');
  if ($('captionRow').hidden && !view.classList.contains('caption-keyboard')) return;
  const raised = !$('captionRow').hidden && viewport && window.innerHeight - viewport.height > 100;
  view.classList.toggle('caption-keyboard', !!raised);
  if (!raised) return;
  view.style.setProperty('--keyboard-top', viewport.offsetTop + 'px');
  view.style.setProperty('--keyboard-height', viewport.height + 'px');
}

let foodRating = 0;
function showRating(value) {
  foodRating = value;
  Array.from($('foodStars').children).forEach((button,i) => {
    button.textContent = i < value ? '★' : '☆';
    button.setAttribute('aria-pressed', String(i+1 === value));
  });
}

function openFoodEditor() {
  const rec = current.rec;
  const form = $('foodForm');
  for (const key of ['restaurant','location','price']) {
    form.elements[key].value = rec.foodReview?.[key] || '';
  }
  form.elements.caption.value = rec.caption || '';
  showRating(rec.foodReview?.rating || 0);
  $('foodEditor').showModal();
}

function initFoodEditor() {
  for (let n=1;n<=5;n++) {
    const star = document.createElement('button');
    star.type = 'button';
    star.setAttribute('aria-label', n === 1 ? '1 star' : n+' stars');
    star.onclick = () => showRating(foodRating === n ? 0 : n);
    $('foodStars').append(star);
  }
  $('foodCancel').onclick = () => $('foodEditor').close();
  $('foodForm').onsubmit = e => {
    e.preventDefault();
    const values = new FormData(e.target);
    const rec = current.rec;
    rec.foodReview = {rating:foodRating};
    for (const key of ['restaurant','location','price']) rec.foodReview[key] = values.get(key).trim();
    rec.caption = $('captionInput').value = values.get('caption').trim();
    $('foodEditor').close();
    layoutPrint();
    rerenderPrint();
  };
}

function diaryKind(rec) {
  if (rec?.frame?.startsWith('passport-')) return 'trip';
  if (rec?.frame?.startsWith('music-')) return 'song';
}

function initDiaryEditor(kind) {
  const dialog = $(kind+'Editor');
  $(kind+'Cancel').onclick = () => dialog.close();
  $(kind+'Form').onsubmit = e => {
    e.preventDefault();
    const fields = new FormData(e.target);
    const rec = current.rec;
    rec[kind] = {};
    for (const [key,value] of fields) {
      if (key !== 'caption') rec[kind][key] = value.trim();
    }
    rec.caption = $('captionInput').value = fields.get('caption').trim();
    dialog.close();
    layoutPrint();
    rerenderPrint();
  };
}

function editCaption(editing) {
  if (editing) finishDevelop();
  const kind = diaryKind(current?.rec);
  if (editing && kind) {
    const rec = current.rec;
    const form = $(kind+'Form');
    form.reset();
    for (const input of form.querySelectorAll('input')) {
      input.value = input.name === 'caption' ? rec.caption || '' : rec[kind]?.[input.name] ?? input.defaultValue;
    }
    $(kind+'Editor').showModal();
    return;
  }
  if (editing && current?.rec.frame === 'food-review') return openFoodEditor();
  $('captionTab').hidden = editing;
  $('printStatus').hidden = editing;
  $('captionRow').hidden = !editing;
  const input = $('captionInput');
  if (editing) input.focus({ preventScroll: true });
  else {
    input.blur();
    layoutPrint();
  }
  fitCaptionKeyboard();
}

function markActive(container, id) {
  for (const el of container.children) {
    const active = (el.dataset.id ?? el.dataset.v) === id;
    el.classList.toggle('active', active);
    el.setAttribute('aria-pressed', String(active));
  }
}

const frameById = new Map(FRAMES.map(f => [f.id, f]));
const collectionFor = id => frameById.get(id)?.collection || 'Classic';
for (const key of ['favourites','recentFrames']) {
  state[key] = Array.isArray(state[key]) ? state[key].filter(id => frameById.has(id)) : [];
}

function rememberFrame(id) {
  if (!frameById.has(id)) return;
  state.recentFrames = [id, ...state.recentFrames.filter(value => value !== id)].slice(0, 8);
  save();
}

function updateFramePicker() {
  const picker = $('frameCollection'), star = $('starFrame');
  const previous = picker.value, id = current.rec.frame;
  const starred = state.favourites.includes(id);
  star.setAttribute('aria-pressed', String(starred));
  star.title = (starred ? 'Remove from favourites' : 'Add to favourites') + ' · ' + (frameById.get(id)?.name || 'Classic');
  star.setAttribute('aria-label', star.title);
  const lists = [
    ['Favourites', state.favourites], ['Recently used', state.recentFrames]
  ];
  for (const [label, ids] of lists) {
    const opt = Array.from(picker.options).find(o => o.value === label);
    opt.disabled = opt.hidden = !ids.length;
  }
  if (lists.some(([label, ids]) => previous === label && !ids.length)) picker.value = collectionFor(id);
}

function buildPrintStrips() {
  const strip = $('frameStrip');
  strip.innerHTML = '';
  const picker = $('frameCollection');
  const collection = f => f.collection || 'Classic';
  const names = new Set(FRAMES.map(collection));
  picker.replaceChildren(...['Favourites','Recently used',...names].map(name => new Option(name, name)));
  $('starFrame').onclick = () => {
    if (!current) return;
    const id = current.rec.frame;
    const remove = state.favourites.includes(id);
    state.favourites = remove ? state.favourites.filter(v => v !== id) : [id, ...state.favourites];
    save();
    const viewing = picker.value === 'Favourites';
    updateFramePicker();
    if (viewing) picker.onchange();
    toast(remove ? 'Removed from favourites' : 'Added to favourites', 1300);
  };
  picker.onchange = () => {
    const ids = picker.value === 'Favourites' ? state.favourites
      : picker.value === 'Recently used' ? state.recentFrames : null;
    for (const button of strip.children) {
      button.hidden = ids ? !ids.includes(button.dataset.id) : button.dataset.collection !== picker.value;
      button.style.order = ids ? String(ids.indexOf(button.dataset.id)) : '';
      if (button.hidden) continue;
      const icon = button.querySelector('canvas');
      if (!icon || icon.dataset.loaded) continue;
      icon.dataset.loaded = '1';
      drawThumbnail(icon, FRAMES.find(f => f.id === button.dataset.id))
        .catch(() => { delete icon.dataset.loaded; });
    }
    strip.scrollLeft = 0;
    strip.querySelector('.active:not([hidden])')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  for (const f of FRAMES) {
    const b = document.createElement('button');
    b.className = 'frame-sw';
    if (f.theme) {
      b.className = 'india-sw';
      const icon = document.createElement('canvas');
      icon.width = f.matte ? 102 : 150;
      icon.height = f.matte ? 102 : 90;
      icon.style.width = icon.width/3 + 'px';
      icon.style.height = icon.height/3 + 'px';
      icon.style.backgroundColor = f.paper || '#faf4e6';
      icon.setAttribute('aria-hidden','true');
      const title = document.createElement('span');
      title.textContent = f.name;
      const theme = document.createElement('small');
      theme.textContent = f.theme;
      title.append(theme);
      b.append(icon, title);
    } else b.style.background = f.swatch;
    b.title = f.name;
    b.setAttribute('aria-label', f.name + ' frame');
    b.dataset.id = f.id;
    b.addEventListener('click', () => {
      if (!current) return;
      current.rec.frame = f.id;
      state.frame = f.id;
      rememberFrame(f.id);
      updateFramePicker();
      markActive(strip, f.id);
      layoutPrint();
      finishDevelop();
      rerenderPrint();
    });
    b.dataset.collection = collection(f);
    strip.appendChild(b);
  }

}

function rerenderPrint() {
  if (!current) return;
  const cur = current;
  cur.renderFailed = false;
  const task = renderEdit().catch(() => {
    if (cur.rendering !== task) return;
    cur.renderFailed = true;
    if (current === cur) toast('Could not prepare this edit. Try choosing the frame again.');
  }).finally(() => {
    if (cur.rendering === task) cur.rendering = null;
  });
  cur.rendering = task;
}

async function renderEdit() {
  if (!current) return;
  const cur = current;
  const token = (cur.token = (cur.token || 0) + 1);
  const rec = cur.rec;
  // Video prints: refresh the frame over the playing clip right away.
  if (rec.type === 'video') { cur.exported = null; cur.overlayReady = prepareOverlay(cur); }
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
      if (token !== cur.token) return;
      cur.unsavedEdits = false;
      if (!current && !$('albumView').hidden) renderAlbum();
    } catch {
      if (token !== cur.token) return;
      cur.unsavedEdits = true;
      toast('Could not save those edits to your album. Save a copy.', 4000);
    }
    if (current === cur && !cur.exporting) $('developHint').textContent = albumStatus(cur);
  }
}

function syncPrintTools(rec) {
  markActive($('frameStrip'), rec.frame);
  const picker = $('frameCollection');
  updateFramePicker();
  picker.value = collectionFor(rec.frame);
  picker.onchange();
  $('captionInput').value = rec.caption || '';

}

const albumStatus = cur => cur.rec.id == null || cur.unsavedEdits ? 'Unsaved · Save a copy' : '';

async function openPrint(rec, opts = {}) {
  current = { rec, photo: opts.photo || await blobToImage(rec.photo), fromAlbum: !!opts.fromAlbum };
  setPrintImage(rec.print);
  current.thumb = URL.createObjectURL(rec.photo);
  $('frameStrip').style.setProperty('--thumb', `url("${current.thumb}")`);
  if (!opts.fromAlbum) rememberFrame(rec.frame);
  syncPrintTools(rec);
  $('btnDelete').hidden = !opts.fromAlbum;
  $('reframePrint').hidden = rec.type === 'video';
  setupPrintVideo(current);
  $('developHint').textContent = albumStatus(current);
  $('printView').classList.toggle('from-album', !!opts.fromAlbum);
  const el = $('printEl');
  el.classList.remove('ejecting', 'settled');
  $('developPhoto').hidden = true;
  $('developVeil').hidden = true;
  pushOverlay($('printView'), onPrintClosed);
  editCaption(false);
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
  $('btnCreate').hidden = isVideo;
  $('btnDownload').lastChild.textContent = isVideo ? 'Save video' : 'Save';
  if (!isVideo) { v.removeAttribute('src'); v.load(); return; }
  cur.clipUrl = URL.createObjectURL(cur.rec.clip);
  v.muted = true;
  syncPrintSound();
  v.src = cur.clipUrl;
  cur.overlayReady = prepareOverlay(cur);
}

function syncPrintSound() {
  const muted = $('printVideo').muted;
  const button = $('btnPrintSound');
  button.querySelector('use').setAttribute('href', muted ? '#i-muted' : '#i-sound');
  button.setAttribute('aria-label', muted ? 'Unmute video' : 'Mute video');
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
  mediaSave.dismiss();
  current?.exportController?.abort();
  if (current?.exporting) setActionsDisabled(false);
  finishDevelop(true);
  $('captionRow').hidden = true;
  fitCaptionKeyboard();
  const v = $('printVideo');
  v.pause(); v.removeAttribute('src'); v.load(); v.hidden = true;
  $('printOverlay').hidden = true;
  if (current) for (const k of ['url', 'clipUrl', 'thumb']) if (current[k]) URL.revokeObjectURL(current[k]);
  const print = current;
  current = null;
  if (!$('albumView').hidden) renderAlbum();
  else if (print?.completed && !print.fromAlbum && print.rec.id != null && !state.installIntroSeen && !installed) {
    if (state.firstPrintId == null) { state.firstPrintId = print.rec.id; save(); }
    else if (state.firstPrintId !== print.rec.id) showInstallIntro();
  }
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
  const ejectDur = reduceMotion.matches ? 0 : 1.5;
  el.style.setProperty('--eject-dur', ejectDur + 's');
  el.classList.add('ejecting');
  const stopMotor = playMotor(ejectDur || .4);
  haptic([20, 40, 20, 40, 20]);
  const dur = (DEVELOP_SPEEDS[state.develop] || 8) * 1000;
  const ds = developState = { start: performance.now() + ejectDur * 1000, dur, raf: 0, shook: false, stopMotor };
  $('skipDevelop').hidden = false;
  $('developHint').textContent = 'Printing…';
  $('printView').classList.add('developing');
  const step = () => {
    if (developState !== ds) return;
    const t = clamp((performance.now() - ds.start) / ds.dur, 0, 1);
    const left = Math.ceil((1 - t) * ds.dur / 1000);
    if (t > 0 && left !== ds.left) {
      ds.left = left;
      $('developHint').textContent = 'Developing · ' + left + 's';
    }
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
  developState.stopMotor?.();
  $('skipDevelop').hidden = true;
  $('printView').classList.remove('developing');
  developState = null;
  $('developPhoto').hidden = true;
  $('developVeil').hidden = true;
  const el = $('printEl');
  el.classList.remove('ejecting');
  el.classList.add('settled');
  if (!silent) {
    $('developHint').textContent = albumStatus(current);
    playPrintVideo();
  }
}

// Playful response to shaking a developing print.
window.addEventListener('devicemotion', (e) => {
  if (!developState || developState.shook) return;
  const a = e.acceleration || e.accelerationIncludingGravity;
  if (!a) return;
  const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
  if (mag > (e.acceleration ? 18 : 28)) {
    developState.shook = true;
    toast('Keep the print still while it develops.', 3200);
  }
});

// Batch and single saves use the same frame geometry and encoding.
function encodePrint(rec, clipUrl, overlay, onProgress, signal) {
  const style = rec.style || 'normal';
  return renderVideoPrint({
    clipUrl, overlay, onProgress, signal,
    rect: photoWindow(rec.format, style, OVERLAY_PX),
    filter: style === 'collodion' ? COLLODION_CSS : '',
  });
}

async function renderAlbumClip(rec, signal, progress) {
  if (!rec.clip?.size || !videoSupported()) throw new Error('Video unavailable');
  const photo = await blobToImage(rec.photo);
  const overlay = await composePrint({ ...rec, photo, hole:true, px:OVERLAY_PX, date:rec.created });
  const url = URL.createObjectURL(rec.clip);
  try {
    return await encodePrint(rec, url, overlay, progress, signal);
  } finally {
    URL.revokeObjectURL(url);
    overlay.width = overlay.height = 0;
  }
}

const mediaSave = bindMediaSave({ isIOS, renderClip:renderAlbumClip, downloadBlob, toast });

const openCreator = bindCreator({ pushOverlay, closeTopOverlay, mediaSave, blobToImage });

function setActionsDisabled(on) {
  // A framed video takes real time to encode. Keep the frame and text
  // stable until this export finishes, and allow Back to leave the print.
  for (const id of ['btnShare', 'btnDownload', 'btnCreate', 'btnDelete', 'captionTab']) $(id).disabled = on;
  for (const el of document.querySelectorAll('.print-tools > :not(.print-actions), #captionRow')) el.inert = on;
}

// Encode one edited clip at a time, using its final overlay.
async function ensureVideoExport() {
  const cur = current;
  cur.exporting = true;
  setActionsDisabled(true);
  const hint = $('developHint');
  try {
    finishDevelop();
    await cur.overlayReady;
    if (current !== cur) return;
    cur.exportController = new AbortController();
    const res = await encodePrint(cur.rec, cur.clipUrl, cur.overlay, p => {
      if (current === cur) hint.textContent = `Making your video print… ${Math.round(p * 100)}%`;
    }, cur.exportController.signal);
    if (current === cur) cur.exported = res;
  } catch (e) {
    if (current === cur) console.warn('Could not frame video', e);
  } finally {
    cur.exporting = false;
    if (current === cur) {
      hint.textContent = albumStatus(cur);
      setActionsDisabled(false);
    }
  }
}

async function waitForEdits(cur) {
  while (current === cur && cur.rendering) await cur.rendering;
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
async function savePrint(share = false) {
  const cur = current;
  if (!cur || cur.exporting || cur.saving) return;
  cur.saving = true;
  try {
    // Don't await anything before sharing a ready photo. Safari requires
    // the call to come directly from the user's tap.
    const prepared = !!cur.rendering || (cur.rec.type === 'video' && !cur.exported);
    if (cur.rendering) await waitForEdits(cur);
    if (current !== cur) return;
    if (cur.renderFailed) { toast('Edit unavailable. Choose the frame again.'); return; }
    if (cur.rec.type === 'video' && !cur.exported) {
      await ensureVideoExport();
      if (current !== cur) return;
      if (!cur.exported) {
        const { clip:blob, clipType:mime } = cur.rec;
        await mediaSave.single(printFile(cur.rec, {blob, mime}), {
          share, prepared:true, warning:'Could not add the frame. You can save the original clip instead.',
        });
        return;
      }
    }
    await mediaSave.single(printFile(cur.rec, cur.exported), {share, prepared});
  } catch {
    toast('Could not prepare this print. Try again.');
  } finally { cur.saving = false; }
}

// ---------------- Album ----------------
const setZinePhotos = bindZine({
  pushOverlay, closeTopOverlay, toast, isIOS, makeGalleryPrint, decodePhoto, blobToImage,
  downloadBlob(blob, name) {
    // The zine editor also produces photos and videos. PDFs and ZIPs stay downloads.
    if (isIOS && /^(image|video)\//.test(blob.type)) return mediaSave.single(blob);
    downloadBlob(blob, name);
  },
});
let albumUrls = [];
async function refreshAlbumButton() {
  try {
    const n = await album.count();
    $('albumCount').hidden = !n;
    $('albumCount').textContent = n > 999 ? '999+' : n;
  } catch (e) { console.warn(e); }
}

let albumGeneration = 0;
let visiblePrints = [];
let selecting = false;
let albumBusy = false;
const selectedPrints = new Set();

let albumFilter = '';
let momentNames = [];

function dayKey(rec) {
  const d = new Date(rec.created);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

function filteredPrints(list) {
  const picker = $('albumFilter');
  const moments = new Map(), days = new Map();
  for (const rec of list) {
    const day = dayKey(rec);
    days.set(day,(days.get(day)||0)+1);
    for (const name of rec.moments || []) moments.set(name,(moments.get(name)||0)+1);
  }
  momentNames = [...moments.keys()].sort((a,b)=>a.localeCompare(b));
  picker.replaceChildren(new Option('All prints ('+list.length+')',''));
  function group(label,keys,counts,prefix,format) {
    if (!keys.length) return;
    const section = document.createElement('optgroup');
    section.label = label;
    for (const key of keys) section.append(new Option(format(key)+' ('+counts.get(key)+')',prefix+key));
    picker.append(section);
  }
  const movies = list.filter(rec => rec.type === 'video').length;
  if (movies && movies < list.length) {
    picker.add(new Option('Photos (' + (list.length - movies) + ')', 'photos'));
    picker.add(new Option('Videos (' + movies + ')', 'videos'));
  }
  group('My albums',momentNames,moments,'moment:',name=>name);
  const date = new Intl.DateTimeFormat(undefined,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
  group('By day',[...days.keys()].sort().reverse(),days,'day:',key=>date.format(new Date(key+'T12:00:00')));
  picker.value = albumFilter;
  if (picker.selectedIndex < 0) picker.value = albumFilter = '';
  if (albumFilter === 'photos') return list.filter(rec => rec.type !== 'video');
  if (albumFilter === 'videos') return list.filter(rec => rec.type === 'video');
  if (albumFilter.startsWith('day:')) return list.filter(rec=>dayKey(rec) === albumFilter.slice(4));
  if (albumFilter.startsWith('moment:')) return list.filter(rec=>rec.moments?.includes(albumFilter.slice(7)));
  return list;
}

function initMoments() {
  const target = $('momentTarget'), input = $('momentName');
  $('albumFilter').onchange = e => {
    albumFilter = e.target.value;
    renderAlbum();
  };
  $('addMoment').onclick = () => {
    input.value = '';
    target.replaceChildren(new Option('Create new album',''),...momentNames.map(name=>new Option(name,name)));
    target.onchange();
    $('momentEditor').showModal();
  };
  target.onchange = () => {
    $('momentLabel').hidden = input.disabled = !!target.value;
  };
  $('momentCancel').onclick = () => $('momentEditor').close();
  $('momentForm').onsubmit = e => {
    e.preventDefault();
    const name = target.value || input.value.trim();
    if (!name) { input.value = ''; input.reportValidity(); return; }
    $('momentEditor').close();
    changeSelected('join',momentNames.find(n=>n.toLowerCase()===name.toLowerCase()) || name);
  };
  $('leaveMoment').onclick = () => changeSelected('leave',albumFilter.slice(7));
}

// Keep separate presentation orders for each album without changing capture dates.
const orderKey = () => 'pocket-order:' + albumFilter;
function orderedAlbum(list) {
  try {
    const ids = JSON.parse(localStorage.getItem(orderKey()) || '[]');
    const ranks = new Map(ids.map((id,i)=>[id,i]));
    return list.sort((a,b)=>(ranks.get(a.id) ?? -1)-(ranks.get(b.id) ?? -1));
  } catch { return list; }
}

function moveAlbum(step) {
  const grid = $('albumGrid');
  const buttons = Array.from(grid.children);
  const marked = b => selectedPrints.has(Number(b.dataset.id));
  const moving = buttons.filter(marked);
  if (step > 0) moving.reverse();
  for (const b of moving) {
    const i = buttons.indexOf(b), j = i+step;
    if (buttons[j] && !marked(buttons[j])) [buttons[i],buttons[j]] = [buttons[j],buttons[i]];
  }
  try { localStorage.setItem(orderKey(),JSON.stringify(buttons.map(b=>Number(b.dataset.id)))); }
  catch { toast('Could not save the new order.'); return; }
  grid.replaceChildren(...buttons);
  setZinePhotos(orderedAlbum(visiblePrints));
  moving[0]?.scrollIntoView({block:'nearest'});
  syncSelection();
}

function syncSelection() {
  const items = $('albumGrid').children;
  const count = selectedPrints.size;
  $('albumHeader').hidden = selecting;
  $('albumBrowse').hidden = selecting || !items.length;
  $('albumManage').hidden = $('albumTools').hidden = !selecting;
  const more = $('albumMore');
  if (!selecting || !count) more.setAttribute('aria-expanded','false');
  const expanded = more.getAttribute('aria-expanded') === 'true';
  $('albumActions').hidden = !expanded;
  const photosOnly = !visiblePrints.some(r => selectedPrints.has(r.id) && r.type === 'video');
  $('albumCreate').hidden = !expanded || count > MAX_CREATOR_PHOTOS;
  $('albumCreate').disabled = albumBusy || !photosOnly;
  $('albumCreate').textContent = !photosOnly ? 'Select only photos to create' :
    count > 1 ? 'Create collage' : 'Create with print';
  $('albumOrder').hidden = !expanded || count === items.length;
  const marked = Array.from(items, b=>selectedPrints.has(Number(b.dataset.id)));
  $('albumEarlier').disabled = albumBusy || !marked.some((v,i)=>v && marked[i-1]===false);
  $('albumLater').disabled = albumBusy || !marked.some((v,i)=>v && marked[i+1]===false);
  const inMoment = albumFilter.startsWith('moment:');
  $('leaveMoment').hidden = !inMoment;
  $('deletePrints').hidden = inMoment;
  $('albumFilter').disabled = albumBusy;
  $('shareSelected').hidden = !navigator.share;
  $('selectAllPrints').textContent = count === items.length ? 'Deselect all' : 'Select all';
  $('selectionCount').textContent = count ? count + ' selected' : 'Select prints';
  for (const id of ['selectPrints','cancelSelection','selectAllPrints','saveAllPrints']) $(id).disabled = albumBusy;
  for (const id of ['saveSelected','shareSelected','albumMore','copyPrints','deletePrints','addMoment','leaveMoment']) {
    $(id).disabled = albumBusy || !count;
  }
  for (const item of items) {
    if (selecting) item.setAttribute('aria-pressed', String(selectedPrints.has(Number(item.dataset.id))));
    else item.removeAttribute('aria-pressed');
  }
}

async function changeSelected(action, moment) {
  if (albumBusy || !selectedPrints.size) return;
  const ids = [...selectedPrints];
  const label = ids.length + (ids.length === 1 ? ' print' : ' prints');
  const deleting = action === 'delete';
  if (action === 'leave' && !confirm('Remove ' + label + ' from “' + moment + '”? Originals stay in All prints.')) return;
  if (deleting && !confirm('Permanently delete ' + label + ' from all Pocket Instant albums? This cannot be undone. Photos in your phone gallery will stay there.')) return;
  albumBusy = true;
  syncSelection();
  try {
    await album.batch(action, ids, moment);
    if (action === 'join') albumFilter = 'moment:' + moment;
    if (deleting) {
      if (ids.includes(libraryPrintId)) libraryPrintId = null;
      if (ids.includes(pending?.rec.id)) { pending = null; updateUI(); }
    }
    refreshAlbumButton();
    if (!$('albumView').hidden) {
      await renderAlbum();
      if (!deleting) $('albumGrid').scrollTop = 0;
    }
    if (action !== 'join') toast(label + ({delete:' deleted',duplicate:' duplicated',leave:' removed from album'})[action]);
  } catch {
    toast('Could not update the album. Check device storage and try again.');
  } finally {
    albumBusy = false;
    if (!$('albumView').hidden) syncSelection();
  }
}

async function renderAlbum() {
  const generation = ++albumGeneration;
  selectedPrints.clear();
  selecting = false;
  mediaSave.dismiss();
  $('albumMore').setAttribute('aria-expanded','false');
  $('albumHeader').hidden = false;
  $('albumCreate').hidden = $('albumTools').hidden = $('albumOrder').hidden = $('albumManage').hidden = $('albumActions').hidden = true;
  albumUrls.forEach((u) => URL.revokeObjectURL(u));
  albumUrls = [];
  const grid = $('albumGrid');
  $('makeZine').hidden = true;
  $('albumBrowse').hidden = true;
  grid.innerHTML = '';
  let list = [];
  try { list = await album.all(); } catch (e) { toast('Couldn\'t open the album'); }
  if (generation !== albumGeneration) return;
  list = orderedAlbum(filteredPrints(list));
  setZinePhotos(list);
  visiblePrints = list;
  $('makeZine').hidden = false;
  $('albumEmpty').hidden = list.length > 0;
  grid.hidden = !list.length;

  for (const rec of list) {
    const b = document.createElement('button');
    b.className = 'album-item';
    b.style.setProperty('--rot', (((rec.seed % 7) - 3) * 0.7).toFixed(1) + 'deg');
    const img = document.createElement('img');
    const u = URL.createObjectURL(rec.print);
    albumUrls.push(u);
    img.src = u; img.alt = rec.caption || 'Print from ' + new Date(rec.created).toLocaleString(); img.loading = 'lazy';
    b.appendChild(img);
    if (rec.type === 'video') {
      const vb = document.createElement('span');
      vb.className = 'vid-badge';
      vb.textContent = `▶ ${Math.round(rec.duration || 8)}s`;
      b.appendChild(vb);
    }
    b.dataset.id = rec.id;
    b.addEventListener('click', () => {
      if (albumBusy) return;
      if (!selecting) return openPrint(rec, { fromAlbum: true });
      if (selectedPrints.has(rec.id)) selectedPrints.delete(rec.id);
      else selectedPrints.add(rec.id);
      syncSelection();
    });
    grid.appendChild(b);
  }
  syncSelection();
}

function openAlbum() {
  albumFilter = '';
  hideReview();
  pushOverlay($('albumView'), () => {
    mediaSave.dismiss();
    albumGeneration++;
    selectedPrints.clear();
    selecting = false;
    albumUrls.forEach((u) => URL.revokeObjectURL(u));
    albumUrls = [];
    $('albumGrid').replaceChildren();
    visiblePrints = [];
    setZinePhotos([]);
  });
  renderAlbum();
}

// ---------------- Lens & film selection ----------------
const TWO_TIPS = {
  1: 'Double exposure: take two shots, layered on one print. Degree sets the blend',
  2: 'Take the top photo first, then the bottom photo',
};
function setLens(id, quiet) {
  hideReview();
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
  hideReview();
  if (state.film === id) return;
  state.film = id;
  save();
  updateUI();
}
function setDegree(v) {
  hideReview();
  state.degrees[state.lens] = Math.round(clamp(v, 0, 1) * 100) / 100;
  clearTimeout(setDegree._t);
  setDegree._t = setTimeout(save, 250);
  updateUI();
}
function resetDials() {
  hideReview();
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
    this.setItems(items);
    this._bind();
  }
  setItems(items) {
    this.items = items;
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
    b.setAttribute('aria-pressed', String(isActive(it)));
    if (list === MODES || list === STYLES) {
      s.innerHTML = `<svg aria-hidden="true"><use href="#i-${it.id}"/></svg>`;
    } else if (t) s.textContent = t;
    const st = swStyle && swStyle(it);
    if (st) Object.assign(s.style, st);
    const n = document.createElement('span');
    n.textContent = wide ? '' : it.name;
    const sb = sub && sub(it);
    if (sb) { const sm = document.createElement('small'); sm.textContent = sb; n.appendChild(sm); }
    b.append(s, n);
    b.addEventListener('click', () => {
      const i = Array.from($('sheetBody').querySelectorAll('.opt')).indexOf(b);
      playClick(); haptic(8); onPick(it); renderSheet();
      $('sheetBody').querySelectorAll('.opt')[i]?.focus({ preventScroll: true });
    });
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
  let items = isLens ? LENSES : dialFilms();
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
  const groups = $('filmGroups');
  groups.hidden = isLens;
  let buttons;
  function rebuildStrip() {
    strip.replaceChildren();
    buttons = items.map((item, i) => {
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

  }
  rebuildStrip();
  if (!isLens) {
    const remembered = new Map();
    groups.replaceChildren();
    for (const [key, stocks] of Object.entries(FILM_GROUPS)) {
      const tab = document.createElement('button');
      tab.textContent = key;
      tab.setAttribute('aria-pressed', String(items === stocks));
      tab.addEventListener('click', () => {
        if (items === stocks) return;
        remembered.set(items, index);
        items = stocks;
        index = remembered.get(stocks) ?? 0;
        setFilm(items[index].id);
        for (const other of groups.children) other.setAttribute('aria-pressed', String(other === tab));
        rebuildStrip();
        updateSelection();
        jump(index);
        queuePreviews();
      }, {signal});
      groups.append(tab);
    }
  }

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
      if (item.id === 'normal') $('effectDegree').textContent = 'Swipe to preview lenses';
      else degreeSlider($('effectDegree'));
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
    if (e.target.tagName === 'INPUT' || groups.contains(e.target)) return;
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
  const expanded = new Set();
  openSheet('Menu', (body) => {
    secTitle(body, 'Shooting mode');
    optGrid(body, MODES, { isActive: (m) => m.id === state.mode, onPick: (m) => setMode(m.id) });
    exposureSlider(body);
    if (state.lens !== 'normal') degreeSlider(body);
    const group = (title, value) => {
      const panel = document.createElement('details');
      panel.className = 'camera-details';
      panel.open = expanded.has(title);
      const summary = document.createElement('summary');
      summary.textContent = title;
      const currentValue = document.createElement('span');
      currentValue.textContent = value;
      summary.append(currentValue);
      panel.append(summary);
      panel.ontoggle = () => {
        if (panel.isConnected) panel.open ? expanded.add(title) : expanded.delete(title);
      };
      body.append(panel);
      return panel;
    };
    optGrid(group('Print layout', byId(STYLES, state.style).name), STYLES, { isActive: (s) => s.id === state.style, onPick: (s) => { state.style = s.id; save(); updateUI(); } });
    optGrid(group('Flash colour', byId(GELS, state.gel).name), GELS, {
      isActive: (g) => g.id === state.gel,
      onPick: (g) => {
        state.gel = g.id; save(); updateUI();
        if (g.id !== 'none' && resolvedFlash() === 'off') toast('Gels colour the flash. Turn the flash on to use them');
      },
      sw: (g) => (g.id === 'none' ? '∅' : ''),
      swStyle: (g) => (g.id === 'none' ? null : { background: `radial-gradient(circle at 35% 30%, #fff, ${g.css} 60%)` }),
    });
    optGrid(group('Camera presets', byId(BODIES, state.body)?.name || ''), BODIES, { isActive: (b) => b.id === state.body, onPick: applyBody, sw: (b) => b.name, sub: (b) => b.desc, wide: true });
    const row = document.createElement('div');
    row.className = 'menu-row';
    const mk = (text, fn) => { const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = text; b.addEventListener('click', fn); row.appendChild(b); };
    // Run the picker in the tap. Settings must wait for this menu's history entry to close.
    mk('Import photo', () => { pickFile(); closeTopOverlay(); });
    mk('Settings', () => {
      const menu = overlayStack.at(-1);
      if (menu?.el !== $('sheet') || menu.closing) return;
      menu.closing = true;
      const cleanup = menu.onClose;
      menu.onClose = () => { cleanup?.(); openSettings(); };
      closeTopOverlay();
    });
    body.appendChild(row);
  });
}

// ---------------- Brightness thumbwheel ----------------
function setExposure(v) {
  hideReview();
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
  if (libraryActive() && libraryPrintId != null && libraryPrintFilm !== state.film) {
    libraryPrintId = null;
    pending = null;
  }
  previewDirty = true;
  const flash = resolvedFlash();
  $('flashLabel').textContent = flash === 'auto' ? 'A' : flash.toUpperCase();
  $('btnFlash').classList.toggle('on', flash === 'on');
  $('timerLabel').textContent = state.timer ? state.timer + 'S' : '';
  $('btnTimer').classList.toggle('on', !!state.timer);
  $('formatLabel').textContent = fmt().name.toUpperCase();
  $('fmtGlyph').className = 'fmt-glyph ' + state.format;
  const isVideo = state.capture === 'video';
  $('btnCapture').querySelector('use').setAttribute('href', isVideo ? '#i-video' : '#i-camera');
  $('captureLabel').textContent = isVideo ? 'VIDEO' : 'PHOTO';
  $('btnCapture').setAttribute('aria-label', isVideo ? 'Switch to photo' : 'Switch to video');
  $('useCamera').hidden = sourceKind !== 'image';
  $('btnFlip').hidden = sourceKind !== 'camera';
  $('btnTimer').setAttribute('aria-label', 'Self-timer ' + (state.timer ? state.timer + ' seconds' : 'off'));
  $('btnFlash').setAttribute('aria-label', 'Flash ' + flash);
  $('btnCapture').setAttribute('aria-pressed', String(isVideo));
  $('sourceLabel').textContent = sample ? 'SAMPLE' : sourceKind === 'image' ? 'LIBRARY' : '';
  $('btnCapture').classList.toggle('video', isVideo);
  $('hudShots').textContent = state.pack ? String(state.packLeft).padStart(2, '0') + '/10' : '';
  $('hudShots').setAttribute('aria-label', state.pack ? state.packLeft + ' shots left in pack' : '');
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
  if (filmDial && filmDial.items !== dialFilms()) filmDial.setItems(dialFilms());
  else if (filmDial) filmDial.sync();
  $('expLabel').textContent = state.exposure ? Math.abs(state.exposure).toFixed(1) : '0';
  $('expLabel').parentElement.firstChild.textContent = state.exposure > 0 ? '+' : state.exposure < 0 ? '−' : '±';
  $('thumbwheel').setAttribute('aria-valuenow', state.exposure);

  const shutter = $('btnShutter');
  const two = twoKind();
  shutter.classList.toggle('video', isVideo);
  shutter.classList.toggle('bulb', !isVideo && state.mode === 'bulb');
  shutter.classList.toggle('second', !!two && !!firstShot);
  if (!clip && !cancelCountdown) shutter.setAttribute('aria-label', isVideo ? 'Record video' : 'Take photo');
  const printImport = libraryActive() && libraryPrintId == null && !failedImport;
  $('btnLever').classList.toggle('ready', !!pending || printImport);
  $('btnLever').setAttribute('aria-label', printImport ? 'Print imported photo' : 'Print lever: print the last shot');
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
async function decodePhoto(file) {
  const img = await blobToImage(file);
  const max = Math.min(2048, renderer?.maxSize || 2048);
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function importFile(file, isSample = false) {
  if (!file || busy || !initRenderer()) return;
  if (!isSample) {
    // The previous review is no longer the requested subject. Lock capture
    // while the native picker hands off a potentially large image.
    setBusy(true);
    hideReview();
    pending = null;
    libraryPrintId = null;
  }
  try {
    const canvas = await decodePhoto(file);
    if (isSample && (currentSource() || busy)) return;
    sample = isSample;
    importCanvas = canvas;
    if (!isSample) failedImport = false;
    if (state.capture === 'video') {
      state.capture = 'photo';
      if (!isSample) save();
    }
    camera.stop();
    sourceKind = 'image';
    fitFinder();
    uploadedSrc = null;
    if (twoKind() !== 2) firstShot = null;
    resetComposition();
    $('finderMsg').hidden = true;
    updateUI();
    if (!isSample) toast(twoKind() ? TWO_TIPS[twoKind()] : 'Drag to move · Pinch to zoom · Pull PRINT');
  } catch (e) {
    if (isSample) showFinderMsg('Use your camera or choose a photo.');
    else {
      failedImport = true;
      updateUI();
      toast('Could not open this image. Try a JPEG or PNG.', 4000);
    }
  } finally {
    if (!isSample) setBusy(false);
  }
}

// Zine imports use the print settings without touching the live camera,
// its GPU textures, the album or the simulated film pack.
async function makeGalleryPrint(file) {
  const photo = await decodePhoto(file);
  try {
    const created = Date.now();
    const settings = newRecord('photo', created, null);
    // Reuse a finished print's pixels, stripping any private file metadata.
    const framed = await isInstantPrint(file, photo);
    if (!framed) settings.photo = await canvasToBlob(photo,'image/jpeg',.96);
    const canvas = framed ? photo
      : await composePrint({ ...settings, photo, date: created });
    const print = await printToBlob(canvas);
    if (!print) throw new Error('Photo could not be framed');
    return { ...(framed ? {} : settings), id: 'gallery-' + created + '-' + settings.seed, created, print, gallery: true };
  } finally {
    photo.width = photo.height = 0;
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
  $('fontInfo').textContent = name ? name + ' · Saved on this device' : 'Pocket Print 54 · Default';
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
  markActive($('formatSeg'), state.format);
  markActive($('devSeg'), state.develop);
  for (const [id, key] of [['stampSeg', 'stamp'], ['stampPosSeg', 'stampPos'], ['stampFmtSeg', 'stampFmt']]) {
    markActive($(id), state[key]);
  }
  $('stampDetails').hidden = state.stamp === 'off';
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
    if (state.capture === 'photo' && !videoSupported()) { toast('Video recording is unavailable in this browser'); return; }
    state.capture = state.capture === 'video' ? 'photo' : 'video';
    firstShot = null;
    save(); playClick(); updateUI();
    if (state.capture === 'video') {
      toast('Press the shutter to record up to 8 seconds', 2000);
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
  initMoments();
  $('btnAlbum').addEventListener('click', openAlbum);
  $('selectPrints').onclick = $('cancelSelection').onclick = () => {
    selecting = !selecting;
    selectedPrints.clear();
    syncSelection();
    $(selecting ? 'cancelSelection' : 'selectPrints').focus({preventScroll:true});
  };
  $('albumCreate').onclick = () => {
    const prints = orderedAlbum([...visiblePrints]).filter(rec => selectedPrints.has(rec.id));
    if (!albumBusy && prints.length) openCreator(prints);
  };
  $('albumMore').onclick = () => {
    const more = $('albumMore');
    more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'));
    syncSelection();
  };
  $('selectAllPrints').onclick = () => {
    const items = $('albumGrid').children;
    if (selectedPrints.size === items.length) selectedPrints.clear();
    else for (const item of items) selectedPrints.add(Number(item.dataset.id));
    syncSelection();
  };
  $('saveAllPrints').onclick = $('saveSelected').onclick = $('shareSelected').onclick = event => {
    if (albumBusy) return;
    $('albumMore').setAttribute('aria-expanded', 'false');
    syncSelection();
    const list = orderedAlbum([...visiblePrints]);
    mediaSave.selection(selecting ? list.filter(rec => selectedPrints.has(rec.id)) : list,
      { share: event.currentTarget === $('shareSelected') });
  };
  $('albumEarlier').onclick = () => moveAlbum(-1);
  $('albumLater').onclick = () => moveAlbum(1);
  $('copyPrints').onclick = () => changeSelected('duplicate');
  $('deletePrints').onclick = () => changeSelected('delete');
  $('btnImport').addEventListener('click', pickFile);
  $('btnImportAlt').addEventListener('click', pickFile);
  $('fileInput').addEventListener('change', (e) => { importFile(e.target.files[0]); e.target.value = ''; });
  $('useCamera').addEventListener('click', () => startCamera());
  $('reviewTag').addEventListener('click', pullLever);
  $('reviewBack').addEventListener('click', hideReview);
  $('cancelTimer').addEventListener('click', () => cancelCountdown?.());
  $('albumShoot').addEventListener('click', closeTopOverlay);
  $('skipDevelop').addEventListener('click', () => finishDevelop());
  $('btnEnableCam').addEventListener('click', () => { unlockAudio(); startCamera(); });
  $('btnAlbumBack').addEventListener('click', closeTopOverlay);
  $('btnSheetClose').addEventListener('click', closeTopOverlay);
  $('sheetScrim').addEventListener('click', closeTopOverlay);

  // Use pointer capture so a pull can finish outside the small metal arm.
  const lever = $('btnLever');
  let pull = null;
  lever.addEventListener('pointerdown', e => {
    if (e.button || pull || busy) return;
    unlockAudio();
    lever.setPointerCapture(e.pointerId);
    pull = { id: e.pointerId, y: e.clientY };
    lever.classList.add('pulling');
  });
  lever.addEventListener('pointermove', e => {
    if (pull?.id !== e.pointerId) return;
    const travel = clamp((e.clientY - pull.y) / 38, 0, 1);
    lever.style.setProperty('--pull', (-8 - 37 * travel) + 'deg');
  });
  const releaseLever = e => {
    if (pull?.id !== e.pointerId) return;
    pull = null;
    lever.classList.remove('pulling');
    lever.style.removeProperty('--pull');
  };
  lever.addEventListener('lostpointercapture', releaseLever);
  lever.addEventListener('pointercancel', releaseLever);
  lever.addEventListener('pointerup', e => {
    if (pull?.id !== e.pointerId) return;
    const pulled = e.clientY - pull.y >= 20;
    releaseLever(e);
    if (pulled) pullLever();
  });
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
    if (cancelCountdown) { cancelCountdown(); return; }
    if (state.capture === 'video') { toggleVideo(); return; }
    if (state.mode === 'bulb' && sourceKind === 'camera') return;
    shoot();
  });
  sh.addEventListener('contextmenu', (e) => e.preventDefault());

  // Print view.
  window.visualViewport?.addEventListener('resize', fitCaptionKeyboard);
  window.visualViewport?.addEventListener('scroll', fitCaptionKeyboard);
  initFoodEditor();
  initDiaryEditor('trip');
  initDiaryEditor('song');
  $('captionTab').addEventListener('click', e => {
    e.stopPropagation();
    editCaption(true);
  });
  $('captionDone').addEventListener('click', () => editCaption(false));
  $('printEl').addEventListener('click', e => {
    if (!current || current.exporting) return;
    if (developState) { finishDevelop(); return; }
    const g = geometry(current.rec.format, 1);
    const paper = $('printEl').getBoundingClientRect();
    const y = (e.clientY - paper.top) / paper.height;
    // Cinematic captions sit in the lower letterbox bar.
    const start = g.bottom.y - (current.rec.style === 'cinematic' ? 10 : 0);
    if (y >= start / g.H) editCaption(true);
  });
  $('captionInput').addEventListener('input', (e) => {
    if (!current) return;
    current.rec.caption = e.target.value;
    rerenderPrint();
  });
  $('captionInput').addEventListener('keydown', e => {
    if (e.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    editCaption(false);
    $('captionTab').focus({ preventScroll: true });
  });
  $('btnPrintSound').addEventListener('click', (e) => {
    e.stopPropagation();
    const v = $('printVideo');
    v.muted = !v.muted;
    syncPrintSound();
    if (v.paused) v.play().catch(() => {});
  });
  $('btnCreate').onclick = async () => {
    const cur = current;
    if (!cur || cur.rec.type === 'video' || cur.saving || cur.creating) return;
    cur.creating = true;
    try {
      finishDevelop();
      if (cur.rendering) await waitForEdits(cur);
      if (current !== cur || overlayStack.at(-1)?.el !== $('printView')) return;
      if (cur.renderFailed) return toast('Edit unavailable. Choose the frame again.');
      openCreator([cur.rec]);
    } finally { cur.creating = false; }
  };
  $('btnShare').addEventListener('click', () => savePrint(true));
  $('btnDownload').addEventListener('click', () => savePrint());
  $('btnDone').addEventListener('click', () => {
    if (current) current.completed = true;
    closeTopOverlay();
  });
  $('reframePrint').onclick = async () => {
    const cur = current;
    if (!cur || cur.exporting || cur.rec.type === 'video') return;
    finishDevelop();
    const win = photoWindow(cur.rec.format,cur.rec.style);
    const pose = await editCrop(cur.photo,win.w/win.h,cur.rec.reframe);
    if (!pose || current !== cur) return;
    cur.rec.reframe = pose;
    rerenderPrint();
  };
  $('btnDelete').addEventListener('click', async () => {
    if (!current || current.rec.id == null) return;
    if (!confirm('Permanently delete this print from all Pocket Instant albums? This cannot be undone.')) return;
    const cur = current;
    if (cur.rendering) await waitForEdits(cur);
    if (current !== cur) return;
    try {
      await album.remove(cur.rec.id);
    } catch {
      toast('Could not delete this print. Please try again.');
      return;
    }
    if (libraryPrintId === cur.rec.id) libraryPrintId = null;
    if (pending?.rec.id === cur.rec.id) { pending = null; updateUI(); }
    refreshAlbumButton();
    if (current === cur) closeTopOverlay();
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
    if (e.target.closest('button') || !$('review').hidden || cancelCountdown) return;
    lcd.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) pinch = { d: dist(), z: zoom };
  });
  lcd.addEventListener('pointermove', (e) => {
    const old = pts.get(e.pointerId);
    if (!old) return;
    if (libraryActive() && pts.size === 1 && !busy) {
      const [x,y,w,h] = buildParams().crop;
      const rect = $('finder').getBoundingClientRect();
      const nx = clamp(x-(e.clientX-old.x)*w/rect.width,0,1-w);
      const ny = clamp(y-(e.clientY-old.y)*h/rect.height*(twoKind()===2?2:1),0,1-h);
      if (nx !== x || ny !== y) {
        focusX = nx+w/2; focusY = ny+h/2;
        changedComposition();
      }
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      zoom = clamp(pinch.z * dist() / Math.max(1, pinch.d), 1, 4);
      changedComposition();
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  lcd.addEventListener('pointerup', up);
  lcd.addEventListener('pointercancel', up);
  lcd.addEventListener('click', (e) => { if (!e.target.closest('button')) hideReview(); });
  lcd.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) { resetComposition(); changedComposition(); } });
  lcd.addEventListener('wheel', (e) => { e.preventDefault(); zoom = clamp(zoom * (e.deltaY < 0 ? 1.08 : 0.926), 1, 4); changedComposition(); }, { passive: false });

  const relayout = () => { fitFinder(); layoutPrint(); if (!$('review').hidden && pending) showReview(pending.photo); };
  window.addEventListener('resize', relayout);
  if (window.ResizeObserver) new ResizeObserver(layoutPrint).observe($('printStage'));
  window.addEventListener('orientationchange', () => setTimeout(relayout, 300));

  // Release the camera in the background; resume on return.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelCountdown?.();
      if (clip) stopVideo();
      if (sourceKind === 'camera') { camera.stop(); sourceKind = 'none'; }
    } else if (sourceKind === 'none' && renderer && $('finderMsg').hidden) {
      startCamera();
    }
  });

  // Keyboard (desktop): space/enter = shutter, P = print lever, C = reset dials, M = menu.
  window.addEventListener('keydown', (e) => {
    if ($('saveDialog').open || $('cropDialog').open || $('momentEditor').open || $('songEditor').open || $('tripEditor').open || $('foodEditor').open || installIntro.open || $('largeCover').open) return;
    if (e.key === 'Escape' && e.target.tagName !== 'SELECT') {
      if (selecting && overlayStack.at(-1)?.el === $('albumView')) {
        if (!$('albumActions').hidden) $('albumMore').click();
        else $('cancelSelection').click();
      } else if (overlayStack.length) closeTopOverlay();
      else if (cancelCountdown) cancelCountdown();
      else hideReview();
      return;
    }
    if (overlayStack.length || e.repeat || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.target.classList && (e.target.classList.contains('dial') || e.target.classList.contains('thumbwheel'))) return;
    if (busy && !['Space', 'Enter'].includes(e.code)) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      if (cancelCountdown) cancelCountdown();
      else if (state.capture === 'video') toggleVideo(); else shoot();
    } else if (e.key === 'p' || e.key === 'P') pullLever();
    else if (e.key === 'c' || e.key === 'C') resetDials();
    else if (e.key === 'm' || e.key === 'M') openMenu();
  });
}

// ---------------- Date/time on the screen ----------------
function updateFinderStamp() {
  const el = $('finderStamp');
  const record = (!$('review').hidden && pending) ? pending.rec : state;
  const stamp = stampOf(record);
  const when = record === state ? new Date() : new Date(record.created);
  const dateStyle = record.style === 'datestamp';
  el.hidden = stamp.mode === 'off' && !dateStyle;
  if (el.hidden) return;
  const border = dateStyle || stamp.pos === 'border';
  el.classList.toggle('border', border);
  const text = (border ? 'Border · ' : '') +
    formatStamp(when, stamp.mode === 'off' ? 'date' : stamp.mode, border ? 'print' : 'lcd', stamp.fmt);
  if (el.textContent === text) return;
  if (border) {
    el.textContent = text;
    return;
  }
  // Use the print's LCD lettering at a fixed resolution. CSS scales it with the finder.
  const digits = document.createElement('canvas');
  const height = 40;
  digits.width = Math.ceil(sevenSegWidth(text, height)) + 24;
  digits.height = height + 24;
  digits.textContent = text;
  digits.setAttribute('aria-label', text);
  drawSevenSeg(digits.getContext('2d'), text, digits.width - 12, height + 12, height);
  el.replaceChildren(digits);
}

// ---------------- Local storage & offline ----------------
async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {}
}

const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(0.1, b / 1e6).toFixed(1) + ' MB');
// Some private or embedded browsers throw on access to serviceWorker.
const workers = (() => { try { return navigator.serviceWorker; } catch { return null; } })();
function checkOffline() {
  const worker = workers?.controller;
  $('offlineInfo').textContent = worker ? 'Checking offline access…' : 'Offline access is not ready yet.';
  worker?.postMessage('offline-status');
}

workers?.addEventListener('controllerchange', checkOffline);
workers?.addEventListener('message', event => {
  const data = event.data;
  if (data?.type !== 'offline-status' || event.source !== workers.controller) return;
  const el = $('offlineInfo');
  if (!data.camera) el.textContent = 'Offline access unavailable. Reopen while connected.';
  else if (!data.missing) el.textContent = 'Camera and frames ready offline ✓';
  else if (data.warming) el.textContent = 'Camera ready offline. Downloading frames and fonts…';
  else el.textContent = 'Camera ready offline. Reconnect to finish downloading extras.';
});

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
      parts.push((await navigator.storage.persisted()) ? 'Protected from automatic clean-up ✓' : 'Your browser may clear local storage when space runs low.');
    }
  } catch {}
  checkOffline();
  el.textContent = parts.join(' ');
}

// ---------------- Boot ----------------
function initRenderer() {
  if (renderer) return true;
  try {
    renderer = new Renderer(viewCanvas);
  } catch (e) {
    console.error(e);
    $('btnImportAlt').hidden = true;
    $('btnImport').disabled = true;
    showFinderMsg('Your browser doesn\'t support WebGL, which this camera needs for its effects.', false);
    return false;
  }
  requestAnimationFrame(loop);
  setInterval(updateFinderStamp, 1000);
  return true;
}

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
    items: dialFilms(), get: () => state.film, set: (id) => setFilm(id),
    onTap: () => { playClick(); openEffects('film'); },
  });
  fitFinder();
  updateUI();
  ensureFonts();
  refreshAlbumButton();
  if (location.pathname.endsWith('/open52.html')) {
    $('btnEnableCam').textContent = 'Use camera';
    showFinderMsg('Open your album below, choose a photo or start the camera.');
    return;
  }
  if (!initRenderer()) return;
  if (installed) {
    if (!state.installIntroSeen) { state.installIntroSeen = true; save(); }
    requestPersistence();
  }
  // Never block the first visit on a device permission prompt.
  let granted = false;
  try { granted = (await navigator.permissions.query({ name: 'camera' })).state === 'granted'; } catch {}
  if (granted && Camera.supported()) await startCamera(mode().facing || state.facing);
  else await loadSample();
}

export const ready = boot();
