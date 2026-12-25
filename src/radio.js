/* radio.js: Part 4. One byte leaves the computer, goes through the air, and arrives. */
const SPEC = 'https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/Core-54/out/en/';
const LINKLAYER = SPEC + 'low-energy-controller/link-layer-specification.html', PHY = SPEC + 'low-energy-controller/physical-layer-specification.html';
const cite = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;

/* ---------- The one packet that lessons 1 to 5 follow ---------- */
const dbm = v => `${Math.round(v)} dBm`.replace('-', '−'), metres = d => `${d < 10 ? d.toFixed(1) : Math.round(d)} m`;
const R = {
  byte: 42, ch: 10, keys: { aa: 0x71764129, crcInit: 0x5AC3F1 }, views: new Set(),
  set(v) { R.byte = v; R.pkt = E.pack(E.dataPdu({ sn: 0, nesn: 1, value: v }), R.ch, R.keys); for (const f of R.views) f(); },
};
R.set(42);
const FIELDS = [['Preamble', 8], ['Access address', 32], ['Header', 16], ['L2CAP', 32], ['ATT', 24], ['Your byte', 8], ['Checksum', 24]];
const fieldsOf = p => { const all = [...p.preamble, ...p.address, ...p.clear]; let at = 0; return FIELDS.map(([name, n]) => { const f = { name, at, bits: all.slice(at, at + n) }; at += n; return f; }); };
const spaced = b => h('code', { class: 'bits' }, range(Math.ceil(b.length / 8)).map(k => h('span', {}, b.slice(k * 8, k * 8 + 8).map(x => x ? h('b', { text: 1 }) : '0'))));
// Which byte: the number on the computer's display, or set by hand
function byteBar() {
  const now = h('b', { class: 'bignum' }), sw = switches('Your byte', () => R.byte, R.set), take = button('Take the number on the computer\'s display', () => R.set(M.c.read('OUT')));
  const box = h('div', { class: 'bytebar' }, h('div', { class: 'bar' }, h('span', { text: 'Your byte' }), now, take), sw);
  box.update = () => { say(now, R.byte); sw.update(); take.disabled = !M.outs.length; take.title = M.outs.length ? '' : 'The computer has not shown a number yet. Run a program in Part 3 first.'; };
  return box;
}
// A row of bits that can be flipped
function bitRow(n, get, marks, flip, label) {
  const row = h('div', { class: 'bitrow', role: 'group', 'aria-label': label }), cells = range(n).map(i => row.appendChild(h(flip ? 'button' : 'span', flip ? { type: 'button', onclick: () => flip(i) } : {})));
  row.update = () => { const b = get(), m = marks(); cells.forEach((e, i) => { say(e, b[i]); cls(e, 'hi', b[i]); cls(e, 'wrong', m.has(i)); if (flip) e.setAttribute('aria-label', `Bit ${i + 1} is ${b[i]}${m.has(i) ? ', flipped' : ''}`); }); };
  return row;
}
const follow = (...parts) => { const f = () => parts.forEach(p => p.update ? p.update() : p()); R.views.add(f); f(); return f; };

