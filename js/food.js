import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/food/art.png', import.meta.url).href;
export const food = [
  ['cart', 'Street Finds', '#ffdf98', '#792219', 25, 14, 380],
  ['film', 'Camera Eats First', '#c0e2df', '#153d44', 416, 15, 380],
  ['bite', 'First Bite', '#ffeaca', '#8a2719', 816, 21, 380],
  ['heat', 'Spice Check', '#25473b', '#fff3c5', 1207, 21, 380],
  ['chai', 'Chai Break', '#eac09b', '#522518', 1580, 24, 379],
  ['momo', 'Hidden Gem', '#bdd8ef', '#273753', 12, 400, 392],
  ['thali', 'Full Plate', '#f5b29a', '#552117', 412, 400, 392],
  ['bill', 'Worth It?', '#d9e6bc', '#294427', 817, 399, 380],
  ['sweet', 'Sweet Ending', '#68213a', '#ffebbc', 1190, 406, 380],
  ['star', 'Final Verdict', '#202940', '#ffdf8a', 1578, 401, 389],
].map(([key, name, paper, ink, x, y, size], i) => ({
  id: 'food-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Food Vlogger', theme: 'TAKE ' + String(i+1).padStart(2,'0'),
  crop: [x,y,size,size], clear: 280, drawPaper
}));

export const foodReview = {
  ...food.find(f => f.id === 'food-star'),
  id: 'food-review', name: 'Food Review', theme: 'Rate & caption',
  paper: '#fff0ce', ink: '#722917',
};

export function reviewPaper(frame, review = {}) {
  return {...frame, name: review.restaurant || frame.name, theme: review.price || 'REVIEW'};
}

export function reviewNote(ctx, g, review = {}) {
  const {location, rating} = review;
  if (!location && !rating) return g;
  const {px, W, bottom} = g;
  ctx.save();
  ctx.scale(px,px);
  ctx.translate(15,bottom.y/px+3);
  const width = W/px-17;
  ctx.fillStyle = ctx.strokeStyle = foodReview.ink;
  ctx.font = 'bold 2.3px Arial, sans-serif';
  ctx.textBaseline = 'middle';
  if (location) ctx.fillText(location,0,0,width-(rating ? 17 : 0));
  if (rating) {
    ctx.lineWidth = .16;
    for (let i=0;i<5;i++) {
      ctx.beginPath();
      for (let j=0;j<10;j++) {
        const a=j*Math.PI/5, r=j%2 ? .63 : 1.38;
        ctx.lineTo(width-14.4+i*3.2+r*Math.sin(a),-r*Math.cos(a));
      }
      ctx.closePath();
      if (i<rating) ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
  return {...g,bottom:{y:bottom.y+4*px,h:bottom.h-4*px}};
}
