// Formats, lens & film effects, film styles, modes, gels, presets and themes.

// Print geometry in millimetres (real instant film proportions).
export const FORMATS = {
  mini:   { id: 'mini',   name: 'Mini',   dims: '54×86',  film: [54, 86],  img: [46, 62], side: 4,   top: 6 },
  square: { id: 'square', name: 'Square', dims: '72×86',  film: [72, 86],  img: [62, 62], side: 5,   top: 7 },
  wide:   { id: 'wide',   name: 'Wide',   dims: '108×86', film: [108, 86], img: [99, 62], side: 4.5, top: 6.5 },
};
export const FORMAT_ORDER = ['mini', 'square', 'wide'];

// Pixels per millimetre for saved prints.
export const PX_PER_MM = 16;

export const DEFAULT_DEGREE = 0.75;

// Base film parameters; every film overrides some of these.
export const FILM_BASE = {
  exposure: 0, contrast: 1, saturation: 1, temp: 0, tint: 0, fade: 0,
  sepia: 0, mono: 0, grain: 0.035, vignette: 0.12, split: 0, canvas: 0,
  shadow: [0.5, 0.5, 0.5], highlight: [0.5, 0.5, 0.5],
};

// The first ten sit on the film dial's main positions; `extra` ones follow.
export const FILMS = [
  { id: 'normal', name: 'Normal', swatch: 'linear-gradient(135deg,#f6d6a8,#7fb6d8)', p: { exposure: 0.06, contrast: 1.14, saturation: 1.04, temp: 0.055, grain: 0.045 } },
  { id: 'vivid', name: 'Vivid', swatch: 'linear-gradient(135deg,#ff3d6e,#ffd23d,#28c76f)', p: { contrast: 1.18, saturation: 1.5, vignette: 0.18 } },
  { id: 'pale', name: 'Pale', swatch: 'linear-gradient(135deg,#fbf3ea,#c8d4d9)', p: { saturation: 0.55, fade: 0.2, exposure: 0.3, contrast: 0.85, grain: 0.04 } },
  { id: 'canvas', name: 'Canvas', swatch: 'repeating-linear-gradient(0deg,#e9dcc3 0 2px,#d8c7a8 2px 4px)', p: { saturation: 0.82, fade: 0.08, contrast: 0.94, temp: 0.08, canvas: 1, grain: 0.02, split: 0.15, highlight: [0.62, 0.56, 0.45] } },
  { id: 'mono', name: 'Monochrome', swatch: 'linear-gradient(135deg,#eee,#333)', p: { mono: 1, contrast: 1.12, grain: 0.07 } },
  { id: 'sepia', name: 'Sepia', swatch: 'linear-gradient(135deg,#f1dcb4,#6b4a26)', p: { sepia: 1, contrast: 1.05, fade: 0.06, grain: 0.06, vignette: 0.25 } },
  { id: 'yellow', name: 'Yellow', swatch: 'linear-gradient(135deg,#fff6b0,#c9a227)', p: { saturation: 0.55, split: 0.85, shadow: [0.62, 0.56, 0.22], highlight: [0.72, 0.68, 0.3], contrast: 1.04, fade: 0.04 } },
  { id: 'red', name: 'Red', swatch: 'linear-gradient(135deg,#ffc2c2,#a8323a)', p: { saturation: 0.55, split: 0.85, shadow: [0.66, 0.3, 0.3], highlight: [0.74, 0.45, 0.42], contrast: 1.06, fade: 0.04 } },
  { id: 'blue', name: 'Blue', swatch: 'linear-gradient(135deg,#c6e0ff,#2a5aa0)', p: { saturation: 0.55, split: 0.85, shadow: [0.22, 0.34, 0.64], highlight: [0.44, 0.58, 0.74], contrast: 1.06, fade: 0.04 } },
  { id: 'retro', name: 'Retro', swatch: 'linear-gradient(135deg,#f3c98b,#4f8a8b)', p: { saturation: 0.82, fade: 0.12, temp: 0.14, split: 0.35, shadow: [0.25, 0.5, 0.55], highlight: [0.75, 0.6, 0.35], contrast: 1.06, vignette: 0.3 } },
  // Extras
  { id: 'noir', extra: true, name: 'Noir', swatch: 'linear-gradient(135deg,#fff,#000 70%)', p: { mono: 1, contrast: 1.65, exposure: -0.15, grain: 0.1, vignette: 0.45 } },
  { id: 'faded-green', extra: true, name: 'Faded Green', swatch: 'linear-gradient(135deg,#e3edc4,#5e8a6a)', p: { saturation: 0.75, fade: 0.15, tint: -0.3, split: 0.35, shadow: [0.3, 0.55, 0.42], highlight: [0.6, 0.62, 0.42] } },
  { id: 'soft-magenta', extra: true, name: 'Soft Magenta', swatch: 'linear-gradient(135deg,#ffd6ec,#9a5a9e)', p: { tint: 0.3, saturation: 0.9, fade: 0.1, split: 0.35, shadow: [0.55, 0.35, 0.55], highlight: [0.65, 0.52, 0.6], contrast: 0.95 } },
  { id: 'warm', extra: true, name: 'Warm Tone', swatch: 'linear-gradient(135deg,#ffd59a,#d66b2c)', p: { temp: 0.6, saturation: 1.05, split: 0.15, highlight: [0.7, 0.55, 0.35] } },
  { id: 'cool', extra: true, name: 'Cool Blue', swatch: 'linear-gradient(135deg,#d7ecff,#2f5d9a)', p: { temp: -0.38, saturation: 0.95, split: 0.25, shadow: [0.3, 0.42, 0.65] } },
  { id: 'hi-key', extra: true, name: 'Hi-Key', swatch: 'linear-gradient(135deg,#fff,#f6e3e8)', p: { exposure: 0.65, contrast: 0.8, saturation: 0.9, fade: 0.08, vignette: 0.05 } },
  { id: 'cross', extra: true, name: 'Cross-Process', swatch: 'linear-gradient(135deg,#fff36b,#1aa6a6)', p: { contrast: 1.3, saturation: 1.3, split: 0.6, shadow: [0.2, 0.55, 0.65], highlight: [0.8, 0.78, 0.3], tint: -0.1 } },
  { id: 'expired', extra: true, name: 'Expired', swatch: 'linear-gradient(135deg,#f5d08a,#8a5a9a)', p: { saturation: 0.7, fade: 0.18, tint: 0.15, temp: 0.2, grain: 0.14, split: 0.45, shadow: [0.55, 0.38, 0.65], highlight: [0.75, 0.65, 0.35], vignette: 0.4 } },
  { id: 'night', extra: true, name: 'Night', swatch: 'linear-gradient(135deg,#4b6cb7,#0b1026)', p: { exposure: -0.1, temp: -0.3, contrast: 1.25, saturation: 0.8, split: 0.4, shadow: [0.3, 0.35, 0.65], grain: 0.12, vignette: 0.35 } },
];

