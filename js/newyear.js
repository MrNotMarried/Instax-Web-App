import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/newyear/art.png', import.meta.url).href;
export const newyear = [
  ['countdown', '2027 Loading…', '#2b2144', '#ffdf97'],
  ['dance', 'Last Dance', '#522867', '#ffe6fd'],
  ['midnight', 'Hello, 2027!', '#101f43', '#ffe29a'],
  ['confetti', 'Confetti Season', '#ffcf4d', '#522033'],
  ['toast', 'To Us', '#234644', '#fff1c6'],
  ['love', 'My People', '#ffc9d8', '#772347'],
  ['taxi', 'The Ride Home', '#293450', '#ffdd80'],
  ['dawn', 'First Light', '#ffdfbd', '#683029'],
  ['coffee', 'First Coffee', '#fcf0da', '#702016'],
  ['journal', 'Page One', '#c8e6d9', '#183e38'],
].map(([key, name, paper, ink], i) => ({
  id: 'newyear27-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: '2027 Loading…', theme: ((i+1)*10) + '%',
  col: i%5, row: Math.floor(i/5), clear: 280, drawPaper,
  headingFont: 'bold SIZEpx Georgia, serif'
}));
