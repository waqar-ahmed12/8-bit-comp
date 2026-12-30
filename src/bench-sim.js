'use strict';
/* bench-sim.js: what the parts on the open bench do. No drawing here.
   Lengths in grid steps of 2.54 mm, time in nanoseconds, the rest in volts, amperes, watts and degrees Celsius. */
const BenchSim = (() => {
const range = n => Array.from({ length: n }, (_, i) => i);
const now = () => performance.now();
// Small repeatable random numbers
const random = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// No two chips are alike: a fixed value from -1 to 1 for each name
const quirk = name => { let x = 2166136261; for (let i = 0; i < name.length; i++) x = Math.imul(x ^ name.charCodeAt(i), 16777619); return random(x)() * 2 - 1; };

/* ---------- Chips ----------
   Each file in chips/ calls defineChip once. */
const CHIPS = {};
// For chips with numbers inside: levels, lowest bit first, as a number, and back
const asNumber = levels => levels.reduceRight((n, h) => 2 * n + +!!h, 0), asBits = (n, count) => range(count).map(i => n >> i & 1);
// c inputs of n are high
// CMP: the first pin is above the second (such an output only pulls down or lets go). CLOCK: swings by itself.
// TIMER: RESET low switches off, else TRIG low switches on, else THRES high switches off, else it stays. DRAIN: the same, but it only pulls down or lets go.
const timer = (c, n, g) => { const [end, start, reset] = g.ins; return g.hold = reset.h && (!start.h || !end.h && g.hold); };
const KIND = { CMP: c => c > 0, CLOCK: () => false, TIMER: timer, DRAIN: timer, NOT: c => c === 0, AND: (c, n) => c === n, NAND: (c, n) => c < n, OR: c => c > 0, NOR: c => c === 0, XOR: c => c % 2 === 1 };
// How the pins of a family behave. low: volts it keeps, ohms behind that, most amperes. high: volts lost from VCC, ohms.
// work: volts it needs to start, volts at which it stops. most: volts that break it. sink: amperes into a low output that are too many, and the mA the datasheet promises.
const FAMILY = {
  LS: { low: [0.15, 25, 0.05], high: [1.35, 100], work: [3.5, 3.3], most: 7.2, sink: [0.008, 8] },            // SN74LS00 datasheet, TI SDYA009C
  LM339: { low: [0.05, 20, 0.013], high: null, work: [2, 1.9], most: 38, sink: [0.016, 6] },                  // onsemi LM339/D: 130 mV at 4 mA, 16 mA typ. at 1.5 V
  NE555: { low: [0.05, 11, 0.2], high: [1.2, 5], work: [4, 3.8], most: 18, sink: [0.2, 200] },   // TI SLFS022K: 0.1 V at 5 mA, 0.15 V at 8 mA, high 3.3 V at 100 mA. It promises to work from 4.5 V
  BUS: { low: [0.15, 8.5, 0.1], high: [1.35, 30], work: [3.5, 3.3], most: 7.2, sink: [0.024, 24] },           // LS with strong outputs that can let go, SN74LS245 datasheet: low at most 0.4 V at 12 mA and 0.5 V at 24 mA, 40 to 225 mA when shorted
  ROM: { low: [0.01, 100, 0.02], high: [0.01, 300], work: [3.5, 3.3], most: 6.5, sink: [0.0021, 2.1] },       // AT28C16 datasheet: low at most 0.4 V at 2.1 mA, high at least 2.4 V at 0.4 mA, never above 6.25 V
  HC: { low: [0.01, 28, 0.08], high: [0.01, 33], work: [2, 1.9], most: 7.2, sink: [0.006, 6] },               // SN74HC595 datasheet: 0.17 V away from ground and 0.2 V from VCC at 6 mA
};
function defineChip(d) {
  const bad = why => { throw Error(`Chip ${d.name}: ${why}`); }, pins = d.pins.trim().split(/\s+/);
  const pin = name => { const i = pins.indexOf(name); return i < 0 ? bad(`there is no pin called ${name}`) : i; };
  if (pins.length % 2 && !d.row || new Set(pins).size < pins.length) bad('pins must be an even number of different names');
  // One gate for each output. With run, a line is a block with several outputs, which run works out together
  const gates = d.logic.trim().split(/\s*\n\s*/).flatMap((line, block) => {
    const m = line.match(d.run ? /^(.+) = (\w+)\((.*)\)$/ : /^(\S+) = (\w+)\((.*)\)$/) || bad(`cannot read "${line}"`), ins = m[3] ? m[3].split(/\s*,\s*/).map(pin) : [];
    if (!d.run && !KIND[m[2]]) bad(`unknown gate ${m[2]}`);
    return m[1].split(/\s+/).map(out => ({ out: pin(out), kind: m[2], in: ins, block }));
  });
  CHIPS[d.name] = { load: 1, family: 'LS', deep: 3, ...d, pins, gates, vcc: pin('VCC'), gnd: pin('GND'), low: (d.low || '').split(' ').filter(Boolean).map(pin), ins: [...new Set(gates.flatMap(g => g.kind === 'CMP' ? [] : g.in))].map(i => { const l = Array.isArray(d.levels) ? d.levels : d.levels?.[pins[i]]; return Array.isArray(l) ? [i, pin(l[0]), l[1]] : [i, -1, l]; }), inside: (d.inside || []).map(([a, b, r]) => [pin(a), pin(b), r]) };
}

/* ---------- Parts with a circuit inside ----------
   posts: the terminals outside, [name, x, y, x inside, y inside]. items: the circuit, on boards of its own.
   One of these parts on the bench can differ from the others: its item has set: { 'RV1': { turn: 0.4 } } for a part inside. */
const MODULES = {};
function defineModule(m) { MODULES[m.name] = m; }

/* ---------- Where things are ----------
   A part keeps the grid points of its legs. Whether a leg is connected follows only from what lies under it. */
const turn = (x, y, r) => r === 1 ? [-y, x] : r === 2 ? [-x, -y] : r === 3 ? [y, -x] : [x, y];          // r quarter turns, clockwise
const dip = (n, deep) => range(n).map(i => i < n / 2 ? [i, 0] : [n - 1 - i, -deep]);
// Rows of small switches in the case of a chip: how many. Slider 1 joins legs 1 and 16 (of 16), and its place is the lowest bit of the item's bits
const DIPS = { dip4: 4, dip8: 8 };
const LEGS = { dip4: dip(8, 3), dip8: dip(16, 3), switch: [[0, 0], [1, 0], [2, 0]], pot: [[0, 0], [1, 0], [2, 0]], button: [[0, 0], [2, 0], [0, -3], [2, -3]], supply: [[0, 0], [0, 3]] };
const shape = t => { const c = CHIPS[t], m = MODULES[t]; return c ? c.row ? c.pins.map((_, i) => [i, 0]) : dip(c.pins.length, c.deep) : m ? m.posts.map(p => [p[1], p[2]]) : LEGS[t] || []; };
const legs = it => it.p ? [it.p[0], it.p[it.p.length - 1]]
  : shape(it.t).map(([x, y]) => { const q = turn(x, y, it.r || 0); return [it.x + q[0], it.y + q[1]]; });

/* A board: n columns. Seen from its first hole, rows 0 1 and 18 19 are the supply rails (+ -), 4 to 8 are a to e, 11 to 15 are f to j.
   rail: true is a pair of rails on its own, rail: false a board without rails. The rows keep their numbers in both. */
const railHole = (n, c) => { const k = c - (n > 40 ? 2 : 1); return k >= 0 && k % 6 < 5 && k < (n > 40 ? 59 : 29); };
const local = (b, x, y) => turn(x - b.x, y - b.y, (4 - (b.r || 0)) % 4);
// Parts that stand beside the board have terminals of their own, which take any number of wires
const posts = it => it.t === 'supply' ? ['+', '-'] : MODULES[it.t] ? MODULES[it.t].posts.map(p => p[0]) : null;
// The name of the metal strip under a hole, or null where there is no hole
function strip(b, x, y) {
  const [c, q] = local(b, x, y);
  if (c < 0 || c >= b.n || q < 0 || q > (b.rail ? 1 : 19)) return null;      // a rail on its own has only its two rows
  if (q >= 4 && q <= 8) return `${b.id}:${c}a`;
  if (q >= 11 && q <= 15) return `${b.id}:${c}f`;
  return b.rail !== false && (q < 2 || q > 17) && railHole(b.n, c) ? `${b.id}:r${q}` : null;
}
// All holes of a strip. None if this board has no such rail
function holes(b, key) {
  const k = key.slice(b.id.length + 1), rail = k[0] === 'r', at = (c, q) => { const p = turn(c, q, b.r || 0); return [b.x + p[0], b.y + p[1]]; };
  return rail ? range(b.n).map(c => at(c, +k.slice(1))).filter(([x, y]) => strip(b, x, y) === key) : range(5).map(i => at(parseInt(k, 10), (k.endsWith('a') ? 4 : 11) + i));
}

/* ---------- How current follows voltage ----------
   Every part is made of two-legged elements. f(v) is the current from leg a to leg b at voltage v between them.
   It only ever rises with v, so there is exactly one solution. G is the slope at that point.
   Everything leaks a little (v * 1e-6 and less), as in real life. That also keeps the search for the voltages stable. */
let G = 0;
// 0 below 0, v above it, rounded over a few s. Exactly 0 below -12 s, so that no curve has a step in it.
const TAIL = Math.log1p(Math.exp(-12));
function knee(v, s) { const x = v / s; if (x < -12) { G = 0; return 0; } if (x > 36) { G = 1; return v - s * TAIL; } const e = Math.exp(x); G = e / (1 + e); return s * (Math.log1p(e) - TAIL); }
const curve = {
  ohm: (v, e) => { G = 1 / e.r; return v / e.r; },
  contact: (v, e) => { G = e.on ? 10 : 0; return v * G; },                       // 0.1 ohm when closed
  // A capacitor with e.u volts in it, seen over a time step of e.h seconds. The large ones have a + leg and leak when they are the wrong way round.
  cap: (v, e) => { let i = (v - e.u) * e.c / e.h, g = e.c / e.h; if (e.on && v < 0) { i -= knee(-1.5 - v, 0.05) / 10; g += G / 10; } G = g; return i; },
  led: (v, e) => { if (v < -e.most) { G = 0.02; return (v + e.most) * 0.02 - e.most * 1e-8; } const i = knee(v - e.v0, 0.04) / e.r + v * 1e-8; G = G / e.r + 1e-8; return i; },
  // A supply pushes current out of +, 2 A at most
  source: (v, e) => { const i = (e.v0 - v) / 0.05; if (i <= 0) { G = 1e-6; return -i * 5e-8; } if (i > 2) { G = 1e-3; return -2 - (i - 2) * 5e-5; } G = 20; return -i; },
  // Between the VCC and GND pins: the working current, too much of it above 7 V, and a diode the wrong way round
  rail: (v, e) => {
    let i = v * 1e-6, g = 1e-6;
    if (v > 1.5) { g += e.v0 / 3.5; i += (v - 1.5) * e.v0 / 3.5; }
    if (v > e.most - 0.7) { i += knee(v - e.most, 0.05) / 5.5; g += G / 5.5; }
    if (v < 0) { i -= knee(-0.6 - v, 0.04) / 2; g += G / 2; }
    G = g; return i;
  },
  // An input lets a small current out through 20 kilo-ohms while it is below its switching point. An open input therefore rises to just above that point.
  input: (v, e) => {
    let i = v * 1e-6, g = 1e-6; const over = e.vcc - 0.35 - v;
    if (over > 0 && v < 2.2) { const q = 1 / (1 + Math.exp((v - e.th - 0.07) / 0.03)); i -= over * q / e.r; g += q / e.r + over * q * (1 - q) / 0.03 / e.r; }
    if (v < 0.02) { i -= knee(-0.35 - v, 0.03) / 20; g += G / 20; }                // the diode that catches negative voltage
    if (v > e.most - 0.7) { i += knee(v - e.most, 0.05) / 30; g += G / 30; }       // too much voltage
    G = g; return i;
  },
  // Input of a comparator: 25 nA flow out of it, up to about 1.2 V below VCC
  sense: (v, e) => {
    let i = v * 1e-9, g = 1e-9; const over = e.vcc - 1.2 - v;
    if (over > 0.2) i -= 2.5e-8; else if (over > 0) { i -= over * 1.25e-7; g += 1.25e-7; }
    if (v < 0) { i -= knee(-0.35 - v, 0.03) / 20; g += G / 20; }
    G = g; return i;
  },
  // Output pulling down: keeps a few tenths of a volt, some ohms behind that, not much more than its limit
  low: (v, e) => {
    let i = v * 1e-7, g = 1e-7;
    if (e.on) { const x = (knee(v - e.v0, 0.02) - e.th) / e.r; if (x > e.top) { i += e.top + (x - e.top) * 0.06; g += G / e.r * 0.06; } else { i += x; g += G / e.r; } }
    if (v < 0) { i -= knee(-0.5 - v, 0.03) / 20; g += G / 20; }
    if (v > e.most - 0.7) { i += knee(v - e.most, 0.05) / 30; g += G / 30; }
    G = g; return i;
  },
  // Output pulling up, from VCC. A higher voltage from outside flows back into VCC.
  high: (v, e) => {
    let i = 0, g = 0;
    if (e.on) { i = knee(v - e.v0, 0.02) / e.r; g = G / e.r; }
    if (v < 0) { i -= knee(-0.7 - v, 0.04) / 50; g += G / 50; }
    G = g; return i;
  },
  test: (v, e) => { G = 1 / 2500; return (v - 2.5) / 2500; },                     // the meter measuring ohms: 2.5 V behind 2.5 kilo-ohms
};
class Element { constructor(f, a, b, own, more) { this.f = f; this.a = a; this.b = b; this.own = own; this.on = false; this.r = 0; this.v0 = 0; this.th = 0; this.vcc = 0; this.most = 0; this.top = 0; this.u = 0; this.c = 0; this.h = 1; this.pin = -1; this.isl = null; this.i = 0; this.w = 0; this.q = 0; this.j = 0; Object.assign(this, more); } }

/* ---------- Finding the voltages ----------
   Newton's method: where current is left over, move the voltages until none is. Nodes with few neighbours are solved first, the supply rails last. */
class Solver {
  constructor(nodes, els, leak) {
    const n = this.n = nodes.length, at = new Map(nodes.map((k, i) => [k, i])), near = nodes.map(() => new Set());
    this.nodes = nodes; this.els = els; this.leak = Float64Array.from(nodes, k => leak[k]);
    const a = this.a = Int32Array.from(els, e => at.get(e.a) ?? -1), b = this.b = Int32Array.from(els, e => at.get(e.b) ?? -1);
    els.forEach((_, k) => { if (a[k] >= 0 && b[k] >= 0) { near[a[k]].add(b[k]); near[b[k]].add(a[k]); } });
    const pile = [], row = this.row = [], order = this.order = [], done = new Uint8Array(n), put = i => (pile[near[i].size] ||= []).push(i);
    for (let i = 0; i < n; i++) put(i);
    for (let d = 0; d < pile.length;) {
      const i = pile[d] && pile[d].pop();
      if (i === undefined) { d++; continue; }
      if (done[i] || near[i].size !== d) continue;
      done[i] = 1; order.push(i);
      const r = row[i] = Int32Array.from(near[i]);
      for (const j of r) { near[j].delete(i); for (const k of r) if (k !== j) near[j].add(k); }
      for (const j of r) put(j);
      d = Math.max(0, d - 1);
    }
    const rank = new Int32Array(n), start = this.start = new Int32Array(n);
    let m = 0;
    order.forEach((i, k) => { rank[i] = k; start[i] = m; m += row[i].length; });
    const entry = (i, j) => { if (rank[i] > rank[j]) [i, j] = [j, i]; return start[i] + row[i].indexOf(j); };
    this.at = Int32Array.from(els, (_, k) => a[k] >= 0 && b[k] >= 0 ? entry(a[k], b[k]) : -1);
    this.fill = row.map(r => { const f = []; for (let p = 0; p < r.length; p++) for (let q = p + 1; q < r.length; q++) f.push(entry(r[p], r[q])); return Int32Array.from(f); });
    this.D = new Float64Array(n); this.X = new Float64Array(m); this.F = new Float64Array(n); this.least = new Float64Array(n);
  }
  load(V) {                                         // F: current left over at each node. D and X: how it changes with the voltages
    const { n, nodes, els, a, b, at, leak, D, X, F } = this;
    X.fill(0);
    for (let i = 0; i < n; i++) { D[i] = leak[i]; F[i] = leak[i] * V[nodes[i]]; }
    for (let k = 0; k < els.length; k++) {
      const e = els[k], i = e.f(V[e.a] - V[e.b], e), g = G, p = a[k], q = b[k];
      if (p >= 0) { F[p] += i; D[p] += g; }
      if (q >= 0) { F[q] -= i; D[q] += g; }
      if (at[k] >= 0) X[at[k]] -= g;
    }
  }
  // A loose capacitor leaves next to nothing on the diagonal, and rounding can turn that into 0. A division by it would spoil the whole bench, so a trace always stays.
  factor() {
    const { order, row, start, fill, D, X, least } = this; for (let i = 0; i < D.length; i++) least[i] = D[i] * 1e-15;
    for (const i of order) {
      const r = row[i], s = start[i], m = r.length, f = fill[i], d = D[i] = Math.max(D[i], least[i]);
      for (let p = 0, z = 0; p < m; p++) {
        const x = X[s + p], l = x / d;
        if (l === 0) { z += m - p - 1; continue; }
        D[r[p]] -= l * x;
        for (let k = p + 1; k < m; k++) X[f[z++]] -= l * X[s + k];
      }
    }
  }
  back(y) {                                         // turns leftover currents into voltage steps, in place
    const { order, row, start, D, X } = this;
    for (const i of order) { const v = y[i] / D[i]; if (v) { const r = row[i], s = start[i]; for (let p = 0; p < r.length; p++) y[r[p]] -= X[s + p] * v; } }
    for (let k = order.length - 1; k >= 0; k--) { const i = order[k], r = row[i], s = start[i]; let v = y[i]; for (let p = 0; p < r.length; p++) v -= X[s + p] * y[r[p]]; y[i] = v / D[i]; }
    return y;
  }
  slope(V, d, t) {                                  // below 0 as long as a longer step still helps
    const { n, nodes, els, a, b, leak } = this;
    let s = 0;
    for (let i = 0; i < n; i++) s -= leak[i] * (V[nodes[i]] - t * d[i]) * d[i];
    for (let k = 0; k < els.length; k++) { const e = els[k], x = (a[k] >= 0 ? d[a[k]] : 0) - (b[k] >= 0 ? d[b[k]] : 0); if (x) s -= e.f(V[e.a] - V[e.b] - t * x, e) * x; }
    return s;
  }
  run(V) {
    const { n, nodes, F } = this;
    for (let round = 1; round <= 100; round++) {
      this.load(V); this.factor();
      const d = this.back(Float64Array.from(F));
      let big = 0, s0 = 0;
      for (let i = 0; i < n; i++) { big = Math.max(big, Math.abs(d[i])); s0 += F[i] * d[i]; }
      let t = big > 4 ? 4 / big : 1;
      if (big > (round < 3 ? 0.2 : 1e-3) && this.slope(V, d, t) > 0.3 * s0) {       // too far: find the best point on the way
        let lo = 0, hi = t;
        for (let k = 0; k < 30; k++) { t = (lo + hi) / 2; const s = this.slope(V, d, t); if (s > 0.2 * s0) hi = t; else if (s < -0.5 * s0) lo = t; else break; }
      }
      for (let i = 0; i < n; i++) V[nodes[i]] -= t * d[i];
      if (big * t < 1e-7) return round;
    }
    return 0;
  }
}

/* ---------- What waits to happen, earliest first ---------- */
class Queue {
  constructor() { this.t = []; this.o = []; }
  get top() { return this.t.length ? this.t[0] : Infinity; }
  push(t, o) {
    const T = this.t, O = this.o; let i = T.length;
    while (i > 0) { const p = i - 1 >> 1; if (T[p] <= t) break; T[i] = T[p]; O[i] = O[p]; i = p; }
    T[i] = t; O[i] = o;
  }
  pop() {
    const T = this.t, O = this.o, top = O[0], t = T.pop(), o = O.pop(), n = T.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && T[c + 1] < T[c]) c++; if (T[c] >= t) break; T[i] = T[c]; O[i] = O[c]; i = c; } T[i] = t; O[i] = o; }
    return top;
  }
}

