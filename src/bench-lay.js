'use strict';
/* bench-lay.js: putting things on the bench. What fits where, how a wire is laid, moving, turning and copying with the wiring.
   Everything works on the list of items and returns a new one; nothing here is drawn or simulated. */
const BenchLay = ((S, H) => {
const { CHIPS, MODULES, DIPS, legs, posts, strip, holes, turn, local } = S;
const key = (x, y) => x + ',' + y, last = it => it.p[it.p.length - 1], boardsOf = items => items.filter(i => i.t === 'board');
const hole = (boards, x, y) => { for (const b of boards) if (Math.abs(x - b.x) < 64 && Math.abs(y - b.y) < 64) { const k = strip(b, x, y); if (k) return k; } return null; };
const face = (boards, x, y) => boards.find(b => { const [l, t, r, d] = body(b); return x > l && x < r && y > t && y < d; });             // the board under this point
const byId = (boards, k) => boards.find(b => b.id === k.slice(0, k.lastIndexOf(':')));

/* ---------- Bodies ----------
   The rectangle a part covers, before it is turned: [left, top, right, bottom] from its first leg */
function frame(it) {
  const c = CHIPS[it.t], m = MODULES[it.t];
  if (it.t === 'board') return it.rail === false ? [-1, 2, it.n, 17] : [-1, -1, it.n, it.rail ? 2 : 20];
  if (c) return c.row ? [-0.7, -0.75, c.pins.length - 0.3, 0.75] : [-0.5, 0.25 - c.deep, c.pins.length / 2 - 0.5, -0.25];
  if (DIPS[it.t]) return [-0.5, -2.75, DIPS[it.t] - 0.5, -0.25];
  if (m) return [-0.9, -1.3, m.size[0] + 0.9, m.size[1] + 1.3];
  return { switch: [-0.8, -0.75, 2.8, 0.75], pot: [-0.8, -0.75, 2.8, 0.75], button: [-0.35, -2.85, 2.35, -0.15], supply: [-8.4, -1.6, 1, 4.6] }[it.t] || [-0.4, -0.8, (it.text || '').length * 0.47 + 0.4, 0.8];
}
// The same rectangle on the bench, as [left, top, right, bottom]
function body(it) {
  if (it.p) { const [a, b] = [it.p[0], last(it)], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, long = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, w = it.t === 'resistor' ? 1.3 : it.t === 'diode' ? 0.8 : 0.8, u = Math.abs(a[0] - b[0]) / long, v = Math.abs(a[1] - b[1]) / long, dx = Math.max(0.45, w * u, w === 1.3 ? 0 : 0.8 * v), dy = Math.max(0.45, w * v, w === 1.3 ? 0 : 0.8 * u); return [x - dx, y - dy, x + dx, y + dy]; }
  const [l, t, r, b] = frame(it), p = turn(l, t, it.r || 0), q = turn(r, b, it.r || 0);
  return [it.x + Math.min(p[0], q[0]), it.y + Math.min(p[1], q[1]), it.x + Math.max(p[0], q[0]), it.y + Math.max(p[1], q[1])];
}

/* ---------- What is plugged in where ---------- */
// "x,y" of each occupied hole -> the item in it. Terminals are not listed: they take any number of wires.
function used(items, except = new Set()) {
  const boards = boardsOf(items), map = new Map();
  for (const it of items) if (it.t !== 'board' && !except.has(it.id) && !posts(it)) for (const [x, y] of legs(it)) if (hole(boards, x, y)) map.set(key(x, y), it.id);
  return map;
}
// Every terminal of a supply or of a part with a circuit inside: "x,y" -> [item, number]
function terminals(items) { const map = new Map(); for (const it of items) if (posts(it)) legs(it).forEach(([x, y], k) => map.set(key(x, y), [it, k])); return map; }
// Can these items lie like this among the others? Returns '' or what is in the way.
function fits(others, moving) {
  const boards = [...boardsOf(others), ...boardsOf(moving)], taken = used([...others, ...boardsOf(moving)]), posts2 = terminals(others);
  for (const b of boardsOf(moving)) { const [l, t, r, d] = body(b); for (const o of boardsOf(others)) { const q = body(o); if (l < q[2] && q[0] < r && t < q[3] && q[1] < d) return 'Two breadboards cannot lie on top of each other.'; } }
  const big = i => i.t === 'board' || posts(i);
  for (const a of moving) if (big(a)) { const p = body(a); for (const b of others) if (big(b) && (posts(a) || posts(b))) { const q = body(b); if (p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]) return `{${b.id}} is in the way.`; } }
  for (const it of moving) {
    if (it.t === 'board' || posts(it) || it.t === 'label') continue;
    const at = legs(it), inHoles = at.filter(([x, y]) => hole(boards, x, y)).length;
    if (it.p && at.some(([x, y]) => !hole(boards, x, y) && face(boards, x, y))) return it.t === 'wire' ? 'There is no hole at one end of this wire.' : 'The legs do not fit into the holes here.';
    for (const [x, y] of at) { const k = key(x, y); if (hole(boards, x, y)) { if (taken.has(k)) return 'There is already something in that hole. Each hole takes one leg.'; taken.set(k, it.id); } }
    if (!it.p && inHoles && inHoles < at.length) return 'The legs do not fit into the holes here.';
    if (!it.p && !inHoles && at.some(([x, y]) => posts2.has(key(x, y)))) return 'There is a terminal in the way.';
  }
  return '';
}
/* Nobody hits a hole exactly. How many steps must something still move to lie well? A board clicks onto its neighbours; a chip, a switch or a button looks for the nearest holes for all its legs,
   first where no two legs share a strip: for a chip that is across the gap. [0, 0] if it fits where it is, however wrong that may be, or if there is no place nearby. */
// A circuit of several parts (rails: from onRail) looks for the nearest place where every leg that was in a hole finds one again.
const STEPS = [-2, -1, 0, 1, 2].flatMap(u => [-3, -2, -1, 0, 1, 2, 3].map(v => [u, v])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
// loose: this is a move, so wire ends may take other holes (see drop) if there is no place where all of them find their own.
function nudge(others, moving, rails, loose) {
  const one = moving[0], bs = boardsOf(moving), go = ([u, v]) => moving.map(i => i.p ? { ...i, p: i.p.map(([x, y]) => [x + u, y + v]) } : { ...i, x: i.x + u, y: i.y + v }), here = boardsOf(others); let tries = [];
  if (bs.length === 1 && !bs[0].r) { const b = bs[0]; for (const o of here) if (!o.r) for (const [x, y] of [[o.x + o.n + 1, o.y], [o.x - b.n - 1, o.y], [o.x, o.y + frame(o)[3] - frame(b)[1]], [o.x, o.y + frame(o)[1] - frame(b)[3]]]) if (Math.abs(x - b.x) < 5 && Math.abs(y - b.y) < 5) tries.push([x - b.x, y - b.y]); }
  else if (moving.length === 1 && !one.p && !posts(one) && legs(one).length) {
    const strips = d => legs(go(d)[0]).map(([x, y]) => hole(here, x, y)), shared = d => { const k = strips(d); return k.length - new Set(k).size; };
    tries = STEPS.filter(d => strips(d).every(Boolean)); if (tries[0] + '' !== '0,0') tries.sort((p, q) => shared(p) - shared(q));
  }
  else if (rails && moving.length > 1 && !bs.length) {
    const lost = (list, which) => list.some((it, n) => legs(it).some(([x, y], e) => which(rails[n][e]) && !hole(here, x, y)));
    return STEPS.find(d => { const at = go(d); if (lost(at, on => on === false)) return false; const put = seat(others, at, rails, true); return !lost(put, on => on !== null) && !fits(others, put); })
      || loose && STEPS.find(d => { const at = go(d); return !at.some((it, n) => it.t !== 'wire' && legs(it).some(([x, y], e) => rails[n][e] === false && !hole(here, x, y))) && !fits(others, drop(others, seat(others, at, rails, true), true)); }) || [0, 0];
  }
  return tries.find(d => !fits(others, loose ? drop(others, go(d), true) : go(d))) || [0, 0];
}
// A free hole for a wire that is meant for this point: the point itself, or the nearest free hole of the same strip. null: the strip is full.
// Where a board has no hole, at the gaps of the rails for example, it is the nearest hole. The table is always free.
function free(items, x, y, except) {
  const boards = boardsOf(items); let k = hole(boards, x, y);
  if (!k) { const d = face(boards, x, y) && STEPS.find(([u, v]) => hole(boards, x + u, y + v)); if (!d) return [x, y]; x += d[0]; y += d[1]; k = hole(boards, x, y); }
  const taken = used(items, except), d = ([a, b]) => Math.abs(a - x) + Math.abs(b - y);
  return holes(byId(boards, k), k).filter(([a, b]) => !taken.has(key(a, b))).sort((p, q) => d(p) - d(q))[0] || null;
}

/* ---------- Laying a wire ----------
   Tries all ways with up to four straight pieces and takes the best: short, few bends, not on top of other wires, not over chips. */
// The name of a terminal stands beside it: 1 on its right, -1 on its left, 0 above it because there is no room
const nameSide = (m, [name, x]) => x === m.size[0] ? -1 : x + 0.4 * name.length < m.size[0] - 1 ? 1 : 0;
const near = (a, b) => [a - 3, a - 2.5, a - 2, a - 1.5, a - 1, a - 0.5, a, a + 0.5, a + 1, a + 1.5, a + 2, a + 2.5, a + 3, b - 3, b - 2.5, b - 2, b - 1.5, b - 1, b - 0.5, b, b + 0.5, b + 1, b + 1.5, b + 2, b + 2.5, b + 3];
function route(items, a, b, self) {
  const [x1, y1] = a, [x2, y2] = b, X0 = Math.floor(Math.min(x1, x2)) - 9, Y0 = Math.floor(Math.min(y1, y2)) - 9, W = 2 * (Math.ceil(Math.max(x1, x2)) + 9 - X0) + 1, N = 2 * (Math.ceil(Math.max(y1, y2)) + 9 - Y0) + 1;
  if (W * N > 4e5) return [a, [x2, y1], b];                                       // very far apart: do not think long
  const across = new Float32Array(W * N), down = new Float32Array(W * N), edges = { x: new Set(near(x1, x2)), y: new Set(near(y1, y2)) };          // what half a step costs when crossing this point sideways, or up and down
  const X = x => Math.round(2 * (x - X0)), Y = y => Math.round(2 * (y - Y0)), put = (map, x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < N) map[y * W + x] += c; };
  for (const it of items) {
    if (it.id === self || it.t === 'label') continue;
    if (it.t === 'wire') {
      for (let k = 1; k < it.p.length; k++) { const [p, q] = [it.p[k - 1], it.p[k]], n = Math.round(2 * Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]))), flat = p[1] === q[1]; for (let i = 0; i <= n; i++) { const x = X(p[0] + (q[0] - p[0]) * i / (n || 1)), y = Y(p[1] + (q[1] - p[1]) * i / (n || 1)); put(across, x, y, flat ? 3 : 0.3); put(down, x, y, flat ? 0.3 : 3); } }
      for (const [x, y] of [it.p[0], last(it)]) { put(across, X(x), Y(y), 1.5); put(down, X(x), Y(y), 1.5); }
      continue;
    }
    const [l, t, r, d] = body(it); if (r < X0 || d < Y0 || l > X0 + W / 2 || t > Y0 + N / 2) continue;
    if (it.t === 'board') { for (const [x, y] of [[l, t]]) for (let i = Math.max(X0, Math.ceil(x)); i <= Math.min(X0 + W / 2, r); i++) for (let j = Math.max(Y0, Math.ceil(y)); j <= Math.min(Y0 + N / 2, d); j++) if (strip(it, i, j)) { put(across, X(i), Y(j), 0.1); put(down, X(i), Y(j), 0.1); } continue; }
    const cost = CHIPS[it.t] || MODULES[it.t] || it.t === 'supply' ? 2.2 : 1.2;
    for (let x = Math.ceil(2 * (l - X0)); x <= 2 * (r - X0); x++) for (let y = Math.ceil(2 * (t - Y0)); y <= 2 * (d - Y0); y++) { put(across, x, y, cost); put(down, x, y, cost); }
    for (const v of [l - 0.5, r + 0.5]) edges.x.add(Math.round(2 * v) / 2); for (const v of [t - 0.5, d + 0.5]) edges.y.add(Math.round(2 * v) / 2);
    const box = posts(it);                                                         // a wire that runs over a terminal, or close by, looks as if it ended there; and names stay readable
    if (!it.p) legs(it).forEach(([x, y], k) => {
      put(across, X(x), Y(y), box ? 30 : 1.5); put(down, X(x), Y(y), box ? 30 : 1.5); if (!box) return;
      for (const v of [-0.5, 0.5]) { put(down, X(x + v), Y(y), 8); put(across, X(x), Y(y + v), 8); }
      if (MODULES[it.t] && !it.r) { const post = MODULES[it.t].posts[k], to = nameSide(MODULES[it.t], post); for (let v = 1; v < 0.4 * post[0].length + 0.7; v += 0.5) { put(down, X(x + v * to), Y(y), 4); put(across, X(x + v * to), Y(y), 2); } }
    });
  }
  // Sums along each row and column, so that any straight piece costs one subtraction
  const rowSum = new Float32Array((W + 1) * N), colSum = new Float32Array(W * (N + 1));
  for (let y = 0; y < N; y++) for (let x = 0; x < W; x++) { rowSum[y * (W + 1) + x + 1] = rowSum[y * (W + 1) + x] + across[y * W + x]; colSum[(y + 1) * W + x] = colSum[y * W + x] + down[y * W + x]; }
  const sideways = (x, y, z) => { const p = X(Math.min(x, z)), q = X(Math.max(x, z)), r = Y(y) * (W + 1); return Math.abs(x - z) + rowSum[r + q + 1] - rowSum[r + p]; };
  const upright = (x, y, z) => { const p = Y(Math.min(y, z)), q = Y(Math.max(y, z)), c = X(x); return Math.abs(y - z) + colSum[(q + 1) * W + c] - colSum[p * W + c]; };
  const xs = [...edges.x].filter(x => X(x) >= 0 && X(x) < W), ys = [...edges.y].filter(y => Y(y) >= 0 && Y(y) < N), BEND = 0.8;
  let best = Infinity, way = null; const take = (cost, p) => { if (cost < best - 1e-6) { best = cost; way = p; } };
  if (y1 === y2) take(sideways(x1, y1, x2), []); if (x1 === x2) take(upright(x1, y1, y2), []);
  if (x1 !== x2 && y1 !== y2) { take(sideways(x1, y1, x2) + upright(x2, y1, y2) + BEND, [[x2, y1]]); take(upright(x1, y1, y2) + sideways(x1, y2, x2) + BEND, [[x1, y2]]); }
  for (const x of xs) if (x !== x1 && x !== x2) take(sideways(x1, y1, x) + upright(x, y1, y2) + sideways(x, y2, x2) + 2 * BEND, [[x, y1], [x, y2]]);
  for (const y of ys) if (y !== y1 && y !== y2) take(upright(x1, y1, y) + sideways(x1, y, x2) + upright(x2, y, y2) + 2 * BEND, [[x1, y], [x2, y]]);
  for (const x of xs) for (const y of ys) {
    if (x === x1 || y === y2 && x === x2) continue;
    if (y !== y1 && x !== x2) take(upright(x1, y1, y) + sideways(x1, y, x) + upright(x, y, y2) + sideways(x, y2, x2) + 3 * BEND, [[x1, y], [x, y], [x, y2]]);
    if (y !== y2) take(sideways(x1, y1, x) + upright(x, y1, y) + sideways(x, y, x2) + upright(x2, y, y2) + 3 * BEND, [[x, y1], [x, y], [x2, y]]);
  }
  return tidy([a, ...way, b]);
}
// Without points that change nothing
function tidy(p) { const out = [p[0]]; for (let i = 1; i < p.length; i++) { const [a, b, c] = [out[out.length - 1], p[i], p[i + 1]]; if (a[0] === b[0] && a[1] === b[1]) { if (!c && out.length > 1) out[out.length - 1] = b; continue; } if (c && (a[0] === b[0] && b[0] === c[0] || a[1] === b[1] && b[1] === c[1])) continue; out.push(b); } return out.length > 1 ? out : [p[0], p[p.length - 1]]; }
// Lay all wires of a circuit that was written as text, the short ones first
function lay(items) {
  const long = w => Math.abs(w.p[0][0] - last(w)[0]) + Math.abs(w.p[0][1] - last(w)[1]), done = items.filter(i => i.t !== 'wire'), at = new Map();
  for (const w of items.filter(i => i.t === 'wire').sort((p, q) => long(p) - long(q))) { const n = { ...w, p: route(done, w.p[0], last(w)) }; done.push(n); at.set(w.id, n); }
  return items.map(i => at.get(i.id) || i);
}
// Pull one straight piece of a wire sideways, to x or y = at. Its neighbours follow; at the ends a new bend appears.
function bend(p, k, at) {
  const flat = p[k][1] === p[k + 1][1], q = p.map(v => [...v]), i = flat ? 1 : 0;
  if (q[k][i] === at) return p;
  const a = [...q[k]], b = [...q[k + 1]]; a[i] = b[i] = at;
  return tidy([...q.slice(0, k === 0 ? 1 : k), a, b, ...q.slice(k + 1 === p.length - 1 ? k + 1 : k + 2)]);
}

