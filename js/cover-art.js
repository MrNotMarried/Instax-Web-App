import { cropBox } from './reframe.js?v=51';
import { geometry } from './print.js?v=51';

const W = 891, H = 1260;
const serif = 'Georgia, "Liberation Serif", serif';
const sans = 'Arial, Helvetica, sans-serif';
const pen = '"Pocket Print 54", "Caveat", cursive';

// Reuse a deterministic paper tile. Changing a caption must never reshuffle
// the fibres, even when the draft is reopened offline on another day.
const tiles = new Map();
function textureTile(type) {
  if (tiles.has(type)) return tiles.get(type);
  const tile = document.createElement('canvas');
  const size = tile.width = tile.height = 384;
  const ctx = tile.getContext('2d');
  let seed = 54;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const pixels = ctx.createImageData(size, size);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    let v = (random() - .5) * (type === 'grain' ? 56 : 22);
    if (type === 'linen') {
      const x = i/4 % size, y = Math.floor(i/4 / size);
      v += 14 * Math.sin(x*Math.PI/4) + 11 * Math.cos(y*Math.PI/4);
    }
    data[i] = data[i+1] = data[i+2] = v > 0 ? 255 : 0;
    data[i+3] = Math.abs(v);
  }
  ctx.putImageData(pixels, 0, 0);
  if (type === 'fleck') {
    for (let i = 0; i < 860; i++) {
      ctx.beginPath();
      ctx.fillStyle = random() > .58 ? '#fff9e644' : '#27130240';
      ctx.ellipse(random()*size, random()*size, 1 + random()*5, .4 + random(), random()*Math.PI, 0, 2*Math.PI);
      ctx.fill();
    }
  }
  tiles.set(type, tile);
  return tile;
}

// Relative luminance in linear sRGB. Use black or white near the crossover.
function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const v = parseInt(pair, 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  return .2126*r + .7152*g + .0722*b;
}

function wrap(ctx, text, width) {
  const lines = [];
  // Keep deliberate paragraph breaks without shrinking a page to fit empty lines.
  const blocks = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  for (const block of blocks.length > 10 ? [blocks.join(' ')] : blocks) {
    if (lines.length) lines.push(null);
    const start = lines.length;
    let line = '';
    for (const word of block.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) {
        if (ctx.measureText(line + ch).width > width) { lines.push(line); line = ''; }
        line += ch;
      }
    }
    if (line) lines.push(line);
    // Balance short lines so a single word isn't left on its own.
    for (let i = lines.length-1; i > start; i--) {
      const words = lines[i-1].split(' ');
      while (words.length > 1) {
        const next = words[words.length-1] + ' ' + lines[i];
        const w = ctx.measureText(next).width;
        if (w > width || (!/, [^ ]+$/.test(lines[i-1]) && w >= ctx.measureText(lines[i-1]).width)) break;
        words.pop();
        lines[i-1] = words.join(' ');
        lines[i] = next;
      }
    }
  }
  return lines;
}

