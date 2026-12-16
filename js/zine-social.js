import { canvasToBlob } from './print.js?v=51';
import { extFor } from './video.js?v=51';

const $ = id => document.getElementById(id);
const W = 1080, H = 1920, slideTime = 2000, endTime = 6000;

function portrait() {
  return Object.assign(document.createElement('canvas'), { width: W, height: H });
}

// Leave space above and below each complete print for the social app's controls.
function drawPage(canvas, page, index) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const width = page.naturalWidth || page.width, height = page.naturalHeight || page.height;
  const scale = Math.min(882/width, 1340/height);
  const w = width * scale, h = height * scale;
  const bg = ctx.createRadialGradient(300, 280, 0, 460, 740, 1400);
  bg.addColorStop(0, '#423f39');
  bg.addColorStop(1, '#141412');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W/2, 920);
  ctx.shadowColor = '#0009';
  ctx.shadowOffsetY = 16;
  ctx.shadowBlur = 38;
  ctx.drawImage(page, -w/2, -h/2, w, h);
  ctx.restore();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i === index ? '#ffb547' : '#ffffff55';
    ctx.fillRect(380+i*41, 1640, 32, 6);
  }
}

// Store the eight already-compressed JPEGs as one ZIP for mobile downloads.
// Use fixed ASCII entry names, CRC32 and no compression or network dependencies.
async function storyZip(files) {
  const parts = [], directory = [];
  let offset = 0;
  const table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
    return i;
  });
  for (const [i, file] of files.entries()) {
    const name = new TextEncoder().encode('0' + (i+1) + '.jpg');
    let crc = -1;
    for (const byte of new Uint8Array(await file.arrayBuffer())) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 33, true); // 1980-01-01, DOS date
    header.setUint32(14, ~crc, true);
    header.setUint32(18, file.size, true);
    header.setUint32(22, file.size, true);
    header.setUint16(26, name.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer).set(new Uint8Array(header.buffer, 4), 6);
    entry.setUint32(42, offset, true);
    parts.push(header, name, file);
    directory.push(entry, name);
    offset += 30 + name.length + file.size;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, new Blob(directory).size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}

function videoType() {
  if (!window.MediaRecorder?.isTypeSupported || !HTMLCanvasElement.prototype.captureStream) return '';
  return ['video/mp4;codecs=avc1.420028', 'video/mp4;codecs=avc1', 'video/mp4',
    'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type)) || '';
}

// Redraw at a steady cadence so a still last page also gets its full duration.
async function record(pages, mime, signal, progress) {
  const canvas = portrait(), still = portrait();
  const ctx = canvas.getContext('2d', { alpha: false });
  const stream = canvas.captureStream(24);
  const chunks = [];
  let timer, recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
    const duration = (pages.length - 1)*slideTime + endTime;
    await new Promise((resolve, reject) => {
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = () => reject(new Error('Video encoder failed'));
      recorder.onstop = resolve;
      signal.addEventListener('abort', () => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, { once: true });
      let last = -1;
      const start = performance.now();
      function frame() {
        if (recorder.state === 'inactive') return;
        const elapsed = performance.now() - start;
        const index = Math.min(pages.length-1, Math.floor(elapsed/slideTime));
        if (index > last + 1) {
          reject(new Error('Video skipped a page'));
          return;
        }
        if (last !== index) {
          drawPage(still, pages[index], index);
          last = index;
          progress(index);
        }
        ctx.drawImage(still, 0, 0);
        if (elapsed >= duration) recorder.stop();
        else timer = setTimeout(frame, 1000/24);
      }
      recorder.start(500);
      frame();
    });
    if (signal.aborted || !chunks.length) throw new Error('Recording interrupted');
    return new Blob(chunks, { type: recorder.mimeType.split(';')[0] });
  } finally {
    clearTimeout(timer);
    stream.getTracks().forEach(track => track.stop());
    canvas.width = still.width = 0;
  }
}

function shareable(files) {
  try { return !!(navigator.share && navigator.canShare?.({ files })); }
  catch { return false; }
}

