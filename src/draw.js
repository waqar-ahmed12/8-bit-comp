'use strict';
/* draw.js: small helpers and the circuit renderer. It only reads the simulation. */
const E = Engine, { range } = E;
const $ = (q, root = document) => root.querySelector(q);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const el = (ns, tag, attrs = {}, ...kids) => {
  const e = ns ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined));
  return e;
};
const h = (tag, attrs, ...kids) => el(false, tag, attrs, ...kids);
const s = (tag, attrs, ...kids) => el(true, tag, attrs, ...kids);
const bits = (v, n = 8) => (v >>> 0).toString(2).padStart(n, '0').slice(-n);
const hex = (v, n = 2) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
const signed = v => v > 127 ? v - 256 : v;
// Set a class or a text only when it really changed: the browser then redraws only that part.
const cls = (e, name, on) => { if (e.classList.contains(name) !== !!on) e.classList.toggle(name, !!on); };
const say = (e, t) => { t = String(t); if (e.textContent !== t) e.textContent = t; };
const store = {                                  // remembered on this device only; the page works without it. set says whether the browser really kept it
  get: k => { try { return localStorage.getItem('bench8.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('bench8.' + k, v); return true; } catch { return false; } },
};

/* ---------- LEDs and switches ---------- */
// An LED is filled and shows 1, or is hollow and shows 0.
const led = (x, y, size = 17) => s('g', { class: 'led', transform: `translate(${x} ${y})` },
  s('rect', { x: -size / 2, y: -size / 2, width: size, height: size, rx: size * 0.32 }), s('text', { y: size * 0.27, 'font-size': Math.min(15, Math.max(13, size * 0.74)), text: '0' }));
const setLed = (g, v) => { cls(g, 'hi', v); say(g.lastChild, v ? 1 : 0); };
// Three-digit seven-segment display
const SEG = [[2, 0, 'h'], [10, 2, 'v'], [10, 12, 'v'], [2, 20, 'h'], [0, 12, 'v'], [0, 2, 'v'], [2, 10, 'h']];
const DIGIT = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
const display = (x, y, k) => {
  const g = s('g', { class: 'seven', transform: `translate(${x} ${y}) scale(${k})` }, s('rect', { class: 'glass', x: -6, y: -6, width: 60, height: 33, rx: 4 }));
  g.segs = range(3).map(d => SEG.map(([a, b, o]) => g.appendChild(s('rect', { x: d * 18 + a, y: b, width: o === 'h' ? 8 : 2, height: o === 'h' ? 2 : 8, rx: 1 }))));
  return g;
};
const setDisplay = (g, v) => String(v).padStart(3, ' ').split('').forEach((c, d) => g.segs[d].forEach((e, i) => cls(e, 'hi', c !== ' ' && DIGIT[+c][i] === '1')));
// A row of switches for one byte, most significant bit first, with the value of each place above it
function switches(label, get, set, n = 8) {
  const row = h('div', { class: 'switches', role: 'group', 'aria-label': label });
  const b = range(n).map(k => n - 1 - k).map(i => row.appendChild(h('button', { type: 'button', role: 'switch', onclick: () => set(get() ^ 1 << i) }, h('small', { text: 1 << i }), h('b', { text: '0' }))));
  row.update = () => { const v = get(); b.forEach((e, k) => { const on = v >> n - 1 - k & 1; cls(e, 'hi', on); say(e.lastChild, on); e.setAttribute('aria-checked', !!on); e.setAttribute('aria-label', `${label}: bit worth ${1 << n - 1 - k}`); }); };
  row.update();
  return row;
}
// The same row without buttons: it only shows a value
function lamps(label, get, n = 8) {
  const b = range(n).map(k => h('span', {}, h('small', { text: 1 << n - 1 - k }), h('b', { text: '0' }))), row = h('div', { class: 'switches lamps', role: 'img' }, b);
  row.update = () => { const v = get(); b.forEach((e, k) => { const on = v >> n - 1 - k & 1; cls(e, 'hi', on); say(e.lastChild, on); }); row.setAttribute('aria-label', `${label}: ${v}`); };
  return row;
}
// Buttons where one is chosen
function choice(label, options, value, set) {
  const box = h('div', { class: 'choice', role: 'group', 'aria-label': label }), b = {};
  for (const [v, text] of options) box.append(b[v] = h('button', { type: 'button', text, onclick: () => { box.set(v); set(v); } }));
  box.set = v => { for (const k in b) b[k].setAttribute('aria-pressed', String(k) === String(v)); };
  box.set(value);
  return box;
}
function slider(id, label, { min, max, step, value, show, set }) {
  const out = h('output', { for: id }), inp = h('input', { id, type: 'range', min, max, step, value });
  const go = () => { out.textContent = show(+inp.value); inp.setAttribute('aria-valuetext', out.textContent); };
  inp.addEventListener('input', () => { go(); set(+inp.value); });
  go();
  const row = h('div', { class: 'slider' }, h('label', { for: id, text: label }), out, inp);
  row.set = v => { inp.value = v; go(); };
  row.value = () => +inp.value;
  return row;
}
const button = (text, onclick, attrs) => h('button', { type: 'button', text, onclick, ...attrs });

/* ---------- Predict, then run ----------
   First choose an answer, then the button unlocks and runs the real simulation. */
function predict({ q, options, right, run, runLabel = 'Now run it', why }) {
  const box = h('div', { class: 'predict' }), out = h('p', { class: 'verdict', role: 'status' }), go = button(runLabel, null, { disabled: true, class: 'go' });
  let mine = null;
  const pick = options.map((o, i) => button(o, () => { mine = i; pick.forEach((b, k) => b.setAttribute('aria-pressed', k === i)); go.disabled = false; out.textContent = ''; box.classList.remove('good', 'no'); }, { 'aria-pressed': false }));
  go.addEventListener('click', async () => {
    out.textContent = ''; go.disabled = true;
    if (matchMedia('(max-width: 999px)').matches) box.scrollIntoView({ block: 'end', behavior: calm.matches ? 'auto' : 'smooth' });   // keep the picture above the question in view
    await run?.();
    go.disabled = false;
    box.classList.toggle('good', mine === right); box.classList.toggle('no', mine !== right);
    out.textContent = (mine === right ? 'You predicted it. ' : `Not quite: the answer is "${options[right]}". `) + (typeof why === 'function' ? why() : why);
  });
  box.append(h('h4', { text: 'Predict first' }), h('p', { text: q }), h('div', { class: 'options' }, pick), go, out);
  return box;
}
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- Circuit renderer ----------
   The list of gates and wires comes from the simulator. A layout only says where each gate sits. */
const SHAPE = {
  AND: 'M4 -15H20A15 15 0 0 1 20 15H4Z', OR: 'M3 -15H12Q30 -14 40 0Q30 14 12 15H3Q13 0 3 -15Z', NOR: 'M3 -15H12Q30 -14 40 0Q30 14 12 15H3Q13 0 3 -15Z',
  XOR: 'M7 -15H14Q31 -14 40 0Q31 14 14 15H7Q17 0 7 -15ZM1 -15Q11 0 1 15', NOT: 'M4 -12L26 0L4 12Z', BUF: 'M4 -12L26 0L4 12Z',
};
const GOUT = { AND: 35, OR: 40, NOR: 48, XOR: 40, NOT: 34, BUF: 26 }, GIN = { AND: 4, OR: 8, NOR: 8, XOR: 7, NOT: 4, BUF: 4 };
const TELLS = {
  AND: 'AND gate: 1 only when all inputs are 1', OR: 'OR gate: 1 when at least one input is 1', NOR: 'NOR gate: 1 only when all inputs are 0',
  XOR: 'XOR gate: 1 when the two inputs differ', NOT: 'NOT gate: the opposite of its input', BUF: 'Output switch: passes its input only while it is on',
};
const PIN = { 1: [0], 2: [-8, 8], 3: [-8, 0, 8], 4: [-21, -7, 7, 21] };
const pinsOf = n => PIN[n] || range(n).map(k => (k - (n - 1) / 2) * 11);
// A switch inside a drawing
function key(x, y, label, flip) {
  const e = s('g', { class: 'toggle', role: 'switch', tabindex: 0, 'aria-label': label, transform: `translate(${x} ${y})`, onclick: flip, onkeydown: ev => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); flip(); } } },
    s('rect', { class: 'hit', x: -24, y: -24, width: 48, height: 48 }), s('rect', { class: 'key', x: -16, y: -15, width: 32, height: 30, rx: 7 }), s('text', { y: 5 }));
  e.set = v => { cls(e, 'hi', v); say(e.lastChild, v ? 1 : 0); e.setAttribute('aria-checked', !!v); };
  return e;
}
/* layout: { w, h, gates: {name: [x, y]}, inputs: {net: [x, y, label, toggle?]}, outputs: {net: [x, y, label]},
             tri: [{x, y, data, on, out, label}], via: {'gate>pin' or '>net': [x1, y1, x2, ...]}, stubs: {'gate>pin': label}, boxes: [[x, y, w, h, label, net]], y0,
             chips: [{id, x, y, w, h, label, ins: [[net, label, y]], outs: [[net, label, y]]}] with via 'id<pin' } */
