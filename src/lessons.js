/* lessons.js: Parts 1 and 2. Every lesson has one idea, something to try, and a question to predict. */
const LESSONS = [];
const lesson = (part, id, title, build) => LESSONS.push({ part, id, title, build });
function lessonPart(root, part, name) {
  const mine = LESSONS.filter(l => l.part === part), list = h('ol', { class: 'lessons' }), body = h('article', { class: 'panel lesson' });
  for (const l of mine) list.append(h('li', {}, l.link = h('a', { href: '#' + l.id, text: l.title })));
  root.append(h('div', { class: 'panel toc' }, h('h2', { text: name }), list), body);
  root.enter = id => {
    const l = mine.find(x => x.id === id) || mine.find(x => x.id === store.get('at.' + part)) || mine[0], k = mine.indexOf(l);
    store.set('at.' + part, l.id); store.set('seen.' + l.id, 1);
    for (const x of mine) { x === l ? x.link.setAttribute('aria-current', 'step') : x.link.removeAttribute('aria-current'); cls(x.link, 'seen', store.get('seen.' + x.id)); }
    if (!l.view) {
      const b = l.build(), next = mine[k + 1], after = { electronics: ['#gates', 'Part 2: Gates'], gates: ['#computer', 'Part 3: Computer'] }[part];
      l.view = h('div', {}, h('h1', { text: l.title }), h('div', { class: 'cols' },
        h('div', { class: 'words' }, h('p', { html: b.idea }), h('h4', { text: 'Try it' }), h('p', { html: b.tryIt }), b.ask ? predict(b.ask) : null, b.more ? h('p', { class: 'more', html: b.more }) : null),
        h('div', { class: 'stagebox' }, b.stage)),
        h('div', { class: 'bar pager' }, k ? h('a', { class: 'btn', href: '#' + mine[k - 1].id, text: 'Back' }) : h('span'), next ? h('a', { class: 'btn main', href: '#' + next.id, text: 'Next: ' + next.title }) : after ? h('a', { class: 'btn main', href: after[0], text: 'Next: ' + after[1] }) : null));
      l.enter = b.enter; l.leave = b.leave; l.redraw = b.redraw; l.right = b.ask?.right;
    }
    root.now?.leave?.(); root.now = l;
    body.replaceChildren(l.view); l.enter?.();
    if (matchMedia('(max-width: 700px)').matches) l.link.scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  root.leave = () => { root.now?.leave?.(); root.now = null; };
  addEventListener('resize', () => root.now?.redraw?.());
}
const readout = () => h('p', { class: 'readout big', 'aria-live': 'polite' });
// A circuit with switches that you can flip. The change travels gate by gate.
function live(name, layout, tell) {
  const { S, io } = E.circuit(name), out = readout(), draw = schematic(S, layout, (n, v) => nudge(S, n, v, go)), go = () => { draw.update(); out.textContent = tell(S); };
  go();
  return { S, io, go, stage: [scroller(draw), out], async flip(...steps) { for (const [n, v] of steps) { nudge(S, n, v, go); await wait(1500); S.settle(); go(); } } };
}

/* ---------- Part 1: electronics ---------- */
const mA = a => `${(a * 1000).toFixed(a >= 0.0995 ? 0 : a >= 0.001 || !a ? 1 : 2)} mA`, volt = v => `${v.toFixed(1)} V`, ohm = r => r < 1000 ? `${r} Ω` : `${r / 1000} kΩ`;
const RESISTORS = [1, 10, 100].flatMap(k => [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82].map(r => r * k)).concat(10000);   // the steps in which resistors are sold
// Dots that move along a wire. Their speed follows the simulated current.
function currents() {
  const list = []; let raf = 0, last = 0, on = !calm.matches;
  const step = t => { const dt = Math.min(0.1, (t - last) / 1000); last = t; for (const f of list) if (f.amps) { f.at = (f.at - Math.min(420, f.amps * 8000) * dt) % 18; f.setAttribute('stroke-dashoffset', f.at); } raf = requestAnimationFrame(step); };
  const b = button('', () => { on = !on; go(); }), go = () => { cancelAnimationFrame(raf); b.textContent = on ? 'Stop the dots' : 'Let the dots move'; if (on) { last = performance.now(); raf = requestAnimationFrame(step); } };
  return { button: b, enter: go, leave: () => cancelAnimationFrame(raf), add(d) { const f = s('path', { class: 'flow', d }); f.at = 0; f.set = a => { f.amps = a; cls(f, 'on', a > 0); }; list.push(f); return f; } };
}
const picture = (w, hh, label, ...kids) => s('svg', { class: 'sch elec', viewBox: `0 0 ${w} ${hh}`, style: `--w:${w}px`, role: 'group', 'aria-label': label }, ...kids);
const part = (x, y, w, hh, text) => s('g', {}, s('rect', { class: 'body', x, y, width: w, height: hh, rx: 5 }), text ? s('text', { class: 'name mid', x: x + w / 2, y: y + hh / 2 + 5, text }) : null);
const label = (x, y, c = 'name', text = '') => s('text', { class: c, x, y, text });
const lead = d => s('path', { class: 'lead', d });
// A transistor: the collector enters above at x + 12, the emitter leaves below, the base comes from the left at x - 10
const npn = (x, y) => s('g', { class: 'npn', transform: `translate(${x} ${y})` }, s('circle', { class: 'body', cx: 4, cy: 0, r: 32 }), s('path', { class: 'lead', d: 'M-10 0H-40M12 -60V-24L-10 -9M-10 9L12 24V60' }), s('path', { class: 'bar', d: 'M-10 -19V19' }), s('path', { class: 'tip', d: 'M12 24L-1 22L6 11Z' }));
const plus = x => [label(x, 20, 'name mid', '+5 V'), lead(`M${x - 20} 28H${x + 20}M${x} 28V46M${x} 116V140`), part(x - 18, 46, 36, 70)], ground = (x, y) => [lead(`M${x} ${y}V${y + 14}M${x - 20} ${y + 14}H${x + 20}M${x - 13} ${y + 21}H${x + 13}M${x - 6} ${y + 28}H${x + 6}`), label(x + 28, y + 26, 'name', '0 V')];
// What a voltage means to the next transistor
const level = v => v < 0.7 ? '0' : v > 1.18 ? '1' : '?';

lesson('electronics', 'led', 'Voltage, current, resistance', () => {
  let volts = 5, ohms = 330, burnt = false, timer = 0, peak = 0;
  const dots = currents(), flow = dots.add('M46 130V60H262V240H46V150'), glow = s('circle', { class: 'glow', cx: 262, cy: 146, r: 50 }), lamp = s('path', { class: 'body', d: 'M239 127H285L262 165Z' });
  const vBat = label(78, 156, 'value'), vRes = label(160, 28, 'name mid'), rText = label(160, 65, 'name mid'), vLed = label(304, 142), state = label(304, 164), cross = label(262, 159, 'cross mid');
  const pic = picture(392, 256, 'Battery, resistor and LED in a loop', glow, lead('M46 130V60H110M210 60H262V127M262 167V240H46V150'), flow, lead('M22 130H70'), s('path', { class: 'bar', d: 'M34 150H58' }), label(6, 127, 'name', '+'), label(6, 160, 'name', '−'), label(78, 132, 'name', 'Battery'), part(110, 42, 100, 36), lamp, lead('M239 167H285'), label(304, 120, 'name', 'LED'), vBat, vRes, rText, vLed, state, cross);
  const fill = h('i'), bar = h('div', { class: 'meter', role: 'img' }, fill, h('b')), out = readout(), fresh = button('Put in a new LED', () => { burnt = false; go(); });
  const go = () => {
    const c = E.ledCircuit(volts, ohms, burnt), pct = Math.min(100, c.amps / (2 * E.LED_MAX) * 100);
    flow.set(c.amps); say(vBat, volt(volts)); say(rText, ohm(ohms)); say(vRes, `Resistor: keeps ${volt(c.vResistor)}`); say(vLed, burnt ? '' : `keeps ${volt(c.vLed)}`);
    say(state, burnt ? 'burnt out' : !c.amps ? 'dark' : c.amps < 0.002 ? 'glows weakly' : c.amps < 0.012 ? 'glows' : 'very bright'); say(cross, burnt ? '✕' : '');
    glow.style.opacity = Math.min(0.85, Math.sqrt(c.amps / E.LED_MAX)); cls(lamp, 'hi', c.amps); fill.style.width = pct + '%'; cls(bar, 'over', c.burns); bar.setAttribute('aria-label', `Current ${mA(c.amps)}. The limit of this LED is 30 mA.`);
    out.innerHTML = burnt ? `<b>${mA(peak)} was too much.</b> The LED burnt out. Now the loop is broken and no current flows.` : c.amps ? `<b>(${volt(volts)} − 2.0 V) ÷ ${ohm(ohms)} = ${mA(c.amps)}</b>` : `<b>${volt(volts)} is not enough.</b> This LED needs 2 V before any current flows.`;
    fresh.disabled = !burnt; clearTimeout(timer);
    if (c.burns) timer = setTimeout(() => { burnt = true; peak = c.amps; go(); }, 900);
  };
  const sv = slider('volts', 'Voltage of the battery', { min: 0, max: 9, step: 0.1, value: 5, show: volt, set: v => { volts = v; go(); } }), sr = slider('ohms', 'Resistor', { min: 0, max: RESISTORS.length - 1, step: 1, value: RESISTORS.indexOf(330), show: i => ohm(RESISTORS[i]), set: i => { ohms = RESISTORS[i]; go(); } });
  const set = (v, r) => { volts = v; ohms = r; sv.set(v); sr.set(RESISTORS.indexOf(r)); go(); };
  go();
  return {
    enter: dots.enter, leave: dots.leave,
    idea: '<dfn>Voltage</dfn> is the push of the battery, in volts (V). <dfn>Current</dfn> is how much electric charge flows per second, here in thousandths of an ampere (mA). <dfn>Resistance</dfn> holds the current back, in ohms (Ω). Think of water: pressure, litres per second, and a narrow pipe. <dfn>Ohm\'s law</dfn> ties them together: current = voltage ÷ resistance.',
    tryIt: 'An <dfn>LED</dfn> is a small light that keeps 2 V for itself. The resistor gets the rest. Move both sliders and watch the dots: more current moves them faster. How bright can you make the LED without passing 30 mA?',
    stage: [h('div', { class: 'two' }, sv, sr), scroller(pic), out, bar, h('div', { class: 'bar' }, fresh, dots.button)],
    ask: { q: 'With 5 V and 330 Ω the LED glows. You swap the resistor for a smaller one, 47 Ω. What happens?', options: ['It glows a little brighter', 'It burns out', 'Nothing changes'], right: 1, run: async () => { burnt = false; set(5, 330); await wait(1400); set(5, 47); await wait(1700); }, why: '3 V ÷ 47 Ω = 64 mA, twice what this LED can stand. An LED does not limit the current itself. That is the job of the resistor.' },
    more: 'The dots move from + to −, the direction that engineers use. The electrons really move the other way.',
  };
});
lesson('electronics', 'transistor', 'The transistor: a switch', () => {
  let vin = 0;
  const dots = currents(), main = dots.add('M184 28V176L162 191V209L184 224V274'), base = dots.add('M10 200H162V209L184 224V274'), wIn = s('path', { class: 'w', d: 'M10 200H56' }), wOut = s('path', { class: 'w', d: 'M184 140H262' }), lampOut = led(274, 140, 22);
  const t = { vin: label(10, 186, 'value'), out: label(296, 134, 'value'), means: label(296, 156), top: label(210, 76), iTop: label(210, 97), iBase: label(91, 240, 'name mid'), on: label(216, 206) };
  const pic = picture(392, 312, 'A transistor with two resistors', ...ground(184, 260), wIn, wOut, lead('M126 200H134'), npn(172, 200), base, main, ...plus(184), part(56, 182, 70, 36, '10 kΩ'), label(10, 164, 'name', 'input'), label(296, 112, 'name', 'output'), lampOut, ...Object.values(t));
  // Output against input, worked out by the same function as the circuit
  const X = v => 44 + v * 54, Y = v => 214 - v * 38, dot = s('circle', { class: 'here', r: 7 }), all = range(101).map(i => i / 20);
  const plot = picture(340, 262, 'Output voltage against input voltage', s('rect', { class: 'grey', x: X(0.7), y: Y(5), width: X(1.18) - X(0.7), height: Y(0) - Y(5) }), ...range(6).flatMap(v => [s('path', { class: 'grid', d: `M${X(0)} ${Y(v)}H${X(5)}` }), label(36, Y(v) + 5, 'tick end', v), label(X(v), 234, 'tick mid', v)]),
    s('path', { class: 'curve', d: 'M' + all.map(v => `${X(v)} ${Y(E.transistors([v]).out)}`).join('L') }), dot, label(8, 12, 'tick', 'output (V)'), label(X(5), 254, 'tick end', 'input (V)'));
  const out = readout();
  const go = () => {
    const c = E.transistors([vin]);
    main.set(c.amps); base.set(c.base[0]); cls(wIn, 'hi', level(vin) === '1'); cls(wOut, 'hi', level(c.out) === '1'); setLed(lampOut, level(c.out) === '1'); if (level(c.out) === '?') say(lampOut.lastChild, '?');
    say(t.vin, `${vin.toFixed(2)} V`); say(t.out, volt(c.out)); say(t.means, level(c.out) === '?' ? 'not clear' : `counts as ${level(c.out)}`); say(t.top, `1 kΩ, keeps ${volt(5 - c.out)}`); say(t.iTop, mA(c.amps)); say(t.iBase, mA(c.base[0])); say(t.on, c.open[0] ? 'fully on' : c.amps ? 'half on' : 'off');
    dot.setAttribute('cx', X(vin)); dot.setAttribute('cy', Y(c.out));
    out.textContent = !c.amps ? 'Off: the input is below 0.7 V, so no current flows. The output is connected to +5 V through the resistor.' : c.open[0] ? `On: ${mA(c.base[0])} at the base lets ${mA(c.amps)} through. The output is pulled down to 0.2 V.` : `Half on: ${mA(c.base[0])} at the base lets 100 times as much through. Digital circuits avoid this range.`;
  };
  const sv = slider('vin', 'Input voltage', { min: 0, max: 5, step: 0.05, value: 0, show: v => `${v.toFixed(2)} V`, set: v => { vin = v; go(); } });
  go();
  return {
    enter: dots.enter, leave: dots.leave,
    idea: 'A <dfn>transistor</dfn> is a switch without moving parts. It has three legs. A small current into the <dfn>base</dfn>, on the left, switches on a larger current from the <dfn>collector</dfn>, at the top, to the <dfn>emitter</dfn>, at the bottom.',
    tryIt: 'Move the input slowly from 0 V to 5 V. Find the point where the output starts to fall.', stage: [sv, out, h('div', { class: 'side3' }, scroller(pic), scroller(plot)), h('div', { class: 'bar' }, dots.button)],
    ask: { q: 'The input goes from 0 V to 5 V. What happens to the output?', options: ['It goes up to 5 V too', 'It drops to about 0 V', 'It stays at 5 V'], right: 1, run: async () => { for (let v = 0; v <= 5.001; v += 0.1) { vin = v; sv.set(v); go(); await wait(45); } }, why: 'The transistor is on and connects the output to 0 V. The resistor now keeps almost all of the 5 V. High in, low out: this circuit is a NOT gate.' },
    more: 'What counts as 1 and what as 0? The next transistor decides. Below 0.7 V it stays off, that is a 0. Above 1.2 V it is fully on, that is a 1. The grey band lies in between.',
  };
});
lesson('electronics', 'nor-gate', 'A NOR gate from transistors', () => {
  const v = { A: 0, B: 0 }, seen = new Set(), dots = currents(), top = dots.add('M193 28V140'), way = { A: dots.add('M193 140H118V176L96 191V209L118 224V274'), B: dots.add('M193 140H268V176L246 191V209L268 224V274') }, small = { A: dots.add('M66 302V200H96'), B: dots.add('M216 302V200H246') };
  const wOut = s('path', { class: 'w', d: 'M118 140H330' }), lampOut = led(342, 140, 22), vOut = label(342, 175, 'value mid'), means = label(342, 196, 'name mid'), iTop = label(220, 86), flip = n => () => { v[n] ^= 1; go(); };
  const keys = { A: key(66, 318, 'A', flip('A')), B: key(216, 318, 'B', flip('B')) }, wires = { A: s('path', { class: 'w', d: 'M66 304V282' }), B: s('path', { class: 'w', d: 'M216 304V282' }) }, volts = { A: label(90, 323), B: label(240, 323) }, on = { A: label(128, 246), B: label(278, 246) };
  const pic = picture(392, 344, 'Two transistors under one resistor', wOut, lead('M66 226V200M216 226V200'), ...ground(118, 260), ...ground(268, 260), npn(106, 200), npn(256, 200), ...Object.values(wires), top, ...Object.values(way), ...Object.values(small), ...plus(193), part(48, 226, 36, 56), part(198, 226, 36, 56), label(42, 259, 'name end', '10 kΩ'), label(192, 259, 'name end', '10 kΩ'), lampOut, label(342, 118, 'name mid', 'output'), vOut, means, iTop, label(40, 323, 'name end', 'A'), label(190, 323, 'name end', 'B'), ...Object.values(volts), ...Object.values(on), keys.A, keys.B);
  const rows = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => ({ a, b, tr: h('tr', {}, h('td', { text: a }), h('td', { text: b }), h('td', { text: '?' }), h('td', { text: '?' })) }));
  const table = h('table', { class: 'truth' }, h('tr', {}, ['A', 'B', 'output', 'means'].map(x => h('th', { scope: 'col', text: x }))), rows.map(r => r.tr));
  const sym = { A: s('path', { class: 'w', d: 'M20 32H58' }), B: s('path', { class: 'w', d: 'M20 48H58' }), out: s('path', { class: 'w', d: 'M98 40H140' }) }, gate = s('g', { class: 'gate', transform: 'translate(50 40)' }, s('path', { d: SHAPE.NOR }), s('circle', { cx: 44, cy: 0, r: 4 }), s('text', { x: 22, y: 4, text: 'NOR' }));
  const symbol = picture(160, 80, 'The symbol for a NOR gate', sym.A, sym.B, sym.out, gate, label(14, 37, 'name end', 'A'), label(14, 53, 'name end', 'B')), out = readout();
  symbol.classList.add('symbol');
  const go = () => {
    const c = E.transistors([v.A * 5, v.B * 5]), high = level(c.out) === '1';
    top.set(c.amps); ['A', 'B'].forEach((n, i) => { way[n].set(c.share[i]); small[n].set(c.base[i]); keys[n].set(v[n]); cls(wires[n], 'hi', v[n]); cls(sym[n], 'hi', v[n]); say(volts[n], volt(v[n] * 5)); say(on[n], v[n] ? 'on' : 'off'); });
    cls(wOut, 'hi', high); cls(sym.out, 'hi', high); cls(gate, 'hi', high); setLed(lampOut, high); say(vOut, volt(c.out)); say(means, `counts as ${level(c.out)}`); say(iTop, mA(c.amps));
    seen.add(v.A * 2 + v.B); rows.forEach((r, i) => { const here = r.a === v.A && r.b === v.B; cls(r.tr, 'here', here); if (seen.has(i)) { const o = E.transistors([r.a * 5, r.b * 5]).out; say(r.tr.children[2], volt(o)); say(r.tr.children[3], level(o)); } });
    const n = ['A', 'B'].filter(k => v[k]);
    out.textContent = !n.length ? 'Both transistors are off. Nothing pulls the output down, so it is 5 V: a 1.' : `${n.length > 1 ? 'Both transistors are' : `Transistor ${n[0]} is`} on and pull${n.length > 1 ? '' : 's'} the output down to 0.2 V: a 0.`;
  };
  go();
  return {
    enter: dots.enter, leave: dots.leave,
    idea: 'Two transistors hang under one resistor. If one of them is on, or both, the output is connected to 0 V. Only when both are off does it stay at 5 V. That is a <dfn>NOR gate</dfn>. From now on, the small symbol stands for this whole drawing.',
    tryIt: 'Switch A and B until the table is complete.', stage: [h('div', { class: 'side2' }, scroller(pic), h('div', { class: 'bar' }, table, symbol)), out, h('div', { class: 'bar' }, dots.button)],
    ask: { q: 'A gets 5 V and B gets 0 V. What is the output?', options: ['5 V', 'About 0 V', 'Half of it, 2.5 V'], right: 1, run: async () => { v.A = v.B = 0; go(); await wait(1100); v.A = 1; go(); await wait(600); }, why: 'One transistor that is on is enough to pull the output down. The output is 1 only when both inputs are 0.' },
    more: 'All other gates can be built from NOR gates alone. The computer in Part 3 uses 1,499 gates. Modern chips use another kind of transistor, the <dfn>MOSFET</dfn>, which needs almost no current at its input. The idea is the same.',
  };
});

