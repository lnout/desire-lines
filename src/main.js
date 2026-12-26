import { Sim, W, H, N, T, PRICES, DAY_START, DAY_HOURS, DAY_SECONDS, INSPECTION_DAY, cyclistsPerDay } from './sim.js';
import { LEVELS } from './levels.js';
import { PERSONAS } from './personas.js';
import { Renderer } from './render.js';
import { inspect, lawnHealth } from './report.js';

const SIM_RATE = 6;              // sim-seconds per real second at 1×
const $ = (id) => document.getElementById(id);
const money = (v) => (v >= 1e6 ? '∞' : `$${Math.round(v).toLocaleString('en-NZ')}`);

// ------------------------------------------------------------------ tools
const ICONS = {
  inspect: '<path d="M6 3l12 9-5.5 1.2L16 19l-2.4 1.2-3-5.8L6 18z" fill="currentColor"/>',
  path: '<rect x="3" y="3" width="8" height="8" rx="1" fill="#dcd4c2"/><rect x="13" y="3" width="8" height="8" rx="1" fill="#cdc4b0"/><rect x="3" y="13" width="8" height="8" rx="1" fill="#cdc4b0"/><rect x="13" y="13" width="8" height="8" rx="1" fill="#dcd4c2"/>',
  shared: '<rect x="2" y="4" width="20" height="16" rx="2" fill="#c9cdc4"/><path d="M12 5v14" stroke="#8a8f88" stroke-width="1.4" stroke-dasharray="2.5 2"/><circle cx="7" cy="10" r="1.6" fill="#4b5150"/><path d="M7 12v4M5.5 13.5h3" stroke="#4b5150" stroke-width="1.3"/><circle cx="15.2" cy="14.5" r="1.9" fill="none" stroke="#4b5150" stroke-width="1.2"/><circle cx="19.2" cy="14.5" r="1.9" fill="none" stroke="#4b5150" stroke-width="1.2"/><path d="M15.2 14.5l2-3h2" stroke="#4b5150" stroke-width="1.2" fill="none"/>',
  cycleway: '<rect x="2" y="4" width="20" height="16" rx="2" fill="#b04a3c"/><circle cx="8" cy="14" r="3" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="16" cy="14" r="3" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M8 14l3-5h4l1 5M11 9h-1.5" stroke="#fff" stroke-width="1.5" fill="none" stroke-linejoin="round"/>',
  crossing: '<rect x="2" y="3" width="20" height="18" rx="2" fill="#4a4d52"/><g fill="#fff"><rect x="4" y="5.5" width="16" height="2.4"/><rect x="4" y="10.8" width="16" height="2.4"/><rect x="4" y="16.1" width="16" height="2.4"/></g>',
  parking: '<path d="M5 20V11a4 4 0 0 1 8 0v9M11 20V11a4 4 0 0 1 8 0v9" stroke="#c9ced6" stroke-width="2" fill="none"/><path d="M3 20.5h18" stroke="#8a9099" stroke-width="1.6"/>',
  fence: '<g fill="#b98a5a"><rect x="4" y="4" width="3" height="17"/><rect x="10.5" y="4" width="3" height="17"/><rect x="17" y="4" width="3" height="17"/><rect x="2" y="8" width="20" height="2.4"/><rect x="2" y="14" width="20" height="2.4"/></g>',
  hedge: '<g fill="#5e9a4a"><circle cx="7" cy="14" r="5"/><circle cx="17" cy="14" r="5"/><circle cx="12" cy="10" r="6"/></g><circle cx="10" cy="8" r="2" fill="#8fd47a"/>',
  flowers: '<g fill="#f06aa0"><circle cx="12" cy="6.5" r="3"/><circle cx="17.5" cy="11" r="3"/><circle cx="6.5" cy="11" r="3"/><circle cx="9" cy="16.5" r="3"/><circle cx="15" cy="16.5" r="3"/></g><circle cx="12" cy="12" r="2.6" fill="#ffd23f"/>',
  sign: '<rect x="11" y="10" width="2.4" height="12" fill="#b98a5a"/><rect x="3" y="3" width="18" height="10" rx="1" fill="#f7f3e6" stroke="#c0392b" stroke-width="1.6"/><path d="M6 8h12" stroke="#c0392b" stroke-width="1.6"/>',
  turf: '<path d="M3 20h18M6 20c0-5 1-8 3-11M10 20c0-6 .5-9 2-13M14 20c0-5 1-8 3-10M18 20c0-3 .5-5 2-7" stroke="#8fd47a" stroke-width="2" fill="none" stroke-linecap="round"/>',
  bulldoze: '<path d="M4 18h12l3-6h-6l-1-4H6z" fill="#f2c230"/><circle cx="7" cy="19" r="2.2" fill="#e8eedd"/><circle cx="14" cy="19" r="2.2" fill="#e8eedd"/><path d="M19 12l3 6" stroke="#f2c230" stroke-width="2"/>',
};
const TOOLS = [
  { id: 'inspect', name: 'Look', key: '1' },
  { id: 'path', name: 'Footpath', key: '2', unit: '/m²', line: true, color: 'rgba(240,232,210,0.75)' },
  { id: 'shared', name: 'Shared path', key: '3', unit: '/m²', line: true, color: 'rgba(200,206,196,0.85)' },
  { id: 'cycleway', name: 'Cycleway', key: '4', unit: '/m²', line: true, color: 'rgba(176,74,60,0.8)' },
  { id: 'crossing', name: 'Zebra crossing', key: '5', unit: '/m²' },
  { id: 'parking', name: 'Bike parking', key: '6', unit: '' },
  { id: 'fence', name: 'Fence', key: '7', unit: '/m', line: true, color: 'rgba(160,110,60,0.75)' },
  { id: 'hedge', name: 'Hedge', key: '8', unit: '/m', line: true, color: 'rgba(60,120,50,0.8)' },
  { id: 'flowers', name: 'Flowerbed', key: '9', unit: '/m²', line: true, color: 'rgba(240,106,160,0.7)' },
  { id: 'sign', name: '"Keep off" sign', key: '0', unit: '' },
  { id: 'turf', name: 'Re-turf', key: '-', unit: '/m²', color: 'rgba(120,200,90,0.6)' },
  { id: 'bulldoze', name: 'Bulldoze', key: '=', unit: '/m²', color: 'rgba(242,194,48,0.55)' },
];
const toolById = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