/* ---------- Bits, frequency and wave over time, with zoom ---------- */
function timeline(label, waves) {
  const svg = s('svg', { class: 'time', role: 'img', 'aria-label': label }), info = h('p', { class: 'hint' });
  let t0 = 0, len = 144, span = 144, d = null, mode = waves ? 'low' : null, cum;
  const small = () => mode === 'raw' ? 0.003 : 3;
  const zoom = slider('zoom-' + label.replace(/\W/g, ''), 'Zoom', { min: 0, max: 100, step: 0.5, value: 0, show: () => span > 1.5 ? `${span.toFixed(span < 10 ? 1 : 0)} microseconds` : `${(span * 1000).toFixed(span < 0.05 ? 1 : 0)} nanoseconds`, set: z => { const mid = t0 + span / 2; span = len * (small() / len) ** (z / 100); look(mid - span / 2, span); } });
  const look = (a, b) => { span = Math.min(len, Math.max(small(), b)); t0 = Math.max(0, Math.min(len - span, a)); zoom.set(100 * Math.log(span / len) / Math.log(small() / len)); draw(); };
  const draw = () => {
    if (!d) return;
    const W = Math.max(300, svg.parentNode?.clientWidth || 700), left = W < 600 ? 46 : 84, w = W - left - 8, x = t => left + (t - t0) / span * w, kids = [];
    const rows = [['sent', d.sent, 0]]; if (d.read) rows.push(['read', d.read, 1]);
    let y = 4;
    const a = Math.floor(t0), b = Math.min(len, Math.ceil(t0 + span)), px = w / span;
    for (const [name, list, check] of rows) {
      kids.push(s('text', { class: 'name', x: 0, y: y + 18, text: name }));
      for (let i = a; i < b; i++) {
        const x1 = Math.max(left, x(i)), x2 = Math.min(left + w, x(i + 1)), v = list[i], wrong = check && v !== d.sent[i];
        kids.push(s('rect', { class: 'bit' + (v ? ' hi' : '') + (wrong ? ' wrong' : ''), x: x1 + (px > 9 ? 1 : 0), y, width: Math.max(0.5, x2 - x1 - (px > 9 ? 2 : 0)), height: 26 }));
        if (px > 11 && x2 - x1 > 9) kids.push(s('text', { class: 'mid bitno' + (v ? ' hi' : ''), x: (x1 + x2) / 2, y: y + 18, text: v }));
        if (wrong) kids.push(s('text', { class: 'mid bad', x: (x1 + x2) / 2, y: y + 40, text: '✕' }));
      }
      y += check ? 48 : 34;
    }
    const fy = y + 52, fk = v => fy - v / 250 * 38, at = (t, f = d.freq) => { const k = Math.max(0, Math.min(f.length - 1.001, t * 8 - 0.5)), i = Math.floor(k); return f[i] + (f[i + 1] - f[i]) * (k - i); };
    kids.push(s('text', { class: 'name', x: 0, y: fy + 5, text: W < 600 ? 'freq.' : 'frequency' }), s('path', { class: 'mid0', d: `M${left} ${fy}H${left + w}` }), s('text', { class: 'tick end', x: left - 5, y: fk(250) + 4, text: W < 600 ? '1' : '+250 kHz' }), s('text', { class: 'tick end', x: left - 5, y: fk(-250) + 4, text: W < 600 ? '0' : '−250 kHz' }));
    const path = (f, step) => { let p = ''; for (let q = 0; q <= w; q += step) p += (q ? 'L' : 'M') + (left + q).toFixed(1) + ' ' + f(t0 + q / w * span).toFixed(1); return p; };
    const lim = v => Math.max(-330, Math.min(330, v));
    if (d.ideal) kids.push(s('path', { class: 'ideal', d: path(t => fk(at(t, d.ideal)), 2) }));
    kids.push(s('path', { class: 'curve', d: path(t => fk(lim(at(t))), Math.max(1, Math.min(2, px / 8))) }));
    y = fy + 58;
    if (mode) {
      const wy = y + 48, phase = t => { const k = Math.max(0, Math.min(cum.length - 2, t * 8)), i = Math.floor(k); return cum[i] + (cum[i + 1] - cum[i]) * (k - i); }, carrier = mode === 'raw' ? E.mhz(d.ch) : 1, per = carrier * span / w;
      kids.push(s('text', { class: 'name', x: 0, y: wy + 5, text: 'wave' }));
      if (per > 0.22) kids.push(s('rect', { class: 'dense', x: left, y: wy - 40, width: w, height: 80 }), s('text', { class: 'mid densetext', x: left + w / 2, y: wy + 5, text: `About ${carrier.toLocaleString('en')} swing${carrier === 1 ? '' : 's'} in every bit. Zoom in to see.` }));
      else kids.push(s('path', { class: 'curve', d: path(t => wy - 40 * Math.sin(2 * Math.PI * (carrier * t % 1 + phase(t))), mode === 'raw' ? 0.7 : 0.7) }));
      y = wy + 50;
    }
    if (how) how.textContent = mode === 'raw' ? `The wave as it leaves the antenna: about ${E.mhz(d.ch).toLocaleString('en')} swings per microsecond.` : `A receiver first subtracts ${(E.mhz(d.ch) - 1).toLocaleString('en')} MHz. What is left swings about 1.25 times in a 1 and 0.75 times in a 0.`;
    const nice = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001, 0.0005].find(v => v < span / 3.5), bar = nice / span * w;
    kids.push(s('path', { class: 'bar', d: `M${left} ${y + 4}v8M${left} ${y + 8}h${bar}M${left + bar} ${y + 4}v8` }), s('text', { class: 'tick', x: left + bar + 8, y: y + 13, text: nice >= 1 ? `${nice} microsecond${nice > 1 ? 's' : ''}` : `${+(nice * 1000).toFixed(1)} nanosecond${nice === 0.001 ? '' : 's'}` }));
    y += 20;
    svg.setAttribute('width', W); svg.setAttribute('height', y); svg.setAttribute('viewBox', `0 0 ${W} ${y}`); svg.replaceChildren(...kids);
    const mid = Math.min(len - 0.01, t0 + span / 2), bit = d.sent[Math.floor(mid)];
    info.textContent = `Middle of the picture: bit ${Math.floor(mid) + 1} of ${len}, a ${bit}, at ${(E.mhz(d.ch) + at(mid) / 1000).toFixed(2)} MHz.`;
  };
  let grab = null;
  svg.addEventListener('pointerdown', e => { grab = [e.clientX, t0]; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => { if (grab) look(grab[1] - (e.clientX - grab[0]) / (svg.clientWidth - 92) * span, span); });
  for (const n of ['pointerup', 'pointercancel']) svg.addEventListener(n, () => { grab = null; });
  const pick = waves ? choice('Which wave', [['low', 'Shifted down'], ['raw', 'The real wave']], 'low', v => { mode = v; look(t0, span); }) : null, how = waves ? h('p', { class: 'hint' }) : null;
  const box = h('div', { class: 'timeline' }, pick, how, h('div', { class: 'pan' }, svg), zoom, info);
  box.set = data => { const whole = span === len; d = data; len = d.sent.length; cum = [0]; for (const f of d.freq) cum.push(cum[cum.length - 1] + f / 8000); look(whole ? 0 : t0, whole ? len : span); };
  box.look = look; box.draw = draw; box.mode = v => { mode = v; pick.set(v); };
  return box;
}
const device = name => { const v = display(23, 40, 1.7), g = s('svg', { class: 'second', width: 128, height: 98, viewBox: '0 0 128 98', role: 'img' }, s('rect', { class: 'case', x: 1, y: 1, width: 126, height: 96, rx: 10 }), s('text', { class: 'mid', x: 64, y: 21, text: name }), v); g.show = n => { setDisplay(v, n); g.setAttribute('aria-label', `${name} shows ${n}`); }; g.show(''); return g; };

