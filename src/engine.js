'use strict';
/* engine.js: the simulation. Nothing in this file touches the page. */
const Engine = (() => {
const range = n => Array.from({ length: n }, (_, i) => i);
const num = (bits) => bits.reduce((v, b, i) => v | b << i, 0);

/* ============ 1. Gate simulator ============
   A wire ("net") is 0 or 1. Every gate needs one time step to react to its inputs,
   so a change really travels through the circuit gate by gate. */
const OP = {
  NOT: (v, i) => v[i[0]] ^ 1,
  BUF: (v, i) => v[i[0]],                       // a plain piece of wire
  AND: (v, i) => { for (const n of i) if (!v[n]) return 0; return 1; },
  OR:  (v, i) => { for (const n of i) if (v[n]) return 1; return 0; },
  NOR: (v, i) => { for (const n of i) if (v[n]) return 0; return 1; },
  XOR: (v, i) => { let r = 0; for (const n of i) r ^= v[n]; return r; },
  // One shared bus line. Inputs come in pairs: (output switch, data).
  // Nobody driving: a pull-down resistor makes it read 0. A fight between 1 and 0 also reads 0.
  BUS: (v, i) => { let hi = 0; for (let k = 0; k < i.length; k += 2) if (v[i[k]]) { if (!v[i[k + 1]]) return 0; hi = 1; } return hi; },
};

class Sim {
  constructor() {
    this.names = []; this.val = []; this.id = new Map();
    this.gates = []; this.fan = []; this.drv = [];
    this.forced = new Map(); this.queue = new Set(); this.unstable = false;
  }
  net(name) {
    let n = this.id.get(name);
    if (n === undefined) { n = this.names.push(name) - 1; this.id.set(name, n); this.val.push(0); this.fan.push([]); this.drv.push(-1); }
    return n;
  }
  // A gate's output wire has the same name as the gate.
  gate(op, name, ins) {
    const out = this.net(name);
    if (this.drv[out] >= 0) throw Error('two gates drive ' + name);
    const g = this.gates.push({ op, fn: OP[op], in: ins, out }) - 1;
    this.drv[out] = g;
    for (const n of new Set(ins)) this.fan[n].push(g);
    this.queue.add(g);
    return out;
  }
  get(name) { return this.val[this.id.get(name)]; }
  put(n, v) {
    if (this.forced.has(n)) v = this.forced.get(n);
    if (this.val[n] !== v) { this.val[n] = v; for (const g of this.fan[n]) this.queue.add(g); }
  }
  set(name, v) { this.put(this.id.get(name), v); }
  // One gate delay: every waiting gate looks at its inputs, then all outputs change together.
  step() {
    if (!this.queue.size) return false;
    const todo = this.queue, changes = [];
    this.queue = new Set();
    for (const g of todo) { const G = this.gates[g], v = G.fn(this.val, G.in); if (v !== this.val[G.out]) changes.push(G.out, v); }
    for (let k = 0; k < changes.length; k += 2) this.put(changes[k], changes[k + 1]);
    return this.queue.size > 0;
  }
  settle(limit = 3000) {
    let n = 0;
    this.unstable = false;
    while (this.step()) if (++n > limit) { this.unstable = true; break; }
    return n;
  }
  // Switch on: find a stable start, one gate after the other (no two real gates are equally fast).
  power() {
    for (let pass = 0, moved = true; moved && pass < 300; pass++) {
      moved = false;
      for (const g of this.gates) { const v = g.fn(this.val, g.in); if (v !== this.val[g.out]) { this.val[g.out] = v; moved = true; } }
    }
    this.queue.clear();
    return this;
  }
  // Break it: hold a wire at 0 or 1, whatever its gate says.
  force(n, v) { this.forced.set(n, v); this.put(n, v); }
  free(n) { this.forced.delete(n); if (this.drv[n] >= 0) this.queue.add(this.drv[n]); }
  wanted(n) { const g = this.gates[this.drv[n]]; return g ? g.fn(this.val, g.in) : this.val[n]; }
  // What is happening on a shared line: z nobody drives, 0, 1, x two outputs disagree.
  bus(name) {
    const { in: i } = this.gates[this.drv[this.id.get(name)]];
    let hi = 0, lo = 0;
    for (let k = 0; k < i.length; k += 2) if (this.val[i[k]]) this.val[i[k + 1]] ? hi++ : lo++;
    return hi && lo ? 'x' : hi ? '1' : lo ? '0' : 'z';
  }
}

/* ============ 2. Building blocks made of gates ============
   S is the simulator, n the name, the rest are wires. */
// Two NOR gates that feed each other. rst (optional) forces the stored bit to 0.
const srLatch = (S, n, s, r, rst) => {
  const q = S.net(n + '.q');
  const qn = S.gate('NOR', n + '.qn', [q, s]);
  S.gate('NOR', n + '.q', rst === undefined ? [r, qn] : [r, qn, rst]);
  return { q, qn };
};
const dLatch = (S, n, d, en, rst) => {
  const nd = S.gate('NOT', n + '.nd', [d]);
  return srLatch(S, n, S.gate('AND', n + '.set', [en, d]), S.gate('AND', n + '.res', [nd, en]), rst);
};
// Two latches in a row. The first is open while the clock is 0, the second while it is 1.
const dff = (S, n, d, clk, rst) => {
  const m = dLatch(S, n + '.m', d, S.gate('NOT', n + '.nclk', [clk]), rst);
  return srLatch(S, n + '.s', S.gate('AND', n + '.s.set', [clk, m.q]), S.gate('AND', n + '.s.res', [m.qn, clk]), rst);
};
// "load" picks what each flip-flop sees: the new bit, or its own old bit again.
const register = (S, n, d, load, clk, rst) => {
  const hold = S.gate('NOT', n + '.hold', [load]);
  return d.map((di, i) => {
    const p = n + '.' + i, q = S.net(p + '.s.q');
    const keep = S.gate('AND', p + '.keep', [q, hold]), take = S.gate('AND', p + '.take', [di, load]);
    return dff(S, p, S.gate('OR', p + '.d', [keep, take]), clk, rst).q;
  });
};
const halfAdder = (S, n, a, b) => ({ s: S.gate('XOR', n + '.s', [a, b]), c: S.gate('AND', n + '.c', [a, b]) });
const fullAdder = (S, n, a, b, cin) => {
  const x = S.gate('XOR', n + '.x', [a, b]), s = S.gate('XOR', n + '.s', [x, cin]);
  return { s, c: S.gate('OR', n + '.c', [S.gate('AND', n + '.a2', [x, cin]), S.gate('AND', n + '.a1', [a, b])]) };
};
// Adds a and b. With sub on, every b bit is flipped and the first carry is 1: that is a minus b.
const alu = (S, n, a, b, sub) => {
  let carry = sub;
  const sum = a.map((ai, i) => {
    const f = fullAdder(S, n + '.' + i, ai, S.gate('XOR', `${n}.${i}.b`, [b[i], sub]), carry);
    carry = f.c;
    return f.s;
  });
  return { sum, carry, zero: S.gate('NOR', n + '.zero', sum) };
};
// 16 rows of 8 latches. Only the row chosen by the address opens for writing or reading.
const memory = (S, n, addr, d, write) => {
  const na = addr.map((a, i) => S.gate('NOT', `${n}.na.${i}`, [a]));
  const nd = d.map((x, b) => S.gate('NOT', `${n}.nd.${b}`, [x]));
  const cells = [], reads = d.map(() => []);
  for (let w = 0; w < 16; w++) {
    const word = S.gate('AND', `${n}.word.${w}`, addr.map((a, i) => w >> i & 1 ? a : na[i]));
    const we = S.gate('AND', `${n}.we.${w}`, [word, write]);
    cells.push(d.map((x, b) => {
      const p = `${n}.${w}.${b}`;
      const c = srLatch(S, p, S.gate('AND', p + '.set', [we, x]), S.gate('AND', p + '.res', [nd[b], we]));
      reads[b].push(S.gate('AND', p + '.read', [c.q, word]));
      return c;
    }));
  }
  return { cells, out: reads.map((r, b) => S.gate('OR', `${n}.out.${b}`, r)) };
};

/* ============ 3. The computer ============ */
// Control signals. "out" puts a value on the bus, "in" stores what is on the bus.
const SIGNALS = {
  PCout: 'PC out', PCin: 'PC in', PCinc: 'PC +1', Ain: 'A in', Aout: 'A out',
  MARin: 'MAR in', ALUout: 'ALU out', SUB: 'subtract', FLAGin: 'flags in',
  RAMout: 'RAM out', RAMin: 'RAM in', Bin: 'B in',
  IRin: 'IR in', IRout: 'IR out', OUTin: 'OUT in', HLT: 'halt', END: 'last step',
};
const SIG = Object.keys(SIGNALS);
// The first two steps are the same for every instruction.
const FETCH = ['PCout MARin', 'RAMout IRin PCinc'];
// name, code, what follows it, meaning, signals for the steps after the fetch ("C?x" = x only if carry is 1)
const ISA = [
  ['NOP', 0, '', 'do nothing', ['END']],
  ['LDA', 1, 'address', 'copy a RAM byte into A', ['IRout MARin', 'RAMout Ain END']],
  ['ADD', 2, 'address', 'A = A + a RAM byte', ['IRout MARin', 'RAMout Bin', 'ALUout Ain FLAGin END']],
  ['SUB', 3, 'address', 'A = A - a RAM byte', ['IRout MARin', 'RAMout Bin', 'ALUout Ain SUB FLAGin END']],
  ['STA', 4, 'address', 'copy A into RAM', ['IRout MARin', 'Aout RAMin END']],
  ['LDI', 5, 'number', 'put a small number into A', ['IRout Ain END']],
  ['JMP', 6, 'address', 'continue at another address', ['IRout PCin END']],
  ['JC', 7, 'address', 'jump only if the carry flag is 1', ['C?IRout C?PCin END']],
  ['JZ', 8, 'address', 'jump only if the zero flag is 1', ['Z?IRout Z?PCin END']],
  ['OUT', 14, '', 'copy A to the display', ['Aout OUTin END']],
  ['HLT', 15, '', 'stop the clock', ['HLT']],
].map(([name, code, arg, about, steps]) => ({ name, code, arg, about, steps }));
const OPCODE = Object.fromEntries(ISA.map(i => [i.code, i]));

class Computer {
  constructor() {
    const S = this.sim = new Sim();
    const osc = S.net('osc'), rst = S.net('reset');
    const ctl = this.ctl = Object.fromEntries(SIG.map(s => [s, S.net('ctl.' + s)]));
    const bus = range(8).map(i => S.net('bus.' + i));
    const clk = S.gate('AND', 'clk', [osc, S.gate('NOT', 'clk.run', [ctl.HLT])]);
    const tap = (m, bits) => range(bits).map(i => S.gate('BUF', `${m}.in.${i}`, [bus[i]])); // wires from the bus into a module
    const ck = m => S.gate('BUF', m + '.clk', [clk]);                                        // the clock wire into a module

    // Program counter: half adders add 1, "PC in" replaces the count (that is a jump).
    const pcIn = tap('PC', 4), pcClk = ck('PC'), nj = S.gate('NOT', 'PC.nojump', [ctl.PCin]);
    let c = ctl.PCinc;
    const PC = range(4).map(i => {
      const p = 'PC.' + i, h = halfAdder(S, p + '.ha', S.net(p + '.s.q'), c);
      c = h.c;
      const d = S.gate('OR', p + '.d', [S.gate('AND', p + '.keep', [h.s, nj]), S.gate('AND', p + '.take', [pcIn[i], ctl.PCin])]);
      return dff(S, p, d, pcClk, rst).q;
    });
    const MAR = register(S, 'MAR', tap('MAR', 4), ctl.MARin, ck('MAR'), rst);
    const ram = memory(S, 'RAM', MAR, tap('RAM', 8), S.gate('AND', 'RAM.write', [ctl.RAMin, ck('RAM')]));
    const IR = register(S, 'IR', tap('IR', 8), ctl.IRin, ck('IR'), rst);
    const A = register(S, 'A', tap('A', 8), ctl.Ain, ck('A'), rst);
    const B = register(S, 'B', tap('B', 8), ctl.Bin, ck('B'), rst);
    const math = alu(S, 'ALU', A, B, ctl.SUB);
    const F = register(S, 'F', [math.carry, math.zero], ctl.FLAGin, ck('F'), rst);
    const OUT = register(S, 'OUT', tap('OUT', 8), ctl.OUTin, ck('OUT'), rst);

    // Step counter: four flip-flops pass a single 1 along. T0 is on when none of them holds it.
    // It moves when the clock goes DOWN, so the signals are ready before the next clock goes UP.
    const stepClk = S.gate('NOT', 'T.clk', [clk]), more = S.gate('NOT', 'T.more', [ctl.END]);
    const T = [S.net('T.0')];
    for (let k = 1; k < 5; k++) T.push(dff(S, 'T.' + k, S.gate('AND', `T.${k}.d`, [T[k - 1], more]), stepClk, rst).q);
    S.gate('NOR', 'T.0', T.slice(1));

    // Control logic: "this instruction AND this step" switches on its signals.
    const nir = range(4).map(i => S.gate('NOT', 'op.n' + i, [IR[4 + i]])), flag = { C: F[0], Z: F[1] };
    const terms = Object.fromEntries(SIG.map(s => [s, []]));
    const add = (line, when) => line.split(' ').forEach(w => {
      const [sig, f] = w.split('?').reverse();
      if (!f) return terms[sig].push(when);
      const name = S.names[when] + '.' + f;
      terms[sig].push(S.id.has(name) ? S.net(name) : S.gate('AND', name, [when, flag[f]]));
    });
    FETCH.forEach((line, k) => add(line, T[k]));
    for (const { name, code, steps } of ISA) {
      const op = S.gate('AND', 'op.' + name, range(4).map(i => code >> i & 1 ? IR[4 + i] : nir[i]));
      steps.forEach((line, k) => add(line, S.gate('AND', `${name}.${k + 2}`, [op, T[k + 2]])));
    }
    for (const s of SIG) S.gate(terms[s].length > 1 ? 'OR' : 'BUF', 'ctl.' + s, terms[s]);
    this.terms = terms;

    // The bus: five modules can put a value on it, each behind its own output switches.
    const src = this.src = { PC, RAM: ram.out, IR: IR.slice(0, 4), A, ALU: math.sum }, pairs = bus.map(() => []);
    for (const m in src) src[m].forEach((q, i) => pairs[i].push(S.gate('BUF', `${m}.oe.${i}`, [ctl[m + 'out']]), q));
    bus.forEach((_, i) => S.gate('BUS', 'bus.' + i, pairs[i]));

    this.cells = ram.cells;
    this.wires = { PC, MAR, IR, A, B, OUT, ALU: math.sum, F, RAM: ram.out, BUS: bus, T };
    this.ticks = 0;
    S.power();
    this.reset();
  }
  read(name) { return num(this.wires[name].map(n => this.sim.val[n])); }
  on(sig) { return this.sim.val[this.ctl[sig]]; }
  get clock() { return this.sim.get('clk'); }
  get halted() { return this.on('HLT') === 1; }
  get step() { return this.wires.T.findIndex(n => this.sim.val[n]); }
  half() {                                       // the clock goes up, or back down
    this.sim.set('osc', this.sim.get('osc') ^ 1);
    this.sim.settle();
    if (this.clock) this.ticks++;
    return this;
  }
  tick() { return this.half().half(); }
  reset() {                                      // clears the registers. RAM keeps its bytes, as in a real computer
    const S = this.sim;
    S.set('osc', 0); S.settle();
    S.set('reset', 1); S.settle();
    S.set('reset', 0); S.settle();
    this.ticks = 0;
    return this;
  }
  peek(addr) { return num(this.cells[addr].map(c => this.sim.val[c.q])); }
  poke(addr, byte) {                             // write straight into the memory cells
    this.cells[addr].forEach((c, b) => { this.sim.put(c.q, byte >> b & 1); this.sim.put(c.qn, byte >> b & 1 ^ 1); });
    this.sim.settle();
  }
  load(bytes) { for (let a = 0; a < 16; a++) this.poke(a, bytes[a] || 0); return this; }
  copyFrom(other) { this.sim.val = other.sim.val.slice(); this.sim.queue.clear(); this.ticks = other.ticks; return this; }
  state() {
    const r = Object.fromEntries(['PC', 'MAR', 'IR', 'A', 'B', 'OUT', 'F'].map(k => [k, this.read(k)]));
    r.step = this.step; r.ram = range(16).map(a => this.peek(a));
    return r;
  }
  // Switch a fault on or off. mode: 'cut' (the far end reads 0), 0 or 1 (stuck), null (repair).
  fault(id, mode) {
    const S = this.sim;
    for (const n of faultNets(id).map(x => S.net(x))) mode === null ? S.free(n) : S.force(n, mode === 1 ? 1 : 0);
    S.settle();
  }
}
// Which nets belong to one physical wire. "A:3" is the wire between A and bus line 3.
const faultNets = id => {
  const m = /^(\w+):(\d)$/.exec(id);
  if (!m) return [id];
  const nets = [];
  if (m[1] !== 'ALU') nets.push(`${m[1]}.in.${m[2]}`);
  if (['PC', 'RAM', 'IR', 'A', 'ALU'].includes(m[1]) && !(m[1] === 'IR' && m[2] > 3)) nets.push(`${m[1]}.oe.${m[2]}`);
  return nets;
};

/* ============ 4. Plain sentences about the current step ============ */
const NAMES = { PC: 'program counter', MAR: 'memory address register', RAM: 'RAM', IR: 'instruction register', A: 'A', B: 'B', ALU: 'ALU', OUT: 'output register' };
const the = m => NAMES[m].length > 3 ? 'the ' + NAMES[m] : NAMES[m];
const cap = s => s[0].toUpperCase() + s.slice(1);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const disasm = byte => {
  const i = OPCODE[byte >> 4];
  return i ? i.name + (i.arg ? ' ' + (byte & 15) : '') : '?';
};
const WHY = {
  T0: 'Fetch, part 1: tell RAM which address holds the next instruction.',
  T1: 'Fetch, part 2: RAM hands over the instruction, and the program counter moves on to the next address.',
  LDA: ['The last 4 bits of the instruction say where the number is stored.', 'RAM hands over that number.'],
  ADD: ['The last 4 bits of the instruction say where the second number is stored.', 'The second number goes to B, next to the ALU.', 'The ALU has already added A and B. The sum replaces A, and the flags remember carry and zero.'],
  SUB: ['The last 4 bits of the instruction say where the second number is stored.', 'The second number goes to B, next to the ALU.', '"subtract" makes the ALU work out A minus B. The result replaces A.'],
  STA: ['The last 4 bits of the instruction say where to store A.', 'A is copied into that RAM byte.'],
  LDI: ['The number is inside the instruction itself: its last 4 bits.'],
  JMP: ['Replacing the program counter is all a jump is: the next fetch starts there.'],
  JC: ['JC looks at the carry flag. Only if it is 1 do the jump signals switch on.'],
  JZ: ['JZ looks at the zero flag. Only if it is 1 do the jump signals switch on.'],
  OUT: ['A is copied to the output register, so the display changes.'],
  NOP: ['NOP does nothing. The step counter starts again at T0.'],
  HLT: ['HLT holds the clock still. Press Reset to start again.'],
};
function explain(c) {
  const S = c.sim, k = c.step, op = OPCODE[c.read('IR') >> 4], up = c.clock;
  const from = ['PC', 'RAM', 'IR', 'A', 'ALU'].filter(m => c.on(m + 'out'));
  const into = ['MAR', 'IR', 'PC', 'A', 'B', 'OUT', 'RAM'].filter(m => c.on(m + 'in'));
  const v = c.read('BUS'), fight = range(8).filter(i => S.bus('bus.' + i) === 'x');
  const why = k === 0 ? WHY.T0 : k === 1 ? WHY.T1 : op ? (WHY[op.name][k - 2] || 'Nothing left to do in this step.') : 'This opcode has no meaning here, so no signal switches on.';
  const where = m => m === 'RAM' ? ` at address ${c.read('MAR')}` : '';
  let text;
  if (c.halted) return { text: 'HLT is on: the clock is held at 0, so nothing moves any more.', why };
  if (!up) {
    if (from.length > 1) text = `${cap(list(from.map(the)))} drive the bus at the same time.` + (fight.length ? ` They disagree on bit ${list(fight.map(String))}: a short circuit.` : '');
    else if (from.length) {
      const extra = from[0] === 'IR' ? 'its last 4 bits, ' : '', what = from[0] === 'RAM' && k === 1 ? `${v} (${disasm(v)})` : v;
      text = `${cap(the(from[0]))} puts ${extra}${what}${extra ? ',' : ''} on the bus` + (into.length ? '' : ', but nobody stores it.');
    } else if (into.length) text = 'Nobody drives the bus, so it reads 0';
    if (into.length) text = (from.length > 1 ? text + ' ' + cap(list(into.map(the))) : text + ', ' + list(into.map(the))) + ` will store ${from.length > 1 ? 'what is left' : 'it'}${where(into[0])}.`;
    if (c.on('PCinc')) text = (text || '') + ` The program counter will count up to ${c.read('PC') + 1 & 15}.`;
    if (!text) text = op && (op.name === 'JC' || op.name === 'JZ') && k === 2 ? `The ${op.name === 'JC' ? 'carry' : 'zero'} flag is 0, so there is no jump.` : 'No module talks and no module stores.';
    if (c.on('FLAGin')) text += ` Flags: carry ${S.val[S.id.get('ALU.7.c')]}, zero ${S.val[S.id.get('ALU.zero')]}.`;
  } else {
    const now = m => m === 'RAM' ? c.peek(c.read('MAR')) : c.read(m);
    text = into.length ? `The clock went up: ${list(into.map(m => `${the(m)} stored ${now(m)}${where(m)}`))}.` : 'The clock went up, but no module was told to store.';
    if (c.on('PCinc')) text += ` The program counter is now ${c.read('PC')}.`;
    if (c.on('ALUout') && c.on('Ain')) text += ` The ALU already shows the next result, ${c.read('ALU')}, but it is too late: only the moment of the edge counts.`;
  }
  return { text, why };
}

/* ============ 5. Assembler ============ */
const number = t => /^-?\d+$/.test(t) ? parseInt(t, 10) : /^0x[0-9a-f]+$/i.test(t) ? parseInt(t.slice(2), 16) : /^0b[01]+$/i.test(t) ? parseInt(t.slice(2), 2) : null;
function assemble(src) {
  const errors = [], labels = new Map(), items = [], err = (line, msg) => errors.push({ line, msg });
  let addr = 0, full = false;
  src.split('\n').forEach((raw, i) => {
    const line = i + 1;
    let text = raw.replace(/[;#].*/, '').trim(), m;
    while ((m = /^([^\s:]+)\s*:\s*/.exec(text))) {
      const name = m[1], at = number(name);
      text = text.slice(m[0].length);
      if (at !== null) {
        if (at < 0 || at > 15) err(line, `Address ${name} does not exist. RAM has addresses 0 to 15.`);
        else if (at < addr) err(line, `Address ${at} comes after address ${addr - 1} in your text. Addresses must go up.`);
        else addr = at;
      } else if (!/^[a-z_]\w*$/i.test(name)) err(line, `"${name}" cannot be a label. Use letters, digits and _, and start with a letter.`);
      else if (ISA.some(x => x.name === name.toUpperCase())) err(line, `"${name}" is an instruction, so it cannot also be a label. Pick another word.`);
      else if (labels.has(name.toLowerCase())) err(line, `The label "${name}" is already used on line ${labels.get(name.toLowerCase()).line}. Each label needs its own name.`);
      else labels.set(name.toLowerCase(), { addr, line });
    }
    if (!text) return;
    if (addr > 15) { if (!full) err(line, 'This is byte number 17. RAM has room for only 16 bytes, so make the program shorter.'); full = true; return; }
    const [word, arg, extra] = text.split(/[\s,]+/), ins = ISA.find(x => x.name === word.toUpperCase());
    items.push({ line, addr: addr++, ins, word, arg, extra });
  });
  const bytes = Array(16).fill(0), lines = Array(16).fill(0);
  for (const { line, addr, ins, word, arg, extra } of items) {
    lines[addr] = line;
    if (!ins) {
      const v = number(word);
      if (v === null) {
        const w = word.toUpperCase(), near = ISA.find(x => [...x.name].filter((ch, k) => ch === w[k]).length >= 2 && Math.abs(x.name.length - w.length) < 2);
        err(line, `"${word}" is not an instruction. ` + (near ? `Did you mean ${near.name}?` : `Use one of ${ISA.map(x => x.name).join(', ')}, or a plain number.`));
      } else if (v < -128 || v > 255) err(line, `${word} does not fit in one byte. A byte holds 0 to 255, or -128 to 127.`);
      else if (arg !== undefined) err(line, `A data line holds one number. Remove "${arg}" or put it on its own line.`);
      else bytes[addr] = v & 255;
      continue;
    }
    let v = 0;
    if (!ins.arg && arg !== undefined) { err(line, `${ins.name} stands alone. Remove "${arg}".`); continue; }
    if (ins.arg) {
      if (arg === undefined) { err(line, `${ins.name} needs ${ins.arg === 'number' ? 'a number from 0 to 15' : 'an address: 0 to 15, or a label'}. For example: ${ins.name} ${ins.arg === 'number' ? 5 : 14}`); continue; }
      if (extra !== undefined) { err(line, `${ins.name} takes one ${ins.arg}. Remove "${extra}".`); continue; }
      v = number(arg);
      if (v === null) {
        const l = labels.get(arg.toLowerCase());
        if (!l) { err(line, `There is no label "${arg}". Write "${/^[a-z_]\w*$/i.test(arg) ? arg : 'name'}:" at the start of the line you mean.`); continue; }
        v = l.addr;
      } else if (v < 0 || v > 15) { err(line, `${arg} does not fit: only 4 bits are left after the instruction, so 0 to 15.` + (ins.arg === 'number' ? ' For a bigger number, store it in RAM and use LDA.' : '')); continue; }
    }
    bytes[addr] = ins.code << 4 | v;
  }
  errors.sort((a, b) => a.line - b.line);
  return { bytes, lines, errors };
}
const PROGRAMS = {
  add: { name: 'Add two numbers', about: '28 + 14', text:
`      LDA x     ; put x in A
      ADD y     ; add y
      OUT       ; show the answer
      HLT       ; stop
x:    28
y:    14` },
  count: { name: 'Count up and down', about: '0 to 255 and back, for ever', text:
`up:   OUT       ; show A
      ADD one   ; A = A + 1
      JC down   ; went past 255?
      JMP up
down: SUB one   ; A = A - 1
      OUT
      JZ up     ; reached 0?
      JMP down
one:  1` },
  multiply: { name: 'Multiply', about: '7 x 6 by adding 7 six times', text:
`loop: LDA sum   ; sum = sum + x
      ADD x
      STA sum
      LDA count ; count = count - 1
      SUB one
      STA count
      JZ done   ; nothing left to add?
      JMP loop
done: LDA sum
      OUT       ; show 7 x 6
      HLT
one:   1
x:     7
count: 6
sum:   0` },
  fibonacci: { name: 'Fibonacci', about: 'until the sum passes 255', text:
`loop: LDA b     ; show b
      OUT
      ADD a     ; next = a + b
      JC end    ; bigger than 255: stop
      STA next
      LDA b     ; a = b
      STA a
      LDA next  ; b = next
      STA b
      JMP loop
end:  HLT
a:     0
b:     1
next:  0` },
};

/* ============ 6. Small circuits for the lessons ============ */
const inputs = (S, name, n) => range(n).map(i => S.net(name + i));
const CIRCUITS = {
  sr:    S => srLatch(S, 'L', S.net('S'), S.net('R')),
  latch: S => dLatch(S, 'L', S.net('D'), S.net('EN')),
  ff:    S => dff(S, 'F', S.net('D'), S.net('CLK')),
  edge:  S => ({ latch: dLatch(S, 'L', S.net('D'), S.net('CLK')).q, ff: dff(S, 'F', S.net('D'), S.net('CLK')).q }),
  // Each output is turned around and fed back to its own input
  loop:  S => { const clk = S.net('CLK'), l = dLatch(S, 'L', S.net('L.qn'), clk).q; return { latch: l, ff: dff(S, 'F', S.net('F.s.qn'), clk).q }; },
  reg:   S => register(S, 'R', inputs(S, 'D', 8), S.net('LOAD'), S.net('CLK')),
  half:  S => halfAdder(S, 'H', S.net('A'), S.net('B')),
  full:  S => fullAdder(S, 'FA', S.net('A'), S.net('B'), S.net('CIN')),
  alu:   S => alu(S, 'ALU', inputs(S, 'A', 8), inputs(S, 'B', 8), S.net('SUB')),
  bus:   S => range(8).map(i => S.gate('BUS', 'bus.' + i, [S.net('ENX'), S.net('X' + i), S.net('ENY'), S.net('Y' + i)])),
};
const circuit = name => { const S = new Sim(), io = CIRCUITS[name](S); S.power(); return { S, io }; };

/* ============ 7. Electronics ============ */
// A red LED keeps about 2 V for itself; the resistor gets the rest, and Ohm's law gives the current.
const LED_VOLTS = 2, LED_MAX = 0.03;
function ledCircuit(volts, ohms, burnt = false) {
  const lit = !burnt && volts > LED_VOLTS, amps = lit ? (volts - LED_VOLTS) / ohms : 0;
  return { amps, vResistor: amps * ohms, vLed: volts - amps * ohms, watts: amps * amps * ohms, burns: amps > LED_MAX };
}
// One or more NPN transistors side by side, sharing one resistor to the plus side.
function transistors(vin, { vcc = 5, rBase = 10000, rTop = 1000, gain = 100 } = {}) {
  const base = vin.map(v => Math.max(0, v - 0.7) / rBase);            // the base needs about 0.7 V before anything flows
  const wanted = base.map(i => i * gain), limit = (vcc - 0.2) / rTop; // a fully open transistor still keeps about 0.2 V
  const sum = wanted.reduce((a, b) => a + b, 0), amps = Math.min(sum, limit);
  return { base, amps, share: wanted.map(w => sum ? w / sum * amps : 0), out: vcc - amps * rTop, open: wanted.map(w => w >= limit) };
}

/* ============ 8. Bluetooth LE packets ============
   Bits are arrays of 0 and 1 in the order they go through the air. */
const toBits = bytes => bytes.flatMap(b => range(8).map(i => b >> i & 1));            // least significant bit first
const toBytes = bits => range(bits.length >> 3).map(k => num(bits.slice(k * 8, k * 8 + 8)));
const le = (v, n) => range(n).map(i => Math.floor(v / 2 ** (8 * i)) & 255);            // little end first
const unle = b => b.reduce((v, x, i) => v + x * 2 ** (8 * i), 0);
const ADV = { aa: 0x8E89BED6, crcInit: 0x555555 };                                     // fixed values every advertiser uses
const mhz = ch => ch === 37 ? 2402 : ch === 38 ? 2426 : ch === 39 ? 2480 : ch < 11 ? 2404 + 2 * ch : 2406 + 2 * ch;
// CRC-24: a 24-bit shift register with XOR gates, polynomial x^24+x^10+x^9+x^6+x^4+x^3+x+1
const crc24 = (bits, init) => {
  let r = init;
  for (const b of bits) { const f = r >> 23 & 1 ^ b; r = r << 1 & 0xFFFFFF; if (f) r ^= 0x65B; }
  return r;
};
const crcBits = r => range(24).map(i => r >> 23 - i & 1);                              // the CRC goes out most significant bit first
// Whitening: a 7-bit shift register, polynomial x^7+x^4+1, started with 1 and the channel number
const whitening = (ch, n) => {
  let s = [1, ...range(6).map(i => ch >> 5 - i & 1)];
  return range(n).map(() => { const o = s[6]; s = [o, s[0], s[1], s[2], s[3] ^ o, s[4], s[5]]; return o; });
};
const xorBits = (a, b) => a.map((x, i) => x ^ b[i]);
function pack(pdu, ch, { aa, crcInit }) {
  const body = toBits(pdu), crc = crc24(body, crcInit), clear = [...body, ...crcBits(crc)], white = whitening(ch, clear.length);
  const preamble = range(8).map(i => aa & 1 ^ i & 1), address = toBits(le(aa, 4)), coded = xorBits(clear, white);
  return { bits: [...preamble, ...address, ...coded], preamble, address, clear, white, coded, crc };
}
// The receiver: is it for me? undo the whitening, work out the CRC again, compare.
function unpack(bits, ch, { aa, crcInit }) {
  const address = bits.slice(8, 40), wrong = toBits(le(aa, 4)).filter((b, i) => b !== address[i]).length;
  const coded = bits.slice(40), clear = xorBits(coded, whitening(ch, coded.length));
  const size = 16 + 8 * num(clear.slice(8, 16)), fits = size + 24 <= clear.length, end = fits ? size : clear.length - 24;
  const crcGot = num(clear.slice(end, end + 24).reverse()), crcWant = crc24(clear.slice(0, end), crcInit);
  const status = wrong ? 'missed' : !fits || crcGot !== crcWant ? 'crc' : 'ok';
  return { status, clear, crcGot, crcWant, pdu: toBytes(clear.slice(0, end)) };
}
// A data packet: 2 header bytes, then the payload. An empty one only carries the acknowledgement.
const HANDLE = 0x0010;
const dataPdu = ({ sn, nesn, value }) => {
  const payload = value === undefined ? [] : [...le(4, 2), ...le(4, 2), 0x1B, ...le(HANDLE, 2), value]; // L2CAP length, channel 4 = ATT, "notification", handle, byte
  return [(payload.length ? 2 : 1) | nesn << 2 | sn << 3, payload.length, ...payload];
};
const readData = pdu => ({ nesn: pdu[0] >> 2 & 1, sn: pdu[0] >> 3 & 1, value: (pdu[0] & 3) === 2 && pdu[6] === 0x1B ? pdu[9] : undefined });
const COMPUTER_ADDR = [0x08, 0x1B, 0x17, 0x2A, 0x42, 0xC8], DISPLAY_ADDR = [0x34, 0x12, 0x5D, 0x90, 0x11, 0xD2];
const advPdu = () => { const p = [...COMPUTER_ADDR, 2, 1, 6, 5, 9, ...[...'8BIT'].map(c => c.charCodeAt(0))]; return [0x40, p.length, ...p]; };  // ADV_IND: address, flags, name
const INTERVAL = 24;                                                                   // in steps of 1.25 ms: 30 ms
const connectPdu = s => {
  const map = range(5).map(k => num(range(8).map(i => +s.map.includes(k * 8 + i))));
  const p = [...DISPLAY_ADDR, ...COMPUTER_ADDR, ...le(s.aa, 4), ...le(s.crcInit, 3), 1, ...le(0, 2), ...le(INTERVAL, 2), ...le(0, 2), ...le(100, 2), ...map, s.hop | 5 << 5];
  return [0xC5, p.length, ...p];
};
const readConnect = pdu => {
  const d = pdu.slice(14);
  return { aa: unle(d.slice(0, 4)), crcInit: unle(d.slice(4, 7)), interval: unle(d.slice(10, 12)), hop: d[21] & 31, map: range(37).filter(c => d[16 + (c >> 3)] >> (c & 7) & 1) };
};
// Rules for a new access address (Core specification, Vol 6 Part B, 2.1.2)
const validAddress = aa => {
  const b = toBits(le(aa, 4)), turns = b.slice(1).filter((x, i) => x !== b[i]).length, apart = xorBits(b, toBits(le(ADV.aa, 4))).filter(Boolean).length;
  const top = b.slice(26), by = le(aa, 4);
  return !/0{7}|1{7}/.test(b.join('')) && apart > 1 && turns <= 24 && top.slice(1).filter((x, i) => x !== top[i]).length >= 2 && !by.every(x => x === by[0]);
};
const newSession = rand => {
  let aa; do aa = Math.floor(rand() * 2 ** 32); while (!validAddress(aa));
  return { aa, crcInit: Math.floor(rand() * 2 ** 24), hop: 5 + Math.floor(rand() * 12), map: range(37) };
};
// Channel selection algorithm #1: always the same jump, and a detour if the channel is on the avoid list.
const nextChannel = (last, hop, map) => { const raw = (last + hop) % 37; return { raw, ch: map.includes(raw) ? raw : map[raw % map.length] }; };

/* ============ 9. The radio ============ */
const SPB = 8;                                   // samples per bit. One bit lasts 1 microsecond
const SHIFT = 250;                               // kHz up for a 1, down for a 0
const kernel = (half, f) => { const h = range(2 * half + 1).map(k => f(k - half)), s = h.reduce((a, b) => a + b); return h.map(x => x / s); };
const GAUSS = kernel(2 * SPB, k => Math.exp(-2 * Math.PI ** 2 * 0.25 * (k / SPB) ** 2 / Math.LN2));  // smooths the jumps, BT = 0.5
const CHANNEL_FILTER = kernel(10, k => (k ? Math.sin(2 * Math.PI * 0.65 * k / SPB) / (Math.PI * k) : 2 * 0.65 / SPB) * (0.54 + 0.46 * Math.cos(Math.PI * k / 10))); // passes about 0.65 MHz to each side
// bits in, frequency offset in kHz for every sample out
function modulate(bits) {
  const level = i => bits[Math.max(0, Math.min(bits.length - 1, Math.floor(i / SPB)))] ? SHIFT : -SHIFT;
  return Float32Array.from({ length: bits.length * SPB }, (_, n) => GAUSS.reduce((s, h, k) => s + h * level(n + k - 2 * SPB), 0));
}
// A frequency receiver in noise: spin the wave, add noise, filter to one channel, measure how fast it turns.
function receive(freq, signalDbm, noiseDbm, rand) {
  const n = freq.length, sigma = Math.sqrt(SPB / 2 * 10 ** ((noiseDbm - signalDbm) / 10));
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const I = new Float32Array(n + 20), Q = new Float32Array(n + 20), out = new Float32Array(n);
  let p = 0, pi = 1, pq = 0;
  for (let k = 0; k < n + 20; k++) {
    p += 2 * Math.PI * freq[Math.max(0, Math.min(n - 1, k - 10))] / (1000 * SPB);
    I[k] = Math.cos(p) + sigma * gauss(); Q[k] = Math.sin(p) + sigma * gauss();
  }
  for (let k = 0; k < n; k++) {
    let i = 0, q = 0;
    for (let j = 0; j < 21; j++) { i += CHANNEL_FILTER[j] * I[k + j]; q += CHANNEL_FILTER[j] * Q[k + j]; }
    if (k) out[k] = Math.atan2(q * pi - i * pq, i * pi + q * pq) * 1000 * SPB / (2 * Math.PI);
    pi = i; pq = q;
  }
  out[0] = out[1];
  const bits = range(n / SPB).map(b => { let s = 0; for (let k = 1; k < SPB; k++) s += out[b * SPB + k]; return s > 0 ? 1 : 0; });
  return { freq: out, bits };
}
const TX_DBM = 0, WIFI_DBM = 20, NOISE_DBM = -108;                                     // noise in 1 MHz: -114 dBm from heat plus 6 dB from the receiver itself
const pathLoss = m => 20 * Math.log10(2440) - 28 + 30 * Math.log10(Math.max(m, 0.3));   // ITU-R P.1238 indoor model, office
const WIFI = { 1: 2412, 6: 2437, 11: 2462 };
const hitByWifi = (ch, wifi) => wifi.some(w => Math.abs(mhz(ch) - WIFI[w]) <= 10);
const addDbm = (...v) => 10 * Math.log10(v.reduce((s, x) => s + 10 ** (x / 10), 0));

/* ============ 10. The link: advertise, connect, hop, resend ============ */
const between = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
class Link {
  // env: positions in metres, which Wi-Fi channels are on, how busy they are (0..1), avoid = adaptive hopping
  constructor(env, rand = Math.random) { this.env = env; this.rand = rand; this.time = 0; this.count = 0; this.feed = []; this.got = []; this.stats = { events: 0, failed: 0, sent: 0, resent: 0 }; this.restart(); }
  restart() { this.state = 'advertising'; this.k = 0; this.scan = 0; this.session = null; }
  send(byte) { this.feed.push(byte); }
  signal() { return TX_DBM - pathLoss(between(this.env.computer, this.env.display)); }
  wifiAt(dev) { return WIFI_DBM - 13 - pathLoss(between(this.env.router, this.env[dev])); }  // 20 MHz wide, so 1 MHz of it holds 13 dB less
  // Send one packet through the simulated air and let the other device receive it.
  air(pdu, ch, keys, to) {
    const busy = hitByWifi(ch, this.env.wifi) && this.rand() < this.env.busy, signal = this.signal();
    const noise = busy ? addDbm(NOISE_DBM, this.wifiAt(to)) : NOISE_DBM, sent = pack(pdu, ch, keys);
    const rx = receive(modulate(sent.bits), signal, noise, this.rand), got = unpack(rx.bits, ch, keys);
    return { to, ch, pdu, signal, noise, wifi: busy, sent: sent.bits, bits: rx.bits, freq: rx.freq, result: got.status, got, errors: xorBits(sent.bits, rx.bits).filter(Boolean).length };
  }
  next() {
    const r = this.state === 'advertising' ? this.advertise() : this.state === 'connecting' ? this.connect() : this.event();
    r.n = ++this.count; r.time = this.time;
    return r;
  }
  advertise() {                                  // the computer calls on 37, 38, 39 in turn. The display listens on one of them
    const ch = 37 + this.k, on = 37 + this.scan;
    const r = { kind: 'advert', ch, on, heard: null };
    if (ch === on) { r.heard = this.air(advPdu(), ch, ADV, 'display'); if (r.heard.result === 'ok') { this.state = 'connecting'; this.ch = ch; } }
    if (++this.k === 3) { this.k = 0; this.scan = (this.scan + 1) % 3; this.time += 100; }
    return r;
  }
  connect() {                                    // the display answers on the same channel with the plan for the connection
    const s = newSession(this.rand), pkt = this.air(connectPdu(s), this.ch, ADV, 'computer');
    this.k = 0;
    if (pkt.result !== 'ok') { this.state = 'advertising'; return { kind: 'connect', ch: this.ch, pkt, plan: s }; }
    const heard = readConnect(pkt.got.pdu);      // the computer uses what it really received
    this.session = { ...heard, last: 0 };
    this.a = { tsn: 0, nesn: 0, out: null }; this.b = { tsn: 0, nesn: 0, out: null };
    this.silent = 0; this.met = false; this.state = 'connected';
    return { kind: 'connect', ch: this.ch, pkt, plan: heard };
  }
  // One device builds its next packet: the old one again if it was not acknowledged, otherwise a new one.
  build(me, value) { const again = !!me.out; if (!again) me.out = { value }; return { again, pdu: dataPdu({ sn: me.tsn, nesn: me.nesn, value: me.out.value }) }; }
  // One device reads a good packet: was mine acknowledged, and is this one new?
  take(me, pdu) {
    const d = readData(pdu), acked = me.out && d.nesn !== me.tsn ? me.out : null, fresh = d.sn === me.nesn;
    if (acked) { me.tsn ^= 1; me.out = null; }
    if (fresh) me.nesn ^= 1;
    return { acked, fresh, value: d.value };
  }
  event() {                                      // one connection event: display speaks, computer answers, both on one channel
    const s = this.session, { raw, ch } = nextChannel(s.last, s.hop, s.map);
    s.last = raw; this.time += INTERVAL * 1.25;
    const r = { kind: 'data', ch, raw, down: this.air(this.build(this.b).pdu, ch, s, 'computer'), up: null };
    if (r.down.result === 'ok') { const t = this.take(this.a, r.down.got.pdu); if (t.acked && t.acked.value !== undefined) { r.acked = t.acked.value; this.feed.shift(); } }
    if (r.down.result !== 'missed') {            // even a damaged packet gets an answer
      const m = this.build(this.a, this.feed[0]);
      r.up = this.air(m.pdu, ch, s, 'display'); r.again = m.again; r.value = this.a.out.value;
      if (r.value !== undefined) { this.stats.sent++; if (m.again) this.stats.resent++; }
      if (r.up.result === 'ok') { const t = this.take(this.b, r.up.got.pdu); if (t.value !== undefined) { if (t.fresh) { r.delivered = t.value; this.got.push(t.value); } else r.duplicate = true; } }
    }
    r.failed = [r.down, r.up].find(p => p && p.result !== 'ok');
    this.stats.events++; if (r.failed) this.stats.failed++;
    if (this.env.avoid && r.failed && r.failed.wifi && s.map.length > 2 && s.map.includes(ch)) { s.map = s.map.filter(c => c !== ch); r.dropped = ch; }
    this.silent = r.up && r.up.result === 'ok' ? 0 : this.silent + 1;
    if (r.up && r.up.result !== 'missed') this.met = true;   // even a damaged answer proves that the other side is there
    if (!this.met && this.silent >= 6) r.lost = 'never met'; else if (this.silent * INTERVAL * 1.25 >= 1000) r.lost = 'silence';
    if (r.lost) this.restart();
    return r;
  }
}

const api = { range, num, OP, Sim, srLatch, dLatch, dff, register, halfAdder, fullAdder, alu, memory, SIGNALS, SIG, FETCH, ISA, OPCODE, Computer, faultNets, NAMES, disasm, explain, assemble, PROGRAMS,
  circuit, LED_VOLTS, LED_MAX, ledCircuit, transistors,
  toBits, toBytes, le, ADV, HANDLE, mhz, crc24, crcBits, whitening, xorBits, pack, unpack, dataPdu, readData, advPdu, connectPdu, readConnect, validAddress, newSession, nextChannel, INTERVAL,
  SPB, SHIFT, modulate, receive, TX_DBM, WIFI_DBM, NOISE_DBM, pathLoss, WIFI, hitByWifi, addDbm, between, Link };
return api;
})();
if (typeof module !== 'undefined') module.exports = Engine;
