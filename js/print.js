import { cropBox, whole } from './reframe.js?v=51';
import { music, musicNote } from './music.js?v=51';
import { passports, passportNote } from './passport.js?v=51';
import { printStock } from './stock.js?v=51';
// Composes the final instant print: frame, photo, date imprint and handwritten caption.
import { india, drawIndia, drawNote } from './india.js?v=51';
import { nashik } from './nashik.js?v=51';
import { wrapped } from './wrapped.js?v=51';
import { doomsday } from './doomsday.js?v=51';
import { newyear } from './newyear.js?v=51';
import { wedding } from './wedding.js?v=51';
import { concert } from './concert.js?v=51';
import { cinema } from './cinema.js?v=51';
import { dump } from './dump.js?v=51';
import { meme } from './meme.js?v=51';
import { y2k } from './y2k.js?v=51';
import { cafe } from './cafe.js?v=51';
import { racing } from './racing.js?v=51';
import { football } from './football.js?v=51';
import { food, foodReview, reviewPaper, reviewNote } from './food.js?v=51';
import { FORMATS, PX_PER_MM, DEFAULT_STAMP_FORMAT, STAMP_SCALE } from './presets.js?v=51';

const CAPTION_FONT = '"Pocket Print 54", "Caveat", "Bradley Hand", "Segoe Print", "Marker Felt", "Comic Sans MS", cursive';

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

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Spray-paint strokes along the print edges, with splatter and drips.
function sprayStrokes(ctx, W, H, u, r, alpha, dotsOnly = false) {
  const strokes = [
    { c: '#e8412c', a: [W * 0.08, u * 3], b: [W * 0.45, u * 2.5], w: u * 4, drips: 0 },
    { c: '#f5a623', a: [W * 0.45, u * 2.2], b: [W * 0.95, u * 3], w: u * 4.4, drips: 0 },
    { c: '#2bb24c', a: [W - u * 2.5, H * 0.22], b: [W - u * 2, H * 0.62], w: u * 3.6, drips: 0 },
    { c: '#f0a020', a: [W * 0.05, H - u * 15], b: [W * 0.4, H - u * 14], w: u * 3.8, drips: 3 },
    { c: '#2bb24c', a: [W * 0.62, H - u * 15.5], b: [W * 0.86, H - u * 16], w: u * 2.6, drips: 1 },
    { c: '#e8412c', a: [u * 2, H * 0.05], b: [u * 2.5, H * 0.3], w: u * 2.2, drips: 0 },
  ];
  ctx.save();
  for (const s of strokes) {
    if (!dotsOnly) {
      for (let i = 0; i < 46; i++) {
        const t = i / 45;
        const x = s.a[0] + (s.b[0] - s.a[0]) * t + (r() - 0.5) * u * 1.5;
        const y = s.a[1] + (s.b[1] - s.a[1]) * t + (r() - 0.5) * u * 1.5;
        const rad = s.w * (0.6 + r() * 0.5);
        const gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, rgba(s.c, 0.3 * alpha)); gr.addColorStop(0.6, rgba(s.c, 0.12 * alpha)); gr.addColorStop(1, rgba(s.c, 0));
        ctx.fillStyle = gr;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }
    for (let i = 0; i < (dotsOnly ? 70 : 220); i++) {
      const t = r();
      const bx = s.a[0] + (s.b[0] - s.a[0]) * t, by = s.a[1] + (s.b[1] - s.a[1]) * t;
      const ang = r() * Math.PI * 2, dist = s.w * (0.4 + r() * 1.8);
      ctx.fillStyle = rgba(s.c, (0.5 + r() * 0.5) * alpha);
      ctx.beginPath(); ctx.arc(bx + Math.cos(ang) * dist, by + Math.sin(ang) * dist, u * (0.05 + r() * 0.22), 0, Math.PI * 2); ctx.fill();
    }
    if (!dotsOnly) {
      for (let k = 0; k < s.drips; k++) {
        const t = 0.2 + r() * 0.6;
        const x = s.a[0] + (s.b[0] - s.a[0]) * t, y = s.a[1] + (s.b[1] - s.a[1]) * t;
        const len = u * (5 + r() * 9);
        ctx.strokeStyle = rgba(s.c, 0.85 * alpha);
        ctx.lineCap = 'round';
        ctx.lineWidth = u * (0.35 + r() * 0.3);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * u * 0.4, y + len); ctx.stroke();
        ctx.fillStyle = rgba(s.c, 0.9 * alpha);
        ctx.beginPath(); ctx.arc(x, y + len, ctx.lineWidth * 0.9, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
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
  {
    id: 'spray', name: 'Spray Paint', ink: '#2a2a2a',
    swatch: 'radial-gradient(circle at 25% 12%,#e8412c 0 14%,transparent 30%),radial-gradient(circle at 75% 10%,#f5a623 0 16%,transparent 32%),radial-gradient(circle at 92% 55%,#2bb24c 0 14%,transparent 30%),radial-gradient(circle at 20% 90%,#f0a020 0 14%,transparent 30%),#f7f6f1',
    draw(ctx, W, H, u, r) {
      ctx.fillStyle = '#f7f6f1'; ctx.fillRect(0, 0, W, H);
      sprayStrokes(ctx, W, H, u, r, 1);
    },
    // A little overspray lands on the photo's edges.
    over(ctx, W, H, u, r) { sprayStrokes(ctx, W, H, u, r, 0.35, true); },
  },
];

FRAMES.push(...india, ...nashik, ...wrapped, ...doomsday, ...newyear, ...wedding, ...concert, ...cinema, ...dump, ...meme, ...y2k, ...cafe, ...racing, ...football, foodReview, ...food, ...passports, ...music);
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
    W, H, ix, iy, iw, ih, px,
    frac: { left: ix / W, top: iy / H, width: iw / W, height: ih / H },
    bottom: { y: iy + ih, h: H - (iy + ih) },
  };
}

// Where the photo itself sits. Contact Sheet and Film Strip styles inset it inside a film rebate.
export function photoWindow(formatId, style, px = PX_PER_MM) {
  const g = geometry(formatId, px);
  if (style === 'contact') return { x: g.ix + 3 * px, y: g.iy + 4 * px, w: g.iw - 6 * px, h: g.ih - 8 * px };
  if (style === 'filmstrip') return { x: g.ix + 4 * px, y: g.iy + 1.8 * px, w: g.iw - 8 * px, h: g.ih - 3.6 * px };
  return { x: g.ix, y: g.iy, w: g.iw, h: g.ih };
}

const fracOf = (r, g) => ({ left: r.x / g.W, top: r.y / g.H, width: r.w / g.W, height: r.h / g.H });
export function photoWindowFrac(formatId, style) {
  return fracOf(photoWindow(formatId, style, 1), geometry(formatId, 1));
}

// ---------------- Date & time ----------------
const pad2 = (n) => String(n).padStart(2, '0');

// style 'lcd' = orange in-camera imprint; 'print' = typed on the border.
export function formatStamp(d = new Date(), mode = 'date', style = 'lcd', fmt = DEFAULT_STAMP_FORMAT) {
  const Y = d.getFullYear(), yy = String(Y).slice(2), M = d.getMonth() + 1, D = d.getDate();
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  let date;
  if (fmt === DEFAULT_STAMP_FORMAT) date = `${pad2(D)}/${pad2(M)}/${Y}`;
  else if (fmt === 'ymd') date = `${Y}. ${M}. ${D}`;
  else if (fmt === 'dmy') date = `${D}. ${M}. ${Y}`;
  else if (fmt === 'mdy') date = `${M}. ${D}. ${Y}`;
  else date = `'${yy} ${pad2(M)} ${pad2(D)}`;
  return mode === 'datetime' ? date + (style === 'print' ? ' ' : '  ') + time : date;
}
export const formatDateStamp = (d) => formatStamp(d, 'date', 'lcd');

// Old records used a boolean `dateStamp`.
export function stampOf(o) {
  const mode = o.stamp || (o.dateStamp ? 'date' : 'off');
  return { mode, pos: o.stampPos === 'border' ? 'border' : 'photo', fmt: o.stampFmt || DEFAULT_STAMP_FORMAT };
}

// Seven-segment LCD digits, like a camera's date back.
const SEGS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g',
};
function charWidth(ch, h) {
  if (SEGS[ch] !== undefined) return h * 0.58;
  if (ch === ' ') return h * 0.32;
  if (ch === '.' || ch === ':' || ch === "'") return h * 0.22;
  return h * 0.4;
}
export function sevenSegWidth(text, h) {
  let w = 0;
  for (const ch of text) w += charWidth(ch, h) + h * 0.12;
  return w;
}
// Draws `text` right-aligned so it ends at xRight, with the baseline at yBottom.
export function drawSevenSeg(ctx, text, xRight, yBottom, h, color = 'rgba(255,146,48,.95)', glow = 'rgba(255,110,20,.9)') {
  const t = h * 0.13, gap = h * 0.12;
  let x = xRight - sevenSegWidth(text, h);
  ctx.save();
  ctx.fillStyle = color;
  ctx.shadowColor = glow;
  ctx.shadowBlur = h * 0.35;
  const seg = (x0, y0, w, hh) => { ctx.beginPath(); roundRect(ctx, x0, y0, w, hh, Math.min(w, hh) * 0.45, false); ctx.fill(); };
  for (const ch of text) {
    const cw = charWidth(ch, h);
    const y = yBottom - h;
    // slight italic slant
    ctx.save();
    ctx.translate(x, yBottom);
    ctx.transform(1, 0, -0.08, 1, 0, 0);
    ctx.translate(-x, -yBottom);
    if (SEGS[ch] !== undefined) {
      const s = SEGS[ch];
      const w = cw, mid = y + h / 2;
      if (s.includes('a')) seg(x + t * 0.6, y, w - t * 1.2, t);
      if (s.includes('g')) seg(x + t * 0.6, mid - t / 2, w - t * 1.2, t);
      if (s.includes('d')) seg(x + t * 0.6, y + h - t, w - t * 1.2, t);
      if (s.includes('f')) seg(x, y + t * 0.6, t, h / 2 - t * 0.9);
      if (s.includes('b')) seg(x + w - t, y + t * 0.6, t, h / 2 - t * 0.9);
      if (s.includes('e')) seg(x, mid + t * 0.3, t, h / 2 - t * 0.9);
      if (s.includes('c')) seg(x + w - t, mid + t * 0.3, t, h / 2 - t * 0.9);
    } else if (ch === '/') {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = t * 0.85;
      ctx.moveTo(x + t / 2, yBottom);
      ctx.lineTo(x + cw - t / 2, y);
      ctx.stroke();
    } else if (ch === '.') {
      seg(x + cw / 2 - t / 2, y + h - t, t, t);
    } else if (ch === ':') {
      seg(x + cw / 2 - t / 2, y + h * 0.25, t, t);
      seg(x + cw / 2 - t / 2, y + h * 0.68, t, t);
    } else if (ch === "'") {
      seg(x + cw / 2 - t / 2, y, t, h * 0.3);
    }
    ctx.restore();
    x += cw + gap;
  }
  ctx.restore();
}

