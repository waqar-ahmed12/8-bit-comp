'use strict';
/* Works the page like a person: real mouse, keys and finger in the installed Edge or Chrome, at laptop and at phone size.
   node test-browser.js         everything, about 10 minutes. Exits with code 1 if anything fails
   node test-browser.js phone   only the tests with this word in their name. "speed" gives the speed table
   Pictures to look at go to the folder "bench-shots" among the temporary files. */
const fs = require('fs'), os = require('os'), path = require('path'), { start } = require('./browser/cdp.js'), { hands, SHOTS } = require('./browser/hand.js'), wanted = require('./probe-expect.js');
const only = (process.argv[2] || '').toLowerCase(), B = 'window.bench.openBench', PHONE = { phone: true }, tests = [], test = (name, how, fn) => { if (name.toLowerCase().includes(only)) tests.push([name, how, fn]); };

/* ---------- Circuits and small helpers ---------- */
const POWER = 'supply V1 5\nwire V1+ T+3 red\nwire V1- T-3 black\n', BOTH = POWER + 'wire T+60 B+60 red\nwire T-61 B-61 black\n';
const LAMP = POWER + 'resistor R1 330 a7 a12\nwire T+7 b7 red\nled D1 red c12 c14\nwire a14 T-15 black\n';                  // from the + rail through R1 and D1 to the − rail
const TICK = BOTH + 'CLOCK K1 g5 1\nwire j5 B+5 red\nwire j7 B-7 black\n74LS04 U1 f20\nwire a20 T+21 red\nwire j26 B-27 black\nwire j6 j20 blue\nresistor R1 330 j21 j30\nled D1 red i30 i32\nwire j32 B-33 black\nwire j22 B-22 black\nwire j24 B-24 black\nwire a21 T-22 black\nwire a23 T-23 black\nwire a25 T-24 black';       // a clock, an inverter, an LED. The five spare inputs are held low: open ones flicker by chance
const line = i => i.p ? i.p.map(q => q.join()).join(' ') : `${i.x},${i.y}${i.r ? ' r' + i.r : ''}`, middle = i => [(i.p[0][0] + i.p.at(-1)[0]) / 2, (i.p[0][1] + i.p.at(-1)[1]) / 2], body = i => [i.x + 3, i.y - 1.5];       // body: the middle of a chip that lies straight
const build = n => `#bp-builds .b-guide:nth-of-type(${n})`, version = n => `#bp-probe .b-guide:nth-of-type(${n})`, POINT = { high: 'high', low: 'low', open: 'floating', air: 'nothing', mid: 'between', fight: 'conflict', slow: 'slow clock', fast: 'fast clock', pulse: 'pulse', latch: 'latch' };
const finished = async (H, n) => { await H.btn('Guided builds'); await H.btn(`${n}. `, build(n)); await H.btn('Show the finished circuit', build(n)); await H.sleep(200); };
const verdict = async (H, n) => { await H.btn('Check my build', build(n)); return H.until(async () => { const t = await H.text(build(n) + ' .b-result'); return t && !t.startsWith('Trying') && t; }, 'the answer of the check'); };
const lit = (H, id) => H.until(async () => await H.lamp(id) > 0.4, id + ' is lit'), dark = (H, id) => H.until(async () => await H.lamp(id) < 0.02, id + ' is dark');

/* ---------- Laptop ---------- */
test('Laptop: an empty bench, the drawer and its search', {}, async ({ btn, items, field, all, seen, text }, { eq, ok }) => {
  eq(await items(), [], 'items'); ok(await seen('.b-empty'), 'the empty bench says so'); await btn('Drawer');
  const entries = '#bp-drawer .b-entries button', full = await all(entries); for (const t of ['Breadboard', 'Supply', '74LS00', '74LS02', '74LS04', '74LS08', '74LS32', '74LS86', 'NE555', 'Resistor', 'LED', 'Capacitor', 'Diode', 'Potentiometer', 'Switch', 'Button', 'Probe6']) ok(full.some(e => e.startsWith(t)), t + ' is in the drawer');
  await field('#bp-drawer input', 'nand'); eq((await all(entries)).map(t => t.split(':')[0]), ['74LS00'], 'search for nand');
  await field('#bp-drawer input', '330'); eq(await all(entries), ['Resistor 330 Ω'], 'search for 330');
  await field('#bp-drawer input', 'xyz'); eq([await all(entries), await text('#bp-drawer .b-drawer')], [[], 'The drawer has nothing with that name yet.'], 'search for nonsense');
  await field('#bp-drawer input', ' '); eq((await all(entries)).length, full.length, 'an empty search shows everything');
});

test('Laptop: build 1 from nothing, click by click', {}, async (H, { eq, ok }) => {
  const { btn, click, items, msg, hole, p } = H; await btn('Drawer'); await btn('Breadboard, 830'); await click([30, 9.5]); await btn('Supply, 5 V'); await click([-8, 5]); await p.key('Escape'); await p.key('f');
  const [bd, V] = await items(); eq([bd.t, bd.n, V.t, V.volts], ['board', 63, 'supply', 5]); const h = n => hole(n).map((v, k) => v + [bd.x, bd.y][k]);
  await btn('Resistor 330'); await click(h('T+15')); eq(await msg(), 'Now click where the other leg goes.'); await click(h('a15'));
  await btn('LED, red'); eq(await msg(), 'LED, red: click where the long leg (+) goes, then the other leg. Esc stops.'); await click(h('c15')); await click(h('c18'));
  await btn('Wire', '.b-tools'); for (const [a, z] of [[[V.x, V.y], 'T+3'], [[V.x, V.y + 3], 'T-3'], [h('a18'), 'T-18']]) { await click(a); await click(h(z)); }
  const got = await items(); eq(got.map(i => i.t), ['board', 'supply', 'resistor', 'led', 'wire', 'wire', 'wire']); eq(got.slice(4).map(i => i.color), ['red', 'black', 'black'], 'supply wires get their colour by themselves');
  await btn('Guided builds'); eq((await verdict(H, 1).catch(async () => { await btn('1. ', build(1)); return verdict(H, 1); })).startsWith('It works.'), true, 'the check'); await lit(H, 'D1'); await H.shot('laptop build 1');
});

