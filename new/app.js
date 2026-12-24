import { throwDice } from './dice.js';
import { API, KEY } from './config.js';
import * as Look from './look.js';
import * as Sound from './sound.js';
import * as C from './classes.js';
import { V, FILES } from './version.js';

const $ = s => document.querySelector(s), app = $('#app');
const LEVELS = ['', 'easy', 'tricky', 'hard', 'heroic', 'legendary', 'impossible'];
const HUES = ['#d8a48f', '#a9b98a', '#8fb7c9', '#c3a5cf', '#d6bd7a', '#8fc2ad'];
const phone = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)');
const store = { get: k => { try { return localStorage.getItem('1d1:' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('1d1:' + k) : localStorage.setItem('1d1:' + k, v); } catch {} } };
// games this device has been in, so the front page can list them
const games = { all: () => { try { return JSON.parse(store.get('games')) || {}; } catch { return {}; } }, put: (code, g) => { const a = games.all(); if (g) a[code] = g; else delete a[code]; store.set('games', JSON.stringify(a)); } };
Sound.setSound(store.get('sound') !== '0');
for (const e of ['pointerdown', 'keydown']) addEventListener(e, Sound.unlock, true);
addEventListener('click', e => { if (e.target.closest?.('button:not(.send)')) Sound.play('tick'); }, true);

// ---------- tiny dom helper. text only ever goes in as text ----------
function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  if (t === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
}
const icon = d => { const w = h('span'); w.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return w.firstChild; };
const I = { down: 'M12 5v14M6 13l6 6 6-6', drop: 'M7 10l5 5 5-5', tick: 'M5 12.5l4.5 4.5L19 7.5', sheet: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 7h3', more: 'M4 7h16M4 12h16M4 17h16', x: 'M6 6l12 12M18 6L6 18' };
const pips = (cur, max) => h('span.pips', { role: 'img', 'aria-label': `${cur} of ${max} dice` }, Array.from({ length: max }, (_, i) => h(i < cur ? 'i.f' : 'i')));
const hue = s => HUES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
const PIP = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = v => h(v % 2 ? 'span.d' : 'span.d.e', { role: 'img', 'aria-label': String(v) }, Array.from({ length: 9 }, (_, i) => h(PIP[v].includes(i) ? 'i.o' : 'i')));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const rich = t => t.split(/(\*[^*\n]+\*)/).map(p => /^\*.+\*$/.test(p) ? h('em', null, p.slice(1, -1)) : p);
let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3200); }

async function rpc(fn, args = {}) {
  let r;
  try { r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); }
  catch { throw new Error('no connection'); }
  const t = await r.text(), j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(j?.message || 'something broke');
  return j;
}
const act = (fn, args) => rpc(fn, { p_token: S.token, ...args });
const go = f => { let on = false; return async e => { e?.preventDefault?.(); if (on) return; on = true; const b = e?.currentTarget?.tagName === 'BUTTON' ? e.currentTarget : null; if (b) b.disabled = true; try { await f(e); } catch (x) { Sound.play('no'); toast(x.message); } finally { on = false; if (b) b.disabled = false; } }; };

const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
function day(t) { const d = new Date(t), n = new Date(), k = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return k === 0 ? 'today' : k === 1 ? 'yesterday' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase(); }
Look.apply({});

// ---------- the door ----------
let S = null;
function enter(j) { store.set('t:' + j.code, j.token); store.set('last', j.code); if (location.hash.slice(1) === j.code) route(); else location.hash = j.code; }
let greeted = false;
const reads = c => ({ game: +store.get(`read:${c}:game`) || 0, table: +store.get(`read:${c}:table`) || 0 });
// asks how every game on this device is doing. one that doesn't come back was deleted
async function glance() {
  const codes = Object.keys(games.all()).filter(c => store.get('t:' + c)); if (!codes.length) return;
  const r = await rpc('glance', { p_games: codes.map(c => ({ token: store.get('t:' + c), ...reads(c) })) }), all = games.all();
  for (const c of codes) { const g = r.find(x => x.code === c); if (!g) { games.put(c, null); store.set('t:' + c, null); } else games.put(c, { ...all[c], name: g.name, me: g.me, gm: g.gm, scene: g.scene, adventure: g.adventure, closed: g.closed, wait: g.wait, fresh: g.new }); }
  badge();
}
// the dot on the app icon: on while any game is waiting for you
function badge() { try { Object.values(games.all()).some(g => g.wait) ? navigator.setAppBadge?.().catch(() => {}) : navigator.clearAppBadge?.().catch(() => {}); } catch {} }
function gameRow([c, g]) {
  const draft = store.get(`draft:${c}:game`) || store.get(`draft:${c}:table`), bits = [g.wait && 'your turn', g.fresh > 0 && (g.fresh > 99 ? '99+ new' : g.fresh + ' new')].filter(Boolean);
  return h('button', { onclick: () => location.hash = c }, h('b', null, g.name, g.wait && h('span.dot', { 'aria-hidden': 'true' })), h('span', null, bits.length ? bits.join(', ') : g.closed ? `adventure ${g.adventure} is over` : g.scene ? `adventure ${g.adventure || 1}, ${g.scene}` : g.gm ? 'you run this one' : `you're ${g.me}`), draft && h('span', null, 'not sent yet: ' + draft));
}
function home() {
  Look.apply({});
  const link = h('input.in', { placeholder: 'invite link or recovery code', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'room link or recovery code' });
  const mineAll = () => Object.entries(games.all()).filter(([c]) => store.get('t:' + c)).sort((a, b) => !!b[1].wait - !!a[1].wait || b[1].at - a[1].at), list = mineAll(), rows = h('div.games', null, list.map(gameRow));
  app.replaceChildren(h('main.door.home', null, h('div', null,
    h('h1', null, '1d1'),
    list.length > 0 && h('section', null, h('h2', null, 'your games'), rows),
    h('button.btn.pri.lg', { onclick: newGame }, 'new game'),
    h('form.join', { onsubmit: go(async e => { const v = link.value.trim().split('#').pop().toLowerCase(); if (!v) return; if (v.includes('-')) enter(await rpc('restore', { p_code: v })); else location.hash = v; }) }, link, h('button.btn.lg', { type: 'submit' }, 'join')), list.length > 0 && h('button.quiet.sm', { onclick: () => { const c = mineAll()[0]?.[0]; if (c) shelf(store.get('t:' + c)); } }, 'classes'))));
  const look = async () => { if (S || !rows.isConnected || document.visibilityState !== 'visible') return; try { await glance(); } catch { return; } if (rows.isConnected) { const l = mineAll(); if (!l.length) return home(); rows.replaceChildren(...l.map(gameRow)); } };
  if (list.length) { look(); clearInterval(home.t); home.t = setInterval(look, 30000); home.look = look; }
  if (!greeted && !calm.matches) { greeted = true; setTimeout(() => !S && throwDice($('#dice'), [{ rolls: [1], seed: Math.random() * 1e6 | 0 }], { plain: true }), 250); }
}
// the shared classes, opened from the front page by anyone
function shelf(token) {
  let all = null, q = ''; const out = h('div.classes'), find = h('input.in', { type: 'search', placeholder: 'search classes', 'aria-label': 'search classes', autocapitalize: 'off', oninput: () => { q = find.value; list(); } });
  const list = () => { if (!all) { find.hidden = true; out.replaceChildren(h('p.mut', null, 'looking')); return; } find.hidden = all.length < 7; const L = C.search(all, q); out.replaceChildren(...L.map(c => h('button', { onclick: () => classEdit(c, '', token, load) }, h('b', null, c.name), h('p', null, sentence(c.body)))), !L.length ? h('p.mut', null, q ? 'nothing like that yet.' : 'none yet. a class is a sentence with blanks that players fill in.') : ''); };
  const load = async () => { try { all = await rpc('class_library', { p_token: token }); } catch (e) { toast(e.message); all = all || []; } list(); };
  list(); box('classes', () => [h('p.mut', null, 'shared by every game.'), find, out, h('button.btn.lg', { onclick: () => classEdit(null, q, token, load) }, 'new class')]); load();
}
function newGame() {
  const look = { ...Look.DEFAULT }, room = h('input.in', { placeholder: 'name of the game', maxLength: 60, autocomplete: 'off', 'aria-label': 'name of the game', oninput: () => title.textContent = room.value || 'the first scene' }), name = h('input.in', { placeholder: 'your name', maxLength: 30, autocomplete: 'off', required: true, 'aria-label': 'your name' });
  const title = h('h2', null, 'the first scene');
  app.replaceChildren(h('main.door', null, h('div', null, h('h1', null, 'new game'),
    h('form', { onsubmit: go(async () => enter(await rpc('create_room', { p_room: room.value, p_name: name.value, p_look: look }))) }, room, name, h('p.mut.sm', null, 'you\'ll be the gm.'),
      h('div.sample', null, title, h('p', null, 'Rain comes down sideways. Somewhere behind the shutters, somebody is counting money.')),
      lookPicker(look), h('button.btn.pri.lg', { type: 'submit' }, 'start'), h('button.btn.ghost', { onclick: home }, 'back')))));
}
function lookPicker(l) {
  Look.loadFonts(Object.keys(Look.FONTS)); const root = h('div.look');
  const set = (k, v) => () => { l[k] = v; Look.apply(l); draw(); };
  function draw() {
    const custom = !Look.ACCENTS.includes(l.accent), pick = h('input', { type: 'color', value: l.accent, 'aria-label': 'any colour', oninput: () => { l.accent = pick.value; Look.apply(l); }, onchange: draw });
    root.replaceChildren(
      h('section', null, h('h3', null, 'background'), h('div.sw', null, Object.entries(Look.GROUNDS).map(([k, v]) => h('button', { 'aria-label': k, title: k, style: 'background:' + v[0], 'aria-pressed': String(l.bg === k), onclick: set('bg', k) })))),
      h('section', null, h('h3', null, 'accent'), h('div.sw', null, Look.ACCENTS.map((c, i) => h('button', { 'aria-label': 'accent ' + (i + 1), style: 'background:' + c, 'aria-pressed': String(l.accent === c), onclick: set('accent', c) })), h('label', { title: 'any colour', 'aria-pressed': String(custom), style: custom ? 'background:' + l.accent : '' }, custom ? '' : '+', pick))),
      h('section', null, h('h3', null, 'font'), h('div.fonts', null, Object.entries(Look.FONTS).map(([k, f]) => h('button', { style: `font-family:"${f[0]}",serif`, 'aria-pressed': String(l.font === k), onclick: set('font', k) }, k)))),
      h('section', null, h('h3', null, 'dice, tap to roll one'), h('div.sw', null, Object.entries(Look.DICE).map(([k, d]) => h('button.die', { 'aria-label': k + ' dice', title: k, style: `background:${d[0]};--p:${d[1]}`, 'aria-pressed': String(l.dice === k), onclick: () => { set('dice', k)(); throwDice($('#dice'), [{ rolls: [1 + Math.random() * 6 | 0], seed: Math.random() * 1e6 | 0 }], { plain: true, sound: Sound.dice }); } })))));
  }
  draw(); return root;
}
async function join(code) {
  let r; try { r = await rpc('room_peek', { p_code: code }); } catch (e) { toast(e.message); }
  if (!r) { store.set('last', null); history.replaceState(null, '', location.pathname + location.search); home(); games.put(code, null); toast('that game doesn\'t exist anymore'); return; }
  Look.apply({});
  const name = h('input.in', { placeholder: 'your name', maxLength: 30, autocomplete: 'off', required: true, 'aria-label': 'your name' });
  const rec = h('input.in', { placeholder: 'recovery code', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'recovery code' });
  app.replaceChildren(h('main.door', null, h('div', null, h('h1', null, r.name),
    h('form', { onsubmit: go(async e => { e.preventDefault(); enter(await rpc('join_room', { p_code: code, p_name: name.value })); }) }, name, h('button.btn.pri.lg', { type: 'submit' }, 'sit down')),
    h('hr'), h('form', { onsubmit: go(async e => { e.preventDefault(); enter(await rpc('restore', { p_code: rec.value })); }) }, h('p.mut.sm', null, 'been here on another device?'), rec, h('button.btn', { type: 'submit' }, 'come back in')))));
  name.focus();
}

