defineChip({
  name: '74LS245', about: 'Eight switches between two buses, in both directions',
  pins: 'DIR A1 A2 A3 A4 A5 A6 A7 A8 GND B8 B7 B6 B5 B4 B3 B2 B1 OE VCC',
  logic: `A1 B1 = PASS(OE, DIR, A1, B1)
          A2 B2 = PASS(OE, DIR, A2, B2)
          A3 B3 = PASS(OE, DIR, A3, B3)
          A4 B4 = PASS(OE, DIR, A4, B4)
          A5 B5 = PASS(OE, DIR, A5, B5)
          A6 B6 = PASS(OE, DIR, A6, B6)
          A7 B7 = PASS(OE, DIR, A7, B7)
          A8 B8 = PASS(OE, DIR, A8, B8)`,
  low: 'OE',
  run: ([off, dir, a, b]) => off ? [] : dir ? [null, a] : [b, null],
  family: 'BUS', load: 0.5, delay: [8, 8, 15, 26], supply: [48, 62],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls245.pdf',
  note: 'With OE low it passes 8 bits on: from A to B while DIR is high, from B to A while DIR is low. With OE high both sides let go. So several chips can share one bus, as long as only one of them speaks at a time.',
});