// How long an LED is lit and dark, seen on the screen: seconds of bench time between the changes
const watch = async (H, id, changes) => { const out = []; let was = await H.lamp(id) > 0.2, t = null; await H.until(async () => { const on = await H.lamp(id) > 0.2, now = await H.time(); if (on !== was) { if (t !== null) out.push([+was, (now - t) / 1e9]); was = on; t = now; } return out.length >= changes; }, id + ' changes ' + changes + ' times', 15000); return out; };
test('Laptop: the 555 that blinks, built from nothing click by click', {}, async (H, { eq, ok }) => {
  const { btn, click, items, hole, p, text, sleep } = H; await btn('Drawer'); await btn('Breadboard, 830'); await click([30, 9.5]); await btn('Supply, 5 V'); await click([-8, 5]); await p.key('Escape'); await p.key('f');
  const [bd, V] = await items(), h = n => hole(n).map((v, k) => v + [bd.x, bd.y][k]), two = async (name, a, z) => { await btn(name); await click(h(a)); await click(h(z)); };
  await btn('NE555'); await click([bd.x + 10.5, bd.y + 9.5]); const U = (await items()).find(i => i.t === 'NE555'); eq([U.x - bd.x, U.y - bd.y], [9, 11], 'pin 1 is in f10');
  await two('Resistor 10 kΩ', 'T+17', 'b17'); await two('Resistor 68 kΩ', 'c17', 'c22'); await two('Capacitor 10 µF', 'd22', 'd25'); await two('Resistor 330', 'h12', 'h18'); await two('LED, red', 'g18', 'g20'); await p.key('Escape');
  await btn('Wire', '.b-tools'); for (const [a, z] of [[[V.x, V.y], h('T+3')], [[V.x, V.y + 3], h('T-3')], ...[['T+60', 'B+60'], ['T-61', 'B-61'], ['a10', 'T+10'], ['j10', 'B-10'], ['j13', 'B+13'], ['a11', 'a17'], ['b12', 'b22'], ['g11', 'd12'], ['a25', 'T-25'], ['j20', 'B-21']].map(w => w.map(h))]) { await click(a); await click(z); }
  await p.key('Escape'); const t = await watch(H, 'D1', 4); for (const [on, s] of t) ok(s > (on ? 0.49 : 0.42) && s < (on ? 0.61 : 0.55), `${on ? 'lit' : 'dark'} for ${s.toFixed(2)} s`);
  await btn('Guided builds'); await btn('4. ', build(4)); ok((await verdict(H, 4)).startsWith('It works. D1 blinks by itself'), 'the check'); await H.shot('laptop build 4');
  await click([bd.x + 10.5, bd.y + 9.9]); await btn('Part'); const g = await text('.b-gatelist'); ok(g.includes('OUT') && g.includes('DISCH') && g.includes('times'), g); await btn('Explain what is happening here'); ok((await text('.b-explain')).includes('1.7 V for TRIG and 3.3 V for THRES'), 'explained'); await H.shot('laptop 555 inside');
  await click([bd.x + 18.5, bd.y + 6]); await H.field('.b-props input', '33000'); eq((await items()).find(i => i.t === 'resistor' && i.ohm === 33000)?.id, 'R2', 'R2 changed'); await watch(H, 'D1', 1); const quick = (await watch(H, 'D1', 8)).reduce((a, [, s]) => a + s, 0) / 4; ok(quick > 0.48 && quick < 0.58, `twice as fast: one blink in ${quick.toFixed(2)} s, by hand 0.53`);
});
const pulse = async (H, { eq, ok }) => {
  await finished(H, 5); await H.sleep(500); await dark(H, 'D1'); const P = await H.item('P1'), cap = await H.at(P.x + 1, P.y - 1.5);
  for (let k = 0; k < 2; k++) { await H.hold(cap, () => H.sleep(120)); const t = await H.time(); await lit(H, 'D1'); await dark(H, 'D1'); const s = (await H.time() - t) / 1e9; ok(s > 0.75 && s < 1.3, `goes out ${s.toFixed(2)} s after letting go`); }
  await H.shot(`${H.phone ? 'phone' : 'laptop'} build 5`);
};
test('Laptop: the 555 with a pulse button', {}, async (H, t) => {
  await pulse(H, t); await H.btn('Guided builds'); t.ok((await verdict(H, 5)).includes('for 1.1 s'), 'the check');
  const P = await H.item('P1'); await H.click([P.x, P.y - 0.4]); await H.btn('Part'); await H.btn('Keep pressed'); await H.sleep(2500); t.ok(await H.lamp('D1') > 0.4, 'stays lit while the button is kept pressed'); await H.btn('Keep pressed'); await dark(H, 'D1');
});
test('Phone: the 555 with a pulse button', PHONE, pulse);

test('Laptop: what does not fit is refused, with the reason', {}, async (H, { eq }) => {
  const { btn, click, items, msg, put, p } = H; await put('board B1 0 0 63\n74LS00 U1 f10\nresistor R1 330 a40 a45\nled D1 red b45 b47'); const count = async () => (await items()).length, n = await count(); await btn('Drawer');
  await btn('Breadboard, 830'); await click([30, 10]); eq([await count(), await msg()], [n, 'Two breadboards cannot lie on top of each other.']);
  await btn('Resistor 330'); await click('a20'); await click('a20'); eq([await count(), await msg()], [n, 'The two legs need two different holes.']);
  await p.key('Escape'); await btn('74LS02'); await click([12, 9.5]); eq([await count(), await msg()], [n, 'There is already something in that hole. Each hole takes one leg.'], 'a chip on top of another');
  await p.key('Escape'); await p.key('Escape'); await btn('Wire', '.b-tools'); await click('a30'); await click('a30'); eq([await count(), await msg()], [n, 'Stopped.'], 'a wire back into the same hole');
  await click('a45'); eq(await msg(), 'From c45 on B1. Now click where it goes.', 'a full hole gives the next free one of the same five'); await p.key('Escape'); eq(await msg(), 'Stopped.');
});

test('Laptop: a hole shows every hole that is joined with it', {}, async ({ btn, click, put, run, text }, { eq }) => {
  const joined = () => run(() => document.querySelectorAll('.b-joined').length); await put('board B1 0 0 63\nwire a30 a40\nwire b40 T+45 red'); await btn('Part');
  await click('c5'); eq([await joined(), (await text('.b-detail h2')).startsWith('c5')], [5, true], 'a row of five'); await click('h5'); eq(await joined(), 5, 'the row on the other side of the gap');
  await click('B-9'); eq(await joined(), 50, 'a rail'); await click('c30'); eq(await joined(), 5 + 5 + 50, 'two rows and a rail, joined by two wires');
});

test('Laptop: undo takes back the first click of a wire, and names of wires lie on top', {}, async (H, { eq, ok }) => {
  const { btn, click, items, item, p, ctrl, run } = H; await finished(H, 2); const n = (await items()).length, wires = async () => (await items()).filter(i => i.t === 'wire').length, w = await wires();
  await p.key('w'); await click('c40'); await click('c45'); eq(await wires(), w + 1);
  await click('c50'); await ctrl('z'); eq([await wires(), await run(() => document.querySelectorAll('.b-over .b-first').length)], [w + 1, 0], 'only the first click goes');
  await click('c50'); await btn('Undo'); eq(await wires(), w + 1, 'the button as well'); await ctrl('z'); eq((await items()).length, n, 'then the whole wire'); await ctrl('y'); eq(await wires(), w + 1);
  const id = (await items()).at(-1).id; await run(`(() => { const b = ${B}; b.commit(b.items.map(i => i.id === '${id}' ? { ...i, text: 'clock' } : i)); })()`);
  const name = () => run(() => { const e = [...document.querySelectorAll('.b-names .b-name')]; return e.map(t => t.textContent); }); eq(await name(), ['clock']); eq((await item(id)).text, 'clock');
  await run(`${B}.undo()`); eq(await name(), [], 'the name goes with undo');
});

test('Laptop: select, move, turn, copy, group, delete, undo and redo', {}, async (H, { eq, ok }) => {
  const { btn, click, drag, items, item, sel, msg, p, ctrl, lamp } = H; await finished(H, 2); const all = await items(), wires = async () => (await items()).filter(i => i.t === 'wire').map(line).join(), at = async id => line(await item(id)), was = await wires(), U = await item('U1'), u = line(U), bd = line(await item('B1'));
  await click(body(U)); eq(await sel(), ['U1']); await drag(body(U), [U.x + 9, U.y - 1.5]); eq([await at('U1'), await wires() === was], [`${U.x + 6},${U.y}`, true], 'a chip pulled out leaves its wires'); await ctrl('z'); eq(await at('U1'), u, 'undo');
  await p.key('ArrowRight'); eq(await at('U1'), `${U.x + 1},${U.y}`, 'arrow key'); await btn('Undo'); eq(await at('U1'), u); await btn('Redo'); eq(await at('U1'), `${U.x + 1},${U.y}`); await ctrl('z');
  await p.key('Escape'); await drag([-0.7, 10], [3.3, 14]); eq([await at('B1'), await at('U1')], ['4,4', `${U.x + 4},${U.y + 4}`], 'a board takes its parts along'); await ctrl('z'); eq([await at('B1'), await wires()], [bd, was]);
  // a copy of everything works on its own
  await ctrl('a'); eq((await sel()).length, all.length); await ctrl('d'); const both = await items(), S2 = both.filter(i => i.t === 'switch').slice(-2), D2 = both.filter(i => i.t === 'led').at(-1); eq(both.length, 2 * all.length); await p.key('Escape'); await p.key('f');
  await click([S2[0].x + 1, S2[0].y]); await lit(H, D2.id); ok(await lamp('D1') < 0.02, 'the first LED stays dark'); await H.shot('laptop two copies'); await ctrl('z'); eq((await items()).length, all.length); await p.key('f');
  // an area, a group
  const [A, Z] = [await item('S1'), await item('S2')]; await p.key('Escape'); await drag([A.x - 0.9, A.y - 1.4], [Z.x + 2.9, Z.y + 1.4], { modifiers: 8 }); eq((await sel()).filter(id => id[0] === 'S'), ['S1', 'S2'], 'Shift and drag'); await btn('Group', '.b-detail'); await p.key('Escape'); await click([A.x + 1, A.y]); eq((await sel()).filter(id => id[0] === 'S'), ['S1', 'S2'], 'one click selects the group');
  await btn('Ungroup', '.b-detail'); await p.key('Escape'); await click([A.x + 1, A.y]); eq(await sel(), ['S1']);
  await btn('Delete', '.b-tools'); ok(!await item('S1'), 'deleted'); await ctrl('z'); ok(await item('S1'), 'Ctrl+Z right after a button'); await ctrl('y'); ok(!await item('S1'), 'Ctrl+Y'); await p.key('z', { modifiers: 10 }); await ctrl('z'); ok(await item('S1'));
  // turning: a chip fits across the gap only straight or upside down
  await click(body(U)); await p.key('r'); eq((await item('U1')).r || 0, 2, 'R'); await ctrl('z'); eq(await at('U1'), u); await p.key('Escape'); await p.key('r'); eq(await msg(), 'Select something to turn.');
});