// Independent display-referred profiles. Curve values are shadow, midtone,
// highlight offsets and black lift. Hue shifts are degrees for foliage and sky.
function stock(id, name, curve, saturation, temp, grain, hues, shadows, lights, options = {}) {
  const swatch = options.mono ? 'linear-gradient(145deg,#eee,#222)'
    : 'linear-gradient(145deg,' + [lights, shadows].map((tone,i) =>
      'rgb(' + tone.map(v=>Math.round((i?75:210)+v*650)).join(',') + ')').join(',') + ')';
  return {id, name, swatch, p:{curve, saturation, temp, grain, hues, shadows, lights,
    vignette:.055, ...options}};
}
function bw(id,name,curve,grain,weights) {
  return stock(id,name,curve,1,0,grain,[0,0,0],[0,0,0],[0,0,0],{mono:1,weights});
}

export const FILM_GROUPS = {
  Instant: FILMS.slice(),
  Fujifilm: [
    stock('classic-chrome','Classic Chrome',[-.047,-.012,.009,.009],.76,.01,.023,[10,-12,.12],[-.018,.009,.025],[.015,.005,-.019]),
    stock('classic-neg','Classic Neg.',[-.073,.006,.042,.012],.85,.04,.033,[17,-14,.17],[-.041,.018,.012],[.048,-.008,-.024]),
    stock('nostalgic-neg','Nostalgic Neg.',[-.025,.043,.028,.025],1.02,.09,.029,[-7,-7,.04],[-.019,.004,.031],[.051,.013,-.055]),
    stock('reala-ace','REALA ACE',[-.037,.013,.025,.002],.96,0,.018,[4,-4,.03],[-.009,.005,.012],[.007,.003,-.008]),
    stock('provia','PROVIA',[-.014,.005,.018,0],1.06,0,.016,[0,2,0],[0,0,.005],[.004,0,-.003]),
    stock('velvia','Velvia',[-.064,-.008,.035,0],1.38,.02,.021,[6,7,-.19],[.003,-.012,.026],[.016,-.01,.002]),
    stock('astia','ASTIA',[-.016,.036,.009,.008],1.14,.05,.015,[1,4,-.17],[-.005,.004,.015],[.012,.003,-.012]),
    stock('pro-neg-std','PRO Neg. Std',[.026,.016,-.028,.013],.86,.04,.014,[-6,-2,.075],[.003,0,.007],[.013,.002,-.004]),
    stock('eterna','ETERNA',[.044,.008,-.055,.041],.68,.005,.019,[8,-9,.055],[-.021,.009,.019],[.018,.009,-.015]),
    bw('acros','ACROS',[-.06,.021,.038,.002],.064,[.28,.61,.11]),
  ],
  Analogue: [
    stock('portra400','Portra 400',[.013,.044,-.008,.026],.88,.095,.046,[5,-10,.08],[-.013,.014,.012],[.029,.003,-.012]),
    stock('gold200','Gold 200',[-.024,.026,.021,.017],1.13,.18,.055,[-13,-9,.02],[.016,.009,-.019],[.044,.024,-.052]),
    stock('ultramax400','UltraMax 400',[-.052,.012,.035,.007],1.24,.055,.072,[-4,4,-.075],[-.021,-.002,.039],[.028,.008,-.023]),
    stock('superia400','Superia 400',[-.045,.009,.026,.01],1.14,-.045,.063,[13,-10,.005],[-.034,.029,.019],[.031,-.017,.008]),
    stock('c200','Fujicolor C200',[-.008,.018,.005,.019],1.03,.015,.048,[10,-13,.02],[-.022,.023,.006],[.008,.014,-.021]),
    stock('800t','CineStill 800T',[-.035,.005,.022,.012],.94,-.37,.083,[8,-12,.14],[-.046,.014,.061],[.032,-.006,.003],{halation:1}),
    bw('hp5','HP5 Plus',[.014,.021,-.006,.027],.104,[.31,.52,.17]),
    bw('trix','Tri-X 400',[-.078,-.008,.055,.009],.117,[.34,.56,.10]),
  ],
};
FILMS.push(...FILM_GROUPS.Fujifilm, ...FILM_GROUPS.Analogue);

