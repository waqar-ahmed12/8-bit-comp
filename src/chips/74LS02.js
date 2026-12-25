defineChip({
  name: '74LS02', about: 'Four NOR gates',
  pins: '1Y 1A 1B 2Y 2A 2B GND 3A 3B 3Y 4A 4B 4Y VCC',
  logic: `1Y = NOR(1A, 1B)
          2Y = NOR(2A, 2B)
          3Y = NOR(3A, 3B)
          4Y = NOR(4A, 4B)`,
  delay: [10, 10], supply: [1.6, 2.8],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls02.pdf',
  note: 'The pin order differs from most other gate chips: the outputs are pins 1, 4, 10 and 13.',
});
