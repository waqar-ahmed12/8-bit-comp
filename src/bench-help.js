'use strict';
/* bench-help.js: circuits as text, and the simulated state in words. No drawing here. */
const BenchHelp = (S => {
const { Bench, CHIPS, MODULES, DIPS, legs, turn, curve, LED, OFF } = S;

/* ---------- A circuit as text ----------
   One part per line. "c12" is row c, column 12. T+ T- B+ B- are the rails at the top and at the bottom. "B2.c12" is on board B2.
     supply V1 5            its terminals are V1+ and V1-
     74LS32 U1 f10          pin 1 in f10; add "turned" for the wrong way round. A 28C16 is wider: pin 1 in g10
     led D1 red c20 c21     long leg, short leg
     resistor R1 220 a20 T+21
     switch S1 a30 off      left leg in a30, the middle leg next to it
     button P1 f40          legs in f40 f42 e40 e42
     cap C1 0.1 a12 a14     microfarads; the + leg first
     diode D2 a12 a14       current flows from the first leg to the second
     pot RV1 1000 b30 0.3   left leg in b30, turned to 30 %
     dip8 S1 f3 10110000    leg 1 in f3; slider 1 first, 1 is on
     CLOCK K1 b40 10000     VCC in b40, OUT next to it, then GND; swings per second
     Probe1 X1 -20 4        a part with a circuit inside, at this grid point
     wire V1+ T+3                                                                  */
const ROW = { a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'T+': 0, 'T-': 1, 'B+': 18, 'B-': 19 };
function parse(text) {
  const items = /^\s*board B1 /m.test(text) ? [] : [{ id: 'B1', t: 'board', x: 0, y: 0, n: 63 }]; let wires = 0;
  const find = id => items.find(i => i.id === id);
  const spot = name => {
    const post = name.match(/^(\w+)([+-])$/); if (post) return legs(find(post[1]))['+-'.indexOf(post[2])];
    const [, board = 'B1', row, col] = name.match(/^(?:(\w+)\.)?([a-j]|[TB][+-])(\d+)$/), b = find(board), [u, v] = turn(col - 1, ROW[row], b.r || 0), x = b.x + u, y = b.y + v;
    if (!BenchSim.strip(b, x, y)) throw Error(`There is no hole ${name}.`);           // the rails have gaps
    return [x, y];
  };
  for (const line of text.trim().split('\n')) {
    const [t, id, ...a] = line.trim().split(/\s+/); if (!t) continue;
    if (t === 'board') items.push({ id, t, x: +a[0], y: +a[1], n: +(a[2] || 63) });
    else if (t === 'supply') items.push({ id, t, x: -6 - 12 * items.filter(i => i.t === t).length, y: 0, volts: +(a[0] || 5), on: true });
    else if (t === 'wire') { const p = [spot(id), spot(a[0])]; items.push({ id: 'W' + ++wires, t, p, color: a[1] || 'green' }); }
    else if (t === 'led') items.push({ id, t, color: a[0], p: [spot(a[1]), spot(a[2])] });
    else if (t === 'resistor') items.push({ id, t, ohm: +a[0], p: [spot(a[1]), spot(a[2])] });
    else if (t === 'cap') items.push({ id, t, uf: +a[0], p: [spot(a[1]), spot(a[2])] });
    else if (t === 'diode') items.push({ id, t, p: [spot(a[0]), spot(a[1])] });
    else if (t === 'pot') { const [x, y] = spot(a[1]); items.push({ id, t, x, y, r: 0, ohm: +a[0], turn: +(a[2] ?? 0.5) }); }
    else if (DIPS[t]) { const [x, y] = spot(a[0]); items.push({ id, t, x, y, r: 0, bits: [...(a[1] || '')].reduce((n, c, k) => n | +c << k, 0) }); }
    else if (MODULES[t]) items.push({ id, t, x: +a[0], y: +a[1], r: 0 });
    else { const [x, y] = spot(a[0]), turned = a.includes('turned'); items.push({ id, t, x: turned ? x + CHIPS[t].pins.length / 2 - 1 : x, y: turned ? y - CHIPS[t].deep : y, r: a.includes('quarter') ? 1 : turned ? 2 : 0, ...(t === 'CLOCK' ? { hz: +a[1] || 1 } : CHIPS[t] ? {} : { on: a.includes('on') }) }); }
  }
  return items;
}

/* ---------- A bench of its own, to try a circuit on ---------- */
function lab(items, options) {
  if (typeof items === 'string') items = parse(items);
  const b = new Bench(options); b.load(items);
  const at = name => { const [id, pin] = name.split('.'), p = b.parts.get(id), k = p.chip ? p.chip.pins.indexOf(pin) : +pin - 1; return p.n[k]; };      // "U1.1Y" or "D1.2"
  const part = id => b.parts.get(id);
  return {
    b, items, part, volt: name => b.V[at(name)], mA: id => part(id).t === 'supply' ? part(id).amps * 1000 : (part(id).e?.i || 0) * 1000, temp: id => part(id).T, dead: id => part(id).dead,
    lit: id => (part(id).e?.i || 0) > 1e-3,
    ids: t => [...b.parts.values()].filter(p => p.t === t).map(p => p.id),
    // the current into one pin of a chip, in mA
    pin: name => { const [id, pin] = name.split('.'), p = part(id), k = p.chip.pins.indexOf(pin), amps = e => e.f(b.V[e.a] - b.V[e.b], e), g = p.gates.find((_, i) => p.chip.gates[i].out === k); return 1000 * (g ? amps(g.lo) - (g.hi ? amps(g.hi) : 0) : amps(p.pads.find(e => e.pin === k))); },
    run: ms => b.run(ms * 1e6), flip: (id, on, ms = 20) => { b.flip(id, on); b.run(ms * 1e6); b.run(1e6); },          // the last millisecond counts for the averages
    // until something is true, in steps of ms; returns the seconds that took, or Infinity
    until: (f, most = 30, ms = 50) => { const t = b.t; while (!f()) { if (b.t - t > most * 1e9) return Infinity; b.run(ms * 1e6); } return (b.t - t) / 1e9; },
    change: (more, dead) => { items = [...items, ...more]; b.load(items, dead); },
  };
}
/* ---------- Numbers and names in plain words. {U1} marks a part; the page turns it into a button that shows it. ---------- */
const volts = v => (Math.abs(v) < 0.005 ? '0' : Math.abs(v) < 0.995 ? v.toFixed(2) : v.toFixed(1)).replace('-', '−') + ' V';
const amps = a => { a = Math.abs(a); return a >= 0.995 ? a.toFixed(1) + ' A' : a >= 0.00995 ? Math.round(a * 1000) + ' mA' : a >= 1e-3 ? (a * 1000).toFixed(1) + ' mA' : a >= 1e-5 ? (a * 1000).toFixed(2) + ' mA' : 'no current'; };
const ohms = r => r >= 1e6 ? +(r / 1e6).toPrecision(3) + ' MΩ' : r >= 1000 ? +(r / 1000).toPrecision(3) + ' kΩ' : +r.toPrecision(3) + ' Ω';
const watts = w => w >= 1 ? w.toFixed(1) + ' W' : Math.round(w * 1000) + ' mW';
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const NAME = { board: 'breadboard', supply: 'supply', led: 'LED', resistor: 'resistor', cap: 'capacitor', diode: 'diode', pot: 'potentiometer', switch: 'switch', dip4: 'DIP switch, 4 sliders', dip8: 'DIP switch, 8 sliders', button: 'button', wire: 'wire', label: 'label' };
const LEG = { cap: ['the first leg (+)', 'the second leg'], diode: ['the anode', 'the cathode (at the ring)'], pot: ['the left leg', 'the middle leg', 'the right leg'], supply: ['+', '−'], led: ['the long leg (+)', 'the short leg (−)'], switch: ['the left leg', 'the middle leg', 'the right leg'], button: ['a left leg', 'a right leg', 'a left leg', 'a right leg'], resistor: ['one end', 'one end'] };
const sliderAt = (p, k) => (k < DIPS[p.t] ? k : 2 * DIPS[p.t] - 1 - k) + 1;                 // the slider that a leg of a DIP switch belongs to
const leg = (p, k) => DIPS[p.t] ? `a leg of slider ${sliderAt(p, k)} of {${p.id}}` : p.chip ? `pin ${k + 1} (${p.chip.pins[k]}) of {${p.id}}` : MODULES[p.t] ? `the terminal ${MODULES[p.t].posts[k][0].replace('-', '−')} of {${p.id}}` : `${LEG[p.t][k]} of {${p.id}}`;
// Where a part or a wire is: X1/R1 is R1 inside the part X1
function home(b, id) { const pre = id.slice(0, id.lastIndexOf('/') + 1), items = pre ? b.copies.get(pre)?.items || [] : b.items; return { pre, items, place: b.places.get(pre), it: items.find(i => i.id === id) }; }
const inside = (id, pre) => id.startsWith(pre) && !id.slice(pre.length).includes('/');
const GATE = { NOT: h => h ? 'NOT turns low into high' : 'NOT turns high into low', AND: h => h ? 'AND: all inputs are high' : 'AND: not all inputs are high', NAND: h => h ? 'NAND: not all inputs are high' : 'NAND: all inputs are high',
  OR: h => h ? 'OR: at least one input is high' : 'OR: no input is high', NOR: h => h ? 'NOR: no input is high' : 'NOR: at least one input is high', XOR: h => h ? 'XOR: the inputs differ' : 'XOR: the inputs are equal' };
const word = h => h ? 'high' : 'low';

// What the multimeter shows. In ohm mode it sends a small current of its own through the circuit, as a real one does.
function gauge(b) {
  const m = b.meter, e = m?.e; if (!e) return { text: '– – –', note: '' };
  const v = b.V[e.a] - b.V[e.b], sign = x => x < 0 ? '−' : '';
  if (m.mode === 'volt') return { value: v, text: `${sign(Math.round(v * 100))}${Math.abs(v).toFixed(2)} V`, note: 'The red lead against the black lead.' };
  if (m.mode === 'amp') { const i = e.a === e.b ? 0 : b.amps(e); return { value: i, text: Math.abs(i) >= 1 ? `${sign(i)}${Math.abs(i).toFixed(2)} A` : `${sign(Math.round(i * 1e5))}${(Math.abs(i) * 1000).toFixed(2)} mA`, note: 'The current flows through the meter, so it joins the two points like a wire. Take the wire out and measure in its place.' }; }
  const live = b.supplies.some(p => p.e), r = v <= 0 ? 0 : v > 2.499 ? Infinity : v * 2500 / (2.5 - v);
  return { value: r, text: r === Infinity ? 'no connection' : ohms(r < 0.05 ? 0 : r), note: live ? 'The supply is on. Its currents disturb this measurement, so the number is wrong. Switch the supply off first.' : r < 1 ? 'The two points are connected.' : '' };
}

/* ---------- What holds a point ---------- */
// All nets that a supply or a working output reaches through something that conducts
function reach(b) {
  const ok = new Uint8Array(b.V.length), todo = [], next = new Map(), add = n => { if (!ok[n]) { ok[n] = 1; todo.push(n); } };
  const link = (p, q) => { if (!next.has(p)) next.set(p, []); next.get(p).push(q); };
  for (const e of b.els) if (e.own && !e.own.chip && (e.f === curve.ohm || e.f === curve.contact && e.on || e.f === curve.led && Math.abs(e.i) > 1e-5)) { link(e.a, e.b); link(e.b, e.a); }
  for (const p of b.supplies) if (p.e) p.n.forEach(add);
  for (const p of b.chips) if (p.live) for (const g of p.gates) if (g.out !== OFF) add(g.node);
  let k = 0; const spread = () => { for (; k < todo.length; k++) for (const m of next.get(todo[k]) || []) add(m); };
  spread(); for (const p of b.chips) if (ok[p.vcc] && ok[p.gnd]) for (const [a, c] of p.chip.inside) { add(p.n[a]); add(p.n[c]); } spread();       // resistors inside a chip
  return ok;
}
// Everything there is to know about one net
function look(b, n, held = reach(b)) {
  const all = b.on[n].map(m => ({ ...m, p: b.parts.get(m.id) })), legsHere = all.filter(m => m.p), r = { n, v: b.volts(n), all: legsHere, wires: all.filter(m => !m.p).map(m => m.id), outs: [], ins: [], plus: null, minus: null };
  for (const { p, leg: k } of legsHere) {
    if (p.chip) { const g = p.gates.find(g => g.node === n && p.chip.gates[p.gates.indexOf(g)].out === k), q = p.ins.find(q => q.pin === k || q.ref === k); if (g) r.outs.push(g); if (q) r.ins.push(q); }
    if (p.t === 'supply' && p.e) { if (k === 0) r.plus = p; else r.minus = p; }
  }
  const act = r.outs.filter(g => g.part.live && g.out !== OFF); r.up = act.filter(g => g.out === 1); r.down = act.filter(g => g.out === 0);
  r.kind = r.plus && r.minus && r.plus === r.minus ? 'short' : r.up.length && (r.down.length || r.minus) || r.down.length && r.plus ? 'fight' : r.plus ? 'plus' : r.minus ? 'ground' : act.length ? 'output' : held[n] ? 'held' : 'float';
  r.level = r.kind === 'float' ? 'floating' : r.v > 2 ? 'high' : r.v < 0.8 ? 'low' : 'between';
  return r;
}
// Which nets does nothing hold? One yes or no for each net
const loose = b => { const held = reach(b); return b.on.map((_, n) => look(b, n, held).kind === 'float'); };
const pinOf = g => `the output ${g.part.chip.pins[g.part.chip.gates[g.part.gates.indexOf(g)].out]} of {${g.part.id}}`;
// The strongest thing that connects a net with something firm, in words
function through(b, n, held) {
  const from = b.els.filter(e => (e.a === n || e.b === n) && e.own && !e.own.chip && (e.f === curve.contact && e.on || e.f === curve.ohm || e.f === curve.led && Math.abs(e.i) > 1e-5) && held[e.a === n ? e.b : e.a]).sort((p, q) => (p.r || 0.1) - (q.r || 0.1))[0];
  if (!from) { const m = b.on[n].find(m => b.parts.get(m.id)?.chip?.inside.some(q => q.includes(m.leg))); return m ? `The resistors inside {${m.id}} set it to two thirds of the supply.` : ''; }
  const o = look(b, from.a === n ? from.b : from.a, held), to = o.kind === 'ground' ? 'ground' : o.kind === 'plus' ? `+ (${volts(o.v)})` : o.kind === 'output' ? pinOf([...o.up, ...o.down][0]) : `a point at ${volts(o.v)}`, p = from.own;
  return p.t === 'button' ? `The pressed button {${p.id}} joins it with ${to}.` : p.t === 'switch' ? `The switch {${p.id}} joins it with ${to}.` : DIPS[p.t] ? `Slider ${p.contacts.findIndex(c => c.e === from) + 1} of {${p.id}} joins it with ${to}.` : p.t === 'resistor' || p.t === 'pot' ? `The ${NAME[p.t]} {${p.id}} (${ohms(from.r)}) connects it with ${to}.` : `The ${NAME[p.t]} {${p.id}} connects it with ${to}.`;
}

// What a block reads: a pin that works both ways does not count while the block itself drives it
const reads = k => k.ins.filter(q => !k.gates.some(g => g.pin === q.pin && g.next !== OFF));

/* ---------- Explain what is happening here ---------- */
function explainNet(b, n, pre = '') {
  if (n === undefined) return ['Nothing is plugged in here, so nothing happens. The five holes of this row are joined inside the board. The two rows on both sides of the gap are not.'];
  const held = reach(b), r = look(b, n, held), out = [], others = [...new Set(r.all.filter(m => inside(m.id, pre)).map(m => leg(m.p, m.leg)))], logic = r.ins.filter(q => q.part.live && q.node === n && (q.ref < 0 || q.part.chip.run)), off = r.outs.filter(g => g.part.live && !g.open && g.out === OFF), post = b.places.get(pre).posts;
  if (pre) for (const [at, key] of [...post].concat(MODULES[b.parts.get(pre.slice(0, -1)).t].posts.map(q => [q[3] + ',' + q[4], q[0]]))) { const [x, y] = at.split(',').map(Number); if (!post.has(at) && b.net(x, y, b.places.get(pre)) === n) others.push(`the terminal ${key.replace('-', '−')} outside`); }
  out.push(others.length ? `Joined here: ${list(others.length > 8 ? [...others.slice(0, 7), `${others.length - 7} more legs`] : others)}.` : 'Only wires are plugged in here, no part.');
  const heat = g => Math.abs(g.out ? g.hi.f(b.V[g.hi.a] - b.V[g.hi.b], g.hi) : g.lo.f(b.V[g.lo.a] - b.V[g.lo.b], g.lo));
  if (r.kind === 'short') out.push(`+ and − of {${r.plus.id}} are joined directly. This is a short circuit: ${amps(r.plus.amps)} flow, all the supply can give, and the voltage has fallen to ${volts(r.v)}.`);
  else if (r.kind === 'fight' && r.up.length && r.down.length) out.push(`Two outputs fight. ${list(r.up.map(pinOf))} pulls up, ${list(r.down.map(pinOf))} pulls down. ${amps(heat(r.down[0]))} flow from one into the other, and the point ends up at ${volts(r.v)}.`.replace(/\. the/g, '. The'));
  else if (r.kind === 'fight') { const g = r.minus ? r.up[0] : r.down[0]; out.push(`${pinOf(g).replace('the', 'The')} pulls ${g.out ? 'up' : 'down'}, but it is wired straight to ${r.minus ? 'ground' : '+'}. The wire wins: ${volts(r.v)}. ${amps(heat(g))} flow for nothing.`); }
  else if (r.kind === 'plus') out.push(`This is + of {${r.plus.id}}: ${volts(r.v)}.`);
  else if (r.kind === 'ground') out.push(`This is ground, − of {${r.minus.id}}. All voltages are counted from here, so it is 0 V.`);
  else if (r.kind === 'output') { const g = [...r.up, ...r.down][0], i = heat(g); out.push(`${pinOf(g).replace('the', 'The')} holds it ${word(g.out)}: ${volts(r.v)}.` + (i > 1e-4 ? ` ${amps(i)} flow ${g.out ? 'out of' : 'into'} the pin.` : '')); const s = g.part.family.sink; if (!g.out && i > s[0]) out.push(`That is more than the ${s[1]} mA the datasheet promises for a low output.`); }
  else if (r.kind === 'held') out.push(`${through(b, n, held)} It is at ${volts(r.v)}.`);
  else if (r.outs.some(g => g.open && g.part.live)) out.push(`${pinOf(r.outs.find(g => g.open)).replace('the', 'The')} can only pull down, and it has let go. Nothing pulls this point up: a resistor of about 4.7 kΩ to + is missing.`);
  else out.push((off.length ? `${list(off.map(pinOf)).replace('the', 'The')} ${off.length > 1 ? 'have' : 'has'} let go. ` : '') + (logic.some(q => q.ref < 0) ? `Nothing holds this point: it floats. The open input lets a tiny current out, which lifts it to about ${volts(r.v)}. The chip reads that as high most of the time, but noise can make it read low for a moment.` : 'Nothing gives this point a voltage: it floats.'));
  if (r.level === 'between' && r.kind !== 'float') out.push(`${volts(r.v)} is neither a proper low (below 0.8 V) nor a proper high (above 2 V). Each input decides for itself.`);
  const ins = logic;
  if (ins.length) out.push(`${ins.length === 1 ? 'The input' : 'The inputs'} ${list(ins.slice(0, 6).map(q => `${q.part.chip.pins[q.pin]} of {${q.part.id}}`))} ${ins.length === 1 ? 'reads' : 'read'} ${ins.every(q => q.h) ? 'high' : ins.some(q => q.h) ? 'it differently' : 'low'}.`);
  return out;
}
function explain(b, id) {
  const { it, place, pre } = home(b, id), p = b.parts.get(id);
  if (!it) return [];
  if (it.t === 'label') return ['A label. It changes nothing in the circuit.'];
  if (it.t === 'wire') return [...(b.at(...it.p[0], place) && b.at(...it.p[it.p.length - 1], place) ? [] : ['One end of this wire is not plugged in.']), ...explainNet(b, b.nets.get(b.at(...it.p[0], place) || id + '.0'), pre)];
  if (it.t === 'board' && it.rail === false) return ['The holes are joined inside the board: in rows of five on each side of the gap. The gap separates the two halves. This board has no rails, so + and − need rows of their own, or a power rail beside it.'];
  if (it.t === 'board') return ['The holes are joined inside the board: in rows of five on each side of the gap, and along the four rails. The gap separates the two halves. Rails at the top and at the bottom are separate, and so are the rails of the next board.'];
  if (!p) return [];
  if (p.dead) return [`{${id}} is dead. It got hotter than ${p.heat[4]} °C. Replace it, and take away the reason first, or the next one dies as well.`];
  if (MODULES[it.t]) {
    const m = MODULES[it.t], at = name => m.posts.findIndex(q => q[0] === name), v = b.V[p.n[at('+')]] - b.V[p.n[at('-')]], on = (m.lamps || []).filter(q => (b.parts.get(id + '/' + q[0])?.e?.i || 0) > 2e-4).map(q => q[4]), count = m.items.filter(i => i.t !== 'wire' && i.t !== 'board').length;
    return [`${m.about}. Inside is a real circuit of ${count} parts. Open it to see it work.`, ...(at('+') < 0 ? [] : v > 4.5 && v < 5.5 ? [`It gets its supply: ${volts(v)} between + and −.`] : [`It gets ${volts(v)} between + and −. It needs 5 V.`]), ...(m.lamps ? [on.length ? `Lit now: ${list(on)}.` : 'No lamp is lit now.'] : [])];
  }
  const warm = p.T > 45 ? [`It is ${Math.round(p.T)} °C warm.${p.T > p.heat[2] ? ' That is too hot to touch.' : ''}`] : [], v = k => b.volts(p.n[k]);
  if (p.chip) {
    const d = p.chip, held = reach(b), out = [], up = b.V[p.vcc], down = b.V[p.gnd];
    if (p.v < -0.3) return [`VCC is at ${volts(up)} and GND at ${volts(down)}: the supply is the wrong way round. ${amps(p.rail.f(p.v, p.rail))} flow through the chip, and it gets hot. Is it turned around?`, ...warm];
    if (!held[p.vcc]) out.push(`VCC (pin ${d.vcc + 1}) is not connected to +. Without supply the chip does nothing, and its outputs let go.`);
    if (!held[p.gnd]) out.push(`GND (pin ${d.gnd + 1}) is not connected to −. ${p.live ? `The chip finds a way out through other pins and seems to work, but its GND pin sits at ${volts(down)}, so all its levels are shifted.` : 'The chip does not work without ground.'}`);
    if (held[p.vcc] && held[p.gnd]) out.push(p.live ? p.v > (d.most || 5.5) ? `It gets ${volts(p.v)}. That is more than the ${d.most || 5.25} V it is made for${p.v > Math.floor(p.family.most) ? `, and above ${Math.floor(p.family.most)} V it breaks` : ''}.` : `VCC is at ${volts(up)}, GND at ${volts(down)}: it has the supply it needs${p.v < (d.least || 4.75) ? `, but less than the ${d.least || 4.75} V it should get` : ''}.` : `It gets only ${volts(p.v)}. It needs about 5 V and stops working below ${p.family.work[0]} V.`);
    if (p.live && p.gates[0].kind === 'CLOCK') { const g = p.gates[0]; out.push(`It swings ${g.hz} ${g.hz === 1 ? 'time' : 'times'} per second. Right now its output is ${word(g.out)}.`); }
    else if (p.live && p.gates[0].kind === 'CMP') {
      const used = p.gates.filter(g => b.on[g.node].length > 1);
      for (const g of used) { const [q] = g.ins, up = b.V[q.node] > b.V[q.gnd], y = d.pins[d.gates[p.gates.indexOf(g)].out]; out.push(`${d.pins[q.pin].replace('-', '−')} is at ${volts(b.V[q.node])}, ${d.pins[q.ref].replace('-', '−')} at ${volts(b.V[q.gnd])}. The + input is ${up ? 'higher' : 'lower'}, so ${y} ${up ? 'lets go' : 'pulls low'}: ${volts(b.V[g.node])}.`); }
      if (used.length < p.gates.length) out.push(`${p.gates.length - used.length} of its ${p.gates.length} comparators ${p.gates.length - used.length === 1 ? 'is' : 'are'} not used.`);
    } else if (p.live && p.gates[0].kind === 'TIMER') {
      const [end, start, reset] = p.gates[0].ins, top = b.V[end.gnd] - down, does = p.gates[0].next ? 'OUT is high and DISCH lets go' : 'OUT is low and DISCH pulls low';
      out.push(`Its two limits are ${volts(top / 2)} for TRIG and ${volts(top)} for THRES: one third and two thirds of the supply, unless CONT is wired to something.`, `TRIG is at ${volts(b.V[start.node] - down)}, THRES at ${volts(b.V[end.node] - down)}.`);
      out.push(!reset.h ? `RESET is low${held[reset.node] ? '' : ' (open)'}, so ${does}, whatever the other pins say.` : !start.h ? `TRIG is below its limit. That starts the timer: ${does}.${end.h ? ' THRES is above its limit as well, but TRIG counts more.' : ''}` : end.h ? `THRES is above its limit. That ends it: ${does}.` : `Neither limit is reached, so the chip keeps what it did last: ${does}.`);
    } else if (p.live && d.run) {
      const used = p.blocks.filter(k => k.gates.some(g => b.on[g.node].length > 1)), name = q => d.pins[q.pin] + (held[q.node] ? '' : ' (open)'), are = (l, what) => l.length ? [`${list(l)} ${l.length > 1 ? 'are' : 'is'} ${what}`] : [];
      const go = (k, out, one, more) => { const l = k.gates.filter(g => g.next === out).map(g => d.pins[g.pin]); return l.length ? [`${list(l)} ${l.length > 1 ? more : one}`] : []; };
      for (const k of used) out.push(`${[...are(reads(k).filter(q => q.h).map(name), 'high'), ...are(reads(k).filter(q => !q.h).map(name), 'low')].join('. ')}.${d.holds ? ` It holds ${d.holds(k.mem, k.was, it)}.` : ''} So ${list([...go(k, 1, 'goes high', 'go high'), ...go(k, 0, 'goes low', 'go low'), ...go(k, OFF, 'lets go', 'let go')])}.`);
      if (used.length < p.blocks.length) out.push(used.length ? `${p.blocks.length - used.length} of its ${p.blocks.length} parts ${p.blocks.length - used.length === 1 ? 'is' : 'are'} not used.` : 'None of its outputs is wired to anything yet.');
    } else if (p.live) {
      const used = p.gates.filter(g => b.on[g.node].length > 1 || g.ins.some(q => b.on[q.node].length > 1));
      for (const g of used) out.push(`${list(g.ins.map(q => `${d.pins[q.pin]} is ${word(q.h)}${held[q.node] ? '' : ' (open)'}`))}, so ${d.pins[d.gates[p.gates.indexOf(g)].out]} goes ${word(g.next)}. ${GATE[g.kind](g.next)}.`);
      if (used.length < p.gates.length) out.push(`${p.gates.length - used.length} of its ${p.gates.length} gates ${p.gates.length - used.length === 1 ? 'is' : 'are'} not used.`);
    }
    return [...out, ...warm];
  }
  if (p.t === 'supply') return [!p.e ? 'It is switched off.' : `It is set to ${volts(p.e.v0)} and gives ${amps(p.amps)}.` + (p.amps > 1.9 ? ` That is all it can give, so its voltage has fallen to ${volts(v(0) - v(1))}. Somewhere there is a short circuit.` : ' It can give 2 A at most.'), ...warm];
  if (p.t === 'switch') return [`The middle leg is joined with the ${p.pos ? 'right' : 'left'} leg: ${volts(v(1))}. The ${p.pos ? 'left' : 'right'} leg is cut off.`];
  if (DIPS[p.t]) { const on = p.contacts.flatMap((_, k) => p.pos >> k & 1 ? [k + 1] : []); return [`${!on.length ? 'All its sliders are off' : on.length > 1 ? `Sliders ${list(on)} are on` : `Slider ${on[0]} is on`}. A slider that is on joins the two legs above and below it. One that is off joins nothing.`]; }
  if (p.t === 'button') return [p.n[0] === p.n[1] ? 'Both sides are joined all the time, pressed or not. Its legs share a row of five, or a wire joins them.' : p.pos ? 'It is pressed: the left and the right legs are joined.' : 'It is not pressed. The two left legs are always joined, and so are the two right legs. Pressing joins left with right.'];
  if (p.t === 'pot') { const w = Math.max(0, Math.min(1, it.turn ?? 0.5)); return [`Its knob stands at ${Math.round(w * 100)} %: ${ohms(Math.max(5, w * it.ohm))} from the middle to the left leg, ${ohms(Math.max(5, (1 - w) * it.ohm))} to the right leg. The middle leg is at ${volts(v(1))}.`, ...warm]; }
  const i = p.e?.i || 0, across = v(0) - v(1);
  if (p.n[0] === p.n[1]) return [`Both legs are joined outside the part, by the board or by a wire. The current takes that way and nothing flows through {${id}}.`];
  if (p.t === 'cap') { const flow = b.amps(p.e), small = Math.abs(flow) < 2e-7, rails = b.hub[p.n[0]] && b.hub[p.n[1]]; return [rails ? `It sits straight across the supply and holds ${volts(across)}. On a real board that catches very short disturbances of the supply. The bench has none of those, so here it changes nothing.` : `It holds ${volts(across)}.` + (small ? ' It is full, so no current flows any more.' : ` It is ${flow * across > 0 ? 'filling' : 'emptying'}: ${Math.abs(flow) < 1e-5 ? (Math.abs(flow) * 1e6).toFixed(1) + ' µA' : amps(flow)} flow.`), ...(it.uf >= 1 && across < -1 ? ['It is the wrong way round. A large capacitor has a + leg, and backwards it leaks, gets hot and dies.'] : []), ...warm]; }
  if (p.t === 'diode') return [i > 1e-5 ? `It conducts: ${amps(i)} flow from the anode to the cathode, and it keeps ${volts(across)} for itself.` : `It blocks: the anode is at ${volts(v(0))}, the cathode at ${volts(v(1))}. Current goes only from the anode to the cathode, and only above about 0.6 V.`, ...warm];
  if (p.t === 'resistor') return [Math.abs(i) < 1e-5 ? 'Almost no current flows through it, so there is no voltage across it.' : `${amps(i)} flow through it. It takes ${volts(Math.abs(across))} away: ${ohms(it.ohm)} × ${amps(i)}.${p.w > 1e-3 ? ` ${watts(p.w)} become heat${p.w > 0.25 ? ', more than the 250 mW it can stand' : ''}.` : ''}`, ...warm];
  return [i > 3e-5 ? `It is lit: ${amps(i)} flow from the long to the short leg, and it keeps ${volts(across)}.` + (i > 0.03 ? ' That is more than the 30 mA it can stand. It needs a resistor in its path.' : i < 1e-3 ? ' That is very little, so it is hard to see.' : '')
    : across < -1 ? `It is dark because it is the wrong way round: the long leg is at ${volts(v(0))}, the short leg at ${volts(v(1))}. Current only goes from the long to the short leg.`
      : `It is dark: there are only ${volts(across)} across it. A ${it.color || 'red'} LED needs about ${LED[it.color || 'red'][0].toFixed(1)} V.`, ...warm];
}

// Can this open input of a block ever change what the block does? With LOAD wired to +, for example, the counter 74LS161 never looks at A to D.
// What is wired straight to + or − stays as it is. All the rest is tried at random, once with this input at rest and once with it moving.
function matters(b, k, q, held) {
  const d = k.part.chip, rnd = S.random(1); if (d.bytes) return true;
  const fixed = k.ins.map(i => i !== q && ['plus', 'ground'].includes(look(b, i.node, held).kind));
  for (let n = 0; n < 300; n++) {
    const mem = JSON.stringify(d.start ? d.start(rnd) : {}), two = [0, 1].map(moves => ({ moves, mem: JSON.parse(mem), was: null }));
    for (let step = 0; step < 4; step++) {
      const levels = k.ins.map((i, j) => fixed[j] ? i.h : +(rnd() < 0.5));
      const [x, y] = two.map(t => { const l = levels.map((h, j) => k.ins[j] === q && !t.moves ? 1 : h), out = d.run(l, t.was || l, t.mem, {}); t.was = l; return out.map(o => o == null ? OFF : +!!o).join(''); });
      if (x !== y) return true;
    }
  }
  return false;
}

/* ---------- Why isn't it working? ----------
   Each finding has a hint and a cause. The page shows the hint first and the cause only when asked again.
   Causes come before symptoms: a chip the wrong way round before the short circuit it makes. */
function why(b, { paused } = {}) {
  const out = [], find = (hint, cause, ...at) => out.push({ hint, cause, at: [...new Set(at.flat(9).filter(Boolean))] });
  const parts = [...b.parts.values()].filter(p => !p.id.includes('/')), chips = b.chips.filter(p => !p.id.includes('/')), wires = b.items.filter(i => i.t === 'wire'), held = reach(b), on = b.supplies.some(p => p.e);
  const spots = it => legs(it).map(q => b.at(...q)), wiresAt = key => wires.filter(w => spots(w).includes(key)).map(w => w.id), isRail = k => /:r\d+$/.test(k);
  const alone = (key, id) => key && !isRail(key) && !b.items.some(i => i.id !== id && spots(i).includes(key));
  const pin = (p, k) => `${p.chip.pins[k]} (pin ${k + 1}) of {${p.id}}`, outPin = g => g.part.chip.gates[g.part.gates.indexOf(g)].out;
  if (!parts.length) { find('The bench has no parts yet.', 'Take a breadboard, a supply and some parts from the drawer.'); return out; }
  if (paused) find('Look at the clock control.', 'Bench time is stopped. Press Run.');
  if (!b.supplies.length) find('What gives this circuit its energy?', 'There is no supply on the bench. Take one from the drawer and wire + and − to the rails.');
  for (const p of b.supplies) if (p.dead) find('Look at the supply.', `{${p.id}} is dead. It was overloaded for too long. Remove the short circuit, then replace it.`, p.id); else if (!p.e) find('Look at the supply.', `{${p.id}} is switched off.`, p.id);
  for (const p of parts) if (p.dead && p.t !== 'supply') find('One part no longer does anything. Can you see which?', `{${p.id}} is dead: it got too hot. Replace it, but first find out why. ${p.t === 'led' ? 'Is there a resistor in its path?' : p.chip ? 'Was it turned around, or did it get too many volts?' : 'Its value may be too small.'}`, p.id);

  // How the parts sit
  const odd = new Set();
  for (const p of parts) {
    if (p.t === 'supply') continue;
    const keys = spots(p.item), loose = keys.filter(k => !k).length, n = keys.length;
    if (loose) { odd.add(p.id); find('Is every part really plugged in?', `${loose === n ? 'No leg' : loose === 1 ? 'One leg' : `${loose} legs`} of {${p.id}} ${loose === n ? 'is' : loose === 1 ? 'is not' : 'are not'} in a hole.`, p.id); }
    else if ((p.chip || DIPS[p.t]) && keys.every((k, i) => k === keys[n - 1 - i])) { odd.add(p.id); find('Look at how the chip sits on the board.', `{${p.id}} does not sit across the gap. Its two rows of pins share the same rows of five, so opposite pins are joined.`, p.id); }
    else if (p.t === 'button' && p.n[0] === p.n[1]) { odd.add(p.id); find('Look at the legs of each part. Are they in different rows?', `{${p.id}} joins all the time: its left and right legs share a row of five. Turn it by a quarter.`, p.id); }
    else if (n === 2 && p.n[0] === p.n[1]) { odd.add(p.id); find('Look at the legs of each part. Are they in different rows?', `Both legs of {${p.id}} are joined by the board or by a wire, so the current goes around it.`, p.id); }
  }
  // The supply of each chip, and short circuits
  for (const p of chips) if (p.v < -0.3 && !odd.has(p.id)) { odd.add(p.id); find('Look closely at the chips. Which way does the notch point?', `{${p.id}} gets its supply the wrong way round: + is on GND and − on VCC. ${(p.item.r || 0) === 2 ? 'Turn it around.' : 'Check the two supply wires, or turn it around.'}`, p.id); }
  for (const p of b.supplies) if (p.e && p.n[0] === p.n[1]) {
    // the chain of wires from + to -
    const [from, to] = spots(p.item), prev = new Map([[from, null]]), todo = [from];
    for (const k of todo) for (const w of wires) { const [s, e] = spots(w); for (const [x, y] of [[s, e], [e, s]]) if (x === k && y && !prev.has(y)) { prev.set(y, [k, w.id]); todo.push(y); } }
    const way = []; for (let k = to; prev.get(k); k = prev.get(k)[0]) way.unshift(prev.get(k)[1]);
    find('Read the display of the supply. How much current flows, and how much voltage is left?', way.length ? `+ and − are joined directly. The way from + to − goes through ${list(way.map(w => `{${w}}`))}. One of these wires is in the wrong place.` : '+ and − are joined directly, through the legs of a part.', way);
  }
  // A rail that nothing holds: with signal pins on it but no supply pin, it can be a bus line at rest
  if (on) for (const [k, n] of b.nets) if (isRail(k) && !k.includes('/') && !held[n] && b.on[n].length > 1) {
    const [board, r] = k.split(':'), q = +r.slice(1), name = `${q < 2 ? 'upper' : 'lower'} ${q % 18 ? '−' : '+'} rail of {${board}}`, { ins, outs, all } = look(b, n, held);
    if (ins.length + outs.length && !all.some(({ p, leg }) => p.chip && [p.chip.vcc, p.chip.gnd].includes(leg))) find('Follow the rails. Does anything drive each of them right now?', `Nothing drives the ${name} right now, so it floats. That is normal for a bus line that nobody is using. If the rail should bring power, wire it to the supply.`, wiresAt(k));
    else find('Follow the rails. Are they all connected to the supply? Top and bottom are not joined inside the board, and neither are the rails of two boards.', `The ${name} is in use, but no wire connects it with the supply.`, wiresAt(k));
  }
  if (on) for (const p of chips) {
    if (odd.has(p.id)) continue;
    const miss = [[p.vcc, `VCC (pin ${p.chip.vcc + 1}) with +`], [p.gnd, `GND (pin ${p.chip.gnd + 1}) with −`]].filter(([n]) => !held[n]);
    if (miss.length) find('Does every chip get its supply? It needs two wires, whatever else it does.', `{${p.id}} is not connected to the supply: join ${list(miss.map(m => m[1]))}.` + (p.live ? ' It seems to work now, but only because it finds ground through another pin.' : ''), p.id);
    else if (p.v < 4.5 || p.v > 5.5 && p.v > (p.chip.most || 5.5)) find('Measure the voltage between VCC and GND of each chip.', `{${p.id}} gets ${p.v < 4.5 ? 'only ' : ''}${volts(p.v)}. It is made for 5 V.`, p.id);
  }
  for (const p of b.supplies) if (p.e && p.n[0] !== p.n[1] && p.amps > 1.9 && !odd.size) { const e = parts.filter(q => q.t !== 'supply').flatMap(q => q.els.map(e => [Math.abs(e.i), q.id])).sort((x, y) => y[0] - x[0])[0]; if (e) find('Read the display of the supply. How much current flows?', `The supply is overloaded. Most of the current goes through {${e[1]}}.`, e[1]); }

  // Outputs
  const seen = new Set();
  for (const p of chips) if (p.live) for (const g of p.gates) {
    if (seen.has(g.node)) continue; seen.add(g.node);
    const r = look(b, g.node, held), key = b.at(...legs(p.item)[outPin(g)]), at = [...new Set(r.outs.map(o => o.part.id)), ...new Set(r.outs.flatMap(o => o.part.id.includes('/') ? [] : wiresAt(b.at(...legs(o.part.item)[outPin(o)]))))];
    const by = b.els.find(e => e.f === curve.contact && (e.a === g.node || e.b === g.node) && ['plus', 'ground'].includes(look(b, e.a === g.node ? e.b : e.a, held).kind));
    if (by) find('Is a switch or a button wired to an output? Check the pins in the pinout.', `{${by.own.id}} is wired to ${pin(p, outPin(g))}. That pin is an output: it sets its own level and fights against the switch.`, by.own.id, p.id, wiresAt(key));
    else if (r.kind === 'fight') find(r.up.length && r.down.length ? 'Does any wire join two outputs?' : 'Is an output wired to something that never gives way?', explainNet(b, g.node)[1], at);
    else if ([...r.up, ...r.down].filter(o => !o.open).length > 1) find('Does any wire join two outputs?', `${list([...r.up, ...r.down].map(pinOf))} are joined. That only works as long as they agree.`.replace(/^the/, 'The'), at);
    else if (r.kind === 'output') {
      const e = g.out === OFF ? null : g.out ? g.hi : g.lo, i = e ? e.f(b.V[e.a] - b.V[e.b], e) : 0;
      if (g.out === 1 && r.v < 2.4 && p.v > 4.5) find('How much current does each output have to give?', `${pinOf(g).replace('the', 'The')} has to give ${amps(i)}. That drags its high level down to ${volts(r.v)}. Put a larger resistor in the path.`, p.id, r.all.filter(m => !m.p.chip).map(m => m.p.id));
      if (!g.out && i > p.family.sink[0]) find('How much current does each output have to take?', `${amps(i)} flow into ${pinOf(g)}. The datasheet promises a proper low only up to ${p.family.sink[1]} mA.`, p.id);
    }
  }
  // Parts with a circuit inside
  if (on) for (const p of parts) if (MODULES[p.t] && MODULES[p.t].posts.some(q => q[0] === '+')) { const [u, d] = ['+', '-'].map(k => p.n[MODULES[p.t].posts.findIndex(q => q[0] === k)]), v = b.V[u] - b.V[d]; if (v < 4.5 || v > 5.5) find('Does every part get its supply?', `{${p.id}} gets ${volts(v)} between its terminals + and −. It needs 5 V.`, p.id); }
  for (const p of parts) if (p.t === 'cap' && p.item.uf >= 1 && b.V[p.n[0]] - b.V[p.n[1]] < -1) find('A large capacitor has a + leg. Which way does it point?', `{${p.id}} is the wrong way round.`, p.id);
  // LEDs, and what gets hot
  for (const p of parts) if (p.t === 'led' && !p.dead && !odd.has(p.id)) {
    const across = b.V[p.n[0]] - b.V[p.n[1]];
    if (across < -1) find('An LED lets current through in one direction only.', `{${p.id}} is the wrong way round. Its long leg has to point to +.`, p.id);
    else if (p.e.i > 0.03) { odd.add(p.id); find('What limits the current through the LED?', `${amps(p.e.i)} flow through {${p.id}}, and it can stand 30 mA. Put a resistor of 220 to 1,000 Ω in its path.`, p.id); }
    else if (p.e.i > 1e-5 && p.e.i < 5e-4) find('Is an LED faintly lit?', `Only ${amps(p.e.i)} flow through {${p.id}}. The resistor in its path is too large, or the current takes a way you did not plan.`, p.id);
  }
  for (const p of parts) if (!p.dead && p.heat && p.t !== 'supply' && !odd.has(p.id) && Math.max(p.T, 25 + p.w * p.heat[0]) > p.heat[2] + 20) find('Is something getting hot?', `{${p.id}} turns ${watts(p.w)} into heat and is ${Math.round(p.T)} °C warm. ${p.t === 'resistor' ? 'It is made for 250 mW. Take a larger value.' : explain(b, p.id)[0]}`, p.id);

  // Inputs
  const told = new Set(), inputsAt = n => b.inputs.filter(q => q.node === n && q.part.live);
  for (const p of parts) if (p.t === 'switch' && !odd.has(p.id) && inputsAt(p.n[1]).length) spots(p.item).forEach((k, i) => { if (i !== 1 && alone(k, p.id)) { told.add(p.id); find('What does each switch connect to, in both positions?', `The ${i ? 'right' : 'left'} leg of {${p.id}} is not connected. In that position the input floats and usually reads high. Wire that leg to ${i ? '+' : '−'}.`, p.id); } });
  for (const p of chips) if (p.live) for (const g of p.gates) {
    if (b.on[g.node].length < 2 && (g.block || !g.ins.some(q => b.on[q.node].length > 1))) continue;           // a gate that nobody uses
    for (const q of g.ins) {
      if (told.has(q) || g.block && p.gates.some(o => o.node === q.node) && g.block.gates.every(o => o.next === OFF)) continue; told.add(q);     // a pin for both directions: open while the chip is switched off is as it should be
      const r = look(b, q.node, held), by = r.all.find(m => m.p.t === 'button' || m.p.t === 'switch' || DIPS[m.p.t]), dip = by && DIPS[by.p.t], slider = dip && sliderAt(by.p, by.leg);
      if (by && told.has(by.p.id)) continue;
      if (r.kind === 'float' && g.block && !q.gates.some(o => matters(b, o.block, q, held))) continue;
      if (r.kind === 'float' && r.outs.some(o => o.open)) find('Can every output push its wire up?', explainNet(b, q.node).find(s => s.includes('can only pull down')) || '', p.id, r.outs.map(o => o.part.id));
      else if (r.kind === 'float' && q.ref >= 0) find('Is every input that matters connected?', by?.p.t === 'button' ? `Input ${pin(p, q.pin)} is open while the button {${by.p.id}} is not pressed, so it drifts. Add a resistor of about 10 kΩ from this row to +.` : `Input ${pin(p, q.pin)} is not connected to anything that holds it, so it drifts.`, p.id, by ? by.p.id : []);
      else if (r.kind === 'float') find('Is every input that matters held high or low, in every position of the switches?', by ? `Input ${pin(p, q.pin)} is open while ${by.p.t === 'button' ? `the button {${by.p.id}} is not pressed` : dip ? `slider ${slider} of {${by.p.id}} ${by.p.pos >> slider - 1 & 1 ? 'is on, but its other leg leads nowhere' : 'is off'}` : `{${by.p.id}} stands like this`}. It floats and usually reads high. ${by.p.t === 'button' ? 'Add a resistor of about 1 kΩ from this row to −.' : dip ? 'Add a resistor from this row: about 1 kΩ to − if the slider leads to +, or about 10 kΩ to + if it leads to −.' : 'Connect the free leg of the switch as well.'}` : `Input ${pin(p, q.pin)} is not connected to anything that holds it. It floats and usually reads high.`, p.id, by ? by.p.id : []);
      else if (r.level === 'between' && r.kind === 'held' && q.ref < 0) {
        const pull = b.els.find(e => e.f === curve.ohm && e.own && e.r > 2000 && (e.a === q.node || e.b === q.node));
        find('Measure the voltage at the inputs. Is it clearly below 0.8 V or above 2 V?', pull ? `Input ${pin(p, q.pin)} is at ${volts(r.v)}, neither low nor high. {${pull.own.id}} is too large: the input pushes a small current out, and ${ohms(pull.r)} are too much to pull it down. Take about 1 kΩ.` : `Input ${pin(p, q.pin)} is at ${volts(r.v)}, neither low nor high. Something loads this point too much.`, p.id, pull ? pull.own.id : wiresAt(b.at(...legs(p.item)[q.pin])));
      }
    }
  }
  // Wires that lead nowhere
  for (const w of wires) {
    const ends = spots(w);
    if (ends.some(k => !k)) find('Follow each wire to its end.', `One end of {${w.id}} is not plugged in.`, w.id);
    else if (ends[0] === ends[1]) find('Does every wire join two different rows?', `{${w.id}} starts and ends in the same row, so it does nothing.`, w.id);
    else if (ends.some(k => alone(k, w.id))) find('Follow each wire to its end. Does it arrive at a pin?', `One end of {${w.id}} is alone in its row. Is it one hole off?`, w.id);
  }
  // Outputs that never rest because they lead back to their own input
  for (const p of chips) for (const g of p.gates) if (g.rate > 1e6 && !told.has(g)) {
    const way = [g.node], loop = new Set();
    for (const n of way) for (const q of inputsAt(n)) for (const o of q.gates) if (!loop.has(o)) { loop.add(o); way.push(o.node); }
    if (!loop.has(g)) continue;
    loop.forEach(o => told.add(o));
    find('Does anything here never come to rest?', `${pinOf(g).replace('the', 'The')} leads back to its own input. It changes ${(g.rate / 1e6).toFixed(0)} million times per second, because each change turns it round again.`, [...loop].map(o => o.part.id));
    break;
  }
  return out;
}

/* ---------- Guided builds ----------
   A build is tested on a copy of the bench: switches are flipped, buttons pressed, and only the lights and pins count. */
const controls = l => [...l.b.parts.values()].filter(p => p.t === 'switch' || p.t === 'button').map(p => p.id).slice(0, 7);
const lights = l => [...l.b.parts.values()].filter(p => p.t === 'led').map(p => p.id);
// the lowest supply voltage any of these chips has seen
const weakest = chips => chips.reduce((m, p) => !m || p.v < m.v ? { id: p.id, v: p.v } : m, null);
const trouble = l => [...l.b.parts.values()].find(p => p.dead || p.heat && p.T > p.heat[2]);
const chips555 = l => [...l.b.parts.values()].filter(p => p.t === 'NE555');
function needs555(l) {
  if (!chips555(l).length) return { ok: false, text: 'There is no NE555 on the bench yet.' };
  if (!lights(l).length) return { ok: false, text: 'There is no LED yet that shows the output.' };
  l.run(5); return chips555(l).some(p => p.live) ? null : { ok: false, text: 'The NE555 gets no proper supply.' };
}
// Watch the LEDs without touching anything: for each one its stretches of light and dark, [lit, seconds]
function blinks(l, seconds = 12, ms = 10) {
  const out = Object.fromEntries(lights(l).map(id => [id, []]));
  for (let t = 0; t < seconds * 1000; t += ms) { l.run(ms); for (const id in out) { const on = +l.lit(id), r = out[id], last = r[r.length - 1]; if (last && last[0] === on) last[1] += ms / 1000; else r.push([on, ms / 1000]); } }
  return out;
}
const GUIDES = [
  { id: 'led', title: 'LED and resistor', goal: 'Make an LED light up, and keep it alive.',
    idea: 'An LED keeps about 2 V for itself and does not limit its own current. A resistor in the same path takes the rest of the 5 V and sets the current.',
    steps: ['Put down a breadboard and a 5 V supply. Wire + of the supply to a rail marked + (red line) and − to a rail marked − (blue line).', 'Put a resistor of 220 to 1,000 Ω from the + rail to any row of five.', 'Put the long leg of the LED into the same row, and the short leg into another row.', 'Wire that other row to the − rail.'],
    then: 'Now ruin it: turn the LED round, or take the resistor away.',
    finished: `supply V1 5
      wire V1+ T+3 red
      wire V1- T-3 black
      resistor R1 330 T+15 a15
      led D1 red c15 c18
      wire a18 T-18 black`,
    check(items) {
      const l = lab(items); if (!lights(l).length) return { ok: false, text: 'There is no LED on the bench yet.' };
      l.run(100); const first = lights(l).filter(l.lit); l.run(12000);
      const bad = trouble(l), good = lights(l).find(id => l.mA(id) > 1.5 && l.mA(id) < 30);
      if (bad) return { ok: false, text: first.length ? `The LED lights, but {${bad.id}} gets ${bad.dead ? 'so hot that it dies' : 'too hot'} within 12 seconds.` : `{${bad.id}} gets too hot.` };
      return good ? { ok: true, text: `{${good}} is lit with ${amps(l.mA(good) / 1000)}, and after 12 seconds everything is still cool.` } : { ok: false, text: 'No LED is lit yet. A lit LED needs at least 1.5 mA.' };
    } },
  { id: 'or', title: 'OR gate on a 74LS32', goal: 'An LED that lights when switch A or switch B is on, or both.',
    idea: 'A chip holds four separate OR gates. It needs its own supply on VCC and GND. Every input has to be held high or low at all times.',
    steps: ['Put a 74LS32 across the gap. Hover over it to see its pins.', 'Wire VCC (pin 14) to a + rail and GND (pin 7) to a − rail. Upper and lower rails are separate: join them with two wires.', 'Put down two switches. Wire the left leg of each to the − rail and the right leg to the + rail. The middle leg is now low or high.', 'Wire the middle legs to 1A (pin 1) and 1B (pin 2).', 'Lead the output 1Y (pin 3) through a resistor and an LED to the − rail.'],
    then: 'Now ruin it: pull out the wire to 1B and flip switch A. Why is the LED always lit?',
    finished: `supply V1 5
      wire V1+ T+3 red
      wire V1- T-3 black
      wire T+60 B+60 red
      wire T-61 B-61 black
      74LS32 U1 f10
      wire a10 T+10 red
      wire j16 B-16 black
      switch S1 b22 off
      wire a22 T-22 black
      wire a24 T+24 red
      switch S2 b28 off
      wire a28 T-28 black
      wire a30 T+30 red
      wire e23 g10 blue
      wire e29 g11 blue
      resistor R1 220 h12 h18
      led D1 red g18 g20
      wire j20 B-21 black`,
    check(items) {
      const l = lab(items), c = controls(l), d = lights(l), chips = () => [...l.b.parts.values()].filter(p => p.t === '74LS32');
      if (!chips().length) return { ok: false, text: 'There is no 74LS32 on the bench yet.' };
      if (c.length < 2) return { ok: false, text: 'It needs two switches or buttons, one for each input.' };
      if (!d.length) return { ok: false, text: 'There is no LED yet that shows the result.' };
      l.run(5); if (!chips().some(p => p.live)) return { ok: false, text: 'The 74LS32 gets no proper supply.' };
      const seen = new Map(), start = c.map(id => l.part(id).pos); let weak = weakest(chips());
      for (let k = 0; k < 1 << c.length; k++) {
        const gray = k ^ k >> 1; c.forEach((id, i) => l.b.flip(id, start[i] ^ gray >> i & 1)); l.run(15); l.run(2); if (weakest(chips()).v < weak.v) weak = weakest(chips());
        for (const p of chips()) p.gates.forEach((g, i) => { const key = p.id + '/' + i, m = seen.get(key) || seen.set(key, { p, g, rows: {} }).get(key), row = g.ins[0].h + 2 * g.ins[1].h; (m.rows[row] ||= []).push(Object.fromEntries(d.map(id => [id, l.lit(id)]))); });
      }
      const bad = trouble(l); if (bad) return { ok: false, text: `{${bad.id}} gets too hot.` };
      if (weak.v < 4.5) return { ok: false, text: `In one position of the switches {${weak.id}} gets only ${volts(weak.v)}. Check its two supply wires.` };
      const best = [...seen.values()].sort((a, b) => Object.keys(b.rows).length - Object.keys(a.rows).length)[0], pins = best.p.chip.pins, names = best.g.ins.map(q => pins[q.pin]);
      let near = null;
      for (const m of seen.values()) if (Object.keys(m.rows).length === 4) for (const id of d) {
        const table = [0, 1, 2, 3].map(r => ({ in: [r & 1, r >> 1], got: m.rows[r].every(x => x[id]) ? 1 : m.rows[r].some(x => x[id]) ? null : 0, want: +(r > 0) })), miss = table.filter(t => t.got !== t.want).length;
        if (!near || miss < near.miss) near = { miss, table, id, head: [...m.g.ins.map(q => m.p.chip.pins[q.pin]), id] };
      }
      if (!near) return { ok: false, text: `I flipped every switch in every combination. No gate of the 74LS32 saw all four combinations at its inputs. The best one, on {${best.p.id}}, saw ${Object.keys(best.rows).length}: ${names.map((n, i) => { const v = new Set(Object.keys(best.rows).map(r => +r >> i & 1)); return v.size === 2 ? '' : `${n} always reads ${word([...v][0])}`; }).filter(Boolean).join(', ')}.` };
      return near.miss ? { ok: false, text: 'The gate sees all four combinations, but the LED does not show A OR B:', table: near } : { ok: true, text: 'I flipped every switch in every combination. The LED shows A OR B each time:', table: near };
    } },
  { id: 'latch', title: 'SR latch from a 74LS02', goal: 'One button switches an LED on, another switches it off. It stays that way after you let go.',
    idea: 'Two NOR gates hold each other: the output of each one goes to an input of the other. That loop remembers one bit. The 74LS02 has a different pin order from most other gate chips: its outputs come first.',
    steps: ['Put a 74LS02 across the gap and give it its supply. Hover over it: the outputs are pins 1, 4, 10 and 13.', 'Use two gates. Wire 1Y (pin 1) to 2B (pin 6), and 2Y (pin 4) to 1A (pin 2).', 'Put down two buttons across the gap. Wire one side of each to the + rail.', 'Wire the other side of the first button to 1B (pin 3), and of the second to 2A (pin 5).', 'An open input floats. Put a resistor of 1 kΩ from 1B and from 2A to the − rail, so they are low while nobody presses.', 'Lead 2Y (pin 4) through a resistor and an LED to the − rail.'],
    then: 'Now keep both buttons pressed (click a button, open the tab Part, choose Keep pressed), then let go of both. Which side wins?',
    finished: `supply V1 5
      wire V1+ T+3 red
      wire V1- T-3 black
      wire T+60 B+60 red
      wire T-61 B-61 black
      74LS02 U1 f10
      wire a10 T+10 red
      wire j16 B-17 black
      wire g10 g15 yellow
      wire h13 h11 yellow
      button P1 f30
      wire j32 B+33 red
      wire i30 i12 blue
      resistor R1 1000 g12 B-12
      button P2 f38
      wire j40 B+40 red
      wire h38 h14 blue
      resistor R2 1000 j14 B-15
      resistor R3 220 j13 j22
      led D1 red i22 i24
      wire j24 B-24 black`,
    check(items) {
      const first = lab(items), c = controls(first), d = lights(first), norr = [...first.b.parts.values()].filter(p => p.t === '74LS02');
      if (!norr.length) return { ok: false, text: 'There is no 74LS02 on the bench yet.' };
      if (c.length < 2) return { ok: false, text: 'It needs two buttons (or switches).' };
      if (!d.length) return { ok: false, text: 'There is no LED yet that shows the stored bit.' };
      first.run(5); if (!norr.some(p => p.live)) return { ok: false, text: 'The 74LS02 gets no proper supply.' };
      const plan = [['S', 1, 'press the first'], ['S', 0, 'let go'], ['R', 1, 'press the second'], ['R', 0, 'let go'], ['R', 1, 'press the second again'], ['R', 0, 'let go'], ['S', 1, 'press the first'], ['S', 0, 'let go'], ['S', 1, 'press the first again'], ['S', 0, 'let go'], ['R', 1, 'press the second'], ['R', 0, 'let go']];
      const want = [1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0], go = (dead, S, R) => { const l = lab(items); if (dead) l.b.load(items, dead); const at = {}; for (const id of [S, R]) at[id] = l.part(id).pos; l.run(5); return plan.map(([k, on]) => { const id = k === 'S' ? S : R; l.b.flip(id, at[id] ^ on); l.run(20); l.run(300); return Object.fromEntries(d.map(x => [x, +l.lit(x)])); }); };
      let near = null;
      for (const S of c) for (const R of c) if (S !== R) { const got = go(null, S, R); for (const id of d) { const miss = want.filter((w, i) => got[i][id] !== w).length; if (!near || miss < near.miss) near = { miss, S, R, id, got: got.map(g => g[id]) }; } }
      { const l = lab(items); for (const x of [near.S, near.R]) for (const k of [1, 0]) { l.b.flip(x, l.part(x).pos ^ 1); l.run(40); const w = weakest(l.b.chips.filter(p => p.t === '74LS02')); if (w && w.v < 4.5) return { ok: false, text: `{${w.id}} gets only ${volts(w.v)} at times. Check its two supply wires.` }; } }
      const { S, R, id, got } = near, table = { head: ['step', id], steps: plan.map((p, i) => ({ step: p[2].replace('the first', `{${S}}`).replace('the second', `{${R}}`), got: got[i], want: want[i] })) };
      if (!near.miss) { const without = go(norr.map(p => p.id), S, R); if (want.every((w, i) => without[i][id] === w)) return { ok: false, text: 'It works, but also without the 74LS02. The latch should be made of its NOR gates.' }; return { ok: true, text: `{${S}} switches {${id}} on, {${R}} switches it off, and it remembers in between.`, table }; }
      return { ok: false, text: got.every(v => v === got[0]) ? `I pressed every button. The LED is always ${got[0] ? 'lit' : 'dark'}.` : got[0] === 1 && got[1] === 0 ? `Pressing {${S}} lights the LED, but it goes out when I let go. The circuit does not remember yet.` : 'The LED reacts, but not like a latch:', table };
    } },
  { id: 'blink', title: '555 timer that blinks by itself', goal: 'An LED that goes on and off about once per second, without anybody touching it.',
    idea: 'A capacitor fills slowly through two resistors. When it reaches two thirds of the supply, the NE555 empties it through one of them, down to one third, and starts again. The time in seconds is 0.693 × (R1 + 2 × R2) × C.',
    steps: ['Put an NE555 across the gap. Pin 1 is next to the notch, at the bottom left. Wire GND (pin 1) to a − rail, and VCC (pin 8) and RESET (pin 4) to a + rail. Upper and lower rails are separate: join them with two wires.', 'Put a resistor of 10 kΩ (R1) from the + rail to DISCH (pin 7).', 'Put a resistor of 68 kΩ (R2) from DISCH (pin 7) to THRES (pin 6).', 'Join THRES (pin 6) and TRIG (pin 2) with a wire.', 'Put the + leg of a capacitor of 10 µF into the row of THRES, and wire its other leg to the − rail.', 'Lead OUT (pin 3) through a resistor of 330 Ω and an LED to the − rail.'],
    then: 'Now change the time: click R2 and give it 33,000 ohms. Guess first: does it blink faster or slower?',
    finished: `supply V1 5
      wire V1+ T+3 red
      wire V1- T-3 black
      wire T+60 B+60 red
      wire T-61 B-61 black
      NE555 U1 f10
      wire a10 T+10 red
      wire j10 B-10 black
      wire j13 B+13 red
      wire a11 a17 yellow
      resistor R1 10000 T+17 b17
      resistor R2 68000 c17 c22
      wire b12 b22 blue
      wire g11 d12 blue
      cap C1 10 d22 d25
      wire a25 T-25 black
      resistor R3 330 h12 h18
      led D1 red g18 g20
      wire j20 B-21 black`,
    check(items) {
      const l = lab(items), no = needs555(l); if (no) return no;
      const runs = blinks(l), bad = trouble(l); if (bad) return { ok: false, text: `{${bad.id}} gets too hot.` };
      const [id, r] = Object.entries(runs).sort((a, b) => b[1].length - a[1].length)[0];
      if (r.length < 4) return { ok: false, text: r.length > 1 ? `{${id}} changes only ${r.length - 1} ${r.length === 2 ? 'time' : 'times'} in 12 seconds.` : `{${id}} is always ${r[0][0] ? 'lit' : 'dark'}. I watched it for 12 seconds and touched nothing.` };
      const mid = on => { const t = r.slice(1, -1).filter(x => x[0] === on).map(x => x[1]); return t.reduce((a, b) => a + b, 0) / t.length; }, up = mid(1), low = mid(0);
      if (up + low < 0.1) return { ok: false, text: `{${id}} flickers more than ten times per second. That is too fast to see well. Take larger resistors or a larger capacitor.` };
      const d = lab(items); d.b.load(items, chips555(d).map(p => p.id)); if (blinks(d)[id].length >= 4) return { ok: false, text: 'It blinks, but also without the NE555.' };
      return { ok: true, text: `{${id}} blinks by itself: ${up.toFixed(2)} s lit, then ${low.toFixed(2)} s dark.` };
    } },
  { id: 'pulse', title: '555 timer with a pulse button', goal: 'Press a button for a moment: an LED lights for about a second and goes out by itself.',
    idea: 'Now TRIG does not hang on the capacitor but waits for your button. A press lets the capacitor fill once. At two thirds of the supply the NE555 switches off, empties the capacitor and waits for the next press. The time in seconds is 1.1 × R1 × C.',
    steps: ['Put an NE555 across the gap. Wire GND (pin 1) to a − rail, and VCC (pin 8) and RESET (pin 4) to a + rail. Join the upper and lower rails with two wires.', 'Join DISCH (pin 7) and THRES (pin 6) with a wire.', 'Put a resistor of 100 kΩ (R1) from the + rail to DISCH (pin 7).', 'Put the + leg of a capacitor of 10 µF into the same row, and wire its other leg to the − rail.', 'Put a resistor of 10 kΩ (R2) from TRIG (pin 2) to the + rail. It keeps TRIG high while nobody presses.', 'Put a button across the gap. Wire one side to TRIG (pin 2) and the other side to the − rail.', 'Lead OUT (pin 3) through a resistor of 330 Ω and an LED to the − rail.'],
    then: 'Now keep the button pressed for three seconds (click it, open the tab Part, choose Keep pressed). When does the LED go out?',
    finished: `supply V1 5
      wire V1+ T+3 red
      wire V1- T-3 black
      wire T+60 B+60 red
      wire T-61 B-61 black
      NE555 U1 f10
      wire a10 T+10 red
      wire j10 B-10 black
      wire j13 B+13 red
      wire d11 d12 yellow
      wire a11 a17 yellow
      resistor R1 100000 T+17 b17
      cap C1 10 c17 c20
      wire a20 T-21 black
      resistor R2 10000 j11 B+11
      button P1 f30
      wire g11 g30 blue
      wire j32 B-33 black
      resistor R3 330 i12 i18
      led D1 red h18 h20
      wire j20 B-21 black`,
    check(items) {
      const l = lab(items), no = needs555(l); if (no) return no;
      const c = controls(l); if (!c.length) return { ok: false, text: 'There is no button on the bench yet.' };
      let said = null;
      for (const key of c) {
        const s = lab(items); s.run(20000); const at = s.part(key).pos, start = Object.fromEntries(lights(s).map(id => [id, s.lit(id)])), got = [];
        // two presses, a short one and one three times as long: the time must not depend on them
        for (const press of [50, 150]) { s.b.flip(key, 1 - at); s.run(press); s.b.flip(key, at); const r = blinks(s, 25, 10); got.push(Object.fromEntries(Object.entries(r).map(([id, x]) => [id, x.length === 2 && x[0][0] && !x[1][0] ? x[0][1] + press / 1000 : x.length === 1 ? x[0][0] ? Infinity : 0 : NaN]))); }
        const bad = trouble(s); if (bad) return { ok: false, text: `{${bad.id}} gets too hot.` };
        for (const id of lights(s)) {
          const [a, z] = got.map(g => g[id]);
          if (!start[id] && a > 0.3 && z < Infinity && Math.abs(a - z) < 0.1 * a) return { ok: true, text: `One press of {${key}} lights {${id}} for ${a.toFixed(1)} s, then it goes out by itself. A longer press gives the same time.` };
          said ||= start[id] ? `{${id}} is lit before anybody presses {${key}}.` : a === Infinity || z === Infinity ? `{${key}} lights {${id}}, but it does not go out within 25 seconds.` : !a && !z ? `I pressed {${key}} for a moment and let go. {${id}} is dark afterwards.` : `After a press of {${key}}, {${id}} does not stay on for one steady time.`;
        }
      }
      return { ok: false, text: said };
    } },
];
/* ---------- One small wired example for each kind of part, shown when the pointer rests on it in the drawer ---------- */
function wired(t) {
  const on = (...l) => ['board B1 0 0 20', 'supply V1 5', ...l].join('\n');
  const rails = ['wire V1+ T+3 red', 'wire V1- T-3 black'], both = [...rails, 'wire T+18 B+18 red', 'wire T-17 B-17 black'];
  const out = (col, ohm = 330) => [`resistor R1 ${ohm} h${col} h14`, 'led D1 red g14 g16', 'wire j16 B-16 black'];
  const sw = (n, c) => [`switch S${n} b${c} off`, `wire a${c} T-${c} black`, `wire a${c + 2} T+${c + 2} red`];
  const chip = (...l) => on(...both, `${t} U1 f2`, 'wire a2 T+2 red', 'wire j8 B-8 black', ...l);
  if (MODULES[t]) return ['board B1 0 0 20', 'supply V1 5', `${t} X1 3 1`, 'wire V1+ X1+ red', 'wire V1- X1- black'].join('\n');
  if (['74LS00', '74LS08', '74LS32', '74LS86'].includes(t)) return chip(...sw(1, 10), ...sw(2, 15), 'wire e11 g2 blue', 'wire e16 g3 green', ...out(4));
  if (t === '74LS02') return chip(...sw(1, 10), ...sw(2, 15), 'wire e11 g3 blue', 'wire e16 g4 green', ...out(2));
  if (t === '74LS04') return chip(...sw(1, 10), 'wire e11 g2 blue', ...out(3));
  if (t === 'LM339') return on(...both, 'LM339 U1 f2', 'wire j4 B+4 red', 'wire a4 T-4 black', 'pot RV1 10000 b10 0.3', 'wire a10 T-10 black', 'wire a12 T+12 red', 'pot RV2 10000 b15 0.7', 'wire a15 T-15 black', 'wire a17 T+17 red',
    'wire e11 g6 blue', 'wire e16 g5 green', 'resistor R1 330 h3 h14', 'led D1 red g16 g14', 'wire j16 B+16 red');
  if (t === 'NE555') return GUIDES.find(g => g.id === 'pulse').finished;
  if (t === 'CLOCK') return on(...both, 'CLOCK K1 b3 1', 'wire a3 T+3 red', 'wire a5 T-5 black', 'wire e4 g4 blue', ...out(4));
  if (CHIPS[t]) {                                               // any other chip: where its supply goes
    const pins = CHIPS[t].pins, power = (name, sign) => {
      const k = pins.indexOf(name), low = k < pins.length / 2, col = 2 + (low ? k : pins.length - 1 - k), rail = (low ? 'B' : 'T') + sign;
      const hole = [col, col - 1, col + 1, col - 2, col + 2].find(c => S.strip({ x: 0, y: 0, n: 20, r: 0 }, c - 1, ROW[rail]));
      return `wire ${low ? 'j' : 'a'}${col} ${rail}${hole} ${sign === '+' ? 'red' : 'black'}`;
    };
    return on(...both, `${t} U1 f2`, power('VCC', '+'), power('GND', '-'));
  }
  return {
    board: on(...both), supply: on(...both),
    wire: on('wire a4 a12 blue', 'wire e12 f12 green'),
    resistor: on(...rails, 'resistor R1 330 T+5 a5', 'led D1 red e5 e8', 'wire a8 T-8 black'),
    led: on(...rails, 'resistor R1 330 T+5 a5', 'led D1 red e5 e8', 'wire a8 T-8 black'),
    diode: on(...rails, 'diode D2 T+4 a4', 'resistor R1 330 c4 c9', 'led D1 red e9 e12', 'wire a12 T-12 black'),
    cap: on(...rails, 'resistor R1 10000 T+5 a5', 'cap C1 10 c5 c8', 'wire a8 T-8 black'),
    switch: on(...both, ...sw(1, 3), 'wire e4 g4 blue', ...out(4)),
    dip4: on(...both, 'dip4 S1 f4 1010', 'wire a4 T+4 red', ...out(4)),
    dip8: on(...both, 'dip8 S1 f4 10110000', 'wire a4 T+4 red', ...out(4)),
    pot: on(...both, 'pot RV1 10000 b3 0.9', 'wire a3 T-3 black', 'wire a5 T+5 red', 'wire e4 g4 blue', ...out(4)),
    button: on(...both, 'button P1 f4', 'wire a4 T+4 red', ...out(6)),
  }[t];
}

/* The search in the drawer: every word must be there, in any order. A word counts from its beginning ("or" is not in "resistor").
   With a digit in it, it counts anywhere and without spaces: 189, ls32, 10k, 0.1uf. */
const plainText = t => t.toLowerCase().replace(/[µμ]/g, 'u').replace(/[ωΩ]/g, 'ohm').replace(/(\d),(?=\d)/g, '$1');
function finds(query, text) {
  const all = plainText(text), words = all.split(/[^a-z0-9.+]+/), tight = all.replace(/[\s-]/g, '');
  const whole = plainText(query).replace(/[\s-]/g, ''); if (/\d/.test(whole) && tight.includes(whole)) return true;       // "LS 04"
  return plainText(query).split(/[^a-z0-9.+]+/).filter(Boolean).every(q => /\d/.test(q) ? tight.includes(q) : words.some(w => w.startsWith(q)));
}
return { wired, finds, reads, parse, lab, gauge, volts, amps, ohms, watts, list, leg, look, loose, reach, home, inside, explain, explainNet, why, GUIDES, NAME, word };
})(BenchSim);
if (typeof module !== 'undefined') module.exports = BenchHelp;