/* ---------- Names ---------- */
const LETTER = { board: 'B', supply: 'V', led: 'D', diode: 'D', resistor: 'R', cap: 'C', pot: 'RV', switch: 'S', dip4: 'S', dip8: 'S', button: 'P', wire: 'W', label: 'T', CLOCK: 'K' };
function namer(items) {
  const top = {}; for (const it of items) { const m = it.id.match(/^([A-Z]+)(\d+)$/); if (m) top[m[1]] = Math.max(top[m[1]] || 0, +m[2]); }
  return t => { const l = LETTER[t] || (MODULES[t] ? 'X' : 'U'); return l + (top[l] = (top[l] || 0) + 1); };
}

/* ---------- Many at once ---------- */
// Boards take along what is plugged into them. Returns the ids that move as a whole, and the ends of wires that move alone: id -> [first end, last end]
function along(items, ids) {
  const boards = items.filter(i => i.t === 'board' && ids.has(i.id)), all = new Set(ids), ends = new Map(), post = terminals(items.filter(i => ids.has(i.id)));
  const others = items.filter(i => i.t === 'board' && !ids.has(i.id)), fixed = terminals(items.filter(i => !ids.has(i.id)));
  const plugged = ([x, y]) => !!hole(boards, x, y) || post.has(key(x, y));
  // An end that lies loose on the table goes along, and so do wires joined with it there. But where one of them leads to something that stays, the point stays as well.
  const tied = items.filter(i => i.p && !all.has(i.id)).map(i => legs(i).map(q => plugged(q) ? 'goes' : hole(others, ...q) || fixed.has(key(...q)) ? 'stays' : key(...q))), stays = new Set(['stays']), goes = new Set(['goes']);
  for (const set of [stays, goes]) for (let n = -1; n !== set.size;) { n = set.size; for (const [a, b] of tied) for (const [p, q] of [[a, b], [b, a]]) if (set.has(p) && q !== 'goes' && !stays.has(q)) set.add(q); }
  for (const it of items) {
    if (all.has(it.id) || it.t === 'board') continue;
    const on = legs(it).map(q => it.p ? plugged(q) || goes.has(key(...q)) : !!hole(boards, ...q));
    if (it.p) { if (on[0] && on[1]) all.add(it.id); else if (on[0] || on[1]) ends.set(it.id, on); } else if (on.length && on.every(Boolean) && !posts(it)) all.add(it.id);
  }
  return { all, ends };
}
// Move and turn. f: point -> new point. dr: quarter turns.
function change(items, ids, f, dr = 0) {
  const { all, ends } = along(items, ids), out = items.map(it => all.has(it.id) ? it.p ? { ...it, p: it.p.map(q => f(...q)) } : (([x, y]) => ({ ...it, x, y, r: ((it.r || 0) + dr) % 4 }))(f(it.x, it.y)) : it);
  return out.map(it => { const on = ends.get(it.id); if (!on) return it; const a = on[0] ? f(...it.p[0]) : it.p[0], b = on[1] ? f(...last(it)) : last(it); return { ...it, p: it.t === 'wire' ? route(out, a, b, it.id) : [a, b] }; });
}
// What was plugged into a rail stays plugged into it, also where the rail has a gap.
function shift(items, ids, dx, dy) {
  const { all } = along(items, ids), mine = items.filter(i => all.has(i.id)), next = change(items, ids, (x, y) => [x + dx, y + dy]);
  const rest = next.filter(i => !all.has(i.id)), now = new Map(drop(rest, seat(rest, next.filter(i => all.has(i.id)), onRail(items, mine))).map(i => [i.id, i])); return next.map(i => now.get(i.id) || i);
}
// After a move: a wire end that lands on a taken hole, or between the holes, takes a free one instead of stopping the move.
// First one of the same strip, then the nearest row of five, and a rail only if nothing else is free. Ends that lie well stay, and are served first.
function drop(others, moving, rough) {
  const boards = boardsOf([...others, ...moving]), taken = used([...others, ...moving.filter(i => i.t !== 'wire')]), bad = [], out = new Map();
  for (const it of moving) if (it.t === 'wire') legs(it).forEach(([x, y], e) => { const k = hole(boards, x, y); if (k ? taken.has(key(x, y)) : face(boards, x, y)) bad.push([it, e, x, y, k]); else if (k) taken.set(key(x, y), it.id); });
  for (const [it, e, x, y, k] of bad) {
    const b = k ? byId(boards, k) : face(boards, x, y), [l, t, r, d] = body(b), far = ([u, v]) => Math.hypot(u - x, v - y) + (/:r\d+$/.test(strip(b, u, v)) ? 1000 : 0), all = [];
    for (let u = Math.ceil(l); u <= r; u++) for (let v = Math.ceil(t); v <= d; v++) if (strip(b, u, v)) all.push([u, v]);
    const find = list => list.filter(q => !taken.has(key(...q))).sort((p, q) => far(p) - far(q))[0], to = k && find(holes(b, k)) || find(all); if (!to) continue;      // a full board: the move is refused as before
    taken.set(key(...to), it.id); const p = [...(out.get(it.id) || it).p]; p[e ? p.length - 1 : 0] = to; out.set(it.id, { ...it, p });
  }
  const now = moving.map(i => out.get(i.id) || i); if (rough) return now;
  return now.map(i => out.has(i.id) ? { ...i, p: route([...others, ...now], i.p[0], last(i), i.id) } : i);
}
// A quarter turn to the right about the middle of the selection. A single part takes the next turn in which it fits.
function rotate(items, ids) {
  const { all } = along(items, ids), sel = items.filter(i => all.has(i.id)), rest = items.filter(i => !all.has(i.id)), pts = sel.filter(i => i.t !== 'label' || sel.length === 1).flatMap(i => i.t === 'board' ? [[body(i)[0] + 1, body(i)[1] + 1], [body(i)[2] - 1, body(i)[3] - 1]] : i.t === 'label' ? [[i.x, i.y]] : legs(i));
  if (!pts.length) return { items, why: '' };
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), cx = Math.min(...xs) + Math.max(...xs), cy = Math.min(...ys) + Math.max(...ys);    // twice the middle
  const one = sel[0], up = one.p ? one.p[0][0] === last(one)[0] : (one.r || 0) % 2; let why = '';       // up: turned already, so the rounding goes the other way and four turns lead back
  for (const r of [1, 2, 3]) {
    const px = cx / 2, py = cy / 2, f = (x, y) => { const q = turn(x - px, y - py, r), o = r % 2 && (cx + cy) % 2 ? up ? -0.5 : 0.5 : 0; return [px + q[0] + o, py + q[1] + o]; }, next = change(items, ids, f, r), now = next.filter(i => all.has(i.id));
    const w = fits(next.filter(i => !all.has(i.id)), now); if (!w) return { items: next, why: '' }; why ||= w;
  }
  return { items, why, rest };
}
// Is this point inside the shape with these corners? And does the line from one point to another cross this rectangle?
const inside = (shape, [x, y]) => shape.reduce((is, [x1, y1], k) => { const [x2, y2] = shape[(k + 1) % shape.length]; return y1 > y !== y2 > y && x < x1 + (x2 - x1) * (y - y1) / (y2 - y1) ? !is : is; }, false);
function crosses([l, t, r, d], [x1, y1], [x2, y2]) {
  let from = 0, to = 1;
  for (const [step, room] of [[x1 - x2, x1 - l], [x2 - x1, r - x1], [y1 - y2, y1 - t], [y2 - y1, d - y1]]) if (!step) { if (room <= 0) return false; } else if (step < 0) from = Math.max(from, room / step); else to = Math.min(to, room / step);
  return from < to;
}
/* What a shape drawn on the bench, given by its corners, takes: each part it touches, and each wire that begins and ends in it.
   whole: also the breadboards it touches, with everything plugged into them. Otherwise the circuit without its breadboard, and with its wiring. */
