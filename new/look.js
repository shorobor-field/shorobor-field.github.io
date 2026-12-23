// how a room looks: ground, accent, lettering, dice. chosen by the gm, shared by the table.
export const GROUNDS = { ink: ['#0b0b0c', '#ececea'], lamplight: ['#1b130a', '#f3e8d8'], midnight: ['#0c1122', '#e6eaf5'], moss: ['#0b1811', '#e3ede3'], wine: ['#210d14', '#f5e5e8'], black: ['#000000', '#f2f2f2'] };
export const ACCENTS = ['#e2574c', '#e6a652', '#d9cf6b', '#7fb98a', '#6fb6c4', '#93aef0', '#b794e6', '#e58ab0'];
// [headings, story, interface, google fonts query, story size, heading weight, heading scale, heading tracking]
export const FONTS = {
  modern: ['Inter', 'Inter', 'Inter', 'Inter:ital,wght@0,400;0,500;0,600;0,700;1,400', .97, 700, 1, '-.035em'],
  typewriter: ['Courier Prime', 'Courier Prime', 'Courier Prime', 'Courier+Prime:ital,wght@0,400;0,700;1,400', .97, 700, .92, '-.03em'],
  gothic: ['Grenze Gotisch', 'Alegreya', 'Alegreya Sans', 'Grenze+Gotisch:wght@500&family=Alegreya:ital,wght@0,400;0,500;0,700;1,400&family=Alegreya+Sans:wght@400;500;700', 1.08, 500, 1.22, '0'],
  scrawl: ['Rock Salt', 'Shantell Sans', 'Shantell Sans', 'Rock+Salt&family=Shantell+Sans:ital,wght,BNCE,INFM@0,400,30,100;0,600,30,100;1,400,30,100', 1, 400, .66, '-.01em'],
};
export const DICE = { bone: ['#e9e2d3', '#1c1a18'], black: ['#29292d', '#ece6d8'], red: ['#b3271f', '#fff4ea'], amber: ['#c47a2c', '#1f1208'], blue: ['#3b5a9c', '#eef3ff'], violet: ['#6a4a94', '#f4ecff'] };
export const DEFAULT = { bg: 'ink', accent: ACCENTS[1], font: 'modern', dice: 'bone' };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function clean(l) { // whatever the server hands back, only known values get used
  l = l || {}; return { bg: own(GROUNDS, l.bg) ? l.bg : DEFAULT.bg, accent: /^#[0-9a-f]{6}$/i.test(l.accent) ? l.accent : DEFAULT.accent, font: own(FONTS, l.font) ? l.font : DEFAULT.font, dice: own(DICE, l.dice) ? l.dice : DEFAULT.dice };
}
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const lum = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const mix = (a, b, t) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));

export function loadFonts(names) {
  for (const n of names) { const id = 'font-' + n.replace(' ', '-'); if (document.getElementById(id)) continue;
    const l = document.createElement('link'); l.id = id; l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${FONTS[n][3]}&display=swap`; document.head.append(l); }
}
export function apply(look) {
  const l = clean(look), [bg, fg] = GROUNDS[l.bg], f = FONTS[l.font], d = DICE[l.dice], d2 = l.dice === 'black' ? DICE.bone : DICE.black;
  let a = l.accent; for (let i = 0; i < 20 && ratio(a, bg) < 4.5; i++) a = mix(a, '#ffffff', .1); // too dark to read? lift it
  loadFonts([l.font]);
  const tail = l.font === 'modern' ? 'system-ui,sans-serif' : l.font === 'scrawl' ? '"Comic Sans MS",cursive' : l.font === 'typewriter' ? '"Courier New",monospace' : 'Georgia,serif';
  const v = { bg, fg, card: mix(bg, fg, .035), pop: mix(bg, fg, .055), line: fg + '17', line2: fg + '29', mut: mix(bg, fg, .6), dim: mix(bg, fg, .5), accent: a, on: lum(a) > .3 ? '#141210' : '#ffffff', die: d[0], pip: d[1], die2: d2[0], pip2: d2[1],
    title: `"${f[0]}",${tail}`, serif: `"${f[1]}",${tail}`, sans: `"${f[2]}",ui-sans-serif,system-ui,sans-serif`, fs: f[4], tw: f[5], ts: f[6], tl: f[7] };
  for (const k in v) document.documentElement.style.setProperty('--' + k, v[k]);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = bg;
}