// ---------- state and sync ----------
function route() {
  clearInterval(home.t);
  S?.close(); S = null; document.querySelectorAll('dialog').forEach(d => d.remove());
  const code = location.hash.slice(1).toLowerCase();
  if (!code) { const last = store.get('last'); if (last && store.get('t:' + last)) { location.replace('#' + last); return; } return home(); }
  const token = store.get('t:' + code);
  if (!token) return join(code);
  store.set('last', code); open(code, token);
}
addEventListener('hashchange', route);

function open(code, token) {
  const s = S = { code, token, rev: 0, msgs: new Map(), tab: 'game', typing: { game: new Map(), table: new Map() }, whisper: null, opened: new Set(), low: 0, line: {}, unfold: new Set(), away: true, pend: kept(code), ui: {}, timers: [], more: true };
  let busy = null, again = false;
  s.sync = () => { if (busy) { again = true; return busy; } return busy = (async () => { try { do { again = false; await pull(); } while (again && S === s); } finally { busy = null; } })(); };
  async function pull() {
    let r;
    try { r = await rpc('sync', { p_token: token, p_since: s.rev, p_active: document.visibilityState === 'visible' }); }
    catch (e) { if (e.message === 'signed out') { store.set('t:' + code, null); if (S === s) route(); } else if (!s.me) { app.replaceChildren(h('main.door', null, h('div', null, h('p', null, 'can\'t reach the table.'), h('button.btn', { onclick: route }, 'try again')))); } return; }
    if (S !== s || !r.messages) return;
    const first = !s.me, top = Math.max(0, ...s.msgs.keys());
    const rolls = first ? [] : r.messages.filter(m => ['roll', 'clash', 'grow'].includes(m.kind) && !m.deleted && m.id > top);
    if (first) buildRoom();
    if (rolls.length && document.visibilityState === 'visible' && !calm.matches) {
      const z = rolls[rolls.length - 1]; s.rolling = z.kind === 'clash' ? `${z.data.a.name} and ${z.data.d.name} are rolling` : z.speaker + ' is rolling'; drawTyping();
      await throwDice($('#dice'), rolls.flatMap(m => m.kind === 'clash' ? [m.data.a, m.data.d] : [{ ...m.data, name: m.speaker }]).slice(-2).map((d, i, a) => ({ rolls: d.rolls, seed: d.seed, name: a.length > 1 ? d.name : '', color: hue(d.name) })), { sound: Sound.dice });
      s.rolling = null; if (S !== s) return;
    }
    s.rev = r.rev; s.fresh = new Set(first ? [] : r.messages.filter(m => m.id > top).map(m => m.id));
    for (const m of r.messages) m.deleted ? s.msgs.delete(m.id) : s.msgs.set(m.id, m);
    for (const m of r.messages) for (const k of ['game', 'table']) s.typing[k].delete(m.member_id);
    if (first) { s.more = r.more; s.low = r.low; }
    if (s.pend.length) { const got = new Set(r.messages.map(m => m.key).filter(Boolean)); if (s.pend.some(p => got.has(p.key))) { s.pend = s.pend.filter(p => !got.has(p.key)); keep(s); } }
    Object.assign(s, { me: r.me, room: r.room, members: r.members, chars: r.characters });
    const lk = JSON.stringify(r.room.look); if (lk !== s.lk) { s.lk = lk; Look.apply(r.room.look); }
    if (first) { s.speak = store.get('speak:' + code); s.mode = store.get('mode:' + code); if (!['say', 'do', ...(r.me.gm ? ['narrate'] : [])].includes(s.mode)) s.mode = r.me.gm ? 'narrate' : 'say'; socket(); }
    const g = games.all()[code]; games.put(code, { name: r.room.name, me: r.me.name, gm: r.me.gm, at: first ? Date.now() : g?.at || Date.now(), scene: r.room.scene, adventure: r.room.adventure, closed: r.room.closed, wait: r.me.wait }); badge();
    if (!first) hear(r.messages.filter(m => m.id > top && !m.deleted && m.member_id !== r.me.id && m.kind !== 'grow'), s.lastMove); s.lastMove = myMove()?.id;
    draw(first); if (first) s.away = document.visibilityState !== 'visible';
  }
  function socket() {
    if (S !== s) return;
    const ws = s.ws = new WebSocket(`${API.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`), topic = 'realtime:' + s.room.topic;
    let ref = 1, beat;
    const tx = (event, payload, t = topic) => ws.readyState === 1 && ws.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref), join_ref: '1' }));
    ws.onopen = () => { tx('phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } }); beat = setInterval(() => tx('heartbeat', {}, 'phoenix'), 25000); s.sync(); };
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.event !== 'broadcast') return; const p = m.payload; if (p.event === 'poke') s.sync(); if (p.event === 'typing') seen(p.payload); };
    ws.onclose = () => { clearInterval(beat); if (S === s) s.timers.push(setTimeout(socket, 2500)); };
    s.tell = ch => tx('broadcast', { type: 'broadcast', event: 'typing', payload: { id: s.me.id, ch } });
  }
  function seen(p) { if (!p || !s.typing[p.ch] || p.id === s.me.id || !s.members.some(m => m.id === p.id)) return; s.typing[p.ch].set(p.id, Date.now()); drawTyping(); setTimeout(drawTyping, 4200); }
  s.seen = seen;
  const iv = setInterval(() => document.visibilityState === 'visible' && s.sync(), 20000), vis = () => { if (document.visibilityState === 'visible') s.sync().then(() => { if (S === s && s.me) { s.away = false; markRead(); } }); else { s.away = true; if (s.me) rpc('sync', { p_token: token, p_since: s.rev, p_active: false }).catch(() => {}); } };
  document.addEventListener('visibilitychange', vis);
  s.close = () => { clearInterval(iv); s.timers.forEach(clearTimeout); document.removeEventListener('visibilitychange', vis); s.ws?.close(); };
  app.replaceChildren(); s.sync();
}
// one sound per update, the most important one
function hear(news, was) {
  const up = myMove()?.id; if (up && up !== was) return Sound.play('turn');
  const k = new Set(news.map(m => m.kind)); if (k.has('scene')) Sound.play('scene'); else if (k.has('end')) Sound.play('scene'); else if (k.has('call')) Sound.play('call'); else if (['say', 'do', 'narrate', 'attack'].some(x => k.has(x))) Sound.play('in');
}
const notify = id => { if (id) fetch(`${API}/functions/v1/push`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, id }) }).catch(() => {}); };

// ---------- the room ----------
const mine = () => S.chars.filter(c => S.me.gm || c.owner === S.me.id);
// null means the gm is narrating
const speaker = () => S.me.gm && S.mode === 'narrate' ? null : mine().find(c => c.id === S.speak) || (S.me.gm ? null : mine()[0]) || null;
const wideNow = () => innerWidth >= 900;
const wide = () => wideNow();

