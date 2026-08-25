#!/usr/bin/env node
// Headless smoke test for Operation Silent Dawn (Engine v2.1 + v3).
//
// Boots the real game in jsdom (with node-canvas for a real 2D context),
// drives the UI with synthetic mouse events, and verifies:
//   1. skirmish battle launches and animates (classic flow)
//   2. SCUD mixed doctrine (enemy garrison factionRow + AI {name,row} pools)
//   3. enemy naval mines spawn on water-lane maps
//   4. replay determinism (same seed + input stream => identical state)
//   5. VTOL gunship (spawn, select, move order, flies)
//   6. naval mine detonates on ship contact
//   7. tiberium growth over time
//   8. tactical hotkeys (A / T / X / ESC)
//   9. settings screen (toggle + persist + restore)
//  10. mission editor screen (field cycling)
//  11. replays screen (saved battle listed)
//
// Usage:
//   cd tools && npm install
//   node smoke_test.js
//
// Exits 0 on success, 1 on failure.

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const gameDir = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => {
  const msg = String(e.message || e);
  if (msg.includes('HTMLMediaElement')) return; // expected: jsdom has no audio
  errors.push('jsdomError: ' + msg + (e.detail && e.detail.stack ? '\n' + String(e.detail.stack).split('\n').slice(0, 5).join('\n') : ''));
});
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

let rafCount = 0;
const dom = new JSDOM(html, {
  url: 'file://' + gameDir + '/index.html',
  resources: 'usable',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      origRaf((ts) => {
        rafCount++;
        try { cb(ts); }
        catch (e) { errors.push('RAF-THREW: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 6).join('\n')); }
        // post-tick hook: lets the test capture state at exact logic ticks
        if (window.__afterTick && window.__afterTick.fn) {
          const f = window.__afterTick.fn; window.__afterTick.fn = null;
          try { f(); } catch (e) { errors.push('CAP-THREW: ' + e.message); }
        }
      });
    window.addEventListener('DOMContentLoaded', () => {
      const canvas = window.document.getElementById('canvas');
      // jsdom has no layout: fake the CSS box so the game's mouse math works
      Object.defineProperty(canvas, 'offsetWidth',  { value: 640 });
      Object.defineProperty(canvas, 'offsetHeight', { value: 535 });
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 640, bottom: 535, width: 640, height: 535, x: 0, y: 0, toJSON() {} });
    });
  },
});

const { window } = dom;
window.addEventListener('error', e =>
  errors.push('window.onerror: ' + e.message + '\n' + (e.error && e.error.stack || '').split('\n').slice(0, 5).join('\n')));

const canvas = window.document.getElementById('canvas');
function fire(type, x, y, extra) {
  canvas.dispatchEvent(new window.MouseEvent(type, Object.assign({ clientX: x, clientY: y, bubbles: true, cancelable: true, view: window }, extra || {})));
}
function clickAt(x, y) { fire('mouseenter', x, y); fire('mousemove', x, y); fire('click', x, y); }
// in-battle click: mousemove, wait until the frame loop has refreshed
// mouse.gameX to this position (mouse.gridX is derived from gameX inside
// mousemove), then re-fire mousemove + click so gridX is exact
async function battleClick(x, y) {
  const P0 = () => window.__probe;
  fire('mouseenter', x, y); fire('mousemove', x, y);
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    await sleep(25);
    const G0 = P0().g, M0 = P0().m;
    const wantX = x + G0.viewportX - G0.viewportLeft;
    if (Math.abs(M0.gameX - wantX) < 0.5 && Math.abs(M0.gameY - (y + G0.viewportY - G0.viewportTop)) < 0.5) break;
  }
  fire('mousemove', x, y);
  fire('click', x, y);
}
function rightClickAt(x, y) { fire('mouseenter', x, y); fire('mousemove', x, y); fire('contextmenu', x, y); }
function keyPress(code) {
  window.document.dispatchEvent(new window.KeyboardEvent('keypress', { which: code, keyCode: code, bubbles: true, cancelable: true }));
}
function battleHash() {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let sum = 0;
  for (let y = 35; y < 515; y += 5)
    for (let x = 0; x < 616; x += 5) {
      const i = (y * canvas.width + x) * 4;
      sum += d[i] + d[i + 1] + d[i + 2];
    }
  return sum % 100000;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? '  OK  ' : ' FAIL ') + name + (detail ? '   [' + detail + ']' : ''));
}

