/* bench-ui.js: the open bench on the page. Drawing, wiring, editing, saving, the meter and the probe, the guided builds and the probe workshop.
   What the parts do is in bench-sim.js, the words in bench-help.js, placing and wire routes in bench-lay.js. This file only draws and listens.
   Everything sits on one grid; one step is 2.54 mm. The drawing uses grid steps as its units. */
function benchPart(root) {
  const S = BenchSim, H = BenchHelp, L = BenchLay, { CHIPS, MODULES, legs, posts } = S;
  const NS = 'http://www.w3.org/2000/svg', round2 = v => Math.round(v * 2) / 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ROWNAME = { 0: 'top +', 1: 'top −', 18: 'bottom +', 19: 'bottom −', 4: 'a', 5: 'b', 6: 'c', 7: 'd', 8: 'e', 11: 'f', 12: 'g', 13: 'h', 14: 'i', 15: 'j' };
  const WIRE = ['red', 'black', 'blue', 'green', 'yellow', 'orange', 'white', 'purple'];
  const SPEEDS = [['10 times faster', 1e7], ['Real time', 1e6], ['10 times slower', 1e5], ['1,000 times slower', 1e3], ['A million times slower: gate delays you can see', 1]];
  const TERMINAL = { high: 'HIGH', low: 'LOW', open: 'FLOATING', mid: 'BETWEEN', fight: 'CONFLICT', slow: 'SLOW CLOCK', fast: 'FAST CLOCK', pulse: 'PULSE', latch: 'LATCH' };

  /* ---------- State ---------- */
  let items = [], dead = [], sel = new Set(), back = [], fwd = [], b = null, project = null;
  let mode = 'select', kind = null, first = null, color = 'blue', speed = 1e6, running = false, frameId = 0, lastFrame = 0, pace = 1, clip = null, showLevels = false;
  let spot = null, hover = null, tip = null, pressed = new Set(), held = new Set(), asked = { list: [], k: 0, deep: false }, inside = null;
  const view = { cx: 30, cy: 10, z: 14 };

  /* ---------- The page ---------- */
  const svg = s('svg', { class: 'benchsvg', tabindex: 0, role: 'application', 'aria-label': 'The bench. Use the tools above it; arrow keys move what is selected.' });
  const defs = s('defs', {}, Object.keys(S.LED).map(c => s('radialGradient', { id: 'glow-' + c }, s('stop', { offset: '0', style: 'stop-color: #fff; stop-opacity: 0.9' }), s('stop', { offset: '0.35', style: `stop-color: var(--led-${c}); stop-opacity: 0.8` }), s('stop', { offset: '1', style: `stop-color: var(--led-${c}); stop-opacity: 0` }))));
  const gBoards = s('g', { class: 'b-boards' }), gLow = s('g', { class: 'b-low' }), gHigh = s('g', { class: 'b-high' }), gOver = s('g', { class: 'b-over', 'pointer-events': 'none' }), gGhost = s('g', { class: 'b-ghost', 'pointer-events': 'none' });
  svg.append(defs, gBoards, gLow, gHigh, gOver, gGhost);
  const empty = h('div', { class: 'b-empty' }, h('p', { text: 'An empty bench. Take a breadboard and a supply from the drawer, or start a guided build.' }));
  const pinout = h('div', { class: 'b-pinout', hidden: true, 'aria-hidden': true });
  const readout = h('div', { class: 'b-readout', 'aria-live': 'polite', hidden: true });
  const stage = h('div', { class: 'b-stage' }, svg, empty, pinout, readout);
  const message = h('p', { class: 'b-message', role: 'status' });
  const say2 = t => { message.textContent = t || ''; };

  const tools = {};
  const tool = (id, text, title) => tools[id] = button(text, () => setMode(id), { 'aria-pressed': 'false', title });
  const colorPick = h('select', { 'aria-label': 'Wire colour', onchange: e => { color = e.target.value; } }, WIRE.map(c => h('option', { value: c, text: c, selected: c === color })));
  const meterMode = h('select', { 'aria-label': 'Meter measures', onchange: () => { if (b.meter) { b.meter.mode = meterMode.value; reload(); } } }, [['volt', 'volts'], ['amp', 'amperes'], ['ohm', 'ohms']].map(([v, t]) => h('option', { value: v, text: t })));
  const undoB = button('Undo', () => undo(), { title: 'Ctrl+Z' }), redoB = button('Redo', () => redo(), { title: 'Ctrl+Y' });
  const editBar = h('div', { class: 'bar b-edit' }, button('Turn', () => turnSel(), { title: 'R' }), button('Copy', () => copySel(), { title: 'Ctrl+C' }), button('Paste', () => paste(), { title: 'Ctrl+V' }), button('Delete', () => removeSel(), { title: 'Delete' }), undoB, redoB);
  const toolBar = h('div', { class: 'bar b-tools' },
    tool('select', 'Select', 'Select, move and flip (V)'), tool('wire', 'Wire', 'Click one hole, then the next (W)'), colorPick, tool('probe', 'Probe', 'Touch a point to read it (P)'), tool('meter', 'Meter', 'Red lead, then black lead (M)'), meterMode,
    button('−', () => zoom(1 / 1.25), { 'aria-label': 'Zoom out' }), button('+', () => zoom(1.25), { 'aria-label': 'Zoom in' }), button('Fit', () => fit(), { title: 'Show everything' }));
  const runB = button('Run', () => setRun(!running), { class: 'main' }), stepB = button('Step', () => stepOnce(), { title: 'Go to the next change of an output or a contact' });
  const speedPick = h('select', { 'aria-label': 'Speed of bench time', onchange: e => { speed = +e.target.value; pace = 1; } }, SPEEDS.map(([t, v]) => h('option', { value: v, text: t, selected: v === speed })));
  const clockText = h('span', { class: 'b-time' }), slowText = h('span', { class: 'b-slow' });
  const clockBar = h('div', { class: 'bar b-clock' }, runB, stepB, speedPick, clockText, slowText);
  const title = h('h1', { text: 'Open bench' }), projName = h('span', { class: 'b-proj' });
  const main = h('div', { class: 'panel b-main' }, h('div', { class: 'head' }, title, projName), toolBar, editBar, stage, message, clockBar);

  // Side panel with tabs
  const tabs = {}, panes = {};
  const tabRow = h('div', { class: 'b-tabs', role: 'tablist' });
  for (const [id, name] of [['part', 'Part'], ['drawer', 'Drawer'], ['builds', 'Guided builds'], ['probe', 'Probe workshop'], ['files', 'Projects']]) {
    panes[id] = h('div', { class: 'b-pane', role: 'tabpanel', id: 'bp-' + id, hidden: true });
    tabs[id] = h('button', { type: 'button', role: 'tab', 'aria-controls': 'bp-' + id, text: name, onclick: () => showTab(id) });
    tabRow.append(tabs[id]);
  }
  const side = h('aside', { class: 'panel b-side', 'aria-label': 'Parts, guided builds and projects' }, tabRow, ...Object.values(panes));
  root.append(h('div', { class: 'b-wrap' }, main, side));
  function showTab(id) { for (const k in tabs) { tabs[k].setAttribute('aria-selected', k === id); panes[k].hidden = k !== id; } if (id === 'part') inspect(); if (id === 'files') filesPane(); }

  /* ---------- Plain words with {U1} marks: each mark becomes a button that shows the part ---------- */
  function rich(text, tag = 'p') {
    const e = h(tag);
    String(text).split(/(\{[^}]+\})/).forEach(bit => {
      const m = bit.match(/^\{(.+)\}$/); if (!m) return e.append(bit);
      const id = m[1], top = id.split('/')[0];
      e.append(h('button', { type: 'button', class: 'b-ref', text: id, onclick: () => { if (items.some(i => i.id === top)) { select([top]); centre(top); } } }));
    });
    return e;
  }

  /* ---------- Where the pointer is ---------- */
  function size() { const r = svg.getBoundingClientRect(); return { w: r.width || 900, h: r.height || 560, left: r.left || 0, top: r.top || 0 }; }
  function box() { const { w, h } = size(); return [view.cx - w / 2 / view.z, view.cy - h / 2 / view.z, w / view.z, h / view.z]; }
  function grid(e) { const { left, top } = size(), [x, y] = box(); return [x + (e.clientX - left) / view.z, y + (e.clientY - top) / view.z]; }
  function setView() { svg.setAttribute('viewBox', box().map(v => +v.toFixed(3)).join(' ')); svg.classList.toggle('far', view.z < 7); }
  function zoom(f, at) { const old = view.z; view.z = clamp(view.z * f, 2, 60); if (at) { view.cx = at[0] + (view.cx - at[0]) * old / view.z; view.cy = at[1] + (view.cy - at[1]) * old / view.z; } setView(); }
  function fit() {
    const bodies = items.map(L.body); if (!bodies.length) { view.cx = 30; view.cy = 10; view.z = 14; return setView(); }
    const l = Math.min(...bodies.map(q => q[0])) - 2, t = Math.min(...bodies.map(q => q[1])) - 2, r = Math.max(...bodies.map(q => q[2])) + 2, d = Math.max(...bodies.map(q => q[3])) + 2, { w, h } = size();
    view.cx = (l + r) / 2; view.cy = (t + d) / 2; view.z = clamp(Math.min(w / (r - l), h / (d - t)), 2, 30); setView();
  }
  function centre(id) { const it = items.find(i => i.id === id); if (!it) return; const q = L.body(it); view.cx = (q[0] + q[2]) / 2; view.cy = (q[1] + q[3]) / 2; view.z = Math.max(view.z, 10); setView(); }
  // The point of the grid that a click means: the nearest hole, terminal or grid point
  const snap = ([x, y]) => [Math.round(x), Math.round(y)];
  const boards = () => items.filter(i => i.t === 'board');
  function placeName(x, y) {
    const k = b.at(x, y); if (!k) return `the table at ${x}, ${y}`;
    const [id, rest] = [k.slice(0, k.lastIndexOf(':')), k.slice(k.lastIndexOf(':') + 1)], bd = items.find(i => i.id === id);
    if (!bd || bd.t !== 'board') return `terminal ${rest.replace('-', '−')} of ${id}`;
    const [c, q] = S.local(bd, x, y); return `${ROWNAME[q]}${q >= 4 && q <= 15 ? '' : ' rail, hole '}${c + 1} on ${id}`;
  }

  /* ---------- Drawing ---------- */
  const draw = new Map();          // id -> what can change while the bench runs
  const holeCache = new Map();
  function holesOf(bd) {
    const k = [bd.n, bd.r || 0].join(); if (holeCache.has(k)) return holeCache.get(k);
    let d = ''; const at = { ...bd, x: 0, y: 0, r: 0 };
    for (let c = 0; c < bd.n; c++) for (let q = 0; q < 20; q++) if (S.strip(at, c, q)) d += `M${c - 0.17} ${q - 0.17}h.34v.34h-.34z`;
    holeCache.set(k, d); return d;
  }
  function drawBoard(it) {
    const g = s('g', { 'data-id': it.id, class: 'b-item k-board', transform: `translate(${it.x} ${it.y}) rotate(${90 * (it.r || 0)})` }), n = it.n;
    g.append(s('rect', { x: -1, y: -1, width: n + 1, height: 21, rx: 0.5, class: 'b-boardface' }), s('rect', { x: -1, y: 9.25, width: n + 1, height: 0.5, class: 'b-gap' }));
    for (const [y, c] of [[-0.55, 'plus'], [1.55, 'minus'], [17.45, 'plus'], [19.55, 'minus']]) g.append(s('line', { x1: 0, x2: n - 1, y1: y, y2: y, class: 'b-rail ' + c }));
    g.append(s('path', { d: holesOf(it), class: 'b-holes' }));
    const labels = s('g', { class: 'b-boardtext' });
    for (let c = 0; c < n; c += 5) for (const y of [3.1, 16.6]) labels.append(s('text', { x: c, y, text: c ? c : 1 }));
    labels.append(s('text', { x: -0.5, y: 0.25, text: '+' }), s('text', { x: -0.5, y: 1.25, text: '−' }), s('text', { x: -0.5, y: 18.25, text: '+' }), s('text', { x: -0.5, y: 19.25, text: '−' }));
    g.append(labels);
    return g;
  }
  const RING = ['#111', '#7a4a21', '#d12a1a', '#ef7d16', '#f4d118', '#2b9a3b', '#2a5ad8', '#8a3fb8', '#888', '#fafafa'];
  function bands(ohm) { const e = Math.floor(Math.log10(ohm)) - 1, d = Math.round(ohm / 10 ** e); return [Math.floor(d / 10) % 10, d % 10, clamp(e, 0, 9)]; }
  function drawTwo(it) {
    const [a, z] = [it.p[0], it.p[it.p.length - 1]], g = s('g', { 'data-id': it.id, class: 'b-item k-two k-' + it.t }), mx = (a[0] + z[0]) / 2, my = (a[1] + z[1]) / 2, ang = Math.atan2(z[1] - a[1], z[0] - a[0]) * 180 / Math.PI;
    g.append(s('line', { x1: a[0], y1: a[1], x2: z[0], y2: z[1], class: 'b-leg' }));
    const body = s('g', { transform: `translate(${mx} ${my}) rotate(${ang})` }), live = {};
    if (it.t === 'resistor') { body.append(s('rect', { x: -1.1, y: -0.34, width: 2.2, height: 0.68, rx: 0.3, class: 'b-res' })); bands(it.ohm).forEach((k, i) => body.append(s('rect', { x: -0.75 + i * 0.38, y: -0.34, width: 0.2, height: 0.68, fill: RING[k] }))); body.append(s('rect', { x: 0.62, y: -0.34, width: 0.16, height: 0.68, fill: '#b8902c' })); }
    if (it.t === 'cap') body.append(s('rect', { x: -0.45, y: -0.55, width: 0.9, height: 1.1, rx: 0.3, class: it.uf >= 1 ? 'b-elcap' : 'b-cap' }), it.uf >= 1 ? s('rect', { x: 0.25, y: -0.55, width: 0.2, height: 1.1, class: 'b-capband' }) : null);
    if (it.t === 'diode') body.append(s('rect', { x: -0.8, y: -0.25, width: 1.6, height: 0.5, rx: 0.1, class: 'b-diode' }), s('rect', { x: 0.45, y: -0.25, width: 0.18, height: 0.5, class: 'b-ring' }));
    if (it.t === 'led') {
      const c = it.color || 'red';
      live.glow = s('circle', { r: 1.6, class: 'b-glow', fill: `url(#glow-${c})`, opacity: 0 });
      live.lens = s('circle', { r: 0.62, class: 'b-lens', style: `--c: var(--led-${c})` });
      body.append(live.glow, live.lens, s('path', { d: 'M0.62 -0.4v0.8', class: 'b-flat' }));
    }
    live.smoke = s('g', { class: 'b-smoke', display: 'none' }, s('circle', { cx: mx, cy: my - 0.8, r: 0.7 }), s('circle', { cx: mx + 0.5, cy: my - 1.6, r: 0.9 }));
    g.append(body, live.smoke); live.g = g; draw.set(it.id, live);
    return g;
  }
  function drawWire(it) {
    const pts = it.p.map(q => q.join(',')).join(' '), g = s('g', { 'data-id': it.id, class: 'b-item k-wire' });
    g.append(s('polyline', { points: pts, class: 'b-wirehit' }), s('polyline', { points: pts, class: 'b-wire', style: `--w: var(--wire-${it.color || 'blue'})` }));
    for (const q of [it.p[0], it.p[it.p.length - 1]]) g.append(s('rect', { x: q[0] - 0.2, y: q[1] - 0.2, width: 0.4, height: 0.4, class: 'b-end' }));
    draw.set(it.id, { g, line: g.children[1], at: it.p[0] });
    return g;
  }
  function drawPart(it) {
    const g = s('g', { 'data-id': it.id, class: 'b-item k-' + (CHIPS[it.t] ? 'chip' : MODULES[it.t] ? 'module' : it.t), transform: `translate(${it.x} ${it.y}) rotate(${90 * (it.r || 0)})` }), [l, t, r, d] = L.frame(it), live = { g };
    const pins = S.shape(it.t), c = CHIPS[it.t], m = MODULES[it.t];
    if (c && !c.row) {
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.12, class: 'b-chip' }), s('path', { d: `M${l} -1.85a0.35 0.35 0 0 1 0 0.7`, class: 'b-notch' }), s('circle', { cx: 0, cy: -0.85, r: 0.13, class: 'b-dot' }));
      g.append(s('text', { x: (l + r) / 2, y: -1.25, class: 'b-chipname', text: it.t }), s('text', { x: (l + r) / 2, y: -0.55, class: 'b-chipid', text: it.id }));
      for (const [x, y] of pins) g.append(s('rect', { x: x - 0.16, y: y === 0 ? -0.35 : -2.95, width: 0.32, height: 0.3, class: 'b-pin' }));
    } else if (c) {
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.15, class: 'b-module-board' }), s('text', { x: (l + r) / 2, y: -0.15, class: 'b-chipid', text: `${it.id} ${it.hz || 1} Hz` }));
      for (const [x] of pins) g.append(s('circle', { cx: x, cy: 0.35, r: 0.15, class: 'b-pin' }));
    } else if (m) {
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.4, class: 'b-case' }), s('text', { x: m.size[0] / 2, y: t + 0.85, class: 'b-casename', text: `${it.id} · ${m.about}` }));
      m.posts.forEach(([name, x, y]) => { const side = x === 0 ? 'start' : x === m.size[0] ? 'outside' : 'middle'; g.append(s('circle', { cx: x, cy: y, r: 0.42, class: 'b-post ' + (name === '+' ? 'plus' : name === '-' ? 'minus' : '') }), s('text', { x: x + (side === 'middle' ? 0 : 0.7), y: side === 'middle' ? y - 0.65 : y + 0.25, 'text-anchor': side === 'middle' ? 'middle' : 'start', class: 'b-postname', text: name.replace('-', '−') })); });
      live.lamps = (m.lamps || []).map(([id, x, y, letter, word]) => { const c = m.items.find(i => i.id === id)?.color || 'red', glow = s('circle', { cx: x, cy: y, r: 1.2, fill: `url(#glow-${c})`, class: 'b-glow', opacity: 0 }); g.append(glow, s('circle', { cx: x, cy: y, r: 0.45, class: 'b-lamp' }), s('text', { x, y: y + 0.25, class: 'b-lampletter', text: letter }), s('title', { text: word })); return { id: it.id + '/' + id, glow }; });
      for (const [id, x, y, text] of m.keys || []) g.append(s('rect', { x: x - 0.6, y: y - 0.45, width: 1.2, height: 0.9, rx: 0.2, class: 'b-key', 'data-act': 'key', 'data-key': it.id + '/' + id }), s('text', { x, y: y + 1.05, class: 'b-postname', 'text-anchor': 'middle', text }));
      for (const [id, x, y] of m.knobs || []) { const turn = it.set?.[id]?.turn ?? m.items.find(i => i.id === id)?.turn ?? 0.5, a = (-135 + 270 * turn) * Math.PI / 180; g.append(s('circle', { cx: x, cy: y, r: 0.6, class: 'b-knob' }), s('line', { x1: x, y1: y, x2: x + 0.5 * Math.sin(a), y2: y - 0.5 * Math.cos(a), class: 'b-knobline' })); }
    } else if (it.t === 'supply') {
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.4, class: 'b-case' }), live.screen = s('text', { x: -4, y: 0.6, class: 'b-screen', text: '' }), live.amps = s('text', { x: -4, y: 2.4, class: 'b-postname', 'text-anchor': 'middle', text: '' }));
      g.append(s('rect', { x: -7.6, y: 3, width: 2, height: 1, rx: 0.2, class: 'b-key' + (it.on === false ? '' : ' on'), 'data-act': 'power' }), s('text', { x: -6.6, y: 3.75, class: 'b-keytext', text: it.on === false ? 'off' : 'on' }));
      g.append(s('circle', { cx: 0, cy: 0, r: 0.45, class: 'b-post plus' }), s('circle', { cx: 0, cy: 3, r: 0.45, class: 'b-post minus' }), s('text', { x: -0.9, y: 0.3, 'text-anchor': 'end', class: 'b-postname', text: '+' }), s('text', { x: -0.9, y: 3.3, 'text-anchor': 'end', class: 'b-postname', text: '−' }));
    } else if (it.t === 'switch') {
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.2, class: 'b-switch' }), s('rect', { x: it.on ? 1.15 : -0.15, y: -0.45, width: 1, height: 0.9, rx: 0.15, class: 'b-slider', 'data-act': 'flip' }));
      for (const [x] of pins) g.append(s('circle', { cx: x, cy: 0, r: 0.12, class: 'b-pin' }));
    } else if (it.t === 'button') {
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.2, class: 'b-switch' }), live.cap = s('circle', { cx: 1, cy: -1.5, r: 0.85, class: 'b-cap-key' + (it.on ? ' down' : ''), 'data-act': 'press' }));
    } else if (it.t === 'pot') {
      const a = (-135 + 270 * (it.turn ?? 0.5)) * Math.PI / 180;
      g.append(s('rect', { x: l, y: t, width: r - l, height: d - t, rx: 0.3, class: 'b-switch' }), s('circle', { cx: 1, cy: 0, r: 0.7, class: 'b-knob' }), s('line', { x1: 1, y1: 0, x2: 1 + 0.6 * Math.sin(a), y2: -0.6 * Math.cos(a), class: 'b-knobline' }));
    } else if (it.t === 'label') {
      g.append(s('text', { x: 0, y: 0.3, class: 'b-label', text: it.text || 'Label' }));
    }
    live.smoke = s('g', { class: 'b-smoke', display: 'none' }, s('circle', { cx: (l + r) / 2, cy: t, r: 0.8 }), s('circle', { cx: (l + r) / 2 + 0.6, cy: t - 1, r: 1 }));
    g.append(live.smoke);
    draw.set(it.id, live);
    return g;
  }
  function render(list = items) {
    draw.clear(); const bs = [], low = [], high = [];
    for (const it of list) {
      if (it.t === 'board') bs.push(drawBoard(it));
      else if (it.t === 'wire') low.push(drawWire(it));
      else if (it.p) low.push(drawTwo(it));
      else high.push(drawPart(it));
    }
    gBoards.replaceChildren(...bs); gLow.replaceChildren(...low); gHigh.replaceChildren(...high);
    for (const id of sel) draw.get(id)?.g.classList.add('sel');
    empty.hidden = list.length > 0;
    live(true);
  }

  /* ---------- What changes while the bench runs ---------- */
  let lastHelp = 0;
  function live(all) {
    for (const [id, d] of draw) {
      const p = b.parts.get(id);
      if (d.lens) { const i = p?.e?.i || 0, on = !p?.dead && i > 3e-4; d.glow.setAttribute('opacity', on ? clamp(0.25 + Math.sqrt(i / 0.012) * 0.6, 0, 1).toFixed(2) : 0); cls(d.lens, 'lit', on); }
      if (d.lamps) for (const q of d.lamps) { const i = b.parts.get(q.id)?.e?.i || 0; q.glow.setAttribute('opacity', i > 3e-4 ? clamp(0.3 + Math.sqrt(i / 0.01) * 0.6, 0, 1).toFixed(2) : 0); }
      if (d.screen && p) { say(d.screen, p.dead ? 'dead' : p.e ? (b.V[p.n[0]] - b.V[p.n[1]]).toFixed(2) + ' V' : 'off'); say(d.amps, p.e ? H.amps(p.amps) : ''); }
      if (d.cap) cls(d.cap, 'down', !!p?.pos);
      if (p?.heat && d.g) { const [, , warm, smoke] = p.heat; cls(d.g, 'warm', !p.dead && p.T > warm); cls(d.g, 'hot', !p.dead && p.T > (warm + smoke) / 2); cls(d.g, 'dead', p.dead); if (d.smoke) d.smoke.setAttribute('display', p.T > smoke && !p.dead || p.dead && p.T > 60 ? 'inline' : 'none'); }
      if (d.line && (showLevels || all)) {
        const lvl = showLevels ? b.level(b.net(...d.at)) : '';
        d.line.setAttribute('class', 'b-wire' + (lvl ? ' lv-' + lvl : ''));
      }
    }
    const now = performance.now();
    if (all || now - lastHelp > 200) { lastHelp = now; readings(); if (inside) inside(); if (hover) showPinout(hover); }
    say(clockText, 'Bench time ' + time(b.t));
    undoB.disabled = !back.length; redoB.disabled = !fwd.length;
  }
  const time = ns => ns < 1e3 ? ns.toFixed(0) + ' ns' : ns < 1e6 ? (ns / 1e3).toFixed(1) + ' µs' : ns < 1e9 ? (ns / 1e6).toFixed(1) + ' ms' : (ns / 1e9).toFixed(2) + ' s';

  /* ---------- The simulation ---------- */
  function reload() {
    const t = performance.now(); b.load(items, dead); dead = [];
    if (b.watch) { b.watch.net = b.net(...b.watch.at); b.watch.level = b.level(b.watch.net); }
    return performance.now() - t;
  }
  function frame(t) {
    frameId = requestAnimationFrame(frame);
    const dt = Math.min(100, t - (lastFrame || t)); lastFrame = t;
    if (running && dt > 0) {
      const want = dt * speed, got = b.run(want, 12);
      pace = 0.9 * pace + 0.1 * (got / want);
      say(slowText, pace < 0.85 ? `Your computer cannot keep up: bench time runs at ${Math.max(1, Math.round(pace * 100))} % of the speed you chose.` : '');
      if (b.died.length) { const d = b.died.splice(0); say2(`${H.list(d)} ${d.length > 1 ? 'have' : 'has'} died of heat. Select it to see why, and replace it.`); render(); }
    }
    live(false);
  }
  function setRun(on) { running = on; runB.textContent = on ? 'Stop' : 'Run'; runB.classList.toggle('main', !on); stepB.disabled = on; pace = 1; if (!on) say(slowText, ''); }
  function stepOnce() { const did = b.step(); say2(did ? `Next change at ${time(b.t)}.` : 'Nothing changes within the next second of bench time.'); live(true); }

  /* ---------- Editing, with undo ---------- */
  function commit(next, keep) {
    back.push({ items, sel: [...sel] }); if (back.length > 200) back.shift(); fwd = [];
    items = next; if (!keep) sel = new Set([...sel].filter(id => items.some(i => i.id === id)));
    const ms = reload(); render(); inspect(); save();
    if (ms > 150) say2(`This bench is large: each change takes ${Math.round(ms)} ms to work out.`);
  }
  function undo() { const s = back.pop(); if (!s) return; fwd.push({ items, sel: [...sel] }); items = s.items; sel = new Set(s.sel); reload(); render(); inspect(); save(); }
  function redo() { const s = fwd.pop(); if (!s) return; back.push({ items, sel: [...sel] }); items = s.items; sel = new Set(s.sel); reload(); render(); inspect(); save(); }
  function select(ids, add) {
    if (!add) sel = new Set();
    for (const id of ids) { const it = items.find(i => i.id === id); if (!it) continue; if (it.g) items.filter(i => i.g === it.g).forEach(i => sel.add(i.id)); else sel.add(id); }
    spot = null; for (const [id, d] of draw) cls(d.g, 'sel', sel.has(id)); overlay(); inspect();
  }
  function removeSel() {
    if (!sel.size) return say2('Select something first.');
    const { all } = L.along(items, sel); commit(items.filter(i => !all.has(i.id))); say2(`Removed ${all.size === 1 ? [...all][0] : all.size + ' parts and wires'}.`); sel = new Set(); inspect();
  }
  function turnSel() {
    if (!sel.size) return say2('Select something to turn.');
    const r = L.rotate(items, sel); if (r.why) return say2(r.why); commit(r.items, true);
  }
  function copySel() {
    if (!sel.size) return say2('Select something to copy.');
    const ids = L.withWiring(items, sel); clip = { list: items.filter(i => ids.has(i.id)), rails: L.onRail(items, items.filter(i => ids.has(i.id))) };
    say2(`Copied ${clip.list.length === 1 ? clip.list[0].id : clip.list.length + ' parts and wires'}, with their wiring. Paste puts them beside the original.`);
  }
  function paste() {
    if (!clip) return say2('Copy something first.');
    const bodies = clip.list.map(L.body), w = Math.max(...bodies.map(q => q[2])) - Math.min(...bodies.map(q => q[0])), hgt = Math.max(...bodies.map(q => q[3])) - Math.min(...bodies.map(q => q[1]));
    const tries = []; for (let k = 1; k < 30; k++) tries.push([Math.ceil(k * 2), 0], [0, Math.ceil(k * 2)], [Math.ceil(w) + 2 * k, 0], [0, Math.ceil(hgt) + 2 * k]);
    for (const [dx, dy] of tries) {
      const twin = L.seat(items, L.copy(items, clip.list, dx, dy), clip.rails);
      if (!L.fits(items, twin)) { commit([...items, ...twin]); select(twin.map(i => i.id)); return say2(`Pasted ${twin.length === 1 ? 'as ' + twin[0].id : twin.length + ' parts and wires'}.`); }
    }
    say2('There is no free place for the copy nearby. Make room, or add a breadboard.');
  }
  function group(on) {
    if (sel.size < 2 && on) return say2('Select two or more things to group them.');
    const g = on ? Math.max(0, ...items.map(i => i.g || 0)) + 1 : 0;
    commit(items.map(i => sel.has(i.id) ? (on ? { ...i, g } : (({ g: _, ...rest }) => rest)(i)) : i), true); say2(on ? 'Grouped. Clicking one selects all of them.' : 'Ungrouped.');
  }
  function change(id, more) { commit(items.map(i => i.id === id ? { ...i, ...more } : i), true); }

  /* ---------- Switches, buttons and knobs. These are not edits: they do not go into undo. ---------- */
  function flip(id, on) {
    const it = items.find(i => i.id === id); if (!it) return;
    if (!id.includes('/')) { b.flip(id, on); items = items.map(i => i.id === id ? { ...i, on: !!on } : i); b.items = items; } else b.flip(id, on);
    if (it.t === 'switch') draw.get(id)?.g.querySelector('.b-slider')?.setAttribute('x', on ? 1.15 : -0.15);
    if (!running) say2('Bench time is stopped. Press Run or Step to see what happens.');
    save();
  }
  function pressKey(id, on) { if (b.parts.has(id)) b.flip(id, on); if (!running && on) say2('Bench time is stopped. Press Run or Step to see what happens.'); }

  /* ---------- Pointer ---------- */
  let drag = null; const touches = new Map();
  svg.addEventListener('pointerdown', e => {
    svg.focus({ preventScroll: true });
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) { const [p, q] = [...touches.values()]; drag = { pinch: Math.hypot(p[0] - q[0], p[1] - q[1]), z: view.z }; return; }
    const at = grid(e), g = snap(at), target = e.target.closest?.('[data-id]'), id = target?.getAttribute('data-id'), act = e.target.getAttribute?.('data-act');
    try { svg.setPointerCapture(e.pointerId); } catch { /* not in every browser */ }
    if (e.button === 1 || e.button === 2) { drag = { pan: [e.clientX, e.clientY, view.cx, view.cy] }; return; }
    if (mode === 'place') return place(at, e);
    if (mode === 'wire') return wireClick(g);
    if (mode === 'probe') return probeAt(g);
    if (mode === 'meter') return meterAt(g);
    if (act === 'flip') { const it = items.find(i => i.id === id); flip(id, !it.on); return; }
    if (act === 'press') { if (held.has(id)) { held.delete(id); flip(id, 0); inspect(); } else { flip(id, 1); pressed.add(id); draw.get(id)?.cap?.classList.add('down'); } return; }
    if (act === 'key') { const k = e.target.getAttribute('data-key'); pressKey(k, 1); pressed.add(k); return; }
    if (act === 'power') { const it = items.find(i => i.id === id); change(id, { on: it.on === false }); return; }
    if (id && (items.find(i => i.id === id)?.t !== 'board' || e.altKey || sel.has(id) || !b.at(...g))) {
      const it = items.find(i => i.id === id);
      if (it.t === 'wire' && sel.size === 1 && sel.has(id)) {
        const end = [it.p[0], it.p[it.p.length - 1]].findIndex(q => Math.hypot(q[0] - at[0], q[1] - at[1]) < 0.6);
        if (end >= 0) { drag = { end, id, from: at }; return; }
        const k = segment(it, at); if (k >= 0) { drag = { bend: k, id, from: at, p: it.p }; return; }
      }
      if (!sel.has(id)) { select([id], e.shiftKey); showTab('part'); } else if (e.shiftKey) { sel.delete(id); select([...sel]); return; }
      drag = { move: true, from: g, dx: 0, dy: 0 }; return;
    }
    // A hole or the empty table
    if (e.shiftKey) { drag = { area: at, to: at }; return; }
    drag = { pan: [e.clientX, e.clientY, view.cx, view.cy], tap: g, id };
  });
  svg.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    const at = grid(e);
    if (drag?.pinch && touches.size === 2) { const [p, q] = [...touches.values()]; view.z = clamp(drag.z * Math.hypot(p[0] - q[0], p[1] - q[1]) / drag.pinch, 2, 60); return setView(); }
    if (!drag) { ghost(at); hoverAt(e); return; }
    if (drag.pan) { const [x, y, cx, cy] = drag.pan, dx = e.clientX - x, dy = e.clientY - y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; view.cx = cx - dx / view.z; view.cy = cy - dy / view.z; return setView(); }
    if (drag.area) { drag.to = at; return overlay(); }
    if (drag.move) {
      const [x, y] = snap(at), dx = x - drag.from[0], dy = y - drag.from[1]; if (dx === drag.dx && dy === drag.dy) return;
      // While dragging, only what moves is shifted on the page; wires with one loose end are laid again on release
      drag.dx = dx; drag.dy = dy; drag.next = dx || dy ? 1 : null; drag.along ||= L.along(items, sel);
      for (const id of drag.along.all) { const g = draw.get(id)?.g; if (g) { g.dataset.t ??= g.getAttribute('transform') || ''; g.setAttribute('transform', `translate(${dx} ${dy}) ${g.dataset.t}`); } }
      for (const id of drag.along.ends.keys()) { const g = draw.get(id)?.g; if (g) g.style.opacity = 0.35; }
      return;
    }
    if (drag.end !== undefined) { const it = items.find(i => i.id === drag.id), p = snap(at), a = drag.end ? it.p[0] : p, z = drag.end ? p : it.p[it.p.length - 1]; drag.next = items.map(i => i.id === it.id ? { ...i, p: L.route(items, a, z, it.id) } : i); render(drag.next); return; }
    if (drag.bend !== undefined) { const p = drag.p, flat = p[drag.bend][1] === p[drag.bend + 1][1], v = round2(flat ? at[1] : at[0]); drag.next = items.map(i => i.id === drag.id ? { ...i, p: L.bend(p, drag.bend, v) } : i); render(drag.next); }
  });
  const up = e => {
    touches.delete(e.pointerId);
    for (const id of pressed) { if (id.includes('/')) pressKey(id, 0); else if (!held.has(id)) { flip(id, 0); draw.get(id)?.cap?.classList.remove('down'); } }
    pressed.clear();
    const d = drag; drag = null; if (!d) return;
    if (d.pinch) return;
    if (d.pan && !d.moved && d.tap) { pointAt(d.tap); return; }
    if (d.area) { areaSelect(d.area, d.to); return overlay(); }
    if (d.move && d.next) {
      d.next = L.shift(items, sel, d.dx, d.dy);
      const { all } = L.along(items, sel), why = L.fits(d.next.filter(i => !all.has(i.id)), d.next.filter(i => all.has(i.id)));
      if (why) { say2(why); return render(); }
      return commit(d.next, true);
    }
    if (d.end !== undefined && d.next) { const w = d.next.find(i => i.id === d.id), why = L.fits(d.next.filter(i => i.id !== d.id), [w]); if (why) { say2(why); return render(); } return commit(d.next, true); }
    if (d.bend !== undefined && d.next) return commit(d.next, true);
    if (d.end !== undefined || d.bend !== undefined) render();
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => { hover = null; pinout.hidden = true; gGhost.replaceChildren(); });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  svg.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, grid(e)); }, { passive: false });
  // The straight piece of a wire under the pointer
  function segment(it, [x, y]) { for (let k = 0; k < it.p.length - 1; k++) { const [a, c] = [it.p[k], it.p[k + 1]]; if (Math.abs(a[1] - c[1]) < 1e-9 && Math.abs(y - a[1]) < 0.4 && x > Math.min(a[0], c[0]) && x < Math.max(a[0], c[0]) || Math.abs(a[0] - c[0]) < 1e-9 && Math.abs(x - a[0]) < 0.4 && y > Math.min(a[1], c[1]) && y < Math.max(a[1], c[1])) return k; } return -1; }
  function areaSelect(a, z) {
    const [l, t, r, d] = [Math.min(a[0], z[0]), Math.min(a[1], z[1]), Math.max(a[0], z[0]), Math.max(a[1], z[1])];
    const ids = items.filter(i => { const q = L.body(i); return i.t === 'board' ? q[0] >= l && q[2] <= r && q[1] >= t && q[3] <= d : q[0] < r && q[2] > l && q[1] < d && q[3] > t; }).map(i => i.id);
    select(ids); say2(ids.length ? `${ids.length} selected.` : 'Nothing in that area.');
  }
  // A click on a hole: every hole joined with it lights up
  function pointAt(g) {
    const k = b.at(...g);
    if (!k) { select([]); spot = null; overlay(); return; }
    sel = new Set(); for (const [, d] of draw) cls(d.g, 'sel', false);
    spot = g; overlay(); inspect(); showTab('part');
  }
  function joinedHoles(n) {
    const out = [];
    for (const key of b.strips[n] || []) { const id = key.slice(0, key.lastIndexOf(':')), bd = items.find(i => i.id === id && i.t === 'board'); if (bd) out.push(...S.holes(bd, key)); else { const it = items.find(i => i.id === id); if (it && posts(it)) out.push(legs(it)[posts(it).indexOf(key.slice(id.length + 1))]); } }
    return out.filter(Boolean);
  }
  // The holes of the metal strip under a point, also where nothing is plugged in yet
  function stripHoles(q) { const k = b.at(...q), bd = k && items.find(i => i.t === 'board' && i.id === k.slice(0, k.lastIndexOf(':'))); return bd ? S.holes(bd, k) : [q]; }
  function overlay() {
    const out = [];
    if (spot) { const n = b.net(...spot); for (const [x, y] of n === undefined ? stripHoles(spot) : joinedHoles(n)) out.push(s('rect', { x: x - 0.32, y: y - 0.32, width: 0.64, height: 0.64, class: 'b-joined' })); out.push(s('circle', { cx: spot[0], cy: spot[1], r: 0.55, class: 'b-spot' })); }
    if (drag?.area) { const [a, z] = [drag.area, drag.to]; out.push(s('rect', { x: Math.min(a[0], z[0]), y: Math.min(a[1], z[1]), width: Math.abs(a[0] - z[0]), height: Math.abs(a[1] - z[1]), class: 'b-area' })); }
    if (b.watch) out.push(s('path', { d: `M${b.watch.at[0]} ${b.watch.at[1]}l1.2 -2.4h1l-1.6 2.4z`, class: 'b-probe' }), s('circle', { cx: b.watch.at[0], cy: b.watch.at[1], r: 0.35, class: 'b-probetip' }));
    for (const [q, k] of [...(b.meter ? b.meter.at.map((q, k) => [q, k]) : []), ...(redLead ? [[redLead, 0]] : [])]) out.push(s('circle', { cx: q[0], cy: q[1], r: 0.45, class: 'b-lead ' + (k ? 'black' : 'red') }));
    if (first && (mode === 'wire' || mode === 'place')) out.push(s('circle', { cx: first[0], cy: first[1], r: 0.5, class: 'b-first' }));
    gOver.replaceChildren(...out);
  }

  /* ---------- Hovering a chip shows its pins ---------- */
  function hoverAt(e) {
    const id = e.target.closest?.('[data-id]')?.getAttribute('data-id'), it = items.find(i => i.id === id);
    if (!it || !CHIPS[it.t] || mode === 'place') { hover = null; pinout.hidden = true; return; }
    hover = id; showPinout(id, e);
  }
  function chipPins(id, big) {
    const p = b.parts.get(id), c = CHIPS[p.t], n = c.pins.length, half = n / 2, w = big ? 260 : 220, rowH = 20, hgt = half * rowH + 16;
    const lv = k => b.level(p.n[k]) || 'open', g = s('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'b-pins', role: 'img', 'aria-label': `Pins of ${p.t}` });
    g.append(s('rect', { x: w / 2 - 34, y: 4, width: 68, height: hgt - 8, rx: 4, class: 'b-pinsbody' }), s('path', { d: `M${w / 2 - 8} 4a8 8 0 0 0 16 0`, class: 'b-pinsnotch' }));
    if (c.row) { c.pins.forEach((name, k) => g.append(s('text', { x: w / 2, y: 22 + k * rowH, 'text-anchor': 'middle', class: 'lv-' + lv(k), text: `${k + 1} ${name}` }))); return g; }
    for (let k = 0; k < n; k++) {
      const left = k < half, row = left ? k : n - 1 - k, y = 22 + row * rowH, name = c.pins[k];
      g.append(s('text', { x: left ? w / 2 - 40 : w / 2 + 40, y, 'text-anchor': left ? 'end' : 'start', class: 'lv-' + lv(k), text: left ? `${name} ${k + 1}` : `${k + 1} ${name}` }));
    }
    g.append(s('text', { x: w / 2, y: hgt / 2 + 4, 'text-anchor': 'middle', class: 'b-pinsname', text: p.t }));
    return g;
  }
  function showPinout(id, e) {
    const p = b.parts.get(id); if (!p?.chip) { pinout.hidden = true; return; }
    pinout.replaceChildren(h('p', { text: `${id}: ${p.t}, ${p.chip.about}. Pin 1 is next to the notch.` }), chipPins(id), h('p', { class: 'hint', text: 'Red: high. Grey: low. Yellow: in between. Dashed: nothing holds it. Click the chip to see its gates at work.' }));
    if (e) { const r = stage.getBoundingClientRect(); pinout.style.left = Math.min(Math.max(0, (r.width || 900) - 280), e.clientX - (r.left || 0) + 16) + 'px'; pinout.style.top = Math.max(0, e.clientY - (r.top || 0) - 40) + 'px'; }
    pinout.hidden = false;
  }

  /* ---------- Tools ---------- */
  function setMode(m, k) {
    mode = m; kind = k || null; first = null; gGhost.replaceChildren();
    for (const id in tools) tools[id].setAttribute('aria-pressed', id === m);
    svg.dataset.mode = m;
    say2({ select: 'Click a part to select it, drag to move it. Click a hole to see what it is joined with. Drag the table to move around; Shift and drag selects an area.', wire: 'Click a hole or terminal, then the next. The wire finds its own way. Esc stops.', probe: 'Touch any point. This probe reads the simulation and never disturbs the circuit.', meter: `Click where the red lead goes, then the black lead. It measures ${meterMode.value === 'volt' ? 'volts' : meterMode.value === 'amp' ? 'amperes' : 'ohms'}.`, place: !kind ? '' : two(kind.t) ? `${kind.name}: click where the ${{ led: 'long leg (+)', diode: 'anode (the end without the ring)', cap: kind.more.uf >= 1 ? '+ leg' : 'first leg' }[kind.t] || 'first leg'} goes, then the other leg. Esc stops.` : `Click on the bench to put down ${kind.name}. Esc stops.` }[m]);
    if (m !== 'place') overlay();
  }
  // A new item of this kind, standing at the pointer
  function candidate(at) {
    const k = kind, [gx, gy] = at, id = L.namer(items)(k.t), base = { id, t: k.t, ...k.more };
    if (k.t === 'board') return { ...base, x: Math.round(gx - (k.more.n - 1) / 2), y: Math.round(gy - 9.5), r: 0 };
    if (CHIPS[k.t] && !CHIPS[k.t].row) return { ...base, x: Math.round(gx - (CHIPS[k.t].pins.length / 2 - 1) / 2), y: Math.round(gy + 1.5), r: 0 };
    if (MODULES[k.t]) return { ...base, x: Math.round(gx - MODULES[k.t].size[0] / 2), y: Math.round(gy - MODULES[k.t].size[1] / 2), r: 0 };
    if (k.t === 'supply') return { ...base, x: Math.round(gx + 4), y: Math.round(gy - 1.5), r: 0 };
    if (k.t === 'button') return { ...base, x: Math.round(gx - 1), y: Math.round(gy + 1.5), r: 0 };
    if (k.t === 'label') return { ...base, x: round2(gx), y: round2(gy), r: 0 };
    return { ...base, x: Math.round(gx - 1), y: Math.round(gy), r: 0 };
  }
  const two = t => ['led', 'resistor', 'cap', 'diode'].includes(t);
  function ghost(at) {
    if (mode === 'wire' && first) { const p = L.route(items, first, snap(at)); gGhost.replaceChildren(s('polyline', { points: p.map(q => q.join(',')).join(' '), class: 'b-wire ghost', style: `--w: var(--wire-${color})` })); return; }
    if (mode !== 'place' || !kind) return;
    if (two(kind.t)) { const z = snap(at); gGhost.replaceChildren(first ? s('line', { x1: first[0], y1: first[1], x2: z[0], y2: z[1], class: 'b-ghostline' }) : s('circle', { cx: z[0], cy: z[1], r: 0.4, class: 'b-ghostline' })); return; }
    const it = candidate(at), why = L.fits(items, [it]), q = L.body(it);
    gGhost.replaceChildren(s('rect', { x: q[0], y: q[1], width: q[2] - q[0], height: q[3] - q[1], class: 'b-ghost ' + (why ? 'no' : 'yes') }));
  }
  function place(at) {
    if (two(kind.t)) {
      const g = snap(at);
      if (!first) { if (L.used(items).has(g.join())) return say2('There is already something in that hole. Each hole takes one leg.'); first = g; overlay(); return say2(`Now click where the ${kind.t === 'led' ? 'short leg (−)' : kind.t === 'diode' ? 'cathode (the end with the ring)' : kind.t === 'cap' && kind.more.uf >= 1 ? '− leg' : 'other leg'} goes.`); }
      if (g[0] === first[0] && g[1] === first[1]) return say2('The two legs need two different holes.');
      const it = { id: L.namer(items)(kind.t), t: kind.t, ...kind.more, p: [first, g] }, why = L.fits(items, [it]); first = null; gGhost.replaceChildren();
      if (why) { overlay(); return say2(why); }
      commit([...items, it]); select([it.id]); return say2(`${it.id} is in. Click again to put down another, or press Esc.`);
    }
    const it = candidate(at), why = L.fits(items, [it]); if (why) return say2(why);
    commit([...items, it]); select([it.id]);
    if (it.t === 'label') { setMode('select'); showTab('part'); return; }
    say2(`${it.id} is on the bench. Click again to put down another, or press Esc.`);
  }
  function wireClick(g) {
    const ok = q => b.at(...q) || L.terminals(items).has(q.join()) ? (L.free(items, ...q) || null) : q;
    if (!first) { const a = ok(g); if (!a) return say2('That row of five is full.'); first = a; overlay(); return say2(`From ${placeName(...a)}. Now click where it goes.`); }
    const z = ok(g); if (!z) return say2('That row of five is full.');
    if (z[0] === first[0] && z[1] === first[1]) { first = null; overlay(); return say2('Stopped.'); }
    const w = { id: L.namer(items)('wire'), t: 'wire', color, p: L.route(items, first, z) }, why = L.fits(items, [w]); first = null; gGhost.replaceChildren();
    if (why) { overlay(); return say2(why); }
    commit([...items, w]); say2(`${w.id}: from ${placeName(...w.p[0])} to ${placeName(...z)}.`);
  }

  /* ---------- Logic probe and meter ---------- */
  function probeAt(g) { b.watch = { at: g, count: 0, level: '', net: b.net(...g) }; b.watch.level = b.level(b.watch.net); overlay(); readings(); }
  // The red lead waits on the page until the black one is placed: only then is the meter part of the circuit
  let redLead = null;
  function meterAt(g) {
    if (!redLead) { redLead = g; if (b.meter) { b.meter = null; reload(); } overlay(); readings(); return say2('Now click where the black lead goes.'); }
    b.meter = { at: [redLead, g], mode: meterMode.value }; redLead = null; reload(); overlay(); readings(); say2('');
  }
  function readings() {
    const out = [];
    if (b.watch) {
      const w = b.watch, n = w.net = b.net(...w.at), r = n === undefined ? null : H.look(b, n), word = !r ? 'NOTHING HERE' : r.kind === 'float' ? 'FLOATING' : r.level === 'between' ? 'NOT VALID' : r.level.toUpperCase();
      out.push(h('div', { class: 'b-probebox' }, h('b', { text: 'Probe' }), h('span', { class: 'b-probeword lv-' + (r ? r.kind === 'float' ? 'open' : r.level : 'open'), text: word }), h('span', { text: r ? H.volts(r.v) : '' }), h('span', { text: `${w.count} ${w.count === 1 ? 'change' : 'changes'}` }), button('Away', () => { b.watch = null; overlay(); readings(); })));
    }
    if (b.meter) {
      const m = b.meter, [a, z] = m.at, na = a && b.net(...a), nz = z && b.net(...z); let text = 'Black lead not placed yet';
      if (a && z) {
        if (na === undefined || nz === undefined) text = 'A lead touches nothing.';
        else if (m.mode === 'volt') text = H.volts(b.V[na] - b.V[nz]);
        else if (m.mode === 'amp') text = m.e ? H.amps(m.e.i) + (m.e.i < -1e-6 ? ' (backwards)' : '') : '—';
        else { const v = b.V[na] - b.V[nz], i = (2.5 - v) / 2500; text = i < 1e-7 || v < 0 ? 'more than 10 MΩ' : v < 1e-4 ? '0 Ω' : H.ohms(v / i); if (b.supplies.some(p => p.e)) text += ' (measured with the supply on: not a fair reading)'; }
      }
      out.push(h('div', { class: 'b-meterbox' }, h('b', { text: { volt: 'Volts', amp: 'Amperes', ohm: 'Ohms' }[m.mode] }), h('span', { class: 'b-meterval', text }), button('Away', () => { b.meter = null; reload(); overlay(); readings(); })));
    }
    readout.replaceChildren(...out); readout.hidden = !out.length;
  }

  /* ---------- Keys ---------- */
  svg.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
    if (ctrl && k === 'y') { e.preventDefault(); return redo(); }
    if (ctrl && k === 'c') { e.preventDefault(); return copySel(); }
    if (ctrl && k === 'v') { e.preventDefault(); return paste(); }
    if (ctrl && k === 'd') { e.preventDefault(); copySel(); return paste(); }
    if (ctrl && k === 'a') { e.preventDefault(); return select(items.map(i => i.id)); }
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); return removeSel(); }
    if (k === 'escape') { setMode('select'); select([]); return; }
    if (ctrl) return;
    if (k === 'r') return turnSel();
    if (k === 'w') return setMode('wire');
    if (k === 'v') return setMode('select');
    if (k === 'p') return setMode('probe');
    if (k === 'm') return setMode('meter');
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (arrow) {
      e.preventDefault();
      if (!sel.size) { view.cx += arrow[0] * 3; view.cy += arrow[1] * 3; return setView(); }
      const next = L.shift(items, sel, ...arrow), { all } = L.along(items, sel), why = L.fits(next.filter(i => !all.has(i.id)), next.filter(i => all.has(i.id)));
      return why ? say2(why) : commit(next, true);
    }
  });

  /* ---------- The inspector ---------- */
  function field(label, input) { return h('label', { class: 'b-field' }, h('span', { text: label }), input); }
  function num(value, set, attrs = {}) { return h('input', { type: 'number', value, step: 'any', ...attrs, onchange: e => { const v = +e.target.value; if (isFinite(v)) set(v); } }); }
  function inspect() {
    const pane = panes.part, out = []; inside = null;
    if (spot) {
      const n = b.net(...spot), hs = n === undefined ? [] : joinedHoles(n);
      out.push(h('h2', { text: placeName(...spot) }), h('p', { text: n === undefined ? `Nothing is plugged in here yet. ${stripHoles(spot).length > 1 ? `Its ${stripHoles(spot).length} holes are joined inside the board, shown on the bench.` : ''}` : `${hs.length} ${hs.length === 1 ? 'hole is' : 'holes and terminals are'} joined with it, shown on the bench.` }));
      out.push(h('div', { class: 'bar' }, button('Explain what is happening here', () => { const box = $('.b-explain', pane); box.replaceChildren(...H.explainNet(b, n).map(t => rich(t))); })), h('div', { class: 'b-explain' }));
    } else if (sel.size === 1) {
      const id = [...sel][0], it = items.find(i => i.id === id), p = b.parts.get(id), c = CHIPS[it.t], m = MODULES[it.t];
      out.push(h('h2', { text: `${id}: ${c ? `${it.t}, ${c.about}` : m ? m.about : H.NAME[it.t]}` }));
      if (p?.dead) out.push(h('p', { class: 'b-bad', text: `${id} is dead from heat.` }), button('Replace it, free of charge', () => { b.parts.delete(id); reload(); render(); inspect(); say2(`${id} is new. If the reason is still there, it will die again.`); }, { class: 'main' }));
      const props = h('div', { class: 'b-props' });
      if (it.t === 'resistor') props.append(field('Ohms', num(it.ohm, v => v > 0 && change(id, { ohm: v }), { min: 0.1 })));
      if (it.t === 'cap') props.append(field('Microfarads', num(it.uf, v => v > 0 && change(id, { uf: v }), { min: 0.000001 })));
      if (it.t === 'pot') props.append(field('Ohms', num(it.ohm, v => v > 0 && change(id, { ohm: v }))), field('Knob', h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: it.turn ?? 0.5, onchange: e => change(id, { turn: +e.target.value }) })));
      if (it.t === 'led') props.append(field('Colour', h('select', { onchange: e => change(id, { color: e.target.value }) }, Object.keys(S.LED).map(k => h('option', { value: k, text: k, selected: (it.color || 'red') === k })))));
      if (it.t === 'wire') props.append(field('Colour', h('select', { onchange: e => change(id, { color: e.target.value }) }, WIRE.map(k => h('option', { value: k, text: k, selected: it.color === k })))));
      if (it.t === 'supply') props.append(field('Volts', num(it.volts ?? 5, v => v >= 0 && change(id, { volts: Math.min(30, v) }), { min: 0, max: 30 })), button(it.on === false ? 'Switch on' : 'Switch off', () => change(id, { on: it.on === false })));
      if (it.t === 'CLOCK') props.append(field('Swings per second', num(it.hz || 1, v => v > 0 && change(id, { hz: Math.min(1e7, v) }))));
      if (it.t === 'label') props.append(field('Text', h('input', { type: 'text', value: it.text || '', onchange: e => change(id, { text: e.target.value.slice(0, 200) }) })));
      if (it.t === 'switch') props.append(button(it.on ? 'Flip to the left' : 'Flip to the right', () => { flip(id, !it.on); inspect(); }));
      if (it.t === 'button') props.append(h('label', { class: 'b-check' }, h('input', { type: 'checkbox', checked: held.has(id), onchange: e => { if (e.target.checked) { held.add(id); flip(id, 1); } else { held.delete(id); flip(id, 0); } } }), ' Keep pressed'));
      if (m) {
        for (const [k, , , text] of m.keys || []) props.append(h('label', { class: 'b-check' }, h('input', { type: 'checkbox', onchange: e => pressKey(id + '/' + k, e.target.checked) }), ` Keep "${text}" pressed`));
        for (const [k] of m.knobs || []) props.append(field(`Knob ${k}`, h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: it.set?.[k]?.turn ?? m.items.find(i => i.id === k)?.turn ?? 0.5, onchange: e => change(id, { set: { ...it.set, [k]: { ...it.set?.[k], turn: +e.target.value } } }) })));
        props.append(button('Take it apart on the bench', () => unpackPart(id)), h('p', { class: 'hint', text: `Inside: ${partsList(it.t)}.` }));
      }
      if (props.children.length) out.push(props);
      if (c && p && !c.row) { const box = h('div', { class: 'b-gates' }); out.push(h('h3', { text: 'Inside, as it is now' }), box); inside = () => gatesNow(id, box); inside(); }
      if (c?.sheet) out.push(h('p', {}, h('a', { href: c.sheet, target: '_blank', rel: 'noopener', text: `Datasheet of the ${it.t}` })));
      if (c?.note) out.push(h('p', { class: 'hint', text: c.note }));
      out.push(h('div', { class: 'bar' }, button('Explain what is happening here', () => { $('.b-explain', pane).replaceChildren(...H.explain(b, id).map(t => rich(t))); }), button('Turn', turnSel), button('Copy', copySel), button('Delete', removeSel)), h('div', { class: 'b-explain' }));
    } else if (sel.size > 1) {
      const anyG = items.some(i => sel.has(i.id) && i.g);
      out.push(h('h2', { text: `${sel.size} selected` }), h('div', { class: 'bar' }, button('Turn', turnSel), button('Copy', copySel), button('Delete', removeSel), button(anyG ? 'Ungroup' : 'Group', () => group(!anyG))));
    } else {
      out.push(h('h2', { text: 'Nothing selected' }), h('p', { text: 'Click a part to see it here, or a hole to see what it is joined with.' }));
    }
    // Always there: why is it not working, and how to see the levels
    const whyBox = h('div', { class: 'b-why' });
    out.push(h('h3', { text: 'Help, only when you ask' }), h('div', { class: 'bar' }, button("Why isn't it working?", () => whyAsk(whyBox)), h('label', { class: 'b-check' }, h('input', { type: 'checkbox', checked: showLevels, onchange: e => { showLevels = e.target.checked; live(true); } }), ' Colour the wires by level')), whyBox);
    pane.replaceChildren(...out);
  }
  function gatesNow(id, box) {
    const p = b.parts.get(id); if (!p?.chip) return;
    const d = p.chip, rows = p.gates.map((g, k) => {
      const out = d.pins[d.gates[k].out], lv = q => q.part.live ? (q.h ? 'high' : 'low') : 'off';
      return h('li', {}, ...g.ins.map(q => h('span', { class: 'lv-' + lv(q), text: `${d.pins[q.pin]} ${lv(q)}` })), h('span', { text: ` → ${g.kind} → ` }), h('span', { class: 'lv-' + (!p.live ? 'off' : g.out === S.OFF ? 'open' : g.out ? 'high' : 'low'), text: `${out} ${!p.live ? 'off' : g.out === S.OFF ? 'let go' : g.out ? 'high' : 'low'}` }));
    });
    box.replaceChildren(chipPins(id, true), h('p', { text: p.live ? `Supply ${H.volts(p.v)}.` : 'No working supply: the gates do nothing.' }), h('ol', { class: 'b-gatelist' }, rows));
  }
  function whyAsk(box) {
    const list = H.why(b, { paused: !running });
    const same = asked.list.length === list.length && asked.list.every((f, i) => f.hint === list[i].hint);
    if (!same) asked = { list, k: 0, deep: false }; else if (!asked.deep) asked.deep = true; else { asked.k = (asked.k + 1) % Math.max(1, list.length); asked.deep = false; }
    if (!list.length) { box.replaceChildren(h('p', { text: 'I find nothing wrong. If it still does not do what you want, ask "Explain what is happening here" on a part or a hole.' })); return; }
    const f = list[asked.k];
    box.replaceChildren(h('p', { class: 'b-hint', text: (list.length > 1 ? `${asked.k + 1} of ${list.length}. ` : '') + f.hint }), asked.deep ? rich(f.cause) : h('p', { class: 'hint', text: 'Ask again for the cause.' }));
    for (const [id, d] of draw) cls(d.g, 'flag', asked.deep && f.at.includes(id));
  }
  function partsList(t) {
    const count = {}; for (const i of MODULES[t].items) { const n = i.t === 'board' ? 'breadboard' : CHIPS[i.t] ? i.t : i.t === 'resistor' ? `resistor ${H.ohms(i.ohm)}` : i.t === 'led' ? `${i.color || 'red'} LED` : i.t === 'cap' ? `capacitor ${i.uf} µF` : H.NAME[i.t] || i.t; count[n] = (count[n] || 0) + 1; }
    return H.list(Object.entries(count).map(([n, k]) => `${k} × ${n}`));
  }
  function unpackPart(id) {
    const it = items.find(i => i.id === id), out = L.unpack(items, { ...it, x: it.x, y: it.y + MODULES[it.t].size[1] + 6 });
    let dy = 0; for (let k = 0; k < 200 && L.fits(items, out.map(i => i.p ? { ...i, p: i.p.map(([x, y]) => [x, y + dy]) } : { ...i, y: i.y + dy })); k++) dy += 4;
    const placed = out.map(i => i.p ? { ...i, p: i.p.map(([x, y]) => [x, y + dy]) } : { ...i, y: i.y + dy });
    commit([...items, ...placed]); select(placed.map(i => i.id)); say2(`The circuit inside ${id} is now on the bench, below it, from real parts. ${id} itself is still there.`);
  }

  /* ---------- The drawer ---------- */
  const DRAWER = [
    ['Boards and power', [['Breadboard, 830 holes', 'board', { n: 63 }], ['Half breadboard, 400 holes', 'board', { n: 30 }], ['Supply, 5 V', 'supply', { volts: 5, on: true }]]],
    ['Chips', Object.keys(CHIPS).filter(n => n !== 'CLOCK').map(n => [`${n}: ${CHIPS[n].about}`, n, {}]).concat([['Clock module, 1 swing per second', 'CLOCK', { hz: 1 }]])],
    ['Parts', [...[220, 330, 1000, 4700, 10000, 100000].map(o => [`Resistor ${H.ohms(o)}`, 'resistor', { ohm: o }]), ...Object.keys(S.LED).map(c => [`LED, ${c}`, 'led', { color: c }]),
      ['Capacitor 0.1 µF', 'cap', { uf: 0.1 }], ['Capacitor 10 µF (has a + leg)', 'cap', { uf: 10 }], ['Diode 1N4148', 'diode', {}], ['Potentiometer 10 kΩ', 'pot', { ohm: 10000, turn: 0.5 }], ['Switch', 'switch', { on: false }], ['Button', 'button', { on: false }], ['Label', 'label', { text: 'Label' }]]],
    ['Probes', Object.keys(MODULES).filter(n => /^Probe|TestPoints/.test(n)).map(n => [`${n}: ${MODULES[n].about}`, n, {}])],
  ];
  function drawerPane() {
    const find = h('input', { type: 'search', placeholder: 'Search, for example NAND or 330', 'aria-label': 'Search the drawer' }), list = h('div', { class: 'b-drawer' });
    const fill = () => {
      const q = find.value.trim().toLowerCase();
      list.replaceChildren(...DRAWER.map(([group, entries]) => { const hits = entries.filter(([name, t]) => !q || (name + ' ' + t).toLowerCase().includes(q)); return hits.length ? h('div', {}, h('h3', { text: group }), h('div', { class: 'b-entries' }, hits.map(([name, t, more]) => button(name, () => { setMode('place', { name, t, more }); if (matchMedia('(max-width: 1179px)').matches) stage.scrollIntoView({ block: 'center' }); })))) : null; }));
    };
    find.addEventListener('input', fill); fill();
    panes.drawer.replaceChildren(h('p', { class: 'hint', text: 'As many as you like. Pick one, then click on the bench. A resistor, LED, capacitor or diode takes two clicks: one for each leg.' }), find, list);
  }

  /* ---------- Projects: autosave, export, import ---------- */
  const loadJSON = (k, d) => { try { return JSON.parse(store.get(k)) ?? d; } catch { return d; } };
  const projects = () => loadJSON('bench.projects', []);
  let saveTimer = 0;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 600); }
  function saveNow() {
    if (!project) return; const list = projects(), at = list.findIndex(p => p.id === project.id), row = { id: project.id, name: project.name, when: Date.now(), parts: items.length };
    if (at < 0) list.unshift(row); else list[at] = row;
    store.set('bench.projects', JSON.stringify(list)); store.set('bench.p.' + project.id, JSON.stringify({ items, dead: [...b.parts.values()].filter(p => p.dead).map(p => p.id) })); store.set('bench.last', project.id);
  }
  function open(id) {
    saveNow(); const row = projects().find(p => p.id === id); if (!row) return;
    const data = loadJSON('bench.p.' + id, { items: [] }); let list = [];
    try { list = L.check(data.items || []); } catch (e) { say2('This project could not be read: ' + e.message); }
    start(row, list, data.dead || []); say2(`Opened "${row.name}".`);
  }
  function start(row, list, gone = []) {
    project = { id: row.id, name: row.name }; items = list; sel = new Set(); back = []; fwd = []; spot = null; first = null; held = new Set();
    b = new S.Bench({ seed: Date.now() % 1e6 }); dead = gone; reload(); render(); fit(); inspect(); setMode('select');
    say(projName, project.name); saveNow(); if (!panes.files.hidden) filesPane();
  }
  function newProject(name, list = []) { start({ id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name }, list); }
  function filesPane() {
    const list = projects(), name = h('input', { type: 'text', value: project?.name || '', 'aria-label': 'Name of this project', onchange: e => { project.name = e.target.value.trim().slice(0, 80) || 'Bench'; say(projName, project.name); saveNow(); filesPane(); } });
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => { const f = e.target.files[0]; if (!f) return; try { if (f.size > 20e6) throw Error('This file is too large.'); const data = JSON.parse(await (f.text ? f.text() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsText(f); }))), got = L.check(Array.isArray(data) ? data : data.items); newProject(String(data.name || f.name.replace(/\.json$/i, '').replace(/\.bench$/i, '')).slice(0, 80), got); say2(`Opened "${project.name}" from the file: ${got.length} parts and wires.`); } catch (err) { say2('This file cannot be opened. ' + (err instanceof SyntaxError ? 'It is not a bench file.' : err.message)); } e.target.value = ''; } });
    let sure = null;
    const rows = list.map(p => h('li', { class: p.id === project?.id ? 'now' : '' }, h('span', { text: `${p.name} · ${p.parts} ${p.parts === 1 ? 'part' : 'parts'}` }), p.id === project?.id ? h('em', { text: 'open now' }) : button('Open', () => open(p.id)),
      button('Delete', function () { if (sure !== p.id) { sure = p.id; this.textContent = 'Really delete?'; return; } store.set('bench.projects', JSON.stringify(projects().filter(q => q.id !== p.id))); try { localStorage.removeItem('bench8.bench.p.' + p.id); } catch { /* private mode */ } if (p.id === project.id) { const rest = projects(); if (rest.length) open(rest[0].id); else newProject('My bench'); } else filesPane(); })));
    panes.files.replaceChildren(field('This project', name), h('div', { class: 'bar' }, button('New empty bench', () => { newProject('Bench ' + (list.length + 1)); filesPane(); }), button('Save a copy', () => { newProject(project.name + ' (copy)', items); filesPane(); }), button('Export as a file', exportFile), button('Copy as text', copyText), button('Open a file', () => file.click()), file),
      h('p', { class: 'hint', text: 'Every change is saved on this device by itself. Export a file to keep it elsewhere or to give it to someone. Where downloads are blocked, Copy as text and paste it into a file ending in .json.' }), h('ul', { class: 'b-projects plain' }, rows));
  }
  const fileText = () => JSON.stringify({ format: 'open-bench', version: 1, name: project.name, items }, null, 1);
  async function copyText() { try { await navigator.clipboard.writeText(fileText()); say2('Copied. Paste it into a text file ending in .json to keep it.'); } catch { say2('This browser did not allow copying here.'); } }
  function exportFile() {
    const blob = new Blob([fileText()], { type: 'application/json' }), a = h('a', { href: URL.createObjectURL(blob), download: (project.name.replace(/[^\w -]+/g, '').trim() || 'bench') + '.bench.json' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say2('The file is in your downloads.');
  }

  /* ---------- Guided builds ---------- */
  function table(t) {
    if (t.steps) return h('table', { class: 'b-table' }, h('tr', {}, h('th', { text: 'Step' }), h('th', { text: 'Wanted' }), h('th', { text: 'Got' })), t.steps.map(r => h('tr', { class: r.got === r.want ? '' : 'miss' }, rich(r.step, 'td'), h('td', { text: r.want ? 'lit' : 'dark' }), h('td', { text: r.got ? 'lit' : 'dark' }))));
    return h('table', { class: 'b-table' }, h('tr', {}, ...t.head.map(x => h('th', { text: x })), h('th', { text: 'wanted' })), t.table.map(r => h('tr', { class: r.got === r.want ? '' : 'miss' }, ...r.in.map(v => h('td', { text: v ? 'high' : 'low' })), h('td', { text: r.got === null ? 'flickers' : r.got ? 'lit' : 'dark' }), h('td', { text: r.want ? 'lit' : 'dark' }))));
  }
  function buildsPane() {
    const list = H.GUIDES.map((g, k) => {
      const result = h('div', { class: 'b-result', role: 'status' });
      return h('details', { class: 'b-guide' }, h('summary', {}, h('b', { text: `${k + 1}. ${g.title}` }), h('span', { text: ' ' + g.goal })),
        h('p', { text: g.idea }), h('ol', {}, g.steps.map(t => h('li', { text: t }))),
        h('div', { class: 'bar' }, button('Start on an empty bench', () => { newProject(`Build ${k + 1}: ${g.title}`); say2(`A new, empty bench for "${g.title}". Your other benches are saved under Projects.`); }, { class: 'main' }),
          button('Check my build', () => { result.replaceChildren(h('p', { text: 'Trying it out on a copy of your bench…' })); setTimeout(() => { const r = g.check(items); result.className = 'b-result ' + (r.ok ? 'good' : 'no'); result.replaceChildren(rich((r.ok ? 'It works. ' : 'Not yet. ') + r.text), r.table ? table(r.table) : null, r.ok ? h('p', { text: g.then }) : null); }, 20); }),
          button('Show the finished circuit', () => { newProject(`Build ${k + 1}, finished`, L.lay(H.parse(g.finished))); say2('The finished circuit is on a bench of its own. Your build is saved under Projects.'); })),
        result);
    });
    panes.builds.replaceChildren(h('p', { text: 'Each build is checked by what it does, not by how it is wired: I flip your switches and press your buttons on a copy of your bench, and watch the LED.' }), ...list,
      h('p', { class: 'hint', text: 'More builds come later: a 555 clock, an adder, registers, a bus, a counter, RAM, and then the whole computer.' }));
  }

  /* ---------- The probe workshop ---------- */
  const STEPS = [
    { v: 'Probe1', title: 'Your probe from real parts', text: 'Two test wires, as you built it. Red: tip, 330 Ω, red LED, ground. Green: 5 V, 330 Ω, green LED, tip. Touch each point with one wire at a time and find out where it fails.', real: true, wires: ['RED', 'GREEN'],
      asks: [
        { q: 'Touch FLOATING (an open input) with the red wire, then with the green wire. What do the lamps show?', options: ['Red lights', 'Green lights', 'Neither lights'], right: 2, point: 'open', tipWire: 'RED', why: 'Neither lights, and that looks exactly like touching nothing. This probe cannot tell an open wire from no wire.' },
        { q: 'BETWEEN is at 1.5 V: neither a proper low nor a proper high. Touch it with the green wire. What happens?', options: ['Green lights, as for a low', 'Nothing lights', 'Both light'], right: 0, point: 'mid', tipWire: 'GREEN', why: 'The green lamp lights as if the point were low. The probe shows no "in between": it only shows whether enough current flows.' },
        { q: 'FAST CLOCK swings 10,000 times per second. What do you see with the red wire?', options: ['It blinks fast', 'A steady glow at about half brightness', 'Nothing'], right: 1, point: 'fast', tipWire: 'RED', why: 'Your eye averages it: a steady half glow. You cannot tell a fast clock from a weak voltage.' },
        { q: 'HIGH is a 74LS output, at about 3.7 V on its own. Touch it with the red wire. What happens to the output?', options: ['It stays at 3.7 V', 'It sinks to about 3.2 V', 'It falls to 0 V'], right: 1, point: 'high', tipWire: 'RED', why: 'It sinks to about 3.2 V: the red lamp draws around 4 mA from an output that the datasheet promises only 0.4 mA. Touch the same point with the Probe tool or the meter to see the voltage.' },
        { q: 'LATCH is the set input of a latch, held low by 1 kΩ. Touch it with the green wire and watch the lamp Q on the box.', options: ['Nothing changes', 'The latch sets itself'], right: 1, point: 'latch', tipWire: 'GREEN', why: 'The green wire pushes current from 5 V into the point and lifts it above 2 V. The probe changed the circuit it was meant to watch.' },
      ] },
    { v: 'Probe2', title: 'One tip', text: 'Two wires are clumsy. Here both are joined into one tip, so red and green watch the same point.', wires: ['TIP'],
      asks: [{ q: 'With one tip, what do the lamps show on FLOATING?', options: ['Both dark', 'Both glow weakly', 'Red lit, green dark'], right: 1, point: 'open', why: 'Both glow weakly: current now runs from 5 V through the green lamp, the tip and the red lamp to ground. Touching nothing gives the same weak glow.' }] },
    { v: 'Probe3', title: 'A buffer', text: 'A 74LS04 sits between the tip and the lamps, so the lamps no longer draw their current from the point.', wires: ['TIP'],
      asks: [{ q: 'An open 74LS input reads as high. What does this probe show on FLOATING?', options: ['HIGH', 'LOW', 'Nothing'], right: 0, point: 'open', why: 'HIGH. The probe input is itself a 74LS input, and an open one floats up to about 1.3 V, which it reads as high. It no longer sets the latch, but now it lies about open wires and about 1.5 V.' }] },
    { v: 'Probe4', title: 'Proper levels', text: 'An LM339 compares the tip with 0.8 V and 2.0 V, the levels in the 74LS datasheet. A third lamp says NOT VALID for everything in between.', wires: ['TIP'],
      asks: [{ q: 'What does it show at BETWEEN (1.5 V)?', options: ['HIGH', 'LOW', 'NOT VALID'], right: 2, point: 'mid', why: 'NOT VALID, as it should. But touch nothing at all: it shows HIGH, because its input lets a tiny current out that lifts a loose tip.' }] },
    { v: 'Probe5', title: 'A floating wire is its own state', text: 'A gentle nudge pushes the tip up and down about 140 times per second through high resistances. A wire that follows the nudge is held by nothing.', wires: ['TIP'],
      asks: [{ q: 'What does it show when the tip touches nothing?', options: ['HIGH', 'NOT VALID', 'FLOATING'], right: 2, point: null, why: 'FLOATING, and the same on an open input. A real output, even a weak one, holds the tip still against the nudge.' }] },
    { v: 'Probe6', title: 'Short pulses and a memory', text: 'A pulse of 30 ns is far too short for an eye. A fast input catches every change and stretches it into a flash; a second lamp remembers it until you press Clear.', wires: ['TIP'],
      asks: [{ q: 'PULSE is low, with one pulse of 30 ns each second. What does this probe show?', options: ['Only LOW', 'LOW, a flash every second, and MEMORY stays on', 'HIGH'], right: 1, point: 'pulse', why: 'LOW with a flash each second, and MEMORY stays lit. Probe 5 shows only LOW here.' }] },
  ];
  function workshopItems(v, real) {
    const list = [{ id: 'V1', t: 'supply', x: 0, y: 0, volts: 5, on: true }, { id: 'X1', t: 'TestPoints', x: 10, y: 0, r: 0 }];
    const spotOf = (id, name, from = list) => { const it = from.find(i => i.id === id); return legs(it)[posts(it).indexOf(name)]; }, w = (a, z, c) => list.push({ id: L.namer(list)('wire'), t: 'wire', color: c, p: [a, z] });
    w(spotOf('V1', '+'), spotOf('X1', '+'), 'red'); w(spotOf('V1', '-'), spotOf('X1', '-'), 'black');
    if (real) {
      const inner = L.unpack(list, { id: 'X2', t: v, x: 10, y: 22 }), bd = inner.find(i => i.t === 'board');
      list.push(...inner);
      const at = (row, col) => { const [x, y] = S.turn(col - 1, { 'T+': 0, 'T-': 1, b: 5 }[row], 0); return [bd.x + x, bd.y + y]; };
      w(spotOf('V1', '+'), at('T+', 2), 'red'); w(spotOf('V1', '-'), at('T-', 2), 'black');
      list.push({ id: 'T1', t: 'label', x: bd.x + 4, y: bd.y - 2, text: 'Your probe: red wire in b4, green wire in b18' });
      return { list: L.lay(list), tips: { RED: at('b', 4), GREEN: at('b', 18) } };
    }
    list.push({ id: 'X2', t: v, x: 10, y: 22, r: 0 });
    w(spotOf('V1', '+'), spotOf('X2', '+'), 'red'); w(spotOf('V1', '-'), spotOf('X2', '-'), 'black');
    return { list: L.lay(list), tips: { TIP: spotOf('X2', 'TIP') } };
  }
  let shop = null;
  const ensure = st => { if (!shop || shop.v !== st.v || shop.pid !== project.id) shopFor(st); };
  function touch(tipName, point) {
    if (!shop || shop.pid !== project.id) return say2('Put a probe on the bench first, with the button above.'); const tipAt = shop.tips[tipName], id = { TIP: 'TW1', RED: 'TW2', GREEN: 'TW3' }[tipName];
    let next = items.filter(i => i.id !== id);
    const x1 = next.find(i => i.id === 'X1');
    if (point && x1) { const to = legs(x1)[posts(x1).indexOf(TERMINAL[point])]; next = [...next, { id, t: 'wire', color: tipName === 'GREEN' ? 'green' : tipName === 'RED' ? 'red' : 'yellow', p: L.route(next, tipAt, to) }]; }
    commit(next, true); if (!running) setRun(true);
    say2(point ? `The ${tipName === 'TIP' ? 'tip' : tipName.toLowerCase() + ' wire'} touches ${TERMINAL[point]}.` : `The ${tipName === 'TIP' ? 'tip' : tipName.toLowerCase() + ' wire'} touches nothing.`);
  }
  function probePane() {
    const parts = STEPS.map((st, k) => {
      const asks = st.asks.map(a => predict({ q: a.q, options: a.options, right: a.right, runLabel: 'Now try it on the bench', run: async () => { ensure(st); touch(a.tipWire || 'TIP', a.point); if (a.point === 'pulse') { const it = items.find(i => i.id === 'X2'); if (it) { pressKey('X2/P1', 1); await wait(80); pressKey('X2/P1', 0); } } await wait(900); }, why: a.why }));
      return h('details', { class: 'b-guide' }, h('summary', {}, h('b', { text: k ? `Version ${k + 1}: ${st.title}` : `Part 1. ${st.title}` })), h('p', { text: st.text }), h('p', { class: 'hint', text: `Parts: ${partsList(st.v)}.` }),
        h('div', { class: 'bar' }, button(st.real ? 'Build it on the bench from real parts' : 'Put it on the bench', () => shopFor(st), { class: 'main' })),
        h('div', { class: 'b-touch' }, ...st.wires.map(t => h('div', {}, h('b', { text: t === 'TIP' ? 'Touch with the tip:' : `Touch with the ${t.toLowerCase()} wire:` }), h('div', { class: 'choice' }, [...Object.keys(TERMINAL).map(p => button(TERMINAL[p].toLowerCase(), () => { ensure(st); touch(t, p); })), button('nothing', () => { ensure(st); touch(t, null); })])))),
        ...asks);
    });
    panes.probe.replaceChildren(h('p', { text: 'Your probe, then five improvements, one problem and one fix at a time. Guess first, then try it on the bench.' }),
      h('p', { class: 'hint', text: 'These probes are real circuits on the bench: they draw current and can disturb what they touch, just like the one you build. The Probe tool above the bench is different. It reads the simulation directly and never disturbs anything.' }), ...parts);
  }
  function shopFor(st) {
    const { list, tips } = workshopItems(st.v, st.real);
    const name = st.real ? 'Probe workshop: your probe' : `Probe workshop: ${st.v}`, was = projects().find(p => p.name === name);
    if (was) { saveNow(); start(was, list); } else newProject(name, list);
    shop = { v: st.v, tips, pid: project.id }; setRun(true);
    say2(st.real ? 'Your probe is on the bench, built from real parts, with the box of test points above it.' : `${st.v} is on the bench, below the box of test points.`);
  }

  /* ---------- Start ---------- */
  drawerPane(); buildsPane(); probePane();
  const last = store.get('bench.last'), known = projects();
  if (last && known.some(p => p.id === last)) open(last); else if (known.length) open(known[0].id); else newProject('My bench');
  showTab('drawer'); setMode('select'); say2('');
  root.enter = () => { setView(); fit(); lastFrame = 0; cancelAnimationFrame(frameId); frameId = requestAnimationFrame(frame); setRun(true); };
  root.leave = () => { cancelAnimationFrame(frameId); saveNow(); setRun(false); };
  addEventListener('beforeunload', saveNow);
  addEventListener('resize', () => { if (!root.hidden) setView(); });
  // For test-bench-page.js
  return { get items() { return items; }, get b() { return b; }, get sel() { return sel; }, get project() { return project; }, get running() { return running; }, get pace() { return pace; },
    setRun, stepOnce, setMode, select, commit, undo, redo, turnSel, copySel, paste, removeSel, flip, newProject, open, projects, showTab, touch, shopFor, STEPS, render, live, reload, fit, view, svg, grid, setSpeed: v => { speed = v; speedPick.value = v; }, frame };
}
