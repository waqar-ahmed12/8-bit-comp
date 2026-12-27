defineChip({
  name: '74LS138', about: 'Decoder, 3 bits to 8 outputs',
  pins: 'A B C G2A G2B G1 Y7 GND Y6 Y5 Y4 Y3 Y2 Y1 Y0 VCC',
  logic: 'Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7 = DECODER(G1, G2A, G2B, A, B, C)',
  low: 'G2A G2B Y0 Y1 Y2 Y3 Y4 Y5 Y6 Y7',
  run([on, off, off2, ...abc]) {
    const n = on && !off && !off2 ? asNumber(abc) : -1;
    return [0, 1, 2, 3, 4, 5, 6, 7].map(k => k !== n);
  },
  delay: [21, 20], supply: [6.3, 6.3],
  sheet: 'https://www.ti.com/lit/ds/symlink/sn74ls138.pdf',
  note: 'A, B and C are a number, A counts 1. The output with that number goes low, all others stay high. It works only while G1 is high and G2A and G2B are low.',
});
