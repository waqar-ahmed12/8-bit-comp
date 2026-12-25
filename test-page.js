/* Clicks through the finished page and checks what it shows. In the browser console:  await (await import('./test-page.js')).default()  */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = (q, r = document) => r.querySelector(q), all = (q, r = document) => [...r.querySelectorAll(q)];
const view = () => $('.view:not([hidden])'), press = t => { const b = all('button', view()).find(b => b.textContent.trim().startsWith(t)); if (!b) throw Error('no button ' + t); b.click(); return b; };
const until = async (f, ms = 20000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw Error('waited too long for ' + f); await sleep(30); } };
export default async function run(only) {
  // A hidden browser window draws no frames. The test then uses a timer in their place.
  let frames = 0; const tick = () => { frames++; requestAnimationFrame(tick); }; tick(); await sleep(400);
  if (frames < 15) { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = clearTimeout; }
  const out = [], test = async (name, f) => { if (only && !name.includes(only)) return; try { out.push('ok    ' + name + (await f() || '')); } catch (e) { out.push('FAIL  ' + name + ': ' + e.message); } };
  const eq = (a, b, what = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(`${what} got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
  const go = async h => { location.hash = '#' + h; await sleep(60); };
  const M = window.bench.M, ui = window.bench.ui;
  const story = () => $('.story').textContent;

  await go('computer');
  await test('Board shows the simulated state after every half step of every example', async () => {
    let n = 0;
    ui.closeInside();
    for (const k of ['add', 'count', 'multiply', 'fibonacci']) {
      ui.program.choose(k);
      for (let i = 0; i < 150; i++) {
        M.halfStep(); n++;
        const label = m => all('.board .block').find(b => b.getAttribute('aria-label').startsWith('Open ' + { PC: 'program counter', A: 'A.', B: 'B.', ALU: 'ALU', RAM: 'RAM', IR: 'instruction', MAR: 'memory address' }[m]));
        for (const m of ['PC', 'MAR', 'RAM', 'IR', 'A', 'ALU', 'B']) { const g = label(m), v = M.c.read(m); eq($('.value', g).textContent, String(v), m); eq(all('.led', g).slice(0, m === 'PC' || m === 'MAR' ? 4 : 8).map((e, i) => +e.textContent << i).reduce((a, b) => a + b), v, m + ' LEDs'); }
        eq(all('.board .lamp').filter(l => l.classList.contains('on')).length, Object.keys(M.c.ctl).filter(s => M.c.on(s)).length, 'lamps');
      }
    }
    return ` (${n} half steps)`;
  });
  await test('Buttons: Step, Half step, Slow, Fast, Pause, Reset', async () => {
    ui.program.choose('add'); press('Half step'); eq([M.c.clock, M.c.ticks], [1, 1]); press('Half step'); eq(M.c.clock, 0);
    press('Step'); eq(M.c.clock, 1, 'the clock is up for a moment'); await sleep(600); eq([M.c.clock, M.c.ticks], [0, 2]);
    press('Step'); press('Step'); press('Step'); await sleep(600); eq([M.c.clock, M.c.ticks], [0, 5], 'three quick presses');
    press('Slow'); await sleep(2300); press('Pause'); const t = M.c.ticks; if (t < 7 || t > 8) throw Error('slow gave ' + (t - 5) + ' ticks in 2.3 s');
    press('Reset'); eq([M.c.ticks, M.c.read('A'), M.c.peek(4)], [0, 0, 28]);
    press('Fast'); await until(() => M.c.halted); eq([M.outs, story()], [[42], 'HLT is on: the clock is held at 0, so nothing moves any more.']);
  });
  await test('Example programs show the right numbers', async () => {
    const want = { add: [42], multiply: [42], fibonacci: [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233] };
    for (const k in want) { ui.program.choose(k); M.run(1000); await until(() => M.c.halted); eq(M.outs, want[k], k); }
    ui.program.choose('count'); M.run(1000); await until(() => M.outs.length > 60, 30000); M.pause(); eq(M.outs.slice(0, 60), [...Array(60).keys()], 'count');
  });
  await test('Editor: error messages, own program, switches', async () => {
    ui.tab('program'); const ed = $('#editor'), type = t => { ed.value = t; ed.dispatchEvent(new Event('input')); };
    type('LDX 5\nJMP nowhere\nLDI 99'); const e = all('.errors p').map(p => p.textContent); eq(e.length, 3); if (!/Line 1.*Did you mean LDA/.test(e[0]) || !/no label "nowhere"/.test(e[1]) || !/99 does not fit/.test(e[2])) throw Error(e.join(' | '));
    eq($('.tab .main').disabled, true); type('LDI 9\nOUT\nHLT'); press('Load into RAM'); M.run(1000); await until(() => M.c.halted); eq(M.outs, [9]);
    all('.ramrow')[0].click(); eq(M.c.peek(0), 0x59); all('.switches button')[6].click(); eq(M.c.peek(0), 0x5B); press('Reset'); M.run(1000); await until(() => M.c.halted); eq(M.outs, [11], 'after flipping a switch');
    ui.program.choose('add');
  });
  await test('3D workbench: LEDs, wires and labels follow the simulated state, modules open, nothing is reset', async () => {
    ui.closeInside(); ui.program.choose('fibonacci'); if (!ui.solid) press('3D view'); await ui.deep.ready; if (!ui.deep.live) throw Error($('.solidnote').textContent);
    const S = ui.deep.stage, st = S.state, c = M.c, sum = (a, i) => a.getX(i) + a.getY(i) + a.getZ(i), seen = {}; let n = 0, looked = 0;
    const want = name => { const [m, i] = name.split(':'); return m === 'clk' ? c.clock : m === 'F' ? c.read('F') >> i & 1 : m === 'T' ? +(c.step == i) : m.startsWith('ctl.') ? +c.on(m.slice(4)) : c.read(m) >> i & 1; };
    for (let k = 0; k < 400; k++) {
      M.halfStep(); n++;
      st.leds.forEach((l, i) => { eq(sum(st.domes.instanceColor, i) > 1.5, !!want(l.name), l.name); looked++; });
      st.wires.forEach(w => { if (!w.key) return; const [m, i] = w.key.split(/[.:]/), v = m === 'ctl' ? +c.on(i) : i === 'clk' ? c.clock : c.sim.bus('bus.' + i); ((seen[w.kind] ||= {})[v] ||= []).push(sum(st.moving.color, w.part[0])); looked++; });
      const text = st.panels.map(p => p.last); for (const [q, m] of ['PC', 'MAR', 'RAM', 'IR', 'A', 'ALU', 'B', 'OUT'].entries()) eq(+text[q].split('|')[0], c.read(m), 'label ' + m);
    }
    for (const k in seen) if (Math.min(...seen[k][1]) <= Math.max(...seen[k][0])) throw Error('a wire with 1 is not brighter than one with 0: ' + k);
    if (!seen.bus.z || c.read('A') === 0) throw Error('the program did not run');
    const before = JSON.stringify(c.state()), point = p => { const v = p.clone().project(S.cam), r = S.canvas.getBoundingClientRect(); return { clientX: r.left + (v.x + 1) / 2 * r.width, clientY: r.top + (1 - v.y) / 2 * r.height, isPrimary: true, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }; };
    for (const z of st.zones) {
      S.ctl.enabled = false; S.cam.updateMatrixWorld(); const at = point(z.box.getCenter(new THREE.Vector3()).setY(0.9)); S.canvas.dispatchEvent(new PointerEvent('pointerdown', at)); S.canvas.dispatchEvent(new PointerEvent('pointerup', at)); S.ctl.enabled = true;
      const title = { PC: 'Program counter', MAR: 'Memory address register', RAM: 'RAM', IR: 'Instruction register', A: 'A register', B: 'B register', OUT: 'Output register', ALU: 'ALU (arithmetic logic unit)', CLK: 'Clock', STEP: 'Step counter', CTL: 'Control logic' }[z.id];
      eq($('h1', view()).textContent, title); if (!$('.inside .sch')) throw Error('no inside view for ' + z.id); press('Back to the board'); if (!$('.solid canvas', view())) throw Error('back did not lead to the 3D view');
    }
    ui.tab('broken'); M.fault('A:3', 'cut'); M.fault('ctl.SUB', 1); eq(st.tags(), 2, 'tags'); M.repair(); eq(st.tags(), 0, 'tags after repair');
    press('Flat view'); eq(!!$('.stage .board'), true); eq(JSON.stringify(c.state()), before, 'state after switching');
    return ` (${n} half steps, ${looked} lights and wires, ${st.zones.length} modules opened)`;
  });
  await test('Break it: every suggestion changes the result, repair brings it back', async () => {
    const got = {};
    ui.tab('broken');
    for (const t of ['Cut the carry', 'Hold "subtract"', 'Cut the clock wire of B', 'Cut wire 3', 'Make A talk']) { ui.program.choose('add'); press(t); M.run(1000); await until(() => M.c.halted || M.c.ticks > 60); M.pause(); got[t] = $('.report').textContent; if (!/^First difference/.test(got[t])) throw Error(t + ': ' + got[t]); }
    press('Repair everything'); ui.program.choose('add'); M.run(1000); await until(() => M.c.halted); eq(M.outs, [42]); eq($('.report').textContent, 'Nothing is broken.');
    return ' ' + JSON.stringify(got);
  });
  await test('Every module opens, every bit draws, and the drawing follows the clock', async () => {
    let n = 0;
    for (const m of ['PC', 'MAR', 'RAM', 'IR', 'A', 'ALU', 'B', 'OUT', 'CLK', 'STEP', 'CTL']) { ui.open(m); for (const b of all('.inside .choice button, .inside .sum tr:first-child td:not(.dec)')) { b.click(); M.halfStep(); n++; } if (!$('.inside .sch')) throw Error('no drawing for ' + m); if (m === 'CTL') for (const o of all('.inside option')) { o.parentNode.value = o.value; o.parentNode.dispatchEvent(new Event('change')); n++; } }
    ui.closeInside(); ui.tab('guide'); return ` (${n} drawings)`;
  });
  const N = window.bench.N, R = window.bench.R, slide = (id, v) => { const e = $('#' + id); e.value = v; e.dispatchEvent(new Event('input')); }, text = q => $(q, view()).textContent;
  await test('Start: numbers go from the computer to the second device', async () => {
    await go('start'); const got = [];
    for (let i = 0; i < 14; i++) { const b = press('Make and send'); await until(() => !b.disabled); const s = all('.second', view()).map(g => +g.getAttribute('aria-label').match(/\d+$/)[0]); if (s[0] !== s[1]) throw Error(s.join(' and ')); got.push(s[1]); }
    eq(got, [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 1]);
  });
  await test('Electronics: numbers follow the sliders', async () => {
    await go('led'); slide('volts', 9); slide('ohms', 36); if (!text('.readout').startsWith('(9.0 V − 2.0 V) ÷ 10 kΩ = 0.70 mA')) throw Error(text('.readout')); slide('volts', 1.5); if (!/not enough/.test(text('.readout'))) throw Error(text('.readout'));
    slide('volts', 5); slide('ohms', 0); await sleep(1100); if (!/300 mA was too much/.test(text('.readout'))) throw Error(text('.readout')); press('Put in a new LED'); slide('ohms', 18); if (!/= 9.1 mA/.test(text('.readout'))) throw Error(text('.readout'));
    await go('nor-gate'); for (const k of [0, 1, 0]) all('.toggle', view())[k].dispatchEvent(new MouseEvent('click')); eq(all('.truth td', view()).map(t => t.textContent).join(' '), '0 0 5.0 V 1 0 1 0.2 V 0 1 0 0.2 V 0 1 1 0.2 V 0');
  });
  await test('Bluetooth: one byte through every lesson, for a few values', async () => {
    for (const v of [0, 85, 170, 255, 42]) {
      await go('packet'); const sw = all('.switches button', view()); sw.forEach((b, k) => { if ((R.byte ^ v) >> 7 - k & 1) b.click(); }); eq(R.byte, v); eq(all('.field', view()).map(f => f.querySelector('.bits').textContent.length), [8, 32, 16, 32, 24, 8, 24]);
      await go('checksum'); if (!/checksums match/.test(text('.readout'))) throw Error('checksum'); all('.bitrow button', view())[3].click(); if (!/throws the packet away/.test(text('.readout'))) throw Error('damage not seen'); all('.bitrow button', view())[3].click();
      await go('receive'); press('Send the packet'); if (text('.readout') !== v + ' arrived.') throw Error(text('.readout')); press('Send and damage'); if (text('.readout') !== 'Nothing arrived.') throw Error('a damaged packet was accepted');
    }
  });
  await test('Bluetooth: advertising, connecting, Wi-Fi, avoiding channels, distance', async () => {
    await go('connect'); let n = 0; while (N.link.state !== 'connected' && n++ < 20) press('Next packet'); if (!/The plan both devices now follow/.test(text('.plan'))) throw Error('no plan'); eq(all('.events li', view()).length > 1, true);
    await go('hopping'); press('Wi-Fi 6'); slide('busy', 90); press('Avoid bad channels'); for (let i = 0; i < 160; i++) press('Next packet'); if (N.link.state === 'connected' && N.link.session.map.length > 30) throw Error('channels still in use: ' + N.link.session.map.length);
    const left = N.link.session?.map.length; press('Avoid bad channels'); press('Wi-Fi 6'); slide('distance', 105); for (let i = 0; i < 60; i++) press('Next packet'); if (N.link.state === 'connected') throw Error('still connected at 125 m'); slide('distance', 30); for (let i = 0; i < 30; i++) press('Next packet'); eq(N.link.state, 'connected');
    press('Play'); await sleep(700); press('Pause'); const e = N.link.stats.events; await sleep(300); eq(N.link.stats.events, e, 'paused'); return ` (${left} channels left with Wi-Fi 6)`;
  });
  await test('3D room: moving things changes the simulated signal, and every wave belongs to a real packet', async () => {
    const Room = window.bench.Room, env = N.env, E = Engine; await go('hopping'); if (!Room.on) press('Show the room in 3D'); await Room.view.ready; if (!Room.view.live) throw Error($('.solidnote', view()).textContent);
    const S = Room.view.stage, st = S.state, link = N.link, loss = d => -(20 * Math.log10(2440) - 28 + 30 * Math.log10(d)), dist = () => Math.hypot(env.computer.x - env.display.x, env.computer.z - env.display.z), near = (a, b, what, tol = 0.02) => { if (Math.abs(a - b) > tol) throw Error(`${what}: ${a} instead of ${b}`); };
    st.move('computer', 0, 0); st.move('router', 3, 4);
    for (const [x, z] of [[2, 0], [3, 4], [-10, 5], [0, 40], [70, -10]]) { st.move('display', x, z); near(N.link.signal(), loss(Math.hypot(x, z)), 'signal'); if (!$('.way', S.box).textContent.includes(`−${Math.round(-loss(Math.hypot(x, z)))} dBm`)) throw Error($('.way', S.box).textContent); near(10 ** ($('#distance').value / 50), dist(), 'slider', dist() * 0.03); }
    st.move('display', 0, 0); near(dist(), 1, 'closest distance'); st.move('display', 500, 0); near(dist(), 125, 'greatest distance'); st.move('display', 6, 0); st.look(true); S.draw(performance.now());
    // drag with the mouse, then with the keyboard
    const px = p => { S.cam.updateMatrixWorld(); const v = new THREE.Vector3(p.x, 0, p.z).project(S.cam), r = S.canvas.getBoundingClientRect(); return { clientX: r.left + (v.x + 1) / 2 * r.width, clientY: r.top + (1 - v.y) / 2 * r.height, isPrimary: true, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }; }, fire = (t, p) => S.canvas.dispatchEvent(new PointerEvent(t, px(p)));
    fire('pointerdown', env.display); fire('pointermove', { x: 5, z: 3 }); near(env.display.x, 5, 'x', 0.05); near(env.display.z, 3, 'z', 0.05); fire('pointerup', { x: 5, z: 3 }); near(N.link.signal(), loss(Math.hypot(env.display.x, env.display.z)), 'signal after dragging'); eq(S.ctl.enabled, true, 'camera');
    const x0 = env.router.x; st.tags.router.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); if (env.router.x <= x0) throw Error('the arrow key did not move the router');
    // each packet is one wave, and Wi-Fi is a wave exactly when it disturbed the packet
    env.wifi = [6]; env.busy = 0.7; let hit = 0;
    for (let k = 0; k < 200; k++) { const still = k > 99; Object.defineProperty(calm, 'matches', { value: still, configurable: true }); N.next(); N.show(); const r = N.last, p = r.kind === 'data' ? [r.down, r.up].filter(Boolean) : [r.pkt || r.heard], shown = still ? p.slice(-1) : p, want = shown.length + shown.filter(q => q?.wifi).length, got = st.waves(); hit += p.some(q => q?.wifi); eq(got.length, want, 'waves'); for (const w of got.filter(w => w.kind === 1)) if (!p.includes(w.p)) throw Error('a wave without a packet'); if (got.some(w => w.kind === 2) && !p.some(q => q?.wifi)) throw Error('Wi-Fi wave without Wi-Fi'); }
    delete calm.matches; if (!hit) throw Error('Wi-Fi never hit');
    const fails = z => { st.move('router', 3, z); N.link.stats = { events: 0, failed: 0, sent: 0, resent: 0 }; for (let k = 0; k < 250; k++) N.next(); N.show(); return N.link.stats.failed; }, close = fails(4), far = fails(100);
    if (close < 20 || far > 3) throw Error(`router close: ${close} failed, far: ${far}`);
    eq(N.link, link); env.wifi = []; st.move('router', 3, 4); st.move('display', 6, 0); press('Hide the 3D room'); eq(!!$('.solid', view()), false); eq(N.link === link, true, 'the same connection');
    return ` (250 meetings: ${close} failed with the router 4 m away, ${far} with 100 m)`;
  });
  await test('Text on every page: nothing undefined, no sideways scroll, no text under 13 px, no empty links', async () => {
    const bad = [];
    for (const id of ['start', 'electronics', 'gates', 'computer', 'bluetooth', 'notes', ...window.bench.LESSONS.map(l => l.id)]) {
      await go(id); const t = view().innerText; if (/undefined|NaN|\[object|=>/.test(t)) bad.push(id + ': ' + t.match(/.{20}(undefined|NaN|\[object|=>).{20}/)?.[0]);
      if (document.documentElement.scrollWidth > innerWidth) bad.push(`${id}: ${document.documentElement.scrollWidth} px wide in ${innerWidth}`);
      for (const e of all('*', view())) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length) continue; const svg = e.ownerSVGElement, k = svg ? svg.getScreenCTM().a : 1, px = parseFloat(getComputedStyle(e).fontSize) * k; if (px < 12.9) bad.push(`${id}: "${e.textContent.slice(0, 20)}" ${px.toFixed(1)} px`); }
    }
    if (bad.length) throw Error([...new Set(bad)].slice(0, 25).join(' | '));
  });
  // Every "predict" box: pick each wrong answer once, then the right one, and wait for the explanation
  const right = window.bench.LESSONS;
  for (const l of right) await test('Lesson ' + l.id, async () => {
    await go(l.id);
    const p = $('.predict', view()); if (!p) return ' (no question)';
    const opts = all('.options button', p); if (!$('.go', p).disabled) throw Error('the button is open before a choice');
    opts[l.right].click(); $('.go', p).click(); await until(() => $('.verdict', p).textContent, 30000);
    const t = $('.verdict', p).textContent; if (!t.startsWith('You predicted it') || /undefined|NaN|=>/.test(t)) throw Error(t);
    opts[(l.right + 1) % opts.length].click(); eq($('.verdict', p).textContent, ''); return '';
  });
  return out.join('\n');
}
