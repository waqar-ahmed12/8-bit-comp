'use strict';
/* bench-ui.js: the open bench on the screen. Placing, wiring, editing, time, probe and meter.
   The panels beside it are in bench-panels.js, saving is in bench-save.js. */
const Desk = ((S, L, H, D) => {
const { CHIPS, MODULES, legs, posts, holes, local } = S;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), tag = id => id.slice(id.lastIndexOf('/') + 1), last = L.last;
const TWO = ['led', 'resistor', 'cap', 'diode'], REACH = 24;                       // the wires of a small part reach 24 holes
const PLAIN = { led: 'LED', resistor: 'Resistor', cap: 'Capacitor', diode: 'Diode', pot: 'Potentiometer', switch: 'Switch', button: 'Button', board: 'Breadboard', supply: 'Supply', label: 'Label', wire: 'Wire' };
const titleOf = it => PLAIN[it.t] || MODULES[it.t]?.short || it.t;

/* ---------- State ----------
   items: everything on the bench. Each change makes a new list, so the old one is all that undo needs. */
const st = { id: '', name: 'My bench', items: [], dead: new Set(), past: [], future: [], sel: new Set(), pace: 1, slow: 2e-8, tool: '', colour: 'green', damage: true, clip: null, marked: new Set() };
let sim = new S.Bench(), scene = { pre: '', items: st.items }, C = {}, dpr = 1, open = false, raf = 0, last0 = 0, lag = 1, slowFor = 0, sig = 0, dirtyBase = true, dirtyTop = true;
let view = { x: 0, y: 0, k: 14, w: 100, h: 100 }, home = null;                       // home: the view of the bench while a part is open
let wire = null, carry = null, drag = null, hover = null, glow = null, cursor = null, reading = null, ruler = null, mouse = { x: 0, y: 0, touch: false, over: false };
const ui = {}, on = {};                                                             // elements; and what the panels want to hear about
const tell = (what, ...a) => on[what]?.forEach(f => f(...a)), listen = (what, f) => (on[what] ||= []).push(f);
const place = () => sim.places?.get(scene.pre), boards = () => scene.items.filter(i => i.t === 'board'), inner = () => !!scene.pre, item = id => scene.items.find(i => i.id === id);

/* ---------- Changing the bench ---------- */
function commit(items, sel) { if (items === st.items) return; st.past.push(st.items); if (st.past.length > 300) st.past.shift(); st.future = []; put(items, sel); }
function put(items, sel = st.sel) {
  st.items = items; const ids = new Set(items.map(i => i.id));
  st.sel = new Set([...sel].filter(id => ids.has(id))); for (const id of st.dead) if (!ids.has(id.split('/')[0])) st.dead.delete(id);
  reload(); tell('change'); tell('select');
}
// Read the wiring again
function reload() {
  sim.damage = st.damage; sim.load(st.items, [...st.dead]);
  if (scene.pre && !sim.copies.has(scene.pre)) leave(); scene.items = scene.pre ? insides(scene.pre) : st.items;
  if (glow) glow = lines(glow.at); dirtyBase = dirtyTop = true;
}
// Undo leaves the switches where they stand now
const asNow = items => { const now = new Map(st.items.map(i => [i.id, i])); return items.map(i => ['switch', 'button'].includes(i.t) && now.has(i.id) && now.get(i.id).on !== i.on ? { ...i, on: now.get(i.id).on } : i); };
function undo() { if (!st.past.length) return; st.future.push(st.items); drop(); put(asNow(st.past.pop())); }
function redo() { if (!st.future.length) return; st.past.push(st.items); drop(); put(asNow(st.future.pop())); }
const edit = (id, more) => commit(st.items.map(i => i.id === id ? { ...i, ...more } : i));
function remove(ids = st.sel) { const { all } = L.along(st.items, ids), n = [...all].length; if (!n) return; commit(st.items.filter(i => !all.has(i.id)), new Set()); say2(n === 1 ? 'Removed. Ctrl+Z brings it back.' : `${n} parts and wires removed. Ctrl+Z brings them back.`); }
function replace(id) { for (const d of [...st.dead]) if (d === id || d.startsWith(id + '/')) { st.dead.delete(d); sim.parts.delete(d); } for (const k of [...sim.parts.keys()]) if (k === id || k.startsWith(id + '/')) sim.parts.delete(k); reload(); tell('change'); tell('select'); say2(`${tag(id)} is new again.`); }
function turnSel() { if (carry) { spin(); return; } if (!st.sel.size) return; const r = L.rotate(st.items, st.sel); if (r.why) say2(plain(r.why)); else commit(r.items); }
function group(together) { let g = 0; if (together) for (const i of st.items) g = Math.max(g, i.g || 0); commit(st.items.map(i => { if (!st.sel.has(i.id)) return i; const n = { ...i }; if (together) n.g = g + 1; else delete n.g; return n; })); say2(together ? 'Grouped. A click on one of them now selects all.' : 'The group is dissolved.'); }
const plain = t => t.replace(/\{([\w/]+)\}/g, (_, id) => tag(id));
// A switch or button. While the bench stands still or runs in slow motion, the bouncing of the contact is skipped.
function flip(id, want) {
  const p = sim.parts.get(id); if (!p) return; const to = want ?? !p.pos; if (+to === p.pos) return;
  const rest = sim.flip(id, to) - sim.t;
  if (!id.includes('/')) { st.items = st.items.map(i => i.id === id ? { ...i, on: !!to } : i); if (!scene.pre) scene.items = st.items; }
  if (st.pace < 0.01) { if (rest > 0) sim.run(rest, 300); sim.still(); }
  dirtyTop = true; tell('change'); tell('live');
}

/* ---------- The inside of a part ---------- */
const laid = new Map(), copies = new WeakMap();
function insides(pre) {
  const c = sim.copies.get(pre); if (copies.has(c)) return copies.get(c);
  let ways = laid.get(c.from.name); if (!ways) laid.set(c.from.name, ways = new Map(L.lay(c.from.items).filter(i => i.t === 'wire').map(i => [i.id, i.p])));
  const out = c.items.map(i => i.t === 'wire' ? { ...i, p: ways.get(i.id.slice(pre.length)) } : i); copies.set(c, out); return out;
}
function enter(id) { drop(); home ||= { ...view }; scene = { pre: id + '/', items: insides(id + '/') }; st.sel = new Set(); fit(); tell('scene'); tell('select'); dirtyBase = dirtyTop = true; say2(`The inside of ${tag(id)}, live. You can probe and ask here, but not change it.`); }
function leave() { if (!scene.pre) return; const up = scene.pre.split('/').slice(0, -2); scene = up.length ? { pre: up.join('/') + '/', items: insides(up.join('/') + '/') } : { pre: '', items: st.items }; if (!scene.pre && home) { Object.assign(view, { x: home.x, y: home.y, k: home.k }); home = null; } st.sel = new Set(); glow = null; tell('scene'); tell('select'); dirtyBase = dirtyTop = true; }

/* ---------- Where is what ---------- */
const LETTER = { 4: 'a', 5: 'b', 6: 'c', 7: 'd', 8: 'e', 11: 'f', 12: 'g', 13: 'h', 14: 'i', 15: 'j' };
// "c12", "B2 c12", "upper + rail", "+ of V1"
function spot([x, y]) {
  for (const it of scene.items) { const n = posts(it), k = n ? legs(it).findIndex(q => q[0] === x && q[1] === y) : -1; if (k >= 0) return `${n[k].replace('-', '−')} of ${tag(it.id)}`; }
  const all = boards(), b = all.find(b => S.strip(b, x, y)); if (!b) return 'the table';
  const [c, q] = local(b, x, y), pre = all.length > 1 ? tag(b.id) + ' ' : '';
  return LETTER[q] ? `${pre}${LETTER[q]}${c + 1}` : `${pre}${q < 2 ? 'upper' : 'lower'} ${q % 18 ? '−' : '+'} rail`;
}
// All holes, terminals and wires that are joined with a point: the metal strip itself, and what wires add to it
function lines(at) {
  const key = sim.at(...at, place()); if (!key) return null;
  const n = sim.nets.get(key), here = k => k.startsWith(scene.pre) && !k.slice(scene.pre.length).includes('/'), spots = k => { const id = k.slice(0, k.lastIndexOf(':')), it = item(id); return !it ? [] : it.t === 'board' ? holes(it, k) : [legs(it)[posts(it).indexOf(k.slice(id.length + 1))]]; };
  const others = n === undefined ? [] : sim.strips[n].filter(k => k !== key && k.includes(':') && here(k));
  return { at, key, near: spots(key), far: others.flatMap(spots), rows: others.length, wires: new Set(n === undefined ? [] : sim.on[n].filter(m => !sim.parts.has(m.id) && H.inside(m.id, scene.pre)).map(m => m.id)) };
}
const away = (p, x, y) => { let best = Infinity, at = 0; for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]], u = b[0] - a[0], v = b[1] - a[1], t = clamp(((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v || 1), 0, 1), d = Math.hypot(a[0] + t * u - x, a[1] + t * v - y); if (d < best) { best = d; at = i - 1; } } return [best, at]; };
function covers(it, x, y) {
  if (it.p) { const [mx, my, len, a] = D.mid(it), u = (x - mx) * Math.cos(a) + (y - my) * Math.sin(a), v = (y - my) * Math.cos(a) - (x - mx) * Math.sin(a), [w, h] = it.t === 'resistor' ? [clamp((len - 0.8) / 2, 0.55, 1.2), 0.5] : it.t === 'diode' ? [0.75, 0.45] : it.t === 'cap' && it.uf < 1 ? [0.85, 0.5] : [1, 1]; return Math.abs(u) <= w && Math.abs(v) <= h; }
  const b = L.body(it); return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
}
// What is under this point of the bench. wiring: holes win over everything. fat: a finger, not a mouse
function hit(x, y, { wiring, fat } = {}) {
  const r = px => px / view.k, list = scene.items; let best = null, d0 = Math.max(0.75, r(fat ? 18 : 9));
  for (const it of list) if (posts(it)) legs(it).forEach((at, leg) => { const d = Math.hypot(at[0] - x, at[1] - y); if (d < d0) { d0 = d; best = { kind: 'post', it, leg, at }; } });
  if (best) return best;
  const at = [Math.round(x), Math.round(y)], key = L.hole(boards(), ...at), hole = key && Math.hypot(at[0] - x, at[1] - y) < Math.max(0.47, r(6)) ? { kind: 'hole', at, key } : null;
  if (wiring && hole) return hole;
  for (let i = list.length - 1; i >= 0; i--) { const it = list[i]; if (it.t !== 'board' && it.t !== 'wire' && covers(it, x, y)) { const m = MODULES[it.t], key = m?.keys?.find(q => Math.abs(q[1] + it.x - x) < 1.6 && Math.abs(q[2] + it.y - y) < 0.8), knob = m?.knobs?.find(q => Math.hypot(q[1] + it.x - x, q[2] + it.y - y) < 1.1), power = it.t === 'supply' && x < it.x - 5 && y > it.y + 2.3; return { kind: 'part', it, key: key?.[0], knob: knob?.[0], power }; } }
  let line = null, d1 = Math.max(0.3, r(fat ? 12 : 5)), seg = 0;
  for (const it of list) if (it.t === 'wire') { const [d, k] = away(it.p, x, y); if (d < d1) { d1 = d; line = it; seg = k; } }
  if (line && (!hole || d1 < Math.max(0.2, r(3)))) return { kind: 'wire', it: line, seg };
  if (hole) return hole;
  for (const it of boards()) if (covers(it, x, y)) return { kind: 'board', it };
  return null;
}
// The nearest point that the probe or the meter can touch: a hole, a terminal, a leg, a wire. Returns a function, so that it stays true after changes.
function touchable(x, y, fat) {
  const t = hit(x, y, { wiring: true, fat }); if (!t || t.kind === 'board') return null;
  if (t.at) return { at: t.at, name: spot(t.at), key: () => sim.at(...t.at, place()) };
  if (t.kind === 'wire') { const id = t.it.id; return { at: t.it.p[0], name: `wire ${tag(id)}`, key: () => { const w = item(id); return w ? sim.at(...w.p[0], place()) || sim.at(...last(w), place()) || id + '.0' : null; } }; }
  const id = t.it.id, all = legs(t.it); if (!all.length) return null;
  const k = all.map((q, i) => [Math.hypot(q[0] - x, q[1] - y), i]).sort((a, b) => a[0] - b[0])[0][1], chip = CHIPS[t.it.t];
  return { at: all[k], name: chip ? `${tag(id)} pin ${k + 1} (${chip.pins[k]})` : `a leg of ${tag(id)}`, key: () => { const it = item(id); return it ? sim.at(...legs(it)[k], place()) || `${id}.${k}` : null; } };
}