// Personal fonts stay on this device, separate from the versioned app cache.
const FONT_CACHE = 'pocket-instant-caption';
const FONT_KEY = new URL('../personal-caption', import.meta.url).href;
let personalFont = null;
let personalFontName = '';

export function captionFontName() { return personalFontName; }

async function readCaptionFont(data) {
  return new FontFace('Personal Caption', await data.arrayBuffer()).load();
}

function useCaptionFont(face, name) {
  if (personalFont) document.fonts.delete(personalFont);
  if (face) document.fonts.add(face);
  document.documentElement.toggleAttribute('data-personal-caption', !!face);
  personalFont = face;
  personalFontName = name;
}

async function restoreCaptionFont() {
  const cached = await caches.match(FONT_KEY, { cacheName: FONT_CACHE });
  if (cached) useCaptionFont(await readCaptionFont(cached), decodeURIComponent(cached.headers.get('X-Font-Name')));
}

export async function setCaptionFont(file) {
  await ensureFonts();
  const cache = await caches.open(FONT_CACHE);
  if (!file) {
    await cache.delete(FONT_KEY);
    useCaptionFont(null, '');
    return;
  }
  const face = await readCaptionFont(file);
  const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '');
  await cache.put(FONT_KEY, new Response(file, { headers: { 'X-Font-Name': encodeURIComponent(name) } }));
  useCaptionFont(face, name);
}