function schematic(S, L, onToggle) {
  const y0 = L.y0 || 0, root = s('svg', { class: 'sch', viewBox: `0 ${y0} ${L.w} ${L.h - y0}`, style: `--w:${L.w}px`, role: 'group', 'aria-label': L.label || 'Circuit' });
  const live = [], from = new Map(), wires = new Map(), below = s('g'), above = s('g');
  root.append(below, above);
  const net = n => { const i = S.id.get(n); if (i === undefined) throw Error('no wire ' + n); return i; };
  const flag = (e, n) => live.push(() => cls(e, 'hi', S.val[n]));
  for (const [x, y, w, hh, label, n] of L.boxes || []) {
    below.append(s('rect', { class: 'zone', x, y, width: w, height: hh, rx: 8 }));
    const t = below.appendChild(s('text', { class: 'zonelabel', x: x + 10, y: y + 17, text: label }));
    if (n) { const i = net(n); live.push(() => say(t, `${label}: ${S.val[i] ? 'open' : 'closed'}`)); }
  }
  for (const n in L.inputs) from.set(net(n), L.inputs[n]);
  const gates = Object.entries(L.gates || {}).map(([name, [x, y]]) => {
    const out = net(name), g = S.gates[S.drv[out]];
    from.set(out, [x + GOUT[g.op], y]);
    return { name, x, y, g, out };
  });
  for (const t of L.tri || []) if (!from.has(net(t.out))) from.set(net(t.out), [t.x + GOUT.BUF, t.y]);
  for (const ch of L.chips || []) for (const [n, , y] of ch.outs) from.set(net(n), [ch.x + ch.w, ch.y + y]);
  const wire = (n, to, via) => {
    let [x, y] = from.get(n);
    const p = [[x, y]];
    (via || (Math.abs(y - to[1]) < 0.5 ? [] : [(x + to[0]) / 2])).forEach((v, i) => { i % 2 ? y = v : x = v; p.push([x, y]); });
    p.push([x, to[1]], to.slice(0, 2));
    const pts = p.filter((q, i) => !i || q[0] !== p[i - 1][0] || q[1] !== p[i - 1][1]);
    if (!wires.has(n)) wires.set(n, []);
    wires.get(n).push(pts);
    flag(below.appendChild(s('path', { class: 'w', d: 'M' + pts.map(q => q.join(' ')).join('L') })), n);
  };
  for (const { name, x, y, g, out } of gates) {
    // The reset wire is left out of the drawings
    const ins = g.in.filter(n => S.names[n] !== 'reset'), pins = pinsOf(ins.length), tall = Math.max(1, (pins[pins.length - 1] - pins[0] + 12) / 30);
    const e = s('g', { class: 'gate', transform: `translate(${x} ${y})` }, s('title', { text: TELLS[g.op] }), s('path', { d: SHAPE[g.op], transform: tall > 1 ? `scale(1 ${tall})` : null }));
    if (g.op === 'NOR') e.append(s('circle', { cx: 44, cy: 0, r: 4 }));
    if (g.op === 'NOT') e.append(s('circle', { cx: 30, cy: 0, r: 4 }));
    if (g.op !== 'NOT' && g.op !== 'BUF') e.append(s('text', { x: g.op === 'AND' ? 18 : 22, y: 4, text: g.op }));
    above.append(e);
    flag(e, out);
    const v = above.appendChild(s('text', { class: 'val', x: x + GOUT[g.op] + 5, y: y - 5 })); live.push(() => say(v, S.val[out]));
    ins.forEach((n, k) => {
      const to = [x + GIN[g.op], y + pins[k]], key = `${name}>${k}`, stub = L.stubs && L.stubs[key];
      if (stub !== undefined || !from.has(n)) {
        const len = 16; flag(below.appendChild(s('path', { class: 'w', d: `M${to[0] - len} ${to[1]}H${to[0]}` })), n);
        const t = above.appendChild(s('text', { class: 'stub', x: to[0] - len - 3, y: to[1] + 4 }));
        live.push(() => say(t, `${stub ?? S.names[n]} ${S.val[n]}`));
      } else wire(n, to, L.via && L.via[key]);
    });
  }
  for (const ch of L.chips || []) {              // a finished part drawn as one box
    const e = above.appendChild(s('g', { class: 'chip', transform: `translate(${ch.x} ${ch.y})` }, s('rect', { width: ch.w, height: ch.h, rx: 5 }), s('text', { class: 'name mid', x: ch.w / 2, y: ch.h - 9, text: ch.label })));
    ch.ins.forEach(([n, label, y], k) => { wire(net(n), [ch.x, ch.y + y], L.via && L.via[`${ch.id}<${k}`]); e.append(label === '>' ? s('path', { class: 'edge', d: `M0 ${y - 6}L9 ${y}L0 ${y + 6}` }) : s('text', { class: 'pin', x: 5, y: y + 4, text: label })); });
    ch.outs.forEach(([, label, y]) => e.append(s('text', { class: 'pin end', x: ch.w - 5, y: y + 4, text: label })));
  }
  for (const t of L.tri || []) {                 // an output switch in front of a bus line
    const on = net(t.on), e = above.appendChild(s('g', { class: 'gate', transform: `translate(${t.x} ${t.y})` }, s('title', { text: TELLS.BUF }), s('path', { d: SHAPE.BUF })));
    flag(e, on);
    wire(net(t.data), [t.x + 4, t.y], L.via && L.via['>' + t.out]);
    flag(below.appendChild(s('path', { class: 'w', d: `M${t.x + 13} ${t.y + 30}V${t.y + 6}` })), on);
    const l = above.appendChild(s('text', { class: 'stub mid', x: t.x + 13, y: t.y + 45 })); live.push(() => say(l, `${t.label} ${S.val[on]}`));
  }
  for (const n in L.outputs) {
    const [x, y, label] = L.outputs[n], i = net(n), e = above.appendChild(led(x, y, 19));
    wire(i, [x - 9, y], L.via && L.via['>' + n]);
    above.append(s('text', { class: 'name', x: x + 15, y: y + 5, text: label }));
    live.push(() => setLed(e, S.val[i]));
  }
  for (const n in L.inputs) {
    const [x, y, label, toggle] = L.inputs[n], i = net(n);
    if (toggle) {
      const e = above.appendChild(key(x - 17, y, label, () => onToggle(n, S.val[i] ^ 1))); live.push(() => e.set(S.val[i]));
      above.append(s('text', { class: 'name mid', x: x - 17, y: y - 22, text: label }));
    } else {
      const t = above.appendChild(s('text', { class: 'name end', x: x - 5, y: y + 4 })); live.push(() => say(t, `${label} ${S.val[i]}`));
    }
  }
  for (const [n, list] of wires) {               // a dot where one wire splits. Crossing lines without a dot do not touch
    const seen = new Set();
    for (const pts of list) for (const [px, py] of pts) {
      const dirs = new Set();
      for (const q of list) for (let k = 1; k < q.length; k++) {
        const [ax, ay] = q[k - 1], [bx, by] = q[k];
        if (px < Math.min(ax, bx) || px > Math.max(ax, bx) || py < Math.min(ay, by) || py > Math.max(ay, by)) continue;
        for (const [cx, cy] of [[ax, ay], [bx, by]]) if (cx !== px || cy !== py) dirs.add(Math.sign(cx - px) + ',' + Math.sign(cy - py));
      }
      const key = px + ',' + py;
      if (dirs.size > 2 && !seen.has(key)) { seen.add(key); flag(below.appendChild(s('circle', { class: 'dot', cx: px, cy: py, r: 3.6 })), n); }
    }
  }
  root.update = () => { for (const f of live) f(); };
  root.update();
  return root;
}
// Change one input and let the change travel gate by gate, slowly enough to follow.
function nudge(S, name, v, redraw, ms = 170) {
  clearTimeout(S.timer);
  S.settle(); S.set(name, v); redraw();
  const go = () => { const more = S.step(); redraw(); if (more) S.timer = setTimeout(go, ms); };
  S.timer = setTimeout(go, ms);
}

