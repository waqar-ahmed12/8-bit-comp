defineChip({
  name: '28C16', about: 'Memory (EEPROM): 2,048 bytes that stay without supply',
  pins: 'A7 A6 A5 A4 A3 A2 A1 A0 IO0 IO1 IO2 GND IO3 IO4 IO5 IO6 IO7 CE A10 OE WE A9 A8 VCC',
  logic: 'IO0 IO1 IO2 IO3 IO4 IO5 IO6 IO7 = MEMORY(CE, OE, WE, A0, A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, IO0, IO1, IO2, IO3, IO4, IO5, IO6, IO7)',
  low: 'CE OE WE', deep: 6, bytes: 2048,
  // The bytes are in item.data, { address: byte }, and are saved with the bench. A byte that is not in there is empty: 255.
  // The address counts from the start of the write pulse, the data from its end.
  // ponytail: a byte is ready at once, and the pulse may be as long as you like. The real chip is busy for up to 1 ms and wants 100 to 1,000 ns
  run([ce, oe, we, ...more], was, mem, item) {
    const a = asNumber(more.slice(0, 11));
    if (!ce && !we && oe) mem.at ??= a;
    else if (mem.at != null) { if (oe) (item.data ||= {})[mem.at] = asNumber(was.slice(14)); mem.at = null; }
    return ce || oe || !we ? [] : asBits(item.data?.[a] ?? 255, 8);
  },
  holds: (mem, levels, item) => { const a = asNumber(levels.slice(3, 14)); return `${(item.data?.[a] ?? 255).toString(16).padStart(2, '0')} at address ${a.toString(16).padStart(3, '0')}, both in hex; A10 to A0 choose the address`; },
  family: 'ROM', levels: ['VCC', 0.28], delay: [100, 100, 40], supply: [15, 15], least: 4.5, most: 5.5,
  sheet: 'https://eater.net/datasheets/28c16.pdf',
  note: 'CE and OE low, WE high: it shows the byte at the address. OE high and a short low pulse at WE: it stores what is on the IO pins. It is twice as wide as the other chips: put its lower pins in row g and its upper pins in row c. Ben Eater uses it for the control logic and for the decimal display.',
});