/* ---------- Moving about ---------- */
const bench = (sx, sy) => [(sx - view.x) / view.k, (sy - view.y) / view.k], snapTo = v => Math.round(v * dpr) / dpr;
function zoom(f, sx = view.w / 2, sy = view.h / 2) { const [x, y] = bench(sx, sy); view.k = clamp(view.k * f, 1.5, 70); view.x = snapTo(sx - x * view.k); view.y = snapTo(sy - y * view.k); dirtyBase = dirtyTop = true; tell('view'); }
function pan(dx, dy) { view.x = snapTo(view.x + dx); view.y = snapTo(view.y + dy); dirtyBase = dirtyTop = true; }
// The part of the canvas that no panel covers
function room() { const r = ui.top.getBoundingClientRect(), b = { l: 0, t: 0, r: view.w, d: view.h }; for (const e of ui.root.querySelectorAll('[data-side]')) { if (e.hidden || !e.offsetParent) continue; const q = e.getBoundingClientRect(), s = getComputedStyle(e).getPropertyValue('--side').trim() || e.dataset.side; if (s === 'left') b.l = Math.max(b.l, q.right - r.left); if (s === 'right') b.r = Math.min(b.r, q.left - r.left); if (s === 'top') b.t = Math.max(b.t, q.bottom - r.top); if (s === 'bottom') b.d = Math.min(b.d, q.top - r.top); } if (b.r - b.l < 80) { b.l = 0; b.r = view.w; } if (b.d - b.t < 80) { b.t = 0; b.d = view.h; } return b; }
function fit(ids) {
  const list = scene.items.filter(i => !ids || ids.has(i.id)), b = room(); if (!list.length) { view.k = 14; view.x = snapTo((b.l + b.r) / 2 - 31 * 14); view.y = snapTo((b.t + b.d) / 2 - 10 * 14); dirtyBase = dirtyTop = true; return; }
  let q = [Infinity, Infinity, -Infinity, -Infinity]; for (const it of list) { const e = L.body(it); q = [Math.min(q[0], e[0]), Math.min(q[1], e[1]), Math.max(q[2], e[2]), Math.max(q[3], e[3])]; }
  view.k = clamp(Math.min((b.r - b.l - 24) / (q[2] - q[0]), (b.d - b.t - 24) / (q[3] - q[1])), 1.5, ids ? view.k : 22); view.x = snapTo((b.l + b.r) / 2 - (q[0] + q[2]) / 2 * view.k); view.y = snapTo((b.t + b.d) / 2 - (q[1] + q[3]) / 2 * view.k); dirtyBase = dirtyTop = true; tell('view');
}
// Bring these parts into sight and mark them
function show(ids) {
  const list = [...ids].filter(Boolean), pre = list[0] ? list[0].slice(0, list[0].lastIndexOf('/') + 1) : '';
  if (pre !== scene.pre) { while (scene.pre) leave(); if (pre) enter(pre.slice(0, -1)); }
  st.marked = new Set(list); const b = room(), out = scene.items.filter(i => st.marked.has(i.id)).some(i => { const q = L.body(i); return q[0] * view.k + view.x < b.l || q[2] * view.k + view.x > b.r || q[1] * view.k + view.y < b.t || q[3] * view.k + view.y > b.d; });
  if (out) fit(st.marked); dirtyTop = true;
}

