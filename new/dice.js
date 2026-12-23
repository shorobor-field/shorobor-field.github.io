// 3d dice. the server has already decided the numbers: we simulate a real throw first,
// see which side lands up, then paint the faces so that side shows the right number.
const FACES = [[1, 1], [0, 2], [2, 3], [2, -4], [0, -5], [1, -6]]; // [axis, signed value]: opposite sides add to 7
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mat = ([x, y, z, w]) => [ // columns
  [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
  [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
  [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
const norm = q => { const l = Math.hypot(...q) || 1; return q.map(v => v / l); };
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

function upAxis(q) { // which local side points up
  const m = mat(q); let best = 0, ax = 0;
  for (let i = 0; i < 3; i++) if (Math.abs(m[i][1]) > Math.abs(best)) { best = m[i][1]; ax = i; }
  return { ax, s: Math.sign(best), t: Math.abs(best), v: m[ax].map(c => c * Math.sign(best)) };
}

function attempt(n, seed, bx, bz) {
  const r = rng(seed), H = 1 / 240, I = 1 / 6, frames = [], B = [], hits = []; let step = 0;
  const knock = (b, v, d) => { if (v > 1.1 && step - (b.k ?? -99) > 9) { b.k = step; hits.push({ t: step * H, v, d }); } };
  for (let i = 0; i < n; i++) B.push({
    p: [(r() * 2 - 1) * bx * .6, 1.5 + i * .5 + r(), bz - .9 - r() * .4], q: norm([r() - .5, r() - .5, r() - .5, r() - .5]),
    v: [(r() - .5) * 7, 1 + r() * 2, -8 - r() * 6], w: [-(6 + r() * 14), (r() - .5) * 14, (r() - .5) * 14] });
  let calm = 0;
  for (let s = 0; s < 1200 && calm < 40; s++) {
    let still = true; step = s;
    for (const b of B) {
      b.v[1] -= 32 * H;
      for (let k = 0; k < 3; k++) { b.p[k] += b.v[k] * H; b.w[k] *= .9985; }
      const dq = qmul([b.w[0] * H / 2, b.w[1] * H / 2, b.w[2] * H / 2, 0], b.q);
      b.q = norm(b.q.map((c, k) => c + dq[k]));
      const m = mat(b.q);
      for (let it = 0; it < 2; it++) for (let c = 0; c < 8; c++) {
        const a = [c & 1 ? .5 : -.5, c & 2 ? .5 : -.5, c & 4 ? .5 : -.5];
        const o = [0, 1, 2].map(k => m[0][k] * a[0] + m[1][k] * a[1] + m[2][k] * a[2]);
        const x = b.p[0] + o[0], y = b.p[1] + o[1], z = b.p[2] + o[2];
        const hit = (N, pen) => {
          const wr = cross(b.w, o), rv = [b.v[0] + wr[0], b.v[1] + wr[1], b.v[2] + wr[2]], vn = dot(rv, N);
          if (it === 0) for (let k = 0; k < 3; k++) b.p[k] += N[k] * pen * .12;
          if (vn >= 0) return;
          if (it === 0) knock(b, -vn, false);
          const push = (D, j) => { const t = cross(o, D); for (let k = 0; k < 3; k++) { b.v[k] += D[k] * j; b.w[k] += t[k] * j / I; } };
          const rn = cross(o, N), jn = -(1 + (vn < -1.2 ? .38 : 0)) * vn / (1 + dot(rn, rn) / I);
          push(N, jn);
          const T = rv.map((c, k) => c - N[k] * vn), l = Math.hypot(...T);
          if (l > 1e-4) { const t = T.map(c => -c / l), rt = cross(o, t); push(t, Math.min(.32 * jn, l / (1 + dot(rt, rt) / I))); }
        };
        if (y < 0) hit([0, 1, 0], -y);
        if (x > bx) hit([-1, 0, 0], x - bx); if (x < -bx) hit([1, 0, 0], -bx - x);
        if (z > bz) hit([0, 0, -1], z - bz); if (z < -bz) hit([0, 0, 1], -bz - z);
      }
      if (Math.hypot(...b.v) > .25 || Math.hypot(...b.w) > .5) still = false;
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = B[i], b = B[j], d = b.p.map((c, k) => c - a.p[k]), l = Math.hypot(...d) || 1e-3;
      if (l < 1.3) {
        const N = d.map(c => c / l), vn = dot(b.v.map((c, k) => c - a.v[k]), N), j = (vn < 0 && knock(b, -vn, true), vn < 0 ? -.7 * vn : 0), pen = (1.3 - l) * .1;
        for (let k = 0; k < 3; k++) { a.v[k] -= N[k] * j; b.v[k] += N[k] * j; a.p[k] -= N[k] * pen; b.p[k] += N[k] * pen; }
      }
    }
    calm = still ? calm + 1 : 0;
    if (s % 4 === 0) frames.push(B.map(b => ({ p: [...b.p], q: [...b.q] })));
  }
  const ok = calm >= 40 && B.every(b => b.p[1] < .6 && upAxis(b.q).t > .97);
  for (const b of B) { // settle perfectly flat
    const u = upAxis(b.q).v, c = cross(u, [0, 1, 0]);
    b.q = norm(qmul(norm([...c, 1 + u[1]]), b.q)); b.p[1] = .5;
  }
  frames.push(B.map(b => ({ p: [...b.p], q: [...b.q] })));
  return { ok, frames, hits };
}
export function simulate(n, seed, bx, bz) {
  let r; for (let i = 0; i < 25; i++) { r = attempt(n, seed + i * 7919, bx, bz); if (r.ok) break; } return r;
}
// rotation that carries the face for `value` to the side that ended up on top
export function relabel(value, up) {
  const f = FACES.find(f => Math.abs(f[1]) === value), a = [0, 0, 0], u = [0, 0, 0];
  a[f[0]] = Math.sign(f[1]); u[up.ax] = up.s;
  const d = dot(a, u);
  if (d > .5) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  let x = cross(a, u), w = 1;
  if (d < -.5) { x = [0, 0, 0]; x[(f[0] + 1) % 3] = 1; w = 0; }
  return mat(norm([...x, w])).map(c => c.map(Math.round));
}

// sharp cubes: a cube cut by a sphere just inside its corners, so only the vertices are rounded off.
const CUT = .815, RING = Math.sqrt(CUT * CUT - .25);
const VS = `attribute vec3 a;uniform mat4 V;uniform mat3 M,R;uniform vec3 P;uniform float S;varying vec3 o,w;
void main(){o=a;w=M*(R*a)+P;if(S>1.5){w=vec3(P.x+a.x*3.4,.002,P.z+a.z*3.4);}else if(S>.5){w=vec3(w.x+w.y*.38,.004,w.z+w.y*.22);}gl_Position=V*vec4(w,1.);}`;
const FS = `precision highp float;varying vec3 o,w;uniform mat3 M,R;uniform float S,G,F;uniform vec3 C,K,E;
void near(vec2 u,vec2 c,inout float m){m=min(m,length(u-c));}
void main(){if(S>1.5){float a=1.-smoothstep(.12,.5,length(o.xz));gl_FragColor=vec4(vec3(.12,.7,.33)*a*a*.4*G,0.);return;}if(S>.5){gl_FragColor=vec4(0.,0.,0.,.4*F);return;}
vec3 d=abs(o),fn;vec2 u;float v;
if(d.x>d.y&&d.x>d.z){u=o.yz;v=o.x>0.?2.:5.;fn=vec3(sign(o.x),0.,0.);}else if(d.y>d.z){u=o.xz;v=o.y>0.?1.:6.;fn=vec3(0.,sign(o.y),0.);}else{u=o.xy;v=o.z>0.?3.:4.;fn=vec3(0.,0.,sign(o.z));}
float q=.25,m=9.;
if(mod(v,2.)>.5)near(u,vec2(0.),m);
if(v>1.5){near(u,vec2(q,q),m);near(u,vec2(-q,-q),m);}
if(v>3.5){near(u,vec2(q,-q),m);near(u,vec2(-q,q),m);}
if(v>5.5){near(u,vec2(q,0.),m);near(u,vec2(-q,0.),m);}
float p=smoothstep(.088,.076,m),corner=smoothstep(${(RING - .004).toFixed(4)},${(RING + .004).toFixed(4)},length(u));
vec3 n=normalize(M*(R*mix(fn,normalize(o),corner))),L=normalize(vec3(-.5,1.,-.15)),t=normalize(E-w);
float df=max(dot(n,L),0.),sp=pow(max(dot(n,normalize(L+t)),0.),60.);
float edge=smoothstep(.482,.497,max(abs(u.x),abs(u.y)))*(1.-corner);
vec3 b=C*(.3+.76*df)+sp*.2+edge*(.05+.1*df);
vec3 green=vec3(.17,.8,.4);
float rim=pow(1.-max(dot(n,t),0.),2.);
b=mix(b,green*(.62+.5*df)+vec3(.5,1.,.65)*(rim*.35+edge*.9)+sp*.25,min(G,1.)*.92)+green*max(G-1.,0.)*.5;
vec3 k=mix(K*(.55+.5*df),vec3(.01,.16,.07),min(G,1.));
gl_FragColor=vec4(min(mix(b,k,p),1.)*F,F);}`;

function mesh() {
  const N = 26, V = [], X = [];
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const base = V.length / 3;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const p = [0, 0, 0]; p[ax] = s * .5; p[(ax + 1) % 3] = i / N - .5; p[(ax + 2) % 3] = j / N - .5;
      const k = Math.min(1, CUT / Math.hypot(...p)); V.push(...p.map(v => v * k));
    }
    const m = N + 1;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = base + i * m + j; X.push(...(s > 0 ? [a, a + m, a + 1, a + 1, a + m, a + m + 1] : [a, a + 1, a + m, a + 1, a + m + 1, a + m])); }
  }
  return [new Float32Array(V), new Uint16Array(X)];
}

const hex = h => { h = h.trim().replace('#', ''); return [0, 2, 4].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) || 0); };
let gl, U, count, cv;
function setup(canvas) {
  if (gl && cv === canvas && !gl.isContextLost()) return true;
  cv = canvas; gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return false;
  const pr = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(sh)); return false; }
    gl.attachShader(pr, sh);
  }
  gl.linkProgram(pr); gl.useProgram(pr);
  const [v, x] = mesh(); count = x.length;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, x, gl.STATIC_DRAW);
  const at = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 12, 0);
  U = {}; for (const k of ['V', 'M', 'R', 'P', 'S', 'G', 'C', 'K', 'E', 'F']) U[k] = gl.getUniformLocation(pr, k);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return true;
}
const FOV = Math.tan(19 * Math.PI / 180), EYE = [0, 20.7, 7.4];
function view(asp) {
  const l = Math.hypot(...EYE), f = EYE.map(c => -c / l), s = [1, 0, 0], u = cross(s, f), n = 1, F = 60, t = 1 / FOV;
  const e = [-dot(s, EYE), -dot(u, EYE), dot(f, EYE)], a = (F + n) / (n - F), b = 2 * F * n / (n - F);
  const X = t / asp;
  return [s[0] * X, u[0] * t, -f[0] * a, f[0], s[1] * X, u[1] * t, -f[1] * a, f[1], s[2] * X, u[2] * t, -f[2] * a, f[2], e[0] * X, e[1] * t, e[2] * a + b, -e[2]];
}

