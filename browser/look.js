// Opens the bench and the probe workshop as a laptop, as a phone and in dark mode. Pictures go to the temporary folder "bench-shots".
const { hands } = require('./hand.js');
(async () => {
  for (const [name, o] of [['laptop', {}], ['phone', { phone: true, w: 375, h: 760 }], ['dark', { theme: 'dark' }]]) {
    const { p, btn, F, msg } = await hands(o);
    await p.shot(F(name + '-1.png'));
    await btn('Probe workshop'); await btn('Part 1.'); await btn('Build it on the bench'); await p.sleep(400); await btn('low', '#bp-probe', 1); await p.sleep(900); await p.shot(F(name + '-2.png')); const said = await msg();
    await btn('Version 6'); await btn('Put it on the bench'); await btn('fast clock', '#bp-probe'); await p.sleep(1200); await p.shot(F(name + '-3.png'));
    const [wide, page] = await p.run(() => [innerWidth, document.documentElement.scrollWidth]);
    console.log(name + ':', said, page > wide ? `PAGE TOO WIDE ${page} > ${wide}` : 'width ok', p.logs.length ? p.logs : 'nothing in the console'); p.end();
  }
  console.log('pictures:', (await hands()).F(''));  process.exit(0);
})().catch(e => { console.error('driver:', e.message); process.exit(1); });