// Lens effects. `two` = needs two shots (1 double exposure, 2 half-frame).
// `extra` ones come after the main dial positions.
export const LENSES = [
  { id: 'normal', name: 'Normal', icon: '◯' },
  { id: 'vignette', name: 'Vignette', icon: '◉' },
  { id: 'soft', name: 'Soft Focus', icon: '✧' },
  { id: 'glow', name: 'Soft Glow', icon: '✺' },
  { id: 'blur', name: 'Blur', icon: '◌' },
  { id: 'monoblur', name: 'Mono Blur', icon: '◑' },
  { id: 'fisheye', name: 'Fisheye', icon: '◍' },
  { id: 'colorshift', name: 'Color Shift', icon: '❖' },
  { id: 'gradient', name: 'Color Gradient', icon: '◒' },
  { id: 'leak', name: 'Light Leak', icon: '☼' },
  { id: 'prism', name: 'Light Prism', icon: '◬' },
  { id: 'flare', name: 'Beam Flare', icon: '✦' },
  { id: 'mirror', name: 'Mirror', icon: '⧓' },
  { id: 'double', name: 'Double Exposure', icon: '◐', two: 1 },
  { id: 'half', name: 'Half-Frame', icon: '⬒', two: 2 },
  // Extras
  { id: 'kaleido', extra: true, name: 'Kaleidoscope', icon: '❋' },
  { id: 'partial-red', extra: true, name: 'Partial Red', icon: '●', color: '#e2384a', hue: 0.0 },
  { id: 'partial-yellow', extra: true, name: 'Partial Yellow', icon: '●', color: '#f2c12e', hue: 0.14 },
  { id: 'partial-green', extra: true, name: 'Partial Green', icon: '●', color: '#3fae5a', hue: 0.33 },
  { id: 'partial-blue', extra: true, name: 'Partial Blue', icon: '●', color: '#3b7be0', hue: 0.6 },
  { id: 'zoomblur', extra: true, name: 'Zoom Blur', icon: '✺' },
  { id: 'tunnel', extra: true, name: 'Tunnel', icon: '◎' },
  { id: 'closeup', extra: true, name: 'Close-up', icon: '⊕' },
];

