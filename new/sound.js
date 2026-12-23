// every sound is made on the spot, no audio files. browsers only allow sound after the first tap.
let ctx, bus, on = true, noise;
export const setSound = v => { on = v; };
function ready() {
  if (!on) return null;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C(); const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -16; squash.ratio.value = 5;
    bus = ctx.createGain(); bus.gain.value = .7; bus.connect(squash).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * .3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx.state === 'running' ? ctx : null;
}
export function unlock() { if (on && (ready(), ctx) && ctx.state !== 'running') ctx.resume().catch(() => {}); }
function tone(t, f, len, vol, type = 'sine', to = f) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(bus); o.start(t); o.stop(t + len + .02);
}
function hiss(t, f, q, len, vol) {
  const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b).connect(g).connect(bus); s.start(t, Math.random() * .2, len + .02);
}
const r = (a, b) => a + Math.random() * (b - a);
// one knock: a hard click, the ring of the plastic, and the table answering underneath
function clack(t, power, dieOnDie) {
  const v = Math.min(1, power / 11) ** 1.3, k = dieOnDie ? 1.35 : 1;
  hiss(t, r(2600, 4200) * k, 1.2, .016 + v * .012, .5 * v + .03);
  tone(t, r(1250, 1900) * k, .03 + v * .02, .16 * v, 'triangle');
  if (!dieOnDie) { tone(t, r(150, 210), .07 + v * .05, .42 * v, 'sine', 90); hiss(t, 420, .9, .05, .22 * v); }
}
// called when a throw starts. knocks land exactly when the dice do. then the count: one low, heavy knock per even, each a touch heavier.
export function dice({ hits, land, beats, speed }) {
  if (!ready()) return; const t0 = ctx.currentTime + .02;
  for (const h of hits) clack(t0 + h.t / speed, h.v, h.d);
  for (const b of beats) { const t = t0 + (land + b.t) / speed, w = b.n ? Math.min(1, .62 + b.n * .08) : .22;
    tone(t, 128, .2, .62 * w, 'sine', 58); tone(t, 236, .06, .2 * w, 'triangle', 150); hiss(t, 620, .8, .045, .34 * w); if (b.n) hiss(t, 2300, 1.4, .014, .22 * w); }
}
const thud = (t, v, f = 150) => { tone(t, f, .11, .4 * v, 'sine', f * .55); hiss(t, 700, .9, .03, .2 * v); };
const ui = {
  tick: t => hiss(t, 2200, 1.6, .01, .035),
  out: t => thud(t, .22, 190),
  in: t => thud(t, .3, 165),
  scene: t => { tone(t, 73, 2.2, .3); tone(t, 110, 1.8, .1); },
  call: t => { thud(t, .8); thud(t + .2, .8); },
  turn: t => { thud(t, .7, 175); thud(t + .13, .95, 130); },
  no: t => thud(t, .5, 95),
};
export function play(k) { if (ready()) ui[k](ctx.currentTime + .005); }
