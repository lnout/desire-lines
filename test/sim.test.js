import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim, W, H, T, DAY_SECONDS, PRICES } from '../src/sim.js';
import { LEVELS } from '../src/levels.js';

const diagonalLevel = (extra = () => {}) => ({
  id: 't', name: 't', budget: 100000, tripsPerDay: 220,
  mix: { commuter: 1, retiree: 1 },
  build(b, T) {
    extra(b, T);
    b.gate('NW', 1, 1, 3, 3);
    b.gate('SE', 92, 60, 3, 3);
  },
});

function run(sim, days) {
  const steps = Math.round((days * DAY_SECONDS) / 0.1) + 5;
  for (let s = 0; s < steps; s++) {
    sim.step(0.1);
    if (s % 10 === 0) sim.refreshFields(2);
  }
}

test('routing field approximates euclidean distance', () => {
  const sim = new Sim(diagonalLevel(), 3);
  const f = sim.field(0, 'normal');
  // From the far corner to the NW gate, the straight-line distance is ~ hypot(90, 58).
  const i = 58 * W + 90;
  const euclid = Math.hypot(90 - 2.5, 58 - 2.5);
  assert.ok(f[i] > euclid * 0.95 && f[i] < euclid * 1.06, `field ${f[i]} vs euclid ${euclid}`);
});

test('every built-in level runs a day without walkers getting lost', () => {
  for (const level of LEVELS) {
    const sim = new Sim(level, 7);
    run(sim, 1.2);
    const d = sim.days[0];
    assert.ok(d.trips > level.tripsPerDay * 0.5, `${level.id}: only ${d.trips} trips`);
    assert.ok(d.gaveUp <= d.trips * 0.03, `${level.id}: ${d.gaveUp} of ${d.trips} gave up`);
  }
});

test('a desire line forms along the diagonal of an empty lawn', () => {
  const sim = new Sim(diagonalLevel(), 11);
  run(sim, 4);
  // Sample wear on the diagonal vs well off it.
  let on = 0, off = 0, n = 0;
  for (let k = 0.2; k <= 0.8; k += 0.05) {
    const x = Math.floor(2.5 + k * 91), y = Math.floor(2.5 + k * 59);
    on += sim.wear[y * W + x];
    off += sim.wear[Math.min(H - 2, y + 14) * W + Math.max(1, x - 18)];
    n++;
  }
  on /= n; off /= n;
  assert.ok(on > 0.4, `diagonal wear ${on.toFixed(2)}`);
  assert.ok(off < 0.1, `off-diagonal wear ${off.toFixed(2)}`);
});

test('a path laid on the desire line gets used', () => {
  const sim = new Sim(diagonalLevel((b, T) => b.line(T.PATH, [[2.5, 2.5], [93.5, 61.5]], 2)), 5);
  run(sim, 2);
  const d = sim.days[1];
  assert.ok(d.onPath / (d.onPath + d.onGrass) > 0.8, `path share ${(d.onPath / (d.onPath + d.onGrass)).toFixed(2)}`);
});

test('an L-shaped path around the edge gets ignored by commuters', () => {
  const sim = new Sim(diagonalLevel((b, T) => b.line(T.PATH, [[2.5, 2.5], [2.5, 61.5], [93.5, 61.5]], 2)), 5);
  run(sim, 3);
  const d = sim.days[2];
  assert.ok(d.onGrass / (d.onPath + d.onGrass) > 0.35, `grass share ${(d.onGrass / (d.onPath + d.onGrass)).toFixed(2)}`);
});

test('building respects the budget and bulldozing refunds half', () => {
  const lvl = diagonalLevel();
  lvl.budget = PRICES.path * 10;
  const sim = new Sim(lvl, 1);
  const cells = Array.from({ length: 20 }, (_, k) => 30 * W + 20 + k);
  const r = sim.build('path', cells);
  assert.equal(r.n, 10);
  assert.ok(r.short);
  assert.equal(sim.remaining, 0);
  const r2 = sim.build('bulldoze', cells.slice(0, 4));
  assert.equal(r2.n, 4);
  assert.equal(sim.remaining, 4 * Math.round(PRICES.path / 2));
  assert.equal(sim.type[cells[0]], T.GRASS);
});

test('a fence across the route gets hopped rather than walked around', () => {
  const sim = new Sim(diagonalLevel((b, T) => b.line(T.FENCE, [[1, 40], [60, 20]], 1)), 9);
  run(sim, 1.5);
  assert.ok(sim.totals.hops > 5, `hops ${sim.totals.hops}`);
});

const cycleLevel = (extra = () => {}) => ({
  id: 'c', name: 'c', budget: 1e6, tripsPerDay: 240,
  mix: { cyclist: 2, commuter: 1 },
  build(b, T) {
    extra(b, T);
    b.gate('W', 0, 30, 1, 4, { cycle: true });
    b.gate('E', 95, 30, 1, 4, { cycle: true });
  },
});

function bikeDay(sim) {
  run(sim, 2);
  const d = sim.days[1];
  return { sat: d.bikeSat / d.bikeTrips, conflicts: d.conflicts, share: d.onPath / (d.onPath + d.onGrass) };
}

