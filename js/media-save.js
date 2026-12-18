// ZIP store mode keeps already-compressed media intact. Only a chunk at
// a time is read for CRC, including on phones with limited working memory.
export async function mediaZip(files, { nameFor = file => file.name, signal, progress } = {}) {
  const limit = 0xffffffff;
  if (files.length >= 65535) throw new RangeError('ZIP entry limit');
  const parts = [], directory = [];
  let offset = 0;
  const table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
    return i;
  });
  for (const [i, file] of files.entries()) {
    const name = new TextEncoder().encode(nameFor(file, i));
    if (name.length > 65535 || offset + file.size + 30 + name.length >= limit) throw new RangeError('ZIP size limit');
    progress?.(i+1);
    let crc = -1;
    const chunkSize = 1024 * 1024;
    for (let start = 0; start < file.size; start += chunkSize) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      const bytes = new Uint8Array(await file.slice(start, start+chunkSize).arrayBuffer());
      for (let j=0; j<bytes.length; j++) crc = table[(crc ^ bytes[j]) & 255] ^ (crc >>> 8);
    }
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
  const directorySize = new Blob(directory).size;
  if (offset + directorySize + 22 >= limit) throw new RangeError('ZIP size limit');
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}

const $ = id => document.getElementById(id);

// A File with the matching extension and a plain MIME type works with more
// share targets than a blob URL or a media recorder's codec string.
export function printFile(rec, video, prefix = '') {
  const movie = rec.type === 'video';
  const blob = movie ? video?.blob : rec.print;
  if (!blob?.size) throw new Error('Empty print');
  const type = (video?.mime || blob.type || (movie ? 'video/webm' : 'image/jpeg')).split(';')[0];
  const ext = { 'image/jpeg':'jpg', 'image/png':'png', 'video/mp4':'mp4', 'video/webm':'webm' }[type];
  if (!ext) throw new Error('Unsupported print type');
  const stamp = new Date(rec.created).toISOString().slice(0,19).replace(/[:T]/g, '-');
  const name = prefix + (movie ? 'instant-video-' : 'instant-') + stamp + '.' + ext;
  return new File([blob], name, { type, lastModified: rec.created });
}

function canSend(files) {
  try {
    return !!navigator.share && (!navigator.canShare || navigator.canShare({files}));
  } catch { return false; }
}

