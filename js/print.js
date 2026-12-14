// Composes the final instant print: frame, photo, date imprint and handwritten caption.
import { FORMATS, PX_PER_MM } from './presets.js';

const CAPTION_FONT = '"Caveat", "Bradley Hand", "Segoe Print", "Marker Felt", "Comic Sans MS", cursive';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r, begin = true) {
  if (begin) ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function heart(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  ctx.fill();
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.28;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

const solid = (color) => (ctx, W, H) => { ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); };

export const FRAMES = [
  { id: 'classic', name: 'Classic', swatch: '#f7f6f1', ink: '#2a2a2a', draw: solid('#f7f6f1') },
  { id: 'black', name: 'Black', swatch: '#161616', ink: '#f1f1f1', draw: solid('#161616') },
  { id: 'cream', name: 'Cream', swatch: '#f2e6cc', ink: '#4a3b28', draw: solid('#f2e6cc') },
  {
    id: 'kraft', name: 'Kraft', swatch: '#c39b6f', ink: '#3a2816',
    draw(ctx, W, H, u, r) {
      ctx.fillStyle = '#c39b6f'; ctx.fillRect(0, 0, W, H);
      ctx.lineWidth = u * 0.12;
      for (let i = 0; i < 700; i++) {
        ctx.strokeStyle = r() > 0.5 ? 'rgba(90,60,30,.18)' : 'rgba(255,240,210,.18)';
        const x = r() * W, y = r() * H, a = r() * Math.PI, l = u * (0.6 + r() * 1.6);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
      }
    },
  },
  { id: 'blush', name: 'Blush', swatch: '#f7cdd6', ink: '#7a3343', draw: solid('#f7cdd6') },
  { id: 'mint', name: 'Mint', swatch: '#c9ecd9', ink: '#2c5c45', draw: solid('#c9ecd9') },
  { id: 'sky', name: 'Sky', swatch: '#cde2f7', ink: '#294b72', draw: solid('#cde2f7') },
  { id: 'lilac', name: 'Lilac', swatch: '#dfd3f4', ink: '#4c3a78', draw: solid('#dfd3f4') },
  { id: 'lemon', name: 'Lemon', swatch: '#faefb0', ink: '#6b5a12', draw: solid('#faefb0') },
  {
    id: 'stripes', name: 'Candy Stripes', swatch: 'repeating-linear-gradient(45deg,#ff8fab 0 6px,#fff 6px 12px)', ink: '#c2185b',
    draw(ctx, W, H, u) {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = '#ff8fab';
      const D = Math.hypot(W, H), s = u * 3;
      for (let x = -D; x < D; x += s * 2) ctx.fillRect(x, -D, s, D * 2);
      ctx.restore();
    },
  },
  {
    id: 'dots', name: 'Polka Dots', swatch: 'radial-gradient(circle,#fff 25%,transparent 27%) 0 0/10px 10px,#e8424f', ink: '#ffffff',
    draw(ctx, W, H, u) {
      ctx.fillStyle = '#e8424f'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      const s = u * 4.2;
      for (let y = 0, row = 0; y < H + s; y += s * 0.866, row++) {
        for (let x = (row % 2) * s / 2; x < W + s; x += s) {
          ctx.beginPath(); ctx.arc(x, y, u * 0.9, 0, Math.PI * 2); ctx.fill();
        }
      }
    },
  },
  {
    id: 'gingham', name: 'Gingham', swatch: 'repeating-linear-gradient(0deg,rgba(64,140,110,.45) 0 5px,transparent 5px 10px),repeating-linear-gradient(90deg,rgba(64,140,110,.45) 0 5px,#fff 5px 10px)', ink: '#2f6e57',
    draw(ctx, W, H, u) {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(64,140,110,.42)';
      const s = u * 3;
      for (let x = 0; x < W; x += s * 2) ctx.fillRect(x, 0, s, H);
      for (let y = 0; y < H; y += s * 2) ctx.fillRect(0, y, W, s);
    },
  },
  {
    id: 'rainbow', name: 'Rainbow', swatch: 'linear-gradient(180deg,#ffadad,#ffd6a5,#fdffb6,#caffbf,#9bf6ff,#a0c4ff,#bdb2ff)', ink: '#4a3a6b',
    draw(ctx, W, H) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      ['#ffadad', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
  },
  {
    id: 'sunset', name: 'Sunset', swatch: 'linear-gradient(160deg,#ffd86f,#ff8a80,#c06ccf)', ink: '#ffffff',
    draw(ctx, W, H) {
      const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
      g.addColorStop(0, '#ffd86f'); g.addColorStop(0.5, '#ff8a80'); g.addColorStop(1, '#c06ccf');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
  },
  {
    id: 'starry', name: 'Starry Night', swatch: 'radial-gradient(circle at 30% 30%,#fff 1px,transparent 2px) 0 0/9px 9px,linear-gradient(#1b2a5e,#0b1030)', ink: '#fff6c8',
    draw(ctx, W, H, u, r) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#22346f'); g.addColorStop(1, '#0a0f2c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = `rgba(255,${230 + r() * 25},${180 + r() * 75},${0.5 + r() * 0.5})`;
        const x = r() * W, y = r() * H;
        if (r() < 0.12) star(ctx, x, y, u * (0.8 + r() * 0.9));
        else { ctx.beginPath(); ctx.arc(x, y, u * (0.08 + r() * 0.18), 0, Math.PI * 2); ctx.fill(); }
      }
    },
  },
  {
    id: 'confetti', name: 'Confetti', swatch: 'radial-gradient(circle,#ff5d8f 20%,transparent 22%) 0 0/8px 8px,radial-gradient(circle,#3ec1ff 20%,transparent 22%) 4px 4px/8px 8px,#fff', ink: '#e0306e',
    draw(ctx, W, H, u, r) {
      ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, W, H);
      const cols = ['#ff5d8f', '#ffc93c', '#3ec1ff', '#6ee7a8', '#b388ff', '#ff8a3d'];
      for (let i = 0; i < 260; i++) {
        ctx.save();
        ctx.translate(r() * W, r() * H); ctx.rotate(r() * Math.PI);
        ctx.fillStyle = cols[(r() * cols.length) | 0];
        if (r() < 0.5) ctx.fillRect(-u * 0.6, -u * 0.25, u * 1.2, u * 0.5);
        else { ctx.beginPath(); ctx.arc(0, 0, u * 0.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    },
  },
  {
    id: 'hearts', name: 'Hearts', swatch: '#ffd1dc', ink: '#c2185b',
    draw(ctx, W, H, u, r) {
      ctx.fillStyle = '#ffd6e0'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = ['#ff6b8b', '#ff9eb5', '#ffffff', '#e8436c'][(r() * 4) | 0];
        ctx.save(); ctx.translate(r() * W, r() * H); ctx.rotate((r() - 0.5) * 0.8);
        heart(ctx, 0, 0, u * (1.4 + r() * 1.8));
        ctx.restore();
      }
    },
  },
  {
    id: 'holo', name: 'Holographic', swatch: 'linear-gradient(120deg,#c1f0ff,#f7c6ff,#fff1b8,#b8ffda,#c1d4ff)', ink: '#5a4a8a',
    draw(ctx, W, H) {
      const g = ctx.createLinearGradient(0, 0, W, H);
      ['#c1f0ff', '#f7c6ff', '#fff1b8', '#b8ffda', '#c1d4ff', '#ffc6e8'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.globalAlpha = 0.35; ctx.translate(W / 2, H / 2); ctx.rotate(-0.6);
      const D = Math.hypot(W, H);
      for (let i = -6; i < 6; i++) {
        const lg = ctx.createLinearGradient(i * D / 8, 0, (i + 0.5) * D / 8, 0);
        lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, '#fff'); lg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = lg; ctx.fillRect(i * D / 8, -D, D / 16, D * 2);
      }
      ctx.restore();
    },
  },
  {
    id: 'marble', name: 'Marble', swatch: 'linear-gradient(135deg,#fafafa,#e3e3e3 40%,#fafafa 60%,#d8d8d8)', ink: '#3a3a3a',
    draw(ctx, W, H, u, r) {
      ctx.fillStyle = '#f6f5f3'; ctx.fillRect(0, 0, W, H);
      ctx.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        ctx.strokeStyle = `rgba(${110 + r() * 40},${110 + r() * 40},${120 + r() * 40},${0.12 + r() * 0.25})`;
        ctx.lineWidth = u * (0.08 + r() * 0.35);
        ctx.beginPath();
        let x = r() * W, y = -u * 5;
        ctx.moveTo(x, y);
        while (y < H + u * 5) {
          const nx = x + (r() - 0.5) * u * 18, ny = y + u * (4 + r() * 10);
          ctx.quadraticCurveTo(x + (r() - 0.5) * u * 14, (y + ny) / 2, nx, ny);
          x = nx; y = ny;
        }
        ctx.stroke();
      }
    },
  },
  {
    id: 'filmstrip', name: 'Film Strip', swatch: 'repeating-linear-gradient(180deg,#111 0 4px,#eee 4px 7px,#111 7px 11px)', ink: '#f4f4f4',
    draw(ctx, W, H, u) {
      ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#efe9dc';
      const vertical = H > W * 1.05;
      const hole = (x, y, w, h) => { roundRect(ctx, x, y, w, h, u * 0.3); ctx.fill(); };
      if (vertical) {
        for (let y = u * 2; y < H - u * 2; y += u * 4) { hole(u * 1.0, y, u * 1.6, u * 2.2); hole(W - u * 2.6, y, u * 1.6, u * 2.2); }
      } else {
        for (let x = u * 2; x < W - u * 2; x += u * 4) { hole(x, u * 1.6, u * 2.2, u * 1.6); }
      }
    },
  },
  {
    id: 'airmail', name: 'Airmail', swatch: 'repeating-linear-gradient(45deg,#d93a3a 0 5px,#fff 5px 9px,#2b56b8 9px 14px,#fff 14px 18px)', ink: '#2b56b8',
    draw(ctx, W, H, u) {
      ctx.fillStyle = '#fbfaf6'; ctx.fillRect(0, 0, W, H);
      const b = u * 2.4;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(b, b, W - 2 * b, H - 2 * b); ctx.clip('evenodd');
      ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI / 4);
      const D = Math.hypot(W, H), s = u * 2.4;
      for (let x = -D, i = 0; x < D; x += s, i++) {
        ctx.fillStyle = i % 4 === 0 ? '#d93a3a' : i % 4 === 2 ? '#2b56b8' : '#fbfaf6';
        ctx.fillRect(x, -D, s, D * 2);
      }
      ctx.restore();
    },
  },
];

