import { canvasToBlob } from './print.js';
import { galleryDraft } from './album.js';
import { zinePDF } from './zine-pdf.js';

const $ = id => document.getElementById(id);
const draftKey = 'pocket-instant-zine';
const count = 6;

// Render the same cover for the editor and the PDF. Keep the paper margins white
// so a home printer can reproduce the whole design without borderless printing.
function drawCover(canvas, title, author, back = false) {
  const ctx = canvas.getContext('2d');
  const ink = '#183635', red = '#cc402a', gold = '#f5ae3c';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 891, 1260);
  ctx.fillStyle = '#f5f2e9';
  ctx.fillRect(72, 72, 747, 1116);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(72, 72, 747, 1116);
  function type(text, x, y, font, color = ink, width = 650) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, width);
  }
  ctx.save();
  ctx.transform(1,0,-0.3,1,115,128);
  [red, '#eb7738', gold].forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(i*29, 0, 24, 54);
  });
  ctx.restore();
  type('POCKET INSTANT', 225, 175, 'bold 44px sans-serif');
  ctx.fillStyle = ink;
  ctx.fillRect(110, 225, 671, 3);
  ctx.fillRect(110, 997, 671, 3);
  if (back) {
    type('06', 107, 748, '900 410px sans-serif', red);
    type('INSTANT PRINTS', 118, 859, 'bold 66px monospace');
    type('MADE WITH POCKET INSTANT', 118, 1113, 'bold 40px monospace');
    return;
  }
  // Fit words on up to four lines. Canvas maxWidth also constrains long,
  // unbroken titles without dropping any characters.
  const words = title.toUpperCase().split(/\s+/);
  let size = 196, lines;
  for (; size >= 44; size -= 4) {
    ctx.font = '900 ' + size + 'px sans-serif';
    lines = [''];
    for (const word of words) {
      const last = lines.length - 1;
      const joined = lines[last] ? lines[last] + ' ' + word : word;
      if (lines[last] && ctx.measureText(joined).width > 650) lines.push(word);
      else lines[last] = joined;
    }
    if (size * lines.length <= 565 && lines.every(line => ctx.measureText(line).width <= 655)) break;
  }
  lines.forEach((line, i) => {
    type(line, 111, 540 + (i - (lines.length-1)/2 + .36)*size, '900 ' + size + 'px sans-serif',
      i === lines.length-1 ? red : ink);
  });
  ctx.fillStyle = red;
  ctx.fillRect(134, 901, 620, 9);
  for (let i = 0; i < count; i++) {
    for (const [radius, color] of [[18,ink],[11,i === count-1 ? gold : '#fff']]) {
      ctx.beginPath();
      ctx.arc(134+i*124, 905, radius, 0, Math.PI*2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  type(author || 'SIX FRAMES', 112, 1115, 'bold 57px sans-serif');
}

async function coverPage(canvas) {
  return { width: canvas.width, height: canvas.height, jpeg: await canvasToBlob(canvas, 'image/jpeg', .96) };
}

export function bindZine({ pushOverlay, closeTopOverlay, toast, downloadBlob, isIOS, makeGalleryPrint }) {
  const picker = $('zinePhotos'), sequence = $('zineSequence');
  const title = $('zineTitle'), author = $('zineAuthor');
  const gallery = $('zineGallery'), files = $('zineFiles'), guide = $('zineGuide');
  let choices = [], selected = [], swap = -1, session = 0, loading = false;
  const coverTitle = () => title.value.trim() || title.placeholder;
  const preview = () => drawCover($('zineFront'), coverTitle(), author.value.trim());

  function remember() {
    try {
      const ids = selected.map(p => p.id);
      localStorage.setItem(draftKey, JSON.stringify({ ids, title: title.value, author: author.value }));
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
    $('zineClear').disabled = loading || (!selected.length && !title.value && !author.value);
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
    title.value = draft?.title || '';
    author.value = draft?.author || '';
    pushOverlay($('zinePick'), () => {
      session++;
      picker.replaceChildren();
      for (const photo of choices) if (photo.url) URL.revokeObjectURL(photo.url);
      choices = [];
      selected = [];
    });
    if (ids.some(id => typeof id === 'string')) {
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

  function showOrder() {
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
    showSwap();
    updatePicker();
  }

  $('zineClear').onclick = () => {
    selected = [];
    title.value = author.value = '';
    for (const p of choices) if (p.gallery) URL.revokeObjectURL(p.url);
    choices = choices.filter(p => !p.gallery);
    saveGallery();
    remember();
    renderChoices();
  };
  $('zineClose').onclick = $('zineBack').onclick = closeTopOverlay;
  $('zineArrange').onclick = () => {
    preview();
    showOrder();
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
  title.oninput = author.oninput = () => { preview(); remember(); };
  title.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) author.focus(); };
  author.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) author.blur(); };

  async function save(sheet) {
    const body = document.querySelector('.zine-body');
    const reader = $('zineReader'), print = $('zineSheet');
    const first = sequence.firstChild;
    const stillHere = () => first && sequence.firstChild === first;
    reader.disabled = print.disabled = body.inert = true;
    try {
      const back = document.createElement('canvas');
      back.width = 891;
      back.height = 1260;
      drawCover(back, '', '', true);
      const photos = selected.map(async (photo, i) => {
        const img = sequence.children[i].firstChild;
        await img.decode();
        return { jpeg: photo.print, width: img.naturalWidth, height: img.naturalHeight };
      });
      const pages = await Promise.all([coverPage($('zineFront')), ...photos, coverPage(back)]);
      if (!stillHere()) return;
      const pdf = zinePDF(pages, sheet);
      const fileName = coverTitle().replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Pocket Instant';
      const name = fileName + (sheet ? ' - A4.pdf' : ' - Reader.pdf');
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
      reader.disabled = print.disabled = body.inert = false;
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
