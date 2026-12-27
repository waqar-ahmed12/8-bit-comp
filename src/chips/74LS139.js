defineChip({
  name: '74LS139', about: 'Two decoders, 2 bits to 4 outputs',
  pins: '1G 1A 1B 1Y0 1Y1 1Y2 1Y3 GND 2Y3 2Y2 2Y1 2Y0 2B 2A 2G VCC',
  logic: `1Y0 1Y1 1Y2 1Y3 = DECODER(1G, 1A, 1B)
          2Y0 2Y1 2Y2 2Y3 = DECODER(2G, 2A, 2B)`,
  low: '1G 1Y0 1Y1 1Y2 1Y3 2G 2Y0 2Y1 2Y2 2Y3',
  run: ([off, ...ab]) => [0, 1, 2, 3].map(k => off || k !== asNumber(ab)),
  delay: [18, 25], supply: [6.8, 6.8],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls139a.pdf',
  note: 'A and B are a number, A counts 1. The output with that number goes low, the other three stay high. G high switches a decoder off: all four outputs are high.',
});