let fontReady = null;
export function ensureFonts() {
  if (!fontReady) {
    fontReady = (document.fonts && document.fonts.load)
      ? Promise.allSettled([
          document.fonts.load('400 40px "Pocket Print 54"'),
          restoreCaptionFont(),
          document.fonts.load('600 40px "Caveat"'),
        ])
      : Promise.resolve();
  }
  return fontReady;
}

// A felt tip leaves uneven ink coverage. Reuse a small, deterministic tile
// so the paper shows through without the grain flickering on video prints.
let markerTile;
function markerInk(ctx, color) {
  if (!markerTile || markerTile.color !== color) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 128;
    const pen = tile.getContext('2d');
    pen.fillStyle = color;
    pen.fillRect(0, 0, tile.width, tile.height);
    const pixels = pen.getImageData(0, 0, tile.width, tile.height);
    const random = rng(5419);
    for (let i = 3; i < pixels.data.length; i += 4) {
      pixels.data[i] = 254 - random() ** 2 * 32 - random() ** 26 * 56;
    }
    pen.putImageData(pixels, 0, 0);
    markerTile = { color, tile };
  }
  return ctx.createPattern(markerTile.tile, 'repeat');
}

// ---------------- Paper details ----------------
let embossTile = null;
function emboss(ctx, W, H, px) {
  const s = Math.max(6, Math.round(px * 0.85));
  if (!embossTile || embossTile.width !== s) {
    embossTile = document.createElement('canvas');
    embossTile.width = embossTile.height = s;
    const g = embossTile.getContext('2d');
    g.lineWidth = Math.max(1, s / 12);
    g.strokeStyle = 'rgba(255,255,255,.55)';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(s, s); g.moveTo(s, 0); g.lineTo(0, s); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.10)';
    g.beginPath(); g.moveTo(0, 1); g.lineTo(s - 1, s); g.moveTo(s, 1); g.lineTo(1, s); g.stroke();
  }
  ctx.save();
  ctx.globalAlpha = 0.26;
  ctx.fillStyle = ctx.createPattern(embossTile, 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// The faint seam across the bottom border, with small notches at both edges.
function podSeam(ctx, g) {
  const px = g.px;
  const y = g.bottom.y + g.bottom.h * 0.3;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.09)';
  ctx.fillRect(0, y, g.W, Math.max(1, px * 0.1));
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.fillRect(0, y + Math.max(1, px * 0.1), g.W, Math.max(1, px * 0.08));
  ctx.fillStyle = 'rgba(0,0,0,.13)';
  for (const x of [0, g.W - px * 0.7]) {
    ctx.beginPath();
    ctx.moveTo(x, y - px * 0.9); ctx.lineTo(x + px * 0.7, y - px * 0.6);
    ctx.lineTo(x + px * 0.7, y + px * 0.6); ctx.lineTo(x, y + px * 0.9);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// ---------------- Styles ----------------
function cinematicBars(g, win) {
  const target = g.iw / g.ih > 1.2 ? win.w / 2.35 : win.h * 0.72;
  const bar = Math.max(0, (win.h - target) / 2);
  return bar;
}

function collodionTone(ctx, r) {
  const x = Math.round(r.x), y = Math.round(r.y), w = Math.round(r.w), h = Math.round(r.h);
  try {
    const img = ctx.getImageData(x, y, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      let v = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255;
      v = Math.min(1, Math.max(0, (v - 0.5) * 1.25 + 0.5));
      d[i] = 255 * (v * 0.93 + 0.04);
      d[i + 1] = 255 * (v * 0.9 + 0.04);
      d[i + 2] = 255 * (v * 0.8 + 0.05);
    }
    ctx.putImageData(img, x, y);
  } catch {}
}

function collodionEdges(ctx, r, px, rand) {
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  const vg = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h) * 0.3, r.x + r.w / 2, r.y + r.h / 2, Math.hypot(r.w, r.h) * 0.55);
  vg.addColorStop(0, 'rgba(10,8,6,0)'); vg.addColorStop(1, 'rgba(10,8,6,.85)');
  ctx.fillStyle = vg; ctx.fillRect(r.x, r.y, r.w, r.h);
  // irregular poured-chemistry edges
  for (let i = 0; i < 260; i++) {
    const side = (rand() * 4) | 0;
    const t = rand();
    let x = side === 0 ? r.x + t * r.w : side === 1 ? r.x + r.w : side === 2 ? r.x + t * r.w : r.x;
    let y = side === 0 ? r.y : side === 1 ? r.y + t * r.h : side === 2 ? r.y + r.h : r.y + t * r.h;
    const rad = px * (0.8 + rand() * 3.5);
    ctx.fillStyle = `rgba(${12 + rand() * 20},${10 + rand() * 15},${8 + rand() * 10},${0.25 + rand() * 0.5})`;
    ctx.beginPath(); ctx.ellipse(x, y, rad * (1 + rand()), rad, rand() * Math.PI, 0, Math.PI * 2); ctx.fill();
  }
  // a few silvery streaks
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = `rgba(220,210,190,${0.05 + rand() * 0.08})`;
    ctx.lineWidth = px * (0.2 + rand() * 0.6);
    const x0 = r.x + rand() * r.w;
    ctx.beginPath(); ctx.moveTo(x0, r.y); ctx.bezierCurveTo(x0 + px * 6, r.y + r.h * 0.3, x0 - px * 6, r.y + r.h * 0.7, x0 + px * 2, r.y + r.h); ctx.stroke();
  }
  ctx.restore();
}