/* ---------- Heat: degrees per watt, seconds to warm up, and the temperatures for hot, smoke and dead ---------- */
const HEAT = { diode: [350, 4, 70, 125, 175], pot: [150, 5, 100, 200, 300], cap: [80, 3, 50, 90, 110], chip: [80, 10, 70, 150, 185], led: [560, 4, 70, 125, 170], resistor: [340, 5, 100, 250, 350], supply: [20, 8, 60, 110, 150] };
const LED = { red: [1.78, 12], yellow: [1.9, 12], green: [2, 12], blue: [2.9, 15], white: [2.9, 15] };              // volts at the knee, ohms behind it
const OFF = 2;                                                                   // an output that pulls neither up nor down

class Part {
  constructor(it) {
    const d = CHIPS[it.t];
    this.id = it.id; this.t = it.t; this.T = 25; this.dead = false; this.els = []; this.w = 0; this.contacts = []; this.heat = HEAT[d ? 'chip' : it.t];
    if (d) {
      this.chip = d; this.live = false; this.v = 0;
      this.family = FAMILY[d.family]; this.pads = [];
      // What an input compares: its pin with ground and the switching point; in a comparator two pins with each other, 2 mV typ. off
      // k: it is compared with this part of the other pin's voltage
      const input = (pin, ref, k = ref < 0 ? 1.1 : 1) => { const q = { pin, ref, k, part: this, h: 0, th: ref < 0 ? k + 0.05 * quirk(`${it.id}.${pin}`) : 0.002 * quirk(`${it.id}.${pin}`), node: 0, gnd: 0, gates: [] }; this.ins.push(q); return q; };
      this.ins = []; d.ins.forEach(q => input(...q));
      this.gates = d.gates.map((g, k) => {
        const q = 1 + 0.15 * quirk(`${it.id}/${k}`), o = { part: this, pin: g.out, kind: g.kind, is: KIND[g.kind], open: !this.family.high || g.kind === 'DRAIN', hold: 0, ins: g.kind === 'CMP' ? [input(g.in[0], g.in[1])] : g.in.map(i => this.ins.find(x => x.pin === i)), out: OFF, next: OFF, due: -1, n: 0, rate: 0, ns: [d.delay[1] * q, d.delay[0] * q, (d.delay[2] ?? d.delay[0]) * q], wake: (d.delay[3] || 0) * q, block: null, want: OFF, node: 0, hi: null, lo: null, hz: 0, swing: 0, beats: 0 };
        o.ins.forEach(i => i.gates.push(o));
        return o;
      });
      // A block: some inputs and the outputs that follow from them. was: the levels it saw last. mem: what it remembers, null without supply
      this.blocks = []; if (d.run) this.gates.forEach((g, k) => { g.block = this.blocks[d.gates[k].block] ||= { part: this, kind: g.kind, ins: g.ins, gates: [], was: null, mem: null }; g.block.gates.push(g); });
    }
    if (it.t === 'switch') { this.pos = +!!it.on; this.contacts = [0, 1].map(k => ({ on: k === this.pos, e: null, run: 0 })); }
    if (DIPS[it.t]) { this.pos = it.bits | 0; this.contacts = range(DIPS[it.t]).map(k => ({ on: !!(this.pos >> k & 1), e: null, run: 0 })); }
    if (it.t === 'button') { this.pos = +!!it.on; this.contacts = [{ on: !!it.on, e: null, run: 0 }]; }
  }
}