function buildRoom() {
  const u = S.ui; u.name = h('b'); u.scene = h('span'); u.jump = h('button.t', { onclick: scenesBox, 'aria-label': 'scenes' }, u.name, u.scene); u.tabs = {}; u.panes = {};
  const tab = (k, t) => u.tabs[k] = h('button', { role: 'tab', onclick: () => slide(k) }, t);
  u.track = h('div.panes', { onscroll: () => { if (wide() || !S.me) return; const k = u.track.scrollLeft > u.track.clientWidth / 2 ? 'table' : 'game'; if (k !== S.tab) { S.tab = k; drawTabs(); markRead(); if (!phone) return; const a = document.activeElement; if (a?.tagName === 'TEXTAREA' && !S.ui.panes[k].root.contains(a)) a.blur(); } } }, pane('game'), pane('table'));
  app.replaceChildren(h('div.room', null,
    h('header.top', null, u.jump, h('button.ic', { onclick: () => sheet(), 'aria-label': 'character sheets', title: 'sheets' }, icon(I.sheet)), h('button.ic', { onclick: menu, 'aria-label': 'menu', title: 'menu' }, icon(I.more))),
    h('div.tabs', { role: 'tablist' }, tab('game', 'in-game'), tab('table', 'table talk')),
    u.track));
  new ResizeObserver(() => { if (!wide()) u.track.scrollLeft = S?.tab === 'table' ? u.track.clientWidth : 0; }).observe(u.track);
}
const slide = (k, now) => { const t = S.ui.track; if (wide()) return; t.scrollTo({ left: k === 'table' ? t.clientWidth : 0, behavior: now || calm.matches ? 'instant' : 'smooth' }); };
function pane(k) {
  const p = {}, game = k === 'game';
  p.log = h('div'); p.scroll = h('div.log', null, p.log); p.typing = h('div.typing', { 'aria-live': 'polite' });
  p.ta = h('textarea', { rows: 1, maxLength: 4000, enterKeyHint: phone ? 'enter' : 'send', 'aria-label': game ? 'speak in-game' : 'table talk',
    value: store.get(`draft:${S.code}:${k}`) || '', oninput: () => { p.send.disabled = !p.ta.value.trim(); if (!p.editing) draft(k, p.ta.value); if (p.ta.value.trim() && !(k === 'table' && S.whisper) && Date.now() - (p.told || 0) > 2500) { p.told = Date.now(); S.tell?.(k); } },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !phone && !e.isComposing) { e.preventDefault(); send(k); } } });
  p.send = h('button.send', { disabled: !p.ta.value.trim(), onpointerdown: e => e.preventDefault(), onclick: () => send(k) }, 'send');
  p.as = h('button.chip', { onclick: game ? () => S.me.gm ? pickSpeaker() : create() : pickWhisper }); p.fight = h('div'); p.edit = h('div');
  p.mode = game && h('div.sd', { onpointerdown: e => e.preventDefault() }); p.pre = h('span.pre', { hidden: true }); p.move = h('div'); p.with = h('div'); p.miss = 0;
  p.jump = h('button.jump', { hidden: true, onclick: () => { p.scroll.scrollTo({ top: p.scroll.scrollHeight, behavior: calm.matches ? 'instant' : 'smooth' }); } });
  // the name sits inside the box but isn't part of the text, so it can't be deleted. the first line is indented to clear it.
  new ResizeObserver(() => { p.ta.style.textIndent = p.pre.hidden ? '' : p.pre.offsetWidth + 6 + 'px'; }).observe(p.pre);
  p.root = h(`section.pane.${k}`, { 'aria-label': game ? 'in-game' : 'table talk' }, h('div.phead', null, game ? 'in-game' : 'table talk'), p.scroll, h('div.jumps', null, p.jump), p.typing, game && p.fight,
    h('div.comp', null, h('div.box', null, p.edit, p.move, h('div.field', null, p.pre, p.ta), p.with, h('div.row', null, p.mode, p.as, p.gm = game && h('button.chip', { onclick: gmBox, hidden: true }, 'gm'), h('span.grow'), p.send))));
  p.pin = true; p.scroll.addEventListener('scroll', () => { if (p.scroll.clientHeight === p.tall) p.pin = near(p); p.tall = p.scroll.clientHeight; drawJump(k); }, { passive: true });
  new ResizeObserver(() => { p.tall = p.scroll.clientHeight; if (p.pin) p.scroll.scrollTop = p.scroll.scrollHeight; if (S?.me) drawJump(k); }).observe(p.scroll);
  return S.ui.panes[k] = p, p.root;
}
const near = p => p.scroll.scrollHeight - p.scroll.scrollTop - p.scroll.clientHeight < 140;
const bottom = k => { const p = S.ui.panes[k]; p.scroll.scrollTop = p.scroll.scrollHeight; };
const inPane = (m, k) => m.channel === k && m.id >= S.low;
const draft = (k, v) => store.set(`draft:${S.code}:${k}`, v.trim() ? v : null);
const watching = k => document.visibilityState === 'visible' && (wide() || S.tab === k);
// scrolled up: a way back down, and how much you've missed
function drawJump(k) {
  const p = S.ui.panes[k], low = near(p); if (low) p.miss = 0;
  const t = low ? '' : p.miss ? `${p.miss} new` : 'latest'; if (p.jt !== t) { p.jt = t; p.jump.hidden = !t; p.jump.replaceChildren(t, icon(I.down)); p.jump.setAttribute('aria-label', t === 'latest' ? 'jump to the latest' : t + ', jump down'); }
  if (low) fadeLine(k);
}
// the line that marks where you stopped reading. it goes once you've caught up and had a moment to see it, or when you speak.
function fadeLine(k, now) {
  const l = S.line[k]; if (!l || l.off || (!now && (l.t || !watching(k)))) return;
  const s = S, off = () => { l.off = true; l.el.classList.add('off'); }; if (now) return off();
  l.t = setTimeout(() => { l.t = 0; if (S === s && s.line[k] === l && near(s.ui.panes[k]) && watching(k)) off(); }, 3500);
}
function setLine(k, list) {
  if (S.line[k] && !S.line[k].off) return false; if (watching(k) && !S.away) return false;
  const last = store.get(`read:${S.code}:${k}`); if (last == null) return false;
  const un = list.filter(m => m.id > +last && m.member_id !== S.me.id && !['system', 'grow'].includes(m.kind)); if (!un.length || (S.line[k] && S.line[k].id === un[0].id)) return false;
  S.line[k] = { id: un[0].id, n: un.length, el: h('div.newline', { role: 'separator', 'aria-label': 'new since you left' }) }; return true;
}
// ---------- adventures. finished ones fold into a line at the top of the story ----------
const ends = () => [...S.msgs.values()].filter(m => m.kind === 'end').sort((a, b) => a.id - b.id);
const short = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }).toLowerCase();
const span = m => { const a = short(m.data.from), b = short(m.created_at); return a === b ? b : `${a} to ${b}`; };
async function reach(id) { while (S.more && S.low > id) await more(); }
async function unfold(m, on) { if (on) { await reach(m.data.first); S.unfold.add(m.data.n); } else S.unfold.delete(m.data.n); S.fresh = new Set(); draw(); }
const growable = m => m.data.chars.some(u => { const c = S.chars.find(c => c.id === u.char && c.owner === S.me.id); return c && u.aspects.some(a => !grown(m, u.char, a.id) && (c.aspects.find(x => x.id === a.id)?.rating || 6) < 6); });
const grown = (m, c, a) => [...S.msgs.values()].find(x => x.kind === 'grow' && x.data.end === m.id && x.data.char === c && x.data.aid === a);
function endCard(m, isNew) {
  const d = m.data, last = ends().at(-1)?.id === m.id, facts = [d.scenes && plural(d.scenes, 'scene'), d.rolls && plural(d.rolls, 'roll'), d.fights && plural(d.fights, 'fight')].filter(Boolean).join(', ');
  return h('div.m.end' + isNew, { 'data-id': m.id }, h('div.fin', null, `adventure ${d.n} ends`), h('p.mut', null, [span(m), facts, d.out.length && `${d.out.join(' and ')} went down`].filter(Boolean).join('. ') + '.'),
    d.chars.length > 0 && h('div.growth', null, last && h('p.mut.sm', null, 'roll what you used. if every die is even, it grows by one.'), d.chars.map(u => {
      const c = S.chars.find(x => x.id === u.char), me = c?.owner === S.me.id;
      return h('section', null, h('b', { style: `color:${hue(u.name)}` }, u.name), u.aspects.map(a => {
        const g = grown(m, u.char, a.id), now = c?.aspects.find(x => x.id === a.id), n = now?.rating ?? a.rating;
        return h('div.ar', null, h('span.x', null, a.text, g && h('span.dice', null, g.data.rolls.map(die))),
          g ? h(g.data.grew ? 'b.good' : 'span.mut', null, g.data.grew ? `grows to ${g.data.to}` : `stays at ${g.data.to}`)
            : n >= 6 ? h('span.mut', null, 'can\'t go higher') : me && last && now ? h('button.btn', { onclick: go(async () => { await act('grow', { p_char: c.id, p_aspect: a.id }); await S.sync(); }) }, 'roll', pips(n, n)) : pips(n, n));
      }));
    })),
    last && S.room.closed && (S.me.gm ? h('button.btn.pri', { onclick: sceneBox }, `start adventure ${d.n + 1}`) : h('p.mut.sm', null, 'the next one starts when the gm sets a scene.')));
}
function scenesBox() {
  const all = [...S.msgs.values()].filter(m => m.kind === 'scene' || m.kind === 'end').sort((a, b) => a.id - b.id), G = [[]]; for (const m of all) m.kind === 'end' ? (G.at(-1).end = m, G.push([])) : G.at(-1).push(m);
  const part = G.filter(g => g.length); if (!part.length) return;
  const jump = (m, end) => go(async () => { b.close(); if (end && folded(end)) S.unfold.add(end.data.n); await reach(m.id); S.fresh = new Set(); draw(); slide('game', true); const p = S.ui.panes.game, e = p.log.querySelector(`[data-id="${m.id}"]`); if (e) { p.pin = false; p.scroll.scrollTop += e.getBoundingClientRect().top - p.scroll.getBoundingClientRect().top - 16; } });
  const b = box('scenes', () => part.reverse().map(g => h('section', null, (part.length > 1 || g.end) && h('h3', null, `adventure ${g.end ? g.end.data.n : S.room.adventure}`), h('div.list', null, g.map(m => h('button', { onclick: jump(m, g.end) }, m.body))))));
}
const folded = m => !(S.room.closed && ends().at(-1)?.id === m.id);