/* ---------- Placing ----------
   carry: something rigid, or many things at once, that follow the pointer. wire: a wire, or a part with two legs that is placed leg by leg. */
function take(t, props = {}, n = 1) {
  drop(); st.sel = new Set(); tell('select'); if (inner()) { while (scene.pre) leave(); }
  if (TWO.includes(t)) { wire = { t, props, from: null }; say2(FIRST(t)); }
  else { const it = { id: 'NEW1', t, x: 0, y: 0, r: 0, ...props }, all = legs(it), c = L.body(it); carry = { list: [it], base: mouse.touch || cursor ? all[0] || [0, 0] : [Math.round((c[0] + c[2]) / 2), Math.round((c[1] + c[3]) / 2)], one: true, again: false, t, props }; say2(mouse.touch ? `${titleOf(it)}: tap ${CHIPS[t] ? 'the hole for pin 1, the lower left pin' : 'where it should go'}.` : `${titleOf(it)}: click where it should go. R turns it, Esc puts it back.`); }
  dirtyTop = true; tell('tool');
}
const FIRST = t => t === 'led' ? 'LED: choose the hole for the long leg (+).' : t === 'diode' ? 'Diode: choose the hole where the current goes in.' : t === 'cap' ? 'Capacitor: choose the hole for the first leg (+).' : 'Resistor: choose the hole for the first leg.';
const SECOND = t => t === 'led' ? 'Now the hole for the short leg (−).' : t === 'diode' ? 'Now the hole where it comes out, at the ring.' : 'Now the hole for the second leg.';
// Where the thing in the hand would land when the pointer is at x, y. A chip looks for holes nearby.
function landing(x, y) {
  const c = carry, dx = Math.round(x - c.base[0]), dy = Math.round(y - c.base[1]), go = (u, v) => c.list.map(i => i.p ? { ...i, p: i.p.map(([a, b]) => [a + u, b + v]) } : { ...i, x: i.x + u, y: i.y + v }), rest = c.rest || st.items;
  let list = go(dx, dy);
  const bs = L.boardsOf(c.list);                                                       // a board clicks onto its neighbours
  if (bs.length === 1) { const b = bs[0]; for (const o of L.boardsOf(rest)) if (!(o.r || 0) && !(b.r || 0)) for (const [u, v] of [[o.x + o.n + 1, o.y], [o.x - b.n - 1, o.y], [o.x, o.y + 21], [o.x, o.y - 21]]) if (Math.abs(u - b.x - dx) < 5 && Math.abs(v - b.y - dy) < 5) { const near = go(u - b.x, v - b.y); if (!L.fits(rest, near)) return { list: near, why: '' }; } }
  else if (c.list.length === 1 && !posts(c.list[0]) && legs(c.list[0]).length) {
    const near = L.boardsOf(rest), plugged = l => legs(l[0]).every(([a, b]) => L.hole(near, a, b));
    for (const [u, v] of SNAP) { const l = go(dx + u, dy + v); if (plugged(l) && !L.fits(rest, l)) return { list: l, why: '' }; }
  }
  if (c.rails) list = L.seat(rest, list, c.rails);
  return { list, why: L.fits(rest, list) };
}
const SNAP = []; for (let u = -2; u <= 2; u++) for (let v = -3; v <= 3; v++) SNAP.push([u, v]); SNAP.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
function spin() { const c = carry; if (c.list.length > 1) { const r = L.rotate(c.list, new Set(c.list.map(i => i.id))); c.list = r.items; c.rails = null; } else if (c.list[0].p) return; else { const it = c.list[0]; c.list = [{ ...it, r: ((it.r || 0) + (CHIPS[it.t] && !CHIPS[it.t].row ? 2 : 1)) % 4 }]; if (!mouse.touch) { const b = L.body(c.list[0]); c.base = [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2)]; } } dirtyTop = true; }
function land(x, y, again) {
  const { list, why } = landing(x, y); if (why) { say2(plain(why)); return false; }
  const c = carry, fresh = c.fresh === false ? list : L.copy(st.items, list);
  if (!again) carry = null; commit([...(c.rest || st.items), ...fresh], new Set(again ? [] : fresh.map(i => i.id))); tell('tool');
  if (!again && fresh.length === 1) { say2(`${tag(fresh[0].id)}: ${titleOf(fresh[0])}.`); tell('placed', fresh[0]); }
  return true;
}
// The colour of a new wire: red for +, black for −, otherwise the chosen one
function colourFor(...ends) { for (const at of ends) { const k = at && sim.at(...at, place()); if (!k) continue; if (/:(\+|r0|r18)$/.test(k)) return 'red'; if (/:(-|r1|r19)$/.test(k)) return 'black'; } return st.colour; }
function start(at) { glow = lines(at); wire = { t: 'wire', from: at }; const n = glow?.rows || 0, row = glow?.near.length === 5; say2(`${spot(at)}. ${glow?.near.length > 1 ? `These ${row ? 'five' : glow.near.length} holes are one strip of metal${n ? `, and wires join it with ${n} more ${n === 1 ? 'strip' : 'strips'}` : ''}. ` : ''}${mouse.touch ? 'Tap' : 'Click'} a second hole for a wire.`, [['Explain', () => tell('explain', at)], ['Stop', drop]]); dirtyTop = true; }
// The free hole for a leg that is meant for this spot
function legFor(t) { if (!t?.at) return null; const at = t.kind === 'post' ? t.at : L.free(st.items, ...t.at); if (!at) say2('All five holes of this row are taken. A wire from this row to an empty one makes room.'); return at; }
function connect(t) {
  const w = wire, at = legFor(t); if (!at) return;
  if (!w.from) { w.from = at; glow = lines(at); say2(SECOND(w.t)); dirtyTop = true; return; }
  if (at[0] === w.from[0] && at[1] === w.from[1]) return drop();
  if (w.t !== 'wire') { if (Math.hypot(at[0] - w.from[0], at[1] - w.from[1]) > REACH) return say2(`Its legs reach ${REACH} holes at most. Use a wire for the rest.`); finish({ t: w.t, ...w.props, p: [w.from, at] }, true); return; }
  finish({ t: 'wire', color: colourFor(w.from, at), p: L.route(st.items, w.from, at) });
}
function finish(it, select) { const n = { id: L.namer(st.items)(it.t), ...it }, same = wire; wire = null; glow = null; commit([...st.items, n], new Set(select ? [n.id] : [])); tell('tool'); if (select) { say2(`${n.id}: ${titleOf(n)}.`); tell('placed', n); if (same.again) take(same.t, same.props); } else say2(`Wire from ${spot(n.p[0])} to ${spot(last(n))}.`); }
// Put everything back that is in the hand
function drop() { const had = wire || carry; wire = carry = drag = glow = null; st.marked = new Set(); dirtyBase = dirtyTop = true; if (had) { say2(''); tell('tool'); } return !!had; }
function copySel(cut) { if (!st.sel.size) return; const all = cut ? L.along(st.items, st.sel).all : L.withWiring(st.items, st.sel), list = st.items.filter(i => all.has(i.id)); st.clip = { list, rails: L.onRail(st.items, list) }; if (cut) remove(all); else say2(list.length === 1 ? 'Copied. Ctrl+V pastes it.' : `Copied: ${list.length} parts and wires, with the wiring between them.`, [['Paste', () => paste()]]); tell('tool'); }
function paste(clip = st.clip) { if (!clip?.list.length) return; while (scene.pre) leave(); drop(); st.sel = new Set(); tell('select'); const b = clip.list.map(L.body), l = Math.min(...b.map(q => q[0])), t = Math.min(...b.map(q => q[1])), r = Math.max(...b.map(q => q[2])), d = Math.max(...b.map(q => q[3])); carry = { list: clip.list, base: [Math.round((l + r) / 2), Math.round((t + d) / 2)], rails: clip.rails, one: clip.list.length === 1 }; say2(`${mouse.touch ? 'Tap' : 'Click'} where the copy should go.`); dirtyTop = true; tell('tool'); }
// Put a finished circuit where there is room: below everything else
function drop2(list, sel) { const below = st.items.length ? Math.max(...st.items.map(i => L.body(i)[3])) : 0, left = st.items.length ? Math.min(...boardsOr(st.items)) : 0, top = Math.min(...list.map(i => L.body(i)[1])), side = Math.min(...boardsOr(list)), fresh = L.copy(st.items, L.lay(list), Math.round(left - side), st.items.length ? Math.ceil(below - top + 2) : 0); commit([...st.items, ...fresh], sel ? new Set(fresh.map(i => i.id)) : new Set()); fit(new Set(fresh.map(i => i.id))); return fresh; }
const boardsOr = list => (L.boardsOf(list).length ? L.boardsOf(list) : list).map(i => i.x ?? i.p[0][0]);