const TIPS = [
  'Watch first: people show you where the paths should go.',
  'Commuters cut corners first. Everyone else follows the mud.',
  'Prams, bikes and retirees hate grass. Commuters hate detours.',
  'A fence across a desire line is just a hurdle with extra steps.',
  'Flowerbeds on a desire line do not survive.',
  'Turn on the heatmap (H) to see where the footfall goes.',
  '"Pave worn trails" turns the mud people made into proper paths.',
  'Untrodden dirt grows back in about two weeks.',
];

// ------------------------------------------------------------------ state
const ui = {
  tool: 'inspect', brush: 2, mode: 'line', speed: 1, prevSpeed: 1, heat: 0,
  bubbles: [], preview: null, hoverId: 0, forceGround: true, followId: 0, trail: [], trailAt: 0,
};
let sim = null, levelIdx = 0, renderer = null, acc = 0, last = performance.now();
let drag = null, modal = false, hintTimer = 0, hintUntil = 0, tipIdx = 0;
let subs = [], history = { lawn: [], happy: [] };

const store = {
  get() { try { return JSON.parse(localStorage.getItem('desire-lines:v1') || '{}'); } catch { return {}; } },
  set(v) { try { localStorage.setItem('desire-lines:v1', JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const GRADE_RANK = { 'A+': 6, A: 5, B: 4, C: 3, D: 2, F: 1 };

// ------------------------------------------------------------------ title screen
let titleSim = null, titleRenderer = null;
function buildTitle() {
  const best = store.get();
  const cards = $('level-cards');
  cards.innerHTML = '';
  LEVELS.forEach((lvl, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'level-card'; b.id = `level-${lvl.id}`;
    const g = best[lvl.id];
    b.innerHTML = `<h3>${lvl.name}</h3><span class="badge ${g ? '' : 'none'}">${g || 'new'}</span>
      <p>${lvl.subtitle}</p><span class="lc-meta">${lvl.sandbox ? 'Unlimited budget' : `Budget ${money(lvl.budget)}`} · ${lvl.tripsPerDay} trips a day · ${cyclistsPerDay(lvl)} by bike</span>`;
    b.addEventListener('click', () => showBrief(i));
    cards.appendChild(b);
  });
  if (!titleSim) {
    titleSim = new Sim({
      id: 'title', budget: 0, tripsPerDay: 420, mix: { commuter: 3, student: 2, dogwalker: 1, jogger: 1, teen: 1 },
      build(b) {
        for (const [x, y] of [[60, 20], [80, 40], [70, 52], [88, 14]]) b.tree(x, y, 3);
        b.gate('a', 30, 0, 6, 1); b.gate('b', 95, 30, 1, 6); b.gate('c', 62, 63, 6, 1); b.gate('d', 0, 50, 1, 6); b.gate('e', 95, 58, 1, 5);
      },
    }, 99);
    for (let k = 0; k < 700; k++) { titleSim.step(0.25); if (k % 20 === 0) { titleSim.tick++; titleSim.refreshFields(2); } }
    titleRenderer = new Renderer($('title-bg'));
  }
  sizeTitle();
}
function sizeTitle() {
  if (!titleRenderer) return;
  const s = Math.max(window.innerWidth / W, window.innerHeight / H);
  titleRenderer.resize(W * s, H * s);
}

// ------------------------------------------------------------------ briefing & start
function showBrief(i) {
  levelIdx = i;
  const lvl = LEVELS[i];
  $('brief-title').textContent = lvl.name;
  $('brief-body').innerHTML = lvl.brief.map((p) => `<p>${p}</p>`).join('');
  $('brief-facts').innerHTML = `
    <div><dt>Budget</dt><dd>${lvl.sandbox ? 'Unlimited' : money(lvl.budget)}</dd></div>
    <div><dt>Footfall</dt><dd>${lvl.tripsPerDay}/day</dd></div>
    <div><dt>Cyclists</dt><dd>${cyclistsPerDay(lvl)}/day</dd></div>
    <div><dt>Inspection</dt><dd>Day ${INSPECTION_DAY}</dd></div>`;
  $('brief').hidden = false;
  $('brief-go').focus();
}

function startLevel(i) {
  levelIdx = i;
  sim = new Sim(LEVELS[i], (Date.now() % 100000) + i);
  subs = []; history = { lawn: [], happy: [] };
  ui.bubbles = []; ui.forceGround = true; ui.preview = null; ui.followId = 0; ui.trail = [];
  acc = 0;
  $('feed').innerHTML = ''; $('feed-empty').hidden = false; $('sub-count').textContent = '0';
  $('level-name').textContent = LEVELS[i].name;
  $('title-screen').hidden = true; $('brief').hidden = true; $('report').hidden = true;
  modal = false;
  setTool('inspect');
  setSpeed(1);
  onResize();
  hint('The park is open. Watch where people walk, then pick a tool and drag on the lawn.', 9000);
  updateHud(true);
}

function goHome() {
  sim = null; modal = false;
  $('report').hidden = true; $('brief').hidden = true;
  $('title-screen').hidden = false;
  buildTitle();
}

// ------------------------------------------------------------------ toolbar
function buildTools() {
  const list = $('tool-list');
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tool'; b.id = `tool-${t.id}`; b.dataset.tool = t.id;
    b.title = `${t.name} (${t.key})`;
    const price = PRICES[t.id] != null ? `$${PRICES[t.id]}${t.unit}` : '';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[t.id]}</svg><span class="tool-name">${t.name}</span><span class="tool-price">${price}</span>`;
    b.addEventListener('click', () => setTool(t.id));
    list.appendChild(b);
  }
}

// Shared paths and cycleways are never narrower than this.
const MIN_WIDTH = { shared: 2, cycleway: 2 };
const brushFor = (tool) => Math.max(ui.brush, MIN_WIDTH[tool] || 1);

function setTool(id) {
  ui.tool = id; drag = null; ui.preview = null; ui.crossingPlan = null;
  $('brush-1').disabled = !!MIN_WIDTH[id];
  $('brush-1').title = MIN_WIDTH[id] ? 'Shared paths and cycleways are at least 2 m wide' : '';
  setSeg('#brush-seg', 'brush', brushFor(id));
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === id));
  const t = toolById[id];
  const brushable = ['path', 'shared', 'cycleway', 'fence', 'hedge', 'flowers', 'turf', 'bulldoze'].includes(id);
  $('brush-seg').classList.toggle('disabled', !brushable);
  $('mode-seg').classList.toggle('disabled', !t.line);
  $('view').className = id === 'inspect' ? 'cursor-inspect' : 'cursor-build';
  $('tooltip').hidden = true;
  const hints = {
    path: 'Footpath: for people on foot. Cyclists will ride it if there is nothing better, and nobody enjoys that.',
    shared: 'Shared path: walkers and cyclists together. Cheaper than two routes, but busy ones get near-misses.',
    cycleway: 'Cycleway: bikes only, fast and safe. Walkers keep off it unless it saves them a long way.',
    hedge: 'Hedges are cheaper than fences, until someone pushes through.',
    flowers: 'Flowerbeds look lovely and make people walk around them. Mostly.',
    sign: 'Click the lawn to place a sign. Careful people obey it. Teenagers take it as a dare.',
    crossing: 'Click a cycleway where people cross it. The zebra sizes itself and joins up nearby footpaths. Bikes give way there.',
    parking: 'Click near an entrance (dashed circles) to install a bike rack for 8 bikes. Cyclists hate having nowhere to lock up.',
    fence: 'Fences are the cheapest way to steer people. Most walk around. Some hop it and grumble.',
    turf: 'Paint over worn patches to re-turf them. People will wear them in again if it is their route.',
    bulldoze: `Drag over things you built for a 50% refund. Removing existing features costs $${PRICES.bulldoze}/m².`,
  };
  if (hints[id]) hint(hints[id], 5000);
}

function setSpeed(v) {
  if (v === 0 && ui.speed !== 0) ui.prevSpeed = ui.speed;
  ui.speed = v;
  document.querySelectorAll('.speed button').forEach((b) => b.classList.toggle('on', +b.dataset.speed === v));
}

function setSeg(sel, attr, val) {
  document.querySelectorAll(`${sel} button`).forEach((b) => b.classList.toggle('on', b.dataset[attr] === String(val)));
}

// ------------------------------------------------------------------ hints & toasts
function hint(text, ms = 4000) { $('hint').textContent = text; hintUntil = performance.now() + ms; }
function tickHint(now) {
  if (now > hintUntil && sim && !drag) {
    if (now - hintTimer > 14000) { hintTimer = now; hint(TIPS[tipIdx++ % TIPS.length], 7000); }
    else if (now > hintUntil) $('hint').textContent = '';
  }
}
function toast(title, body, tone = '') {
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  el.innerHTML = `<b>${title}</b>${body}`;
  $('toasts').appendChild(el);
  setTimeout(() => el.classList.add('out'), 5200);
  setTimeout(() => el.remove(), 5700);
}

// ------------------------------------------------------------------ geometry for brushes
function cellsAlong(a, b, width) {
  const set = new Set();
  const r = width / 2;
  const L = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.ceil(L * 3));
  for (let k = 0; k <= steps; k++) {
    const px = a.x + ((b.x - a.x) * k) / steps, py = a.y + ((b.y - a.y) * k) / steps;
    for (let y = Math.floor(py - r); y <= Math.floor(py + r); y++)
      for (let x = Math.floor(px - r); x <= Math.floor(px + r); x++) {
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        if (width === 1 ? (x === Math.floor(px) && y === Math.floor(py)) : (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= r * r + 0.15) set.add(y * W + x);
      }
  }
  return [...set];
}
// Snap a straight line to 0/45/90° when within a few degrees, so tidy paths are easy.
function snapLine(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, ang = Math.atan2(dy, dx), L = Math.hypot(dx, dy);
  const step = Math.PI / 4, snapped = Math.round(ang / step) * step;
  if (Math.abs(snapped - ang) < 0.06) return { x: a.x + Math.cos(snapped) * L, y: a.y + Math.sin(snapped) * L };
  return b;
}

function setPreview(cells, tool) {
  const ok = new Set(cells.filter((i) => sim.canBuild(tool, i)));
  const q = sim.quote(tool, cells);
  ui.preview = { cells, ok, color: toolById[tool].color, cost: q.total };
}

// ------------------------------------------------------------------ pointer
function cellAt(e) {
  const r = $('view').getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, px: e.clientX - r.left, py: e.clientY - r.top };
}

function onDown(e) {
  if (!sim || modal) return;
  const c = cellAt(e);
  const t = ui.tool;
  if (t === 'inspect') {
    // Click a walker to follow them and trace the route they really take.
    let best = null, bd = 1.8;
    for (const w of sim.walkers) { const d = Math.hypot(w.x - c.x, w.y - c.y); if (d < bd) { bd = d; best = w; } }
    ui.followId = best ? best.id : 0;
    ui.trail = best ? [[best.x, best.y]] : [];
    if (best) hint(`Following a ${PERSONAS[best.persona].label.toLowerCase()} to the ${sim.gates[best.dest].label}. Click empty lawn to stop.`, 4000);
    return;
  }
  $('view').setPointerCapture(e.pointerId);
  if (t === 'crossing') {
    const r = sim.placeCrossing(c.x, c.y);
    if (!r.ok) hint(r.reason, 2600);
    else {
      const joined = r.linked.filter(Boolean).length;
      hint(`Zebra crossing painted · ${money(r.cost)}${r.gap ? ` (incl. ${r.gap} m² of footpath to join it up)` : ''}${joined < 2 ? '. No footpath on one side yet.' : ''}`, 3500);
    }
    ui.crossingPlan = null; ui.forceGround = true; updateHud(true);
    return;
  }
  if (t === 'parking') {
    const r = sim.placeRack(Math.floor(c.x), Math.floor(c.y));
    hint(r.ok ? `Bike rack installed at the ${r.gate}.` : r.reason, 2600);
    updateHud(true);
    return;
  }
  if (t === 'sign') {
    const x = Math.floor(c.x), y = Math.floor(c.y);
    const r = sim.placeSign(x, y);
    if (!r.ok) hint(r.reason, 2500); else hint('Sign installed. Results may vary.', 2500);
    return;
  }
  if (toolById[t].line && ui.mode === 'line') drag = { a: c, b: c, line: true, spent: 0, n: 0 };
  else { drag = { a: c, b: c, line: false, spent: 0, n: 0 }; applyFree(c, c); }
}

function onMove(e) {
  if (!sim) return;
  const c = cellAt(e);
  const t = ui.tool;
  if (t === 'inspect') { inspectHover(c); return; }
  $('tooltip').hidden = true;
  if (t === 'crossing') {
    ui.preview = null;
    const plan = sim.planCrossing(c.x, c.y);
    ui.crossingPlan = plan.ok ? plan : null;
    if (plan.ok) showCost(c, `Zebra crossing · ${money(plan.cost)}`, plan.cost > sim.remaining);
    return;
  }
  if (t === 'sign' || t === 'parking') { ui.preview = null; return; }
  if (drag?.line) {
    drag.b = e.shiftKey ? c : snapLine(drag.a, c);
    const cells = cellsAlong(drag.a, drag.b, brushFor(ui.tool));
    setPreview(cells, t);
    const len = Math.hypot(drag.b.x - drag.a.x, drag.b.y - drag.a.y);
    showCost(c, `${Math.round(len)} m · ${ui.preview.cost < 0 ? `+${money(-ui.preview.cost)} refund` : money(ui.preview.cost)}`, ui.preview.cost > sim.remaining);
  } else if (drag) {
    applyFree(drag.b, c); drag.b = c;
    showCost(c, drag.spent < 0 ? `+${money(-drag.spent)} refund` : money(drag.spent), false);
  } else {
    setPreview(cellsAlong(c, c, brushFor(t)), t);
  }
}

function onUp() {
  if (!drag || !sim) return;
  if (drag.line) {
    const cells = cellsAlong(drag.a, drag.b, brushFor(ui.tool));
    const r = sim.build(ui.tool, cells);
    report(r);
  } else {
    report({ spent: drag.spent, n: drag.n, short: drag.short });
  }
  drag = null; ui.preview = null; $('tooltip').hidden = true;
  ui.forceGround = true;
}

function applyFree(a, b) {
  const r = sim.build(ui.tool, cellsAlong(a, b, brushFor(ui.tool)));
  drag.spent += r.spent; drag.n += r.n; drag.short = drag.short || r.short;
  if (r.n) ui.forceGround = true;
  if (ui.tool === 'bulldoze' && sim.removeSignNear(b.x, b.y)) hint('Sign removed. Half refunded.', 2000);
  if (ui.tool === 'bulldoze' && sim.removeRackNear(b.x, b.y)) hint('Bike rack removed. Half refunded.', 2000);
  if (ui.tool === 'bulldoze' && sim.removeCrossingNear(b.x, b.y)) hint('Zebra crossing removed. Half refunded.', 2000);
}

function report(r) {
  const name = { path: 'footpath', shared: 'shared path', cycleway: 'cycleway', crossing: 'zebra crossing', fence: 'fence', hedge: 'hedge', flowers: 'flowerbed', turf: 'fresh turf', bulldoze: 'demolition' }[ui.tool];
  if (r.n) hint(`${r.n} m² of ${name} · ${r.spent < 0 ? `${money(-r.spent)} refunded` : money(r.spent)}`, 2600);
  if (r.short) toast('Over budget', 'The Committee has declined to fund the rest. Bulldoze something for a refund, or build smarter.', 'warn');
  updateHud(true);
}

function showCost(c, text, bad) {
  const tt = $('tooltip');
  tt.hidden = false;
  tt.innerHTML = `<b style="color:${bad ? '#b8322a' : 'inherit'}">${text}</b>`;
  placeTip(c);
}
function placeTip(c) {
  const tt = $('tooltip'), stage = $('stage').getBoundingClientRect(), view = $('view').getBoundingClientRect();
  let x = view.left - stage.left + c.px + 16, y = view.top - stage.top + c.py + 16;
  if (x + tt.offsetWidth > stage.width - 8) x -= tt.offsetWidth + 32;
  if (y + tt.offsetHeight > stage.height - 8) y -= tt.offsetHeight + 32;
  tt.style.left = `${x}px`; tt.style.top = `${y}px`;
}

function inspectHover(c) {
  let best = null, bd = 1.6;
  for (const w of sim.walkers) { const d = Math.hypot(w.x - c.x, w.y - c.y); if (d < bd) { bd = d; best = w; } }
  const tt = $('tooltip');
  ui.hoverId = best ? best.id : 0;
  if (best) {
    const P = PERSONAS[best.persona];
    const grass = Math.round(best.onGrass), walked = Math.round(best.walked);
    tt.innerHTML = `<b><span class="dot" style="background:${P.color}"></span> ${P.label}, ${best.age}</b><br>
      ${sim.gates[best.origin].label} → <b>${sim.gates[best.dest].label}</b><br>
      <span class="tt-sub">Walked ${walked} m${walked ? `, ${grass} m of it on grass` : ''}${best.hops ? ` · hopped ${best.hops} fence${best.hops > 1 ? 's' : ''}` : ''}</span>`;
  } else {
    const x = Math.floor(c.x), y = Math.floor(c.y);
    if (x < 0 || y < 0 || x >= W || y >= H) { tt.hidden = true; return; }
    const i = y * W + x, t = sim.type[i];
    const wear = Math.round(sim.wear[i] * 100);
    const label = {
      [T.GRASS]: wear > 60 ? `Bare dirt · ${wear}% worn` : wear > 20 ? `Trodden lawn · ${wear}% worn` : 'Healthy lawn',
      [T.PATH]: sim.owned[i] ? 'Footpath (yours)' : 'Footpath (existing)',
      [T.SHARED]: sim.owned[i] ? 'Shared path (yours)' : 'Shared path',
      [T.CYCLEWAY]: sim.owned[i] ? 'Cycleway (yours)' : 'Cycleway',
      [T.CROSSING]: 'Zebra crossing',
      [T.PLAZA]: 'Paving', [T.GATE]: `Entrance: ${sim.gates[sim.gateOf[i] - 1]?.label ?? ''}${sim.gates[sim.gateOf[i] - 1]?.cycle ? ' (cycle route)' : ''}`,
      [T.WATER]: 'Water. Nobody walks here. Yet.', [T.FENCE]: 'Fence', [T.WALL]: 'Boundary wall',
      [T.HEDGE]: sim.health[i] > 0.15 ? `Hedge · ${Math.round(sim.health[i] * 100)}% intact` : 'Hole in the hedge',
      [T.FLOWERS]: sim.health[i] > 0.2 ? `Flowerbed · ${Math.round(sim.health[i] * 100)}% alive` : 'Trampled flowerbed',
      [T.BUILDING]: 'Building', [T.TREE]: 'Tree',
    }[t];
    tt.innerHTML = `<b>${label}</b>`;
  }
  tt.hidden = false;
  placeTip(c);
}

// ------------------------------------------------------------------ actions
function paveQuote() {
  const q = sim.quoteTrails(0.5);
  if (q.n < 6) { hint('No worn trails yet. Let people walk for a few days first.', 3500); return; }
  const mixNote = q.shared ? ` Trails cyclists use become shared path; the rest become footpath.` : '';
  $('pave-text').textContent = (q.afford < q.n
    ? `${q.n} m² of trail is worn in. You can afford ${q.afford} m² (the most-worn first).`
    : `Pave ${q.n} m² of worn trail for ${money(q.total)}?`) + mixNote;
  $('pave-confirm').hidden = false;
  $('pave-btn').hidden = true;
}
function paveConfirm(yes) {
  $('pave-confirm').hidden = true; $('pave-btn').hidden = false;
  if (!yes || !sim) return;
  const r = sim.paveTrails(0.5);
  if (r.n >= 20 && !sim.totals.pavedTrails) {
    sim.totals.pavedTrails = true;
    toast('Pave the Cowpaths', 'You built the paths people had already chosen. Planners have been told to do this since the 1960s.');
  }
  ui.forceGround = true;
  const prev = ui.tool; ui.tool = 'path';
  report({ ...r });
  ui.tool = prev;
}

function openReport(interim) {
  if (!sim) return;
  modal = true;
  const R = inspect(sim);
  const lvl = LEVELS[levelIdx];
  $('report-head').textContent = interim ? `INTERIM INSPECTION · Day ${sim.day}` : `INSPECTION REPORT · Day ${INSPECTION_DAY}`;
  $('report-title').textContent = lvl.name;
  $('report-grade').textContent = R.grade;
  $('report-grade').style.animation = 'none'; void $('report-grade').offsetWidth; $('report-grade').style.animation = '';
  $('report-headline').textContent = R.headline;
  $('report-metrics').innerHTML = R.metrics.map((m) => `<div class="metric"><span>${m.label}</span><span class="metric-bar"><i style="width:${Math.round(m.value * 100)}%"></i></span><b>${Math.round(m.value * 100)}%</b></div>`).join('')
    + `<div class="metric"><span><b style="text-align:left">Overall score</b></span><span></span><b>${R.score}</b></div>`;
  $('report-notes').innerHTML = R.notes.map((n) => `<li>${n}</li>`).join('');
  $('report-achv').innerHTML = R.achievements.map(([t, d]) => `<span title="${d}">${t}</span>`).join('');
  const picks = [];
  if (subs.length) {
    const sorted = [...subs].sort((a, b) => a.stars - b.stars);
    picks.push(sorted[0]);
    if (sorted.length > 2) picks.push(sorted[sorted.length - 1]);
    if (sorted.length > 4) picks.push(sorted[Math.floor(sorted.length / 2)]);
  }
  $('report-subs').innerHTML = picks.map((s) => `<blockquote>"${s.text}"<cite>Submission #${String(s.no).padStart(4, '0')} · ${s.who}</cite></blockquote>`).join('');
  $('report-next').hidden = levelIdx >= LEVELS.length - 1;
  $('report-keep').textContent = interim ? 'Back to the park' : 'Keep watching';
  $('report').hidden = false;
  $('report-next').hidden ? $('report-retry').focus() : $('report-next').focus();
  if (!interim || sim.day > INSPECTION_DAY) {
    const best = store.get();
    if (!best[lvl.id] || GRADE_RANK[R.grade] > GRADE_RANK[best[lvl.id]]) { best[lvl.id] = R.grade; store.set(best); }
  }
  ui.lastReport = { R, lvl };
}

async function copyResult() {
  const { R, lvl } = ui.lastReport || {};
  if (!R) return;
  const text = `Desire Lines · ${lvl.name}: grade ${R.grade} (${R.score}/100). ` + R.metrics.map((m) => `${m.label} ${Math.round(m.value * 100)}%`).join(', ') + '.';
  try { await navigator.clipboard.writeText(text); $('report-copy').textContent = 'Copied'; }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); $('report-copy').textContent = 'Copied'; } catch { $('report-copy').textContent = 'Select & copy'; }
    ta.remove();
  }
  setTimeout(() => { $('report-copy').textContent = 'Copy result'; }, 2000);
}

