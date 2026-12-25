'use strict';
/* node test.js        every check behind the page. Exits with code 1 if anything fails. */
const E = require('./src/engine.js');
const { range, num, Sim, Computer } = E;
let failed = 0;
const results = [];
function test(name, fn) {
  const t = Date.now();
  let n = 0;
  const ok = (cond, msg) => { n++; if (!cond) throw Error(msg || 'check failed'); };
  const eq = (got, want, msg) => ok(JSON.stringify(got) === JSON.stringify(want), `${msg || ''} got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
  try { fn(ok, eq); results.push(`ok    ${name}  (${n.toLocaleString('en')} checks, ${Date.now() - t} ms)`); }
  catch (e) { failed++; results.push(`FAIL  ${name}: ${e.message}`); }
}
// small repeatable random numbers
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ---------- gates ---------- */
test('Truth table of every gate', (ok, eq) => {
  const truth = { NOT: [1, 0], BUF: [0, 1], AND: [0, 0, 0, 1], OR: [0, 1, 1, 1], NOR: [1, 0, 0, 0], XOR: [0, 1, 1, 0] };
  for (const op in truth) {
    const n = Math.log2(truth[op].length), S = new Sim(), ins = range(n).map(i => S.net('i' + i));
    S.gate(op, 'o', ins); S.power();
    truth[op].forEach((want, row) => { ins.forEach((x, i) => S.put(x, row >> i & 1)); S.settle(); eq(S.get('o'), want, `${op} row ${row}`); });
  }
  for (const op of ['AND', 'OR', 'NOR']) for (const n of [3, 4, 8]) {       // the wider gates the computer uses
    const S = new Sim(), ins = range(n).map(i => S.net('i' + i));
    S.gate(op, 'o', ins); S.power();
    for (let row = 0; row < 1 << n; row++) {
      ins.forEach((x, i) => S.put(x, row >> i & 1)); S.settle();
      eq(S.get('o'), +(op === 'AND' ? row === (1 << n) - 1 : op === 'OR' ? row !== 0 : row === 0), `${op}${n} row ${row}`);
    }
  }
});
test('Shared bus line: nobody, one, agreeing and fighting drivers', (ok, eq) => {
  const S = new Sim(), [e1, d1, e2, d2] = ['e1', 'd1', 'e2', 'd2'].map(n => S.net(n));
  S.gate('BUS', 'l', [e1, d1, e2, d2]); S.power();
  for (let r = 0; r < 16; r++) {
    [e1, d1, e2, d2].forEach((n, i) => S.put(n, r >> i & 1)); S.settle();
    const on = [[r & 1, r >> 1 & 1], [r >> 2 & 1, r >> 3 & 1]].filter(x => x[0]).map(x => x[1]);
    const want = !on.length ? 'z' : on.every(x => x) ? '1' : on.some(x => x) ? 'x' : '0';
    eq(S.bus('l'), want, 'row ' + r); eq(S.get('l'), +(want === '1'), 'value row ' + r);
  }
});

/* ---------- the computer against two separately written models ---------- */
// Model 1: module level, half a clock at a time. Written as plain numbers, not from the engine's signal table.
class Fast {
  constructor(ram) { Object.assign(this, { pc: 0, mar: 0, ir: 0, a: 0, b: 0, out: 0, c: 0, z: 0, t: 0, clk: 0, osc: 0, ram: ram.slice() }); }
  word() {
    const o = this.ir >> 4, t = this.t, w = {};
    const s = x => { for (const k of x.split(' ')) w[k] = 1; };
    if (t === 0) s('po mi'); else if (t === 1) s('ro ii pi');
    else switch (o) {
      case 0: if (t === 2) s('end'); break;
      case 1: s(t === 2 ? 'io mi' : t === 3 ? 'ro ai end' : 'x'); break;
      case 2: case 3: s(t === 2 ? 'io mi' : t === 3 ? 'ro bi' : 'eo ai fi end'); if (o === 3 && t === 4) w.su = 1; break;
      case 4: s(t === 2 ? 'io mi' : t === 3 ? 'ao ri end' : 'x'); break;
      case 5: if (t === 2) s('io ai end'); break;
      case 6: if (t === 2) s('io j end'); break;
      case 7: if (t === 2) s(this.c ? 'io j end' : 'end'); break;
      case 8: if (t === 2) s(this.z ? 'io j end' : 'end'); break;
      case 14: if (t === 2) s('ao oi end'); break;
      case 15: if (t === 2) s('hlt'); break;
    }
    return w;
  }
  bus(w) {
    if (w.po) return this.pc; if (w.ro) return this.ram[this.mar]; if (w.io) return this.ir & 15;
    if (w.ao) return this.a; if (w.eo) return (w.su ? this.a - this.b : this.a + this.b) & 255; return 0;
  }
  half() {
    const w = this.word();
    this.osc ^= 1;
    if (w.hlt) return;
    this.clk = this.osc;
    if (this.clk) {
      const v = this.bus(w), full = w.su ? this.a - this.b : this.a + this.b;
      if (w.fi) { this.c = w.su ? +(this.a >= this.b) : +(full > 255); this.z = +((full & 255) === 0); }
      if (w.mi) this.mar = v & 15; if (w.ri) this.ram[this.mar] = v; if (w.ii) this.ir = v;
      if (w.ai) this.a = v; if (w.bi) this.b = v; if (w.oi) this.out = v;
      if (w.pi) this.pc = this.pc + 1 & 15; if (w.j) this.pc = v & 15;
    } else this.t = w.end ? 0 : (this.t + 1) % 5;
  }
  state() { return { PC: this.pc, MAR: this.mar, IR: this.ir, A: this.a, B: this.b, OUT: this.out, F: this.c | this.z << 1, step: this.t, ram: this.ram.slice() }; }
}
// Model 2: whole instructions only, straight from their meaning.
function runMeaning(ram, steps) {
  const m = ram.slice(); let pc = 0, a = 0, out = 0, c = 0, z = 0, n = 0; const shown = [];
  while (n++ < steps) {
    const i = m[pc], x = i & 15; pc = pc + 1 & 15;
    switch (i >> 4) {
      case 1: a = m[x]; break;
      case 2: { const r = a + m[x]; c = +(r > 255); a = r & 255; z = +(a === 0); break; }
      case 3: { const r = a - m[x]; c = +(r >= 0); a = r & 255; z = +(a === 0); break; }
      case 4: m[x] = a; break;
      case 5: a = x; break;
      case 6: pc = x; break;
      case 7: if (c) pc = x; break;
      case 8: if (z) pc = x; break;
      case 14: out = a; shown.push(a); break;
      case 15: return { pc, a, out, c, z, m, shown, halted: true, n };
    }
  }
  return { pc, a, out, c, z, m, shown, halted: false, n };
}
const c = new Computer();
const start = bytes => c.load(bytes).reset();
// run whole instructions on the gates; returns what the display showed
function runGates(bytes, instructions) {
  start(bytes);
  const shown = []; let n = 0;
  while (n < instructions && !c.halted) {
    do { c.tick(); if (c.halted) break; } while (c.step !== 0);
    if (c.halted) break;
    if (c.read('IR') >> 4 === 14) shown.push(c.read('OUT'));
    n++;
  }
  return shown;
}

test('Every instruction does what it means, on real gates', (ok, eq) => {
  const r = rng(1);
  for (const { name, code } of E.ISA) for (let k = 0; k < 60; k++) {
    // LDA 14, ADD 15 first, so A, B and the flags hold something real; then the instruction under test
    const x = k % 16, ram = range(16).map(() => r() * 256 | 0);
    if (k % 6 === 0) { ram[14] = r() * 256 | 0; ram[15] = 256 - ram[14] & 255; }  // makes the sum 0
    ram[0] = 0x1E; ram[1] = 0x2F; ram[2] = code << 4 | x;
    const want = runMeaning(ram, 3);
    runGates(ram, 3);
    const s = c.state();
    eq([s.A, s.OUT, s.F, s.ram, c.halted], [want.a, want.out, want.c | want.z << 1, want.m, want.halted], `${name} ${x}`);
    if (name !== 'HLT') eq(s.PC, want.pc, `${name} ${x} program counter`);
  }
});
test('Random programs: gates and the fast model agree after every half tick', (ok, eq) => {
  const r = rng(7);
  for (let p = 0; p < 400; p++) {
    const ram = range(16).map(() => p % 2 ? r() * 256 | 0 : E.ISA[r() * E.ISA.length | 0].code << 4 | r() * 16);
    start(ram); const f = new Fast(ram);
    for (let k = 0; k < 160; k++) {
      c.half(); f.half();
      eq(c.state(), f.state(), `program ${p}, half tick ${k}`);
      if (!c.halted) eq(c.read('BUS'), f.bus(f.word()), `program ${p}, half tick ${k}, bus`);
      ok(!c.sim.unstable && range(8).every(i => c.sim.bus('bus.' + i) !== 'x'), 'bus conflict or unstable');
    }
  }
});
test('Random programs: gates and the plain meaning of the instructions agree', (ok, eq) => {
  const r = rng(99);
  for (let p = 0; p < 300; p++) {
    const ram = range(16).map(() => E.ISA[r() * E.ISA.length | 0].code << 4 | r() * 16);
    const n = 1 + (r() * 40 | 0), want = runMeaning(ram, n), shown = runGates(ram, n), s = c.state();
    eq([shown, s.A, s.F, s.ram], [want.shown, want.a, want.c | want.z << 1, want.m], 'program ' + p);
  }
});
test('Example programs show the expected numbers', (ok, eq) => {
  const want = {
    add: [42], multiply: [42],
    fibonacci: [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233],
    count: [...range(256), ...range(256).reverse(), ...range(256)],
  };
  for (const key in E.PROGRAMS) {
    const p = E.assemble(E.PROGRAMS[key].text);
    eq(p.errors, [], key);
    const shown = runGates(p.bytes, 4000);
    eq(shown.slice(0, want[key].length), want[key], key);
    if (key !== 'count') { ok(c.halted, key + ' should halt'); eq(shown.length, want[key].length, key); }
  }
  const mul = E.assemble(E.PROGRAMS.multiply.text).bytes;
  for (const [x, y] of [[3, 5], [1, 1], [15, 17], [12, 12], [0, 9], [50, 6]]) { const b = mul.slice(); b[12] = x; b[13] = y; eq(runGates(b, 4000), [x * y & 255], `${x} x ${y}`); }
});
test('Halt stops the clock, Reset clears registers and keeps RAM', (ok, eq) => {
  const p = E.assemble(E.PROGRAMS.multiply.text).bytes;
  runGates(p, 4000);
  const before = c.state(); for (let i = 0; i < 20; i++) c.half();
  eq(c.state(), before, 'after halt'); eq(c.peek(14), 42, 'stored product');
  c.reset(); const s = c.state();
  eq([s.PC, s.MAR, s.IR, s.A, s.B, s.OUT, s.F, s.step], [0, 0, 0, 0, 0, 0, 0, 0]); eq(s.ram, before.ram);
});

/* ---------- assembler ---------- */
test('Assembler: good input and clear errors', (ok, eq) => {
  eq(E.assemble('lda 14\nADD 0xF ; note\nout\nhlt\n14: 28\n15: 0b1110').bytes, [0x1E, 0x2F, 0xE0, 0xF0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 28, 14]);
  eq(E.assemble('a: JMP a\n-1').bytes.slice(0, 2), [0x60, 255]);
  const bad = {
    'LDX 3': 'Did you mean LDA', 'MOV 3': 'not an instruction', 'LDA': 'needs an address', 'OUT 3': 'stands alone', 'LDI 28': 'store it in RAM and use LDA',
    'LDA 16': 'does not fit', 'JMP nowhere': 'no label "nowhere"', '300': 'does not fit in one byte', 'x: 1\nx: 2': 'already used on line 1', 'add: 1': 'is an instruction',
    '16: 3': 'does not exist', '4: 1\n3: 1': 'must go up', 'LDA 1 2': 'takes one address', '12 13': 'one number', '9x: 2': 'cannot be a label',
  };
  for (const src in bad) { const e = E.assemble(src).errors; ok(e.length === 1 && e[0].msg.includes(bad[src]), `${JSON.stringify(src)} gave ${JSON.stringify(e)}`); }
  const long = E.assemble(Array(18).fill('NOP').join('\n')).errors; ok(long.length === 1 && long[0].line === 17 && long[0].msg.includes('only 16'), 'too long');
  for (let b = 0; b < 256; b++) { const t = E.disasm(b); if (t !== '?' && !(b & 15 && !/ /.test(t))) eq(E.assemble(t).bytes[0], b, t); }
});

/* ---------- break it ---------- */
test('Broken wires cause the failure you would expect, and repair brings it back', (ok, eq) => {
  const add = E.assemble(E.PROGRAMS.add.text).bytes, out = () => runGates(add, 50);
  c.fault('ALU.3.c', 'cut'); eq(out(), [26], 'carry between bit 3 and 4 cut: 16 is lost'); c.fault('ALU.3.c', null);
  eq(out(), [42], 'repaired');
  c.fault('ctl.SUB', 1); eq(out(), [14], 'subtract stuck on'); c.fault('ctl.SUB', null);
  c.fault('A:3', 'cut'); eq(out(), [(28 & ~8) + 14 & ~8], 'wire from bus bit 3 to A cut'); c.fault('A:3', null);
  c.fault('B.clk', 'cut'); eq(out(), [28], 'B never stores, stays 0'); c.fault('B.clk', null);
  c.fault('bus.0', 1); start(add); c.tick(); eq(c.read('MAR'), 1, 'bus line 0 stuck at 1: wrong address'); c.fault('bus.0', null);
  c.fault('ctl.Aout', 1); start(add); c.tick(); ok(range(8).some(i => c.sim.bus('bus.' + i) !== 'z') && !c.sim.unstable); c.fault('ctl.Aout', null);
  eq(out(), [42], 'all repaired');
  ok(!c.sim.forced.size, 'nothing left broken');
});
test('Sentences describe the simulated step', (ok, eq) => {
  start(E.assemble('LDA 14\n14: 14').bytes);
  c.tick(); c.tick(); c.tick();
  eq(E.explain(c).text, 'RAM puts 14 on the bus, A will store it.');
  c.half(); eq(E.explain(c).text, 'The clock went up: A stored 14.');
});

/* ---------- latches, flip-flops, registers, adders ---------- */
const put = (S, name, v) => { S.set(name, v); S.settle(); };
test('SR latch: set, reset, remember, and the forbidden state', (ok, eq) => {
  const { S } = E.circuit('sr'), q = () => [S.get('L.q'), S.get('L.qn')];
  for (const [s, r, want] of [[1, 0, [1, 0]], [0, 0, [1, 0]], [0, 1, [0, 1]], [0, 0, [0, 1]], [1, 0, [1, 0]], [0, 0, [1, 0]], [1, 1, [0, 0]], [0, 1, [0, 1]], [0, 0, [0, 1]]]) {
    S.set('S', s); S.set('R', r); S.settle(); eq(q(), want, `S=${s} R=${r}`);
  }
});
test('D latch: follows D while open, holds while closed (every transition)', (ok, eq) => {
  const { S } = E.circuit('latch'); let hold = 0;
  for (let from = 0; from < 8; from++) for (let to = 0; to < 4; to++) {
    put(S, 'EN', 1); put(S, 'D', from >> 2); put(S, 'EN', 0); hold = from >> 2;   // store a known bit
    put(S, 'D', from & 1); eq(S.get('L.q'), hold, 'closed, D moves');
    put(S, 'EN', from >> 1 & 1); if (from >> 1 & 1) hold = from & 1; eq(S.get('L.q'), hold, 'EN moves');
    put(S, 'D', to & 1); if (S.get('EN')) hold = to & 1; eq(S.get('L.q'), hold, 'D moves again');
    put(S, 'EN', to >> 1); if (to >> 1) hold = to & 1;
    eq([S.get('L.q'), S.get('L.qn')], [hold, hold ^ 1], `from ${from} to ${to}`);
  }
});
test('D flip-flop: changes only at the rising clock edge', (ok, eq) => {
  const { S } = E.circuit('ff'), r = rng(3); let q, clk = 0, d = 0;
  put(S, 'D', 0); put(S, 'CLK', 1); q = 0; clk = 1;
  for (let k = 0; k < 5000; k++) {
    if (r() < 0.5) { d ^= 1; put(S, 'D', d); } else { clk ^= 1; put(S, 'CLK', clk); if (clk) q = d; }
    eq([S.get('F.s.q'), S.get('F.s.qn')], [q, q ^ 1], 'step ' + k);
  }
});
test('Latch and flip-flop differ exactly when D moves while the clock is 1', (ok, eq) => {
  const { S } = E.circuit('edge');
  put(S, 'D', 1); put(S, 'CLK', 1); eq([S.get('L.q'), S.get('F.s.q')], [1, 1]);
  put(S, 'D', 0); eq([S.get('L.q'), S.get('F.s.q')], [0, 1]);
  put(S, 'CLK', 0); eq([S.get('L.q'), S.get('F.s.q')], [0, 1]);
});
test('Output fed back to its own input: the latch races, the flip-flop flips once per tick', (ok, eq) => {
  const { S } = E.circuit('loop');
  for (let k = 0, q = S.get('F.s.q'); k < 6; k++) {
    let flips = 0, last = S.get('L.q'); S.set('CLK', 1);
    for (let t = 0; t < 60; t++) { S.step(); if (S.get('L.q') !== last) { last ^= 1; flips++; } }
    ok(flips > 5, 'latch flips ' + flips); q ^= 1; eq(S.get('F.s.q'), q);
    S.set('CLK', 0); S.settle(); ok(!S.unstable); eq(S.get('F.s.q'), q);
  }
});
test('8-bit register: stores all 256 values, holds when load is 0', (ok, eq) => {
  const { S, io } = E.circuit('reg'), q = () => num(io.map(n => S.val[n]));
  const d = v => { range(8).forEach(i => S.set('D' + i, v >> i & 1)); S.settle(); }, clock = () => { put(S, 'CLK', 1); put(S, 'CLK', 0); };
  for (let v = 0; v < 256; v++) { put(S, 'LOAD', 1); d(v); clock(); eq(q(), v); put(S, 'LOAD', 0); d(v ^ 255); clock(); eq(q(), v, 'hold'); }
});
test('Half adder and full adder truth tables', (ok, eq) => {
  const h = E.circuit('half').S, f = E.circuit('full').S;
  for (let r = 0; r < 4; r++) { h.set('A', r & 1); h.set('B', r >> 1); h.settle(); eq(h.get('H.s') + 2 * h.get('H.c'), (r & 1) + (r >> 1)); }
  for (let r = 0; r < 8; r++) { f.set('A', r & 1); f.set('B', r >> 1 & 1); f.set('CIN', r >> 2); f.settle(); eq(f.get('FA.s') + 2 * f.get('FA.c'), (r & 1) + (r >> 1 & 1) + (r >> 2)); }
});
for (const sub of [0, 1]) test(`8-bit ${sub ? 'subtraction' : 'addition'}: all 65,536 pairs with carry and zero flag, on gates`, (ok, eq) => {
  const { S, io } = E.circuit('alu'), A = range(8).map(i => S.net('A' + i)), B = range(8).map(i => S.net('B' + i));
  S.set('SUB', sub);
  for (let a = 0; a < 256; a++) {
    A.forEach((n, i) => S.put(n, a >> i & 1));
    for (let b = 0; b < 256; b++) {
      B.forEach((n, i) => S.put(n, b >> i & 1)); S.settle();
      const want = sub ? a - b : a + b, got = num(io.sum.map(n => S.val[n]));
      if (got !== (want & 255) || S.val[io.carry] !== (sub ? +(a >= b) : +(want > 255)) || S.val[io.zero] !== +((want & 255) === 0)) throw Error(`${a} ${sub ? '-' : '+'} ${b} gave ${got}`);
      ok(true);
    }
  }
});

/* ---------- electronics ---------- */
test('LED circuit obeys Ohm\'s law, and burns out when the resistor is too small', (ok, eq) => {
  for (let v = 0; v <= 9; v += 0.5) for (const r of [10, 47, 150, 330, 1000, 10000]) {
    const c = E.ledCircuit(v, r);
    ok(Math.abs(c.vResistor - c.amps * r) < 1e-12 && Math.abs(c.vResistor + c.vLed - v) < 1e-12); eq(c.amps > 0, v > 2); eq(c.burns, (v - 2) / r > 0.03);
  }
  eq([E.ledCircuit(5, 330).amps.toFixed(5), E.ledCircuit(5, 47).burns, E.ledCircuit(5, 330).burns, E.ledCircuit(5, 330, true).amps], ['0.00909', true, false, 0]);
});
test('Transistors make a NOT and a NOR gate', (ok, eq) => {
  const level = v => v > 3 ? 1 : v < 0.6 ? 0 : 'between';
  eq([0, 5].map(v => level(E.transistors([v]).out)), [1, 0], 'NOT');
  eq([[0, 0], [5, 0], [0, 5], [5, 5]].map(v => level(E.transistors(v).out)), [1, 0, 0, 0], 'NOR');
  let last = 9; for (let v = 0; v <= 5; v += 0.05) { const o = E.transistors([v]).out; ok(o <= last + 1e-9); last = o; }
});

/* ---------- Bluetooth: official sample data from the Core specification 5.4, Vol 6 Part C, section 4 ---------- */
const B = s => [...s.replace(/\D/g, '')].map(Number);
const SAMPLE_WHITENING = `
00000010 01001101 00111101 11000011 11111000 11101100 01010010 11111010|10010001 00000010 01001101 00111101 11000011 11111000 11101100 01010010
01001011 11101010 10000101 10111100 11100101 01100110 00001101 10101110|11011000 10100101 11110101 01000010 11011110 01110010 10110011 00000110
00100110 10011110 11100001 11111100 01110110 00101001 01111101 01010000|10110101 11010001 10010001 00000010 01001101 00111101 11000011 11111000
01101111 00111001 01011001 10000011 01101011 10100011 00100010 00000100|11111100 01110110 00101001 01111101 01010000 10110111 10011100 10101100
00010000 00100100 11010011 11011100 00111111 10001110 11000101 00101111|10000011 01101011 10100011 00100010 00000100 10011010 01111011 10000111
01011001 10000011 01101011 10100011 00100010 00000100 10011010 01111011|11001010 11001100 00011011 01011101 00011001 00010000 00100100 11010011
00110100 11110111 00001111 11100011 10110001 01001011 11101010 10000101|10100111 10111000 01111111 00011101 10001010 01011111 01010100 00101101
01111101 01010000 10110111 10011100 10101100 11000001 10110101 11010001|11101110 00011111 11000111 01100010 10010111 11010101 00001011 01111001
00001011 01111001 11001010 11001100 00011011 01011101 00011001 00010000|10011000 00110110 10111010 00110010 00100000 01001001 10100111 10111000
01000010 11011110 01110010 10110011 00000110 11010111 01000110 01000100|11010001 10010001 00000010 01001101 00111101 11000011 11111000 11101100
00101111 10101010 00010110 11110011 10010101 10011000 00110110 10111010|10111100 11100101 01100110 00001101 10101110 10001100 10001000 00010010
01100110 00001101 10101110 10001100 10001000 00010010 01101001 11101110|11110101 01000010 11011110 01110010 10110011 00000110 11010111 01000110
00011001 00010000 00100100 11010011 11011100 00111111 10001110 11000101|10001010 01011111 01010100 00101101 11100111 00101011 00110000 01101101
01010000 10110111 10011100 10101100 11000001 10110101 11010001 10010001|11000011 11111000 11101100 01010010 11111010 10100001 01101111 00111001
00111101 11000011 11111000 11101100 01010010 11111010 10100001 01101111|10101110 10001100 10001000 00010010 01101001 11101110 00011111 11000111
01110100 01100100 01000000 10010011 01001111 01110000 11111110 00111011|11100111 00101011 00110000 01101101 01110100 01100100 01000000 10010011
00000110 11010111 01000110 01000100 00001001 00110100 11110111 00001111|10010101 10011000 00110110 10111010 00110010 00100000 01001001 10100111
01001111 01110000 11111110 00111011 00010100 10111110 10101000 01011011|11011100 00111111 10001110 11000101 00101111 10101010 00010110 11110011
00100010 00000100 10011010 01111011 10000111 11110001 11011000 10100101|10110001 01001011 11101010 10000101 10111100 11100101 01100110 00001101
01101011 10100011 00100010 00000100 10011010 01111011 10000111 11110001|11111000 11101100 01010010 11111010 10100001 01101111 00111001 01011001`.trim().split(/[|\n]/).map(B);
test('Whitening matches the official sequence on all 40 channels', (ok, eq) => {
  eq(SAMPLE_WHITENING.length, 40);
  SAMPLE_WHITENING.forEach((w, ch) => eq(E.whitening(ch, 64), w, 'channel ' + ch));
  const w = E.whitening(9, 254); eq(w.slice(0, 127), w.slice(127), 'repeats after 127 bits');
});
test('Official sample packets come out bit for bit', (ok, eq) => {
  const air = (pdu, ch, keys, want) => { const p = E.pack(pdu, ch, keys); eq(p.bits, B(want)); const u = E.unpack(B(want), ch, keys); eq([u.status, u.pdu], ['ok', pdu]); };
  air([0x42, 9, 0xA6, 0xA5, 0xA4, 0xA3, 0xA2, 0xC1, 1, 2, 3], 38, E.ADV,
    '01010101 01101011 01111101 10010001 01110001 00101001 00110011 01000111 10100001 10111111 10111110 11000010 01110010 01011000 11100101 00110101 11110111 11110011 10100101');
  // Sample 4.2.2: the printed checksum fits only if header bit 5 (ChSel, reserved here) is 1, although the packet is printed with 0.
  const ext = B('11100000 00001000 01010010 10010010 01110101 10110101 00110101 11010101 01010101 10010101 00111101 01010111 01101011 10100000 11100000 10010000 11010000 10110000');
  eq(E.pack(E.toBytes(ext), 7, E.ADV).coded.slice(0, 144), B('00011100 01111110 01111011 11101111 00100101 00000010 10101001 01111001 10010100 00100000 11101100 11000110 01101001 11101101 11011101 01010011 00101000 01011100'));
  ext[5] = 1; eq(E.crcBits(E.crc24(ext, 0x555555)), B('00011011 11000100 01110101'));
  air([0x16, 5, 1, 2, 3, 4, 5], 16, { aa: 0xAA08192B, crcInit: 0xC4C181 },
    '10101010 11010100 10011000 00010000 01010101 01100011 11011001 01001010 10001100 11011011 01111101 10111001 10110010 00101111 10011000');
  const ctl = E.pack(E.toBytes(B('11011100 00010000 10100001 10000000 11011011 11111111 11111111 11111111 10000000 10000100 11000010')), 29, { aa: 0xAA173C42, crcInit: 0xCD3F6C });
  eq(ctl.coded, B('01110010 10011100 00101001 10010010 10110010 00010001 11100000 00111000 11100010 00010011 00010111 10010111 00111110 11100011'));
});
test('Channel table and hopping rule', (ok, eq) => {
  eq([37, 0, 1, 10, 38, 11, 12, 36, 39].map(E.mhz), [2402, 2404, 2406, 2424, 2426, 2428, 2430, 2478, 2480]);
  eq(range(40).map(E.mhz).sort((a, b) => a - b), range(40).map(k => 2402 + 2 * k));
  for (let hop = 5; hop <= 16; hop++) { let last = 0; const seen = new Set(); for (let k = 0; k < 37; k++) { const n = E.nextChannel(last, hop, range(37)); last = n.raw; seen.add(n.ch); } eq(seen.size, 37, 'hop ' + hop); }
  const map = [9, 10, 21, 22, 23, 33, 34, 35, 36]; for (let raw = 0; raw < 37; raw++) eq(E.nextChannel(raw, 0, map).ch, map.includes(raw) ? raw : map[raw % 9]);
});
test('Access addresses follow the rules of the specification', (ok, eq) => {
  const r = rng(5); for (let k = 0; k < 2000; k++) { const s = E.newSession(r); ok(E.validAddress(s.aa) && s.hop >= 5 && s.hop <= 16 && s.crcInit < 2 ** 24); }
  ok(!E.validAddress(E.ADV.aa) && !E.validAddress(0x8E89BED7) && !E.validAddress(0xA5A5A5A5) && !E.validAddress(0x80FF1234) && E.validAddress(0xAA08192B));
});
const KEYS = { aa: 0x71764129, crcInit: 0x5AC3F1 };
test('Every byte survives packing and unpacking on every data channel', (ok, eq) => {
  for (let v = 0; v < 256; v++) for (let ch = 0; ch < 37; ch++) { const u = E.unpack(E.pack(E.dataPdu({ sn: v & 1, nesn: ch & 1, value: v }), ch, KEYS).bits, ch, KEYS); ok(u.status === 'ok' && E.readData(u.pdu).value === v, `${v} on ${ch}`); }
});
test('The checksum catches every single flipped bit, every pair, and every burst up to 24 bits', (ok, eq) => {
  const flip = (bits, at) => bits.map((b, i) => at.includes(i) ? b ^ 1 : b), r = rng(11);
  for (const v of [0, 42, 255]) { const p = E.pack(E.dataPdu({ sn: 0, nesn: 1, value: v }), 21, KEYS).bits; for (let i = 40; i < p.length; i++) ok(E.unpack(flip(p, [i]), 21, KEYS).status === 'crc', 'bit ' + i); for (let i = 8; i < 40; i++) ok(E.unpack(flip(p, [i]), 21, KEYS).status === 'missed'); }
  const p = E.pack(E.dataPdu({ sn: 0, nesn: 1, value: 42 }), 21, KEYS).bits;
  for (let i = 40; i < p.length; i++) for (let j = i + 1; j < p.length; j++) ok(E.unpack(flip(p, [i, j]), 21, KEYS).status === 'crc', `bits ${i}, ${j}`);
  for (let k = 0; k < 4000; k++) { const len = 2 + (r() * 23 | 0), at = 56 + (r() * (p.length - 56 - len) | 0); const hit = range(len).filter(i => i === 0 || i === len - 1 || r() < 0.5).map(i => at + i); ok(E.unpack(flip(p, hit), 21, KEYS).status === 'crc', 'burst ' + hit); }
});
test('Radio wave: 1 goes up, 0 goes down, and the shape stays inside the specification', (ok, eq) => {
  const f = E.modulate(range(40).map(i => i & 1)), g = E.modulate([...Array(8).fill(0), ...Array(8).fill(1)]);
  const swing = Math.max(...f.slice(80, 240)), full = Math.max(...g);
  ok(swing >= 185 && swing >= 0.8 * full, `alternating bits swing ${swing.toFixed(0)} kHz`); ok(Math.abs(full - 250) < 0.5); ok(2 * full / 1000 >= 0.45 && 2 * full / 1000 <= 0.55, 'modulation index');
  const r = rng(2); for (let v = 0; v < 256; v++) { const p = E.pack(E.dataPdu({ sn: 0, nesn: 0, value: v }), v % 37, KEYS); eq(E.receive(E.modulate(p.bits), -60, E.NOISE_DBM, r).bits, p.bits, 'byte ' + v); }
});
const place = (d, more) => ({ computer: { x: 0, z: 0 }, display: { x: d, z: 0 }, router: { x: 3, z: 4 }, wifi: [], busy: 0.5, avoid: false, ...more });
const drive = (env, seed, events, count = 1e9) => { const l = new E.Link(env, rng(seed)), seq = range(300).map(i => i * 7 & 255), log = []; seq.forEach(b => l.send(b)); for (let k = 0; k < events && l.got.length < count; k++) log.push(l.next()); return { l, seq, log }; };
test('Link: connects, then delivers every byte once and in order, even with losses', (ok, eq) => {
  const clean = drive(place(5), 1, 60); eq(clean.l.got, clean.seq.slice(0, clean.l.got.length)); ok(clean.l.got.length > 45 && clean.l.stats.failed === 0);
  let resent = 0, twice = 0, damaged = 0;
  for (let s = 0; s < 25; s++) {
    const { l, seq, log } = drive(s % 2 ? place(12, { wifi: [1, 6, 11], busy: 0.5 }) : place(80), s, 200);   // Wi-Fi nearby, or far away
    if (!log.some(r => r.lost)) eq(l.got, seq.slice(0, l.got.length), 'seed ' + s);
    resent += l.stats.resent; twice += log.filter(r => r.duplicate).length; damaged += l.stats.failed;
  }
  ok(resent > 100 && twice > 5 && damaged > 50, `resent ${resent}, repeats ignored ${twice}, damaged ${damaged}`);
});
test('Link: distance, Wi-Fi and channel avoidance have the effect they should', (ok, eq) => {
  // Out of reach right after connecting: given up after 6 meetings. After a good start: only after a second of silence
  { const { l } = drive(place(5), 9, 1); while (l.state !== 'connected') l.next(); l.env = place(4000); let n = 1; while (!l.next().lost) n++; eq(n, 6);
    const { l: m } = drive(place(5), 9, 40); m.env = place(4000); n = 1; let r; while (!(r = m.next()).lost) n++; eq([n, r.lost], [34, 'silence']); }
  const loss = env => { const { l } = drive(env, 4, 500); return l.stats.failed / Math.max(1, l.stats.events); };
  const near = loss(place(3)), edge = loss(place(80)), wifi = loss(place(10, { wifi: [6], busy: 0.9 })), avoid = loss(place(10, { wifi: [6], busy: 0.9, avoid: true })), close = loss(place(0.4, { wifi: [6], busy: 0.9 }));
  ok(near === 0 && edge > 0.05 && wifi > 0.1 && avoid < wifi / 2 && close < wifi / 4, JSON.stringify({ near, edge, wifi, avoid, close }));
  const far = drive(place(300), 4, 300); eq(far.l.got.length, 0, 'out of range');
  const s = new E.Link(place(5), rng(8)); const a = s.signal(); s.env.display.x = 10; ok(Math.abs(a - s.signal() - 30 * Math.log10(2)) < 1e-9, 'twice as far costs 9 dB');
});
test('Connect request carries the plan both sides then use', (ok, eq) => {
  const r = rng(6); for (let k = 0; k < 300; k++) { const s = E.newSession(r); s.map = range(37).filter(() => r() < 0.7); const u = E.unpack(E.pack(E.connectPdu(s), 38, E.ADV).bits, 38, E.ADV); eq(u.status, 'ok'); eq(E.readConnect(u.pdu), { aa: s.aa, crcInit: s.crcInit, interval: 24, hop: s.hop, map: s.map }); }
});

results.forEach(r => console.log(r));
console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
