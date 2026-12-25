defineChip({
  name: '74LS86', about: 'Four XOR gates',
  pins: '1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC',
  logic: `1Y = XOR(1A, 1B)
          2Y = XOR(2A, 2B)
          3Y = XOR(3A, 3B)
          4Y = XOR(4A, 4B)`,
  delay: [16, 12], supply: [6.1, 6.1], load: 2,
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls86a.pdf',
  note: 'Each input counts as two normal inputs for the output that drives it.',
});
