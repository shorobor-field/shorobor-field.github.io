import { throwDice } from './dice.js';
import { API, KEY } from './config.js';
import * as Look from './look.js';

const $ = s => document.querySelector(s), app = $('#app');
const LEVELS = ['', 'easy', 'tricky', 'hard', 'heroic', 'legendary', 'impossible'];
const HUES = ['#d8a48f', '#a9b98a', '#8fb7c9', '#c3a5cf', '#d6bd7a', '#8fc2ad'];
const slot = new URLSearchParams(location.search).get('p') || '';
const phone = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)');
const store = { get: k => { try { return localStorage.getItem('1d1' + slot + ':' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('1d1' + slot + ':' + k) : localStorage.setItem('1d1' + slot + ':' + k, v); } catch {} } };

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
const I = { sheet: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 7h3', more: 'M4 7h16M4 12h16M4 17h16', x: 'M6 6l12 12M18 6L6 18' };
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
const go = f => { let on = false; return async e => { e?.preventDefault?.(); if (on) return; on = true; const b = e?.currentTarget?.tagName === 'BUTTON' ? e.currentTarget : null; if (b) b.disabled = true; try { await f(e); } catch (x) { toast(x.message); } finally { on = false; if (b) b.disabled = false; } }; };

const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
function day(t) { const d = new Date(t), n = new Date(), k = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return k === 0 ? 'today' : k === 1 ? 'yesterday' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase(); }
Look.apply({});

// ---------- the door ----------
let S = null;
function enter(j) { store.set('t:' + j.code, j.token); store.set('last', j.code); if (location.hash.slice(1) === j.code) route(); else location.hash = j.code; }
function home() {
  Look.apply({});
  const link = h('input.in', { placeholder: 'room link or recovery code', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'room link or recovery code' });
  app.replaceChildren(h('main.door', null, h('div', null,
    h('h1', null, '1d', h('i', null, '1')),
    h('button.btn.pri.lg', { onclick: newGame }, 'new game'),
    h('hr'),
    h('form', { onsubmit: go(async e => { const v = link.value.trim().split('#').pop().toLowerCase(); if (!v) return; if (v.includes('-')) enter(await rpc('restore', { p_code: v })); else location.hash = v; }) }, link, h('button.btn.lg', { type: 'submit' }, 'open')))));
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
      h('section', null, h('h3', null, 'dice, tap to roll one'), h('div.sw', null, Object.entries(Look.DICE).map(([k, d]) => h('button.die', { 'aria-label': k + ' dice', title: k, style: `background:${d[0]};--p:${d[1]}`, 'aria-pressed': String(l.dice === k), onclick: () => { set('dice', k)(); throwDice($('#dice'), [{ rolls: [1 + Math.random() * 6 | 0], seed: Math.random() * 1e6 | 0 }], { plain: true }); } })))));
  }
  draw(); return root;
}
async function join(code) {
  let r; try { r = await rpc('room_peek', { p_code: code }); } catch (e) { toast(e.message); }
  if (!r) { store.set('last', null); history.replaceState(null, '', location.pathname + location.search); home(); toast('no such room'); return; }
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
  S?.close(); S = null; document.querySelectorAll('dialog').forEach(d => d.remove());
  const code = location.hash.slice(1).toLowerCase();
  if (!code) { const last = store.get('last'); if (last && store.get('t:' + last)) { location.replace('#' + last); return; } return home(); }
  const token = store.get('t:' + code);
  if (!token) return join(code);
  store.set('last', code); open(code, token);
}
addEventListener('hashchange', route);

function open(code, token) {
  const s = S = { code, token, rev: 0, msgs: new Map(), tab: 'game', typing: { game: new Map(), table: new Map() }, whisper: null, rig: '', ui: {}, timers: [], more: true };
  let busy = null, again = false;
  s.sync = () => { if (busy) { again = true; return busy; } return busy = (async () => { try { do { again = false; await pull(); } while (again && S === s); } finally { busy = null; } })(); };
  async function pull() {
    let r;
    try { r = await rpc('sync', { p_token: token, p_since: s.rev, p_active: document.visibilityState === 'visible' }); }
    catch (e) { if (e.message === 'signed out') { store.set('t:' + code, null); if (S === s) route(); } else if (!s.me) { app.replaceChildren(h('main.door', null, h('div', null, h('p', null, 'can\'t reach the table.'), h('button.btn', { onclick: route }, 'try again')))); } return; }
    if (S !== s || !r.messages) return;
    const first = !s.me, top = Math.max(0, ...s.msgs.keys());
    const rolls = first ? [] : r.messages.filter(m => (m.kind === 'roll' || m.kind === 'clash') && !m.deleted && m.id > top);
    if (first) buildRoom();
    if (rolls.length && document.visibilityState === 'visible' && !calm.matches) {
      const z = rolls[rolls.length - 1]; s.rolling = z.kind === 'clash' ? `${z.data.a.name} and ${z.data.d.name} are rolling` : z.speaker + ' is rolling'; drawTyping();
      await throwDice($('#dice'), rolls.flatMap(m => m.kind === 'clash' ? [m.data.a, m.data.d] : [m.data]).slice(-2).map(d => ({ rolls: d.rolls, seed: d.seed })));
      s.rolling = null; if (S !== s) return;
    }
    s.rev = r.rev; s.fresh = new Set(first ? [] : r.messages.filter(m => m.id > top).map(m => m.id));
    for (const m of r.messages) m.deleted ? s.msgs.delete(m.id) : s.msgs.set(m.id, m);
    for (const m of r.messages) for (const k of ['game', 'table']) s.typing[k].delete(m.member_id);
    if (first && r.messages.length < 150) s.more = false;
    Object.assign(s, { me: r.me, room: r.room, members: r.members, chars: r.characters });
    const lk = JSON.stringify(r.room.look); if (lk !== s.lk) { s.lk = lk; Look.apply(r.room.look); }
    if (first) { s.speak = store.get('speak:' + code); s.mode = store.get('mode:' + code); if (!['say', 'do', ...(r.me.gm ? ['narrate'] : [])].includes(s.mode)) s.mode = r.me.gm ? 'narrate' : 'say'; socket(); }
    draw(first); npcAuto();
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
  const iv = setInterval(() => document.visibilityState === 'visible' && s.sync(), 20000), vis = () => { if (document.visibilityState === 'visible') { s.sync(); markRead(); } else rpc('sync', { p_token: token, p_since: s.rev, p_active: false }).catch(() => {}); };
  document.addEventListener('visibilitychange', vis);
  s.close = () => { clearInterval(iv); s.timers.forEach(clearTimeout); document.removeEventListener('visibilitychange', vis); s.ws?.close(); };
  app.replaceChildren(); s.sync();
}
const notify = id => { if (id) fetch(`${API}/functions/v1/push`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, id }) }).catch(() => {}); };

