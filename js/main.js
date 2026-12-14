import {
  FORMATS, FORMAT_ORDER, PX_PER_MM, FILM_BASE, FILMS, LENSES, MODES, GELS, BODIES, THEMES, DEVELOP_SPEEDS, byId,
  VIDEO_MAX_SECONDS, STAMP_MODES, STAMP_POSITIONS,
} from './presets.js';
import { Renderer, cropFor } from './renderer.js';
import { Camera } from './camera.js';
import { composePrint, geometry, FRAMES, canvasToBlob, ensureFonts, formatStamp, stampOf } from './print.js';
import { ClipRecorder, renderVideoPrint, videoSupported, extFor } from './video.js';
import { album } from './album.js';
import { sound, unlockAudio, playShutter, playMotor, playBeep, playClick } from './sound.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ---------------- State ----------------
const DEFAULTS = {
  format: 'mini', film: 'natural', lens: 'standard', mode: 'auto', flash: 'auto', gel: 'none',
  timer: 0, exposure: 0, frame: 'classic', stamp: 'off', stampPos: 'photo', body: 'everyday', theme: 'blush',
  develop: 'quick', pack: false, packLeft: 10, mirror: true, grid: false, sound: true, haptic: true,
  tab: 'lens', facing: 'environment', capture: 'photo', videoSound: true,
};
const state = Object.assign({}, DEFAULTS, (() => { try { return JSON.parse(localStorage.getItem('pocket-instant') || '{}'); } catch { return {}; } })());
// Migrate the old boolean date stamp setting.
if ('dateStamp' in state) { if (state.dateStamp) state.stamp = 'date'; delete state.dateStamp; }
const save = () => { try { localStorage.setItem('pocket-instant', JSON.stringify(state)); } catch {} };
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
let doubleShot = null;          // first exposure for double-exposure mode
let bulb = null;                // long-exposure accumulator
let sessionSeed = Math.random();
let wantCamera = true;
let clip = null;                // active video recording
const OVERLAY_PX = 12;          // px/mm for video-print frames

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

