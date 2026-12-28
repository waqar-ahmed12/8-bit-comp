defineChip({
  name: '74LS283', about: 'Adder, 4 bits',
  pins: 'S2 B2 A2 S1 A1 B1 C0 GND C4 S4 B4 A4 S3 A3 B3 VCC',
  logic: 'S1 S2 S3 S4 C4 = ADDER(C0, A1, A2, A3, A4, B1, B2, B3, B4)',
  run: ([carry, ...ab]) => asBits(asNumber(ab.slice(0, 4)) + asNumber(ab.slice(4)) + carry, 5),
  load: 2, delay: [16, 15], supply: [19, 22],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls283.pdf',
  note: 'It adds two numbers of 4 bits and the carry C0. A1, B1 and S1 count 1, A4, B4 and S4 count 8, C4 counts 16. For 8 bits, wire C4 of one chip to C0 of the next, and C0 of the first to −.',
});