/* ---------- Pointer ---------- */
const fingers = new Map(); let pinch = null, held = null, holding = 0;
const groupOf = it => it.g ? st.items.filter(i => i.g === it.g).map(i => i.id) : [it.id];
function select(it, more) { const ids = groupOf(it); if (more) { const all = ids.every(i => st.sel.has(i)); st.sel = new Set(st.sel); ids.forEach(i => all ? st.sel.delete(i) : st.sel.add(i)); } else st.sel = new Set(ids); st.marked = new Set(); dirtyTop = true; tell('select'); }
const where = e => { const r = ui.top.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function down(e) {
  const [sx, sy] = where(e); mouse = { x: sx, y: sy, touch: e.pointerType !== 'mouse', over: true }; cursor = null; ui.top.focus({ preventScroll: true }); ui.top.setPointerCapture?.(e.pointerId);
  fingers.set(e.pointerId, [sx, sy]); hush();
  if (fingers.size === 2) { cancelHold(); drag = null; const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k, at: bench((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) }; return; }
  const [x, y] = bench(sx, sy), fat = mouse.touch;
  drag = { sx, sy, x, y, vx: view.x, vy: view.y, kind: e.button === 1 || e.button === 0 && spaceHeld ? 'pan' : '', t: null, shift: e.shiftKey, right: e.button === 2 };
  if (spaceHeld) spaceHeld.used = true;
  if (drag.kind || drag.right) return;
  if (st.tool === 'probe') { probe(x, y, fat); drag.kind = fat ? 'probe' : ''; return; }
  if (st.tool || carry || wire) return;
  drag.end = st.sel.size === 1 ? handle(x, y, fat) : null; if (drag.end) return;
  const t = drag.t = hit(x, y, { fat });
  if (t?.kind === 'part' && !e.shiftKey && !fat) press(t);
  if (fat && t?.it) holding = setTimeout(() => { if (drag && !drag.kind) { drag.long = true; select(t.it); navigator.vibrate?.(10); } }, 450);
}
const cancelHold = () => clearTimeout(holding);
// Buttons act while they are held down
function press(t) { const id = t.key ? `${t.it.id}/${t.key}` : t.it.t === 'button' ? t.it.id : ''; if (!id || sim.parts.get(id)?.pos) return; held = id; flip(id, true); }
function release() { if (held) { const id = held; held = null; flip(id, false); } }
function move(e) {
  const [sx, sy] = where(e); mouse.x = sx; mouse.y = sy; mouse.over = true; if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [sx, sy]);
  if (pinch && fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; view.k = clamp(pinch.k * d / pinch.d, 1.5, 70); view.x = snapTo(mx - pinch.at[0] * view.k); view.y = snapTo(my - pinch.at[1] * view.k); dirtyBase = dirtyTop = true; tell('view'); return; }
  const [x, y] = bench(sx, sy), g = drag; if (cursor && e.pointerType === 'mouse') { cursor = null; dirtyTop = true; }
  if (!g) { if (e.pointerType === 'mouse') over(x, y); return; }
  if (g.kind === 'probe') return probe(x, y, true);
  if (!g.kind && Math.hypot(sx - g.sx, sy - g.sy) > (mouse.touch ? 9 : 4) && !g.long) { cancelHold(); begin(g); }
  if (g.kind === 'pan') { view.x = snapTo(g.vx + sx - g.sx); view.y = snapTo(g.vy + sy - g.sy); dirtyBase = dirtyTop = true; }
  else if (g.kind === 'box') { g.x2 = x; g.y2 = y; dirtyTop = true; }
  else if (g.kind === 'move') { const c = carry; c.now = [x - g.x + c.base[0], y - g.y + c.base[1]]; dirtyTop = true; }
  else if (g.kind === 'bend') { const flat = g.p[g.seg][1] === g.p[g.seg + 1][1], to = Math.round(2 * (flat ? y : x)) / 2; g.q = L.bend(g.p, g.seg, to); dirtyTop = true; }
  else if (g.kind === 'end') { const t = hit(x, y, { wiring: true }); g.to = t?.at || [Math.round(x), Math.round(y)]; dirtyTop = true; }
  else if (g.kind === 'wire' || carry || wire) dirtyTop = true;
}
// The pointer has moved far enough: what kind of dragging is this?
function begin(g) {
  const t = g.t; ui.top.classList.add('grab');
  if (g.right) return;
  if (g.end) { g.kind = g.end.kind; Object.assign(g, g.end); dirtyBase = true; return; }
  if (carry || wire) { if (mouse.touch) g.kind = 'pan'; return; }
  if (st.tool || inner()) { g.kind = 'pan'; return; }
  if (g.shift) { g.kind = 'box'; g.x2 = g.x; g.y2 = g.y; g.keep = [...st.sel]; return; }
  if (t?.at && !mouse.touch) { const at = legFor(t); if (at) { start(at); g.kind = 'wire'; } return; }
  if (t?.it && (t.kind !== 'board' && !mouse.touch && !held || st.sel.has(t.it.id))) {
    release(); if (!st.sel.has(t.it.id)) select(t.it);
    const { all } = L.along(st.items, st.sel), list = st.items.filter(i => all.has(i.id)); g.kind = 'move';
    carry = { list, base: [g.x, g.y], rest: st.items.filter(i => !all.has(i.id)), fresh: false, one: list.length === 1, rails: L.onRail(st.items, list), hide: all, now: [g.x, g.y] }; dirtyBase = true; return;
  }
  g.kind = 'pan';
}
function up(e) {
  cancelHold(); fingers.delete(e.pointerId); ui.top.classList.remove('grab'); if (pinch) { if (!fingers.size) pinch = null; return; }
  const g = drag, [sx, sy] = where(e), [x, y] = bench(sx, sy), fat = mouse.touch; drag = null; const was = held; release();
  if (e.type === 'pointercancel') { if (g?.kind === 'move') carry = null; dirtyBase = dirtyTop = true; return; }
  if (!g) return;
  if (g.right) { const t = hit(x, y); if (t?.it && !g.kind) select(t.it); return; }
  if (g.kind === 'box') { const [l, r] = [Math.min(g.x, x), Math.max(g.x, x)], [a, b] = [Math.min(g.y, y), Math.max(g.y, y)], inBox = it => { const q = L.body(it), pts = it.p || [[q[0], q[1]], [q[2], q[3]]]; return pts.every(p => p[0] >= l && p[0] <= r && p[1] >= a && p[1] <= b); }; st.sel = new Set([...(g.keep || []), ...st.items.filter(inBox).flatMap(groupOf)]); tell('select'); dirtyTop = true; return; }
  if (g.kind === 'move') { const c = carry; carry = null; dirtyBase = dirtyTop = true; const [u, v] = c.now; moveTo(c, u, v); return; }
  if (g.kind === 'bend') { dirtyBase = true; if (g.q) edit(g.id, { p: g.q }); return; }
  if (g.kind === 'end') { dirtyBase = true; if (g.to) plug(g.id, g.which, g.to); return; }
  if (g.kind === 'wire') { const t = hit(x, y, { wiring: true }); if (t?.at) connect(t); else drop(); return; }
  if (g.kind || g.long) return;
  if (was) { if (!was.includes('/')) say2(`${tag(was)} was pressed.`, [['Select it', () => select(item(was))]]); return; }
  click(x, y, { fat, shift: e.shiftKey, t: g.t, end: g.end });
}
// A dragged part is put down. It goes back if it does not fit.
function moveTo(c, u, v) {
  carry = c; const { list, why } = landing(u, v); carry = null; if (why) { say2(plain(why)); return; }
  const a = c.list[0], b = list[0], dx = a.p ? b.p[0][0] - a.p[0][0] : b.x - a.x, dy = a.p ? b.p[0][1] - a.p[0][1] : b.y - a.y; if (!dx && !dy) return;
  if (c.list.some(i => i.t === 'board' || posts(i))) return commit(L.shift(st.items, st.sel, dx, dy));
  const now = new Map(list.map(i => [i.id, i])); commit(st.items.map(i => now.get(i.id) || i));
}
// Move one end of a wire or one leg of a part
function plug(id, which, to) {
  const it = st.items.find(i => i.id === id), rest = st.items.filter(i => i.id !== id), hole = L.hole(L.boardsOf(st.items), ...to), at = hole ? L.free(rest, ...to) : to; if (!at) { say2('All five holes of this row are taken.'); return; }
  const ends = [it.p[0], last(it)]; ends[which] = at; if (ends[0] + '' === ends[1] + '') return;
  if (it.t !== 'wire' && Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1]) > REACH) return say2(`Its legs reach ${REACH} holes at most.`);
  edit(id, { p: it.t === 'wire' ? L.route(rest, ...ends) : ends }); say2(`${tag(id)} now goes from ${spot(ends[0])} to ${spot(ends[1])}.`);
}
// The ends of the selected wire or part, and the straight pieces of a wire
function handle(x, y, fat) {
  const it = item([...st.sel][0]); if (!it?.p || inner()) return null; const r = Math.max(0.55, (fat ? 20 : 9) / view.k), ends = [it.p[0], last(it)], k = ends.findIndex(q => Math.hypot(q[0] - x, q[1] - y) < r);
  if (k >= 0) return { kind: 'end', id: it.id, which: k };
  if (it.t !== 'wire') return null; const [d, seg] = away(it.p, x, y); return d < Math.max(0.35, (fat ? 14 : 6) / view.k) ? { kind: 'bend', id: it.id, seg, p: it.p } : null;
}
function click(x, y, { fat, shift, t = hit(x, y, { fat }), end } = {}) {
  st.marked = new Set();
  if (carry) { land(x, y, shift); return; }
  if (st.tool === 'meter') { const q = touchable(x, y, fat); if (q) lay(q); else say2('Touch a hole, a leg, a terminal or a wire.'); return; }
  if (st.tool === 'probe') return;
  if (wire) { const h = hit(x, y, { wiring: true, fat }); if (small(h, x, y)) return; if (h?.at) { wire.again = shift; connect(h); } else if (wire.t === 'wire') drop(); return; }
  if (end) return;
  if (shift && t?.it) return select(t.it, true);
  if (!t) { if (st.sel.size || glow) { st.sel = new Set(); glow = null; dirtyTop = true; tell('select'); say2(''); } return; }
  if (small(t, x, y)) return;
  if (t.at) { if (inner()) { glow = lines(t.at); dirtyTop = true; say2(`${spot(t.at)}.`, [['Explain', () => tell('explain', t.at)]]); return; } const at = legFor(t); if (at) { st.sel = new Set(); tell('select'); start(at); } return; }
  if (t.key && fat) { flip(`${t.it.id}/${t.key}`, true); setTimeout(() => flip(`${t.it.id}/${t.key}`, false), 350); return; }
  if (t.it.t === 'button' && fat) { flip(t.it.id, true); setTimeout(() => flip(t.it.id, false), 350); return; }
  if (t.it.t === 'switch') { flip(t.it.id); const p = sim.parts.get(t.it.id); say2(`${tag(t.it.id)}: the middle leg is now joined with the ${p.pos ? 'right' : 'left'} leg.`, [['Select it', () => select(t.it)]]); return; }
  if (t.power && !inner()) { edit(t.it.id, { on: t.it.on === false }); return; }
  select(t.it);
}
// On a phone, holes that are too small to hit are first made larger
function small(t, x, y) { if (!mouse.touch || view.k >= 15 || !t || !(t.at || t.kind === 'board')) return false; const [sx, sy] = [view.x + x * view.k, view.y + y * view.k]; zoom(24 / view.k, sx, sy); say2('Larger now. Tap the hole again.'); return true; }
// The mouse moves without a button
function over(x, y) {
  if (st.tool === 'probe') return probe(x, y); if (carry || wire) { dirtyTop = true; return; }
  const t = hit(x, y), same = t?.it === hover?.it && t?.kind === hover?.kind && t?.at + '' === hover?.at + ''; if (same) return;
  hover = t; dirtyTop = true; const h = st.sel.size === 1 ? handle(x, y) : null;
  ui.top.style.cursor = h ? h.kind === 'end' ? 'move' : 'grab' : st.tool === 'meter' ? 'crosshair' : !t ? '' : t.at ? 'crosshair' : t.kind === 'board' ? '' : 'pointer'; tell('hover', t);
}
function wheel(e) {
  e.preventDefault(); hush(); const [sx, sy] = where(e), pad = !e.ctrlKey && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40) && e.deltaMode === 0;    // two fingers on a touchpad move, a wheel zooms
  if (pad) pan(-e.deltaX, -e.deltaY); else zoom(Math.exp(-clamp(e.deltaMode ? e.deltaY * 33 : e.deltaY, -240, 240) * (e.ctrlKey ? 0.01 : 0.0016)), sx, sy);
}
const hush = () => { if (hover) { hover = null; dirtyTop = true; } tell('hover', null); };

