defineChip({
  name: '74LS04', about: 'Six NOT gates (inverters)',
  pins: '1A 1Y 2A 2Y 3A 3Y GND 4Y 4A 5Y 5A 6Y 6A VCC',
  logic: `1Y = NOT(1A)
          2Y = NOT(2A)
          3Y = NOT(3A)
          4Y = NOT(4A)
          5Y = NOT(5A)
          6Y = NOT(6A)`,
  delay: [9, 10], supply: [1.2, 3.6],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls04.pdf',
});