// ---------- the room ----------
const mine = () => S.chars.filter(c => S.me.gm || c.owner === S.me.id);
// null means the gm is narrating
const speaker = () => S.me.gm && S.mode === 'narrate' ? null : mine().find(c => c.id === S.speak) || (S.me.gm ? null : mine()[0]) || null;
const wideNow = () => innerWidth >= 900;
const wide = () => wideNow();

function buildRoom() {
  const u = S.ui; u.name = h('b'); u.scene = h('span'); u.tabs = {}; u.panes = {};
  const tab = (k, t) => u.tabs[k] = h('button', { role: 'tab', onclick: () => { S.tab = k; drawTabs(); markRead(); bottom(k); } }, t);
  app.replaceChildren(h('div.room', null,
    h('header.top', null, h('div.t', null, u.name, u.scene), h('button.ic', { onclick: () => sheet(), 'aria-label': 'character sheets', title: 'sheets' }, icon(I.sheet)), h('button.ic', { onclick: menu, 'aria-label': 'menu', title: 'menu' }, icon(I.more))),
    h('div.tabs', { role: 'tablist' }, tab('game', 'in-game'), tab('table', 'table talk')),
    h('div.panes', null, pane('game'), pane('table'))));
}
function pane(k) {
  const p = {}, game = k === 'game';
  p.log = h('div'); p.scroll = h('div.log', null, p.log); p.typing = h('div.typing', { 'aria-live': 'polite' });
  p.ta = h('textarea', { rows: 1, maxLength: 4000, enterKeyHint: phone ? 'enter' : 'send', 'aria-label': game ? 'speak in-game' : 'table talk',
    oninput: () => { p.send.disabled = !p.ta.value.trim(); if (p.ta.value.trim() && !(k === 'table' && S.whisper) && Date.now() - (p.told || 0) > 2500) { p.told = Date.now(); S.tell?.(k); } },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !phone && !e.isComposing) { e.preventDefault(); send(k); } } });
  p.send = h('button.send', { disabled: true, onpointerdown: e => e.preventDefault(), onclick: () => send(k) }, 'send');
  p.as = h('button.chip', { onclick: game ? () => S.me.gm ? pickSpeaker() : create() : pickWhisper }); p.fight = h('div'); p.edit = h('div');
  p.mode = game && h('div.sd', { onpointerdown: e => e.preventDefault() }); p.pre = h('span.pre', { hidden: true }); p.move = h('div'); p.with = h('div');
  // the name sits inside the box but isn't part of the text, so it can't be deleted. the first line is indented to clear it.
  new ResizeObserver(() => { p.ta.style.textIndent = p.pre.hidden ? '' : p.pre.offsetWidth + 6 + 'px'; }).observe(p.pre);
  p.root = h(`section.pane.${k}`, { 'aria-label': game ? 'in-game' : 'table talk' }, h('div.phead', null, game ? 'in-game' : 'table talk'), p.scroll, p.typing, game && p.fight,
    h('div.comp', null, h('div.box', null, p.edit, p.move, h('div.field', null, p.pre, p.ta), p.with, h('div.row', null, p.mode, p.as, p.gm = game && h('button.chip', { onclick: gmBox, hidden: true }, 'gm'), h('span.grow'), p.send))));
  p.pin = true; p.scroll.addEventListener('scroll', () => { if (p.scroll.clientHeight === p.tall) p.pin = near(p); p.tall = p.scroll.clientHeight; }, { passive: true });
  new ResizeObserver(() => { p.tall = p.scroll.clientHeight; if (p.pin) p.scroll.scrollTop = p.scroll.scrollHeight; }).observe(p.scroll);
  return S.ui.panes[k] = p, p.root;
}
const near = p => p.scroll.scrollHeight - p.scroll.scrollTop - p.scroll.clientHeight < 140;
const bottom = k => { const p = S.ui.panes[k]; p.scroll.scrollTop = p.scroll.scrollHeight; };
const inPane = (m, k) => m.channel === k;

