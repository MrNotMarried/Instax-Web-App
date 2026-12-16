import { cropBox, editCrop } from './reframe.js?v=51';
import { composePrint, photoWindow, canvasToBlob } from './print.js?v=51';
import { galleryDraft } from './album.js?v=51';
import { bindCovers } from './zine-covers.js?v=51';
import { bindSocial } from './zine-social.js?v=51';
import { zinePDF } from './zine-pdf.js?v=51';

const $ = id => document.getElementById(id);
const draftKey = 'pocket-instant-zine';
const count = 6;

async function coverPage(canvas) {
  return { width: canvas.width, height: canvas.height, jpeg: await canvasToBlob(canvas, 'image/jpeg', .96) };
}

export function bindZine({ pushOverlay, closeTopOverlay, toast, downloadBlob, isIOS, makeGalleryPrint, decodePhoto, blobToImage }) {
  function lockEditor(busy) {
    document.querySelector('#zineEdit .zine-body').inert = busy;
    document.querySelector('#zineEdit .zine-actions').inert = busy;
  }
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
      localStorage.setItem(draftKey, JSON.stringify({ ids, crops: selected.filter(p=>p.pose).map(p=>[p.id,p.pose]), ...covers.draft() }));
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
        : 'Choose up to six photos. Copies stay in this draft.';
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
    const prints = selected.filter(p => p.gallery).map(({ url, original, pose, ...record }) =>
      ({ ...record, print: original || record.print }));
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
        if (pos >= 0) { removePages([photo]); return; }
        if (selected.length < count) selected.push(photo);
        else { toast('Tap a numbered print to replace it.'); return; }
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
      lockEditor(false);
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
    selected = [...new Set(ids)].map(id => choices.find(p => p.id === id)).filter(Boolean).slice(0, count);
    const crops = new Map(draft?.crops || []);
    for (const photo of selected) {
      if (crops.has(photo.id)) {
        try { await reframePage(photo,crops.get(photo.id)); }
        catch { toast('A crop could not be restored.'); }
        if (session !== token) return;
      }
    }
    loading = false;
    renderChoices();
    picker.scrollTop = 0;
  }

  let replacing = [];
  gallery.onclick = () => { replacing = []; files.click(); };
  $('pageReplace').onclick = () => {
    replacing = positions().sort((a,b)=>a-b);
    files.click();
  };
  files.onchange = async () => {
    const incoming = Array.from(files.files);
    files.value = '';
    if (loading || !incoming.length || $('zinePick').hidden) return;
    const slots = $('zineEdit').hidden ? [] : replacing;
    replacing = [];
    const limit = slots.length || count-selected.length;
    const token = session;
    const added = [];
    let failed = 0;
    loading = true;
    updatePicker();
    if (slots.length) {
      lockEditor(true);
      $('zineHint').textContent = 'Preparing replacements…';
    }
    // Decode serially to avoid holding several full-resolution camera photos.
    for (const file of incoming) {
      if (added.length >= limit) break;
      guide.textContent = 'Framing photo ' + (added.length + failed + 1) + '…';
      try { added.push(await makeGalleryPrint(file)); } catch { failed++; }
      if (token !== session) return;
    }
    loading = false;
    if (slots.length) {
      lockEditor(false);
      showSwap();
      if ($('zineEdit').hidden) { updatePicker(); return; }
      if (added.length && !confirm('Replace '+added.length+(added.length === 1 ? ' selected photo' : ' selected photos')+' in this zine? Originals will stay on your device.')) {
        updatePicker();
        return;
      }
    }
    if (added.length) {
      choices.unshift(...added);
      if (slots.length) {
        added.forEach((p,i)=>{
          const old = selected[slots[i]];
          if (old.gallery) {
            URL.revokeObjectURL(old.url);
            choices.splice(choices.indexOf(old),1);
          }
          selected[slots[i]] = p;
        });
      } else selected.push(...added);
      saveGallery();
      remember();
      renderChoices();
      if (slots.length) showOrder();
      picker.scrollTop = 0;
    } else updatePicker();
    if (failed) toast('Some photos could not open. Try JPEG or PNG.', 4000);
    else if (added.length < incoming.length) toast('Only the first ' + added.length + ' fit this zine.');
  };

  const marked = new Set();
  let multi = false;
  function positions() {
    return multi ? [...marked] : swap < 0 ? [] : [swap];
  }
  function showSwap() {
    const indices = positions();
    Array.from(sequence.children).forEach((b,i) => b.setAttribute('aria-pressed',indices.includes(i)));
    $('orderMode').textContent = multi ? 'Done' : 'Select';
    $('pageCrop').disabled = indices.length !== 1;
    $('pageReplace').disabled = $('pageRemove').disabled = !indices.length;
    $('pageEarlier').disabled = !indices.some(i=>i && !indices.includes(i-1));
    $('pageLater').disabled = !indices.some(i=>i<count-1 && !indices.includes(i+1));
    $('zineHint').textContent = multi ? indices.length+' selected · Move or remove together.'
      : swap < 0 ? 'Tap a print to crop or move it. Tap two to swap.' : 'Print '+(swap+1)+' · Choose an action or tap another print to swap.';
  }

  function showOrder(reset = false) {
    swap = -1;
    multi = false;
    marked.clear();
    sequence.replaceChildren();
    selected.forEach((photo, i) => {
      const button = tile(photo, 'Print ' + (i+1));
      button.lastChild.textContent = i+1;
      button.onclick = () => {
        if (multi) {
          if (marked.has(i)) marked.delete(i); else marked.add(i);
          showSwap();
          return;
        }
        if (swap < 0) { swap = i; showSwap(); return; }
        [selected[swap], selected[i]] = [selected[i], selected[swap]];
        remember();
        showOrder();
        sequence.children[i].focus({ preventScroll: true });
      };
      sequence.append(button);
    });
    covers.display(selected, sequence, reset);
    showSwap();
    updatePicker();
  }

  $('orderMode').onclick = () => {
    multi = !multi;
    marked.clear();
    if (multi && swap >= 0) marked.add(swap);
    swap = -1;
    showSwap();
  };
  function movePages(step) {
    const moving = new Set(positions().map(i=>selected[i]));
    const ordered = step < 0 ? [...selected] : [...selected].reverse();
    for (const p of ordered) {
      const i = selected.indexOf(p), j = i+step;
      if (moving.has(p) && selected[j] && !moving.has(selected[j])) {
        [selected[i], selected[j]] = [selected[j], selected[i]];
      }
    }
    remember();
    const wasMulti = multi;
    showOrder();
    multi = wasMulti;
    selected.forEach((p,i)=>{ if (moving.has(p)) { if (multi) marked.add(i); else swap=i; } });
    showSwap();
  }
  $('pageEarlier').onclick = () => movePages(-1);
  $('pageLater').onclick = () => movePages(1);
  $('changePages').onclick = closeTopOverlay;
  function removePages(prints) {
    const n = prints.length;
    if (!n || !confirm('Remove '+n+(n===1?' photo':' photos')+' from this zine? Your originals will stay on your device.')) return false;
    selected = selected.filter(p=>!prints.includes(p));
    for (const p of prints) {
      if (p.url) URL.revokeObjectURL(p.url);
      delete p.url;
      if (p.original) p.print = p.original;
      delete p.pose;
    }
    choices = choices.filter(p=>!p.gallery || selected.includes(p));
    saveGallery();
    remember();
    renderChoices();
    return true;
  }
  $('pageRemove').onclick = () => {
    if (removePages(positions().map(i=>selected[i]))) closeTopOverlay();
  };

  async function reframePage(p, saved) {
    const token = session;
    const original = p.original || p.print;
    const image = await blobToImage(p.photo || original);
    if (token !== session) return;
    const format = p.format || (image.width/image.height>1?'wide':image.width/image.height>.73?'square':'mini');
    const win = photoWindow(format,p.style,p.photo ? 16 : image.height/86);
    const source = p.photo ? undefined : win;
    const pose = saved || await editCrop(image,win.w/win.h,p.pose || p.reframe,source);
    if (!pose || token !== session) return;
    let cv;
    if (p.photo) {
      cv = await composePrint({...p,photo:image,date:p.created,reframe:pose});
    } else {
      // Already framed imports only have the pixels inside the original opening.
      cv = document.createElement('canvas');
      cv.width=image.width; cv.height=image.height;
      const ctx=cv.getContext('2d');
      ctx.drawImage(image,0,0);
      const b=cropBox(win,win.w/win.h,pose);
      ctx.drawImage(image,b.x,b.y,b.w,b.h,win.x,win.y,win.w,win.h);
    }
    const print = await canvasToBlob(cv,'image/jpeg',.95);
    if (!print || token !== session) return;
    if (p.url) URL.revokeObjectURL(p.url);
    Object.assign(p,{original,pose,print,url:URL.createObjectURL(print)});
    return true;
  }
  $('pageCrop').onclick = async () => {
    const p = selected[positions()[0]];
    if (!p) return;
    lockEditor(true);
    try {
      if (await reframePage(p)) {
        remember();
        renderChoices();
        if (!$('zineEdit').hidden) showOrder();
      }
    } catch { toast('Could not reframe this photo. Try again.'); }
    finally { lockEditor(false); }
  };

  $('zineClear').onclick = () => {
    if (!confirm('Clear this zine draft, including covers, photos and edits? Your originals will stay on your device.')) return;
    for (const p of choices) if (p.original) {
      URL.revokeObjectURL(p.url);
      p.print = p.original;
      delete p.url;
      delete p.pose;
    }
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
  title.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) title.blur(); };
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
      .map(p => ({...p}));
    $('makeZine').onclick = () => openPicker(photos);
  };
}
