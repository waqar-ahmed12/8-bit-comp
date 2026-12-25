'use strict';
/* Typical wiring mistakes. "expect" and the limits in "see" were written before the first run, from the
   datasheet numbers and Ohm's law (see BENCH-PLAN.md). test-bench.js builds each circuit and compares.
   see() returns rows: [what, value found, lowest allowed, highest allowed]; true and false count as 1 and 0.
   "why" is what the question "Why isn't it working?" has to find; null where nothing is wired wrongly. */
const POWER = `supply V1 5
  wire V1+ T+3 red
  wire V1- T-3 black
  wire T+4 B+4 red
  wire T-4 B-4 black
`;
// The chip in columns 10 to 16, supplied: VCC on pin 14 (e10), GND on pin 7 (f16)
const chip = (t, more = '') => `${POWER}${t} U1 f10 ${more}
  wire a10 T+10 red
  wire j16 B-16 black
`;
// Two switches, middle legs a41 and a51. Up is 5 V, down is ground.
const SWITCHES = `switch S1 b40 off
  wire a40 T-40
  wire a42 T+42
  switch S2 b50 off
  wire a52 T+52
  wire a50 T-49
`;
module.exports = [
  { name: 'LED straight on 5 V, no resistor',
    why: /Put a resistor of 220/,
    expect: 'About 270 mA flow, nine times the limit. The LED is dead after about 0.9 seconds. Adding a resistor afterwards does not bring it back.',
    build: POWER + 'led D1 red T+9 T-9',
    see(l) { l.run(1); const mA = l.mA('D1'), t = l.until(() => l.dead('D1')); l.run(100); return [['mA', mA, 255, 280], ['seconds until dead', t, 0.5, 1.5], ['mA afterwards', l.mA('D1'), 0, 0], ['the supply survives', !l.dead('V1'), 1, 1]]; } },
  { name: 'LED the wrong way round',
    why: /\{D1\} is the wrong way round/,
    expect: 'No current, no light, no damage.',
    build: POWER + `resistor R1 220 T+9 a9
      led D1 red b11 b9
      wire a11 T-11`,
    see(l) { l.run(2000); return [['mA', l.mA('D1'), -0.01, 0.01], ['degrees', l.temp('D1'), 25, 26], ['dead', l.dead('D1'), 0, 0]]; } },
  { name: 'Both legs of the LED in one row of five',
    why: /Both legs of \{D1\} are joined/,
    expect: 'The row itself joins the two legs. The LED stays dark while about 23 mA flow through the resistor.',
    build: POWER + `resistor R1 220 T+21 a20
      led D1 red b20 c20
      wire d20 T-21`,
    see(l) { l.run(100); return [['mA through the LED', l.mA('D1'), 0, 0], ['mA through the resistor', l.mA('R1'), 21, 24]]; } },
  { name: 'Both legs of the resistor in one row of five',
    why: /Both legs of \{R1\} are joined/,
    expect: 'The resistor is bypassed and stays cold. The LED gets the full current and dies within 1.5 seconds.',
    build: POWER + `wire T+21 a20
      resistor R1 220 b20 c20
      led D1 red d20 d22
      wire a22 T-22`,
    see(l) { const t = l.until(() => l.dead('D1')); return [['seconds until dead', t, 0.5, 1.5], ['resistor degrees', l.temp('R1'), 25, 26]]; } },
  { name: 'VCC wire forgotten',
    why: /\{U1\} is not connected to the supply: join VCC/,
    expect: 'The OR gate gives nothing at all, so its output floats. With both inputs low it should give low, but the next chip reads high.',
    build: POWER + `74LS32 U1 f10
      wire j16 B-16
      wire j10 B-10
      wire j11 B-11
      74LS04 U2 f20
      wire a20 T+21
      wire j26 B-27
      wire j12 j20`,
    see(l) { l.run(10); return [['U1 output pulls (0 low, 1 high, 2 nothing)', l.part('U1').gates[0].out, 2, 2], ['volts between the chips', l.volt('U2.1A'), 1.1, 1.6], ['U2 reads high', l.part('U2').ins.find(i => i.pin === 0).h, 1, 1], ['volts at U2.1Y (should be high)', l.volt('U2.1Y'), 0, 0.3]]; } },
  { name: 'GND wire forgotten',
    why: /\{U1\} is not connected to the supply: join GND/,
    expect: 'With one input low the chip finds its ground through that input: its GND pin sits near 0.4 V and it seems to work. With all inputs high there is no way out: the GND pin rises above 3 V and the output lets go, so the LED that should light stays dark.',
    build: POWER + `74LS04 U1 f10
      wire a10 T+10
      ${SWITCHES}
      wire a41 g10
      wire j12 T+12
      wire j14 T+15
      wire b11 T+11
      wire b13 T+13
      wire b15 T+16
      led D1 red h20 h11
      resistor R1 220 j20 T+21`,
    see(l) { l.run(10); const a = [['GND pin, input low: volts', l.volt('U1.GND'), 0.3, 0.7], ['1Y high as it should be: volts', l.volt('U1.1Y'), 3, 5]]; l.flip('S1', 1); return [...a, ['GND pin, input high: volts', l.volt('U1.GND'), 3, 5], ['LED mA (should be about 12)', l.mA('D1'), -0.1, 0.1]]; } },
  { name: 'Chip plugged in the wrong way round',
    why: /\{U1\} gets its supply the wrong way round.*Turn it around/,
    expect: 'VCC and GND are swapped. About 2 A flow, all the supply can give. Smoke after 2 seconds, dead after about 2.5. The supply survives.',
    build: chip('74LS00', 'turned'),
    see(l) { l.run(1); const A = l.mA('V1') / 1000, smoke = l.until(() => l.temp('U1') > 150, 30, 20), dead = smoke + l.until(() => l.dead('U1'), 30, 20); l.run(100); return [['amperes', A, 1.7, 2.1], ['seconds until smoke', smoke, 1, 3], ['seconds until dead', dead, 1.5, 4], ['mA afterwards', l.mA('V1'), 0, 1], ['the supply survives', !l.dead('V1'), 1, 1]]; } },
  { name: 'Input of an AND gate left open',
    why: /Input 1B \(pin 2\) of \{U1\} is not connected/,
    expect: 'It usually reads high, so the output follows the other input. But noise gets in: about one short dropout per second, 3 to 60 in 20 seconds, and high for more than 95 % of the time.',
    build: chip('74LS08') + `wire j10 B+10
      resistor R1 220 j12 j22
      led D1 red i22 i24
      wire j24 B-24`,
    see(l) { l.run(1); const n = l.b.changes, full = l.mA('D1'); let q = 0; for (let k = 0; k < 200; k++) { l.run(100); q += l.mA('D1') / 200; } return [['volts at the open pin', l.volt('U1.1B'), 1.1, 1.6], ['dropouts in 20 s', (l.b.changes - n) / 2, 3, 60], ['% of the light', 100 * q / full, 95, 100]]; } },
  { name: 'Input of an OR gate left open',
    why: /Input 1B \(pin 2\) of \{U1\} is not connected/,
    expect: 'The open input reads high, so the LED is lit whatever the other input does.',
    build: chip('74LS32') + SWITCHES + `wire a41 j10
      resistor R1 220 j12 j22
      led D1 red i22 i24
      wire j24 B-24`,
    see(l) { l.run(5); const low = l.lit('D1'); l.flip('S1', 1); return [['lit with the other input low', low, 1, 1], ['lit with the other input high', l.lit('D1'), 1, 1]]; } },
  { name: 'Two outputs joined, one high and one low',
    why: /Two outputs fight/,
    expect: 'They fight. About 28 mA flow from one into the other and the wire sits near 0.85 V, which the next gate reads as low. The chip gets warm but survives.',
    build: chip('74LS04') + `wire j10 B-10
      wire j12 B+12
      wire h11 h13
      wire i13 i14`,
    see(l) { l.run(10000); return [['volts', l.volt('U1.1Y'), 0.7, 1], ['mA', l.pin('U1.2Y'), 25, 32], ['3A reads low', l.part('U1').ins.find(i => i.pin === 4).h, 0, 0], ['degrees', l.temp('U1'), 26, 60], ['dead', l.dead('U1'), 0, 0]]; } },
  { name: '74LS02 wired like the other gate chips (inputs 1 and 2, output 3)',
    why: /\{S1\} is wired to 1Y \(pin 1\) of \{U1\}/,
    expect: 'Pin 3 is an input here, so the LED on it never lights. Pin 1 is the output: with the first switch up it is forced to 5 V and swallows 50 to 70 mA.',
    build: chip('74LS02') + SWITCHES + `wire a41 j10
      wire a51 j11
      resistor R1 220 j12 j22
      led D1 red i22 i24
      wire j24 B-24`,
    see(l) { const rows = []; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { l.flip('S1', a); l.flip('S2', b); rows.push([`lit with ${a} ${b}`, l.lit('D1'), 0, 0]); } return [...rows, ['mA into pin 1', l.pin('U1.1Y'), 50, 70]]; } },
  { name: 'Pull-down resistor much too large (10 kilo-ohms)',
    why: /\{R1\} is too large/,
    expect: 'The input itself pushes current into the resistor. The pin stays near 1.1 V instead of below 0.8 V and reads high, also with the button released. With 1 kilo-ohm it is about 0.2 V and reads low.',
    build: chip('74LS04') + `button P1 f40
      wire j42 B+42
      wire j40 j10
      resistor R1 10000 i40 B-40
      74LS04 U2 f20
      wire a20 T+21
      wire j26 B-27
      resistor R2 1000 j20 B-21`,
    see(l) { l.run(10); return [['volts with 10 k', l.volt('U1.1A'), 1, 1.35], ['reads high', l.part('U1').ins[0].h, 1, 1], ['volts with 1 k', l.volt('U2.1A'), 0.15, 0.3], ['reads high with 1 k', l.part('U2').ins[0].h, 0, 0]]; } },
  { name: 'Output wired straight to ground',
    why: /wired straight to ground/,
    expect: 'The output wants to be high, but the wire holds it at 0 V. About 36 mA flow. The LED on it stays dark. The chip survives.',
    build: chip('74LS04') + `wire j10 B-10
      wire j11 B-11
      led D1 red i11 i21
      resistor R1 220 j21 B-21`,
    see(l) { l.run(10000); return [['volts', l.volt('U1.1Y'), 0, 0.01], ['mA out of the pin', -l.pin('U1.1Y'), 30, 42], ['LED lit', l.lit('D1'), 0, 0], ['dead', l.dead('U1'), 0, 0]]; } },
  { name: '+ and - rail joined by a wire',
    why: /\+ and − are joined directly.*\{W6\}/,
    expect: 'The supply gives its 2 A and the voltage falls to 0. Everything on the bench goes dark. The supply smokes after 3 to 6 seconds and is dead after 6 to 10.',
    build: POWER + `resistor R1 220 T+9 a9
      led D1 red b9 b11
      wire a11 T-11
      wire T+13 T-13`,
    see(l) { l.run(1); const A = l.mA('V1') / 1000, v = l.volt('V1.1') - l.volt('V1.2'), smoke = l.until(() => l.temp('V1') > 110), dead = smoke + l.until(() => l.dead('V1')); return [['amperes', A, 1.9, 2.2], ['volts', v, 0, 0.05], ['LED lit', l.lit('D1'), 0, 0], ['seconds until smoke', smoke, 3, 6], ['seconds until dead', dead, 6, 10]]; } },
  { name: 'LED on a gate output without a resistor',
    why: /has to give/,
    expect: 'The output itself limits the current to about 17 mA, so the LED lights and nothing breaks. But it drags the high level down to about 2 V, just where the datasheet stops promising that other gates read it as high.',
    build: chip('74LS04') + `wire j10 B-10
      led D1 red j11 j21
      wire i21 B-21`,
    see(l) { l.run(10000); return [['mA', l.mA('D1'), 14, 20], ['volts at the output', l.volt('U1.1Y'), 1.85, 2.1], ['dead', l.dead('D1') || l.dead('U1'), 0, 0]]; } },
  { name: 'Ground taken from a rail that is not connected to the supply',
    why: /lower − rail of \{B1\}/,
    expect: 'The lower rails have no supply. The chip finds no ground, its GND pin floats above 3 V, and the LED that should light stays dark.',
    found: 'Not quite as expected. The working current of the chip finds a way out through its output and the LED. So the GND pin stays near 2.5 V, too little for the chip to work, and the LED glows weakly at about 1.3 mA instead of 8.',
    build: `supply V1 5
      wire V1+ T+3
      wire V1- T-3
      74LS08 U1 f10
      wire a10 T+10
      wire j16 B-16
      wire j10 T+11
      wire j11 T+12
      led D1 red j12 j21
      resistor R1 220 i21 T-21`,
    see(l) { l.run(10); return [['GND pin: volts', l.volt('U1.GND'), 2, 3], ['mA through the LED', l.mA('D1'), 0.5, 2.5], ['the chip works', l.part('U1').live, 0, 0]]; } },
  { name: 'One output drives 40 inputs (the datasheet promises 20)',
    why: /only up to 8 mA/,
    expect: 'Each input pushes about 0.2 mA into the low output, 8 to 9 mA together, more than the 8 mA allowed. The low level rises to about 0.36 V. It still works.',
    build: chip('74LS04') + 'wire j10 B+10\n' + many(5),
    see(l) { l.run(1); return [['volts', l.volt('U1.1Y'), 0.3, 0.5], ['mA', l.pin('U1.1Y'), 8, 9.5], ['inputs that read it wrongly', l.b.inputs.filter(q => q.part.id !== 'U1' && q.h).length, 0, 0]]; } },
  { name: 'One output drives 240 inputs',
    why: /only up to 8 mA/,
    expect: 'About 40 mA flow into the output and its low level rises above 1 V. Most inputs now read high although the output pulls down.',
    found: 'The level is 1.1 V, right at the switching point, which differs a little from chip to chip. So 104 of 240 inputs read high, not most of them.',
    build: chip('74LS04') + 'wire j10 B+10\n' + many(30),
    see(l) { l.run(1); return [['volts', l.volt('U1.1Y'), 1, 1.35], ['mA', l.pin('U1.1Y'), 33, 50], ['inputs that read it wrongly, of 240', l.b.inputs.filter(q => q.part.id !== 'U1' && q.h).length, 60, 180]]; } },
  { name: 'Input wire one hole too far, on the output pin',
    why: /\{S2\} is wired to 1Y \(pin 3\) of \{U1\}/,
    expect: 'One wrong line in the truth table: with A high and B low the LED is dark, because switch B holds the output at ground. The other three are right.',
    build: chip('74LS32') + SWITCHES + `wire a41 j10
      wire a51 j12
      resistor R1 220 i12 i22
      led D1 red h22 h24
      wire j24 B-24`,
    see(l) { const rows = []; for (const [a, b, want] of [[0, 0, 0], [1, 0, 0], [0, 1, 1], [1, 1, 1]]) { l.flip('S1', a); l.flip('S2', b); rows.push([`A ${a} B ${b}: lit (OR would give ${a | b})`, l.lit('D1'), want, want]); } return rows; } },
  { name: 'SR latch: both buttons released together',
    why: null,
    expect: 'While both are pressed, both outputs are low, which is no valid state. After letting go together the latch falls to either side by chance: over 60 tries each side wins at least 10 times.',
    tries: 60,
    build: chip('74LS02') + `wire g10 g15
      wire h13 h11
      button P1 f40
      wire j42 B+42
      wire j40 j12
      resistor R1 1000 i40 B-40
      button P2 f50
      wire j52 B+52
      wire j50 j14
      resistor R2 1000 i50 B-49`,
    see(l, all) { l.b.flip('P1', 1); l.b.flip('P2', 1); l.run(20); const both = l.volt('U1.1Y') < 0.8 && l.volt('U1.2Y') < 0.8; l.b.flip('P1', 0); l.b.flip('P2', 0); l.run(20); all.push(l.volt('U1.1Y') > 2); const n = all.filter(Boolean).length; return [['both outputs low while pressed', both, 1, 1], ['outputs opposite afterwards', (l.volt('U1.1Y') > 2) !== (l.volt('U1.2Y') > 2), 1, 1], ...(all.length === 60 ? [['times the first side won, of 60', n, 10, 50]] : [])]; } },
  { name: '74LS32 in place of the 74LS86 in a half adder (same pins)',
    why: null,
    expect: 'Only 1 + 1 is wrong: the sum light is on as well, so it shows 3 instead of 2.',
    build: half('74LS32'),
    see(l) { return [[0, 0, 0], [1, 0, 1], [0, 1, 1], [1, 1, 3]].map(([a, b, want]) => { l.flip('S1', a); l.flip('S2', b); return [`${a} + ${b}`, l.lit('D1') + 2 * l.lit('D2'), want, want]; }); } },
  { name: 'Carry wire missing in a 2-bit adder',
    why: /Input 3B \(pin 10\) of \{U1\} is not connected/,
    expect: 'The open carry input reads high, as if a 1 were carried. All sums are 2 too large, except the four where a 1 really is carried: 12 of 16 are wrong.',
    build: adder(false),
    see(l) { let wrong = 0, by2 = 0; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { sum(l, a, b); const got = read(l); if (got !== a + b) wrong++; if (got === a + b + 2) by2++; } return [['wrong sums of 16', wrong, 12, 12], ['of these exactly 2 too large', by2, 12, 12]]; } },
  { name: '12 V instead of 5 V',
    why: /\{U1\} gets 12\.0 V/,
    expect: 'Above 7 V the chip conducts far too much: nearly 1 A. It is dead after 1 to 4 seconds.',
    build: chip('74LS00').replace('V1 5', 'V1 12'),
    see(l) { l.run(1); const A = l.mA('V1') / 1000, t = l.until(() => l.dead('U1'), 30, 20); return [['amperes', A, 0.6, 1.3], ['seconds until dead', t, 1, 4]]; } },
  { name: 'Button turned by a quarter',
    why: /\{P1\} joins all the time/,
    expect: 'Now two legs that the button should join sit in the same row of five, so they are always joined. The LED is on without pressing, and pressing changes nothing.',
    build: POWER + `button P1 a30 quarter
      wire T+30 b30
      resistor R1 220 d33 d36
      led D1 red e36 e38
      wire a38 T-39`,
    see(l) { l.run(10); const before = l.mA('D1'); l.flip('P1', 1); return [['mA without pressing', before, 11, 16], ['mA while pressed', l.mA('D1'), 11, 16]]; } },
  { name: 'Counting on a button to switch once',
    why: null,
    expect: 'The contact bounces. Every single press gives 3 to 9 changes at the output of the next gate, all within 6.2 milliseconds.',
    build: chip('74LS04') + `button P1 f40
      wire j42 B+42
      wire j40 j10
      resistor R1 1000 i40 B-40`,
    see(l) { let least = 1e9, most = 0, long = 0; l.run(20); for (let k = 0; k < 20; k++) { const from = l.b.t; let n = 0, last = from, out = l.part('U1').gates[0].out; l.b.flip('P1', 1); while (l.b.queue.top < from + 2e7) { l.b.tick(); if (l.part('U1').gates[0].out !== out) { out = l.part('U1').gates[0].out; n++; last = l.b.t; } } l.b.run(2e7); least = Math.min(least, n); most = Math.max(most, n); long = Math.max(long, last - from); l.flip('P1', 0, 40); } return [['fewest changes per press', least, 3, 9], ['most changes per press', most, 3, 9], ['longest bouncing, ms', long / 1e6, 0.5, 6.21]]; } },
  { name: 'Resistor far too small (22 ohm across 5 V)',
    why: /\{R1\}.*1\.1 W/,
    expect: 'It turns more than 1 W into heat, four times what it can take. Smoke after 3 to 6 seconds, dead after 7 to 13. A 47 ohm resistor gets very hot but survives.',
    build: POWER + `resistor R1 22 T+9 T-9
      resistor R2 47 T+15 T-15`,
    see(l) { l.run(1); const mA = l.mA('R1'), smoke = l.until(() => l.temp('R1') > 250), dead = smoke + l.until(() => l.dead('R1')); l.run(20000); return [['mA', mA, 220, 230], ['seconds until smoke', smoke, 3, 6], ['seconds until dead', dead, 7, 13], ['47 ohm: degrees', l.temp('R2'), 150, 249], ['47 ohm: dead', l.dead('R2'), 0, 0]]; } },
  { name: 'Three inverters in a ring',
    why: /leads back to its own input/,
    expect: 'It never comes to rest: about 17.5 million swings per second, 14 to 21. An LED on it looks steadily lit, with roughly half the light.',
    build: chip('74LS04') + `wire g11 g12
      wire g13 g14
      wire i15 i10
      led D1 red h15 h22
      resistor R1 220 j22 B-22`,
    see(l) { l.run(0.001); const n = l.b.changes, t = l.b.t; l.run(0.05); return [['million swings per second', (l.b.changes - n) / 6 / (l.b.t - t) * 1000, 14, 21], ['mA through the LED, average', l.mA('D1'), 2, 4]]; } },
  { name: 'Chip not across the gap: both rows of pins in one half',
    why: /\{U1\} does not sit across the gap/,
    expect: 'Opposite pins share a row of five, so pin 1 is joined with VCC on pin 14. Setting its switch to ground shorts the supply: about 2 A, and less than half a volt is left.',
    build: POWER + `74LS08 U1 e10
      wire a10 T+10
      wire a16 T-16
      ${SWITCHES}
      wire a41 c10`,
    see(l) { l.run(5); return [['amperes', l.mA('V1') / 1000, 1.9, 2.2], ['volts left', l.volt('U1.VCC'), 0, 0.5]]; } },
  { name: 'Switch with its low side left open',
    why: /left leg of \{S1\} is not connected/,
    expect: 'Down, the switch connects to nothing. The open input reads high, so the switch does nothing at all: high in both positions.',
    build: chip('74LS04') + `switch S1 b40 off
      wire a42 T+42
      wire a41 j10`,
    see(l) { l.run(5); const q = l.part('U1').ins[0], down = q.h; l.flip('S1', 1); return [['reads high, switch down', down, 1, 1], ['reads high, switch up', q.h, 1, 1]]; } },
];