function draw(first) {
  const u = S.ui, shutNow = S.room.closed; u.name.textContent = S.room.name; u.scene.replaceChildren(shutNow ? `adventure ${S.room.adventure} is over` : S.room.scene, S.room.scene ? icon(I.drop) : ''); document.title = S.room.scene || S.room.name;
  const all = [...S.msgs.values()].sort((a, b) => a.id - b.id);
  for (const k of ['game', 'table']) {
    const p = u.panes[k], list = all.filter(m => inPane(m, k)), stick = first || near(p) || all.some(m => S.fresh.has(m.id) && m.channel === k && m.member_id === S.me.id && m.kind !== 'grow'), lined = setLine(k, list), line = S.line[k];
    if (!stick) p.miss += list.filter(m => S.fresh.has(m.id) && m.member_id !== S.me.id && !['system', 'grow'].includes(m.kind)).length;
    let prev = null, from = 0, put = false; const out = [];
    const run = L => { for (const m of L) {
      if (k === 'table' && (!prev || day(prev.created_at) !== day(m.created_at))) { out.push(h('div.day', null, day(m.created_at))); prev = null; }
      if (line && !put && m.id >= line.id) { put = true; out.push(line.el); prev = null; }
      const e = m.kind === 'grow' ? null : m.kind === 'end' ? endCard(m, S.fresh.has(m.id) ? '.new' : '') : msg(m, prev, k); if (e) { if (m.kind === 'scene') e.dataset.id = m.id; out.push(e); prev = m; }
    } };
    if (k === 'game') for (const m of ends()) {
      if (!folded(m)) break; const on = S.unfold.has(m.data.n), lo = from; from = m.id + 1;
      out.push(h('button.fold', { 'aria-expanded': String(on), onclick: go(() => unfold(m, !on)) }, h('b', null, `adventure ${m.data.n}`), h('span', null, span(m)), icon(I.drop)));
      if (on) { run(list.filter(x => x.id >= lo && x.id < from)); prev = null; } else if (ends().at(-1) === m && growable(m)) out.push(endCard(m, ''));
    }
    if (S.more && S.low > from) out.push(h('button.btn.ghost.early', { onclick: go(() => older(k)) }, 'earlier'));
    const rest = list.filter(m => m.id >= from); run(rest);
    if (!list.length && !S.pend.some(x => x.k === k)) out.push(empty(k));
    for (const x of S.pend) if (x.k === k) { out.push(pending(x, prev)); prev = x; }
    const top = p.scroll.scrollTop, was = k === 'game' && !first && !calm.matches ? new Map([...p.log.querySelectorAll('[data-big]')].map(e => [e.dataset.big, e])) : new Map();
    const before = new Map([...was].map(([i, e]) => [i, e.offsetHeight]));
    p.log.replaceChildren(...out); for (const [i, e] of was) shrink(p.log.querySelector(`[data-past="${i}"]`), e, before.get(i));
    if (stick) { bottom(k); p.pin = true; if (lined && put) { const gap = line.el.getBoundingClientRect().top - p.scroll.getBoundingClientRect().top; if (gap < 60) { p.scroll.scrollTop += gap - 90; p.miss = line.n; p.pin = false; } } } else p.scroll.scrollTop = top;
  }
  drawSpeaker(); drawWhisper(); drawFight(); drawTabs(); drawTyping(); markRead(); drawJump('game'); drawJump('table');
  if (S.sheetOpen) S.sheetOpen();
}
// ---------- your own messages show up right away and wait here until they've gone through ----------
function kept(code) { try { return (JSON.parse(store.get('pend:' + code)) || []).map(p => ({ ...p, bad: true })); } catch { return []; } }
const keep = s => store.set('pend:' + s.code, s.pend.length ? JSON.stringify(s.pend) : null);
function pending(x, prev) {
  const e = msg({ id: 0, kind: x.kind, channel: x.k, speaker: x.speaker, body: x.args.p_body, data: x.to ? { to: x.to } : {}, member_id: S.me.id, created_at: x.at, pend: true }, prev, x.k); e.classList.add('pend'); if (x.bad) e.classList.add('stuck');
  if (x.bad) e.append(h('div.retry', null, h('button', { onclick: () => post(x) }, 'didn\'t send, tap to retry'), h('button.mut', { onclick: () => { S.pend = S.pend.filter(p => p !== x); keep(S); S.fresh = new Set(); draw(); } }, 'remove')));
  return e;
}
function post(x) {
  const s = S; x.bad = false; keep(s); s.fresh = new Set(); draw();
  return s.out = (s.out || Promise.resolve()).then(async () => {
    try { const id = await rpc('say', { p_token: s.token, ...x.args, p_key: x.key }); if (S === s) notify(id); await s.sync(); if (S === s && s.pend.includes(x)) { s.pend = s.pend.filter(p => p !== x); keep(s); s.fresh = new Set(); draw(); } }
    catch (e) { x.bad = true; if (e.message !== 'no connection' && S === s) toast(e.message); if (S === s) { s.fresh = new Set(); draw(); Sound.play('no'); } }
  });
}
// a result that just stopped being the latest thing folds down into its one line version
function shrink(el, old, from) {
  if (!el) return; const to = el.offsetHeight, o = { duration: 520, easing: 'cubic-bezier(.3,0,.1,1)' }; if (Math.abs(from - to) < 4) return;
  const g = old.cloneNode(true); g.classList.add('ghost-card'); g.classList.remove('new', 'bloom', 'blot', 'mine'); g.removeAttribute('data-big'); el.append(g); el.style.overflow = 'hidden';
  for (const c of el.children) if (c !== g) c.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], o);
  g.animate([{ opacity: 1 }, { opacity: 0, offset: .6 }, { opacity: 0 }], o);
  el.animate([{ height: from + 'px' }, { height: to + 'px' }], o).onfinish = () => { g.remove(); el.style.overflow = ''; };
}
const latest = m => { let last = 0; for (const x of S.msgs.values()) if (x.channel === 'game' && x.id > last) last = x.id; return m.id === last; };
const flip = m => () => { if (Date.now() - heldAt < 700) return; S.opened.has(m.id) ? S.opened.delete(m.id) : S.opened.add(m.id); S.fresh = new Set(); draw(); };
function prefix(p, name, says) {
  p.pre.hidden = !name; p.pre.replaceChildren(...(name ? [h('span', { style: `color:${hue(name)}` }, name), says ? ' says' : ''] : [])); p.ta.style.textIndent = name ? p.pre.offsetWidth + 6 + 'px' : '';
}
// whose move is it, and is it mine? the gm moves for npcs and their own characters, not for players.
const mover = () => { const f = S.room.fight; return !f || f.over ? null : f.phase === 'defend' ? f.atk.target : f.turn; };
const myMove = () => { const id = mover(); return id && S.chars.find(c => c.id === id && c.owner === S.me.id) || null; };
const foes = (f, id) => { const me = f.fighters.find(x => x.char === id), up = f.fighters.filter(x => !x.out && x.char !== id), other = up.filter(x => x.npc !== me.npc); return [...other, ...up.filter(x => !other.includes(x))]; };
function fighting() { // the chatbox turns into the attack or defend box when it's your move
  const c = myMove(); if (!c) return null; const f = S.room.fight, key = [f.round, f.turn, f.phase].join();
  if (S.pick?.key !== key) { const fs = foes(f, c.id), opp = fs.filter(x => x.npc !== c.npc); S.pick = { key, on: true, aspect: null, target: f.phase === 'attack' && (opp.length === 1 || fs.length === 1) ? fs[0].char : null }; }
  if (plain(c)) S.pick.aspect = c.aspects[0].id;
  return { c, f, defend: f.phase === 'defend', ...S.pick };
}
function drawSpeaker() {
  const p = S.ui.panes.game, m = fighting(), on = m?.on, c = on ? m.c : speaker(), gm = S.me.gm;
  p.gm.hidden = !gm; p.mode.hidden = !gm && !c && !m; p.as.hidden = on || (gm ? !c : !!c);
  p.as.replaceChildren(h('span', null, c ? 'as ' + c.name : 'make a character'));
  const now = on ? 'move' : c ? S.mode : 'narrate', mode = v => { S.mode = v; store.set('mode:' + S.code, v); };
  const set = v => () => {
    if (v === 'move') S.pick.on = true;
    else if (gm && v !== 'narrate' && !mine().some(x => x.id === S.speak)) return mine().length ? pickSpeaker(v) : npcBox(); // nobody picked to speak as yet
    else { if (m) S.pick.on = false; mode(!gm && !m && now === v ? (v === 'do' ? 'say' : 'do') : v); }
    drawSpeaker();
  };
  const seg = (v, t, cls = '') => h('button' + cls + (now === v ? '.on' : ''), { 'aria-pressed': String(now === v), onclick: set(v) }, t);
  p.mode.replaceChildren(...(gm ? ['narrate', 'say', 'do'] : ['say', 'do']).map(v => seg(v, v)), m ? seg('move', m.defend ? 'defend' : 'attack', '.atk') : '');
  const over = S.room.closed; p.ta.disabled = over || (!gm && !c); if (over) p.mode.hidden = p.as.hidden = true; p.send.hidden = over;
  if (!p.editing) { prefix(p, over ? '' : c?.name, !on && S.mode === 'say'); p.send.textContent = on ? (m.defend ? 'defend' : 'attack') : 'send'; }
  p.ta.placeholder = on ? (m.defend ? 'does what about it?' : 'does what?') : c ? (S.mode === 'do' ? 'does what?' : '') : gm ? 'what happens?' : 'you need a character first';
  if (over) p.ta.placeholder = 'between adventures';
  p.move.replaceChildren(...(on ? [h('div.move', null, m.defend ? [h('div', null, h('b', { style: `color:${hue(m.f.atk.name)}` }, m.f.atk.name), ` is coming at ${m.c.name}`, m.f.atk.aspect !== m.f.atk.name && [' with ', asp(m.f.atk.aspect)])]
    : [h('div', null, foes(m.f, m.c.id).length > 1 ? 'who do you go for?' : ['going for ', h('b', null, foes(m.f, m.c.id)[0].name)]), foes(m.f, m.c.id).length > 1 && h('div.pick.sm', null, foes(m.f, m.c.id).map(x => h('button', { 'aria-pressed': String(m.target === x.char), onclick: () => { S.pick.target = x.char; drawSpeaker(); } }, x.name)))].filter(Boolean))] : []));
  p.with.replaceChildren(...(on && !plain(m.c) ? [h('div.with', null, h('div.pick', { role: 'group', 'aria-label': 'using' }, m.c.aspects.map(a => h('button', { disabled: a.cur < 1, 'aria-pressed': String(m.aspect === a.id), onpointerdown: e => e.preventDefault(), onclick: () => { S.pick.aspect = a.id; drawSpeaker(); } }, a.text, pips(a.cur, a.rating)))))] : []));
}
function empty(k) {
  if (k === 'table') return h('div.empty', null, 'out of character stuff goes here.', S.members.length < 2 && h('button.btn', { onclick: invite }, 'copy invite link'));
  if (S.me.gm) return h('div.empty', null, 'nothing has happened yet.', h('button.btn', { onclick: sceneBox }, 'set the first scene'));
  return h('div.empty', null, mine().length ? 'waiting for the story to start.' : 'you need a character.', !mine().length && h('button.btn', { onclick: () => create() }, 'make one'));
}
async function more() { const r = await act('older', { p_before: S.low }); if (r.length < 100) S.more = false; r.forEach(m => S.msgs.set(m.id, m)); if (r.length) S.low = Math.min(...r.map(m => m.id)); }
async function older(k) { const p = S.ui.panes[k], hgt = p.scroll.scrollHeight - p.scroll.scrollTop; await more(); S.fresh = new Set(); draw(); p.scroll.scrollTop = p.scroll.scrollHeight - hgt; }
// spoken lines get their quote marks here, so nobody has to type them
const quoted = t => ['\u201c', ...rich(t.trim().replace(/^["\u201c]([^"\u201c\u201d]*)["\u201d]$/, '$1')), '\u201d'];
const asp = t => h('em.aspect', null, t);
const plain = c => c.aspects.length === 1 && c.aspects[0].text === c.name; // an npc that's just a name and some dice
const marked = (line, ...names) => { for (const n of names) { const i = n ? line.indexOf(n) : -1; if (i > 0) return [line.slice(0, i), asp(n), line.slice(i + n.length)]; } return [line]; };
const attempt = d => S.msgs.get(d.call)?.body || '';
const nameTag = (name, id, tag = 'span.who') => { const c = S.chars.find(c => id ? c.id === id : c.name === name), see = e => { if (Date.now() - heldAt < 700) return; e.stopPropagation(); sheet(c.id); };
  return h(tag + (c ? '.tap' : ''), { style: `color:${hue(name)}`, ...(c && { role: 'button', tabIndex: 0, title: 'open sheet', onclick: see, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); see(e); } } }) }, name); };