function filmRebate(ctx, g, style, win, photo, frameNo) {
  const px = g.px;
  const R = { x: g.ix, y: g.iy, w: g.iw, h: g.ih };
  ctx.save();
  ctx.fillStyle = '#121010';
  ctx.fillRect(R.x, R.y, R.w, R.h);
  ctx.fillStyle = '#d9d3c4';
  const hole = (x, y, w, h) => { roundRect(ctx, x, y, w, h, px * 0.3); ctx.fill(); };
  ctx.font = `bold ${px * 1.3}px "Courier New", ui-monospace, monospace`;
  ctx.textBaseline = 'middle';
  if (style === 'contact') {
    // neighbouring frames peek in at the sides
    if (photo) {
      ctx.globalAlpha = 0.55;
      ctx.drawImage(photo, photo.width * 0.85, 0, photo.width * 0.15, photo.height, R.x - px * 0.2, win.y, px * 2.2, win.h);
      ctx.drawImage(photo, 0, 0, photo.width * 0.15, photo.height, R.x + R.w - px * 2, win.y, px * 2.2, win.h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#121010';
      ctx.fillRect(R.x + px * 2, win.y, px * 1, win.h);
      ctx.fillRect(R.x + R.w - px * 3, win.y, px * 1, win.h);
      ctx.fillStyle = '#d9d3c4';
    }
    for (let x = R.x + px * 1.2; x < R.x + R.w - px * 2; x += px * 4.75) {
      hole(x, R.y + px * 0.9, px * 2.2, px * 1.7);
      hole(x, R.y + R.h - px * 2.6, px * 2.2, px * 1.7);
    }
    ctx.fillStyle = '#e8a24a';
    ctx.textAlign = 'left';
    ctx.fillText(`▸ ${frameNo}`, R.x + px * 2, R.y + R.h - px * 3.25);
    ctx.textAlign = 'right';
    ctx.fillText(`${frameNo}A`, R.x + R.w - px * 2, R.y + R.h - px * 3.25);
    ctx.textAlign = 'center';
    ctx.fillText('POCKET 400', R.x + R.w / 2, R.y + px * 3.25);
  } else {
    for (let y = R.y + px * 1; y < R.y + R.h - px * 1.5; y += px * 4.75) {
      hole(R.x + px * 0.9, y, px * 1.7, px * 2.2);
      hole(R.x + R.w - px * 2.6, y, px * 1.7, px * 2.2);
    }
    ctx.fillStyle = '#e8a24a';
    ctx.save();
    ctx.translate(R.x + R.w - px * 3.3, R.y + R.h / 2);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(`${frameNo}  ▸  ${frameNo}A`, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

// Cover-fit draw.
function drawCover(ctx, img, r, pose) {
  const b = cropBox(whole(img), r.w/r.h, pose);
  ctx.drawImage(img,b.x,b.y,b.w,b.h,r.x,r.y,r.w,r.h);
}

/**
 * Composes a print.
 * o.photo   image for the window
 * o.hole    leave the photo window transparent (a video plays behind the frame)
 * o.px      pixels per mm (default PX_PER_MM)
 * o.style   'normal' | 'cinematic' | 'datestamp' | 'collodion' | 'contact' | 'filmstrip'
 * o.stamp   'off' | 'date' | 'datetime';  o.stampPos 'photo' | 'border';  o.stampFmt 'dmy-slash' | 'yy' | 'ymd' | 'dmy' | 'mdy'
 */
export async function composePrint(o) {
  await ensureFonts();
  const px = o.px || PX_PER_MM;
  const g = geometry(o.format, px);
  const style = o.style || 'normal';
  const win = photoWindow(o.format, style, px);
  const frame = frameById(o.frame);
  const cv = document.createElement('canvas');
  cv.width = Math.round(g.W); cv.height = Math.round(g.H);
  const ctx = cv.getContext('2d', { willReadFrequently: style === 'collodion' });
  const rand = rng(o.seed || 1234);
  const when = o.date ? new Date(o.date) : new Date();
  const stamp = stampOf(o);
  const frameNo = 1 + ((o.seed || 7) % 36);

  if (music.includes(frame)) frame.drawPaper(ctx,g,{...frame,song:o.song});
  else if (passports.includes(frame)) frame.drawPaper(ctx,g,{...frame,trip:o.trip});
  else if (frame === foodReview) await frame.drawPaper(ctx, g, reviewPaper(frame, o.foodReview));
  else if (frame.drawPaper) await frame.drawPaper(ctx, g, frame);
  else if (frame.theme) await drawIndia(ctx, g, frame);
  else frame.draw(ctx, g.W, g.H, px, rand);
  if (!frame.theme) printStock(ctx,g,frame);
  paperGrain(ctx, g.W, g.H);
  if (!frame.matte) emboss(ctx, g.W, g.H, px);
  podSeam(ctx, g);

  const rad = px * 0.52;
  ctx.save();
  roundRect(ctx, g.ix, g.iy, g.iw, g.ih, rad);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(g.ix, g.iy, g.iw, g.ih);

  if (style === 'contact' || style === 'filmstrip') filmRebate(ctx, g, style, win, o.photo, frameNo);

  if (o.hole) ctx.clearRect(win.x, win.y, win.w, win.h);
  else if (o.photo) {
    drawCover(ctx, o.photo, win, o.reframe);
    if (style === 'collodion') collodionTone(ctx, win);
  }
  if (style === 'collodion') collodionEdges(ctx, win, px, rand);

  // Cinematic letterbox bars.
  let barH = 0;
  if (style === 'cinematic') {
    barH = cinematicBars(g, win);
    ctx.fillStyle = '#050505';
    ctx.fillRect(win.x, win.y, win.w, barH);
    ctx.fillRect(win.x, win.y + win.h - barH, win.w, barH);
  }

  // LCD date imprint on the photo.
  if (stamp.mode !== 'off' && stamp.pos === 'photo' && style !== 'datestamp') {
    const text = formatStamp(when, stamp.mode, 'lcd', stamp.fmt);
    let h = px * 2.6;
    const maxW = win.w - px * 6;
    while (sevenSegWidth(text, h) > maxW && h > px * 1.2) h -= px * 0.1;
    drawSevenSeg(ctx, text, win.x + win.w - px * 3, win.y + win.h - barH - px * 2.6, h * STAMP_SCALE);
  }

  // Inner shadow (recessed photo).
  ctx.beginPath();
  ctx.rect(g.ix - px * 10, g.iy - px * 10, g.iw + px * 20, g.ih + px * 20);
  roundRect(ctx, g.ix, g.iy, g.iw, g.ih, rad, false);
  ctx.shadowColor = 'rgba(0,0,0,.32)';
  ctx.shadowBlur = px * 0.55;
  ctx.fillStyle = '#000';
  ctx.fill('evenodd');
  // The raised paper casts a soft shadow down and right into the opening.
  // The existing clip confines both passes to the photo or transparent hole.
  ctx.shadowColor = 'rgba(34, 22, 12, .36)';
  ctx.shadowOffsetX = px * .36;
  ctx.shadowOffsetY = px * .52;
  ctx.shadowBlur = px * 1.12;
  ctx.fill('evenodd');
  ctx.shadowColor = 'rgba(38, 23, 12, .25)';
  ctx.shadowOffsetX = px * .09;
  ctx.shadowOffsetY = px * .14;
  ctx.shadowBlur = px * .22;
  ctx.fill('evenodd');
  ctx.restore();

  if (frame.over) frame.over(ctx, g.W, g.H, px, rng((o.seed || 1234) + 99), g);

  const caption = (o.caption || '').trim();

  // Border date: "Date Stamp" style uses a bold typewriter date; otherwise a lighter printed one.
  const borderDate = style === 'datestamp' || (stamp.mode !== 'off' && stamp.pos === 'border');
  if (frame.theme) {
    const mode = stamp.mode === 'datetime' ? 'datetime' : 'date';
    const date = borderDate ? formatStamp(when, mode, 'print', stamp.fmt) : '';
    const noteArea = frame === foodReview ? reviewNote(ctx, g, o.foodReview) :
      music.includes(frame) ? musicNote(ctx,g,frame,o.song) :
      passports.includes(frame) ? passportNote(ctx,g,frame,o.trip) : g;
    drawNote(ctx, noteArea, frame, caption, date, personalFont ? '"Personal Caption", ' + CAPTION_FONT : CAPTION_FONT);
    return cv;
  }
  if (borderDate) {
    const mode = stamp.mode === 'datetime' ? 'datetime' : 'date';
    const text = formatStamp(when, mode, 'print', stamp.fmt);
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    if (style === 'datestamp') {
      ctx.font = `bold ${px * 3.3 * STAMP_SCALE}px "Courier New", ui-monospace, monospace`;
      ctx.fillStyle = frame.ink === '#f1f1f1' || frame.ink === '#ffffff' ? '#f4f4f4' : '#161616';
      ctx.globalAlpha = 0.9;
      ctx.fillText(text.replace(/ /g, '  '), g.ix + g.iw - px, caption ? g.H - px * 2.6 : g.bottom.y + g.bottom.h * 0.58);
    } else {
      ctx.font = `600 ${px * 2.4 * STAMP_SCALE}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
      ctx.fillStyle = frame.ink;
      ctx.globalAlpha = 0.72;
      ctx.fillText(text, g.ix + g.iw, g.H - px * 2.6);
    }
    ctx.restore();
  }

  // All styles use the same caption face. Cinematic places it in the lower bar.
  if (caption) {
    const inBar = style === 'cinematic' && barH > px * 3;
    const family = personalFont ? `"Personal Caption", ${CAPTION_FONT}` : CAPTION_FONT;
    const size = inBar ? Math.min(barH * 0.66, px * 5.5) : px * 8;
    ctx.save();
    ctx.font = `400 ${size}px ${family}`;
    ctx.fillStyle = inBar ? '#f5f0d8' : personalFont ? frame.ink : markerInk(ctx, frame.ink);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Fit the visible ink, including flourishes that extend outside the advance width.
    const m = ctx.measureText(caption);
    const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const space = inBar ? barH : g.bottom.h - (borderDate ? px * 6 : 0);
    const maxWidth = inBar ? win.w - px * 4 : g.iw;
    const scale = Math.min(1, maxWidth / inkW, (space - px * 2) / inkH);
    if (inBar) {
      ctx.translate(win.x + win.w / 2, win.y + win.h - barH / 2);
    } else {
      ctx.translate(g.W / 2, g.bottom.y + space * 0.54);
      ctx.rotate(-0.012);
    }
    ctx.scale(scale, scale);
    ctx.fillText(caption, m.actualBoundingBoxLeft - inkW / 2, m.actualBoundingBoxAscent - inkH / 2);
    ctx.restore();
  }
  return cv;
}

export async function canvasToBlob(cv, type = 'image/jpeg', q = 0.92) {
  if (cv.toBlob) {
    const blob = await new Promise(resolve => cv.toBlob(resolve, type, q));
    if (blob?.size) return blob;
  }
  // Some mobile encoders return null. Never store an empty album entry.
  const data = cv.toDataURL(type, q);
  if (!data.startsWith('data:image/')) throw new Error('Image encoding failed');
  const fallback = await (await fetch(data)).blob();
  if (!fallback.size) throw new Error('Empty image');
  return fallback;
}

// Match the print sizes and the JFIF density written by printToBlob. Image
// dimensions alone could also match an ordinary cropped gallery photo.
export async function isInstantPrint(file, canvas) {
  if (file.size < 20 || !file.arrayBuffer || !Object.values(FORMATS).some(({ film }) =>
    canvas.width === film[0] * PX_PER_MM && canvas.height === film[1] * PX_PER_MM)) return false;
  const h = new DataView(await file.slice(0, 20).arrayBuffer());
  return h.getUint32(0) === 0xffd8ffe0 && h.getUint32(6) === 0x4a464946 &&
    h.getUint8(13) === 2 && h.getUint16(14) === PX_PER_MM * 10 && h.getUint16(16) === PX_PER_MM * 10;
}

// Canvas JPEG encoders often omit the physical size. For a JFIF header,
// set both axes to pixels per centimetre without re-encoding the picture.
export async function printToBlob(canvas) {
  const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.94);
  if (!jpeg || jpeg.size < 20 || !jpeg.arrayBuffer) return jpeg;
  const header = new DataView(await jpeg.slice(0, 20).arrayBuffer());
  if (header.getUint32(0) !== 0xffd8ffe0 || header.getUint16(4) < 16 ||
      header.getUint32(6) !== 0x4a464946 || header.getUint8(10) !== 0) return jpeg;
  header.setUint8(13, 2);
  header.setUint16(14, PX_PER_MM * 10);
  header.setUint16(16, PX_PER_MM * 10);
  return new Blob([header, jpeg.slice(20)], { type: jpeg.type });
}
