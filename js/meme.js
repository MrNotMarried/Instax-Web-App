import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/meme/art.png', import.meta.url).href;
export const meme = [
  ['chai', 'Chai Pe Charcha', '#ffdfad', '#652c16', 40],
  ['chappal', 'Mummy Ka Aim', '#ffcfda', '#661834', 454],
  ['auto', 'Bas 5 Minute', '#c6edd9', '#124c39', 896],
  ['cat', 'Billi Bhi Savage', '#392648', '#ffdec0', 1356],
  ['samosa', 'Diet Kal Se', '#bde3ff', '#18385d', 1772],
  ['alarm', 'Kal Se Pakka', '#ffefac', '#741820', 34],
  ['wallet', 'Salary Aayi, Gayi', '#ded4fc', '#472566', 456],
  ['party', 'Pawri Ho Rahi Hai', '#232547', '#ffbbdc', 900],
  ['parrot', 'Mithu Ki Gossip', '#ffc7a1', '#632638', 1357],
  ['nazar', 'Nazar Na Lage', '#14473e', '#fff4b2', 1775],
].map(([key, name, paper, ink, x], i) => ({
  id: 'meme-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Desi Meme Culture', theme: 'POV ' + String(i+1).padStart(2,'0'),
  sheetWidth: 2172, crop: [x, i < 5 ? 0 : 362, 362, 362], clear: 280, drawPaper,
  headingFont: 'bold SIZEpx Arial, sans-serif'
}));