function msg(m, prev, k) {
  const isNew = S.fresh.has(m.id) ? '.new' : '', d = m.data;
  const can = !m.pend && (m.member_id === S.me.id || (S.me.gm && !m.visible_to)) && (!['roll', 'attack', 'clash'].includes(m.kind) || S.me.gm || m.member_id === S.me.id);
  const tap = can ? hold(m) : {}, dots = can && h('button.mm', { 'aria-label': 'edit or delete', onclick: e => { e.stopPropagation(); msgMenu(m, e.currentTarget.parentNode); } }, '···'), time = k === 'table' && h('time', { dateTime: m.created_at }, clock(m.created_at));
  const cls = can ? '.mine' : '';
  if (m.kind === 'system') return h('div.m.sys' + isNew, null, time, m.body);
  if (m.kind === 'fight') return h(`div.m.sys.${d.event}${isNew}`, null, m.body);
  if (m.kind === 'scene') return h('div.m.scene' + isNew + cls, tap, m.body, dots);
  if (m.kind === 'narrate') return h('div.m.narrate' + isNew + cls, tap, h('span.b', null, rich(m.body)), dots);
  if (m.kind === 'do') return h('div.m.do' + isNew + cls, tap, nameTag(m.speaker, d.char), ' ', h('span.b', null, rich(m.body)), m.edited && h('small', null, 'edited'), dots);
  if (m.kind === 'attack') return h('div.m.do' + isNew + cls, tap, nameTag(m.speaker, d.char), ' ', h('span.b', null, rich(m.body)), h('div.used', null, h('span', null, 'against ' + d.target, d.aspect !== m.speaker && [', ', asp(d.aspect)]), pips(d.dice, d.dice)), dots);
  const pairs = x => [x.good.length > 0 && h('div.good', null, `${x.name ? x.name + ', ' : ''}pair of ${x.good.join('s, ')}s: something good happens`), x.bad.length > 0 && h('div.badt', null, `${x.name ? x.name + ', ' : ''}pair of ${x.bad.join('s, ')}s: something bad happens`)];
  const pairLine = x => [...x.good.map(v => `${x.name ? x.name + '\'s ' : ''}pair of ${v}s, something good`), ...x.bad.map(v => `${x.name ? x.name + '\'s ' : ''}pair of ${v}s, something bad`)];
  const big = latest(m) || S.opened.has(m.id), mark = big ? { 'data-big': m.id } : { 'data-past': m.id }, fold = !latest(m) && S.opened.has(m.id) ? { ...tap, ...mark, onclick: flip(m) } : { ...tap, ...mark };
  if (m.kind === 'clash' && !big) return h('div.m.do' + isNew + cls, fold, nameTag(m.speaker, d.char), ' ', h('span.b', null, rich(m.body)), h('button.line.out', { 'aria-expanded': 'false', onclick: flip(m) }, h('span.what', null, d.lines.map((l, i) => [i ? '. ' : '', ...marked(l, d.d.aspect === d.d.name ? '' : d.d.aspect, d.a.aspect === d.a.name ? '' : d.a.aspect)])), h('span.how', null, [`${d.a.name} ${plural(d.a.evens, 'even')}, ${d.d.name} ${d.d.evens}`, ...pairLine(d.a), ...pairLine(d.d)].join('. ') + '.')), dots);
  if (m.kind === 'clash') return h('div.m.do' + isNew + cls, fold, nameTag(m.speaker, d.char), ' ', h('span.b', null, rich(m.body)), d.d.aspect !== m.speaker && h('div.used', null, asp(d.d.aspect)),
    h('div.card.clash', null, h('div.vs', null, [[d.a, d.d], [d.d, d.a]].map(([x, y]) => h('div' + (x.evens < y.evens ? '.lost' : ''), null, nameTag(x.name, null, 'b'), h('span.asp', null, x.aspect === x.name ? '' : x.aspect), h('strong', null, x.evens), h('span.n', null, x.evens === 1 ? 'even' : 'evens'), h('div.dice', null, x.rolls.map(die))))),
      h('div.end', null, d.lines.map(l => h('div', null, l))), [d.a, d.d].flatMap(pairs)), dots);
  if (m.kind === 'call' && !callOpen(m) && [...S.msgs.values()].some(x => x.kind === 'roll' && x.data.call === m.id)) return h('div.m.gone', { 'data-past': m.id }); // the roll itself says what it was for
  if (m.kind === 'call' && !callOpen(m)) return h('div.m.past' + isNew + cls, { ...tap, 'data-past': m.id }, h('span.line', null, `roll called${m.body ? ': ' + m.body : ''}. ${LEVELS[d.difficulty]}, needs ${plural(d.difficulty, 'even')}${d.names ? ', for ' + d.names.join(', ') : ''}.`), dots);
  if (m.kind === 'call') return h('div.m.card.call' + isNew + cls, { ...tap, 'data-big': m.id }, h('div', null, h('div.big', null, m.body || 'roll for it'), h('div.mut', null, `${LEVELS[d.difficulty]}, needs ${plural(d.difficulty, 'even')}`, d.names ? `, for ${d.names.join(', ')}` : '')), callPart(m), dots);
  if (m.kind === 'roll' && !big) return h('div.m.past' + isNew + cls, fold, h('button.line.out', { 'aria-expanded': 'false', onclick: flip(m) },
    h('span.what', null, attempt(d) || `${m.speaker}'s roll`), h('b' + (d.success == null ? '' : d.success ? '.good' : '.badt'), null, d.success == null ? plural(d.evens, 'even') : d.success ? 'success' : 'failure'),
    h('span.how', null, nameTag(m.speaker, d.char, 'span'), d.aspect !== m.speaker && [', ', d.aspect ? asp(d.aspect) : plural(d.rolls.length, 'die').replace('dies', 'dice')], '. ' + [d.difficulty ? `${plural(d.evens, 'even')}, needed ${d.difficulty}` : plural(d.evens, 'even'), ...pairLine({ good: d.good, bad: d.bad })].join('. ') + '.')), dots);
  if (m.kind === 'roll') {
    const fx = isNew ? (d.good.length ? '.bloom' : d.bad.length ? '.blot' : '.new') : '', need = d.difficulty;
    return h('div.m.card.roll' + fx + cls, fold,
      h('div.hd', null, nameTag(m.speaker, d.char, 'b'), h('span.asp', null, d.aspect === m.speaker ? '' : d.aspect || plural(d.rolls.length, 'die').replace('dies', 'dice'))),
      attempt(d) && h('div.try', null, attempt(d)),
      h('div.res', null, h('span.big' + (d.success == null ? '' : d.success ? '.good' : '.badt'), null, d.success == null ? plural(d.evens, 'even') : d.success ? 'success' : 'failure')),
      need && h('div.mut', null, `${plural(d.evens, 'even')}, ${LEVELS[need]} needs ${need}`),
      h('div.dice', null, d.rolls.map(die)), pairs({ good: d.good, bad: d.bad }), dots);
  }
  const cont = prev && prev.kind === 'say' && prev.speaker === m.speaker && !d.to === !prev.data.to && d.to === prev.data.to && new Date(m.created_at) - new Date(prev.created_at) < 3e5;
  const quiet = d.to && (m.pend || m.member_id === S.me.id ? 'quietly, to ' + d.to : 'quietly, to you');
  return h('div.m.say' + (cont ? '' : '.first') + isNew + cls + (d.to ? '.wh' : ''), tap, time, !cont && h('div.said', null, k === 'game' ? nameTag(m.speaker, d.char) : h('span.who', { style: `color:${hue(m.speaker)}` }, m.speaker), k === 'game' && h('small', null, 'says'), quiet && h('small', null, quiet)), h('span.b', null, k === 'game' ? quoted(m.body) : rich(m.body)), m.edited && h('small', null, 'edited'), dots);
}
const answered = (m, c) => [...S.msgs.values()].some(x => x.kind === 'roll' && x.data.call === m.id && x.data.char === c.id);
// a call stays big while somebody can still answer it
const callOpen = m => [...S.msgs.values()].some(x => x.id > m.id && x.kind === 'end') ? false : m.data.for ? S.chars.some(c => m.data.for.includes(c.id) && !answered(m, c)) || (S.me.gm ? false : latest(m)) : latest(m) || ![...S.msgs.values()].some(x => x.id > m.id && (['scene', 'call'].includes(x.kind) || x.data.event === 'start'));
function callPart(m) { // the only way to roll outside a fight. named calls are for those people, open ones are for anyone who wants it
  const f = m.data.for; if (!f && [...S.msgs.values()].some(x => x.id > m.id && (['scene', 'call'].includes(x.kind) || x.data.event === 'start'))) return null; // the moment has passed
  const all = S.chars.filter(c => f?.includes(c.id) && !answered(m, c));
  const me = f ? all.filter(c => c.owner === S.me.id) : S.me.gm ? [] : [speaker()].filter(c => c && !answered(m, c)), wait = all.filter(c => !me.includes(c));
  if (!f && !S.me.gm && !speaker()) return h('div', null, h('button.btn', { onclick: () => create() }, 'make a character first'));
  return [me.map(c => h('div.ask', null, me.length > 1 && h('b', null, c.name), h('div.pick', { role: 'group', 'aria-label': 'roll with' }, c.aspects.map(a => h('button', { disabled: a.cur < 1, onclick: go(async () => { notify(await act('roll', { p_char: c.id, p_aspect: a.id, p_call: m.id })); await S.sync(); }) }, a.text, pips(a.cur, a.rating)))))),
    wait.length > 0 && h('div.mut.sm', null, 'waiting on ' + wait.map(c => c.name).join(', '))];
}
// press and hold on a phone, right click or the dots on a laptop
function hold(m) {
  let t, x, y, el; const stop = () => { clearTimeout(t); el?.classList.remove('held'); };
  return { onpointerdown: e => { if (e.pointerType === 'mouse' || e.target.closest('button')) return; el = e.currentTarget; x = e.clientX; y = e.clientY; const n = el; el.classList.add('held'); t = setTimeout(() => { stop(); msgMenu(m, n); }, 430); },
    onpointermove: e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) stop(); }, onpointerup: stop, onpointercancel: stop, oncontextmenu: e => { e.preventDefault(); stop(); msgMenu(m, e.currentTarget); } };
}
let shut = null, heldAt = 0;
function msgMenu(m, near) {
  heldAt = Date.now(); shut?.(); const own = m.member_id === S.me.id && ['say', 'do', 'narrate', 'scene', 'attack', 'clash'].includes(m.kind), r = near.getBoundingClientRect();
  const del = h('button.badt', { onclick: go(async () => { if (!del.sure) { del.sure = true; del.textContent = 'sure?'; return; } shut(); await act('delete_message', { p_id: m.id }); S.sync(); }) }, 'delete');
  const e = h('div.menu', { role: 'menu' }, m.body && h('button', { onclick: () => { shut(); copy(m.body); } }, 'copy'), own && h('button', { onclick: () => { shut(); startEdit(m); } }, 'edit'), del);
  document.body.append(e); const b = e.getBoundingClientRect(); e.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, r.left)) + 'px'; e.style.top = (r.top - b.height - 6 > 60 ? r.top - b.height - 6 : Math.min(innerHeight - b.height - 8, r.bottom + 6)) + 'px';
  const out = x => { if (!e.contains(x.target)) shut(); }, esc = x => x.key === 'Escape' && shut(), born = Date.now(), scr = () => Date.now() - born > 250 && shut();
  shut = () => { e.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', esc); removeEventListener('scroll', scr, true); shut = null; };
  setTimeout(() => { if (!shut) return; addEventListener('pointerdown', out, true); addEventListener('keydown', esc); addEventListener('scroll', scr, true); }, 0);
}
function startEdit(m) {
  const p = S.ui.panes[m.channel]; if (!p.editing) p.draft = p.ta.value; p.editing = m; p.ta.value = m.body; p.send.disabled = false; p.send.textContent = 'save'; prefix(p, ['say', 'do', 'attack', 'clash'].includes(m.kind) && m.channel === 'game' ? m.speaker : '', m.kind === 'say');
  p.edit.replaceChildren(h('div.editing', null, 'editing', h('button.chip', { onclick: () => stopEdit(p) }, 'cancel'))); p.ta.focus();
}
function stopEdit(p) { p.editing = null; p.edit.replaceChildren(); p.send.textContent = 'send'; p.ta.value = p.draft || ''; p.send.disabled = !p.ta.value.trim(); if (p === S.ui.panes.game) drawSpeaker(); }
function drawTabs() {
  for (const k of ['game', 'table']) {
    const on = S.tab === k, b = S.ui.tabs[k], last = +store.get(`read:${S.code}:${k}`) || 0;
    b.setAttribute('aria-selected', on); S.ui.panes[k].root.classList.toggle('cur', on);
    const un = !on && [...S.msgs.values()].some(m => m.channel === k && m.id > last && m.member_id !== S.me.id && !['system', 'grow'].includes(m.kind));
    b.replaceChildren(k === 'game' ? 'in-game' : 'table talk', un ? h('span.dot', { role: 'img', 'aria-label': 'unread' }) : '');
  }
}
function markRead() { if (!S?.me || document.visibilityState !== 'visible') return; for (const k of wide() ? ['game', 'table'] : [S.tab]) { const ids = [...S.msgs.values()].filter(m => m.channel === k).map(m => m.id); if (ids.length) store.set(`read:${S.code}:${k}`, Math.max(...ids)); } }
function drawTyping() {
  if (!S?.me) return;
  for (const k of ['game', 'table']) {
    const n = [...S.typing[k]].filter(([, t]) => Date.now() - t < 4000).map(([i]) => S.members.find(m => m.id === i)?.name).filter(Boolean);
    const who = k === 'game' && S.rolling ? S.rolling : n.length ? `${n.slice(0, 3).join(', ')} ${n.length > 1 ? 'are' : 'is'} typing` : '', p = S.ui.panes[k];
    if (p.who !== who) { p.who = who; p.typing.replaceChildren(...(who ? [who, h('span.dots', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))] : [])); }
  }
}
async function send(k) {
  const p = S.ui.panes[k], raw = p.ta.value, t = raw.trim(); if (!t || p.busy) return;
  const c = speaker(); let q;
  if (p.editing) { const m = p.editing; p.busy = true; try { await act('edit_message', { p_id: m.id, p_body: t }); stopEdit(p); await S.sync(); } catch (e) { toast(e.message); } finally { p.busy = false; } return; }
  const mv = k === 'game' && !/^\//.test(t) && fighting();
  if (mv?.on) {
    if (!mv.defend && !mv.target) return toast('who are you going for?'); if (!mv.aspect) return toast('pick an aspect');
    q = () => act('fight_act', { p_char: mv.c.id, p_aspect: mv.aspect, p_text: t, p_target: mv.target });
  }
  if (q);
  else if (/^\/scene\s/i.test(t)) q = { kind: 'scene', args: { p_channel: 'game', p_kind: 'scene', p_body: t.slice(7).trim() } };
  else if (/^\/narrate\s/i.test(t)) q = { kind: 'narrate', args: { p_channel: 'game', p_kind: 'narrate', p_body: t.slice(9).trim() } };
  else if (k === 'table') q = { kind: 'say', speaker: S.me.name, to: S.members.find(m => m.id === S.whisper)?.name, args: { p_channel: k, p_kind: 'say', p_body: t, p_to: S.whisper } };
  else q = { kind: c ? S.mode : 'narrate', speaker: c?.name || S.me.name, args: { p_channel: k, p_kind: c ? S.mode : 'narrate', p_body: t, p_char: c?.id } };
  p.ta.value = ''; p.send.disabled = true; draft(k, ''); Sound.play('out'); fadeLine(k, true); p.pin = true;
  // what you say shows up at once and goes out in order. moves in a fight wait for the server, since they change the fight
  if (!mv?.on) { const x = { k, ...q, args: Object.fromEntries(Object.entries(q.args).filter(([, v]) => v != null)), key: crypto.randomUUID(), at: new Date().toISOString() }; S.pend.push(x); const r = post(x); bottom(k); return r; }
  p.queue = (p.queue || Promise.resolve()).then(async () => { try { notify(await q()); S?.sync(); } catch (e) { if (!p.ta.value) { p.ta.value = raw; p.send.disabled = false; draft(k, raw); } toast(e.message); } });
  return p.queue;
}