test('Laptop: a chip is turned while placing, and lands in the nearest holes', {}, async ({ btn, click, items, msg, put, p, at }, { eq }) => {
  await put('board B1 0 0 63'); await btn('Drawer');
  for (const [x, y, row, where] of [[8, 9.5, 11, 'on the gap'], [18, 8.4, 11, 'a little above it'], [28, 10.6, 11, 'a little below it'], [38, 5.6, 7, 'on rows a to d: it lies there, wrong as that is']]) { await btn('74LS00'); await click([x, y]); const U = (await items()).at(-1); eq([U.t, U.y], ['74LS00', row], where); }
  await btn('74LS08'); await p.move(...await at(50, 9.5)); await p.key('r'); eq(await msg(), 'Turned. Click where it goes.'); await click([50, 9.5]); const U = (await items()).at(-1); eq([U.t, U.r], ['74LS08', 2]);
});

test('Laptop: wires, their ends and their bends', {}, async (H, { eq, ok }) => {
  const { btn, click, drag, items, item, sel, msg, p, put, ctrl, pick, hole } = H, last = async () => (await items()).at(-1); await put('board B1 0 0 63'); await btn('Wire', '.b-tools');
  await click('i3'); eq(await msg(), 'From i3 on B1. Now click where it goes.'); await click('i9'); eq(line(await last()), '2,14 8,14', 'a straight wire'); await pick('Wire colour', 'purple'); await click('c3'); await click('c9'); eq((await last()).color, 'purple'); await pick('Wire colour', '');
  await click('c20'); await click([13, 1]); const gap = await last(); ok(['12,1', '14,1'].includes(gap.p.at(-1).join()), 'the gap of a rail has no hole: the end goes into a neighbour, got ' + line(gap)); await click('a50'); await click([60, 26]); eq((await last()).p.at(-1), [60, 26], 'an end may lie on the table');
  await p.key('Escape'); const w = (await items())[1]; await click(middle(w)); eq(await sel(), [w.id]); await drag(w.p.at(-1), 'i15'); eq((await item(w.id)).p.at(-1), hole('i15'), 'one end in another hole'); await ctrl('z'); eq(line(await item(w.id)), line(w));
  await drag(middle(w), [middle(w)[0], 12]); const bent = await item(w.id); eq([bent.p[0], bent.p.at(-1), bent.p.some(q => q[1] === 12)], [w.p[0], w.p.at(-1), true], 'bent up by two, ends as before'); await ctrl('z'); eq(line(await item(w.id)), line(w));
  // wires that cross a board are laid straight, with corners of 90 degrees
  await btn('Wire', '.b-tools'); await click('j30'); await click('a42'); const far = await last(); ok(far.p.every((q, k) => !k || q[0] === far.p[k - 1][0] || q[1] === far.p[k - 1][1]), 'corners are square: ' + line(far));
});

test('Laptop: a held button, a knob, numbers with limits, a label, the supply', {}, async (H, { eq, ok, near }) => {
  const { btn, click, hold, at, items, item, msg, p, put, ctrl, field, text, lamp, keys, box } = H; await put(POWER + 'button K1 b5\nwire T+5 a5 red\nresistor R1 330 c7 c12\nled D1 red d12 d14\nwire a14 T-15 black\npot P1 1000 b30 0.5\nwire a30 T-31 black\nwire a32 T+33 red\nresistor R2 330 c31 c36\nled D2 green d36 d38\nwire a38 T-39 black');
  const K = await item('K1'), cap = await at(K.x + 1, K.y - 1.5); await dark(H, 'D1'); await hold(cap, () => lit(H, 'D1')); await dark(H, 'D1'); await btn('Part'); await btn('Keep pressed'); await lit(H, 'D1'); await btn('Keep pressed'); await dark(H, 'D1');
  // the knob: at the ground end the LED is dark, at the 5 V end it is bright
  const P = await item('P1'); await click([P.x + 0.2, P.y]); const s = await box('.b-detail input[type=range]'), y = (s.top + s.bottom) / 2, to = f => [s.left + 8 + (s.right - s.left - 16) * f, y]; await p.drag(to(0.5), to(0)); await dark(H, 'D2'); await p.drag(to(0), to(1)); await lit(H, 'D2'); near((await item('P1')).turn, 0.98, 1, 'knob'); await p.key('ArrowLeft'); near((await item('P1')).turn, 0.96, 0.995, 'arrow key on the knob');
  // a number that cannot be is put back
  await p.key('Escape'); await click(middle(await item('R1'))); const ohms = '.b-detail input[type=number]'; await field(ohms, '1000'); eq((await item('R1')).ohm, 1000); for (const bad of ['0', '-5', '1e9']) { await field(ohms, bad); eq([(await item('R1')).ohm, (await msg()).startsWith('Ohms: please choose a number from')], [1000, true], bad); } await ctrl('z'); eq((await item('R1')).ohm, 330, 'Ctrl+Z in the field');
  await btn('Drawer'); await btn('Label'); await click([12, 24]); await keys('Push me'); await p.key('Enter'); eq((await items()).at(-1).text, 'Push me', 'a label is typed at once');
  // the supply off: everything dark
  await p.key('Escape'); const V = await item('V1'); await p.key('Escape'); await click([V.x - 4, V.y + 1.5]); await btn('Switch off'); await dark(H, 'D2'); eq(await text('.b-screen'), 'off'); await btn('Switch on'); await lit(H, 'D2');
});

test('Laptop: guided builds say yes to what works and no to what does not', {}, async (H, { eq, ok }) => {
  const { btn, run, items } = H, change = f => run(`(() => { const b = ${B}; b.commit((${f})(b.items)); })()`); await btn('Guided builds');
  for (const n of [1, 2, 3]) {
    await btn(`${n}. `, build(n)); await btn('Start on an empty bench', build(n)); eq((await items()).length, 0); ok((await verdict(H, n)).startsWith('Not yet. There is no '), `${n}: an empty bench`);
    await btn('Show the finished circuit', build(n)); ok((await verdict(H, n)).startsWith('It works. '), `${n}: the finished circuit`);
    await change(l => l.map(i => i.t === 'led' ? { ...i, p: [i.p[1], i.p[0]] } : i)); ok((await verdict(H, n)).startsWith('Not yet. '), `${n}: the LED the wrong way round`);
    await H.ctrl('z'); ok((await verdict(H, n)).startsWith('It works. '), `${n}: put right again`); await change(l => l.filter(i => i !== l.filter(w => w.t === 'wire').at(-1))); ok((await verdict(H, n)).startsWith('Not yet. '), `${n}: one wire missing`); await btn(`${n}. `, build(n));
  }
});

