/* Clicks through the open bench and checks what it shows. Serve the folder, open the page, and in the browser console:
     await (await import('./test-bench-page.js')).default()
   Every control is used with the pointer or the keyboard, as a person would. The last test measures the speed with 10, 50 and 200 chips. */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const $ = (q, r = document) => r.querySelector(q), all = (q, r = document) => [...r.querySelectorAll(q)];
export default async function run(only) {
  let frames = 0; const tick = () => { frames++; requestAnimationFrame(tick); }; tick(); await sleep(400);
  if (frames < 15) { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = clearTimeout; }
  const out = [], test = async (name, f) => { if (only && !name.toLowerCase().includes(only)) return; const t = performance.now(); try { out.push('ok    ' + name + (await f() || '') + `  (${Math.round(performance.now() - t)} ms)`); } catch (e) { out.push('FAIL  ' + name + ': ' + e.message); console.error(e); } };
  const eq = (a, b, what = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(`${what} got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
  const ok = (c, what) => { if (!c) throw Error(what); };
  location.hash = '#bench'; await sleep(100);
  const B = window.bench.openBench, root = $('#v-bench'), svg = $('.benchsvg', root), msg = () => $('.b-message', root).textContent;
  const press = (t, within = root) => { const b = all('button', within).find(b => b.textContent.trim() === t || b.textContent.trim().startsWith(t)); if (!b) throw Error('no button ' + t); b.click(); return b; };
  const tab = name => press(name, $('.b-tabs', root));
  // Pointer events at a grid point of the bench
  const client = (x, y) => { const r = svg.getBoundingClientRect(), [vx, vy, vw, vh] = svg.getAttribute('viewBox').split(' ').map(Number); return [(r.left || 0) + (x - vx) * (r.width || 900) / vw, (r.top || 0) + (y - vy) * (r.height || 560) / vh]; };
  const ev = (type, x, y, o = {}) => { const [cx, cy] = client(x, y), E = window.PointerEvent || MouseEvent, e = new E(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 0, pointerId: 1, ...o }); if (e.pointerId === undefined) Object.defineProperty(e, 'pointerId', { value: o.pointerId || 1 }); return e; };
  const on = (x, y, target) => { if (target) return target; const [cx, cy] = client(x, y); return document.elementFromPoint?.(cx, cy)?.closest('.benchsvg *') || svg; };
  const click = (x, y, target, o) => { const t = on(x, y, target); t.dispatchEvent(ev('pointerdown', x, y, o)); t.dispatchEvent(ev('pointerup', x, y, o)); };
  const dragTo = (from, to, target, o) => { const t = on(...from, target); t.dispatchEvent(ev('pointerdown', ...from, o)); for (let k = 1; k <= 4; k++) svg.dispatchEvent(ev('pointermove', from[0] + (to[0] - from[0]) * k / 4, from[1] + (to[1] - from[1]) * k / 4, o)); svg.dispatchEvent(ev('pointerup', ...to, o)); };
  const key = (k, o = {}) => svg.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const part = id => $(`[data-id="${id}"]`, svg);
  const item = id => B.items.find(i => i.id === id);
  const drawer = name => { tab('Drawer'); press(name, $('.b-drawer', root)); };
  // The holes of board B1 at the origin: column 1 to 63, rows as on the board
  const ROW = { 'T+': 0, 'T-': 1, a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'B+': 18, 'B-': 19 }, hole = (row, col) => [col - 1, ROW[row]];
  const settle = ms => B.b.run(ms * 1e6);
  const steady = ms => { settle(ms); settle(100); };          // the averages of the last 100 ms, after things have settled
  const fresh = name => { B.newProject(name); B.setRun(false); };

  await test('The bench opens as its own part of the page, empty, with the drawer', async () => {
    ok(!root.hidden, 'the bench is shown'); ok($('nav a[href="#bench"]').getAttribute('aria-current') === 'page', 'the menu marks it');
    fresh('Test: empty'); ok(!$('.b-empty', root).hidden, 'an empty bench says so'); eq(B.items.length, 0);
    tab('Drawer'); ok(all('.b-drawer button', root).length > 25, 'the drawer is full');
    const find = $('.b-pane input[type="search"]', root); find.value = 'nand'; find.dispatchEvent(new Event('input')); eq(all('.b-drawer button', root).map(b => b.textContent), ['74LS00: Four NAND gates'], 'search'); find.value = ''; find.dispatchEvent(new Event('input'));
  });

  await test('Guided build 1, built by clicking: board, supply, wires, resistor, LED', async () => {
    fresh('Test: build 1');
    drawer('Breadboard, 830 holes'); click(31, 9.5); eq(item('B1') && [item('B1').x, item('B1').y], [0, 0], 'board at the origin');
    drawer('Supply, 5 V'); click(-6, 1.5); eq([item('V1').x, item('V1').y], [-2, 0], 'supply beside it');
    key('Escape'); press('Wire'); click(-2, 0); click(...hole('T+', 3)); eq(item('W1').p.at(-1), hole('T+', 3), 'red wire');
    click(-2, 3); click(...hole('T-', 3)); eq(item('W2').p.at(-1), hole('T-', 3), 'black wire');
    drawer('Resistor 330 Ω'); click(...hole('T+', 15)); click(...hole('a', 15)); eq(item('R1').p, [hole('T+', 15), hole('a', 15)], 'resistor');
    drawer('LED, red'); click(...hole('c', 15)); click(...hole('c', 18)); ok(item('D1'), 'LED');
    key('Escape'); press('Wire'); click(...hole('a', 18)); click(...hole('T-', 18)); ok(item('W3'), 'wire back to ground');
    settle(50); B.live(true); ok(part('D1').querySelector('.b-lens').classList.contains('lit'), 'the LED is lit on the page');
    tab('Guided builds'); const g = all('.b-guide', root)[0]; g.open = true; press('Check my build', g); await sleep(80);
    ok($('.b-result', g).classList.contains('good'), 'the check passes: ' + $('.b-result', g).textContent);
    return ' — ' + $('.b-result', g).textContent.slice(0, 70);
  });

  await test('Placing refuses what does not fit, and says why', async () => {
    drawer('LED, green'); click(...hole('c', 15)); ok(/already something/.test(msg()), msg());
    drawer('Breadboard, 830 holes'); click(40, 12); ok(/on top/.test(msg()), msg()); key('Escape');
    drawer('74LS00'); click(51, 9); ok(item('U1'), 'a chip across the gap'); eq(item('U1').y, 11);
    click(51.4, 9); ok(/already|fit/.test(msg()), 'a second one in the same place: ' + msg()); key('Escape');
  });

  await test('Click a hole: every hole joined with it lights up, and it can be explained', async () => {
    B.setMode('select'); click(...hole('b', 30)); eq(all('.b-joined', svg).length, 5, 'a row of five');
    click(...hole('T+', 30)); eq(all('.b-joined', svg).length, 50 + 1, 'the top + rail and the supply terminal; the resistor leads on to another row, it does not join');
    tab('Part'); press('Explain what is happening here'); ok(/\+ of/.test($('.b-explain', root).textContent), $('.b-explain', root).textContent);
  });

  await test('Select, move with the pointer, turn, copy and paste with the wiring, delete, undo, redo', async () => {
    B.setMode('select'); const was = JSON.stringify(item('D1').p);
    click(16.5, 6, part('D1')); eq([...B.sel], ['D1'], 'clicking selects');
    key('Delete'); eq(item('D1'), undefined, 'deleted'); press('Undo'); eq(JSON.stringify(item('D1').p), was, 'undo brings it back'); press('Redo'); eq(item('D1'), undefined, 'redo'); key('z', { ctrlKey: true });
    const x0 = item('U1').x; B.select(['U1']); dragTo([51, 9.6], [55, 9.6], part('U1')); eq(item('U1').x, x0 + 4, 'dragged four holes to the right');
    key('ArrowLeft'); eq(item('U1').x, x0 + 3, 'arrow key'); key('r'); eq(item('U1').r, 2, 'a chip turns by half, because it must stay across the gap');
    B.select(['R1', 'D1', 'W3']); key('c', { ctrlKey: true }); key('v', { ctrlKey: true }); const twin = [...B.sel]; eq(twin.length, 3, 'three pasted'); ok(B.items.length > 10, 'more items');
    settle(50); B.live(true); const leds = B.items.filter(i => i.t === 'led'); ok(leds.every(i => B.b.parts.get(i.id).e.i > 0.002), 'the copy is wired and lit as well');
    press('Group', $('.b-pane:not([hidden])', root)); B.select([twin[0]]); eq(B.sel.size, 3, 'one click selects the group');
    press('Delete', $('.b-edit', root)); eq(B.items.filter(i => i.t === 'led').length, 1, 'the copy is gone'); press('Undo'); eq(B.items.filter(i => i.t === 'led').length, 2, 'and back');
  });

  await test('A wire: drag its end to another hole, and pull a straight piece sideways', async () => {
    fresh('Test: wire'); B.commit([{ id: 'B1', t: 'board', x: 0, y: 0, n: 63 }, { id: 'W1', t: 'wire', color: 'red', p: [hole('a', 5), hole('a', 20)] }]);
    B.setMode('select'); click(10, 4, part('W1')); eq([...B.sel], ['W1']);
    dragTo(hole('a', 20), hole('a', 25), part('W1')); eq(item('W1').p.at(-1), hole('a', 25), 'the end moved');
    const p = item('W1').p; click(14, p[0][1], part('W1')); dragTo([14, p[0][1]], [14, 2.5], part('W1')); ok(item('W1').p.length >= 4, 'a bend: ' + JSON.stringify(item('W1').p));
    eq([item('W1').p[0], item('W1').p.at(-1)], [hole('a', 5), hole('a', 25)], 'its ends stay');
  });

  await test('Switches flip with a click and bounce; buttons work while held; the OR gate passes its check', async () => {
    tab('Guided builds'); const g = all('.b-guide', root)[1]; g.open = true; press('Show the finished circuit', g); B.setRun(false); settle(20); B.live(true);
    const lit = () => B.b.parts.get('D1').e.i > 0.002, flipS = id => $(`[data-id="${id}"] .b-slider`, svg).dispatchEvent(ev('pointerdown', 0, 0));
    ok(!lit(), 'both off: dark'); flipS('S1'); settle(30); ok(item('S1').on && lit(), 'A on: lit'); flipS('S1'); settle(30); ok(!lit(), 'off again: dark');
    flipS('S2'); settle(30); ok(lit(), 'B on: lit'); flipS('S2'); settle(30);
    press('Check my build', g); await sleep(80); ok($('.b-result', g).classList.contains('good'), $('.b-result', g).textContent); ok($('.b-result table', g), 'with its truth table');
    // the latch, with the buttons
    const g3 = all('.b-guide', root)[2]; g3.open = true; press('Show the finished circuit', g3); B.setRun(false); settle(20);
    const cap = id => $(`[data-id="${id}"] .b-cap-key`, svg), hold = (id, ms) => { cap(id).dispatchEvent(ev('pointerdown', 0, 0)); settle(ms); svg.dispatchEvent(ev('pointerup', 0, 0)); settle(ms); };
    hold('P1', 30); ok(B.b.parts.get('D1').e.i > 0.002, 'set: lit after letting go'); hold('P2', 30); ok(B.b.parts.get('D1').e.i < 1e-4, 'reset: dark after letting go');
    press('Check my build', g3); await sleep(150); ok($('.b-result', g3).classList.contains('good'), $('.b-result', g3).textContent);
    B.select(['P1']); tab('Part'); const keep = $('.b-check input', $('.b-pane:not([hidden])', root)); keep.checked = true; keep.dispatchEvent(new Event('change')); settle(30); ok(B.b.parts.get('P1').pos === 1, 'kept pressed');
    keep.checked = false; keep.dispatchEvent(new Event('change')); settle(30); ok(B.b.parts.get('P1').pos === 0, 'let go');
  });

  await test('Hovering a chip shows its pins with their levels; selecting it shows its gates at work', async () => {
    const u = part('U1'); u.dispatchEvent(ev('pointermove', 12, 9)); ok(!$('.b-pinout', root).hidden, 'the pinout appears'); ok(/VCC 14|14 VCC/.test($('.b-pinout', root).textContent), $('.b-pinout', root).textContent.slice(0, 80));
    click(12, 9.5, u); tab('Part'); const gates = all('.b-gatelist li', root); eq(gates.length, 4, 'four gates'); ok(/NOR/.test(gates[0].textContent), gates[0].textContent);
    ok($('a[href*="sn74ls02"]', root), 'datasheet link');
  });

  await test('Probe tool: touch a point, read the level and count the changes', async () => {
    fresh('Test: probe'); B.commit(window.bench.BenchHelp.parse('supply V1 5\nwire V1+ T+3 red\nwire V1- T-3 black\nCLOCK K1 b20 10\nwire a20 T+21 red\nwire a22 T-22 black\n74LS04 U1 f40\nwire a40 T+40 red\nwire j46 B-46 black\nwire T-60 B-60 black'));
    press('Probe'); click(...hole('c', 21)); settle(1000); B.live(true);
    const box = $('.b-probebox', root); ok(box, 'the probe shows a box'); const n = +box.textContent.match(/(\d+) change/)[1]; ok(n >= 18 && n <= 22, `10 swings per second give about 20 changes in a second, got ${n}`);
    click(...hole('j', 40)); settle(10); B.live(true); ok(/FLOATING|HIGH/.test($('.b-probebox', root).textContent), 'an open input: ' + $('.b-probebox', root).textContent);
    click(...hole('T+', 51)); settle(10); B.live(true); ok(/HIGH/.test($('.b-probebox', root).textContent) && /5\.0 V/.test($('.b-probebox', root).textContent), $('.b-probebox', root).textContent);
    press('Away', $('.b-probebox', root)); ok(!$('.b-probebox', root), 'away');
  });

  await test('Meter: volts across an LED, the current through it, a resistance with the supply off', async () => {
    fresh('Test: meter'); B.commit(window.bench.BenchHelp.parse('supply V1 5\nwire V1+ T+3 red\nwire V1- T-3 black\nresistor R1 330 T+15 a15\nled D1 red c15 c18\nwire a18 T-18 black'));
    press('Meter'); const mode = $('select[aria-label="Meter measures"]', root);
    click(...hole('b', 15)); click(...hole('b', 18)); settle(5); B.live(true); const v = parseFloat($('.b-meterval', root).textContent); ok(v > 1.7 && v < 2.1, 'volts across the LED: ' + v);
    // amperes: take out the ground wire and put the meter in its place
    const wire = B.items.find(i => i.t === 'wire' && i.p[0][0] === 17); B.commit(B.items.filter(i => i !== wire)); mode.value = 'amp'; mode.dispatchEvent(new Event('change'));
    click(...hole('b', 18)); click(...hole('T-', 18)); settle(5); B.live(true); const mA = parseFloat($('.b-meterval', root).textContent); ok(mA > 8 && mA < 11, 'current: ' + $('.b-meterval', root).textContent);
    mode.value = 'ohm'; mode.dispatchEvent(new Event('change')); B.commit(B.items.map(i => i.id === 'V1' ? { ...i, on: false } : i)); click(...hole('b', 15)); click(...hole('T+', 16)); settle(5); B.live(true);
    ok(/^330 Ω$/.test($('.b-meterval', root).textContent), 'the resistor: ' + $('.b-meterval', root).textContent); press('Away', $('.b-meterbox', root));
  });

  await test('Damage: an LED without a resistor gets hot, smokes and dies; Replace brings a new one', async () => {
    fresh('Test: damage'); B.commit(window.bench.BenchHelp.parse('supply V1 5\nwire V1+ T+3 red\nwire V1- T-3 black\nled D1 red T+15 T-17'));
    B.setRun(false); for (let k = 0; k < 40 && !B.b.parts.get('D1').dead; k++) settle(500); B.live(true);
    ok(B.b.parts.get('D1').dead, 'dead'); ok(part('D1').classList.contains('dead'), 'drawn dead');
    B.select(['D1']); tab('Part'); press('Explain what is happening here'); ok(/dead/.test($('.b-explain', root).textContent), $('.b-explain', root).textContent);
    press('Replace it, free of charge'); ok(!B.b.parts.get('D1').dead, 'new');
    tab('Part'); press("Why isn't it working?"); const hint = $('.b-why', root).textContent; press("Why isn't it working?"); ok($('.b-why', root).textContent.length > hint.length, 'the cause follows the hint');
    B.select(['V1']); tab('Part'); press('Switch off'); eq(item('V1').on, false, 'the supply switches off'); settle(5); ok(B.b.parts.get('D1').e.i < 1e-6, 'and nothing flows');
  });

  await test('Clock control: run, stop, step, speeds, and bench time on the page', async () => {
    fresh('Test: clock'); B.commit(window.bench.BenchHelp.parse('supply V1 5\nwire V1+ T+3 red\nwire V1- T-3 black\nCLOCK K1 b20 2\nwire a20 T+21 red\nwire a22 T-22 black'));
    B.setRun(false); const t0 = B.b.t; press('Step'); ok(B.b.t > t0, 'step moves to the next change'); ok(/Next change/.test(msg()), msg());
    const speed = $('select[aria-label="Speed of bench time"]', root); speed.value = '1000'; speed.dispatchEvent(new Event('change'));
    press('Run'); const a = B.b.t; await sleep(500); press('Stop'); const ran = (B.b.t - a) / 1e6; ok(ran > 0.05 && ran < 1, `1,000 times slower: ${ran.toFixed(2)} ms of bench time in half a second`);
    speed.value = '1000000'; speed.dispatchEvent(new Event('change')); press('Run'); const c = B.b.t; await sleep(500); press('Stop'); const real = (B.b.t - c) / 1e9; ok(real > 0.25 && real < 0.8, `real time: ${real.toFixed(2)} s in half a second`);
    ok(/Bench time/.test($('.b-time', root).textContent), 'shown');
  });

  await test('Projects: saved by themselves, new, open, rename, export, import, delete', async () => {
    fresh('Test: files A'); B.commit([{ id: 'B1', t: 'board', x: 0, y: 0, n: 30 }]); const a = B.project.id; await sleep(700);
    ok(JSON.parse(localStorage.getItem('bench8.bench.p.' + a)).items.length === 1, 'saved without asking');
    tab('Projects'); press('New empty bench'); ok(B.project.id !== a && B.items.length === 0, 'a new one');
    tab('Projects'); const row = all('.b-projects li', root).find(li => li.textContent.includes('Test: files A')); press('Open', row); eq(B.project.id, a, 'opened again'); eq(B.items.length, 1);
    tab('Projects'); const name = $('input[aria-label="Name of this project"]', root); name.value = 'Test: renamed'; name.dispatchEvent(new Event('change')); ok(B.projects().some(p => p.name === 'Test: renamed'), 'renamed');
    let saved = null; const was = URL.createObjectURL; URL.createObjectURL = blob => { saved = blob; return 'blob:test'; }; press('Export as a file'); URL.createObjectURL = was;
    const text = await (saved.text ? saved.text() : new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsText(saved); })), data = JSON.parse(text); eq([data.format, data.name, data.items.length], ['open-bench', 'Test: renamed', 1], 'the file');
    const input = $('.b-pane input[type="file"]', root), file = new File([JSON.stringify({ ...data, name: 'Test: imported' })], 'x.bench.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new Event('change')); await sleep(100); eq([B.project.name, B.items.length], ['Test: imported', 1], 'imported');
    const bad = new File(['{"items":[{"id":"x\\"><img>","t":"led"}]}'], 'bad.json'); Object.defineProperty(input, 'files', { value: [bad], configurable: true }); input.dispatchEvent(new Event('change')); await sleep(100); ok(/cannot be opened/.test(msg()), 'a bad file is refused: ' + msg());
    for (const p of B.projects().filter(p => p.name.startsWith('Test: '))) { if (B.project.id === p.id) { tab('Projects'); press('New empty bench'); } tab('Projects'); const li = all('.b-projects li', root).find(l => l.textContent.startsWith(p.name + ' ·')); if (!li) continue; press('Delete', li); press('Really delete?', li); }
    ok(!B.projects().some(p => p.name.startsWith('Test: files') || p.name === 'Test: renamed' || p.name === 'Test: imported'), 'deleted');
  });

  await test('Probe workshop: your probe from real parts, and each version on the box of test points', async () => {
    tab('Probe workshop'); const parts = all('.b-guide', $('#bp-probe')); eq(parts.length, 6, 'part 1 and five versions');
    parts[0].open = true; press('Build it on the bench from real parts', parts[0]); ok(B.items.some(i => i.t === 'board') && !B.items.some(i => i.t === 'Probe1'), 'from real parts');
    const lamp = id => B.b.parts.get(id)?.e?.i || 0, red = () => B.items.filter(i => i.t === 'led' && i.color === 'red').map(i => i.id)[0], green = () => B.items.filter(i => i.t === 'led' && i.color === 'green').map(i => i.id)[0];
    B.setRun(false); B.touch('RED', 'high'); steady(300); ok(lamp(red()) > 0.002 && lamp(green()) < 2e-4, 'red wire on HIGH: red lit');
    B.touch('RED', null); B.touch('GREEN', 'low'); steady(300); ok(lamp(green()) > 0.002 && lamp(red()) < 2e-4, 'green wire on LOW: green lit');
    B.touch('GREEN', 'latch'); steady(300); ok(lamp('X1/D1') > 0.002, 'the green wire sets the latch, as predicted');
    // Probe5 touching nothing says FLOATING, on the box drawn on the page
    parts[4].open = true; press('Put it on the bench', parts[4]); B.setRun(false); steady(1500); B.live(true); const glow = $('[data-id="X2"]', svg).querySelectorAll('.b-glow');
    ok(lamp('X2/D4') > 0.0015 && lamp('X2/D1') < 2e-4, 'Probe5 alone: FLOATING'); ok(+glow[3].getAttribute('opacity') > 0, 'the F lamp glows on the page');
    // a question: guess, then try
    parts[3].open = true; const q = $('.predict', parts[3]); press('NOT VALID', q); press('Now try it on the bench', q); await sleep(1500); ok($('.predict', parts[3]).classList.contains('good'), 'the guess is checked'); steady(300); ok(lamp('X2/D3') > 0.0015, 'Probe4 at 1.5 V: NOT VALID is lit');
    tab('Projects'); eq(B.projects().filter(p => p.name.startsWith('Probe workshop')).length, 3, 'one project per version tried, reused when tried again');
  });

  await test('Take a part apart: the probe as real parts on the bench works the same', async () => {
    const st = B.STEPS[2]; B.shopFor(st); B.setRun(false); B.touch('TIP', 'high'); settle(300); const before = B.b.parts.get('X2/D1').e.i;
    B.select(['X2']); tab('Part'); press('Take it apart on the bench'); ok(B.items.some(i => i.t === '74LS04'), 'a 74LS04 lies on the bench'); ok(Math.abs(B.b.parts.get('X2/D1').e.i - before) < 1e-4, 'the part still works');
  });

  await test('Phone size: tap one hole, then the next, to place a wire; two fingers zoom', async () => {
    fresh('Test: phone'); B.commit([{ id: 'B1', t: 'board', x: 0, y: 0, n: 63 }]); B.fit(); press('Wire');
    click(...hole('a', 5), null, { pointerType: 'touch' }); click(...hole('a', 9), null, { pointerType: 'touch' }); ok(item('W1'), 'a wire by two taps');
    B.setMode('select'); const z = B.view.z; svg.dispatchEvent(ev('pointerdown', 10, 5, { pointerId: 7, pointerType: 'touch' })); svg.dispatchEvent(ev('pointerdown', 20, 5, { pointerId: 8, pointerType: 'touch' })); svg.dispatchEvent(ev('pointermove', 25, 5, { pointerId: 8, pointerType: 'touch' }));
    svg.dispatchEvent(ev('pointerup', 25, 5, { pointerId: 8 })); svg.dispatchEvent(ev('pointerup', 10, 5, { pointerId: 7 })); ok(B.view.z > z, 'pinched to zoom in');
    // what can be measured only in a real browser: nothing sticks out of the page
    const r = root.getBoundingClientRect(); if (r.width) { const wide = all('button, select, input', root).filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1); eq(wide.map(e => e.textContent || e.ariaLabel), [], 'controls beyond the right edge'); }
  });

  await test('Speed with 10, 50 and 200 chips: simulation and drawing per frame', async () => {
    // The same circuit as in test-bench.js: each 74LS04 holds two rings of three inverters that swing as fast as the gates allow
    const busy = n => { const items = []; for (let k = 0; k < n; k++) { const board = Math.floor(k / 7), x = 1 + 8 * (k % 7), y = 21 * board, w = (a, b) => items.push({ id: 'W' + (items.length + 1), t: 'wire', p: [a, b] });
      if (k % 7 === 0) { items.push({ id: 'B' + (board + 1), t: 'board', x: 0, y, n: 63 }); if (!board) items.push({ id: 'V1', t: 'supply', x: -6, y: 0, volts: 5, on: true }); w(board ? [62 - 2, y - 3] : [-6, 0], [2, y]); w(board ? [62 - 2, y - 2] : [-6, 3], [2, y + 1]); w([3, y], [3, y + 18]); w([3, y + 1], [3, y + 19]); }
      items.push({ id: 'U' + (k + 1), t: '74LS04', x, y: y + 11, r: 0 }); const rail = c => window.bench.BenchSim.railHole(63, c) ? c : c + 1;
      w([x, y + 4], [rail(x + 1), y]); w([x + 6, y + 15], [rail(x + 5), y + 19]); for (const [a, b] of [[1, 2], [3, 4], [5, 0]]) w([x + a, y + 12], [x + b, y + 13]); for (const [a, b] of [[1, 2], [3, 4], [5, 6]]) w([x + a, y + 6], [x + b, y + 7]); }
      return items; };
    const rows = [];
    for (const n of [10, 50, 200]) {
      fresh('Test: speed ' + n); const t0 = performance.now(); B.commit(busy(n)); const change = performance.now() - t0;
      ok(B.b.chips.length === n && B.b.chips.every(p => p.live), 'all chips have power');
      B.setRun(false); B.b.run(2000); let sim = 0, drawn = 0, frames = 0; const c0 = B.b.changes, b0 = B.b.t, start = performance.now();
      while (performance.now() - start < 1000) { const a = performance.now(); B.b.run(16e6, 12); const m = performance.now(); B.live(false); sim += m - a; drawn += performance.now() - m; frames++; }
      const per = (B.b.changes - c0) / ((sim) / 1000), r0 = performance.now(); B.render(); const full = performance.now() - r0;
      rows.push(`      ${String(n).padStart(3)} chips: a change in the wiring ${change.toFixed(0)} ms (with drawing), a full redraw ${full.toFixed(0)} ms, live drawing per frame ${(drawn / frames).toFixed(1)} ms, ${Math.round(per / 1e4) * 1e4} gate changes per second, bench time ${((B.b.t - b0) / 1e3).toFixed(1)} µs in 1 s`);
    }
    for (const p of B.projects().filter(p => p.name.startsWith('Test: '))) localStorage.removeItem('bench8.bench.p.' + p.id);
    localStorage.setItem('bench8.bench.projects', JSON.stringify(B.projects().filter(p => !p.name.startsWith('Test: '))));
    const left = B.projects(); if (left.length) B.open(left[0].id); else B.newProject('My bench');
    return '\n' + rows.join('\n');
  });

  return out.join('\n') + (out.some(l => l.startsWith('FAIL')) ? '\n\nSome tests failed.' : '\n\nAll passed.');
}
