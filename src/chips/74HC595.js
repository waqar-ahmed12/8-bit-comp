defineChip({
  name: '74HC595', about: 'Shift register, 8 bits, with an output register',
  pins: "QB QC QD QE QF QG QH GND QH' SRCLR SRCLK RCLK OE SER QA VCC",
  logic: "QH' QA QB QC QD QE QF QG QH = SHIFTER(OE, SRCLR, SRCLK, RCLK, SER)",
  low: 'OE SRCLR',
  start: rnd => ({ row: Math.floor(rnd() * 256), out: Math.floor(rnd() * 256) }),
  run([off, clr, clk, latch], was, mem) {
    const before = mem.row;                                                      // with both clocks joined, the outputs stay one step behind
    if (!clr) mem.row = 0; else if (clk && !was[2]) mem.row = (mem.row << 1 | was[4]) & 255;
    if (latch && !was[3]) mem.out = before;
    return [mem.row >> 7, ...off ? [] : asBits(mem.out, 8)];
  },
  holds: mem => `${mem.row.toString(2).padStart(8, '0')} in the shift register and ${mem.out.toString(2).padStart(8, '0')} in the output register, H first and A last`,
  family: 'HC', levels: ['VCC', 0.5], delay: [17, 17, 23, 15], supply: [0.01, 0.01], least: 2, most: 6,
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74hc595.pdf',
  note: "Each time SRCLK goes up, the bit at SER moves into A and all others move on by one. When RCLK goes up, the outputs show the row. QH' feeds the next 595. This is a CMOS chip: its inputs switch at half the supply, and an open one is neither high nor low. Ben Eater uses two of them in his EEPROM programmer, not in the computer itself.",
});