/* ---------- Keyboard ---------- */
let spaceHeld = false;
const typing = () => { const a = document.activeElement; return a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'range' || a.isContentEditable); };
function keydown(e) {
  if (!open || e.defaultPrevented || typing()) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, cmd = e.ctrlKey || e.metaKey, onCanvas = document.activeElement === ui.top, arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  const did = () => { e.preventDefault(); };
  if (cmd) {
    if (k === 'z') { did(); e.shiftKey ? redo() : undo(); } else if (k === 'y') { did(); redo(); }
    else if (k === 'c' && st.sel.size && !String(getSelection())) { did(); copySel(); } else if (k === 'x' && st.sel.size) { did(); copySel(true); } else if (k === 'v' && st.clip) { did(); paste(); }
    else if (k === 'd' && st.sel.size) { did(); copySel(); paste(); } else if (k === 'a') { did(); st.sel = new Set(st.items.map(i => i.id)); dirtyTop = true; tell('select'); } else if (k === 'g' && st.sel.size) { did(); group(!e.shiftKey); }
    return;
  }
  if (k === 'Escape') { if (drop()) return did(); if (st.tool) { did(); return pick(''); } if (st.sel.size) { did(); st.sel = new Set(); dirtyTop = true; return tell('select'); } if (scene.pre) { did(); return leave(); } cursor = null; dirtyTop = true; return; }
  if (e.altKey) return;
  if ((k === 'Delete' || k === 'Backspace') && st.sel.size && !inner()) { did(); return remove(); }
  if (k === 'r') { did(); return turnSel(); } if (k === 'p') { did(); return pick(st.tool === 'probe' ? '' : 'probe'); } if (k === 'm') { did(); return pick(st.tool === 'meter' ? '' : 'meter'); }
  if (k === 'n') { did(); return step(); } if (k === 'f') { did(); return fit(); } if (k === '+' || k === '=') { did(); return zoom(1.25); } if (k === '-') { did(); return zoom(0.8); } if (k === '?') { did(); return tell('help'); }
  if (!onCanvas) return;
  if (k === ' ') { did(); if (!e.repeat) spaceHeld = { used: false }; return; }
  if (arrow) {
    did(); const n = e.shiftKey ? 5 : 1; mouse.touch = false;
    if (st.sel.size && !carry && !wire && !inner()) return nudge(arrow[0] * n, arrow[1] * n);
    if (!cursor) { const b = room(), [x, y] = bench((b.l + b.r) / 2, (b.t + b.d) / 2); cursor = [Math.round(x), Math.round(y)]; } else cursor = [cursor[0] + arrow[0] * n, cursor[1] + arrow[1] * n];
    const b = room(), sx = cursor[0] * view.k + view.x, sy = cursor[1] * view.k + view.y; if (sx < b.l + 30) pan(b.l + 30 - sx, 0); if (sx > b.r - 30) pan(b.r - 30 - sx, 0); if (sy < b.t + 30) pan(0, b.t + 30 - sy); if (sy > b.d - 30) pan(0, b.d - 30 - sy);
    if (st.tool === 'probe') probe(...cursor); const t = hit(...cursor, { wiring: true }); whisper(t ? t.at ? spot(t.at) + (busy(t.at) ? `, taken by ${busy(t.at)}` : '') : `${tag(t.it.id)}, ${titleOf(t.it)}` : 'empty table'); dirtyTop = true; return;
  }
  if (k === 'Enter' && cursor) { did(); const t = hit(...cursor, { wiring: true }), part = t?.at && !carry && !wire && !st.tool ? scene.items.find(i => i.t !== 'wire' && i.t !== 'board' && !posts(i) && legs(i).some(q => q + '' === cursor + '')) : null; click(...cursor, { shift: e.shiftKey, t: part ? { kind: 'part', it: part } : t }); }
}
const busy = at => { const id = L.used(scene.items).get(at + ''); return id ? tag(id) : ''; };
function keyup(e) { if (e.key === ' ' && spaceHeld) { const { used } = spaceHeld; spaceHeld = false; if (open && !used && !typing()) { e.preventDefault(); run(st.pace ? 0 : st.before || 1); } } }
function nudge(dx, dy) { const { all } = L.along(st.items, st.sel), list = st.items.filter(i => all.has(i.id)), rest = st.items.filter(i => !all.has(i.id)), rails = L.onRail(st.items, list); if (!list.length) return; const go = list.map(i => i.p ? { ...i, p: i.p.map(([x, y]) => [x + dx, y + dy]) } : { ...i, x: i.x + dx, y: i.y + dy }), seat = L.seat(rest, go, rails), why = L.fits(rest, seat); if (why) return say2(plain(why)); if (list.some(i => i.t === 'board' || posts(i))) return commit(L.shift(st.items, st.sel, dx, dy)); const now = new Map(seat.map(i => [i.id, i])); commit(st.items.map(i => now.get(i.id) || i)); }