lesson('bluetooth', 'packet', 'The packet', () => {
  const bar = byteBar(), strip = h('div', { class: 'fields' }), about = h('div', { class: 'about', 'aria-live': 'polite' }), total = readout();
  let open = 5;
  const k = R.keys, tell = [
    () => 'Alternating bits. The receiver uses them to find the signal and its rhythm.',
    () => `The number of this connection: 0x${hex(k.aa, 8)}. It was picked at random when the two devices connected. The receiver ignores every packet with another number.`,
    () => 'The packet type, two single-bit counters for "did you get my last one?", and the length of the part that follows: 8 bytes.',
    () => 'L2CAP stands for Logical Link Control and Adaptation Protocol. It holds the length again (4) and a channel number (4). It works like a port number: 4 means "for the attribute protocol".',
    () => `ATT is the attribute protocol. Code 1B means "notification: a value has changed". Then comes the <dfn>handle</dfn>, ${E.HANDLE}: the number of the value, here the output register.`,
    () => `Your byte ${R.byte} is ${bits(R.byte)}. In the air the bits go out starting with the smallest one, so here you read it from right to left.`,
    () => 'A 24-bit <dfn>checksum</dfn>. The receiver uses it to see if anything was damaged. The next lesson opens it.',
  ];
  const show = () => {
    const f = fieldsOf(R.pkt);
    strip.replaceChildren(...f.map((x, i) => h('button', { type: 'button', class: 'field' + (x.name === 'Your byte' ? ' mine' : ''), 'aria-pressed': i === open, onclick: () => { open = i; show(); strip.children[i].focus(); } }, h('span', { text: x.name }), spaced(x.bits))));
    about.innerHTML = `<h4>${f[open].name}: ${f[open].bits.length} bits</h4><p>${tell[open]()}</p>`;
  };
  follow(bar, show);
  total.textContent = 'Pick a field to see what it is for.';
  return {
    enter: () => { if (M.outs.length && !R.touched) R.set(M.c.read('OUT')); R.touched = true; bar.update(); },
    idea: 'To send one byte, Bluetooth wraps it in a <dfn>packet</dfn>: bits in a fixed order, like an Ethernet frame. This is a real packet of <dfn>Bluetooth Low Energy</dfn> (BLE), the kind used by watches, sensors and keyboards.',
    tryIt: 'Pick each field. Then change your byte and see which fields change with it.', stage: [bar, strip, about, total],
    ask: { q: 'Your byte has 8 bits. How many bits go through the air to deliver it?', options: ['8', '64', '144'], right: 2, runLabel: 'Count them', run: async () => { let n = 0; for (const [i, f] of FIELDS.entries()) { open = i; show(); n += f[1]; total.textContent = `${n} bits so far`; await wait(420); } total.textContent = '144 bits. At 1 million bits per second that takes 144 microseconds.'; open = 5; show(); }, why: 'Everything around your byte makes sure that it reaches the right device, undamaged.' },
    more: `Source: Core Specification 5.4, ${cite(LINKLAYER, 'Link Layer, section 2')}, and ${cite(SPEC + 'host/attribute-protocol--att-.html', 'Attribute Protocol')}. The handle number is assumed: every device hands out its own.`,
  };
});
lesson('bluetooth', 'checksum', 'The checksum', () => {
  const flips = new Set(), got = () => R.pkt.clear.map((b, i) => flips.has(i) ? b ^ 1 : b), row = bitRow(80, got, () => flips, i => { flips.has(i) ? flips.delete(i) : flips.add(i); go(); }, 'Header and data bits');
  const sent = bitRow(24, () => R.pkt.clear.slice(80), () => new Set(), null, 'Checksum in the packet'), mine = bitRow(24, () => E.crcBits(E.crc24(got().slice(0, 80), R.keys.crcInit)), () => { const a = R.pkt.clear.slice(80), b = E.crcBits(E.crc24(got().slice(0, 80), R.keys.crcInit)); return new Set(range(24).filter(i => a[i] !== b[i])); }, null, 'Checksum the receiver works out');
  const out = readout(), reg = bitRow(24, () => E.crcBits(E.crc24(R.pkt.clear.slice(0, fed), R.keys.crcInit)), () => new Set(), null, 'Shift register'); let fed = 80;
  const feed = slider('fed', 'Bits fed in', { min: 0, max: 80, step: 1, value: 80, show: v => `${v} of 80`, set: v => { fed = v; reg.update(); } });
  const go = () => { [row, sent, mine, reg].forEach(r => r.update()); const n = $('.wrong', mine) ? mine.querySelectorAll('.wrong').length : 0; out.textContent = !flips.size ? 'The checksums match. The receiver accepts the packet.' : n ? `${n} checksum bits differ. The receiver throws the packet away.` : 'The checksums match by chance.'; };
  follow(go);
  return {
    idea: 'The sender runs all bits through a <dfn>shift register</dfn>: 24 flip-flops in a row, with XOR gates in between. What is left at the end is the <dfn>CRC</dfn>, a 24-bit fingerprint of the packet. The receiver works it out again and compares. The check at the end of an Ethernet frame does the same.',
    tryIt: 'Flip any bit in the first group, as if it was damaged in the air. Then move the slider to see the register fill step by step.',
    stage: [h('h4', { text: 'Header and data as they arrive (tap a bit to damage it)' }), row, h('div', { class: 'two' }, h('div', {}, h('h4', { text: 'Checksum in the packet' }), sent), h('div', {}, h('h4', { text: 'Checksum worked out by the receiver' }), mine)), out, h('h4', { text: 'The shift register of the sender' }), feed, reg],
    ask: { q: 'One single bit of your byte flips in the air. How many of the 24 checksum bits change?', options: ['None', 'Exactly one', 'Several'], right: 2, run: async () => { flips.clear(); go(); await wait(700); flips.add(75); go(); }, why: 'The XOR gates spread every bit over the whole register. So one wrong bit cannot hide.' },
    more: `The 24-bit CRC finds every single wrong bit and every burst of up to 24 bits. The tests of this page tried all single bits, all pairs, and 4,000 random bursts. Source: ${cite(LINKLAYER, 'Link Layer, section 3.1.1')}.`,
  };
});
lesson('bluetooth', 'whitening', 'Whitening', () => {
  const box = h('div', { class: 'stacks' }), out = readout(), bar = byteBar(), run = b => { let best = 1, now = 1; for (let i = 1; i < b.length; i++) { now = b[i] === b[i - 1] ? now + 1 : 1; best = Math.max(best, now); } return best; };
  let ch = R.ch, twice = false;
  const pick = h('select', { 'aria-label': 'Radio channel', onchange: () => { ch = +pick.value; go(); } }, range(37).map(c => h('option', { value: c, text: `channel ${c}` }))); pick.value = ch;
  const go = () => {
    const a = R.pkt.clear, w = E.whitening(ch, a.length), o = E.xorBits(a, w), top = twice ? o : a, end = twice ? a : o, cell = v => v ? h('b', { text: 1 }) : h('span', { text: 0 });
    box.replaceChildren(h('div', { class: 'stack names' }, h('i', { text: twice ? 'air' : 'data' }), h('i', { text: 'pattern' }), h('i', { text: twice ? 'data' : 'air' })), ...top.map((v, i) => h('div', { class: 'stack' }, cell(v), cell(w[i]), cell(end[i]))));
    out.textContent = twice ? 'The receiver used the same pattern once more. The last row is the original data again.' : `Longest run of equal bits: ${run(a)} before, ${run(o)} after whitening.`;
  };
  follow(bar, go);
  return {
    idea: 'Long rows of equal bits are hard to receive: with nothing changing, the receiver loses the rhythm. So the sender mixes the bits with a pattern that looks random, using XOR. This is <dfn>whitening</dfn>. Every radio channel has its own pattern.',
    tryIt: 'Set your byte to 0 or 255 and compare the rows "data" and "air". Then try another channel.', stage: [bar, h('div', { class: 'bar' }, h('span', { text: 'Pattern of' }), pick), box, out],
    ask: { q: 'The receiver applies the same pattern to the received bits once more. What comes out?', options: ['The original bits', 'Only zeros', 'Another random-looking pattern'], right: 0, run: async () => { twice = false; go(); await wait(900); twice = true; go(); setTimeout(() => { twice = false; go(); }, 9000); }, why: 'XOR with the same bit twice changes nothing: a 0 keeps the bit, and a 1 flips it and flips it back.' },
    more: `Whitening is not secret. Everybody knows the patterns. Hiding data is a separate step, <dfn>encryption</dfn>, which this simulation leaves out. Source: ${cite(LINKLAYER, 'Link Layer, section 3.2')}.`,
  };
});
lesson('bluetooth', 'wave', 'The radio wave', () => {
  const tl = timeline('Bits, frequency and wave of the packet', true), go = () => tl.set({ sent: R.pkt.bits, freq: E.modulate(R.pkt.bits), ch: R.ch });
  follow(go);
  const change = () => range(100).map(i => i + 24).find(i => R.pkt.bits[i] === 0 && R.pkt.bits[i - 1] === 0 && R.pkt.bits[i + 1] === 1 && R.pkt.bits[i + 2] === 1) || 40;
  return {
    enter: tl.draw, redraw: tl.draw, idea: `A radio wave swings up and down very fast. <dfn>Frequency</dfn> is the number of swings per second. On this channel it is 2,424 <dfn>megahertz</dfn> (MHz): 2,424 million swings per second. To send a 1, the wave swings 0.25 MHz faster. To send a 0, it swings 0.25 MHz slower. This is <dfn>frequency shift keying</dfn>.`,
    tryIt: 'Drag the picture and move the zoom. Then choose "The real wave" and zoom in as far as it goes: a 1 and a 0 look the same there, because they differ by only 0.02 percent.', stage: [tl],
    ask: { q: 'A 0 is followed by a 1. What does the wave do at that moment?', options: ['It gets higher', 'It swings faster', 'It stops for a moment'], right: 1, runLabel: 'Zoom to such a place', run: async () => { tl.mode('low'); for (const w of [40, 14, 6]) { tl.look(change() + 1 - w / 2, w); await wait(500); } }, why: 'The height stays the same all the time. Only the distance between the swings changes. Shifted down, the difference is easy to see.' },
    more: `The frequency does not jump, it glides (a Gaussian filter rounds the corners). That keeps the signal inside its channel. Source: ${cite(PHY, 'Physical Layer, section 3.1')}.`,
  };
});
lesson('bluetooth', 'receive', 'Back to a byte', () => {
  const tl = timeline('Received signal and the bits that were read', false), dev = device('Second device'), list = h('ol', { class: 'checks' }), out = readout();
  let far = 10, last = '';
  const signal = () => E.TX_DBM - E.pathLoss(far), dist = slider('metres', 'Distance', { min: 0, max: 100, step: 1, value: 45, show: v => { far = 10 ** (v / 45); return `${metres(far)}, signal ${dbm(signal())}`; }, set: () => send() });
  const send = flip => {
    const ideal = E.modulate(R.pkt.bits), rx = E.receive(ideal, signal(), E.NOISE_DBM, Math.random);
    if (flip !== undefined) { rx.bits[flip] ^= 1; for (let k = 0; k < 8; k++) rx.freq[flip * 8 + k] *= -1; }
    const u = E.unpack(rx.bits, R.ch, R.keys), wrong = E.xorBits(rx.bits, R.pkt.bits).filter(Boolean).length, v = E.readData(u.pdu).value, step = (ok, t) => h('li', { class: ok === null ? 'skip' : ok ? 'yes' : 'nope' }, h('b', { text: ok === null ? '–' : ok ? '✓' : '✕' }), t);
    tl.set({ sent: R.pkt.bits, read: rx.bits, freq: rx.freq, ideal, ch: R.ch });
    if (u.status === 'ok') last = v;
    list.replaceChildren(step(wrong === 0, `Frequency measured, 144 bits read. ${wrong ? `${wrong} of them ${wrong > 1 ? 'are' : 'is'} wrong, but the receiver cannot know that yet.` : 'All are right.'}`), step(u.status !== 'missed', u.status === 'missed' ? 'The access address does not match. The receiver ignores the packet.' : 'The access address matches: this packet is for me.'),
      u.status === 'missed' ? step(null, 'Whitening and checksum are not even looked at.') : step(u.status === 'ok', u.status === 'ok' ? `Whitening removed. The checksum ${hex(u.crcGot, 6)} matches.` : `Whitening removed. The checksum should be ${hex(u.crcWant, 6)}, but the packet says ${hex(u.crcGot, 6)}. Thrown away.`), u.status === 'ok' ? step(true, `The byte ${v} goes to the display.`) : step(null, 'The display does not change. The sender will hear nothing back and send again.'));
    dev.show(last); out.textContent = u.status === 'ok' ? `${v} arrived.` : 'Nothing arrived.';
    return wrong;
  };
  R.views.add(() => { last = ''; send(); }); send();
  return {
    enter: tl.draw, redraw: tl.draw, idea: 'The second device measures the frequency of every bit. Above the channel frequency means 1, below means 0. Then it undoes every step: check the address, remove the whitening, check the CRC. Only a packet that passes everything reaches the display.',
    tryIt: 'Send a few packets. Then move the devices apart. The signal gets weaker, the noise stays, and some bits are read wrongly.', stage: [h('div', { class: 'bar' }, button('Send the packet', () => send(), { class: 'main' }), button('Send and damage one bit', () => send(56 + Math.floor(Math.random() * 88)))), dist, h('div', { class: 'rxrow' }, h('div', {}, list, out), dev), tl],
    ask: { q: 'One bit of your byte is read wrongly. What does the second display show?', options: ['A slightly wrong number', 'Nothing new', 'An error message'], right: 1, run: async () => { dist.set(45); last = ''; const at = 112 + 3; send(at); tl.look(at - 12, 24); await wait(900); }, why: 'The checksum does not match, so the byte is thrown away. No number is better than a wrong number. The sender gets no answer and sends it again.' },
    more: `<dfn>dBm</dfn> measures signal strength: 0 dBm is one milliwatt, and every 10 less is ten times weaker. The noise here is ${dbm(E.NOISE_DBM)}. Assumed: 0 dBm sending power, a receiver that adds 6 dB of noise, and an indoor path loss formula from ${cite('https://www.itu.int/dms_pubrec/itu-r/rec/p/R-REC-P.1238-0-199705-S!!PDF-E.pdf', 'ITU-R P.1238')}.`,
  };
});

