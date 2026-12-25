'use strict';
/* bench-draw.js: draws the bench on a canvas. It only reads the items and the simulated state.
   c is the canvas context, k the pixels per grid step, C the colours of the page (light or dark).
   Whatever a colour says is also said by a shape, a letter or a number. */
const BenchDraw = ((S, L, H) => {
const { CHIPS, MODULES, legs, posts, railHole } = S, TAU = 2 * Math.PI, FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", "Segoe UI", Roboto, system-ui, sans-serif';
const range = n => Array.from({ length: n }, (_, i) => i);
// Colour and rim of each kind of wire
const WIRES = { red: ['#d8402f', '#7d1c12'], black: ['#262c31', '#93a0a7'], blue: ['#2f74c9', '#143c6d'], green: ['#2f9457', '#14502c'], yellow: ['#efc62b', '#86690a'], orange: ['#ee8427', '#8a4409'], white: ['#f7f7f2', '#8b979e'], gray: ['#94a0a6', '#4b565c'], violet: ['#8a5cc2', '#47296c'], brown: ['#8d5b38', '#452813'] };
const GLOW = { red: ['#7f3029', '#ff4a36'], yellow: ['#84702c', '#ffd23e'], green: ['#31603d', '#3ddd6c'], blue: ['#33497a', '#5ba6ff'], white: ['#939da2', '#ffffff'] };      // LED dark, LED lit
const RINGS = [['black', '#1d1d1d'], ['brown', '#7b4a26'], ['red', '#cf2f22'], ['orange', '#e8791d'], ['yellow', '#e9c21d'], ['green', '#2f8f4e'], ['blue', '#2c63b8'], ['violet', '#7a4bb0'], ['gray', '#8c979c'], ['white', '#f4f4f0']], GOLD = ['gold', '#b8902f'], SILVER = ['silver', '#a9b1b5'];
// The colour rings of a resistor: two digits, how many zeros, and gold for 5 %
function rings(ohm) { let e = Math.floor(Math.log10(ohm) + 1e-9) - 1, d = Math.round(ohm / 10 ** e); if (d > 99) { d = 10; e++; } return [RINGS[Math.floor(d / 10)], RINGS[d % 10], e < -1 ? SILVER : e < 0 ? GOLD : RINGS[Math.min(9, e)], GOLD]; }

const tagOf = it => it.id.slice(it.id.lastIndexOf('/') + 1);                     // X1/R1 is printed as R1

/* ---------- Small tools ---------- */
const box = (c, k, x, y, w, h, r = 0) => { c.beginPath(); r ? c.roundRect(x * k, y * k, w * k, h * k, r * k) : c.rect(x * k, y * k, w * k, h * k); };
const dot = (c, k, x, y, r) => { c.beginPath(); c.arc(x * k, y * k, r * k, 0, TAU); };
const paint = (c, fill, line, width = 1) => { if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(); } };
function write(c, k, t, x, y, size, fill, align = 'center', halo) {
  const px = size * k; if (px < 6.5) return;
  c.font = `600 ${px}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle';
  if (halo) { c.strokeStyle = halo; c.lineWidth = Math.max(2.5, px * 0.28); c.lineJoin = 'round'; c.strokeText(t, x * k, y * k); }
  c.fillStyle = fill; c.fillText(t, x * k, y * k);
}
// How bright a lamp looks at this current, 0 to 1
const bright = amps => amps > 3e-5 ? Math.min(1, (amps / 0.012) ** 0.45) : 0;
const mix = (a, b, t) => { const p = n => parseInt(n, 16), h = (s, i) => p(s.slice(i, i + 2)); return '#' + [1, 3, 5].map(i => Math.round(h(a, i) + (h(b, i) - h(a, i)) * t).toString(16).padStart(2, '0')).join(''); };
const halos = {};
// A soft light, drawn once for each colour
function shine(c, k, x, y, r, colour, strength) {
  const pic = halos[colour] ||= (() => { const e = document.createElement('canvas'); e.width = e.height = 128; const g = e.getContext('2d'), f = g.createRadialGradient(64, 64, 6, 64, 64, 64); f.addColorStop(0, colour + 'cc'); f.addColorStop(0.45, colour + '55'); f.addColorStop(1, colour + '00'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); return e; })();
  c.globalAlpha = strength; c.drawImage(pic, (x - r) * k, (y - r) * k, 2 * r * k, 2 * r * k); c.globalAlpha = 1;
}
const rays = (c, k, x, y, r, n, colour, long) => { c.strokeStyle = colour; c.lineWidth = Math.max(1.2, 0.1 * k); c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < n; i++) { const a = TAU * (i + 0.5) / n, u = Math.cos(a), v = Math.sin(a); c.moveTo((x + u * (r + 0.18)) * k, (y + v * (r + 0.18)) * k); c.lineTo((x + u * (r + 0.18 + long)) * k, (y + v * (r + 0.18 + long)) * k); } c.stroke(); c.lineCap = 'butt'; };

/* ---------- The breadboard, seen from its first hole ---------- */
function board(c, k, n, C) {
  const thin = Math.max(1, 0.07 * k);
  box(c, k, -0.96, -0.96, n + 0.92, 20.92, 0.45); paint(c, C.board, C.edge, thin);
  c.fillStyle = C.groove; c.fillRect(-0.92 * k, 9.05 * k, (n + 0.84) * k, 0.9 * k);
  for (const y of [2.45, 16.5]) c.fillRect(-0.92 * k, y * k, (n + 0.84) * k, thin);
  const a = n > 40 ? 1.4 : 0.4, w = n > 40 ? 60 : 29.2;
  for (const [line, row, sign] of [[-0.52, 0, '+'], [1.55, 1, '−'], [17.45, 18, '+'], [19.52, 19, '−']]) {
    const colour = sign === '+' ? C.plus : C.minus;
    c.fillStyle = colour; c.fillRect(a * k, (line - 0.045) * k, w * k, Math.max(1, 0.09 * k));
    write(c, k, sign, n > 40 ? 0 : -0.55, row, 0.95, colour); write(c, k, sign, n > 40 ? n - 0.9 : n - 0.45, row, 0.95, colour);
  }
  if (k < 4) return;
  c.beginPath();
  const s = 0.4 * k, hole = k < 9 ? (x, y) => c.rect((x - 0.2) * k, (y - 0.2) * k, s, s) : (x, y) => c.roundRect((x - 0.2) * k, (y - 0.2) * k, s, s, 0.08 * k);
  for (let x = 0; x < n; x++) { for (const y of [4, 5, 6, 7, 8, 11, 12, 13, 14, 15]) hole(x, y); if (railHole(n, x)) for (const y of [0, 1, 18, 19]) hole(x, y); }
  c.fillStyle = C.hole; c.fill();
  for (const x of [-0.6, n - 0.4]) { [...'abcde'].forEach((l, i) => write(c, k, l, x, 4 + i, 0.66, C.print)); [...'fghij'].forEach((l, i) => write(c, k, l, x, 11 + i, 0.66, C.print)); }
  for (let x = 0; x < n; x++) if (!x || x % 5 === 4) for (const y of [3.2, 15.95]) write(c, k, String(x + 1), x, y, 0.62, C.print);
}
// Boards are drawn once for each size and then only copied
const sheets = new Map();
function sheet(n, k, C, dpr) {
  const key = `${n} ${k.toFixed(3)} ${C.name} ${dpr}`; let e = sheets.get(key);
  if (!e) { if (sheets.size > 5) sheets.clear(); e = document.createElement('canvas'); e.width = Math.ceil((n + 2) * k * dpr); e.height = Math.ceil(23 * k * dpr); const c = e.getContext('2d'); c.scale(dpr, dpr); c.translate(1.5 * k, 1.5 * k); board(c, k, n, C); sheets.set(key, e); }
  return e;
}

/* ---------- Parts: what does not change while the bench runs ---------- */
const mid = it => { const [a, b] = legs(it); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; };
const hertz = f => f >= 1e6 ? +(f / 1e6).toPrecision(3) + ' MHz' : f >= 1000 ? +(f / 1000).toPrecision(3) + ' kHz' : +(+f).toPrecision(3) + ' Hz';
const farad = u => u >= 1 ? +u.toPrecision(3) + ' µF' : u >= 1e-3 ? +(u * 1000).toPrecision(3) + ' nF' : +(u * 1e6).toPrecision(3) + ' pF';
const still = {
  switch(c, k, it, C) { box(c, k, -0.7, -0.66, 3.4, 1.32, 0.16); paint(c, C.chip, C.rim, 1); box(c, k, 0.1, -0.3, 1.8, 0.6, 0.12); paint(c, C.notch); },
  button(c, k, it, C) { c.fillStyle = C.leg; for (const x of [0, 2]) for (const y of [-3.15, -0.25]) c.fillRect((x - 0.16) * k, y * k, 0.32 * k, 0.4 * k); box(c, k, -0.35, -2.85, 2.7, 2.7, 0.2); paint(c, C.chip, C.rim, 1); },
  pot(c, k, it, C) { box(c, k, -0.7, -0.66, 3.4, 1.32, 0.14); paint(c, '#2f63a8', '#143c6d', 1); dot(c, k, 1, 0, 0.5); paint(c, '#d9c07a', '#6b5a26', 1); const a = (0.75 + 1.5 * (it.turn ?? 0.5)) * Math.PI; c.beginPath(); c.moveTo(k, 0); c.lineTo((1 + 0.46 * Math.cos(a)) * k, 0.46 * Math.sin(a) * k); c.strokeStyle = '#3a3010'; c.lineWidth = Math.max(1.5, 0.14 * k); c.stroke(); },
  supply(c, k, it, C) {
    box(c, k, -8.2, -1.4, 9, 5.8, 0.4); paint(c, C.metal, C.rim, 1);
    box(c, k, -7.6, -0.8, 5, 2.7, 0.2); paint(c, '#10191e');
    write(c, k, tagOf(it), -3.4, 3.2, 0.9, C.metalink);
    for (const [y, sign, colour] of [[0, '+', C.plus], [3, '−', C.minus]]) { dot(c, k, 0, y, 0.62); paint(c, colour, C.rim, 1); dot(c, k, 0, y, 0.24); paint(c, C.leg); write(c, k, sign, -1.35, y, 1.25, C.metalink); }
  },
  label(c, k, it, C) { const w = (it.text || '').length * 0.6 + 0.8; box(c, k, -0.4, -0.8, w, 1.6, 0.15); paint(c, C.paper); write(c, k, it.text || '', w / 2 - 0.4, 0.04, 1, C.paperink); },
  resistor(c, k, it, C, len) { lead(c, k, len, C); const w = Math.min(2.4, Math.max(1.1, len - 0.8)); box(c, k, -w / 2, -0.4, w, 0.8, 0.28); paint(c, '#dcc79d', '#8d7848', 1); rings(it.ohm).forEach(([, colour], i) => { c.fillStyle = colour; c.fillRect((w * [-0.36, -0.17, 0.02, 0.29][i]) * k, -0.4 * k, 0.09 * w * k, 0.8 * k); }); },
  led(c, k, it, C, len) { lead(c, k, len, C); },
  cap(c, k, it, C, len) {
    lead(c, k, len, C);
    if (it.uf >= 1) { dot(c, k, 0, 0, 1); paint(c, '#2b3f5c', '#101d30', 1); c.beginPath(); c.arc(0, 0, 0.96 * k, -0.7, 0.7); c.closePath(); c.fillStyle = '#b9c6d3'; c.fill(); } else { c.beginPath(); c.ellipse(0, 0, 0.85 * k, 0.45 * k, 0, 0, TAU); paint(c, '#d78f45', '#7c4a17', 1); }
  },
  diode(c, k, it, C, len) { lead(c, k, len, C); box(c, k, -0.75, -0.34, 1.5, 0.68, 0.2); paint(c, '#d9704a', '#7a3216', 1); c.fillStyle = '#1d2226'; c.fillRect(0.32 * k, -0.34 * k, 0.24 * k, 0.68 * k); },
};
function lead(c, k, len, C) { c.beginPath(); c.moveTo(-len / 2 * k, 0); c.lineTo(len / 2 * k, 0); c.strokeStyle = C.rim; c.lineWidth = Math.max(2.4, 0.22 * k); c.stroke(); c.strokeStyle = C.leg; c.lineWidth = Math.max(1.4, 0.13 * k); c.stroke(); }
function chip(c, k, it, C) {
  const d = CHIPS[it.t], m = d.pins.length / 2;
  if (d.row) {
    box(c, k, -0.65, -0.7, d.pins.length + 0.3, 1.4, 0.12); paint(c, '#1f5c4a', '#0d3227', 1);
    d.pins.forEach((p, i) => { dot(c, k, i, 0.36, 0.17); paint(c, C.leg); });
    write(c, k, '+', -0.35, -0.18, 0.7, '#ffffff'); write(c, k, '−', d.pins.length - 0.65, -0.18, 0.7, '#ffffff'); write(c, k, it.t === 'CLOCK' ? hertz(it.hz || 1) : it.t, (d.pins.length - 1) / 2, -0.24, 0.62, '#ffffff');
    return;
  }
  c.fillStyle = C.leg; for (let i = 0; i < m; i++) { c.fillRect((i - 0.17) * k, -0.42 * k, 0.34 * k, 0.6 * k); c.fillRect((i - 0.17) * k, -3.18 * k, 0.34 * k, 0.6 * k); }
  box(c, k, -0.5, -2.72, m, 2.44, 0.14); paint(c, C.chip, C.rim, 1);
  c.beginPath(); c.arc(-0.5 * k, -1.5 * k, 0.38 * k, -TAU / 4, TAU / 4); paint(c, C.notch); dot(c, k, 0, -0.68, 0.13); paint(c, C.notch);
  if (m > 5) { write(c, k, tagOf(it), 0.25, -1.5, 0.86, C.chipsoft, 'left'); write(c, k, it.t, m - 0.85, -1.5, 0.98, C.chipink, 'right'); } else write(c, k, it.t, m / 2 - 0.35, -1.5, 0.8, C.chipink);
}
function module(c, k, it, C) {
  const m = MODULES[it.t], [w, h] = m.size;
  box(c, k, -0.8, -1.2, w + 1.6, h + 2.4, 0.4); paint(c, C.shell, C.rim, 1.2);
  write(c, k, `${tagOf(it)}  ${m.short || m.name}`, ...(m.title || [w / 2, h + 0.72]), 0.8, C.shellink);
  m.posts.forEach(([name, x, y]) => {
    const colour = name === '+' ? C.plus : name === '-' ? C.minus : null;
    dot(c, k, x, y, 0.52); paint(c, colour || C.leg, C.rim, 1); dot(c, k, x, y, 0.22); paint(c, colour ? C.leg : C.hole);
    if (colour) write(c, k, name.replace('-', '−'), x + 1.1, y, 1.05, C.shellink); else if (x === w) write(c, k, name, x - 0.85, y, 0.78, C.shellink, 'right'); else write(c, k, name, x, y - 1.05, 0.78, C.shellink);
  });
  for (const [id, x, y] of m.knobs || []) { const turnTo = it.set?.[id]?.turn ?? m.items.find(i => i.id === id).turn ?? 0.5, a = (0.75 + 1.5 * turnTo) * Math.PI; dot(c, k, x, y, 0.78); paint(c, C.chip, C.rim, 1); c.beginPath(); c.moveTo((x + 0.2 * Math.cos(a)) * k, (y + 0.2 * Math.sin(a)) * k); c.lineTo((x + 0.7 * Math.cos(a)) * k, (y + 0.7 * Math.sin(a)) * k); c.strokeStyle = C.chipink; c.lineWidth = Math.max(1.5, 0.16 * k); c.stroke(); }
}

/* ---------- Parts: what changes ----------
   P is the simulated part, sim the simulation. Without them the part is drawn at rest. */
const lampOf = (it, id) => MODULES[it.t].items.find(i => i.id === id)?.color || 'red';
const alive = {
  switch(c, k, it, P, C) { const on = P ? P.pos : +!!it.on; box(c, k, on ? 1.02 : 0.18, -0.4, 0.8, 0.8, 0.12); paint(c, C.chipink, C.rim, 1); c.fillStyle = C.chip; for (const x of [0.22, 0.4, 0.58]) c.fillRect(((on ? 1.02 : 0.18) + x - 0.03) * k, -0.22 * k, Math.max(1, 0.06 * k), 0.44 * k); },
  button(c, k, it, P, C) { const on = P ? P.pos : +!!it.on; dot(c, k, 1, -1.5, on ? 0.72 : 0.92); paint(c, on ? C.blue : C.metal, on ? C.chipink : C.rim, on ? Math.max(2, 0.16 * k) : 1); },
  led(c, k, it, P, C, sim, len, angle) {
    const [off, lit] = GLOW[it.color || 'red'], b = P && !P.dead ? bright(P.e?.i || 0) : 0;
    if (b) shine(c, k, 0, 0, 1.2 + 2.2 * b, lit, 0.25 + 0.75 * b);
    c.beginPath(); c.arc(0, 0, 0.98 * k, 0.5, TAU - 0.5); c.closePath(); paint(c, mix(off, lit, b ? 0.35 + 0.65 * b : 0), b ? mix(lit, '#ffffff', 0.4) : C.rim, Math.max(1, 0.08 * k));
    if (b) { dot(c, k, 0, 0, 0.42); paint(c, mix(lit, '#ffffff', 0.35 + 0.5 * b)); rays(c, k, 0, 0, 1, 8, it.color === 'white' ? '#c9a64a' : lit, 0.22 + 0.4 * b); } else { c.beginPath(); c.arc(0, 0, 0.6 * k, 3.5, 4.4); c.strokeStyle = '#ffffff66'; c.lineWidth = Math.max(1, 0.12 * k); c.stroke(); }
    c.save(); c.translate((-0.98 - 0.42) * k, -0.5 * k); c.rotate(-angle); write(c, k, '+', 0, 0, 0.8, C.ink, 'center', C.board); c.restore();
  },
  supply(c, k, it, P, C, sim) {
    const on = P ? !!P.e : it.on !== false, v = P && sim ? sim.V[P.n[0]] - sim.V[P.n[1]] : it.volts ?? 5, a = P?.amps || 0, over = a > 1.9;
    if (P?.dead) write(c, k, 'dead', -5.1, 0.5, 1.1, '#ff8d7a');
    else if (!on) write(c, k, 'off', -5.1, 0.5, 1.1, '#6d8793');
    else { write(c, k, Math.abs(v) < 0.05 ? '0.0 V' : v.toFixed(1) + ' V', -3, -0.12, 1.05, '#8fe3b0', 'right'); write(c, k, (a >= 0.0995 ? a.toFixed(2) + ' A' : (a * 1000).toFixed(a < 0.00995 ? 1 : 0) + ' mA') + (over ? ' !' : ''), -3, 1.2, 1.05, over ? '#ff8d7a' : '#8fe3b0', 'right'); }
    box(c, k, -7.6, 2.5, 2.4, 1.3, 0.25); paint(c, '#10191e', C.rim, 1); box(c, k, on ? -6.45 : -7.45, 2.65, 1.1, 1, 0.2); paint(c, on ? '#8fe3b0' : '#6d8793');
  },
};
function moduleLive(c, k, it, P, C, sim) {
  const m = MODULES[it.t];
  for (const [id, x, y, letter] of m.lamps || []) {
    const colour = lampOf(it, id), b = sim ? bright(sim.parts.get(`${it.id}/${id}`)?.e?.i || 0) : 0, lit = GLOW[colour][1];
    if (b > 0.1) { shine(c, k, x, y, 1 + 1.4 * b, lit, 0.2 + 0.7 * b); dot(c, k, x, y, 0.74); paint(c, mix(GLOW[colour][0], lit, 0.35 + 0.65 * b), '#1d2226', Math.max(1.5, 0.12 * k)); rays(c, k, x, y, 0.74, 8, '#1d2226', 0.18 + 0.12 * b); write(c, k, letter, x, y + 0.04, 0.95, '#1d2226'); }
    else { dot(c, k, x, y, 0.7); paint(c, C.well, C.shellink, 1); write(c, k, letter, x, y + 0.04, 0.8, C.shellsoft); }
  }
  for (const [id, x, y, name] of m.keys || []) { const on = sim?.parts.get(`${it.id}/${id}`)?.pos; box(c, k, x - 1.4, y - 0.48, 2.8, 0.96, 0.2); paint(c, on ? C.blue : C.board, C.shellink, on ? 2 : 1); write(c, k, name, x, y + 0.03, 0.72, on ? C.board : C.ink); }
}
// Heat, smoke and death. x, y: the middle of the part; w: half its width
function trouble(c, k, P, x, y, w, C, time) {
  if (!P?.heat || !P.dead && P.T < P.heat[2]) return;
  const [, , hot, smoke, dead] = P.heat, tag = (t, fill, ink) => { const px = Math.max(11, 0.8 * k); c.font = `600 ${px}px ${FONT}`; const tw = c.measureText(t).width + 10, yy = y * k + Math.max(1.5 * k, 16); c.beginPath(); c.roundRect(x * k - tw / 2, yy - px * 0.75, tw, px * 1.5, 4); c.fillStyle = fill; c.fill(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink; c.fillText(t, x * k, yy + 1); };
  if (P.dead) { shine(c, k, x, y, w + 0.9, '#1a1410', 0.95); const s = 0.62; c.beginPath(); for (const d of [-1, 1]) { c.moveTo((x - s) * k, (y - s * d) * k); c.lineTo((x + s) * k, (y + s * d) * k); } c.lineCap = 'round'; c.strokeStyle = '#1a1410'; c.lineWidth = Math.max(5, 0.42 * k); c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(2.5, 0.2 * k); c.stroke(); c.lineCap = 'butt'; tag('dead', '#1a1410', '#ffffff'); return; }
  const h = Math.min(1, (P.T - hot) / (smoke - hot)); shine(c, k, x, y, w + 1.4, '#ff6a2b', 0.35 + 0.6 * h);
  if (P.T > smoke) for (let i = 0; i < 7; i++) { const t = ((time / 2600 + i / 7) % 1 + 1) % 1, s = Math.sin(time / 700 + i * 2.1) * 0.5 * t; dot(c, k, x + s + (i % 3 - 1) * 0.25, y - 0.4 - 4.2 * t, 0.35 + 0.95 * t); c.globalAlpha = 0.5 * (1 - t); paint(c, '#8d8d8d'); c.globalAlpha = 1; }
  tag(`${Math.round(P.T)} °C`, h > 0.99 ? '#a81f10' : '#ffd9b8', h > 0.99 ? '#ffffff' : '#5c2406');
}

/* ---------- Placing the drawing ----------
   v: { x, y, k, w, h }, where bench point 0 0 lies on the canvas, pixels per step, size of the canvas */
const boxes = new WeakMap(), reach = it => { let b = boxes.get(it); if (!b) { b = L.body(it); if (it.p) for (const [x, y] of it.p) b = [Math.min(b[0], x - 0.5), Math.min(b[1], y - 0.5), Math.max(b[2], x + 0.5), Math.max(b[3], y + 0.5)]; boxes.set(it, b); } return b; };
const seen = (it, v, more = 0) => { const b = reach(it), m = more; return (b[2] + m) * v.k + v.x > 0 && (b[0] - m) * v.k + v.x < v.w && (b[3] + m) * v.k + v.y > 0 && (b[1] - m) * v.k + v.y < v.h; };
function at(c, v, it, draw) { c.save(); if (it.p) { const [x, y, len, a] = mid(it); c.translate(v.x + x * v.k, v.y + y * v.k); c.rotate(a); draw(len, a); } else { c.translate(v.x + it.x * v.k, v.y + it.y * v.k); if (it.r) c.rotate(it.r * TAU / 4); draw(0, 0); } c.restore(); }
function wire(c, v, p, colour, C, wide = 0, over) {
  const { k } = v, w = Math.max(2.2, 0.34 * k), r = 0.36 * k, P = p.map(([x, y]) => [v.x + x * k, v.y + y * k]), [core, rim] = WIRES[colour] || WIRES.green, last = P[P.length - 1];
  c.beginPath(); c.moveTo(...P[0]); for (let i = 1; i < P.length - 1; i++) c.arcTo(...P[i], ...P[i + 1], Math.min(r, Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) / 2, Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) / 2)); c.lineTo(...last);
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (wide) { c.strokeStyle = over; c.lineWidth = w + 2 * wide; c.stroke(); }
  c.strokeStyle = rim; c.lineWidth = w + (k < 6 ? 0.8 : 2); c.stroke(); c.strokeStyle = core; c.lineWidth = w; c.stroke(); c.lineCap = 'butt';
  if (k >= 8) for (const [x, y] of [P[0], last]) { c.beginPath(); c.arc(x, y, 0.13 * k, 0, TAU); c.fillStyle = C.leg; c.fill(); }
}
// Names beside small parts
function names(c, v, it, C) {
  if (v.k < 11) return; const { k } = v, put = (t, x, y, align = 'center') => { c.save(); c.translate(v.x, v.y); write(c, k, t, x, y, Math.max(0.66, 10 / k), C.ink, align, C.board); c.restore(); };
  if (it.p && it.t !== 'wire') { const [x, y, , a] = mid(it), flat = Math.abs(Math.cos(a)) > 0.7, far = it.t === 'led' || it.t === 'cap' && it.uf >= 1 ? 1.5 : 0.9, n = tagOf(it), t = it.t === 'resistor' ? `${n} ${H.ohms(it.ohm)}` : it.t === 'cap' ? `${n} ${farad(it.uf)}` : n; flat ? put(t, x, y - far) : put(t, x + far, y, 'left'); }
  else if (['switch', 'button', 'pot'].includes(it.t) || CHIPS[it.t]?.row) { const b = L.body(it); it.r % 2 ? put(tagOf(it), b[2] + 0.3, (b[1] + b[3]) / 2, 'left') : put(it.t === 'pot' ? `${tagOf(it)} ${H.ohms(it.ohm)}` : tagOf(it), (b[0] + b[2]) / 2, b[1] - 0.35); }
}
// Everything that stands still: mat, boards, bodies, wires
function base(c, v, items, C, dpr, { hide, mat = true } = {}) {
  const { k } = v, on = items.filter(i => !hide?.has(i.id) && seen(i, v, 1));
  if (mat) {
    c.fillStyle = C.mat; c.fillRect(0, 0, v.w, v.h);
    const step = k * 10 > 36 ? 10 : 50; c.fillStyle = C.matline;
    for (let i = Math.floor(-v.x / k / step); i * step * k + v.x < v.w; i++) c.fillRect(Math.round(i * step * k + v.x), 0, i % 5 ? 1 : 2, v.h);
    for (let i = Math.floor(-v.y / k / step); i * step * k + v.y < v.h; i++) c.fillRect(0, Math.round(i * step * k + v.y), v.w, i % 5 ? 1 : 2);
  }
  for (const it of on) if (it.t === 'board') at(c, v, it, () => { const wide = k * dpr > 34; if (wide) board(c, k, it.n, C); else { const e = sheet(it.n, k, C, dpr); c.drawImage(e, -1.5 * k, -1.5 * k, e.width / dpr, e.height / dpr); } });
  for (const it of on) if (it.t !== 'board' && it.t !== 'wire') { at(c, v, it, len => CHIPS[it.t] ? chip(c, k, it, C) : MODULES[it.t] ? module(c, k, it, C) : still[it.t](c, k, it, C, len)); names(c, v, it, C); }
  for (const it of on) if (it.t === 'wire') wire(c, v, it.p, it.color, C);
}
// Everything that moves: lamps, switches, displays, heat
function live(c, v, items, C, sim, time, { hide } = {}) {
  const { k } = v;
  for (const it of items) {
    if (it.t === 'board' || it.t === 'wire' || it.t === 'label' || hide?.has(it.id)) continue;
    const P = sim?.parts.get(it.id), draws = alive[it.t] || MODULES[it.t]; if (!draws && !(P?.dead || P?.heat && P.T >= P.heat[2])) continue;
    if (!seen(it, v, 4)) continue;
    if (draws) at(c, v, it, (len, a) => MODULES[it.t] ? moduleLive(c, k, it, P, C, sim) : alive[it.t](c, k, it, P, C, sim, len, a));
    if (P?.heat && (P.dead || P.T >= P.heat[2])) { const b = L.body(it); c.save(); c.translate(v.x, v.y); trouble(c, k, P, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.min(3, (b[2] - b[0]) / 2), C, time); c.restore(); }
  }
}
// A small picture for the drawer
function icon(canvas, items, C, dpr) {
  const w = canvas.clientWidth || 64, h = canvas.clientHeight || 44, b = items.map(i => i.t === 'board' ? [-1, -1, 13, 20] : L.body(i)), one = items[0].p && items.length === 1 ? mid(items[0]) : null;
  let [l, t, r, d] = [Math.min(...b.map(q => q[0])), Math.min(...b.map(q => q[1])), Math.max(...b.map(q => q[2])), Math.max(...b.map(q => q[3]))];
  if (one) { l = one[0] - one[2] / 2 - 0.3; r = one[0] + one[2] / 2 + 0.3; }
  const k = Math.min(w / (r - l + 0.5), h / (d - t + 0.5), 11), v = { k, w, h, x: w / 2 - (l + r) / 2 * k, y: h / 2 - (t + d) / 2 * k };
  canvas.width = w * dpr; canvas.height = h * dpr; const c = canvas.getContext('2d'); c.scale(dpr, dpr);
  base(c, v, items, C, dpr, { mat: false }); live(c, v, items, C, null, 0);
}
return { WIRES, GLOW, rings, bright, base, live, wire, icon, seen, write, box, dot, paint, mid, hertz, farad, FONT };
})(BenchSim, BenchLay, BenchHelp);