/* ---------- Tools ---------- */
function pick(tool) {
  drop(); st.tool = tool; reading = null; sim.watch = null; hush(); ui.top.style.cursor = tool ? 'crosshair' : '';
  if (sim.meter) { sim.meter = null; ruler = null; reload(); }
  if (tool === 'meter') { ruler = { mode: 'volt', leads: [null, null], next: 0 }; say2(''); }
  if (tool === 'probe') say2(`Logic probe: ${mouse.touch ? 'touch' : 'point at'} any hole, leg or wire. It only reads the simulation and never disturbs it.`); else if (!tool) say2('');
  dirtyTop = true; tell('tool');
}
// The logic probe: level, voltage, and how often the point changes
function probe(x, y, fat) {
  const q = touchable(x, y, fat), key = q?.key(); if (key && reading?.key && key === reading.key()) { Object.assign(reading, q, { x: mouse.x, y: mouse.y }); dirtyTop = true; return; }
  reading = q && key ? { ...q, x: mouse.x, y: mouse.y, since: sim.t, real: performance.now(), rate: 0 } : { x: mouse.x, y: mouse.y, name: '' };
  const find = () => { const k = q?.key(); return k ? sim.nets.get(k) : undefined; }; sim.watch = q && key ? { find, net: find(), count: 0, level: sim.level(find()) } : null; dirtyTop = true; tell('probe', reading);
}
function sniff() {
  if (!reading?.key || !sim.watch) return null; const w = sim.watch, n = w.net = w.find(), dt = (sim.t - reading.since) / 1e9, now = performance.now();
  if (now - reading.real > 250) { reading.rate = w.count >= 4 && dt > 0 ? w.count / 2 / dt : 0; reading.since = sim.t; reading.real = now; w.count = 0; }
  if (n === undefined) return { word: 'NOTHING HERE', letter: '–', cls: 'none', volts: null };
  const level = sim.level(n); return reading.rate ? { word: 'PULSING', letter: 'P', cls: 'pulse', note: D.hertz(reading.rate) } : level === 'high' ? { word: 'HIGH', letter: 'H', cls: 'high', volts: sim.volts(n) } : level === 'low' ? { word: 'LOW', letter: 'L', cls: 'low', volts: sim.volts(n) } : { word: 'NO CLEAR LEVEL', letter: '?', cls: 'none', volts: sim.volts(n) };
}
function lay(q) { ruler.leads[ruler.next] = q; ruler.next = 1 - ruler.next; meterOn(); }
function meterOn() { sim.meter = { mode: ruler.mode, at: ruler.leads.map(q => () => q?.key()) }; reload(); tell('tool'); }

