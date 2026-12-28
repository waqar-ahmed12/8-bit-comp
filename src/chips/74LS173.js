defineChip({
  name: '74LS173', about: 'Register, 4 bits, with outputs that can let go',
  pins: 'M N 1Q 2Q 3Q 4Q CLK GND G1 G2 4D 3D 2D 1D CLR VCC',
  logic: `1Q = REGISTER(M, N, CLR, CLK, G1, G2, 1D)
          2Q = REGISTER(M, N, CLR, CLK, G1, G2, 2D)
          3Q = REGISTER(M, N, CLR, CLK, G1, G2, 3D)
          4Q = REGISTER(M, N, CLR, CLK, G1, G2, 4D)`,
  low: 'M N G1 G2',
  start: rnd => ({ q: rnd() < 0.5 }),
  run([m, n, clr, clk], was, mem) {
    if (clr) mem.q = 0;
    else if (clk && !was[3] && !was[4] && !was[5]) mem.q = was[6];
    return m || n ? [] : [mem.q];
  },
  holds: mem => +!!mem.q,
  family: 'BUS', delay: [17, 22, 11, 16], supply: [19, 19],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls173a.pdf',
  note: 'It stores D when the clock goes up, but only while G1 and G2 are both low. M or N high makes the outputs let go; it still remembers. Here CLR works when it is high: wire it to − when you do not use it.',
});
