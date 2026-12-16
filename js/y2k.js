import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/y2k/art.png', import.meta.url).href;
export const y2k = [
  ['disc', 'Mix CD', '#262449', '#c3fafa', 18, 30, 377],
  ['flip', 'Call Me Back', '#f7d1ed', '#6a1847', 379, 21, 394],
  ['desktop', 'Dial-Up Days', '#c6f4fa', '#15345d', 763, 19, 396],
  ['heart', 'Pixel Crush', '#dad4ff', '#501763', 1196, 45, 365],
  ['camera', 'Flash.exe', '#353253', '#ffbef0', 1569, 34, 402],
  ['game', 'Player Two', '#dcf79e', '#30235d', 11, 392, 401],
  ['clip', 'Butterfly Effect', '#ffd8df', '#622053', 439, 414, 379],
  ['mp3', 'On Repeat', '#183c51', '#d1fc8a', 817, 419, 365, 14],
  ['save', 'Save As...', '#c1efe1', '#3b2660', 1196, 421, 350],
  ['mail', 'New Message', '#933762', '#fff0bd', 1576, 414, 379],
].map(([key, name, paper, ink, x, y, size, inset = 0], i) => ({
  id: 'y2k-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Y2K & Retro Internet', theme: 'Y2K ' + String(i+1).padStart(2,'0'),
  inset, sheetWidth: 1983, crop: [x,y,size,size], clear: 280, drawPaper,
  headingFont: 'bold SIZEpx monospace'
}));
