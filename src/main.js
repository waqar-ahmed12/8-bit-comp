/* main.js: moving between the parts. */
const PARTS = [['electronics', 'Electronics'], ['gates', 'Gates'], ['computer', 'Computer'], ['bluetooth', 'Bluetooth'], ['bench', 'Bench'], ['notes', 'Notes']];
const ui = computerPart($('#v-computer'));
lessonPart($('#v-electronics'), 'electronics', 'Just enough electronics');
lessonPart($('#v-gates'), 'gates', 'From gates to memory');
lessonPart($('#v-bluetooth'), 'bluetooth', 'One byte through the air');
// The bench is new: if it fails in some browser, the rest of the page still works, and the bench says so
let openBench = null;
try { openBench = benchPart($('#v-bench')); } catch (e) { console.error(e); $('#v-bench').replaceChildren(h('div', { class: 'panel start' }, h('h1', { text: 'Open bench' }), h('p', { text: 'The bench could not start in this browser: ' + e.message }))); }
$('nav').append(...PARTS.map(([id, name], i) => h('a', { href: '#' + id }, i < 4 ? h('b', { text: i + 1 }) : null, name)));
/* ---------- Start: the whole way of a byte in one line, then the parts in order ---------- */
{
  const root = $('#v-start'), text = E.assemble(E.PROGRAMS.fibonacci.text).bytes, c = new E.Computer().load(text).reset(), link = new E.Link({ computer: { x: 0, z: 0 }, display: { x: 6, z: 0 }, router: { x: 3, z: 4 }, wifi: [], busy: 0, avoid: false });
  const from = device('Computer'), to = device('Second device'), air = h('div', { class: 'air' }, h('span'), h('b', { 'aria-hidden': true })), told = h('p', { class: 'readout', 'aria-live': 'polite', text: 'Press the button. The computer works out a number, and the second device receives it by radio.' });
  const next = button('Make and send the next number', async () => {
    next.disabled = true; to.show(''); say(air.firstChild, '');
    let v = null, ticks = 0, r;
    if (c.halted) c.load(text).reset();
    while (v === null) { c.half(); ticks++; if (c.clock && c.on('OUTin')) v = c.read('OUT'); c.half(); if (c.halted && v === null) c.load(text).reset(); }
    from.show(v); await wait(500);
    while (link.state !== 'connected') link.next();
    link.send(v); do r = link.next(); while (r.delivered === undefined);
    say(air.firstChild, `channel ${r.ch}`); await wait(500); to.show(r.delivered); next.disabled = false;
    told.textContent = `The gates worked through ${ticks} clock ticks to make ${v}. A packet of 144 bits carried it across. Each number is the sum of the two before it.`;
  }, { class: 'main' });
  const about = { electronics: 'Why a resistor saves an LED, and how transistors become a gate.', gates: 'From two NOR gates that remember one bit to an adder and a shared bus.', computer: 'The main piece. Watch every signal, write programs, open the modules, break wires. There is a 3D view, too.', bluetooth: 'One byte becomes a packet, a radio wave, and a byte again. With Wi-Fi in the way, and a room in 3D.' };
  const go = h('a', { class: 'btn main' }), list = h('ol', { class: 'route' });
  root.append(h('div', { class: 'panel start' }, h('div', {}, h('h1', { text: 'From a single gate to a byte in the air' }), h('p', { text: 'This is a working 8-bit computer made of simulated gates, with a Bluetooth link to a second device. You can follow and change every wire.' }), h('p', { text: 'Take the four parts in order: each one uses what the last one built. Or jump to any lesson.' }), go),
    h('div', { class: 'demo' }, h('div', { class: 'chain' }, from, air, to), next, told)), h('div', { class: 'panel' }, list));
  root.enter = () => {
    const seen = id => store.get('seen.' + id), way = [...LESSONS.filter(l => l.part === 'electronics'), ...LESSONS.filter(l => l.part === 'gates'), { id: 'computer', title: 'Computer' }, ...LESSONS.filter(l => l.part === 'bluetooth')], open = way.find(l => !seen(l.id));
    go.textContent = !way.some(l => seen(l.id)) ? 'Start with part 1' : open ? 'Continue with: ' + open.title : 'Open the computer'; go.href = '#' + (open || { id: 'computer' }).id;
    list.replaceChildren(...PARTS.slice(0, 4).map(([id, name], i) => h('li', {}, h('a', { class: 'partlink', href: '#' + id }, h('b', { text: i + 1 }), name), h('p', { text: about[id] }),
      h('ul', { class: 'lessons plain' }, id === 'computer' ? h('li', {}, h('a', { href: '#computer', class: seen(id) ? 'seen' : null, text: 'Board, guide with six steps, program editor, faults' })) : LESSONS.filter(l => l.part === id).map(l => h('li', {}, h('a', { href: '#' + l.id, class: seen(l.id) ? 'seen' : null, text: l.title })))))));
  };
}