function draw(first) {
  const u = S.ui; u.name.textContent = S.room.name; u.scene.textContent = S.room.scene; document.title = S.room.scene || S.room.name;
  const all = [...S.msgs.values()].sort((a, b) => a.id - b.id);
  for (const k of ['game', 'table']) {
    const p = u.panes[k], stick = first || near(p) || all.some(m => S.fresh.has(m.id) && m.channel === k && m.member_id === S.me.id), list = all.filter(m => inPane(m, k));
    let prev = null; const out = [];
    if (S.more) out.push(h('button.btn.ghost', { onclick: go(older) }, 'earlier'));
    for (const m of list) { if (k === 'table' && (!prev || day(prev.created_at) !== day(m.created_at))) { out.push(h('div.day', null, day(m.created_at))); prev = null; } out.push(msg(m, prev, k)); prev = m; }
    if (!list.length) out.push(empty(k));
    const top = p.scroll.scrollTop; p.log.replaceChildren(...out); if (stick) bottom(k); else p.scroll.scrollTop = top;
  }
  drawSpeaker(); drawWhisper(); drawFight(); drawTabs(); drawTyping(); markRead();
  if (S.sheetOpen) S.sheetOpen();
}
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
  return { c, f, defend: f.phase === 'defend', ...S.pick };
}
function drawSpeaker() {
  const p = S.ui.panes.game, m = fighting(), on = m?.on, c = on ? m.c : speaker(), gm = S.me.gm;
  p.gm.hidden = !gm; p.mode.hidden = !gm && !c && !m; p.as.hidden = on || (gm ? !c : !!c);
  p.as.replaceChildren(h('span', null, c ? 'as ' + c.name : 'make a character'));
  const now = on ? 'move' : c ? S.mode : 'narrate', mode = v => { S.mode = v; store.set('mode:' + S.code, v); };
  const set = v => () => {
    if (v === 'move') S.pick.on = true;
    else if (gm && v !== 'narrate' && !mine().some(x => x.id === S.speak)) return mine().length ? pickSpeaker(v) : create(true); // nobody picked to speak as yet
    else { if (m) S.pick.on = false; mode(!gm && !m && now === v ? (v === 'do' ? 'say' : 'do') : v); }
    drawSpeaker();
  };
  const seg = (v, t, cls = '') => h('button' + cls + (now === v ? '.on' : ''), { 'aria-pressed': String(now === v), onclick: set(v) }, t);
  p.mode.replaceChildren(...(gm ? ['narrate', 'say', 'do'] : ['say', 'do']).map(v => seg(v, v)), m ? seg('move', m.defend ? 'defend' : 'attack', '.atk') : '');
  p.ta.disabled = !gm && !c;
  if (!p.editing) { prefix(p, c?.name, !on && S.mode === 'say'); p.send.textContent = on ? (m.defend ? 'defend' : 'attack') : 'send'; }
  p.ta.placeholder = on ? (m.defend ? 'does what about it?' : 'does what?') : c ? (S.mode === 'do' ? 'does what?' : '') : gm ? 'what happens?' : 'you need a character first';
  p.move.replaceChildren(...(on ? [h('div.move', null, m.defend ? [h('div', null, h('b', { style: `color:${hue(m.f.atk.name)}` }, m.f.atk.name), ` is coming at ${m.c.name} with `, h('b', null, m.f.atk.aspect))]
    : [h('div', null, h('b', null, `${m.c.name}'s turn.`), foes(m.f, m.c.id).length > 1 ? ' who do you go for?' : ` going for ${foes(m.f, m.c.id)[0].name}`), foes(m.f, m.c.id).length > 1 && h('div.pick.sm', null, foes(m.f, m.c.id).map(x => h('button', { 'aria-pressed': String(m.target === x.char), onclick: () => { S.pick.target = x.char; drawSpeaker(); } }, x.name)))].filter(Boolean))] : []));
  p.with.replaceChildren(...(on ? [h('div.with', null, h('div.pick', { role: 'group', 'aria-label': 'using' }, m.c.aspects.map(a => h('button', { disabled: a.cur < 1, 'aria-pressed': String(m.aspect === a.id), onpointerdown: e => e.preventDefault(), onclick: () => { S.pick.aspect = a.id; drawSpeaker(); } }, a.text, pips(a.cur, a.rating)))))] : []));
}
function empty(k) {
  if (k === 'table') return h('div.empty', null, 'out of character stuff goes here.', S.members.length < 2 && h('button.btn', { onclick: invite }, 'copy invite link'));
  if (S.me.gm) return h('div.empty', null, 'nothing has happened yet.', h('button.btn', { onclick: sceneBox }, 'set the first scene'));
  return h('div.empty', null, mine().length ? 'waiting for the story to start.' : 'you need a character.', !mine().length && h('button.btn', { onclick: () => create() }, 'make one'));
}
async function older() {
  const ids = [...S.msgs.keys()], r = await act('older', { p_before: Math.min(...ids) }); if (r.length < 100) S.more = false;
  const p = S.ui.panes[S.tab], hgt = p.scroll.scrollHeight; r.forEach(m => S.msgs.set(m.id, m)); S.fresh = new Set(); draw(); p.scroll.scrollTop = p.scroll.scrollHeight - hgt;
}
function msg(m, prev, k) {
  const isNew = S.fresh.has(m.id) ? '.new' : '', d = m.data;
  const can = (m.member_id === S.me.id || (S.me.gm && !m.visible_to)) && (!['roll', 'attack', 'clash'].includes(m.kind) || S.me.gm || m.member_id === S.me.id);
  const tap = can ? hold(m) : {}, dots = can && h('button.mm', { 'aria-label': 'edit or delete', onclick: e => { e.stopPropagation(); msgMenu(m, e.currentTarget.parentNode); } }, '···'), time = k === 'table' && h('time', { dateTime: m.created_at }, clock(m.created_at));
  const cls = can ? '.mine' : '';
  if (m.kind === 'system') return h('div.m.sys' + isNew, null, time, m.body);
  if (m.kind === 'fight') return h(`div.m.sys.${d.event}${isNew}`, null, m.body);
  if (m.kind === 'scene') return h('div.m.scene' + isNew + cls, tap, m.body, dots);
  if (m.kind === 'narrate') return h('div.m.narrate' + isNew + cls, tap, h('span.b', null, rich(m.body)), dots);
  if (m.kind === 'do') return h('div.m.do' + isNew + cls, tap, h('span.who', { style: `color:${hue(m.speaker)}` }, m.speaker), ' ', h('span.b', null, rich(m.body)), m.edited && h('small', null, 'edited'), dots);
  if (m.kind === 'attack') return h('div.m.do' + isNew + cls, tap, h('span.who', { style: `color:${hue(m.speaker)}` }, m.speaker), ' ', h('span.b', null, rich(m.body)), h('div.used', null, 'against ' + d.target + ' with ' + d.aspect, pips(d.dice, d.dice)), dots);
  if (m.kind === 'clash') return h('div.m.do' + isNew + cls, tap, h('span.who', { style: `color:${hue(m.speaker)}` }, m.speaker), ' ', h('span.b', null, rich(m.body)), h('div.used', null, 'with ' + d.d.aspect),
    h('div.card', null, h('div.vs', null, [d.a, d.d].map(x => h('div', null, h('div.hd', null, h('b', { style: `color:${hue(x.name)}` }, x.name), h('span.asp', null, x.aspect), x.rigged && h('span.tag', null, 'rigged')), h('div.dice', null, x.rolls.map(die), h('span.n', null, plural(x.evens, 'even')))))),
      h('div.verdict', null, d.lines.map(l => h('div', null, l))), [d.a, d.d].flatMap(x => [x.good.length > 0 && h('div.good', null, `${x.name}, pair of ${x.good.join('s, ')}s: something good happens`), x.bad.length > 0 && h('div.badt', null, `${x.name}, pair of ${x.bad.join('s, ')}s: something bad happens`)])), dots);
  if (m.kind === 'call') return h('div.m.card' + isNew + cls, tap, h('div.hd', null, h('b', null, 'roll for it'), h('span.tag', null, `${LEVELS[d.difficulty]}, ${plural(d.difficulty, 'even')}`)), m.body && h('div.asp', null, m.body), callPart(m), dots);
  if (m.kind === 'roll') {
    const fx = isNew ? (d.good.length ? '.bloom' : d.bad.length ? '.blot' : '.new') : '';
    return h('div.m.card' + fx + cls, tap,
      h('div.hd', null, h('b', { style: `color:${hue(m.speaker)}` }, m.speaker), d.aspect ? h('span.asp', null, d.aspect) : h('span.mut', null, plural(d.rolls.length, 'die').replace('dies', 'dice')), d.rigged && h('span.tag', null, 'rigged')),
      h('div.dice', null, d.rolls.map(die)),
      h('div', null, h('span.verdict' + (d.success == null ? '' : d.success ? '.good' : '.badt'), null, d.success == null ? plural(d.evens, 'even') : d.success ? 'success' : 'failure'), d.success != null && h('span.mut', null, `  ${plural(d.evens, 'even')}, ${LEVELS[d.difficulty]} needs ${d.difficulty}`)),
      d.good.length > 0 && h('div.good', null, `pair of ${d.good.join('s, ')}s: something good happens`), d.bad.length > 0 && h('div.badt', null, `pair of ${d.bad.join('s, ')}s: something bad happens`), dots);
  }
  const cont = prev && prev.kind === 'say' && prev.speaker === m.speaker && !d.to === !prev.data.to && d.to === prev.data.to && new Date(m.created_at) - new Date(prev.created_at) < 3e5;
  return h('div.m.say' + (cont ? '' : '.first') + isNew + cls + (d.to ? '.wh' : ''), tap, time, !cont && h('span.who', { style: `color:${hue(m.speaker)}` }, m.speaker, d.to && h('small', null, 'whispers to ' + d.to)), h('span.b', null, rich(m.body)), m.edited && h('small', null, 'edited'), dots);
}
const answered = (m, c) => [...S.msgs.values()].some(x => x.kind === 'roll' && x.data.call === m.id && x.data.char === c.id);
function callPart(m) { // players answer right here. this is the only way they can roll outside a fight
  if (S.me.gm) { const w = S.chars.filter(c => !c.npc && !answered(m, c)).map(c => c.name); return w.length ? h('div.mut.sm', null, 'waiting for ' + w.join(', ')) : null; }
  const c = speaker(); if (!c) return h('div', null, h('button.btn', { onclick: () => create() }, 'make a character first'));
  if (answered(m, c)) return null;
  return h('div.pick', { role: 'group', 'aria-label': 'roll with' }, c.aspects.map(a => h('button', { disabled: a.cur < 1, onclick: go(async () => { notify(await act('roll', { p_char: c.id, p_aspect: a.id, p_call: m.id, p_force: rig() })); await S.sync(); }) }, a.text, pips(a.cur, a.rating))));
}
// press and hold on a phone, right click or the dots on a laptop
function hold(m) {
  let t, x, y, el; const stop = () => { clearTimeout(t); el?.classList.remove('held'); };
  return { onpointerdown: e => { if (e.pointerType === 'mouse' || e.target.closest('button')) return; el = e.currentTarget; x = e.clientX; y = e.clientY; const n = el; el.classList.add('held'); t = setTimeout(() => { stop(); msgMenu(m, n); }, 430); },
    onpointermove: e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) stop(); }, onpointerup: stop, onpointercancel: stop, oncontextmenu: e => { e.preventDefault(); stop(); msgMenu(m, e.currentTarget); } };
}
let shut = null;
function msgMenu(m, near) {
  shut?.(); const own = m.member_id === S.me.id && ['say', 'do', 'narrate', 'scene', 'attack', 'clash'].includes(m.kind), r = near.getBoundingClientRect();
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
    const un = !on && [...S.msgs.values()].some(m => m.channel === k && m.id > last && m.member_id !== S.me.id && m.kind !== 'system');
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
    if (!mv.defend && !mv.target) return toast('who are you going for?'); if (!mv.aspect) return toast('pick what you\'re using');
    q = () => act('fight_act', { p_char: mv.c.id, p_aspect: mv.aspect, p_text: t, p_target: mv.target, p_force: mv.defend ? rig() : null });
  }
  const roll = !q && t.match(/^\/roll\s+(\d+)(?:d6)?(?:\s+(\d))?$/i);
  if (q); else if (roll) q = () => doRoll({ p_dice: +roll[1], p_difficulty: roll[2] ? +roll[2] : null });
  else if (/^\/scene\s/i.test(t)) q = () => act('say', { p_channel: 'game', p_kind: 'scene', p_body: t.slice(7) });
  else if (/^\/narrate\s/i.test(t)) q = () => act('say', { p_channel: 'game', p_kind: 'narrate', p_body: t.slice(9) });
  else if (k === 'table') q = () => act('say', { p_channel: k, p_kind: 'say', p_body: t, p_to: S.whisper });
  else q = () => act('say', { p_channel: k, p_kind: c ? S.mode : 'narrate', p_body: t, p_char: c?.id });
  // sends go out in order, and you can keep typing while the last one is on its way
  p.ta.value = ''; p.send.disabled = true;
  p.queue = (p.queue || Promise.resolve()).then(async () => { try { notify(await q()); S?.sync(); } catch (e) { if (!p.ta.value) { p.ta.value = raw; p.send.disabled = false; } toast(e.message); } });
  return p.queue;
}