function boxed(items, shape, whole) {
  const touches = q => inside(shape, [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]) || shape.some((p, k) => crosses(q, p, shape[(k + 1) % shape.length]));
  const ids = new Set(items.filter(i => i.t === 'wire' ? legs(i).every(q => inside(shape, q)) : (whole || i.t !== 'board') && touches(body(i))).map(i => i.id));
  return whole ? along(items, ids).all : withWiring(items, ids);
}
// The selection with its wiring: wires whose ends both belong to it, or of which one end is on a supply rail
function withWiring(items, ids) {
  const { all } = along(items, ids), boards = boardsOf(items), mine = new Set(), rail = k => /:r\d+$/.test(k);
  for (const it of items) if (all.has(it.id) && it.t !== 'wire' && it.t !== 'board') for (const [x, y] of legs(it)) { const k = hole(boards, x, y); if (k && !rail(k)) mine.add(k); }
  for (const it of items) if (it.p && !all.has(it.id)) { const [a, b] = legs(it).map(([x, y]) => hole(boards, x, y)), on = k => k && mine.has(k); if (on(a) && (on(b) || b && rail(b)) || on(b) && a && rail(a)) all.add(it.id); }
  return all;
}
// Copies with new names. Groups stay groups of their own.
function copy(items, chosen, dx = 0, dy = 0) {
  const name = namer(items), groups = new Map(); let g = Math.max(0, ...items.map(i => i.g || 0));
  return chosen.map(it => { const n = { ...it, id: name(it.t) }; if (it.data) n.data = { ...it.data }; if (it.g) { if (!groups.has(it.g)) groups.set(it.g, ++g); n.g = groups.get(it.g); } if (it.p) n.p = it.p.map(([x, y]) => [x + dx, y + dy]); else { n.x += dx; n.y += dy; } return n; });
}
// Rails have a gap after every fifth hole. A wire that was plugged into a rail takes the nearest free hole of the rail it lands on.
// One of several takes the same rail as before, so that a circuit one row further down does not get + and − the wrong way round. If it lands past the end of the board, it takes the last hole.
// For every leg: the name of its rail (r0, r1, r18, r19), false in a row of five, null where there is no hole
const onRail = (items, list) => { const boards = boardsOf(items); return list.map(it => legs(it).map(([x, y]) => { const k = hole(boards, x, y); return k && (k.match(/:(r\d+)$/)?.[1] ?? false); })); };
function seat(others, moving, rails, rough) {                                  // rough: do not lay the wires again, for a quick look
  const boards = [...boardsOf(others), ...boardsOf(moving)], taken = used([...others, ...boardsOf(moving)]);
  const many = moving.length > 1, plugged = many && moving.flatMap((it, n) => legs(it).filter((_, e) => rails[n]?.[e] === false)).map(([x, y]) => hole(boards, x, y)).find(Boolean), home = plugged && byId(boards, plugged);
  return moving.map((it, n) => {
    if (!it.p || !rails[n]?.some(Boolean)) return it;
    const p = [...it.p]; let moved = false;
    rails[n].forEach((on, end) => {
      if (!on) return; const at = end ? p.length - 1 : 0, [x, y] = p[at], [u0, v0] = p[p.length - 1 - at], far = ([u, v]) => Math.abs(u - x) + Math.abs(v - y) + (Math.abs(u - u0) + Math.abs(v - v0)) / 1000;     // of two holes that are equally near, the one towards the other end
      const b = boards.find(b => face([b], x, y) && (many || [0, 1, 18, 19].includes(local(b, x, y)[1]))) || home; if (!b) return;
      const to = holes(b, `${b.id}:${many ? on : 'r' + local(b, x, y)[1]}`).filter(([u, v]) => !taken.has(key(u, v))).sort((s, t) => far(s) - far(t))[0]; if (to) { moved ||= to[0] !== x || to[1] !== y; p[at] = to; taken.set(key(...to), it.id); }
    });
    return !moved ? it : { ...it, p: it.t === 'wire' && !rough ? route([...others, ...moving], p[0], p[p.length - 1], it.id) : [p[0], p[p.length - 1]] };
  });
}
// A copy near the original: the first place where it fits, every leg that was in a hole finds one again (rails: from onRail), and its rows of five are its own.
// If there is no such place, it shares rows with other parts.
function beside(items, list, rails) {
  const q = list.map(body), w = Math.ceil(Math.max(...q.map(q => q[2])) - Math.min(...q.map(q => q[0]))), tall = Math.ceil(Math.max(...q.map(q => q[3])) - Math.min(...q.map(q => q[1])));
  const rows = l => { const boards = boardsOf([...items, ...l]); return l.flatMap(i => i.t === 'board' ? [] : legs(i)).map(([x, y]) => hole(boards, x, y)).filter(k => k && !/:r/.test(k)); }, taken = new Set(rows(items));
  let second = null;
  for (let k = 1; k < 30; k++) for (const [dx, dy] of [[2 * k, 0], [0, 2 * k], [w + 2 * k, 0], [0, tall + 2 * k]]) {
    const twin = seat(items, copy(items, list, dx, dy), rails), own = !rows(twin).some(r => taken.has(r)), boards = boardsOf([...items, ...twin]);
    if (!own && second || twin.some((it, n) => legs(it).some(([x, y], e) => rails[n][e] !== null && !hole(boards, x, y))) || fits(items, twin)) continue;
    if (own) return { twin, own }; second = { twin, own };
  }
  return second;
}
// What becomes a block of your own: whole breadboards, with everything plugged into them. A wire that leaves them stays behind. Nothing chosen: the whole bench
function block(items, ids) {
  if (!ids.size) return items;
  const boards = boardsOf(items), all = new Set(ids);
  for (const it of items) if (ids.has(it.id) && it.t !== 'board' && !posts(it)) for (const [x, y] of legs(it)) { const k = hole(boards, x, y); if (k) all.add(byId(boards, k).id); }
  const mine = along(items, all).all, list = items.filter(i => mine.has(i.id)), kept = boardsOf(list), post = terminals(list);
  return list.filter(i => i.t !== 'wire' || legs(i).every(([x, y]) => hole(kept, x, y) || post.has(key(x, y))));
}
// What becomes a block without its breadboard: these parts and wires. The boards under them are kept only to know which leg was in which kind of hole
function circuit(items, ids) {
  const boards = boardsOf(items), list = items.filter(i => ids.has(i.id)), under = new Set(list.flatMap(i => i.t === 'board' ? [] : legs(i)).map(([x, y]) => hole(boards, x, y)).filter(Boolean).map(k => byId(boards, k).id));
  return [...boards.filter(b => under.has(b.id)), ...list];
}
// A copy of a block below everything else, where it always fits
function below(items, list) {
  if (!items.length) return copy(items, list);
  const [p, q] = [items, list].map(l => l.map(body)), low = (l, k) => Math.min(...l.map(b => b[k]));
  return copy(items, list, Math.round(low(p, 0) - low(q, 0)), Math.ceil(Math.max(...p.map(b => b[3])) - low(q, 1)) + 3);
}
// The parts inside, laid out on the bench at x, y. name: the item that is taken apart
function unpack(items, it) { const m = MODULES[it.t], inner = lay(m.items).map(i => ({ ...i, ...it.set?.[i.id] })); return copy(items, inner, it.x, it.y); }

