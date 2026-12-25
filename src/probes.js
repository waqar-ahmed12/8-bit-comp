'use strict';
/* probes.js: the logic probe and its improvements as real circuits, and the box with points to try them on. No drawing here.
   Every version is a breadboard circuit, written as in bench-help.js. As a part it has terminals outside: + and - for the supply, and its tip.
   Lamps pull their current from +5 V into an output, because a 74LS output may take 8 mA but promises only 0.4 mA when it gives. */
const BenchProbes = (H => {
/* The original idea. Red wire: tip, resistor, red LED, ground. Green wire: 5 V, resistor, green LED, tip. */
const v1 = `board B1 0 0 30
  resistor R1 330 c4 c9
  led D1 red d9 d12
  wire a12 T-12 black
  resistor R2 330 a15 T+15
  led D2 green c15 c18`;
/* Both wires joined into one tip */
const v2 = v1 + `
  wire b18 b4 blue`;
/* A 74LS04 between the tip and the lights. Its first gate goes low when the tip is high, its second gate when the tip is low. */
const v3 = `board B1 0 0 30
  wire T+3 B+3 red
  wire T-4 B-4 black
  74LS04 U1 f6
  wire a6 T+6 red
  wire j12 B-12 black
  wire g7 g8 green
  resistor R1 330 j17 B+17
  led D1 red i17 i20
  wire h20 h7 orange
  resistor R2 330 j24 B+24
  led D2 green i24 i27
  wire g27 g9 green
  wire j10 B-10 black
  wire a11 T-11 black
  wire a9 T-9 black
  wire a7 T-8 black`;
/* Four comparators and two reference voltages, 0.8 V and 2.0 V. An output that lets go leaves the current to its lamp. */
const v4 = `board B1 0 0 30
  wire T+30 B+30 red
  wire T-29 B-29 black
  LM339 U1 f14
  wire j16 B+16 red
  wire a16 T-16 black
  resistor R1 10000 a28 T+28
  resistor R2 3900 b24 b28
  resistor R3 2700 a24 T-24
  wire e24 f24 orange
  wire e28 f28 yellow
  wire e22 f22 blue
  wire a20 a22 blue
  wire b17 b20 blue
  wire g18 g19 blue
  wire h19 h22 blue
  wire c24 c18 orange
  wire g24 g20 orange
  wire d28 d19 yellow
  wire i28 i17 yellow
  resistor R4 1000 j15 B+15
  wire h15 h11 red
  led D1 red i11 i8
  wire j8 B-8 black
  resistor R5 1000 j14 B+14
  wire g14 g6 green
  led D2 green i6 i3
  wire j3 B-3 black
  wire d14 d15 white
  resistor R6 1000 a15 T+15
  wire c14 c11 white
  led D3 yellow b11 b8
  wire a8 T-8 black`;
/* The nudge. U2 swings about 140 times per second and pulls the tip gently up and down (R7, R8, R9). U3 compares: does the tip follow?
   Whenever it does not, U2 empties C2. If it follows for long enough, C2 fills up: nothing holds the wire. U4 lights the other lamps only while something does. */
const five = boards => `board B1 0 0 63
  board B2 0 21 ${boards}
  wire T+3 B+3 red
  wire T-4 B-4 black
  wire B+4 B2.T+4 red
  wire B-5 B2.T-5 black
  wire B2.T+3 B2.B+3 red
  wire B2.T-6 B2.B-6 black
  LM339 U1 f5
  wire j7 B+7 red
  wire a7 T-7 black
  resistor R1 10000 a17 T+17
  resistor R2 3900 j13 j17
  resistor R3 2700 a13 T-13
  wire e13 f13 orange
  wire e17 f17 yellow
  wire e19 f19 blue
  wire a8 a11 blue
  wire b11 b19 blue
  wire g9 g10 blue
  wire h10 h19 blue
  wire c13 c9 orange
  wire g13 g11 orange
  wire d17 d10 yellow
  wire i17 i8 yellow
  resistor R4 4700 j6 B+6
  resistor R5 4700 j5 B+5
  wire d5 d6 white
  resistor R6 4700 a6 T+6
  resistor R7 120000 c19 c23
  resistor R8 150000 a19 T+19
  resistor R9 180000 j19 B-19
  LM339 U2 f27
  wire j29 B+29 red
  wire a29 T-29 black
  wire b28 b23 gray
  resistor R10 4700 a28 T+28
  resistor R11 100000 a30 T+30
  wire b30 b35 white
  resistor R12 100000 a35 T-35
  wire d28 d39 gray
  resistor R13 100000 e35 e39
  resistor R14 47000 c28 c31
  cap C1 0.1 a31 T-31
  resistor R15 1000 d24 d27
  cap C2 0.1 a24 T-24
  wire e24 f24 white
  resistor R16 220000 j24 B+24
  wire h24 h32 white
  wire g17 g33 yellow
  wire j33 a32 yellow
  resistor R17 4700 j27 B+27
  74LS86 U3 f43
  wire a43 T+43 red
  wire j49 B-49 black
  wire b39 b44 gray
  wire i6 d45 red
  wire c46 c33 white
  wire b47 b48 black
  wire a47 T-47 black
  wire i46 i47 black
  wire j46 B-46 black
  74LS00 U4 B2.f9
  wire B2.a9 B2.T+9 red
  wire B2.j15 B2.B-15 black
  wire i5 B2.a11 green
  wire h6 B2.a14 red
  wire c5 B2.g9 yellow
  wire i27 B2.a13 blue
  wire B2.b13 B2.b10 blue
  wire B2.c10 B2.g10 blue
  wire B2.i12 B2.i13 black
  wire B2.j12 B2.B-12 black
  wire B2.c15 B2.c18 red
  led D1 red B2.b21 B2.b18
  resistor R18 330 B2.a21 B2.T+21
  wire B2.d12 B2.d24 green
  led D2 green B2.b27 B2.b24
  resistor R19 330 B2.a27 B2.T+27
  wire B2.g11 B2.g18 yellow
  led D3 yellow B2.i21 B2.i18
  resistor R20 330 B2.j21 B2.B+21
  wire B2.h10 B2.h24 blue
  led D4 blue B2.i27 B2.i24
  resistor R21 680 B2.j27 B2.B+27`;
const v5 = five(30) + `
  wire i43 i44 black
  wire j43 B-43 black
  wire i30 i31 black
  wire j30 B-30 black`;
/* The fast ear. U6 and a spare gate of U3 turn every change at the tip into a low pulse of about 30 ns. U5 are two latches that catch it:
   one is cleared by U2 after 0.2 s, the other only by the button. */
const v6 = five(63) + `
  74LS04 U6 f53
  wire a53 T+53 red
  wire j59 B-59 black
  wire i19 i53 blue
  wire g54 g55 white
  wire h54 h43 white
  wire g56 g57 white
  wire h58 c58 white
  wire c59 i44 gray
  wire b54 b56 black
  wire a54 T-54 black
  74LS00 U5 B2.f39
  wire B2.a39 B2.T+39 red
  wire B2.j45 B2.B-45 black
  wire j45 B2.a44 orange
  wire i45 B2.h39 orange
  wire B2.d42 B2.d43 white
  wire B2.c45 B2.c41 gray
  wire B2.b41 B2.b35 gray
  resistor R22 2200000 B2.c31 B2.c35
  diode D7 B2.d31 B2.d35
  cap C3 0.1 B2.a31 B2.T-31
  wire B2.b31 j30 white
  wire i31 i33 yellow
  wire i28 B2.a40 green
  resistor R23 4700 j28 B+28
  wire B2.b42 B2.b54 white
  led D5 white B2.c57 B2.c54
  resistor R24 330 B2.a57 B2.T+57
  wire B2.g41 B2.g42 gray
  wire B2.h40 B2.h44 white
  resistor R25 4700 B2.j43 B2.B+43
  wire B2.g43 B2.g47 orange
  button P1 B2.f47
  wire B2.j49 B2.B-49 black
  wire B2.i44 B2.i54 white
  led D6 white B2.h57 B2.h54
  resistor R26 330 B2.j57 B2.B+57`;

/* Points to try a probe on. Each one is a real circuit inside.
   U1: a high output, a low output, two outputs that fight, and an input left open. RV1: any voltage. K1 to K3: clocks.
   U2 and U3 turn each start of K3 into one pulse, as long as three gate delays. U4: a latch, its inputs held low by 1 kilo-ohm. */
const points = `board B1 0 0 63
  wire T+3 B+3 red
  wire T-4 B-4 black
  74LS04 U1 f5
  wire a5 T+5 red
  wire j11 B-11 black
  wire j5 B-5 black
  wire j7 B+7 red
  wire j9 B-9 black
  wire a10 T+10 red
  wire i10 b11 orange
  wire a6 T-6 black
  pot RV1 1000 b13 0.3
  wire a13 T-13 black
  wire a15 T+15 red
  CLOCK K1 b19 2
  wire a19 T+19 red
  wire a21 T-21 black
  CLOCK K2 g19 10000
  wire j19 B+19 red
  wire j21 B-21 black
  CLOCK K3 b25 1
  wire a25 T+25 red
  wire a27 T-27 black
  74LS04 U2 f31
  wire a31 T+31 red
  wire j37 B-37 black
  wire c26 g31 gray
  wire g32 g33 white
  wire g34 g35 white
  wire b32 b34 black
  wire a34 T-34 black
  wire c34 c36 black
  74LS08 U3 f39
  wire a39 T+39 red
  wire j45 B-45 black
  wire h31 h39 gray
  wire i36 i40 white
  wire i42 i43 black
  wire j42 B-42 black
  wire a40 T-40 black
  wire b40 b41 black
  wire c41 c43 black
  wire b43 b44 black
  74LS02 U4 f47
  wire a47 T+47 red
  wire j53 B-53 black
  wire g47 g52 yellow
  wire h50 h48 yellow
  resistor R1 1000 j49 B-49
  resistor R2 1000 j51 B-51
  wire b49 b50 black
  wire a49 T-49 black
  wire b52 b53 black
  wire a52 T-52 black
  wire i47 i55 yellow
  led D1 red h58 h55
  resistor R3 330 j58 B+58
  button P1 f59
  wire c59 i51 blue
  wire j61 B+61 red`;

/* ---------- As parts ----------
   short: printed on the case; title: where. post: name, x and y outside, the hole inside. lamp: the LED inside, x and y on the case, its letter and word. key: a button inside. knob: a potentiometer inside.
   All probes have their terminals in the same places, so one can be exchanged for the next. */
const ROW = { a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'T+': 0, 'T-': 1, 'B+': 18, 'B-': 19 };
const post = (name, x, y, hole) => { const [, row, col] = hole.match(/^(\D+)(\d+)$/); return [name, x, y, col - 1, ROW[row]]; };
const lamps = 'D1 H HIGH, D2 L LOW, D3 N NOT VALID, D4 F FLOATING, D5 P PULSE, D6 M MEMORY'.split(', ').map((l, i) => { const [, id, letter, word] = l.match(/^(\w+) (\w) (.+)$/); return [id, 3.2 + 1.9 * i, 0.7, letter, word]; });
const add = (name, text, more) => defineModule({ name, items: H.parse(text), size: [16, 2], ...more });
add('Probe1', v1, { short: 'Probe 1', about: 'Your probe: two test wires', posts: [post('+', 0, 0, 'T+2'), post('-', 0, 2, 'T-2'), post('RED', 16, 0, 'b4'), post('GREEN', 16, 2, 'b18')], lamps: [['D1', 4, 0, 'H', 'HIGH'], ['D2', 4, 2, 'L', 'LOW']] });
const one = (hole, plus = 'T+2', minus = 'T-2') => [post('+', 0, 0, plus), post('-', 0, 2, minus), post('TIP', 16, 1, hole)];
add('Probe2', v2, { short: 'Probe 2', about: 'Your probe with one tip', posts: one('a4'), lamps: lamps.slice(0, 2) });
add('Probe3', v3, { short: 'Probe 3', about: 'Probe with a buffer', posts: one('h6'), lamps: lamps.slice(0, 2) });
add('Probe4', v4, { short: 'Probe 4', about: 'Probe with proper levels', posts: one('j22'), lamps: lamps.slice(0, 3) });
add('Probe5', v5, { short: 'Probe 5', about: 'Probe that knows a floating wire', posts: one('d19', 'T+5', 'T-6'), lamps: lamps.slice(0, 4) });
add('Probe6', v6, { short: 'Probe 6', about: 'Probe that catches pulses', posts: one('d19', 'T+5', 'T-6'), lamps, keys: [['P1', 13, 2.55, 'Clear']] });
add('TestPoints', points, { short: 'Test points', about: 'Points to try a probe on', size: [24, 10], title: [20.7, 10],
  posts: [post('+', 0, 0, 'T+61'), post('-', 0, 2, 'T-61'),
    post('HIGH', 5, 2, 'i6'), post('LOW', 11, 2, 'i8'), post('FLOATING', 17, 2, 'b8'), post('BETWEEN', 23, 2, 'c14'),
    post('CONFLICT', 5, 6, 'c11'), post('SLOW CLOCK', 11, 6, 'c20'), post('FAST CLOCK', 17, 6, 'i20'), post('PULSE', 23, 6, 'i41'), post('LATCH', 5, 10, 'i49')],
  lamps: [['D1', 9, 10, 'Q', 'the latch']], keys: [['P1', 12.7, 10, 'Reset']], knobs: [['RV1', 23, 4]] });
return { TEXT: { Probe1: v1, Probe2: v2, Probe3: v3, Probe4: v4, Probe5: v5, Probe6: v6, TestPoints: points } };
})(BenchHelp);
if (typeof module !== 'undefined') module.exports = BenchProbes;