/* ---------- Time ---------- */
function run(pace) { if (st.pace) st.before = st.pace; st.pace = pace; if (!pace) sim.still(); dirtyTop = true; tell('pace'); }
function step() { if (st.pace) run(0); const t = sim.t, did = sim.step(); sim.still(); dirtyTop = true; tell('pace'); tell('live'); say2(did ? `The next change came ${D2(sim.t - t)} later.` : 'Nothing changes any more: one second has passed.'); }
const D2 = ns => ns >= 1e9 ? +(ns / 1e9).toPrecision(3) + ' s' : ns >= 1e6 ? +(ns / 1e6).toPrecision(3) + ' ms' : ns >= 1e3 ? +(ns / 1e3).toPrecision(3) + ' µs' : +ns.toPrecision(3) + ' ns';
function frame(now) {
  raf = requestAnimationFrame(frame); const dt = Math.min(100, now - last0); last0 = now;
  const t0 = performance.now(); let got = 1;
  if (st.pace && st.items.length) { const want = dt * 1e6 * st.pace; if (want > 0) got = sim.run(want, 9) / want; lag += 0.04 * (Math.min(1, got) - lag); } else lag = 1;
  if (sim.died.length) { const ids = sim.died.splice(0); ids.forEach(id => st.dead.add(id)); dirtyBase = dirtyTop = true; tell('change'); tell('died', ids); tell('select'); }
  const s = pulse(); if (s !== sig) { sig = s; dirtyTop = true; tell('live'); }
  if (dirtyBase) { dirtyBase = false; paintBase(); dirtyTop = true; } if (dirtyTop) { dirtyTop = false; paintTop(now); }
  if (st.tool === 'probe' && reading) tell('probe', reading);
  tell('frame', now);
  const work = performance.now() - t0; slowFor += 0.03 * (work - slowFor);
}
// A number that changes whenever something visible changes. Smoke moves all the time.
let smoking = false;
function pulse() {
  let s = 7, smoke = false; const mix = v => { s = Math.imul(s, 33) + v | 0; };
  for (const p of sim.parts.values()) {
    if (p.t === 'led') mix(p.dead ? 99 : Math.round(24 * D.bright(p.e?.i || 0))); else if (p.contacts.length) mix(p.pos); else if (p.t === 'supply') { mix(Math.round(10 * (sim.V[p.n[0]] - sim.V[p.n[1]]))); mix(Math.round((p.amps || 0) * (p.amps < 0.1 ? 5000 : 100))); }
    if (p.heat && p.T > p.heat[2]) { mix(p.T / 3 | 0); if (p.T > p.heat[3] && !p.dead) smoke = true; }
  }
  if (smoke && !calm.matches) dirtyTop = true; smoking = smoke; return s;
}

/* ---------- Drawing ---------- */
function size() {
  const r = ui.root.getBoundingClientRect(); if (!r.width) return; const d = Math.min(2.5, devicePixelRatio || 1); if (r.width === view.w && r.height === view.h && d === dpr) return;
  const first = view.w === 100; view.x += (r.width - view.w) / 2 * !first; view.w = r.width; view.h = r.height; dpr = d; for (const c of [ui.base, ui.top]) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } dirtyBase = dirtyTop = true;
}
function paintBase() { const c = ui.base.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); const hide = drag?.kind === 'move' ? carry?.hide : drag?.kind === 'bend' || drag?.kind === 'end' ? new Set([drag.id]) : null; D.base(c, view, scene.items, C, dpr, { hide }); }
function paintTop(now) {
  const c = ui.top.getContext('2d'), { k } = view, X = x => view.x + x * k, Y = y => view.y + y * k; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, view.w, view.h);
  const ring = (list, r, fill, line, w = 2) => { c.beginPath(); for (const [x, y] of list) { c.moveTo(X(x) + r * k, Y(y)); c.arc(X(x), Y(y), Math.max(3, r * k), 0, 7); } if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = w; c.stroke(); } };
  const frameOf = (it, colour, dash) => { if (it.t === 'wire') { D.wire(c, view, it.p, it.color, C, 4, colour); return; } const b = L.body(it), m = 0.25; c.beginPath(); c.roundRect(X(b[0] - m), Y(b[1] - m), (b[2] - b[0] + 2 * m) * k, (b[3] - b[1] + 2 * m) * k, 5); c.strokeStyle = colour; c.lineWidth = 2.5; if (dash) c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]); };
  const hide = drag?.kind === 'move' ? carry?.hide : null;
  if (glow) { for (const it of scene.items) if (glow.wires.has(it.id)) D.wire(c, view, it.p, it.color, C, 4, C.mark); ring(glow.far, 0.34, null, C.markline, 3.5); ring(glow.far, 0.34, null, C.mark, 1.8); ring(glow.near, 0.36, C.mark, C.markline, 1.5); ring([glow.at], 0.62, null, C.markline, 2); }
  for (const it of scene.items) if (!hide?.has(it.id)) { if (st.marked.has(it.id)) frameOf(it, C.mark); if (st.sel.has(it.id) && !(drag?.kind === 'bend' && drag.id === it.id)) frameOf(it, C.blue); }
  D.live(c, view, scene.items, C, sim, now, { hide });
  // the selected wire or part can be pulled at its ends
  if (st.sel.size === 1 && !hide && !inner()) { const it = item([...st.sel][0]); if (it?.p && !['bend', 'end'].includes(drag?.kind)) { ring([it.p[0], last(it)], Math.max(0.42, 6 / k), C.board, C.blue, 2.5); if (it.t === 'wire') for (let i = 1; i < it.p.length; i++) { const [a, b] = [it.p[i - 1], it.p[i]]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.4) { c.beginPath(); c.roundRect(X((a[0] + b[0]) / 2) - 4, Y((a[1] + b[1]) / 2) - 4, 8, 8, 2); c.fillStyle = C.board; c.fill(); c.strokeStyle = C.blue; c.lineWidth = 2; c.stroke(); } } } }
  if (hover?.at && !wire && !carry && !st.tool) ring([hover.at], 0.4, null, C.blue, 2);
  const [px, py] = cursor || bench(mouse.x, mouse.y);
  if (drag?.kind === 'bend') { const it = item(drag.id); D.wire(c, view, drag.q || drag.p, it.color, C, 4, C.blue); }
  if (drag?.kind === 'end') { const it = item(drag.id), ends = [it.p[0], last(it)]; if (drag.to) ends[drag.which] = drag.to; preview({ ...it, p: it.t === 'wire' && ends[0] + '' !== ends[1] + '' ? L.route(scene.items.filter(i => i !== it), ...ends) : ends }); }
  if (wire && (mouse.over || cursor) && !(mouse.touch && !wire.from)) {
    const t = hit(px, py, { wiring: true }), to = t?.at && (t.kind === 'post' ? t.at : L.free(st.items, ...t.at)) || t?.at || [Math.round(px), Math.round(py)];
    if (!(mouse.touch && wire.from)) { if (wire.t === 'wire') { if (to + '' !== wire.from + '') preview({ t: 'wire', color: colourFor(wire.from, to), p: way(wire.from, to) }); } else preview({ id: 'NEW1', t: wire.t, ...wire.props, p: wire.from ? to + '' === wire.from + '' ? [to, [to[0] + 0.01, to[1]]] : [wire.from, to] : [to, [to[0] + 3, to[1]]] }); }
    ring([to], 0.5, null, C.blue, 2.5);
  }
  if (carry && (mouse.over || cursor) && !(mouse.touch && !drag)) { const at = carry.now || [px, py], { list, why } = landing(...at); c.globalAlpha = why ? 0.45 : 0.9; D.base(c, view, list, C, dpr, { mat: false }); D.live(c, view, list, C, carry.fresh === false ? sim : null, now); c.globalAlpha = 1; for (const it of list.length < 40 ? list : []) if (it.t !== 'wire') frameOf(it, why ? C.bad : C.blue, !!why); }
  if (drag?.kind === 'box') { c.beginPath(); c.rect(X(drag.x), Y(drag.y), (drag.x2 - drag.x) * k, (drag.y2 - drag.y) * k); c.fillStyle = C.veil; c.fill(); c.strokeStyle = C.onmat; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.stroke(); c.setLineDash([]); }
  if (cursor) { const r = Math.max(0.6 * k, 8); c.beginPath(); c.rect(X(cursor[0]) - r, Y(cursor[1]) - r, 2 * r, 2 * r); c.strokeStyle = C.markline; c.lineWidth = 4; c.stroke(); c.strokeStyle = C.mark; c.lineWidth = 2; c.stroke(); }
  if (ruler) ruler.leads.forEach((q, i) => { if (!q) return; const [x, y] = [X(q.at[0]), Y(q.at[1])], a = i ? 1 : -1; c.lineCap = 'round'; for (const [w, colour] of [[9, i ? '#93a0a7' : '#7d1c12'], [6, i ? '#262c31' : '#d8402f']]) { c.beginPath(); c.moveTo(x + 5 * a, y - 12); c.lineTo(x + 26 * a, y - 62); c.strokeStyle = colour; c.lineWidth = w; c.stroke(); } c.beginPath(); c.moveTo(x, y); c.lineTo(x + 5 * a, y - 12); c.strokeStyle = C.leg; c.lineWidth = 3; c.stroke(); c.lineCap = 'butt'; D.write(c, 1, i ? '−' : '+', x + 26 * a, y - 74, 17, C.ink, 'center', C.board); });
  if (reading?.key) ring([reading.at], 0.5, null, C.ink, 2);
  function preview(it) { c.globalAlpha = 0.85; if (it.t === 'wire') D.wire(c, view, it.p, it.color, C, 0); else { D.base(c, view, [it], C, dpr, { mat: false }); D.live(c, view, [it], C, null, now); } c.globalAlpha = 1; }
}
let lastWay = null; const way = (a, b) => { const key = `${a} ${b} ${st.items.length}`; if (lastWay?.key !== key) lastWay = { key, p: L.route(st.items, a, b) }; return lastWay.p; };