// ---- deterministic state snapshot (positions to 2 decimals, HP, counts) ----
function snap() {
  const g = window.__probe.g;
  const us = g.units.map(u => [u.name, u.team, +u.x.toFixed(2), +u.y.toFixed(2), u.health | 0, (u.orders && u.orders.type) || '']).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const bs = g.buildings.map(b => [b.name, b.team, b.x, b.y, b.status || '']).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const ts = g.turrets.map(t => [t.name, t.team, t.x, t.y]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const ovs = g.overlay.map(o => [o.name, o.x, o.y, o.stage | 0]).sort((a, b) => a[1] < b[1] ? -1 : 1);
  return JSON.stringify({ us, bs, ts, ovs, credits: g.ai ? Math.round(g.ai.credits) : -1, tick: g.tick });
}
function waitTick(target, timeoutMs) {
  const t0 = Date.now();
  return new Promise(res => {
    (function poll() {
      if (window.__probe.g.tick >= target) return res();
      if (Date.now() - t0 > timeoutMs) return res('timeout');
      setTimeout(poll, 100);
    })();
  });
}
// Run `fn` exactly once, after the logic tick when game.tick reaches >= target
function captureAtTick(target, fn, timeoutMs) {
  window.__afterTick = window.__afterTick || { fn: null };
  const t0 = Date.now();
  return new Promise(res => {
    const arm = () => {
      window.__afterTick.fn = function () {
        if (window.__probe.g.tick >= target) { fn(window.__probe.g.tick); res(); }
        else if (Date.now() - t0 > (timeoutMs || 30000)) { res(null); }
        else { arm(); }
      };
    };
    arm();
  });
}
function tibStageSum() {
  const g = window.__probe.g;
  let s = 0;
  for (const o of g.overlay) if (o.name == 'tiberium') s += (o.stage || 0);
  return s;
}

(async () => {
  const P = () => window.__probe;
  const g = () => P().g;
  let settingsHash = undefined, editorHash = undefined;

  // ---------- 1. boot to main menu ----------
  await sleep(3500);
  const menuHash = battleHash();
  check('game booted to menu', g().state == 'menu' && menuHash > 0, 'state=' + g().state + ' hash=' + menuHash);

  // ---------- 2. SCUD skirmish ----------
  clickAt(320, 346);            // SKIRMISH
  await sleep(700);
  clickAt(320, 331);            // ENEMY DOCTRINE : SCUD row
  await sleep(400);
  check('SCUD doctrine toggled', g().scudMode === true);
  clickAt(320, 376);            // LAUNCH
  await sleep(900);
  clickAt(320, 300);            // skip typewriter
  await sleep(500);
  clickAt(320, 300);            // commence operation
  await sleep(1500);
  const inBattle = g().state == 'play';
  check('battle running', inBattle, 'state=' + g().state);
  if (!inBattle) throw new Error('battle did not start');

  const mines = g().units.filter(u => u.name == 'mine');
  check('enemy minefield planted (lane map)', mines.length >= 3, 'mines=' + mines.length);
  check('SCUD AI mixed doctrine pool', g().ai && g().ai.scud === true && g().ai.vehicles.some(v => v && v.name && v.row),
    'ai.scud=' + (g().ai && g().ai.scud));
  const mixed = g().units.filter(u => u.factionRow);
  check('mixed garrison present (factionRow)', mixed.length >= 1, 'units=' + mixed.map(u => u.name + ':' + u.factionRow).join(','));

  // ---------- 3. replay determinism ----------
  // capture the exact post-tick state at tick T, save the replay, restart the
  // same seeded battle, and capture the same tick again - states must match.
  const T = g().tick + 1;
  let s1 = null, s2 = null;
  await captureAtTick(T, t => { s1 = snap(); });
  g().replaySave();
  const saved = g().replayList && g().replayList.length;
  check('replay saved', saved >= 1, 'library=' + saved);
  g().replayPlay(0);
  await captureAtTick(T, t => { s2 = snap(); });
  check('replay deterministic (state @ tick ' + T + ')', s1 && s2 && s1 === s2,
    s1 && s2 && s1 === s2 ? 'identical' : 'DIVERGED: ' + (s1 && s2 ? firstDiff(s1, s2) : 'no capture'));
  // let the replay run to completion, then the battle goes live
  await sleep(3000);
  check('replay finished, battle live', g().state == 'play' && g().replay === null, 'replay=' + !!g().replay);

  // ---------- 4. VTOL gunship ----------
  const mcv = g().units.find(u => u.name == 'mcv');
  const vt = P().v.add({ name: 'vtol-gunship', x: Math.min(28, mcv.x + 2), y: Math.min(24, mcv.y + 2), orders: { type: 'guard' } });
  g().units.push(vt);
  await sleep(1500);   // flies + renders for a while
  // center the camera on the VTOL so the click lands inside the game viewport
  const gs = g().gridSize;
  const mw = g().currentLevel.mapImage.width, mh = g().currentLevel.mapImage.height;
  const vw = g().viewportWidth || 480, vh = g().viewportHeight || 450;
  g().viewportX = Math.max(0, Math.min(mw - vw, vt.x * gs - vw / 2));
  g().viewportY = Math.max(0, Math.min(mh - vh, vt.y * gs - vh / 2));
  await sleep(250);
  const sx = vt.x * gs - g().viewportX + g().viewportLeft;
  const sy = vt.y * gs - g().viewportY + g().viewportTop;
  await battleClick(sx, sy);
  const selectedVt = g().selectedUnits.length == 1 && g().selectedUnits[0] === vt;
  check('VTOL selectable (info card target)', selectedVt, 'selected=' + g().selectedUnits.length);
  const p0 = { x: vt.x, y: vt.y };
  // pick a visible, open destination a few cells away (base area is clear)
  const mg2 = g().currentLevel.mapGrid;
  const isLand = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi > 30 || yi > 30) return false;
    const c = mg2[yi] ? mg2[yi][xi] : undefined;
    return c !== 'water' && c !== 'mountain';
  };
  const cands = [[vt.x + 5, vt.y], [vt.x - 5, vt.y], [vt.x, vt.y + 5], [vt.x, vt.y - 5],
                 [vt.x + 4, vt.y + 4], [vt.x - 4, vt.y + 4], [vt.x + 4, vt.y - 4], [vt.x - 4, vt.y - 4]];
  let dest = null;
  for (const c of cands) {
    if (Math.hypot(c[0] - vt.x, c[1] - vt.y) < 4) continue;
    if (isLand(c[0], c[1])) { dest = c; break; }
  }
  if (dest) {
    const dxp = dest[0] * gs - g().viewportX + g().viewportLeft, dyp = dest[1] * gs - g().viewportY + g().viewportTop;
    await battleClick(dxp, dyp);
  }
  await sleep(4000);
  const moved = Math.hypot(vt.x - p0.x, vt.y - p0.y);
  check('VTOL flies (move order)', moved > 3, 'moved=' + moved.toFixed(1) + ' grids, order=' + (vt.orders && vt.orders.type) + ' status=' + vt.status);

  // ---------- 5. mine detonation ----------
  const ship = g().units.find(u => u.isShip);
  let mineHit = null;
  if (ship) {
    const mine = P().v.add({ name: 'mine', team: ship.team == 'gdi' ? 'nod' : 'gdi', x: ship.x + 0.4, y: ship.y + 0.4 });
    g().units.push(mine);
    await sleep(5000);
    const shipGone = !g().units.includes(ship);
    const shipDamaged = g().units.includes(ship) && ship.health < ship.hitPoints;
    check('mine detonates on ship contact', !g().units.includes(mine) && (shipGone || shipDamaged),
      'mineAlive=' + g().units.includes(mine) + ' shipGone=' + shipGone + ' shipHP=' + (g().units.includes(ship) ? ship.health : 'n/a'));
  } else {
    check('mine detonates on ship contact', false, 'no ship found on map');
  }

  // ---------- 6. tiberium growth ----------
  const tib0 = tibStageSum();
  await sleep(15000);
  const tib1 = tibStageSum();
  check('tiberium grows over time', tib1 > tib0, 'stages ' + tib0 + ' -> ' + tib1);

  // ---------- 7. hotkeys ----------
  keyPress(97);   // A
  await sleep(200);
  const selAll = g().selectedUnits.length;
  check('A = select all ground units', selAll >= 3, 'selected=' + selAll);
  keyPress(116);  // T
  await sleep(200);
  const halted = g().selectedUnits.every(u => u.orders && u.orders.type == 'guard');
  check('T = halt selected', halted);
  keyPress(120);  // X
  await sleep(200);
  const sellOn = P().s.sellMode === true;
  keyPress(27);   // ESC
  await sleep(200);
  check('X = sell mode toggle', sellOn, 'sellMode after X=' + P().s.sellMode);
  check('ESC = clear selection', g().selectedUnits.length === 0);
  keyPress(120);  // X again - restore sell mode off

  // ---------- 8. settings screen ----------
  g().state = 'menu';
  await sleep(600);
  clickAt(115, 411);            // SETTINGS
  await sleep(400);
  const inSettings = g().state == 'settings';
  settingsHash = battleHash();
  check('settings screen opens', inSettings, 'state=' + g().state + ' hash=' + settingsHash);
  let st0 = null, st1 = null;
  try { st0 = JSON.parse(window.localStorage.getItem('osdSettings') || '{}'); } catch (e) {}
  clickAt(320, 108);            // RENDER SCALE row (auto -> 1)
  await sleep(400);
  try { st1 = JSON.parse(window.localStorage.getItem('osdSettings') || '{}'); } catch (e) {}
  check('settings persist to localStorage', st0 && st1 && st0.scale != st1.scale,
    (st0 && st0.scale) + ' -> ' + (st1 && st1.scale));
  // restore AUTO (cycle: 1 -> 2 -> auto)
  clickAt(320, 108); await sleep(250);
  clickAt(320, 108); await sleep(250);
  clickAt(320, 456);            // BACK
  await sleep(400);
  check('settings BACK to menu', g().state == 'menu');

  // ---------- 9. mission editor screen ----------
  clickAt(320, 411);            // MISSION EDITOR
  await sleep(600);
  const inEditor = g().state == 'editor';
  editorHash = battleHash();
  check('editor screen opens', inEditor, 'state=' + g().state + ' hash=' + editorHash);
  const hE0 = battleHash();
  const efield = (g().menuRects || []).find(r => r.kind == 'efield');
  if (efield) clickAt(efield.x + efield.w / 2, efield.y + efield.h / 2);
  await sleep(500);
  const hE1 = battleHash();
  check('editor field cycles (screen changes)', hE0 != hE1, hE0 + ' -> ' + hE1);
  const eback = (g().menuRects || []).find(r => r.kind == 'eback');
  if (eback) clickAt(eback.x + eback.w / 2, eback.y + eback.h / 2);
  await sleep(400);
  check('editor BACK to menu', g().state == 'menu');

  // ---------- 10. replays screen ----------
  clickAt(525, 411);            // REPLAYS
  await sleep(600);
  check('replays screen opens with saved battle', g().state == 'replay' && g().replayList.length >= 1,
    'state=' + g().state + ' saved=' + g().replayList.length);
  const rback = (g().menuRects || []).find(r => r.kind == 'rback');
  if (rback) clickAt(rback.x + rback.w / 2, rback.y + rback.h / 2);
  await sleep(400);

  // ---------- summary ----------
  await sleep(500);
  const hMenu2 = battleHash();
  check('UI navigated (screens distinct)', settingsHash !== undefined && editorHash !== undefined
    && hMenu2 != settingsHash && hMenu2 != editorHash && settingsHash != editorHash,
    'menu=' + hMenu2 + ' settings=' + settingsHash + ' editor=' + editorHash);
  check('render loop healthy', rafCount > 200, 'raf=' + rafCount);
  const errs = errors.slice(0, 8);
  check('no runtime errors', errs.length === 0, errs.join(' | ').slice(0, 300));

  const failed = results.filter(r => !r.ok);
  console.log('\n=== ' + (results.length - failed.length) + '/' + results.length + ' checks passed, ' + errs.length + ' runtime errors ===');
  process.exit(failed.length === 0 && errs.length === 0 ? 0 : 1);
})().catch(e => {
  console.log('HARNESS-FAIL', e && e.stack || e);
  process.exit(1);
});

function firstDiff(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] != b[i]) return 'char@' + i + ': ' + a.slice(Math.max(0, i - 30), i + 30) + ' vs ' + b.slice(Math.max(0, i - 30), i + 30);
  }
  return 'length ' + a.length + ' vs ' + b.length;
}
