import { STAMP_SCALE } from './presets.js?v=51';
import { printStock } from './stock.js?v=51';
// Two columns of five watercolours. Keep each drawing at the same physical
// scale across print sizes and reserve the adjacent paper for handwriting.
const src = new URL('../frames/india/watercolours.png', import.meta.url).href;
export const india = [
  ['Rajasthan', 'Kathputli', 326, '#b43d45'],
  ['Kerala', 'Kathakali', 321, '#537338'],
  ['Maharashtra', 'Warli dance', 345, '#b44c27'],
  ['Gujarat', 'Garba', 315, '#207d79'],
  ['Uttar Pradesh', 'Braj Holi', 338, '#286678'],
  ['Punjab', 'Bhangra', 359, '#ce7625'],
  ['West Bengal', 'Dhaak', 309, '#ad302b'],
  ['Tamil Nadu', 'Brass lamp', 330, '#b07219'],
  ['Assam', 'Bihu', 343, '#aa3948'],
  ['Odisha', 'Pattachitra', 322, '#9d4327'],
].map(([name, theme, clear, pigment], index) => ({
  id: 'india-' + name.toLowerCase().replace(' ', '-'), name, theme, clear,
  collection: 'Colours of India', pigment, src, ink: '#332526', col: index % 2, row: Math.floor(index / 2),
}));

// The paper tile is seeded so preview, export and video share the same fibres.
let stock;
function cotton() {
  if (stock) return stock;
  stock = document.createElement('canvas');
  stock.width = stock.height = 640;
  const c = stock.getContext('2d');
  let seed = 178;
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  c.fillStyle = '#f8e9d1';
  c.fillRect(0,0,640,640);
  for (let i=0; i<900; i++) {
    const x=rand()*640, y=rand()*640, r=rand()*52+6;
    const wash=c.createRadialGradient(x,y,0,x,y,r);
    wash.addColorStop(0, rand()<.55 ? '#ffffffe0' : '#ab6a27a0');
    wash.addColorStop(1,'#edc58800');
    c.globalAlpha=.052;
    c.fillStyle=wash;
    c.fillRect(x-r,y-r,r*2,r*2);
  }
  for (let i=0; i<26000; i++) {
    const x=rand()*640, y=rand()*640, angle=rand()*Math.PI*2;
    const len=1+Math.pow(rand(),8)*28;
    c.globalAlpha=.05+rand()*.28;
    c.strokeStyle=rand()<.68?'#fffef7':'#ac804d';
    c.lineWidth=.45+rand()*1.3;
    c.beginPath();
    c.moveTo(x,y);
    c.quadraticCurveTo(x+len*Math.cos(angle+.38)*.5,y+len*Math.sin(angle+.38)*.5,
      x+len*Math.cos(angle),y+len*Math.sin(angle));
    c.stroke();
  }
  const tile = stock;
  stock = document.createElement('canvas');
  stock.width = stock.height = 1280;
  const ctx = stock.getContext('2d');
  for (const dx of [-1,1]) for (const dy of [-1,1]) {
    ctx.setTransform(dx,0,0,dy,640,640);
    ctx.drawImage(tile,0,0);
  }
  return stock;
}

const rows = [16,137,254,378,495,614,738,869,980,1116,1244];
let sheet, borders;
export async function drawIndia(c, g, f) {
  if (!sheet) {
    sheet = new Image();
    sheet.src = src;
    borders = new Image();
    borders.src = new URL('../frames/india/borders.png', import.meta.url).href;
  }
  const img = sheet, art = borders;
  try { await Promise.all([img.decode(), art.decode()]); }
  catch (error) { if (sheet === img) sheet = null; throw error; }
  const { W, H, px, bottom } = g;
  c.save();
  const paper = c.createPattern(cotton(), 'repeat');
  paper.setTransform(new DOMMatrix().scale(px/16));
  c.fillStyle = paper;
  c.fillRect(0,0,W,H);
  printStock(c,g,f);
  c.globalCompositeOperation = 'multiply';
  c.imageSmoothingQuality = 'high';
  const index = f.row*2+f.col;
  const y = rows[index], height = rows[index+1]-y;
  function garland(x, cy, angle, length, thickness, opacity) {
    const k = Math.min(length/art.width, thickness/height);
    const w = art.width*k, h = height*k;
    c.save();
    c.translate(x,cy);
    c.rotate(angle);
    c.globalAlpha = opacity;
    c.drawImage(art,0,y,art.width,height,-w/2,-h/2,w,h);
    c.restore();
  }
  garland(W/2,g.iy/2,0,W-4*px,g.iy*.89,.88);
  for (const side of [-1,1]) {
    const x = side<0 ? g.ix/2 : W-g.ix/2;
    garland(x,g.iy+g.ih/2,side*Math.PI/2,g.ih*.79,g.ix*.87,.68);
  }
  const sw = img.naturalWidth/2, sh = img.naturalHeight/5;
  const scale = Math.min(16*px/sw, (bottom.h-3*px)/sh);
  c.drawImage(img, f.col*sw, f.row*sh, sw, sh,
    px, H-(bottom.h+sh*scale)/2, sw*scale, sh*scale);
  c.restore();
}

export function drawNote(c, g, frame, caption, date, family) {
  const { px, W, H, bottom } = g;
  const x = frame.clear / 1024 * 54 * px;
  const width = W - x - 2.4*px;
  const height = bottom.h - (date ? 5 : 2.5)*px;
  c.save();
  c.fillStyle = frame.ink;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.translate(x + width/2, bottom.y + px*1.1);
  if (date) {
    c.font = 'bold ' + px*2*STAMP_SCALE + 'px monospace';
    c.fillText(date, 0, H - bottom.y - px*2.8, width);
  }
  if (caption) {
    c.font = '400 ' + px*5.5 + 'px ' + family;
    const measure = text => {
      const m = c.measureText(text);
      return { text, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
        h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
        dx: (m.actualBoundingBoxLeft - m.actualBoundingBoxRight)/2,
        dy: (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent)/2 };
    };
    const whole = measure(caption);
    let lines = [whole];
    if (whole.w > width * 1.25) {
      const words = caption.split(/\s+/);
      const parts = words.length > 1 ? words : Array.from(caption);
      const sep = words.length > 1 ? ' ' : '';
      let best = whole.w;
      for (let i = 1; i < parts.length; i++) {
        const pair = [measure(parts.slice(0,i).join(sep)), measure(parts.slice(i).join(sep))];
        const longest = Math.max(pair[0].w, pair[1].w);
        if (longest < best) { best = longest; lines = pair; }
      }
    }
    const lineHeight = Math.max(...lines.map(l => l.h)) + px*.8;
    const scale = Math.min(1, width/Math.max(...lines.map(l => l.w)), height/(lines.length*lineHeight));
    c.translate(0, height/2);
    c.scale(scale, scale);
    lines.forEach((l,i) => c.fillText(l.text, l.dx, l.dy + (i-(lines.length-1)/2)*lineHeight));
  }
  c.restore();
}
