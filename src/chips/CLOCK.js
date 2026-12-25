defineChip({
  name: 'CLOCK', about: 'Clock module', row: true,
  pins: 'VCC OUT GND',
  logic: 'OUT = CLOCK()',
  delay: [10, 10], supply: [10, 10],
  sheet: '',
  note: 'Stands for any ready-made clock: a small 555 board for slow clocks, a crystal oscillator for fast ones. You set how often it swings. Its output behaves like that of a 74LS gate.',
});