/* ---------- The bench ---------- */
class Bench {
  constructor({ seed = 1, damage = true, noise = true } = {}) {
    this.t = 0; this.last = 0; this.rnd = random(seed); this.damage = damage; this.noisy = noise;
    this.parts = new Map(); this.queue = new Queue(); this.nets = new Map(); this.V = new Float64Array(0); this.meter = null; this.watch = null;
    this.groups = []; this.copies = new Map(); this.changes = 0; this.events = 0; this.died = []; this.items = []; this.supplies = []; this.chips = []; this.els = []; this.moving = new Set(); this.build = 0; this.what = null;
  }
  // The strip or terminal at a grid point, or null
  at(x, y, place = this.outside) {
    const p = place.posts.get(x + ',' + y);
    if (p) return p;
    for (const b of place.boards) if (Math.abs(x - b.x) < 64 && Math.abs(y - b.y) < 64) { const k = strip(b, x, y); if (k) return k; }
    return null;
  }
  // The number of the net at a grid point; undefined where nothing is plugged in
  net(x, y, place) { const k = this.at(x, y, place); return k ? this.nets.get(k) : undefined; }
  // Boards and terminals of one circuit. A part with a circuit inside is unpacked: its inner parts lie on boards of their own, and their names begin with its name: X1/R1
  unpack(items, pre, flat) {
    const place = { pre, boards: [], posts: new Map() };
    for (const it of items) {
      const names = posts(it);
      if (it.t === 'board') place.boards.push(it);
      if (names) legs(it).forEach(([x, y], k) => place.posts.set(x + ',' + y, `${it.id}:${names[k]}`));
      const row = { it, place, inside: null }; flat.push(row);
      if (!MODULES[it.t]) continue;
      const m = MODULES[it.t], into = it.id + '/'; let c = this.copies.get(into);
      if (!c || c.from !== m || c.set !== it.set) this.copies.set(into, c = { from: m, set: it.set, items: m.items.map(i => ({ ...i, ...it.set?.[i.id], id: into + i.id })) });
      row.inside = this.unpack(c.items, into, flat);
    }
    // Ends of wires that meet on the table are twisted together: such a point connects like a terminal
    const seen = new Set();
    for (const it of items) if (it.t === 'wire') for (const [x, y] of legs(it)) { const q = x + ',' + y; if (seen.has(q) && !this.at(x, y, place)) place.posts.set(q, 'joint:' + q); seen.add(q); }
    this.places.set(pre, place);
    return place;
  }