test('Laptop: the latch remembers, pressed by hand', {}, async (H, { ok }) => {
  await finished(H, 3); const { item, at, hold, sleep } = H, cap = async id => { const k = await item(id); return at(k.x + 1, k.y - 1.5); };
  for (let k = 0; k < 2; k++) { await hold(await cap('P1'), () => sleep(120)); await lit(H, 'D1'); await sleep(400); ok(await H.lamp('D1') > 0.4, 'still lit after letting go'); await hold(await cap('P2'), () => sleep(120)); await dark(H, 'D1'); await sleep(400); ok(await H.lamp('D1') < 0.02, 'still dark after letting go'); }
});

test('Laptop: pinout and the gates inside, live', {}, async (H, { eq, ok }) => {
  const { btn, click, item, all, seen, text, p, at, until, run } = H; await finished(H, 2); await btn('Part'); const U = await item('U1'), S1 = await item('S1');
  await p.move(...await at(...body(U))); await until(() => seen('.b-pinout'), 'the pinout'); eq((await run(() => [...document.querySelectorAll('.b-pinout svg text')].map(t => t.textContent))).filter(t => /\d/.test(t) && !t.startsWith('74')).sort((a, b) => a.match(/\b\d+\b/)[0] - b.match(/\b\d+\b/)[0] || 0).length, 14, 'names of 14 pins'); await H.shot('laptop pinout');
  await click(body(U)); const gate = async () => (await all('.b-gatelist li'))[0]; eq(await gate(), '1A low1B low → OR → 1Y low'); await click([S1.x + 1, S1.y]); await click(body(U)); await until(async () => await gate() === '1A high1B low → OR → 1Y high', 'the gate follows the switch, it shows ' + await gate());
  await btn('Explain what is happening here'); ok((await text('.b-explain')).includes('OR'), 'explain'); await p.move(...await at(50, 25)); ok(!await seen('.b-pinout'), 'the pinout goes away');
  await H.fresh('Clock'); await H.put(TICK); await click(body(await item('U1'))); await until(async () => await gate() === '1A low → NOT → 1Y high', 'the list goes along with a clock'); await until(async () => await gate() === '1A high → NOT → 1Y low', 'and back');
});

test('Laptop: the probe reads, and goes away 20 times of 20', {}, async (H, { eq, ok }) => {
  const { btn, click, put, sleep, seen, text } = H; await put(LAMP + '74LS00 U1 f20\nwire a20 T+21 red\nwire T-27 e26 black\nwire f22 f30 blue'); await btn('Probe', '.b-tools');
  const read = async q => { await click(q); await sleep(260); return [await text('.b-probeword'), await text('.b-probebox')]; };
  eq((await read('b7'))[0], 'HIGH', '5 V'); eq((await read('b14'))[0], 'LOW', 'ground'); eq((await read('a50'))[0], 'NOTHING HERE', 'an empty hole'); eq((await read([40, 27]))[0], 'NOTHING HERE', 'the table');
  let gone = 0; for (let k = 0; k < 20; k++) { await click('b12'); await sleep(20 + 11 * k); await btn('Away', '.b-probebox'); if (!await seen('.b-probebox')) gone++; } eq(gone, 20, 'Away');
});

test('Laptop: the meter measures volts, amperes and ohms', {}, async (H, { near, ok, eq }) => {
  const { btn, click, put, sleep, text, pick, seen, all } = H, value = async () => { await sleep(350); ok(await seen('.b-meterbox'), 'the meter shows something'); return text('.b-meterbox'); }, number = t => parseFloat(t.match(/−?-?[\d.]+(?= ?(V|mV|mA|A|Ω|kΩ))/)[0].replace('−', '-'));
  // 5 V, 330 ohm and a red LED (1.78 V behind 12 ohm) give 5 − 1.78 = 3.22 V over 342 ohm, so 9.4 mA, and 1.78 + 0.0094 × 12 = 1.89 V across the LED
  await put(LAMP); await btn('Meter', '.b-tools'); await click('d12'); ok((await text('.b-meterbox')).includes('The black lead is missing')); await click('d14'); near(number(await value()), 1.88, 1.9, 'volts across the LED');
  // half an ohm across the LED takes its current: 5 V over 330.5 ohm
  await pick('Meter measures', 'amp'); near(number(await value()), 15.0, 15.2, 'milliamperes past the LED'); await dark(H, 'D1'); await H.shot('laptop meter'); await btn('Away', '.b-meterbox'); await lit(H, 'D1');
  // ohms on a resistor that hangs on nothing
  await H.fresh('Ohms'); await put('board B1 0 0 63\nresistor R1 4700 a7 a12'); await btn('Meter', '.b-tools'); await pick('Meter measures', 'ohm'); await click('b7'); await click('b12'); const t = await value(); ok(/4[.,]7\d* kΩ|4,?700 Ω/.test(t), 'a resistor of 4.7 kΩ, it shows ' + t); eq((await all('.b-meterbox button')).length, 1); await H.p.key('Escape'); await btn('Away', '.b-meterbox'); ok(!await seen('.b-meterbox'));
});

test('Laptop: an LED without a resistor smokes and dies, is replaced, and lives when damage is off', {}, async (H, { eq, ok }) => {
  const { btn, click, put, until, cls, msg, sleep, text, seen } = H; await put(POWER + 'wire T+7 a7 red\nled D1 red c7 c9\nwire a9 T-9 black');
  await until(() => seen('[data-id="D1"] .b-smoke'), 'smoke', 3000); ok(!(await cls('D1')).includes('dead'), 'smoke comes first'); await until(async () => (await cls('D1')).includes('dead'), 'death', 6000); eq(await msg(), 'D1 has died of heat. Select it to see why, and replace it.'); await H.shot('laptop dead LED');
  await click([7, 6.4]); ok((await text('.b-detail')).includes('D1 is dead. It got too hot.')); await btn('Damage', '.b-clock'); eq(await msg(), 'Damage is off: parts get hot, but nothing dies.'); await btn('Replace it'); await sleep(2500); ok(!(await cls('D1')).includes('dead'), 'alive with damage off'); ok(!await seen('.b-bad'));
  await btn('Damage', '.b-clock'); await until(async () => (await cls('D1')).includes('dead'), 'dead again with damage on', 6000);
});

test('Laptop: a hint first, the cause only when asked again', {}, async (H, { eq, ok }) => {
  const { btn, put, text, sel, all, run } = H; await btn('Part'); await btn("Why isn't it working?"); ok((await text('.b-why')).startsWith('The bench has no parts yet.'), 'empty bench');
  await put(LAMP.replace('c12 c14', 'c14 c12')); await btn("Why isn't it working?"); const hint = await text('.b-hint'); ok(!/D1/.test(hint), 'the hint does not name the part: ' + hint); eq(await all('.b-why .b-ref'), []);
  await btn("Why isn't it working?"); eq((await all('.b-why .b-ref'))[0], 'D1', 'the cause names it'); ok(await run(() => document.querySelector('[data-id="D1"]').classList.contains('flag')), 'and marks it on the bench'); await btn('D1', '.b-why'); eq(await sel(), ['D1']);
  await finished(H, 2); await btn('Part'); await btn("Why isn't it working?"); ok((await text('.b-why')).startsWith('I find nothing wrong.'), 'a healthy circuit');
});

test('Laptop: stop, step and the speeds of bench time', {}, async (H, { eq, ok, near }) => {
  const { btn, put, p, click, msg, time, pick, sleep, run, text } = H; await put(TICK);
  let turns = 0, was = null; for (let k = 0; k < 60; k++) { const on = await H.lamp('D1') > 0.3; if (was !== null && on !== was) turns++; was = on; await sleep(50); } near(turns, 5, 8, 'one swing per second is two changes per second');
  await btn('Stop'); const t = await time(); await sleep(300); eq(await time(), t, 'time stands still'); const seen = new Set(); for (let k = 0; k < 4; k++) { await btn('Step'); seen.add((await msg()).match(/[A-Z]\d/)?.[0]); } eq([...seen].sort(), ['K1', 'U1'], 'steps go from the clock to the inverter and back');
  await click([45, 27]); await p.key(' '); ok(await run(`${B}.running`), 'the space bar');
  for (const v of await run(() => [...document.querySelectorAll('[aria-label="Speed of bench time"] option')].map(o => +o.value))) { await pick('Speed of bench time', String(v)); await sleep(200); const [a, m] = await run(`[${B}.b.t, performance.now()]`); await sleep(900); const [z, n] = await run(`[${B}.b.t, performance.now()]`); near((z - a) / (n - m) / v, 0.9, 1.1, `speed ${v}`); }
  eq(await text('.b-slow'), '', 'no warning');
  // one long pause of the page, such as a check or another tab, is not a slow computer
  await pick('Speed of bench time', '1000000'); for (const ms of [500, 3000]) { const said = await run(async ms => { const all = new Set(), t = performance.now(); while (performance.now() - t < ms); for (let k = 0; k < 40; k++) { await new Promise(requestAnimationFrame); all.add(document.querySelector('.b-slow').textContent); } return [...all]; }, ms); eq(said, [''], `after a pause of ${ms} ms`); }
});

