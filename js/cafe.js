import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/cafe/art.png', import.meta.url).href;
export const cafe = [
  ['whisk', 'Morning Ritual', '#dce7c5', '#234732', 26, 4, 379],
  ['butter', 'Butter Layers', '#fae5ba', '#63351c', 409, 7, 393],
  ['berry', 'Strawberry Matcha', '#f8d5d0', '#583133', 792, 4, 383],
  ['latte', 'Latte Love', '#c8dce5', '#253b4e', 1166, 5, 389],
  ['roll', 'Matcha Roll', '#294736', '#fff2cc', 1580, 17, 376],
  ['moka', 'Moka Mornings', '#50362c', '#ffe8cc', 30, 391, 390],
  ['bun', 'Cinnamon Sunday', '#f5ccaa', '#653421', 417, 410, 382],
  ['cone', 'Soft Serve', '#d2ebde', '#194536', 770, 392, 391, 60],
  ['book', 'One More Chapter', '#eadfcf', '#463120', 1130, 371, 422],
  ['two', 'Table for Two', '#763b42', '#fff0d7', 1553, 387, 406],
].map(([key, name, paper, ink, x, y, size, inset = 0], i) => ({
  id: 'cafe-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Matcha & Café Culture', theme: 'CAFÉ ' + String(i+1).padStart(2,'0'),
  inset, sheetWidth: 1983, crop: [x,y,size,size], clear: 280, drawPaper
}));
