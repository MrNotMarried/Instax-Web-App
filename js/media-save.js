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

// Keep existing exports in the chosen folder, even on a second save.
async function writeFile(folder, file, signal) {
  let name = file.name;
  for (let suffix = 1; ; suffix++) {
    if (signal.aborted) return;
    try { await folder.getFileHandle(name); }
    catch (error) {
      if (error.name === 'NotFoundError') break;
      if (error.name !== 'TypeMismatchError') throw error;
    }
    name = file.name.replace(/\.[^.]+$/, ext => ' (' + suffix + ')' + ext);
  }
  if (signal.aborted) return;
  const handle = await folder.getFileHandle(name, {create:true});
  const writer = await handle.createWritable();
  try {
    await writer.write(file);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

export function bindMediaSave({ isIOS, renderClip, downloadBlob, toast }) {
  const dialog = $('saveDialog'), heading = $('saveHeading'), message = $('saveMessage');
  const notice = $('saveNotice'), hint = $('saveHint'), image = $('saveImage');
  const native = $('saveNative'), link = $('saveDownload'), close = $('saveClose');
  const folder = $('saveFolder'), downloads = $('saveFiles'), list = $('saveList');
  const status = $('downloadStatus'), missing = $('missingFiles');
  let job, statusTimer;

  function reset() {
    if (!job) return;
    job.abort();
    // Safari can still be reading a URL after a tap on the download link.
    for (const a of [link, ...list.querySelectorAll('a')]) {
      const url = a.href;
      if (!url) continue;
      if (a.dataset.used) setTimeout(() => URL.revokeObjectURL(url), 60000);
      else URL.revokeObjectURL(url);
    }
    job = null;
    list.replaceChildren();
    list.hidden = true;
    image.removeAttribute('src');
    link.removeAttribute('href');
    delete link.dataset.used;
    for (const el of [native, folder, downloads]) el.onclick = null;
  }
  function dismiss() {
    clearStatus();
    reset();
    if (dialog.open && dialog.close) dialog.close();
    else dialog.removeAttribute('open');
  }
  dialog.oncancel = event => { event.preventDefault(); dismiss(); };
  close.onclick = dismiss;
  function showDialog() {
    if (dialog.open) return;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open','');
  }
  function start(title, defer = false) {
    clearStatus();
    reset();
    job = new AbortController();
    native.hidden = folder.hidden = downloads.hidden = true;
    link.hidden = hint.hidden = notice.hidden = image.hidden = true;
    setBusy(false);
    close.textContent = 'Cancel';
    heading.textContent = title;
    message.textContent = '';
    if (!defer) showDialog();
    return job.signal;
  }
  function setBusy(busy) {
    native.disabled = folder.disabled = downloads.disabled = busy;
    list.inert = busy;
    close.textContent = busy ? 'Stop' : 'Done';
  }
  function warn(text) {
    showDialog();
    notice.hidden = false;
    notice.textContent = text;
  }
  function downloadLink(a, file, label) {
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.textContent = label;
    a.onclick = () => { a.dataset.used = 'true'; };
  }

  // Some share targets accept a single file but reject a batch. A normal
  // download link also works if the browser blocks automatic downloads.
  function showIndividual(files, signal) {
    if (signal.aborted) return;
    close.textContent = 'Done';
    list.hidden = false;
    hint.hidden = true;
    if (list.childElementCount) return;
    for (const [i, file] of files.entries()) {
      const row = document.createElement('div');
      const photo = file.type.startsWith('image/');
      const title = (photo ? 'Photo ' : 'Video ') + (i+1);
      const label = document.createElement('span');
      label.textContent = title;
      const a = document.createElement('a');
      downloadLink(a, file, isIOS ? 'Files' : 'Download');
      a.setAttribute('aria-label', 'Download ' + title);
      if (photo) {
        const img = document.createElement('img');
        img.alt = title;
        img.loading = 'lazy';
        img.src = a.href;
        row.append(img);
      } else {
        const icon = document.createElement('span');
        icon.innerHTML = '<svg aria-hidden="true"><use href="#i-video"/></svg>';
        row.append(icon);
      }
      row.append(label);
      if (canSend([file])) {
        const send = document.createElement('button');
        send.textContent = isIOS && file.type !== 'video/webm' ? 'Photos…' : 'Share';
        send.setAttribute('aria-label', send.textContent + ' ' + title);
        send.onclick = async () => {
          try { await navigator.share({files:[file]}); }
          catch (error) {
            if (!signal.aborted && error.name !== 'AbortError') warn('Sharing failed. Try the download link.');
          }
        };
        row.append(send);
      }
      row.append(a);
      list.append(row);
    }
  }

  // The browser doesn't report which downloads it allowed. Keep a short-lived
  // way to retry individual files without interrupting work in the album.
  function clearStatus() {
    clearTimeout(statusTimer);
    status.hidden = true;
    missing.onclick = null;
  }

  function checkDownloads(files) {
    dismiss();
    status.hidden = false;
    status.querySelector('span').textContent = 'Check Downloads';
    missing.textContent = 'Missing files?';
    missing.onclick = () => {
      const signal = start('Save individually');
      showIndividual(files, signal);
    };
    statusTimer = setTimeout(clearStatus, 15000);
  }

  async function downloadAll(files, signal) {
    setBusy(true);
    native.hidden = downloads.hidden = folder.hidden = hint.hidden = true;
    // Small batches finish in under a second. Larger ones need a Stop button.
    if (files.length > 3) showDialog();
    try {
      for (const [i, file] of files.entries()) {
        if (signal.aborted) return;
        message.textContent = 'Downloading ' + (i+1) + ' of ' + files.length;
        downloadBlob(file, file.name);
        if (i+1 < files.length) await new Promise(resolve => setTimeout(resolve, 350));
      }
      checkDownloads(files);
    } catch {
      warn('Download interrupted. Save any missing files below.');
      showIndividual(files, signal);
    } finally { if (!signal.aborted) setBusy(false); }
  }

  async function saveFolder(files, signal) {
    setBusy(true);
    let saved = 0, picked = false;
    try {
      const directory = await window.showDirectoryPicker({mode:'readwrite'});
      if (signal.aborted) return;
      picked = true;
      showDialog();
      for (const file of files) {
        if (signal.aborted) return;
        message.textContent = 'Saving ' + (saved+1) + ' of ' + files.length;
        await writeFile(directory, file, signal);
        saved++;
      }
      if (!signal.aborted) {
        dismiss();
        toast('Saved ' + saved + ' files to ' + directory.name);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (!picked && error.name === 'AbortError') {
        // Keep an already rendered batch available. A quick photo save returns to the album.
        if (dialog.open) return;
        dismiss();
        status.hidden = false;
        status.querySelector('span').textContent = 'No folder chosen';
        missing.textContent = 'Download instead';
        missing.onclick = () => downloadAll(files, start('Save files'));
        statusTimer = setTimeout(clearStatus, 15000);
        return;
      }
      warn(saved + ' of ' + files.length + ' saved. Try another folder or download below.');
      downloads.hidden = false;
      showIndividual(files, signal);
    } finally { if (!signal.aborted) setBusy(false); }
  }

  // Share photos directly in the tap. After a long video render, Safari
  // and the folder picker need a new gesture for the requested action.
  function ready(files, signal, {share = false, quick = false, autoDownload = false} = {}) {
    if (signal.aborted) return;
    const count = files.length, single = count === 1;
    const canShare = canSend(files);
    const useSheet = isIOS || share;
    if (useSheet && !canShare) showDialog();
    const canPick = !single && !isIOS && typeof window.showDirectoryPicker === 'function';
    const photosCompatible = !files.some(f => f.type === 'video/webm');
    close.textContent = 'Cancel';
    native.hidden = !useSheet || !canShare;
    native.textContent = share ? 'Share' : photosCompatible ? 'Save to Photos or Files…' : 'Save to Files…';
    native.onclick = async () => {
      native.disabled = true;
      try {
        await navigator.share({files});
        if (!signal.aborted) dismiss();
      } catch (error) {
        if (signal.aborted) return;
        if (error.name === 'AbortError') return dismiss();
        warn('Sharing failed. ' + (single ? 'Try the download below.' : 'Save one at a time.'));
        if (!single) showIndividual(files, signal);
      } finally { if (!signal.aborted) native.disabled = false; }
    };

    if (single) {
      const file = files[0], photo = file.type.startsWith('image/');
      if (!useSheet && (quick || autoDownload)) {
        try {
          downloadBlob(file, file.name);
          if (quick) dismiss();
          else checkDownloads(files);
          return;
        } catch { warn('Try saving the file below.'); }
      }
      message.textContent = photo && isIOS
        ? 'Touch and hold the print to save it to Photos.'
        : 'Your ' + (photo ? 'photo' : 'video') + ' is ready.';
      downloadLink(link, file, isIOS ? 'Download to Files' : 'Download file');
      link.hidden = false;
      link.classList.toggle('primary', native.hidden);
      link.classList.toggle('ghost', !native.hidden);
      if (photo && isIOS) {
        image.src = link.href;
        image.hidden = false;
      }
    } else {
      message.textContent = count + ' files ready.';
      folder.hidden = !canPick || share;
      folder.onclick = () => saveFolder(files, signal);
      downloads.textContent = 'Download ' + count + ' files';
      downloads.onclick = () => downloadAll(files, signal);
      downloads.hidden = useSheet;
      downloads.classList.toggle('primary', !canPick);
      downloads.classList.toggle('ghost', canPick);
      if (isIOS && !share && canShare) {
        hint.hidden = false;
        hint.textContent = photosCompatible ? 'Choose the save option in the next screen.' : 'WebM videos can be saved to Files.';
      }
      if (useSheet && !canShare) {
        message.textContent = 'This device can only send these files individually.';
        showIndividual(files, signal);
        return;
      }
    }

    if (quick && useSheet && canShare) native.click();
    else if (!useSheet && quick && canPick) folder.click();
    else if (!useSheet && !single && !canPick && (quick || autoDownload)) downloads.click();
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
    ready(files, signal, {share});
  }

  async function selection(items, {share = false} = {}) {
    if (!items.length || job) return;
    const verb = share ? 'Share ' : 'Save ';
    const photosOnly = items.every(rec => rec.type !== 'video');
    const signal = start(verb + items.length + (items.length === 1 ? ' item' : ' items'), photosOnly);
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
    ready(files, signal, {share, quick: photosOnly && !warnings.length, autoDownload: !warnings.length});
  }
  return { selection, single, dismiss };
}