/* ---------- Notes ---------- */
$('#wordlist').append(...`Acknowledgement: the answer "I got it". Without one, the packet is sent again. (hopping)
Adaptive frequency hopping: leaving out radio channels on which too much gets lost. (hopping)
Address: the number of a place in RAM, here 0 to 15. (computer)
Advertising: a Bluetooth device calls out that it is there. (connect)
ALU: arithmetic logic unit, the part that adds and subtracts. (add-subtract)
Assembler: turns words such as LDA into bytes. (computer)
ATT: attribute protocol. It names values with handles and carries them. (packet)
Bit, byte: one 0 or 1; eight of them together. (register)
Bounce: a contact opens and closes a few times before it rests. (bench)
Breadboard: a board with holes for building without soldering. Five holes in a row are one piece of metal. (bench)
Bus: eight wires that all modules share. (bus)
Capacitor: stores a little charge, so its voltage cannot jump. (bench)
Carry: the 1 that moves to the next column when a sum does not fit. (adders)
Channel: a slice of the radio band. Low Energy has 40, each 2 MHz wide. (connect)
Checksum, CRC: extra bits that show if a packet was damaged. (checksum)
Clock: a signal that swings between 0 and 1 and tells all registers when to store. (flip-flop)
Comparator: a chip that tells which of two voltages is higher. (bench)
Conflict: two outputs pull the same wire in different directions. (bench)
Connection event: one meeting of two connected devices on one channel. (hopping)
Control logic: gates that switch on the right signals for each step of each instruction. (computer)
Current: electric charge per second, in amperes. (led)
Datasheet: the maker's description of a part, with its pins and limits. (bench)
dBm: signal strength. 0 dBm is one milliwatt; 10 less is ten times weaker. (receive)
Diode: lets current through in one direction only. (bench)
Edge: the moment a signal changes. Rising edge: from 0 to 1. (flip-flop)
Enable, load: an input that decides whether a new value is taken. (d-latch)
Fetch: the first two steps of every instruction, which bring its byte from RAM. (computer)
Flag: one stored bit about the last result, here carry and zero. (computer)
Flip-flop: stores one bit exactly at the clock edge. (flip-flop)
Floating: a wire that nothing holds high or low. (bench)
Frequency: swings per second. One megahertz (MHz) is a million. (wave)
Frequency shift keying: a 1 is sent as a slightly higher frequency, a 0 as a slightly lower one. (wave)
Gate: a small circuit that makes one output bit from its input bits. (nor-gate)
Handle: the number of a value on a Bluetooth device. (packet)
Inverter, NOT: turns 0 into 1 and 1 into 0. (transistor)
Label: a name for an address in a program, such as "loop:". (computer)
Latch: two gates that hold one bit. (sr-latch)
LED: a small light that needs about 2 V and a resistor. (led)
Memory address register: holds the address that the RAM is looking at. (computer)
Meter: a tool that measures volts, current or ohms. (bench)
Packet: a row of bits in a fixed order that is sent in one go. (packet)
Potentiometer: a resistor with a third leg, which a knob moves along it. (bench)
Probe: a tool that shows if a point is high or low. (bench)
Program counter: holds the address of the next instruction. (computer)
Rail: a long row of joined holes at the edge of a breadboard, for the supply. (bench)
RAM: memory. Here 16 bytes, for the program and its data. (computer)
Register: eight flip-flops that hold a byte. (register)
Resistance: how strongly a part holds the current back, in ohms. (led)
Shift register: flip-flops in a row that pass their bits along. (checksum)
Step counter: counts the steps T0 to T4 inside one instruction. (computer)
Transistor: a switch that is worked by a small current. (transistor)
Tri-state: an output that can also be disconnected. (bus)
Two's complement: flip all bits and add 1. This is how −B is written. (add-subtract)
Voltage: electric push, in volts. (led)
Whitening: mixing the bits with a known pattern to avoid long rows of equal bits. (whitening)
XOR: a gate that gives 1 when its two inputs differ. (adders)`.split('\n').map(l => { const [, word, meaning, at] = l.match(/^(.+?): (.+) \((.+)\)$/); return h('div', {}, h('dt', {}, h('a', { href: '#' + at, text: word })), h('dd', { text: meaning })); }));
$('#sourcelist').append(...[
  [LINKLAYER, 'Bluetooth Core Specification 5.4, Link Layer', 'packet format, checksum, whitening, channels, advertising, connection events, hopping, acknowledgements'],
  [PHY, 'Bluetooth Core Specification 5.4, LE Physical Layer', 'channel frequencies, frequency shift, sensitivity'],
  [SPEC + 'low-energy-controller/sample-data.html', 'Bluetooth Core Specification 5.4, sample data', 'the official test packets'],
  [SPEC + 'host/attribute-protocol--att-.html', 'Bluetooth Core Specification 5.4, Attribute Protocol', 'the notification'],
  [SPEC + 'host/logical-link-control-and-adaptation-protocol-specification.html', 'Bluetooth Core Specification 5.4, L2CAP', 'length and channel number'],
  [SPEC + 'br-edr-controller/radio-specification.html', 'Bluetooth Core Specification 5.4, Classic radio', '79 channels, 1 to 3 million bits per second'],
  [SPEC + 'br-edr-controller/baseband-specification.html', 'Bluetooth Core Specification 5.4, Classic baseband', 'up to 1,600 hops per second'],
  ['https://www.bluetooth.com/bluetooth-le-primer/', 'The Bluetooth LE Primer', 'overview'],
  ['https://docs.silabs.com/bluetooth/10.1.0/bluetooth-le-fundamentals/03-physical-layer', 'Silicon Labs: LE physical layer', 'advertising channels between the Wi-Fi channels'],
  ['https://docs.silabs.com/bluetooth/latest/bluetooth-fundamentals-advertising-scanning/advertising-data-basics', 'Silicon Labs: advertising data', 'how the name is packed'],
  ['https://en.wikipedia.org/wiki/List_of_WLAN_channels', 'Wikipedia: list of WLAN channels', 'centre frequencies of Wi-Fi 1, 6 and 11'],
  ['https://www.itu.int/dms_pubrec/itu-r/rec/p/R-REC-P.1238-0-199705-S!!PDF-E.pdf', 'Recommendation ITU-R P.1238 (PDF)', 'how a radio signal gets weaker indoors'],
  ...Object.values(BenchSim.CHIPS).filter(c => c.sheet).map(c => [c.sheet, `${c.name} datasheet (PDF)`, `pins, truth table and voltages of the ${c.about.toLowerCase()} on the open bench`]),
  ['https://www.ti.com/lit/an/sdya009c/sdya009c.pdf', 'Texas Instruments, Designing With Logic (PDF)', 'how inputs and outputs of 74LS chips behave, on the open bench'],
  ['https://www.ti.com/lit/ds/symlink/lm339.pdf', 'Texas Instruments LM339 datasheet (PDF)', 'the comparator, compared with the other maker'],
  ['https://www.vishay.com/docs/81857/1n4148.pdf', 'Vishay 1N4148 datasheet (PDF)', 'the diode'],
  ['https://www.kingbrightusa.com/images/catalog/SPEC/WP7113ID.pdf', 'Kingbright WP7113ID datasheet (PDF)', 'the red LED'],
  ['https://cdn.sparkfun.com/assets/a/9/3/0/e/yageo-cfr_datasheet.pdf', 'Yageo CFR datasheet (PDF)', 'the resistors'],
  ['https://omronfs.omron.com/en_US/ecb/products/pdf/en-b3f.pdf', 'Omron B3F datasheet (PDF)', 'the buttons'],
  ['https://eejournal.com/article/ultimate-guide-to-switch-debounce-part-4', 'EE Journal: Ultimate guide to switch debounce, part 4', "Jack Ganssle's measurements of switch bounce"],
].map(([url, name, what]) => h('li', { html: cite(url, name) + ': ' + what })));

/* ---------- Moving between the parts ---------- */
const NOTES = ['words', 'simplified', 'choices', 'checked', 'sources'];
function go() {
  const id = location.hash.slice(1) || 'start', part = LESSONS.find(l => l.id === id)?.part || (PARTS.some(p => p[0] === id) ? id : NOTES.includes(id) ? 'notes' : 'start');
  for (const v of document.querySelectorAll('.view')) { const on = v.id === 'v-' + part; if (!on && !v.hidden) v.leave?.(); v.hidden = !on; }
  for (const a of document.querySelectorAll('nav a')) a.getAttribute('href') === '#' + part ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  $('#v-' + part).enter?.(id);
  if (part === 'computer') store.set('seen.computer', 1);
  if (NOTES.includes(id)) $('#n-' + id).scrollIntoView(); else scrollTo(0, 0);
}
addEventListener('hashchange', go);
go();
window.bench = { M, N, R, ui, LESSONS, Room, openBench, BenchSim, BenchHelp, BenchLay };   // for test-page.js and test-bench-page.js