// ---------- dialogs ----------
function box(title, build, onclose) {
  const d = h('dialog', { 'aria-label': title, onclick: e => { if (e.target === d) d.close(); }, onclose: () => { d.remove(); onclose?.(); } }), body = h('div.dl');
  const close = () => d.open && d.close(), draw = () => body.replaceChildren(h('div.dh', null, h('h2', null, title), h('button.ic', { onclick: close, 'aria-label': 'close' }, icon(I.x))), ...[build({ close, draw })].flat(9).filter(Boolean));
  draw(); d.append(body); document.body.append(d); d.showModal(); return { close, draw };
}
// destructive buttons ask for a second tap instead of a browser popup
const twice = (cls, label, f) => { let armed = 0; const b = h('button.btn.bad' + cls, { onclick: e => { if (Date.now() - armed > 3500) { armed = Date.now(); b.textContent = 'tap again to ' + label; setTimeout(() => b.textContent = label, 3500); return; } armed = 0; return run(e); } }, label), run = go(f); return b; };
const toggle = (t, on, f) => h('button.tg', { role: 'switch', 'aria-checked': String(!!on), onclick: go(f) }, t, h('i'));
function pickSpeaker(mode) { // gm only
  box('speak as', ({ close }) => [
    h('div.list', null, mine().map(c => h('button' + (S.speak === c.id ? '.on' : ''), { onclick: () => { S.speak = c.id; store.set('speak:' + S.code, c.id); if (typeof mode === 'string') { S.mode = mode; store.set('mode:' + S.code, mode); if (S.pick) S.pick.on = false; } close(); drawSpeaker(); S.ui.panes.game.ta.focus(); } }, c.name, c.npc && h('span.mut.sm', null, 'npc')))),
    h('button.btn', { onclick: () => { close(); create(true); } }, 'new npc')]);
}
function pickWhisper() {
  box('talk to', ({ close }) => { const set = v => { S.whisper = v; close(); drawWhisper(); S.ui.panes.table.ta.focus(); };
    return h('div.list', null, h('button' + (S.whisper ? '' : '.on'), { onclick: () => set(null) }, 'everyone'), S.members.filter(m => m.id !== S.me.id).map(m => h('button' + (S.whisper === m.id ? '.on' : ''), { onclick: () => set(m.id) }, m.name, h('span.mut.sm', null, m.gm ? 'gm, whisper' : 'whisper')))); });
}
function drawWhisper() { const p = S.ui.panes.table, m = S.members.find(x => x.id === S.whisper); if (!m) S.whisper = null; p.as.classList.toggle('set', !!m); p.as.replaceChildren(h('span', null, m ? 'only ' + m.name : 'to everyone')); p.ta.placeholder = m ? 'whisper' : `say something, ${S.me.name}`; }
const rig = () => { const f = S.room.debug && S.rig.match(/[1-6]/g); return f ? f.map(Number) : null; };
async function doRoll(a) { notify(await act('roll', { p_force: rig(), ...a })); if (!wide()) { S.tab = 'game'; drawTabs(); } S.sync(); }
function rollBox() { // gm only
  let c = speaker() || mine().find(x => x.npc) || mine()[0] || null, a = c?.aspects.filter(x => x.cur > 0).sort((x, y) => y.cur - x.cur)[0]?.id || null, n = 2, dif = null;
  box('roll', ({ close, draw: re }) => {
    const as = c?.aspects.find(x => x.id === a), dice = as ? as.cur : n;
    return [
      mine().length > 1 && h('div.who-row', null, mine().map(x => h('button', { 'aria-pressed': String(x === c), onclick: () => { c = x; a = x.aspects.find(y => y.cur > 0)?.id; re(); } }, x.name))),
      h('section', null, h('div.pick', null, c?.aspects.map(x => h('button', { disabled: x.cur < 1, 'aria-pressed': String(x.id === a), onclick: () => { a = x.id; re(); } }, x.text, pips(x.cur, x.rating))), h('button', { 'aria-pressed': String(!as), onclick: () => { a = null; re(); } }, 'just dice')),
        !as && h('div.rate', null, [1, 2, 3, 4, 5, 6].map(i => h('button', { 'aria-pressed': String(i === n), onclick: () => { n = i; re(); } }, i)))),
      h('section', null, h('h3', null, 'difficulty'), h('div.seg', null, LEVELS.map((l, i) => h('button', { 'aria-pressed': String((dif || 0) === i), onclick: () => { dif = i || null; re(); } }, l || 'none', i > 0 && h('small', null, ' ' + i)))),
        dif > dice && h('p.sm.badt', null, `can't succeed: ${plural(dice, 'die').replace('dies', 'dice')} can't make ${dif} evens`)),
      h('button.btn.pri.lg.wide', { onclick: go(async () => { close(); await doRoll({ p_char: as ? c.id : null, p_aspect: as ? a : null, p_dice: as ? null : n, p_difficulty: dif }); }) }, `roll ${dice === 1 ? '1 die' : dice + ' dice'}`)];
  });
}
const sceneBox = () => box('new scene', ({ close }) => { const t = h('input.in', { maxLength: 120, placeholder: 'the ferry terminal, after midnight', 'aria-label': 'scene' }); return h('form.col', { onsubmit: go(async e => { e.preventDefault(); notify(await act('say', { p_channel: 'game', p_kind: 'scene', p_body: t.value })); close(); S.sync(); }) }, t, h('button.btn.pri', { type: 'submit' }, 'set the scene')); });
function gmBox() {
  box('gm', ({ close }) => h('div.list', null,
    h('button', { onclick: () => { close(); sceneBox(); } }, 'new scene'), h('button', { onclick: () => { close(); callBox(); } }, 'call for a roll'), h('button', { onclick: () => { close(); rollBox(); } }, 'roll dice yourself'),
    S.room.fight ? h('button', { onclick: go(async () => { await act('fight_end'); close(); S.sync(); }) }, 'end the fight') : h('button', { onclick: () => { close(); fightBox(); } }, 'start a fight'),
    h('button', { onclick: () => { close(); create(true); } }, 'new npc'),
    S.room.debug && h('button', { onclick: go(async () => { close(); if (S.room.fight) { S.dbg = true; drawFight(); } else await testFight(); }) }, 'debug combat')));
}
function callBox() {
  let dif = 2; const t = h('input.in', { maxLength: 200, placeholder: 'what for? (optional)', 'aria-label': 'what for' });
  box('call for a roll', ({ close, draw: re }) => [h('div.seg', null, LEVELS.slice(1).map((l, i) => h('button', { 'aria-pressed': String(dif === i + 1), onclick: () => { dif = i + 1; re(); } }, l, h('small', null, ' ' + (i + 1))))), t,
    h('button.btn.pri', { onclick: go(async () => { notify(await act('say', { p_channel: 'game', p_kind: 'call', p_body: t.value, p_difficulty: dif })); close(); S.sync(); }) }, 'ask')]);
}
function fightBox() {
  const on = new Set();
  box('who\'s fighting?', ({ close, draw: re }) => [S.chars.length < 2 && h('p.mut', null, 'you need at least two characters or npcs.'),
    h('p.mut.sm', null, 'tap them in turn order.'), h('div.pick', null, S.chars.map(c => h('button', { 'aria-pressed': String(on.has(c.id)), onclick: () => { on.has(c.id) ? on.delete(c.id) : on.add(c.id); re(); } }, on.has(c.id) && h('b', null, [...on].indexOf(c.id) + 1), c.name))),
    h('button.btn.pri', { disabled: on.size < 2, onclick: go(async () => { await act('fight_start', { p_chars: [...on] }); close(); S.sync(); }) }, 'fight')]);
}
function drawFight() {
  const f = S.room.fight, p = S.ui.panes.game; if (!f) { p.fight.replaceChildren(); return; }
  const stick = near(p), dbg = S.me.gm && S.room.debug, up = mover(), name = id => f.fighters.find(x => x.char === id)?.name, mine_ = myMove();
  p.fight.replaceChildren(h('div.fight', null, h('div', null,
    h('div.row', null, h('span.grow.sm', null, f.over ? 'fight over' : [h('span.mut', null, `round ${f.round}, `), f.phase === 'defend' ? `${name(up)} has to answer ${f.atk.name}` : `${name(up)}'s turn`]),
      !f.over && (S.me.gm || (mine_ && f.phase === 'attack')) && h('button.chip', { onclick: go(async () => { await act('fight_skip'); S.sync(); }) }, S.me.gm ? 'skip' : 'pass'),
      dbg && h('button.chip' + (S.dbg ? '.set' : ''), { 'aria-expanded': String(!!S.dbg), onclick: () => { S.dbg = !S.dbg; drawFight(); } }, 'debug'), S.me.gm && h('button.chip', { onclick: go(async () => { await act('fight_end'); S.sync(); }) }, f.over ? 'done' : 'end')),
    f.fighters.map(x => { const c = S.chars.find(c => c.id === x.char); return { ...x, hurt: c ? c.aspects.filter(a => a.cur < a.rating) : x.hurt }; }).map(x => h('div.fr' + (x.out ? '.out' : '') + (x.char === up ? '.up' : ''), null, h('i.now'), h('span.n', { style: `color:${hue(x.name)}` }, x.name), h('span.hurt', null, x.hurt.length ? x.hurt.map(a => h('span', null, a.text, pips(a.cur, a.rating))) : 'unhurt'))),
    dbg && S.dbg && fightDebug(f))));
  if (stick) bottom('game');
}
// combat debugger: play a turn with the result you want, change dice by hand, or run the whole thing
const ODD = [1, 3, 5, 1, 3, 5], EVEN = [2, 4, 6, 2, 4, 6], ATK = ['swings wildly.', 'goes for the knees.', 'throws a chair first, then follows it.', 'feints left and comes in low.'], DEF = ['twists out of the way.', 'takes it on the shoulder and shoves back.', 'was already moving.', 'grabs whatever\'s closest and blocks.'];
const any = a => a[Math.random() * a.length | 0];
async function autoMove(force) { // whoever is up acts, with a canned line and a random aspect
  const f = S.room.fight, id = mover(), c = S.chars.find(c => c.id === id), as = c.aspects.filter(a => a.cur > 0), def = f.phase === 'defend'; if (!as.length) throw new Error(c.name + ' has no dice left');
  const fs = foes(f, id), opp = fs.filter(x => x.npc !== c.npc);
  notify(await act('fight_act', { p_char: id, p_aspect: any(as).id, p_text: any(def ? DEF : ATK), p_target: def ? null : any(opp.length ? opp : fs).char, ...(def && force) })); await S.sync();
}
async function playTurn(want) {
  if (!mover()) return; if (S.room.fight.phase === 'attack') await autoMove(); if (S.room.fight?.phase !== 'defend') return;
  await autoMove(want && { p_force_atk: want === 'atk' ? EVEN : ODD, p_force: want === 'def' ? EVEN : ODD });
}
function fightDebug(f) {
  const busy = g => go(async () => { if (S.dbgBusy) return; S.dbgBusy = true; try { await g(); } finally { S.dbgBusy = false; } }), b = (t, g) => h('button.btn', { onclick: busy(g) }, t);
  return h('div.dbg', null,
    !f.over && [h('div.row.wrap', null, h('span.mut', null, 'play this turn:'), b('fair', () => playTurn()), b('attacker wins', () => playTurn('atk')), b('defender wins', () => playTurn('def')), b('tie', () => playTurn('tie'))),
      h('div.row.wrap', null, h('span.mut', null, 'one step:'), b(`${f.phase === 'defend' ? 'defend' : 'attack'} for them`, () => autoMove()))],
    h('div.row.wrap', null, !f.over && b('play to the end', async () => { for (let i = 0; i < 80 && S?.room.fight && !S.room.fight.over; i++) await playTurn(); }),
      b('restart', async () => { const ids = f.fighters.map(x => x.char); await act('fight_end'); await act('fight_start', { p_chars: ids }); await S.sync(); }), h('button.btn', { 'aria-pressed': String(!!S.auto), onclick: () => { S.auto = !S.auto; drawFight(); npcAuto(); } }, 'npcs act alone: ' + (S.auto ? 'on' : 'off'))),
    f.fighters.map(x => { const c = S.chars.find(c => c.id === x.char); return h('div', null, h('div.mut', null, c.name + '\'s dice'), c.aspects.map((a, i) => { const set = d => go(async () => { await act('save_character', { p_id: c.id, p_name: c.name, p_npc: c.npc, p_template: c.template, p_notes: c.notes, p_aspects: c.aspects.map((y, j) => j === i ? { ...y, cur: y.cur + d } : y) }); await S.sync(); });
      return h('div.ar', null, h('span', null, a.text), h('div.step', null, h('button', { 'aria-label': 'take a die', disabled: a.cur < 1, onclick: set(-1) }, '−'), h('span', null, a.cur), h('button', { 'aria-label': 'give a die', disabled: a.cur >= a.rating, onclick: set(1) }, '+'))); })); }));
}
async function testFight() {
  const me = S.chars.find(c => !c.npc), foe = S.chars.find(c => c.npc && c.name === 'test goblin'), mk = (n, npc, a) => act('save_character', { p_id: null, p_name: n, p_npc: npc, p_template: '', p_notes: '', p_aspects: a.map(([text, rating]) => ({ text, rating })) });
  const a = me ? me.id : await mk('test hero', false, [['stubborn swordsman', 4], ['running away', 3], ['card tricks', 2], ['singing', 1]]), g = foe ? foe.id : await mk('test goblin', true, [['stabbing ankles', 3], ['shrieking', 2]]);
  if (S.room.fight) await act('fight_end'); await act('fight_start', { p_chars: [a, g] }); S.dbg = true; await S.sync();
}
let autoing = false;
async function npcAuto() { // debug: npcs take their own turns
  if (!S?.auto || autoing || S.dbgBusy || !S.me.gm) return; const x = mover() && S.room.fight.fighters.find(x => x.char === mover()); if (!x?.npc) return;
  autoing = true; try { await new Promise(r => setTimeout(r, 900)); if (S?.auto && mover() === x.char) await autoMove(); } catch (e) { toast(e.message); } finally { autoing = false; if (S?.auto) setTimeout(npcAuto, 50); }
}