// ------------------------------------------------------------------ events from the sim
function handleEvents() {
  for (const e of sim.drainEvents()) {
    if (e.kind === 'say') {
      if (ui.speed > 4 || ui.bubbles.length >= 4) continue;
      const w = e.id ? sim.walkers.find((x) => x.id === e.id) : null;
      if (!w && e.x == null) continue;
      ui.bubbles.push({ id: e.id || 0, text: e.text, x: w ? w.x : e.x, y: w ? w.y : e.y, born: performance.now(), life: 3.2 });
    } else if (e.kind === 'submission') {
      addSubmission(e);
    } else if (e.kind === 'toast') {
      toast(e.title, e.body, e.tone === 'warn' ? 'warn' : '');
    } else if (e.kind === 'day') {
      history.lawn.push(lawnHealth(sim));
      const d = sim.days[sim.days.length - 1];
      history.happy.push(d.trips ? d.satSum / d.trips : 0);
      if (e.day === 3 && sim.totals.paved === 0 && !LEVELS[levelIdx].sandbox) hint('Trails are forming. Try "Pave worn trails", or draw your own paths.', 7000);
    } else if (e.kind === 'inspection') {
      setSpeed(0);
      openReport(false);
    }
  }
}

function addSubmission(s) {
  subs.push(s);
  if (subs.length > 400) subs.shift();
  const li = document.createElement('li');
  li.className = 'sub';
  const P = PERSONAS[s.persona];
  const hh = Math.floor(s.hour), mm = Math.floor((s.hour - hh) * 60);
  li.innerHTML = `<div class="sub-meta"><span>#${String(s.no).padStart(4, '0')}</span><span>Day ${s.day}, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}</span></div>
    <div class="sub-who"><span class="dot" style="background:${P.color}"></span>${s.who}</div>
    <div>${s.text}</div>
    <div class="stars" aria-label="${s.stars} of 5 stars">${'★'.repeat(s.stars)}<span class="off">${'★'.repeat(5 - s.stars)}</span></div>`;
  const feed = $('feed');
  feed.prepend(li);
  while (feed.children.length > 40) feed.lastChild.remove();
  $('feed-empty').hidden = true;
  $('sub-count').textContent = String(s.no);
}

