defineChip({
  name: '74LS107', about: 'Two JK flip-flops with clear',
  pins: '1J 1Q̄ 1Q 1K 2Q 2Q̄ GND 2J 2CLK 2CLR 2K 1CLK 1CLR VCC',
  logic: `1Q 1Q̄ = FLIPFLOP(1CLR, 1CLK, 1J, 1K)
          2Q 2Q̄ = FLIPFLOP(2CLR, 2CLK, 2J, 2K)`,
  low: '1CLR 2CLR',
  start: rnd => ({ q: rnd() < 0.5 }),
  run([clr, clk], was, mem) {
    if (!clr) mem.q = 0;
    else if (!clk && was[1]) mem.q = mem.q ? !was[3] : was[2];
    return [mem.q, !mem.q];
  },
  holds: mem => +!!mem.q,
  delay: [15, 15], supply: [4, 4],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls107a.pdf',
  note: 'It changes when the clock goes down. J high sets it, K high clears it, both high turn it round each time, both low keep it. CLR low clears it at once. Ben Eater\'s kits use it in place of the 74LS76, which has other pins.',
});
