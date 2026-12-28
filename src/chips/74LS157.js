defineChip({
  name: '74LS157', about: 'Selector: takes 4 bits from A or from B',
  pins: 'S 1A 1B 1Y 2A 2B 2Y GND 3Y 3B 3A 4Y 4B 4A G VCC',
  logic: `1Y = SELECTOR(G, S, 1A, 1B)
          2Y = SELECTOR(G, S, 2A, 2B)
          3Y = SELECTOR(G, S, 3A, 3B)
          4Y = SELECTOR(G, S, 4A, 4B)`,
  low: 'G',
  run: ([off, s, a, b]) => [!off && (s ? b : a)],
  delay: [15, 18], supply: [9.7, 9.7],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls157.pdf',
  note: 'S low passes the A inputs on to Y, S high the B inputs. G high makes all four outputs low.',
});