// ---------- dialogs ----------
function box(title, build, onclose) {
  const d = h('dialog', { 'aria-label': typeof title === 'function' ? 'character sheet' : title, onclick: e => { if (e.target === d) d.close(); }, onclose: () => { d.remove(); onclose?.(); } }), body = h('div.dl');
  const close = () => d.open && d.close(), draw = () => body.replaceChildren(h('div.dh', null, h('h2', null, typeof title === 'function' ? title() : title), h('button.ic', { onclick: close, 'aria-label': 'close' }, icon(I.x))), ...[build({ close, draw })].flat(9).filter(Boolean));
  draw(); d.append(body); document.body.append(d); d.showModal(); return { close, draw };
}
// destructive buttons ask for a second tap instead of a browser popup
const twice = (cls, label, f) => { let armed = 0; const b = h('button.btn.bad' + cls, { onclick: e => { if (Date.now() - armed > 3500) { armed = Date.now(); b.textContent = 'tap again to ' + label; setTimeout(() => b.textContent = label, 3500); return; } armed = 0; return run(e); } }, label), run = go(f); return b; };
const toggle = (t, on, f) => h('button.tg', { role: 'switch', 'aria-checked': String(!!on), onclick: go(f) }, t, h('i'));
function pickSpeaker(mode) { // gm only
  box('speak as', ({ close }) => [
    h('div.list', null, mine().map(c => h('button' + (S.speak === c.id ? '.on' : ''), { onclick: () => { S.speak = c.id; store.set('speak:' + S.code, c.id); if (typeof mode === 'string') { S.mode = mode; store.set('mode:' + S.code, mode); if (S.pick) S.pick.on = false; } close(); drawSpeaker(); S.ui.panes.game.ta.focus(); } }, c.name, c.npc && h('span.mut.sm', null, 'npc')))),
    h('button.btn', { onclick: () => { close(); npcBox(); } }, 'new npc')]);
}
function pickWhisper() {
  box('talk to', ({ close }) => { const set = v => { S.whisper = v; close(); drawWhisper(); S.ui.panes.table.ta.focus(); };
    return h('div.list', null, h('button' + (S.whisper ? '' : '.on'), { onclick: () => set(null) }, 'everyone'), S.members.filter(m => m.id !== S.me.id).map(m => h('button' + (S.whisper === m.id ? '.on' : ''), { onclick: () => set(m.id) }, m.name, h('span.mut.sm', null, m.gm ? 'gm, whisper' : 'whisper')))); });
}
function drawWhisper() { const p = S.ui.panes.table, m = S.members.find(x => x.id === S.whisper); if (!m) S.whisper = null; p.as.classList.toggle('set', !!m); p.as.replaceChildren(h('span', null, m ? 'only ' + m.name : 'to everyone')); S.ui.panes.table.root.classList.toggle('hush', !!m); p.ta.placeholder = m ? `quietly, to ${m.name}` : `say something, ${S.me.name}`; }
const sceneBox = () => box(S.room.closed ? `adventure ${S.room.adventure + 1}` : 'new scene', ({ close }) => { const t = h('input.in', { maxLength: 120, placeholder: 'the ferry terminal, after midnight', 'aria-label': 'scene' }); return h('form.col', { onsubmit: go(async e => { e.preventDefault(); notify(await act('say', { p_channel: 'game', p_kind: 'scene', p_body: t.value })); close(); S.sync(); }) }, S.room.closed && h('p.mut', null, 'where does it open?'), t, h('button.btn.pri', { type: 'submit' }, S.room.closed ? 'begin' : 'set the scene')); });
function gmBox() {
  box('gm', ({ close }) => h('div.list', null,
    h('button', { onclick: () => { close(); sceneBox(); } }, S.room.closed ? `start adventure ${S.room.adventure + 1}` : 'new scene'), !S.room.closed && h('button', { onclick: () => { close(); callBox(); } }, 'call for a roll'),
    S.room.closed ? null : S.room.fight ? h('button', { onclick: go(async () => { await act('fight_end'); close(); S.sync(); }) }, 'end the fight') : h('button', { onclick: () => { close(); fightBox(); } }, 'start a fight'),
    h('button', { onclick: () => { close(); npcBox(); } }, 'new npc'), h('button', { onclick: () => { close(); classBox(); } }, 'classes')));
}
function callBox() {
  let dif = 2; const who = new Set(), t = h('input.in', { maxLength: 200, placeholder: 'spot what he\'s hiding', 'aria-label': 'what for' });
  box('call for a roll', ({ close, draw: re }) => [h('section', null, h('h3', null, 'what for?'), t),
    h('section', null, h('h3', null, 'who?'), h('div.pick', null, h('button', { 'aria-pressed': String(!who.size), onclick: () => { who.clear(); re(); } }, 'anyone'), S.chars.map(c => h('button', { 'aria-pressed': String(who.has(c.id)), onclick: () => { who.has(c.id) ? who.delete(c.id) : who.add(c.id); re(); } }, c.name)))),
    h('section', null, h('h3', null, 'how hard?'), h('div.seg', null, LEVELS.slice(1).map((l, i) => h('button', { 'aria-pressed': String(dif === i + 1), onclick: () => { dif = i + 1; re(); } }, l, h('small', null, ' ' + (i + 1)))))),
    h('button.btn.pri.lg', { onclick: go(async () => { notify(await act('say', { p_channel: 'game', p_kind: 'call', p_body: t.value, p_difficulty: dif, p_for: who.size ? [...who] : null })); close(); S.sync(); }) }, 'call it')]);
}
function fightBox() {
  const on = new Set();
  box('who\'s fighting?', ({ close, draw: re }) => [S.chars.length < 2 && h('p.mut', null, 'you need at least two characters or npcs.'),
    h('p.mut.sm', null, 'tap them in turn order.'), h('div.pick', null, S.chars.map(c => h('button', { 'aria-pressed': String(on.has(c.id)), onclick: () => { on.has(c.id) ? on.delete(c.id) : on.add(c.id); re(); } }, on.has(c.id) && h('b', null, [...on].indexOf(c.id) + 1), c.name))),
    h('button.btn.pri', { disabled: on.size < 2, onclick: go(async () => { await act('fight_start', { p_chars: [...on] }); close(); S.sync(); }) }, 'fight')]);
}
function drawFight() {
  const f = S.room.fight, p = S.ui.panes.game; if (!f) { p.fight.replaceChildren(); return; }
  const stick = near(p), up = mover(), name = id => f.fighters.find(x => x.char === id)?.name, mine_ = myMove();
  p.fight.replaceChildren(h('div.fight', null, h('div', null,
    h('div.fh', null, h('b', null, f.over ? 'the fight is over' : f.phase === 'defend' ? `${name(up)} has to answer` : `${name(up)}'s turn`), !f.over && h('span.mut', null, 'round ' + f.round), h('span.grow'),
      !f.over && (S.me.gm || (mine_ && f.phase === 'attack')) && h('button.chip', { onclick: go(async () => { await act('fight_skip'); S.sync(); }) }, S.me.gm ? 'skip' : 'pass'),
      S.me.gm && h('button.chip', { onclick: go(async () => { await act('fight_end'); S.sync(); }) }, f.over ? 'done' : 'end')),
    h('div.frs', null, f.fighters.map(x => { const c = S.chars.find(c => c.id === x.char); return { ...x, hurt: c ? c.aspects.filter(a => a.cur < a.rating) : x.hurt }; }).map(x => h('div.fr' + (x.out ? '.out' : '') + (x.char === up ? '.up' : ''), { style: `--c:${hue(x.name)}` }, h('b', null, x.name), x.out ? h('span.mut', null, 'out') : x.hurt.length ? x.hurt.map(a => h('span.hurt', null, a.text === x.name ? 'hurt' : a.text, pips(a.cur, a.rating))) : h('span.mut', null, 'unhurt')))))));
  if (stick) bottom('game');
}