  /* Read the wiring. Parts that were there before keep their state. dead: the ids of broken parts. */
  load(items, dead = []) {
    for (const g of this.groups) this.flow(g);
    const old = this.parts, oldV = this.V, oldNets = this.nets, gone = new Set(dead), flat = [];
    this.harvest(); this.build++;
    this.items = [...items]; this.parts = new Map(); this.places = new Map(); this.outside = this.unpack(this.items, '', flat);
    // Joining what touches: strips by name, wires between them
    const index = new Map(), up = [], node = key => { let k = index.get(key); if (k === undefined) { index.set(key, k = up.length); up.push(k); } return k; };
    const root = k => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; }, join = (a, b) => { up[root(a)] = root(b); }, ends = new Map();
    for (const { it, place, inside } of flat) {
      const n = legs(it).map(([x, y], k) => node(this.at(x, y, place) || `${it.id}.${k}`));
      if (n.length) ends.set(it.id, n);
      if (inside) MODULES[it.t].posts.forEach(([name, , , x, y], k) => join(n[k], node(this.at(x, y, inside) || `${it.id}/${name}`)));
      if (it.t === 'wire') join(n[0], n[1]);
      if (it.t === 'button') { join(n[0], n[2]); join(n[1], n[3]); }              // each pair of legs is one piece of metal
    }
    const leads = this.meter?.at.map(q => { const k = q && this.at(...q); return k ? node(k) : null; });     // the metal under the two leads of the meter, also where nothing else is plugged in
    const num = new Map(), net = k => { const r = root(k); let i = num.get(r); if (i === undefined) num.set(r, i = num.size); return i; };
    this.nets = new Map(); this.strips = [];
    for (const [key, k] of index) { const i = net(k); this.nets.set(key, i); (this.strips[i] ||= []).push(key); }
    const N = num.size, V = this.V = new Float64Array(N), leak = this.leak = new Float64Array(N).fill(1e-11), els = this.els = [];
    for (const [key, i] of this.nets) { const j = oldNets.get(key); if (j !== undefined) V[i] = oldV[j]; }
    for (const p of old.values()) if (p.t === 'cap' && p.e) p.u = p.e.u;
    this.on = range(N).map(() => []); this.noise = new Float64Array(N); this.inputs = []; this.chips = []; this.supplies = [];
    // Parts become elements between nets
    const el = (f, a, b, own, more) => { const e = new Element(curve[f], a, b, own, more); own?.els.push(e); if (a !== b) els.push(e); return e; };
    for (const { it, place } of flat) {
      const n = ends.get(it.id)?.map(net); if (!n) continue;
      n.forEach((k, leg) => this.on[k].push({ id: it.id, leg }));
      if (it.t === 'wire') continue;
      let p = old.get(it.id); if (!p || p.t !== it.t) p = new Part(it);
      this.parts.set(it.id, p); p.item = it; p.place = place; p.n = n; p.els = [];
      if (gone.has(it.id)) p.dead = true;
      if (p.chip) {
        p.vcc = n[p.chip.vcc]; p.gnd = n[p.chip.gnd];
        const F = p.family; p.pads = [];
        for (const q of p.ins) { q.node = n[q.pin]; q.gnd = q.ref < 0 ? p.gnd : n[q.ref]; }
        for (const g of p.gates) { g.node = n[g.pin]; g.hi = g.lo = null; }
        if (p.dead) { p.live = false; for (const g of p.gates) { g.out = g.next = OFF; g.due = -1; } continue; }
        this.chips.push(p);
        p.rail = el('rail', p.vcc, p.gnd, p, { v0: p.chip.supply[1] / 1000, most: F.most });
        for (const q of p.ins) {
          this.inputs.push(q);
          if (q.ref < 0) p.pads.push(el('input', q.node, p.gnd, p, { r: 20000 / p.chip.load, th: q.th, vcc: p.v, most: F.most, pin: q.pin }));
          else for (const k of [q.pin, q.ref]) p.pads.push(el('sense', n[k], p.gnd, p, { vcc: p.v, pin: k }));
        }
        for (const [a, c, r] of p.chip.inside) el('ohm', n[a], n[c], p, { r });
        for (const g of p.gates) {
          g.hi = !g.open ? el('high', p.vcc, g.node, p, { on: g.out === 1, v0: F.high[0], r: F.high[1] }) : null;
          g.lo = el('low', g.node, p.gnd, p, { on: g.out === 0, v0: F.low[0], r: F.low[1], top: F.low[2], th: knee(-F.low[0], 0.02), most: F.most });
          if (g.kind === 'CLOCK' && g.hz !== (it.hz || 1)) { g.hz = it.hz || 1; this.beat(g); }
        }
      } else if (it.t === 'supply') {
        this.supplies.push(p);
        p.e = !p.dead && it.on !== false ? el('source', n[0], n[1], p, { v0: it.volts ?? 5 }) : null;
      } else if (DIPS[it.t]) {
        if (p.pos !== (it.bits | 0)) { p.pos = it.bits | 0; p.contacts.forEach((c, k) => { c.run++; c.on = !!(p.pos >> k & 1); }); }
        p.contacts.forEach((c, k) => { c.e = el('contact', n[k], n[n.length - 1 - k], p, { on: c.on }); });
      } else if (p.contacts.length) {
        if (p.pos !== +!!it.on) { p.pos = +!!it.on; p.contacts.forEach((c, k) => { c.run++; c.on = it.t === 'button' ? !!it.on : k === p.pos; }); }
        p.contacts.forEach((c, k) => { c.e = el('contact', it.t === 'button' ? n[0] : n[1], it.t === 'button' ? n[1] : n[2 * k], p, { on: c.on }); });
      } else if (p.dead) p.e = null;
      else if (it.t === 'led') p.e = el('led', n[0], n[1], p, { v0: LED[it.color || 'red'][0], r: LED[it.color || 'red'][1], most: 12 });
      else if (it.t === 'diode') p.e = el('led', n[0], n[1], p, { v0: 0.62, r: 8, most: 100 });
      else if (it.t === 'resistor') p.e = el('ohm', n[0], n[1], p, { r: it.ohm });
      else if (it.t === 'cap') { p.e = el('cap', n[0], n[1], p, { c: it.uf * 1e-6, u: n[0] === n[1] ? 0 : p.u || 0, h: 1e9, on: it.uf >= 1 }); }
      else if (it.t === 'pot') { const w = Math.max(0, Math.min(1, it.turn ?? 0.5)); p.e = el('ohm', n[0], n[1], p, { r: Math.max(5, w * it.ohm) }); el('ohm', n[1], n[2], p, { r: Math.max(5, (1 - w) * it.ohm) }); }
    }
    // The meter is a part, too
    if (this.meter) {
      const [a, b] = leads.map(k => k === null ? undefined : net(k));
      this.meter.e = a !== undefined && b !== undefined ? el(this.meter.mode === 'ohm' ? 'test' : 'ohm', a, b, null, { r: this.meter.mode === 'amp' ? 0.5 : 1e7 }) : null;
    }
    this.group(N);
    this.solveAll();
    for (const w of [this.watch]) if (w) { w.net = this.net(...w.at); w.level = this.level(w.net); }
    if (this.noisy) this.plan(this.t + this.pause(), () => this.stir());
    this.still();
  }
  // The currents of this moment, not an average: for a bench whose time stands still
  still() {
    for (const e of this.els) { e.i = this.amps(e); e.w = (this.V[e.a] - this.V[e.b]) * e.i; }
    this.meet();
  }
  // The current through an element right now. For a capacitor: whatever the other parts at one of its legs leave over
  amps(e) {
    if (e.f !== curve.cap) return e.f(this.V[e.a] - this.V[e.b], e);
    const n = this.hub[e.a] ? e.b : e.a; if (this.hub[n]) return 0;
    let i = 0; for (const o of this.els) if (o !== e && o.f !== curve.cap && (o.a === n || o.b === n)) i += this.amps(o) * (o.a === n ? 1 : -1);
    return n === e.a ? -i : i;
  }
  meet() { for (const p of this.supplies) if (p.e) { const v = this.V[p.n[0]] - this.V[p.n[1]]; p.amps = Math.max(0, -p.e.f(v, p.e) - this.drift[p.n[0]]); p.w = Math.max(0, p.e.v0 - v) * p.amps; } else p.amps = p.w = 0; }
  // Nets that can influence each other form a group. Supply rails and other nets with very many parts do not move and separate the groups.
  group(N) {
    const { els } = this, count = new Int32Array(N), touch = range(N).map(() => []), hub = this.hub = new Uint8Array(N);
    els.forEach(e => { count[e.a]++; count[e.b]++; touch[e.a].push(e); touch[e.b].push(e); });
    for (const p of this.supplies) for (const n of p.n) hub[n] = 1;
    for (let n = 0; n < N; n++) if (count[n] > 60) hub[n] = 1;
    this.of = new Array(N).fill(null); this.groups = []; this.trunk = []; this.moving = new Set(); this.drift = new Float64Array(N); this.stiff = new Float64Array(N);
    for (let n = 0; n < N; n++) {
      if (hub[n] || this.of[n] || !touch[n].length) continue;
      const g = { nodes: [n], els: [], hubs: [], drivers: [], inputs: [], caps: [], spare: undefined, rest: true, at: this.t, turn: 0, cache: new Map(), now: null, since: this.t, solver: null, step: 0.08, soft: false, seen: [], calm: 0 };
      this.of[n] = g; this.groups.push(g);
      for (const k of g.nodes) for (const e of touch[k]) {
        if (e.isl === g) continue;
        e.isl = g; g.els.push(e);
        if (e.f === curve.low || e.f === curve.high || e.f === curve.contact) g.drivers.push(e);
        if (e.f === curve.cap) g.caps.push(e);
        for (const m of [e.a, e.b]) if (hub[m]) { if (!g.hubs.includes(m)) g.hubs.push(m); } else if (!this.of[m]) { this.of[m] = g; g.nodes.push(m); }
      }
    }
    for (const e of els) if (!e.isl) this.trunk.push(e);
    for (const q of this.inputs) for (const g of new Set([this.of[q.node], this.of[q.gnd]])) if (g) { g.inputs.push(q); if (q.part.chip.levels) g.step = 0.01; }
    for (const p of this.chips) for (const n of [p.vcc, p.gnd]) if (this.of[n]) this.of[n].soft = true;   // a chip without a proper supply
    // 0 volts is the - terminal of the first supply in each circuit
    const up = range(N), root = k => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; }, done = new Set();
    for (const e of els) up[root(e.a)] = root(e.b);
    for (const p of this.supplies) { const r = root(p.n[1]); if (!done.has(r)) { done.add(r); this.leak[p.n[1]] = 1; } }
    this.all = new Solver(range(N), els, this.leak);
  }

  /* Voltages everywhere: after a change in the wiring, or when a rail has moved */
  solveAll() {
    const { V, chips } = this;
    for (const g of this.groups) { this.flow(g); for (const e of g.caps) e.h = 1e-9; }
    for (let k = 0; k < 30; k++) {
      this.all.run(V);
      let again = false;
      for (const p of chips) {
        const v = V[p.vcc] - V[p.gnd], live = v > p.family.work[+p.live];
        if (Math.abs(v - p.v) > 1e-3) { p.v = v; again = true; for (const e of p.pads) e.vcc = v; }
        if (live !== p.live) { p.live = live; again = true; if (!live) { for (const g of p.gates) { g.next = OFF; g.due = -1; g.hold = 0; this.put(g, OFF); } for (const k of p.blocks) k.was = k.mem = null; } }
        const push = p.gates.filter(g => !g.open), up = push.filter(g => g.out === 1).length / (push.length || 1), s = p.chip.supply;
        p.rail.v0 = (s[1] + (s[0] - s[1]) * up) / 1000;
      }
      if (!again) break;
    }
    this.drift.fill(0);
    for (let n = 0; n < this.hub.length; n++) if (this.hub[n]) { const y = new Float64Array(this.hub.length); y[n] = 1; this.stiff[n] = this.all.back(y)[n]; }   // ohms: how much this rail moves per ampere
    for (const g of this.groups) { this.bank(g); this.flush(g); g.cache.clear(); g.now = this.snap(g); g.seen = [g.now]; this.moving.add(g); g.calm = 0; if (g.caps.length) this.next(g, 1); }
    this.look();
    this.read(this.inputs);
    for (const p of chips) if (p.live) { for (const k of p.blocks) this.think(k); for (const g of p.gates) this.judge(g); }
  }
  // Remember a solved state: voltages, currents, power, and what flows into the rails
  snap(g, s = { v: new Float64Array(g.nodes.length), i: new Float64Array(g.els.length), w: new Float64Array(g.els.length), rail: new Float64Array(g.hubs.length), ns: 0, z: null }) {
    const { V, hub } = this, n = g.els.length;
    s.z = null; s.rail.fill(0);
    for (let k = 0; k < g.nodes.length; k++) s.v[k] = V[g.nodes[k]];
    for (let k = 0; k < n; k++) {
      const e = g.els[k], v = V[e.a] - V[e.b], i = e.f(v, e);
      s.i[k] = i; s.w[k] = v * i;
      if (hub[e.a]) s.rail[g.hubs.indexOf(e.a)] -= i; else if (hub[e.b]) s.rail[g.hubs.indexOf(e.b)] += i;
    }
    return s;
  }
  // Something in this group has switched
  refresh(g) {
    if (!g || g.soft) return this.solveAll();
    const { V } = this;
    if (g.caps.length) { this.flow(g); for (const e of g.caps) e.h = 1e-9; g.solver.run(V); this.next(g, 1); return this.settle(g, this.fresh(g)); }
    let key = 0; for (const d of g.drivers) key = key * 2 + (d.on ? 1 : 0);
    let s = g.drivers.length < 50 ? g.cache.get(key) : undefined;
    if (!s) { (g.solver ||= new Solver(g.nodes, g.els, this.leak)).run(V); s = this.snap(g); if (g.cache.size > 3000) g.cache.clear(); if (g.drivers.length < 50) g.cache.set(key, s); }
    this.settle(g, s);
  }
  // In a group with capacitors every step is a new state. It is added up at once, so two records are enough.
  fresh(g) { this.bank(g); this.flush(g); const s = this.snap(g, g.spare); g.spare = g.now; return s; }
  settle(g, s) {
    const { V, drift } = this;
    this.bank(g); this.moving.add(g); g.calm = 0;
    let moved = false;
    g.hubs.forEach((n, k) => { drift[n] += s.rail[k] - g.now.rail[k]; if (Math.abs(drift[n]) * this.stiff[n] > 0.02) moved = true; });
    g.now = s; if (!g.seen.includes(s)) g.seen.push(s);
    for (let k = 0; k < g.nodes.length; k++) V[g.nodes[k]] = s.v[k];
    if (moved) return this.solveAll();
    this.look();
    this.read(g.inputs);
  }
  /* Capacitors: such a group goes on changing after an output has switched. It is followed in steps of about 80 millivolts, or 10 where a timer waits for an exact voltage. */
  // Bring the group to this moment, with its outputs as they have been so far
  flow(g) {
    const ns = this.t - g.at, { V } = this; if (ns < 0.5) return 0;                // too short to work out: it counts with the next step
    g.at = this.t; if (!g.caps.length) return 0;
    let most = 0; for (const e of g.caps) e.h = ns * 1e-9;
    (g.solver ||= new Solver(g.nodes, g.els, this.leak)).run(V);
    for (const e of g.caps) { const u = V[e.a] - V[e.b]; most = Math.max(most, Math.abs(u - e.u)); e.u = u; }
    return most;
  }
  // Plan the next step. ns: the time over which the capacitors have just moved
  next(g, ns, moved) {
    if (moved === undefined) { moved = 0; for (const e of g.caps) moved = Math.max(moved, Math.abs(this.V[e.a] - this.V[e.b] - e.u)); }
    const turn = ++g.turn, build = this.build, pace = moved / ns;
    g.rest = pace * 1e9 < 1e-4; if (g.rest) return;
    this.plan(this.t + Math.max(1, Math.min(1e9, g.step / pace)), () => { if (build === this.build && turn === g.turn) this.move(g); });
  }
  move(g) {
    const from = g.at, m = this.flow(g); this.next(g, this.t - from, m);
    if (g.soft) this.solveAll(); else this.settle(g, this.fresh(g));
  }
  bank(g) { if (g.now) g.now.ns += this.t - Math.max(g.since, this.last); g.since = this.t; }
  flush(g) { for (const s of g.seen) if (s.ns) { for (let k = 0; k < g.els.length; k++) { const e = g.els[k]; e.q += s.i[k] * s.ns; e.j += s.w[k] * s.ns; } s.ns = 0; } g.seen = g.now ? [g.now] : []; }

  /* ---------- Gates ---------- */
  read(list) {
    const { V, noise } = this; let blocks = null;
    for (const q of list) { const ref = V[q.gnd] + noise[q.gnd], zero = V[q.part.gnd], h = V[q.node] + noise[q.node] - (q.ref < 0 ? ref : zero + q.k * (ref - zero)) > q.th ? 1 : 0; if (h !== q.h) { q.h = h; if (q.part.live) for (const g of q.gates) if (g.block) (blocks ||= new Set()).add(g.block); else this.judge(g); } }
    if (blocks) for (const k of blocks) this.think(k);                            // once all of its inputs are read
  }
  // What do the outputs of a block follow from its inputs? Without a change of the inputs this changes nothing, so it may be asked again at any time.
  // ponytail: no setup times. Data that changes in the same instant as the clock counts as not yet changed; a warning for "too close" would go here
  think(k) {
    const d = k.part.chip, now = k.ins.map(q => q.h), out = d.run(now, k.was || now, k.mem ||= d.start ? d.start(this.rnd) : {}, k.part.item);
    k.was = now; k.gates.forEach((g, i) => { g.want = out[i] == null ? OFF : +!!out[i]; this.judge(g); });
  }
  // What should this output be, and when will it get there? A pulse shorter than the delay is swallowed.
  judge(g) {
    let c = 0; for (const q of g.ins) c += q.h;
    const want = g.block ? g.want : g.kind === 'CLOCK' ? g.swing : g.is(c, g.ins.length, g) ? g.open ? OFF : 1 : 0;
    if (want === g.next) return;
    g.next = want;
    if (want === g.out) { g.due = -1; return; }
    g.due = this.t + (g.out === OFF && g.wake || g.ns[want]) * (0.98 + 0.04 * this.rnd());
    this.queue.push(g.due, g);
  }
  put(g, out) { g.out = out; if (g.hi) g.hi.on = out === 1; if (g.lo) g.lo.on = out === 0; }
  // A clock swings by itself, as long as it is on the bench
  beat(g) {
    const run = ++g.beats, p = g.part, half = 5e8 / g.hz;
    const swing = () => { if (g.beats !== run || this.parts.get(p.id) !== p) return; g.swing ^= 1; if (p.live) this.judge(g); this.plan(this.t + half, swing); };
    this.plan(this.t + half, swing);
  }

  /* ---------- Time ---------- */
  plan(t, run) { this.queue.push(t, { due: t, run }); }
  tick() {
    const o = (this.t = this.queue.top, this.queue.pop());
    if (o.due !== this.t) return;                                                 // called off
    o.due = -1; this.events++;
    if (o.run) return o.run();
    if (this.of[o.node]) this.flow(this.of[o.node]);
    this.put(o, o.next); this.changes++; this.what = o; o.n++;
    this.refresh(this.of[o.node]);
  }
  // Let bench time pass, for at most ms milliseconds of real time. Returns the nanoseconds that really passed.
  run(ns, ms = 1e9) {
    const from = this.t, end = from + ns, stop = now() + ms;
    for (let n = 1; ; n++) {
      if (this.queue.top > end) { this.t = end; break; }
      this.tick();
      if (n % 128 === 0 && now() > stop) break;
    }
    for (const g of this.groups) if (g.caps.length && !g.rest && this.t - g.at >= 0.5) this.move(g);       // capacitors up to this moment
    this.harvest();
    return this.t - from;
  }
  // Go to the next change of an output or a contact: afterwards this.what is that output (a gate) or that contact. False if nothing happens for a second.
  step() {
    const n = this.changes, end = this.t + 1e9;
    while (this.changes === n && this.queue.top < end) this.tick();
    while (this.queue.top === this.t) this.tick();
    const did = this.changes > n; if (!did) this.t = end;
    this.harvest();
    return did;
  }

  /* ---------- Switches ----------
     A contact does not close cleanly: it bounces for a moment, 1.5 ms on average and 6.2 ms at most. Returns when it has come to rest. */
  chatter(c, on, t, most = 6.2e6) {
    const long = Math.min(most, -1.5e6 * Math.log(1 - this.rnd())), run = ++c.run, n = 2 * Math.floor(1 + 4 * this.rnd());
    const set = v => () => { if (c.run !== run || c.on === v) return; if (c.e?.isl) this.flow(c.e.isl); c.on = v; if (c.e) { c.e.on = v; this.changes++; this.what = c.e; if (c.e.a !== c.e.b) this.refresh(c.e.isl); } };
    const times = range(n).map(() => t + long * this.rnd()).sort((a, b) => a - b); times[n - 1] = t + long;
    this.plan(t, set(on)); times.forEach((x, i) => this.plan(x, set(i % 2 ? on : !on)));
    return times[n - 1];
  }
  // k: which slider of a DIP switch, from 0
  flip(id, on, k = 0) {
    const p = this.parts.get(id), many = DIPS[p.t]; on = +!!on;
    const to = many ? p.pos & ~(1 << k) | on << k : on; if (p.pos === to) return this.t;
    p.pos = to;
    const pre = id.slice(0, id.lastIndexOf('/') + 1), list = pre ? this.copies.get(pre).items : this.items, at = list.findIndex(i => i.id === id); list[at] = { ...list[at], ...(many ? { bits: to } : { on: !!on }) };       // so that it stays when the wiring is read again
    if (many || p.t === 'button') return this.chatter(p.contacts[k], !!on, this.t);
    this.chatter(p.contacts[1 - on], false, this.t, 1.5e6);                       // it first lets go of one side, then reaches the other
    return this.chatter(p.contacts[on], true, this.t + 2e6 + 2e6 * this.rnd());
  }

  /* ---------- Noise ----------
     Mains hum, radio and neighbouring wires push open inputs around. Strongly held nets hardly notice. */
  pause() { return -Math.log(1 - this.rnd()) * 1e9 / (8 * Math.max(1, this.inputs.length)); }
  stir() {
    const build = this.build, q = this.inputs[Math.floor(this.rnd() * this.inputs.length)];
    if (q && q.part.live && !this.noise[q.node]) {
      const a = 0.16 * Math.min(1, this.ease(q.node) / 30000) * Math.sqrt(-2 * Math.log(1 - this.rnd())) * Math.cos(2 * Math.PI * this.rnd()), g = this.of[q.node];
      if (g && Math.abs(a) > 0.01) {
        this.noise[q.node] = a; this.read(g.inputs);
        this.plan(this.t + 10 ** (1.5 + 6 * this.rnd()), () => { if (build !== this.build) return; this.noise[q.node] = 0; this.read(g.inputs); });
      }
    }
    this.plan(this.t + this.pause(), () => { if (build === this.build) this.stir(); });
  }
  // Ohms between this net and whatever holds it. A capacitor holds, too: the noise comes through a few picofarads, next to which it is huge
  ease(n) {
    const g = this.of[n]; if (!g) return 0;
    const z = g.now.z ||= new Map(); let r = z.get(n);
    if (r === undefined) { const s = g.solver ||= new Solver(g.nodes, g.els, this.leak), y = new Float64Array(s.n), k = g.nodes.indexOf(n); for (const e of g.caps) e.h = 1e-6; s.load(this.V); s.factor(); y[k] = 1; z.set(n, r = s.back(y)[k]); }
    return r;
  }

  /* ---------- Averages since the last call: light, power, heat ---------- */
  harvest() {
    const dt = this.t - this.last; if (dt <= 0) return;
    for (const g of this.moving) {
      this.bank(g); this.flush(g);
      for (const e of g.els) { e.i = e.q / dt; e.w = e.j / dt; e.q = e.j = 0; }
      if (++g.calm > 1) this.moving.delete(g);
    }
    for (const e of this.trunk || []) { const v = this.V[e.a] - this.V[e.b]; e.i = e.f(v, e); e.w = v * e.i; }
    this.last = this.t; this.meet();
    let died = false;
    for (const p of this.chips) for (const g of p.gates) { g.rate = g.n / dt * 1e9; g.n = 0; }                 // changes per second
    for (const p of this.parts.values()) {
      if (!p.heat) continue;
      const [per, tau, , smoke, dead] = p.heat;
      if (p.t !== 'supply') { p.w = 0; for (const e of p.els) if (e.w > 0) p.w += e.w; }
      const goal = 25 + p.w * per;
      p.T = goal + (p.T - goal) * Math.exp(-dt / 1e9 / tau);
      if (!this.damage) p.T = Math.min(p.T, smoke - 1);
      else if (p.T > dead && !p.dead) { p.dead = died = true; this.died.push(p.id); }
    }
    if (died) this.load(this.items);
  }

  /* ---------- Asking ---------- */
  volts(n) { return this.V[n] + this.noise[n]; }
  level(n) { if (n === undefined) return ''; const v = this.volts(n); return v > 2 ? 'high' : v < 0.8 ? 'low' : 'between'; }
  // Count the changes on the net under the logic probe
  look() { const w = this.watch; if (!w || w.net === undefined) return; const l = this.level(w.net); if (l !== w.level && l !== 'between') { w.count++; w.level = l; } }
}
return { Bench, Solver, Element, curve, CHIPS, asNumber, asBits, defineChip, MODULES, defineModule, KIND, FAMILY, DIPS, legs, posts, shape, strip, holes, local, turn, railHole, random, HEAT, LED, OFF };
})();
const { defineChip, defineModule, asNumber, asBits } = BenchSim;
if (typeof module !== 'undefined') module.exports = BenchSim;
