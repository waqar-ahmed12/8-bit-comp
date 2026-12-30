'use strict';
/* node test-bench.js        every check behind the open bench. Exits with code 1 if anything fails.
   node test-bench.js speed  only the speed table */
const fs = require('fs'), S = require('./src/bench-sim.js');
Object.assign(globalThis, { defineChip: S.defineChip, defineModule: S.defineModule, asNumber: S.asNumber, asBits: S.asBits, BenchSim: S });
for (const f of fs.readdirSync(__dirname + '/src/chips')) if (f.endsWith('.js')) require('./src/chips/' + f);
const H = globalThis.BenchHelp = require('./src/bench-help.js'), mistakes = require('./mistakes.js'), PROBES = require('./src/probes.js'), wanted = require('./probe-expect.js');
const { Bench, CHIPS, legs, strip, holes, random } = S, { lab, parse } = H, { POWER, SWITCHES, chip } = mistakes;
const L = require('./src/bench-lay.js');
const range = n => Array.from({ length: n }, (_, i) => i), num = n => n.toLocaleString('en');
let failed = 0;
const only = process.argv[2];
function test(name, fn) {
  if (only && !name.toLowerCase().includes(only)) return;
  const t = Date.now(); let n = 0;
  const ok = (cond, msg) => { n++; if (!cond) throw Error(msg || 'check failed'); };
  const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg || ''} got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
  const near = (got, lo, hi, msg) => ok(got >= lo && got <= hi, `${msg}: got ${got}, wanted ${lo} to ${hi}`);
  try { const more = fn(ok, eq, near); console.log(`ok    ${name}  (${num(n)} checks, ${Date.now() - t} ms)${more ? '\n' + more : ''}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); if (process.argv[3]) console.log(e.stack); }
}

/* ---------- The board ---------- */
test('After a move a wire end takes a free hole instead of stopping the move', (ok, eq) => {
  const w = (id, ...p) => ({ id, t: 'wire', color: 'blue', p }), bd = { id: 'B1', t: 'board', x: 0, y: 0, n: 63 }, go = (list, dx, dy) => { const l = [bd, ...list], ids = new Set(['W1', 'W2']), next = L.shift(l, ids, dx, dy); return [next, L.fits(next.filter(i => !ids.has(i.id)), next.filter(i => ids.has(i.id)))]; };
  const end = (l, id) => { const i = l.find(q => q.id === id); return [i.p[0], L.last(i)]; }, W1 = w('W1', [5, 30], [9, 30]);
  let [l, why] = go([W1], 0, -26); eq([why, end(l, 'W1')], ['', [[5, 4], [9, 4]]], 'its own holes if they are free');
  [l, why] = go([W1, w('W3', [5, 4], [20, 4])], 0, -26); eq([why, end(l, 'W1')], ['', [[5, 5], [9, 4]]], 'a taken hole: the next one of the same row');
  [l, why] = go([W1, ...[4, 5, 6, 7, 8].map((y, k) => w('W' + (k + 3), [5, y], [30 + k, 4]))], 0, -26); eq([why, end(l, 'W1')[0][1]], ['', 4], 'a full row: the row beside it'); eq(Math.abs(end(l, 'W1')[0][0] - 5), 1);
  [l, why] = go([W1], 0, -20); eq([why, end(l, 'W1').every(q => /:\d+[af]$/.test(L.hole([bd], ...q)))], ['', true], 'in the gap: a row of five');
  [l, why] = go([W1, w('W2', [5, 31], [9, 31]), w('W3', [5, 4], [20, 4])], 0, -26); eq(why, ''); eq(new Set([...end(l, 'W1'), ...end(l, 'W2')].map(String)).size, 4, 'never two in one hole'); eq(end(l, 'W2'), [[5, 5], [9, 5]], 'ends that lie well keep their place');
  const half = { ...bd, id: 'B2', x: 65, y: 1, n: 30 }, rest = [bd, w('W3', [54, 4], [59, 4])], moved = [half, w('W1', [68, 5], [55, 5])]; eq([L.nudge(rest, moved), L.nudge(rest, moved, null, true)], [[0, 0], [-1, -1]], 'a board clicks on although a wire end needs another hole');
});
test('A board that moves takes loose wire ends along', (ok, eq) => {
  const w = (id, ...p) => ({ id, t: 'wire', color: 'blue', p }), bd = (id, y) => ({ id, t: 'board', x: 0, y, n: 63 });
  const all = [bd('B1', 0), bd('B2', 40), w('W1', [5, 4], [-6, 4]), w('W2', [6, 5], [-6, 30]), w('W3', [-6, 30], [5, 44]), w('W4', [7, 6], [-9, 6]), w('W5', [-9, 6], [-9, 12]), w('W6', [-20, 4], [-20, 9]), w('W7', [8, 7], [8, 45])];
  const { all: go, ends } = L.along(all, new Set(['B1'])); eq([...go].sort(), ['B1', 'W1', 'W4', 'W5'], 'loose ends and what is joined to them'); eq([...ends], [['W2', [true, false]], ['W7', [true, false]]], 'an end that leads to another board stays');
  const next = L.shift(all, new Set(['B1']), 80, 0), at = id => next.find(i => i.id === id).p; eq([at('W1'), at('W5')], [[[85, 4], [74, 4]], [[71, 6], [71, 12]]]); eq([at('W2').at(-1), at('W3'), at('W6')], [[-6, 30], all[4].p, all[7].p], 'the rest stays');
});
test('Board: 830 holes, rows of five, a gap, four rails', (ok, eq) => {
  const b = { id: 'B1', t: 'board', x: 0, y: 0, n: 63 }, by = {};
  for (let x = -3; x < 70; x++) for (let y = -3; y < 25; y++) { const k = strip(b, x, y); if (k) (by[k] ||= []).push([x, y]); }
  const all = Object.values(by);
  eq(all.reduce((a, l) => a + l.length, 0), 830, 'holes'); eq(all.filter(l => l.length === 5).length, 126, 'rows of five'); eq(all.filter(l => l.length === 50).length, 4, 'rails');
  for (const k in by) eq(holes(b, k).sort((p, q) => p[0] - q[0] || p[1] - q[1]), by[k].sort((p, q) => p[0] - q[0] || p[1] - q[1]), k);
  const half = { ...b, n: 30 }; let n = 0; for (let x = 0; x < 30; x++) for (let y = 0; y < 20; y++) n += !!strip(half, x, y); eq(n, 400, 'half board');
  // without rails, and with a rail piece above and below it: together they are the full board
  const mid = { ...b, y: 0, rail: false }, up = { ...b, id: 'B2', rail: true }, low = { ...up, id: 'B3', y: 18 }; let m = 0, same = 0;
  for (let x = -3; x < 70; x++) for (let y = -3; y < 25; y++) { m += !!strip(mid, x, y); same += !!L.hole([mid, up, low], x, y) === !!strip(b, x, y); }
  eq([m, same], [630, 73 * 28], 'without rails'); eq([holes(mid, 'B1:r0'), holes(up, 'B2:r18')], [[], []], 'no rail, no holes');
  eq(L.fits([mid], [up, low]), '', 'the rails lie against it'); eq([L.nudge([mid], [{ ...up, x: 2, y: -2 }]), L.nudge([mid], [{ ...low, x: -1, y: 20 }])], [[-2, 2], [1, -2]], 'and click on');
  eq(L.nudge([mid], [{ ...mid, id: 'B4', y: 17 }]), [0, -2], 'two without rails, one below the other'); eq(L.check([mid])[0].rail, false, 'kept in a file'); eq(L.check([{ id: 'W1', t: 'wire', p: [[0, 0], [1, 0]], edge: false }])[0].edge, false, 'a wire without outline as well');
  for (const r of [1, 2, 3]) { const t = { ...b, x: 100, y: 50, r }; for (const k in by) for (const [x, y] of holes(t, k)) eq(strip(t, x, y), k, 'turned board'); }
});

test('The page: no function of the bench has the name of another one', (ok, eq) => {
  const names = [...fs.readFileSync(__dirname + '/src/bench-ui.js', 'utf8').matchAll(/^  (?:async )?function (\w+)|^  const (\w+) =/gm)].map(m => m[1] || m[2]);      // the second of two takes the place of the first, without a word
  ok(names.length > 100, 'found them'); eq(names.filter((n, k) => names.indexOf(n) !== k), []);
});

test('The page: every kind of part has a text on how to use it', (ok, eq) => {
  const text = fs.readFileSync(__dirname + '/src/bench-ui.js', 'utf8').split('const HOW = {')[1].split('};')[0], has = [...text.matchAll(/^ +(\w+): '/gm)].map(m => m[1]);
  eq([...Object.keys(H.NAME), 'chip', 'probe'].filter(t => !has.includes(t)), []);
});

test('Wires that meet on the table are joined', (ok, eq, near) => {
  // the owner's circuit: the black wire is two pieces that meet beside the supply
  const items = to => [...parse('supply V1 5\nwire V1+ T+3 red\nled D1 green T+9 a9\nresistor R1 330 c9 T-4'), { id: 'W2', t: 'wire', color: 'black', p: [[-6, 3], [-4.5, 3], [-4.5, 1], [-5, 1]] }, { id: 'W3', t: 'wire', color: 'black', p: [to, [2, 1]] }];
  const mA = to => { const b = new Bench({ seed: 1 }); b.load(items(to)); b.run(1e8); return [b.parts.get('V1').amps * 1000, H.why(b).map(f => f.cause).join(' ')]; };
  near(mA([-5, 1])[0], 8, 10, 'mA through the joint'); eq(mA([-5, 1])[1], '', 'nothing to complain about');
  near(mA([-5, 0])[0], 0, 0.001, 'one step apart: no contact'); ok(mA([-5, 0])[1].includes('not plugged in'), 'and it says so');
});

test('A capacitor with a loose leg does not stop the rest of the bench', (ok, eq, near) => {
  const lamp = POWER + 'led D5 blue a21 T-21\nwire b21 b24 blue\nresistor R7 3300 T+24 a24\n';
  for (const uf of [0.1, 10, 470, 1e5]) for (const more of ['', '\nresistor R9 1000 j44 j48']) for (const tiny of [1e-2, 1e-4, 1e-6]) {      // tiny: nanoseconds between two events
    const items = parse(lamp + `cap C9 ${uf} g40 g44` + more), b = new Bench({ seed: 3 }), sound = when => { const v = b.parts.get('V1'), name = `${uf} uF${more && ' and a resistor'}, ${tiny} ns, ${when}`; ok(isFinite(b.t) && [...b.V].every(isFinite), name + ': not a number'); near(b.V[v.n[0]] - b.V[v.n[1]], 4.9, 5, name + ': volts'); near(v.amps * 1000, 0.5, 0.8, name + ': mA'); near(b.parts.get('D5').e.i * 1000, 0.5, 0.8, name + ': mA in the LED'); };
    b.load(items); b.run(1.6e7); sound('at first'); for (let k = 0; k < 3; k++) { b.run(tiny); b.load(items); sound('changed'); b.run(1.6e7); sound('later'); }
  }
});

/* ---------- Finding the voltages ---------- */
test('Voltages: 300 random resistor networks against a plain solver', (ok, eq, near) => {
  const rnd = random(5);
  for (let k = 0; k < 300; k++) {
    const n = 3 + Math.floor(rnd() * 40), items = [{ id: 'B1', t: 'board', x: 0, y: 0, n: 63 }, { id: 'V1', t: 'supply', x: -6, y: 0, volts: 1 + rnd() * 11, on: true }], net = i => [i, 4];
    items.push({ id: 'a', t: 'wire', p: [[-6, 0], net(0)] }, { id: 'b', t: 'wire', p: [[-6, 3], net(1)] });
    const R = []; for (let i = 0; i < 3 * n; i++) { const a = i < n - 1 ? i + 1 : Math.floor(rnd() * n), b = i < n - 1 ? Math.floor(rnd() * (i + 1)) : Math.floor(rnd() * n); if (a !== b) R.push([a, b, 10 ** (1 + 4 * rnd())]); }
    R.forEach(([a, b, ohm], i) => items.push({ id: 'R' + i, t: 'resistor', ohm, p: [net(a), net(b)] }));
    const b = new Bench({ damage: false }); b.load(items);
    // plain Gaussian elimination on the same network; node 1 is 0 V, the supply is E behind 0.05 ohm
    const A = range(n).map(() => new Float64Array(n + 1)), E = items[1].volts;
    const add = (p, q, g) => { A[p][p] += g; A[q][q] += g; A[p][q] -= g; A[q][p] -= g; };
    R.forEach(([p, q, r]) => add(p, q, 1 / r)); A[0][0] += 20; A[0][n] += 20 * E; A[1].fill(0); A[1][1] = 1; for (let i = 0; i < n; i++) if (i !== 1) A[i][1] = 0;
    for (let i = 0; i < n; i++) { let p = i; for (let j = i; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = A[j][i] / A[i][i]; if (f) for (let m = i; m <= n; m++) A[j][m] -= f * A[i][m]; } }
    const zero = b.V[b.net(...net(1))];
    for (let i = 0; i < n; i++) near(b.V[b.net(...net(i))] - zero - A[i][n] / A[i][i], -1e-4, 1e-4, `network ${k} node ${i}`);
  }
});
test('LED and resistor: datasheet voltage, and the current from Ohm\'s law', (ok, eq, near) => {
  for (const [ohm, mA] of [[100, 28.7], [220, 13.9], [330, 9.4], [470, 6.7], [1000, 3.2], [10000, 0.33]]) {
    const l = lab(POWER + `resistor R1 ${ohm} T+9 a9\nled D1 red b9 b11\nwire a11 T-11`); l.run(5000);
    near(l.mA('D1'), mA * 0.97, mA * 1.03, ohm + ' ohm'); ok(!l.dead('D1'), 'survives ' + ohm); near(l.mA('V1'), mA * 0.97, mA * 1.03, 'supply display');
  }
  const e = { v0: 1.78, r: 12 }; let v = 1.5; while (S.curve.led(v, e) < 0.01) v += 1e-4; near(v, 1.88, 1.92, 'volts at 10 mA (Kingbright: 1.9)');
});

/* ---------- Chips ----------
   Typed from the datasheets, not taken from the chip files: pins of each gate as [inputs, output], and the function table
   for inputs LL, HL, LH, HH (or L, H). Largest delays in ns: to high, to low. */
const SHEET = {
  '74LS00': { gates: [[[1, 2], 3], [[4, 5], 6], [[9, 10], 8], [[12, 13], 11]], table: [1, 1, 1, 0], most: [15, 15] },
  '74LS02': { gates: [[[2, 3], 1], [[5, 6], 4], [[8, 9], 10], [[11, 12], 13]], table: [1, 0, 0, 0], most: [15, 15] },
  '74LS04': { gates: [[[1], 2], [[3], 4], [[5], 6], [[9], 8], [[11], 10], [[13], 12]], table: [1, 0], most: [15, 15] },
  '74LS08': { gates: [[[1, 2], 3], [[4, 5], 6], [[9, 10], 8], [[12, 13], 11]], table: [0, 0, 0, 1], most: [15, 20] },
  '74LS32': { gates: [[[1, 2], 3], [[4, 5], 6], [[9, 10], 8], [[12, 13], 11]], table: [0, 1, 1, 1], most: [22, 22] },
  '74LS86': { gates: [[[1, 2], 3], [[4, 5], 6], [[9, 10], 8], [[12, 13], 11]], table: [0, 1, 1, 0], most: [30, 22] },
};
// A chip in the middle of a board, every input on a switch of its own: the switches sit on a second board
function bed(name, state) {
  const it = { id: 'U1', t: name, x: 9, y: 11, r: 0 }, at = legs(it), n = at.length, ins = SHEET[name].gates.flatMap(g => g[0]);
  const items = parse(POWER).concat({ id: 'B2', t: 'board', x: 0, y: 21, n: 63 }, it);
  const far = ([x, y]) => [x, y < 10 ? 4 : 15];                                // the free end of the row a pin is in
  const w = (a, b) => items.push({ id: 'X' + items.length, t: 'wire', p: [a, b] });
  w(far(at[n - 1]), [9, 0]); w(far(at[n / 2 - 1]), [15, 19]); w([5, 18], [5, 21]); w([5, 19], [5, 22]);
  ins.forEach((pin, k) => { const x = 4 * k + 2; items.push({ id: 'S' + pin, t: 'switch', x, y: 27, on: state >> k & 1 }); w([x + 1, 25], far(at[pin - 1])); w([x, 25], [6 * k + 2, 22]); w([x + 2, 25], [6 * k + 4, 21]); });
  return { items, ins, at };
}
/* The chips of Ben Eater's 8-bit computer that do more than one gate at a time. Pins by number and what they do, typed from the datasheets.
   rig: such a chip on a board, each input held by 1 kilo-ohm to + or -. t('1L 2H') sets pins and waits, t.out(3, 4) reads pins: H, L, or Z for one that has let go. */
function rig(name, vcc, gnd, more) {
  const it = { id: 'U1', t: name, x: 9, y: CHIPS[name].deep === 6 ? 12 : 11, r: 0, ...more }, at = legs(it), n = at.length, far = pin => [at[pin - 1][0], pin > n / 2 ? 4 : 15], set = {}, b = new Bench({ noise: false });
  const base = parse(POWER).concat(it, { id: 'W901', t: 'wire', p: [far(vcc), [2, 0]] }, { id: 'W902', t: 'wire', p: [far(gnd), [2, 1]] });
  const t = (text, ns = 2000) => { for (const [, pin, l] of text.matchAll(/(\d+)([HL-])/g)) set[pin] = l; b.load([...base, ...Object.keys(set).filter(p => set[p] !== '-').map(p => ({ id: 'R' + p, t: 'resistor', ohm: 1000, p: [far(p), [3, set[p] === 'H' ? 0 : 1]] }))]); b.run(ns); return t; };
  t.out = (...pins) => pins.map(p => { const g = b.parts.get('U1').gates.find(g => g.pin === p - 1), v = b.V[b.net(...at[p - 1])]; return g.out === S.OFF ? 'Z' : v >= 2.7 ? 'H' : v <= 0.4 ? 'L' : '?'; }).join('');
  t.pulse = (pin, to) => t(pin + (to === 'H' ? 'L' : 'H'))(pin + to);             // the edge that counts goes to this level
  return Object.assign(t, { b, it, base });
}
const HL = (n, k) => range(k).map(i => n >> i & 1 ? 'H' : 'L').join(''), pinsTo = (pins, n) => pins.map((p, i) => p + (n >> i & 1 ? 'H' : 'L')).join(' ');      // lowest bit first
const BLOCKS = {
  '74LS76': { most: [20, 20], check(eq) {
    for (const [clk, pre, clr, j, k, q, qn] of [[1, 2, 3, 4, 16, 15, 14], [6, 7, 8, 9, 12, 11, 10]]) {
      const t = rig('74LS76', 5, 13), is = (s, want, what) => { t(s); eq(t.out(q, qn), want, what); };
      t(pinsTo([1, 2, 3, 4, 16, 6, 7, 8, 9, 12], 0b0011000110)); t(`${pre}H ${clr}H ${clk}H`);
      is(`${pre}L`, 'HL', 'preset'); is(`${pre}H`, 'HL', 'stays set'); is(`${clr}L`, 'LH', 'clear'); is(`${pre}L`, 'HH', 'preset and clear'); is(`${pre}H`, 'LH', 'clear alone'); is(`${clr}H`, 'LH', 'stays clear');
      is(`${j}H ${k}L`, 'LH', 'no clock yet'); is(`${clk}L`, 'HL', 'J sets when the clock falls'); is(`${j}L ${k}H`, 'HL', 'clock low'); is(`${clk}H`, 'HL', 'the clock rises'); is(`${clk}L`, 'LH', 'K clears');
      t(`${j}H`); for (const want of ['HL', 'LH', 'HL']) { t.pulse(clk, 'L'); eq(t.out(q, qn), want, 'both high: toggle'); } t(`${j}L ${k}L`); t.pulse(clk, 'L'); eq(t.out(q, qn), 'HL', 'both low: keep');
    } } },
  '74LS107': { most: [20, 20], check(eq) {
    for (const [clk, clr, j, k, q, qn] of [[12, 13, 1, 4, 3, 2], [9, 10, 8, 11, 5, 6]]) {
      const t = rig('74LS107', 14, 7), is = (s, want, what) => { t(s); eq(t.out(q, qn), want, what); };
      t('12H 9H 13H 10H 1L 4L 8L 11L'); is(`${clr}L`, 'LH', 'clear'); is(`${clr}H`, 'LH', 'stays clear'); is(`${j}H`, 'LH', 'no clock yet'); is(`${clk}L`, 'HL', 'J sets when the clock falls'); is(`${j}L ${k}H ${clk}H`, 'HL', 'the clock rises'); is(`${clk}L`, 'LH', 'K clears');
      t(`${j}H`); for (const want of ['HL', 'LH', 'HL']) { t.pulse(clk, 'L'); eq(t.out(q, qn), want, 'both high: toggle'); } t(`${j}L ${k}L`); t.pulse(clk, 'L'); eq(t.out(q, qn), 'HL', 'both low: keep');
    } } },
  '74LS138': { most: [27, 39], check(eq) {
    const t = rig('74LS138', 16, 8);                                              // A B C G2A G2B G1
    for (let s = 0; s < 64; s++) { t(pinsTo([1, 2, 3, 4, 5, 6], s)); const n = s >> 3 === 0b100 ? s & 7 : -1; eq(t.out(15, 14, 13, 12, 11, 10, 9, 7), range(8).map(k => k === n ? 'L' : 'H').join(''), 'inputs ' + s); } } },
  '74LS139': { most: [29, 38], check(eq) {
    const t = rig('74LS139', 16, 8);
    for (let s = 0; s < 64; s++) { t(pinsTo([2, 3, 1, 14, 13, 15], s)); const y = s => range(4).map(k => s < 4 && k === s ? 'L' : 'H').join(''); eq([t.out(4, 5, 6, 7), t.out(12, 11, 10, 9)], [y(s & 7), y(s >> 3)], 'inputs ' + s); } } },
  '74LS157': { most: [23, 27], check(eq) {
    const t = rig('74LS157', 16, 8);
    for (let s = 0; s < 1024; s += s < 64 ? 1 : 7) { t(pinsTo([1, 15, 2, 5, 11, 14, 3, 6, 10, 13], s)); eq(t.out(4, 7, 9, 12), HL(s & 2 ? 0 : s & 1 ? s >> 6 : s >> 2, 4), 'inputs ' + s); } } },
  '74LS161': { most: [24, 27], check(eq) {
    const t = rig('74LS161', 16, 8), q = () => t.out(14, 13, 12, 11, 15), is = (n, what, ent = 1) => eq(q(), HL(n, 4) + (n === 15 && ent ? 'H' : 'L'), what);
    t('1L 2L 9H 7H 10H 3L 4L 5L 6L'); is(0, 'clear, without a clock'); t.pulse(2, 'H'); is(0, 'clear holds against the clock'); t('2L')('1H'); is(0, 'after clear');
    for (let n = 1; n < 34; n++) { t('2H'); is(n % 16, 'count ' + n); t('2L'); is(n % 16, 'nothing happens when the clock falls'); }
    for (let n = 0; n < 16; n++) { t('9L ' + pinsTo([3, 4, 5, 6], n)); is(n ? n - 1 : 1, 'load waits for the clock'); t('2H'); is(n, 'load ' + n); t(pinsTo([3, 4, 5, 6], ~n)); is(n, 'the data may change now'); t('2L'); }
    is(15, 'RCO at 15'); t('10L'); is(15, 'RCO needs ENT', 0); t('9H'); t.pulse(2, 'H'); is(15, 'ENT low: no counting', 0); t('10H 7L'); is(15, 'RCO does not need ENP'); t.pulse(2, 'H'); is(15, 'ENP low: no counting'); t('2L')('7H')('2H'); is(0, 'on from 15 to 0'); } },
  '74LS173': { most: [25, 30], check(eq) {
    const t = rig('74LS173', 16, 8), D = [14, 13, 12, 11], q = () => t.out(3, 4, 5, 6);
    t('1L 2L 7L 9L 10L 15H 14H 13H 12H 11H'); eq(q(), 'LLLL', 'CLR high clears without a clock'); t('15L');
    for (let n = 0; n < 16; n++) { t('7L ' + pinsTo(D, n)); eq(q(), HL(n ? n - 1 : 0, 4), 'waits for the clock'); t('7H'); eq(q(), HL(n, 4), 'stores ' + n); }
    for (const off of ['9H', '10H', '9H 10H']) { t('7L ' + pinsTo(D, 5))(off)('7H'); eq(q(), 'HHHH', 'G1 or G2 high: keeps'); t('9L 10L'); eq(q(), 'HHHH', 'and the clock has gone by'); }
    for (const off of ['1H', '2H', '1H 2H']) { t(off); eq(q(), 'ZZZZ', 'M or N high: lets go'); t('1L 2L'); }
    t('1H 7L')('7H')('1L'); eq(q(), 'HLHL', 'it stores while the outputs have let go'); } },
  '74LS189': { most: [26, 19], check(eq) {
    const t = rig('74LS189', 16, 8), A = [1, 15, 14, 13], D = [4, 6, 10, 12], q = () => t.out(5, 7, 9, 11), f = n => n * 7 + 3 & 15;
    t('2H 3H'); eq(q(), 'ZZZZ', 'CS high: lets go');
    for (let n = 0; n < 16; n++) { t(pinsTo(A, n) + ' ' + pinsTo(D, f(n)))('2L 3L'); eq(q(), 'ZZZZ', 'lets go while it writes'); t('3H')('2H'); }
    for (let n = 15; n >= 0; n--) { t(pinsTo(A, n) + ' ' + pinsTo(D, 0) + ' 2L 3H'); eq(q(), HL(~f(n), 4), 'word ' + n + ', upside down'); }
    t('2H')('3L')('3H')('2L'); eq(q(), HL(~f(0), 4), 'WE alone writes nothing');
    eq(t.b.parts.get('U1').blocks[0].mem.words, range(16).map(f), 'A0 counts 1 and A3 counts 8'); } },
  '74LS245': { most: [12, 12], check(eq) {
    const t = rig('74LS245', 20, 10), A = [2, 3, 4, 5, 6, 7, 8, 9], B = [18, 17, 16, 15, 14, 13, 12, 11], none = p => p.map(p => p + '-').join(' ');
    for (const s of [0, 255, 0x55, 0xAA, ...range(8).map(k => 1 << k)]) {
      t('19H 1H ' + pinsTo(A, s) + ' ' + none(B)); eq(t.out(...A, ...B), 'Z'.repeat(16), 'OE high'); t('19L'); eq([t.out(...A), t.out(...B)], ['ZZZZZZZZ', HL(s, 8)], 'A to B');
      t('19H')('1L ' + pinsTo(B, s) + ' ' + none(A))('19L'); eq([t.out(...A), t.out(...B)], [HL(s, 8), 'ZZZZZZZZ'], 'B to A'); t('19H');
    } } },
  '74LS273': { most: [27, 27], check(eq) {
    const t = rig('74LS273', 20, 10), D = [3, 4, 7, 8, 13, 14, 17, 18], q = () => t.out(2, 5, 6, 9, 12, 15, 16, 19); let was = 0;
    t('1L 11L ' + pinsTo(D, 255)); eq(q(), HL(0, 8), 'clear'); t.pulse(11, 'H'); eq(q(), HL(0, 8), 'clear holds against the clock'); t('11L')('1H');
    for (const s of [255, 0x55, 0xAA, 0, ...range(8).map(k => 1 << k)]) { t('11L ' + pinsTo(D, s)); eq(q(), HL(was, 8), 'waits'); t('11H'); eq(q(), HL(s, 8), 'stores'); t(pinsTo(D, ~s)); eq(q(), HL(s, 8), 'keeps'); was = s; }
    t('1L'); eq(q(), HL(0, 8), 'clear while the clock is high'); } },
  '74LS283': { most: [24, 24], check(eq) {
    const t = rig('74LS283', 16, 8);
    for (let s = 0; s < 512; s++) { t(pinsTo([7, 5, 3, 14, 12, 6, 2, 15, 11], s)); eq(t.out(4, 1, 13, 10, 9), HL((s & 1) + (s >> 1 & 15) + (s >> 5), 5), `${s >> 1 & 15} + ${s >> 5} + ${s & 1}`); } } },
  '74HC595': { most: [30, 32], check(eq) {
    const t = rig('74HC595', 16, 8), q = () => t.out(15, 1, 2, 3, 4, 5, 6, 7); let old = 0;
    t('10L 11L 12L 13L 14L')('12H')('12L')('10H'); eq([q(), t.out(9)], ['LLLLLLLL', 'L'], 'empty');
    for (const s of [0x01, 0x80, 0xB2, 0xFF, 0x35]) {
      for (let k = 7; k >= 0; k--) { t(s >> k & 1 ? '14H' : '14L')('11H'); t(s >> k & 1 ? '14L' : '14H')('11L'); eq(q(), HL(old, 8), 'the outputs wait'); }      // the first bit ends up at QH
      eq(t.out(9), s >> 7 ? 'H' : 'L', "QH' shows the oldest bit at once"); t('12H'); eq(q(), HL(s, 8), 'the outputs show the byte'); t('12L'); old = s;
    }
    t('13H'); eq([q(), t.out(9)], ['ZZZZZZZZ', 'L'], "OE high: only QH' stays"); t('13L'); t('10L')('10H'); eq(q(), HL(0x35, 8), 'SRCLR leaves the outputs alone'); t('12H'); eq(q(), HL(0, 8), 'until RCLK');
    t('12L 14H'); t('11H 12H'); eq(q(), HL(0, 8), 'both clocks at once: one step behind'); t('11L 12L 14L')('11H 12H'); eq(q(), HL(1, 8), 'and then the first bit'); } },
  '28C16': { most: [150, 150], check(eq) {
    const t = rig('28C16', 24, 12), A = [8, 7, 6, 5, 4, 3, 2, 1, 23, 22, 19], D = [9, 10, 11, 13, 14, 15, 16, 17], none = D.map(p => p + '-').join(' '), f = a => a % 251 * 3 + 1 & 255, all = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2047];
    t('18L 20L 21H ' + pinsTo(A, 77)); eq(t.out(...D), 'HHHHHHHH', 'empty'); t('18H'); eq(t.out(...D), 'ZZZZZZZZ', 'CE high'); t('18L 20H'); eq(t.out(...D), 'ZZZZZZZZ', 'OE high');
    all.forEach((a, k) => { const [low, high] = k % 2 ? ['21L', '21H'] : ['18L', '18H']; t(k % 2 ? '18L 21H' : '18H 21L'); t(pinsTo(A, a) + ' ' + pinsTo(D, 0))(low)(pinsTo(A, a ^ 3))(pinsTo(D, f(a)))(high + ' ' + pinsTo(D, 0))(k % 2 ? '18H' : '21H'); });       // by WE and by CE; the address counts at the start, the data at the end, even if it changes in the same instant
    t(none + ' 18L 20L 21H'); for (const a of all) { t(pinsTo(A, a)); eq(t.out(...D), HL(f(a), 8), 'byte ' + a); } t(pinsTo(A, 3)); eq(t.out(...D), 'HHHHHHHH', 'a byte beside them is still empty');
    t('21L ' + pinsTo(A, 0)); t('21H'); eq(t.out(...D), HL(f(0), 8), 'WE does nothing while OE is low');
    eq(t.it.data, Object.fromEntries(all.map(a => [a, f(a)])), 'the bytes are in the item, which is saved, at the address A0 to A10 say'); } },
};
test('Every chip: all input combinations against the function table in the datasheet', (ok, eq, near) => {
  eq(Object.keys(CHIPS).filter(c => /^\d/.test(c)).sort(), [...Object.keys(SHEET), ...Object.keys(BLOCKS)].sort(), 'every logic chip has a table here');
  let rows = 0;
  for (const name in SHEET) {
    const d = SHEET[name], { items, ins, at } = bed(name, 0), b = new Bench({ noise: false }); b.load(items); b.run(1e6);
    const total = 1 << ins.length, order = range(total).map(k => k ^ k >> 1);     // Gray code: one switch at a time
    let was = 0;
    for (const s of [...order, ...range(total)]) {                                // and in counting order: many at a time
      ins.forEach((pin, k) => { if ((s ^ was) >> k & 1) b.flip('S' + pin, s >> k & 1); }); was = s; b.run(2e7); rows++;
      for (const [from, to] of d.gates) {
        const want = d.table[from.reduce((r, pin, i) => r | (s >> ins.indexOf(pin) & 1) << i, 0)], v = b.V[b.net(...at[to - 1])];
        ok(want ? v >= 2.7 : v <= 0.4, `${name} pin ${to}, inputs ${s.toString(2)}: ${v.toFixed(2)} V, wanted ${want ? 'high' : 'low'}`);
      }
    }
  }
  return `      ${num(rows)} input combinations on ${Object.keys(SHEET).length} chips; high is at least 2.7 V, low at most 0.4 V`;
});
test('Delays stay below the largest value in the datasheet and spread around the typical one', (ok, eq, near) => {
  const all = { ...SHEET, ...BLOCKS };
  for (const name in all) for (let k = 0; k < 40; k++) {
    const p = new Bench(); p.load([{ id: 'U' + k, t: name, x: 0, y: 0 }]);
    for (const g of p.parts.get('U' + k).gates) { const [up, down] = CHIPS[name].delay; near(g.ns[1] * 1.02, up * 0.8, all[name].most[0], name + ' to high'); near(g.ns[0] * 1.02, down * 0.8, all[name].most[1], name + ' to low'); }
  }
});
for (const name in BLOCKS) test(`${name}: every line of the function table`, (ok, eq) => BLOCKS[name].check((a, b, what) => eq(a, b, `${name}, ${what}:`)));
test('Chips with memory: without supply they forget, the EEPROM does not; and they start at random', (ok, eq) => {
  const gone = t => { const down = t.base.map(i => i.t === 'supply' ? { ...i, on: false } : i), up = t.base.splice(0, 99, ...down); t(''); t.base.splice(0, 99, ...up); t(''); };
  const r = rig('74LS189', 16, 8), A = [1, 15, 14, 13], word = n => { r(pinsTo(A, n) + ' 2L 3H'); return r.out(5, 7, 9, 11); };
  for (let n = 0; n < 16; n++) r('2H 3H 4L 6L 10L 12L ' + pinsTo(A, n))('2L 3L')('3H'); eq(range(16).map(word).join(''), 'H'.repeat(64), 'all zeros'); gone(r); ok(new Set(range(16).map(word)).size > 4, 'random words after a pause without supply');
  const e = rig('28C16', 24, 12, { data: { 5: 0x4f } }), D = [9, 10, 11, 13, 14, 15, 16, 17]; e('18L 20L 21H ' + pinsTo([8, 7, 6, 5, 4, 3, 2, 1, 23, 22, 19], 5)); eq(e.out(...D), HL(0x4f, 8), 'the byte in the item'); gone(e); eq(e.out(...D), HL(0x4f, 8), 'and after a pause without supply');
  const first = new Set(range(20).map(seed => { const b = new Bench({ seed }); b.load(parse(POWER + '74LS161 U1 f10\nwire j17 B-17\nwire a10 T+9')); b.run(1e4); return b.parts.get('U1').blocks[0].mem.n; })); ok(first.size > 5, 'a counter starts anywhere: ' + [...first]);
});
test('Several of them together: 8-bit counter, two registers and a 74LS245 on one bus', (ok, eq) => {
  // two 74LS161: RCO of the first to ENT of the second, all other inputs high
  let l = lab(POWER + `74LS161 U1 f10\n74LS161 U2 f30
    wire a10 T+15\nwire j17 B-15\nwire j10 B+15\nwire j16 B+15\nwire a17 T+15\nwire a16 T+15
    wire a30 T+33\nwire j37 B-33\nwire j30 B+33\nwire j36 B+33\nwire a37 T+33\nwire b11 b36\nwire i11 i31
    CLOCK K1 a50 100000\nwire b50 T+51\nwire b52 T-52\nwire b51 h11`, { noise: false });
  const count = () => S.asNumber(['U1.QA', 'U1.QB', 'U1.QC', 'U1.QD', 'U2.QA', 'U2.QB', 'U2.QC', 'U2.QD'].map(p => l.volt(p) > 2)); l.run(0.0002); let was = count(), k = 0; for (; k < 600; k++) { l.run(0.01); const n = count(); eq(n, was + 1 & 255, 'one step per clock'); was = n; }
  // the open inputs A to D do not matter while LOAD is wired to +, but an open clock does, and so do A to D once LOAD can change
  const open = l => H.why(l.b).flatMap(w => w.cause.match(/Input (\S+) .*{(U\d)}/)?.slice(1).join(' of ') || w.cause); eq(open(l), [], 'the counter is right');
  const text = 'supply V1 5\nwire V1+ T+3\nwire V1- T-3\nwire T+4 B+4\nwire T-4 B-4\n74LS161 U1 f10\nwire a10 T+15\nwire j17 B-15\nwire j10 B+15\nwire j16 B+16\nwire a16 T+16\nresistor R1 1000 a13 T-21\n', one = more => open(lab(text + more, { noise: false }));
  eq(one('wire a17 T+17'), ['CLK of U1'], 'an open clock'); eq(one('wire a17 T+17\nwire j11 B+17'), [], 'a clock that is held'); eq(one('switch S1 a30 on\nwire b30 T-29\nwire b32 T+33\nwire b31 c17\nresistor R2 1000 j11 B+17'), ['A of U1', 'B of U1', 'C of U1', 'D of U1'], 'LOAD on a switch');
  // one bus wire, two registers and a 74LS245, all wired to it
  const bus = (m1, m2, oe) => { const w = [], pin = (x, n, p) => p <= n / 2 ? ['j', x + p - 1] : ['a', x + n - p], to = (x, n, p, lv) => { const [r, c] = pin(x, n, p); w.push(`wire ${r}${c} ${r === 'a' ? 'T' : 'B'}${lv ? '+' : '-'}15`); };
    for (const [x, m] of [[5, m1], [20, m2]]) { to(x, 16, 16, 1); to(x, 16, 8, 0); to(x, 16, 15, 0); to(x, 16, 1, m); to(x, 16, 2, 0); to(x, 16, 9, 0); to(x, 16, 10, 0); to(x, 16, 7, 0); [11, 12, 13, 14].forEach(p => to(x, 16, p, 0)); }
    to(40, 20, 20, 1); to(40, 20, 10, 0); to(40, 20, 19, oe); to(40, 20, 1, 1); to(40, 20, 2, 1); for (let p = 3; p < 10; p++) to(40, 20, p, 0);
    return POWER + ['74LS173 U1 f5', '74LS173 U2 f20', '74LS245 U3 f40', ...w, 'wire i7 i22', 'wire h22 b42', 'resistor R1 1000 c42 T-42'].join('\n'); };
  const say = (m1, m2, oe) => { const l = lab(bus(m1, m2, oe), { noise: false, seed: 3 }); l.part('U1').blocks[0].mem.q = 0; l.part('U2').blocks[0].mem.q = 0; l.b.solveAll(); l.run(1); return { v: l.volt('U1.1Q'), why: H.why(l.b), net: H.explainNet(l.b, l.part('U1').n[2]).join(' ') }; };
  let r = say(0, 1, 1); ok(r.v < 0.4, 'register 1 speaks: low'); eq(r.why, [], 'three on a bus, one speaks: nothing to complain about');
  r = say(1, 1, 0); ok(r.v > 2.7, 'the 74LS245 speaks: high'); eq(r.why, [], 'nothing to complain about');
  r = say(1, 1, 1); ok(r.v < 0.6, 'nobody speaks: the resistor holds it low'); eq(r.why, [], 'an idle bus is fine');
  r = say(0, 1, 0); ok(r.why[0].cause.startsWith('Two outputs fight.'), 'two speak at once: ' + r.why[0]?.cause); r = say(0, 0, 1); ok(r.why[0].cause.includes('as long as they agree'), 'two agree: ' + r.why[0]?.cause);
  l = lab(bus(1, 1, 1).replace(/resistor R1.*/, '')); r = H.explainNet(l.b, l.part('U1').n[2]).join(' '); ok(/have let go/.test(r), 'an idle bus without a resistor: ' + r);
});
test('Strong outputs, the EEPROM and the HC chip: voltages against the datasheets', (ok, eq, near) => {
  // the pin with a resistor to + or - : volts and milliamperes
  const load = (t, pin, ohm, up) => { t.base.push({ id: 'R99', t: 'resistor', ohm, p: [[9 + pin - 1, 14], [8, up ? 0 : 1]] }); t('', 1e4); const v = t.b.V[t.b.parts.get('U1').n[pin - 1]]; t.base.pop(); return [v, 1000 * (up ? 5 - v : v) / ohm]; };
  const is = (t, pin, ohm, up, [v0, v1], mA, what) => { const [v, i] = load(t, pin, ohm, up); near(i, mA * 0.93, mA * 1.07, what + ', mA'); near(v, v0, v1, what); };
  let t = rig('74LS245', 20, 10)('19L 1L ' + pinsTo([18, 17, 16, 15, 14, 13, 12, 11], 0)); is(t, 2, 395, 1, [0.2, 0.4], 12, '74LS245 low at 12 mA (max. 0.4)'); is(t, 2, 193, 1, [0.25, 0.5], 24, '74LS245 low at 24 mA (max. 0.5)');
  t(pinsTo([18, 17, 16, 15, 14, 13, 12, 11], 255)); is(t, 2, 1180, 0, [2.4, 3.65], 3, '74LS245 high at 3 mA (min. 2.4)'); is(t, 2, 215, 0, [2, 3.65], 15, '74LS245 high at 15 mA (min. 2)');
  t = rig('74HC595', 16, 8)('10L 11L 12L 13L 14L')('12H'); is(t, 1, 805, 1, [0.1, 0.26], 6, '74HC595 low at 6 mA (max. 0.26)'); t('10H 14H')('11H')('11L')('11H')('12L')('12H'); is(t, 1, 800, 0, [4.6, 4.9], 6, '74HC595 high at 6 mA (0.2 below VCC)');
  t = rig('28C16', 24, 12, { data: { 0: 0xFE } })('18L 20L 21H ' + pinsTo([8, 7, 6, 5, 4, 3, 2, 1, 23, 22, 19], 0)); is(t, 9, 2286, 1, [0.1, 0.4], 2.1, '28C16 low at 2.1 mA (max. 0.4)'); is(t, 10, 12200, 0, [2.4, 5], 0.4, '28C16 high at 0.4 mA (min. 2.4)');
});
test('Voltages and currents of an LS gate against the datasheet', (ok, eq, near) => {
  const gate = (more, volts = 5) => { const l = lab(chip('74LS04').replace('V1 5', 'V1 ' + volts) + more, { noise: false }); l.run(10); return l; };
  let l = gate('wire j10 B+10\nresistor R1 1190 i11 B+12'); near(l.pin('U1.1Y'), 3.9, 4.1, 'mA'); near(l.volt('U1.1Y'), 0.22, 0.28, 'low at 4 mA (typ. 0.25)');
  l = gate('wire j10 B+10\nresistor R1 581 i11 B+12'); near(l.pin('U1.1Y'), 7.8, 8.2, 'mA'); near(l.volt('U1.1Y'), 0.32, 0.38, 'low at 8 mA (typ. 0.35)');
  l = gate('wire j10 B-10\nresistor R1 8400 i11 B-11', 4.75); near(-l.pin('U1.1Y'), 0.38, 0.42, 'mA'); near(l.volt('U1.1Y'), 3.3, 3.5, 'high at 0.4 mA and 4.75 V (typ. 3.4)');
  l = gate('wire j10 B-10\nwire j11 B-11', 5.25); near(-l.pin('U1.1Y'), 20, 100, 'mA when shorted (20 to 100)');
  l = gate('resistor R1 1900 j10 B-10', 5.25); near(l.volt('U1.1A'), 0.3, 0.5, 'input held near 0.4 V'); near(-l.pin('U1.1A'), 0.15, 0.4, 'mA out of a low input (max. 0.4)');
  l = gate('resistor R1 100000 j10 B+10', 5.25); near(l.pin('U1.1A') * 1000, 0, 20, 'microamperes into a high input (max. 20)');
  l = gate(''); near(l.volt('U1.1A'), 1.1, 1.5, 'open input (about 1.1 to 1.4)');
  l = gate('wire j10 B-10\nwire j12 B-12\nwire j14 B-15\nwire a11 T-11\nwire a13 T-13\nwire a15 T-15', 5.25); near(l.mA('V1'), 1.2, 5, 'mA supply, outputs high (typ. 1.2 + inputs)');
  for (const v of [3, 3.4, 3.7, 4.5]) { l = gate('wire j10 B-10', v); eq(l.part('U1').live, v > 3.5, v + ' V supply'); }
});
test('A new chip needs one data file and nothing else', (ok, eq) => {
  S.defineChip({ name: 'TEST10', about: 'Three gates with three inputs', pins: '1A 1B 2A 2B 2C 2Y GND 3Y 3A 3B 3C 1Y 1C VCC', logic: '1Y = NAND(1A, 1B, 1C)\n2Y = XOR(2A, 2B, 2C)\n3Y = NOR(3A, 3B, 3C)', delay: [9, 10], supply: [0.6, 1.8], sheet: 'https://example.com' });
  for (let s = 0; s < 512; s++) {
    const it = { id: 'U1', t: 'TEST10', x: 9, y: 11 }, at = legs(it), items = parse(POWER).concat(it), w = (a, b) => items.push({ id: 'X' + items.length, t: 'wire', p: [a, b] }), far = ([x, y]) => [x, y < 10 ? 4 : 15];
    w(far(at[13]), [9, 0]); w(far(at[6]), [15, 19]); [0, 1, 12, 2, 3, 4, 8, 9, 10].forEach((pin, k) => w(far(at[pin]), s >> k & 1 ? [2 + k % 5, 0] : [2 + k % 5, 1]));
    const b = new Bench({ noise: false }); b.load(items); b.run(1e4);
    const c = k => [0, 1, 2].reduce((n, i) => n + (s >> 3 * k + i & 1), 0);
    eq([11, 5, 7].map(p => +(b.V[b.net(...at[p])] > 2)), [+(c(0) < 3), c(1) % 2, +(c(2) === 0)], 'inputs ' + s);
  }
  delete CHIPS.TEST10;
  for (const [change, why] of [[{ logic: '1Y = NAND(1A, 9Z)' }, 'no pin called 9Z'], [{ logic: '1Y = MAYBE(1A)' }, 'unknown gate'], [{ pins: '1A 1Y GND' }, 'even number'], [{ logic: '1Y NAND 1A' }, 'cannot read']]) {
    let m = ''; try { S.defineChip({ name: 'BAD', pins: '1A 1Y GND VCC', logic: '1Y = NOT(1A)', delay: [1, 1], supply: [1, 1], ...change }); } catch (e) { m = e.message; } ok(m.includes(why), `a mistake in the data file is named: ${m}`);
  }
});

/* ---------- The other parts, against values worked out by hand ---------- */
test('Capacitor: charges and empties as the formula says', (ok, eq, near) => {
  // 5 V, 10 kilo-ohms, 10 microfarads: after 0.1 s at 63.2 %, after 0.2 s at 86.5 %, after 1 s full
  const l = lab(POWER + 'switch S1 b20 off\nwire a20 T-21\nwire a22 T+22\nresistor R1 10000 a21 a30\ncap C1 10 b30 b32\nwire a32 T-33', { noise: false });
  l.run(100); near(l.volt('C1.1'), -1e-6, 0.01, 'empty'); l.b.flip('S1', 1); const c = () => l.volt('C1.1') / 5; let from = l.b.t; while (l.mA('R1') < 0.4 && l.b.t - from < 2e7) { l.b.run(1e4); } from = l.b.t;
  for (const [ms, want] of [[100, 0.632], [100, 0.865], [800, 1]]) { l.run(ms); near(c(), want - 0.012, want + 0.012, `after ${(l.b.t - from) / 1e6} ms`); }
  const n = l.b.events; l.run(20000); near(l.b.events - n, 0, 200, 'a full capacitor causes no more work');
  l.b.flip('S1', 0); from = l.b.t; while (l.mA('R1') > -0.4 && l.b.t - from < 2e7) l.b.run(1e4); l.run(100); near(c(), 0.355, 0.381, 'emptied to 36.8 %');
  // a large one the wrong way round leaks, gets hot and dies; a small one does not care
  const w = lab(POWER + 'cap C1 10 T-9 T+9\ncap C2 0.1 T-15 T+15'); near(w.until(() => w.dead('C1'), 30), 0.5, 10, 'seconds until the reversed capacitor is dead'); ok(!w.dead('C2'), 'the small one survives');
});
test('Capacitor and gates: a pulse of the expected length', (ok, eq, near) => {
  // C1 (1 microfarad) empties through 1 kilo-ohm at an input: high until 1.12 V are reached. V(t) = 0.22 + 4.78 exp(-t/1ms) -> about 1.7 ms
  const l = lab(chip('74LS04') + 'button P1 f40\nwire j42 B+42\nwire j40 j30\ncap C1 1 i30 i32\nwire j32 B-33\nresistor R1 1000 g30 g34\nwire j34 B-34\nwire h30 j10', { noise: false });
  l.run(50); l.b.flip('P1', 1); l.run(30); eq(l.part('U1').ins[0].h, 1, 'pressed'); l.b.flip('P1', 0); let t = l.b.t; l.b.run(7e6); t = l.b.t; ok(!l.part('U1').ins[0].h, 'low after 7 ms');
  const k = lab(chip('74LS04') + 'switch S1 b40 on\nwire a42 T+42\nwire a41 j30\ncap C1 1 i30 i32\nwire j32 B-33\nresistor R1 1000 g30 g34\nwire j34 B-34\nwire h30 j10', { noise: false });
  k.run(50); const off = k.b.t; k.b.flip('S1', 0); let open = 0; while (k.part('U1').ins[0].h && k.b.t - off < 2e7) { if (!k.part('S1').contacts[1].on) open ||= k.b.t; else open = 0; k.b.run(2e4); } near((k.b.t - open) / 1e6, 1.4, 2.1, 'ms');
});
test('Comparator LM339 against the datasheet', (ok, eq, near) => {
  const base = `${POWER}LM339 U1 f10\nwire j12 B+12\nwire a12 T-12\n`;                     // VCC pin 3, GND pin 12
  let l = lab(base + 'pot RV1 1000 b30 0.4\nwire a30 T-30\nwire a32 T+33\nresistor R1 1000 T+40 a40\nresistor R2 1000 b40 b45\nwire a45 T-45\nwire c31 j14\nwire c40 j13\nresistor R3 1200 j11 B+11', { noise: false });
  // IN1- (pin 4) at 2.5 V from two resistors, IN1+ (pin 5) from the pot
  const set = turn => { l.items.find(i => i.id === 'RV1').turn = turn; l.b.load(l.items); l.run(1); return l.volt('U1.OUT1'); };
  ok(set(0.48) < 0.4 && set(0.52) > 4.9, 'switches between 2.4 and 2.6 V'); let lo = 0.48, hi = 0.52; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (set(m) < 2.5) lo = m; else hi = m; }
  set(hi); near(Math.abs(l.volt('U1.IN1+') - l.volt('U1.IN1-')) * 1000, 0, 5, 'offset in mV (2 typ., 5 max.)');
  set(0.3); near(l.pin('U1.OUT1'), 3.9, 4.15, 'mA'); near(l.volt('U1.OUT1') * 1000, 110, 150, 'mV at 4 mA (130 typ.)');
  l = lab(base + 'wire j13 B-13\nwire a13 T+13\nwire j14 B+13\nwire j10 B+10\nwire j15 B+15\nwire j16 B-16'); l.run(1); near(l.pin('U1.OUT2'), 16, 30, 'mA into an output that is wired to 5 V: more than the 16 mA typ. at 1.5 V');
  l = lab(base + 'resistor R1 1000000 j13 B-13\nresistor R2 1000000 j14 B-15'); l.run(1); near(-l.pin('U1.IN1-') * 1e6, 20, 30, 'nA out of an input (25 typ.)'); near(l.volt('U1.IN1-') * 1000, 20, 30, 'millivolts at 1 megaohm');
  // response: 300 ns
  l = lab(base + 'CLOCK K1 b40 100000\nwire a40 T+40\nwire a42 T-42\nwire a41 j14\nresistor R1 10000 T+30 a30\nresistor R2 4700 b30 b34\nwire a34 T-34\nwire c30 j13\nresistor R3 5100 j11 B+11', { noise: false });
  l.b.run(2e5); const at = []; let h = l.part('K1').gates[0].out, o = l.part('U1').gates[0].out, edge = 0; while (at.length < 8) { l.b.tick(); const a = l.part('K1').gates[0].out, b = l.part('U1').gates[0].out; if (a !== h) { h = a; edge = l.b.t; } if (b !== o) { o = b; at.push(l.b.t - edge); } } for (const ns of at) near(ns, 240, 360, 'ns');
  near(l.mA('V1'), 0.8, 14, 'mA'); near(lab(base, { noise: false }).mA('V1'), 0.75, 0.85, 'mA for the chip alone (0.8 typ.)');
});
test('Comparator as a clock: the time follows from the resistor and the capacitor', (ok, eq, near) => {
  // Three equal resistors set the turning points at about 1/3 and 2/3; half a swing lasts R C ln 2: 47 kilo-ohms, 0.1 microfarad -> about 150 swings per second
  const l = lab(POWER + 'LM339 U1 f10\nwire j12 B+12\nwire a12 T-12\nresistor R1 100000 j14 B+15\nresistor R2 100000 i14 i20\nwire j20 B-21\nresistor R3 100000 h14 h11\nresistor R4 47000 g11 g13\ncap C1 0.1 j13 j18\nwire i18 B-18\nresistor R5 4700 j11 B+11', { noise: false });
  l.run(100); const g = l.part('U1').gates[0], n = g.n, t = l.b.t; let ups = 0, was = g.out; while (l.b.t < t + 1e9) { l.b.tick(); if (g.out !== was) { was = g.out; ups++; } } near(ups / 2, 138, 162, 'swings per second');
});
test('Clock module, diode and potentiometer', (ok, eq, near) => {
  for (const hz of [1, 1000, 1e6]) { const l = lab(POWER + `CLOCK K1 b40 ${hz}\nwire a40 T+40\nwire a42 T-42\nresistor R1 330 a41 a45\nled D1 red b45 b47\nwire a47 T-47`); let n = 0, high = 0; const g = l.part('K1').gates[0]; l.b.run(1e5); const t = l.b.t, end = t + 1e10 / hz; let was = g.out, last = t; while (l.b.t < end) { l.b.tick(); if (was === 1) high += l.b.t - last; last = l.b.t; if (g.out !== was) { was = g.out; n++; } } near(n, 19, 21, hz + ' Hz: changes in ten swings'); near(high / (l.b.t - t), 0.45, 0.55, 'half of the time high'); }
  const d = lab(POWER + 'diode D1 T+9 a9\nresistor R1 860 b9 b14\nwire a14 T-15\ndiode D2 T-21 a21\nresistor R2 860 b21 b26\nwire a26 T+27'); d.run(10); near(d.mA('D1'), 4.9, 5.1, 'mA'); near(5 - d.volt('D1.2'), 0.62, 0.72, 'volts at 5 mA (0.62 to 0.72)'); near(d.mA('D2'), -0.001, 0.001, 'nothing the wrong way round');
  // 1 kilo-ohm at 30 %: 1.5 V behind 210 ohms
  const p = lab(POWER + 'pot RV1 1000 b30 0.3\nwire a30 T-30\nwire a32 T+33'); p.run(1); near(p.volt('RV1.2'), 1.49, 1.51, 'open'); const q = lab(POWER + 'pot RV1 1000 b30 0.3\nwire a30 T-30\nwire a32 T+33\nresistor R1 210 a31 T-36'); q.run(1); near(q.volt('RV1.2'), 0.74, 0.76, 'loaded with 210 ohms');
});
test('A part with a circuit inside behaves like the same circuit outside, also two levels deep', (ok, eq, near) => {
  S.defineModule({ name: 'TESTOR', posts: [['+', 0, 0, 2, 0], ['-', 0, 2, 2, 1], ['A', 0, 4, 9, 14], ['B', 0, 6, 10, 14], ['Y', 6, 4, 11, 14]], items: parse('74LS32 U1 f10\nwire T+4 B+4\nwire T-4 B-4\nwire a10 T+10\nwire j16 B-16') });
  S.defineModule({ name: 'TESTOR3', posts: [['+', 0, 0, 2, 0], ['-', 0, 2, 2, 1], ['A', 0, 4, 9, 4], ['B', 0, 6, 10, 4], ['C', 0, 8, 11, 4], ['Y', 6, 4, 12, 4]], items: parse('TESTOR X1 -20 0\nTESTOR X2 -20 20').concat([[[-20, 0], [3, 0]], [[-20, 2], [3, 1]], [[-20, 20], [4, 0]], [[-20, 22], [4, 1]], [[-20, 4], [9, 5]], [[-20, 6], [10, 5]], [[-14, 4], [-20, 24]], [[-20, 26], [11, 5]], [[-14, 24], [12, 5]]].map((p, i) => ({ id: 'w' + i, t: 'wire', p }))) });
  const items = parse(POWER + 'TESTOR3 X1 -30 0').concat([{ id: 'a', t: 'wire', p: [[-30, 0], [8, 0]] }, { id: 'b', t: 'wire', p: [[-30, 2], [8, 1]] }]), put = [['A', -30, 4], ['B', -30, 6], ['C', -30, 8]];
  for (let s = 0; s < 8; s++) { const b = new Bench(); b.load(items.concat(put.map(([n, x, y], k) => ({ id: 'in' + n, t: 'wire', p: [[x, y], [9 + k, s >> k & 1 ? 0 : 1]] })))); b.run(1e4); eq(+(b.V[b.net(-24, 4)] > 2), +(s > 0), 'inputs ' + s); eq(b.parts.has('X1/X2/U1'), true, 'the inner chip exists'); }
  // damage inside: a chip in there dies at 12 V, and stays dead
  const l = lab(items.map(i => i.id === 'V1' ? { ...i, volts: 12 } : i)); near(l.until(() => l.dead('X1/X1/U1')), 1, 6, 'seconds at 12 V'); delete S.MODULES.TESTOR; delete S.MODULES.TESTOR3;
});

/* ---------- The probe and its improvements: every version at every point ---------- */
const TERMINAL = { high: 'HIGH', low: 'LOW', open: 'FLOATING', mid: 'BETWEEN', fight: 'CONFLICT', slow: 'SLOW CLOCK', fast: 'FAST CLOCK', pulse: 'PULSE', latch: 'LATCH' };
// A supply, the box with the points, a probe; every wire of the probe ends at the terminal named here
function workshop(version, touch = {}, options) {
  const items = [{ id: 'V1', t: 'supply', x: 0, y: 0, volts: 5, on: true }, { id: 'X1', t: 'TestPoints', x: 10, y: 0, r: 0 }, { id: 'X2', t: version, x: 10, y: 30, r: 0 }];
  const w = (a, b) => items.push({ id: 'W' + items.length, t: 'wire', p: [a, b] }), spot = (id, name) => { const it = items.find(i => i.id === id); return legs(it)[S.posts(it).indexOf(name)]; };
  for (const id of ['X1', 'X2']) { w(spot('V1', '+'), spot(id, '+')); w(spot('V1', '-'), spot(id, '-')); }
  for (const tip in touch) w(spot('X2', tip), spot('X1', TERMINAL[touch[tip]]));
  const l = lab(items, options); l.at = name => l.b.V[l.b.net(...spot('X1', TERMINAL[name]))]; l.lamp = k => l.mA('X2/' + S.MODULES[version].lamps[k][0]); return l;
}
// 1 lit, w weak, 0 dark, b goes on and off, h steady to the eye but really switching.  slow: averages over 50 ms, quick: single moments
function light(slow, quick) {
  const all = f => slow.every(f), lit = quick.filter(i => i >= 2.2).length / quick.length;
  return all(i => i < 0.2) ? '0' : slow.some(i => i < 0.2) ? 'b' : lit > 0.3 && lit < 0.7 && Math.max(...slow) < 1.2 * Math.min(...slow) ? 'h' : all(i => i >= 2.2) ? '1' : all(i => i < 2.2) ? 'w' : '?';
}
function reading(version, point) {
  const tips = version === 'Probe1' ? ['RED', 'GREEN'] : ['TIP'], out = [];
  for (const [k, tip] of tips.entries()) {
    const l = workshop(version, point === 'air' ? {} : { [tip]: point }); l.run(400);
    if (version === 'Probe6') { l.flip('X2/P1', 1); l.flip('X2/P1', 0); l.run(300); }
    const n = S.MODULES[version].lamps.length, seen = range(n).map(() => []), quick = range(n).map(() => []), rnd = random(3);
    for (let i = 0; i < 40; i++) { l.run(50); for (let j = 0; j < n; j++) seen[j].push(l.lamp(j)); }
    for (let i = 0; i < 200; i++) { l.run(rnd() * 0.3); l.b.still(); for (let j = 0; j < n; j++) quick[j].push(l.lamp(j)); }
    const s = seen.map((list, j) => light(list, quick[j])); out.push(tips.length > 1 ? s[k] : s.join(''));
  }
  return out.join('');
}
test('Probe: every version at every test point, against the table written beforehand', (ok, eq) => {
  const points = Object.keys(wanted.points), rows = [], wrong = [];
  for (const v in wanted.lamps) { const got = points.map(p => reading(v, p)); points.forEach((p, i) => { if (got[i] !== wanted.lamps[v][i]) wrong.push(`${v} at ${p}: ${got[i]} instead of ${wanted.lamps[v][i]}`); }); rows.push('      ' + v + '  ' + got.map((g, i) => (g + (g === wanted.lamps[v][i] ? '' : '!')).padEnd(8)).join('')); }
  console.log('              ' + points.map(p => p.padEnd(8)).join('') + '\n' + rows.join('\n')); eq(wrong, [], 'not as predicted:');
});
test('Probe: how much each version disturbs what it touches', (ok, eq, near) => {
  const rows = [];
  for (const v in wanted.load) {
    const tip = v === 'Probe1' ? ['RED', 'GREEN'] : ['TIP', 'TIP'], [high, latch, sets] = wanted.load[v];
    const a = workshop(v, { [tip[0]]: 'high' }); a.run(100); const b = workshop(v, { [tip[1]]: 'latch' }); b.run(100); let top = 0; for (let i = 0; i < 20; i++) { b.run(1); top = Math.max(top, b.at('latch')); }
    const set = b.lit('X1/D1'); rows.push(`      ${v}  HIGH ${a.at('high').toFixed(2)} V  latch input ${top.toFixed(2)} V${set ? ', and the latch has set itself' : ''}`);
    console.log(rows.at(-1)); near(a.at('high'), high - 0.15, high + 0.15, v + ' at HIGH'); near(top, latch - 0.1, latch + 0.1, v + ' at the latch'); eq(set, sets, v + ' sets the latch');
  }
});

test('Probe: where each version switches, how weak a hold it accepts, how short a pulse it catches', (ok, eq, near) => {
  // The voltage of the BETWEEN point, from the potentiometer. Expected: 0.8 V and 2.0 V as in the datasheet, within the 5 mV of the comparator and 1 % of the resistors
  const say = [], turnTo = (l, v) => { const items = l.items.map(i => i.id === 'X1' ? { ...i, set: { RV1: { turn: v / 5 } } } : i); l.b.load(items); l.run(200); };
  for (const [v, k, lo, hi, want] of [['Probe3', 0, 0.9, 1.3, 1.1], ['Probe4', 0, 1.8, 2.2, 1.988], ['Probe4', 1, 0.6, 1, 0.813], ['Probe5', 0, 1.8, 2.2, 1.988], ['Probe5', 1, 0.6, 1, 0.813]]) {
    const l = workshop(v, { TIP: 'mid' }, { noise: false }); let a = lo, b = hi; const lit = x => { turnTo(l, x); return l.lamp(k) > 1.5; }, up = lit(hi);
    for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (lit(m) === up) b = m; else a = m; } const at = l.at('mid');
    near(at, want - 0.06, want + 0.06, `${v} lamp ${k}`); say.push(`      ${v}: ${S.MODULES[v].lamps[k][4]} from ${at.toFixed(2)} V ${up ? 'up' : 'down'}`);
  }
  // Held through a resistor: below which resistance does Probe5 still say HIGH or LOW? By hand: its nudge is 1.62 or 3.65 V behind 48.6 kilo-ohms.
  // To ground: LOW while 3.65 R / (R + 48.6) < 0.8, so up to 13.6 kilo-ohms. To +5 V: HIGH while (1.62 R + 5 * 48.6) / (R + 48.6) > 2, always.
  const held = (ohm, rail) => { const l = workshop('Probe5', {}), it = l.items.find(i => i.id === 'X2'), tip = legs(it)[2], v = legs(l.items[0])[rail]; l.b.load(l.items.concat({ id: 'R9', t: 'resistor', ohm, p: [v, tip] })); l.run(300); return S.MODULES.Probe5.lamps.map((x, k) => l.lamp(k) > 1.5 ? x[3] : '').join(''); };
  eq([1000, 10000, 12000].map(r => held(r, 1)), ['L', 'L', 'L'], 'held low'); eq([1000, 10000, 47000].map(r => held(r, 0)), ['H', 'H', 'H'], 'held high'); eq([1e6, 1e7].map(r => held(r, 1)), ['F', 'F'], 'as good as open');
  return say.join('\n');
});
test('Probe: clocks from 1 to 10,000 swings per second, and one single pulse', (ok, eq, near) => {
  const rows = [], names = S.MODULES.Probe6.lamps.map(x => x[3]);
  for (const hz of [1, 5, 50, 140, 155, 500, 3000, 1e4]) {
    const l = workshop('Probe6', { TIP: 'slow' }), items = l.items.map(i => i.id === 'X1' ? { ...i, set: { K1: { hz } } } : i); l.b.load(items); l.run(1000);
    const seen = names.map(() => []); for (let i = 0; i < 40; i++) { l.run(50); names.forEach((_, j) => seen[j].push(l.lamp(j))); }
    const max = seen.map(s => Math.max(...s)); rows.push(`      ${String(hz).padStart(6)} per second: ${names.filter((_, j) => max[j] > 1).join(' ')}`);
    ok(max[0] > 1 && max[1] > 1 && max[4] > 1 && max[5] > 1, `${hz} per second lights H, L, P and M`); if (![140, 155].includes(hz)) ok(max[3] < 1, `${hz} per second is not taken for a floating wire`);
  }
  // One pulse of 30 ns: the memory catches it, and keeps it for a minute
  const l = workshop('Probe6', { TIP: 'pulse' }); l.b.load(l.items.map(i => i.id === 'X1' ? { ...i, set: { K3: { hz: 0.05 } } } : i)); l.run(500); l.flip('X2/P1', 1); l.flip('X2/P1', 0); l.run(500);
  ok(l.lamp(5) < 0.2, 'the memory is empty'); let long = 0, highest = 0; const g = l.part('X1/U3').gates[0], end = l.b.t + 12e9; let rise = 0; while (l.b.t < end) { const was = g.out; l.b.tick(); if (g.out !== was) { if (g.out === 1) rise = l.b.t; else if (rise) { long = l.b.t - rise; break; } } }
  l.b.harvest(); near(long, 20, 40, 'nanoseconds'); l.run(50); ok(l.lamp(4) > 2, 'the pulse lamp flashes'); ok(l.lamp(5) > 2, 'the memory lamp is on'); l.run(300); l.run(50); ok(l.lamp(4) < 0.2, 'the flash is over'); for (let i = 0; i < 10; i++) l.run(1000); ok(l.lamp(5) > 2, 'still remembered');
  rows.push(`      the pulse was ${long.toFixed(0)} ns long`); return rows.join('\n');
});

/* ---------- The 555 ----------
   Expected values from the TI datasheet SLFS022K: table 6-1, chapter 5.5, and t = 0.693 (RA + RB) C, 0.693 RB C, 1.1 R C */
const T555 = POWER + 'NE555 U1 f10\nwire a10 T+10\nwire j10 B-10\n';
test('555: every line of the function table, and RESET before TRIG before THRES', (ok, eq, near) => {
  const go = (l, trig, thres, reset) => { l.b.load(base.map(i => i.id === 'V2' ? { ...i, volts: trig } : i.id === 'V3' ? { ...i, volts: thres } : i.id === 'V4' ? { ...i, volts: reset } : i)); l.run(1); return [+(l.volt('U1.OUT') > 2.5), +(l.volt('U1.DISCH') > 2.5)]; };
  const base = parse(T555.replace('V1 5', 'V1 5\nsupply V2 5\nsupply V3 5\nsupply V4 5') + 'resistor R1 1000 a11 T+11\nwire V2- V1-\nwire V3- V1-\nwire V4- V1-\nwire V2+ j11\nwire V3+ a12\nwire V4+ j13\nresistor R2 100 g13 B-13'), l = lab(base, { noise: false });
  const N = 1.5, P = 2, LO = 3, HI = 3.7;                                        // around 1.67 V and 3.33 V
  eq(go(l, P, HI, 5), [0, 0], 'THRES high'); eq(go(l, P, LO, 5), [0, 0], 'kept low'); eq(go(l, N, LO, 5), [1, 1], 'TRIG low'); eq(go(l, P, LO, 5), [1, 1], 'kept high'); eq(go(l, N, HI, 5), [1, 1], 'TRIG low wins over THRES high');
  eq(go(l, P, HI, 5), [0, 0], 'THRES ends it'); eq(go(l, N, LO, 0.2), [0, 0], 'RESET wins over TRIG'); eq(go(l, P, LO, 5), [0, 0], 'stays off after RESET'); go(l, N, LO, 5); eq(go(l, P, LO, 5), [1, 1], 'on'); eq(go(l, P, LO, 0.2), [0, 0], 'RESET switches off'); eq(go(l, P, LO, 1.1), [0, 0], 'RESET high again, at 1.1 V');
});
test('555: voltages and currents against the datasheet', (ok, eq, near) => {
  const out = (more, volts = 5) => { const l = lab(T555.replace('V1 5', 'V1 ' + volts) + 'wire j13 B+13\n' + more, { noise: false }); l.run(5); l.b.solveAll(); l.b.solveAll(); l.run(5); return l; }, ON = 'wire j11 B-11\nwire a12 T-12\n', OFFX = 'wire j11 B+11\nwire a12 T+12\n';
  let l = out(ON); near(l.volt('U1.CONT'), 3.3, 3.37, 'CONT open'); near(l.mA('V1'), 1.6, 3, 'mA, output high (typ. 2)');
  l = out(ON, 15); near(l.volt('U1.CONT'), 9.9, 10.1, 'CONT open at 15 V'); ok(!l.dead('U1'), '15 V is allowed');
  l = out(ON + 'resistor R1 33 j12 B-12'); near(-l.pin('U1.OUT'), 90, 110, 'mA'); near(l.volt('U1.OUT'), 3.1, 3.5, 'high at 100 mA (typ. 3.3)');
  l = out(OFFX + 'resistor R1 980 j12 B+12'); near(l.pin('U1.OUT'), 4.9, 5.1, 'mA'); near(l.volt('U1.OUT'), 0.07, 0.14, 'low at 5 mA (typ. 0.1)'); near(l.mA('V1') - l.pin('U1.OUT'), 2.4, 4, 'mA, output low (typ. 3)');
  l = out(OFFX + 'resistor R1 606 a11 T+10'); near(l.volt('U1.DISCH'), 0.11, 0.19, 'DISCH at 8 mA (typ. 0.15)');
  l = lab(T555 + ON, { noise: false }); l.run(5); near(l.volt('U1.RESET'), 0.7, 1.1, 'open RESET'); l = lab(T555 + 'wire j13 B-12', { noise: false }); l.run(5); near(-l.pin('U1.RESET'), 0.3, 0.5, 'mA out of RESET at 0 V (typ. 0.4)');
});
const astable = (ra, rb, uf) => T555 + `wire j13 B+13\nresistor RA ${ra} a11 T+11\nresistor RB ${rb} c11 c12\nwire g11 d12\ncap C1 ${uf} a12 T-12`, mono = (r, uf) => T555 + `wire j13 B+13\nresistor RA ${r} a11 T+11\nwire b11 b12\ncap C1 ${uf} a12 T-12\nresistor RT 10000 g11 B+11\nbutton P1 f30\nwire i11 j30\nwire j32 B-33`;
// seconds between the changes of OUT
const edges = (l, n, most = 1e12) => { const g = l.part('U1').gates[0], out = [], end = l.b.t + most; let was = g.out, t = l.b.t; while (out.length < n && l.b.t < end) { l.b.tick(); if (g.out !== was) { out.push([was, (l.b.t - t) / 1e9]); was = g.out; t = l.b.t; } } return out; };
test('555: the times follow the formulas of the datasheet', (ok, eq, near) => {
  const rows = [];
  for (const [ra, rb, uf] of [[10000, 68000, 10], [1000, 10000, 0.1], [100000, 100000, 1], [4700, 1000, 10], [1000, 47000, 0.01]]) {
    const l = lab(astable(ra, rb, uf), { seed: 3 }); l.run(1); const e = edges(l, 8).slice(3), t = on => { const x = e.filter(q => q[0] === on).map(q => q[1]); return x.reduce((a, b) => a + b) / x.length; }, H1 = 0.693 * (ra + rb) * uf / 1e6, d = 0.05 + 11 * 5 / ra, L0 = Math.log((10 / 3 - d) / (5 / 3 - d)) * rb * uf / 1e6;      // DISCH does not reach 0 V: d is what it keeps, 11 ohms and the current through RA
    near(t(1) / H1, 0.97, 1.03, `high, ${ra} ${rb} ${uf}`); near(t(0) / L0, 0.97, 1.03, `low, ${ra} ${rb} ${uf}`); rows.push(`      ${ra} and ${rb} ohms, ${uf} µF: ${(t(1) * 1e3).toPrecision(4)} ms high (formula ${(H1 * 1e3).toPrecision(4)}), ${(t(0) * 1e3).toPrecision(4)} ms low (${(L0 * 1e3).toPrecision(4)})`);
  }
  for (const volts of [5, 9, 15]) for (const [r, uf] of [[100000, 10], [10000, 1]]) { const l = lab(mono(r, uf).replace('V1 5', 'V1 ' + volts), { seed: 5 }); l.run(500); eq(l.part('U1').gates[0].out, 0, 'waits'); l.b.flip('P1', 1); const g = l.part('U1').gates[0]; while (g.out !== 1) l.b.tick(); const t = l.b.t; l.b.run(3e6); l.b.flip('P1', 0); while (g.out !== 0) l.b.tick(); near((l.b.t - t) / 1e9 / (1.1 * r * uf / 1e6), 0.97, 1.03, `pulse at ${volts} V`); }
  return rows.join('\n');
});
test('555: held button, no false starts, noise', (ok, eq, near) => {
  // held down longer than the pulse: OUT stays on until it is let go (THRES counts less than TRIG)
  const l = lab(mono(100000, 10)); l.run(300); l.b.flip('P1', 1); l.run(4000); eq(l.part('U1').gates[0].out, 1, 'still on while pressed'); l.b.flip('P1', 0); l.run(3000); eq(l.part('U1').gates[0].out, 0, 'off some time after letting go');
  let starts = 0; for (let k = 0; k < 20; k++) { const q = lab(mono(100000, 10), { seed: k }); q.run(30000); starts += q.part('U1').gates[0].out === 1; } eq(starts, 0, 'nobody presses: nothing happens in 30 s');
  // without the resistor at TRIG the open pin drifts, and the help names it
  const m = lab(mono(100000, 10).replace(/resistor RT.*\n/, '')); m.run(2000); ok(H.why(m.b).some(f => f.cause.includes('TRIG') && f.cause.includes('10 kΩ')), 'the missing resistor is named: ' + JSON.stringify(H.why(m.b)));
  const r = lab(astable(10000, 68000, 10).replace('wire j13 B+13\n', '')); r.run(2000); ok(H.why(r.b).some(f => f.cause.includes('RESET')), 'an open RESET is named');
  const t = lab(T555.replace('NE555 U1 f10', 'NE555 U1 f10 turned')); t.run(100); ok(H.why(t.b).some(f => f.cause.includes('{U1}') && f.cause.includes('GND (pin 1)')), 'turned round: ' + JSON.stringify(H.why(t.b)));
  const h = lab(T555.replace('V1 5', 'V1 25') + 'wire j13 B+13'); ok(h.until(() => h.dead('U1'), 60) < 60, 'dies at 25 V');
});

/* ---------- Correct circuits ---------- */
test('Correct circuits work: half adder, 2-bit adder, latch', (ok, eq) => {
  let l = lab(mistakes.half('74LS86')); for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { l.flip('S1', a); l.flip('S2', b); eq(l.lit('D1') + 2 * l.lit('D2'), a + b, `${a} + ${b}`); }
  l = lab(mistakes.adder(true)); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { mistakes.sum(l, a, b); eq(mistakes.read(l), a + b, `${a} + ${b}`); }
  l = lab(mistakes.find(m => m.name.startsWith('SR latch')).build); const Q = () => l.volt('U1.2Y') > 2;
  for (const [p, want] of [['P1', 1], ['P2', 0], ['P2', 0], ['P1', 1], ['P1', 1], ['P2', 0]]) { l.flip(p, 1, 30); eq(+Q(), want, 'pressed'); l.flip(p, 0, 30); l.run(500); eq(+Q(), want, 'kept after letting go'); }
});
test('Shortcuts in the simulation agree with solving the whole bench again', (ok, eq, near) => {
  const rnd = random(9); let most = 0;
  for (let k = 0; k < 70; k++) {
    // chips at random, wires at random, right or wrong
    const items = parse(POWER), names = Object.keys(k < 40 ? SHEET : { ...SHEET, ...BLOCKS }); let id = 0;
    for (let c = 0; c < 6; c++) { const x = 8 + 9 * c, t = names[Math.floor(rnd() * names.length)], [vcc, gnd] = [CHIPS[t].vcc, CHIPS[t].gnd].map(k => legs({ t, x, y: 11 })[k]).map(([x, y]) => [x, y < 10 ? 4 : 15]); items.push({ id: 'U' + c, t, x, y: 11, r: rnd() < 0.05 ? 2 : 0 }); if (rnd() < 0.9) items.push({ id: 'w' + ++id, t: 'wire', p: [vcc, [2 + 6 * c, 0]] }); if (rnd() < 0.9) items.push({ id: 'w' + ++id, t: 'wire', p: [gnd, [2 + 6 * c, 19]] }); }
    for (let i = 0; i < 3; i++) items.push({ id: 'S' + i, t: 'switch', x: 12 + 6 * i, y: 5 }, { id: 'w' + ++id, t: 'wire', p: [[12 + 6 * i, 4], [40 + i, 1]] }, { id: 'w' + ++id, t: 'wire', p: [[14 + 6 * i, 4], [44 + i, 0]] });
    for (let i = 0; i < 40; i++) { const p = () => [Math.floor(rnd() * 63), [5, 6, 7, 12, 13, 14][Math.floor(rnd() * 6)]]; items.push(rnd() < 0.8 ? { id: 'w' + ++id, t: 'wire', p: [p(), p()] } : rnd() < 0.5 ? { id: 'R' + ++id, t: 'resistor', ohm: 10 ** (2 + 2 * rnd()), p: [p(), p()] } : { id: 'D' + ++id, t: 'led', p: [p(), p()] }); }
    const b = new Bench({ seed: k, damage: false }); b.load(items);
    for (let i = 0; i < 12; i++) { b.flip('S' + i % 3, rnd() < 0.5); b.run(2e6 + 2e6 * rnd(), 25); const v = Float64Array.from(b.V); b.solveAll(); for (let n = 0; n < v.length; n++) most = Math.max(most, Math.abs(v[n] - b.V[n])); }
  }
  near(most * 1000, 0, 60, 'largest difference in millivolts');
  return `      largest difference ${(most * 1000).toFixed(1)} millivolts`;
});

/* ---------- Speed ----------
   Every chip is a 74LS04 with a ring of three gates and three gates that feed themselves, so nothing ever rests: the hardest case, as all gates change all the time. */
const busy = n => { const items = []; for (let k = 0; k < n; k++) { const board = Math.floor(k / 7), x = 1 + 8 * (k % 7), y = 21 * board, w = (a, b) => items.push({ id: `w${items.length}`, t: 'wire', p: [a, b] });
  if (k % 7 === 0) { items.push({ id: 'B' + board, t: 'board', x: 0, y, n: 63 }, board ? null : { id: 'V1', t: 'supply', x: -6, y: 0, on: true }); w(board ? [62 - 2, y - 3] : [-6, 0], [2, y]); w(board ? [62 - 2, y - 2] : [-6, 3], [2, y + 1]); w([3, y], [3, y + 18]); w([3, y + 1], [3, y + 19]); }
  items.push({ id: 'U' + k, t: '74LS04', x, y: y + 11 }); const rail = c => S.railHole(63, c) ? c : c + 1;
  w([x, y + 4], [rail(x + 1), y]); w([x + 6, y + 15], [rail(x + 5), y + 19]); for (const [a, b] of [[1, 2], [3, 4], [5, 0]]) w([x + a, y + 12], [x + b, y + 13]); for (const [a, b] of [[1, 2], [3, 4], [5, 6]]) w([x + a, y + 6], [x + b, y + 7]); }
  return items.filter(Boolean); };
test('Speed with 10, 50 and 200 chips', (ok, eq, near) => {
  const rows = [10, 50, 200].map(n => {
    const items = busy(n), b = new Bench(); for (let k = 0; k < 5; k++) new Bench().load(items);
    b.load(items); let t = performance.now(); for (let k = 0; k < 10; k++) b.load(items); const wire = (performance.now() - t) / 10;
    b.run(2000); const from = b.changes, at = b.t; t = performance.now(); while (performance.now() - t < 700) b.run(1e9, 8); const s = (performance.now() - t) / 1000, c = b.changes - from;
    ok(b.chips.every(p => p.live), 'all chips have power'); near(c / (b.t - at) / n / 4, 0.095, 0.115, 'changes per nanosecond and gate loop');
    return [n, b.V.length, wire, c / s];
  });
  return rows.map(([n, nets, wire, c]) => `      ${n} chips, ${nets} nets: a change in the wiring takes ${wire.toFixed(1)} ms; ${num(Math.round(c / 1e4) * 1e4)} gate changes per second`).join('\n');
});

/* ---------- Wrong wiring ---------- */
for (const m of mistakes) test('Mistake: ' + m.name, (ok, eq, near) => {
  const all = [], out = []; let miss = null;
  for (let k = 1; k <= (m.tries || 1); k++) { const rows = m.see(lab(m.build, { seed: k }), all); if (k === (m.tries || 1)) out.push(...rows); for (const [what, got, lo, hi] of rows) try { near(+got, lo - 1e-6, hi + 1e-6, what); } catch (e) { miss ||= e; } }
  if (miss) throw Error(miss.message + '\n      ' + out.map(([w, g, lo, hi]) => `${w}: ${+(+g).toFixed(3)} (expected ${lo} to ${hi})`).join('\n      '));
  return '      ' + out.map(([w, g]) => `${w}: ${+(+g).toFixed(2)}`).join('; ') + (m.found ? '\n      (first prediction was wrong, see mistakes.js)' : '');
});

/* ---------- Help: hints, explanations, guided builds ---------- */
test('"Why isn\'t it working?" finds each mistake first or second, and stays quiet about correct circuits', (ok, eq) => {
  let quiet = 0;
  for (const m of mistakes) { const l = lab(m.build); l.b.run(3e8, 300); const w = H.why(l.b); if (m.why) ok(w.slice(0, 2).some(f => m.why.test(f.cause)), `${m.name}: found ${JSON.stringify(w.map(f => f.cause))}`); else { quiet++; eq(w, [], m.name); } ok(w.every(f => f.hint && !/\{/.test(f.hint)), 'a hint names no part'); }
  for (const t of [mistakes.half('74LS86'), mistakes.adder(true), ...H.GUIDES.map(g => g.finished)]) { const l = lab(t); for (let k = 0; k < 4; k++) { l.run(300); eq(H.why(l.b), [], 'correct circuit'); for (const id of l.ids('switch')) l.flip(id, k & 1); } }
  return `      ${mistakes.length - quiet} mistakes found; ${quiet} have no wrong wire (chance, bounce, wrong type of chip) and get no finding`;
});
test('A rail that nothing holds: a bus line is not taken for a missing supply', (ok, eq) => {
  const base = `board B1 0 0 63\nboard B2 0 24 63\n${POWER}74LS04 U1 f10\nwire a10 T+10\nwire j16 B-16\n74LS04 U2 f30\nwire a30 T+30\nwire j36 B-36\n`;
  const rail = more => { const l = lab(base + more, { noise: false }); l.run(1); return H.why(l.b).filter(f => f.hint.startsWith('Follow the rails')).map(f => f.cause); };
  const bus = /^Nothing drives the upper \+ rail of \{B2\} right now.*normal for a bus line/, power = /^The upper \+ rail of \{B2\} is in use, but no wire connects it with the supply\.$/;
  const one = (more, want, what) => { const found = rail(more); ok(found.length === 1 && want.test(found[0]), `${what}: ${JSON.stringify(found)}`); };
  one('wire B2.T+59 j30\nwire B2.T+4 j12', bus, 'two inputs, no output');
  one('LM339 U3 f45\nwire j47 B+47\nwire a47 T-47\nwire j49 B+49\nwire j48 B-48\nwire j46 B2.T+46\nwire B2.T+59 j30', bus, 'an output that lets go');
  eq(rail('wire i10 B-9\nwire i11 B2.T+4\nwire B2.T+59 j30'), [], 'a line that an output drives');
  one('74LS04 U3 f45\nwire a45 B2.T+45\nwire j51 B-51', power, 'VCC of a chip');
  one('74LS04 U3 f45\nwire a45 B2.T+45\nwire j51 B-51\nwire B2.T+59 j30', power, 'VCC of a chip and an input');
  one('resistor R1 330 B2.T+4 a55\nled D1 red b55 b57\nwire a57 T-57\nresistor R2 330 B2.T+10 a60\nled D2 red b60 b62\nwire a62 T-61', power, 'only LEDs');
});
test('Every part and every point can be explained, also inside the probes', (ok, eq) => {
  const good = (list, who) => { ok(list.length, 'nothing to say about ' + who); for (const s of list) ok(typeof s === 'string' && s.length > 5 && !/undefined|NaN|null|Infinity|\[object/.test(s), `${who}: ${s}`); }; let n = 0;
  for (const v of ['Probe1', 'Probe2', 'Probe3', 'Probe4', 'Probe5', 'Probe6']) for (const p of ['high', 'open', 'fast']) {
    const l = workshop(v, { [v === 'Probe1' ? 'RED' : 'TIP']: p }); l.run(300);
    for (const [pre, place] of l.b.places) { const { items } = H.home(l.b, pre + 'x'); for (const it of items) { good(H.explain(l.b, it.id), it.id); n++; } for (const [key, net] of l.b.nets) if (key.startsWith(pre)) good(H.explainNet(l.b, net, pre), key); ok(place, pre); }
    eq(H.why(l.b).map(f => f.cause), [], v + ' at ' + p);
  }
  const l = workshop('Probe4', { TIP: 'mid' }); l.run(100); const text = H.explain(l.b, 'X2').join(' '); ok(text.includes('Lit now: NOT VALID'), text); ok(H.explain(l.b, 'X2/U1').join(' ').includes('lets go'), 'comparator');
  // without supply, and an open collector without its resistor
  const m = workshop('Probe4', { TIP: 'high' }); m.b.load(m.items.filter(i => i.id !== 'W5')); ok(H.why(m.b)[0].cause.includes('{X2}'), 'probe without supply is found');
  const o = lab(`${POWER}LM339 U1 f10\nwire j12 B+12\nwire a12 T-12\nresistor R1 1000 j13 B-13\nresistor R2 1000 j14 B+13\n74LS04 U2 f30\nwire a30 T+30\nwire j36 B-36\nwire g11 g30`, { noise: false }); o.run(5); ok(H.why(o.b).some(f => f.cause.includes('can only pull down')), 'missing pull-up: ' + JSON.stringify(H.why(o.b).map(f => f.cause)));
  return `      ${num(n)} explanations of parts read`;
});
test('DIP switch: each slider joins its own two legs and nothing else, and its place is kept', (ok, eq) => {
  for (const [t, n] of [['dip4', 4], ['dip8', 8]]) for (let bits = 0; bits < 1 << n; bits++) {
    const o = lab([{ id: 'B1', t: 'board', x: 0, y: 0, n: 63 }, { id: 'S1', t, x: 2, y: 11, r: 0, bits }]), p = o.part('S1'); eq([...new Set(p.n)].length, 2 * n, 'every leg in a row of its own');
    eq(p.contacts.map((c, k) => [c.e.a, c.e.b, +c.on]), range(n).map(k => [o.b.net(2 + k, 11), o.b.net(2 + k, 8), bits >> k & 1]), t + ' ' + bits);
  }
  // 1 kilo-ohm to -, a slider to +: on is high, off is low. The other sliders do not matter
  const text = 'supply V1 5\nwire V1+ T+3\nwire V1- T-3\nwire T-60 B-60\n74LS04 U1 f20\nwire a20 T+21\nwire j26 B-27\ndip8 S1 f3 00000000\nwire a5 T+5\nwire g5 g20\nresistor R1 1000 j5 B-5', o = lab(text, { noise: false }), high = () => o.part('U1').ins[0].h;
  o.run(20); eq(!!high(), false, 'off'); o.b.flip('S1', true, 2); o.run(20); eq([!!high(), o.part('S1').pos], [true, 4], 'slider 3 on'); o.b.flip('S1', true, 7); o.b.flip('S1', false, 2); o.run(20); eq([!!high(), o.part('S1').pos], [false, 128], 'off again');
  o.b.load(o.b.items); eq(o.part('S1').pos, 128, 'after reading the wiring again'); ok(H.explain(o.b, 'S1')[0].includes('Slider 8 is on'), H.explain(o.b, 'S1')[0]);
  const free = lab(text.replace(/\nresistor.*/, ''), { noise: false }); free.run(20); ok(H.why(free.b).some(f => f.cause.includes('slider 3 of {S1} is off')), 'an input without its resistor: ' + JSON.stringify(H.why(free.b)));
  const flat = lab([{ id: 'B1', t: 'board', x: 0, y: 0, n: 63 }, { id: 'S1', t: 'dip8', x: 2, y: 7, r: 0, bits: 0 }]); ok(H.why(flat.b).length > 0, 'not across the gap');
  eq(L.check([{ id: 'S1', t: 'dip4', x: 0, y: 0, bits: 255 }, { id: 'S2', t: 'dip8', x: 9, y: 0, bits: 1.5 }]).map(i => i.bits), [15, 0], 'a file cannot bring sliders that are not there');
});
test('Multimeter: volts, ohms and milliamperes, also used wrongly', (ok, eq, near) => {
  const text = `supply V1 5\nwire V1+ T+3\nwire V1- T-3\nresistor R1 330 T+15 a15\nled D1 red c15 c18`, run = (more, mode, p, q, off) => { const items = parse(text + more); if (off) items.find(i => i.t === 'supply').on = false; const b = new Bench({ noise: false }), at = n => parse(`wire ${n} a63`).find(i => i.t === 'wire').p[0]; b.meter = { mode, at: [at(p), at(q)] }; b.load(items); b.run(1e6); return H.gauge(b); };
  near(run('\nwire a18 T-18', 'volt', 'c15', 'c18').value, 1.85, 1.95, 'across the LED'); near(run('\nwire a18 T-18', 'volt', 'c18', 'c15').value, -1.95, -1.85, 'leads swapped');
  near(run('', 'amp', 'a18', 'T-18').value * 1000, 9, 9.8, 'in place of the wire'); near(run('\nwire a18 T-18', 'amp', 'T+21', 'T-21').value, 1.9, 2.3, 'straight across the supply: a short circuit');
  near(run('', 'ohm', 'T+21', 'a15', true).value, 329, 331, 'resistor'); near(run('', 'ohm', 'a30', 'b30', true).value, 0, 0.01, 'same row'); eq(run('', 'ohm', 'a30', 'a31', true).text, 'no connection'); ok(run('\nwire a18 T-18', 'ohm', 'T+21', 'a15').note.includes('Switch the supply off'), 'warns');
});
test('Switches: the position stays when the wiring is read again, also inside a part; a step says what changed', (ok, eq) => {
  const o = lab('supply V1 5\nwire V1+ T+3\nwire V1- T-3\nswitch S1 a30 off\nwire b30 T-31\nwire b32 T+33\nTestPoints X1 0 40'), was = o.items.find(i => i.id === 'S1'); o.flip('S1', true); o.b.flip('X1/P1', true); o.run(20);
  eq(was.on, false, 'the list given to the bench is left alone'); o.b.load(o.b.items); eq([o.part('S1').pos, o.part('X1/P1').pos], [1, 1], 'after reading the wiring again');
  const s = lab(`supply V1 5\nwire V1+ T+3\nwire V1- T-3\n74LS04 U1 f10\nwire a10 T+10\nwire j16 B-16\nwire T-60 B-60\nswitch S1 a30 off\nwire b30 T-31\nwire b32 T+33\nwire b31 g10`, { noise: false }); s.run(5); s.b.flip('S1', true); const seen = []; for (let k = 0; k < 9 && s.b.step(); k++) seen.push(s.b.what.own ? s.b.what.own.id : s.b.what.part.id);
  ok(seen.includes('S1') && seen.includes('U1'), 'the contact, then the gate: ' + seen);
});
/* ---------- Laying things on the bench ---------- */
// Which legs are joined, as text: two circuits with the same text are wired alike. name: turns the ids of a copy back into those of the original.
const wiring = (items, name = i => i) => { const b = new Bench({ noise: false }); b.load(items); return b.on.map(l => l.filter(m => b.parts.has(m.id)).map(m => name(m.id) + '.' + m.leg).sort().join(' ')).filter(Boolean).sort().join('\n'); };
const CIRCUITS = () => [...H.GUIDES.map(g => parse(g.finished)), ...Object.values(PROBES.TEXT).map(parse)];
test('Search in the drawer: any order, numbers with and without letters, no hits in the middle of a word', (ok, eq) => {
  const all = ['74LS04: Six NOT gates (inverters) 74LS04 7404', '74LS32: Four OR gates 7432', 'Resistor 330 Ω', 'Resistor 10 kΩ 10000', 'LED, red', 'Capacitor 0.1 µF', '28C16: Memory (EEPROM): 2,048 bytes', 'Two JK flip-flops'];
  const hits = q => all.map((t, i) => H.finds(q, t) ? i : -1).filter(i => i >= 0);
  for (const [q, want] of [['7404', [0]], ['ls32', [1]], ['LS 04', [0]], ['or', [1]], ['330', [2]], ['330 ohm', [2]], ['10k', [3]], ['10 kΩ', [3]], ['red led', [4]], ['0.1uF', [5]], ['.1 µf', [5]], ['eeprom', [6]], ['2048', [6]], ['flip-flop', [7]], ['flip flop', [7]], ['xyz', []], ['  ', range(8)]]) eq(hits(q), want, 'search for ' + q);
});
test('Layout: wires run straight, end where they should, and keep off each other where they can', (ok, eq, near) => {
  let most = 0, n = 0, on = 0, over = 0;
  for (const items of CIRCUITS()) {
    const t = performance.now(), laid = L.lay(items); most = Math.max(most, performance.now() - t); eq(wiring(laid), wiring(items), 'same connections');
    const runs = new Map(), chips = laid.filter(i => CHIPS[i.t]).map(L.body);
    for (const w of laid.filter(i => i.t === 'wire')) {
      const from = items.find(i => i.id === w.id).p; eq([w.p[0], w.p[w.p.length - 1]], [from[0], from[from.length - 1]], w.id); n++;
      for (let k = 1; k < w.p.length; k++) {
        const [p, q] = [w.p[k - 1], w.p[k]], flat = p[1] === q[1]; ok(flat !== (p[0] === q[0]), `${w.id} is not straight: ${JSON.stringify(w.p)}`); ok([...p, ...q].every(v => Number.isInteger(2 * v)), 'half steps');
        for (let i = Math.min(...(flat ? [p[0], q[0]] : [p[1], q[1]])); i < Math.max(...(flat ? [p[0], q[0]] : [p[1], q[1]])); i += 0.5) { const key = flat ? `-${i},${p[1]}` : `|${p[0]},${i}`; if (runs.has(key)) on++; runs.set(key, 1); const [x, y] = flat ? [i + 0.25, p[1]] : [p[0], i + 0.25]; if (chips.some(c => x > c[0] && x < c[2] && y > c[1] && y < c[3])) over++; }
      }
    }
  }
  const rnd = random(8), some = parse(PROBES.TEXT.Probe6); let slow = 0;
  for (let k = 0; k < 300; k++) { const at = () => [Math.floor(rnd() * 70 - 4), Math.floor(rnd() * 45 - 3)], a = at(), b = at(); if (a + '' === b + '') continue; const t = performance.now(), p = L.route(some, a, b); slow = Math.max(slow, performance.now() - t); eq([p[0], p[p.length - 1]], [a, b]); for (let i = 1; i < p.length; i++) ok(p[i][0] === p[i - 1][0] !== (p[i][1] === p[i - 1][1]), 'straight: ' + JSON.stringify(p)); }
  return `      ${n} wires: ${on / 2} steps on top of another wire, ${over / 2} steps over a chip. The whole of version 6 takes ${most.toFixed(0)} ms, one wire at most ${slow.toFixed(1)} ms.`;
});
test('Layout: moving and turning a board takes everything along and changes no connection', (ok, eq) => {
  for (const items of CIRCUITS()) {
    const same = wiring(items), boards = new Set(items.filter(i => i.t === 'board').map(i => i.id));
    const moved = L.shift(items, boards, 13, -7); eq(wiring(moved), same, 'moved'); const flat = l => l.filter(i => i.t !== 'wire').map(i => i.p ? [i.id, i.p] : [i.id, i.x, i.y, i.r || 0]); eq(flat(L.shift(moved, boards, -13, 7)), flat(items), 'and back');
    let now = items; for (let k = 0; k < 4; k++) { const r = L.rotate(now, boards); eq(r.why, ''); now = r.items; eq(wiring(now), same, `turned ${k + 1} times`); }
    eq(flat(now.filter(i => i.t !== 'supply')), flat(items.filter(i => i.t !== 'supply')), 'four turns are none');
  }
  // one part alone: a chip can only lie across the gap, so its quarter turn becomes a half turn
  const l = parse('supply V1 5\n74LS00 U1 f10\nled D1 red a30 a33'), r = L.rotate(l, new Set(['U1'])); eq(r.items.find(i => i.id === 'U1').r, 2); eq(L.legs, undefined); eq(legs(r.items.find(i => i.id === 'U1')).map(String).sort(), legs(l.find(i => i.id === 'U1')).map(String).sort(), 'the same holes');
});
test('Layout: a block of your own takes the whole breadboard, and works again elsewhere', (ok, eq) => {
  const all = parse(H.GUIDES[3].finished), ids = l => l.map(i => i.id).sort().join(), supply = all.filter(i => i.t === 'wire' && [0, 1].some(e => L.terminals([all.find(q => q.id === 'V1')]).has(legs(i)[e] + ''))).map(i => i.id);
  eq(supply.length, 2, 'two wires come from the supply'); const board = L.block(all, new Set(['B1'])), rest = all.filter(i => i.id !== 'V1' && !supply.includes(i.id));
  eq(ids(board), ids(rest), 'the board brings all that is plugged in, not the supply and its wires'); eq(ids(L.block(all, new Set(['U1']))), ids(rest), 'one part on it is enough'); eq(ids(L.block(all, new Set(['B1', supply[0]]))), ids(rest), 'a chosen wire that would hang in the air stays behind');
  eq(ids(L.block(all, new Set())), ids(all), 'nothing chosen: everything'); eq(ids(L.block(all, new Set(['B1', 'V1']))), ids(all), 'with the supply: everything');
  let bench = parse(H.GUIDES[1].finished); const puts = []; for (let k = 0; k < 8; k++) { const put = L.below(bench, L.check(all)); eq(L.fits(bench, put), '', 'copy ' + (k + 1) + ' has room'); bench = [...bench, ...put]; puts.push(put); }
  eq(new Set(bench.map(i => i.id)).size, bench.length, 'every name is new'); eq(ids(L.below([], all)), ids(all), 'on an empty bench');
  const l = lab([...parse(H.GUIDES[1].finished), ...puts[0]]), led = puts[0].find(i => i.t === 'led').id; let seen = [0, 0]; for (let k = 0; k < 300; k++) { l.run(10); seen[+l.lit(led)]++; } ok(seen[0] > 60 && seen[1] > 60, 'the copy blinks: ' + seen);
});
test('Layout: a box takes the circuit or the whole breadboard, and the circuit works again in other holes', (ok, eq) => {
  const all = parse(H.GUIDES[1].finished), ids = l => l.map(i => i.id).sort().join(), b1 = all.find(i => i.id === 'B1'), rect = (l, t, r, d) => [[l, t], [r, t], [r, d], [l, d]], area = rect(b1.x - 0.5, b1.y - 0.5, b1.x + b1.n - 1, b1.y + 19.5);
  const some = L.boxed(all, area), whole = L.boxed(all, area, true), V1 = all.find(i => i.id === 'V1'), feed = all.filter(i => i.t === 'wire' && legs(i).some(q => L.terminals([V1]).has(q + ''))).map(i => i.id);
  ok(['U1', 'S1', 'S2', 'R1', 'D1'].every(i => some.has(i)) && !some.has('B1') && !some.has('V1'), 'the circuit, not the board: ' + [...some]); eq(ids(all.filter(i => !whole.has(i.id))), ids(all.filter(i => i.id === 'V1' || feed.includes(i.id))), 'the whole board, not the supply');
  eq(L.boxed(all, rect(500, 500, 510, 510)).size, 0, 'nothing there'); eq(L.boxed(all, rect(500, 500, 510, 510), true).size, 0);
  // an uneven shape: round the chip and S2, past S1 which lies between them. Drawn the other way round it takes the same
  const at = id => L.body(all.find(i => i.id === id)), [c, s1, s2] = ['U1', 'S1', 'S2'].map(at), low = s1[3] + 1, shape = [[c[0] - 0.5, c[1] - 0.5], [c[0] - 0.5, c[3] + 0.5], [s2[2] + 0.5, c[3] + 0.5], [s2[2] + 0.5, s2[1] - 0.5], [s2[0] - 0.5, s2[1] - 0.5], [s2[0] - 0.5, low], [c[2] + 0.5, low]];
  for (const [way, p] of [['', shape], ['backwards', [...shape].reverse()]]) { const got = L.boxed(all, p); eq(['U1', 'S1', 'S2'].map(i => got.has(i)), [true, false, true], 'around S1 ' + way); }
  eq(L.boxed(all, rect((c[0] + c[2]) / 2, (c[1] + c[3]) / 2, (c[0] + c[2]) / 2 + 0.2, (c[1] + c[3]) / 2 + 0.2)).has('U1'), true, 'a small shape inside a chip touches it');
  // moved a little wrong, every part finds its holes, and + stays +
  const mine = all.filter(i => some.has(i.id)), rest = all.filter(i => !some.has(i.id)), rails = L.onRail(all, mine), by = (l, u, v) => l.map(i => i.p ? { ...i, p: i.p.map(([x, y]) => [x + u, y + v]) } : { ...i, x: i.x + u, y: i.y + v });
  for (const [u, v] of [[20, 0], [20, 1], [21, -2], [19, 3]]) {
    const off = by(mine, u, v), n = L.nudge(rest, off, rails), put = L.seat(rest, by(off, ...n), rails); eq(L.fits(rest, put), '', 'fits: ' + [u, v]); eq(L.onRail([...rest, ...put], put), rails, 'the same rails: ' + [u, v]);
    const l = lab([...rest, ...put]); l.run(5); for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { l.flip('S1', a); l.flip('S2', b); eq(l.lit('D1'), !!(a || b), 'works after the move'); }
  }
  // saved without the board, checked like a file, and put on another board
  const list = L.check(JSON.parse(JSON.stringify(L.circuit(all, some)))), parts = list.filter(i => i.t !== 'board'); eq([ids(parts), list.length - parts.length], [ids(mine), 1]); eq(L.onRail(list, parts), rails, 'the holes are known again');
  const led = parse('supply V1 5\nled D1 red a30 a33\nwire b30 T+30'), two = led.filter(i => i.id !== 'V1' && i.t !== 'board'), down = L.shift(led, new Set(two.map(i => i.id)), 0, 1), w = down.find(i => i.t === 'wire'); eq(L.onRail(down, [w]), L.onRail(led, [led.find(i => i.t === 'wire')]), 'one row further down, + is still +');
});
test('Layout: a copy is wired like the original', (ok, eq) => {
  for (const items of CIRCUITS()) {
    const two = L.copy(items, items, 0, 60), back = new Map(two.map((t, k) => [t.id, items[k].id])); eq(new Set([...items, ...two].map(i => i.id)).size, 2 * items.length, 'new names'); eq(wiring(two, id => back.get(id)), wiring(items)); eq(wiring([...items, ...two], id => back.get(id) || id).split('\n').length, 2 * wiring(items).split('\n').length, 'and not joined with it');
  }
  // only the parts are chosen: their wires come along, and so do their supply wires
  const all = parse(H.GUIDES[1].finished), pick = L.withWiring(all, new Set(['U1', 'S1', 'S2', 'R1', 'D1'])), out = all.filter(i => !pick.has(i.id)).map(i => i.id); eq(out, ['B1', 'V1', 'W1', 'W2', 'W3', 'W4'], 'left behind');
  const chosen = all.filter(i => pick.has(i.id)), twin = L.seat(all, L.copy(all, chosen, 28, 0), L.onRail(all, chosen)); eq(L.fits(all, twin), '', 'fits beside the original');
  const l = lab([...all, ...twin]); l.run(5); const [s1, s2, d] = [twin.filter(i => i.t === 'switch')[0].id, twin.filter(i => i.t === 'switch')[1].id, twin.find(i => i.t === 'led').id];
  for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { l.flip(s1, a); l.flip(s2, b); eq([l.lit(d), l.lit('D1')], [!!(a || b), false], 'the copy works by itself'); }
  // where a copy goes: a place with rows of its own, although there is room nearer. On a full board it says so
  const pot = parse(POWER + 'pot RV1 1000 b20 0.5\nwire a20 T-19\nwire a22 T+22\nled D1 red d26 d28\nwire a28 T-28'), some = pot.filter(i => L.withWiring(pot, new Set(['RV1'])).has(i.id)), put = L.beside(pot, some, L.onRail(pot, some));
  const rows = list => new Set(list.flatMap(i => i.t === 'board' ? [] : legs(i)).map(([x, y]) => strip(pot[0], x, y)).filter(k => k && !/:r/.test(k))); eq([some.length, put.own], [3, true]); eq([...rows(put.twin)].filter(k => rows(pot).has(k)), [], 'no shared row'); eq(L.fits(pot, put.twin), '');
  const full = [...pot, ...range(63).flatMap(c => [[c, 7], [c, 14]].filter(([x, y]) => !rows(pot).has(strip(pot[0], x, y))).map(p => ({ id: 'F' + p, t: 'wire', p: [p, [p[0], p[1] + 1]] })))]; const tight = L.beside(full, some, L.onRail(full, some)); eq(tight.own, false, 'every row is in use'); ok(legs(tight.twin[0]).every(q => strip(pot[0], ...q)), 'but it does not end up on the table');
});
test('Layout: what fits and what does not', (ok, eq) => {
  const l = parse('supply V1 5\n74LS00 U1 f10\nwire a10 T+10'), u = l.find(i => i.id === 'U1'), at = (x, y, r = 0) => L.fits(l, [{ ...u, id: 'U9', x, y, r }]);
  eq(at(20, 11), ''); eq(at(20, 40), '', 'on the table'); ok(at(12, 11).includes('already'), 'hole taken'); ok(at(60, 11).includes('do not fit'), 'over the edge'); ok(at(20, 9).includes('do not fit'), 'in the gap'); eq(at(30, 8), '', 'not across the gap is allowed: ' + at(30, 8));
  ok(L.fits(l, [{ id: 'B2', t: 'board', x: 30, y: 5, n: 63 }]).includes('on top')); eq(L.fits(l, [{ id: 'B2', t: 'board', x: 64, y: 0, n: 63 }]), ''); eq(L.fits(l, [{ id: 'B2', t: 'board', x: 0, y: 21, n: 63 }]), '');
  eq(L.free(l, 9, 4), [9, 5], 'the next free hole of the row'); eq(L.free(l, 20, 6), [20, 6]); eq(L.free(l, 200, 6), [200, 6], 'the table is always free'); const full = parse('led D1 red a20 b20\nled D2 red c20 d20\nled D3 red e20 a25'); eq(L.free(full, 19, 5), null, 'full row');
});
test('Layout: nothing hangs on a board where it has no hole', (ok, eq) => {
  // A wire that ends in a gap of a rail looks plugged in and touches nothing
  const l = parse('supply V1 5\n74LS00 U1 f10\nresistor R1 330 a13 T+13\nwire a17 T-17'), gap = [13, 1], id = i => l.find(q => q.id === i), at = L.boardsOf(l);
  eq(L.hole(at, ...gap), null, 'column 14 of a rail has no hole'); eq(L.free(l, ...gap)[1], 1, 'an end meant for the gap stays on the rail'); ok(L.hole(at, ...L.free(l, ...gap))); eq(L.free(l, 13, -3), [13, -3], 'beside the board lies the table');
  ok(L.fits(l, [{ id: 'W9', t: 'wire', p: [[30, 4], gap] }]).includes('no hole')); ok(L.fits(l, [{ id: 'R9', t: 'resistor', ohm: 1, p: [[30, 8], [30, 10]] }]).includes('do not fit'), 'a leg in the middle gap'); eq(L.fits(l, [{ id: 'W9', t: 'wire', p: [[30, 4], [30, -3]] }]), '', 'a loose end on the table is allowed');
  for (const n of [30, 63]) for (const r of [0, 1, 2, 3]) { const b = [{ id: 'B1', t: 'board', x: 5, y: 7, n, r }], [x0, y0, x1, y1] = L.body(b[0]); let bad = 0; for (let x = Math.ceil(x0 + 0.1); x < x1; x++) for (let y = Math.ceil(y0 + 0.1); y < y1; y++) if (!L.hole(b, ...L.free(b, x, y))) bad++; eq(bad, 0, `points without a hole, board of ${n}, turned ${r}`); }
  for (let d = 1; d < 12; d++) for (const i of ['R1', 'W1']) { const n = L.shift(l, new Set([i]), d, 0).find(q => q.id === i), e = L.last(n); eq([n.p[0][0] - id(i).p[0][0], /:r[01]$/.test(L.hole(at, ...e)), Math.abs(e[0] - n.p[0][0]) <= 1], [d, true, true], `${i} moved ${d} to the right keeps its rail`); }
  const r1 = list => list.find(q => q.id === 'R1').p; let step = l; for (let k = 0; k < 12; k++) step = L.shift(step, new Set(['R1']), 1, 0);
  eq(r1(step), r1(L.shift(l, new Set(['R1']), 12, 0)), 'twelve small steps lead across the gaps like one large one');
});
test('Layout: what is dropped nearly right finds its holes, and boards click together', (ok, eq) => {
  const l = parse('supply V1 5\n74LS00 U1 f10'), at = (t, x, y, more) => L.nudge(l, [{ id: 'Z9', t, x, y, r: 0, ...more }]);
  for (const [y, d] of [[9, 2], [10, 1], [11, 0], [12, -1], [13, -2]]) eq(at('74LS04', 30, y), [0, d], 'a chip looks for the gap from row ' + y);
  eq(at('74LS04', 30, 14), [0, 0], 'rows f and i: it fits there, wrong as it may be, so it stays'); eq(at('74LS04', 11, 12)[0] !== 0, false, 'too far from a free place'); eq(at('74LS04', 57, 11), [-1, 0], 'at the right edge'); eq(at('74LS04', 30, 40), [0, 0], 'on the table');
  eq(at('switch', 30, 9), [0, -1]); eq(at('button', 30, 10), [0, 1]); eq(at('board', 62, 1, { n: 63 }), [2, -1], 'beside the first board'); eq(at('board', 2, 23, { n: 30 }), [-2, -2], 'below it'); eq(at('board', 30, 40, { n: 30 }), [0, 0], 'far away'); eq(at('board', 40, 5, { n: 30 }), [0, 0], 'on top of it: not moved, and refused');
  ok(L.fits(l, [{ id: 'V2', t: 'supply', x: 10, y: 5, volts: 5 }]).includes('{B1} is in the way'), 'a supply on a board'); ok(L.fits(l, [{ id: 'B2', t: 'board', x: -40, y: 0, n: 30 }]).includes('{V1} is in the way'), 'a board on a supply'); eq(L.fits(l, [{ id: 'V2', t: 'supply', x: -6, y: 12, volts: 5 }]), '');
});
test('Layout: no wire runs over a terminal where it does not end', (ok, eq) => {
  // The probe tip on LATCH must not look as if it touched CONFLICT as well, and the other way round
  const l = [{ id: 'X1', t: 'TestPoints', x: 0, y: 0, r: 0 }, { id: 'X2', t: 'Probe6', x: 0, y: 18, r: 0 }], out = S.MODULES.TestPoints.posts, all = [...L.terminals(l).keys()].map(k => k.split(',').map(Number)), tip = legs(l[1])[2]; let n = 0;
  for (const p of out.filter(p => p[0].length > 1)) { const way = L.route(l, tip, [p[1], p[2]]); for (let k = 1; k < way.length; k++) { const [a, b] = [way[k - 1], way[k]]; for (const [x, y] of all) if (!(x === tip[0] && y === tip[1]) && !(x === p[1] && y === p[2]) && x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) && y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1])) n++; } }
  eq(n, 0, 'terminals under a wire that goes elsewhere');
});
test('Layout: a part can be unpacked on the bench and works as before', (ok, eq, near) => {
  const l = [...parse('supply V1 5')].filter(i => i.t !== 'board'), x = { id: 'X1', t: 'TestPoints', x: 10, y: 0, r: 0, set: { RV1: { turn: 0.6 } } }, out = L.unpack(l, x), b = new Bench({ noise: false });
  const post = name => S.MODULES.TestPoints.posts.find(p => p[0] === name), wire = (id, a, p) => ({ id, t: 'wire', p: [a, [10 + p[3], p[4]]] }), items = [...l, ...out, wire('W900', legs(l[0])[0], post('+')), wire('W901', legs(l[0])[1], post('-'))]; b.load(items); b.run(1e6);
  near(b.volts(b.net(10 + post('BETWEEN')[3], post('BETWEEN')[4])), 2.7, 3.05, 'its own knob position'); near(b.volts(b.net(10 + post('LOW')[3], post('LOW')[4])), -0.01, 0.3, 'low');
});
test('28C16: it is wider than the others, it keeps its bytes when saved and copied, and they can be typed in', (ok, eq) => {
  const items = parse(POWER + '28C16 U1 g10\n28C16 U2 g30 turned'), [one, two] = items.slice(-2), row = it => legs(it).map(q => strip(items[0], ...q)).join(' ');
  eq(row(one), [...range(12).map(k => `B1:${9 + k}f`), ...range(12).map(k => `B1:${20 - k}a`)].join(' '), 'pins 1 to 12 in the lower half, 13 to 24 in the upper half'); eq(row(two), [...range(12).map(k => `B1:${40 - k}a`), ...range(12).map(k => `B1:${29 + k}f`)].join(' '), 'turned');
  eq(L.body(one), [8.5, 6.25, 20.5, 11.75], 'the body between the pins'); eq(L.fits(items.slice(0, 1), [{ ...one, y: 10 }]), 'The legs do not fit into the holes here.', 'not with pins in the gap'); eq(L.nudge(items.slice(0, 1), [{ ...one, y: 10 }])[1] !== 0, true, 'it looks for a place across the gap');
  const full = { ...one, data: { 0: 0x7e, 1: 0x30, 2047: 0 } }, back = L.check(JSON.parse(JSON.stringify([full])))[0]; eq(back.data, full.data, 'saved and opened');
  eq(L.check([{ ...one, data: { 5: 300, 6: 1.5, 7: 'x', 8: 255, 2048: 1, '-1': 1, q: 1, 9: 9 } }])[0].data, { 9: 9 }, 'only real bytes at real addresses'); eq(L.check([{ ...one, data: 'evil' }])[0].data, {}, 'no text'); eq(L.check([{ id: 'U1', t: '74LS00', x: 0, y: 0, data: { 1: 1 } }])[0].data, undefined, 'other chips have no bytes');
  const [copy] = L.copy([full], [full], 0, 20); copy.data[0] = 1; eq(full.data[0], 0x7e, 'a copy has bytes of its own');
  eq(L.dump(full.data, 2048), '000: 7e 30' + ' ff'.repeat(14) + '\n7f0:' + ' ff'.repeat(15) + ' 00', 'as text'); eq(L.undump(L.dump(full.data, 2048), 2048), full.data, 'and back'); eq(L.undump('7E 30\n 6d\n10: 5', 2048), { 0: 0x7e, 1: 0x30, 2: 0x6d, 16: 5 }, 'typed without addresses'); eq([L.dump({}, 2048), L.undump(' ', 2048)], ['', {}], 'empty');
  for (const [text, why] of [['7g', 'not a byte'], ['123', 'not a byte'], ['7ff: 1 2', 'last address is 7ff'], ['0x12', 'not a byte']]) { let m = ''; try { L.undump(text, 2048); } catch (e) { m = e.message; } ok(m.includes(why), text + ': ' + m); }
});
test('Every new chip can be explained in words', (ok, eq) => {
  for (const name in BLOCKS) {
    const c = CHIPS[name], t = rig(name, c.vcc + 1, c.gnd + 1), outs = c.gates.map(g => g.out);
    outs.forEach((p, k) => { const [x, y] = legs(t.it)[p]; t.base.push({ id: 'W' + k, t: 'wire', p: [[x, y < 10 ? 5 : 14], [35 + k, 5]] }); });       // each output to a row of its own
    t(c.ins.filter(q => !outs.includes(q[0])).map(([p]) => p + 1 + 'L').join(' '));
    const say = H.explain(t.b, 'U1').join(' '); ok(say.length > 60 && !/undefined|NaN|null|\[object/.test(say), name + ': ' + say); if (process.argv[3]) console.log(name + ': ' + say); }
});
test('Files: what was saved can be opened, anything odd is refused or left out', (ok, eq) => {
  for (const items of CIRCUITS()) eq(wiring(L.check(JSON.parse(JSON.stringify(items)))), wiring(items));
  const no = (l, why) => { let e; try { L.check(l); } catch (x) { e = x.message; } ok(e && e.length < 90, why + ' should be refused, got ' + e); };
  const led = { id: 'D1', t: 'led', p: [[0, 0], [1, 0]] }; no({}, 'no list'); no([null], 'nothing'); no([{ ...led, id: 'x"><img>' }], 'odd name'); no([led, led], 'twice the same name'); no([{ ...led, t: 'constructor' }], 'odd type'); no([{ ...led, t: '__proto__' }], 'odd type'); no([{ ...led, p: [[0, 0], [NaN, 1]] }], 'no number'); no([{ ...led, p: [[0, 0], [1e9, 1]] }], 'too far'); no([{ id: 'U1', t: '74LS00', x: '5', y: 1 }], 'text for a number'); no(Array.from({ length: 50001 }, (_, i) => ({ ...led, id: 'D' + i })), 'too many');
  const [r] = L.check([{ id: 'R1', t: 'resistor', p: [[0, 0], [1, 0]], ohm: -5, evil: 1, color: 'url(x)' }]); eq(r, { id: 'R1', t: 'resistor', p: [[0, 0], [1, 0]], ohm: 1000 }, 'unknown fields are dropped, impossible values replaced');
  const big = parse('supply V1 0\nresistor R1 1000000 a1 a5\nresistor R2 4700000 b1 b5\npot RV1 2200000 c10 0.3\nCLOCK K1 a20 2000000'); eq(L.check(JSON.parse(JSON.stringify(big))).map(i => [i.id, i.volts, i.ohm, i.turn, i.hz]), big.map(i => [i.id, i.volts, i.ohm, i.turn, i.hz]), 'megohms, megahertz and a supply turned down to 0 V come back as they were');
});
test('Guided builds: the finished circuit passes, wrong ones do not', (ok, eq) => {
  const rows = [], wrong = {
    led: [['no resistor', t => t.replace(/resistor.*/, 'wire T+15 a15')], ['LED reversed', t => t.replace('c15 c18', 'c18 c15')], ['100 kilo-ohms', t => t.replace('330', '100000')], ['22 ohms', t => t.replace('330', '22')], ['no way back', t => t.replace('wire a18 T-18 black', '')]],
    or: [['74LS08 instead', t => t.replace('74LS32', '74LS08')], ['74LS86 instead', t => t.replace('74LS32', '74LS86')], ['one input open', t => t.replace('wire e29 g11 blue', '')], ['no ground', t => t.replace('wire j16 B-16 black', '')], ['LED from an input', t => t.replace('h12 h18', 'h11 h18')], ['LED reversed', t => t.replace('g18 g20', 'g20 g18')], ['no supply', t => t.replace('wire a10 T+10 red', '')]],
    latch: [['one feedback wire missing', t => t.replace('wire g10 g15 yellow', '')], ['wired like a 74LS32', t => t.replace('74LS02', '74LS32')], ['no ground', t => t.replace('wire j16 B-17 black', '')], ['pull-down missing', t => t.replace('resistor R1 1000 g12 B-12', '')], ['pull-downs of 10 kilo-ohms', t => t.replace(/ 1000 /g, ' 10000 ')], ['only an LED and a button', t => t.replace('74LS02 U1 f10', '').replace('wire h38 h14', 'wire h38 h13')]],
    blink: [['TRIG not joined', t => t.replace('wire g11 d12 blue', '')], ['no capacitor', t => t.replace('cap C1 10 d22 d25', '')], ['RESET on ground', t => t.replace('wire j13 B+13 red', 'wire j13 B-13 red')], ['R1 and R2 of 100 ohms', t => t.replace('10000', '100').replace('68000', '100').replace('C1 10', 'C1 1')], ['no ground', t => t.replace('wire j10 B-10 black', '')], ['LED reversed', t => t.replace('g18 g20', 'g20 g18')], ['a clock module instead', t => t.replace('NE555 U1 f10', 'CLOCK K1 f10 1')], ['the pulse circuit', () => H.GUIDES[4].finished]],
    pulse: [['TRIG not held high', t => t.replace('resistor R2 10000 j11 B+11', 'resistor R2 1000 j11 B-11')], ['DISCH not joined with THRES', t => t.replace('wire d11 d12 yellow', '')], ['no capacitor', t => t.replace('cap C1 10 c17 c20', '')], ['no R1', t => t.replace('resistor R1 100000 T+17 b17', '')], ['button to +', t => t.replace('wire j32 B-33 black', 'wire j32 B+33 black')], ['no button', t => t.replace('button P1 f30', '')], ['the blinking circuit', () => H.GUIDES[3].finished], ['the latch', () => H.GUIDES[2].finished]],
  };
  for (const g of H.GUIDES) {
    const r = g.check(parse(g.finished)); ok(r.ok, `${g.id}: ${r.text}`); rows.push(`      ${g.title}: ${r.text}`);
    for (const [what, change] of wrong[g.id]) { const t = change(g.finished); ok(t !== g.finished, 'the change is a change: ' + what); const q = g.check(parse(t)); ok(!q.ok, `${g.id} with ${what} should fail`); rows.push(`        ${what}: ${q.text}${q.table?.table ? ' ' + q.table.table.map(x => x.got ?? '?').join('') : ''}`); }
    ok(!g.check([]).ok && !g.check(parse('supply V1 5')).ok, g.id + ' fails on an empty bench');
  }
  return rows.join('\n').replace(/[{}]/g, '');
});

console.log(failed ? `\n${failed} failed.` : '\nAll passed.');
process.exitCode = failed ? 1 : 0;
