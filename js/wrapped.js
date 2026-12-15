import { drawPaper } from "./numbered.js";
const src = new URL('../frames/wrapped/art.png', import.meta.url).href;
export const wrapped = [
  ['day', 'Best Day of 2026', '#ffe69b', '#872617'],
  ['memory', 'Core Memory', '#bce5dc', '#114b46'],
  ['human', 'Favourite Human', '#ffced4', '#871535'],
  ['twist', 'Biggest Plot Twist', '#442568', '#fff193'],
  ['trip', 'Best Trip', '#c3def6', '#164879'],
  ['scene', 'My Main Character Moment', '#252737', '#ffe4b7'],
  ['friends', 'Unexpected Friendship', '#fbe4cb', '#82361e'],
  ['growth', 'Things I Survived', '#244731', '#eeffb6'],
  ['sunset', 'One Last Sunset', '#ffae88', '#702435'],
  ['midnight', 'See You in 2027', '#152c58', '#ffe09a'],
].map(([key, name, paper, ink], i) => ({
  id: 'wrapped26-' + key, name, paper, ink, src, matte: true,
  collection: '2026 Wrapped', theme: '2026 / ' + String(i+1).padStart(2,'0'),
  col: i%5, row: Math.floor(i/5), clear: 280, drawPaper
}));

