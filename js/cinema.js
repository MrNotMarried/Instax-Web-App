import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/cinema/art.png', import.meta.url).href;
export const cinema = [
  ['opening', 'Opening Shot', '#f5ebd7', '#312327'],
  ['entrance', 'The Entrance', '#f3bf64', '#422319'],
  ['soundtrack', 'My Soundtrack', '#c2ddd3', '#143931'],
  ['coffee', 'Meet Cute', '#f8c4bd', '#6b2232'],
  ['train', 'The Long Way Home', '#21413e', '#ffedc8'],
  ['rain', 'Cue the Rain', '#bed3e4', '#283344'],
  ['letter', 'Things Left Unsaid', '#752335', '#fce6c8'],
  ['sun', 'Golden Hour', '#ffbd89', '#69282c'],
  ['night', 'After Midnight', '#202c49', '#f8df9e'],
  ['credits', 'Roll Credits', '#242125', '#fff2dc'],
].map(([key, name, paper, ink], i) => ({
  id: 'cinema-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'POV: Main Character', theme: 'SCENE ' + String(i+1).padStart(2,'0'),
  col: i%5, row: Math.floor(i/5), clear: 280, drawPaper,
  headingFont: 'bold italic SIZEpx Georgia, serif'
}));
