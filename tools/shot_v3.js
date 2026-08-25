// v3 feature screenshots: drives the real game in jsdom and captures key frames.
// usage: node v3-shots.js
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
// node-canvas is required for toDataURL/cropping (npm install in tools/)

const gameDir = path.resolve(__dirname, '..');
const OUT = gameDir + '/docs/screenshots';
const html = fs.readFileSync(gameDir + '/index.html', 'utf8');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => {
  const msg = String(e.message || e);
  if (msg.includes('HTMLMediaElement')) return;
  errors.push('jsdomError: ' + msg);
});
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, {
  url: 'file://' + gameDir + '/index.html',
  resources: 'usable',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => origRaf((ts) => {
      try { cb(ts); } catch (e) { errors.push('RAF-THREW: ' + e.message); }
    });
    window.addEventListener('DOMContentLoaded', () => {
      const canvas = window.document.getElementById('canvas');
      Object.defineProperty(canvas, 'offsetWidth',  { value: 640 });
      Object.defineProperty(canvas, 'offsetHeight', { value: 535 });
      canvas.getBoundingClientRect = () => ({ left:0, top:0, right:640, bottom:535, width:640, height:535, x:0, y:0, toJSON(){} });
    });
  },
});
const { window } = dom;
window.addEventListener('error', e => errors.push('window.onerror: ' + e.message));

const canvas = window.document.getElementById('canvas');
function fire(type, x, y){ canvas.dispatchEvent(new window.MouseEvent(type, { clientX:x, clientY:y, bubbles:true, cancelable:true, view:window })); }
function clickAt(x, y){ fire('mouseenter', x, y); fire('mousemove', x, y); fire('click', x, y); }
async function battleClick(x, y) {
  fire('mouseenter', x, y); fire('mousemove', x, y);
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    await sleep(25);
    const G0 = window.__probe.g, M0 = window.__probe.m;
    const wantX = x + G0.viewportX - G0.viewportLeft;
    if (Math.abs(M0.gameX - wantX) < 0.5 && Math.abs(M0.gameY - (y + G0.viewportY - G0.viewportTop)) < 0.5) break;
  }
  fire('mousemove', x, y);
  fire('click', x, y);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const P = () => window.__probe;
const g = () => P().g;
function centerOn(wx, wy) {
  const G = g();
  const mw = G.currentLevel.mapImage.width, mh = G.currentLevel.mapImage.height;
  const vw = G.viewportWidth || 480, vh = G.viewportHeight || 480;
  G.viewportX = Math.max(0, Math.min(mw - vw, wx - vw / 2));
  G.viewportY = Math.max(0, Math.min(mh - vh, wy - vh / 2));
}
function savePng(name) {
  const url = canvas.toDataURL('image/png');
  const p = OUT + '/' + name;
  fs.writeFileSync(p, Buffer.from(url.split(',')[1], 'base64'));
  console.log('saved', p);
}
function saveCrop(name, x, y, w, h) {
  return new Promise(res => {
    const { createCanvas, Image } = require('canvas');
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    w = Math.min(Math.round(w), 640 - x); h = Math.min(Math.round(h), 535 - y);
    const img = new Image();
    img.onload = () => {
      const c2 = createCanvas(w, h);
      c2.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
      const p = OUT + '/' + name;
      fs.writeFileSync(p, Buffer.from(c2.toDataURL('image/png').split(',')[1], 'base64'));
      console.log('saved', p, w + 'x' + h);
      res();
    };
    img.onerror = e => { console.log('crop fail', name, e); res(); };
    img.src = canvas.toDataURL('image/png');
  });
}
const clamp = (lo, hi, v) => Math.max(lo, Math.min(hi, v));

