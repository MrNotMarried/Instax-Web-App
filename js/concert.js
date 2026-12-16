import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/concert/art.png', import.meta.url).href;
export const concert = [
  ['tickets', 'Sold Out', '#ffe6ab', '#77280f'],
  ['band', 'Doors Open', '#abefdc', '#103e49'],
  ['pass', 'Backstage', '#e2ccff', '#432257'],
  ['mic', 'Soundcheck', '#263648', '#c7f5fc'],
  ['lights', 'Lights Down', '#251d4a', '#ffcbec'],
  ['drums', 'First Beat', '#ffb7a0', '#5c191c'],
  ['guitar', 'Guitar Solo', '#101c31', '#ffdf9d'],
  ['tee', 'Tour Merch', '#eff79b', '#202c23'],
  ['spotlight', 'Encore', '#491945', '#ffe7a9'],
  ['record', 'On Repeat', '#c7d8ff', '#33205d'],
].map(([key, name, paper, ink], i) => ({
  id: 'concert-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Concert Diaries', theme: 'TRACK ' + String(i+1).padStart(2,'0'),
  col: i%5, row: Math.floor(i/5), clear: 280, drawPaper,
  headingFont: 'italic 900 SIZEpx Arial, sans-serif'
}));