/* ---------- Which files can be opened ---------- */
const NUM = v => typeof v === 'number' && isFinite(v), PLACE = v => NUM(v) && Math.abs(v) < 1e6, POINT = p => Array.isArray(p) && p.length === 2 && p.every(PLACE);
// The smallest and largest value of everything that can be set: volts, ohms, microfarads, the position of a knob, swings per second, the number of a group
const LIMIT = { volts: [0, 30], ohm: [0.1, 1e8], uf: [1e-6, 1e5], turn: [0, 1], hz: [0.01, 1e7], g: [0, 1e6] };
const limit = (k, v) => Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], v)), values = (to, from, names) => { for (const k of names) if (NUM(from?.[k]) && from[k] >= 0) to[k] = limit(k, from[k]); };
// Keeps only what the bench understands. Returns the items, or throws in plain words.
function check(list) {
  if (!Array.isArray(list)) throw Error('This file holds no bench.');
  if (list.length > 50000) throw Error('This bench has more than 50,000 parts.');
  const seen = new Set(), out = [];
  for (const i of list) {
    if (!i || typeof i.id !== 'string' || !/^[A-Z]{1,3}\d{1,7}$/.test(i.id) || seen.has(i.id)) throw Error('A part in this file has no proper name.');
    if (typeof i.t !== 'string' || !(Object.hasOwn(CHIPS, i.t) || Object.hasOwn(MODULES, i.t) || Object.hasOwn(LETTER, i.t))) throw Error(`This file uses a part that this bench does not have: ${String(i.t).slice(0, 30)}.`);
    const two = ['wire', 'led', 'resistor', 'cap', 'diode'].includes(i.t), n = { id: i.id, t: i.t }; seen.add(i.id);
    if (two) { if (!Array.isArray(i.p) || i.p.length < 2 || i.p.length > 40 || !i.p.every(POINT)) throw Error(`${i.id} has no proper place.`); n.p = i.p.map(p => [...p]); } else { if (!PLACE(i.x) || !PLACE(i.y)) throw Error(`${i.id} has no proper place.`); n.x = i.x; n.y = i.y; n.r = [0, 1, 2, 3].includes(i.r) ? i.r : 0; }
    values(n, i, Object.keys(LIMIT)); if (n.g) n.g = Math.ceil(n.g); if (DIPS[i.t]) n.bits = Number.isInteger(i.bits) ? i.bits & (1 << DIPS[i.t]) - 1 : 0;
    if (i.t === 'board') { n.n = i.n === 30 ? 30 : 63; if (typeof i.rail === 'boolean') n.rail = i.rail; } if (i.t === 'resistor' || i.t === 'pot') n.ohm ??= 1000; if (i.t === 'cap') n.uf ??= 0.1; if (i.t === 'supply') n.volts ??= 5; if (i.t === 'CLOCK') n.hz ??= 1;
    if (CHIPS[i.t]?.bytes) { n.data = {}; for (const [a, v] of Object.entries(i.data || {})) if (+a >= 0 && +a < CHIPS[i.t].bytes && Number.isInteger(+a) && Number.isInteger(v) && v >= 0 && v < 255) n.data[+a] = v; }
    if (typeof i.on === 'boolean') n.on = i.on; if (i.t === 'wire' && i.edge === false) n.edge = false; if (typeof i.color === 'string' && /^[a-z]{3,8}$/.test(i.color)) n.color = i.color; if (typeof i.text === 'string') n.text = i.text.slice(0, 200);
    if (i.set && typeof i.set === 'object') { n.set = {}; for (const k of Object.keys(i.set).slice(0, 50)) if (/^[A-Z]{1,3}\d{1,7}$/.test(k)) { const v = {}; values(v, i.set[k], ['turn', 'hz', 'ohm', 'uf']); if (typeof i.set[k]?.on === 'boolean') v.on = i.set[k].on; n.set[k] = v; } }
    out.push(n);
  }
  return out;
}
/* ---------- The bytes in a memory chip as text ----------
   Each line has the address of its first byte and 16 bytes, all in hex. Lines with nothing but empty bytes (ff) are left out. */