(async () => {
  await sleep(3500);
  if (g().state != 'menu') throw new Error('boot failed: ' + g().state);

  // ---- 1. skirmish screen with SCUD doctrine on ----
  clickAt(320, 346);   // SKIRMISH
  await sleep(700);
  clickAt(320, 331);   // SCUD row
  await sleep(500);
  if (g().scudMode !== true) throw new Error('scud toggle failed');
  savePng('scud.png');

  // ---- 2. launch battle ----
  clickAt(320, 376);   // LAUNCH
  await sleep(900);
  clickAt(320, 300);   // skip typewriter
  await sleep(500);
  clickAt(320, 300);   // commence
  await sleep(1500);
  if (g().state != 'play') throw new Error('battle did not start: ' + g().state);

  // dismiss the objective reminder box (Ok button at ~320,317) so it
  // doesn't cover the battle screenshots
  for (let i = 0; i < 4 && g().messageVisible; i++) { clickAt(320, 317); await sleep(250); }
  await sleep(200);

  const gs = g().gridSize;

  // ---- 3. enemy minefield (fog: reveal it with player gunboats on the lane) ----
  let mines = g().units.filter(u => u.name == 'mine');
  const pTeam = g().currentLevel.team;
  if (mines.length) {
    const pos = [];
    if (mines.length >= 3) {
      pos.push([(mines[0].x + mines[1].x) / 2, (mines[0].y + mines[1].y) / 2]);
      pos.push([(mines[1].x + mines[2].x) / 2, (mines[1].y + mines[2].y) / 2]);
    } else {
      for (const m of mines) pos.push([m.x, m.y + 3]);
    }
    for (const rp of pos) {
      // patrol-locked ship: small oscillation around the midpoint keeps its
      // sight arc (radius 5.5) covering the neighbouring mines
      const dx = pos[0][0] != pos[1][0] ? 0.75 : 0;
      const dy = pos[0][0] == pos[1][0] ? 0.75 : 0;
      const sb = P().sh.add({ team: pTeam, x: rp[0], y: rp[1],
        waypoints: [{ x: rp[0] - dx, y: rp[1] - dy }, { x: rp[0] + dx, y: rp[1] + dy }] });
      g().units.push(sb);
      if (!window.__probeRev) window.__probeRev = sb;
    }
    await sleep(1500);   // let the sight arcs clear the fog
    const cx = mines.reduce((s, m) => s + m.x, 0) / mines.length * gs;
    const cy = mines.reduce((s, m) => s + m.y, 0) / mines.length * gs;
    centerOn(cx, cy);
    await sleep(400);
    // crop to the water lane so the mines read at full size
    const laneY = mines[1].y * gs - g().viewportY + g().viewportTop;
    await saveCrop('mines.png', 0, laneY - 115, 640, 535 - (laneY - 115));
  } else { console.log('skip mines (no minefield on this map)'); }

  // ---- 4. mine detonation (explosion ring + core) ----
  const ship = window.__probeRev || g().units.find(u => u.isShip && u.team == pTeam) || g().units.find(u => u.isShip);
  if (ship) {
    centerOn(ship.x * gs, ship.y * gs);
    await sleep(300);
    const probeMine = P().v.add({ name: 'mine', team: ship.team == 'gdi' ? 'nod' : 'gdi', x: ship.x + 0.4, y: ship.y + 0.4 });
    g().units.push(probeMine);
    let boom = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) {
      await sleep(60);
      if (g().explosions.some(e => e.big)) { boom = true; break; }
      if (!g().units.includes(probeMine)) { boom = true; break; }
    }
    await sleep(80);   // let the ring expand one frame
    // crop a close-up on the blast so the shockwave ring + core read clearly
    const bx = ship.x * gs - g().viewportX + g().viewportLeft;
    const by = ship.y * gs - g().viewportY + g().viewportTop;
    await saveCrop('detonation.png', bx - 150, by - 105, 300, 210);
    if (!boom) console.log('warn: no detonation captured');
  } else { console.log('skip detonation (no ship)'); }

  // ---- 5. VTOL gunship in the air (selected, info card) ----
  const mcv = g().units.find(u => u.name == 'mcv');
  const vt = P().v.add({ name: 'vtol-gunship', x: clamp(1, 29, mcv.x + 2), y: clamp(1, 27, mcv.y + 2), orders: { type: 'guard' } });
  g().units.push(vt);
  await sleep(1200);
  centerOn(vt.x * gs, vt.y * gs);
  await sleep(250);
  const sx = vt.x * gs - g().viewportX + g().viewportLeft;
  const sy = vt.y * gs - g().viewportY + g().viewportTop;
  await battleClick(sx, sy);
  if (g().selectedUnits.length == 1 && g().selectedUnits[0] === vt) {
    const mg2 = g().currentLevel.mapGrid;
    const isLand = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi > 30 || yi > 30) return false;
      const c = mg2[yi] ? mg2[yi][xi] : undefined;
      return c !== 'water' && c !== 'mountain';
    };
    const cands = [[vt.x + 5, vt.y], [vt.x - 5, vt.y], [vt.x, vt.y + 5], [vt.x, vt.y - 5],
                   [vt.x + 4, vt.y + 4], [vt.x - 4, vt.y + 4], [vt.x + 4, vt.y - 4], [vt.x - 4, vt.y - 4]];
    for (const c of cands) {
      if (Math.hypot(c[0] - vt.x, c[1] - vt.y) < 4) continue;
      if (isLand(c[0], c[1])) {
        await battleClick(c[0] * gs - g().viewportX + g().viewportLeft, c[1] * gs - g().viewportY + g().viewportTop);
        break;
      }
    }
    await sleep(3500);
    centerOn(vt.x * gs, vt.y * gs);
    await sleep(300);
    savePng('vtol.png');
  } else {
    console.log('warn: vtol select failed, still capturing');
    centerOn(vt.x * gs, vt.y * gs);
    await sleep(300);
    savePng('vtol.png');
  }

  // ---- 6. tiberium glow (mature vein) ----
  let vein = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    vein = g().overlay.filter(o => o.name == 'tiberium' && (o.stage || 0) >= 5)
                      .sort((a, b) => b.stage - a.stage)[0];
    if (vein) break;
    await sleep(500);
  }
  if (vein) {
    centerOn(vein.x * gs + gs / 2, vein.y * gs + gs / 2);
    await sleep(400);
    savePng('tiberium.png');
  } else { console.log('skip tiberium (no mature vein)'); }

  // ---- 7. save a real replay entry, then the menu screens ----
  g().replaySave();
  g().state = 'menu';
  await sleep(600);

  clickAt(115, 411);   // SETTINGS
  await sleep(500);
  if (g().state == 'settings') savePng('settings.png');
  clickAt(320, 456);   // BACK
  await sleep(400);

  clickAt(320, 411);   // MISSION EDITOR
  await sleep(600);
  if (g().state == 'editor') savePng('editor.png');
  const eback = (g().menuRects || []).find(r => r.kind == 'eback');
  if (eback) clickAt(eback.x + eback.w / 2, eback.y + eback.h / 2);
  await sleep(400);

  clickAt(525, 411);   // REPLAYS
  await sleep(600);
  if (g().state == 'replay') savePng('replays.png');
  console.log('replays listed:', g().replayList.length);

  console.log('DONE errors=' + errors.length);
  if (errors.length) console.log(errors.slice(0, 8).join('\n'));
  process.exit(0);
})().catch(e => { console.log('HARNESS-FAIL', e && e.stack || e); process.exit(1); });
