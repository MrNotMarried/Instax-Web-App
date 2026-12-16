import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/doomsday/art.png', import.meta.url).href;
export const doomsday = [
  ['latveria', 'Doctor Doom', '#104333', '#ecffca'],
  ['asgard', 'Thor', '#fff0ce', '#754719'],
  ['incursion', 'Captain America', '#311945', '#ffceb8'],
  ['wakanda', 'Black Panther', '#221e32', '#ffd583'],
  ['mansion', 'Cyclops', '#edbd64', '#341b21'],
  ['tower', 'Magneto', '#7e2135', '#fff2df'],
  ['baxter', 'The Thing', '#badff4', '#103362'],
  ['portal', 'Loki', '#ec9761', '#411c30'],
  ['tree', 'Gambit', '#d7e9c4', '#113f36'],
  ['talokan', 'Namor', '#073952', '#bbffec'],
].map(([key, name, paper, ink], i) => ({
  id: 'doomsday-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Avengers: Doomsday', theme: 'VOL. ' + String(i+1).padStart(2,'0'),
  col: i%5, row: Math.floor(i/5), clear: 280, drawPaper,
  headingFont: '900 SIZEpx Arial, sans-serif'
}));