const hex = (n, w) => n.toString(16).padStart(w, '0');
function dump(data = {}, size) {
  const lines = new Set(Object.keys(data).filter(a => data[a] < 255).map(a => a >> 4));
  return [...lines].sort((a, b) => a - b).map(l => `${hex(l * 16, 3)}: ${Array.from({ length: Math.min(16, size - l * 16) }, (_, k) => hex(data[l * 16 + k] ?? 255, 2)).join(' ')}`).join('\n');
}
// The way back. An address is optional: without one, bytes follow each other from 0. Throws in plain words.
function undump(text, size) {
  const data = {}; let a = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (/^[0-9a-f]{1,4}:$/i.test(w)) { a = parseInt(w, 16); continue; }
    if (!/^[0-9a-f]{1,2}$/i.test(w)) throw Error(`"${w.slice(0, 12)}" is not a byte. Write two hex digits for each byte, from 00 to ff, with spaces between them.`);
    if (a >= size) throw Error(`That is too much: the chip has ${size.toLocaleString('en')} bytes, and its last address is ${hex(size - 1, 3)}.`);
    const v = parseInt(w, 16); if (v < 255) data[a] = v; else delete data[a]; a++;
  }
  return data;
}
return { dump, undump, frame, nameSide, body, hole, used, terminals, fits, nudge, free, route, tidy, lay, bend, namer, along, shift, drop, rotate, boxed, withWiring, copy, onRail, seat, beside, block, circuit, below, unpack, check, limit, LIMIT, boardsOf, last };
})(BenchSim, BenchHelp);
if (typeof module !== 'undefined') module.exports = BenchLay;
