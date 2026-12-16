import { editCrop } from './reframe.js?v=51';
import { canvasToBlob } from './print.js?v=51';
import { galleryDraft } from './album.js?v=51';
import { drawCover } from './cover-art.js?v=51';

const $ = id => document.getElementById(id);
const palette = {
  Ivory: '#fcfaf4', Honey: '#ffdb75', Rose: '#e9b5aa',
  Sage: '#b0c7ab', Merlot: '#672f3e', Midnight: '#101f26',
};
const defaults = { print: palette.Ivory, cinema: palette.Midnight, paper: palette.Honey };

export function bindCovers({ decodePhoto, blobToImage, toast, remember }) {
  const fields = { title: $('zineTitle'), author: $('zineAuthor'),
    story: $('zineStory'), location: $('zineLocation'), event: $('zineEvent') };
  const source = $('coverSource'), file = $('coverFile');
  const front = $('zineFront'), rear = $('zineRear');
  const sides = ['front', 'back'];
  let side = 'front', selection = {}, uploads = {}, photos = [], version = 0;
  let crops = {}, windows = {};
  let ready = Promise.resolve();
  const styles = [...$('coverStyle').children], textures = [...$('coverTexture').children];
  const custom = $('coverColour'), match = $('matchCovers');
  const swatches = Object.entries(palette).map(([name, colour]) => {
    const button = document.createElement('button');
    button.style.setProperty('--swatch', colour);
    button.setAttribute('aria-label', name);
    button.title = name;
    button.dataset.colour = colour;
    button.onclick = () => changePaper({ colour });
    $('coverColours').insertBefore(button, custom.parentElement);
    return button;
  });
  let style, backgrounds, legacyBio;

  function restoreDesign(draft) {
    style = styles.some(b => b.dataset.style === draft.style) ? draft.style : 'print';
    match.checked = draft.match !== false;
    backgrounds = {};
    for (const name of sides) {
      const { colour, texture } = draft.backgrounds?.[name] || {};
      backgrounds[name] = {
        colour: /^#[0-9a-f]{6}$/i.test(colour) ? colour : null,
        texture: textures.some(b => b.dataset.texture === texture) ? texture : 'smooth',
      };
    }
    // Retain existing local text during migration, but never put a bio on a cover.
    legacyBio = draft.bio;
  }
  function paperFor(name) {
    const { colour, texture } = backgrounds[name];
    return { colour: colour || defaults[style], texture };
  }
  function syncControls() {
    const { colour, texture } = paperFor(side);
    for (const btn of styles) btn.setAttribute('aria-pressed', btn.dataset.style === style);
    for (const btn of textures) btn.setAttribute('aria-pressed', btn.dataset.texture === texture);
    for (const btn of swatches) btn.setAttribute('aria-pressed', btn.dataset.colour === colour);
    custom.value = colour;
    custom.parentElement.style.setProperty('--swatch', colour);
    custom.parentElement.classList.toggle('chosen', !Object.values(palette).includes(colour));
  }
  function changePaper(patch) {
    const next = { ...backgrounds[side], ...patch };
    for (const name of sides) if (match.checked || name === side) backgrounds[name] = next;
    syncControls();
    paint();
    remember();
  }
  for (const button of styles) button.onclick = () => {
    style = button.dataset.style;
    changePaper({});
  };
  for (const button of textures) button.onclick = () => changePaper({ texture: button.dataset.texture });
  custom.oninput = () => changePaper({ colour: custom.value });
  match.onchange = () => changePaper({});

  function values() {
    return Object.fromEntries(Object.entries(fields).map(([key, el]) => [key, el.value.trim()]));
  }
  function paint() {
    const text = values();
    text.title ||= fields.title.placeholder;
    for (const name of sides) {
      const back = name === 'back';
      const pick = selection[name];
      const page = photos.find(p => p.id === pick) || photos[back ? photos.length-1 : 0];
      const image = pick === 'gallery' ? uploads[name]?.image : page?.image;
      const id = pick === 'gallery' ? pick : page?.id;
      const pose = crops[name]?.id === id ? crops[name].pose : undefined;
      windows[name] = {image,id,pose};
      drawCover(back ? rear : front, style, paperFor(name), text, image, pick !== 'gallery', back, windows[name]);
    }
  }
  function show(name) {
    side = name;
    syncControls();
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
  $('coverCrop').onclick = async () => {
    const target = side, token = version;
    await ready;
    if (token !== version) return;
    const win = windows[target];
    if (!win?.source) return;
    const pose = await editCrop(win.image,win.aspect,win.pose || win.initial,win.source);
    if (pose && token === version) {
      crops[target] = {id:win.id,pose};
      paint();
      remember();
    }
  };
  $('coverGallery').onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    const target = side, token = version;
    if (uploads[target] && !confirm('Replace this cover photo? The original stays in your gallery.')) return;
    $('coverGallery').disabled = source.disabled = true;
    const actions = document.querySelector('#zineEdit .zine-actions');
    const order = $('zineSequence');
    $('coverCrop').disabled = $('orderTools').inert = order.inert = $('zineSort').disabled = actions.inert = true;
    try {
      const photo = await decodePhoto(selected);
      const blob = await canvasToBlob(photo, 'image/jpeg', .95);
      if (!blob) throw new Error('Cover unavailable');
      if (token !== version) return;
      delete crops[target];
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
      $('coverCrop').disabled = $('orderTools').inert = order.inert = $('zineSort').disabled = false;
    }
  };
  for (const el of Object.values(fields)) el.oninput = () => { paint(); remember(); };
  return {
    async load(draft = {}) {
      const token = ++version;
      for (const [key, el] of Object.entries(fields)) el.value = draft[key] || '';
      restoreDesign(draft);
      crops = {...draft.coverCrops};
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
    draft: () => ({
      ...values(), bio: legacyBio, covers: selection, coverCrops:crops, hasCoverPhotos: !!Object.keys(uploads).length,
      style, backgrounds, match: match.checked,
    }),
    hasContent: () => Object.values(values()).some(Boolean) || Object.keys(uploads).length > 0
      || !!legacyBio || style !== 'print' || !match.checked
      || sides.some(name => backgrounds[name].colour || backgrounds[name].texture !== 'smooth'),
    clear() {
      version++;
      uploads = {};
      keepImages();
      selection = {}; crops = {}; windows = {};
      restoreDesign({});
      for (const el of Object.values(fields)) el.value = '';
    },
    close() { version++; windows = {}; photos = []; uploads = {}; },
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
      $('coverPreview').disabled = true;
      ready = Promise.all([
        ...photos.map(p => p.image.decode()),
        document.fonts.load('400 48px "Pocket Print 54"').catch(() => {}),
      ]).then(() => {
        if (token !== version) return;
        paint();
        $('coverPreview').disabled = false;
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
