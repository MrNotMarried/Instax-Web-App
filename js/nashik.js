import { printStock } from './stock.js?v=51';
const src = new URL('../frames/nashik/art.png', import.meta.url).href;
const title = new URL('../frames/nashik/title.png', import.meta.url).href;

export const nashik = [
  ['misal','Misal Pav','मिसळ पाव','#ffc323','#771e0b'],
  ['plate','MH 15','एमएच १५','#232326','#ff982c',true],
  ['grapes','Grape Gang','द्राक्षं','#9ed9fe','#122c62'],
  ['ghat','Godaghat','गोदाघाट','#ffefd7','#691c11'],
  ['dhol','Nashik Dhol','ढोल','#005459','#ffeac2',true],
  ['local','Nashikkar','नाशिककर','#66193e','#ffbad1',true],
  ['wine','Wine Capital','द्राक्षमळा','#81142b','#ffe0b2',true],
  ['hill','Anjaneri','अंजनेरी','#bdd497','#203913'],
  ['cafe','College Road','कॉलेज रोड','#ff836f','#58140f'],
  ['rada','Raada','राडा','#073fa8','#ffd039',true],
].map(([id,name,theme,paper,pigment,dark],i)=>({
  id:'nashik-'+id, name, theme, paper, pigment, collection:'Nashik Swag',
  src, col:i%5, row:Math.floor(i/5), clear:292, ink:dark?'#fff6de':'#211922',
  matte:true, drawPaper:drawNashik
}));

let loading;
async function load(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Restore the paper behind the watercolour washes and tint the brush lettering.
function mask(image, heading) {
  const cv=document.createElement('canvas');
  cv.width=image.width; cv.height=image.height;
  const c=cv.getContext('2d');
  c.drawImage(image,0,0);
  const pixels=c.getImageData(0,0,cv.width,cv.height), d=pixels.data;
  for(let j=0;j<d.length;j+=4) {
    const depth=255-Math.min(d[j],d[j+1],d[j+2]);
    d[j+3]=heading ? (207-d[j+1])*1.65 : (depth-6)*2.8;
  }
  c.putImageData(pixels,0,0);
  return cv;
}

async function drawNashik(c,g,f) {
  loading ??= Promise.all([load(src),load(title)])
    .then(([art,word])=>[mask(art,false),mask(word,true)])
    .catch(error=>{loading=null;throw error;});
  const [art,word]=await loading;
  const {W,H,iy,px,bottom}=g;
  c.save();
  c.fillStyle=f.paper;
  c.fillRect(0,0,W,H);
  printStock(c,g,f);
  const h=iy*.83, w=h*word.width/word.height;
  const brush=word.getContext('2d');
  brush.globalCompositeOperation='source-in';
  brush.fillStyle=f.pigment;
  brush.fillRect(0,0,word.width,word.height);
  c.drawImage(word,(W-w)/2,(iy-h)/2,w,h);
  const sw=art.width/5, sh=art.height/2;
  const size=20*.65*px;
  const x=px*1.25, y=bottom.y+(bottom.h-size)/2;
  // Keep the two calligraphic motifs legible on plum and cobalt.
  if (f.id==='nashik-local'||f.id==='nashik-rada') {
    const tile=document.createElement('canvas');
    tile.width=tile.height=Math.round(size);
    const t=tile.getContext('2d');
    t.drawImage(art,f.col*sw,f.row*sh,sw,sh,0,0,size,size);
    t.globalCompositeOperation='source-in';
    t.fillStyle=f.pigment;
    t.fillRect(0,0,size,size);
    c.drawImage(tile,x,y);
  } else c.drawImage(art,f.col*sw,f.row*sh,sw,sh,x,y,size,size);
  c.restore();
}