function effectiveZoom() {
  return zoom * (mode().zoom || 1) * (state.lens === 'closeup' ? 1.3 : 1);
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

function buildParams(extra = {}) {
  const film = byId(FILMS, state.film);
  const m = mode();
  const l = lens();
  const p = { ...FILM_BASE, ...film.p };
  p.shadow = [...p.shadow]; p.highlight = [...p.highlight];
  const a = m.adj || {};
  p.exposure += (a.exposure || 0) + state.exposure * 0.4;
  p.contrast *= a.contrast || 1;
  p.saturation *= a.saturation || 1;
  p.temp += a.temp || 0;
  p.fade += a.fade || 0;
  p.vignette += a.vignette || 0;
  if (l.id === 'vignette') p.vignette += 0.7;
  if (l.id === 'leak') p.leak = 1.15;
  if (l.hue !== undefined) p.partialHue = l.hue;
  p.lens = l.id;
  p.seed = sessionSeed;

  const src = currentSource();
  const [sw, sh] = srcDims(src);
  p.crop = cropFor(sw, sh, imgAspect(), effectiveZoom());
  p.mirror = isMirrored();
  if (doubleShot && state.mode === 'double') {
    p.double = true;
    p.cropB = cropFor(doubleShot.w, doubleShot.h, imgAspect(), doubleShot.zoom);
    p.mirrorB = doubleShot.mirror;
    p.ghost = 0.6;
  }
  return Object.assign(p, extra);
}

// ---------------- Viewfinder ----------------
function fitFinder() {
  const area = $('finderArea');
  const cs = getComputedStyle(area);
  const aw = area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = area.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const ar = imgAspect();
  let w = aw, h = aw / ar;
  if (h > ah) { h = ah; w = ah * ar; }
  w = Math.max(80, Math.floor(w)); h = Math.max(80, Math.floor(h));
  const finder = $('finder');
  finder.style.width = w + 'px';
  finder.style.height = h + 'px';
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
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
  if (bulb) accumulateBulb();
  if (src === video || src !== uploadedSrc || bulb) {
    if (!renderer.uploadSource(src)) return;
    uploadedSrc = src;
  }
  renderer.draw(buildParams());
  if (clip && !clip.stopping) clipFrame();
}

// ---------------- Camera ----------------
function showFinderMsg(text, showEnable = true) {
  $('finderMsgText').textContent = text;
  $('btnEnableCam').hidden = !showEnable;
  $('finderMsg').hidden = false;
}

async function startCamera(facing = state.facing) {
  wantCamera = true;
  if (!Camera.supported()) {
    showFinderMsg(location.protocol === 'http:' && location.hostname !== 'localhost'
      ? 'The camera needs a secure (https://) connection. You can still print photos from your library.'
      : 'This browser can\'t open the camera. You can still print photos from your library.', false);
    return false;
  }
  try {
    await camera.start(facing);
    sourceKind = 'camera';
    uploadedSrc = null;
    state.facing = camera.facing;
    save();
    $('finderMsg').hidden = true;
    updateUI();
    return true;
  } catch (e) {
    console.warn(e);
    sourceKind = importCanvas ? 'image' : 'none';
    const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    showFinderMsg(denied
      ? 'Camera access was blocked. Allow the camera for this site in your browser settings, then tap below.'
      : e && e.name === 'NotFoundError' ? 'No camera found on this device.' : 'Couldn\'t start the camera. Tap to try again.', true);
    return false;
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
  if (p.double) p.ghost = 1;
  const gel = byId(GELS, state.gel);
  p.gel = gel.rgb;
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
  if (!hasSource()) { toast('Start the camera or import a photo first'); return; }
  if (!checkPack()) return;
  busy = true;
  $('btnShutter').classList.add('busy');
  try {
    if (state.timer && sourceKind === 'camera') await countdown(state.timer);

    if (state.mode === 'double' && !doubleShot) {
      takeFirstExposure();
      return;
    }
    const flash = await fireFlash();
    playShutter();
    haptic(35);
    const photo = renderCapture({ flash: flash.power });
    await flash.off();
    if (!flash.power) blink(0.55);
    doubleShot = null;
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
  c.getContext('2d').drawImage(src, 0, 0, w, h);
  doubleShot = { canvas: c, w, h, zoom: effectiveZoom(), mirror: isMirrored() };
  renderer.uploadSecond(c);
  playShutter();
  haptic(25);
  blink(0.5);
  toast('First exposure done. Now frame the second shot');
  updateUI();
}

// ---- Bulb (long exposure) ----
function startBulb() {
  if (busy || bulb) return;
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
    const photo = renderCapture();
    bulb = null;
    uploadedSrc = null;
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

async function finishShot(photoCanvas) {
  const created = Date.now();
  const photoBlob = await canvasToBlob(photoCanvas, 'image/jpeg', 0.93);
  const rec = {
    type: 'photo', created, format: state.format, film: state.film, lens: state.lens, mode: state.mode,
    frame: state.frame, caption: '', stamp: state.stamp, stampPos: state.stampPos, seed: (Math.random() * 1e9) | 0,
    photo: photoBlob,
  };
  const printCanvas = await composePrint({ ...rec, photo: photoCanvas, date: created });
  rec.print = await canvasToBlob(printCanvas, 'image/jpeg', 0.92);
  try { rec.id = await album.add(rec); } catch (e) { console.warn('Album save failed', e); toast('Couldn\'t save to the album (storage full?)'); }
  if (state.pack) { state.packLeft = Math.max(0, state.packLeft - 1); save(); }
  sessionSeed = Math.random();
  refreshAlbumButton();
  requestPersistence();
  await openPrint(rec, { photo: photoCanvas, printCanvas, animate: true });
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
  if (!videoSupported()) { toast('This browser can\'t record video'); return; }
  if (sourceKind !== 'camera' || !hasSource()) { toast('Video needs the camera. Tap ⟲ to switch back'); return; }
  if (!checkPack()) return;
  busy = true;
  try {
    if (state.timer) await countdown(state.timer);
    if (state.mode === 'double' || state.mode === 'bulb') toast(`${mode().name} is for photos, so recording normally`);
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
    $('finder').classList.add('recording');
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
  $('finder').classList.remove('recording');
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
  const rec = {
    type: 'video', created, format: state.format, film: state.film, lens: state.lens, mode: state.mode,
    frame: state.frame, caption: '', stamp: state.stamp, stampPos: state.stampPos, seed: (Math.random() * 1e9) | 0,
    photo: photoBlob, clip: blob, clipType: mime, duration: Math.min(VIDEO_MAX_SECONDS, Math.round(duration * 10) / 10),
  };
  const printCanvas = await composePrint({ ...rec, photo: poster, date: created });
  rec.print = await canvasToBlob(printCanvas, 'image/jpeg', 0.92);
  try { rec.id = await album.add(rec); } catch (e) { console.warn('Album save failed', e); toast('Couldn\'t save to the album (storage full?)'); }
  if (state.pack) { state.packLeft = Math.max(0, state.packLeft - 1); save(); }
  sessionSeed = Math.random();
  refreshAlbumButton();
  requestPersistence();
  await openPrint(rec, { photo: poster, printCanvas, animate: true });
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

function layoutPrint() {
  if (!current) return;
  const g = geometry(current.rec.format, 1);
  const stage = $('printStage');
  const availW = window.innerWidth - 48;
  const availH = Math.max(160, stage.clientHeight - 50);
  let w = availW, h = w * g.H / g.W;
  if (h > availH) { h = availH; w = h * g.W / g.H; }
  const el = $('printEl');
  el.style.width = Math.round(w) + 'px';
  el.style.height = Math.round(h) + 'px';
  const fr = g.frac;
  for (const id of ['developPhoto', 'developVeil', 'printVideo']) {
    const s = $(id).style;
    s.left = fr.left * 100 + '%'; s.top = fr.top * 100 + '%';
    s.width = fr.width * 100 + '%'; s.height = fr.height * 100 + '%';
  }
}

function buildFrameStrip() {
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
}
function markActive(container, id) {
  for (const el of container.children) el.classList.toggle('active', el.dataset.id === id);
}

async function rerenderPrint() {
  if (!current) return;
  const cur = current;
  const token = (cur.token = (cur.token || 0) + 1);
  const rec = cur.rec;
  // Video prints: refresh the frame over the playing clip right away.
  if (rec.type === 'video') { cur.exported = null; prepareOverlay(cur); }
  const pc = await composePrint({ ...rec, photo: cur.photo, date: rec.created });
  if (current !== cur || token !== cur.token) return;
  const blob = await canvasToBlob(pc, 'image/jpeg', 0.92);
  if (token !== cur.token) return;
  rec.print = blob;
  if (current === cur) setPrintImage(blob);
  clearTimeout(rerenderPrint._t);
  rerenderPrint._t = setTimeout(() => { if (rec.id != null) album.put(rec).then(refreshAlbumButton).catch(() => {}); }, 300);
}

async function openPrint(rec, opts = {}) {
  current = { rec, photo: opts.photo || await blobToImage(rec.photo), fromAlbum: !!opts.fromAlbum };
  setPrintImage(rec.print);
  markActive($('frameStrip'), rec.frame);
  $('captionInput').value = rec.caption || '';
  const st = stampOf(rec);
  $('stampSel').value = st.mode;
  $('stampPosSel').value = st.pos;
  $('btnDelete').hidden = !opts.fromAlbum;
  setupPrintVideo(current);
  $('developHint').textContent = '';
  const el = $('printEl');
  el.classList.remove('ejecting', 'settled');
  $('developPhoto').hidden = true;
  $('developVeil').hidden = true;
  pushOverlay($('printView'), onPrintClosed);
  layoutPrint();
  if (opts.animate) startDevelop(opts.printCanvas);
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
  const ov = await composePrint({ ...cur.rec, hole: true, px: OVERLAY_PX, date: cur.rec.created });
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
  if (current) for (const k of ['url', 'clipUrl']) if (current[k]) URL.revokeObjectURL(current[k]);
  current = null;
  if (sourceKind === 'image' && wantCamera) {
    importCanvas = null;
    startCamera();
  }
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
    const g = geometry(cur.rec.format, OVERLAY_PX);
    const res = await renderVideoPrint({
      clipUrl: cur.clipUrl, overlay: cur.overlay,
      rect: { x: g.ix, y: g.iy, w: g.iw, h: g.ih },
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
  if (!current) return;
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
  if (!current) return;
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
    const list = await album.all();
    const thumb = $('albumThumb');
    if (refreshAlbumButton.url) URL.revokeObjectURL(refreshAlbumButton.url);
    if (list.length && list[0].print) {
      refreshAlbumButton.url = URL.createObjectURL(list[0].print);
      thumb.style.backgroundImage = `url(${refreshAlbumButton.url})`;
    } else thumb.style.backgroundImage = '';
    $('albumCount').hidden = !list.length;
    $('albumCount').textContent = list.length;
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
  pushOverlay($('albumView'), () => { albumUrls.forEach((u) => URL.revokeObjectURL(u)); albumUrls = []; });
  renderAlbum();
}

// ---------------- Picker (Camera / Mode / Lens / Film / Gel) ----------------
function chip({ id, name, sw, swStyle, active, wide, onPick, title }) {
  const b = document.createElement('button');
  b.className = 'chip' + (active ? ' active' : '') + (wide ? ' wide-chip' : '');
  b.dataset.id = id;
  b.setAttribute('role', 'option');
  b.setAttribute('aria-selected', active ? 'true' : 'false');
  if (title) b.title = title;
  const s = document.createElement('span');
  s.className = 'sw';
  if (sw) s.textContent = sw;
  if (swStyle) Object.assign(s.style, swStyle);
  const n = document.createElement('span');
  n.className = 'nm';
  n.textContent = name;
  b.append(s, n);
  b.addEventListener('click', () => { playClick(); haptic(8); onPick(); });
  return b;
}

function renderPicker() {
  const picker = $('picker');
  picker.innerHTML = '';
  for (const t of $('tabs').children) t.classList.toggle('active', t.dataset.tab === state.tab);
  const add = (c) => picker.appendChild(c);
  if (state.tab === 'body') {
    BODIES.forEach((b) => add(chip({ id: b.id, name: b.desc, sw: b.name, wide: true, active: state.body === b.id, onPick: () => applyBody(b) })));
  } else if (state.tab === 'mode') {
    MODES.forEach((m) => add(chip({ id: m.id, name: m.name, sw: m.icon, active: state.mode === m.id, onPick: () => setMode(m.id) })));
  } else if (state.tab === 'lens') {
    LENSES.forEach((l) => add(chip({
      id: l.id, name: l.name, sw: l.icon, active: state.lens === l.id,
      swStyle: l.color ? { color: l.color, fontSize: '26px' } : null,
      onPick: () => { state.lens = l.id; save(); renderPicker(); updateUI(); },
    })));
  } else if (state.tab === 'film') {
    FILMS.forEach((f) => add(chip({
      id: f.id, name: f.name, active: state.film === f.id, swStyle: { background: f.swatch },
      onPick: () => { state.film = f.id; save(); renderPicker(); updateUI(); },
    })));
  } else if (state.tab === 'gel') {
    GELS.forEach((g) => add(chip({
      id: g.id, name: g.name, active: state.gel === g.id,
      sw: g.id === 'none' ? '∅' : '',
      swStyle: { background: g.id === 'none' ? '' : `radial-gradient(circle at 35% 30%, #fff, ${g.css} 60%)` },
      onPick: () => {
        state.gel = g.id; save(); renderPicker(); updateUI();
        if (g.id !== 'none' && resolvedFlash() === 'off') toast('Gels colour the flash. Turn the flash on to use them');
      },
    })));
  }
  const active = picker.querySelector('.active');
  if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
}

const MODE_TIPS = {
  double: 'Double exposure: take two shots and they\'ll be layered on one print',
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
  if (prev === 'double' && id !== 'double') doubleShot = null;
  save();
  renderPicker();
  updateUI();
  if (MODE_TIPS[id] && prev !== id) toast(MODE_TIPS[id], 3000);
  const m = mode();
  if (m.facing && sourceKind === 'camera' && camera.facing !== m.facing) startCamera(m.facing);
  else if (prev === 'selfie' && id !== 'selfie' && sourceKind === 'camera' && camera.facing === 'user') startCamera('environment');
}

function applyBody(b) {
  state.body = b.id;
  const s = b.set;
  for (const k of ['film', 'lens', 'flash', 'gel', 'stamp', 'stampPos', 'frame']) if (k in s) state[k] = s[k];
  if (s.format && s.format !== state.format) { state.format = s.format; zoom = 1; fitFinder(); }
  save();
  setMode(s.mode || 'auto');
  toast(`${b.name}: ${b.desc}`);
}

// ---------------- Top bar & badges ----------------
function updateUI() {
  const flash = resolvedFlash();
  const fb = $('btnFlash');
  fb.querySelector('use').setAttribute('href', flash === 'off' ? '#i-flash-off' : '#i-flash');
  $('flashLabel').textContent = flash === 'auto' ? 'Auto' : flash === 'on' ? 'On' : 'Off';
  fb.classList.toggle('on', flash === 'on');
  $('timerLabel').textContent = state.timer ? state.timer + 's' : 'Off';
  $('btnTimer').classList.toggle('on', !!state.timer);
  $('formatLabel').textContent = fmt().name;
  $('fmtGlyph').className = 'fmt-glyph ' + state.format;
  $('packCounter').hidden = !state.pack;
  $('packNum').textContent = state.packLeft;
  $('gridOverlay').hidden = !state.grid;
  $('exposure').value = state.exposure;

  const isVideo = state.capture === 'video';
  for (const b of $('captureSwitch').children) b.classList.toggle('active', b.dataset.v === state.capture);
  const shutter = $('btnShutter');
  shutter.classList.toggle('video', isVideo);
  shutter.classList.toggle('bulb', !isVideo && state.mode === 'bulb');
  shutter.classList.toggle('double-2', !isVideo && state.mode === 'double' && !!doubleShot);
  if (!clip) shutter.setAttribute('aria-label', isVideo ? 'Record video' : 'Take photo');
  updateFinderStamp();

  const badges = [];
  if (sourceKind === 'image') badges.push(['Library photo · tap ⟲ for camera', 'hot']);
  if (state.capture === 'video') badges.push(['Video · 8s', 'hot']);
  if (state.mode !== 'auto') badges.push([mode().name]);
  if (state.mode === 'double') badges.push([doubleShot ? 'Exposure 2 of 2' : 'Exposure 1 of 2', doubleShot ? 'hot' : '']);
  if (state.lens !== 'standard') badges.push([lens().name]);
  if (state.film !== 'natural') badges.push([byId(FILMS, state.film).name]);
  if (state.gel !== 'none') badges.push([byId(GELS, state.gel).name + ' gel']);
  if (state.exposure) badges.push([(state.exposure > 0 ? '+' : '') + state.exposure + ' EV']);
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
async function importFile(file) {
  if (!file) return;
  try {
    const img = await blobToImage(file);
    const max = Math.min(2048, renderer ? renderer.maxSize : 2048);
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    importCanvas = c;
    camera.stop();
    sourceKind = 'image';
    uploadedSrc = null;
    doubleShot = null;
    zoom = 1;
    $('finderMsg').hidden = true;
    updateUI();
    toast('Pick a lens & film, then press the shutter to print');
  } catch (e) {
    toast('Couldn\'t open that image');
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
  const t = byId(THEMES, state.theme);
  document.querySelector('meta[name="theme-color"]').setAttribute('content', t.css);
}

function buildSettings() {
  const tr = $('themeRow');
  tr.innerHTML = '';
  for (const t of THEMES) {
    const b = document.createElement('button');
    b.className = 'theme-sw';
    b.style.background = t.css;
    b.title = t.name;
    b.setAttribute('aria-label', t.name + ' camera colour');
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
  bind('setPack', 'pack', () => { if (state.pack && state.packLeft <= 0) state.packLeft = 10; });
  bind('setVideoSound', 'videoSound');
  const seg = (elId, list, key) => {
    const el = $(elId);
    el.innerHTML = '';
    for (const it of list) {
      const b = document.createElement('button');
      b.dataset.v = it.id;
      b.textContent = it.name;
      b.addEventListener('click', () => { state[key] = it.id; save(); syncSettings(); updateUI(); });
      el.appendChild(b);
    }
  };
  seg('stampSeg', STAMP_MODES, 'stamp');
  seg('stampPosSeg', STAMP_POSITIONS, 'stampPos');  bind('setMirror', 'mirror');
  bind('setGrid', 'grid');
  bind('setSound', 'sound', () => { sound.enabled = state.sound; });
  bind('setHaptic', 'haptic');
}

function syncSettings() {
  markActive($('themeRow'), state.theme);
  for (const b of $('formatSeg').children) b.classList.toggle('active', b.dataset.v === state.format);
  for (const b of $('devSeg').children) b.classList.toggle('active', b.dataset.v === state.develop);
  $('setPack').checked = state.pack;
  $('setVideoSound').checked = state.videoSound;
  for (const b of $('stampSeg').children) b.classList.toggle('active', b.dataset.v === state.stamp);
  for (const b of $('stampPosSeg').children) b.classList.toggle('active', b.dataset.v === state.stampPos);
  updateStorageInfo();  $('setMirror').checked = state.mirror;
  $('setGrid').checked = state.grid;
  $('setSound').checked = state.sound;
  $('setHaptic').checked = state.haptic;
  const help = $('installHelp');
  if (isStandalone()) help.textContent = 'Installed ✓ You\'re running Pocket Instant as an app.';
  else if (isIOS) help.innerHTML = 'On iPhone/iPad: open this page in <b>Safari</b>, tap the <b>Share</b> button, then <b>Add to Home Screen</b>.';
  else help.innerHTML = 'On Android: tap <b>Install app</b> above, or open the browser menu (⋮) and choose <b>Install app</b> / <b>Add to Home screen</b>. On desktop, use the install icon in the address bar.';
}

function setFormat(id) {
  state.format = id;
  zoom = 1;
  save();
  fitFinder();
  updateUI();
}

// ---------------- Install prompt ----------------
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  $('btnInstall').hidden = false;
});
window.addEventListener('appinstalled', () => { $('btnInstall').hidden = true; toast('Installed! Find Pocket Instant on your home screen'); });

// ---------------- Events ----------------
function bindEvents() {
  $('btnFlash').addEventListener('click', () => {
    if (mode().flash) { toast(`${mode().name} mode always uses the flash`); return; }
    const order = ['auto', 'on', 'off'];
    state.flash = order[(order.indexOf(state.flash) + 1) % order.length];
    save(); updateUI(); playClick();
    toast('Flash: ' + state.flash, 1200);
  });
  $('btnTimer').addEventListener('click', () => {
    const order = [0, 2, 10];
    state.timer = order[(order.indexOf(state.timer) + 1) % order.length];
    save(); updateUI(); playClick();
    toast(state.timer ? `Self-timer: ${state.timer}s` : 'Self-timer off', 1200);
  });
  $('btnFormat').addEventListener('click', () => {
    const i = FORMAT_ORDER.indexOf(state.format);
    setFormat(FORMAT_ORDER[(i + 1) % FORMAT_ORDER.length]);
    playClick();
    toast(`${fmt().name} film · ${fmt().dims} mm`, 1400);
  });
  $('btnSettings').addEventListener('click', () => { syncSettings(); pushOverlay($('settingsView')); });
  $('btnSettingsBack').addEventListener('click', closeTopOverlay);
  $('btnInstall').addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice.catch(() => {});
    deferredInstall = null;
    $('btnInstall').hidden = true;
  });

  $('exposure').addEventListener('input', (e) => { state.exposure = parseFloat(e.target.value); save(); updateUI(); });

  for (const t of $('tabs').children) t.addEventListener('click', () => { state.tab = t.dataset.tab; save(); renderPicker(); });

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
  for (const b of $('captureSwitch').children) {
    b.addEventListener('click', () => {
      if (clip || busy) return;
      state.capture = b.dataset.v;
      save(); playClick(); updateUI();
      if (state.capture === 'video') {
        if (!videoSupported()) toast('This browser can\'t record video');
        else toast('Video: tap to record up to 8 seconds with your lens & film', 2600);
      }
    });
  }
  sh.addEventListener('contextmenu', (e) => e.preventDefault());

  $('btnFlip').addEventListener('click', async () => {
    playClick();
    if (sourceKind !== 'camera') { importCanvas = null; await startCamera(); return; }
    zoom = 1;
    await startCamera(camera.facing === 'user' ? 'environment' : 'user');
  });

  const pickFile = () => { unlockAudio(); $('fileInput').click(); };
  $('btnImport').addEventListener('click', pickFile);
  $('btnImportAlt').addEventListener('click', pickFile);
  $('fileInput').addEventListener('change', (e) => { importFile(e.target.files[0]); e.target.value = ''; });
  $('btnEnableCam').addEventListener('click', () => { unlockAudio(); startCamera(); });

  $('btnAlbum').addEventListener('click', openAlbum);
  $('btnAlbumBack').addEventListener('click', closeTopOverlay);

  // Print view.
  $('printEl').addEventListener('click', () => { if (developState) finishDevelop(); });
  $('captionInput').addEventListener('input', (e) => {
    if (!current) return;
    current.rec.caption = e.target.value;
    clearTimeout(bindEvents._cap);
    bindEvents._cap = setTimeout(() => { finishDevelop(); rerenderPrint(); }, 220);
  });
  $('captionInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  const fillSel = (el, list) => { el.innerHTML = list.map((o) => `<option value="${o.id}">${o.name}</option>`).join(''); };
  fillSel($('stampSel'), STAMP_MODES);
  fillSel($('stampPosSel'), STAMP_POSITIONS);
  $('stampSel').addEventListener('change', (e) => {
    if (!current) return;
    current.rec.stamp = state.stamp = e.target.value;
    current.rec.stampPos = $('stampPosSel').value;
    save(); updateUI(); finishDevelop(); rerenderPrint();
  });
  $('stampPosSel').addEventListener('change', (e) => {
    if (!current) return;
    current.rec.stampPos = state.stampPos = e.target.value;
    current.rec.stamp = $('stampSel').value;
    if (current.rec.stamp === 'off') { current.rec.stamp = state.stamp = 'date'; $('stampSel').value = 'date'; }
    save(); updateUI(); finishDevelop(); rerenderPrint();
  });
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
    await album.remove(current.rec.id);
    refreshAlbumButton();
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

  // Pinch to zoom on the viewfinder; double-tap resets.
  const finder = $('finder');
  const pts = new Map();
  let pinch = null;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  finder.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) pinch = { d: dist(), z: zoom };
  });
  finder.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      zoom = clamp(pinch.z * dist() / Math.max(1, pinch.d), 1, 4);
      updateUI();
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  finder.addEventListener('pointerup', up);
  finder.addEventListener('pointercancel', up);
  finder.addEventListener('dblclick', () => { zoom = 1; updateUI(); });
  finder.addEventListener('wheel', (e) => { e.preventDefault(); zoom = clamp(zoom * (e.deltaY < 0 ? 1.08 : 0.926), 1, 4); updateUI(); }, { passive: false });

  window.addEventListener('resize', () => { fitFinder(); layoutPrint(); });
  window.addEventListener('orientationchange', () => setTimeout(() => { fitFinder(); layoutPrint(); }, 300));

  // Release the camera in the background; resume on return.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (clip) stopVideo();
      if (sourceKind === 'camera') { camera.stop(); sourceKind = 'none'; }
    } else if (wantCamera && sourceKind === 'none') {
      startCamera();
    }
  });

  // Keyboard: space/enter = shutter (desktop).
  window.addEventListener('keydown', (e) => {
    if (overlayStack.length || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (state.capture === 'video') toggleVideo(); else shoot(); }
  });
}

// ---------------- Date/time in the viewfinder ----------------
function updateFinderStamp() {
  const el = $('finderStamp');
  const on = state.stamp !== 'off';
  el.hidden = !on;
  if (!on) return;
  const border = state.stampPos === 'border';
  el.classList.toggle('border', border);
  el.textContent = border ? 'Printed on border: ' + formatStamp(new Date(), state.stamp, 'print') : formatStamp(new Date(), state.stamp, 'lcd');
}

// ---------------- Local storage & offline ----------------
async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {}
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
  buildFrameStrip();
  buildSettings();
  bindEvents();
  fitFinder();
  renderPicker();
  updateUI();
  ensureFonts();
  refreshAlbumButton();
  try {
    renderer = new Renderer(viewCanvas);
  } catch (e) {
    console.error(e);
    showFinderMsg('Your browser doesn\'t support WebGL, which this camera needs for its effects.', false);
    return;
  }
  requestAnimationFrame(loop);
  setInterval(updateFinderStamp, 15000);
  if (isStandalone()) requestPersistence();
  // Open with the default rear camera, or the front one in selfie mode.
  await startCamera(mode().facing || state.facing || 'environment');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
  }
}

boot();
