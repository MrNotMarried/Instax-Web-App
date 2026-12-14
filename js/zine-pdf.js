// Single-sheet booklet. All layout coordinates are millimetres from the bottom left.
const W = 297 / 4, H = 210 / 2;
const pt = n => (n * 72 / 25.4).toFixed(4);

// A small, image-only PDF writer. Blob sizes give byte offsets without copying
// the six full-resolution JPEGs into JS strings or re-encoding them on canvas.
export function zinePDF(pages, sheet) {
  if (pages.length !== 8 || pages.some(p => !p.width || !p.height || !p.jpeg?.size || p.jpeg.type !== 'image/jpeg')) {
    throw new Error('Expected eight JPEG pages');
  }
  const objects = [];
  function add(...parts) {
    return objects.push(new Blob(parts));
  }
  function stream(attrs, data) {
    const blob = new Blob([data]);
    return add('<< ' + attrs + ' /Length ' + blob.size + ' >>\nstream\n', blob, '\nendstream');
  }
  const images = pages.map(({width, height, jpeg}) => stream(
    `/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Width ${width} /Height ${height}`, jpeg));
  const parent = add(); // Filled once page references are known.
  const kids = [];
  function page(width, height, indices, content) {
    const refs = indices.map(i => `/P${i} ${images[i]} 0 R`).join(' ');
    const body = stream('', content);
    kids.push(add(`<< /Type /Page /Parent ${parent} 0 R /MediaBox [0 0 ${pt(width)} ${pt(height)}] ` +
      `/Resources << /XObject << ${refs} >> >> /Contents ${body} 0 R >>`));
  }

  function panel(i, x = 0, inverted = false) {
    const cover = i === 0 || i === 7;
    const ratio = pages[i].width / pages[i].height;
    const w = cover ? W : Math.min(60, 86 * ratio);
    const h = cover ? H : w / ratio;
    const transform = inverted ? `-1 0 0 -1 ${pt(x+W)} ${pt(2*H)}` : `1 0 0 1 ${pt(x)} 0`;
    const rect = [pt((W-w)/2), pt((H-h)/2), pt(w), pt(h)];
    let commands = `q ${transform} cm q ${pt(w)} 0 0 ${pt(h)} ${rect[0]} ${rect[1]} cm /P${i} Do Q\n`;
    if (!cover) {
      commands += `0.8 G 0.3 w ${rect.join(' ')} re S\n`;
      for (let dot = 1; dot <= 6; dot++) {
        commands += `${dot === i ? '0.8 0.22 0.12 rg' : '0.76 g'} ${pt(W/2 + (dot-3.5)*3 - 0.65)} ${pt(5.6)} ${pt(1.3)} ${pt(0.85)} re f\n`;
      }
    }
    return commands + 'Q\n';
  }

  const indices = pages.map((_, i) => i);
  if (sheet) {
    // Pages 5 4 3 2 upside down above 6 7 8 1. Only the centre slit is cut.
    const panels = [4,3,2,1,5,6,7,0].map((i, pos) => panel(i, (pos % 4)*W, pos < 4));
    // Light solid creases stay in the gutters. Leave the centre slit clear
    // so the gaps between the darker dashes stay white.
    const folds = [
      ...[W, 2*W, 3*W].map(x => [x, 0, x, 2*H]),
      [0, H, W, H], [3*W, H, 4*W, H],
    ].map(([x1, y1, x2, y2]) =>
      `${pt(x1)} ${pt(y1)} m ${pt(x2)} ${pt(y2)} l`
    ).join(' ');
    const guides = `q 0.85 G 0.4 w ${folds} S Q\n`;
    const cut = `0.5 G 0.45 w [3 2] 0 d ${pt(W)} ${pt(H)} m ${pt(3*W)} ${pt(H)} l S\n`;
    page(4*W, 2*H, indices, panels.join('') + guides + cut);
  } else {
    for (const i of indices) page(W, H, [i], panel(i));
  }
  objects[parent-1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => k+' 0 R').join(' ')}] >>`;
  const root = add(`<< /Type /Catalog /Pages ${parent} 0 R /ViewerPreferences << /PrintScaling /None >> >>`);
  const parts = [new Blob(['%PDF-1.4\n', new Uint8Array([37, 226, 227, 207, 211, 10])])];
  let offset = parts[0].size;
  let xref = `xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  objects.forEach((obj, index) => {
    xref += String(offset).padStart(10, '0') + ' 00000 n \n';
    const part = new Blob([index+1 + ' 0 obj\n', obj, '\nendobj\n']);
    parts.push(part);
    offset += part.size;
  });
  parts.push(xref, `trailer\n<< /Size ${objects.length+1} /Root ${root} 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