// ------------------------------------------------------------------ HUD
let hudAt = 0;
function updateHud(force) {
  const now = performance.now();
  if (!sim || (!force && now - hudAt < 200)) return;
  hudAt = now;
  const h = sim.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  $('day').textContent = String(sim.day);
  $('day-sub').textContent = sim.day <= INSPECTION_DAY ? `of ${INSPECTION_DAY}` : 'inspected';
  $('clock').textContent = `${String(hh).padStart(2, '0')}:${String(Math.floor(mm / 10) * 10).padStart(2, '0')}`;
  const b = $('budget');
  b.textContent = money(sim.remaining);
  b.classList.toggle('low', !LEVELS[levelIdx].sandbox && sim.remaining < sim.budget * 0.1);

  const lawn = lawnHealth(sim);
  setVital('v-lawn', lawn, 0.6, 0.85);
  const d = sim.today.trips > 15 ? sim.today : sim.days[sim.days.length - 1];
  if (d && d.trips) {
    setVital('v-happy', d.satSum / d.trips, 0.6, 0.85);
    setVital('v-path', d.onPath / Math.max(1, d.onPath + d.onGrass), 0.5, 0.85);
    if (d.bikeTrips) setVital('v-bike', d.bikeSat / d.bikeTrips, 0.6, 0.85);
  }
  $('v-incidents').textContent = `${sim.totals.hops} · ${sim.totals.flowersLost} · ${sim.totals.hedgeBreaches}`;
  $('v-conflicts').textContent = String(d?.conflicts ?? 0);
  spark('spark-lawn', [...history.lawn, lawn]);
  spark('spark-happy', history.happy.length ? history.happy : []);
}
function setVital(id, v, bad, good) {
  const el = $(id);
  el.textContent = `${Math.round(v * 100)}%`;
  el.classList.toggle('bad', v < bad); el.classList.toggle('good', v >= good);
}
function spark(id, vals) {
  const c = $(id), g = c.getContext('2d');
  const w = c.width = c.clientWidth * 2 || 240, h = c.height = 44;
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(169,187,165,0.18)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, h - 2); g.lineTo(w, h - 2); g.stroke();
  if (vals.length < 2) return;
  const n = Math.max(vals.length, 10);
  const px = (i) => (i / (n - 1)) * (w - 8) + 2, py = (v) => h - 4 - v * (h - 10);
  g.beginPath(); vals.forEach((v, i) => (i ? g.lineTo(px(i), py(v)) : g.moveTo(px(i), py(v))));
  g.lineTo(px(vals.length - 1), h); g.lineTo(px(0), h); g.closePath();
  g.fillStyle = 'rgba(242,194,48,0.14)'; g.fill();
  g.beginPath(); vals.forEach((v, i) => (i ? g.lineTo(px(i), py(v)) : g.moveTo(px(i), py(v))));
  g.strokeStyle = '#f2c230'; g.lineWidth = 2.5; g.stroke();
  g.fillStyle = '#f2c230'; g.beginPath(); g.arc(px(vals.length - 1), py(vals[vals.length - 1]), 4, 0, 7); g.fill();
}

