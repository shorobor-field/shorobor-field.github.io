// a class is a sentence with blanks. brackets mark which words belong to each aspect: a [_] who's [good at _]
export const DEFAULT = { name: '', body: "this character is a [_] who's [good at _] but [bad at _] and [likes to _].", examples: ['washed-up detective', 'reading people', 'running', 'feed stray dogs'] };
export const parts = body => body.split(/(\[[^\]]*\])/).filter(Boolean).map(s => { if (s[0] !== '[') return { text: s }; const [pre, post] = s.slice(1, -1).split('_'); return { pre, post }; });
export const blanks = body => parts(body).filter(p => p.pre != null);
export const fill = (p, word) => (p.pre + word.trim() + p.post).trim();

// ---------- the editor works on words: each blank owns a run of words [from, to] ----------
const STOP = new Set(['a', 'an', 'the', 'is', 'are', 'was', 'this', 'that', 'who', "who's", 'whos', 'but', 'and', 'or', 'has', 'have', 'with', 'also']), END = /[,.;:!?]$/, low = w => w.toLowerCase().replace('\u2019', "'").replace(/[,.;:!?]+$/, '');
export const words = text => text.replace(/[[\]]/g, '').split(/\s+/).filter(Boolean);
export function guess(ws) {
  const at = ws.map((w, i) => w.includes('_') ? i : -1).filter(i => i >= 0);
  return at.map((i, k) => {
    let a = i, b = i;
    while (a > 0 && !END.test(ws[a - 1]) && !STOP.has(low(ws[a - 1])) && !ws[a - 1].includes('_') && !(k && a - 1 <= at[k - 1])) a--;
    if (a < i && a > 0 && low(ws[a - 1]) === 'this') a++; // "this medium hears _": the medium isn't part of it
    while (b < ws.length - 1 && !END.test(ws[b]) && !STOP.has(low(ws[b + 1])) && !ws[b + 1].includes('_')) b++;
    if (k + 1 < at.length && !END.test(ws[b])) { // words between two blanks lead into the second one, unless something separates them
      const next = at[k + 1]; if (b > i && b + 1 === next) b = i;
    }
    return [a, b];
  });
}
// tap a word: outside an aspect it joins the nearest one, inside it leaves
export function toggle(ws, spans, i) {
  if (ws[i].includes('_')) return spans; const out = spans.map(s => [...s]), hit = out.findIndex(([a, b]) => i >= a && i <= b);
  if (hit >= 0) { const s = out[hit], at = ws.findIndex((w, k) => k >= s[0] && k <= s[1] && w.includes('_')); i < at ? s[0] = i + 1 : s[1] = i - 1; return out; }
  let best = -1, d = 1e9; out.forEach(([a, b], k) => { const x = i < a ? a - i : i - b; if (x < d) { d = x; best = k; } });
  if (best >= 0) { const s = out[best]; i < s[0] ? s[0] = i : s[1] = i; } return out;
}
export const build = (ws, spans) => ws.map((w, i) => { const s = spans.find(([a, b]) => i >= a && i <= b); if (!s) return w; let end = ''; if (i === s[1]) { const m = w.match(/^(.*?)([,.;:!?]*)$/); w = m[1]; end = ']' + m[2]; } return (i === s[0] ? '[' : '') + w + end; }).join(' ');
export function open(body) { const ws = [], spans = []; for (const w of body.split(/\s+/).filter(Boolean)) { if (w.includes('[')) spans.push([ws.length, ws.length]); if (w.includes(']')) spans[spans.length - 1][1] = ws.length; ws.push(w.replace(/[[\]]/g, '')); } return { ws, spans }; }

export const search = (all, q) => { const t = q.trim().toLowerCase(); return t ? all.filter(c => `${c.name} ${c.body.replace(/[[\]]/g, '')} ${c.examples.join(' ')}`.toLowerCase().includes(t)) : all; };