test('Laptop: projects are kept, copied, opened and deleted', {}, async (H, { eq, ok }) => {
  const { btn, put, field, items, text, msg, p, browser, sleep, run } = H, name = t => field('#bp-files input[type=text]', t), names = () => run(() => [...document.querySelectorAll('.b-projects li span')].map(s => s.firstChild.textContent)), ids = async () => (await items()).map(i => i.id + ' ' + line(i)).join();
  await put(LAMP); await btn('Projects'); await name('First'); const first = await ids(); await btn('New empty bench'); await put('board B1 0 0 30'); await name('Second'); const second = await ids(); await btn('Save a copy'); eq(await names(), ['Second (copy)', 'Second', 'First']);
  await btn('Open', '.b-projects li:nth-child(3)'); eq([await text('.b-proj'), await ids()], ['First', first], 'the first project is as it was'); await sleep(900); await p.go(browser.url + '#bench'); eq([await text('.b-proj'), await ids()], ['First', first], 'the same after closing and opening the page');
  await btn('Projects'); await btn('Delete', '.b-projects li.now'); ok((await names()).includes('First'), 'one click does not delete'); await btn('Really delete?', '.b-projects li.now'); eq(await msg(), '"First" is deleted.'); await sleep(900); eq((await names()).sort(), ['Second', 'Second (copy)']); eq(await ids(), second, 'another project is open');
  await p.go(browser.url + '#bench'); await btn('Projects'); eq((await names()).sort(), ['Second', 'Second (copy)'], 'and it stays deleted');
});

test('Laptop: files go out and come in, and bad ones change nothing', {}, async (H, { eq, ok }) => {
  const { btn, put, items, text, msg, p, sleep, run, until } = H, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-files-')), ids = async () => (await items()).map(i => i.id + ' ' + line(i)).join(); await put(LAMP); const was = await ids(); await btn('Projects');
  const load = async (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); const { root } = await p.send('DOM.getDocument'), { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#bp-files input[type=file]' }); await p.send('DOM.setFileInputFiles', { nodeId, files: [f] }); await sleep(250); return msg(); };
  try {
    await p.send('DOM.enable'); await p.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir }); await btn('Export as a file'); const file = await until(() => fs.readdirSync(dir).find(f => f.endsWith('.json')), 'the exported file'); await sleep(300); const out = fs.readFileSync(path.join(dir, file), 'utf8');
    await btn('New empty bench'); ok((await load('back.json', out)).startsWith('Opened "'), 'what was exported comes back'); eq(await ids(), was, 'and is the same circuit'); const open = await text('.b-proj');
    for (const [what, data] of [['no JSON', 'hello'], ['null', 'null'], ['other JSON', '{"a":1}'], ['an unknown part', '{"items":[{"id":"Z1","t":"warp","x":0,"y":0}]}'], ['a wrong position', '{"items":[{"id":"V1","t":"supply","x":"a","y":0}]}'], ['two parts with one name', '{"items":[{"id":"V1","t":"supply","x":0,"y":0},{"id":"V1","t":"supply","x":30,"y":30}]}']]) eq([(await load('bad.json', data)).startsWith('This file cannot be opened. '), await text('.b-proj'), await ids()], [true, open, was], what);
    await load('html.json', JSON.stringify({ name: '<img src=x onerror="window.bad=1">', items: [{ id: 'T1', t: 'label', x: 0, y: 0, text: '<img src=x onerror="window.bad=1">' }] })); await sleep(200); ok(!await run(() => window.bad || document.querySelector('#v-bench img')), 'HTML in a file stays text');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Laptop: a broken project is left alone, and a browser that keeps nothing says so', {}, async (H, { eq, ok }) => {
  const { btn, put, items, text, msg, p, sleep, run, field, browser } = H; await put(LAMP); await btn('Projects'); await field('#bp-files input[type=text]', 'Good'); await btn('New empty bench'); await sleep(900); const broken = '{"items":[{"id":"V1","t":"supply","x"';
  const id = await run(broken => { const q = JSON.parse(localStorage['bench8.bench.projects']).find(p => p.name === 'Good').id; localStorage['bench8.bench.p.' + q] = broken; return q; }, broken); await btn('Open', '.b-projects li:nth-child(2)'); ok((await msg()).startsWith('"Good" cannot be opened.'), await msg()); await sleep(900); eq(await run(id => localStorage['bench8.bench.p.' + id], id), broken, 'its data');
  const { identifier } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });" });
  try { await p.go(browser.url + '#bench'); ok((await msg()).startsWith('This browser does not keep your benches.'), 'the warning: ' + await msg()); await put(LAMP); await btn('Projects'); await btn('New empty bench'); eq(await items(), []); await btn('Open', '.b-projects li:nth-child(2)'); eq((await items()).length, 8, 'kept until the page is closed'); } finally { await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
});

