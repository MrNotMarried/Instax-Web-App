import { photoWindowFrac } from './print.js?v=51';
import { playMotor, motorOutput } from './sound.js?v=51';
import { pickMime, extFor } from './video.js?v=51';

export const papers = {
  Oat: '#dec9aa', Chalk: '#edeae2', Sage: '#a3afa0', Rose: '#c59788', Graphite: '#383839',
};

function surface(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paper(ctx, colour) {
  const {width:w,height:h} = ctx.canvas;
  ctx.fillStyle = colour;
  ctx.fillRect(0,0,w,h);
  const light = ctx.createLinearGradient(0, 0, w*.72, h);
  light.addColorStop(0, '#fff9eb36');
  light.addColorStop(.46, '#ffffff04');
  light.addColorStop(1, '#33181127');
  ctx.fillStyle = light;
  ctx.fillRect(0,0,w,h);

  // Fixed grain and fine crossed fibres keep the paper still while the print moves.
  const tile = surface(288,288), tc = tile.getContext('2d');
  let seed = 541;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const noise = tc.createImageData(tile.width,tile.height);
  for (let i=0; i<noise.data.length; i+=4) {
    noise.data[i] = noise.data[i+1] = noise.data[i+2] = random() > .5 ? 255 : 0;
    noise.data[i+3] = random()*19;
  }
  tc.putImageData(noise,0,0);
  for (let i=0; i<tile.width; i+=3+random()*2) {
    tc.fillStyle = '#4929180c';
    tc.fillRect(0,i,tile.width,1);
    tc.fillStyle = '#fff6e611';
    tc.fillRect(i,0,1,tile.height);
  }
  ctx.fillStyle = ctx.createPattern(tile,'repeat');
  ctx.fillRect(0,0,w,h);
}

// Compare row arrangements by the smallest print area. Keep the original order
// while fitting mixed Mini, Square and Wide prints without cropping the borders.
function layout(images, height, straight) {
  const n = images.length, story = height > 1080;
  const choices = [[], [[1]], [[1,1],[2]], [[1,2],[2,1],[1,1,1]], [[2,2],[1,1,1,1]]][n];
  const maxW = 930, maxH = story ? 1410 : 942, gap = straight ? 30 : 50;
  const ratios = images.map(im => im.width/im.height);
  let best = [], score = -1;
  for (const rows of choices) {
    const rowH = (maxH-gap*(rows.length-1))/rows.length;
    let pos = 0;
    const cells = [];
    rows.forEach((count,r) => {
      const widths = ratios.slice(pos,pos+count), sum = widths.reduce((a,b) => a+b);
      const h = Math.min(rowH, (maxW-gap*(count-1))/sum);
      let x = (1080 - h*sum - gap*(count-1)) / 2;
      for (const ratio of widths) {
        const w = h*ratio;
        const y = height/2 + (r-(rows.length-1)/2)*(rowH+gap);
        cells.push({x:x+w/2,y,w,h,angle:straight ? 0 : [-.046,.052,-.032,.041][pos]});
        pos++;
        x += w+gap;
      }
    });
    const areas = cells.map(({w,h}) => w*h);
    const value = Math.min(...areas) + areas.reduce((a,b) => a+b)/(2*n);
    if (value > score) { best = cells; score = value; }
  }
  return best;
}

function drawPrint(ctx, image, {x,y,w,h,angle}) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  const scale = Math.min(w,h)/800;
  ctx.fillStyle = '#282018';
  for (const [blur,dx,dy,alpha] of [[30,9,22,.29],[6,1,4,.36]]) {
    ctx.shadowColor = `rgba(30,18,10,${alpha})`;
    ctx.shadowBlur = blur*scale;
    ctx.shadowOffsetX = dx*scale;
    ctx.shadowOffsetY = dy*scale;
    ctx.fillRect(1-w/2,1-h/2,w-2,h-2);
  }
  ctx.shadowColor = 'transparent';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image,-w/2,-h/2,w,h);
  ctx.restore();
}

export function composeSocial(canvas, images, mode, colour, straight) {
  canvas.width = 1080;
  canvas.height = mode === 'post' ? 1080 : 1920;
  const ctx = canvas.getContext('2d');
  paper(ctx, colour);
  const cells = layout(images,canvas.height,straight);
  cells.forEach((cell,i) => drawPrint(ctx,images[i],cell));
}

