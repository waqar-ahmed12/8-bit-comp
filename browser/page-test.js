const { connect } = require('./cdp.js');
(async () => {
  const p = await connect(), phone = process.argv[2] === 'phone';
  await p.size(...(phone ? [375, 760, true] : [1536, 730])); await p.go('http://127.0.0.1:9342/#bench');
  const t = Date.now(); console.log(await p.run(`import('/${process.argv[3] || 'test-bench-page.js'}').then(m => m.default(${JSON.stringify(process.argv[4] || '')}))`));
  console.log(((Date.now() - t) / 1000).toFixed(0) + ' s', phone ? 'phone size' : 'laptop size', p.logs.length ? p.logs : 'nothing in the console'); p.end();
})().catch(e => { console.error('driver:', e.message); process.exit(1); });