for (const [name, size] of [['Laptop', {}], ['Phone', PHONE]]) test(name + ': a circuit is saved as a block and used again in another project', size, async (H, { eq, ok }) => {
  const { btn, items, text, msg, p, browser, sleep, run, field, click, item, lamp } = H, NAME = '.b-mine input', names = () => run(() => [...document.querySelectorAll('.b-mine li span')].map(s => s.firstChild.textContent)), G = '#bp-builds .b-guide:nth-of-type(4)';
  await btn('Guided builds'); await btn('4. 555 timer that blinks by itself', G); await btn('Show the finished circuit', G); const all = (await items()).length;
  await btn('Drawer'); await btn('Save as a block', '.b-mine'); eq(await msg(), 'Give the block a name first, for example timer.'); eq(await names(), []);
  if (size === PHONE) { await H.on(NAME); await p.send('Input.insertText', { text: 'timer' }); await btn('Save as a block', '.b-mine'); await H.shot('block phone saved'); } else {
    const B = await item('B1'); await click([B.x + 45, B.y + 9]); await btn('Part'); eq(await text('#bp-part h2'), 'B1: breadboard'); await btn('Save as a block', '#bp-part'); eq(await run(() => document.activeElement.placeholder), 'Name, for example timer', 'you can type at once'); await p.send('Input.insertText', { text: 'timer' }); await p.key('Enter');
  }
  const whole = size === PHONE, n = whole ? all : all - 3; eq(await msg(), `"timer" is saved: ${n} parts and wires. You find it in the drawer, in every project.`); eq(await names(), ['timer']);
  await btn('Projects'); await btn('New empty bench'); await sleep(800); await p.go(browser.url + '#bench'); await btn('Drawer'); eq([(await items()).length, await names()], [0, ['timer']], 'a new project after opening the page again: the block is there');
  await btn('Put on the bench', '.b-mine'); eq((await items()).length, n); ok((await msg()).endsWith(whole ? 'It brought its own supply.' : 'It has no supply of its own: wire its rails to yours.'), await msg()); await btn('Put on the bench', '.b-mine'); eq((await items()).length, 2 * n, 'twice'); eq(new Set((await items()).map(i => i.id)).size, 2 * n);
  if (whole) { const seen = new Set(); for (let k = 0; k < 40; k++) { seen.add(await lamp('D2') > 0.3); await sleep(50); } eq(seen.size, 2, 'the second copy blinks'); }
  await H.shot('block ' + name.toLowerCase()); await btn('Drawer'); await field(NAME, 'timer'); eq(await names(), ['timer', 'timer (2)'], 'the same name does not replace the first'); eq(await run(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing sticks out');
  await btn('Delete', '.b-mine li:nth-child(2)'); eq((await names()).length, 2, 'one click does not delete'); await btn('Really delete?', '.b-mine li:nth-child(2)'); eq(await names(), ['timer']); eq((await items()).length, 2 * n, 'the copies stay');
  await run(() => localStorage.setItem('bench8.bench.blocks', '[{"name":"bad","items":[{"id":"Q1","t":"nonsense"}]},7]')); await p.go(browser.url + '#bench'); await btn('Drawer'); await btn('Put on the bench', '.b-mine'); ok((await msg()).startsWith('"bad" cannot be used.'), 'a damaged block says so'); eq((await items()).length, 2 * n);
});
test('Laptop: zoom, look around, and back from another page', {}, async (H, { eq, ok, near }) => {
  const { btn, put, p, at, view, drag, sleep, run, time } = H; await put(LAMP); const c = await at(20, 5), start = await view(); await p.wheel(...c, -120); await sleep(120); const now = await at(20, 5); ok((await view())[2] > start[2], 'the wheel zooms'); near(Math.hypot(now[0] - c[0], now[1] - c[1]), 0, 1.5, 'the point under the pointer stays, in pixels');
  for (let k = 0; k < 40; k++) await p.wheel(...c, 240); await sleep(120); near((await view())[2], 1.9, 2.1, 'smallest'); for (let k = 0; k < 80; k++) await p.wheel(...c, -240); await sleep(120); near((await view())[2], 59, 61, 'largest'); await btn('Fit'); eq(await view(), start, 'Fit');
  await drag([45, 27], [35, 22]); const [x, y] = await view(); near(x - start[0], 9.5, 10.5, 'pulling the table, sideways'); near(y - start[1], 4.5, 5.5, 'and up'); await p.key('f'); eq(await view(), start, 'key F');
  await p.key('+'); const kept = await view(); await btn('Stop'); await btn('Notes', 'nav'); await sleep(200); await btn('Bench', 'nav'); await sleep(200); eq([await view(), await run(`${B}.running`)], [kept, false], 'as it was left'); await btn('Run'); await btn('Computer', 'nav'); await sleep(200); const t = await time(); await sleep(300); eq(await time(), t, 'time stands while another page is shown'); await btn('Bench', 'nav'); await sleep(300); ok(await time() > t, 'and goes on');
});

/* ---------- The probe workshop ---------- */
// How bright the lamps on the screen are over some time. The page itself watches: pictures from outside would miss a flash
const watchLamps = (H, box, ms) => H.run((box, ms) => new Promise(done => { const at = () => box ? [...document.querySelectorAll('[data-id="X2"] .b-on')].map(e => +e.getAttribute('opacity')) : ['red', 'green'].map(c => +([...document.querySelectorAll('.k-led')].find(g => window.bench.openBench.items.find(i => i.id === g.dataset.id).color === c).querySelector('.b-on').getAttribute('opacity'))), out = at().map(() => []), t0 = performance.now(), look = () => { at().forEach((v, k) => out[k].push(v)); performance.now() - t0 < ms ? requestAnimationFrame(look) : done(out); }; look(); }), box, ms);
// The eye sees small currents better than in proportion, and the page draws them so. Back to milliamperes, up to the 10 where it is as bright as can be
const mA = seen => 10 * seen ** (1 / 0.45), press = async (H, key, ms) => H.hold(await H.run(key => { const r = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, key), () => H.sleep(ms));

test('Workshop: every version shows at every point what was written down before', {}, async (H, { eq }) => {
  const { btn, sleep } = H, wrong = [], points = Object.keys(POINT); await btn('Probe workshop');
  for (let n = 1; n <= 6; n++) {
    const v = 'Probe' + n, full = [], head = n === 1 ? 'Part 1.' : `Version ${n}:`; await btn(head, version(n)); await btn(n === 1 ? 'Build it on the bench' : 'Put it on the bench', version(n));
    for (const [k, point] of points.entries()) {
      const lamps = []; for (const w of n === 1 ? [0, 1] : [0]) {                                             // version 1 has two wires: each is tried on its own
        if (n === 1) await btn('nothing', version(1), 1 - w); await btn(POINT[point], version(n), w); await sleep(700); if (n === 6) { await press(H, 'X2/P1', 60); await sleep(point === 'pulse' ? 1100 : 500); }
        const seen = await watchLamps(H, n > 1, ['slow', 'pulse'].includes(point) ? 2300 : 400); lamps.push(...n === 1 ? [seen[w]] : seen);
      }
      const got = lamps.map((l, i) => { if (point === 'open' || point === 'air') l = [l.toSorted((a, b) => a - b)[l.length >> 1]];      // a loose tip picks up noise, so a lamp may flash there for a moment: its usual level counts
        const [lo, hi] = [mA(Math.min(...l)), mA(Math.max(...l))]; if (point === 'high' || point === 'low') full[i] = Math.max(full[i] || 0, hi); return lo < 0.2 && hi > 2.2 ? 'b' : hi < 0.2 ? '0' : point === 'fast' && lo > 0.35 * full[i] && hi < 0.65 * full[i] ? 'h' : lo > 2.2 ? '1' : lo > 0.2 && hi < 2.2 ? 'w' : '?'; }).join('');
      if (got !== wanted.lamps[v][k]) wrong.push(`${v} on ${POINT[point]}: got ${got}, wanted ${wanted.lamps[v][k]}`);
    }
    await btn(head, version(n)); if (n === 1 || n === 6) await H.shot('workshop version ' + n);
  }
  eq(wrong, [], '60 readings:');
});

test('Workshop: the questions, their answers and the own additions', {}, async (H, { eq, ok }) => {
  const { btn, run, until, text, items, item, click, msg, p, browser, sleep, sel } = H, steps = await run(`${B}.STEPS.map(s => s.asks.map(a => [a.options, a.right, a.try.at(-1)]))`); await btn('Probe workshop'); let n = 0;
  for (const [i, asks] of steps.entries()) {
    const G = version(i + 1), head = i ? `Version ${i + 1}:` : 'Part 1.'; await btn(head, G);
    for (const [k, [options, right, [wire, point]]] of asks.entries()) {
      const nth = await run((g, k) => { const e = document.querySelectorAll(g + ' .predict')[k]; return [...e.parentElement.children].filter(c => c.tagName === e.tagName).indexOf(e) + 1; }, G, k), Q = `${G} .predict:nth-of-type(${nth})`, guess = k % 2 ? (right + 1) % options.length : right;
      await btn(options[guess], Q); await btn('Now try it', Q); const said = await until(() => text(Q + ' .verdict'), 'the answer', 12000); eq(said.startsWith('You predicted it.'), guess === right, `the verdict on a ${guess === right ? 'right' : 'wrong'} guess: ${said.slice(0, 40)}`);
      const pressed = await run(g => [...document.querySelectorAll(g + ' .b-touch [aria-pressed=true]')].map(b => b.textContent), G); ok(pressed.includes(POINT[point === null ? 'air' : point]), `after question ${i + 1}.${k + 1} the ${wire} wire is still at ${point}, pressed: ${pressed}`); n++;
    }
    if (i < 5) await btn(head, G);
  }
  // an own label stays when the wire touches another point, and when the page is opened again
  await btn('Drawer'); await btn('Label'); await click([2, 12]); await p.key('Escape'); await btn('Probe workshop'); await btn('high', version(6)); ok((await items()).some(i => i.t === 'label'), 'own label'); await sleep(900); await p.go(browser.url + '#bench'); ok((await items()).some(i => i.t === 'label'), 'own label after opening the page again');
  await btn('Probe workshop'); await btn('Version 6:', version(6)); eq(await run(g => [...document.querySelectorAll(g + ' .b-touch [aria-pressed=true]')].map(b => b.textContent), version(6)), ['high'], 'the pressed point');
  // the box opened: all its parts lie on the bench, wired as before
  const X = await item('X2'), before = (await items()).length; await click([X.x + 9, X.y + 0.4]); eq(await sel(), ['X2']); await btn('Take it apart'); ok((await msg()).startsWith('The circuit inside X2 now lies below it'), await msg()); ok((await items()).length > before + 40, 'its parts'); await H.shot('workshop probe 6 apart'); await H.ctrl('z'); eq((await items()).length, before);
  return `      ${n} questions`;
});

/* ---------- Phone ---------- */
test('Phone: the first tap zooms in, two more taps make a wire, fingers never add one', PHONE, async (H, { eq, ok }) => {
  const { btn, click, items, msg, view, put, p, box, run, sleep } = H; await put('board B1 0 0 30\nsupply V1 5'); const V = (await items()).find(i => i.t === 'supply'), wires = async () => (await items()).filter(i => i.t === 'wire'), whole = await view(); await btn('Wire', '.b-tools');
  await click([V.x, V.y]); eq([(await msg()).startsWith('Zoomed in'), (await wires()).length, (await view())[2] > 20], [true, 0, true], 'first tap'); await click([V.x, V.y]); eq(await msg(), 'From terminal + of V1. Now tap where it goes.'); await btn('Fit'); eq(await view(), whole); await click('T+3'); await click('T+3'); eq((await wires()).map(w => w.p.at(-1)), [[2, 0]], 'one wire, from the supply to the rail'); await H.shot('phone wire');
  const b = await box('.benchsvg'), c = [(b.left + b.right) / 2, (b.top + b.bottom) / 2], v = await view(), top = await run(() => scrollY); await p.touch('touchStart', [c]); for (let k = 1; k <= 8; k++) { await p.touch('touchMove', [[c[0] - 8 * k, c[1] + 4 * k]]); await sleep(16); } await p.touch('touchEnd', []); await sleep(80); const w = await view(); eq([w[0] > v[0], w[1] < v[1], w[2] === v[2], (await wires()).length, await run(() => scrollY)], [true, true, true, 1, top], 'one finger looks around');
  await p.touch('touchStart', [[c[0] - 40, c[1]]]); await sleep(20); await p.touch('touchStart', [[c[0] - 40, c[1]], [c[0] + 40, c[1]]]); for (let k = 1; k <= 8; k++) { await p.touch('touchMove', [[c[0] - 40 + 3 * k, c[1]], [c[0] + 40 - 3 * k, c[1]]]); await sleep(16); } await p.touch('touchEnd', [[c[0] - 16, c[1]]]); await sleep(30); await p.touch('touchEnd', []); await sleep(80); ok((await view())[2] < 0.6 * w[2], 'two fingers zoom out'); eq((await wires()).length, 1, 'and add nothing'); ok(!(await msg()).startsWith('From'), 'and start nothing');
});

test('Phone: flip, press, select and then move, undo, probe and meter', PHONE, async (H, { eq, ok }) => {
  const { btn, click, item, items, put, at, hold, drag, sel, view, sleep, text, seen } = H; await put('board B1 0 0 30\n' + 'supply V1 5\nwire V1+ T+2 red\nwire V1- T-2 black\nswitch S1 b5\nwire a5 T-5 black\nwire a7 T+8 red\nresistor R1 330 c6 c12\nled D1 red d12 d14\nwire a14 T-14 black\nbutton K1 f20\nwire T+26 B+26 red\nwire T-27 B-28 black\nwire a22 T+23 red\nresistor R2 330 h20 h25\nled D2 green i25 i27\nwire j27 B-26 black\nwire e22 f22');
  const S1 = await item('S1'), K1 = await item('K1'); await dark(H, 'D1'); await click([S1.x + 1, S1.y]); await lit(H, 'D1'); await dark(H, 'D2'); await hold(await at(K1.x + 1, K1.y - 1.5), () => lit(H, 'D2')); await dark(H, 'D2');
  const R = await item('R1'), m = middle(R), v = await view(); await drag(m, [m[0] + 3, m[1] + 4]); ok((await view())[0] !== v[0], 'a finger on a part that is not selected looks around'); eq(line(await item('R1')), line(R)); await click(m); eq(await sel(), ['R1']); await drag(m, [m[0], m[1] + 2]); eq((await item('R1')).p.map(q => q[1]), R.p.map(q => q[1] + 2), 'a selected part moves'); await btn('Undo'); eq(line(await item('R1')), line(R));
  await btn('Fit'); await btn('Probe', '.b-tools'); await click('b14'); await sleep(260); if (!await seen('.b-probebox')) await click('b14'); await sleep(260); eq(await text('.b-probeword'), 'LOW'); await btn('Meter', '.b-tools'); await click('b12'); await click('b14'); await sleep(300); ok(/Volts1\.\d+ V/.test(await text('.b-meterbox')), 'the meter: ' + await text('.b-meterbox')); await H.shot('phone meter');
});

test('Phone: bench, message and answers stay in sight', PHONE, async (H, { eq, ok }) => {
  const { btn, box, run, msg, sleep, until, text } = H, sight = async q => { const r = await box(q), h = await run(() => innerHeight); return r.top >= -1 && r.bottom <= h + 1; };
  await btn('Drawer'); await btn('Diode', '.b-entries'); ok(await sight('.b-stage'), 'the bench after a choice at the end of the drawer'); ok(await sight('.b-message'), 'its message'); eq(await msg(), 'Diode 1N4148: tap where the anode (the end without the ring) goes, then the other leg. Choose Select to stop.');
  await finished(H, 3); await verdict(H, 3); await sleep(300); const [m, r] = [await box('.b-message'), await box(build(3) + ' .b-result')]; ok(r.top >= m.bottom - 1 && r.top < await run(() => innerHeight) - 40, 'the answer of the check begins in sight'); await H.shot('phone check');
  await btn('Probe workshop'); await btn('Part 1.', version(1)); await btn('Build it on the bench', version(1)); await btn('low', version(1), 1); await sleep(300); ok(await sight('.b-stage'), 'the bench while touching points'); ok(await sight(version(1) + ' .b-touch [aria-pressed=true]'), 'and the pressed point'); await H.shot('phone workshop');
});

test('Phone: every width from 320 to 412 has room for menu and buttons', PHONE, async ({ p, run, browser }, { eq, ok }) => {
  for (const w of [320, 344, 360, 375, 390, 412]) { await p.size(w, 760, true); await p.go(browser.url + '#bench'); const [page, menu, room, rows] = await run(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('nav').scrollWidth, document.querySelector('nav').clientWidth, new Set([...document.querySelectorAll('.b-edit button')].map(b => Math.round(b.getBoundingClientRect().top))).size]); eq([page, menu <= room, rows <= 2], [0, true, true], w + ' pixels wide'); }
});

/* ---------- Both sizes ---------- */
// Contrast of every text (WCAG: 4.5, large text 3) outside the drawing, and controls smaller than 32 pixels
const readable = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; }, light = c => { const f = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }, over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] / 255 + b[i] * (1 - a[3] / 255)).concat(255);
  const behind = e => { const l = []; for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c[3]) l.push(c); if (c[3] === 255) break; } return l.reverse().reduce((under, c) => over(c, under), [255, 255, 255, 255]); }, poor = [], walk = document.createTreeWalker(document.querySelector('.view:not([hidden])'), NodeFilter.SHOW_TEXT); let texts = 0;
  while (walk.nextNode()) { const t = walk.currentNode, e = t.parentElement; if (!t.data.trim() || e.closest('svg, :disabled') || !e.checkVisibility()) continue; const st = getComputedStyle(e), bg = behind(e), fg = rgb(st.color); for (let n = e; n; n = n.parentElement) fg[3] *= +getComputedStyle(n).opacity; const [a, b] = [light(over(fg, bg)), light(bg)].sort((x, y) => y - x), size = parseFloat(st.fontSize); texts++; if ((a + 0.05) / (b + 0.05) < (size >= 24 || size >= 18.66 && +st.fontWeight >= 700 ? 3 : 4.5)) poor.push(`${((a + 0.05) / (b + 0.05)).toFixed(2)} ${t.data.trim().slice(0, 30)}`); }
  return { texts, poor, small: [...document.querySelectorAll('#v-bench :is(button, select, summary, input):not(.b-ref)')].filter(e => { const r = (e.closest('label') || e).getBoundingClientRect(); return e.checkVisibility() && (r.height < 32 || r.width < 32); }).map(e => e.textContent.slice(0, 20) || e.type), wide: document.documentElement.scrollWidth > innerWidth };
};
for (const theme of ['light', 'dark']) for (const phone of [false, true]) test(`${phone ? 'Phone' : 'Laptop'}, ${theme}: every text is readable, nothing is too wide${phone ? ', nothing is too small for a finger' : ''}`, { phone, theme }, async (H, { eq }) => {
  const { btn, put, until, cls, run, sleep } = H; let texts = 0; const look = async where => { const r = await run(readable); texts += r.texts; eq([r.poor, phone ? r.small : [], r.wide], [[], [], false], where); };
  await put(POWER + 'led D1 red d12 d14\nwire T+12 a12 red\nwire a14 T-13 black\n74LS00 U1 f20\nresistor R1 330 f40 f45'); await until(async () => (await cls('D1')).includes('dead'), 'the LED dies', 8000);
  await run(`${B}.select(['D1'])`); await btn('Part'); await look('a dead part'); await btn('Explain what'); await btn("Why isn't"); await btn("Why isn't"); await look('hint and cause'); await run(`${B}.select([])`); { const r = await H.box('.b-why .b-ref'); await H.p[phone ? 'tap' : 'click']((r.left + r.right) / 2, r.bottom + 7); eq(await H.sel(), ['D1'], 'a finger or pointer a little beside the name still hits it'); } await run(`${B}.select(['U1'])`); await look('a chip');
  await btn('Drawer'); await look('drawer'); await btn('Guided builds'); await btn('1. ', build(1)); await btn('2. ', build(2)); await verdict(H, 2); await look('builds'); await btn('Probe workshop'); await btn('Part 1.', version(1)); await look('workshop'); await btn('Projects'); await look('projects'); await H.shot(`${phone ? 'phone' : 'laptop'} ${theme}`); return `      ${texts} texts`;
});