function slot(ctx, y) {
  ctx.save();
  ctx.translate(0,y);
  const chrome = ctx.createLinearGradient(0,-80,0,19);
  ['#53524f','#f6f5f0','#aaa9a7','#43423e','#d7d5cf'].forEach((c,i) => chrome.addColorStop(i/4,c));
  ctx.shadowColor = '#24180577';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 9;
  ctx.fillStyle = chrome;
  ctx.fillRect(0,-80,1080,99);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#141311';
  ctx.fillRect(0,-320,1080,240);
  ctx.fillStyle = '#070706';
  ctx.beginPath();
  ctx.roundRect(24,-39,1032,47,22);
  ctx.fill();
  ctx.restore();
}

// Pre-render the texture, shadows and original print once. Move paper through
// a fixed slot, then reveal just the emulsion. The caption stays on the paper.
export function developScene(canvas, image, record, colour, straight) {
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d'), bg = surface(1080,1920);
  paper(bg.getContext('2d'),colour);
  const {w,h,angle} = layout([image],1920,straight)[0];
  const sheet = surface(Math.ceil(w+130),Math.ceil(h+150));
  const cx = sheet.width/2, cy = sheet.height/2;
  drawPrint(sheet.getContext('2d'),image,{w,h,x:cx,y:cy,angle:0});
  const f = photoWindowFrac(record.format,record.style);
  const ease = v => {
    const t = Math.min(1,Math.max(0,v));
    return t*t*(3-2*t);
  };
  return t => {
    ctx.drawImage(bg,0,0);
    const feed = Math.max(0, Math.min(1,t/1.35));
    const settle = ease((t-1.32)/.53), retract = ease((t-1.55)/.5);
    const edge = 177 - retract*220;
    const y = 177 - h/2 + (h+16)*(feed*.83 + ease(feed)*.17) + (960-193-h/2)*settle;
    if (retract < 1) slot(ctx,edge);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,edge,1080,1920);
    ctx.clip();
    ctx.translate(540,y);
    ctx.rotate(angle*settle);
    ctx.drawImage(sheet,-cx,-cy);
    const opacity = 1-ease((t-1.28)/2.98);
    if (opacity > 0) {
      const wash = ctx.createLinearGradient(0,-h/2,0,h/2);
      wash.addColorStop(0,'#c9c9bc');
      wash.addColorStop(.55,'#e6e3d5');
      wash.addColorStop(1,'#d9d8cc');
      ctx.globalAlpha = opacity;
      ctx.fillStyle = wash;
      ctx.fillRect(w*(f.left-.5),h*(f.top-.5),w*f.width,h*f.height);
    }
    ctx.restore();
  };
}

export async function recordDevelop(canvas, draw, signal, progress) {
  let recorder, raf, motor, cleanup;
  const stream = canvas.captureStream(24);
  try {
    const audio = motorOutput();
    const track = audio?.stream.getAudioTracks()[0];
    if (track) stream.addTrack(track);
    const mime = pickMime(!!track);
    recorder = new MediaRecorder(stream, { ...(mime && {mimeType:mime}), videoBitsPerSecond:6500000 });
    const chunks = [];
    await new Promise((resolve,reject) => {
      let start, lastFrame = -1;
      let complete = false;
      const abort = () => reject(new DOMException('Recording interrupted','AbortError'));
      signal.addEventListener('abort',abort,{once:true});
      const pause = () => { if (document.hidden) abort(); };
      document.addEventListener('visibilitychange',pause);
      const watchdog = setTimeout(abort,15000);
      cleanup = () => {
        clearTimeout(watchdog);
        signal.removeEventListener('abort',abort);
        document.removeEventListener('visibilitychange',pause);
      };
      recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      recorder.onerror = () => reject(new Error('Video encoding failed'));
      recorder.onstop = () => {
        if (complete && chunks.length) resolve();
        else abort();
      };
      function render(now) {
        try {
          const t = Math.max(0,now-start)/1000;
          const frame = Math.floor(t*24);
          if (frame !== lastFrame) {
            draw(t);
            if (Math.floor(lastFrame/24) !== Math.floor(t)) progress(Math.min(100,Math.floor(t)*20));
            lastFrame = frame;
          }
          // Leave a short hold for encoder startup and the last buffered frame.
          if (t < 5.2) raf = requestAnimationFrame(render);
          else { complete = true; recorder.stop(); }
        } catch (error) { reject(error); }
      }
      draw(0);
      recorder.start();
      start = performance.now();
      if (track) motor = playMotor(1.4,audio);
      raf = requestAnimationFrame(render);
    });
    const ext = extFor(recorder.mimeType || chunks[0].type || mime);
    return new File(chunks,'pocket-develop-'+Date.now()+'.'+ext,{type:'video/'+ext});
  } finally {
    cleanup?.();
    cancelAnimationFrame(raf);
    motor?.();
    try { if (recorder?.state === 'recording') recorder.stop(); } catch { /* Stop the tracks below. */ }
    for (const track of stream.getTracks()) track.stop();
  }
}
