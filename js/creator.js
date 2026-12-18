import { canvasToBlob } from './print.js?v=51';
import { videoSupported } from './video.js?v=51';
import { papers, composeSocial, developScene, recordDevelop } from './creator-art.js?v=51';

const $ = id => document.getElementById(id);

export const MAX_CREATOR_PHOTOS = 4;

export function bindCreator({pushOverlay, closeTopOverlay, mediaSave, blobToImage}) {
  const canvas = $('creatorCanvas'), video = $('creatorVideo'), info = $('creatorInfo');
  const save = $('creatorSave'), share = $('creatorShare'), render = $('creatorRender');
  const modes = $('creatorModes'), align = $('creatorAlign');
  let session;

  function clearOutput() {
    const s = session;
    s.job?.abort();
    s.job = null;
    s.draw = s.file = null;
    if (s.url) {
      video.pause();
      video.removeAttribute('poster');
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(s.url);
      s.url = null;
    }
    video.hidden = true;
    canvas.hidden = false;
  }

  function controls(recording = false) {
    const {file, mode, straight, colour, draw} = session;
    const clip = mode === 'develop';
    for (const b of modes.children) {
      const active = b.dataset.mode === mode;
      b.classList.toggle('active',active);
      b.setAttribute('aria-pressed',active);
      b.disabled = recording;
    }
    for (const b of $('papers').children) {
      b.setAttribute('aria-pressed',b.dataset.paper === colour);
      b.disabled = recording;
    }
    align.setAttribute('aria-pressed',straight);
    align.disabled = recording;
    render.hidden = !clip || !!file;
    render.disabled = !draw || recording;
    save.hidden = share.hidden = !render.hidden;
    save.disabled = share.disabled = !file;
    if (!navigator.share) share.hidden = true;
    save.lastChild.textContent = clip ? 'Save video' : 'Save';
  }

  async function refresh() {
    const s = session;
    clearOutput();
    s.job = new AbortController();
    const {signal} = s.job;
    const {photos,mode,colour,straight} = s;
    controls();
    info.textContent = 'Preparing preview…';
    canvas.width = canvas.height = 0;
    try {
      s.images ||= Promise.all(photos.map(rec => blobToImage(rec.print)));
      const images = await s.images;
      if (signal.aborted) return;
      if (mode === 'develop') {
        s.draw = developScene(canvas,images[0],photos[0],colour,straight);
        s.draw(5);
        info.textContent = '5 seconds · Keep this screen open while recording';
      } else {
        composeSocial(canvas,images,mode,colour,straight);
        const jpeg = await canvasToBlob(canvas,'image/jpeg',.95);
        if (signal.aborted) return;
        s.file = new File([jpeg],`pocket-${mode}-${s.id}.jpg`,{type:'image/jpeg'});
        info.textContent = `${canvas.width} × ${canvas.height} · JPEG`;
      }
    } catch {
      if (signal.aborted) return;
      info.textContent = 'Could not prepare these prints. Try a smaller selection.';
    }
    controls();
  }

  render.onclick = async () => {
    const s = session, {signal} = s.job;
    controls(true);
    try {
      const file = await recordDevelop(canvas,s.draw,signal,percent => {
        if (!signal.aborted) info.textContent = `Making video · ${percent}%`;
      });
      if (signal.aborted) return;
      s.file = file;
      s.draw = null;
      s.url = URL.createObjectURL(file);
      video.poster = canvas.toDataURL('image/jpeg',.78);
      canvas.width = canvas.height = 0;
      video.src = s.url;
      video.hidden = false;
      canvas.hidden = true;
      info.textContent = '1080 × 1920 · ' + file.type.split('/')[1].toUpperCase();
    } catch (e) {
      if (signal.aborted) return;
      s.draw(5);
      info.textContent = e.name === 'AbortError' ? 'Interrupted. Keep this screen open and try again.' :
        'Video unavailable on this browser. Try Story or Post.';
    }
    controls();
  };

  // Files are encoded before the tap so a native sheet retains user activation.
  function send(sharing) {
    const {file} = session;
    if (file) return mediaSave.single(file,{share:sharing});
  }
  save.onclick = () => send(false);
  share.onclick = () => send(true);
  $('creatorBack').onclick = closeTopOverlay;
  align.onclick = () => { session.straight = !session.straight; refresh(); };
  for (const [name,colour] of Object.entries(papers)) {
    const b = document.createElement('button');
    b.style.setProperty('--paper',colour);
    b.dataset.paper = colour;
    b.setAttribute('aria-label',name+' paper');
    b.onclick = () => {
      if (session.colour === colour) return;
      session.colour = colour;
      refresh();
    };
    $('papers').append(b);
  }
  for (const b of modes.children) b.onclick = () => {
    if (session.mode === b.dataset.mode) return;
    session.mode = b.dataset.mode;
    refresh();
  };

  return photos => {
    if (session || !photos.length || photos.length > MAX_CREATOR_PHOTOS || photos.some(p => p.type === 'video')) return;
    session = {id:Date.now(), photos, mode:'story', straight:false, colour:papers.Oat};
    $('creatorHeading').textContent = photos.length > 1 ? 'Collage' : 'Create';
    modes.querySelector('[data-mode="develop"]').hidden = photos.length !== 1 || !videoSupported();
    pushOverlay($('creator'),() => {
      mediaSave.dismiss();
      clearOutput();
      canvas.width = canvas.height = 0;
      session = null;
    });
    refresh();
  };
}