/* ---------- Part 2: gates to memory ---------- */
lesson('gates', 'sr-latch', 'SR latch', () => {
  const c = live('sr', LAYOUT.sr, S => S.get('S') && S.get('R') ? 'S and R are both 1: Q and "not Q" are both 0. That is not allowed, because nobody can say what is stored.' : S.get('S') ? 'Set: Q is 1.' : S.get('R') ? 'Reset: Q is 0.' : `Both inputs are 0. The latch remembers Q = ${S.get('L.q')}.`);
  return {
    idea: 'Two NOR gates feed each other. This loop can hold one bit, so it is called a <dfn>latch</dfn>. S (set) makes Q 1. R (reset) makes Q 0. When both are 0, nothing changes: the loop remembers.',
    tryIt: 'Switch S on and off again. Then switch R on and off again. Each change moves through the gates one after the other.', stage: c.stage,
    ask: { q: 'Q is 0. You switch S to 1, and then back to 0. What is Q now?', options: ['0 again', '1'], right: 1, run: () => c.flip(['S', 0], ['R', 1], ['R', 0], ['S', 1], ['S', 0]), why: 'Q feeds the other NOR gate and holds it at 0. That keeps Q at 1 without any help from S.' },
    more: 'A small circle on a gate means "the opposite". NOR is OR with a circle.',
  };
});
lesson('gates', 'd-latch', 'D latch', () => {
  const c = live('latch', LAYOUT.latch, S => S.get('EN') ? `Open: Q copies D, so Q = ${S.get('L.q')}.` : `Closed: Q keeps ${S.get('L.q')}, whatever D does.`);
  return {
    idea: 'Two AND gates and an <dfn>inverter</dfn> (the small triangle: it turns 0 into 1 and 1 into 0) give the latch one data input, D, and one <dfn>enable</dfn> input. While enable is 1, the latch is open and Q copies D. When enable goes to 0, the last value stays.',
    tryIt: 'Switch enable on, then switch D a few times. Now switch enable off and switch D again.', stage: c.stage,
    ask: { q: 'Enable is 1 and D is 1. First enable goes to 0, then D goes to 0. What is Q?', options: ['0, it follows D', '1, it was closed in time'], right: 1, run: () => c.flip(['D', 1], ['EN', 1], ['EN', 0], ['D', 0]), why: 'With enable at 0, both AND gates give 0. So the two NOR gates only remember.' },
    more: 'The RAM of the computer in Part 3 is made of 128 of these latches.',
  };
});
lesson('gates', 'flip-flop', 'D flip-flop', () => {
  const c = live('ff', LAYOUT.ff, S => S.get('CLK') ? `Clock 1: the second latch is open and shows what the first one holds. Q = ${S.get('F.s.q')}.` : `Clock 0: the first latch is open and follows D. The second one is closed and keeps Q = ${S.get('F.s.q')}.`);
  return {
    idea: 'Put two D latches in a row and open them in turn: the first while the <dfn>clock</dfn> is 0, the second while it is 1. They are never open together. So a bit gets to Q only at the moment the clock goes from 0 to 1, the <dfn>rising edge</dfn>. This circuit is a <dfn>flip-flop</dfn>.',
    tryIt: 'Set D to 1. Q does not care. Now switch the clock to 1 and follow the change.', stage: c.stage,
    ask: { q: 'The clock is 1 and Q is 1. You switch D to 0 while the clock stays 1. What does Q do?', options: ['Q becomes 0', 'Q stays 1 until the next rising edge'], right: 1, run: () => c.flip(['CLK', 0], ['D', 1], ['CLK', 1], ['D', 0]), why: 'The first latch is closed while the clock is 1, so the new D stops there.' },
  };
});
// Signals over time, like on an oscilloscope: the line is up for 1 and down for 0
function scope(names, n, label) {
  const box = s('svg', { class: 'scope', role: 'img', 'aria-label': label }), log = [];
  const draw = () => {
    const W = Math.max(300, box.parentNode?.clientWidth || 600), left = 96, dx = (W - left - 30) / n, H = names.length * 46 + 6;
    box.setAttribute('width', W); box.setAttribute('height', H); box.setAttribute('viewBox', `0 0 ${W} ${H}`);
    box.replaceChildren(...names.flatMap((name, r) => {
      const y = v => r * 46 + (v ? 10 : 38), row = log.map(l => l[r]), end = row.length ? row[row.length - 1] : 0;
      let lo = '', hi = '';
      row.forEach((v, i) => { const x = left + i * dx; if (i && row[i - 1] !== v) hi += `M${x} ${y(0)}V${y(1)}`; if (v) hi += `M${x} ${y(1)}h${dx}`; else lo += `M${x} ${y(0)}h${dx}`; });
      return [s('text', { x: 0, y: r * 46 + 29, class: 'name', text: name }), s('path', { class: 'base', d: `M${left} ${y(0) + 5}H${left + n * dx}` }), s('path', { class: 'w', d: lo || 'M0 0' }), s('path', { class: 'w hi', d: hi || 'M0 0' }), s('text', { class: 'val' + (end ? ' hi' : ''), x: left + row.length * dx + 6, y: y(end) + 5, text: row.length ? end : '' })];
    }));
  };
  box.push = v => { log.push(v); if (log.length > n) log.shift(); draw(); };
  box.clear = () => { log.length = 0; draw(); };
  box.draw = draw;
  return box;
}
lesson('gates', 'edge', 'Why the edge matters', () => {
  const { S } = E.circuit('edge'), view = scope(['D', 'clock', 'latch Q', 'flip-flop Q'], 36, 'D, clock, latch output and flip-flop output over time'), out = readout();
  const look = () => ['D', 'CLK', 'L.q', 'F.s.q'].map(n => S.get(n));
  const put = (n, v) => { S.set(n, v); S.settle(); view.push(look()); view.push(look()); const [d, c, l, f] = look(); out.textContent = `Clock ${c}. Latch: ${c ? 'open, copies D' : 'closed'}, Q = ${l}. Flip-flop: Q = ${f}.`; b.D.setAttribute('aria-pressed', !!d); b.CLK.setAttribute('aria-pressed', !!c); b.D.textContent = 'D is ' + d; b.CLK.textContent = 'Clock is ' + c; };
  const b = { D: button('', () => put('D', S.get('D') ^ 1)), CLK: button('', () => put('CLK', S.get('CLK') ^ 1)) };
  const pattern = async () => { view.clear(); for (const [n, v] of [['CLK', 0], ['D', 0], ['D', 1], ['CLK', 1], ['D', 0], ['D', 1], ['D', 0], ['CLK', 0], ['D', 1], ['D', 0], ['CLK', 1], ['D', 1], ['D', 0], ['D', 1], ['CLK', 0]]) { put(n, v); await wait(350); } };
  // The same two circuits with their output turned around and fed back
  const loop = E.circuit('loop').S, race = scope(['clock', 'latch Q', 'flip-flop Q'], 90, 'Clock, latch output and flip-flop output, one point per gate delay'), told = readout();
  const run = async () => { race.clear(); let flips = 0, last = loop.get('L.q'); for (let t = 0; t < 90; t++) { if (t === 10) loop.set('CLK', 1); if (t === 72) loop.set('CLK', 0); loop.step(); const v = loop.get('L.q'); if (v !== last) flips++; last = v; race.push([loop.get('CLK'), v, loop.get('F.s.q')]); if (t % 3 === 0) await wait(45); } loop.settle(); told.textContent = `While the clock was 1, the latch flipped ${flips} times and the flip-flop once.`; };
  put('D', 0);
  return {
    idea: 'Here a latch and a flip-flop get the same D and the same clock. The latch copies D the whole time the clock is 1. The flip-flop looks at D once per tick.',
    tryIt: 'Switch the clock to 1 and then switch D several times. Or play the pattern and compare the last two lines.',
    stage: [h('div', { class: 'bar' }, b.D, b.CLK, button('Play a pattern', pattern)), h('div', {}, view), out, h('h4', { text: 'Output turned around and fed back to D' }), h('div', {}, race), told],
    enter: () => { view.draw(); race.draw(); }, redraw: () => { view.draw(); race.draw(); },
    ask: { q: 'Now each circuit gets the opposite of its own output as D, like a counter that uses its old value to make the new one. The clock goes to 1 and stays there for a moment. What happens?', options: ['Both flip once', 'The latch flips many times, the flip-flop once', 'Nothing changes'], right: 1, run, why: 'The latch is open, so its new output runs back to its input again and again. A flip-flop closes the first door before it opens the second. That is why the program counter in Part 3 is made of flip-flops.' },
  };
});
lesson('gates', 'register', '8-bit register', () => {
  const { S, io } = E.circuit('reg'), D = () => E.num(range(8).map(i => S.get('D' + i))), Q = () => E.num(io.map(n => S.val[n])), out = readout();
  let bit = 0, pic;
  const row = lamps('Output Q', Q);
  const put = (n, v) => { S.set(n, v); S.settle(); go(); };
  const sw = switches('Input', D, v => { range(8).forEach(i => S.set('D' + i, v >> i & 1)); S.settle(); go(); });
  const load = button('', () => put('LOAD', S.get('LOAD') ^ 1)), tick = button('Clock tick', async () => { put('CLK', 1); await wait(350); put('CLK', 0); }, { class: 'main' });
  const box = h('div', { class: 'scroll' }), which = choice('Which bit', range(8).map(k => [7 - k, 7 - k]), 0, v => show(+v));
  which.classList.add('eight');
  const show = i => { bit = i; pic = schematic(S, { ...registerBit('R', i, { from: k => 'D' + k, fromLabel: 'D' + i, load: 'LOAD', loadLabel: 'load', clock: 'CLK' }) }); box.replaceChildren(pic); };
  const go = () => { row.update(); sw.update(); load.textContent = 'Load is ' + S.get('LOAD'); load.setAttribute('aria-pressed', !!S.get('LOAD')); out.textContent = `The input is ${D()}. The register holds ${Q()}.`; pic.update(); };
  show(0); go();
  return {
    idea: 'Eight flip-flops on one clock hold a <dfn>byte</dfn>: 8 bits, a number from 0 to 255. This is a <dfn>register</dfn>. The clock never stops, so a <dfn>load</dfn> input decides whether the next edge stores the new byte or the old one once more.',
    tryIt: 'Set a number with the switches, switch load on, and press <b>Clock tick</b>.',
    stage: [h('h4', { text: 'Input D' }), sw, h('div', { class: 'bar' }, load, tick), h('h4', { text: 'Output Q' }), row, out, h('div', { class: 'bar' }, h('span', { text: 'Gates of bit' }), which), box],
    ask: { q: 'The register holds 5. The switches show 200 and load is 0. What does it hold after a clock tick?', options: ['200', '5', '205'], right: 1, run: async () => { range(8).forEach(i => S.set('D' + i, 5 >> i & 1)); put('LOAD', 1); put('CLK', 1); put('CLK', 0); await wait(900); range(8).forEach(i => S.set('D' + i, 200 >> i & 1)); put('LOAD', 0); await wait(1200); put('CLK', 1); await wait(600); put('CLK', 0); }, why: 'With load at 0, each flip-flop gets its own output as its new input. It stores the old bit again.' },
  };
});
lesson('gates', 'adders', 'Half adder and full adder', () => {
  const a = live('half', LAYOUT.half, S => `${S.get('A')} + ${S.get('B')} = ${S.get('A') + S.get('B')}: carry ${S.get('H.c')}, sum ${S.get('H.s')}`);
  const f = live('full', LAYOUT.full, S => `${S.get('A')} + ${S.get('B')} + ${S.get('CIN')} = ${S.get('A') + S.get('B') + S.get('CIN')}: carry ${S.get('FA.c')}, sum ${S.get('FA.s')}`);
  return {
    idea: 'Two bits can add up to 0, 1 or 2. In binary, 2 is written 10: sum 0 and <dfn>carry</dfn> 1. The sum comes from an <dfn>XOR</dfn> gate, which gives 1 when its two inputs differ. The carry comes from an AND gate. This is a <dfn>half adder</dfn>. A <dfn>full adder</dfn> also takes in the carry from the column to its right.',
    tryIt: 'Switch the inputs of both circuits and check the sum that is written below.', stage: [h('h4', { text: 'Half adder' }), ...a.stage, h('h4', { text: 'Full adder' }), ...f.stage],
    ask: { q: 'In the full adder, A, B and carry in are all 1. What comes out?', options: ['sum 0, carry 1', 'sum 1, carry 1', 'sum 1, carry 0'], right: 1, run: () => f.flip(['A', 1], ['B', 1], ['CIN', 1]), why: '1 + 1 + 1 = 3, and 3 in binary is 11.' },
  };
});
lesson('gates', 'add-subtract', '8-bit adder and subtraction', () => {
  const { S, io } = E.circuit('alu'), get = p => E.num(range(8).map(i => S.get(p + i))), out = readout(), box = h('div', { class: 'scroll' });
  let pic, bit = 0;
  const t = sumTable(S, 'ALU', i => 'A' + i, i => 'B' + i, 'SUB', i => show(i)), redraw = () => { t.update(bit); pic.update(); };
  const travel = () => { clearTimeout(S.timer); redraw(); const go = () => { const more = S.step(); redraw(); if (more) S.timer = setTimeout(go, 110); else tell(); }; S.timer = setTimeout(go, 110); };
  const put = (p, v) => { S.settle(); range(8).forEach(i => S.set(p + i, v >> i & 1)); a.update(); b.update(); travel(); };
  const a = switches('A', () => get('A'), v => put('A', v)), b = switches('B', () => get('B'), v => put('B', v));
  const mode = choice('Operation', [[0, 'A + B'], [1, 'A − B']], 0, v => { S.settle(); S.set('SUB', +v); travel(); });
  const tell = () => {
    const x = get('A'), y = get('B'), sub = S.get('SUB'), r = E.num(io.sum.map(n => S.val[n])), c = S.val[io.carry], z = S.val[io.zero];
    out.innerHTML = `<b>${x} ${sub ? '−' : '+'} ${y} = ${r}</b>` + (sub ? (c ? ` Carry 1: A was not smaller than B.` : ` Carry 0: A was smaller than B, so the result is negative: ${r} stands for ${r - 256}.`) : c ? ` Carry 1: the real sum ${x + y} needs a ninth bit, worth 256.` : ' Carry 0: it fits in 8 bits.') + (z ? ' Zero flag 1.' : ' Zero flag 0.');
  };
  const show = i => { bit = i; pic = schematic(S, adderBit(i)); box.replaceChildren(pic); t.update(i); };
  const set = async (x, y, sub) => { mode.set(sub); S.set('SUB', sub); range(8).forEach(i => { S.set('A' + i, x >> i & 1); S.set('B' + i, y >> i & 1); }); a.update(); b.update(); travel(); await wait(3200); };
  range(8).forEach(i => { S.set('A' + i, 100 >> i & 1); S.set('B' + i, 28 >> i & 1); }); S.settle(); a.update(); b.update(); show(0); redraw(); tell();
  return {
    idea: 'Eight full adders in a chain add two bytes. The same chain can subtract: flip every bit of B and add 1. The flipped byte plus 1 is called the <dfn>two\'s complement</dfn>. It acts as −B, because B plus its flipped bits plus 1 is 256, and 256 does not fit in 8 bits.',
    tryIt: 'Change the switches and watch the carry move from right to left. Then choose A − B and see B flip.',
    stage: [h('div', { class: 'two' }, h('div', {}, h('h4', { text: 'A' }), a), h('div', {}, h('h4', { text: 'B' }), b)), mode, scroller(t), out, h('h4', { text: 'Gates of the picked column' }), box],
    ask: { q: 'We work out 5 − 7 with 8 bits. What does the result show?', options: ['2', '254', '0'], right: 1, run: () => set(5, 7, 1), why: '254 is how 8 bits write −2: 254 + 2 = 256, which wraps around to 0. The carry is 0, a sign that A was smaller than B.' },
    more: 'Numbers from 128 to 255 can be read in two ways: as they are, or as −128 to −1. The adder does not know or care. The gates are the same.',
  };
});
lesson('gates', 'bus', 'Sharing wires: the bus', () => {
  const { S } = E.circuit('bus'), val = p => E.num(range(8).map(i => S.get(p + i))), out = readout(), W = 340, svg = s('svg', { class: 'board', width: W, height: 330, viewBox: `0 0 ${W} 330`, role: 'img', 'aria-label': 'Two modules on one bus' }), upd = [];
  const bx = i => 43 + (7 - i) * 30, by = i => 106 + (7 - i) * 16;
  ['X', 'Y'].forEach((m, k) => {
    const top = k ? 252 : 4, from = k ? 252 : 74;
    range(8).forEach(i => {
      const w = svg.appendChild(s('path', { class: 'w', d: `M${bx(i)} ${from}V${by(i)}` })), d = svg.appendChild(s('circle', { class: 'dot', cx: bx(i), cy: by(i), r: 3.5 })), gap = svg.appendChild(s('path', { class: 'gapline', d: `M${bx(i) - 5} ${k ? 243 : 94}l10 -12` }));
      upd.push(() => { const on = S.get('EN' + m), v = S.get(m + i); cls(w, 'hi', on && v); cls(d, 'hi', on && v); cls(w, 'idle', !on); cls(d, 'idle', !on); cls(w, 'open', !on); cls(gap, 'show', !on); });
    });
    svg.append(s('rect', { class: 'plate', x: 24, y: top, width: 248, height: 70, rx: 6 }), s('text', { class: 'code', x: 36, y: top + 23, text: 'Module ' + m }));
    const v = svg.appendChild(s('text', { class: 'value end', x: 262, y: top + 25 })), l = range(8).map(i => svg.appendChild(led(bx(i), top + 50, 18)));
    upd.push(() => { say(v, val(m)); l.forEach((e, i) => setLed(e, S.get(m + i))); });
  });
  range(8).forEach(i => {
    const w = svg.appendChild(s('path', { class: 'w busline', d: `M24 ${by(i)}H272` })), t = svg.appendChild(s('text', { class: 'val', x: 281, y: by(i) + 5 }));
    svg.append(s('text', { class: 'sub mid', x: 11, y: by(i) + 5, text: i }));
    upd.push(() => { const v = S.bus('bus.' + i); cls(w, 'hi', v === '1'); cls(w, 'z', v === 'z'); cls(w, 'x', v === 'x'); say(t, { z: '–', x: '✕' }[v] || v); cls(t, 'bad', v === 'x'); });
  });
  svg.append(s('text', { class: 'sub mid', x: 317, y: 144, text: 'bus' }));
  const word = svg.appendChild(s('text', { class: 'value mid', x: 317, y: 170 }));
  const go = () => {
    upd.forEach(f => f()); x.update(); y.update();
    const st = range(8).map(i => S.bus('bus.' + i)), fight = range(8).filter(i => st[i] === 'x').reverse(), on = ['X', 'Y'].filter(m => S.get('EN' + m));
    say(word, fight.length ? '✕' : on.length ? E.num(range(8).map(i => S.get('bus.' + i))) : '–');
    for (const m of ['X', 'Y']) { en[m].setAttribute('aria-pressed', !!S.get('EN' + m)); en[m].textContent = `${m} is ${S.get('EN' + m) ? 'connected' : 'disconnected'}`; }
    out.textContent = !on.length ? 'Nobody drives the bus. The lines float: they have no value of their own.' : fight.length ? `Conflict on line${fight.length > 1 ? 's' : ''} ${fight.join(', ').replace(/, (\d)$/, ' and $1')}: one output pushes 1 while the other pulls to 0. That is a short circuit. Real chips get hot and can break.` : on.length === 2 ? 'Both are connected and, by luck, they agree on every line.' : `${on[0]} puts ${val(on[0])} on the bus.`;
  };
  const put = (n, v) => { S.set(n, v); S.settle(); go(); }, byte = p => v => { range(8).forEach(i => S.set(p + i, v >> i & 1)); S.settle(); go(); };
  const x = switches('X', () => val('X'), byte('X')), y = switches('Y', () => val('Y'), byte('Y')), en = { X: button('', () => put('ENX', S.get('ENX') ^ 1)), Y: button('', () => put('ENY', S.get('ENY') ^ 1)) };
  byte('X')(12); byte('Y')(10);
  return {
    idea: 'Many modules share the same eight wires, the <dfn>bus</dfn>. So each output needs a third state besides 0 and 1: disconnected. Such an output is called <dfn>tri-state</dfn>. The rule is simple: only one module talks at a time.',
    tryIt: 'Connect X, then disconnect it and connect Y. Then connect both.', stage: h('div', { class: 'rxrow' }, h('div', {}, svg), h('div', {}, out, h('div', { class: 'bar' }, en.X), x, h('div', { class: 'bar' }, en.Y), y)),
    ask: { q: 'X holds 12 (1100) and Y holds 10 (1010). Both get connected. What happens on the bus?', options: ['22, the sum', '12, because X was first', 'Lines 1 and 2 fight, the others are fine'], right: 2, run: async () => { put('ENX', 0); put('ENY', 0); byte('X')(12); byte('Y')(10); await wait(900); put('ENX', 1); await wait(1300); put('ENY', 1); }, why: 'Line 3 is 1 in both and lines 0 and 4 to 7 are 0 in both. Only lines 1 and 2 get a 1 from one side and a 0 from the other.' },
    more: 'In Part 3 the control logic makes sure that only one "out" signal is on in each step.',
  };
});