// ------------------------------------------------------------------ loop
function frame(now) {
  const dtReal = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (sim && !modal) {
    if (ui.speed > 0) {
      acc += dtReal * SIM_RATE * ui.speed;
      const dt = ui.speed >= 16 ? 0.2 : 0.1;
      let steps = 0;
      while (acc >= dt && steps < 500) { sim.step(dt); acc -= dt; steps++; if (modal) break; }
      sim.tick++;
      sim.refreshFields(ui.speed >= 16 ? 3 : 1);
      handleEvents();
    }
    // bubbles follow their walkers
    const t = performance.now();
    ui.bubbles = ui.bubbles.filter((b) => (t - b.born) / 1000 < b.life);
    if (ui.followId) {
      const fw = sim.walkers.find((x) => x.id === ui.followId);
      if (fw) {
        const lastPt = ui.trail[ui.trail.length - 1];
        if (!lastPt || Math.hypot(fw.x - lastPt[0], fw.y - lastPt[1]) > 0.6) ui.trail.push([fw.x, fw.y]);
        ui.hoverId = fw.id;
      } else {
        const done = ui.trail.length > 3;
        ui.followId = 0; ui.hoverId = 0;
        $('tooltip').hidden = true;
        if (done) hint('They made it. The dotted line is the route they chose.', 3500);
        setTimeout(() => { if (!ui.followId) ui.trail = []; }, 3500);
      }
    }
    for (const b of ui.bubbles) { const w = sim.walkers.find((x) => x.id === b.id); if (w) { b.x = w.x; b.y = w.y; } }
    renderer.draw(sim, ui);
    updateHud();
    tickHint(now);
  } else if (sim && modal) {
    renderer.draw(sim, ui);
  }
  if (!$('title-screen').hidden && titleSim) {
    for (let k = 0; k < 3; k++) titleSim.step(0.1);
    titleSim.tick++; titleSim.refreshFields(1);
    titleSim.drainEvents();
    titleRenderer.draw(titleSim, { speed: 4, bubbles: [], tool: 'inspect', hideGates: true });
  }
  requestAnimationFrame(frame);
}

