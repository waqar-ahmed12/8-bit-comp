defineChip({
  name: '74LS189', about: 'Memory (RAM): 16 words of 4 bits',
  pins: 'A0 CS WE D0 O0 D1 O1 GND O2 D2 O3 D3 A3 A2 A1 VCC',
  logic: 'O0 O1 O2 O3 = MEMORY(CS, WE, A0, A1, A2, A3, D0, D1, D2, D3)',
  low: 'CS WE O0 O1 O2 O3',
  start: rnd => ({ words: Array.from({ length: 16 }, () => Math.floor(rnd() * 16)) }),
  run([cs, we, ...more], was, mem) {
    const a = asNumber(more.slice(0, 4));
    if (!cs && !we) mem.words[a] = asNumber(more.slice(4));
    return cs || !we ? [] : asBits(~mem.words[a], 4);
  },
  holds: (mem, levels) => { const a = asNumber(levels.slice(2, 6)); return `${mem.words[a].toString(2).padStart(4, '0')} in word ${a}, the one that A3 to A0 choose`; },
  family: 'BUS', load: 1.5, delay: [18.5, 13.5, 5, 7.5], supply: [37, 37],
  sheet: 'https://eater.net/datasheets/74189.pdf',
  note: 'The outputs show the stored bits upside down: a stored 1 comes out low. Four NOT gates turn them back. CS and WE low write, and the outputs let go meanwhile. CS low and WE high read. Without supply it forgets everything, and it starts with random bits. Ben Eater writes 74189; the times here are those of the 74F189 in his datasheet.',
});