// ---------- sheets ----------
const sentence = (body, words) => { let i = 0; return C.parts(body).map(p => p.pre == null ? p.text : h('em', null, words ? words[i++] : p.pre + '___' + p.post)); };
function sheet(id) {
  if (!S.chars.length) return S.me.gm ? npcBox() : create();
  id = id || (speaker() || mine()[0] || S.chars[0]).id; let edit = null;
  const b = box(() => (S.chars.find(x => x.id === id) || S.chars[0]).name, ({ draw: re }) => {
    const c = S.chars.find(x => x.id === id) || S.chars[0], own = mine().includes(c); id = c.id;
    const tabs = h('div.who-row', null, S.chars.map(x => h('button', { 'aria-pressed': String(x === c), onclick: () => { id = x.id; edit = null; re(); } }, x.name)), h('button', { onclick: () => { b.close(); S.me.gm ? npcBox() : create(); } }, 'new'));
    const save = o => act('save_character', { p_id: c.id, p_name: c.name, p_npc: c.npc, p_template: c.template, p_aspects: c.aspects, p_notes: c.notes, ...o });
    if (edit) {
      const nm = h('input.in', { value: edit.name, maxLength: 60, 'aria-label': 'name', oninput: () => edit.name = nm.value });
      return [tabs, nm, h('div.asps', null, edit.aspects.map((a, i) => h('div.ar', null, h('input.in', { value: a.text, maxLength: 120, 'aria-label': 'aspect', placeholder: 'aspect', oninput: e => a.text = e.target.value }),
        h('div.step', null, h('button', { 'aria-label': 'fewer dice', onclick: () => { a.rating = Math.max(1, a.rating - 1); a.cur = a.rating; re(); } }, '−'), h('span', null, a.rating), h('button', { 'aria-label': 'more dice', onclick: () => { a.rating = Math.min(6, a.rating + 1); a.cur = a.rating; re(); } }, '+'), edit.aspects.length > 1 && h('button', { 'aria-label': 'remove aspect', onclick: () => { edit.aspects.splice(i, 1); re(); } }, '×'))))),
        h('div.row.wrap', null, h('button.btn.pri', { onclick: go(async () => { if (plain(c) && edit.aspects.length === 1 && edit.aspects[0].text === c.name) edit.aspects[0].text = edit.name.trim(); await save({ p_name: edit.name, p_aspects: edit.aspects }); edit = null; await S.sync(); re(); }) }, 'save'), h('button.btn', { onclick: () => { edit.aspects.push({ text: '', rating: 1 }); re(); } }, 'add aspect'), h('button.btn.ghost', { onclick: () => { edit = null; re(); } }, 'cancel'),
          twice('.ghost', 'delete', async () => { await act('delete_character', { p_id: c.id }); edit = null; await S.sync(); if (S.chars.length) re(); else b.close(); }))];
    }
    const notes = h('textarea.in', { value: c.notes, placeholder: own ? 'notes' : '', readOnly: !own, 'aria-label': 'notes', maxLength: 8000, onchange: go(async () => { await save({ p_notes: notes.value }); S.sync(); }) });
    return [h('p.sub', null, (c.class ? c.class + ', ' : '') + (c.npc ? 'npc, only you can see this' : 'played by ' + (S.members.find(m => m.id === c.owner)?.name || '?'))), S.chars.length > 1 && tabs,
      C.blanks(c.template).length === c.aspects.length && h('p.adlib', null, sentence(c.template, c.aspects.map(a => a.text))),
      h('div.asps', null, c.aspects.map(a => h('div.ar', null, h('span.x' + (a.cur < 1 ? '.spent' : ''), null, a.text), pips(a.cur, a.rating)))),
      (own || c.notes) && notes, own && h('div.row', null, !S.me.gm && mine().length > 1 && speaker() !== c && h('button.btn.pri', { onclick: () => { S.speak = c.id; store.set('speak:' + S.code, c.id); S.fresh = new Set(); b.close(); draw(); } }, 'play as'), S.chars.length < 2 && h('button.btn', { onclick: () => { b.close(); S.me.gm ? npcBox() : create(); } }, S.me.gm ? 'new npc' : 'new character'), h('button.btn', { onclick: () => { edit = { name: c.name, aspects: c.aspects.map(a => ({ ...a })) }; re(); } }, 'edit'))];
  }, () => { if (S) S.sheetOpen = null; });
  S.sheetOpen = () => { if (!edit && document.activeElement?.tagName !== 'TEXTAREA') b.draw(); };
}
const done = async (id, close) => { S.speak = id; store.set('speak:' + S.code, id); /* the gm stays in whatever mode they were in */ close(); await S.sync(); sheet(id); };
function create(npc = false) { // pick a class, fill in its blanks, hand out the dice
  const L = S.room.classes.length ? S.room.classes : [C.DEFAULT]; let k = L.length > 1 ? null : L[0], words = [], rates = [], name = '';
  box(() => k ? (k.name ? 'new ' + k.name : 'new character') : 'pick a class', ({ close, draw: re }) => {
    if (!k) return h('div.classes', null, L.map(c => h('button', { onclick: () => { k = c; words = []; rates = []; re(); } }, h('b', null, c.name), h('p', null, sentence(c.body)))));
    const B = C.blanks(k.body), n = B.length, nm = h('input.in', { value: name, maxLength: 60, placeholder: 'name', 'aria-label': 'name', oninput: () => name = nm.value }), labels = [], say = i => words[i]?.trim() ? C.fill(B[i], words[i]) : B[i].pre + '___' + B[i].post, P = C.parts(k.body); let i = 0;
    return [L.length > 1 && h('button.back', { onclick: () => { k = null; re(); } }, 'pick another class'), nm,
      h('div.adlib', null, P.map((p, x) => { const cut = x && P[x - 1].post === '' ? (p.text?.match(/^[,.;:!?]+/) || [''])[0] : ''; if (p.pre == null) return p.text.slice(cut.length); const j = i++, tail = p.post === '' ? (P[x + 1]?.text?.match(/^[,.;:!?]+/) || [''])[0] : ''; return h('span.blank', null, p.pre, h('span.nb', null, h('input', { value: words[j] || '', maxLength: 90, placeholder: k.examples?.[j] || '', 'aria-label': `blank ${j + 1}`, autocapitalize: 'off', oninput: e => { words[j] = e.target.value; labels[j].textContent = say(j); } }), h('span.mut', null, tail)), p.post); })),
      h('section', null, h('h3', null, 'how many dice?'), h('p.mut.sm', null, n > 1 ? `1 to ${n}, using each once.` : 'it gets one.'), h('div.asps', null, B.map((_, i) => h('div.ar', null, labels[i] = h('span.x', null, say(i)), h('div.rate', null, B.map((_, r) => h('button', { 'aria-pressed': String(rates[i] === r + 1), onclick: () => { const o = rates.indexOf(r + 1); if (o >= 0) rates[o] = rates[i]; rates[i] = r + 1; re(); } }, r + 1))))))),
      h('button.btn.pri.lg', { onclick: go(async () => {
        if (!name.trim()) throw new Error('give them a name'); for (let i = 0; i < n; i++) if (!words[i]?.trim()) throw new Error('fill in every blank'); if (B.some((_, i) => !rates[i])) throw new Error('give every aspect its dice');
        await done(await act('save_character', { p_id: null, p_name: name, p_npc: npc, p_template: k.body, p_aspects: B.map((b, i) => ({ text: C.fill(b, words[i]), rating: rates[i] })), p_notes: '', p_class: k.name }), close); }) }, 'done')];
  });
}
function npcBox() { // a name and some dice. more only if they matter
  let name = '', dice = 3, extra = [];
  const rate = (v, set) => h('div.rate', null, [1, 2, 3, 4, 5, 6].map(i => h('button', { 'aria-pressed': String(v === i), onclick: () => set(i) }, i)));
  box('new npc', ({ close, draw: re }) => {
    const nm = h('input.in', { value: name, maxLength: 60, placeholder: 'goblin horde', 'aria-label': 'name', autocapitalize: 'off', oninput: () => name = nm.value });
    return [nm, h('section', null, h('h3', null, extra.length ? 'dice for the name itself' : 'how many dice?'), rate(dice, v => { dice = v; re(); })),
      extra.map((x, i) => h('section', null, h('div.row', null, h('input.in', { value: x.text, maxLength: 120, placeholder: 'another aspect', 'aria-label': `aspect ${i + 2}`, autocapitalize: 'off', oninput: e => x.text = e.target.value }), h('button.ic', { 'aria-label': 'remove aspect', onclick: () => { extra.splice(i, 1); re(); } }, icon(I.x))), rate(x.rating, v => { x.rating = v; re(); }))),
      h('div.row.wrap', null, extra.length < 8 && h('button.btn', { onclick: () => { extra.push({ text: '', rating: 2 }); re(); } }, 'add another aspect'), h('button.btn', { onclick: () => { close(); create(true); } }, 'use a class')),
      h('button.btn.pri.lg', { onclick: go(async () => { if (!name.trim()) throw new Error('give them a name'); await done(await act('save_character', { p_id: null, p_name: name, p_npc: true, p_template: '', p_aspects: [{ text: name.trim(), rating: dice }, ...extra.filter(x => x.text.trim())], p_notes: '' }), close); }) }, 'done')];
  });
}