function onResize() {
  if (!renderer) return;
  const st = $('stage');
  const mobile = window.innerWidth <= 720;
  const pad = mobile ? 16 : 28;
  // On phones the stage is sized by the page width, never by the canvas inside it.
  const availW = (mobile ? document.documentElement.clientWidth : st.clientWidth) - pad;
  const availH = window.innerWidth <= 720 ? (availW * H) / W : st.clientHeight - pad;
  renderer.resize(Math.max(200, availW), Math.max(130, availH));
  ui.forceGround = true;
  sizeTitle();
}

// ------------------------------------------------------------------ wiring
function init() {
  renderer = new Renderer($('view'));
  buildTools();
  setSeg('#brush-seg', 'brush', ui.brush);
  setSeg('#mode-seg', 'mode', ui.mode);
  document.querySelectorAll('#brush-seg button').forEach((b) => b.addEventListener('click', () => { ui.brush = +b.dataset.brush; setSeg('#brush-seg', 'brush', brushFor(ui.tool)); }));
  document.querySelectorAll('#mode-seg button').forEach((b) => b.addEventListener('click', () => { ui.mode = b.dataset.mode; setSeg('#mode-seg', 'mode', ui.mode); }));
  document.querySelectorAll('.speed button').forEach((b) => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
  $('home-btn').addEventListener('click', goHome);
  $('brief-go').addEventListener('click', () => startLevel(levelIdx));
  $('brief-back').addEventListener('click', () => { $('brief').hidden = true; });
  $('pave-btn').addEventListener('click', paveQuote);
  $('pave-yes').addEventListener('click', () => paveConfirm(true));
  $('pave-no').addEventListener('click', () => paveConfirm(false));
  $('heat-btn').addEventListener('click', toggleHeat);
  $('inspect-btn').addEventListener('click', () => openReport(true));
  $('report-next').addEventListener('click', () => showBrief(levelIdx + 1));
  $('report-retry').addEventListener('click', () => showBrief(levelIdx));
  $('report-keep').addEventListener('click', () => { $('report').hidden = true; modal = false; if (ui.speed === 0) setSpeed(ui.prevSpeed || 1); });
  $('report-copy').addEventListener('click', copyResult);

  const v = $('view');
  v.addEventListener('pointerdown', onDown);
  v.addEventListener('pointermove', onMove);
  v.addEventListener('pointerup', onUp);
  v.addEventListener('pointercancel', () => { drag = null; ui.preview = null; });
  v.addEventListener('pointerleave', () => { if (!drag) { ui.preview = null; ui.crossingPlan = null; ui.hoverId = 0; $('tooltip').hidden = true; } });

  window.addEventListener('keydown', (e) => {
    if (!sim || e.target.closest?.('input, textarea')) return;
    if (e.key === ' ' && !modal) { e.preventDefault(); setSpeed(ui.speed === 0 ? ui.prevSpeed || 1 : 0); }
    else if (e.key === 'h' || e.key === 'H') toggleHeat();
    else if (e.key === 'Escape') { drag = null; ui.preview = null; paveConfirm(false); }
    else { const t = TOOLS.find((x) => x.key === e.key); if (t && !modal) setTool(t.id); }
  });
  new ResizeObserver(onResize).observe($('stage'));
  window.addEventListener('resize', onResize);

  buildTitle();
  requestAnimationFrame(frame);
}
const HEAT_LABELS = ['Heatmap: off', 'Heatmap: everyone', 'Heatmap: cyclists'];
function toggleHeat() {
  ui.heat = (ui.heat + 1) % 3;
  $('heat-btn').setAttribute('aria-pressed', String(ui.heat > 0));
  $('heat-label').textContent = HEAT_LABELS[ui.heat];
}

init();

// Handle for automated screenshots and curious players poking around in devtools.
window.desireLines = { get sim() { return sim; }, ui, startLevel, setSpeed, setTool, openReport };
