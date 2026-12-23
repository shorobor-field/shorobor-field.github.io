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
// called when a throw starts. knocks land exactly when the dice do, then each even counts itself in, one rising note at a time.
export function dice({ hits, land, evens, speed }) {
  if (!ready()) return; const t0 = ctx.currentTime + .02, scale = [0, 2, 4, 7, 9, 12, 14, 16];
  for (const h of hits) clack(t0 + h.t / speed, h.v, h.d);
  let t = t0 + (land + .3) / speed;
  evens.forEach((n, g) => { for (let i = 0; i < n; i++, t += .085) { const f = (g ? 330 : 440) * 2 ** (scale[Math.min(i, 7)] / 12); tone(t, f, .34, .13); tone(t, f * 2.76, .09, .035); } t += .16; });
}
const ui = {
  tick: t => { hiss(t, 3200, 2, .012, .05); },
  out: t => { tone(t, 420, .09, .09, 'sine', 640); },
  in: t => { tone(t, 620, .11, .07); tone(t + .07, 830, .13, .055); },
  scene: t => { tone(t, 98, 1.6, .2); tone(t, 147, 1.4, .09); tone(t + .05, 294, 1.1, .03); },
  call: t => { hiss(t, 900, 3, .05, .2); tone(t, 220, .14, .2); hiss(t + .16, 900, 3, .05, .2); tone(t + .16, 220, .2, .2); },
  turn: t => { [523, 659, 988].forEach((f, i) => tone(t + i * .09, f, .3, .09)); },
  no: t => { tone(t, 180, .14, .16, 'triangle', 120); },
};
export function play(k) { if (ready()) ui[k](ctx.currentTime + .005); }