// ---------- sheets ----------
const adlib = (t, words) => { let i = 0; return t.split('_').flatMap((s, k, a) => k < a.length - 1 ? [s, words(i++)] : [s]); };
function sheet(id) {
  if (!S.chars.length) return create(S.me.gm);
  id = id || (speaker() || mine()[0] || S.chars[0]).id; let edit = null;
  const b = box('sheets', ({ draw: re }) => {
    const c = S.chars.find(x => x.id === id) || S.chars[0], own = mine().includes(c); id = c.id;
    const tabs = h('div.who-row', null, S.chars.map(x => h('button', { 'aria-pressed': String(x === c), onclick: () => { id = x.id; edit = null; re(); } }, x.name)), h('button', { onclick: () => { b.close(); create(S.me.gm); } }, 'new'));
    const save = o => act('save_character', { p_id: c.id, p_name: c.name, p_npc: c.npc, p_template: c.template, p_aspects: c.aspects, p_notes: c.notes, ...o });
    if (edit) {
      const nm = h('input.in', { value: edit.name, maxLength: 60, 'aria-label': 'name', oninput: () => edit.name = nm.value });
      return [tabs, nm, h('div.asps', null, edit.aspects.map((a, i) => h('div.ar', null, h('input.in', { value: a.text, maxLength: 120, 'aria-label': 'aspect', placeholder: 'aspect', oninput: e => a.text = e.target.value }),
        h('div.step', null, h('button', { 'aria-label': 'fewer dice', onclick: () => { a.rating = Math.max(1, a.rating - 1); a.cur = a.rating; re(); } }, '−'), h('span', null, a.rating), h('button', { 'aria-label': 'more dice', onclick: () => { a.rating = Math.min(6, a.rating + 1); a.cur = a.rating; re(); } }, '+'), edit.aspects.length > 1 && h('button', { 'aria-label': 'remove aspect', onclick: () => { edit.aspects.splice(i, 1); re(); } }, '×'))))),
        h('div.row.wrap', null, h('button.btn.pri', { onclick: go(async () => { await save({ p_name: edit.name, p_aspects: edit.aspects }); edit = null; await S.sync(); re(); }) }, 'save'), h('button.btn', { onclick: () => { edit.aspects.push({ text: '', rating: 1 }); re(); } }, 'add aspect'), h('button.btn.ghost', { onclick: () => { edit = null; re(); } }, 'cancel'),
          twice('.ghost', 'delete', async () => { await act('delete_character', { p_id: c.id }); edit = null; await S.sync(); if (S.chars.length) re(); else b.close(); }))];
    }
    const notes = h('textarea.in', { value: c.notes, placeholder: own ? 'notes' : '', readOnly: !own, 'aria-label': 'notes', maxLength: 8000, onchange: go(async () => { await save({ p_notes: notes.value }); S.sync(); }) });
    return [tabs, h('div', null, h('h2', null, c.name), h('p.mut.sm', null, c.npc ? 'npc, only you can see this' : 'played by ' + (S.members.find(m => m.id === c.owner)?.name || '?'))),
      c.template && c.template.split('_').length - 1 === c.aspects.length && h('p.adlib', null, adlib(c.template, i => h('em', null, c.aspects[i].text))),
      h('div.asps', null, c.aspects.map(a => h('div.ar', null, h('span.x' + (a.cur < 1 ? '.spent' : ''), null, a.text), pips(a.cur, a.rating)))),
      (own || c.notes) && notes, own && h('div.row', null, !S.me.gm && mine().length > 1 && speaker() !== c && h('button.btn.pri', { onclick: () => { S.speak = c.id; store.set('speak:' + S.code, c.id); S.fresh = new Set(); b.close(); draw(); } }, 'play as'), h('button.btn', { onclick: () => { edit = { name: c.name, aspects: c.aspects.map(a => ({ ...a })) }; re(); } }, 'edit'))];
  }, () => { if (S) S.sheetOpen = null; });
  S.sheetOpen = () => { if (!edit && document.activeElement?.tagName !== 'TEXTAREA') b.draw(); };
}
function create(npc = false) {
  const T = S.room.templates; let t = 0, words = [], rates = [], name = '';
  box(npc ? 'new npc' : 'new character', ({ close, draw: re }) => {
    const n = T[t].split('_').length - 1, nm = h('input.in', { value: name, maxLength: 60, placeholder: 'name', 'aria-label': 'name', oninput: () => name = nm.value });
    const labels = [];
    return [S.me.gm && toggle('npc, hidden from players', npc, () => { npc = !npc; re(); }), nm,
      T.length > 1 && h('div.list', null, T.map((x, i) => h('button' + (i === t ? '.on' : ''), { onclick: () => { t = i; rates = []; re(); } }, h('span', { style: 'font-family:var(--serif)' }, x.replaceAll('_', '…'))))),
      h('div.adlib', null, adlib(T[t], i => h('input', { value: words[i] || '', maxLength: 120, 'aria-label': `blank ${i + 1}`, autocapitalize: 'off', oninput: e => { words[i] = e.target.value; labels[i].textContent = e.target.value || '…'; } }))),
      h('section', null, h('h3', null, `give each a rating, 1 to ${n}, using each once`), h('div.asps', null, Array.from({ length: n }, (_, i) => h('div.ar', null, labels[i] = h('span.x', null, words[i] || '…'), h('div.rate', null, Array.from({ length: n }, (_, r) => h('button', { 'aria-pressed': String(rates[i] === r + 1), onclick: () => { const o = rates.indexOf(r + 1); if (o >= 0) rates[o] = rates[i]; rates[i] = r + 1; re(); } }, r + 1))))))),
      h('button.btn.pri.lg', { onclick: go(async () => {
        for (let i = 0; i < n; i++) if (!words[i]?.trim()) throw new Error('fill in every blank'); if (Array.from({ length: n }, (_, i) => rates[i]).some(r => !r)) throw new Error('rate every aspect');
        const id = await act('save_character', { p_id: null, p_name: name, p_npc: npc, p_template: T[t], p_aspects: words.slice(0, n).map((w, i) => ({ text: w, rating: rates[i] })), p_notes: '' });
        S.speak = id; store.set('speak:' + S.code, id); /* the gm stays in whatever mode they were in */ close(); await S.sync(); sheet(id); }) }, 'done')];
  });
}

