/* three.js: two optional 3D views. The library is loaded only when somebody opens one. They read the simulation and never change it,
   except for one thing: moving a device in the room moves it in the simulation. */

/* ---------- The library, once ---------- */
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.147.0/';   // the last release that is a classic script and has camera controls to match
const addScript = (path, integrity) => new Promise((done, fail) => document.head.append(h('script', { src: CDN + path, integrity, crossorigin: 'anonymous', onload: done, onerror: fail })));
let library;
const needThree = () => library ||= addScript('build/three.min.js', 'sha384-vV17nr/rMaJqmeZkFUzXLpHdQ+ME5QHKdydaqqN+3Ga39RJlNrTatJxHwGV4ml2C')
  .then(() => addScript('examples/js/controls/OrbitControls.js', 'sha384-I0DMsfimAPIqWT8lF+oA997gRgdUi3jhidoTq3fN0zmn35smXZukD01FLnsPRU9i'))
  .catch(() => { library = null; throw new Error('The part of the page that draws 3D could not be loaded. Is this device online?'); });

/* ---------- A picture in 3D ---------- */
// el can go into the page at once. build(stage) runs when the library is there and returns the function that brings the picture up to date.
function solid(label, below, options, build) {
  const box = h('div', { class: 'solid' }), V = { box, el: h('div', { class: 'solidbox' }, box, below), update() { V.live?.(); } };
  const open = () => {
    const words = h('p', { text: 'Loading the 3D view …' }), note = h('div', { class: 'solidnote', role: 'status' }, words);
    box.replaceChildren(note);
    V.ready = needThree().then(() => { V.stage = stage3(box, label, options); V.live = build(V.stage); note.remove(); V.stage.size(); V.update(); })
      .catch(e => { console.warn(e); V.live = null; box.replaceChildren(note); say(words, e.message + ' The flat view does not need it.'); note.append(button('Try again', open)); });
  };
  open();
  return V;
}
// Camera, light, and a canvas that is drawn only when something moved or changed.
// options: w, d = the size of the area to show. up = how steeply the camera looks down. tap, over = what a click or the mouse does. tick = animation
function stage3(box, label, { w, d, up = 50, turn = 0, tap, over, tick }) {
  const T = THREE, rad = Math.PI / 180, canvas = h('canvas', { role: 'img', 'aria-label': label, tabindex: 0 });
  T.ColorManagement.legacyMode = false;          // colours mean the same here as in CSS
  let gl;
  try { gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch { throw new Error('This browser cannot draw 3D here (WebGL is missing or switched off).'); }
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, 0.5, 2000), ctl = new T.OrbitControls(cam, canvas), ray = new T.Raycaster(), sky = new T.HemisphereLight('#ffffff', '#93a1a8'), sun = new T.DirectionalLight('#fff4e2');
  let sharp = Math.min(devicePixelRatio || 1, 2), raf = 0, last = 0, late = 0, touched = false;
  gl.outputEncoding = T.sRGBEncoding; gl.shadowMap.enabled = true; gl.shadowMap.autoUpdate = false; gl.shadowMap.type = T.PCFSoftShadowMap;
  scene.add(sky, sun, sun.target); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  ctl.enableDamping = !calm.matches; ctl.dampingFactor = 0.14; ctl.maxPolarAngle = 84 * rad; ctl.screenSpacePanning = false; ctl.listenToKeyEvents(canvas);
  const S = { T, scene, cam, ctl, canvas, box, sun, gl, w, d, up, turn, night: false };
  const draw = t => {
    raf = 0;
    ctl.update(); cam.updateMatrixWorld();       // first the camera, then what depends on it, then the picture
    const more = tick?.(t);
    gl.render(scene, cam);
    if (more) S.need();
    // Frames in a row should be 16 ms apart. A device that needs much longer gets fewer pixels.
    const gap = t - last; last = t;
    if (gap < 120 && !document.hidden && sharp > 1) { late = late * 0.96 + (gap > 26 ? 0.04 : 0); if (late > 0.6) { late = 0; sharp = Math.max(1, sharp - 0.5); S.size(); } }
  };
  S.draw = draw;
  S.need = () => { raf ||= requestAnimationFrame(draw); };
  S.fit = () => {                                // stand where the whole area can be seen
    const v = Math.tan(cam.fov * rad / 2), a = (S.up + (cam.aspect < 1.5 ? 12 : 0)) * rad, dist = Math.max(S.w / 2 / (v * cam.aspect), S.d / 2 * Math.sin(a) / v) + S.d / 2 * Math.cos(a);
    ctl.minDistance = dist / 8; ctl.maxDistance = dist * 2.5; cam.position.setFromSphericalCoords(dist, Math.PI / 2 - a, S.turn).add(ctl.target); ctl.update(); touched = false; S.need();
  };
  S.zoom = f => { cam.position.sub(ctl.target).multiplyScalar(f).add(ctl.target); touched = true; S.need(); };
  S.size = () => {
    const a = box.clientWidth, b = box.clientHeight;
    if (!a || !b) return;
    gl.setPixelRatio(sharp); gl.setSize(a, b, false); cam.aspect = a / b; cam.updateProjectionMatrix(); if (!touched) S.fit(); S.need();
  };
  S.ray = e => { const r = canvas.getBoundingClientRect(); ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, cam); return ray; };
  const theme = () => { const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).map(Number); S.night = r + g + b < 200; sky.intensity = S.night ? 0.34 : 0.66; sun.intensity = S.night ? 0.34 : 0.58; S.need(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme); new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  ctl.addEventListener('change', S.need); ctl.addEventListener('start', () => { touched = true; });
  let down = null;                               // a tap is a press that did not move
  canvas.addEventListener('pointerdown', e => { down = e.isPrimary && !e.button ? [e.clientX, e.clientY] : null; });
  canvas.addEventListener('pointerup', e => { if (down && tap && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 7) tap(S.ray(e), S); down = null; });
  canvas.addEventListener('pointermove', e => { if (over && e.pointerType === 'mouse' && !e.buttons) over(S.ray(e), S); });
  box.append(canvas, h('div', { class: 'solidkeys' }, button('+', () => S.zoom(0.8), { 'aria-label': 'Closer' }), button('−', () => S.zoom(1.25), { 'aria-label': 'Further away' }), button('Show all', () => S.fit())));
  theme(); new ResizeObserver(S.size).observe(box);
  return S;
}
// Many small shapes in one mesh, so that a phone has little to draw. A shape can still change its colour.
const batch = T => {
  const P = [], N = [], C = [], U = [], I = [], v = new T.Vector3(), turn = new T.Matrix3(), col = new T.Color();
  const B = {
    add(geo, m, color = '#fff', uv = [0, 0, 1, 1]) {
      const from = P.length / 3, { position: p, normal: n, uv: t } = geo.attributes;
      turn.getNormalMatrix(m); col.set(color);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize(); N.push(v.x, v.y, v.z);
        C.push(col.r, col.g, col.b); U.push(uv[0] + t.getX(i) * uv[2], uv[1] + t.getY(i) * uv[3]);
      }
      for (let i = 0; i < geo.index.count; i++) I.push(from + geo.index.getX(i));
      return [from, p.count];
    },
    mesh(material) {
      const g = new T.BufferGeometry(), put = (k, a, n) => g.setAttribute(k, new T.Float32BufferAttribute(a, n));
      put('position', P, 3); put('normal', N, 3); put('color', C, 3); put('uv', U, 2); g.setIndex(I); B.color = g.attributes.color;
      return new T.Mesh(g, material);
    },
    paint([from, n], c) { for (let i = from; i < from + n; i++) B.color.setXYZ(i, c.r, c.g, c.b); B.color.needsUpdate = true; },
  };
  return B;
};
// A picture for a surface, drawn with the ordinary canvas commands
const drawn = (T, w, hh, draw) => {
  const cv = h('canvas', { width: Math.round(w), height: Math.round(hh) }), tex = new T.CanvasTexture(cv);
  tex.encoding = T.sRGBEncoding; tex.anisotropy = 8; tex.redraw = f => { f(cv.getContext('2d'), cv.width, cv.height); tex.needsUpdate = true; };
  if (draw) tex.redraw(draw);
  return tex;
};
const FONT = getComputedStyle(document.documentElement).getPropertyValue('--label');
const words = (g, t, x, y, size, color = '#14242d', align = 'left') => { g.font = `600 ${size}px ${FONT}`; g.textAlign = align; g.fillStyle = color; g.fillText(t, x, y); return g.measureText(t).width; };
const pill = (g, x, y, w, hh, full, color) => { g.beginPath(); g.roundRect(x, y, w, hh, Math.min(hh / 2, 16)); g.fillStyle = full ? color : '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = full ? color : '#8496a0'; g.stroke(); };

/* ---------- The workbench: the same computer, built on breadboards ---------- */
const WIRE = { bus: ['#2f86dc', 'bus'], reg: ['#27a35a', 'A and B to the ALU'], adr: ['#e2b21c', 'address'], ctl: ['#e8711a', 'control signals'], clk: ['#dfe5e8', 'clock'] };
const CHIPS = {                                  // what the chips stand for. Each one is a group of gates that really is in the simulation
  PC: ['counts up', '4 flip-flops', 'bus switches'], MAR: ['keep or take', '4 flip-flops'], RAM: ['16 addresses', '128 latches', 'bus switches'], IR: ['8 flip-flops', 'bus switches'],
  A: ['8 flip-flops', 'bus switches'], ALU: ['flips B', '8 full adders', 'bus switches'], B: ['8 flip-flops'], OUT: ['8 flip-flops'], CLK: ['oscillator', 'halt gate'], STEP: ['4 flip-flops'], CTL: ['AND gates', 'AND gates', 'AND gates', 'OR gates', 'OR gates'],
};
const NAME3 = { CLK: 'Clock', STEP: 'Step', CTL: 'Control logic' };
function benchView(ui) {
  const swatch = ([color, t]) => [h('span', { class: 'swatch', style: `background:${color}` }), t + ' '];
  const below = h('div', { class: 'legend' }, h('p', {}, 'Wires: ', Object.values(WIRE).flatMap(swatch)), h('p', { text: 'A bright wire carries 1, a dark one 0. Grey means that nobody drives it.' }), h('p', { text: 'Drag to turn, pinch or scroll to zoom, move with two fingers or the right button. Click a module to open it.' }));
  const zones = [], lampX = {};
  const find = ray => { let best = null, near = Infinity; for (const z of zones) { const p = ray.ray.intersectBox(z.box, new THREE.Vector3()); if (p && p.distanceTo(ray.ray.origin) < near) { near = p.distanceTo(ray.ray.origin); best = { id: z.id, x: p.x }; } } return best; };
  const lampNear = f => f.id === 'CTL' ? Object.keys(lampX).find(q => Math.abs(lampX[q] - f.x) < 0.6) : undefined;
  return solid('The computer on breadboards, in 3D. The flat view shows the same and can be used with the keyboard.', below, {
    w: 38, d: 21.5, up: 54, turn: -0.09,
    tap(ray) { const f = find(ray); if (!f) return; const sig = lampNear(f); if (sig && M.breaking) ui.pick('ctl.' + sig); else ui.open(f.id, sig); },
    over(ray, S) { const f = find(ray); S.canvas.style.cursor = f ? 'pointer' : 'grab'; S.canvas.title = f ? 'Open ' + (NAME3[f.id] || E.NAMES[f.id]).toLowerCase().replace(/^(a|b|alu|ram)$/, q => q.toUpperCase()) : ''; },
  }, S => {
    const { T, scene } = S, c = M.c, sim = c.sim, net = n => sim.id.get(n), on = n => sim.val[n], flat = -Math.PI / 2, TOP = 0.8, ROW = 5.05, W = 6.6;
    const still = batch(T), holes = batch(T), print = batch(T), moving = batch(T), leds = [], wires = [], panels = [], spot = {};
    const at = (x, y, z, rx = 0) => new T.Matrix4().makeRotationX(rx).setPosition(x, y, z), COL = k => -12.5 + k * 8.1, hue = q => new T.Color(q);
    const cube = (x, y, z, w, hh, d, color, b = still) => b.add(new T.BoxGeometry(w, hh, d), at(x, y, z), color);
    S.ctl.target.set(0, 0.4, 2.7);

    // Breadboards, chips and paper labels
    const board = (x, z, w, d) => {
      const cols = Math.floor((w - 0.2) / 0.3);
      cube(x, TOP / 2, z, w, TOP, d, '#efece2');
      for (const q of [-1, 1]) holes.add(new T.PlaneGeometry(cols * 0.3, 1.5), at(x, TOP + 0.004, z + q * 1.05, flat), '#fff', [0, 0, cols, 5]);
      cube(x, TOP, z, w - 0.3, 0.01, 0.16, '#cfcaba');
      if (d > 4) for (const [q, color] of [[-1, '#c8402f'], [1, '#2c62a8']]) cube(x, TOP, z + q * 2.08, w - 0.5, 0.012, 0.05, color);
    };
    const kinds = [...new Set(Object.values(CHIPS).flat())];
    const prints = drawn(T, 1024, 512, (g, gw, gh) => {
      g.fillStyle = '#1e2124'; g.fillRect(0, 0, gw, gh);
      kinds.forEach((t, i) => { const x = i % 4 * 256 + 128, y = (i >> 2) * 128, [a, ...b] = t.split(' '); words(g, a, x, y + (b.length ? 56 : 78), 42, '#d9dde0', 'center'); words(g, b.join(' '), x, y + 104, 42, '#d9dde0', 'center'); });
    });
    const chip = (x, z, t) => {
      const i = kinds.indexOf(t), y = TOP + 0.1;
      cube(x, y + 0.17, z, 1.7, 0.34, 0.86, '#1e2124');
      print.add(new T.PlaneGeometry(1.6, 0.8), at(x, y + 0.345, z, flat), '#fff', [i % 4 / 4, 1 - ((i >> 2) + 1) / 4, 0.25, 0.25]);
      cube(x - 0.82, y + 0.342, z, 0.06, 0.01, 0.24, '#565c60');
      for (let k = 0; k < 6; k++) for (const q of [-1, 1]) cube(x - 0.75 + k * 0.3, y, z + q * 0.49, 0.1, 0.3, 0.06, '#b9bfc3');
    };
    const chips = (list, x, z, gap = 0.22) => list.forEach((t, i) => chip(x + (i - (list.length - 1) / 2) * (1.7 + gap), z, t));
    const panel = (w, d, m, key, draw, k = 80) => {   // a paper label. It is drawn again only when its words change
      const tex = drawn(T, w * k, d * k), mesh = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshLambertMaterial({ map: tex })), back = m.clone().multiply(new T.Matrix4().makeTranslation(0, 0, -0.035));
      mesh.applyMatrix4(m); mesh.receiveShadow = true; scene.add(mesh); still.add(new T.BoxGeometry(w + 0.08, d + 0.08, 0.06), back, '#c9cfd2');
      const p = { last: undefined, run() { const t = key(); if (t !== p.last) { p.last = t; tex.redraw((g, gw, gh) => { g.fillStyle = '#fdfdf9'; g.fillRect(0, 0, gw, gh); draw(g, gw, gh); }); } } };
      panels.push(p);
      return p;
    };
    const led = (name, x, z, get, color = '#ff3a22') => leds.push({ name, x, z, get, color });
    const zone = (id, x, z, w, d) => zones.push({ id, box: new T.Box3(new T.Vector3(x - w / 2, 0, z - d / 2), new T.Vector3(x + w / 2, 2, z + d / 2)) });

    // Wires: straight, with round corners, as on a tidy breadboard
    const wire = (kind, pts, get, idle, key, r = 0.085) => {
      const p = pts.map(q => new T.Vector3(...q)), path = new T.CurvePath();
      let from = p[0];
      for (let i = 1; i < p.length - 1; i++) {
        const a = p[i - 1].distanceTo(p[i]), b = p[i].distanceTo(p[i + 1]), q = Math.min(0.3, a / 2, b / 2), s1 = p[i].clone().lerp(p[i - 1], q / a), s2 = p[i].clone().lerp(p[i + 1], q / b);
        path.add(new T.LineCurve3(from, s1)); path.add(new T.QuadraticBezierCurve3(s1, p[i], s2)); from = s2;
      }
      path.add(new T.LineCurve3(from, p[p.length - 1]));
      const len = path.getLength(), part = moving.add(new T.TubeGeometry(path, p.length > 2 ? Math.ceil(len / 0.22) : 1, r, 6), new T.Matrix4(), WIRE[kind][0]), w = { kind, part, get, idle, key };
      if (key) spot[key] = path.getPointAt(0.5);
      wires.push(w);
    };
    const place = {}, clocked = ['PC', 'MAR', 'RAM', 'IR', 'A', 'B', 'OUT'], lineZ = i => (3.5 - i) * 0.46, clockZ = -2.15;
    cube((COL(0) - 1.2 + COL(3) + W) / 2, 0.17, 0, COL(3) + W - COL(0) + 1.2, 0.34, 4.9, '#efece2');
    const line = i => sim.forced.has(net('bus.' + i)) ? String(on(net('bus.' + i))) : sim.bus('bus.' + i);
    range(8).forEach(i => wire('bus', [[COL(0) - 0.9, 0.42, lineZ(i)], [COL(3) + W - 0.15, 0.42, lineZ(i)]], () => line(i), null, 'bus.' + i, 0.075));
    wire('clk', [[COL(0) - 0.9, 0.42, clockZ], [COL(3) + W - 0.15, 0.42, clockZ]], () => on(net('clk')), null, null, 0.075);

    Object.keys(BLOCK).forEach((m, q) => {
      const k = q % 4, far = q < 4, x0 = COL(k), x = x0 + W / 2, z = far ? -ROW : ROW, s = far ? 1 : -1, n = BLOCK[m][1], act = () => !c.on(m + 'in') && !c.on(m + 'out');   // s points to the bus
      place[m] = { x, x0, z, s };
      board(x, z, W, 4.6); zone(m, x, z, W, 4.6);
      if (m === 'OUT') chip(x0 + 1.35, z, CHIPS.OUT[0]); else chips(CHIPS[m], x - (m === 'ALU' ? 0.35 : 0), z, m === 'ALU' ? 0.1 : 0.22);
      range(n).forEach(i => {
        const lx = x + (3.5 - i) * 0.7, tz = z + s * 1.65, lz = lineZ(i), nn = c.wires[m][i];
        led(`${m}:${i}`, lx, z + s * 1.05, () => on(nn));
        wire('bus', [[lx, TOP - 0.05, tz], [lx, 1.45, tz], [lx, 1.45, lz], [lx, 0.42, lz]], () => line(i), act, `${m}:${i}`);
      });
      if (m === 'ALU') c.wires.F.forEach((f, i) => led('F:' + i, x0 + W - 0.42, z - 0.25 + i * 0.6, () => on(f), '#ffb01f'));
      if (clocked.includes(m)) wire('clk', [[x0 + 0.25, 0.42, clockZ], [x0 + 0.25, far ? 1.2 : 1.75, clockZ], [x0 + 0.25, far ? 1.2 : 1.75, z + s * 1.95], [x0 + 0.25, TOP - 0.05, z + s * 1.95]], () => on(net(m + '.clk')), null, m + '.clk');
      // its label: name, value, what it is doing, and the bits as digits under the LEDs
      const value = () => c.read(m), sm = far ? at(x, TOP + 0.84, z - 1.56, flat + 0.9) : at(x, 1.22, z + 1.86, flat + 0.5);
      panel(6.2, 2, sm, () => { const d = doing(m); return [value(), d?.text, d?.full, detail(m), range(n).map(i => on(c.wires[m][i])).join('')].join('|'); }, (g, gw) => {
        const d = doing(m), nw = words(g, m, 12, 60, 60);
        words(g, value(), gw - 12, 64, 70, '#14242d', 'right');
        words(g, detail(m) || BLOCK[m][0], 13, 96, 30, '#4a5e69');
        if (d) { pill(g, nw + 34, 16, 138, 46, d.full, '#2b617d'); words(g, d.text, nw + 103, 49, 30, d.full ? '#fff' : '#14242d', 'center'); }
        range(n).forEach(i => { const v = on(c.wires[m][i]), px = gw / 2 + (3.5 - i) * 56; pill(g, px - 19, 110, 38, 42, v, '#d22a1b'); words(g, v, px, 144, 34, v ? '#fff' : '#4a5e69', 'center'); });
      });
    });
    const ribbon = (kind, nets, a, b, n) => nets.forEach((nn, i) => {   // direct wires between neighbours
      const { z, s } = place[a], wz = z + (s > 0 ? 1.55 - i * 0.24 : -1.55 + (n - 1 - i) * 0.24), right = place[b].x > place[a].x, x1 = place[a].x0 + (right ? W - 0.25 : 0.25), x2 = place[b].x0 + (right ? 0.25 : W - 0.25);
      wire(kind, [[x1, TOP - 0.05, wz], [x1, 1.3, wz], [x2, 1.3, wz], [x2, TOP - 0.05, wz]], () => on(nn), null, null, 0.075);
    });
    ribbon('adr', c.wires.MAR, 'MAR', 'RAM', 4); ribbon('reg', c.wires.A, 'A', 'ALU', 8); ribbon('reg', c.wires.B, 'B', 'ALU', 8);

    // The display: three digits, each made of seven bars
    const ox = COL(3) + 4.45, oz = ROW + 0.05, bars = range(3).map(d => SEG.map(([a, b, o]) => { const w = o === 'h' ? 8 : 2, hh = o === 'h' ? 2 : 8; return cube(ox - 1.2 + (d * 18 + a + w / 2) * 0.05, TOP + 0.56, oz - 0.55 + (b + hh / 2) * 0.05, w * 0.05, 0.02, hh * 0.05, '#3a1512', moving); }));
    cube(ox, TOP + 0.27, oz, 3.5, 0.55, 1.5, '#17191b');

    // Clock and step counter on the left, the bus label between them
    const LX = COL(0) - 3.7, small = (id, z, s) => { board(LX, z, 4.4, 4.6); zone(id, LX, z, 4.4, 4.6); chips(CHIPS[id], LX, z); return s > 0 ? at(LX, TOP + 0.84, z - 1.56, flat + 0.9) : at(LX, 1.22, z + 1.86, flat + 0.5); };
    led('clk', LX, -ROW + 1.25, () => c.clock, '#4be07c');
    panel(4, 2, small('CLK', -ROW, 1), () => [c.clock, c.ticks, c.halted].join(), (g, gw) => { words(g, 'Clock', 12, 60, 60); words(g, c.clock, gw - 14, 64, 70, '#14242d', 'right'); words(g, c.halted ? 'halted' : 'tick ' + c.ticks, 13, 108, 38, '#4a5e69'); });
    c.wires.T.forEach((n, k) => led('T:' + k, LX + (k - 2) * 0.7, ROW - 1.05, () => on(n), '#ffb01f'));
    panel(4, 2, small('STEP', ROW, -1), () => [c.step, detail('IR')].join(), (g, gw) => {
      words(g, 'Step', 12, 60, 60); words(g, detail('IR'), gw - 12, 58, 40, '#4a5e69', 'right');
      range(5).forEach(k => { const v = c.step === k, px = gw / 2 + (k - 2) * 56; pill(g, px - 25, 104, 50, 46, v, '#d22a1b'); words(g, 'T' + k, px, 139, 32, v ? '#fff' : '#4a5e69', 'center'); });
    });
    const busState = () => range(8).map(i => sim.bus('bus.' + i));
    panel(3.6, 1.7, at(LX, 0.75, 0, flat + 0.6), () => c.read('BUS') + busState().join(''), (g, gw) => { const st = busState(); words(g, 'Bus', 12, 58, 56); words(g, c.read('BUS'), gw - 12, 64, 70, '#14242d', 'right'); words(g, st.includes('x') ? 'conflict' : st.every(q => q === 'z') ? 'nobody talks' : 'one module talks', 13, 112, 34, st.includes('x') ? '#b5220f' : '#4a5e69'); });
    wire('clk', [[LX + 1.95, TOP - 0.05, -ROW + 1.65], [LX + 1.95, 1.3, -ROW + 1.65], [LX + 1.95, 1.3, clockZ], [COL(0) - 0.75, 1.3, clockZ], [COL(0) - 0.75, 0.42, clockZ]], () => on(net('clk')));
    wire('clk', [[COL(0) - 0.45, 0.42, clockZ], [COL(0) - 0.45, 1.75, clockZ], [COL(0) - 0.45, 1.75, ROW - 1.65], [LX + 1.95, 1.75, ROW - 1.65], [LX + 1.95, TOP - 0.05, ROW - 1.65]], () => on(net('clk')));

    // Control logic: one lamp and one wire for every signal. The wires run in the gaps between the boards
    const CZ = 10.5, cx = (LX - 2.2 + COL(3) + W) / 2, cw = COL(3) + W - LX + 2.2;
    board(cx, CZ, cw, 3.7); zone('CTL', cx, CZ, cw, 3.7);
    range(5).forEach(i => chip(LX + 0.4 + i * 3.1, CZ + 1.02, CHIPS.CTL[i]));
    const lamp = (sig, x, j, gx, tx, tz, over) => {
      const z0 = CZ - 1.5, ch = 8.42 - j * 0.2, n = c.ctl[sig], y = 0.16;
      lampX[sig] = x; led('ctl.' + sig, x, CZ - 1.05, () => on(n), '#ffb01f');
      wire('ctl', [[x, TOP - 0.05, z0], [x, 1.1, z0], [x, 1.1, ch], [x, y, ch], [gx, y, ch], ...(over ? [[gx, y, 2.75], [gx, 1.95, 2.75], [gx, 1.95, -2.75], [gx, y, -2.75]] : []), [gx, y, tz], [gx, 1.15, tz], [tx, 1.15, tz], [tx, TOP - 0.05, tz]], () => on(n), null, 'ctl.' + sig, 0.075);
    };
    [['PCout', 'PCin', 'PCinc', 'Ain', 'Aout'], ['MARin', 'ALUout', 'SUB', 'FLAGin'], ['RAMout', 'RAMin', 'Bin'], ['IRin', 'IRout', 'OUTin']].forEach((sigs, k) => {
      const top = ['PC', 'MAR', 'RAM', 'IR'][k], ups = sigs.filter(q => q.startsWith(top)).length;
      sigs.forEach((sig, j) => lamp(sig, COL(k) + (j + 0.5) * W / sigs.length, j, COL(k) - 1.25 + j * 0.22, COL(k) + 0.25, j < ups ? -ROW - 0.35 - (ups - 1 - j) * 0.24 : ROW + 0.45 + (j - ups) * 0.24, j < ups));
    });
    lamp('HLT', LX - 1, 0, LX - 2.75, LX - 1.95, -ROW - 0.35, false); lamp('END', LX + 1, 1, LX - 2.5, LX - 1.95, ROW + 0.45, false);
    panel(cw - 0.3, 1.15, at(cx, TOP + 0.03, CZ - 0.2, flat), () => E.SIG.map(q => on(c.ctl[q])).join(''), (g, gw) => {
      for (const q of E.SIG) { const v = on(c.ctl[q]), px = gw / 2 + (lampX[q] - cx) * 56, [a, b] = LAMP[q]; if (v) pill(g, px - 32, 2, 64, 60, 1, '#d22a1b'); words(g, a, px, b ? 28 : 40, 27, v ? '#fff' : '#14242d', 'center'); words(g, b, px, 54, 27, v ? '#fff' : '#14242d', 'center'); }
    }, 56);
    panel(14.4, 1.25, at(COL(3) - 1, TOP + 0.36, CZ + 1.25, flat + 0.45), () => [detail('IR').split(' ')[0], c.step, on(c.wires.F[0]), on(c.wires.F[1])].join(), g => { const w = words(g, 'Control logic', 12, 66, 56); words(g, `sees ${detail('IR').split(' ')[0]}, step T${c.step}, carry ${on(c.wires.F[0])}, zero ${on(c.wires.F[1])}`, w + 44, 64, 42, '#4a5e69'); });

    // Put everything into the scene
    const hole = drawn(T, 64, 64, g => { g.fillStyle = '#efece2'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#bdb8a8'; g.fillRect(17, 17, 30, 30); g.fillStyle = '#3d3b35'; g.fillRect(20, 20, 24, 24); });
    hole.wrapS = hole.wrapT = T.RepeatWrapping;
    const solids = [still.mesh(new T.MeshLambertMaterial({ vertexColors: true })), holes.mesh(new T.MeshLambertMaterial({ map: hole })), print.mesh(new T.MeshLambertMaterial({ map: prints })), moving.mesh(new T.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: '#555' }))];
    const bulb = batch(T); bulb.add(new T.CylinderGeometry(0.2, 0.2, 0.24, 14, 1, true), at(0, 0.12, 0)); bulb.add(new T.SphereGeometry(0.2, 14, 7, 0, 2 * Math.PI, 0, Math.PI / 2), at(0, 0.24, 0)); bulb.add(new T.CylinderGeometry(0.25, 0.25, 0.06, 14), at(0, 0.03, 0));
    const domes = new T.InstancedMesh(bulb.mesh().geometry, new T.MeshPhongMaterial({ shininess: 90, specular: '#999' }), leds.length);
    const halo = drawn(T, 64, 64, g => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,.9)'); f.addColorStop(0.25, 'rgba(255,255,255,.38)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); });
    const glow = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ size: 1.5 / Math.tan(S.cam.fov * Math.PI / 360), map: halo, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    glow.geometry.setAttribute('position', new T.Float32BufferAttribute(leds.flatMap(l => [l.x, TOP + 0.42, l.z]), 3)); glow.geometry.setAttribute('color', new T.Float32BufferAttribute(leds.length * 3, 3));
    leds.forEach((l, i) => { domes.setMatrixAt(i, at(l.x, TOP, l.z)); l.lit = hue(l.color).multiplyScalar(2.4); l.dark = hue(l.color).multiplyScalar(0.12).add(hue('#1a0f0d')); l.glow = hue(l.color); });
    const table = new T.Mesh(new T.PlaneGeometry(120, 90), new T.ShadowMaterial({ opacity: 0.32 })); table.rotation.x = flat;
    for (const m of [...solids, domes, table]) { m.receiveShadow = true; m.castShadow = m !== table && m !== solids[1] && m !== solids[2]; scene.add(m); }
    scene.add(glow);
    S.sun.position.set(-16, 30, 6); S.sun.target.position.set(0, 0, 2.4); Object.assign(S.sun.shadow.camera, { left: -24, right: 24, top: 17, bottom: -17, near: 5, far: 70 }); S.sun.shadow.bias = -0.0006; S.sun.shadow.normalBias = 0.03; S.gl.shadowMap.needsUpdate = true;

    // Colours of a wire: bright for 1, dark for 0, grey for "nobody drives it", yellow for a conflict
    const shade = (w, v, idle) => v === 'x' ? hue('#ffd21c') : v === 'z' ? hue('#a4adb1').multiplyScalar(idle ? 0.75 : 1) : +v ? hue(WIRE[w.kind][0]).lerp(hue('#fff'), idle ? 0 : 0.14).multiplyScalar(idle ? 0.7 : 1.65) : hue(WIRE[w.kind][0]).multiplyScalar(idle ? 0.2 : 0.14);
    const barOn = hue('#ff4a30').multiplyScalar(1.8), barOff = hue('#3a1512');
    let digits, tags = new T.Group(), broken = '', signsAt = 0;
    scene.add(tags);
    S.state = { leds, wires, panels, domes, moving, zones, tags: () => tags.children.length };   // for the page test
    return () => {
      leds.forEach((l, i) => { const v = !!l.get(); if (v === l.v) return; l.v = v; domes.setColorAt(i, v ? l.lit : l.dark); domes.instanceColor.needsUpdate = true; const g = glow.geometry.attributes.color; g.setXYZ(i, ...(v ? l.glow.toArray() : [0, 0, 0])); g.needsUpdate = true; });
      for (const w of wires) { const v = w.get(), cut = w.key && M.faults.get(w.key) === 'cut', key = cut ? 'cut' : String(v) + !!w.idle?.(); if (key !== w.last) { w.last = key; w.v = v; moving.paint(w.part, cut ? hue('#50565a') : shade(w, v, w.idle?.())); } }
      const text = String(c.read('OUT')).padStart(3, ' ');
      if (text !== digits) { digits = text; [...text].forEach((ch, d) => bars[d].forEach((b, i) => moving.paint(b, ch !== ' ' && DIGIT[+ch][i] === '1' ? barOn : barOff))); }
      const now = performance.now();
      if (M.hz <= 12 || now - signsAt > 90) { signsAt = now; panels.forEach(p => p.run()); }   // at full speed the labels follow a little slower
      const key = [...M.faults].join();
      if (key !== broken) {                      // a yellow tag on everything that is broken
        broken = key; tags.clear();
        for (const [id, mode] of M.faults) {
          const m = id.split(/[.:]/)[0], p = spot[id] || new T.Vector3(place[m]?.x ?? 0, 1.6, place[m]?.z ?? 0), tag = new T.Sprite(new T.SpriteMaterial({ depthTest: false, map: drawn(T, 224, 64, (g, gw, gh) => { g.fillStyle = '#f4c20d'; g.beginPath(); g.roundRect(0, 0, gw, gh, 14); g.fill(); words(g, mode === 'cut' ? '✕ cut' : 'held at ' + mode, gw / 2, 46, 42, '#14242d', 'center'); }) }));
          tag.scale.set(2.6, 0.75, 1); tag.position.set(p.x, p.y + 0.9, p.z); tags.add(tag);
        }
      }
      S.need();
    };
  });
}

