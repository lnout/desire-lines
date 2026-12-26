// Headless balance check: plays each level with a couple of strategies for 30 days.
import { Sim, DAY_SECONDS, INSPECTION_DAY } from '../src/sim.js';
import { LEVELS } from '../src/levels.js';
import { inspect } from '../src/report.js';

const only = process.argv[2];
const strategies = {
  nothing: () => {},
  core: (sim) => {
    if ([4, 9, 15].includes(sim.day) && sim._c !== sim.day) { sim._c = sim.day; sim.build('path', sim.trailCells(0.75)); sim.totals.pavedTrails = true; }
  },
  paveDay4: (sim) => { if (sim.day === 5 && !sim._done) { sim._done = true; sim.build('path', sim.trailCells(0.5)); sim.totals.pavedTrails = true; } },
  paveTwice: (sim) => {
    if ((sim.day === 4 || sim.day === 10) && sim._d !== sim.day) { sim._d = sim.day; sim.build('path', sim.trailCells(0.5)); sim.totals.pavedTrails = true; }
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
