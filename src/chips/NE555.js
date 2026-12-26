defineChip({
  name: 'NE555', about: 'Timer',
  pins: 'GND TRIG OUT RESET CONT THRES DISCH VCC',
  logic: `OUT = TIMER(THRES, TRIG, RESET)
          DISCH = DRAIN(THRES, TRIG, RESET)`,
  levels: { THRES: ['CONT', 1], TRIG: ['CONT', 0.5], RESET: 0.7 },
  inside: [['VCC', 'CONT', 5000], ['CONT', 'GND', 10000]],
  family: 'NE555', load: 1.7, delay: [100, 100], supply: [1.7, 2.7], least: 4.5, most: 16,
  sheet: 'https://www.ti.com/lit/ds/symlink/ne555.pdf',
  note: 'Below 1/3 of the supply, TRIG switches OUT on. Above 2/3, THRES switches it off. In between, the chip keeps what it did last. DISCH pulls low while OUT is low, to empty the timing capacitor. Wire RESET to + when you do not use it.',
});
