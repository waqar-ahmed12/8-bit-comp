defineChip({
  name: '74LS161', about: 'Counter, 4 bits',
  pins: 'CLR CLK A B C D ENP GND LOAD ENT QD QC QB QA RCO VCC',
  logic: 'QA QB QC QD RCO = COUNTER(CLR, CLK, LOAD, ENP, ENT, A, B, C, D)',
  low: 'CLR LOAD',
  start: rnd => ({ n: Math.floor(rnd() * 16) }),
  run([clr, clk, , , ent], was, mem) {
    if (!clr) mem.n = 0;
    else if (clk && !was[1]) { if (!was[2]) mem.n = asNumber(was.slice(5)); else if (was[3] && was[4]) mem.n = mem.n + 1 & 15; }
    return [...asBits(mem.n, 4), ent && mem.n === 15];
  },
  holds: mem => `${mem.n.toString(2).padStart(4, '0')}, which is ${mem.n}`,
  delay: [13, 18], supply: [18, 19],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls161a.pdf',
  note: 'It adds 1 each time the clock goes up, while ENP and ENT are high. QA counts 1, QD counts 8. With LOAD low, the clock copies A to D instead. CLR low sets it to 0 at once. RCO goes high at 15: wire it to ENT of a second counter to count further.',
});
