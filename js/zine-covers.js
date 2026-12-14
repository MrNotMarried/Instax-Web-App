import { geometry, canvasToBlob } from './print.js';
import { galleryDraft } from './album.js';

const $ = id => document.getElementById(id);
const ink = '#163534', red = '#bf402c', paper = '#f6f2e8';

// All cover artwork stays inside the printable area of the 891 × 1260 panel.
function draw(canvas, text, image, framed, back) {
  const c = canvas.getContext('2d');
  function box(x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function line(value, x, y, font, color = ink, width = 666) {
    c.fillStyle = color;
    c.font = font;
    c.fillText(value, x, y, width);
  }
  // Size to the available height. Split long unbroken words as well as prose.
  function paragraph(value, top, bottom, size, weight = 500, color = ink, alignBottom = false) {
    if (!value) return;
    let lines, step;
    for (; size >= 16; size -= 2) {
      c.font = weight + ' ' + size + 'px sans-serif';
      step = size * 1.16;
      lines = [];
      let current = '';
      for (const word of value.split(/\s+/)) {
        const joined = current ? current + ' ' + word : word;
        if (c.measureText(joined).width <= 666) { current = joined; continue; }
        if (current) lines.push(current);
        current = '';
        for (const char of word) {
          if (c.measureText(current + char).width > 666) {
            lines.push(current);
            current = '';
          }
          current += char;
        }
      }
      if (current) lines.push(current);
      if (step * lines.length <= bottom-top) break;
    }
    const start = alignBottom ? bottom - step * lines.length : top;
    lines.forEach((str, i) => line(str, 111, start + size + step*i, c.font, color));
  }

  box(0, 0, 891, 1260, '#fff');
  box(72, 72, 747, 1116, ink);
  box(75, 75, 741, 1110, paper);
  c.save();
  c.transform(1, 0, -.32, 1, 125, 116);
  [red, '#eb7738', '#f5ae3c'].forEach((color, i) => box(i*21, 0, 18, 40, color));
  c.restore();
  line('POCKET INSTANT', 206, 151, 'bold 34px sans-serif');
  line(back ? '08 / 08' : '01 / 08', 636, 150, 'bold 32px monospace', red);

  const hasCopy = !!(text.bio || text.story);
  const photoH = back && hasCopy ? (text.bio && text.story ? 260 : 385) : 588;
  const w = image?.naturalWidth || image?.width;
  const h = image?.naturalHeight || image?.height;
  if (w && h) {
    let x = 0, y = 0, sw = w, sh = h;
    if (framed) {
      // Pull the picture out of its paper border for the cover only.
      const format = w/h > 1 ? 'wide' : w/h > .73 ? 'square' : 'mini';
      const g = geometry(format, h/86);
      x = g.ix; y = g.iy; sw = g.iw; sh = g.ih;
    }
    const scale = Math.max(667/sw, photoH/sh);
    const cw = 667/scale, ch = photoH/scale;
    c.drawImage(image, x+(sw-cw)/2, y+(sh-ch)/2, cw, ch, 112, 192, 667, photoH);
  } else box(112, 192, 667, photoH, '#ded9cd');

  if (!back) {
    paragraph(text.title.toUpperCase(), 793, 1038, 104, 900, ink, true);
    box(112, 1062, 667, 4, red);
    line(text.author || 'SIX FRAMES', 112, 1137, 'bold 46px sans-serif');
    return;
  }
  let y = 192 + photoH + 25;
  if (text.event || text.location) {
    line(text.event || text.location, 112, y+38, 'bold 43px sans-serif', red);
    y += 55;
    if (text.location && text.event) {
      line(text.location, 112, y+31, '500 35px sans-serif');
      y += 46;
    }
  }
  const end = 1139;
  if (text.bio) {
    line(text.author || 'ABOUT THE CREATOR', 112, y+38, 'bold 33px sans-serif');
    y += 51;
    const limit = text.story ? y + (end-y)*.34 : end;
    paragraph(text.bio, y, limit, 36);
    y = limit + 14;
  }
  if (text.story) {
    box(112, y, 667, 3, red);
    paragraph(text.story, y+16, end, 40);
  }
  if (!hasCopy) {
    box(112, 1025, 667, 3, red);
    line(text.author || 'SIX INSTANT PRINTS', 112, 1110, 'bold 43px sans-serif');
  }
}

export function bindCovers({ decodePhoto, blobToImage, toast, remember }) {
  const fields = { title: $('zineTitle'), author: $('zineAuthor'), bio: $('zineBio'),
    story: $('zineStory'), location: $('zineLocation'), event: $('zineEvent') };
  const source = $('coverSource'), file = $('coverFile');
  const front = $('zineFront'), rear = $('zineRear');
  const sides = ['front', 'back'];
  let side = 'front', selection = {}, uploads = {}, photos = [], version = 0;
  let ready = Promise.resolve();
  function values() {
    return Object.fromEntries(Object.entries(fields).map(([key, el]) => [key, el.value.trim()]));
  }
  function paint() {
    const text = values();
    text.title ||= fields.title.placeholder;
    for (const name of sides) {
      const back = name === 'back';
      const pick = selection[name];
      const image = pick === 'gallery' ? uploads[name]?.image
        : (photos.find(p => p.id === pick) || photos[back ? photos.length - 1 : 0])?.image;
      draw(back ? rear : front, text, image, pick !== 'gallery', back);
    }
  }
  function show(name) {
    side = name;
    const isBack = side === 'back';
    $('frontTab').setAttribute('aria-pressed', !isBack);
    $('backTab').setAttribute('aria-pressed', isBack);
    front.hidden = $('frontFields').hidden = isBack;
    rear.hidden = $('backFields').hidden = $('backCopy').hidden = !isBack;
    source.replaceChildren(new Option(isBack ? 'Last print' : 'First print', 'auto'));
    photos.forEach((p, i) => source.add(new Option('Print ' + (i+1), p.id)));
    if (uploads[side]) source.add(new Option('Gallery photo', 'gallery'));
    source.value = selection[side] ?? 'auto';
  }
  function keepImages() {
    const data = Object.fromEntries(Object.entries(uploads).map(([key, item]) => [key, item.blob]));
    galleryDraft.saveCovers(data).catch(() => toast('Could not save cover photos on this device.'));
  }
  $('frontTab').onclick = () => show('front');
  $('backTab').onclick = () => show('back');
  $('coverPreview').onclick = () => {
    const dialog = $('largeCover');
    dialog.querySelector('canvas').getContext('2d').drawImage(side === 'front' ? front : rear, 0, 0);
    dialog.showModal();
  };
  source.onchange = () => {
    selection[side] = source.value;
    paint();
    remember();
  };
  $('coverGallery').onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    const target = side, token = version;
    $('coverGallery').disabled = source.disabled = true;
    const actions = document.querySelector('#zineEdit .zine-actions');
    const order = $('zineSequence');
    order.inert = $('zineSort').disabled = actions.inert = true;
    try {
      const photo = await decodePhoto(selected);
      const blob = await canvasToBlob(photo, 'image/jpeg', .95);
      if (!blob) throw new Error('Cover unavailable');
      if (token !== version) return;
      uploads[target] = { image: photo, blob };
      selection[target] = 'gallery';
      keepImages();
      show(side);
      paint();
      remember();
    } catch {
      if (token === version) toast('Could not read this cover. Try a JPEG or PNG.');
    } finally {
      $('coverGallery').disabled = source.disabled = actions.inert = false;
      order.inert = $('zineSort').disabled = false;
    }
  };
  for (const el of Object.values(fields)) el.oninput = () => { paint(); remember(); };
  return {
    async load(draft = {}) {
      const token = ++version;
      for (const [key, el] of Object.entries(fields)) el.value = draft[key] || '';
      selection = { ...draft.covers };
      uploads = {};
      if (draft.hasCoverPhotos) {
        try {
          const blobs = await galleryDraft.covers();
          for (const key of sides) if (blobs[key]) {
            const image = await blobToImage(blobs[key]);
            if (token !== version) return;
            uploads[key] = { image, blob: blobs[key] };
          }
        } catch { if (token === version) toast('A cover photo could not be restored.'); }
      }
    },
    draft: () => ({ ...values(), covers: selection, hasCoverPhotos: !!Object.keys(uploads).length }),
    hasContent: () => Object.values(values()).some(Boolean) || Object.keys(uploads).length > 0,
    clear() {
      version++;
      uploads = {};
      keepImages();
      selection = {};
      for (const el of Object.values(fields)) el.value = '';
    },
    close() { version++; photos = []; uploads = {}; },
    display(selected, sequence, reset) {
      const token = ++version;
      photos = selected.map((p, i) => ({ id: String(p.id), image: sequence.children[i].firstChild }));
      for (const key of sides) {
        const id = selection[key];
        if (!(id === 'gallery' && uploads[key]) && !photos.some(p => p.id === id)) selection[key] = 'auto';
      }
      if (reset) {
        for (const cv of [front, rear]) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
      }
      show(reset ? 'front' : side);
      ready = Promise.all(photos.map(p => p.image.decode())).then(() => {
        if (token === version) paint();
      });
      ready.catch(() => { if (token === version) toast('A print could not load. Check your selection.'); });
    },
    async pages() {
      await ready;
      paint();
      return [front, ...photos.map(p => p.image), rear];
    },
  };
}
