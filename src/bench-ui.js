/* bench-ui.js: the open bench on the page. Drawing, wiring, editing, saving, the meter and the probe, the guided builds and the probe workshop.
   What the parts do is in bench-sim.js, the words in bench-help.js, placing and wire routes in bench-lay.js. This file only draws and listens.
   Everything sits on one grid; one step is 2.54 mm. The drawing uses grid steps as its units.
   An item is never altered: every change puts a new object into the list. Undo and drawing rely on that. */
function benchPart(root) {
  const S = BenchSim, H = BenchHelp, L = BenchLay, { CHIPS, MODULES, legs, posts } = S;
  const round2 = v => Math.round(v * 2) / 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ROWNAME = { 0: 'top +', 1: 'top −', 18: 'bottom +', 19: 'bottom −', 4: 'a', 5: 'b', 6: 'c', 7: 'd', 8: 'e', 11: 'f', 12: 'g', 13: 'h', 14: 'i', 15: 'j' };
  const SIGNAL = ['blue', 'green', 'yellow', 'orange', 'white', 'purple', 'gray', 'brown'], WIRE = ['red', 'black', ...SIGNAL];
  const SPEEDS = [['10 times faster', 1e7], ['Real time', 1e6], ['10 times slower', 1e5], ['1,000 times slower', 1e3], ['1 million times slower', 1], ['100 million times slower: a gate takes 1 s', 0.01]];      // nanoseconds of bench time per millisecond
  const TERMINAL = { high: 'HIGH', low: 'LOW', open: 'FLOATING', mid: 'BETWEEN', fight: 'CONFLICT', slow: 'SLOW CLOCK', fast: 'FAST CLOCK', pulse: 'PULSE', latch: 'LATCH' };

  /* ---------- State ---------- */
  let items = [], dead = [], sel = new Set(), back = [], fwd = [], b = null, project = null;
  let mode = 'select', kind = null, first = null, corners = [], redLead = null, color = WIRE.find(c => c === store.get('bench.wire')) || '', speed = 1e6, running = false, frameId = 0, lastFrame = 0, pace = 1, lastPace = 1, heavy = '', clip = null, showLevels = false, damage = store.get('bench.damage') !== 'off';
  let spot = null, hover = null, gatesLive = null, marks = new Set(), held = new Set(), asked = { list: [], k: 0, deep: false };
  const pressed = new Set(), view = { cx: 30, cy: 10, z: 14 };
  const itemOf = id => items.find(i => i.id === id), two = t => ['led', 'resistor', 'cap', 'diode'].includes(t);

  /* ---------- The page ---------- */
  const layer = (name, more) => s('g', { class: 'b-' + name, ...more }), quiet = { 'pointer-events': 'none' };
  const svg = s('svg', { class: 'benchsvg', tabindex: 0, role: 'application', 'aria-label': 'The bench. The arrow keys move what is selected, or the view if nothing is selected.' });
  const gBoards = layer('boards'), gCases = layer('cases'), gWires = layer('wires'), gParts = layer('parts'), gNames = layer('names', quiet), gDrag = layer('drag'), gOver = layer('over', quiet), gGhost = layer('ghosts', quiet);
  svg.append(s('defs', {}, Object.keys(S.LED).map(c => s('radialGradient', { id: 'glow-' + c }, [[0, 0.95], [0.4, 0.55], [1, 0]].map(([at, o]) => s('stop', { offset: at, style: `stop-color: var(--led-${c}); stop-opacity: ${o}` }))))), gBoards, gCases, gWires, gParts, gNames, gDrag, gOver, gGhost);
  const empty = h('div', { class: 'b-empty' });
  const pinout = h('div', { class: 'b-pinout', hidden: true, 'aria-hidden': true });
  const probeWord = h('span', { class: 'b-probeword' }), probeVolts = h('span'), probeCount = h('span'), meterName = h('b'), meterValue = h('span', { class: 'b-meterval' }), meterNote = h('span', { class: 'b-meternote' });
  const probeBox = h('div', { class: 'b-probebox', hidden: true }, h('b', { text: 'Probe' }), probeWord, probeVolts, probeCount, button('Away', () => { b.watch = null; overlay(); readings(); }, { title: 'Take the probe away' }));
  const meterBox = h('div', { class: 'b-meterbox', hidden: true }, meterName, meterValue, button('Away', () => { redLead = null; b.meter = null; reload(); overlay(); readings(); }, { title: 'Take the meter away' }), meterNote);
  const clockText = h('span', { class: 'b-time' });
  const zoomBar = h('div', { class: 'b-zoom' }, button('−', () => zoom(1 / 1.25), { 'aria-label': 'Zoom out', title: 'Zoom out (−)' }), button('+', () => zoom(1.25), { 'aria-label': 'Zoom in', title: 'Zoom in (+)' }), button('Fit', () => fit(), { title: 'Show everything (F)' }));
  const slowText = h('p', { class: 'b-slow' }), stage = h('div', { class: 'b-stage' }, svg, empty, slowText, clockText, h('div', { class: 'b-readout' }, probeBox, meterBox), zoomBar, pinout);
  const message = h('p', { class: 'b-message', role: 'status' });
  // A phone has no Esc, no R and no Shift: there the same words name the buttons
  const finger = matchMedia('(pointer: coarse)').matches, HANDS = [['R turns it, Esc stops.', 'Choose Select to stop.'], ['Esc stops.', 'Choose Select to stop.'], ['or press Esc', 'or choose Select'], [/\bClick(ing)?\b/g, (_, g) => g ? 'Tapping' : 'Tap'], [/\bclick\b/g, 'tap']];
  const say2 = t => say(message, finger ? HANDS.reduce((w, [a, z]) => w.replace(a, z), t || '') : t || '');

  const tools = {}, tool = (id, text, title) => tools[id] = button(text, () => setMode(id), { 'aria-pressed': 'false', title });
  const colorPick = h('select', { 'aria-label': 'Wire colour', title: 'For new wires. Automatic: red at +, black at −, and the next colour for each other wire', hidden: true, onchange: e => { color = e.target.value; store.set('bench.wire', color); } }, h('option', { value: '', text: 'Auto colour' }), WIRE.map(c => h('option', { value: c, text: `Keep ${c}`, selected: c === color })));
  const meterMode = h('select', { 'aria-label': 'Meter measures', hidden: true, onchange: () => { if (b.meter) { b.meter.mode = meterMode.value; reload(); } readings(); } }, [['volt', 'volts'], ['amp', 'amperes'], ['ohm', 'ohms']].map(([v, t]) => h('option', { value: v, text: t })));
  const boxWhat = h('select', { 'aria-label': 'The box takes', hidden: true }, h('option', { value: '', text: 'circuit' }), h('option', { value: 'whole', text: 'breadboard' }));
  const undoB = button('Undo', () => undo(), { title: 'Ctrl+Z' }), redoB = button('Redo', () => redo(), { title: 'Ctrl+Y' });
  const toolBar = h('div', { class: 'b-tools' },
    h('div', { class: 'bar' }, tool('select', 'Select', 'Select, move and flip (V). Shift or Ctrl and click takes several'), tool('box', 'Box', 'Drag a box, or click corner after corner around an uneven shape (B, or Shift and drag)'), tool('wire', 'Wire', 'Click one hole, then the next (W)'), tool('probe', 'Probe', 'Touch a point to read it (P)'), tool('meter', 'Meter', 'Red lead, then black lead (M)')),
    h('div', { class: 'bar b-edit' }, undoB, redoB, button('Delete', () => removeSel(), { title: 'Delete' }), button('Turn', () => turnSel(), { title: 'R' }), button('Copy', () => copySel(), { title: 'Ctrl+C. Ctrl+D puts a copy right beside it' }), button('Cut', () => cutSel(), { title: 'Ctrl+X' }), button('Paste', () => paste(), { title: 'Ctrl+V' })), h('div', { class: 'b-slot' }, boxWhat, colorPick, meterMode));
  const runB = button('Run', () => setRun(!running), { class: 'main', title: 'Space, while the bench has the focus' }), stepB = button('Step', () => stepOnce(), { title: 'Go to the next change of an output or a contact (.)' });
  const speedPick = h('select', { 'aria-label': 'Speed of bench time', onchange: e => { speed = +e.target.value; pace = 1; } }, SPEEDS.map(([t, v]) => h('option', { value: v, text: t, selected: v === speed })));
  const damageBox = h('input', { type: 'checkbox', checked: damage, onchange: e => { damage = b.damage = e.target.checked; store.set('bench.damage', damage ? 'on' : 'off'); say2(damage ? 'Damage is on: a part that gets too hot dies.' : 'Damage is off: parts get hot, but nothing dies.'); } });
  // What is written on the bench can be switched off, and stays off after closing the page
  const show = (key, cls, name) => { const on = store.get(key) !== 'off'; stage.classList.toggle(cls, !on); return h('label', { class: 'b-check' }, h('input', { type: 'checkbox', checked: on, onchange: e => { stage.classList.toggle(cls, !e.target.checked); store.set(key, e.target.checked ? 'on' : 'off'); } }), name); };
  const clockBar = h('div', { class: 'bar b-clock' }, runB, stepB, speedPick, h('label', { class: 'b-check', title: 'A part that gets too hot dies. Switch this off to try things without losses.' }, damageBox, 'Damage'), show('bench.labels', 'nolabels', 'Labels'), show('bench.pins', 'nopins', 'Pin numbers'));
  const projName = h('span', { class: 'b-proj' });
  const main = h('div', { class: 'panel b-main' }, h('div', { class: 'b-head' }, h('h1', { text: 'Open bench' }), projName), clockBar, toolBar, stage, message);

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
  // On a narrow window the tools stay at the top while you scroll, and the bench right below them
  const sizes = new ResizeObserver(() => { for (const [name, el] of [['--tools', toolBar], ['--msg', message], ['--clock', clockBar]]) main.parentNode.style.setProperty(name, el.offsetHeight + 'px'); }); for (const el of [toolBar, message, clockBar]) sizes.observe(el);
  // Each tab keeps its own place: what scrolls is the panel on a wide window, the page on a narrow one
  const left = {}; let openTab = null;
  function showTab(id) {
    const sc = getComputedStyle(side).overflowY === 'auto' ? side : document.scrollingElement, other = id !== openTab; if (openTab && other) left[openTab] = sc.scrollTop;
    for (const k in tabs) { tabs[k].setAttribute('aria-selected', k === id); panes[k].hidden = k !== id; } if (id === 'part') inspect(); if (id === 'files') { saveNow(); filesPane(); }
    if (other && id in left) sc.scrollTop = left[id]; openTab = id;
  }
  // The help stays while the part above it changes
  const detail = h('div', { class: 'b-detail' }), whyBox = h('div', { class: 'b-why' }), legend = h('p', { class: 'hint', hidden: true, text: 'Thick and red: high. Thin and grey: low. Yellow: in between. Dashed: nothing holds it.' });
  panes.part.append(detail, h('h3', { text: 'Help, only when you ask' }), h('div', { class: 'bar' }, button("Why isn't it working?", () => whyAsk()), h('label', { class: 'b-check' }, h('input', { type: 'checkbox', onchange: e => { showLevels = e.target.checked; legend.hidden = !showLevels; live(true); } }), 'Colour the wires by level')), legend, whyBox);

  /* ---------- Plain words with {U1} marks: each mark becomes a button that shows the part ---------- */
  function rich(text, tag = 'p') {
    const e = h(tag);
    String(text).split(/(\{[^}]+\})/).forEach(bit => {
      const m = bit.match(/^\{(.+)\}$/); if (!m) return e.append(bit);
      const id = m[1], top = id.split('/')[0];
      e.append(h('button', { type: 'button', class: 'b-ref', text: id, onclick: () => { if (itemOf(top)) { select([top]); centre(top); } } }));
    });
    return e;
  }

  /* ---------- Where the pointer is ---------- */
  function size() { const r = svg.getBoundingClientRect(); return { w: r.width || 900, h: r.height || 560, left: r.left || 0, top: r.top || 0 }; }
  function box() { const { w, h } = size(); return [view.cx - w / 2 / view.z, view.cy - h / 2 / view.z, w / view.z, h / view.z]; }
  function grid(e) { const { left, top } = size(), [x, y] = box(); return [x + (e.clientX - left) / view.z, y + (e.clientY - top) / view.z]; }
  function setView() { svg.setAttribute('viewBox', box().map(v => +v.toFixed(3)).join(' ')); svg.classList.toggle('far', view.z < 9); svg.style.setProperty('--wirename', clamp(12 / view.z, 0.66, 2.4) + 'px'); }       // names of wires stay readable from far away
  function zoom(f, at) { const old = view.z; view.z = clamp(view.z * f, 2, 60); if (at) { view.cx = at[0] + (view.cx - at[0]) * old / view.z; view.cy = at[1] + (view.cy - at[1]) * old / view.z; } setView(); }
  function fit() {
    const bodies = items.map(L.body), { w, h } = size(); if (!bodies.length) { view.cx = 30; view.cy = 10; view.z = clamp(w / 86, 2, 14); return setView(); }       // room for a breadboard with a supply beside it
    const l = Math.min(...bodies.map(q => q[0])) - 1.5, t = Math.min(...bodies.map(q => q[1])) - 1.5, r = Math.max(...bodies.map(q => q[2])) + 1.5, d = Math.max(...bodies.map(q => q[3])) + 1.5;
    view.cx = (l + r) / 2; view.cy = (t + d) / 2; view.z = clamp(Math.min(w / (r - l), h / (d - t)), 2, 30); setView();
  }
  // Bring a part into view, but leave the view alone if it is visible already
  function centre(id) {
    const it = itemOf(id); if (!it) return; const q = L.body(it), [x, y, w, h] = box();
    if (view.z >= 9 && q[0] >= x && q[1] >= y && q[2] <= x + w && q[3] <= y + h) return;
    view.cx = (q[0] + q[2]) / 2; view.cy = (q[1] + q[3]) / 2; view.z = Math.max(view.z, 14); setView();
  }
  // The point of the grid that a click means: the nearest hole, terminal or grid point
  const snap = ([x, y]) => [Math.round(x), Math.round(y)];
  const nameOf = it => it.id + (it.ohm ? ': ' + H.ohms(it.ohm) : it.uf ? `: ${it.uf} µF` : '');       // what stands beside a part
  // A wire drawn by hand. Straight along the table goes straight, also over another wire, but not over a terminal. All others look for a clear way.
  function way(from, to, self) {
    const table = q => { const k = b.at(...q); return !k || k.startsWith('joint:'); }, [[x, y], [u, v]] = [from, to];
    const over = () => [...L.terminals(items).keys()].some(k => { const [p, q] = k.split(',').map(Number); return (p - x) * (p - u) <= 0 && (q - y) * (q - v) <= 0 && k !== from + '' && k !== to + ''; });
    return (x === u) !== (y === v) && (table(from) || table(to)) && !over() ? [from, to] : L.route(items, from, to, self);
  }
  function placeName(x, y) {
    const k = b.at(x, y); if (!k) return `the table at ${x}, ${y}`;
    const [id, rest] = [k.slice(0, k.lastIndexOf(':')), k.slice(k.lastIndexOf(':') + 1)], bd = itemOf(id);
    if (id === 'joint') return 'a joint of wires on the table';
    if (!bd || bd.t !== 'board') return `terminal ${rest.replace('-', '−')} of ${id}`;
    const [c, q] = S.local(bd, x, y); return `${ROWNAME[q]}${q >= 4 && q <= 15 ? '' : ' rail, hole '}${c + 1} on ${id}`;
  }
  // Is this point + or −? Then a wire from here is red or black by custom.
  function pole(q) { const k = q && b.at(...q), end = k && k.slice(k.lastIndexOf(':') + 1); return ['+', 'r0', 'r18'].includes(end) ? 'red' : ['-', 'r1', 'r19'].includes(end) ? 'black' : ''; }
  const wireColor = (a, z) => color || pole(a) || pole(z) || SIGNAL[items.filter(i => i.t === 'wire').length % SIGNAL.length];

  /* ---------- Drawing ----------
     Each function returns the drawing of one item as { g } and, beside it, the pieces that change while the bench runs. */
  const draw = new Map();          // id -> that, with the item it shows
  const holeCache = new Map();
  function holesOf(bd) {
    const size = bd.n + ' ' + bd.rail; if (holeCache.has(size)) return holeCache.get(size);
    let d = ''; const at = { ...bd, x: 0, y: 0, r: 0 };
    for (let c = 0; c < bd.n; c++) for (let q = 0; q < 20; q++) if (S.strip(at, c, q)) d += `M${c - 0.17} ${q - 0.17}h.34v.34h-.34z`;
    holeCache.set(size, d); return d;
  }
  const shell = (it, name, turned) => s('g', { 'data-id': it.id, class: 'b-item k-' + name, transform: turned ? `translate(${it.x} ${it.y}) rotate(${90 * (it.r || 0)})` : undefined });
  const text = (x, y, name, t, more) => s('text', { x, y, class: name, text: t, ...more });
  function drawBoard(it) {
    const n = it.n, g = shell(it, 'board', true), labels = s('g', { class: 'b-boardtext' });
    if (it.rail) {                                                    // a power rail on its own, as pulled off a breadboard
      g.append(s('rect', { x: -1, y: -1, width: n + 1, height: 3, rx: 0.3, class: 'b-boardface' }), s('line', { x1: 0, x2: n - 1, y1: -0.55, y2: -0.55, class: 'b-rail plus' }), s('line', { x1: 0, x2: n - 1, y1: 1.55, y2: 1.55, class: 'b-rail minus' }));
      for (const [y, t] of [[0, '+'], [1, '−']]) for (const x of [-0.6, n - 0.42]) labels.append(text(x, y + 0.22, '', t));
      g.append(s('path', { d: holesOf(it), class: 'b-holes' }), labels); return { g };
    }
    const [, top, , low] = L.frame(it);
    g.append(s('rect', { x: -1, y: top, width: n + 1, height: low - top, rx: 0.5, class: 'b-boardface' }), s('rect', { x: -1, y: 9.25, width: n + 1, height: 0.5, class: 'b-gap' }));
    if (it.rail !== false) for (const [y, c] of [[-0.55, 'plus'], [1.55, 'minus'], [17.45, 'plus'], [19.55, 'minus']]) g.append(s('line', { x1: 0, x2: n - 1, y1: y, y2: y, class: 'b-rail ' + c }));
    for (let c = 0; c < n; c++) if (!c || c % 5 === 4) for (const y of [3.15, 16.55]) labels.append(text(c, y, '', c + 1));
    for (const [q, name] of Object.entries(ROWNAME)) for (const x of [-0.6, n - 0.42]) labels.append(text(x, +q + 0.22, '', name.slice(-1)));
    g.append(s('path', { d: holesOf(it), class: 'b-holes' }), labels);
    return { g };
  }
  // The coloured rings of a resistor: two digits and how many zeros follow. Gold and silver there mean one tenth and one hundredth.
  const RING = { [-2]: '#b9bec2', [-1]: '#c29a2c', 0: '#111', 1: '#7a4a21', 2: '#d12a1a', 3: '#ef7d16', 4: '#f4d118', 5: '#2b9a3b', 6: '#2a5ad8', 7: '#8a3fb8', 8: '#888', 9: '#fafafa' };
  function bands(ohm) { let e = Math.floor(Math.log10(ohm) + 1e-9) - 1, d = Math.round(ohm / 10 ** e); if (d > 99) { d = 10; e++; } return [Math.floor(d / 10), d % 10, clamp(e, -2, 9)]; }
  const RAYS = [0, 1, 2, 3, 4, 5, 6, 7].map(k => { const c = Math.cos(k * Math.PI / 4), q = Math.sin(k * Math.PI / 4); return `M${(0.82 * c).toFixed(2)} ${(0.82 * q).toFixed(2)}L${(1.18 * c).toFixed(2)} ${(1.18 * q).toFixed(2)}`; }).join('');
  // What an LED adds when it is lit: a halo, rays and the bright lens. Its opacity follows the current.
  const lit = (c, x, y, k, lens) => s('g', { class: 'b-on', opacity: 0, style: `--c: var(--led-${c})`, transform: `translate(${x} ${y}) scale(${k})` }, s('circle', { r: 2.1, fill: `url(#glow-${c})` }), s('path', { d: RAYS, class: 'b-rays' }), lens);
  const smoke = (x, y) => s('g', { class: 'b-smoke', display: 'none' }, s('circle', { cx: x, cy: y - 0.8, r: 0.7 }), s('circle', { cx: x + 0.5, cy: y - 1.6, r: 0.9 }));
  function drawTwo(it) {
    const [a, z] = [it.p[0], L.last(it)], g = shell(it, it.t), mx = (a[0] + z[0]) / 2, my = (a[1] + z[1]) / 2, flat = Math.abs(z[0] - a[0]) >= Math.abs(z[1] - a[1]);
    const body = s('g', { transform: `translate(${mx} ${my}) rotate(${Math.atan2(z[1] - a[1], z[0] - a[0]) * 180 / Math.PI})` }), live = { g, smoke: smoke(mx, my) };
    if (it.t === 'resistor') { body.append(s('rect', { x: -1.1, y: -0.34, width: 2.2, height: 0.68, rx: 0.3, class: 'b-res' })); bands(it.ohm).forEach((k, i) => body.append(s('rect', { x: -0.75 + i * 0.38, y: -0.34, width: 0.2, height: 0.68, fill: RING[k] }))); body.append(s('rect', { x: 0.62, y: -0.34, width: 0.16, height: 0.68, fill: RING[-1] })); }
    if (it.t === 'cap') { body.append(s('rect', { x: -0.45, y: -0.55, width: 0.9, height: 1.1, rx: 0.3, class: it.uf >= 1 ? 'b-elcap' : 'b-cap' })); if (it.uf >= 1) body.append(s('rect', { x: 0.25, y: -0.55, width: 0.2, height: 1.1, class: 'b-capband' })); }
    if (it.t === 'diode') body.append(s('rect', { x: -0.8, y: -0.25, width: 1.6, height: 0.5, rx: 0.1, class: 'b-diode' }), s('rect', { x: 0.45, y: -0.25, width: 0.18, height: 0.5, class: 'b-ring' }));
    if (it.t === 'led') {                                                       // the flat side is at the short leg
      const lens = name => s('path', { d: 'M0.48 -0.42A0.64 0.64 0 1 0 0.48 0.42Z', class: name }), c = it.color || 'red';
      live.on = lit(c, 0, 0, 1, lens('b-bright')); body.append(s('g', { style: `--c: var(--led-${c})` }, lens('b-lens')), live.on);
    }
    // Legs close together: a shorter body, so that you see which two holes it is in
    if (it.t === 'resistor' || it.t === 'diode') body.setAttribute('transform', body.getAttribute('transform') + ` scale(${clamp((Math.hypot(z[0] - a[0], z[1] - a[1]) - 0.3) / 2.2, 0.3, 1)} 1)`);
    g.append(s('line', { x1: a[0], y1: a[1], x2: z[0], y2: z[1], class: 'b-leg' }), body, ...[a, z].map(([x, y]) => s('rect', { x: x - 0.15, y: y - 0.15, width: 0.3, height: 0.3, class: 'b-end' })), live.smoke);
    g.append(text(flat ? mx : mx + (it.t === 'led' ? 1.3 : 0.6), flat ? my - (it.t === 'led' ? 1.3 : 0.6) : my + 0.25, 'b-name', nameOf(it), { 'text-anchor': flat ? 'middle' : 'start' }));
    // What has a right way round says so: the first leg is + (an LED's long leg, a diode's anode). On the side away from its name.
    if (it.t === 'led' || it.t === 'diode' || it.t === 'cap' && it.uf >= 1) for (const [[x, y], sign] of [[a, '+'], [z, '−']]) g.append(text(flat ? mx + (x - mx) * 0.4 : mx - 0.9, flat ? my + 1.3 : my + (y - my) * 0.4 + 0.3, 'b-name b-sign', sign, { 'text-anchor': 'middle' }));
    return live;
  }
  function drawWire(it) {
    const pts = it.p.map(q => q.join(',')).join(' '), g = shell(it, 'wire'), line = s('polyline', { points: pts, class: 'b-wire', style: `--w: var(--wire-${WIRE.includes(it.color) ? it.color : 'blue'})` }); let name;
    g.append(s('polyline', { points: pts, class: 'b-wirehit' }), ...(it.edge === false ? [] : [s('polyline', { points: pts, class: 'b-wireedge' + (it.color === 'black' ? ' light' : '') })]), line,
      ...[it.p[0], L.last(it)].map(q => s('rect', { x: q[0] - 0.2, y: q[1] - 0.2, width: 0.4, height: 0.4, class: 'b-end' })));
    if (it.text) {                                                    // its name, along the longest straight piece and just above it, so that neighbours one hole apart stay readable
      const long = k => Math.hypot(it.p[k + 1][0] - it.p[k][0], it.p[k + 1][1] - it.p[k][1]), k = it.p.slice(1).reduce((m, _, i) => long(i) > long(m) ? i : m, 0);
      const [[x, y], [u, v]] = [it.p[k], it.p[k + 1]], up = Math.abs(v - y) > Math.abs(u - x);
      g.append(name = text(0, -0.36, 'b-name b-wirename', it.text, { 'text-anchor': 'middle', transform: `translate(${(x + u) / 2} ${(y + v) / 2})${up ? ' rotate(-90)' : ''}` }));
    }
    return { g, line, name, at: it.p[0] };
  }
  const knob = (x, y, turn, r) => { const a = (-135 + 270 * turn) * Math.PI / 180; return [s('circle', { cx: x, cy: y, r, class: 'b-knob' }), s('line', { x1: x, y1: y, x2: x + 0.85 * r * Math.sin(a), y2: y - 0.85 * r * Math.cos(a), class: 'b-knobline' })]; };
  function drawPart(it) {
    const c = CHIPS[it.t], m = MODULES[it.t], g = shell(it, c ? 'chip' : m ? 'module' : it.t, true), [l, t, r, d] = L.frame(it), live = { g }, pins = S.shape(it.t), rect = (name, rx) => s('rect', { x: l, y: t, width: r - l, height: d - t, rx, class: name });
    if (c && !c.row) {
      const mid = -c.deep / 2;
      g.append(rect('b-chip', 0.12), s('path', { d: `M${l} ${mid - 0.35}a0.35 0.35 0 0 1 0 0.7`, class: 'b-notch' }), s('circle', { cx: 0, cy: -0.85, r: 0.13, class: 'b-dot' }), text((l + r) / 2, mid + 0.2, 'b-chipname', it.t), text((l + r) / 2, mid + 0.95, 'b-chipid', it.id));
      for (const [x, y] of pins) g.append(s('rect', { x: x - 0.16, y: y === 0 ? -0.35 : 0.05 - c.deep, width: 0.32, height: 0.3, class: 'b-pin' }));
      pins.forEach(([x, y], k) => g.append(text(x, y === 0 ? -0.42 : 0.75 - c.deep, 'b-pinnum', k + 1)));
      live.power = s('circle', { cx: r - 0.45, cy: mid, r: 0.28, class: 'b-power' }); g.append(s('g', {}, s('title', { text: 'Power light: green when the chip has its supply, red when it has none' }), live.power));
    } else if (c) {
      g.append(rect('b-module-board', 0.15), text((l + r) / 2, -0.15, 'b-chipid', `${it.id} ${it.hz || 1} Hz`), ...pins.map(([x]) => s('circle', { cx: x, cy: 0.35, r: 0.15, class: 'b-pin' })));
    } else if (m) {
      const [tx, ty] = m.title || [m.size[0] / 2, t + 0.9];
      g.append(rect('b-case', 0.4), text(tx, ty, 'b-casename', `${it.id}  ${m.short || m.about}`));
      for (const post of m.posts) { const [name, x, y] = post, to = L.nameSide(m, post); g.append(s('circle', { cx: x, cy: y, r: 0.42, class: 'b-post ' + (name === '+' ? 'plus' : name === '-' ? 'minus' : '') }), text(x + 0.7 * to, to ? y + 0.28 : y - 0.65, 'b-postname', name.replace('-', '−'), { 'text-anchor': ['end', 'middle', 'start'][to + 1] })); }
      live.lamps = (m.lamps || []).map(([id, x, y, letter, word]) => {
        const on = lit(m.items.find(i => i.id === id)?.color || 'red', x, y, 0.88, s('circle', { r: 0.66, class: 'b-bright' }));
        g.append(s('g', {}, s('title', { text: word }), s('circle', { cx: x, cy: y, r: 0.58, class: 'b-lamp' }), on, text(x, y + 0.25, 'b-lampletter', letter)));
        return { id: it.id + '/' + id, on };
      });
      for (const [id, x, y, word] of m.keys || []) g.append(s('rect', { x: x - 1.1, y: y - 0.5, width: 2.2, height: 1, rx: 0.2, class: 'b-key', 'data-act': 'key', 'data-key': it.id + '/' + id }), text(x, y + 0.23, 'b-keytext', word));
      for (const [id, x, y] of m.knobs || []) g.append(...knob(x, y, it.set?.[id]?.turn ?? m.items.find(i => i.id === id)?.turn ?? 0.5, 0.6));
    } else if (it.t === 'supply') {
      live.screen = text(-4, 0.6, 'b-screen', ''); live.amps = text(-4, 2.4, 'b-postname', '', { 'text-anchor': 'middle' });
      g.append(rect('b-case', 0.4), live.screen, live.amps, s('rect', { x: -7.6, y: 3, width: 2, height: 1, rx: 0.2, class: 'b-key' + (it.on === false ? '' : ' on'), 'data-act': 'power' }), text(-6.6, 3.73, 'b-keytext', it.on === false ? 'off' : 'on'), text(-3.4, 3.75, 'b-postname', it.id, { 'text-anchor': 'middle' }));
      for (const [y, name, sign] of [[0, 'plus', '+'], [3, 'minus', '−']]) g.append(s('circle', { cx: 0, cy: y, r: 0.45, class: 'b-post ' + name }), text(-0.9, y + 0.3, 'b-postname', sign, { 'text-anchor': 'end' }));
    } else if (it.t === 'switch') {
      g.append(rect('b-switch', 0.2), s('rect', { x: it.on ? 1.15 : -0.15, y: -0.45, width: 1, height: 0.9, rx: 0.15, class: 'b-slider' }), ...pins.map(([x]) => s('circle', { cx: x, cy: 0, r: 0.24, class: 'b-pad' })), ...['L', 'M', 'R'].map((t, x) => text(x, 0.7, 'b-pinnum', t)));
    } else if (S.DIPS[it.t]) {                                                    // the whole slot takes the click, not only the small slider in it
      g.append(...pins.map(([x, y]) => s('rect', { x: x - 0.16, y: y ? -2.95 : -0.35, width: 0.32, height: 0.3, class: 'b-pin' })), rect('b-dip', 0.12), text(l + 0.12, -2.27, 'b-dipnum b-dipon', 'ON'));
      for (let k = 0; k < S.DIPS[it.t]; k++) { const on = it.bits >> k & 1; g.append(s('rect', { x: k - 0.27, y: -2.12, width: 0.54, height: 1.2, class: 'b-dipslot' }), s('rect', { x: k - 0.21, y: on ? -2.06 : -1.52, width: 0.42, height: 0.54, class: 'b-slider' }), text(k, -0.42, 'b-dipnum', k + 1), s('rect', { x: k - 0.48, y: -2.2, width: 0.96, height: 1.4, class: 'b-dipkey', 'data-act': 'dip', 'data-key': k }, s('title', { text: `Slider ${k + 1}: ${on ? 'on' : 'off'}` }))); }
      g.append(text((l + r) / 2, t - 0.55, 'b-name', nameOf(it), { 'text-anchor': 'middle' }));
    } else if (it.t === 'button') {
      g.append(rect('b-switch', 0.2), live.cap = s('circle', { cx: 1, cy: -1.5, r: 0.95, class: 'b-cap-key', 'data-act': 'press' }), ...pins.flatMap(([x, y]) => [s('line', { x1: x, y1: y, x2: x, y2: y ? y + 0.45 : y - 0.45, class: 'b-leg' }), s('circle', { cx: x, cy: y, r: 0.24, class: 'b-pad' })]));
    } else if (it.t === 'pot') g.append(rect('b-switch', 0.3), ...knob(1, 0, it.turn ?? 0.5, 0.66));
    else g.append(rect('b-paper', 0.1), text(0, 0.3, 'b-label', it.text || 'Label'));
    if (['switch', 'button', 'pot'].includes(it.t)) g.append(text(1, t - 0.25, 'b-name', nameOf(it), { 'text-anchor': 'middle' }));
    if (it.t !== 'label') g.append(live.smoke = smoke((l + r) / 2, t + 0.8));
    return live;
  }
  const make = it => it.t === 'board' ? drawBoard(it) : it.t === 'wire' ? drawWire(it) : it.p ? drawTwo(it) : drawPart(it);
  const layerOf = it => it.t === 'board' ? gBoards : it.t === 'wire' ? gWires : posts(it) ? gCases : gParts;
  // Names of wires lie above all wires and parts, or the next wire would cover them
  const settle = d => { layerOf(d.it).append(d.g); if (d.name) gNames.append(d.name); };
  // Only what is new or changed is drawn again
  function render(list = items) {
    const now = new Set(list);
    for (const [id, d] of draw) if (!now.has(d.it)) { d.g.remove(); d.name?.remove(); draw.delete(id); }
    for (const it of list) { let d = draw.get(it.id); if (!d) { draw.set(it.id, d = { ...make(it), it }); settle(d); } cls(d.g, 'sel', sel.has(it.id)); cls(d.g, 'flag', marks.has(it.id)); }
    empty.hidden = list.length > 0; if (!list.length) welcome();
    live(true);
  }

  /* ---------- What changes while the bench runs ---------- */
  // How bright an LED looks: 10 mA is bright, 2 mA about half as bright, and below 0.03 mA the eye sees nothing
  const bright = amps => amps > 3e-5 ? Math.min(1, (amps / 0.01) ** 0.45).toFixed(2) : '0';
  const glow = (e, p) => { const v = p?.dead ? '0' : bright(p?.e?.i || 0); if (e.was !== v) e.setAttribute('opacity', e.was = v); };
  let lastHelp = 0, loose = [];
  const levelOf = n => n === undefined || loose[n] ? 'open' : b.level(n);          // the same words as on the probe: nothing holds an open point
  function live(all) {
    const now = performance.now(), slow = all || now - lastHelp > 200; if (slow) loose = H.loose(b);
    for (const [id, d] of draw) {
      const p = b.parts.get(id);
      if (d.on) glow(d.on, p);
      if (d.power) cls(d.power, 'on', !!p?.live);
      if (d.lamps) for (const q of d.lamps) glow(q.on, b.parts.get(q.id));
      if (d.screen && p) { say(d.screen, p.dead ? 'dead' : p.e ? (b.V[p.n[0]] - b.V[p.n[1]]).toFixed(2) + ' V' : 'off'); say(d.amps, p.e ? H.amps(p.amps) : ''); }
      if (d.cap) cls(d.cap, 'down', !!p?.pos);
      if (p?.heat) { const [, , warm, hot] = p.heat; cls(d.g, 'warm', !p.dead && p.T > warm); cls(d.g, 'hot', !p.dead && p.T > (warm + hot) / 2); cls(d.g, 'dead', p.dead); const now = p.T > hot && !p.dead || p.dead && p.T > 60; if (d.smoke && d.fumes !== now) d.smoke.setAttribute('display', (d.fumes = now) ? 'inline' : 'none'); }
      if (d.line && (showLevels || all)) { const lvl = showLevels ? levelOf(b.net(...d.at)) : ''; d.line.setAttribute('class', 'b-wire' + (lvl ? ' lv-' + lvl : '')); }
    }
    if (slow) { lastHelp = now; readings(); if (gatesLive && !panes.part.hidden) gatesLive(); if (hover) showPinout(); story(); }
    say(clockText, 'Bench time ' + time(b.t));
    undoB.disabled = !back.length && !first && !redLead && !corners.length; redoB.disabled = !fwd.length;
  }
  const time = ns => ns < 1e3 ? ns.toFixed(ns < 100 ? 1 : 0) + ' ns' : ns < 1e6 ? (ns / 1e3).toFixed(1) + ' µs' : ns < 1e9 ? (ns / 1e6).toFixed(1) + ' ms' : (ns / 1e9).toFixed(2) + ' s';

  /* ---------- The simulation ---------- */
  function reload() {
    const t = performance.now(); b.load(items, dead); dead = []; lastHelp = lastFrame = 0;       // bench time waits while a change is worked out
    const ms = performance.now() - t; heavy = ms > 150 ? `This bench is large: each change takes ${Math.round(ms)} ms to work out.` : '';
  }
  function frame(t) {
    frameId = requestAnimationFrame(frame);
    const real = t - (lastFrame || t), dt = Math.min(100, real); lastFrame = t;
    if (running && dt > 0) {
      const now = b.run(dt * speed, 12) / real / speed;
      pace += (Math.max(now, lastPace) - pace) * Math.min(1, real / 400); lastPace = now;      // about the last 0.4 seconds. One slow picture alone does not count: a check, or a page that was not shown
      if (b.died.length) { const d = b.died.splice(0); say2(`${H.list(d)} ${d.length > 1 ? 'have' : 'has'} died of heat. Select it to see why, and replace it.`); render(); inspect(); }
    }
    say(slowText, running && pace < 0.85 ? `Your computer cannot keep up: bench time runs at ${pace < 0.01 ? 'less than 1' : Math.round(pace * 100)} % of the speed you chose.` : heavy);
    live(false);
  }
  function setRun(on) { running = on; runB.textContent = on ? 'Stop' : 'Run'; runB.classList.toggle('main', !on); stepB.disabled = on; pace = 1; }
  // One step of time: to the next change, and what it was
  function stepOnce() {
    const from = b.t, did = b.step(), w = b.what, gate = w?.part;
    say2(!did ? 'Nothing changes within the next second of bench time.' : `${time(b.t - from)} later: ` + (gate ? `${gate.id} pin ${w.pin + 1} (${gate.chip.pins[w.pin]}) ${w.out === S.OFF ? 'lets go' : w.out ? 'goes high' : 'goes low'}.` : `a contact of ${w?.own?.id} ${w?.on ? 'closes' : 'opens'}.`)); live(true);
  }

  /* ---------- Editing, with undo ---------- */
  function commit(next, keep) {
    back.push({ items, sel: [...sel] }); if (back.length > 200) back.shift(); fwd = [];
    items = next; if (!keep) sel = new Set([...sel].filter(itemOf));
    marks = new Set(); if (whyBox.firstChild) whyBox.classList.add('old');
    say2(''); reload(); render(); overlay(); inspect(); save();
  }
  // Undo and redo bring back parts and wiring. Switches, knobs and the supply's key stay as they stand now.
  function asNow(list) {
    const now = new Map(items.map(i => [i.id, i]));
    return list.map(i => { const n = now.get(i.id), more = {}; if (n && n !== i) for (const k of ['on', 'turn', 'set', 'bits']) if (n[k] !== undefined && n[k] !== i[k]) more[k] = n[k]; return Object.keys(more).length ? { ...i, ...more } : i; });
  }
  function travel(from, to, word) {
    const was = from.pop(); if (!was) return say2(`There is nothing to ${word}.`);
    to.push({ items, sel: [...sel] }); items = asNow(was.items); sel = new Set(was.sel.filter(itemOf)); spot = null; marks = new Set();
    say2(''); reload(); render(); overlay(); inspect(); save();
  }
  // Half done: a wire or part with one end placed, a meter with one lead. Nothing of it is on the bench yet, so undo takes back that click and not the edit before it.
  function dropFirst() { if (!first && !redLead) return false; first = redLead = null; gGhost.replaceChildren(); ghosted = ''; overlay(); readings(); return true; }
  const undo = () => { if (corners.length) { corners.pop(); return overlay(); } if (dropFirst()) return say2('The first click is taken back. Click where it should start.'); travel(back, fwd, 'undo'); }, redo = () => travel(fwd, back, 'redo');
  function select(ids, add) {
    if (!add) sel = new Set();
    for (const id of ids) { const it = itemOf(id); if (!it) continue; if (it.g) items.filter(i => i.g === it.g).forEach(i => sel.add(i.id)); else sel.add(id); }
    spot = null; for (const [id, d] of draw) cls(d.g, 'sel', sel.has(id)); overlay(); inspect();
  }
  function removeSel() {
    if (!sel.size) return say2('Select something first.');
    const { all } = L.along(items, sel); commit(items.filter(i => !all.has(i.id))); say2(`Removed ${all.size === 1 ? [...all][0] : all.size + ' parts and wires'}.`);
  }
  function turnSel() {
    if (mode === 'place' && !two(kind.t)) {                                       // to the next side on which it fits
      const at = aim || [view.cx, view.cy], r = candidate(at).r;
      for (const k of [1, 2, 3, 1]) { kind = { ...kind, r: (r + k) % 4 }; if (!L.fits(items, [candidate(at)])) break; }
      ghosted = ''; ghost(at); return say2('Turned. Click where it goes.');
    }
    if (mode === 'paste') return say2('Put it down first, then turn it.');
    if (!sel.size) return say2('Select something to turn.');
    const r = L.rotate(items, sel); if (r.why) return say2(plain(r.why)); commit(r.items, true);
  }
  function copySel() {
    if (!sel.size) return say2('Select something to copy.');
    const ids = sel.size === 1 && itemOf([...sel][0]).t !== 'board' ? sel : L.withWiring(items, sel); clip =      // one part alone is copied alone
    { list: items.filter(i => ids.has(i.id)), rails: L.onRail(items, items.filter(i => ids.has(i.id))) };
    say2(`Copied ${clip.list.length === 1 ? clip.list[0].id : clip.list.length + ' parts and wires, with their wiring'}. Now press Paste, then click where it goes.`);
  }
  function cutSel() {
    if (!sel.size) return say2('Select something to cut.');
    copySel(); const gone = new Set(clip.list.map(i => i.id)); commit(items.filter(i => !gone.has(i.id)));
    say2(`Cut ${gone.size === 1 ? clip.list[0].id : gone.size + ' parts and wires'}. Now press Paste, then click where it goes.`);
  }
  function paste() { if (!clip) return say2('Copy something first.'); carry({ ...clip, name: 'the copy' }); }
  // Something of several parts hangs at the pointer until a click puts it down
  function carry(k) { select([]); setMode('paste', k); }
  function landing([gx, gy], rough) {
    const { list, rails } = kind, [l, t, r, d] = around(list), dx = Math.round(gx - (l + r) / 2), dy = Math.round(gy - (t + d) / 2), twin = L.copy(items, list, dx, dy), [u, v] = L.nudge(items, twin, rails), put = L.seat(items, twin.map(i => by(i, u, v)), rails, rough);
    return { put, why: L.fits(items, put), dx: dx + u, dy: dy + v };
  }
  function putDown(at) {
    const { put, why } = landing(at), { name, rails } = kind; if (why) return say2(plain(why) + ' Click somewhere else, or press Esc.');
    commit([...items, ...put]); setMode('select'); select(put.map(i => i.id));
    const loose = rails.flat().some(on => on !== null) && !put.some(i => legs(i).some(q => b.at(...q)));
    say2(`${name[0].toUpperCase() + name.slice(1)} is in: ${things(put)}. ` + (loose ? 'It lies on the table, where nothing is joined. Drag it onto a breadboard.' : 'Drag one of them to move all.'));
  }
  // The same thing once more, right beside the original
  function duplicate() {
    copySel(); if (!sel.size) return;
    const found = L.beside(items, clip.list, clip.rails); if (!found) return say2('There is no free place for the copy nearby. Make room, or add a breadboard.');
    const { twin, own } = found, what = twin.length === 1 ? 'as ' + twin[0].id : twin.length + ' parts and wires'; commit([...items, ...twin]); select(twin.map(i => i.id));
    say2(own ? `Pasted ${what}.` : `Pasted ${what}. There was no free row, so the copy shares one with other parts.`);
  }
  function group(on) {
    if (sel.size < 2 && on) return say2('Select two or more things to group them.');
    const g = on ? Math.max(0, ...items.map(i => i.g || 0)) + 1 : 0;
    commit(items.map(i => sel.has(i.id) ? (on ? { ...i, g } : (({ g: _, ...rest }) => rest)(i)) : i), true); say2(on ? 'Grouped. Clicking one selects all of them.' : 'Ungrouped.');
  }
  const plain = t => t.replace(/[{}]/g, '');
  function change(id, more) { commit(items.map(i => i.id === id ? { ...i, ...more } : i), true); }

  /* ---------- Switches, buttons, knobs and the supply's key. These are not edits: undo leaves them alone. ---------- */
  const stopped = () => { if (!running) say2('Bench time is stopped. Press Run or Step to see what happens.'); };
  function flip(id, on) {                                                       // X1/P1 is a key on the case of X1
    if (!b.parts.has(id)) return;
    b.flip(id, on); stopped(); if (id.includes('/')) return live(true);
    items = items.map(i => i.id === id ? { ...i, on: !!on } : i); render(); save();
  }
  // One slider of a DIP switch, from 0
  function flipOne(id, k) {
    const p = b.parts.get(id); if (!p) return;
    b.flip(id, !(p.pos >> k & 1), k); stopped(); items = items.map(i => i.id === id ? { ...i, bits: p.pos } : i); render(); save(); inspect();
  }
  function adjust(id, more) { items = items.map(i => i.id === id ? { ...i, ...more } : i); reload(); render(); save(); stopped(); }
  const power = id => { const on = itemOf(id).on === false; adjust(id, { on }); inspect(); };
  // A button or key works while it is held down
  function press(id) { if (held.delete(id)) { flip(id, 0); return inspect(); } pressed.add(id); flip(id, 1); }
  function letGo() { for (const id of pressed) if (!held.has(id)) flip(id, 0); pressed.clear(); }

  /* ---------- Pointer ----------
     A press that does not move is a click. It counts when it is let go, so that a finger can still turn it into a swipe or a pinch. */
  let drag = null; const touches = new Map();
  svg.addEventListener('pointerdown', e => {
    svg.focus({ preventScroll: true }); hover = null; showPinout();
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    try { svg.setPointerCapture(e.pointerId); } catch { /* not in every browser */ }
    if (touches.size > 1) {
      if (drag?.what) putBack(); letGo();
      const [p, q] = [...touches.values()]; drag = { pinch: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, z: view.z, mid: grid({ clientX: (p[0] + q[0]) / 2, clientY: (p[1] + q[1]) / 2 }) }; return;
    }
    const act = e.target.getAttribute?.('data-act'), id = e.target.closest?.('[data-id]')?.getAttribute('data-id');
    drag = { at: grid(e), x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, id, act, key: +e.target.getAttribute?.('data-key'), shift: e.shiftKey || e.ctrlKey || e.metaKey, alt: e.altKey, side: e.button > 0, touch: e.pointerType === 'touch' };
    if (mode === 'select' && !drag.side && (act === 'press' || act === 'key')) press(act === 'key' ? e.target.getAttribute('data-key') : id);
  });
  svg.addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    const d = drag; if (!d) { ghost(grid(e)); return hoverAt(e); }
    if (d.pinch) {
      if (touches.size < 2) return; const [p, q] = [...touches.values()], { w, h, left, top } = size(); view.z = clamp(d.z * Math.hypot(p[0] - q[0], p[1] - q[1]) / d.pinch, 2, 60);
      view.cx = d.mid[0] - ((p[0] + q[0]) / 2 - left - w / 2) / view.z; view.cy = d.mid[1] - ((p[1] + q[1]) / 2 - top - h / 2) / view.z; return setView();
    }
    if (!d.what) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 10 : 4)) return; letGo(); d.what = begin(d); }
    if (d.what === 'pan') { view.cx = d.cx - (e.clientX - d.x) / view.z; view.cy = d.cy - (e.clientY - d.y) / view.z; return setView(); }
    const at = grid(e), to = snap(d.off ? [at[0] + d.off[0], at[1] + d.off[1]] : at);
    if (d.what === 'area') { d.to = at; return overlay(); }
    if (d.what === 'move') return slide(d, Math.round(at[0] - d.at[0]), Math.round(at[1] - d.at[1]));
    const it = itemOf(d.id); let p;
    if (d.what === 'bend') { const v = round2(it.p[d.seg][1] === it.p[d.seg + 1][1] ? at[1] : at[0]); if (v === d.last) return; d.last = v; p = L.bend(it.p, d.seg, v); }
    else { if (to + '' === d.last) return; d.last = to + ''; const hole = L.free(items, ...to, new Set([it.id])) || to, a = d.end ? it.p[0] : hole, z = d.end ? hole : L.last(it); p = it.t === 'wire' ? way(a, z, it.id) : [a, z]; }
    d.next = items.map(i => i === it ? { ...i, p } : i); render(d.next);
  });
  // The round handles that stretch a part with two legs: past each end, so the part itself stays free for moving it
  const knobs = it => { const a = it.p[0], z = L.last(it), k = 1.3 / Math.hypot(z[0] - a[0], z[1] - a[1]); return [[a, z], [z, a]].map(([q, o]) => [q[0] + (q[0] - o[0]) * k, q[1] + (q[1] - o[1]) * k]); };
  // What a press turns into when the pointer moves on
  function begin(d) {
    const it = d.id && itemOf(d.id), mine = it && sel.has(it.id);
    if (d.side || mode !== 'select' && mode !== 'box') return 'pan';
    if (corners.length) return 'pan';                                             // half way round a shape, dragging moves the view
    if (d.shift || mode === 'box') return 'area';
    const one = sel.size === 1 && itemOf([...sel][0]);
    if (one && two(one.t)) { const k = knobs(one).findIndex(q => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) < Math.max(0.6, 14 / view.z)); if (k >= 0) { const leg = k ? L.last(one) : one.p[0], q = knobs(one)[k]; d.id = one.id; d.end = k; d.off = [leg[0] - q[0], leg[1] - q[1]]; return 'end'; } }
    if (!it || d.touch && !mine || it.t === 'board' && !mine && !d.alt && b.at(...snap(d.at))) return 'pan';
    if (!mine) select([it.id]);
    if (it.t === 'wire' && sel.size === 1) {
      const far = [it.p[0], L.last(it)].map(q => Math.hypot(q[0] - d.at[0], q[1] - d.at[1])); d.end = far[0] < far[1] ? 0 : 1;
      if (far[d.end] < Math.max(0.5, (d.touch ? 18 : 6) / view.z)) return 'end';
      if ((d.seg = segment(it, d.at)) >= 0) return 'bend';
    }
    d.all = L.along(items, sel).all; for (const id of d.all) { const { g, name } = draw.get(id); if (name) g.append(name); gDrag.append(g); }
    return 'move';
  }
  const by = (i, u, v) => i.p ? { ...i, p: i.p.map(([x, y]) => [x + u, y + v]) } : { ...i, x: i.x + u, y: i.y + v };
  const around = list => { const q = list.map(L.body); return [Math.min(...q.map(k => k[0])), Math.min(...q.map(k => k[1])), Math.max(...q.map(k => k[2])), Math.max(...q.map(k => k[3]))]; };
  const outline = (list, why) => { const [l, t, r, d] = around(list); return s('rect', { x: l, y: t, width: r - l, height: d - t, class: 'b-ghost ' + (why ? 'no' : 'yes') }); };
  // While things are dragged, only their drawing moves. A frame shows where they would land.
  function slide(d, dx, dy) {
    if (d.dx === dx && d.dy === dy) return; d.dx = dx; d.dy = dy;
    const moved = items.filter(i => d.all.has(i.id)).map(i => by(i, dx, dy)), rest = items.filter(i => !d.all.has(i.id));
    d.rails ||= L.onRail(items, items.filter(i => d.all.has(i.id))); const [u, v] = L.nudge(rest, moved, d.rails, true), there = L.drop(rest, L.seat(rest, moved.map(i => by(i, u, v)), d.rails, true), true);
    d.to = [dx + u, dy + v]; gDrag.setAttribute('transform', `translate(${dx} ${dy})`);
    gGhost.replaceChildren(outline(there, L.fits(rest, there)));
  }
  // End of a drag: the drawings go back to where the list says they are
  function putBack() { for (const g of [...gDrag.children]) settle(draw.get(g.getAttribute('data-id'))); gDrag.removeAttribute('transform'); gGhost.replaceChildren(); render(); }
  // Which wires did not find their own hole after a move? Rails do not count: there every end stays on its rail
  function strays(next, all, dx, dy) {
    const list = items.filter(i => i.t === 'wire' && all.has(i.id)), rails = L.onRail(items, list);
    const ids = list.filter((i, n) => { const now = next.find(q => q.id === i.id); return [[i.p[0], now.p[0]], [L.last(i), L.last(now)]].some(([a, z], e) => !rails[n][e] && (a[0] + dx !== z[0] || a[1] + dy !== z[1])); }).map(i => i.id);
    return ids.length ? `Moved. ${H.list(ids)} took the nearest free hole. Check where ${ids.length > 1 ? 'they go' : 'it goes'}, or press Undo.` : '';
  }
  const up = e => {
    touches.delete(e.pointerId); letGo();
    const d = drag; if (!d) return;
    if (d.pinch) { if (!touches.size) drag = null; return; }                      // after a pinch nothing is clicked, also when one finger stays a moment longer
    drag = null; if (e.type === 'pointercancel') { putBack(); return overlay(); }
    if (!d.what) return d.side ? undefined : click(d);
    if (d.what === 'area') return areaSelect(d.at, d.to);
    if (d.what === 'pan') return;
    const next = d.what === 'move' ? d.to && (d.to[0] || d.to[1]) ? L.shift(items, sel, ...d.to) : null : d.next;
    if (d.what === 'move') putBack(); if (!next) return;
    const all = d.all || new Set([d.id]), why = d.what === 'bend' ? '' : L.fits(next.filter(i => !all.has(i.id)), next.filter(i => all.has(i.id)));
    if (why) { render(); return say2(plain(why)); }
    const other = d.what === 'move' ? strays(next, all, ...d.to) : ''; commit(next, true); say2(other);
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => { hover = null; showPinout(); if (!drag) { gGhost.replaceChildren(); ghosted = ''; } });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  // A mouse wheel moves in steps of about 100, a touchpad in many small ones, and a pinch on it comes with ctrlKey
  svg.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-0.0015 * clamp(e.deltaY * (e.deltaMode ? 33 : 1) * (e.ctrlKey ? 5 : 1), -300, 300)), grid(e)); }, { passive: false });
  function click(d) {
    const g = snap(d.at), it = d.id && itemOf(d.id);
    if (mode === 'box') return corner(d.at, d.touch);
    if (mode === 'paste') return putDown(d.at);
    if (mode !== 'select') {
      // A finger covers several holes when the bench is shown small
      if (d.touch && view.z < 15 && !(mode === 'place' && !two(kind.t) && !CHIPS[kind.t] && !S.DIPS[kind.t] && !['switch', 'button', 'pot'].includes(kind.t))) { [view.cx, view.cy] = d.at; view.z = 26; setView(); return say2('Zoomed in, so that you can hit one hole. Tap it now. Fit shows everything again.'); }
      return mode === 'place' ? place(d.at) : mode === 'wire' ? wireClick(g) : mode === 'probe' ? probeAt(g) : meterAt(g);
    }
    if (d.act === 'power') return power(d.id);
    if (d.act === 'dip' && !d.shift) { select([d.id]); return flipOne(d.id, d.key); }
    if (d.act && d.act !== 'dip') return select([d.id]);
    if (it?.t === 'switch' && !d.shift) { flip(d.id, !it.on); return select([d.id]); }
    const post = it && posts(it) && b.at(...g) && Math.hypot(d.at[0] - g[0], d.at[1] - g[1]) < 0.5;
    if (!it || post || it.t === 'board' && !d.alt && b.at(...g)) return pointAt(g);
    if (d.shift && sel.has(d.id)) { sel.delete(d.id); return select([...sel]); }
    select([d.id], d.shift); showTab('part');
    say2(sel.size > 1 || !it.p ? '' : it.t === 'wire' ? `${it.id}: drag an end to another hole, or pull the wire sideways to bend it.` : `${it.id}: drag it to move it. Drag a round handle to stretch that leg.`);
  }
  // The straight piece of a wire under the pointer
  function segment(it, [x, y]) { for (let k = 0; k < it.p.length - 1; k++) { const [a, c] = [it.p[k], it.p[k + 1]]; if (Math.abs(a[1] - c[1]) < 1e-9 && Math.abs(y - a[1]) < 0.6 && x > Math.min(a[0], c[0]) && x < Math.max(a[0], c[0]) || Math.abs(a[0] - c[0]) < 1e-9 && Math.abs(x - a[0]) < 0.6 && y > Math.min(a[1], c[1]) && y < Math.max(a[1], c[1])) return k; } return -1; }
  function areaSelect(a, z) {
    take([a, [z[0], a[1]], z, [a[0], z[1]]]);
  }
  // A shape is drawn corner by corner. The first corner again closes it, or the last one twice.
  function corner(at, touch) {
    const near = q => q && Math.hypot(q[0] - at[0], q[1] - at[1]) < Math.max(0.6, (touch ? 20 : 10) / view.z);      // the whole ring that is drawn there
    if (corners.length > 2 && (near(corners[0]) || near(corners.at(-1)))) return take(corners);
    if (near(corners.at(-1))) return;
    if (!corners.length) select([]); corners.push(at); aim = null; overlay();
    say2(corners.length < 3 ? `Corner ${corners.length}. Click where the next corner goes.` : `Corner ${corners.length}. Click the first corner to close the shape, or go on.`);
  }
  function take(shape) {
    const ids = L.boxed(items, shape, !!boxWhat.value); corners = []; if (ids.size && mode === 'box') setMode('select');
    select(ids); if (ids.size) showTab('part'); say2(ids.size ? `${sel.size} selected. Drag one of them to move all, or press Copy, Cut or Save as a block.` : 'Nothing in that area.');
  }
  // A click on a hole: every hole joined with it lights up
  function pointAt(g) { select([]); if (!b.at(...g)) return; spot = g; overlay(); inspect(); showTab('part'); }
  function joinedHoles(n) {
    const out = [];
    for (const key of b.strips[n] || []) { const id = key.slice(0, key.lastIndexOf(':')), it = itemOf(id); if (it?.t === 'board') out.push(...S.holes(it, key)); else if (it && posts(it)) out.push(legs(it)[posts(it).indexOf(key.slice(id.length + 1))]); }
    return out.filter(Boolean);
  }
  // The holes of the metal strip under a point, also where nothing is plugged in yet
  function stripHoles(q) { const k = b.at(...q), bd = k && itemOf(k.slice(0, k.lastIndexOf(':'))); return bd?.t === 'board' ? S.holes(bd, k) : [q]; }
  function overlay() {
    const out = [], ring = (q, r, name) => s('circle', { cx: q[0], cy: q[1], r, class: name });
    if (spot) { const n = b.net(...spot); for (const [x, y] of n === undefined ? stripHoles(spot) : joinedHoles(n)) out.push(s('rect', { x: x - 0.32, y: y - 0.32, width: 0.64, height: 0.64, class: 'b-joined' })); out.push(ring(spot, 0.55, 'b-spot')); }
    if (drag?.what === 'area') { const [a, z] = [drag.at, drag.to]; out.push(s('rect', { x: Math.min(a[0], z[0]), y: Math.min(a[1], z[1]), width: Math.abs(a[0] - z[0]), height: Math.abs(a[1] - z[1]), class: 'b-area' })); }
    if (corners.length) out.push(s('polygon', { points: [...corners, ...(aim ? [aim] : [])].map(q => q.join(',')).join(' '), class: 'b-area' }), ...corners.map((q, k) => ring(q, k ? 0.25 : 0.55, 'b-first')));
    const one = sel.size === 1 && itemOf([...sel][0]); if (one?.p) { const ends = [one.p[0], L.last(one)]; if (two(one.t)) knobs(one).forEach((q, k) => out.push(s('line', { x1: ends[k][0], y1: ends[k][1], x2: q[0], y2: q[1], class: 'b-stretch' }), ring(q, 0.5, 'b-handle'))); else out.push(...ends.map(q => ring(q, 0.42, 'b-handle'))); }
    if (b.watch) out.push(s('path', { d: `M${b.watch.at[0]} ${b.watch.at[1]}l1.2 -2.4h1l-1.6 2.4z`, class: 'b-probe' }), ring(b.watch.at, 0.35, 'b-probetip'));
    for (const [q, k] of [...(b.meter ? b.meter.at.map((q, k) => [q, k]) : []), ...(redLead ? [[redLead, 0]] : [])]) out.push(ring(q, 0.5, 'b-lead ' + (k ? 'black' : 'red')), text(q[0], q[1] + 0.27, 'b-leadsign', k ? '−' : '+'));
    if (first && (mode === 'wire' || mode === 'place')) out.push(ring(first, 0.5, 'b-first'));
    gOver.replaceChildren(...out);
  }

  /* ---------- Hovering a chip shows its pins ---------- */
  function hoverAt(e) {
    const id = e.target.closest?.('[data-id]')?.getAttribute('data-id'), it = id && itemOf(id);
    hover = it && CHIPS[it.t] && mode !== 'place' && e.pointerType !== 'touch' ? { id, x: e.clientX, y: e.clientY } : null; showPinout();
  }
  function chipPins(id, big) {
    const p = b.parts.get(id), c = CHIPS[p.t], n = c.pins.length, half = n / 2, w = big ? 260 : 220, rowH = 20, hgt = half * rowH + 16;
    const lv = k => levelOf(p.n[k]), g = s('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'b-pins', role: 'img', 'aria-label': `Pins of ${p.t}` });
    g.append(s('rect', { x: w / 2 - 34, y: 4, width: 68, height: hgt - 8, rx: 4, class: 'b-pinsbody' }), s('path', { d: `M${w / 2 - 8} 4a8 8 0 0 0 16 0`, class: 'b-pinsnotch' }));
    if (c.row) { c.pins.forEach((name, k) => g.append(s('text', { x: w / 2, y: 22 + k * rowH, 'text-anchor': 'middle', class: 'lv-' + lv(k), text: `${k + 1} ${name}` }))); return g; }
    for (let k = 0; k < n; k++) {
      const left = k < half, row = left ? k : n - 1 - k, y = 22 + row * rowH, name = s('tspan', { class: c.low.includes(k) ? 'b-low' : '', text: c.pins[k] });
      g.append(s('text', { x: left ? w / 2 - 40 : w / 2 + 40, y, 'text-anchor': left ? 'end' : 'start', class: 'lv-' + lv(k) }, ...left ? [name, ` ${k + 1}`] : [`${k + 1} `, name]));
    }
    g.append(s('text', { x: w / 2, y: hgt / 2 + 4, 'text-anchor': 'middle', class: 'b-pinsname', text: p.t }));
    return g;
  }
  function showPinout() {
    const p = hover && b.parts.get(hover.id); pinout.hidden = !p?.chip; if (pinout.hidden) return;
    pinout.replaceChildren(h('p', { text: `${p.id}: ${p.t}, ${p.chip.about}. Pin 1 is next to the notch.` }), chipPins(p.id), h('p', { class: 'hint', text: 'Red: high. Grey: low. Yellow: in between. Dashed: nothing holds it. Click the chip to see its gates at work.' + (p.chip.low.length ? ' A line above a name: this pin does its job when it is low.' : '') }));
    const r = stage.getBoundingClientRect(), x = hover.x - r.left, y = hover.y - r.top, w = pinout.offsetWidth, tall = pinout.offsetHeight;        // beside the pointer, and always inside the bench
    pinout.style.left = clamp(x + 20 + w > r.width ? x - w - 20 : x + 20, 4, Math.max(4, r.width - w - 4)) + 'px'; pinout.style.top = clamp(y - 40, 4, Math.max(4, r.height - tall - 4)) + 'px';
  }

  /* ---------- Tools ---------- */
  const FULL = 'That row of five is full. Each hole takes one leg.';
  function setMode(m, k) {
    mode = m; kind = k || null; first = null; corners = []; if (m !== 'meter') redLead = null; gGhost.replaceChildren(); ghosted = ''; aim = null;
    for (const id in tools) tools[id].setAttribute('aria-pressed', id === m);
    svg.dataset.mode = m; colorPick.hidden = m !== 'wire'; meterMode.hidden = m !== 'meter'; boxWhat.hidden = m !== 'box';
    say2({ select: 'Click a part to see it, drag it to move it. Click a hole to see what it is joined with. Drag the table to look around. Box selects many at once.', box: 'Drag a box. Or, for an uneven shape, click corner after corner around it. The list beside the buttons: the circuit only, or the whole breadboard.', paste: `Click where ${kind?.name} goes. Esc stops.`, wire: 'Click a hole or terminal, then the next. The wire finds its own way. Beside the buttons you choose its colour: Auto colour changes it for you (red at +, black at −), Keep holds one colour. Esc stops.', probe: 'Touch any point. This probe reads the simulation and never disturbs the circuit.', meter: 'Click where the red lead goes, then the black lead. Beside the button you choose what it measures.', place: !kind ? '' : two(kind.t) ? `${kind.name}: click where the ${{ led: 'long leg (+)', diode: 'anode (the end without the ring)', cap: kind.more.uf >= 1 ? '+ leg' : 'first leg' }[kind.t] || 'first leg'} goes, then the other leg. Esc stops.` : `Click on the bench to put down ${kind.name}. R turns it, Esc stops.` }[m]);
    overlay(); readings();
  }
  // A new item of this kind with its middle at the pointer, in the nearest holes where it fits. On a turned board it is turned as well.
  function candidate([gx, gy]) {
    const on = kind.t !== 'board' && !MODULES[kind.t] && kind.t !== 'supply' && items.find(i => { const q = i.t === 'board' && L.body(i); return q && gx > q[0] && gx < q[2] && gy > q[1] && gy < q[3]; });
    const raw = { id: L.namer(items)(kind.t), t: kind.t, ...kind.more, x: 0, y: 0, r: kind.r ?? (on ? on.r || 0 : 0) }, q = L.body(raw), to = kind.t === 'label' ? round2 : Math.round, it = { ...raw, x: to(gx - (q[0] + q[2]) / 2), y: to(gy - (q[1] + q[3]) / 2) }, [u, v] = L.nudge(items, [it]);
    return { ...it, x: it.x + u, y: it.y + v };
  }
  let ghosted = '', aim = null;                                                 // what is shown already, and where the pointer was last
  function ghost(at) {
    const g = snap(at), same = k => ghosted === k || !(ghosted = k); aim = at;
    if (mode === 'wire' && first) { if (same('w' + g)) return; const z = plug(g) || g, p = way(first, z); return gGhost.replaceChildren(s('polyline', { points: p.map(q => q.join(',')).join(' '), class: 'b-wire ghost', style: `--w: var(--wire-${wireColor(first, z)})` })); }
    if (corners.length) return overlay();
    if (mode === 'paste') {
      if (same('p' + g)) return; const { put, why, dx, dy } = landing(at, true);
      kind.look ||= s('g', { class: 'b-shadow' }, kind.list.map(i => { const e = make(i).g; e.removeAttribute('data-id'); return e; }));
      kind.look.setAttribute('transform', `translate(${dx} ${dy})`); return gGhost.replaceChildren(kind.look, outline(put, why));
    }
    if (mode !== 'place') return;
    const leg = two(kind.t) && (plug(g) || g); if (leg && (!first || leg + '' === first + '')) { ghosted = ''; return gGhost.replaceChildren(s('circle', { cx: leg[0], cy: leg[1], r: 0.4, class: 'b-ghostline' })); }
    const it = leg ? { id: 'X0', t: kind.t, ...kind.more, p: [first, leg] } : candidate(at); if (same([it.x, it.y, it.r, it.p].join())) return;
    const why = L.fits(items, [it]), q = L.body(it), look = make(it).g; look.removeAttribute('data-id'); look.classList.add('b-shadow');
    gGhost.replaceChildren(look, s('rect', { x: q[0], y: q[1], width: q[2] - q[0], height: q[3] - q[1], class: 'b-ghost ' + (why ? 'no' : 'yes') }));
  }
  const plug = q => L.free(items, ...q);                                        // the hole itself, or a free one of the same row of five; null if that is full
  function place(at) {
    if (two(kind.t)) {
      const g = plug(snap(at)); if (!g) return say2(FULL);
      if (!first) { first = g; overlay(); return say2(`Now click where the ${kind.t === 'led' ? 'short leg (−)' : kind.t === 'diode' ? 'cathode (the end with the ring)' : kind.t === 'cap' && kind.more.uf >= 1 ? '− leg' : 'other leg'} goes.`); }
      if (g + '' === first + '') return say2('The two legs need two different holes.');
      const it = { id: L.namer(items)(kind.t), t: kind.t, ...kind.more, p: [first, g] }, why = L.fits(items, [it]); first = null; gGhost.replaceChildren(); ghosted = '';
      if (why) { overlay(); return say2(plain(why)); }
      commit([...items, it]); select([it.id]); return say2(`${it.id} is in. Click again to put down another, or press Esc.`);
    }
    const it = candidate(at), why = L.fits(items, [it]); if (why) return say2(plain(why));
    gGhost.replaceChildren(); ghosted = ''; commit([...items, it]); select([it.id]);
    if (it.t === 'label') { setMode('select'); showTab('part'); return detail.querySelector('input')?.select(); }
    say2(`${it.id} is on the bench. Click again to put down another, or press Esc.`);
  }
  function wireClick(g) {
    const q = plug(g); if (!q) return say2(FULL);
    if (!first) { first = q; overlay(); return say2(`From ${placeName(...q)}. Now click where it goes.`); }
    if (q + '' === first + '') { first = null; gGhost.replaceChildren(); overlay(); return say2('Stopped.'); }
    const w = { id: L.namer(items)('wire'), t: 'wire', color: wireColor(first, q), p: way(first, q) }, why = L.fits(items, [w]); first = null; gGhost.replaceChildren(); ghosted = '';
    if (why) { overlay(); return say2(plain(why)); }
    commit([...items, w]); say2(`${w.id}: from ${placeName(...w.p[0])} to ${placeName(...q)}.`);
  }

  /* ---------- Logic probe and meter ---------- */
  function probeAt(g) { const n = b.net(...g); b.watch = { at: g, count: 0, level: b.level(n), net: n }; overlay(); readings(); say2(''); }
  // The red lead waits on the page until the black one is placed: only then is the meter part of the circuit
  function meterAt(g) {
    if (!redLead) { redLead = g; if (b.meter) { b.meter = null; reload(); } overlay(); readings(); return say2('Now click where the black lead goes.'); }
    b.meter = { at: [redLead, g], mode: meterMode.value }; redLead = null; reload(); overlay(); readings(); say2(''); stopped();
  }
  // Only the words change, so that the Away buttons stay where they are while someone presses them
  function readings() {
    const w = b.watch, m = b.meter; probeBox.hidden = !w; meterBox.hidden = !m && !redLead;
    if (w) {
      const r = w.net === undefined ? null : H.look(b, w.net), free = !r || r.kind === 'float'; say(probeWord, !r ? 'NOTHING HERE' : free ? 'FLOATING' : r.level === 'between' ? 'NOT VALID' : r.level.toUpperCase()); probeWord.className = 'b-probeword lv-' + (free ? 'open' : r.level);
      say(probeVolts, r ? H.volts(r.v) : ''); say(probeCount, `${w.count} ${w.count === 1 ? 'change' : 'changes'}`);
    }
    if (!meterBox.hidden) { const g = m && H.gauge(b); say(meterName, { volt: 'Volts', amp: 'Amperes', ohm: 'Ohms' }[meterMode.value]); say(meterValue, !m ? 'The black lead is missing' : m.e ? g.text : 'A lead touches nothing'); say(meterNote, g?.note || ''); }
  }

  /* ---------- Keys ---------- */
  document.addEventListener('keydown', e => {
    const t = e.target, k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, field = t.matches?.('input:not([type=checkbox]):not([type=range]), textarea, select'), fresh = ctrl && 'zy'.includes(k) && t.value === t.defaultValue;
    if (!root.hidden && field && k === 'escape') return svg.focus({ preventScroll: true });
    if (root.hidden || e.defaultPrevented || e.altKey || field && t.tagName !== 'SELECT' && !fresh) return;            // someone is typing. In a field where nothing was typed, Ctrl+Z means the bench.
    const rub = corners.length ? () => { corners.pop(); overlay(); } : removeSel;           // the last corner, or what is selected
    const act = ctrl ? { z: () => e.shiftKey ? redo() : undo(), y: redo, c: () => copySel(), x: cutSel, v: paste, d: duplicate, a: () => { select(items.map(i => i.id)); showTab('part'); } }[k]
      : { delete: rub, backspace: rub, enter: corners.length > 2 && t === svg ? () => take(corners) : null, escape: () => { if (corners.length) { corners = []; overlay(); say2('Stopped.'); } else if (dropFirst()) say2('Stopped.'); else if (mode !== 'select') setMode('select'); else select([]); } }[k];
    if (act) { if (ctrl && 'cx'.includes(k) && String(getSelection())) return; e.preventDefault(); return act(); }           // marked text on the page is copied as usual
    if (ctrl || field) return;
    if (k === '/') { e.preventDefault(); showTab('drawer'); findPart.focus(); return findPart.select(); }
    const more = { r: turnSel, w: () => setMode('wire'), b: () => setMode('box'), v: () => setMode('select'), p: () => setMode('probe'), m: () => setMode('meter'), f: fit, '+': () => zoom(1.25), '=': () => zoom(1.25), '-': () => zoom(0.8), '.': () => { if (!running) stepOnce(); } }[k]; if (more) return more();
    if (k === ' ' && t === svg) { e.preventDefault(); return setRun(!running); }
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]; if (!arrow || !main.contains(t)) return;
    e.preventDefault();
    if (!sel.size) { view.cx += arrow[0] * 3; view.cy += arrow[1] * 3; return setView(); }
    const next = L.shift(items, sel, ...arrow), { all } = L.along(items, sel), why = L.fits(next.filter(i => !all.has(i.id)), next.filter(i => all.has(i.id)));
    if (why) return say2(plain(why)); const other = strays(next, all, ...arrow); commit(next, true); say2(other);
  });

  /* ---------- The side panel: what is selected ---------- */
  function field(label, input) { return h('label', { class: 'b-field' }, h('span', { text: label }), input); }
  // A value with its limits. What cannot be used is put back.
  function num(it, key, name, value) {
    const [low, high] = L.LIMIT[key], e = h('input', { type: 'number', value, step: 'any', min: low, max: high, onchange: () => { const v = +e.value; if (e.value.trim() && v >= low && v <= high) return change(it.id, { [key]: v }); e.value = value; say2(`${name}: please choose a number from ${low} to ${high.toLocaleString('en')}.`); } });
    return field(name, e);
  }
  const slider = (name, value, set) => field(name, h('input', { type: 'range', min: 0, max: 1, step: 0.01, value, oninput: e => set(+e.target.value) }));
  const pickColour = (it, list, now) => field('Colour', h('select', { onchange: e => change(it.id, { color: e.target.value }) }, list.map(k => h('option', { value: k, text: k, selected: now === k }))));
  const keep = (id, text) => h('label', { class: 'b-check' }, h('input', { type: 'checkbox', checked: held.has(id), onchange: e => { if (e.target.checked) held.add(id); else held.delete(id); flip(id, e.target.checked); } }), text);
  /* How to use each kind of part: in the drawer when it is picked, and in the Part tab */
  const HOW = {
    board: 'The five holes of a short row are joined inside. The gap in the middle separates the two halves. The long rails marked + and − carry the supply along the board. A board without rails has only the rows: put a power rail beside it, and it clicks on.',
    supply: 'Wire + to a red rail and − to a blue rail. Click the key on its case to switch it on or off. Set the volts in the Part tab; most chips want 5 V.',
    resistor: 'It limits the current. Either way round. Put its two legs in different rows. In front of an LED, 330 Ω is a good start. Change the value in the Part tab.',
    led: 'The leg marked + goes toward the supply or the output, the other leg toward −. Always put a resistor in the same path, or it burns.',
    diode: 'Current goes one way only: from the anode to the cathode, the end with the ring. Turn it round and it blocks.',
    cap: 'It stores charge and fills slowly through a resistor. From 1 µF up it has a + leg, which goes to the higher voltage. A larger value means a longer time.',
    button: 'Put it across the gap. Pressing joins the left legs to the right legs. For a chip input: wire one side to the input and the other to −, and add a 10 kΩ resistor from the input to +. The input is then high, and low while you press. Press and hold it on the bench, or tick Keep pressed in the Part tab.',
    dip8: 'Put it across the gap, like a chip. It holds separate small switches. A slider that is on joins the leg above it with the leg below it; off cuts them. Click a slider to move it. For chip inputs: wire one side to + and the other side to the inputs, and add a resistor of about 1 kΩ from each input to −. On is then high, off is low.',
    dip4: 'Put it across the gap, like a chip. It holds separate small switches. A slider that is on joins the leg above it with the leg below it; off cuts them. Click a slider to move it. For chip inputs: wire one side to + and the other side to the inputs, and add a resistor of about 1 kΩ from each input to −. On is then high, off is low.',
    switch: 'Put its three legs in three different columns. The middle leg is joined to the left or the right leg. For a logic input: middle to the input, one side to +, the other to −. Click it to flip.',
    pot: 'Put its three legs in three different columns. Wire the two outer legs to + and −. The middle leg then gives any voltage in between. Turn the knob in the Part tab.',
    wire: 'Choose the Wire tool, click one hole, then the next. It joins them. Type a name in the Part tab to label it.',
    label: 'Only a note on the bench. It does nothing in the circuit.',
    CLOCK: 'It switches between high and low by itself. Wire its supply, then its output to the input that needs a beat. Set the speed in the Part tab.',
    NE555: 'A timer. Put it across the gap, pin 1 next to the notch. Pin 1 GND to −, pins 8 VCC and 4 RESET to +. For ready circuits open Guided builds and pick a 555 one.',
    chip: 'Put it across the gap, pin 1 next to the notch. Give VCC +5 V and GND −, or nothing happens. The Part tab names its pins. An input that is left open floats.',
    probe: 'Wire its + and − to a 5 V supply. Then lead a wire from its tip to the point you want to test, and watch its lamps.',
    TestPoints: 'Wire its + and − to a 5 V supply. Each terminal then carries another kind of signal. Lead the tip of a probe to one and see what the probe says.',
  };
  const howTo = t => HOW[t] || (CHIPS[t] ? HOW.chip : HOW.probe);
  // The outline of the selected wires, one or many: on unless it is switched off
  function outlineBox() {
    const wires = items.filter(i => i.t === 'wire' && sel.has(i.id)), on = wires.filter(i => i.edge !== false).length; if (!wires.length) return [];
    const box = h('input', { type: 'checkbox', onchange: e => { const edge = e.target.checked; commit(items.map(i => i.t === 'wire' && sel.has(i.id) ? { ...i, edge } : i), true); } });
    box.checked = on === wires.length; box.indeterminate = on > 0 && on < wires.length;
    return [h('label', { class: 'b-check' }, box, wires.length > 1 ? `Outline on these ${wires.length} wires` : 'Outline')];
  }
  function inspect() {
    const out = [], told = h('div', { class: 'b-explain' }), explain = f => button('Explain what is happening here', () => told.replaceChildren(...f().map(t => rich(t)))); gatesLive = null;
    const edit = () => [button('Turn', () => turnSel()), button('Copy', () => copySel()), button('Cut', () => cutSel()), button('Delete', () => removeSel()), button('Save as a block', () => { showTab('drawer'); blockName.focus(); say2('Type a name for the block, then press Enter.'); })];
    if (spot) {
      const n = b.net(...spot), hs = n === undefined ? [] : joinedHoles(n), row = stripHoles(spot).length;
      out.push(h('h2', { text: placeName(...spot) }), h('p', { text: n === undefined ? `Nothing is plugged in here yet. ${row > 1 ? `Its ${row} holes are joined inside the board. The bench shows them.` : ''}` : `${hs.length} ${hs.length === 1 ? 'hole is' : 'holes and terminals are'} joined with it. The bench shows them.` }));
      out.push(h('div', { class: 'bar' }, explain(() => H.explainNet(b, b.net(...spot)))), told);
    } else if (sel.size === 1) {
      const id = [...sel][0], it = itemOf(id), p = b.parts.get(id), c = CHIPS[it.t], m = MODULES[it.t], props = h('div', { class: 'b-props' });
      out.push(h('h2', { text: `${id}: ${c ? `${it.t}, ${c.about}` : m ? m.about : H.NAME[it.t]}` }));
      out.push(h('h3', { text: 'How to use it' }), h('p', { text: howTo(it.t) }));
      if (p?.dead) out.push(h('p', { class: 'b-bad', text: `${id} is dead. It got too hot.` }), button('Replace it, free of charge', () => { b.parts.delete(id); reload(); render(); inspect(); save(); say2(`${id} is new. If the reason is still there, it will die again.`); }, { class: 'main' }));
      if (it.t === 'resistor' || it.t === 'pot') props.append(num(it, 'ohm', 'Ohms', it.ohm));
      if (it.t === 'cap') props.append(num(it, 'uf', 'Microfarads', it.uf));
      if (it.t === 'pot') props.append(slider('Knob', it.turn ?? 0.5, turn => adjust(id, { turn })));
      if (it.t === 'led') props.append(pickColour(it, Object.keys(S.LED), it.color || 'red'));
      if (it.t === 'wire') props.append(pickColour(it, WIRE, it.color), field('Name', h('input', { type: 'text', value: it.text || '', maxlength: 40, placeholder: 'For example clock', onchange: e => change(id, { text: e.target.value.trim() }) })), ...outlineBox());
      if (it.t === 'supply') props.append(num(it, 'volts', 'Volts', it.volts ?? 5), button(it.on === false ? 'Switch on' : 'Switch off', () => power(id)));
      if (it.t === 'CLOCK') props.append(num(it, 'hz', 'Swings per second', it.hz || 1));
      const bytes = c?.bytes && h('textarea', { text: L.dump(it.data, c.bytes), rows: 6, spellcheck: 'false', class: 'b-bytes', placeholder: 'empty: every byte is ff', onchange: e => { try { change(id, { data: L.undump(e.target.value, c.bytes) }); say2(`${id} has new contents.`); } catch (x) { say2(x.message); } } });
      if (bytes) props.append(field('Contents, in hex: address, then its bytes', bytes));
      if (it.t === 'label') props.append(field('Text', h('input', { type: 'text', value: it.text || '', maxlength: 200, onchange: e => change(id, { text: e.target.value }) })));
      if (it.t === 'switch') props.append(button(it.on ? 'Flip to the left' : 'Flip to the right', () => { flip(id, !itemOf(id).on); inspect(); }));
      if (S.DIPS[it.t]) props.append(h('div', { class: 'bar', role: 'group', 'aria-label': 'Sliders that are on' }, Array.from({ length: S.DIPS[it.t] }, (_, k) => h('label', { class: 'b-check' }, h('input', { type: 'checkbox', checked: !!(it.bits >> k & 1), onchange: () => flipOne(id, k) }), `${k + 1}`))));
      if (it.t === 'button') props.append(keep(id, 'Keep pressed'));
      if (m) {
        for (const [k, , , word] of m.keys || []) props.append(keep(id + '/' + k, `Keep "${word}" pressed`));
        for (const [k] of m.knobs || []) props.append(slider('Knob', it.set?.[k]?.turn ?? m.items.find(i => i.id === k)?.turn ?? 0.5, turn => { const set = itemOf(id).set; adjust(id, { set: { ...set, [k]: { ...set?.[k], turn } } }); }));
        props.append(button('Take it apart on the bench', () => unpackPart(id)), h('p', { class: 'hint', text: `Inside: ${partsList(it.t)}.` }));
      }
      if (props.firstChild) out.push(props);
      if (p?.chip) { const gates = h('div', { class: 'b-gates' }); out.push(h('h3', { text: 'Inside, as it is now' }), gates); gatesLive = () => { gatesNow(id, gates); if (bytes && bytes.value === bytes.defaultValue) bytes.value = bytes.defaultValue = L.dump(itemOf(id)?.data, c.bytes); }; gatesNow(id, gates); }
      if (c?.sheet) out.push(h('p', {}, h('a', { href: c.sheet, target: '_blank', rel: 'noopener', text: `Datasheet of the ${it.t}` })));
      if (c?.note) out.push(h('p', { class: 'hint', text: c.note }));
      out.push(h('div', { class: 'bar' }, explain(() => H.explain(b, id)), edit()), told);
    } else if (sel.size > 1) {
      const together = items.some(i => sel.has(i.id) && i.g);
      out.push(h('h2', { text: `${sel.size} selected` }), ...outlineBox(), h('div', { class: 'bar' }, edit(), button(together ? 'Ungroup' : 'Group', () => group(!together))));
    } else out.push(h('h2', { text: 'Nothing selected' }), h('p', { text: 'Click a part to see it here, or a hole to see what it is joined with.' }));
    const all = () => [...detail.querySelectorAll('input, select, button')], was = all().indexOf(document.activeElement), kind = document.activeElement.type;       // the keyboard stays on the control it used
    detail.replaceChildren(...out); const now = was >= 0 && all()[was]; if (now && now.type === kind) now.focus({ preventScroll: true });
  }
  function gatesNow(id, into) {
    const p = b.parts.get(id); if (!p?.chip) return;
    const d = p.chip, side = q => { const l = !p.live ? 'off' : q.ref < 0 || d.run ? q.h ? 'high' : 'low' : H.volts(b.V[q.node]); return h('span', { class: 'lv-' + l, text: `${d.pins[q.pin]} ${l}` }); };
    const end = g => { const l = !p.live ? 'off' : g.out === S.OFF ? 'open' : g.out ? 'high' : 'low'; return h('span', { class: 'lv-' + l, text: `${d.pins[g.pin]} ${l === 'open' ? 'lets go' : l}` }); };
    const rows = (d.run ? p.blocks.map(k => ({ ...k, ins: H.reads(k) })) : p.gates.map(g => ({ kind: g.kind, ins: g.ins, gates: [g] }))).map(k => h('li', {}, ...k.ins.map(side), h('span', { text: ` → ${{ CMP: 'compares', CLOCK: 'swings', TIMER: 'times', DRAIN: 'times' }[k.kind] || k.kind}${d.holds && k.mem ? ` holds ${d.holds(k.mem, k.was, p.item)}` : ''} → ` }), ...k.gates.map(end)));
    into.replaceChildren(chipPins(id, true), h('p', { text: p.live ? `Supply ${H.volts(p.v)}.` : 'No working supply: nothing happens inside.' }), h('ol', { class: 'b-gatelist' }, rows));
  }
  // First a hint, and the cause only when asked again. Then the next finding.
  function whyAsk() {
    const list = H.why(b, { paused: !running }), same = asked.list.length === list.length && asked.list.every((f, i) => f.hint === list[i].hint), old = marks;
    if (!same) asked = { list, k: 0, deep: false }; else if (!asked.deep) asked.deep = true; else { asked.k = (asked.k + 1) % Math.max(1, list.length); asked.deep = false; }
    const f = list[asked.k]; asked.list = list; marks = new Set(f && asked.deep ? f.at.map(id => id.split('/')[0]) : []); whyBox.classList.remove('old');
    for (const id of [...old, ...marks]) if (draw.has(id)) cls(draw.get(id).g, 'flag', marks.has(id));
    if (!f) return whyBox.replaceChildren(h('p', { text: 'I find nothing wrong. If it still does not do what you want, select a part or a hole and ask "Explain what is happening here".' }));
    whyBox.replaceChildren(h('p', { class: 'b-hint', text: (list.length > 1 ? `${asked.k + 1} of ${list.length}. ` : '') + f.hint }), asked.deep ? rich(f.cause) : h('p', { class: 'hint', text: 'Ask again for the cause.' }), h('p', { class: 'hint b-oldnote', text: 'You changed the circuit after this answer.' }));
  }
  function partsList(t) {
    const count = {}; for (const i of MODULES[t].items) { const n = i.t === 'board' ? 'breadboard' : CHIPS[i.t] ? i.t : i.t === 'resistor' ? `resistor ${H.ohms(i.ohm)}` : i.t === 'led' ? `${i.color || 'red'} LED` : i.t === 'cap' ? `capacitor ${i.uf} µF` : H.NAME[i.t] || i.t; count[n] = (count[n] || 0) + 1; }
    return H.list(Object.entries(count).map(([n, k]) => `${k} × ${n}`));
  }
  function unpackPart(id) {
    const it = itemOf(id), down = (l, dy) => l.map(i => i.p ? { ...i, p: i.p.map(([x, y]) => [x, y + dy]) } : { ...i, y: i.y + dy }), out = L.unpack(items, { ...it, y: it.y + MODULES[it.t].size[1] + 6 });
    let dy = 0; while (dy < 800 && L.fits(items, down(out, dy))) dy += 4;
    const placed = down(out, dy); commit([...items, ...placed]); select(placed.map(i => i.id)); fit(); say2(`The circuit inside ${id} now lies below it, built from real parts. It has no supply yet.`);
  }

  /* ---------- The drawer ---------- */
  const DRAWER = [
    ['Boards and power', [['Breadboard, 830 holes', 'board', { n: 63 }], ['Half breadboard, 400 holes', 'board', { n: 30 }], ['Breadboard without rails, 630 holes', 'board', { n: 63, rail: false }], ['Half breadboard without rails, 300 holes', 'board', { n: 30, rail: false }], ['Power rail, on its own', 'board', { n: 63, rail: true }], ['Supply, 5 V', 'supply', { volts: 5, on: true }]]],
    ['Chips', Object.keys(CHIPS).filter(n => n !== 'CLOCK').sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(n => [`${n}: ${CHIPS[n].about}`, n, {}]).concat([['Clock module, 1 swing per second', 'CLOCK', { hz: 1 }]])],
    ['Parts', [...[220, 330, 1000, 4700, 10000, 68000, 100000].map(o => [`Resistor ${H.ohms(o)}`, 'resistor', { ohm: o }]), ...Object.keys(S.LED).map(c => [`LED, ${c}`, 'led', { color: c }]),
      ['Capacitor 0.1 µF', 'cap', { uf: 0.1 }], ['Capacitor 10 µF (has a + leg)', 'cap', { uf: 10 }], ['Diode 1N4148', 'diode', {}], ['Potentiometer 10 kΩ', 'pot', { ohm: 10000, turn: 0.5 }], ['Switch', 'switch', { on: false }], ['DIP switch, 8 sliders', 'dip8', { bits: 0 }], ['DIP switch, 4 sliders', 'dip4', { bits: 0 }], ['Button', 'button', { on: false }], ['Label', 'label', { text: 'Label' }]]],
    ['Probes', Object.keys(MODULES).filter(n => /^Probe|TestPoints/.test(n)).map(n => [`${n}: ${MODULES[n].about}`, n, {}])],
  ];
  /* Circuits of your own, kept under a name for all projects. bare: without the breadboard, which is kept only to know the holes. They are saved like projects, and checked like a file before they are used. */
  const mine = h('div', { class: 'b-mine' }), blockName = h('input', { type: 'text', maxlength: 60, placeholder: 'Name, for example timer', 'aria-label': 'Name of the new block', onkeydown: e => { if (e.key === 'Enter') saveBlock(); } });
  const blocks = () => { const l = loadJSON('bench.blocks', []); return Array.isArray(l) ? l.filter(b => b && typeof b.name === 'string' && Array.isArray(b.items)) : []; };
  function saveBlock() {
    const bare = sel.size > 0 && ![...sel].some(id => itemOf(id).t === 'board'), list = bare ? L.circuit(asNow(items), L.withWiring(items, sel)) : L.block(asNow(items), sel), want = blockName.value.trim(), old = blocks(); let name = want;
    if (!items.length) return say2('The bench is empty. Build something first.');
    if (!want) { blockName.focus(); return say2('Give the block a name first, for example timer.'); }
    for (let k = 2; old.some(b => b.name === name); k++) name = `${want} (${k})`;
    const ok = keepIt('bench.blocks', JSON.stringify([...old, { name, items: list, ...(bare && { bare }) }])); blockName.value = ''; minePane();
    say2(`"${name}" is saved${bare ? ' without a breadboard' : ''}: ${things(bare ? list.filter(i => i.t !== 'board') : list)}.` + (ok ? ' You find it in the drawer, in every project.' : ' But this browser does not keep it when you close the page. Export the bench as a file, under Projects.'));
  }
  const things = l => l.length === 1 ? '1 item' : `${l.length} parts and wires`;
  function useBlock(block) {
    let list; try { list = L.check(block.items); } catch (e) { return say2(`"${block.name}" cannot be used. ${e.message}`); }
    if (block.bare) { const parts = list.filter(i => i.t !== 'board'); return parts.length ? carry({ list: parts, rails: L.onRail(list, parts), name: `"${block.name}"` }) : say2(`"${block.name}" is empty.`); }
    const put = L.below(items, list); commit([...items, ...put]); setMode('select'); select(put.map(i => i.id)); fit();
    say2(`"${block.name}" is on the bench: ${things(put)}. ` + (put.some(i => i.t === 'supply') ? 'It brought its own supply.' : 'It has no supply of its own: wire its rails to yours.'));
  }
  function minePane() {
    const list = blocks(); let sure = null;
    mine.replaceChildren(h('h3', { text: 'My blocks' }), h('p', { class: 'hint', text: 'Keep a circuit under a name and use it again in any project. What is selected is saved: with Box you choose the circuit only, or the whole breadboard. With nothing selected, the whole bench is saved.' }),
      h('div', { class: 'bar' }, blockName, button('Save as a block', () => saveBlock())),
      h('ul', { class: 'b-projects plain' }, list.map((b, k) => h('li', {}, h('span', {}, b.name, h('small', { text: b.bare ? things(b.items.filter(i => i?.t !== 'board')) + ', no breadboard' : things(b.items) })), button('Put on the bench', () => useBlock(b), { 'aria-label': `Put ${b.name} on the bench` }),
        button('Delete', e => { if (sure !== k) { sure = k; e.target.textContent = 'Really delete?'; return; } keepIt('bench.blocks', JSON.stringify(blocks().filter((_, n) => n !== k))); minePane(); say2(`The block "${b.name}" is deleted. Copies on your benches stay.`); }, { 'aria-label': `Delete ${b.name}` })))));
  }
  // A small picture of the part, wired, beside the drawer. It is drawn with the bench's own drawing.
  const peek = h('div', { class: 'b-peek', hidden: true, 'aria-hidden': true }); root.append(peek);
  function showPeek(t, by) {
    const text = H.wired(t); if (!text) return;
    const rank = i => i.t === 'board' ? 0 : i.t === 'wire' ? 2 : 1, list = L.lay(H.parse(text)).filter(i => !(MODULES[t] && i.t === 'board')).sort((a, z) => rank(a) - rank(z)), pic = s('svg', { class: 'benchsvg' }, list.map(i => make(i).g));
    peek.replaceChildren(pic); peek.hidden = false;
    const q = pic.getBBox(); pic.setAttribute('viewBox', `${q.x - 0.5} ${q.y - 0.5} ${q.width + 1} ${q.height + 1}`);
    const r = side.getBoundingClientRect(), w = peek.offsetWidth, tall = peek.offsetHeight, beside = r.left - w - 8;
    peek.style.left = Math.max(8, beside) + 'px'; peek.style.top = clamp(beside >= 8 ? by.getBoundingClientRect().top - tall / 2 : by.getBoundingClientRect().bottom + 8, 8, Math.max(8, innerHeight - tall - 8)) + 'px';
  }
  const hidePeek = () => { peek.hidden = true; };
  // Other words that people use for these. A chip is also found by its number without letters: 7404, 555.
  const ALSO = { board: 'bread board', supply: 'power battery', CLOCK: 'oscillator', cap: 'uf', pot: 'variable resistor knob', switch: 'toggle', dip4: 'dipswitch', dip8: 'dipswitch', button: 'push tact', label: 'text note', led: 'light lamp',
    '28C16': 'rom', '74HC595': 'serial', '74LS04': 'inverters', '74LS107': 'latch', '74LS76': 'latch', '74LS138': 'demultiplexer', '74LS139': 'demultiplexer', '74LS157': 'multiplexer mux', '74LS173': 'latch flip-flops', '74LS273': 'latch flip-flops', '74LS245': 'transceiver buffer', '74LS283': 'sum' };
  const words = ([text, t, more]) => [text, t, ALSO[t] || '', CHIPS[t] ? 'ic ' + t.replace(/[A-Z]+/g, '') : '', more.ohm || ''].join(' ');
  let findPart = null;
  function drawerPane() {
    const find = findPart = h('input', { type: 'search', placeholder: 'Search chips and parts: NAND, 7404, 10k, red LED', 'aria-label': 'Search the drawer', title: 'Press / to come here, Enter to take the first one' }), list = h('div', { class: 'b-drawer' }), picked = h('div', { class: 'b-explain b-picked' });
    const fill = () => {
      const groups = DRAWER.map(([name, all]) => [name, all.filter(e => H.finds(find.value, words(e)))]).filter(g => g[1].length);
      list.replaceChildren(...groups.map(([name, hits]) => h('div', {}, h('h3', { text: name }), h('div', { class: 'b-entries' }, hits.map(([text, t, more]) => button(text, e => { setMode('place', { name: text, t, more }); picked.replaceChildren(h('h3', { text: 'How to use it' }), h('p', { text: howTo(t) })); e.currentTarget.after(picked); }, { onpointerenter: e => { if (e.pointerType === 'mouse') showPeek(t, e.currentTarget); }, onpointerleave: hidePeek, onfocus: e => { if (e.target.matches(':focus-visible')) showPeek(t, e.target); }, onblur: hidePeek }))))), ...groups.length ? [] : [h('p', { text: 'The drawer has nothing with that name yet.' })]);
      if (find.value.trim()) list.after(mine); else list.before(mine);          // what you search for stands right below the search box
    };
    find.addEventListener('input', fill); fill();
    find.addEventListener('keydown', e => { if (e.key === 'Enter' && find.value.trim()) list.querySelector('button')?.click(); });
    panes.drawer.replaceChildren(find, h('p', { class: 'hint', text: 'As many as you like. Pick one, then click on the bench. A resistor, LED, capacitor or diode takes two clicks: one for each leg.' }), mine, list); minePane(); fill();
  }

  /* ---------- Projects: autosave, export, import ----------
     What the browser refuses to keep stays in this map until the page is closed, and the page says so. */
  const memory = new Map(), recall = k => memory.get(k) ?? store.get(k), keepIt = (k, v) => { const ok = store.set(k, v); if (ok) memory.delete(k); else memory.set(k, v); return ok; };
  const loadJSON = (k, d) => { try { return JSON.parse(recall(k)) ?? d; } catch { return d; } };
  const projects = () => { const l = loadJSON('bench.projects', []); return Array.isArray(l) ? l.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string') : []; };
  let saveTimer = 0, kept = true;
  const fleeting = location.protocol === 'claude-preview-page:';                  // the file preview of the Claude app keeps things only until it is closed
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 600); }
  function saveNow() {
    clearTimeout(saveTimer); if (!project) return;
    const list = projects(), at = list.findIndex(p => p.id === project.id), row = { ...project, when: Date.now(), parts: items.length }; if (at < 0) list.unshift(row); else list[at] = row;
    const ok = [['bench.p.' + project.id, JSON.stringify({ items, dead: [...b.parts.values()].filter(p => p.dead).map(p => p.id) })], ['bench.projects', JSON.stringify(list)], ['bench.last', project.id]].map(([k, v]) => keepIt(k, v)).every(Boolean);
    if (ok !== kept) { kept = ok; if (!ok) say2('This browser does not keep your benches. Export this one as a file (under Projects), or it is gone when you close the page.'); if (!panes.files.hidden) filesPane(); }
    say(projName, project.name + (!ok ? ' (not saved)' : fleeting ? ' (lost when this preview closes)' : '')); cls(projName, 'b-bad', !ok || fleeting);
  }
  // A project that cannot be read stays as it is: it is never replaced by an empty one
  function open(id) {
    saveNow(); const row = projects().find(p => p.id === id); let list, data; if (!row) return false;
    try { data = loadJSON('bench.p.' + id, null); if (!data) throw Error('Its data is missing or damaged.'); list = L.check(data.items); } catch (e) { say2(`"${row.name}" cannot be opened. ${e.message} Nothing in it was changed.`); return false; }
    start(row, list, Array.isArray(data.dead) ? data.dead : []); say2(`Opened "${row.name}".`); return true;
  }
  let unseen = true;
  function start({ id, name, shop }, list, gone = []) {
    project = { id, name, ...(shop && { shop }) }; items = list; sel = new Set(); back = []; fwd = []; spot = null; marks = new Set(); asked = { list: [], k: 0, deep: false }; whyBox.replaceChildren();
    held = new Set(list.filter(i => i.t === 'button' && i.on).map(i => i.id)); b = new S.Bench({ seed: Date.now() % 1e6, damage }); dead = gone; redLead = null;
    reload(); render(); setMode('select'); inspect(); saveNow(); if (root.hidden) unseen = true; else fit(); if (!panes.files.hidden) filesPane(); touched();
  }
  function newProject(name, list = [], shop) { saveNow(); start({ id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name, shop }, list); }
  // A bench that the page lays out for you. If you already have it and changed nothing, that one is opened again. One that you changed is left alone.
  function ready(name, list, shop) {
    const bare = l => { try { return JSON.stringify(L.check(l).filter(i => !/^TW\d$/.test(i.id)).map(({ on, turn, set, bits, ...i }) => i)); } catch { return ''; } }, want = bare(list); saveNow();
    const twins = projects().filter(p => p.name === name || p.name.startsWith(name + ' (')), same = twins.find(p => bare(loadJSON('bench.p.' + p.id, {}).items) === want);
    if (!same || !(same.id === project?.id || open(same.id))) newProject(twins.length ? `${name} (${twins.length + 1})` : name, list, shop);
  }
  const fileText = () => JSON.stringify({ format: 'open-bench', version: 1, name: project.name, items, ...(blocks().length && { blocks: blocks() }) }, null, 1);        // your blocks travel along
  // On claude.ai a page may not start a download itself: it hands the file to the app around it, which asks the viewer
  let saver = null; window.claude?.use?.('downloads')?.then(d => { saver = d; }, () => {});
  async function exportFile() {
    const filename = (project.name.replace(/[^\w -]+/g, '').trim() || 'bench') + '.bench.json', no = 'This page may not save files here. Use "Copy as text" instead.';
    if (window.claude?.use) { if (!saver) return say2(no); try { await saver.save({ filename, data: fileText() }); return say2(`Saved as ${filename}.`); } catch (e) { return say2(e.code === 'declined' ? 'Nothing was saved.' : e.code === 'rate_limited' ? 'Wait a moment, then try again.' : no); } }
    const a = h('a', { href: URL.createObjectURL(new Blob([fileText()], { type: 'application/json' })), download: filename });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say2(`${filename} goes to your downloads. If nothing arrives there, use "Copy as text".`);
  }
  async function copyText() {
    try { await navigator.clipboard.writeText(fileText()); say2('Copied, with your saved blocks. In the other browser, choose Projects, then "Paste a copied bench".'); }
    catch { const t = h('textarea', { rows: 6, readonly: true, 'aria-label': 'This bench as text' }); t.value = fileText(); panes.files.append(t); t.select(); say2('This browser did not allow copying. The text is at the end of the panel: copy it by hand.'); }
  }
  async function readFile(input) {
    const f = input.files[0]; if (!f) return;
    try { if (f.size > 20e6) throw Error('It is too large.'); takeText(await f.text(), f.name.replace(/(\.bench)?\.json$/i, '')); }
    catch (err) { say2('This file cannot be opened. ' + (err instanceof SyntaxError ? 'It is not a bench file.' : err.message)); }
    input.value = '';
  }
  // A bench as text, from a file or from "Copy as text", becomes a new project
  function takeText(text, name) {
    const data = JSON.parse(text), list = L.check(Array.isArray(data) ? data : data?.items), fresh = gather(data?.blocks); newProject(String(data.name || name).slice(0, 80), list);
    say2(`Opened "${project.name}": ${list.length} ${list.length === 1 ? 'item' : 'items'}.` + (fresh ? ` ${fresh} ${fresh === 1 ? 'block' : 'blocks'} came along, under My blocks in the drawer.` : ''));
  }
  // Blocks that came with a bench join your own. One that you have already is left out, another one of the same name gets a number. Returns how many are new
  function gather(list) {
    const all = blocks(), had = all.length;
    for (const b of Array.isArray(list) ? list.slice(0, 200) : []) {
      let items; try { items = L.check(b.items); } catch { continue; } if (typeof b.name !== 'string' || !b.name.trim()) continue;
      const want = b.name.trim().slice(0, 60), same = JSON.stringify(items); let name = want, twin = false;
      for (const o of all) try { twin ||= !!o.bare === !!b.bare && JSON.stringify(L.check(o.items)) === same && o.name.replace(/ \(\d+\)$/, '') === want.replace(/ \(\d+\)$/, ''); } catch { /* a damaged one is no twin */ }
      if (twin) continue;
      for (let k = 2; all.some(o => o.name === name); k++) name = `${want} (${k})`;
      all.push({ name, items, ...(b.bare === true && { bare: true }) });
    }
    if (all.length > had) { keepIt('bench.blocks', JSON.stringify(all)); minePane(); }
    return all.length - had;
  }
  // The two ways to bring a bench from somewhere else
  function bring() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: e => readFile(e.target) });
    const area = h('textarea', { rows: 3, hidden: true, spellcheck: 'false', 'aria-label': 'A bench as text', placeholder: 'Press Ctrl+V here', oninput: () => { if (!area.value.trim()) return; try { takeText(area.value, 'Pasted bench'); } catch (err) { say2('This text is not a complete bench. ' + (err instanceof SyntaxError ? 'Use "Copy as text" under Projects, and paste all of it.' : err.message)); } } });
    return [h('div', { class: 'bar' }, button('Open a file', () => file.click()), button('Paste a copied bench', () => { area.hidden = false; area.focus(); }), file), area];
  }
  // On an empty bench: go on where you stopped
  function welcome() {
    const old = projects().filter(p => p.id !== project?.id && p.parts > 0).sort((p, q) => (q.when || 0) - (p.when || 0)).slice(0, 3);
    empty.replaceChildren(...old.length ? [h('p', { text: 'Go on where you stopped:' }), h('div', { class: 'bar' }, old.map((p, k) => button(`${p.name} (${p.parts} ${p.parts === 1 ? 'item' : 'items'})`, () => open(p.id), k ? {} : { class: 'main' })))] : [],
      h('p', { text: 'An empty bench. Take a breadboard and a supply from the drawer, or start a guided build.' }),
      h('p', { class: 'b-elsewhere', text: 'Built something in another browser or window? Open it there, choose Projects, then "Copy as text", and bring it here:' }), ...bring());
  }
  function filesPane() {
    const list = projects(), name = h('input', { type: 'text', value: project.name, maxlength: 80, 'aria-label': 'Name of this project', onchange: e => { project.name = e.target.value.trim() || 'Bench'; saveNow(); filesPane(); } });
    let sure = null;
    const remove = p => {
      keepIt('bench.projects', JSON.stringify(projects().filter(q => q.id !== p.id))); memory.delete('bench.p.' + p.id); try { localStorage.removeItem('bench8.bench.p.' + p.id); } catch { /* nothing is kept there anyway */ }
      if (p.id === project.id) { project = null; clearTimeout(saveTimer); if (!projects().some(q => open(q.id))) newProject('My bench'); }
      filesPane(); say2(`"${p.name}" is deleted.`);
    };
    const rows = list.map(p => h('li', { class: p.id === project.id ? 'now' : '' }, h('span', {}, p.name, h('small', { text: `${p.parts} ${p.parts === 1 ? 'item' : 'items'}` })), p.id === project.id ? h('em', { text: 'open now' }) : button('Open', () => open(p.id)),
      button('Delete', e => { if (sure === p.id) return remove(p); sure = p.id; e.target.textContent = 'Really delete?'; })));
    panes.files.replaceChildren(field('This project', name), h('div', { class: 'bar' }, button('New empty bench', () => newProject('Bench ' + (list.length + 1))), button('Save a copy', () => newProject(project.name.slice(0, 73) + ' (copy)', items)), button('Export as a file', () => exportFile()), button('Copy as text', () => copyText())), ...bring(),
      h('p', { class: kept && !fleeting ? 'hint' : 'b-bad', text: kept && fleeting ? 'This preview forgets your benches when it is closed. Copy this one as text, or open the page in your normal browser.' : kept ? 'Every change is saved by itself, but only in this browser, and so are your blocks. To go on in another one, use "Copy as text" here and "Paste a copied bench" there.' : 'This browser does not keep anything for this page. Export a file, or your benches are gone when you close it.' }), h('ul', { class: 'b-projects plain' }, rows));
  }

  /* ---------- Guided builds ---------- */
  function table(t) {
    const row = (r, cells) => h('tr', { class: r.got === r.want ? '' : 'miss' }, cells), light = v => h('td', { text: v === null ? 'flickers' : v ? 'lit' : 'dark' }), head = names => h('tr', {}, names.map(text => h('th', { text })));
    return h('table', { class: 'b-table' }, t.steps ? [head(['Step', 'Wanted', 'Got']), ...t.steps.map(r => row(r, [rich(r.step, 'td'), light(r.want), light(r.got)]))] : [head([...t.head, 'wanted']), ...t.table.map(r => row(r, [...r.in.map(v => h('td', { text: v ? 'high' : 'low' })), light(r.got), light(r.want)]))]);
  }
  function buildsPane() {
    const list = H.GUIDES.map((g, k) => {
      const result = h('div', { class: 'b-result', role: 'status' });
      const check = () => { result.className = 'b-result'; result.replaceChildren(h('p', { text: 'Trying it out on a copy of your bench…' })); setTimeout(() => { const r = g.check(items); result.className = 'b-result ' + (r.ok ? 'good' : 'no'); result.replaceChildren(...[rich((r.ok ? 'It works. ' : 'Not yet. ') + r.text), r.table && table(r.table), r.ok && h('p', { text: g.then })].filter(Boolean)); result.scrollIntoView({ block: 'start' }); }, 20); };
      // The parts of this build, taken from its finished circuit, so nobody has to change to the drawer
      const need = L.lay(H.parse(g.finished)), parts = DRAWER.flatMap(d => d[1]).filter(([, t, more]) => need.some(i => i.t === t && ['n', 'rail', 'ohm', 'color', 'uf'].every(key => !(key in more) || i[key] === more[key])));
      return h('details', { class: 'b-guide' }, h('summary', {}, h('b', { text: `${k + 1}. ${g.title}` }), h('span', { text: ' ' + g.goal })), h('p', { text: g.idea }),
        h('div', { class: 'b-entries' }, parts.map(([text, t, more]) => button(text, () => setMode('place', { name: text, t, more }))), button('Wire', () => setMode('wire'))),
        h('ol', {}, g.steps.map(t => h('li', { text: t }))),
        h('div', { class: 'bar' }, button('Start on an empty bench', () => { ready(`Build ${k + 1}: ${g.title}`, []); say2(`An empty bench for "${g.title}". Your other benches are saved under Projects.`); }, { class: 'main' }), button('Check my build', check),
          button('Show the finished circuit', () => { ready(`Build ${k + 1}, finished`, L.lay(H.parse(g.finished))); say2('The finished circuit is on a bench of its own. Your build is saved under Projects.'); })), result);
    });
    panes.builds.replaceChildren(h('p', { text: 'Each build is checked by what it does, not by how it is wired: I flip your switches and press your buttons on a copy of your bench, and watch the LED.' }), ...list,
      h('p', { class: 'hint', text: 'More builds come later: an adder, registers, a bus, a counter, RAM, and then the whole computer.' }));
  }

  /* ---------- The probe workshop ----------
     try: what each question does on the bench, [wire, point] one after the other */
  const STEPS = [
    { v: 'Probe1', title: 'Your probe from real parts', text: 'Two test wires, as you built it. Red: tip, 330 Ω, red LED, ground. Green: 5 V, 330 Ω, green LED, tip. Touch the points with each wire and find out where it fails.', real: true, wires: ['RED', 'GREEN'],
      asks: [
        { q: 'Touch FLOATING (an open input) with the red wire, then with the green wire. What do the lamps show?', options: ['Red lights', 'Green lights', 'Neither lights'], right: 2, try: [['RED', 'open'], ['GREEN', 'open']], why: 'Neither lights, and that looks exactly like touching nothing. This probe cannot tell an open wire from no wire.' },
        { q: 'BETWEEN is at 1.5 V: neither a proper low nor a proper high. Touch it with the green wire. What happens?', options: ['Green lights, as for a low', 'Nothing lights', 'Both light'], right: 0, try: [['GREEN', 'mid']], why: 'The green lamp lights as if the point were low. The probe shows no "in between": it only shows whether enough current flows.' },
        { q: 'FAST CLOCK swings 10,000 times per second. What do you see with the red wire?', options: ['It blinks fast', 'A steady glow, weaker than on HIGH', 'Nothing'], right: 1, try: [['RED', 'fast']], why: 'Half of the time no current flows, and your eye takes the average: a steady, weaker glow. You cannot tell a fast clock from a weak voltage.' },
        { q: 'HIGH is a 74LS output, at about 3.8 V on its own. Touch it with the red wire. What happens to the output?', options: ['It stays at 3.8 V', 'It sinks to about 3.2 V', 'It falls to 0 V'], right: 1, try: [['RED', 'high']], why: 'It sinks to about 3.2 V: the red lamp draws around 4 mA from an output that the datasheet promises only 0.4 mA. The line below "Touch with the red wire" shows the voltage at its tip.' },
        { q: 'LATCH is the set input of a latch, held low by 1 kΩ. Touch it with the green wire and watch the lamp Q on the box.', options: ['Nothing changes', 'The latch sets itself'], right: 1, try: [['GREEN', 'latch']], why: 'The green wire pushes current from 5 V into the point and lifts it above 2 V. The probe changed the circuit it was meant to watch.' },
      ] },
    { v: 'Probe2', title: 'One tip', text: 'Two wires are clumsy. Here both are joined into one tip, so red and green watch the same point.', wires: ['TIP'],
      asks: [{ q: 'With one tip, what do the lamps show on FLOATING?', options: ['Both dark', 'Both glow weakly', 'Red lit, green dark'], right: 1, try: [['TIP', 'open']], why: 'Both glow weakly: current now runs from 5 V through the green lamp, the tip and the red lamp to ground. Touching nothing gives the same weak glow.' }] },
    { v: 'Probe3', title: 'A buffer', text: 'A 74LS04 sits between the tip and the lamps, so the lamps no longer draw their current from the point.', wires: ['TIP'],
      asks: [{ q: 'An open 74LS input reads as high. What does this probe show on FLOATING?', options: ['HIGH', 'LOW', 'Nothing'], right: 0, try: [['TIP', 'open']], why: 'HIGH. The probe input is itself a 74LS input, and an open one floats up to about 1.3 V, which it reads as high. It no longer sets the latch, but now it lies about open wires and about 1.5 V.' }] },
    { v: 'Probe4', title: 'Proper levels', text: 'An LM339 compares the tip with 0.8 V and 2.0 V, the levels in the 74LS datasheet. A third lamp says NOT VALID for everything in between.', wires: ['TIP'],
      asks: [{ q: 'What does it show at BETWEEN (1.5 V)?', options: ['HIGH', 'LOW', 'NOT VALID'], right: 2, try: [['TIP', 'mid']], why: 'NOT VALID, as it should. But touch nothing at all: it shows HIGH, because its input lets a tiny current out that lifts a loose tip.' }] },
    { v: 'Probe5', title: 'A floating wire is its own state', text: 'A gentle nudge pushes the tip up and down about 140 times per second through high resistances. A wire that follows the nudge is held by nothing.', wires: ['TIP'],
      asks: [{ q: 'What does it show when the tip touches nothing?', options: ['HIGH', 'NOT VALID', 'FLOATING'], right: 2, try: [['TIP', null]], why: 'FLOATING, and the same on an open input. A real output, even a weak one, holds the tip still against the nudge.' }] },
    { v: 'Probe6', title: 'Short pulses and a memory', text: 'A pulse of 30 ns is far too short for an eye. A fast input catches every change and stretches it into a flash; a second lamp remembers it until you press Clear.', wires: ['TIP'],
      asks: [{ q: 'PULSE is low, with one pulse of 30 ns each second. What does this probe show?', options: ['Only LOW', 'LOW, a flash every second, and MEMORY stays on', 'HIGH'], right: 1, try: [['TIP', 'pulse']], why: 'LOW with a flash each second, and MEMORY stays lit. Probe 5 shows only LOW here.' }] },
  ];
  const TIPS = { TIP: ['TW1', 'yellow', 'The tip'], RED: ['TW2', 'red', 'The red wire'], GREEN: ['TW3', 'green', 'The green wire'] }, B4 = [3, 5], B18 = [17, 5];
  const post = (it, name) => legs(it)[posts(it)?.indexOf(name)];
  function workshopItems(v, real) {
    const list = [{ id: 'V1', t: 'supply', x: 0, y: 0, volts: 5, on: true }, { id: 'X1', t: 'TestPoints', x: 10, y: 0, r: 0 }], [V, X] = list, w = (a, z, color) => list.push({ id: L.namer(list)('wire'), t: 'wire', color, p: [a, z] });
    w(post(V, '+'), post(X, '+'), 'red'); w(post(V, '-'), post(X, '-'), 'black');
    if (real) {
      const inner = L.unpack(list, { id: 'X2', t: v, x: 10, y: 17 }), bd = inner.find(i => i.t === 'board'); list.push(...inner);
      w(post(V, '+'), [bd.x + 1, bd.y], 'red'); w(post(V, '-'), [bd.x + 1, bd.y + 1], 'black');
      list.push({ id: 'T1', t: 'label', x: bd.x + 2, y: bd.y - 2.5, text: 'Your probe: the red wire starts in b4, the green wire in b18' });
    } else { const P = { id: 'X2', t: v, x: 10, y: 15, r: 0 }; list.push(P); w(post(V, '+'), post(P, '+'), 'red'); w(post(V, '-'), post(P, '-'), 'black'); }
    return L.lay(list);
  }
  function shopFor(st) {
    ready(st.real ? 'Probe workshop: your probe' : `Probe workshop: ${st.v}`, workshopItems(st.v, st.real), st.v); setSpeed(1e6); setRun(true); touched();
    say2(st.real ? 'Your probe lies on the bench, built from real parts. Above it is the box of test points.' : `${st.v} is on the bench, below the box of test points.`);
  }
  // Where a test wire starts, and which point it touches now
  function tipAt(tip) { const p = itemOf('X2'); if (p) return post(p, tip); const bd = items.find(i => i.t === 'board'); if (!bd || project.shop !== 'Probe1') return; const [x, y] = S.turn(...(tip === 'RED' ? B4 : B18), bd.r || 0); return [bd.x + x, bd.y + y]; }
  function touching(tip) { const w = itemOf(TIPS[tip][0]), x = itemOf('X1'), k = w && x ? legs(x).findIndex(q => q + '' === L.last(w) + '') : -1; return k < 0 ? null : Object.keys(TERMINAL).find(p => TERMINAL[p] === posts(x)[k]) || null; }
  function touch(tip, point) {
    const [id, color, word] = TIPS[tip], from = tipAt(tip), box = itemOf('X1'), rest = items.filter(i => i.id !== id);
    if (!from || !box) return say2('The probe or its box of test points is no longer on this bench. The blue button above brings a new one.');
    commit(point ? [...rest, { id, t: 'wire', color, p: L.route(rest, L.free(rest, ...from) || from, post(box, TERMINAL[point])) }] : rest, true); if (!running) setRun(true); touched();
    say2(`${word} touches ${point ? TERMINAL[point] : 'nothing'}.`);
  }
  const touchKeys = [];                                                         // [version, wire, point, button]
  function touched() { for (const [v, tip, point, key] of touchKeys) key.setAttribute('aria-pressed', project.shop === v && !!tipAt(tip) && touching(tip) === point); story(); }
  const ensure = st => { if (project.shop !== st.v || !itemOf('X1') || !tipAt(st.wires[0])) shopFor(st); };
  function probePane() {
    const parts = STEPS.map((st, k) => {
      const run = a => async () => {
        ensure(st); setSpeed(1e6); for (const t of st.wires) if (touching(t)) touch(t, null);
        for (const [n, [tip, point]] of a.try.entries()) { if (n) { await wait(1500); touch(a.try[n - 1][0], null); } touch(tip, point); if (point === 'pulse') { flip('X2/P1', 1); await wait(120); flip('X2/P1', 0); } }
        await wait(1500);
      };
      const keys = t => h('div', { class: 'choice', role: 'group', 'aria-label': `${TIPS[t][2]} touches` }, [...Object.keys(TERMINAL), null].map(p => { const e = button(p ? TERMINAL[p].toLowerCase() : 'nothing', () => { ensure(st); touch(t, p); }, { 'aria-pressed': false }); touchKeys.push([st.v, t, p, e]); return e; }));
      return h('details', { class: 'b-guide' }, h('summary', {}, h('b', { text: k ? `Version ${k + 1}: ${st.title}` : `Part 1. ${st.title}` })), h('p', { text: st.text }), h('p', { class: 'hint', text: `Parts: ${partsList(st.v)}.` }),
        h('div', { class: 'bar' }, button(st.real ? 'Build it on the bench from real parts' : 'Put it on the bench', () => shopFor(st), { class: 'main' })),
        h('div', { class: 'b-touch' }, st.wires.map(t => h('div', {}, h('b', { text: t === 'TIP' ? 'Touch with the tip:' : `Touch with the ${t.toLowerCase()} wire:` }), keys(t), st.real ? stories[t] = h('p', { class: 'b-story' }) : null))),
        ...st.asks.map(a => { const e = predict({ q: a.q, options: a.options, right: a.right, runLabel: 'Now try it on the bench', run: async () => { await run(a)(); setTimeout(() => e.scrollIntoView({ block: 'nearest' })); }, why: a.why }); return e; }));
    });
    panes.probe.replaceChildren(h('p', { text: 'Your probe, then five improvements, one problem and one fix at a time. Guess first, then try it on the bench.' }),
      h('p', { class: 'hint', text: 'These probes are real circuits on the bench: they draw current and can disturb what they touch, just like the one you build. The Probe tool above the bench is different. It reads the simulation directly and never disturbs anything.' }), ...parts);
  }
  // Why each lamp of the first probe lights or stays dark, with the voltages and currents of this moment
  const stories = {};
  function story() { if (stories.RED && !panes.probe.hidden) for (const tip of ['RED', 'GREEN']) say(stories[tip], project?.shop === 'Probe1' ? lampLine(tip) : ''); }
  function lampLine(tip) {
    const mine = [...b.parts.values()].filter(p => !p.id.includes('/')), red = tip === 'RED', word = tip.toLowerCase(), led = mine.find(p => p.t === 'led' && (p.item.color || 'red') === word), r = led && mine.find(p => p.t === 'resistor' && p.n.includes(led.n[0]) && p !== led);
    if (!led?.e || !r?.e) return `The ${word} LED or its resistor is missing.`;
    const v = x => (Math.abs(x) < 0.005 ? '0' : x.toFixed(2)) + ' V', V = b.V, n = red ? r.n.find(k => k !== led.n[0]) : led.n[1], up = V[r.n.find(k => k !== led.n[0])], i = led.e.i, gate = b.chips.flatMap(p => p.gates).find(g => g.node === n && g.rate > 20), knee = S.LED[word][0].toFixed(1);
    if (!touching(tip)) return `The ${word} wire touches nothing, so no current can flow. Its lamp stays dark.`;
    if (gate) return `The point swings ${Math.round(gate.rate / 2).toLocaleString('en')} times per second. On average ${H.amps(i)} flow through the ${word} LED, so it glows weaker than on a steady level.`;
    if (i < 1e-4) return red ? `The tip is at ${v(V[n])}. The red LED needs about ${knee} V before it lets current through, so its lamp stays dark.` : `The tip is at ${v(V[n])}, so only ${v(up - V[n])} are left up to the 5 V supply. The green LED needs about ${knee} V before it lets current through, so its lamp stays dark.`;
    return `The tip is at ${v(V[n])}${red ? ', ground at 0 V' : `, the supply at ${v(up)}`}. In between, the resistor takes ${v(Math.abs(V[r.n[0]] - V[r.n[1]]))}, the ${word} LED keeps ${v(V[led.n[0]] - V[led.n[1]])}, and ${H.amps(i)} flow ${red ? 'out of the point' : 'into the point'}. That lights the lamp.`;
  }

  /* ---------- Start ---------- */
  drawerPane(); buildsPane(); probePane(); showTab('drawer');
  const last = recall('bench.last'), known = projects();
  if (![...known.filter(p => p.id === last), ...known].some(p => open(p.id))) newProject('My bench');
  if (kept) say2('');
  root.enter = () => { if (unseen) { unseen = false; fit(); setRun(true); } else setView(); lastFrame = 0; cancelAnimationFrame(frameId); frameId = requestAnimationFrame(frame); };
  root.leave = () => { cancelAnimationFrame(frameId); saveNow(); };
  addEventListener('pagehide', saveNow); document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  new ResizeObserver(() => { if (!root.hidden) setView(); }).observe(stage);                     // the message below may take a second line, too
  function setSpeed(v) { speed = v; speedPick.value = v; pace = 1; }
  // For test-browser.js
  return { get items() { return items; }, get b() { return b; }, get sel() { return sel; }, get project() { return project; }, get running() { return running; }, get pace() { return pace; },
    setRun, stepOnce, setMode, select, commit, undo, redo, turnSel, copySel, paste, removeSel, flip, newProject, open, projects, showTab, touch, shopFor, STEPS, render, live, reload, fit, view, svg, grid, setSpeed, frame };
}