for (const phone of [false, true]) test(`${phone ? 'Phone' : 'Laptop'}: the older pages, as before (test-page.js)`, { phone, page: 'start' }, async ({ run }, { ok }) => {
  const said = await run("import('/test-page.js').then(m => m.default())"), lines = said.split('\n'), bad = lines.filter(l => l.startsWith('FAIL')); ok(!bad.length, bad.join('\n')); return `      ${lines.filter(l => l.startsWith('ok')).length} tests inside the page`;
});

// Rings of three inverters, two on each chip, all swinging as fast as they can: more than any normal circuit does
const rings = n => { const items = []; for (let k = 0; k < n; k++) { const board = Math.floor(k / 7), x = 1 + 8 * (k % 7), y = 21 * board, w = (a, b) => items.push({ id: 'W' + (items.length + 1), t: 'wire', p: [a, b] }), rail = c => window.bench.BenchSim.railHole(63, c) ? c : c + 1;
  if (k % 7 === 0) { items.push({ id: 'B' + (board + 1), t: 'board', x: 0, y, n: 63 }); if (!board) items.push({ id: 'V1', t: 'supply', x: -6, y: 0, volts: 5, on: true }); w(board ? [60, y - 3] : [-6, 0], [2, y]); w(board ? [60, y - 2] : [-6, 3], [2, y + 1]); w([3, y], [3, y + 18]); w([3, y + 1], [3, y + 19]); }
  items.push({ id: 'U' + (k + 1), t: '74LS04', x, y: y + 11, r: 0 }); w([x, y + 4], [rail(x + 1), y]); w([x + 6, y + 15], [rail(x + 5), y + 19]); for (const [a, b] of [[1, 2], [3, 4], [5, 0]]) w([x + a, y + 12], [x + b, y + 13]); for (const [a, b] of [[1, 2], [3, 4], [5, 6]]) w([x + a, y + 6], [x + b, y + 7]); } return items; };
