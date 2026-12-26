// Steers a browser that was started with --remote-debugging-port. Used only for checking.
const PORT = 9341;
async function connect(path = '/') {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); let t = list.find(t => t.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(), logs = [], hear = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(Error(d.error.message)) : w.ok(d.result); } else { if (d.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' ')); hear.get(d.method)?.(d.params); } };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  const run = async (f, ...args) => { const r = await send('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, replMode: false }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...o });
  const api = { send, run, logs, hear, sleep,
    size: (w, h, phone) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: phone ? 3 : 1.25, mobile: !!phone }).then(() => send('Emulation.setTouchEmulationEnabled', { enabled: !!phone, maxTouchPoints: 5 })),
    theme: v => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] }),
    go: async url => { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); const done = new Promise(r => hear.set('Page.loadEventFired', r)); await send('Page.navigate', { url }); await Promise.race([done, sleep(15000)]); await sleep(500); },
    shot: async (file, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); require('fs').writeFileSync(file, Buffer.from(r.data, 'base64')); return file; },
    move: (x, y, o) => mouse('mouseMoved', x, y, o),
    click: async (x, y, o = {}) => { await mouse('mouseMoved', x, y, o); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, ...o }); await sleep(o.hold ?? 60); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1, ...o }); await sleep(40); },
    drag: async (a, b, o = {}) => { await mouse('mouseMoved', ...a, o); await mouse('mousePressed', ...a, { button: 'left', buttons: 1, clickCount: 1, ...o }); for (let k = 1; k <= 8; k++) { await mouse('mouseMoved', a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8, { button: 'left', buttons: 1, ...o }); await sleep(12); } await mouse('mouseReleased', ...b, { button: 'left', clickCount: 1, ...o }); await sleep(60); },
    wheel: (x, y, dy, o = {}) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy, ...o }),
    key: async (key, o = {}) => { const code = { Escape: 27, Delete: 46, Enter: 13, Tab: 9, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, '.': 190, '-': 189, '+': 187, '=': 187 }[key] || key.toUpperCase().charCodeAt(0), text = o.modifiers ? undefined : key === 'Enter' ? '\r' : key.length === 1 ? key : undefined; await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, text, ...o }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, ...o }); await sleep(40); },
    touch: (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) }),
    tap: async (x, y) => { await api.touch('touchStart', [[x, y]]); await sleep(60); await api.touch('touchEnd', []); await sleep(120); },
    end: () => ws.close() };
  return api;
}
module.exports = { connect, PORT };