export function drawCover(canvas, style, { colour, texture }, text, image, framed, back, crop = {}) {
  const c = canvas.getContext('2d');
  const { title, story, author, location, event } = text;
  const meta = [location, event].filter(Boolean).join('   ·   ');
  const light = luminance(colour);
  const ink = light > .35 ? (style === 'paper' ? '#112e49' : '#25221e')
    : light > .179 ? '#000000' : light < .12 ? '#fff8ec' : '#ffffff';
  const accent = light > .5 ? '#233e55' : light < .08 ? '#ffdea6' : ink;

  function box(x, y, w, h, fill) {
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
  }
  function paper(y = 0, h = H) {
    if (texture !== 'smooth') box(0, y, W, h, c.createPattern(textureTile(texture), 'repeat'));
  }
  function line(value, x, y, max, font, color = ink) {
    if (!value) return;
    c.fillStyle = color;
    c.font = font;
    c.fillText(value, x, y, max);
  }
  function paragraph(value, x, y, width, height, size, face, lead, align = 'top') {
    let lines, step, block;
    for (; size >= 10; size--) {
      c.font = face.replace('SIZE', size + 'px');
      lines = wrap(c, value, width);
      step = size * lead;
      block = lines.reduce((sum, l) => sum + (l === null ? .52 : 1) * step, 0);
      if (block <= height) break;
    }
    let pos = y + (align === 'middle' ? (height-block)/2 : align === 'bottom' ? height-block : 0);
    c.fillStyle = ink;
    for (const ln of lines) {
      if (ln !== null) c.fillText(ln, x, pos + size*.85, width);
      pos += ln === null ? .52*step : step;
    }
    return pos;
  }
  function photo(x, y, w, h, focus = .5) {
    let sx = 0, sy = 0;
    let sw = image?.naturalWidth ?? image?.width, sh = image?.naturalHeight ?? image?.height;
    if (!sw || !sh) return;
    if (framed) {
      const format = sw/sh > 1 ? 'wide' : sw/sh > .73 ? 'square' : 'mini';
      const g = geometry(format, sh/86);
      sx = g.ix; sy = g.iy; sw = g.iw; sh = g.ih;
    }
    const scale = Math.max(w/sw, h/sh), cw = w/scale, ch = h/scale;
    c.imageSmoothingQuality = 'high';
    crop.source = {x:sx,y:sy,w:sw,h:sh};
    crop.aspect = w/h;
    crop.initial = {x:.5,y:((sh-ch)*focus+ch/2)/sh,z:1};
    const b = cropBox(crop.source,crop.aspect,crop.pose || crop.initial);
    c.drawImage(image,b.x,b.y,b.w,b.h,x,y,w,h);
  }
  function fade(y, h, from, to) {
    const grad = c.createLinearGradient(0, y, 0, y+h);
    grad.addColorStop(0, colour + from);
    grad.addColorStop(1, colour + to);
    box(0, y, W, h, grad);
  }

  box(0, 0, W, H, colour);
  if (style !== 'cinema') paper();
  if (style === 'print') {
    if (!back) {
      photo(64, 68, 763, 935, .47);
      c.save();
      c.translate(446, 1114);
      c.rotate(-.04);
      c.textAlign = 'center';
      paragraph(title, 0, -92, 716, 186, 130, '400 SIZE ' + pen, 1.04, 'middle');
      c.restore();
      return;
    }
    if (story) {
      const end = paragraph(story, 91, 95, 713, 548, 57, '400 SIZE ' + serif, 1.16);
      c.save();
      c.translate(97, end+78);
      c.rotate(-.035);
      line(author, 0, 0, 670, '68px ' + pen, accent);
      c.restore();
      photo(88, 753, 715, 323, .48);
    } else {
      photo(88, 90, 715, 832, .48);
      line(author, 90, 1038, 705, '78px ' + pen, accent);
    }
    line(meta, 89, 1152, 714, '500 34px ' + sans);
  } else if (style === 'cinema') {
    // Tint the fade behind the type. Keep the centre of the photograph clear.
    if (!back) {
      photo(0, 0, W, H, .46);
      fade(370, 415, '00', 'e6');
      fade(785, 475, 'e6', 'ff');
      paper(785, 475);
      paragraph(title, 81, 650, 724, 493, 155, 'italic SIZE ' + serif, .96, 'bottom');
      return;
    }
    if (story) {
      paper(0, 672);
      photo(0, 672, W, 588, .51);
      fade(672, 205, 'ff', '00');
      paragraph(story, 82, 88, 714, 575, 62, '400 SIZE ' + serif, 1.12);
    } else photo(0, 0, W, H);
    fade(890, 181, '00', 'ed');
    fade(1071, 189, 'ed', 'ff');
    paper(1071, 189);
    line(meta, 82, 1095, 718, '400 35px ' + sans);
    line(author, 82, 1160, 713, 'italic 47px ' + serif, accent);
  } else if (!back) {
    photo(73, 76, 745, 648);
    paragraph(title.toUpperCase(), 71, 748, 747, 425, 172, '900 SIZE ' + sans, .93, 'middle');
  } else if (story) {
    paragraph(story, 78, 84, 736, 637, 66, '700 SIZE ' + sans, 1.08);
    box(79, 768, 733, 4, ink);
    photo(80, 813, 252, 360, .49);
    line(event.toUpperCase(), 373, 866, 438, 'bold 35px monospace');
    line(location, 373, 915, 438, '500 33px ' + sans);
    line(author, 373, 1163, 438, 'bold 37px ' + sans);
  } else {
    photo(78, 80, 735, 820);
    line(meta, 78, 996, 730, 'bold 38px ' + sans);
    line(author, 78, 1151, 730, 'bold 42px ' + sans);
  }
}