// Film styles change how the print itself is laid out.
export const STYLES = [
  { id: 'normal', name: 'Normal', icon: '▭' },
  { id: 'cinematic', name: 'Cinematic', icon: '▬' },
  { id: 'datestamp', name: 'Date Stamp', icon: '⌚' },
  { id: 'collodion', name: 'Collodion', icon: '◈' },
  { id: 'contact', name: 'Contact Sheet', icon: '▤' },
  { id: 'filmstrip', name: 'Film Strip', icon: '▥' },
];

// Shooting modes. `adj` tweaks the film parameters; `zoom` multiplies the crop.
export const MODES = [
  { id: 'auto', name: 'Auto', icon: 'A', adj: {} },
  { id: 'hikey', name: 'Hi-Key', icon: '☀', adj: { exposure: 0.5, contrast: 0.85, fade: 0.05 } },
  { id: 'party', name: 'Party', icon: '✦', adj: { temp: 0.12, saturation: 1.1 }, flash: 'on' },
  { id: 'landscape', name: 'Landscape', icon: '⛰', adj: { contrast: 1.08, saturation: 1.12, vignette: -0.05 } },
  { id: 'macro', name: 'Macro', icon: '❀', adj: { exposure: 0.15 }, zoom: 1.6 },
  { id: 'selfie', name: 'Selfie', icon: '☺', adj: { exposure: 0.3, contrast: 0.92 }, facing: 'user' },
  { id: 'bulb', name: 'Bulb', icon: '☾', adj: {} },
];

export const GELS = [
  { id: 'none', name: 'No Gel', rgb: [1, 1, 1], css: '#ffffff' },
  { id: 'red', name: 'Red', rgb: [1, 0.35, 0.38], css: '#ff5a61' },
  { id: 'orange', name: 'Orange', rgb: [1, 0.62, 0.3], css: '#ff9e4d' },
  { id: 'yellow', name: 'Yellow', rgb: [1, 0.92, 0.42], css: '#ffeb6b' },
  { id: 'green', name: 'Green', rgb: [0.5, 1, 0.55], css: '#80ff8c' },
  { id: 'blue', name: 'Blue', rgb: [0.42, 0.65, 1], css: '#6ba6ff' },
  { id: 'purple', name: 'Purple', rgb: [0.78, 0.45, 1], css: '#c773ff' },
];

