/* computer.js: Part 3. One simulated computer, and every view that reads it. */

/* ---------- The machine: the only place where the page changes the computer ---------- */
const M = {
  c: new E.Computer(), twin: null, faults: new Map(), diff: null,   // twin: a healthy copy that runs along while something is broken
  hz: 0, owed: 0, outs: [], last: '', views: new Set(), program: 'add', lines: [], loaded: null,
  show() { for (const v of M.views) v(); },
  half() {                                       // the clock flips once
    const c = M.c;
    c.half();
    if (c.clock) { M.last = E.explain(c).text; if (c.on('OUTin')) { M.outs.push(c.read('OUT')); if (M.outs.length > 200) M.outs.shift(); } }
    if (M.twin) { M.twin.half(); M.compare(); }
  },
  compare() {                                    // remember the first moment the broken computer differs from the healthy one
    if (M.diff) return;
    const a = M.c.state(), b = M.twin.state();
    for (const k of ['PC', 'MAR', 'IR', 'A', 'B', 'OUT', 'F', 'step']) if (a[k] !== b[k]) return void (M.diff = { tick: M.c.ticks, what: k, is: a[k], should: b[k] });
    a.ram.forEach((v, i) => { if (!M.diff && v !== b.ram[i]) M.diff = { tick: M.c.ticks, what: 'RAM address ' + i, is: v, should: b.ram[i] }; });
  },
  finish() { if (M.timer) { clearTimeout(M.timer); M.timer = 0; if (M.c.clock) M.half(); } },
  halfStep() { M.pause(); M.finish(); if (!M.c.halted) M.half(); M.show(); },
  step() {                                       // one whole tick, with a short look at the moment the clock is 1
    M.pause(); M.finish();
    if (M.c.halted) return M.show();
    if (!M.c.clock) M.half();
    M.timer = setTimeout(() => { M.finish(); M.show(); }, 450);
    M.show();
  },
  run(hz) { M.finish(); M.hz = hz; M.owed = 0; if (!M.raf) { M.t = performance.now(); M.raf = requestAnimationFrame(M.frame); } M.show(); },
  pause() { M.hz = 0; cancelAnimationFrame(M.raf); M.raf = 0; },
  frame(t) {
    M.raf = 0;
    if (!M.hz) return;
    M.owed = Math.min(M.owed + (t - M.t) * M.hz / 500, M.hz / 5 + 1); M.t = t;   // two halves per tick
    const stop = performance.now() + 9;
    let moved = false;
    while (M.owed >= 1 && !M.c.halted && performance.now() < stop) { M.owed--; M.half(); moved = true; }
    if (M.c.halted) M.pause(); else M.raf = requestAnimationFrame(M.frame);
    if (moved || !M.hz) M.show();
  },
  clear() { M.pause(); clearTimeout(M.timer); M.timer = 0; M.outs = []; M.last = ''; M.diff = null; },
  reset() { M.clear(); M.c.reset(); if (M.twin) M.twin.load(M.ram()).reset(); M.show(); },
  load(bytes) { M.clear(); M.c.load(bytes).reset(); if (M.twin) M.twin.load(bytes).reset(); M.show(); },
  ram: () => range(16).map(a => M.c.peek(a)),
  poke(a, v) { M.c.poke(a, v); if (M.twin) M.twin.poke(a, v); M.show(); },
  fault(id, mode) {                              // mode: 'cut', 0, 1, or null to repair
    if (!M.twin) M.twin = new E.Computer().copyFrom(M.c);
    M.c.fault(id, mode);
    mode === null ? M.faults.delete(id) : M.faults.set(id, mode);
    if (!M.faults.size) { M.twin = null; M.diff = null; }
    M.show();
  },
  repair() { for (const id of [...M.faults.keys()]) M.fault(id, null); },
  // Run until something is true. Used by the "predict" boxes, so they show the real machine at work.
  async until(done, hz = 3000, limit = 20000) {
    M.finish(); M.pause();
    for (let left = limit; left > 0 && !done(M.c) && !M.c.halted;) {
      const batch = Math.max(1, Math.round(hz / 30));
      for (let k = 0; k < batch && left > 0 && !done(M.c) && !M.c.halted; k++, left--) M.half();
      M.show();
      await new Promise(r => setTimeout(r, hz < 30 ? 500 / hz : 16));
    }
  },
};

