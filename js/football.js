import { drawPaper } from './numbered.js?v=51';

const src = new URL('../frames/football/art.png', import.meta.url).href;
export const football = [
  ['ball', '00:00', 'Kick Off', '#16523d', '#fff0ba', 19, 20, 363],
  ['shirt', '07:11', 'Away Days', '#c8e4f1', '#16315b', 400, 6, 386],
  ['boot', '14:08', 'First Touch', '#ffe7bf', '#79231e', 783, 0, 432],
  ['corner', '23:15', 'Set Piece', '#244676', '#ffed9c', 1218, 12, 378],
  ['save', '38:42', 'Safe Hands', '#d4ebcc', '#204732', 1585, 22, 378],
  ['scarf', '45:00', 'Half Time', '#88243b', '#ffedd2', 3, 390, 403],
  ['cards', '57:09', 'Booked', '#262935', '#ffde76', 407, 428, 337],
  ['goal', '89:59', 'Late Winner', '#bae4db', '#103b34', 748, 339, 454],
  ['whistle', '90+4′', 'Final Whistle', '#f7c8ad', '#512636', 1207, 402, 388],
  ['gold', 'FT', 'Champions', '#192638', '#ffdc86', 1589, 405, 385],
].map(([key, theme, name, paper, ink, x, y, size]) => ({
  id: 'football-' + key, name, paper, ink, src, matte: true, preserveWhite: true,
  collection: 'Football Fever', theme, sheetWidth: 1983, crop: [x,y,size,size],
  clear: 280, drawPaper, headingFont: 'bold SIZEpx Georgia, serif'
}));