/* ---------- Two devices that stay in touch ---------- */
const N = {
  env: { computer: { x: 0, z: 0 }, display: { x: 6, z: 0 }, router: { x: 3, z: 4 }, wifi: [], busy: 0.6, avoid: false }, log: [], count: [], views: new Set(), hz: 0,
  start() { N.stop(); N.link = new E.Link(N.env); N.log = []; N.count = range(40).map(() => [0, 0]); N.last = null; N.bad = null; N.show(); },
  show() { for (const f of N.views) f(); },
  // What to send: the numbers the computer has shown, or a real run of the Fibonacci program if it has shown none
  numbers() { if (M.outs.length) return M.outs.slice(-60); if (!N.fib) { const c = new E.Computer().load(E.assemble(E.PROGRAMS.fibonacci.text).bytes).reset(), o = []; while (!c.halted) { c.half(); if (c.clock && c.on('OUTin')) o.push(c.read('OUT')); c.half(); } N.fib = o; } return N.fib; },
  next() {
    if (N.link.feed.length < 3) N.numbers().forEach(b => N.link.send(b));
    const r = N.link.next(), ok = r.kind === 'data' ? !r.failed : r.kind === 'connect' ? r.pkt.result === 'ok' : !r.heard || r.heard.result === 'ok';
    N.count[r.ch][ok ? 0 : 1]++; r.ok = ok; r.text = N.tell(r); N.last = r;
    if (r.failed) N.bad = r; else if (r.kind !== 'data' && !ok) N.bad = { ...r, failed: r.pkt || r.heard };
    N.log.unshift(r); if (N.log.length > 60) N.log.pop();
    return r;
  },
  tell(r) {
    const why = p => p.result === 'missed' ? 'was not recognised' : `arrived damaged (${p.errors} bits wrong)`, by = p => p.wifi ? ' because of Wi-Fi' : ' because the signal is weak';
    if (r.kind === 'advert') return r.heard ? r.heard.result === 'ok' ? '"I am 8BIT." The second device hears it.' : `"I am 8BIT" ${why(r.heard)}${by(r.heard)}.` : `"I am 8BIT." Nobody hears it: the second device is listening on channel ${r.on}.`;
    if (r.kind === 'connect') return r.pkt.result === 'ok' ? 'The second device answers: "Let us connect. Here is the plan."' : `The connection request ${why(r.pkt)}${by(r.pkt)}. Start again.`;
    let t = r.down.result === 'missed' ? `The call from the second device ${why(r.down)}${by(r.down)}. No answer.` : r.value === undefined ? 'Nothing to send: an empty packet keeps the connection alive.' : r.up.result === 'ok' ? r.duplicate ? `${r.value} arrives a second time. The first acknowledgement was lost, so the copy is ignored.` : `${r.value} arrives${r.again ? ' on another try' : ''}.` : `${r.value} ${why(r.up)}${by(r.up)}. It will be sent again.`;
    if (r.dropped !== undefined) t += ` Channel ${r.dropped} goes on the avoid list.`;
    if (r.lost) t += r.lost === 'silence' ? ' Nothing got through for a second: the connection is lost. Back to advertising.' : ' Six meetings without an answer: the connection never started. Back to advertising.';
    return t;
  },
  play(hz) { N.hz = hz; clearInterval(N.timer); N.timer = setInterval(() => { N.next(); N.show(); }, 1000 / hz); N.show(); },
  stop() { N.hz = 0; clearInterval(N.timer); N.show(); },
};
N.start();
// 40 channels side by side. Bars count the packets that arrived and that failed
function channelStrip() {
  const svg = s('svg', { class: 'channels', role: 'img' }), box = h('div', { class: 'chanbox' }, svg, h('p', { class: 'legend' }, h('span', { class: 'swatch good' }), 'arrived ', h('span', { class: 'swatch bad' }), 'failed ', h('span', { class: 'swatch off' }), 'on the avoid list ', h('b', { text: '37 38 39' }), ' advertising channels'));
  box.update = () => {
    const W = Math.max(300, box.clientWidth || 700), x = f => 14 + (f - 2400) / 82 * (W - 28), dx = x(2404) - x(2402), H = 226, base = 176, max = Math.max(8, ...N.count.map(c => c[0] + c[1])), k = 96 / max, kids = [], map = N.link.session?.map, now = N.last;
    for (const w of N.env.wifi) { const c = x(E.WIFI[w]), r = x(2410) - x(2400); kids.push(s('path', { class: 'dome', d: `M${c - r} ${base}C${c - r} ${20} ${c - r * 0.8} ${20} ${c - r * 0.6} 20H${c + r * 0.6}C${c + r * 0.8} 20 ${c + r} 20 ${c + r} ${base}Z` }), s('text', { class: 'mid name', x: c, y: 40, text: 'Wi-Fi ' + w })); }
    range(40).forEach(ch => {
      const cx = x(E.mhz(ch)), w = Math.max(4, dx - 5), [a, b] = N.count[ch], ha = a * k, hb = b * k, adv = ch > 36, off = map && !adv && !map.includes(ch), cur = now && now.ch === ch;
      if (cur) kids.push(s('rect', { class: 'cur', x: cx - dx / 2, y: 52, width: dx, height: base - 52 + 26 }));
      if (off) kids.push(s('rect', { class: 'off', x: cx - w / 2, y: 70, width: w, height: base - 70 }));
      kids.push(s('rect', { class: 'track', x: cx - w / 2, y: base, width: w, height: 3 }));
      if (a) kids.push(s('rect', { class: 'good', x: cx - w / 2, y: base - ha, width: w, height: ha }));
      if (b) kids.push(s('rect', { class: 'bad', x: cx - w / 2 + 0.8, y: base - ha - hb - (a ? 1.5 : 0), width: w - 1.6, height: hb }));
      if (adv || cur || (W > 840 ? true : [0, 5, 10, 11, 16, 21, 26, 31, 36].includes(ch) && !(now && Math.abs(E.mhz(now.ch) - E.mhz(ch)) < 7) && ![0, 10, 11, 36].includes(ch))) kids.push(s('text', { class: 'mid no' + (adv ? ' adv' : '') + (cur ? ' nowch' : ''), x: cx, y: base + 20, text: ch }));
      if (cur) kids.push(s('text', { class: 'mid verdictmark ' + (now.ok ? 'fine' : 'bad'), x: cx, y: 66, text: now.ok ? '✓' : '✕' }));
    });
    kids.push(s('text', { class: 'tick', x: 4, y: H - 8, text: '2402 MHz' }), s('text', { class: 'tick mid', x: W / 2, y: H - 8, text: 'channel number' }), s('text', { class: 'tick end', x: W - 4, y: H - 8, text: '2480 MHz' }));
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren(...kids);
    svg.setAttribute('aria-label', `40 radio channels. ${now ? `The last packet was on channel ${now.ch} and ${now.ok ? 'arrived' : 'failed'}.` : ''}`);
  };
  return box;
}
const eventList = n => { const ol = h('ol', { class: 'events' }); ol.update = () => ol.replaceChildren(...N.log.slice(0, n).map(r => h('li', { class: r.ok ? '' : 'bad' }, h('b', { text: 'ch ' + r.ch }), h('span', { text: (r.ok ? '' : '✕ ') + r.text })))); return ol; };
const whenSeen = (box, f) => { const g = () => { if (box.isConnected && box.offsetParent !== null) f(); }; N.views.add(g); return f; };