for (const phone of [false, true]) test(`${phone ? 'Phone' : 'Laptop'}: speed with 10, 50 and 200 chips${phone ? ', computing four times slower than this computer' : ''}`, { phone }, async (H, { near, ok, eq }) => {
  if (phone) await H.p.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const { run, sleep, fresh, shot, text } = H, rows = [], frames = async ms => run(ms => new Promise(done => { let n = 0; const t0 = performance.now(), f = t => { n++; t - t0 < ms ? requestAnimationFrame(f) : done(1000 * n / (t - t0)); }; requestAnimationFrame(f); }), ms); rows.push(`empty bench: ${Math.round(await frames(1500))} pictures per second`);
  for (const n of [10, 50, 200]) {
    await fresh('Speed ' + n); const r = await run(`(() => { const b = ${B}, now = () => performance.now(); b.setRun(false); let t = now(); b.commit((${rings})(${n})); b.svg.getBoundingClientRect(); const first = now() - t; b.fit(); const w = b.items.find(i => i.t === 'wire' && i.id === 'W9'), change = []; for (let k = 0; k < 6; k++) { t = now(); k % 2 ? b.undo() : b.commit(b.items.filter(i => i !== w)); b.svg.getBoundingClientRect(); change.push(now() - t); } b.b.run(2000); let sim = 0, draw = 0, pics = 0; const c0 = b.b.changes; for (const t0 = now(); now() - t0 < 1000;) { const a = now(); b.b.run(16e6, 12); const m = now(); b.live(false); sim += m - a; draw += now() - m; pics++; } return { live: b.b.chips.filter(p => p.live).length, first, change: change.sort((x, y) => x - y)[3], draw: draw / pics, rate: (b.b.changes - c0) / sim * 1000 }; })()`); eq(r.live, n, 'chips with power');
    await run(`${B}.setRun(true)`); await sleep(500); const fps = await frames(2000), said = await text('.b-slow'); ok(said.includes('less than 1 %'), 'the true speed: ' + said); await shot(`${phone ? 'phone' : 'laptop'} ${n} chips`); near(r.change, 0, 1500, 'milliseconds for one change');
    rows.push(`${String(n).padStart(3)} chips: all put down ${r.first.toFixed(0)} ms, one wire more or less ${r.change.toFixed(0)} ms, ${(Math.round(r.rate / 1e4) * 1e4).toLocaleString('en')} gate changes per second, drawing ${r.draw.toFixed(1)} ms per picture, ${Math.round(fps)} pictures per second${said ? `. The page says: ${said}` : ''}`);
  }
  await H.p.send('Emulation.setCPUThrottlingRate', { rate: 1 }); return rows.map(r => '      ' + r).join('\n');
});

/* ---------- Run ---------- */
(async () => {
  const browser = await start(), t0 = Date.now(); let failed = 0; process.on('SIGINT', () => browser.stop().then(() => process.exit(130)));
  try {
    for (const [name, how, fn] of tests) {
      const t = Date.now(); let n = 0, H; const ok = (yes, what) => { n++; if (!yes) throw Error(what || 'check failed'); }, eq = (got, want, what = '') => ok(JSON.stringify(got) === JSON.stringify(want), `${what} got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`), near = (got, low, high, what) => ok(got >= low && got <= high, `${what}: got ${got}, wanted ${low} to ${high}`);
      try { H = await hands(browser, how); const more = await fn(H, { ok, eq, near }); eq(H.p.logs, [], 'console'); console.log(`ok    ${name}  (${n} checks, ${((Date.now() - t) / 1000).toFixed(1)} s)${more ? '\n' + more : ''}`); }
      catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}${process.argv[3] ? '\n' + e.stack : ''}`); await H?.shot('FAILED ' + name.replace(/[^\w ]/g, '')).catch(() => {}); if (/browser is gone|fetch failed/.test(e.message)) throw e; }
      await H?.p.end();
    }
  } finally { await browser.stop(); }
  console.log(failed ? `\n${failed} of ${tests.length} failed.` : `\nAll ${tests.length} passed in ${browser.name}, ${Math.round((Date.now() - t0) / 1000)} s.`); console.log('Pictures: ' + SHOTS); process.exitCode = failed || !tests.length ? 1 : 0;
})().catch(e => { console.error(e.message); process.exit(1); });