export function bindSocial({ pushOverlay, closeTopOverlay, toast, downloadBlob, fileName, pages }) {
  const view = $('zineSocial'), preview = $('storyPreview'), video = $('reelPreview');
  const status = $('socialStatus'), prev = $('prevStory'), next = $('nextStory');
  const save = $('saveStory'), share = $('shareStory'), all = $('allStories'), make = $('makeReel');
  const mime = videoType();
  let source = [], stories = [], reel, movie, index, controller, session = 0, zip, url;
  const current = () => movie ? reel : stories[index];

  function show() {
    const file = current();
    const playing = movie && !!reel;
    $('storyMode').setAttribute('aria-pressed', !movie);
    $('reelMode').setAttribute('aria-pressed', movie);
    prev.disabled = movie || index === 0;
    next.disabled = movie || index === stories.length-1;
    prev.style.visibility = next.style.visibility = movie ? 'hidden' : 'visible';
    save.hidden = !file;
    save.textContent = movie ? 'Save video' : 'Save page';
    all.hidden = movie;
    all.disabled = !zip;
    share.hidden = !file || !shareable([file]);
    share.textContent = movie ? 'Share video' : 'Share page';
    make.hidden = !movie || playing;
    make.disabled = !mime;
    make.textContent = 'Make video';
    status.textContent = movie
      ? playing ? '20 seconds · ' + extFor(reel.type).toUpperCase() + ' · 1080 × 1920'
        : mime ? '8 pages · 20 seconds · ' + extFor(mime).toUpperCase() : 'Video unavailable here. Use Story pages.'
      : 'Page ' + (index+1) + ' of 8 · 1080 × 1920';
    $('shareHint').textContent = movie
      ? 'For Instagram or Facebook Reels and YouTube Shorts. Choose the app when sharing, or save and upload there.'
      : share.hidden ? 'Save each page to upload in order, or save all eight numbered images in a ZIP.'
        : 'Share each page, then tap the arrow for the next. Save all gives you a ZIP of eight numbered images.';
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(file || stories[0]);
    preview.hidden = playing;
    video.hidden = !playing;
    if (playing) video.src = url;
    else {
      video.pause();
      video.removeAttribute('src');
      video.load();
      preview.src = url;
    }
  }

  $('zineVertical').onclick = async () => {
    const token = ++session;
    index = 0;
    movie = false;
    stories = [];
    reel = zip = null;
    $('socialLoading').hidden = false;
    view.querySelector('.social-body').hidden = true;
    pushOverlay(view, () => {
      session++;
      controller?.abort();
      video.pause();
      video.removeAttribute('src');
      video.load();
      preview.removeAttribute('src');
      URL.revokeObjectURL(url);
      stories = []; source = []; reel = zip = null;
    });
    const canvas = portrait();
    try {
      const pictures = await pages();
      if (session !== token) return;
      source = pictures;
      for (const [i, page] of pictures.entries()) {
        drawPage(canvas, page, i);
        const blob = await canvasToBlob(canvas, 'image/jpeg', .94);
        if (session !== token) return;
        if (!blob) throw new Error('Cannot create story');
        stories.push(new File([blob], '0' + (i+1) + ' - ' + fileName() + '.jpg', { type: blob.type }));
      }
      $('socialLoading').hidden = true;
      view.querySelector('.social-body').hidden = false;
      show();
      try {
        const archive = await storyZip(stories);
        if (session === token) { zip = archive; all.disabled = false; }
      } catch {
        if (session === token) toast('ZIP unavailable. Save individual pages instead.');
      }
    } catch {
      if (session === token) { closeTopOverlay(); toast('Could not prepare the pages. Try again.'); }
    } finally { canvas.width = 0; }
  };

  $('socialBack').onclick = closeTopOverlay;
  $('storyMode').onclick = () => { movie = false; show(); };
  $('reelMode').onclick = () => { movie = true; show(); };
  prev.onclick = () => { if (index > 0) { index--; show(); } };
  next.onclick = () => { if (index < stories.length - 1) { index++; show(); } };
  let startX;
  preview.onpointerdown = e => { startX = e.clientX; };
  preview.onpointerup = e => {
    if (!movie && Math.abs(e.clientX - startX) > 45) (e.clientX > startX ? prev : next).click();
  };
  save.onclick = () => downloadBlob(current(), current().name);
  all.onclick = () => downloadBlob(zip, fileName() + ' - Stories.zip');
  share.onclick = async () => {
    try { await navigator.share({ files: [current()] }); }
    catch (e) { if (e.name !== 'AbortError') toast('Sharing unavailable. Save the file and upload it in your app.'); }
  };
  make.onclick = async () => {
    if (controller) { controller.abort(); return; }
    const token = session;
    controller = new AbortController();
    const { signal } = controller;
    const interrupt = () => { if (document.hidden) controller.abort(); };
    document.addEventListener('visibilitychange', interrupt);
    const tabs = view.querySelector('.cover-tabs');
    tabs.inert = true;
    make.textContent = 'Cancel';
    try {
      const blob = await record(source, mime, signal, i => {
        status.textContent = 'Making video · ' + (i+1) + ' / 8 · Keep this open';
        URL.revokeObjectURL(url);
        preview.src = url = URL.createObjectURL(stories[i]);
      });
      if (session === token) reel = new File([blob], fileName() + '.' + extFor(blob.type), { type: blob.type });
    } catch {
      if (session === token) toast(signal.aborted ? 'Video cancelled.' : 'Video unavailable. Save the story pages instead.');
    } finally {
      document.removeEventListener('visibilitychange', interrupt);
      controller = null;
      tabs.inert = false;
      if (session === token) show();
    }
  };
}