export const frameById = (id) => FRAMES.find((f) => f.id === id) || FRAMES[0];

let grainTile = null;
function paperGrain(ctx, W, H) {
  if (!grainTile) {
    grainTile = document.createElement('canvas');
    grainTile.width = grainTile.height = 128;
    const g = grainTile.getContext('2d');
    const id = g.createImageData(128, 128);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = Math.random() * 255;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = 14;
    }
    g.putImageData(id, 0, 0);
  }
  ctx.save();
  ctx.fillStyle = ctx.createPattern(grainTile, 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// Geometry of a format in pixels and as fractions (for CSS overlays).
export function geometry(formatId, px = PX_PER_MM) {
  const f = FORMATS[formatId] || FORMATS.mini;
  const W = f.film[0] * px, H = f.film[1] * px;
  const iw = f.img[0] * px, ih = f.img[1] * px;
  const ix = f.side * px, iy = f.top * px;
  return {
    W, H, ix, iy, iw, ih,
    frac: { left: ix / W, top: iy / H, width: iw / W, height: ih / H },
    bottom: { y: iy + ih, h: H - (iy + ih) },
  };
}

const pad2 = (n) => String(n).padStart(2, '0');

// Date/time imprint text. style 'lcd' = retro orange camera imprint, 'print' = text printed on the border.
export function formatStamp(d = new Date(), mode = 'date', style = 'lcd') {
  const yyyy = d.getFullYear(), yy = String(yyyy).slice(2);
  const mm = pad2(d.getMonth() + 1), dd = pad2(d.getDate());
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (style === 'lcd') return mode === 'datetime' ? `'${yy} ${mm} ${dd}  ${time}` : `'${yy}  ${mm}  ${dd}`;
  return mode === 'datetime' ? `${yyyy}.${mm}.${dd}  ${time}` : `${yyyy}.${mm}.${dd}`;
}
export const formatDateStamp = (d) => formatStamp(d, 'date', 'lcd');

// Old records used a boolean `dateStamp`.
export function stampOf(o) {
  const mode = o.stamp || (o.dateStamp ? 'date' : 'off');
  return { mode, pos: o.stampPos === 'border' ? 'border' : 'photo' };
}

let fontReady = null;
export function ensureFonts() {
  if (!fontReady) {
    fontReady = (document.fonts && document.fonts.load)
      ? document.fonts.load(`600 40px "Caveat"`).catch(() => {})
      : Promise.resolve();
  }
  return fontReady;
}

/**
 * Composes a print.
 * o.photo   image for the window (ignored when o.hole)
 * o.hole    leave the photo window transparent, so a video can play behind the frame
 * o.px      pixels per mm (default PX_PER_MM)
 * o.stamp   'off' | 'date' | 'datetime';  o.stampPos 'photo' | 'border'
 */
export async function composePrint(o) {
  await ensureFonts();
  const px = o.px || PX_PER_MM;
  const g = geometry(o.format, px);
  const frame = frameById(o.frame);
  const cv = document.createElement('canvas');
  cv.width = Math.round(g.W); cv.height = Math.round(g.H);
  const ctx = cv.getContext('2d');
  const r = rng(o.seed || 1234);
  const when = o.date ? new Date(o.date) : new Date();
  const stamp = stampOf(o);

  frame.draw(ctx, g.W, g.H, px, r);
  paperGrain(ctx, g.W, g.H);

  // Photo window with slightly rounded corners and an inner shadow (recessed look).
  const rad = px * 0.9;
  ctx.save();
  roundRect(ctx, g.ix, g.iy, g.iw, g.ih, rad);
  ctx.clip();
  if (o.hole) {
    ctx.clearRect(g.ix, g.iy, g.iw, g.ih);
  } else {
    ctx.fillStyle = '#000';
    ctx.fillRect(g.ix, g.iy, g.iw, g.ih);
    if (o.photo) ctx.drawImage(o.photo, g.ix, g.iy, g.iw, g.ih);
  }

  if (stamp.mode !== 'off' && stamp.pos === 'photo') {
    const text = formatStamp(when, stamp.mode, 'lcd');
    let size = px * 3.1;
    ctx.font = `bold ${size}px "Courier New", ui-monospace, monospace`;
    const maxW = g.iw - px * 6;
    while (ctx.measureText(text).width > maxW && size > px * 1.6) {
      size -= px * 0.2;
      ctx.font = `bold ${size}px "Courier New", ui-monospace, monospace`;
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(255,120,20,.9)';
    ctx.shadowBlur = px * 0.9;
    ctx.fillStyle = 'rgba(255,150,50,.92)';
    ctx.fillText(text, g.ix + g.iw - px * 3, g.iy + g.ih - px * 3);
    ctx.shadowBlur = 0;
  }

  // Inner shadow.
  ctx.beginPath();
  ctx.rect(g.ix - px * 10, g.iy - px * 10, g.iw + px * 20, g.ih + px * 20);
  roundRect(ctx, g.ix, g.iy, g.iw, g.ih, rad, false);
  ctx.shadowColor = 'rgba(0,0,0,.45)';
  ctx.shadowBlur = px * 0.9;
  ctx.fillStyle = '#000';
  ctx.fill('evenodd');
  ctx.restore();

  // Date/time printed on the border, bottom-right.
  if (stamp.mode !== 'off' && stamp.pos === 'border') {
    ctx.save();
    ctx.font = `600 ${px * 2.5}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    ctx.fillStyle = frame.ink;
    ctx.globalAlpha = 0.72;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(formatStamp(when, stamp.mode, 'print'), g.ix + g.iw, g.H - px * 2.6);
    ctx.restore();
  }

  // Caption in the bottom border.
  const caption = (o.caption || '').trim();
  if (caption) {
    let size = px * 6.2;
    const maxW = g.W - px * 8;
    ctx.font = `600 ${size}px ${CAPTION_FONT}`;
    while (ctx.measureText(caption).width > maxW && size > px * 2.5) {
      size -= px * 0.25;
      ctx.font = `600 ${size}px ${CAPTION_FONT}`;
    }
    ctx.fillStyle = frame.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    const lift = stamp.mode !== 'off' && stamp.pos === 'border' ? px * 1.2 : 0;
    ctx.translate(g.W / 2, g.bottom.y + g.bottom.h * 0.5 - lift);
    ctx.rotate(-0.012);
    ctx.fillText(caption, 0, 0);
    ctx.restore();
  }
  return cv;
}

export function canvasToBlob(cv, type = 'image/jpeg', q = 0.92) {
  return new Promise((res) => {
    if (cv.toBlob) cv.toBlob((b) => res(b), type, q);
    else {
      const d = cv.toDataURL(type, q);
      fetch(d).then((r) => r.blob()).then(res);
    }
  });
}
