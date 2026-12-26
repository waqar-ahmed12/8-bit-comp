// Hands for the bench: everything goes through real browser input, aimed at what is on the screen
const { connect } = require('./cdp.js'), SHOTS = require('path').join(require('os').tmpdir(), 'bench-shots/'); require('fs').mkdirSync(SHOTS, { recursive: true });
const ROW = { 'T+': 0, 'T-': 1, a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'B+': 18, 'B-': 19 };
async function hands({ w = 1536, h = 730, phone = false, theme = 'light', clear = true } = {}) {
  const p = await connect(); await p.size(w, h, phone); await p.theme(theme); await p.send('Page.navigate', { url: 'about:blank' }); await p.sleep(300); p.logs.length = 0;
  if (clear) await p.send('Storage.clearDataForOrigin', { origin: 'http://127.0.0.1:9342', storageTypes: 'local_storage' }); await p.go('http://127.0.0.1:9342/#bench'); p.logs.length = 0;
  const B = 'window.bench.openBench';
  const at = async (x, y) => p.run(`(() => { const B = ${B}, r = B.svg.getBoundingClientRect(), v = B.svg.getAttribute('viewBox').split(' ').map(Number); return [r.left + (${x} - v[0]) * r.width / v[2], r.top + (${y} - v[1]) * r.height / v[3]]; })()`);
  const hole = n => { const [, row, col] = n.match(/^(\D+)(\d+)$/); return [col - 1, ROW[row]]; };
  const o = { p, B, at, hole, F: f => SHOTS + f,
    // a control by its words: scrolls to it and presses its middle, as a person would
    btn: async (text, within = '#v-bench', nth = 0) => {
      const c = await p.run((text, within, nth) => { const b = [...document.querySelectorAll(within + ' button, ' + within + ' summary, ' + within + ' label.b-check, nav a')].filter(b => b.checkVisibility() && (b.textContent.trim().startsWith(text) || b.matches('nav a') && b.textContent.trim().endsWith(text)))[nth]; if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 60), y = r.top + r.height / 2, on = document.elementFromPoint(x, y); return [x, y, on === b || b.contains(on) ? '' : 'covered by ' + (on?.className || on?.tagName)]; }, text, within, nth);
      if (!c) throw Error('no control "' + text + '" in ' + within); if (c[2]) console.log('   !', text, c[2]); phone ? await p.tap(c[0], c[1]) : await p.click(c[0], c[1]); },
    click: async (x, y, more) => { if (typeof x === 'string') [x, y] = hole(x); const c = await at(x, y); phone ? await p.tap(...c) : await p.click(...c, more); },
    drag: async (a, b, more) => { a = typeof a === 'string' ? hole(a) : a; b = typeof b === 'string' ? hole(b) : b; await p.drag(await at(...a), await at(...b), more); },
    items: () => p.run(`${B}.items`), item: async id => (await p.run(`${B}.items`)).find(i => i.id === id), msg: () => p.run(`document.querySelector('.b-message').textContent`),
    text: q => p.run(q => document.querySelector(q)?.textContent ?? null, q), sel: () => p.run(`[...${B}.sel]`), focus: () => p.run(`document.activeElement.className?.baseVal || document.activeElement.className || document.activeElement.tagName`),
    put: text => p.run((t, B) => { eval(B).commit(window.bench.BenchHelp.parse(t)); eval(B).fit(); }, text, B),
    fresh: name => p.run((n, B) => eval(B).newProject(n), name, B) };
  return o;
}
module.exports = { hands };
