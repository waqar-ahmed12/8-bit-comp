defineChip({
  name: '74LS273', about: 'Register, 8 bits, with clear',
  pins: 'CLR 1Q 1D 2D 2Q 3Q 3D 4D 4Q GND CLK 5Q 5D 6D 6Q 7Q 7D 8D 8Q VCC',
  logic: `1Q = REGISTER(CLR, CLK, 1D)
          2Q = REGISTER(CLR, CLK, 2D)
          3Q = REGISTER(CLR, CLK, 3D)
          4Q = REGISTER(CLR, CLK, 4D)
          5Q = REGISTER(CLR, CLK, 5D)
          6Q = REGISTER(CLR, CLK, 6D)
          7Q = REGISTER(CLR, CLK, 7D)
          8Q = REGISTER(CLR, CLK, 8D)`,
  low: 'CLR',
  start: rnd => ({ q: rnd() < 0.5 }),
  run([clr, clk], was, mem) {
    if (!clr) mem.q = 0;
    else if (clk && !was[1]) mem.q = was[2];
    return [mem.q];
  },
  holds: mem => +!!mem.q,
  delay: [17, 18], supply: [17, 17],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls273.pdf',
  note: 'It stores all eight D inputs each time the clock goes up. It has no pin that says "not now". CLR low clears it at once.',
});