test('cyclists are happier with a cycleway than with a footpath or nothing', () => {
  const none = bikeDay(new Sim(cycleLevel(), 21));
  const foot = bikeDay(new Sim(cycleLevel((b, T) => b.line(T.PATH, [[1, 32], [94, 32]], 2)), 21));
  const cyc = bikeDay(new Sim(cycleLevel((b, T) => b.line(T.CYCLEWAY, [[1, 32], [94, 32]], 2)), 21));
  assert.ok(cyc.sat > foot.sat && foot.sat > none.sat, `none ${none.sat.toFixed(2)} foot ${foot.sat.toFixed(2)} cycleway ${cyc.sat.toFixed(2)}`);
});

test('cyclists riding a footpath full of walkers cause near-misses; a separate cycleway avoids them', () => {
  const foot = bikeDay(new Sim(cycleLevel((b, T) => b.line(T.PATH, [[1, 32], [94, 32]], 2)), 8));
  const split = bikeDay(new Sim(cycleLevel((b, T) => {
    b.line(T.CYCLEWAY, [[1, 31], [94, 31]], 2);
    b.line(T.PATH, [[1, 33.6], [94, 33.6]], 2);
  }), 8));
  assert.ok(foot.conflicts > 10, `footpath conflicts ${foot.conflicts}`);
  assert.ok(split.conflicts < foot.conflicts / 3, `split conflicts ${split.conflicts} vs footpath ${foot.conflicts}`);
});

test('bike racks at a destination make cyclists happier', () => {
  const lvl = (racks) => ({
    id: 'r', name: 'r', budget: 1e6, tripsPerDay: 200, mix: { cyclist: 1 },
    build(b, T) {
      b.line(T.CYCLEWAY, [[1, 32], [47, 32], [47, 62]], 2);
      b.gate('Cycle W', 0, 30, 1, 4, { cycle: true, weight: 1 });
      b.gate('Café', 45, 63, 4, 1, { weight: 1 });
    },
  });
  const without = new Sim(lvl(), 5);
  const withRacks = new Sim(lvl(), 5);
  assert.ok(withRacks.placeRack(44, 60).ok && withRacks.placeRack(50, 60).ok);
  const a = bikeDay(without), b = bikeDay(withRacks);
  assert.ok(b.sat > a.sat + 0.05, `without ${a.sat.toFixed(2)} with racks ${b.sat.toFixed(2)}`);
  assert.equal(without.placeRack(80, 10).ok, false, 'racks must be near a destination');
});

test('zebra crossings stop near-misses where a footpath crosses a cycleway', () => {
  const lvl = (zebra) => ({
    id: 'z', name: 'z', budget: 1e6, tripsPerDay: 300, mix: { cyclist: 1, commuter: 1 },
    build(b, T) {
      b.line(T.PATH, [[48, 1], [48, 62]], 2);
      b.line(T.CYCLEWAY, [[1, 32], [94, 32]], 2);
      b.gate('W', 0, 30, 1, 4, { cycle: true });
      b.gate('E', 95, 30, 1, 4, { cycle: true });
      b.gate('N', 46, 0, 4, 1, { attract: { cyclist: 0 } });
      b.gate('S', 46, 63, 4, 1, { attract: { cyclist: 0 } });
    },
  });
  const withZebra = new Sim(lvl(true), 3);
  assert.ok(withZebra.placeCrossing(48, 32).ok);
  const plain = bikeDay(new Sim(lvl(false), 3)), zebra = bikeDay(withZebra);
  assert.ok(plain.conflicts > 3, `no crossing: ${plain.conflicts} conflicts`);
  assert.ok(zebra.conflicts < plain.conflicts / 2, `crossing ${zebra.conflicts} vs none ${plain.conflicts}`);
});

test('a one-click zebra spans the whole cycleway and joins footpaths that stop short', () => {
  const sim = new Sim({
    id: 'j', name: 'j', budget: 1e6, tripsPerDay: 10, mix: { commuter: 1 },
    build(b, T) {
      b.line(T.CYCLEWAY, [[1, 32], [94, 32]], 3);           // 3 m wide cycleway
      b.line(T.PATH, [[40, 1], [40, 28]], 2);               // stops 2-3 m short above...
      b.line(T.PATH, [[40, 36], [40, 62]], 2);              // ...and below
      b.gate('W', 0, 30, 1, 4); b.gate('E', 95, 30, 1, 4);
    },
  }, 1);
  const r = sim.placeCrossing(40.3, 32.6);
  assert.ok(r.ok, r.reason);
  assert.deepEqual(r.linked, [true, true]);
  // every cycleway row at x = 40 is now crossing, and the gaps are footpath
  for (let y = 0; y < 64; y++) {
    const t = sim.type[y * W + 40];
    if (y >= 30 && y <= 33) assert.notEqual(t, T.CYCLEWAY, `cycleway left at y=${y}`);
  }
  for (let y = 26; y <= 37; y++) assert.ok([T.PATH, T.CROSSING].includes(sim.type[y * W + 40]), `gap at y=${y} (type ${sim.type[y * W + 40]})`);
  assert.equal(sim.placeCrossing(41, 32).ok, false, 'no second crossing on top');
  assert.ok(sim.removeCrossingNear(40.3, 32));
  assert.equal(sim.type[32 * W + 40], T.CYCLEWAY);
});