/* ---------- The board ---------- */
const BLOCK = {
  PC: ['program counter', 4], MAR: ['memory address', 4], RAM: ['16 bytes', 8], IR: ['instruction', 8],
  A: ['register', 8], ALU: ['adds, subtracts', 8], B: ['register', 8], OUT: ['display', 8],
};
const TALKS = ['PC', 'RAM', 'IR', 'A', 'ALU'], CLOCKED = ['PC', 'MAR', 'RAM', 'IR', 'A', 'B', 'OUT'];
const LAMP = {
  PCout: ['PC', 'out'], PCin: ['PC', 'in'], PCinc: ['PC', '+1'], Ain: ['A', 'in'], Aout: ['A', 'out'], MARin: ['MAR', 'in'], ALUout: ['ALU', 'out'], SUB: ['sub-', 'tract'],
  FLAGin: ['flags', 'in'], RAMout: ['RAM', 'out'], RAMin: ['RAM', 'in'], Bin: ['B', 'in'], IRin: ['IR', 'in'], IRout: ['IR', 'out'], OUTin: ['OUT', 'in'], HLT: ['halt', ''], END: ['last', 'step'],
};
// What a module is doing right now, and its line of detail. The flat board and the 3D one use the same words.
const doing = m => {
  const c = M.c, talk = TALKS.includes(m) && c.on(m + 'out'), take = m !== 'ALU' && c.on(m + 'in'), inc = m === 'PC' && c.on('PCinc');
  if (!talk && !take && !inc) return null;
  return { full: talk || !!c.clock, text: talk && take ? 'both ways' : talk ? 'to bus' : c.clock ? inc && !take ? 'counted' : 'stored' : inc && !take ? 'counts' : 'from bus' };
};
const detail = m => { const c = M.c; return m === 'RAM' ? 'address ' + c.read('MAR') : m === 'IR' ? E.disasm(c.read('IR')) : m === 'ALU' ? `${c.read('A')} ${c.on('SUB') ? '−' : '+'} ${c.read('B')}` : ''; };
const asButton = (g, label, go) => {
  g.setAttribute('role', 'button'); g.setAttribute('tabindex', 0); g.setAttribute('aria-label', label);
  g.addEventListener('click', go);
  g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
  return g;
};
/* Draws the whole computer for a given width. open(id) opens a module, pick(id) chooses a wire in "Break it". */
function drawBoard(W, open, pick) {
  const wide = W >= 820, c = M.c, S = c.sim, id = n => S.id.get(n), on = n => S.val[n], live = [];
  const back = s('g'), front = s('g'), svg = s('svg', { class: wide ? 'board' : 'board narrow', width: W, role: 'group', 'aria-label': 'The computer. Every module is a button that opens it.' }, back, front);
  const gap = wide ? 26 : 44, x0 = wide ? 142 : 8, cols = wide ? 4 : 2, cw = Math.floor((W - x0 - 8 - (cols - 1) * gap) / cols), p = Math.min(24, (cw - 8) / 8), size = Math.min(18, p - 1.5);
  const snug = wide && cw < 168;                 // three-digit numbers then go one line lower, clear of the "to bus" label
  const X = k => x0 + k * (cw + gap), bh = wide ? 116 : 72, bp = wide ? 12 : 7, air = wide ? 18 : 12, band = 7 * bp + 2 * air;
  const text = (x, y, t, k, to = front) => to.appendChild(s('text', { class: k, x, y, text: t }));
  const flag = (e, n) => { live.push(() => cls(e, 'hi', on(n))); return e; };
  const line = (d, n, to = back) => flag(to.appendChild(s('path', { class: 'w', d })), n);
  const place = {};                              // where every module sits, for the wires

  // The bus: eight lines that every module shares
  const bus = (yb, x1, x2, lx, more) => {
    range(8).forEach(i => {
      const e = back.appendChild(s('path', { class: 'w busline', d: `M${x1} ${yb + (7 - i) * bp}H${x2}` }));
      live.push(() => { const v = S.forced.has(id('bus.' + i)) ? on(id('bus.' + i)) : S.bus('bus.' + i); cls(e, 'hi', v == 1); cls(e, 'z', v === 'z'); cls(e, 'x', v === 'x'); cls(e, 'held', M.faults.has('bus.' + i)); });
    });
    const mid = yb + 3.5 * bp;
    if (!wide) back.append(s('rect', { class: 'label', x: lx - 27, y: yb - 6, width: 54, height: 7 * bp + 12 }));
    text(lx, mid - 14, 'bus', 'sub mid'); if (more) text(lx, mid - 28, more, 'sub mid');
    const v = text(lx, mid + 9, '', 'value mid'), note = text(lx, mid + 26, '', 'sub mid');
    live.push(() => {
      const st = range(8).map(i => S.bus('bus.' + i));
      say(v, c.read('BUS')); say(note, st.includes('x') ? 'conflict' : st.every(z => z === 'z') ? 'nobody' : '');
      cls(note, 'bad', st.includes('x'));
    });
  };
  const wires = (m, x, y, yb, up) => {           // from a module's LEDs to its own bus lines
    range(BLOCK[m][1]).forEach(i => {
      const bx = x + cw / 2 + (3.5 - i) * p, by = yb + (7 - i) * bp, key = `${m}:${i}`, n = id('bus.' + i);
      const w = back.appendChild(s('path', { class: 'w tap', d: `M${bx} ${y}V${by}` })), dot = back.appendChild(s('circle', { class: 'dot', cx: bx, cy: by, r: 3 }));
      const x1 = back.appendChild(s('text', { class: 'cutmark', x: bx, y: (y + (up ? yb + 7 * bp : yb)) / 2 + 5, text: '✕' }));
      const hit = back.appendChild(s('path', { class: 'hit', d: `M${bx} ${y}V${by}` }));
      hit.addEventListener('click', () => pick(key));
      live.push(() => {
        const act = c.on(m + 'in') || c.on(m + 'out'), broken = M.faults.has(key);
        cls(w, 'hi', on(n)); cls(dot, 'hi', on(n)); cls(w, 'idle', !act); cls(dot, 'idle', !act); cls(w, 'cut', broken); cls(x1, 'show', broken);
      });
    });
  };
  // One module: name, value, a line of detail, and its LEDs on the side that faces the bus
  const block = (m, k, y, ledsOnTop, yb) => {
    const x = X(k), [name, n] = BLOCK[m], ly = ledsOnTop ? 15 : bh - 15, ty = ledsOnTop ? 30 : 0;
    place[m] = { x, y };
    wires(m, x, ledsOnTop ? y : y + bh, yb, ledsOnTop);
    const g = front.appendChild(s('g', { class: 'block', transform: `translate(${x} ${y})` }, s('rect', { class: 'plate', width: cw, height: bh, rx: 6 })));
    text(9, ty + 20, m, 'code', g);
    if (wide) text(9, ty + 39, name, 'sub', g);
    const note = text(9, ty + (wide ? 66 : 37), '', wide ? 'note' : 'sub', g), src = { ALU: 'ALU', RAM: 'RAM' }[m] || m;
    let shown;
    if (m === 'OUT') { shown = display(cw - (wide ? 68 : 58), ty + 10, wide ? 1.15 : 0.95); g.append(shown); live.push(() => setDisplay(shown, c.read('OUT'))); }
    else { shown = text(cw - 9, ty + (snug ? 44 : wide ? 24 : 20), '', 'value end', g); live.push(() => say(shown, c.read(src))); }
    range(n).forEach(i => { const e = g.appendChild(led(cw / 2 + (3.5 - i) * p, ly, size)), net = c.wires[m][i]; live.push(() => setLed(e, on(net))); });
    // What it is doing right now
    const low = snug && m === 'OUT', pw = wide ? 62 : m === 'ALU' ? 45 : 58, px = low ? 8 : wide ? 54 : m === 'ALU' ? 46 : m === 'OUT' ? 6 : cw - 64, py = low ? 50 : wide || m === 'ALU' ? 6 : 23;
    const pill = g.appendChild(s('g', { class: 'pill', transform: `translate(${px} ${ty + py})` }, s('rect', { width: pw, height: 18, rx: 9 }), s('text', { x: pw / 2, y: 13.5 })));
    live.push(() => {
      const does = doing(m);
      cls(pill, 'show', does); cls(g, 'busy', does); cls(g, 'broken', [...M.faults.keys()].some(f => f.startsWith(m + '.'))); cls(pill, 'full', does?.full);
      if (does) say(pill.lastChild, does.text);
      say(note, wide ? detail(m) : detail(m).replace('address', 'at'));
    });
    if (m === 'ALU') {                           // the two flag flip-flops sit right behind the ALU
      const fx = wide ? cw - 78 : cw - 62;
      ['C', 'Z'].forEach((f, i) => { const e = g.appendChild(led(fx + i * (wide ? 44 : 34) + 22, ty + (wide ? 61 : 31), 15)); text(fx + i * (wide ? 44 : 34) + 11, ty + (wide ? 66 : 36), f, 'sub end', g); live.push(() => setLed(e, on(c.wires.F[i]))); });
    }
    if (CLOCKED.includes(m) && wide) {           // its clock pin
      const e = g.appendChild(s('g', { class: 'ck', transform: `translate(${cw - 40} ${ty + 61})` }, s('path', { d: 'M0 -5L9 0L0 5Z' }), s('text', { class: 'sub', x: 13, y: 5, text: 'clk' })));
      if (m !== 'OUT') flag(e, id(m + '.clk')); else e.remove();
    }
    asButton(g, `Open ${E.NAMES[m]}`, () => open(m));
    live.push(() => { const a = `Open ${E.NAMES[m]}. It shows ${c.read(src)}.`; if (g.getAttribute('aria-label') !== a) g.setAttribute('aria-label', a); });
  };
  const ribbon = (nets, x1, x2, y, step) => {    // direct wires between two neighbours
    nets.forEach((n, k) => line(`M${x1} ${y + (nets.length - 1 - k) * step}H${x2}`, n));
    const dir = Math.sign(x2 - x1), my = y + (nets.length - 1) * step / 2;
    back.append(s('path', { class: 'arrow', d: `M${x2} ${my}l${-8 * dir} -5v10z` }));
  };
  const small = (x, y, w, hh, title, what, build) => {
    const g = front.appendChild(s('g', { class: 'block', transform: `translate(${x} ${y})` }, s('rect', { class: 'plate', width: w, height: hh, rx: 6 })));
    build(g); asButton(g, title, () => open(what));
    return g;
  };
  const clockBlock = (x, y, w, hh) => small(x, y, w, hh, 'Open the clock', 'CLK', g => {
    text(9, wide ? 20 : 27, 'Clock', 'code', g);
    const e = g.appendChild(led(wide ? 25 : w - 22, wide ? 48 : 22, wide ? 30 : 26)), t = text(wide ? 48 : 66, wide ? 53 : 27, '', 'sub', g), hz = wide ? text(9, 98, '', 'sub', g) : null;
    live.push(() => { setLed(e, c.clock); say(t, 'tick ' + c.ticks); cls(g, 'busy', c.clock); if (hz) say(hz, c.halted ? 'halted' : M.hz ? M.hz + ' Hz' : 'waiting'); });
  });
  const stepBlock = (x, y, w, hh) => small(x, y, w, hh, 'Open the step counter', 'STEP', g => {
    text(9, wide ? 20 : 27, 'Step', 'code', g);
    const pp = wide ? 17.6 : 23, xx = wide ? 13 : w - 4.5 * pp - 4;
    c.wires.T.forEach((n, k) => {
      const e = g.appendChild(led(xx + k * pp, wide ? 50 : 17, 16)), t = text(xx + k * pp, wide ? 72 : 38, 'T' + k, 'sub mid', g);
      live.push(() => { setLed(e, on(n)); cls(t, 'now', on(n)); });
    });
    if (wide) { const t = text(9, 98, '', 'note', g); live.push(() => say(t, E.disasm(c.read('IR')))); }
  });
  const lampAt = (sig, x, y, two) => {
    const g = front.appendChild(s('g', { class: 'lamp', transform: `translate(${x} ${y})` }, s('rect', { class: 'hit', x: -22, y: -14, width: 44, height: two ? 48 : 40 }), led(0, 0, 17)));
    if (two) { text(0, 24, LAMP[sig][0], 'sub mid', g); text(0, 38, LAMP[sig][1], 'sub mid', g); } else text(0, 23, E.SIGNALS[sig], 'sub mid', g);
    asButton(g, `Control signal ${E.SIGNALS[sig]}`, e => { e.stopPropagation(); M.breaking ? pick('ctl.' + sig) : open('CTL', sig); });
    live.push(() => { setLed(g.children[1], c.on(sig)); cls(g, 'on', c.on(sig)); cls(g, 'broken', M.faults.has('ctl.' + sig)); });
  };
  const status = (x, y) => { const t = text(x, y, '', 'sub'); live.push(() => say(t, `Control logic sees: ${E.disasm(c.read('IR')).split(' ')[0]}, step T${c.step}, carry ${on(c.wires.F[0])}, zero ${on(c.wires.F[1])}`)); };

  let H;
  if (wide) {
    const y1 = 4, yb = y1 + bh + air, y2 = yb + 7 * bp + air, yl = y2 + bh + 42;
    bus(yb, x0 - 26, W - 6, 64, '');
    ['PC', 'MAR', 'RAM', 'IR'].forEach((m, k) => block(m, k, y1, false, yb));
    ['A', 'ALU', 'B', 'OUT'].forEach((m, k) => block(m, k, y2, true, yb));
    clockBlock(16, y1, 96, bh); stepBlock(16, y2, 96, bh);
    ribbon(c.wires.MAR, X(1) + cw, X(2), y1 + 36, 7);
    ribbon(c.wires.A, X(0) + cw, X(1), y2 + 42, 6);
    ribbon(c.wires.B, X(2), X(1) + cw, y2 + 42, 6);
    const plate = back.appendChild(s('rect', { class: 'plate strip', x: 16, y: yl - 15, width: W - 24, height: 84, rx: 6 }));
    plate.addEventListener('click', () => open('CTL'));
    // Each lamp stands below the module it controls. Wires to the top row go up between the modules.
    [['PCout', 'PCin', 'PCinc', 'Ain', 'Aout'], ['MARin', 'ALUout', 'SUB', 'FLAGin'], ['RAMout', 'RAMin', 'Bin'], ['IRin', 'IRout', 'OUTin']].forEach((sigs, k) => sigs.forEach((sig, j) => {
      const x = X(k) + (j + 0.5) * cw / sigs.length, n = c.ctl[sig], top = ['PC', 'MAR', 'RAM', 'IR'][k], up = sig.startsWith(top) ? sigs.filter(q => q.startsWith(top)).length : 0;
      if (up) { const gx = X(k) - (up - j) * 6 - 2, py = y1 + 78 + j * 10; line(`M${x} ${yl - 9}V${y2 + bh + 24 - j * 6}H${gx}V${py}H${X(k)}`, n); }
      else line(`M${x} ${yl - 9}V${y2 + bh}`, n);
      lampAt(sig, x, yl, true);
    }));
    line(`M40 ${yl - 9}V${y2 + bh + 12}H8V${y1 + 80}H16`, c.ctl.HLT); lampAt('HLT', 40, yl, true);
    line(`M88 ${yl - 9}V${y2 + bh}`, c.ctl.END); lampAt('END', 88, yl, true);
    status(26, yl + 60);
    H = yl + 74;
  } else {
    let y = 2;
    clockBlock(X(0), y, cw + 12, 46); stepBlock(X(0) + cw + 20, y, cw + gap - 20, 46);
    y += 54;
    const rows = [[['PC', 'IR'], false], [['MAR', 'RAM'], true], [['A', 'ALU'], false], [['OUT', 'B'], true]];
    rows.forEach(([ms, leds], r) => {
      const yb = leds ? y - air - 7 * bp : y + bh + air;
      if (!leds) bus(yb, 4, W - 4, X(0) + cw + gap / 2, r ? 'same' : '');
      ms.forEach((m, k) => block(m, k, y, leds, yb));
      if (r === 1) ribbon(c.wires.MAR, X(0) + cw, X(1), y + 26, 7);
      if (r === 2) ribbon(c.wires.A, X(0) + cw, X(1), y + 12, 6);
      y += bh + (leds ? 8 : band);
    });
    const n = 6, dx = (W - 12) / n;
    back.append(s('rect', { class: 'plate strip', x: 4, y: y + 2, width: W - 8, height: 144, rx: 6 }));
    ['PCout', 'PCin', 'PCinc', 'MARin', 'RAMout', 'RAMin', 'IRin', 'IRout', 'Ain', 'Aout', 'Bin', 'OUTin', 'ALUout', 'SUB', 'FLAGin', 'HLT', 'END'].forEach((sig, k) => lampAt(sig, 6 + (k % n + 0.5) * dx, y + 17 + Math.floor(k / n) * 41, false));
    status(12, y + 137);
    H = y + 150;
  }
  svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.update = () => { for (const f of live) f(); };
  svg.update();
  return svg;
}

