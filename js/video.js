// Video clips: records the filtered viewfinder and exports framed "video prints".

export function videoSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}

export function pickMime(withAudio) {
  if (typeof MediaRecorder === 'undefined') return '';
  const list = withAudio
    ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  // H.264 MP4 first (best for Photos and sharing apps), then WebM.
  for (const m of list) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch {}
  }
  return '';
}

export const extFor = (mime) => (mime && mime.includes('mp4') ? 'mp4' : 'webm');

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// Records whatever is drawn into its own 2D canvas (copied from the WebGL viewfinder each frame).
export class ClipRecorder {
  constructor(aspect, longSide = 960) {
    const w = aspect >= 1 ? longSide : longSide * aspect;
    const h = aspect >= 1 ? longSide / aspect : longSide;
    this.canvas = document.createElement('canvas');
    this.canvas.width = even(w);
    this.canvas.height = even(h);
    this.ctx = this.canvas.getContext('2d');
    this.chunks = [];
    this.frames = 0;
    this.poster = null;
  }

  start(audioStream) {
    const stream = this.canvas.captureStream(30);
    const hasAudio = !!(audioStream && audioStream.getAudioTracks().length);
    if (hasAudio) audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
    this.mime = pickMime(hasAudio);
    const opts = { videoBitsPerSecond: 5_000_000 };
    if (this.mime) opts.mimeType = this.mime;
    try {
      this.recorder = new MediaRecorder(stream, opts);
      this.recorder.start(250);
    } catch (error) {
      stream.getVideoTracks().forEach(track => track.stop());
      throw error;
    }
    this.mime = this.recorder.mimeType || this.mime || 'video/webm';
    this.recorder.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.done = new Promise((res) => { this.recorder.onstop = () => res(); });
    this.stream = stream;
    this.startedAt = performance.now();
  }

  draw(src) {
    this.ctx.drawImage(src, 0, 0, this.canvas.width, this.canvas.height);
    this.frames++;
    // Use an early frame as the poster (the still that shows on the print and in the album).
    if (this.frames === 8 || (!this.poster && this.frames === 1)) {
      if (!this.poster) {
        this.poster = document.createElement('canvas');
        this.poster.width = this.canvas.width; this.poster.height = this.canvas.height;
      }
      this.poster.getContext('2d').drawImage(this.canvas, 0, 0);
    }
  }

  get elapsed() { return (performance.now() - this.startedAt) / 1000; }

  async stop() {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try { this.recorder.requestData(); } catch {}
      this.recorder.stop();
    }
    await this.done;
    this.stream.getVideoTracks().forEach((t) => t.stop());
    return { blob: new Blob(this.chunks, { type: this.mime.split(';')[0] }), mime: this.mime.split(';')[0], duration: this.elapsed };
  }
}

/**
 * Plays a clip into a print-sized canvas under a frame overlay (frame with a transparent window),
 * recording the result in real time. Call it from a tap so the clip can play with sound.
 * @returns {Promise<{blob: Blob, mime: string}>}
 */
export async function renderVideoPrint({ clipUrl, overlay, rect, onProgress, filter, signal }) {
  if (signal?.aborted) throw new DOMException('Cancelled','AbortError');
  const W = even(overlay.width), H = even(overlay.height);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const v = document.createElement('video');
  v.src = clipUrl;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';

  // Route the clip's sound into the recording without playing it out loud.
  let audioStream = null, actx = null;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    actx = new AC();
    const srcNode = actx.createMediaElementSource(v);
    const dest = actx.createMediaStreamDestination();
    srcNode.connect(dest);
    audioStream = dest.stream;
  } catch { v.muted = true; }

  let stream, rec, guard, stopTimer, raf, cancel;
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(new DOMException('Cancelled','AbortError'));
      signal?.addEventListener('abort', cancel, { once:true });
      // The longest shot lasts eight seconds. Reject a stalled decoder or
      // recorder so it cannot block the remaining items in the album.
      guard = setTimeout(() => reject(new Error('Video timed out')), 16000);
      v.onerror = () => reject(new Error('Clip playback failed'));
      v.play().then(() => {
        if (signal?.aborted) return;
        v.pause();
        v.currentTime = 0;
        stream = cv.captureStream(30);
        const hasAudio = !v.muted && audioStream && audioStream.getAudioTracks().length;
        if (hasAudio) audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
        const mime = pickMime(!!hasAudio);
        rec = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: 6_000_000 }, mime ? { mimeType: mime } : {}));
        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

        const drawFrame = () => {
          // The overlay's frame covers everything outside the rounded window.
          ctx.fillStyle = '#000';
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
          if (v.readyState >= 2 && v.videoWidth) {
            const sa = v.videoWidth / v.videoHeight, ra = rect.w / rect.h;
            let cw = v.videoWidth, ch = v.videoHeight;
            if (sa > ra) cw = ch * ra; else ch = cw / ra;
            if (filter) ctx.filter = filter;
            ctx.drawImage(v, (v.videoWidth - cw) / 2, (v.videoHeight - ch) / 2, cw, ch, rect.x, rect.y, rect.w, rect.h);
            ctx.filter = 'none';
          }
          ctx.drawImage(overlay, 0, 0, W, H);
          const d = isFinite(v.duration) && v.duration > 0 ? v.duration : 8;
          onProgress && onProgress(Math.min(1, v.currentTime / d));
          raf = requestAnimationFrame(drawFrame);
        };
        v.onended = () => {
          cancelAnimationFrame(raf);
          stopTimer = setTimeout(() => {
            if (rec.state !== 'inactive') rec.stop();
          }, 120);
        };
        rec.onerror = () => reject(new Error('Recording failed'));
        rec.onstop = () => {
          const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
          const blob = new Blob(chunks, {type});
          if (blob.size) resolve({blob, mime:type});
          else reject(new Error('Empty video'));
        };
        rec.start(250);
        drawFrame();
        return v.play();
      }).catch(reject);
    });
  } finally {
    clearTimeout(guard);
    clearTimeout(stopTimer);
    cancelAnimationFrame(raf);
    signal?.removeEventListener('abort', cancel);
    v.onerror = v.onended = null;
    v.pause();
    v.removeAttribute('src');
    v.load();
    if (rec && rec.state !== 'inactive') rec.stop();
    stream?.getTracks().forEach(t => t.stop());
    audioStream?.getTracks().forEach(t => t.stop());
    if (actx) actx.close().catch(() => {});
    cv.width = cv.height = 0;
  }
}