// groups: [{rolls:[..], seed}]. resolves when the dice have landed; the canvas fades on its own.
let running = 0, stage;
const css = k => getComputedStyle(document.documentElement).getPropertyValue(k);
function tallies(groups, at) { // the running count, one per roller, sitting above their dice
  stage.querySelectorAll('.tally').forEach(e => e.remove());
  return groups.map((g, i) => { const e = document.createElement('div'); e.className = 'tally'; const n = document.createElement('b'); if (g.name) { const s = document.createElement('span'); s.textContent = g.name; s.style.color = g.color || ''; e.append(s); } e.append(n); e.style.left = at[i][0] + 'px'; e.style.top = at[i][1] + 'px'; stage.append(e); return { e, n }; });
}
// plain: just show off the dice, nothing lights up and they all fade away.
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function throwDice(canvas, groups, { speed = 1, plain = false, sound } = {}) {
  if (canvas.parentElement.id !== 'stage') { stage = document.createElement('div'); stage.id = 'stage'; canvas.replaceWith(stage); stage.append(canvas); }
  if (!setup(canvas)) return Promise.resolve();
  if (stage.showPopover) try { stage.popover = 'manual'; if (stage.matches(':popover-open')) stage.hidePopover(); stage.showPopover(); } catch {} // stay above open dialogs
  const id = ++running, dpr = Math.min(devicePixelRatio || 1, 2), W = canvas.clientWidth, Hh = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = Hh * dpr; gl.viewport(0, 0, canvas.width, canvas.height);
  const asp = W / Hh, half = FOV * Math.hypot(...EYE), bx = Math.max(1.6, Math.min(6, half * asp * .9)), bz = 3.7;
  const vals = groups.flatMap((g, i) => g.rolls.map(v => ({ v, i }))).slice(0, 14);
  const { frames, hits } = simulate(vals.length, groups[0].seed | 0, bx, bz), last = frames[frames.length - 1];
  const R = vals.map((d, i) => relabel(d.v, upAxis(last[i].q)).flat());
  const col = k => hex(css(k));
  const body = [col('--die'), col('--die2')], ink = [col('--pip'), col('--pip2')];
  gl.uniformMatrix4fv(U.V, false, view(asp)); gl.uniform3fv(U.E, EYE);
  // evens slide into line, then get counted: each lifts a little and comes down hard, lighting up as it lands
  const pull = {}, beats = [], spots = [], lit = j => !plain && vals[j].v % 2 === 0, clamp = v => Math.max(0, Math.min(1, v));
  const end = (frames.length - 1) / 60, total = groups.reduce((s, g) => s + Math.max(1, g.rolls.filter(v => v % 2 === 0).length), 0), step = Math.max(.24, Math.min(.36, 2.6 / total));
  let clock = 1.3;
  if (!plain) groups.forEach((_, g) => {
    const E = vals.map((d, j) => j).filter(j => vals[j].i === g && lit(j)), gap = 1.3, cols = Math.max(1, Math.min(E.length, Math.floor(bx * 2 / gap))), rows = Math.max(1, Math.ceil(E.length / cols));
    const mean = k => E.reduce((s, j) => s + last[j].p[k], 0) / (E.length || 1), lim = (v, m) => Math.max(-m, Math.min(m, v));
    const duel = groups.length > 1, cx = duel ? 0 : lim(mean(0), Math.max(0, bx - Math.max(cols, 2) * gap / 2)), cz = duel ? (g ? 2.4 : -1.7) : lim(mean(2), Math.max(0, bz - rows * gap / 2 - .8));
    spots.push([cx, cz - rows * gap / 2 - .75]);
    E.sort((a, b) => last[a].p[2] - last[b].p[2]);
    if (g) clock += .3;
    for (let r = 0; r < rows; r++) { const row = E.slice(r * cols, (r + 1) * cols).sort((a, b) => last[a].p[0] - last[b].p[0]);
      row.forEach((j, c) => {
        const h = mat(last[j].q).find(a => Math.abs(a[1]) < .5), an = Math.atan2(h[2], h[0]), off = an - Math.round(an / (Math.PI / 2)) * Math.PI / 2;
        pull[j] = { p: [cx + (c - (row.length - 1) / 2) * gap, .5, cz + (r - (rows - 1) / 2) * gap], q: norm(qmul([0, Math.sin(off / 2), 0, Math.cos(off / 2)], last[j].q)), hit: clock };
        beats.push({ g, t: clock, n: beats.filter(b => b.g === g).length + 1 }); clock += step;
      }); }
    if (!E.length) { beats.push({ g, t: clock, n: 0 }); clock += step; }
  });
  const over = plain ? .6 : clock - step + .7, V = view(asp);
  const px = ([x, z]) => { const y = .5, w = V[3] * x + V[7] * y + V[11] * z + V[15]; return [((V[0] * x + V[4] * y + V[8] * z + V[12]) / w * .5 + .5) * W, (.5 - (V[1] * x + V[5] * y + V[9] * z + V[13]) / w * .5) * Hh]; };
  const marks = tallies(plain ? [] : groups, spots.map(px));
  stage.classList.toggle('dim', !plain); stage.classList.add('on');
  sound?.({ hits, land: end, beats, speed });
  return new Promise(done => {
    const t0 = performance.now(); let told = false;
    (function tick(now) {
      if (id !== running) { if (!told) done(); return; }
      const t = Math.max(0, (now - t0) / 1000 * speed), k = Math.min(t * 60, frames.length - 1), i = Math.floor(k), fr = frames[i], nx = frames[Math.min(i + 1, frames.length - 1)], m = k - i;
      const after = t - end, fade = 1 - clamp((after - (plain ? .7 : .25)) / .45), s = clamp((after - .55) / .5), slide = s * s * (3 - 2 * s);
      const lamp = j => { const h = after - pull[j].hit; return h < 0 ? 0 : 1 + .7 * Math.exp(-h * 9); };
      const lift = j => { const h = after - pull[j].hit + .2; return h <= 0 || h >= .2 ? 0 : h < .13 ? .42 * Math.sin(h / .13 * Math.PI / 2) : .42 * (1 - ((h - .13) / .07) ** 2); };
      marks.forEach((m, g) => { const b = beats.filter(b => b.g === g && b.t <= after).pop(); m.e.classList.toggle('on', !!b); if (b) m.n.textContent = b.n; });
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const pose = fr.map((d, j) => { const g = after > 0 && pull[j]; return g ? { p: d.p.map((c, a) => c + (g.p[a] - c) * slide + (a === 1 ? lift(j) : 0)), q: norm(d.q.map((c, a) => c + (g.q[a] - c) * slide)) }
        : { p: d.p.map((c, a) => c + (nx[j].p[a] - c) * m), q: norm(d.q.map((c, a) => c + (nx[j].q[a] - c) * m)) }; });
      if (!plain && after > 0) { // light spilling on the table
        gl.disable(gl.DEPTH_TEST); gl.uniform1f(U.S, 2); gl.uniform1f(U.F, 1);
        pose.forEach((d, j) => { if (!lit(j) || !lamp(j)) return; gl.uniform1f(U.G, lamp(j)); gl.uniform3fv(U.P, d.p); gl.uniformMatrix3fv(U.M, false, mat(d.q).flat()); gl.uniformMatrix3fv(U.R, false, I3); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0); });
        gl.enable(gl.DEPTH_TEST);
      }
      for (const pass of [0, 1]) pose.forEach((d, j) => {
        const g = vals[j].i % 2, odd = !lit(j), F = odd ? fade : 1; if (F <= 0) return;
        gl.uniform1f(U.S, pass ? 0 : 1); gl.uniform1f(U.F, F); gl.uniform3fv(U.P, d.p); gl.uniformMatrix3fv(U.M, false, mat(d.q).flat()); gl.uniformMatrix3fv(U.R, false, R[j]);
        gl.uniform3fv(U.C, body[g]); gl.uniform3fv(U.K, ink[g]); gl.uniform1f(U.G, odd || after <= 0 ? 0 : lamp(j));
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      });
      if (after > over && !told) { told = true; done(); }
      if (after > over + .5) stage.classList.remove('on');
      if (after < over + 1.1) requestAnimationFrame(tick); else { marks.forEach(m => m.e.remove()); try { stage.hidePopover?.(); } catch {} }
    })(t0);
  });
}
export const _test = { upAxis, mat };
