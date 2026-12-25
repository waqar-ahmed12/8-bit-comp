defineChip({
  name: '74LS00', about: 'Four NAND gates',
  pins: '1A 1B 1Y 2A 2B 2Y GND 3Y 3B 3A 4Y 4B 4A VCC',
  logic: `1Y = NAND(1A, 1B)
          2Y = NAND(2A, 2B)
          3Y = NAND(3A, 3B)
          4Y = NAND(4A, 4B)`,
  delay: [9, 10], supply: [0.8, 2.4],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls00.pdf',
});
