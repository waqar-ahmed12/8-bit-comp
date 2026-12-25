defineChip({
  name: '74LS32', about: 'Four OR gates',
  pins: '1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC',
  logic: `1Y = OR(1A, 1B)
          2Y = OR(2A, 2B)
          3Y = OR(3A, 3B)
          4Y = OR(4A, 4B)`,
  delay: [14, 14], supply: [3.1, 4.9],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls32.pdf',
});
