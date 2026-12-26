// Starts the installed Edge or Chrome and steers it. Used only for checking.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const nap = ms => new Promise(r => setTimeout(r, ms)), ROOT = path.resolve(__dirname, '..'), TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const WINDOWS = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].filter(v => process.env[v]).flatMap(v => ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map(f => path.join(process.env[v], f)));
const KNOWN = [process.env.BROWSER, ...WINDOWS, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

// A small server for this folder, and a browser without a window that knows nothing yet. stop() ends both and leaves no files behind.
async function start() {
  const exe = KNOWN.find(f => f && fs.existsSync(f)); if (!exe) throw Error('There is no Edge or Chrome in the usual places. Put the full path of one into the environment variable BROWSER.');
  const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split(/[?#]/)[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT)) return r.writeHead(403).end(); fs.readFile(f, (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(d)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-browser-')), child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-sync', 'about:blank'], { stdio: 'ignore' }), gone = new Promise(r => child.on('exit', r));
  let port; for (let k = 0; k < 200 && !port; k++) { await nap(100); try { port = +fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not written yet */ } }
  const stop = async () => { server.close(); server.closeAllConnections(); if (port) await connect(port).then(p => p.send('Browser.close')).catch(() => child.kill()); else child.kill(); await Promise.race([gone, nap(5000)]); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); };
  if (!port) { await stop(); throw Error('The browser did not start: ' + exe); }
  return { port, name: path.basename(exe), url: `http://127.0.0.1:${server.address().port}/`, stop };
}
// A new tab. One that is used again after a two-finger gesture may drop the next touches: that is the browser, not the page
async function connect(port) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(), logs = [], hear = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w.no(Error(d.error.message)) : w.ok(d.result); } else { if (d.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.type + ' ' + d.params.args.map(a => a.value ?? a.description).join(' ')); hear.get(d.method)?.(d.params); } };
  const lost = () => Error('The test browser is gone: it was closed from outside, or it crashed.');
  ws.onclose = () => { for (const w of wait.values()) w.no(lost()); wait.clear(); };                        // without this a test would wait forever
  const send = (method, params = {}) => new Promise((ok, no) => { if (ws.readyState !== 1) return no(lost()); wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  const run = async (f, ...args) => { const r = await send('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, replMode: false }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...o });
  const sleep = nap, api = { send, run, logs, hear, sleep,
    size: (w, h, phone) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: phone ? 3 : 1.25, mobile: !!phone }).then(() => send('Emulation.setTouchEmulationEnabled', { enabled: !!phone, maxTouchPoints: 5 })),
    theme: v => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] }),
    go: async url => { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); const done = new Promise(r => hear.set('Page.loadEventFired', r)); await send('Page.navigate', { url }); await Promise.race([done, sleep(15000)]); await sleep(500); },
    shot: async (file, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); return file; },
    move: (x, y, o) => mouse('mouseMoved', x, y, o),
    click: async (x, y, o = {}) => { await mouse('mouseMoved', x, y, o); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, ...o }); await sleep(o.hold ?? 60); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1, ...o }); await sleep(40); },
    drag: async (a, b, o = {}) => { await mouse('mouseMoved', ...a, o); await mouse('mousePressed', ...a, { button: 'left', buttons: 1, clickCount: 1, ...o }); for (let k = 1; k <= 8; k++) { await mouse('mouseMoved', a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8, { button: 'left', buttons: 1, ...o }); await sleep(12); } await mouse('mouseReleased', ...b, { button: 'left', clickCount: 1, ...o }); await sleep(60); },
    wheel: (x, y, dy, o = {}) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy, ...o }),
    key: async (key, o = {}) => { const code = { Escape: 27, Delete: 46, Enter: 13, Tab: 9, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, '.': 190, '-': 189, '+': 187, '=': 187 }[key] || key.toUpperCase().charCodeAt(0), text = o.modifiers ? undefined : key === 'Enter' ? '\r' : key.length === 1 ? key : undefined; await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, text, ...o }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, ...o }); await sleep(40); },
    touch: (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) }),
    tap: async (x, y) => { await api.touch('touchStart', [[x, y]]); await sleep(60); await api.touch('touchEnd', []); await sleep(120); },
    end: async () => { await send('Page.close').catch(() => {}); ws.close(); } };
  return api;
}
module.exports = { start, connect };