// ---------- classes. one shared list, games tick the ones they use ----------
function classBox() { // gm only
  let all = null, q = '', gone = false; const on = () => new Set(S.room.classes.map(c => c.id));
  const find = h('input.in', { type: 'search', placeholder: 'search classes', 'aria-label': 'search classes', autocapitalize: 'off', oninput: () => { q = find.value; list(); } }), out = h('div.classes'), note = h('p.mut');
  const edit = (c, hint) => { b.close(); classEdit(c, hint, S.token, async () => { await S.sync(); classBox(); }); };
  function list() {
    if (!all) { out.replaceChildren(h('p.mut', null, 'looking')); return; } const use = on(), L = C.search(all, q); find.hidden = all.length < 7;
    note.textContent = use.size ? 'players pick from the ones you tick.' : 'tick the ones this game uses. until then everyone gets the plain sentence.';
    out.replaceChildren(...(L.length ? L.map(c => h('div.tick' + (use.has(c.id) ? '.on' : ''), null, h('button', { role: 'checkbox', 'aria-checked': String(use.has(c.id)), onclick: go(async () => { await act('use_class', { p_id: c.id, p_on: !use.has(c.id) }); await S.sync(); if (!gone) list(); }) }, h('i', null, icon(I.tick)), h('div', null, h('b', null, c.name), h('p', null, sentence(c.body)))), h('button.chip', { 'aria-label': 'edit ' + c.name, onclick: () => edit(c) }, 'edit'))) : [h('p.mut', null, q ? 'nothing like that yet.' : 'no classes yet. write the first one.')]));
  }
  const b = box('classes', () => [note, find, out, h('button.btn.lg', { onclick: () => edit(null, q) }, 'new class')], () => gone = true);
  list(); act('class_library').then(r => { all = r; }, e => { all = []; toast(e.message); }).then(() => gone || list());
}
function classEdit(c, hint = '', token, after) {
  let name = c?.name || hint, { ws, spans } = C.open(c?.body || ''), ex = [...(c?.examples || [])];
  const marks = h('div.marks'), exs = h('div.col'), nm = h('input.in', { value: name, maxLength: 40, placeholder: 'vampire', autocapitalize: 'off', oninput: () => name = nm.value });
  const ta = h('textarea.in', { value: ws.join(' '), rows: 2, maxLength: 360, placeholder: 'this vampire is a _, tormented by _.', autocapitalize: 'off', oninput: () => { const w = C.words(ta.value), same = w.length === ws.length && w.every((x, i) => x.includes('_') === ws[i].includes('_')); ws = w; if (!same) spans = C.guess(ws); show(true); } });
  function show(all) {
    marks.replaceChildren(...(spans.length ? ws.flatMap((w, i) => { const k = spans.findIndex(([a, b]) => i >= a && i <= b), s = spans[k], cls = k < 0 ? '' : '.own' + (i === s[0] ? '.a' : '') + (i === s[1] ? '.z' : ''), t = w.replace(/_/g, '___'); return w.includes('_') ? [h('span.w.hole' + cls, null, t)] : [h('button.w' + cls, { 'aria-pressed': String(k >= 0), onclick: () => { spans = C.toggle(ws, spans, i); show(); } }, t)]; }) : [h('p.mut.sm', null, 'write the sentence first. each _ is a blank for the player to fill in.')]));
    if (all) exs.replaceChildren(...spans.map((_, i) => h('input.in', { value: ex[i] || '', maxLength: 80, placeholder: 'blank ' + (i + 1), 'aria-label': 'example ' + (i + 1), autocapitalize: 'off', oninput: e => ex[i] = e.target.value }))); exw.hidden = !spans.length;
  }
  const exw = h('section', null, h('h3', null, 'examples'), h('p.mut.sm', null, 'optional. shown faintly in each blank to get players going.'), exs);
  show(true);
  box(c ? c.name : 'new class', ({ close }) => [h('label.f', null, 'name', nm), h('label.f', null, 'sentence', ta),
    h('section', null, h('h3', null, 'aspects'), h('p.mut.sm', null, 'the highlighted words become the aspect\'s name. tap a word to add or remove it.'), marks), exw,
    h('div.row', null, h('button.btn.pri.lg.grow', { onclick: go(async () => { if (ws.some(w => w.split('_').length > 2)) throw new Error('put a space between blanks'); await rpc('save_class', { p_token: token, p_id: c?.id || null, p_name: name, p_body: C.build(ws, spans), p_examples: spans.map((_, i) => ex[i] || ''), p_use: !!S }); close(); await after(); }) }, 'save'),
      c && twice('.lg', 'delete', async () => { await rpc('delete_class', { p_token: token, p_id: c.id }); close(); await after(); })),
    c && h('p.mut.sm', null, (c.uses ? `used in ${plural(c.uses, 'game')}. ` : 'no game uses it yet. ') + 'changes reach every game. characters already made keep their own words.')]);
}

// ---------- menu, notifications ----------
const link = () => location.origin + location.pathname + '#' + S.code;
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('copied'); } catch { toast('couldn\'t copy'); } };
const invite = () => phone && navigator.share ? navigator.share({ title: S.room.name, url: link() }).catch(() => {}) : copy(link());
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), standalone = matchMedia('(display-mode:standalone)').matches || navigator.standalone;
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const sub = async () => { try { return await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription(); } catch { return null; } };
async function pushOn() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('notifications are blocked in your browser');
  const reg = await navigator.serviceWorker.ready, { key } = await (await fetch(`${API}/functions/v1/push`, { headers: { apikey: KEY } })).json();
  if (!key) throw new Error('notifications aren\'t set up');
  const j = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) })).toJSON();
  await act('save_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }); store.set('push:' + S.code, '1');
}
function menu() {
  let on = store.get('push:' + S.code) === '1', rec = null; const can = 'PushManager' in window && 'Notification' in window;
  const m = box(S.room.name, ({ close, draw: re }) => [
    h('section', null, h('h3', null, 'at the table'), h('p.mut', null, S.members.map(x => x.name + (x.gm ? ' (gm)' : '')).join(', ')), h('button.btn.pri.wide', { onclick: invite }, phone && navigator.share ? 'share invite link' : 'copy invite link')),
    h('section', null, h('h3', null, 'sound'), toggle('dice and interface', store.get('sound') !== '0', () => { const v = store.get('sound') === '0'; store.set('sound', v ? null : '0'); Sound.setSound(v); if (v) { Sound.unlock(); setTimeout(() => Sound.play('turn'), 60); } re(); })),
    h('section', null, h('h3', null, 'notifications'),
      can ? [toggle('on this device', on, async () => { if (on) { const s = await sub(); if (s) await act('drop_push', { p_endpoint: s.endpoint }); store.set('push:' + S.code, null); on = false; } else { await pushOn(); on = true; } re(); }),
        on && ['game', 'table'].map(k => toggle(k === 'game' ? 'in-game' : 'table talk', S.me.prefs[k], async () => { const p = { ...S.me.prefs, [k]: !S.me.prefs[k] }; await act('set_prefs', { p_game: p.game, p_table: p.table }); S.me.prefs = p; re(); S.sync(); })),
        on && h('div', null, h('button.btn', { onclick: go(async () => { const j = await (await fetch(`${API}/functions/v1/push`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, test: true }) })).json(); if (!j.sent) throw new Error(j.error || 'it didn\'t go out. turn it off and on again'); toast('sent'); }) }, 'send a test'))]
        : h('p.mut.sm', null, ios && !standalone ? 'on iphone, first add this to your home screen from the share menu. the installed app starts signed out, so copy your recovery code below and paste it there.' : 'this browser can\'t do them.')),
    h('section', null, h('h3', null, 'another device'), rec ? [h('div.code', null, rec), h('div', null, h('button.btn', { onclick: () => copy(rec) }, 'copy'))] : [h('p.mut.sm', null, 'a code that signs you in as yourself elsewhere. keep it private. making a new one kills the old one.'), h('div', null, h('button.btn', { onclick: go(async () => { rec = await act('recovery_code'); re(); }) }, 'get recovery code'))]),
    S.me.gm && h('button.btn.wide', { onclick: () => { close(); roomBox(); } }, 'game settings'),
    h('button.btn.ghost', { onclick: () => { store.set('last', null); history.replaceState(null, '', location.pathname + location.search); route(); } }, 'all your games')]);
}
// deliberately out of the way, and it takes a held press: there's no undo
function endBox() {
  let t = 0, done = false; const n = S.room.adventure;
  const start = e => { if (t || done || (e.type === 'keydown' && ![' ', 'Enter'].includes(e.key)) || e.button > 0) return; if (e.type === 'keydown') e.preventDefault(); b.classList.add('on'); t = setTimeout(async () => { done = true; t = 0; try { const id = await act('end_adventure'); x.close(); notify(id); S.tab = 'game'; slide('game'); await S.sync(); bottom('game'); } catch (e) { done = false; b.classList.remove('on'); toast(e.message); } }, 2000); };
  const stop = () => { if (!t) return; clearTimeout(t); t = 0; b.classList.remove('on'); };
  const b = h('button.btn.lg.press', { onpointerdown: start, onpointerup: stop, onpointerleave: stop, onpointercancel: stop, onkeydown: start, onkeyup: stop, onblur: stop, oncontextmenu: e => e.preventDefault() }, h('span', null, 'hold to end it'));
  const x = box(`end adventure ${n}?`, () => [h('p', null, 'the story closes until you set the next scene. everyone gets their dice back, and players roll to grow the aspects they used.'), S.room.fight && h('p', null, 'the fight that\'s going on ends too.'), h('p.mut', null, 'there\'s no undo.'), b], stop);
}
function roomBox() {
  const n = h('input.in', { value: S.room.name, maxLength: 60 }), look = Look.clean(S.room.look), pick = lookPicker(look); let kept = false;
  box('game settings', ({ close }) => [h('label.f', null, 'name', n), pick,
    h('button.btn.pri', { onclick: go(async () => { await act('update_room', { p_name: n.value, p_look: look }); kept = true; close(); S.sync(); }) }, 'save'),
    !S.room.closed && h('section.danger', null, h('button.quiet', { onclick: () => { close(); endBox(); } }, 'end this adventure')),
    h('section.danger', null, h('h3', null, 'delete this game'), h('p.mut.sm', null, 'removes every message, character and player, for everyone. there\'s no undo.'), h('div', null, twice('', 'delete game', async () => { const c = S.code; await act('delete_room'); kept = true; close(); games.put(c, null); store.set('t:' + c, null); store.set('last', null); history.replaceState(null, '', location.pathname + location.search); route(); toast('deleted'); })))], () => { if (!kept && S) Look.apply(S.room.look); });
}
// ---------- boot ----------
// iphone: only take over the height while the keyboard is up. the rest of the time the page fills the screen by itself.
const vv = window.visualViewport; if (vv && ios) {
  let tall = vv.height; const R = document.documentElement;
  const f = () => {
    tall = Math.max(tall, vv.height); const up = tall - vv.height > 120; R.classList.toggle('kb', up);
    if (up) { R.style.setProperty('--vh', vv.height + 'px'); R.style.setProperty('--kb', Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + 'px'); } else { R.style.removeProperty('--vh'); R.style.removeProperty('--kb'); }
    scrollTo(0, 0); if (up) { const a = document.activeElement; if (a?.closest?.('dialog')) requestAnimationFrame(() => a.scrollIntoView({ block: 'nearest' })); } // popups ride above the keyboard too
  };
  vv.addEventListener('resize', f); vv.addEventListener('scroll', f); addEventListener('orientationchange', () => { tall = 0; setTimeout(f, 300); }); f();
}
addEventListener('resize', () => S?.me && (drawTabs(), markRead()));
// a new version is out: offer it, then fetch every file fresh so nothing old sticks around
async function checkVersion() {
  if (document.visibilityState !== 'visible' || document.documentElement.classList.contains('upd')) return;
  let v; try { v = (await (await fetch('version.js', { cache: 'no-store' })).text()).match(/V = '(\w+)'/)?.[1]; } catch {} if (!v || v === V) return;
  const b = h('button.update', { onclick: go(async () => { b.textContent = 'getting it'; await Promise.all(['./', ...FILES].map(f => fetch(f, { cache: 'reload' }).catch(() => {}))); location.reload(); }) }, 'new version, tap to refresh');
  document.body.append(b); document.documentElement.classList.add('upd');
}
setTimeout(checkVersion, 1500); setInterval(checkVersion, 240000); document.addEventListener('visibilitychange', () => { checkVersion(); if (!S) home.look?.(); });
try { navigator.serviceWorker?.register('sw.js').catch(() => {}); } catch {}
route();