/* ---------- Colours of the page, for the canvas ---------- */
const TOKENS = 'mat onmat matline veil board edge groove hole print plus minus chip chipink chipsoft notch rim leg metal metalink shell shellink shellsoft well paper paperink ink blue mark markline bad'.split(' ');
function colours() { const e = ui.root.appendChild(h('i', { style: 'display:none' })), was = C.name; const css = getComputedStyle(e); C = { name: '' }; for (const t of TOKENS) { e.style.color = `var(--c-${t}, var(--${t}))`; C[t] = css.color; } e.remove(); C.name = C.board + C.mat; if (C.name !== was) { dirtyBase = dirtyTop = true; tell('theme'); } }

/* ---------- Messages ---------- */
const say2 = (text, buttons = []) => tell('say', text, buttons), whisper = text => { if (ui.quiet) ui.quiet.textContent = text; };

function begins(root, base, top, quiet) {
  Object.assign(ui, { root, base, top, quiet });
  top.addEventListener('pointerdown', down); top.addEventListener('pointermove', move); top.addEventListener('pointerup', up); top.addEventListener('pointercancel', up);
  top.addEventListener('pointerleave', () => { if (!drag) { mouse.over = false; hush(); dirtyTop = true; } }); top.addEventListener('wheel', wheel, { passive: false }); top.addEventListener('contextmenu', e => e.preventDefault());
  top.addEventListener('dblclick', e => { const t = hit(...bench(...where(e))); if (t?.it && MODULES[t.it.t] && !t.key && !t.knob && !st.tool) enter(t.it.id); });
  document.addEventListener('keydown', keydown); document.addEventListener('keyup', keyup); new ResizeObserver(size).observe(root); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colours); new MutationObserver(colours).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
}
function wake() { open = true; size(); colours(); last0 = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
function sleep() { open = false; cancelAnimationFrame(raf); release(); hush(); }
// Something dragged out of the drawer arrives over the bench
function follow(e) { const [sx, sy] = where(e); mouse = { x: sx, y: sy, touch: false, over: sx > 0 && sy > 0 && sx < view.w && sy < view.h }; dirtyTop = true; }
// Chosen with the keyboard: from now on the arrow keys lead
function byKeys() { const b = room(), [x, y] = bench((b.l + b.r) / 2, (b.t + b.d) / 2); mouse.touch = false; cursor = [Math.round(x), Math.round(y)]; ui.top.focus(); dirtyTop = true; if (carry?.one) carry.base = legs(carry.list[0])[0] || [0, 0]; }
function letGo(e) { follow(e); const [x, y] = bench(mouse.x, mouse.y); if (carry) land(x, y); else if (wire && !wire.from) { const t = hit(x, y, { wiring: true }), a = legFor(t); if (a) { const b = L.free([...st.items, { id: 'Q1', t: 'wire', p: [a, a] }], a[0] + 3, a[1]) || [a[0] + 3, a[1]]; finish({ t: wire.t, ...wire.props, p: [a, b] }, true); } } }
// Another bench: everything new
function load(doc) { drop(); scene = { pre: '' }; home = null; st.tool = ''; sim = new S.Bench({ damage: st.damage, seed: Date.now() % 1e6 }); ruler = reading = null; Object.assign(st, { id: doc.id, name: doc.name, items: doc.items, dead: new Set(doc.dead || []), past: [], future: [], sel: new Set() }); reload(); fit(); tell('tool'); tell('scene'); tell('select'); tell('loaded'); }
return { st, begins, wake, sleep, follow, letGo, byKeys, load, listen, tell, commit, put, undo, redo, edit, remove, replace, turnSel, group, flip, enter, leave, spot, lines, hit, touchable, bench, zoom, fit, show, take, drop, copySel, paste, drop2, select, pick, sniff, meterOn, run, step, say: say2, whisper, titleOf, tag, plain, item, reload, frame, time: D2,
  get sim() { return sim; }, get scene() { return scene; }, get view() { return view; }, get C() { return C; }, get dpr() { return dpr; }, get ruler() { return ruler; }, get wire() { return wire; }, get carry() { return carry; }, get glow() { return glow; }, get lag() { return lag; }, get work() { return slowFor; }, get cursor() { return cursor; }, get mouse() { return mouse; }, dirty: () => { dirtyBase = dirtyTop = true; } };
})(BenchSim, BenchLay, BenchHelp, BenchDraw);