/* ---------- Where the gates sit ---------- */
// One latch, 290 wide. d and en say where those two wires come from.
const latchAt = (x, y, p, nd = true) => ({
  gates: { ...(nd && { [p + '.nd']: [x + 60, y + 40] }), [p + '.res']: [x + 130, y + 48], [p + '.set']: [x + 130, y + 148], [p + '.q']: [x + 215, y + 56], [p + '.qn']: [x + 215, y + 140] },
  via: {
    [p + '.qn>0']: [x + 273, y + 88, x + 209], [p + '.q>1']: [x + 281, y + 104, x + 201],
    [p + '.res>1']: [x + 112], [p + '.set>0']: [x + 112], [p + '.set>1']: [x + 45],
  },
});
const LAYOUT = {
  sr: { w: 330, h: 210, label: 'SR latch', gates: { 'L.q': [120, 56], 'L.qn': [120, 146] }, inputs: { R: [55, 48, 'R (reset)', true], S: [55, 154, 'S (set)', true] },
    outputs: { 'L.q': [240, 56, 'Q'], 'L.qn': [240, 146, 'not Q'] }, via: { 'L.qn>0': [178, 92, 112], 'L.q>1': [186, 110, 104] } },
  half: { w: 330, h: 170, label: 'Half adder', gates: { 'H.s': [130, 50], 'H.c': [130, 124] }, inputs: { A: [55, 42, 'A', true], B: [55, 132, 'B', true] },
    outputs: { 'H.s': [220, 50, 'sum'], 'H.c': [220, 124, 'carry'] }, via: { 'H.s>1': [80], 'H.c>0': [100] } },
  full: { w: 392, h: 250, label: 'Full adder', gates: { 'FA.x': [102, 50], 'FA.s': [203, 58], 'FA.a2': [203, 136], 'FA.a1': [203, 206], 'FA.c': [273, 170] },
    inputs: { A: [48, 42, 'A', true], B: [48, 128, 'B', true], CIN: [48, 214, 'carry in', true] }, outputs: { 'FA.s': [340, 58, 'sum'], 'FA.c': [340, 170, 'carry'] },
    via: { 'FA.x>1': [66], 'FA.a1>0': [88], 'FA.a1>1': [66], 'FA.s>0': [160], 'FA.a2>0': [160], 'FA.s>1': [182], 'FA.a2>1': [182], 'FA.c>0': [256], 'FA.c>1': [256] } },
};
{
  const l = latchAt(48, 6, 'L');
  LAYOUT.latch = { w: 392, h: 200, label: 'D latch', ...l, inputs: { D: [48, 46, 'D (data)', true], EN: [48, 110, 'enable', true] }, outputs: { 'L.q': [343, 62, 'Q'], 'L.qn': [343, 146, 'not Q'] } };
}
// One flip-flop: two latches and an inverter for the clock. Q leaves at x + 483, y + 56.
const ffAt = (x, y, p, clk) => {
  const m = latchAt(x, y, p + '.m'), v = latchAt(x + 220, y, p + '.s', false);
  return {
    gates: { ...m.gates, ...v.gates, [p + '.nclk']: [x + 40, y + 216] },
    via: { ...m.via, ...v.via, [p + '.m.res>1']: [x + 112], [p + '.m.set>0']: [x + 112], [p + '.s.res>0']: [x + 296], [p + '.s.set>1']: [x + 312],
      [p + '.s.res>1']: [x + 22, y + 244, x + 334], [p + '.s.set>0']: [x + 22, y + 244, x + 334] },
    boxes: [[x + 52, y + 2, 242, 192, 'First latch', p + '.nclk'], [x + 322, y + 2, 188, 192, 'Second latch', clk]],
  };
};
{
  const f = ffAt(50, 14, 'F', 'CLK');
  LAYOUT.ff = { w: 640, h: 285, label: 'D flip-flop', ...f, inputs: { D: [50, 54, 'D (data)', true], CLK: [50, 230, 'clock', true] }, outputs: { 'F.s.q': [578, 70, 'Q'], 'F.s.qn': [578, 154, 'not Q'] } };
}
// One bit of a register: a load switch made of three gates, a flip-flop, and (if it can talk) an output switch.
function registerBit(m, i, opts) {
  const p = `${m}.${i}`, x = 275, ck = opts.clock || m + '.clk', f = ffAt(x, 40, p, ck), talks = opts.out && !(m === 'IR' && i > 3), q = p + '.s.q';
  return {
    w: x + (talks ? 625 : 575), h: 292, label: `One bit of ${E.NAMES[m] || m}`, boxes: f.boxes,
    gates: { ...f.gates, [m + '.hold']: [102, 72], [p + '.keep']: [160, 50], [p + '.take']: [160, 118], [p + '.d']: [225, 80] },
    inputs: { [opts.from(i)]: [78, 110, opts.fromLabel], [opts.load]: [78, 126, opts.loadLabel], [ck]: [x, 256, 'clock'] },
    via: { ...f.via, [p + '.keep>0']: [x + 505, 14, 148], [p + '.keep>1']: [152], [m + '.hold>0']: [94], [p + '.d>0']: [208], [p + '.d>1']: [208] },
    tri: talks ? [{ x: x + 535, y: 96, data: q, on: `${m}.oe.${i}`, out: 'bus.' + i, label: 'out' }] : [],
    outputs: talks ? { ['bus.' + i]: [x + 588, 96, 'bus'] } : { [q]: [x + 540, 96, 'Q'] },
  };
}
// One column of the 8-bit adder in Part 2
const adderBit = i => {
  const p = 'ALU.' + i, cin = i ? `ALU.${i - 1}.c` : 'SUB', low = i ? undefined : [106, 250, 332];
  return {
    w: 680, h: 285, label: 'One column of the adder',
    gates: { [p + '.b']: [140, 110], [p + '.x']: [240, 60], [p + '.s']: [355, 68], [p + '.a2']: [355, 146], [p + '.a1']: [355, 216], [p + '.c']: [445, 180] },
    inputs: { ['A' + i]: [90, 52, 'A bit ' + i], ['B' + i]: [90, 102, 'B bit ' + i], SUB: [90, 118, 'subtract'], ...(i && { [cin]: [90, 250, 'carry in'] }) },
    via: { [p + '.x>1']: [200], [p + '.a1>0']: [190], [p + '.a1>1']: [200], [p + '.a2>0']: [310], [p + '.s>1']: low || [332], [p + '.a2>1']: low || [332], [p + '.c>0']: [420], [p + '.c>1']: [420] },
    outputs: { [p + '.s']: [440, 68, 'sum'], [p + '.c']: [530, 180, i < 7 ? 'carry to next column' : 'carry flag'] },
  };
};
