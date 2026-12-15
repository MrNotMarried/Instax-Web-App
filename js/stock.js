// One repeat in a 100-unit square. Physical size is set in millimetres below.
function motif(c, kind, variant) {
  const line = d => c.stroke(new Path2D(d));
  const fill = d => c.fill(new Path2D(d));
  const bar = (x,y,w,h) => c.fillRect(x,y,w,h);
  function dot(x,y,r) {
    c.beginPath();
    c.arc(x,y,r,0,Math.PI*2);
    c.fill();
  }
  function flower(x,y,n) {
    c.save();
    c.translate(x,y);
    for (let i=0;i<n;i++) {
      c.rotate(2*Math.PI/n);
      line('M0 -7 Q-17 -18 0 -34 Q17 -18 0 -7Z');
    }
    dot(0,0,5);
    c.restore();
  }
  c.lineWidth=3;
  c.lineJoin='round';
  switch (kind) {
    case 'music': // concentric record grooves
      for (let r=9;r<50;r+=9) {
        c.beginPath();
        c.arc(50,50,r,0,Math.PI*2);
        c.stroke();
      }
      break;
    case 'passport': // fine interlocking lines on travel stationery
      for (let y=0;y<=100;y+=20) {
        line('M0 '+y+'c25 -32 75 32 100 0');
        line('M0 '+y+'c25 32 75 -32 100 0');
      }
      break;
    case 'food': // steaming bowl and viewfinder corners
      line('M8 26V8H26 M74 8H92V26 M8 74V92H26 M74 92H92V74 M20 49H80Q75 76 50 76Q25 76 20 49Z M37 81H63');
      for (const x of [36,50,64]) line('M'+x+' 41c10 -9 -10 -12 0 -22');
      break;
    case 'football': // stitched jersey chevrons
      line('M0 0 L50 38 100 0 M0 15 L50 53 100 15 M0 50 L50 88 100 50');
      for (let i=0;i<5;i++) dot(50,9+i*20,3);
      break;
    case 'racing':
      for (let i=0;i<4;i++) for (let j=0;j<4;j++)
        if ((i+j)%2===0) bar(25*i,25*j,25,25);
      break;
    case 'cafe': // woven café tablecloth
      c.globalAlpha=.56;
      for (const i of [0,50]) {
        bar(i,0,21,100); bar(0,i,100,21);
        bar(i+26,0,3,100); bar(0,i+26,100,3);
      }
      break;
    case 'y2k':
      fill('M25 0 Q28 22 50 25 Q28 28 25 50 Q22 28 0 25 Q22 22 25 0 M68 58h12v10h10v12H80v10H68V80H58V68H68Z');
      dot(76,24,5);dot(25,77,5);
      break;
    case 'meme':
      line('M12 12H73V49H43L26 64V49H12Z M54 84L79 65 M72 91L91 80');
      for (const x of [26,42,58]) dot(x,30,4);
      break;
    case 'dump':
      line('M0 25H100 M0 75H100 M25 0V100 M75 0V100');
      fill('M12 8H38V14H18V30H12Z M88 92H62V86H82V70H88Z');
      break;
    case 'cinema':
      for (let i=0;i<4;i++) bar(38,25*i+4,24,16);
      line('M24 0V100 M76 0V100 M76 50H100 M0 50H24');
      break;
    case 'concert':
      [12,32,57,87,50,26,65,34,18,40].forEach((h,i)=>bar(i*10+2,50-h/2,6,h));
      break;
    case 'wedding':
      flower(50,50,8);
      line('M0 50L50 0 100 50 50 100Z');
      break;
    case 'newyear27':
      for (let i=0;i<12;i++) {
        const a=i*Math.PI/6;
        const r=i%2?32:46;
        line('M'+(50+12*Math.cos(a))+' '+(50+12*Math.sin(a))+'L'+(50+r*Math.cos(a))+' '+(50+r*Math.sin(a)));
      }
      dot(50,50,5);dot(9,9,4);
      break;
    case 'doomsday':
      for (let i=0;i<5;i++) for (let j=0;j<5;j++)
        dot(10+20*i,10+20*j,2+((i+j+variant)%5)*1.45);
      break;
    case 'wrapped26':
      for (let i=-40;i<150;i+=15)
        line('M0 '+i+'c25 -58 75 58 100 0');
      break;
    case 'nashik':
      line('M0 0L50 50 100 0 M0 100L50 50 100 100');
      for (const y of [16,84]) fill('M50 '+(y-11)+'l11 11 -11 11 -11 -11Z');
      dot(16,50,7);dot(84,50,7);
      break;
    case 'india': case 'blush': case 'lilac':
      flower(50,50,4+variant%5);
      dot(10,10,4);dot(90,90,4);
      break;
    case 'mint': case 'sky': case 'rainbow': case 'sunset':
      for (let y=0;y<=100;y+=25) line('M0 '+y+'q25 -24 50 0t50 0');
      break;
    case 'lemon': case 'cream':
      flower(50,50,8);
      break;
    default: // fine laid paper on existing patterned stocks
      for (let i=0;i<100;i+=10) bar(0,i,100,2);
      bar(0,0,2,100);
  }
}

export function printStock(ctx,g,f) {
  const kind=f.id.split('-')[0];
  let seed=0;
  for (const ch of f.id) seed=(seed*31+ch.charCodeAt(0))>>>0;
  const tile=document.createElement('canvas');
  tile.width=tile.height=100;
  const c=tile.getContext('2d');
  c.fillStyle=c.strokeStyle=f.pigment || f.ink;
  motif(c,kind,seed);
  const {W,H,px,iy,ix,bottom}=g;
  const size=(5.5+(seed%6)*.45)*px;
  const pattern=ctx.createPattern(tile,'repeat');
  // Centre a complete repeat on the left rail. Mirror it on the right.
  pattern.setTransform(new DOMMatrix().translate((ix-size)/2,iy).scale(size/100));
  ctx.save();
  ctx.fillStyle=pattern;
  const strength=kind === 'india' ? .15 : f.theme ? .29 : .115;
  function band(x,y,w,h,opacity) {
    ctx.globalAlpha=opacity;
    ctx.fillRect(x,y,w,h);
  }
  band(0,0,W,iy,strength*.53);
  band(0,iy,ix,g.ih,strength);
  ctx.save();
  ctx.translate(W,0);
  ctx.scale(-1,1);
  band(0,iy,ix,g.ih,strength);
  ctx.restore();
  // Keep the writing bed quiet, with a bolder repeat at the trimmed edge.
  const trim=px*1.7;
  band(0,bottom.y,W,bottom.h-trim,strength*.24);
  band(0,H-trim,W,trim,strength);
  ctx.fillStyle=f.pigment || f.ink;
  ctx.globalAlpha=strength*1.45;
  ctx.fillRect(0,H-trim,W,px*.13);
  for (const x of [ix-.38*px,W-ix+.24*px])
    ctx.fillRect(x,iy,.14*px,g.ih);
  ctx.restore();
}