export function bindMediaSave({ isIOS, renderClip, downloadBlob }) {
  const dialog = $('saveDialog'), heading = $('saveHeading'), message = $('saveMessage');
  const notice = $('saveNotice'), hint = $('saveHint'), image = $('saveImage');
  const native = $('saveNative'), link = $('saveDownload'), close = $('saveClose');
  const kinds = $('saveKinds');
  let job;

  function reset() {
    if (!job) return;
    job.abort();
    if (link.href) {
      const url = link.href;
      // Leave time for Safari's download manager to consume the object URL.
      if (job.downloading) setTimeout(() => URL.revokeObjectURL(url), 60000);
      else URL.revokeObjectURL(url);
    }
    job = null;
    image.removeAttribute('src');
    link.removeAttribute('href');
    native.onclick = $('saveBoth').onclick = $('savePhotos').onclick = $('saveVideos').onclick = null;
  }
  function dismiss() {
    reset();
    if (dialog.open && dialog.close) dialog.close();
    else dialog.removeAttribute('open');
  }
  dialog.onclose = () => { if (!dialog.open) reset(); };
  close.onclick = dismiss;
  function start(title) {
    reset();
    job = new AbortController();
    native.hidden = link.hidden = hint.hidden = notice.hidden = image.hidden = kinds.hidden = true;
    native.disabled = false;
    close.textContent = 'Cancel';
    heading.textContent = title;
    message.textContent = '';
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open','');
    }
    return job.signal;
  }
  function warn(text) {
    notice.hidden = false;
    notice.textContent = text;
  }
  function enableDownload(blob, name, label) {
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.textContent = label;
    link.hidden = false;
    link.classList.toggle('primary', native.hidden);
    link.classList.toggle('ghost', !native.hidden);
    link.onclick = () => { job.downloading = true; };
  }

  // Creating a ZIP and rendering video may outlast iOS user activation.
  // Enable a real download link and a fresh share button once ready.
  async function ready(files, signal) {
    if (signal.aborted) return;
    const single = files.length === 1;
    const photo = single && files[0].type.startsWith('image/');
    const canShare = canSend(files);
    native.hidden = !canShare;
    const photosCompatible = !files.some(f => f.type === 'video/webm');
    native.textContent = isIOS && photosCompatible ? 'Save to Photos…' : 'Share files';
    native.onclick = async () => {
      native.disabled = true;
      try {
        await navigator.share({files});
        if (!signal.aborted) dismiss();
      } catch (error) {
        if (!signal.aborted && error.name !== 'AbortError') {
          warn(single ? 'Sharing failed. Try the download below.' : 'Sharing failed. Download the ZIP or select fewer items.');
        }
      } finally { if (!signal.aborted) native.disabled = false; }
    };
    close.textContent = 'Done';
    if (single) {
      const file = files[0];
      message.textContent = photo && isIOS
        ? 'Touch and hold the print, then choose Save to Photos or Save Image.'
        : 'Your ' + (photo ? 'photo' : 'video') + ' is ready.';
      enableDownload(file, file.name, isIOS ? 'Download to Files' : 'Download file');
      if (photo && isIOS) {
        image.src = link.href;
        image.hidden = false;
      }
    } else {
      message.textContent = files.length + ' files ready.';
      hint.hidden = false;
      hint.textContent = isIOS && photosCompatible
        ? 'Open the ZIP in Files to unpack it. Select the files, tap Share and choose Save to Photos.'
        : 'Unzip the download to get each photo and video separately.';
      try {
        const zip = await mediaZip(files, {signal, progress: i => {
          message.textContent = 'Preparing ZIP · ' + i + ' of ' + files.length;
        }});
        if (signal.aborted) return;
        message.textContent = files.length + ' files ready.';
        enableDownload(zip, 'Pocket-Instant-' + files.length + '.zip', 'Download ZIP');
      } catch {
        if (signal.aborted) return;
        message.textContent = 'Could not create a ZIP. Try a smaller selection.';
        hint.hidden = true;
      }
    }
    if (isIOS && canShare && photosCompatible && !photo && !link.hidden) {
      const movies = files.filter(f => f.type.startsWith('video/')).length;
      const action = movies === 0 ? 'Save Image' : movies === files.length ? 'Save Video' : 'Save Items';
      message.textContent = 'Choose “' + action + '” in the share sheet, if available.';
    }
  }

  // On iOS, present the native sheet in the original tap whenever possible.
  // Only an explicit failure offers a fallback. Cancellation never starts a download.
  async function single(file, { share = false, prepared = false, warning } = {}) {
    if (!isIOS && !share && !warning) return downloadBlob(file, file.name);
    const files = [file];
    let failed = false;
    if (!prepared && canSend(files)) {
      try { await navigator.share({files}); return; }
      catch (error) {
        if (error.name === 'AbortError') return;
        failed = true;
      }
    }
    const signal = start(file.type.startsWith('image/') ? 'Save photo' : 'Save video');
    if (warning) warn(warning);
    if (failed) warn('Sharing failed. You can still download the file.');
    await ready(files, signal);
  }

  function selection(records) {
    if (!records.length || dialog.open) return;
    const signal = start('Save ' + records.length + (records.length === 1 ? ' item' : ' items'));
    const photos = records.filter(r => r.type !== 'video');
    const videos = records.filter(r => r.type === 'video');
    if (photos.length && videos.length) {
      message.textContent = 'Videos take about their playback time to prepare. Keep the app open.';
      kinds.hidden = false;
      $('saveBoth').textContent = 'Prepare all ' + records.length;
      $('savePhotos').textContent = 'Photos (' + photos.length + ')';
      $('saveVideos').textContent = 'Videos (' + videos.length + ')';
      $('saveBoth').onclick = () => prepare(records);
      $('savePhotos').onclick = () => prepare(photos);
      $('saveVideos').onclick = () => prepare(videos);
    } else prepare(records);

    async function prepare(items) {
      kinds.hidden = true;
      heading.textContent = 'Save ' + items.length + (items.length === 1 ? ' item' : ' items');
      const files = [];
      let originals = 0;
      for (const [i, rec] of items.entries()) {
        if (signal.aborted) return;
        const prefix = items.length > 1 ? String(i+1).padStart(String(items.length).length, '0') + '-' : '';
        try {
          let video;
          if (rec.type === 'video') {
            const progress = fraction => {
              if (!signal.aborted) message.textContent = 'Preparing ' + (i+1) + ' of ' + items.length +
                ' · ' + Math.round(fraction * 100) + '% · Keep this open';
            };
            progress(0);
            try {
              video = await renderClip(rec, signal, progress);
            } catch {
              if (signal.aborted) return;
              // Never silently substitute the poster image for a movie.
              video = {blob: rec.clip, mime: rec.clipType};
              const file = printFile(rec, video, prefix);
              files.push(file);
              originals++;
              continue;
            }
          }
          if (signal.aborted) return;
          files.push(printFile(rec, video, prefix));
        } catch (error) {
          console.warn('Skipping unavailable print', rec.id, error);
        }
      }
      const missing = items.length - files.length;
      const warnings = [];
      if (originals) warnings.push(originals === 1
        ? 'One video could not be framed. Its original clip is included.'
        : originals + ' videos could not be framed. Their original clips are included.');
      if (missing) warnings.push(missing + ' of ' + items.length + ' could not be exported.');
      if (warnings.length) warn(warnings.join(' '));
      if (!files.length) { message.textContent = 'No files ready. Try opening each print.'; close.textContent = 'Close'; return; }
      await ready(files, signal);
    }
  }
  return { selection, single, dismiss };
}