/* ---------- Bigger circuits used above ---------- */
// n chips with all eight inputs joined to U1 pin 2, on boards of their own
function many(n) {
  let out = '', last = 'j11';
  for (let k = 0; k < n; k++) {
    const b = 'B' + (2 + (k >> 2)), c = 5 + 14 * (k % 4), p = i => `${b}.${i < 7 ? 'g' + (c + i) : 'd' + (c + 13 - i)}`;
    if (k % 4 === 0) out += `board ${b} 0 ${21 * (1 + (k >> 2))}\nwire ${b === 'B2' ? 'B+5' : `B${1 + (k >> 2)}.B+5`} ${b}.T+5\nwire ${b === 'B2' ? 'B-5' : `B${1 + (k >> 2)}.B-5`} ${b}.T-5\nwire ${b}.T+61 ${b}.B+61\nwire ${b}.T-61 ${b}.B-61\n`;
    out += `74LS08 U${k + 2} ${b}.f${c}\nwire ${b}.a${c} ${b}.T+${[6, 19, 33, 47][k % 4]}\nwire ${b}.j${c + 6} ${b}.B-${[11, 25, 39, 53][k % 4]}\n`;
    // inputs are pins 1 2 4 5 9 10 12 13, chained hole by hole
    const ins = [0, 1, 3, 4, 8, 9, 11, 12].map(p);
    out += `wire ${last} ${ins[0]}\n` + ins.slice(1).map((q, i) => `wire ${ins[i].replace(/\.(g|d)/, (_, r) => r === 'g' ? '.h' : '.c')} ${q}\n`).join('');
    last = ins[7].replace('.d', '.b');
  }
  return out;
}
// Half adder: sum from the first chip, carry from a 74LS08. D1 sum, D2 carry.
function half(sum) {
  return chip(sum) + SWITCHES + `74LS08 U2 f24
    wire a24 T+24
    wire j30 B-30
    wire a41 j10
    wire a51 j11
    wire i10 i24
    wire i11 i25
    resistor R1 220 j12 j18
    led D1 red i18 i19
    wire j19 B-19
    resistor R2 220 j26 j33
    led D2 red i33 i34
    wire j34 B-34`;
}
// Two bits: U1 74LS86, U2 74LS08, U3 74LS32. Switches: S1 a0, S2 b0, S3 a1, S4 b1. Lights: D1 1, D2 2, D3 4.
function adder(carry) {
  return `supply V1 5
    wire V1+ T+3
    wire V1- T-3
    wire T+4 B+4
    wire T-4 B-4
    74LS86 U1 f6
    wire a6 T+6
    wire j12 B-12
    74LS08 U2 f15
    wire a15 T+15
    wire j21 B-21
    74LS32 U3 f24
    wire a24 T+24
    wire j30 B-30
    switch S1 b34 off
    wire a34 T-34
    wire a36 T+36
    switch S2 b39 off
    wire a39 T-39
    wire a41 T+41
    switch S3 b45 off
    wire a45 T-45
    wire a47 T+47
    switch S4 b51 off
    wire a51 T-51
    wire a53 T+53
    wire c35 j6
    wire c40 j7
    wire i6 i15
    wire i7 i16
    wire c46 j9
    wire c52 j10
    wire i9 i18
    wire i10 i19
    wire h11 b11
    wire c11 c17
    wire c10 c16
    ${carry ? 'wire h17 b10' : ''}
    wire h20 h24
    wire b18 h25
    resistor R1 220 j8 j56
    led D1 red i56 i57
    wire j57 B-57
    resistor R2 220 b12 h58
    led D2 red i58 i59
    wire j59 B-59
    resistor R3 220 j26 j60
    led D3 red i60 i61
    wire j61 B-61`;
}
function sum(l, a, b) { [['S1', a & 1], ['S2', b & 1], ['S3', a >> 1], ['S4', b >> 1]].forEach(([s, v]) => l.b.flip(s, v)); l.run(20); l.run(1); }
function read(l) { return l.lit('D1') + 2 * l.lit('D2') + 4 * l.lit('D3'); }
module.exports.adder = adder; module.exports.sum = sum; module.exports.read = read; module.exports.half = half; module.exports.chip = chip; module.exports.POWER = POWER; module.exports.SWITCHES = SWITCHES;