// ---------- menu, notifications, debug ----------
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
    h('section', null, h('button.btn.wide', { onclick: invite }, 'invite'), h('p.mut.sm', null, S.members.map(x => x.name + (x.gm ? ' (gm)' : '')).join(', '))),
    h('section', null, h('h3', null, 'notifications'),
      can ? [toggle('on this device', on, async () => { if (on) { const s = await sub(); if (s) await act('drop_push', { p_endpoint: s.endpoint }); store.set('push:' + S.code, null); on = false; } else { await pushOn(); on = true; } re(); }),
        on && ['game', 'table'].map(k => toggle(k === 'game' ? 'in-game' : 'table talk', S.me.prefs[k], async () => { const p = { ...S.me.prefs, [k]: !S.me.prefs[k] }; await act('set_prefs', { p_game: p.game, p_table: p.table }); S.me.prefs = p; re(); S.sync(); }))]
        : h('p.mut.sm', null, ios && !standalone ? 'on iphone, first add this to your home screen from the share menu. the installed app starts signed out, so copy your recovery code below and paste it there.' : 'this browser can\'t do them.')),
    h('section', null, h('h3', null, 'another device'), rec ? [h('div.code', null, rec), h('div', null, h('button.btn', { onclick: () => copy(rec) }, 'copy'))] : [h('p.mut.sm', null, 'a code that signs you in as yourself elsewhere. keep it private. making a new one kills the old one.'), h('div', null, h('button.btn', { onclick: go(async () => { rec = await act('recovery_code'); re(); }) }, 'get recovery code'))]),
    S.me.gm && h('div.row.wrap', null, h('button.btn', { onclick: () => { close(); roomBox(); } }, 'game settings')),
    S.room.debug && h('div', null, h('button.btn', { onclick: () => { close(); debug(); } }, 'debug')),
    h('button.btn.ghost', { onclick: () => { store.set('last', null); history.replaceState(null, '', location.pathname + location.search); route(); } }, 'leave, or open another game')]);
}
function roomBox() {
  const n = h('input.in', { value: S.room.name, maxLength: 60 }), t = h('textarea.in', { value: S.room.templates.join('\n'), rows: 5 }), look = Look.clean(S.room.look), pick = lookPicker(look); let dbg = S.room.debug, kept = false;
  box('game settings', ({ close, draw: re }) => [h('label.f', null, 'name', n), h('label.f', null, 'character templates, one per line. each _ becomes an aspect', t), pick, toggle('debug tools', dbg, () => { dbg = !dbg; re(); }),
    h('button.btn.pri', { onclick: go(async () => { const T = t.value.split('\n').map(x => x.trim()).filter(Boolean); if (!T.length || T.some(x => { const k = x.split('_').length - 1; return k < 1 || k > 6; })) throw new Error('each template needs 1 to 6 blanks'); await act('update_room', { p_name: n.value, p_templates: T, p_debug: dbg, p_look: look }); kept = true; close(); S.sync(); }) }, 'save')], () => { if (!kept && S) Look.apply(S.room.look); });
}
function debug() {
  const r = h('input.in', { value: S.rig, placeholder: 'e.g. 2 2 3 5', inputMode: 'numeric', oninput: () => S.rig = r.value, 'aria-label': 'rigged dice' });
  box('debug', ({ close, draw: re }) => [
    h('label.f', null, 'rig my rolls. fills the first dice, the rest stay random. empty means fair', r),
    S.me.gm && h('div', null, h('button.btn', { onclick: go(async () => { close(); if (S.room.fight) { S.dbg = true; drawFight(); } else await testFight(); }) }, 'debug combat')),
    h('section', null, h('h3', null, 'see it'), h('div.row.wrap', null,
      h('button.btn', { onclick: () => { close(); throwDice($('#dice'), [{ rolls: Array.from({ length: 6 }, () => 1 + Math.random() * 6 | 0), seed: Math.random() * 1e5 | 0 }]); } }, 'throw dice'),
      h('button.btn', { onclick: () => { close(); throwDice($('#dice'), [{ rolls: [2, 3, 4], seed: Math.random() * 1e5 | 0 }, { rolls: [1, 6, 6], seed: 1 }], { speed: .3 }); } }, 'slow motion'),
      h('button.btn', { onclick: () => { close(); for (const k of ['game', 'table']) S.typing[k].set(S.me.id, Date.now()); drawTyping(); setTimeout(drawTyping, 4100); } }, 'fake typing'),
      h('button.btn', { onclick: go(async () => { const j = await (await fetch(`${API}/functions/v1/push`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, test: true }) })).json(); toast(j.sent ? 'sent' : j.error || 'turn notifications on first'); }) }, 'test notification'))),
    h('section', null, h('h3', null, 'second player'), h('p.mut.sm', null, 'opens this room in a new tab as somebody else.'), h('div', null, h('button.btn', { onclick: () => window.open(`${location.pathname}?p=${(+slot || 1) + 1}#${S.code}`, '_blank') }, 'open test player'))),
    S.me.gm && h('div', null, twice('', 'wipe all messages', async () => { await act('debug_wipe'); close(); S.sync(); }))]);
}

// ---------- boot ----------
const vv = window.visualViewport; if (vv && ios) { const f = () => { document.documentElement.style.setProperty('--vh', vv.height + 'px'); scrollTo(0, 0); }; vv.addEventListener('resize', f); f(); }
addEventListener('resize', () => S?.me && (drawTabs(), markRead()));
try { navigator.serviceWorker?.register('sw.js').catch(() => {}); } catch {}
route();
