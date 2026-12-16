import { printStock } from './stock.js?v=51';
const sheets = new Map();
// Enclosed negative spaces, in 200-unit local coordinates on the original
// sheets. Seed only these regions so white clothing and highlights survive.
const openings = {
  newyear: [[5,95,110],[5,110,110]],
  wedding: [[0,55,108],[0,98,102],[0,137,105],[7,56,65],[7,134,67],[8,100,124]],
  concert: [[1,85,94],[2,166,89],[3,134,164],[8,55,27]],
  cinema: [[1,104,94],[9,148,140],[9,58,147]],

};

async function sheet(src, preserveWhite) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  const pixels = ctx.getImageData(0,0,image.width,image.height);
  const d = pixels.data;
  if (preserveWhite) {
    // Start at every edge, including the perimeter of transparent PNG art.
    const w = image.width, h = image.height;
    const queue = new Int32Array(d.length/4);
    let first = 0, end = 0;
    function visit(i) {
      if (d[i+3] && Math.min(d[i],d[i+1],d[i+2]) > 235) {
        d[i+3] = 0;
        queue[end++] = i;
      }
    }
    for (let x=0;x<w;x++) {
      visit(x*4);
      visit(((h-1)*w+x)*4);
    }
    for (let y=0;y<h;y++) {
      visit(y*w*4);
      visit((y*w+w-1)*4);
    }
    const pack = new URL(src).pathname.split('/').at(-2);
    // A transparent margin can separate a white halo from the sheet edge.
    for (let i=0;i<d.length;i+=4) {
      if (d[i+3] && Math.min(d[i],d[i+1],d[i+2])>235 &&
          (!d[i-1] || !d[i+7] || !d[i-4*w+3] || !d[i+4*w+3])) visit(i);
    }
    const seed = (x,y) => visit((Math.floor(y)*w+Math.floor(x))*4);
    for (const [index,x,y] of openings[pack] || []) {
      seed((index%5+x/200)*w/5,(Math.floor(index/5)+y/200)*h/2);
    }
    // Photo Dump uses irregular crops. Use absolute sheet pixels here.
    if (pack === 'dump') {
      seed(196,372); // strap
      seed(541,231); // cherry stems
      seed(1248,537); // key ring
    }
    while (first < end) {
      const i = queue[first++];
      visit(i-4); visit(i+4);
      visit(i-image.width*4); visit(i+image.width*4);
    }
  } else for (let i=0; i<d.length; i+=4) {
    d[i+3] = Math.min(d[i+3], (248 - Math.min(d[i], d[i+1], d[i+2])) * 4);
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}

async function artwork(frame) {
  const {src} = frame;
  if (!sheets.has(src)) sheets.set(src, sheet(src, frame.preserveWhite).catch(err => { sheets.delete(src); throw err; }));
  return sheets.get(src);
}

function drawIcon(ctx, art, frame, x, y, size) {
  const w = art.width/(frame.matte ? 5 : 2);
  const h = art.height/(frame.matte ? 2 : 5);
  const height = frame.matte ? size : size*h/w;
  ctx.save();
  if (frame.inset) {
    const pad = size * frame.inset / frame.crop[2];
    ctx.beginPath();
    ctx.rect(x+pad, y, size-2*pad, height);
    ctx.clip();
  }
  ctx.drawImage(art,...(frame.crop || [frame.col*w,frame.row*h,w,h]),x,y,size,height);
  ctx.restore();
}

export async function drawThumbnail(canvas, frame) {
  if (frame.thumbnail) return frame.thumbnail(canvas,frame);
  const art = await artwork(frame);
  const size = canvas.width;
  const height = frame.matte ? size : size*art.height*2/(art.width*5);
  drawIcon(canvas.getContext('2d'),art,frame,0,(canvas.height-height)/2,size);
}

export async function drawPaper(ctx, g, frame) {
  const art = await artwork(frame);
  const {W,H,px,iy,bottom} = g;
  ctx.save();
  ctx.fillStyle = frame.paper;
  ctx.fillRect(0,0,W,H);
  printStock(ctx,g,frame);
  ctx.fillStyle = frame.ink;
  ctx.textBaseline = 'middle';
  ctx.font = 'bold ' + 2*px + 'px monospace';
  ctx.fillText(frame.theme, 2*px, iy/2, frame.id === "food-review" ? 12*px : W);
  ctx.textAlign = 'right';
  ctx.font = (frame.headingFont || "bold italic SIZEpx Georgia, serif").replace("SIZE", 3*px);
  ctx.fillText(frame.name, W-2*px, iy/2, W-17*px);
  const size = 11.8*px;
  drawIcon(ctx,art,frame,1.5*px,bottom.y+(bottom.h-size)/2,size);
  ctx.restore();
}
