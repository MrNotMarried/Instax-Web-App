import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/wedding/art.png', import.meta.url).href;
export const wedding = [
  ['rings', 'Engaged', '#f9d5da', '#762039'],
  ['haldi', 'Haldi', '#ffe495', '#793310'],
  ['mehndi', 'Mehndi', '#cce3bb', '#20442d'],
  ['sangeet', 'Sangeet', '#492450', '#ffe3a6'],
  ['bride', 'Bride Squad', '#8e2245', '#ffedd4'],
  ['groom', 'Groom Squad', '#164640', '#ffe3af'],
  ['baraat', 'Baraat', '#eeaa85', '#581e22'],
  ['varmala', 'Varmala', '#fff0d5', '#81232c'],
  ['pheras', 'Saat Phere', '#721f25', '#ffebc0'],
  ['married', 'Just Married', '#d1eae3', '#164039'],
].map(([key, name, paper, ink], i) => ({
  id: 'wedding-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Indian Wedding Season', theme: 'SHAADI ' + String(i+1).padStart(2,'0'),
  col: i%5, row: Math.floor(i/5), clear: 280, drawPaper
}));