/* ---------- Inside a module ---------- */
const scroller = (...kids) => h('div', { class: 'scroll' }, kids);
const ends = { left: '7', right: '0' };
// The eight columns of an adder, as you would write them on paper
function sumTable(S, name, a, b, sub, pick) {
  const t = h('table', { class: 'sum' }), row = (label, f, k) => {
    const r = h('tr', { class: k }, h('th', { scope: 'row', text: label })), cells = range(8).map(q => 7 - q).map(i => { const d = h('td'); r.append(d); return [d, i]; }), dec = r.appendChild(h('td', { class: 'dec' }));
    t.append(r); return [cells, dec, f];
  };
  const v = n => S.get(n);
  const rows = [row('carry in', i => i ? v(`${name}.${i - 1}.c`) : v(sub), 'thin'), row('A', i => v(a(i))), row('B', i => v(b(i))), row('B as used', i => v(`${name}.${i}.b`)), row('result', i => v(`${name}.${i}.s`), 'total')];
  const labels = ['', '', '', 'when subtracting', ''];
  t.update = i0 => rows.forEach(([cells, dec, f], r) => {
    cells.forEach(([d, i]) => { say(d, f(i)); cls(d, 'hi', f(i)); cls(d, 'pick', i === i0); });
    if (r === 3) say(t.rows[3].cells[0], v(sub) ? 'B flipped' : 'B unchanged');
    say(dec, r === 0 ? '' : '= ' + E.num(range(8).map(f)));
  });
  if (pick) t.addEventListener('click', e => { const k = e.target.cellIndex; if (k >= 1 && k <= 8) pick(8 - k); });
  return t;
}
const REG = {
  MAR: { from: i => `MAR.in.${i}`, load: 'ctl.MARin', loadLabel: 'MAR in' }, IR: { from: i => `IR.in.${i}`, load: 'ctl.IRin', loadLabel: 'IR in', out: true },
  A: { from: i => `A.in.${i}`, load: 'ctl.Ain', loadLabel: 'A in', out: true }, B: { from: i => `B.in.${i}`, load: 'ctl.Bin', loadLabel: 'B in' }, OUT: { from: i => `OUT.in.${i}`, load: 'ctl.OUTin', loadLabel: 'OUT in' },
};
const drawings = {
  PC(i) {
    const p = 'PC.' + i, x = 320, f = ffAt(x, 40, p, 'PC.clk'), carry = i ? `PC.${i - 1}.ha.c` : 'ctl.PCinc';
    return {
      w: 965, h: 300, label: 'One bit of the program counter', boxes: f.boxes,
      gates: { ...f.gates, [p + '.ha.s']: [90, 60], [p + '.ha.c']: [90, 130], 'PC.nojump': [130, 190], [p + '.keep']: [190, 68], [p + '.take']: [190, 226], [p + '.d']: [264, 80] },
      inputs: { [carry]: [70, 138, i ? 'carry in' : 'PC +1'], 'ctl.PCin': [70, 234, 'PC in'], [`PC.in.${i}`]: [150, 254, 'bus'], 'PC.clk': [x, 256, 'clock'] },
      via: { ...f.via, [p + '.ha.s>0']: [x + 505, 12, 76], [p + '.ha.c>0']: [x + 505, 12, 76], [p + '.ha.s>1']: [84], [p + '.keep>1']: [183], [p + '.d>1']: [244], 'PC.nojump>0': [110], [p + '.take>1']: [110, 234], [p + '.take>0']: [166] },
      tri: [{ x: x + 535, y: 96, data: p + '.s.q', on: 'PC.oe.' + i, out: 'bus.' + i, label: 'PC out' }], outputs: { ['bus.' + i]: [x + 600, 96, 'bus'], [p + '.ha.c']: [152, 130, 'carry'] },
    };
  },
  ALU(i) {                                       // the same adder column as in Part 2, plus the switch to the bus
    const p = 'ALU.' + i, L = adderBit(i), name = { ['A' + i]: `A.${i}.s.q`, ['B' + i]: `B.${i}.s.q`, SUB: 'ctl.SUB' };
    return { ...L, w: 760, inputs: Object.fromEntries(Object.entries(L.inputs).map(([n, v]) => [name[n] || n, v])),
      tri: [{ x: 510, y: 68, data: p + '.s', on: 'ALU.oe.' + i, out: 'bus.' + i, label: 'ALU out' }], outputs: { ['bus.' + i]: [590, 68, 'bus'], [p + '.c']: L.outputs[p + '.c'] } };
  },
  RAM(w, b) {
    const p = `RAM.${w}.${b}`, l = latchAt(225, 84, p, false), we = 'RAM.we.' + w, nd = 'RAM.nd.' + b;
    return {
      w: 690, h: 262, label: 'One memory cell',
      gates: { ...l.gates, ['RAM.word.' + w]: [82, 50], [we]: [188, 188], [nd]: [285, 124], [p + '.read']: [528, 58] },
      inputs: { ['RAM.in.' + b]: [225, 124, 'bus'], 'RAM.write': [140, 196, 'write'] }, outputs: { [p + '.read']: [592, 58, 'RAM output'] },
      stubs: Object.fromEntries(range(4).map(i => [`RAM.word.${w}>${i}`, w >> i & 1 ? 'a' + i : 'not a' + i])),
      via: { ...l.via, [we + '>0']: [150], [p + '.read>1']: [515], [nd + '>0']: [270] },
    };
  },
  CLK: () => ({ w: 560, h: 170, label: 'Clock gate', gates: { 'clk.run': [150, 108], clk: [250, 58] }, inputs: { osc: [110, 50, 'oscillator'], 'ctl.HLT': [110, 108, 'halt'] }, outputs: { clk: [350, 58, 'clock to all modules'] }, via: { 'clk>1': [225] } }),
  STEP: () => {
    const x = k => 130 + (k - 1) * 165, L = { w: 800, h: 250, label: 'Step counter', gates: { 'T.0': [52, 88], 'T.more': [70, 176], 'T.clk': [70, 216] }, chips: [], inputs: { 'ctl.END': [60, 176, 'last'], clk: [60, 216, 'clock'] }, via: {}, outputs: {} };
    range(4).map(k => k + 1).forEach(k => {
      L.gates[`T.${k}.d`] = [x(k), 96];
      L.chips.push({ id: 'ff' + k, x: x(k) + 58, y: 76, w: 66, h: 72, label: 'T' + k, ins: [[`T.${k}.d`, 'D', 20], ['T.clk', '>', 44]], outs: [[`T.${k}.s.q`, 'Q', 20]] });
      L.via[`T.${k}.d>1`] = [x(k) - 12]; L.via[`ff${k}<1`] = [x(k) + 46]; L.via[`T.${k}.d>0`] = [k > 1 ? x(k) - 20 : 118];
      L.via['T.0>' + (k - 1)] = [x(k) + 134, 48 - k * 9, 44 - k * 8];
    });
    return L;
  },
  CTL(sig) {                                     // one AND gate per "instruction and step", one OR gate that collects them
    const S = M.c.sim, L = { gates: {}, inputs: {}, outputs: {}, via: {}, stubs: {} }, terms = M.c.terms[sig].map(n => S.names[n]), step = 40, top = 34, mid = top + (terms.length - 1) * step / 2, out = 'ctl.' + sig;
    const nice = n => n.startsWith('op.') ? n.slice(3) : /^T\.(\d)/.test(n) ? 'step T' + n[2] : n === 'F.0.s.q' ? 'carry' : n === 'F.1.s.q' ? 'zero' : n;
    terms.forEach((t, k) => {
      const y = top + k * step;
      if (t.startsWith('T.')) L.inputs[t] = [205, y, nice(t)];
      else {
        const add = (name, x, yy) => { L.gates[name] = [x, yy]; S.gates[S.drv[S.id.get(name)]].in.forEach((n, q) => { const nn = S.names[n]; if (S.gates[S.drv[n]] && /^\w+\.\d$/.test(nn) && !nn.startsWith('T.')) add(nn, x - 105, yy); else L.stubs[`${name}>${q}`] = nice(nn); }); };
        add(t, 170, y);
      }
      L.via[`${out}>${k}`] = terms.length > 1 ? [240 + Math.abs(k - (terms.length - 1) / 2) * 7] : undefined;
    });
    L.gates[out] = [300, mid]; L.outputs[out] = [395, mid, E.SIGNALS[sig]];
    return { ...L, w: 520, h: top + (terms.length - 1) * step + 34, label: `How "${E.SIGNALS[sig]}" is made` };
  },
};
const ABOUT = {
  PC: 'It holds the address of the next instruction. Each bit has a half adder that can add 1, a switch that can take a new value from the bus instead (that is a jump), and a flip-flop that remembers.',
  MAR: 'It holds the address that RAM looks at. In front of each flip-flop, three gates choose: the new bit from the bus, or the old bit once more.',
  RAM: 'Sixteen rows of eight latches. The address opens one row, and only that row can be read or written. Pick any bit to see its gates.',
  IR: 'It holds the instruction that is running now. The upper 4 bits go to the control logic. The lower 4 bits are an address or a small number and can go back to the bus.',
  A: 'It holds the number the computer is working with. The output switch on the right decides whether A talks to the bus. A always feeds the ALU.',
  B: 'It holds the second number for the ALU. It has no output switch, so it can never talk to the bus.',
  OUT: 'It keeps a number for the display, so the number stays while the computer works on.',
  ALU: 'Eight full adders in a chain, each handing its carry to the next. With "subtract" on, every bit of B is flipped and the first carry is 1. That gives A minus B. Pick a column to see its gates.',
  CLK: 'The oscillator goes 0, 1, 0, 1 for ever. An AND gate lets it through to all modules until HLT switches on "halt".',
  STEP: 'Four flip-flops pass a single 1 along: T1, T2, T3, T4. If none of them holds it, the step is T0. "Last step" stops the 1, so the next step is T0 again. They move when the clock goes down, so the control signals are ready before it goes up.',
  CTL: 'Every row is an instruction, every column a step. The cell says which signals are on. The marked cell is where the computer is now.',
};
const TITLE = { PC: 'Program counter', MAR: 'Memory address register', RAM: 'RAM', IR: 'Instruction register', A: 'A register', B: 'B register', OUT: 'Output register', ALU: 'ALU (arithmetic logic unit)', CLK: 'Clock', STEP: 'Step counter', CTL: 'Control logic' };
// Builds the inside view of one module. sel: bit, cell or signal to show first
function inside(id, sel) {
  const S = M.c.sim, box = h('div', { class: 'inside' }), pic = h('div', { class: 'scroll' }), live = [];
  let drawing;
  const show = L => { drawing = schematic(S, L); pic.replaceChildren(drawing); };
  box.append(h('p', { text: ABOUT[id] }));
  const bitPick = (n, go) => choice('Which bit', range(n).map(k => [n - 1 - k, 'bit ' + (n - 1 - k)]), 0, v => go(+v));
  if (REG[id]) {
    const n = BLOCK[id][1], row = h('p', { class: 'readout' }), go = i => show(registerBit(id, i, { fromLabel: 'bus', ...REG[id] }));
    live.push(() => say(row, `${TITLE[id]} now holds ${bits(M.c.read(id), n)} = ${M.c.read(id)}` + (id === 'IR' ? `, which means ${E.disasm(M.c.read('IR'))}` : '')));
    box.append(row, bitPick(n, go)); go(0);
  } else if (id === 'PC') { box.append(bitPick(4, i => show(drawings.PC(i)))); show(drawings.PC(0)); }
  else if (id === 'ALU') {
    let i = 0;
    const t = sumTable(S, 'ALU', k => `A.${k}.s.q`, k => `B.${k}.s.q`, 'ctl.SUB', k => { i = k; show(drawings.ALU(i)); t.update(i); });
    const f = h('p', { class: 'readout' });
    live.push(() => t.update(i), () => say(f, `Carry out ${S.get('ALU.7.c')}, result is zero: ${S.get('ALU.zero') ? 'yes' : 'no'}. The flags remember: carry ${S.get('F.0.s.q')}, zero ${S.get('F.1.s.q')}.`));
    box.append(scroller(t), f); show(drawings.ALU(0));
  } else if (id === 'RAM') {
    const grid = h('div', { class: 'cells' }), all = [];
    let at = sel || [M.c.read('MAR'), 0];
    range(16).forEach(w => {
      const row = grid.appendChild(h('div', { class: 'cellrow' }, h('b', { text: w })));
      range(8).map(k => 7 - k).forEach(b => { const e = row.appendChild(h('button', { type: 'button', 'aria-label': `Address ${w}, bit ${b}`, onclick: () => { at = [w, b]; show(drawings.RAM(w, b)); live.forEach(f => f()); } })); all.push([e, w, b]); });
      const d = row.appendChild(h('span')); live.push(() => { cls(row, 'open', M.c.read('MAR') === w); say(d, M.c.peek(w)); });
    });
    live.push(() => all.forEach(([e, w, b]) => { const v = S.val[M.c.cells[w][b].q]; say(e, v); cls(e, 'hi', v); cls(e, 'pick', w === at[0] && b === at[1]); }));
    box.append(h('div', { class: 'split' }, grid, h('div', {}, h('p', { class: 'readout', text: 'The gates of the picked bit. "a0" to "a3" are the address.' }), pic)));
    show(drawings.RAM(...at));
  } else if (id === 'CTL') {
    const t = h('table', { class: 'control' }, h('tr', {}, ['', 'T0', 'T1', 'T2', 'T3', 'T4'].map(x => h('th', { scope: 'col', text: x }))));
    const nice = line => line.split(' ').map(w => { const [n, f] = w.split('?').reverse(); return E.SIGNALS[n] + (f ? ` if ${f === 'C' ? 'carry' : 'zero'}` : ''); });
    const rows = E.ISA.map((ins, r) => {
      const tr = h('tr', {}, h('th', { scope: 'row', text: ins.name }));
      if (!r) E.FETCH.forEach(line => tr.append(h('td', { rowspan: E.ISA.length, class: 'fetch' }, h('b', { text: 'the same for every instruction' }), nice(line).join(', '))));
      tr.append(...range(3).map(k => h('td', {}, ins.steps[k] ? nice(ins.steps[k]).join(', ') : null)));
      t.append(tr); return [ins, tr];
    });
    live.push(() => rows.forEach(([ins, tr], r) => { const here = M.c.read('IR') >> 4 === ins.code, k = M.c.step; cls(tr, 'here', here && k > 1); [...tr.cells].forEach((d, q) => cls(d, 'now', r ? here && q === k - 1 : q === k + 1 && (k < 2 || here))); }));
    const pick = h('select', { 'aria-label': 'Control signal', onchange: () => show(drawings.CTL(pick.value)) }, E.SIG.map(q => h('option', { value: q, text: E.SIGNALS[q] })));
    pick.value = sel || 'MARin';
    box.append(scroller(t), h('p', { class: 'readout' }, 'Gates that make the signal ', pick, '. An instruction name is 1 while its code is in the instruction register.')); show(drawings.CTL(pick.value));
  } else show(drawings[id]());
  if (id !== 'RAM') box.append(pic);
  box.update = () => { live.forEach(f => f()); drawing.update(); };
  box.update();
  return box;
}

