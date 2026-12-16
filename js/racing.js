import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/racing/art.png', import.meta.url).href;
export const racing = [
  ['helmet', 'Visor Down', '#183454', '#ffdb65', 15, 34, 347],
  ['grid', 'Pole Position', '#f4eadd', '#941b22', 379, 6, 405],
  ['slick', 'Box Box', '#ffc75f', '#382422', 811, 23, 370],
  ['watch', 'Fastest Lap', '#50296c', '#f9eaff', 1201, 17, 374],
  ['radio', 'Team Radio', '#ffd8ad', '#502d22', 1611, 28, 364],
  ['wheel', 'Full Lock', '#bfe8e9', '#103247', 4, 404, 384],
  ['gloves', 'Race Ready', '#842333', '#fff0da', 402, 408, 376],
  ['flag', 'Photo Finish', '#dadde1', '#21212b', 791, 398, 391],
  ['cup', 'Podium', '#22232b', '#ffdf91', 1201, 410, 374],
  ['laurel', 'Victory Lap', '#154d3f', '#ffe9be', 1591, 403, 384],
].map(([key, name, paper, ink, x, y, size], i) => ({
  id: 'racing-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Formula Racing & Motorsport', theme: 'LAP ' + String(i+1).padStart(2,'0'),
  sheetWidth: 1983, crop: [x,y,size,size], clear: 280, drawPaper,
  headingFont: 'italic 900 SIZEpx Arial, sans-serif'
}));