lesson('bluetooth', 'connect', 'Finding each other', () => {
  const strip = channelStrip(), list = eventList(5), plan = h('p', { class: 'plan' }), next = button('Next packet', () => { N.stop(); N.next(); N.show(); }, { class: 'main' }), again = button('Start again', () => N.start()), room = Room.slot(), box = h('div', { class: 'stack2' }, h('div', { class: 'bar' }, next, again, room.key), room.place, strip, list, plan);
  const go = whenSeen(box, () => { strip.update(); list.update(); const s0 = N.link.session; plan.innerHTML = s0 ? `<b>The plan both devices now follow.</b> Access address 0x${hex(s0.aa, 8)}, start value of the checksum 0x${hex(s0.crcInit, 6)}, a meeting every ${s0.interval * 1.25} milliseconds, hop ${s0.hop} channels further each time, ${s0.map.length} channels in use.` : ''; });
  return {
    enter: () => { N.env.wifi = []; N.start(); room.put(); go(); }, leave: () => { N.env.wifi = []; N.stop(); }, redraw: go,
    idea: 'BLE uses 40 <dfn>channels</dfn>, each 2 MHz wide. Three of them, 37, 38 and 39, are for <dfn>advertising</dfn>: the computer calls out its name on each, again and again. The second device listens on one of them. When it hears the call, it sends a connection request with a plan.',
    tryIt: 'Press <b>Next packet</b> until the two devices are connected. Then go on: every meeting now takes place on another channel.', stage: [box],
    ask: { q: 'The advertising channels sit at 2402, 2426 and 2480 MHz, far away from each other. Why?', options: ['So that Wi-Fi cannot cover all of them', 'By chance', 'To save battery'], right: 0, runLabel: 'Show the usual Wi-Fi channels', run: async () => { N.env.wifi = [1, 6, 11]; N.show(); await wait(300); }, why: 'Wi-Fi mostly uses its channels 1, 6 and 11. The three advertising channels lie in the gaps between them.' },
    more: `The interval of 30 milliseconds is a choice. The specification allows 7.5 milliseconds to 4 seconds. Sources: ${cite(LINKLAYER, 'Link Layer, sections 1.4.1, 2.3.3 and 4.5')}, ${cite('https://docs.silabs.com/bluetooth/10.1.0/bluetooth-le-fundamentals/03-physical-layer', 'Silicon Labs on the gaps between Wi-Fi channels')}.`,
  };
});
lesson('bluetooth', 'hopping', 'Hopping and resending', () => {
  const strip = channelStrip(), list = eventList(6), dev = device('Second device'), stats = h('p', { class: 'readout' }), look = h('details', { class: 'autopsy' }), tl = timeline('The last failed packet', false), told = h('p', { class: 'hint' });
  look.append(h('summary', { text: 'Look inside the last failed packet' }), told, tl); look.addEventListener('toggle', () => go());
  const flat = () => E.between(N.env.computer, N.env.display), toSlider = d => Math.round(50 * Math.log10(d)), show = v => { const d = 10 ** (v / 50); return `${metres(d)}, signal ${dbm(E.TX_DBM - E.pathLoss(d))}`; };
  const dist = slider('distance', 'Distance between the devices', { min: 0, max: 105, step: 1, value: toSlider(6), show, set: v => { N.env.display = { x: N.env.computer.x + 10 ** (v / 50), z: N.env.computer.z }; N.show(); } });
  const busy = slider('busy', 'How busy Wi-Fi is', { min: 0, max: 100, step: 5, value: 60, show: v => v + '% of the time', set: v => { N.env.busy = v / 100; } });
  const wifi = [1, 6, 11].map(w => button('Wi-Fi ' + w, () => { N.env.wifi = N.env.wifi.includes(w) ? N.env.wifi.filter(q => q !== w) : [...N.env.wifi, w].sort((a, b) => a - b); N.show(); }));
  const avoid = button('Avoid bad channels', () => { N.env.avoid = !N.env.avoid; if (!N.env.avoid && N.link.session) N.link.session.map = range(37); N.show(); });
  const room = Room.slot(), play = button('Play', () => N.hz ? N.stop() : N.play(8), { class: 'main' }), one = button('Next packet', () => { N.stop(); N.next(); N.show(); });
  const box = h('div', { class: 'stack2' }, h('div', { class: 'bar' }, play, one, button('Clear the counts', () => { const l = N.link; N.count = range(40).map(() => [0, 0]); l.stats = { events: 0, failed: 0, sent: 0, resent: 0 }; l.got = l.got.slice(-1); N.log = []; N.show(); }), room.key), room.place, h('div', { class: 'bar' }, ...wifi, avoid), h('div', { class: 'two' }, dist, busy), strip, h('div', { class: 'rxrow' }, h('div', {}, stats, list), dev), look);
  const go = whenSeen(box, () => {
    strip.update(); list.update(); play.textContent = N.hz ? 'Pause' : 'Play'; wifi.forEach((b, i) => b.setAttribute('aria-pressed', N.env.wifi.includes([1, 6, 11][i]))); avoid.setAttribute('aria-pressed', N.env.avoid);
    const d = flat(); if (Math.abs(10 ** (dist.value() / 50) - d) > d * 0.03) dist.set(toSlider(d));
    const s0 = N.link.stats, g = N.link.got; dev.show(g.length ? g[g.length - 1] : '');
    stats.textContent = N.link.state === 'connected' ? `${s0.events} meetings, ${s0.failed} with a damaged packet. ${s0.sent - s0.resent} numbers sent, ${s0.resent} repeat${s0.resent === 1 ? '' : 's'} needed, ${g.length} arrived.` : 'Not connected. The computer is advertising.';
    if (look.open && N.bad) { const p = N.bad.failed; told.textContent = `Channel ${p.ch}. Signal ${dbm(p.signal)}, noise ${dbm(p.noise)}${p.wifi ? ' (Wi-Fi was sending)' : ''}. ${p.errors} of ${p.sent.length} bits were read wrongly.`; if (tl.shown !== p) { tl.shown = p; tl.set({ sent: p.sent, read: p.bits, freq: p.freq, ideal: E.modulate(p.sent), ch: p.ch }); } } else if (look.open) told.textContent = 'No packet has failed yet.';
  });
  const connect = () => { for (let k = 0; k < 60 && N.link.state !== 'connected'; k++) N.next(); };
  return {
    enter: () => { if (N.link.state !== 'connected') connect(); room.put(); go(); }, leave: () => N.stop(), redraw: go,
    idea: 'Every meeting (the specification says <dfn>connection event</dfn>) takes place on a new channel: the old number plus the hop, <dfn>modulo</dfn> 37 (after 36 it starts again at 0). If Wi-Fi spoils one channel, the next try is somewhere else. A packet without an <dfn>acknowledgement</dfn> is sent again.',
    tryIt: 'Press <b>Play</b>. Switch on Wi-Fi 6 and watch which channels fail. Then choose <b>Avoid bad channels</b>. Last, move the devices 70 m apart. In the 3D room, drag the router far away, or the two devices close together, until Wi-Fi does no harm.', stage: [box],
    ask: { q: 'Wi-Fi 6 sends half of the time, right between the two devices. What happens to the numbers?', options: ['The connection breaks', 'Some packets fail, but every number arrives', 'Some numbers get lost'], right: 1, runLabel: 'Run 100 meetings', run: async () => {
      N.stop(); N.env.wifi = [6]; N.env.busy = 0.5; busy.set(50); N.env.avoid = false; N.env.display = { x: 10, z: 0 }; N.env.router = { x: 5, z: 3 }; N.start(); connect(); N.count = range(40).map(() => [0, 0]); N.link.stats = { events: 0, failed: 0, sent: 0, resent: 0 }; N.link.got = [];
      for (let k = 0; k < 100; k++) { N.next(); if (k % 4 === 0) { N.show(); await wait(60); } } N.show();
    }, why: () => { const s0 = N.link.stats; return `${s0.failed} of ${s0.events} meetings had a damaged packet, all of them on channels under Wi-Fi 6. ${s0.resent} repeat${s0.resent === 1 ? ' was' : 's were'} needed. Each time the next meeting was on another channel, so all ${N.link.got.length} numbers arrived in the right order.`; } },
    more: `With "Avoid bad channels", failed channels leave the list that both sides use (<dfn>adaptive frequency hopping</dfn>). Assumed: the router sends with 20 dBm, and its signal acts like noise over 20 MHz. Sources: ${cite(LINKLAYER, 'Link Layer, sections 4.5.1, 4.5.8 and 4.5.9')}.`,
  };
});
lesson('bluetooth', 'classic', 'Classic, and your network', () => {
  const table = (head, rows, k) => scroller(h('table', { class: 'facts ' + k }, h('tr', {}, head.map(t => h('th', { scope: 'col', text: t }))), rows.map(r => h('tr', {}, r.map((t, i) => i ? h('td', { html: t }) : h('th', { scope: 'row', text: t }))))));
  return {
    idea: '<dfn>Bluetooth Classic</dfn> is the older kind. It is made for steady streams, such as music to headphones. BLE is made for small pieces of data and long battery life. They share the name and the band, but their radios do not understand each other. Phones contain both.',
    tryIt: 'Compare the second table with a network you know. Which layer is missing completely?',
    stage: [h('h4', { text: 'The same band, used differently' }), table(['', 'Low Energy (this page)', 'Classic'], [['Channels', '40, each 2 MHz', '79, each 1 MHz'], ['Changing channel', 'once per connection event, every 7.5 ms to 4 s', 'up to 1,600 times a second'], ['Bits per second', '1 million (2 million is optional)', '1 million, or 2 to 3 million with Enhanced Data Rate'], ['Finding devices', '3 fixed advertising channels', 'the searching device hops while it calls'], ['Typical use', 'sensors, watches, keyboards', 'headphones, speakers, car kits']], 'cmp'),
      h('h4', { text: 'The layers next to an Ethernet network' }), table(['Layer', 'Network you know', 'Bluetooth Low Energy'], [['Physical', 'voltage on a cable', 'frequency shift on 40 channels'], ['Data link', 'Ethernet frame: MAC address, frame check sequence', 'Link Layer packet: access address, 24-bit CRC, <b>and it sends lost packets again itself</b>'], ['Network', 'IP address, routing', 'nothing: the two devices talk directly'], ['Transport', 'port number; TCP repeats what got lost', 'L2CAP channel number (4 = attribute protocol)'], ['Application', 'SNMP trap with an object ID', 'ATT notification with a handle']], 'layers')],
    ask: { q: 'An Ethernet switch drops a frame with a wrong checksum, and that is all. What happens in BLE?', options: ['The same: dropped, and the application must notice', 'The Link Layer itself sends it again'], right: 1, runLabel: 'Check it with a real packet', run: async () => { const l = new E.Link({ computer: { x: 0, z: 0 }, display: { x: 10, z: 0 }, router: { x: 5, z: 3 }, wifi: [1, 6, 11], busy: 0.8, avoid: false }); range(400).forEach(i => l.send(i & 255)); let r, bad; for (let k = 0; k < 600; k++) { r = l.next(); if (r.up && r.up.result !== 'ok') bad = r.value; if (bad !== undefined && r.delivered === bad) break; } N.proof = `Just now byte ${bad} was damaged and arrived in a later meeting.`; }, why: () => `Every packet carries two one-bit counters. If the answer does not confirm the packet, the same packet goes out in the next connection event. ${N.proof} In your network, that job belongs to TCP.` },
    more: `Sources: ${cite(SPEC + 'br-edr-controller/radio-specification.html', 'Classic radio')}, ${cite(SPEC + 'br-edr-controller/baseband-specification.html', 'Classic baseband')}, ${cite('https://www.bluetooth.com/bluetooth-le-primer/', 'The Bluetooth LE Primer')}. The comparison with network layers was made for this page. It is not part of the specification.`,
  };
});