/* ---------- The room: two devices and a Wi-Fi router ---------- */
// Positions are metres. Everything is read from N, the live link, and from its "env", where the simulation keeps the positions.
const WHO = { computer: 'Computer', display: 'Second device', router: 'Wi-Fi router' };
function roomView() {
  const env = N.env, live = h('p', { class: 'readout' }), WAVES = 16;
  const below = h('div', {}, live, h('div', { class: 'legend' }, h('p', { text: 'White rings are Bluetooth, broken yellow rings are Wi-Fi. A ring fades as the wave gets weaker, and ends where it would sink into the noise.' }),
    h('p', { text: 'Drag a device to move it, or choose it and use the arrow keys. Thin lines are 1 metre apart, thick ones 10 metres. The devices are drawn much larger than they are, and the waves move millions of times slower.' })));
  let run;
  return solid('Two devices and a Wi-Fi router in a room, in 3D', below, { w: 12, d: 6, up: 36, tick: t => run?.(t) }, S => {
    const { T, scene } = S, spot = new T.Vector3(), num = v => v.toFixed(3), kids = [], tags = {}, marks = {};
    let waves = [], seen = null, held = null, grip = null;

    // The floor: metre lines, the way between the devices, and the waves. The strength of a ring uses the same formula as the simulation
    const wave = range(WAVES).map(() => new T.Vector4()), shape = new T.Vector3(1, 3, 30), link = new T.Vector4();
    const floor = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.ShaderMaterial({
      transparent: true, depthWrite: false, extensions: { derivatives: true }, uniforms: { wave: { value: wave }, shape: { value: shape }, link: { value: link } },
      vertexShader: 'varying vec3 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        varying vec3 p; uniform vec4 wave[${WAVES}], link; uniform vec3 shape;   // wave: x, z, how far it has come, 1 Bluetooth or 2 Wi-Fi. shape: ring distance, length of a packet, how far one can see
        float lines(vec2 q, float px) { vec2 f = fwidth(q), d = abs(fract(q - .5) - .5) / f; return (1. - min(min(d.x, d.y) / px, 1.)) * smoothstep(.4, .1, max(f.x, f.y)); }
        void main() {
          float a = max(.2 * lines(p.xz, 1.1), .45 * lines(p.xz / 10., 1.7)) * (1. - smoothstep(.3, 1., length(p - cameraPosition) / shape.z));
          vec3 c = vec3(1.);
          vec2 way = link.zw - link.xy, to = p.xz - link.xy; float u = clamp(dot(to, way) / dot(way, way), 0., 1.);
          a = max(a, .7 * (1. - smoothstep(1., 2., length(to - way * u) / max(fwidth(p.x), fwidth(p.z)))));
          for (int i = 0; i < ${WAVES}; i++) {
            vec4 w = wave[i]; if (w.w < .5) continue; vec2 q = p.xz - w.xy; float r = length(q), wifi = step(1.5, w.w);
            float dbm = mix(${num(E.TX_DBM)}, ${num(E.WIFI_DBM - 13)}, wifi) - ${num(E.pathLoss(1))} - ${num(30 / Math.LN10)} * log(max(r, .3));
            float ring = smoothstep(.2, .8, .5 + .5 * cos(6.2832 * (w.z - r) / shape.x)) * step(r, w.z) * step(w.z - shape.y * (1. + 3. * wifi), r);
            ring *= mix(1., step(.4, fract(atan(q.y, q.x) * 6.3662)), wifi) * clamp((dbm - ${num(E.NOISE_DBM)}) / 60., 0., 1.);
            if (ring > a) { a = ring; c = mix(vec3(.88, .97, 1.), vec3(1., .8, .16), wifi); }
          }
          gl_FragColor = vec4(c, a);
        }` }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    // The front of each wave as a dome, because it spreads in all directions
    const domes = new T.InstancedMesh(new T.SphereGeometry(1, 48, 16, 0, 2 * Math.PI, 0, Math.PI / 2), new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'varying vec3 n, e, c; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); n = position; e = cameraPosition - w.xyz; c = instanceColor; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec3 n, e, c; void main() { float f = pow(1. - abs(dot(normalize(n), normalize(e))), 3.) * c.x; f *= mix(1., step(.4, fract(atan(n.z, n.x) * 6.3662)), c.y); gl_FragColor = vec4(mix(vec3(.88, .97, 1.), vec3(1., .8, .16), c.y), f); }' }), WAVES);
    domes.frustumCulled = false; for (let i = 0; i < WAVES; i++) domes.setColorAt(i, new T.Color(0, 0, 0)); scene.add(domes);

    // The three things, built from boxes. One unit is about 60 pixels high on the screen, however far away
    const build = { computer(b) { b(0, 0.12, 0, 1.5, 0.24, 1, '#efece2'); b(0, 0.25, 0, 1.4, 0.02, 0.1, '#cfcaba'); for (const x of [-0.42, 0, 0.42]) b(x, 0.3, 0.02, 0.34, 0.12, 0.24, '#1e2124'); lamps8 = range(8).map(i => b(0.56 - i * 0.16, 0.3, 0.34, 0.1, 0.12, 0.1, '#5a1712')); range(5).forEach(i => b(-0.5 + i * 0.25, 0.3, -0.33, 0.05, 0.06, 0.24, '#2f86dc')); b(0.66, 0.6, -0.4, 0.05, 0.9, 0.05, '#33393c'); },
      display(b) { b(0, 0.42, 0, 1.2, 0.84, 0.3, '#3d4b53'); b(0.5, 1.1, 0, 0.05, 0.6, 0.05, '#33393c'); },
      router(b) { b(0, 0.16, 0, 1.4, 0.24, 0.8, '#e8ecee'); b(0, 0.04, 0, 1.2, 0.08, 0.6, '#59666d'); for (const x of [-0.6, 0, 0.6]) b(x, 0.72, -0.36, 0.09, 0.95, 0.06, '#39444a'); range(3).forEach(i => b(-0.4 + i * 0.16, 0.18, 0.405, 0.07, 0.05, 0.01, '#f4c20d')); } };
    const shadow = drawn(T, 64, 64, g => { const f = g.createRadialGradient(32, 32, 4, 32, 32, 32); f.addColorStop(0, 'rgba(0,0,0,.55)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); });
    let lamps8, mini, sentNow, shownNow;         // the eight LEDs of the computer and the number on the second device are real, too
    const screen = drawn(T, 200, 100), glass = new T.Mesh(new T.PlaneGeometry(1.04, 0.52), new T.MeshBasicMaterial({ map: screen }));
    const lit = new T.Color('#ff4a2c').multiplyScalar(1.7), dark = new T.Color('#5a1712');
    for (const who in WHO) {
      const b = batch(T); if (who === 'computer') mini = b; build[who]((x, y, z, w, hh, d, color) => b.add(new T.BoxGeometry(w, hh, d), new T.Matrix4().setPosition(x, y, z), color));
      const thing = new T.Group(), under = new T.Mesh(new T.PlaneGeometry(2.6, 2.2), new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }));
      under.rotation.x = -Math.PI / 2; under.position.y = 0.01; thing.add(b.mesh(new T.MeshLambertMaterial({ vertexColors: true })), under); if (who === 'display') { glass.position.set(0, 0.46, 0.155); thing.add(glass); } thing.who = who; scene.add(thing); kids.push(thing);
      tags[who] = h('button', { type: 'button', class: 'roomtag', 'aria-label': `${WHO[who]}. Drag it, or move it with the arrow keys.`, onkeydown: e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); const k = Math.max(0.25, S.w / 50); move(who, env[who].x + d[0] * k, env[who].z + d[1] * k); look(); } } }, h('b'), h('span'), h('i'));
    }
    const middle = h('p', { class: 'roomtag way' }, h('b'), h('span'));
    S.box.append(middle, ...Object.values(tags));

    // Moving something changes the simulation itself
    const move = (who, x, z) => {
      const lim = v => Math.max(-125, Math.min(125, v)), other = env[{ computer: 'display', display: 'computer' }[who]];
      let p = { x: lim(x), z: lim(z) };
      if (other) { const d = E.between(p, other), k = Math.max(1, Math.min(125, d)) / (d || 1); p = { x: other.x + (d ? p.x - other.x : 1) * k, z: other.z + (p.z - other.z) * k }; }   // the two stay 1 to 125 metres apart
      env[who] = p; N.show();
    };
    const look = force => {                      // step back or closer if something is out of sight
      const all = Object.keys(WHO).map(q => env[q]), out = force || all.some(q => { spot.set(q.x, 0, q.z).project(S.cam); return Math.abs(spot.x) > 0.93 || spot.y < -0.93 || spot.y > 0.72 || spot.z > 1; });
      if (!out) return;
      const [x0, x1] = [Math.min(...all.map(q => q.x)), Math.max(...all.map(q => q.x))], [z0, z1] = [Math.min(...all.map(q => q.z)), Math.max(...all.map(q => q.z))];
      S.ctl.target.set((x0 + x1) / 2, 0, (z0 + z1) / 2); S.w = Math.max(5, x1 - x0) * 1.5; S.d = Math.max(4, z1 - z0) * 1.5; S.fit();
    };
    const ground = e => { const { origin: o, direction: d } = S.ray(e).ray, t = -o.y / d.y; return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null; };
    const near = e => { const r = S.canvas.getBoundingClientRect(); return Object.keys(WHO).map(q => { spot.set(env[q].x, 0, env[q].z).project(S.cam); return [Math.hypot((spot.x + 1) / 2 * r.width + r.left - e.clientX, (1 - spot.y) / 2 * r.height + r.top - 18 - e.clientY), q]; }).sort((a, b) => a[0] - b[0])[0]; };
    const grab = (who, e) => { const g = ground(e); held = who; grip = g && { x: env[who].x - g.x, z: env[who].z - g.z }; S.ctl.enabled = false; try { e.target.setPointerCapture(e.pointerId); } catch { /* a made-up event in the page test */ } };
    const drag = e => { if (!held) return; const g = ground(e); grip ||= { x: 0, z: 0 }; if (g) move(held, g.x + grip.x, g.z + grip.z); };
    const drop = () => { if (held) { held = null; S.ctl.enabled = true; look(); } };
    S.canvas.addEventListener('pointerdown', e => { const [d, who] = near(e); if (d < 46 && e.isPrimary && !e.button) grab(who, e); }, { capture: true });
    S.canvas.addEventListener('pointermove', e => { if (!held && e.pointerType === 'mouse') S.canvas.style.cursor = near(e)[0] < 46 ? 'move' : 'grab'; });
    for (const who in WHO) tags[who].addEventListener('pointerdown', e => { if (e.isPrimary && !e.button) grab(who, e); });
    for (const e of [S.canvas, ...Object.values(tags)]) { e.addEventListener('pointermove', drag); e.addEventListener('pointerup', drop); e.addEventListener('pointercancel', drop); }

    // Every packet of the simulation becomes a wave. Wi-Fi is drawn only when it really disturbed that packet
    const send = (from, to, p, t0) => { waves.push({ from, to, p, t0, kind: 1 }); if (p?.wifi) waves.push({ from: 'router', t0, kind: 2 }); };
    const news = () => {
      const r = N.last, now = performance.now(), pause = N.hz ? 60 : 1100;
      if (!r) waves = [];
      if (r === seen) return;
      seen = r; delete marks.computer; delete marks.display;
      if (!N.hz) waves = [];                     // one packet at a time, unless it plays by itself
      if (!r) return;
      if (r.kind === 'advert') send('computer', 'display', r.heard, now);
      else if (r.kind === 'connect') send('display', 'computer', r.pkt, now);
      else { if (!calm.matches || !r.up) send('display', 'computer', r.down, now); if (r.up) send('computer', 'display', r.up, now + (calm.matches ? 0 : pause)); }
      waves = waves.slice(-WAVES);
    };
    run = t => {
      const reach = Math.max(2, E.between(env.computer, env.display)), pace = N.hz ? 380 : 950, one = new T.Matrix4(), tint = new T.Color();
      shape.set(reach / 9, reach / 3, S.cam.position.distanceTo(S.ctl.target) * 2.6); link.set(env.computer.x, env.computer.z, env.display.x, env.display.z);
      waves = waves.filter(w => calm.matches || t - w.t0 < pace * 2.2);
      for (let i = 0; i < WAVES; i++) {
        const w = waves[i], R = !w ? 0 : calm.matches ? reach * 1.12 : Math.max(0, (t - w.t0) / pace) * reach, p = w ? env[w.from] : env.computer;
        wave[i].set(p.x, p.z, R, w && R ? w.kind : 0);
        const power = !w || !R ? 0 : Math.max(0, Math.min(1, ((w.kind === 2 ? E.WIFI_DBM - 13 : E.TX_DBM) - E.pathLoss(R) - E.NOISE_DBM) / 60));
        domes.setMatrixAt(i, one.makeScale(R || 1e-3, R || 1e-3, R || 1e-3).setPosition(p.x, 0, p.z)); domes.setColorAt(i, tint.setRGB(power * 0.8, w?.kind === 2 ? 1 : 0, 0));
        if (w?.to && !w.done && R >= E.between(p, env[w.to])) { w.done = true; marks[w.to] = w.p ? w.p.result : 'deaf'; names(); }
      }
      domes.instanceMatrix.needsUpdate = domes.instanceColor.needsUpdate = true;
      arrange();
      return !calm.matches && waves.length > 0;
    };
    const names = () => {
      const l = N.link, r = N.last, got = l.got[l.got.length - 1], d = E.between(env.computer, env.display), fail = { missed: '✕ hears only noise', crc: '✕ packet damaged' };
      const put = (who, b) => { const e = tags[who]; say(e.children[0], WHO[who]); say(e.children[1], fail[marks[who]] || (marks[who] === 'ok' ? '✓ ' : '') + b); cls(e, 'bad', fail[marks[who]]); };
      if (sentNow !== (r?.value ?? 0)) { sentNow = r?.value ?? 0; lamps8.forEach((part, i) => mini.paint(part, sentNow >> i & 1 ? lit : dark)); }
      if (shownNow !== (got ?? '')) { shownNow = got ?? ''; screen.redraw((g, gw, gh) => { g.fillStyle = '#180a0a'; g.fillRect(0, 0, gw, gh); [...String(shownNow).padStart(3, ' ')].forEach((ch, k) => SEG.forEach(([a, y, o], i) => { g.fillStyle = ch !== ' ' && DIGIT[+ch][i] === '1' ? '#ff5638' : '#341412'; g.fillRect(28 + (k * 18 + a) * 3, 17 + y * 3, o === 'h' ? 24 : 6, o === 'h' ? 6 : 24); })); }); }
      put('computer', l.state !== 'connected' ? 'calls: I am 8BIT' : r?.value !== undefined ? 'sends ' + r.value : 'keeps in touch');
      put('display', got !== undefined ? 'shows ' + got : l.state === 'connected' ? 'connected' : 'listens');
      put('router', env.wifi.length ? `channel ${env.wifi.join(', ')}` : 'off'); cls(tags.router, 'off', !env.wifi.length);
      say(middle.children[0], metres(d)); say(middle.children[1], dbm(l.signal()) + (r ? `, channel ${r.ch}` : ''));
      const a = l.signal(), gap = Math.round(a - Math.max(l.wifiAt('display'), l.wifiAt('computer')));   // 14 dB: measured with the simulated receiver
      say(live, `After ${metres(d)} the signal arrives with ${dbm(a)}. That is ${Math.round(a - E.NOISE_DBM)} dB above the noise, and a packet needs about 14.` + (env.wifi.length ? ` Wi-Fi reaches the second device with ${dbm(l.wifiAt('display'))} and the computer with ${dbm(l.wifiAt('computer'))}. ${gap > 15 ? `The signal is ${gap} dB stronger, so Wi-Fi does no harm.` : gap > 0 ? `The signal is only ${gap} dB stronger, so ${gap > 9 ? 'some' : 'nearly all'} packets fail when Wi-Fi sends on their channel.` : 'That is stronger than the signal, so packets fail when Wi-Fi sends on their channel.'}` : ''));
    };
    const arrange = () => {                      // names stand above the things. If two would cover each other, the one behind moves up
      const W = S.box.clientWidth, H = S.box.clientHeight, done = [], size = 2 * Math.tan(S.cam.fov * Math.PI / 360) / H * (W < 600 ? 44 : 60);
      if (!H) return;                            // not on the screen now
      for (const g of kids) {                    // always the same size on the screen, only smaller where two things stand close together
        const p = env[g.who], full = size * S.cam.position.distanceTo(g.position.set(p.x, 0, p.z)), free = Math.min(...Object.keys(WHO).filter(q => q !== g.who).map(q => E.between(env[q], p))) / 1.7;
        g.scale.setScalar(Math.max(full * 0.4, Math.min(full, free)));
      }
      for (const g of [...kids].sort((a, b) => S.cam.position.distanceTo(a.position) - S.cam.position.distanceTo(b.position))) {
        const e = tags[g.who], w = e.offsetWidth, hh = e.offsetHeight; spot.set(g.position.x, g.scale.x * 1.5, g.position.z).project(S.cam);
        const x = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, (spot.x + 1) / 2 * W)), y0 = (1 - spot.y) / 2 * H; let y = y0;
        for (const q of done) if (Math.abs(q.x - x) < (q.w + w) / 2 + 4 && y > q.y - q.h - 4 && y - hh < q.y + 4) y = q.y - q.h - 6;
        y = Math.max(hh + 2, y); done.push({ x, y, w, h: hh }); e.style.transform = `translate(${x - w / 2}px, ${y - hh}px)`; e.lastChild.style.height = Math.max(0, y0 - y) + 'px';
      }
      const w = middle.offsetWidth, hh = middle.offsetHeight, spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.5].map((u, i) => {   // the distance is written below the line, where there is room, or else above it
        spot.set(env.computer.x + (env.display.x - env.computer.x) * u, 0, env.computer.z + (env.display.z - env.computer.z) * u).project(S.cam);
        return [Math.max(w / 2, Math.min(W - w / 2, (spot.x + 1) / 2 * W)), Math.max(2, Math.min(H - hh, (1 - spot.y) / 2 * H + (i < 5 ? 6 : -hh - 6)))];
      });
      const [x, y] = spots.find(([x, y]) => !done.some(q => Math.abs(q.x - x) < (q.w + w) / 2 && y < q.y && y + hh > q.y - q.h)) || spots[5];
      middle.style.transform = `translate(${x - w / 2}px, ${y}px)`;
    };
    S.state = { wave, tags, middle, live, move, look, waves: () => waves };   // for the page test
    S.ctl.maxPolarAngle = 80 * Math.PI / 180; S.box.classList.add('room'); look(true);
    return () => { news(); names(); if (!held) look(); S.need(); };
  });
}
// One room for the lessons that use it. It moves to the lesson that is open, and nothing is reset.
const Room = {
  on: false, view: null,
  slot() {
    const place = h('div'), key = button('', () => { Room.on = !Room.on; put(); });
    const put = () => { say(key, Room.on ? 'Hide the 3D room' : 'Show the room in 3D'); if (Room.on) { Room.view ||= roomView(); place.replaceChildren(Room.view.el); Room.view.update(); } else place.replaceChildren(); };
    N.views.add(() => { if (Room.on && place.isConnected && place.offsetParent !== null) Room.view.update(); });
    put();
    return { place, key, put };
  },
};
