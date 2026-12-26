// Hands for the bench: mouse, keys and fingers are real browser input, aimed at what is on the screen
const { connect } = require('./cdp.js'), path = require('path'), fs = require('fs'), SHOTS = path.join(require('os').tmpdir(), 'bench-shots');
const ROW = { 'T+': 0, 'T-': 1, a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'B+': 18, 'B-': 19 }, B = 'window.bench.openBench';
const hole = n => { const [, row, col] = n.match(/^(\D+)(\d+)$/); return [col - 1, ROW[row]]; }, spot = q => typeof q === 'string' ? hole(q) : q;       // 'c5' on a board that lies at 0, 0

async function hands(browser, { phone = false, w = phone ? 375 : 1536, h = phone ? 760 : 730, theme = 'light', page = 'bench' } = {}) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const p = await connect(browser.port), { run, sleep } = p; await p.size(w, h, phone); await p.theme(theme);
  await p.send('Page.navigate', { url: 'about:blank' }); await sleep(200); await p.send('Storage.clearDataForOrigin', { origin: browser.url.slice(0, -1), storageTypes: 'local_storage' }); await p.go(browser.url + '#' + page); p.logs.length = 0;
  // A point of the bench, in pixels of the screen
  const at = (x, y) => run(`(() => { const s = ${B}.svg, r = s.getBoundingClientRect(), v = s.getAttribute('viewBox').split(' ').map(Number); return [r.left + (${x} - v[0]) * r.width / v[2], r.top + (${y} - v[1]) * r.height / v[3]]; })()`);
  const mouse = (type, [x, y], o) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...o }), poke = q => phone ? p.tap(...q) : p.click(...q);
  const o = { p, phone, run, sleep, at, hole, browser,
    // A control by its first words: brings it into view and presses it. Fails if something lies on top of it
    btn: async (text, within = '#v-bench', nth = 0) => {
      const c = await run((text, within, nth) => { const b = [...document.querySelectorAll(['button', 'summary', 'label.b-check'].map(t => within + ' ' + t).join() + ', nav a')].filter(b => b.checkVisibility() && (b.textContent.trim().startsWith(text) || b.matches('nav a') && b.textContent.trim().endsWith(text)))[nth]; if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 60), y = r.top + r.height / 2, on = document.elementFromPoint(x, y); return { q: [x, y], over: on === b || b.contains(on) ? '' : on?.className || on?.tagName || 'the edge of the screen' }; }, text, within, nth);
      if (!c) throw Error(`no control "${text}" in ${within}`); if (c.over) throw Error(`"${text}" is covered by ${c.over}`); await poke(c.q);
    },
    // Something by its selector, in the middle. hold: what to do while it is pressed
    on: async (q, hold) => { const c = await run(q => { const e = document.querySelector(q); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, q); return hold ? o.hold(c, hold) : poke(c); },
    hold: async (c, during) => { phone ? await p.touch('touchStart', [c]) : (await p.move(...c), await mouse('mousePressed', c, { buttons: 1 })); await during(); phone ? await p.touch('touchEnd', []) : await mouse('mouseReleased', c); await sleep(80); },
    click: async (q, more) => { const c = await at(...spot(q)); phone ? await p.tap(...c) : await p.click(...c, more); },
    // Pull from one point of the bench to another: with the mouse, or with one finger
    drag: async (a, b, more) => { const [q, r] = [await at(...spot(a)), await at(...spot(b))]; if (!phone) return p.drag(q, r, more); await p.touch('touchStart', [q]); await sleep(30); for (let k = 1; k <= 10; k++) { await p.touch('touchMove', [[q[0] + (r[0] - q[0]) * k / 10, q[1] + (r[1] - q[1]) * k / 10]]); await sleep(16); } await p.touch('touchEnd', []); await sleep(120); },
    keys: async text => { for (const c of text) await p.key(c); }, ctrl: k => p.key(k, { modifiers: 2 }),
    field: async (q, text) => { await o.on(q); await o.ctrl('a'); await o.keys(text); await p.key('Enter'); await sleep(80); },
    // The list of a <select> opens outside the page, where no real click can reach. So this one is set by script
    pick: (label, value) => run((l, v) => { const s = document.querySelector(`select[aria-label="${l}"]`); s.value = v; s.dispatchEvent(new Event('change')); }, label, value),
    items: () => run(`${B}.items`), item: async id => (await run(`${B}.items`)).find(i => i.id === id), sel: () => run(`[...${B}.sel]`), view: () => run(`[${B}.view.cx, ${B}.view.cy, ${B}.view.z].map(v => +v.toFixed(2))`), time: () => run(`${B}.b.t`),
    text: q => run(q => document.querySelector(q)?.textContent ?? '', q), msg: () => o.text('.b-message'), all: q => run(q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()).map(e => e.textContent.trim()), q), seen: q => run(q => !!document.querySelector(q)?.checkVisibility(), q),
    box: q => run(q => { const r = document.querySelector(q).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }, q),
    // How bright an LED or the lamps of a box are drawn, 0 to 1
    lamp: id => run(id => +document.querySelector(`[data-id="${id}"] .b-on`).getAttribute('opacity'), id), lamps: id => run(id => [...document.querySelectorAll(`[data-id="${id}"] .b-on`)].map(e => +e.getAttribute('opacity')), id), cls: id => run(id => document.querySelector(`[data-id="${id}"]`).getAttribute('class'), id),
    until: async (f, what, ms = 5000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw Error('waited in vain: ' + what); await sleep(40); } },
    // Shortcuts for the start of a test: a circuit as text, a new project
    put: text => run((t, B) => { const b = eval(B); b.commit(window.bench.BenchHelp.parse(t)); b.fit(); }, text, B), fresh: name => run((n, B) => eval(B).newProject(n), name, B),
    shot: name => p.shot(path.join(SHOTS, name + '.png')) };
  return o;
}
module.exports = { hands, SHOTS };
