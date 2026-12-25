defineChip({
  name: '74LS08', about: 'Four AND gates',
  pins: '1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC',
  logic: `1Y = AND(1A, 1B)
          2Y = AND(2A, 2B)
          3Y = AND(3A, 3B)
          4Y = AND(4A, 4B)`,
  delay: [8, 10], supply: [2.4, 4.4],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls08.pdf',
});
