defineChip({
  name: '74LS76', about: 'Two JK flip-flops with preset and clear',
  pins: '1CLK 1PRE 1CLR 1J VCC 2CLK 2PRE 2CLR 2J 2Q̄ 2Q 2K GND 1Q̄ 1Q 1K',
  logic: `1Q 1Q̄ = FLIPFLOP(1PRE, 1CLR, 1CLK, 1J, 1K)
          2Q 2Q̄ = FLIPFLOP(2PRE, 2CLR, 2CLK, 2J, 2K)`,
  low: '1PRE 1CLR 2PRE 2CLR',
  start: rnd => ({ q: rnd() < 0.5 }),
  run([pre, clr, clk], was, mem) {
    if (!pre || !clr) mem.q = !pre;
    else if (!clk && was[2]) mem.q = mem.q ? !was[4] : was[3];
    return [mem.q || !pre, !mem.q || !clr];
  },
  holds: mem => +!!mem.q,
  delay: [15, 15], supply: [4, 4],
  sheet: 'https://www.ti.com/lit/gpn/sn5476',
  note: 'It changes when the clock goes down. J high sets it, K high clears it, both high turn it round each time, both low keep it. PRE low sets it and CLR low clears it at once, without a clock. The supply pins are not in the corners: VCC is pin 5 and GND is pin 13.',
});