/* ---------- The deck: what is happening now, and the clock buttons ---------- */
function deck() {
  const step = h('b', { class: 'stepno' }), ins = h('span'), text = h('p', { class: 'story' }), why = h('p', { class: 'why' }), last = h('p', { class: 'why last' });
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000], near = hz => steps.reduce((b, v, i) => Math.abs(v - hz) < Math.abs(steps[b] - hz) ? i : b, 0);
  let hz = 1;
  const slow = button('Slow', () => go(1)), fast = button('Fast', () => go(100)), pause = button('Pause', () => { M.pause(); M.show(); });
  const go = v => { hz = v; speed.set(near(v)); M.run(v); };
  const speed = slider('speed', 'Speed', { min: 0, max: steps.length - 1, step: 1, value: 0, show: i => `${steps[i]} tick${steps[i] > 1 ? 's' : ''} a second`, set: i => { hz = steps[i]; if (M.hz) M.run(hz); } });
  const box = h('div', { class: 'deck' },
    h('div', { class: 'nowbox' }, h('div', { class: 'where' }, step, ins), h('div', { class: 'says', 'aria-live': 'polite' }, text, why, last)),
    h('div', { class: 'keys' }, button('Step', M.step, { class: 'main', title: 'One full clock tick: up and down again' }), button('Half step', M.halfStep, { class: 'half', title: 'Flip the clock once' }), slow, fast, pause, button('Reset', M.reset)), speed);
  box.update = () => {
    const c = M.c, busy = M.hz > 12, e = busy ? null : E.explain(c);
    say(step, 'T' + c.step); say(ins, c.step > 1 ? E.disasm(c.read('IR')) : 'fetch');
    say(text, busy ? `Running at ${M.hz} ticks a second.` : e.text); say(why, busy ? 'Too fast to read each step. Press Pause to look closely.' : e.why);
    say(last, busy || c.clock || !M.last ? '' : 'Before that: ' + M.last);
    slow.setAttribute('aria-pressed', M.hz > 0 && M.hz <= 1); fast.setAttribute('aria-pressed', M.hz >= 100); pause.disabled = !M.hz;
  };
  return box;
}

