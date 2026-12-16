import { printStock } from './stock.js?v=51';

export const music = [
  ['midnight','Midnight','#222033','#fff0d2','#ff968a'],
  ['sunrise','Sunrise','#ffe1b9','#532033','#a82a35'],
  ['lagoon','Lagoon','#c2e6dd','#153646','#146065'],
].map(([key,name,paper,ink,pigment])=>({
  id:'music-'+key, name, paper, ink, pigment, collection:'Music Diary',
  theme:'Song & artist', clear:280, matte:true, drawPaper, thumbnail
}));

function record(c,f) {
  function disc(r,color) {
    c.fillStyle=color;
    c.beginPath();
    c.arc(0,0,r,0,Math.PI*2);
    c.fill();
  }
  disc(6.1,f.ink);
  disc(5.94,'#151419');
  c.strokeStyle='#ffffff55';
  c.lineWidth=.09;
  for(let r=2.5;r<5.9;r+=.46) {
    c.beginPath();
    c.arc(0,0,r,0,Math.PI*2);
    c.stroke();
  }
  for(const a of [0,Math.PI]) {
    c.beginPath();
    c.moveTo(0,0);
    c.arc(0,0,5.9,a+.58,a+1.03);
    c.fillStyle='#ffffff2e';
    c.fill();
  }
  disc(2.24,f.pigment);
  disc(.43,f.paper);
}

function thumbnail(canvas,f) {
  const c=canvas.getContext('2d');
  c.translate(canvas.width/2,canvas.height/2);
  c.scale(canvas.width/15,canvas.width/15);
  record(c,f);
}

function drawPaper(c,g,f) {
  const {W,H,px,iy,bottom}=g;
  c.save();
  c.fillStyle=f.paper;
  c.fillRect(0,0,W,H);
  printStock(c,g,f);
  c.scale(px,px);
  const w=W/px;
  c.fillStyle=f.ink;
  c.textBaseline='middle';
  c.font='bold 2.9px Georgia,serif';
  c.fillText(f.song?.title || 'Music Diary',2,iy/px/2,(w-6)*.59);
  c.textAlign='right';
  c.font='bold 2.1px Arial,sans-serif';
  c.fillText(f.song?.artist || f.name,w-2,iy/px/2,(w-6)*.41);
  c.translate(7.6,(bottom.y+bottom.h/2)/px);
  record(c,f);
  c.restore();
}

export function musicNote(c,g,f,song) {
  const {W,px,bottom}=g;
  c.save();
  c.scale(px,px);
  c.translate(15,bottom.y/px+3.1);
  c.fillStyle=f.ink;
  c.fill(new Path2D('M0 -1.35L2.3 0 0 1.35Z'));
  const width=W/px-22;
  const progress=Math.min(100,Math.max(0,Number(song?.progress ?? 37)))/100;
  c.globalAlpha=.35;
  c.fillRect(4,-.18,width,.36);
  c.globalAlpha=1;
  c.fillStyle=f.pigment;
  c.fillRect(4,-.24,width*progress,.48);
  c.beginPath();
  c.arc(4+width*progress,0,.84,0,Math.PI*2);
  c.fill();
  c.restore();
  return {...g,bottom:{y:bottom.y+4*px,h:bottom.h-4*px}};
}
