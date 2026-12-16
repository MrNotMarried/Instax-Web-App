import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/dump/art.png', import.meta.url).href;
// Individual square source windows avoid clipping the irregularly spaced drawings.
export const dump = [
  ['roll', 'Camera Roll', '#dedaef', '#302652', 21, 90, 344],
  ['little', 'Little Things', '#ffe5d3', '#822a31', 372, 66, 345],
  ['iced', 'Coffee Run', '#d6ecce', '#284538', 672, 44, 372, 30],
  ['weekend', 'Weekend Mode', '#f6ccca', '#7d1728', 1027, 74, 368],
  ['detour', 'No Plans', '#bee2fa', '#163b65', 1385, 61, 368],
  ['nap', 'Do Not Disturb', '#543957', '#ffe6be', 23, 474, 384],
  ['slice', 'Last Slice', '#ffe497', '#611d14', 403, 501, 312],
  ['flash', 'Flash On', '#202230', '#ffeb83', 692, 463, 366],
  ['heart', 'Favourites', '#86233f', '#ffe3da', 1028, 462, 344],
  ['stack', 'Still in Drafts', '#204781', '#fff3d8', 1358, 464, 386],
].map(([key, name, paper, ink, x, y, size, inset = 0], i) => ({
  id: 'dump-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Photo Dump', theme: 'IMG_' + String(i+1).padStart(4,'0'),
  inset, sheetWidth: 1774, crop: [x,y,size,size], clear: 280, drawPaper,
  headingFont: 'bold SIZEpx Arial, sans-serif'
}));
