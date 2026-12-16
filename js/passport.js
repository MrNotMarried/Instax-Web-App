import { printStock } from './stock.js?v=51';

export const passports = [
  ['arrival','Arrival','#f6e8ca','#193d53','#a4382e'],
  ['transit','Transit','#d6e7e1','#143f38','#24568a'],
  ['departure','Departure','#eedad3','#532f42','#833642'],
].map(([key,name,paper,ink,pigment]) => ({
  id:'passport-'+key, name, paper, ink, pigment, collection:'Travel Passport',
  theme:'Travel details', clear:280, matte:true, drawPaper, thumbnail
}));

function seal(c,f) {
  c.save();
  c.rotate(-.18);
  c.strokeStyle=c.fillStyle=f.pigment;
  c.lineWidth=.24;
  function ring(rx,ry) {
    c.beginPath();
    c.ellipse(0,0,rx,ry,0,0,2*Math.PI);
    c.stroke();
  }
  ring(6,6);
  c.lineWidth=.14;
  c.setLineDash([.45,.24]);
  ring(5.5,5.5);
  c.setLineDash([]);
  ring(4.8,4.8);
  ring(4.7,2);
  ring(2,4.7);
  c.fillStyle=f.paper;
  c.fillRect(-6.3,-1.6,12.6,3.2);
  c.strokeRect(-6.3,-1.6,12.6,3.2);
  c.fillStyle=f.pigment;
  c.font='bold 2.1px monospace';
  c.textAlign='center';
  c.textBaseline='middle';
  c.fillText(f.name.toUpperCase(),0,.1,11.7);
  c.restore();
}

function thumbnail(canvas,f) {
  const c=canvas.getContext('2d');
  c.translate(canvas.width/2,canvas.height/2);
  c.scale(canvas.width/15,canvas.width/15);
  seal(c,f);
}

function drawPaper(c,g,f) {
  const {W,H,px,iy,bottom}=g;
  c.save();
  c.fillStyle=f.paper;
  c.fillRect(0,0,W,H);
  printStock(c,g,f);
  c.scale(px,px);
  c.textBaseline='middle';
  c.fillStyle=f.ink;
  c.font='bold 2.25px monospace';
  c.fillText(f.trip?.date?.split('-').reverse().join('/') || 'PASSPORT',2,iy/px/2,15);
  c.textAlign='right';
  c.font='bold 3.25px Georgia,serif';
  c.fillText(f.trip?.destination || 'Travel Passport',W/px-2,iy/px/2,W/px-21);
  c.translate(7.6,(bottom.y+bottom.h/2)/px);
  seal(c,f);
  c.restore();
}

export function passportNote(c,g,f,trip) {
  if (!trip?.location) return g;
  const {W,px,bottom}=g;
  c.save();
  c.fillStyle=f.ink;
  c.font='bold '+2.25*px+'px monospace';
  c.textAlign='center';
  c.textBaseline='middle';
  c.fillText(trip.location.toUpperCase(),W/2+6*px,bottom.y+3*px,W-18*px);
  c.restore();
  return {...g,bottom:{y:bottom.y+4*px,h:bottom.h-4*px}};
}
