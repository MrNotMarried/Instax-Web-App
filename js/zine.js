import { canvasToBlob } from './print.js';
import { galleryDraft } from './album.js';
import { bindCovers } from './zine-covers.js';
import { bindSocial } from './zine-social.js';
import { zinePDF } from './zine-pdf.js';

const $ = id => document.getElementById(id);
const draftKey = 'pocket-instant-zine';
const count = 6;

async function coverPage(canvas) {
  return { width: canvas.width, height: canvas.height, jpeg: await canvasToBlob(canvas, 'image/jpeg', .96) };
}

export function bindZine({ pushOverlay, closeTopOverlay, toast, downloadBlob, isIOS, makeGalleryPrint, decodePhoto, blobToImage }) {
  const picker = $('zinePhotos'), sequence = $('zineSequence');
  const title = $('zineTitle'), author = $('zineAuthor');
  const gallery = $('zineGallery'), files = $('zineFiles'), guide = $('zineGuide');
  let choices = [], selected = [], swap = -1, session = 0, loading = false;
  const coverTitle = () => title.value.trim() || title.placeholder;
  const covers = bindCovers({ decodePhoto, blobToImage, toast, remember });
  const fileName = () => coverTitle().replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Pocket Instant';
  bindSocial({ pushOverlay, closeTopOverlay, toast, downloadBlob, fileName, pages: covers.pages });

  function remember() {
    try {
      const ids = selected.map(p => p.id);
      localStorage.setItem(draftKey, JSON.stringify({ ids, ...covers.draft() }));
    } catch { toast('Draft storage unavailable. You can still export a PDF.'); }
  }

  function updatePicker() {
    Array.from(picker.children).forEach((button, i) => {
      const n = selected.indexOf(choices[i]);
      button.setAttribute('aria-pressed', n >= 0);
      button.lastChild.textContent = n >= 0 ? n+1 : '';
      const label = button.firstChild.alt;
      button.setAttribute('aria-label', n >= 0 ? 'Position ' + (n+1) + ', ' + label : label);
    });
    $('zineCount').textContent = selected.length + ' / ' + count;
    $('zineClear').disabled = loading || (!selected.length && !covers.hasContent());
    $('zineArrange').disabled = loading || selected.length !== count;
    gallery.disabled = loading || selected.length === count;
    picker.inert = loading;
    picker.hidden = !choices.length;
    $('zineEmpty').hidden = !!choices.length;
    if (!loading) {
      guide.textContent = selected.length === count ? 'Six selected. Tap a numbered print to remove it.'
        : choices.length ? 'Choose in story order. Gallery photos stay in this draft.'
        : 'Choose up to six photos. Framed copies stay in this draft.';
    }
  }

  function tile(photo, label) {
    const button = document.createElement('button');
    const img = new Image();
    img.src = photo.url;
    img.alt = photo.caption || 'Print from ' + new Date(photo.created).toLocaleString();
    if (label) button.setAttribute('aria-label', label + ', ' + img.alt);
    const badge = document.createElement('span');
    badge.setAttribute('aria-hidden', 'true');
    button.append(img, badge);
    return button;
  }

  function saveGallery() {
    const prints = selected.filter(p => p.gallery).map(({ id, created, print }) =>
      ({ id, created, print, gallery: true }));
    galleryDraft.save(prints).catch(() => toast('Gallery draft could not be saved. Export before leaving.'));
  }

  function renderChoices() {
    picker.replaceChildren();
    for (const photo of choices) {
      photo.url ||= URL.createObjectURL(photo.print);
      const button = tile(photo);
      button.firstChild.loading = 'lazy';
      button.addEventListener('click', () => {
        const pos = selected.indexOf(photo);
        if (pos >= 0) selected.splice(pos, 1);
        else if (selected.length < count) selected.push(photo);
        else { toast('Tap a numbered print to replace it.'); return; }
        if (photo.gallery) {
          URL.revokeObjectURL(photo.url);
          choices.splice(choices.indexOf(photo), 1);
          button.remove();
          saveGallery();
        }
        updatePicker();
        remember();
      });
      picker.append(button);
    }
    updatePicker();
  }

  async function openPicker(photos) {
    const token = ++session;
    choices = photos.map(photo => ({ ...photo }));
    let draft;
    try { draft = JSON.parse(localStorage.getItem(draftKey)); } catch { /* storage unavailable */ }
    const ids = Array.isArray(draft?.ids) ? draft.ids : [];
    const restore = covers.load(draft || {});
    pushOverlay($('zinePick'), () => {
      session++;
      covers.close();
      picker.replaceChildren();
      for (const photo of choices) if (photo.url) URL.revokeObjectURL(photo.url);
      choices = [];
      selected = [];
    });
    if (draft?.hasCoverPhotos || ids.some(id => typeof id === 'string')) {
      loading = true;
      guide.textContent = 'Opening your draft…';
      updatePicker();
      try {
        const saved = await galleryDraft.load();
        if (token !== session) return;
        choices.unshift(...saved.filter(p => ids.includes(p.id)));
      } catch { if (token === session) toast('Could not open the gallery draft.'); }
      if (token !== session) return;
    }
    await restore;
    if (token !== session) return;
    loading = false;
    selected = [...new Set(ids)].map(id => choices.find(p => p.id === id)).filter(Boolean).slice(0, count);
    renderChoices();
    picker.scrollTop = 0;
  }

  gallery.onclick = () => files.click();
  files.onchange = async () => {
    const incoming = Array.from(files.files);
    files.value = '';
    if (loading || !incoming.length || $('zinePick').hidden) return;
    const token = session;
    const added = [];
    let failed = 0;
    loading = true;
    updatePicker();
    // Decode serially to avoid holding several full-resolution camera photos.
    for (const file of incoming) {
      if (selected.length + added.length === count) break;
      guide.textContent = 'Framing photo ' + (added.length + failed + 1) + '…';
      try { added.push(await makeGalleryPrint(file)); } catch { failed++; }
      if (token !== session) return;
    }
    loading = false;
    if (added.length) {
      choices.unshift(...added);
      selected.push(...added);
      saveGallery();
      remember();
      renderChoices();
      picker.scrollTop = 0;
    } else updatePicker();
    if (failed) toast('Some photos could not open. Try JPEG or PNG.', 4000);
    else if (added.length < incoming.length) toast('Only the first ' + added.length + ' fit this zine.');
  };

  function showSwap() {
    Array.from(sequence.children).forEach((b, i) => b.setAttribute('aria-pressed', swap === i));
    $('zineHint').textContent = swap < 0 ? 'Tap two prints to swap their places.' : 'Choose a print to swap with ' + (swap+1) + '.';
  }

  function showOrder(reset = false) {
    swap = -1;
    sequence.replaceChildren();
    selected.forEach((photo, i) => {
      const button = tile(photo, 'Print ' + (i+1));
      button.lastChild.textContent = i+1;
      button.addEventListener('click', () => {
        if (swap < 0) { swap = i; showSwap(); return; }
        [selected[swap], selected[i]] = [selected[i], selected[swap]];
        remember();
        showOrder();
        sequence.children[i].focus({ preventScroll: true });
      });
      sequence.append(button);
    });
    covers.display(selected, sequence, reset);
    showSwap();
    updatePicker();
  }

  $('zineClear').onclick = () => {
    selected = [];
    covers.clear();
    for (const p of choices) if (p.gallery) URL.revokeObjectURL(p.url);
    choices = choices.filter(p => !p.gallery);
    saveGallery();
    remember();
    renderChoices();
  };
  $('zineClose').onclick = $('zineBack').onclick = closeTopOverlay;
  $('zineArrange').onclick = () => {
    showOrder(true);
    pushOverlay($('zineEdit'), () => {
      sequence.replaceChildren();
      updatePicker();
    });
    $('zineInstructions').open = false;
    document.querySelector('.zine-body').scrollTop = 0;
  };
  $('zineSort').onclick = () => {
    selected.sort((a,b) => a.created - b.created || a.id - b.id);
    remember();
    showOrder();
  };
  title.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) author.focus(); };
  author.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) author.blur(); };

  async function save(sheet) {
    const body = document.querySelector('.zine-body');
    const reader = $('zineReader'), print = $('zineSheet');
    const first = sequence.firstChild;
    const stillHere = () => first && sequence.firstChild === first;
    reader.disabled = print.disabled = $('zineVertical').disabled = body.inert = true;
    try {
      const pictures = await covers.pages();
      if (!stillHere()) return;
      const pages = await Promise.all(pictures.map((image, index) => {
        if (index === 0 || index === count+1) return coverPage(image);
        return { jpeg: selected[index-1].print, width: image.naturalWidth, height: image.naturalHeight };
      }));
      if (!stillHere()) return;
      const pdf = zinePDF(pages, sheet);
      const name = fileName() + (sheet ? ' - A4.pdf' : ' - Reader.pdf');
      if (isIOS && navigator.canShare && navigator.share) {
        const files = [new File([pdf], name, {type: pdf.type})];
        if (navigator.canShare({files})) {
          try { await navigator.share({files}); return; }
          catch (e) { if (e.name === 'AbortError' || !stillHere()) return; }
        }
      }
      downloadBlob(pdf, name);
    } catch (error) {
      if (stillHere()) toast('Could not make the PDF. Check your six prints and try again.');
      console.warn('Zine export failed', error);
    } finally {
      reader.disabled = print.disabled = $('zineVertical').disabled = body.inert = false;
    }
  }
  $('zineSheet').onclick = () => save(true);
  $('zineReader').onclick = () => save(false);

  return list => {
    const photos = list.filter(p => p.type !== 'video' && p.print)
      .map(({ id, created, caption, print }) => ({ id, created, caption, print }));
    $('makeZine').onclick = () => openPicker(photos);
  };
}