/* ---------- Program and RAM ---------- */
const PROGRAM_KEYS = Object.keys(E.PROGRAMS);
const source = k => k === 'mine' ? store.get('mine') || E.PROGRAMS.add.text : E.PROGRAMS[k].text;
function programTab() {
  const pick = h('select', { id: 'example' }, PROGRAM_KEYS.map(k => h('option', { value: k, text: `${E.PROGRAMS[k].name}: ${E.PROGRAMS[k].about}` })), h('option', { value: 'mine', text: 'Your own program' }));
  const edit = h('textarea', { id: 'editor', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off', rows: 17, 'aria-label': 'Program text' }), gutter = h('pre', { class: 'gutter', 'aria-hidden': 'true' });
  const errors = h('div', { class: 'errors', role: 'status' }), changed = h('p', { class: 'hint' }), shown = h('p', { class: 'hint' });
  let sel = 14, result;
  const check = () => {
    result = E.assemble(edit.value);
    const bad = new Set(result.errors.map(e => e.line)), n = Math.max(edit.value.split('\n').length, 1);
    gutter.replaceChildren(...range(n).map(i => h('span', { class: bad.has(i + 1) ? 'bad' : '', text: (bad.has(i + 1) ? '✕' : '') + (i + 1) + '\n' })));
    errors.replaceChildren(...result.errors.slice(0, 4).map(e => h('p', {}, h('b', { text: `Line ${e.line}: ` }), e.msg)), ...(result.errors.length > 4 ? [h('p', { text: `And ${result.errors.length - 4} more.` })] : []));
    load.disabled = result.errors.length > 0;
  };
  const put = () => { if (result.errors.length) return; M.lines = result.lines; M.loaded = result.bytes; M.program = pick.value; M.load(result.bytes); };
  const load = button('Load into RAM', put, { class: 'main' });
  const choose = k => { pick.value = k; edit.value = source(k); edit.scrollTop = 0; store.set('program', k); check(); put(); };
  pick.addEventListener('change', () => choose(pick.value));
  edit.addEventListener('input', () => { pick.value = 'mine'; store.set('mine', edit.value); store.set('program', 'mine'); check(); });
  edit.addEventListener('scroll', () => { gutter.scrollTop = edit.scrollTop; });
  const rows = range(16).map(a => { const r = h('button', { type: 'button', class: 'ramrow', onclick: () => { sel = a; box.update(); } }, h('b', { text: a }), h('code'), h('span'), h('i')); return r; });
  const flip = switches('Byte', () => M.c.peek(sel), v => M.poke(sel, v)), where = h('p', { class: 'hint' });
  const box = h('div', { class: 'tab' },
    h('div', { class: 'bar' }, h('label', { for: 'example', text: 'Example' }), pick),
    h('div', { class: 'editram' }, h('div', { class: 'editor' }, gutter, edit), h('div', { class: 'ram', role: 'group', 'aria-label': 'RAM' }, rows)),
    errors, h('div', { class: 'bar' }, load, changed), shown,
    h('h3', { text: 'Set the bits by hand' }), where, flip,
    h('details', {}, h('summary', { text: 'All instructions' }), h('table', { class: 'isa' }, E.ISA.map(i => h('tr', {}, h('th', { scope: 'row', text: i.name + (i.arg ? ' ' + i.arg : '') }), h('td', { text: bits(i.code, 4) }), h('td', { text: i.about }))),
      h('tr', {}, h('th', { scope: 'row', text: 'name:' }), h('td'), h('td', { text: 'a label: a name for this address, so other lines can use it' })), h('tr', {}, h('th', { scope: 'row', text: '42' }), h('td'), h('td', { text: 'a plain number, stored as data' })))));
  box.update = () => {
    const pc = M.c.read('PC'), mar = M.c.read('MAR'), run = M.c.step > 1 || M.c.step === 1 ? M.lines[mar] : 0;
    rows.forEach((r, a) => {
      const v = M.c.peek(a), data = M.loaded && M.lines[a] && !/[a-z]{2}/i.test(E.disasm(v)); say(r.children[1], bits(v).replace(/(....)/, '$1 ')); say(r.children[2], v); say(r.children[3], a === pc ? '◀ next' : a === mar ? 'open' : E.disasm(v));
      cls(r, 'pc', a === pc); cls(r, 'mar', a === mar); r.setAttribute('aria-pressed', a === sel);
    });
    flip.update(); const v = M.c.peek(sel);
    say(where, `Address ${sel} holds ${v}. As an instruction it means ${E.disasm(v)}.`);
    say(changed, M.loaded && M.loaded.some((b, a) => b !== M.c.peek(a)) ? 'RAM has changed since loading. Load again to start fresh.' : '');
    say(shown, M.outs.length ? `Shown on the display so far: ${M.outs.length > 24 ? '… ' : ''}${M.outs.slice(-24).join(', ')}` : '');
    if (run !== box.run) { gutter.children[box.run - 1]?.classList.remove('run'); gutter.children[run - 1]?.classList.add('run'); box.run = run; }
  };
  box.choose = choose;
  choose(PROGRAM_KEYS.includes(store.get('program')) || store.get('program') === 'mine' ? store.get('program') : 'add');
  return box;
}

/* ---------- Break it ---------- */
const faultName = id => {
  let m;
  if ((m = /^(\w+):(\d)$/.exec(id))) return `wire between ${m[1]} and bus line ${m[2]}`;
  if ((m = /^ctl\.(\w+)$/.exec(id))) return `control signal "${E.SIGNALS[m[1]]}"`;
  if ((m = /^ALU\.(\d)\.c$/.exec(id))) return `carry from ALU bit ${m[1]} to bit ${+m[1] + 1}`;
  if ((m = /^(\w+)\.clk$/.exec(id))) return `clock wire of ${m[1]}`;
  if ((m = /^bus\.(\d)$/.exec(id))) return `bus line ${m[1]}`;
  return id;
};
const REGNAME = { PC: 'the program counter', MAR: 'the memory address register', IR: 'the instruction register', A: 'A', B: 'B', OUT: 'the display', F: 'the flags', step: 'the step counter' };
function breakTab() {
  const groups = {
    wire: ['Wire between a module and the bus', Object.keys(BLOCK).flatMap(m => range(BLOCK[m][1]).map(i => `${m}:${i}`))], ctl: ['Control signal', E.SIG.map(q => 'ctl.' + q)],
    carry: ['Carry inside the ALU', range(7).map(i => `ALU.${i}.c`)], clk: ['Clock wire of a module', ['PC', 'MAR', 'IR', 'A', 'B', 'OUT'].map(m => m + '.clk')], bus: ['Bus line', range(8).map(i => 'bus.' + i)],
  };
  const kind = h('select', { 'aria-label': 'Kind of wire', onchange: () => fill() }, Object.entries(groups).map(([k, [t]]) => h('option', { value: k, text: t }))), item = h('select', { 'aria-label': 'Which wire' });
  const fill = id => { item.replaceChildren(...groups[kind.value][1].map(v => h('option', { value: v, text: faultName(v).replace(/^wire between |^control signal |^clock wire of |^carry from ALU /, '') }))); if (id) item.value = id; };
  const list = h('ul', { class: 'faults' }), report = h('p', { class: 'report', role: 'status' });
  const ideas = [['ALU.3.c', 'cut', 'Cut the carry in the middle of the ALU'], ['ctl.SUB', 1, 'Hold "subtract" at 1'], ['B.clk', 'cut', 'Cut the clock wire of B'], ['OUT:3', 'cut', 'Cut wire 3 of the display'], ['ctl.Aout', 1, 'Make A talk all the time']];
  const box = h('div', { class: 'tab' },
    h('p', { text: 'Damage the computer, then run the program again. A healthy copy runs beside it and tells you the first moment they differ.' }),
    h('h3', { text: 'Faults to try' }), h('div', { class: 'options' }, ideas.map(([id, mode, t]) => button(t, () => { M.repair(); M.reset(); M.fault(id, mode); box.pick(id); }))),
    h('h3', { text: 'Or choose any wire' }), h('p', { class: 'hint', text: 'You can also tap a wire or a control lamp on the board.' }), h('div', { class: 'bar' }, kind, item),
    h('div', { class: 'bar' }, button('Cut it', () => M.fault(item.value, 'cut')), button('Hold at 0', () => M.fault(item.value, 0)), button('Hold at 1', () => M.fault(item.value, 1))),
    list, report, h('div', { class: 'bar' }, button('Repair everything', () => { M.repair(); M.reset(); })));
  box.pick = id => { kind.value = Object.keys(groups).find(k => groups[k][1].includes(id)); fill(id); };
  box.update = () => {
    const key = [...M.faults].join();
    if (key !== box.key) { box.key = key; list.replaceChildren(...[...M.faults].map(([id, m]) => h('li', {}, h('span', { text: `${cap(faultName(id))}: ${m === 'cut' ? 'cut' : 'held at ' + m}` }), button('Repair', () => M.fault(id, null))))); }
    const d = M.diff, f = v => d.what === 'F' ? `carry ${v & 1}, zero ${v >> 1}` : d.what === 'step' ? 'T' + v : v;
    say(report, !M.faults.size ? 'Nothing is broken.' : d ? `First difference at tick ${d.tick}: ${REGNAME[d.what] || d.what} holds ${f(d.is)}. In the healthy computer it holds ${f(d.should)}.`
      : M.c.halted ? 'The program finished without any difference. It never needed that wire.' : `No difference yet (tick ${M.c.ticks}). Run the program.`);
    cls(report, 'bad', !!d);
  };
  fill('A:0');
  return box;
}
const cap = t => t[0].toUpperCase() + t.slice(1);

/* ---------- Guide ---------- */
function guideTab(ui) {
  const at = async (program, done) => { ui.closeInside(); M.repair(); ui.program.choose(program); if (done) await M.until(done, 4000); };
  const pages = [
    { title: 'The clock decides when', idea: 'The <dfn>bus</dfn> is eight wires that all modules share. The <dfn>clock</dfn> is one wire that goes 0, 1, 0, 1. Every module sees the bus all the time, but it stores only at the moment the clock goes up. That moment is the <dfn>rising edge</dfn>.',
      tryIt: 'Press <b>Half step</b> several times. Each press flips the clock once. A module that will store says "from bus". After the edge it says "stored".',
      ask: { q: 'RAM has put 20 on the bus and "IR in" is on. The clock is still 0. What does the instruction register hold now?', options: ['20, because it is on the bus', '0, because it waits for the edge'], right: 1, runLabel: 'Run to that moment, then flip the clock',
        run: async () => { await at('add', c => c.step === 1 && !c.clock); await wait(1500); M.halfStep(); await wait(700); }, why: 'IR kept 0 until the clock went up. Then it stored 20, which means LDA 4.' } },
    { title: 'Fetch: always the same two steps', idea: 'To <dfn>fetch</dfn> is to get the next instruction. Step T0 sends the program counter to the memory address register. Step T1 copies the byte at that address into the instruction register and adds 1 to the program counter.',
      tryIt: 'Press <b>Step</b> and read the sentence each time. The lamps at the bottom are the <dfn>control signals</dfn>: single wires that tell one module to talk ("out") or to store ("in").',
      ask: { q: 'The program counter holds 1. After the next fetch, what has happened?', options: ['Address 1 was read, the counter holds 2', 'Address 2 was read, the counter holds 2', 'Address 1 was read, the counter holds 1'], right: 0, run: async () => { await at('add', c => c.step === 0 && c.read('PC') === 1 && !c.clock); await wait(900); for (let k = 0; k < 4; k++) { M.halfStep(); await wait(600); } }, why: 'T0 used the old value 1 as the address. The count went up only in T1.' } },
    { title: 'An instruction is a list of signals', idea: 'The <dfn>control logic</dfn> is a set of AND and OR gates. It looks at the instruction and the step, and switches on the right control signals. Nothing else in the computer "understands" the program.',
      tryIt: 'Click the control strip under the board to see the whole table. Then pick a signal to see its gates.',
      ask: { q: 'ADD and SUB take the same steps. How many control signals differ between them?', options: ['One', 'Three', 'All of them'], right: 0, runLabel: 'Open the control logic', run: () => ui.open('CTL', 'SUB'), why: 'Only "subtract" in step T4. The rest of the row is the same.' } },
    { title: 'A program is just bytes in RAM', idea: 'There is no multiply instruction. The program adds 7 again and again, and counts down. The instructions and the numbers sit in the same 16 bytes: only the way they are used makes them different.',
      tryIt: 'Load an example in the <b>Program</b> tab, press <b>Fast</b>, and watch "sum" and "count" change in RAM, at addresses 14 and 13.',
      ask: { q: 'The program works out 7 × 6 by adding. Which values will "sum" go through?', options: ['7, 14, 21, 28, 35, 42', '6, 12, 18, 24, 30, 36, 42', '42 at once'], right: 0, run: async () => { const seen = []; await at('multiply'); await M.until(c => { const v = c.peek(14); if (v && v !== seen[seen.length - 1]) seen.push(v); return false; }, 260); ui.seen = seen; }, why: () => `In RAM, sum was ${ui.seen.join(', ')}. The display shows ${M.c.read('OUT')}.` } },
    { title: 'Flags let a program decide', idea: 'A <dfn>flag</dfn> is one remembered bit about the last result. <b>Carry</b> means the sum did not fit in 8 bits. <b>Zero</b> means the result was 0. JC and JZ jump only if their flag is 1.',
      tryIt: 'Load "Count up and down" and press <b>Fast</b>. Watch the lamps C and Z in the ALU at the turning points.',
      ask: { q: 'A holds 255 and the program adds 1. What comes out?', options: ['256, no flags', '0, with carry 1 and zero 1', '0, with carry 1 and zero 0'], right: 1, runLabel: 'Count to 255, then add 1', run: async () => { await at('count', c => c.read('A') === 255 && c.step === 4 && !c.clock && c.read('IR') >> 4 === 2); await wait(1200); M.halfStep(); await wait(900); }, why: '8 bits cannot hold 256. The ninth bit becomes the carry flag, and the 8 bits that remain are all 0, so the zero flag is on too.' } },
    { title: 'Break it to understand it', idea: 'A good way to learn a machine is to cut one wire and explain the result. In <b>Break it</b>, a healthy copy of the computer runs beside yours and reports the first difference.',
      tryIt: 'Open the <b>Break it</b> tab, choose a fault and press <b>Fast</b>. Then explain the number on the display.',
      ask: { q: 'The program adds 28 and 14. We cut the carry wire between bit 3 and bit 4. What will the display show?', options: ['42', '26', '0'], right: 1, runLabel: 'Cut it and run', run: async () => { await at('add'); M.fault('ALU.3.c', 'cut'); await M.until(() => false, 40); }, why: () => `The lower half needs a carry out of bit 3, worth 16. Without it, 42 becomes ${M.c.read('OUT')}. "Repair everything" is in the Break it tab.` } },
  ];
  const body = h('div'), count = h('span', { class: 'hint' });
  let i = Math.min(+store.get('guide') || 0, pages.length - 1);
  const built = [];
  const show = k => {
    i = k; store.set('guide', k); const p = pages[k];
    built[k] ||= h('div', {}, h('h3', { text: p.title }), h('p', { html: p.idea }), h('h4', { text: 'Try it' }), h('p', { html: p.tryIt }), predict(p.ask));
    body.replaceChildren(built[k]); say(count, `${k + 1} of ${pages.length}`); prev.disabled = !k; next.disabled = k === pages.length - 1;
  };
  const prev = button('Back', () => show(i - 1)), next = button('Next', () => show(i + 1));
  const box = h('div', { class: 'tab guide' }, body, h('div', { class: 'bar pager' }, prev, count, next));
  box.update = () => {};
  show(i);
  return box;
}

/* ---------- Put Part 3 together ---------- */
function computerPart(root) {
  const stage = $('.stage', root), title = $('h1', root), backKey = $('.back', root), ui = {};
  let board, open = null, tab, deep = null;       // deep: the 3D view, from the moment it is first opened
  ui.program = programTab(); ui.broken = breakTab();
  const d = deck(), tabs = { guide: ['Guide', guideTab(ui)], program: ['Program', ui.program], broken: ['Break it', ui.broken] }, side = $('.side', root), body = h('div', { class: 'tabbody' });
  const heads = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Side panel' }, Object.entries(tabs).map(([k, [t]]) => h('button', { type: 'button', role: 'tab', id: 'tab-' + k, 'aria-controls': 'panel', text: t, onclick: () => ui.tab(k) })));
  body.id = 'panel'; body.setAttribute('role', 'tabpanel');
  heads.addEventListener('keydown', e => { const list = [...heads.children], k = list.indexOf(document.activeElement) + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0); if (list[k] && list[k] !== document.activeElement) { list[k].focus(); list[k].click(); } });
  side.append(heads, body); $('.deckslot', root).append(d);
  ui.tab = k => { tab = k; M.breaking = k === 'broken'; cls(root, 'breaking', M.breaking); [...heads.children].forEach(b => { const on = b.id === 'tab-' + k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }); body.setAttribute('aria-labelledby', 'tab-' + k); body.replaceChildren(tabs[k][1]); tabs[k][1].update(); };
  ui.pick = id => { ui.tab('broken'); ui.broken.pick(id); };
  ui.open = (id, sel) => { open = inside(id, sel); stage.replaceChildren(open); say(title, TITLE[id]); backKey.hidden = false; turn.hidden = true; };
  ui.closeInside = () => { if (!open) return; open = null; say(title, 'The 8-bit computer'); backKey.hidden = true; turn.hidden = false; draw(true); };
  backKey.addEventListener('click', ui.closeInside);
  // One button switches between the flat board and the 3D one. Both read the same machine, so the program just goes on.
  const turn = button('3D view', () => { ui.solid = !ui.solid; say(turn, ui.solid ? 'Flat view' : '3D view'); draw(true); });
  $('.viewswitch', root).append(turn);
  const draw = force => {
    const w = Math.floor(stage.clientWidth);
    if (ui.solid && !open) { ui.deep = deep ||= benchView(ui); if (!stage.contains(deep.el)) stage.replaceChildren(deep.el); return deep.update(); }
    if (!w || open || (!force && board && board.w === w)) return;
    board = drawBoard(Math.min(w, w < 820 ? 600 : 1200), ui.open, ui.pick); board.w = w; stage.replaceChildren(board);
  };
  new ResizeObserver(() => draw()).observe(stage);
  M.views.add(() => { if (root.hidden) return; d.update(); if (open) open.update(); else if (ui.solid) deep.update(); else if (board && stage.contains(board)) board.update(); tabs[tab][1].update(); });
  ui.tab('guide');
  root.enter = () => { draw(); M.show(); };
  root.leave = () => {};
  return ui;
}