// One-tap combinations.
export const BODIES = [
  { id: 'everyday', name: 'Everyday', desc: 'Point, shoot, print', set: { film: 'normal', lens: 'normal', mode: 'auto', flash: 'auto', gel: 'none', stamp: 'datetime', stampPos: 'photo', style: 'normal', frame: 'classic' } },
  { id: 'retro', name: 'Retro Analog', desc: 'LCD date & vignette', set: { film: 'retro', lens: 'vignette', mode: 'auto', flash: 'auto', gel: 'none', stamp: 'date', stampPos: 'photo', style: 'normal', frame: 'classic' } },
  { id: 'cinema', name: 'Cinema', desc: 'Letterbox & flare', set: { film: 'vivid', lens: 'flare', mode: 'auto', flash: 'off', gel: 'none', stamp: 'off', style: 'cinematic', frame: 'black' } },
  { id: 'party', name: 'Party Cam', desc: 'Flash + warm tones', set: { film: 'warm', lens: 'normal', mode: 'party', flash: 'on', gel: 'none', stamp: 'off', style: 'normal', frame: 'confetti' } },
  { id: 'selfie', name: 'Selfie Cam', desc: 'Soft glow, mirrored', set: { film: 'pale', lens: 'glow', mode: 'selfie', flash: 'auto', gel: 'none', stamp: 'off', style: 'normal', frame: 'spray' } },
  { id: 'tintype', name: 'Tintype', desc: 'Collodion wet plate', set: { film: 'mono', lens: 'vignette', mode: 'auto', flash: 'off', gel: 'none', stamp: 'off', style: 'collodion', frame: 'black' } },
  { id: 'darkroom', name: 'Darkroom', desc: 'Contact sheet', set: { film: 'normal', lens: 'normal', mode: 'auto', flash: 'auto', gel: 'none', stamp: 'off', style: 'contact', frame: 'classic' } },
  { id: 'wide', name: 'Wide Explorer', desc: 'Wide format landscapes', set: { format: 'wide', film: 'vivid', lens: 'normal', mode: 'landscape', flash: 'off', gel: 'none', stamp: 'off', style: 'normal', frame: 'classic' } },
  { id: 'lofi', name: 'Lo-Fi Toy', desc: 'Leaks, fades & fun', set: { film: 'expired', lens: 'leak', mode: 'auto', flash: 'auto', gel: 'none', stamp: 'datetime', stampPos: 'photo', style: 'normal', frame: 'kraft' } },
];

// Grip (leatherette) colours.
export const THEMES = [
  { id: 'black', name: 'Classic Black', css: '#18181b' },
  { id: 'brown', name: 'Brown', css: '#5b3b29' },
  { id: 'navy', name: 'Navy', css: '#1f2a44' },
  { id: 'blush', name: 'Blush', css: '#c98794' },
  { id: 'mint', name: 'Mint', css: '#6fae92' },
  { id: 'sky', name: 'Sky', css: '#6f9cc4' },
  { id: 'lilac', name: 'Lilac', css: '#8f7bbf' },
];

export const DEVELOP_SPEEDS = { instant: 2, quick: 8, real: 90 };

export const VIDEO_MAX_SECONDS = 8;
export const STAMP_MODES = [
  { id: 'off', name: 'Date off' },
  { id: 'date', name: 'Date' },
  { id: 'datetime', name: 'Date & time' },
];
export const STAMP_POSITIONS = [
  { id: 'photo', name: 'LCD on photo' },
  { id: 'border', name: 'On border' },
];
export const STAMP_SCALE = 0.65;
export const DEFAULT_STAMP_FORMAT = 'dmy-slash';
export const STAMP_FORMATS = [
  { id: DEFAULT_STAMP_FORMAT, name: 'DD/MM/YYYY' },
  { id: 'yy', name: "'26 12 14" },
  { id: 'ymd', name: '2026. 12. 14' },
  { id: 'dmy', name: '14. 12. 2026' },
  { id: 'mdy', name: '12. 14. 2026' },
];

export const byId = (list, id) => list.find((x) => x.id === id) || list[0];
