// Headless balance check: plays each level with a couple of strategies for 30 days.
import { Sim, W, INSPECTION_DAY } from '../src/sim.js';

// 2 m wide straight line of cells between two points.
function lineCells(a, b) {
  const set = new Set(), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let k = 0; k <= L * 3; k++) {
    const px = a[0] + ((b[0] - a[0]) * k) / (L * 3), py = a[1] + ((b[1] - a[1]) * k) / (L * 3);
    for (let y = Math.floor(py - 1); y <= Math.floor(py + 1); y++)
      for (let x = Math.floor(px - 1); x <= Math.floor(px + 1); x++)
        if ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= 1.1) set.add(y * W + x);
  }
  return [...set];
}
import { LEVELS } from '../src/levels.js';
import { inspect } from '../src/report.js';

const only = process.argv[2];
// A complete design: cycleway across the park plus a spur to the busiest destination, racks there,
// footpaths on the worn trails, and zebra crossings wherever paths meet the cycleway.
function fullNet(sim) {
  if (sim.day === 1 && !sim._net) {
    sim._net = true;
    const [a, b] = sim.gates.filter((g) => g.cycle);
    sim.build('cycleway', lineCells([a.cx, a.cy], [b.cx, b.cy]));
    const dests = sim.gates.map((g, i) => [g, i]).filter(([g]) => !g.cycle).sort((p, q) => q[0].weight - p[0].weight);
    const main = dests[0][0];
    // nearest point on the cross-park line to the main destination
    const dx = b.cx - a.cx, dy = b.cy - a.cy, t = Math.max(0, Math.min(1, ((main.cx - a.cx) * dx + (main.cy - a.cy) * dy) / (dx * dx + dy * dy)));
    sim.build('cycleway', lineCells([a.cx + dx * t, a.cy + dy * t], [main.cx, main.cy]));
    for (const [g] of dests.slice(0, 2)) {
      let placed = 0;
      for (let r = 2; r <= 6 && placed < 1; r++) for (let k = 0; k < 16 && placed < 1; k++) {
        const x = Math.floor(g.cx + Math.cos(k / 16 * 6.283) * r), y = Math.floor(g.cy + Math.sin(k / 16 * 6.283) * r);
        if (x > 0 && y > 0 && x < 95 && y < 63 && sim.placeRack(x, y).ok) placed++;
      }
    }
  }
  if ((sim.day === 4 || sim.day === 10) && sim._d !== sim.day) { sim._d = sim.day; sim.paveTrails(0.5); sim.totals.pavedTrails = true; }
  if (sim.day === 11 && !sim._x) {
    sim._x = true;
    let n = 0;
    for (let i = 0; i < sim.type.length && n < 4; i++) {
      if (sim.type[i] !== 12) continue;
      if (![i - 1, i + 1, i - W, i + W].some((j) => sim.type[j] === 1 || sim.type[j] === 11)) continue;
      if (sim.placeCrossing((i % W) + 0.5, ((i / W) | 0) + 0.5).ok) n++;
    }
  }
}

const strategies = {
  nothing: () => {},
  fullNet,
  cycleNet: (sim) => {
    if (sim.day === 1 && !sim._net) {
      sim._net = true;
      const [a, b] = sim.gates.filter((g) => g.cycle);
      sim.build('cycleway', lineCells([a.cx, a.cy], [b.cx, b.cy]));
    }
    if ((sim.day === 4 || sim.day === 10) && sim._d !== sim.day) { sim._d = sim.day; sim.paveTrails(0.5); sim.totals.pavedTrails = true; }
  },
  core: (sim) => {
    if ([4, 9, 15].includes(sim.day) && sim._c !== sim.day) { sim._c = sim.day; sim.paveTrails(0.75); sim.totals.pavedTrails = true; }
  },
  paveDay4: (sim) => { if (sim.day === 5 && !sim._done) { sim._done = true; sim.paveTrails(0.5); sim.totals.pavedTrails = true; } },
  paveTwice: (sim) => {
    if ((sim.day === 4 || sim.day === 10) && sim._d !== sim.day) { sim._d = sim.day; sim.paveTrails(0.5); sim.totals.pavedTrails = true; }
  },
};
for (const level of LEVELS) {
  if (only && level.id !== only) continue;
  for (const [name, fn] of Object.entries(strategies)) {
    if (process.argv[3] && name !== process.argv[3]) continue;
    const sim = new Sim(level, 1234);
    const t0 = performance.now();
    let s = 0;
    while (sim.day <= INSPECTION_DAY) {
      sim.step(0.25);
      if (++s % 10 === 0) { sim.tick++; sim.refreshFields(2); }
      fn(sim);
      sim.drainEvents();
    }
    const R = inspect(sim);
    console.log(`${level.id.padEnd(8)} ${name.padEnd(10)} ${R.grade.padEnd(2)} ${String(R.score).padStart(3)}  ` +
      R.metrics.map((m) => `${m.key}=${Math.round(m.value * 100)}`).join(' ') + `  spent=$${sim.spent} hops=${sim.totals.hops} flowers=${sim.totals.flowersLost} (${((performance.now() - t0) / 1000).toFixed(0)}s)`);
  }
}
