import { mulberry32, pickWeighted, gauss, pick } from './rng.js';
import { PERSONAS, sayLine, submission } from './personas.js';

// ---------------------------------------------------------------------------
// World constants. One cell = one metre.
// ---------------------------------------------------------------------------
export const W = 96, H = 64, N = W * H;
export const T = Object.freeze({
  GRASS: 0, PATH: 1, PLAZA: 2, GATE: 3, BUILDING: 4, WATER: 5, TREE: 6, WALL: 7, FENCE: 8, HEDGE: 9, FLOWERS: 10,
  SHARED: 11, CYCLEWAY: 12, CROSSING: 13,
});
export const IS_PAVED = new Uint8Array(16);
IS_PAVED[T.PATH] = IS_PAVED[T.PLAZA] = IS_PAVED[T.GATE] = IS_PAVED[T.SHARED] = IS_PAVED[T.CYCLEWAY] = IS_PAVED[T.CROSSING] = 1;
// Surfaces you can lay as linear routes (footpath, shared path, cycleway).
export const IS_ROUTE = new Uint8Array(16);
IS_ROUTE[T.PATH] = IS_ROUTE[T.SHARED] = IS_ROUTE[T.CYCLEWAY] = IS_ROUTE[T.CROSSING] = 1;

export const DAY_SECONDS = 240;          // sim-seconds per day (06:00–21:00)
export const DAY_START = 6, DAY_HOURS = 15;
export const INSPECTION_DAY = 30;
export const PATH_COST = 0.62;
const WEAR_C = 0.017, WEAR_N = 0.0025;   // trampling per metre walked (centre / neighbours)
const REGROW = 1 / (12 * DAY_SECONDS);   // untrodden dirt recovers over ~12 days
const MAX_WALKERS = 240;
const SIGN_R = 8;
export const RACK_CAP = 8;          // bikes per rack
export const RACK_REACH = 7;        // racks must be this close to a destination entrance (m)

// How much each kind of person minds each surface. Lower = more attractive.
// path = footpath, shared = shared path, cycleway = bikes-only lane.
export const PROFILES = {
  rushed:  { grass: 0.78, fence: 5,   hedge: 14,  flowers: 1.7, path: PATH_COST, shared: 0.64, cycleway: 0.88, plaza: PATH_COST, sign: 0.08 },
  normal:  { grass: 1.0,  fence: 12,  hedge: 26,  flowers: 2.6, path: PATH_COST, shared: 0.64, cycleway: 1.05, plaza: PATH_COST, sign: 0.3 },
  careful: { grass: 1.45, fence: 60,  hedge: 90,  flowers: 6,   path: PATH_COST, shared: 0.68, cycleway: 1.6,  plaza: PATH_COST, sign: 0.75 },
  rebel:   { grass: 0.6,  fence: 2.6, hedge: 6,   flowers: 1.1, path: PATH_COST, shared: 0.62, cycleway: 0.7,  plaza: PATH_COST, sign: -0.15 },
  wheels:  { grass: 2.3,  fence: 120, hedge: 300, flowers: 12,  path: 0.55,      shared: 0.58, cycleway: 1.1,  plaza: 0.55,      sign: 0 },
  // Cyclists: fast and happy on a cycleway, fine on a shared path, slow and unwelcome on a footpath.
  cycle:   { grass: 2.6,  fence: 150, hedge: 300, flowers: 14,  path: 1.45,      shared: 0.52, cycleway: 0.4,  plaza: 0.9,       sign: 0 },
};

// Cyclists' speed on each surface, relative to their top speed.
const BIKE_SPEED = new Float32Array(16).fill(0.6);
BIKE_SPEED[T.CYCLEWAY] = 1; BIKE_SPEED[T.CROSSING] = 0.55; BIKE_SPEED[T.SHARED] = 0.85; BIKE_SPEED[T.GATE] = 0.85; BIKE_SPEED[T.PATH] = 0.65; BIKE_SPEED[T.PLAZA] = 0.65;

// Construction prices, per square metre (or per item for signs).
// Fences are the cheapest thing you can build: cheap to put up, but people hop them and resent it.
export const PRICES = { path: 30, shared: 38, cycleway: 42, crossing: 20, parking: 250, fence: 5, hedge: 12, flowers: 20, sign: 50, turf: 6, bulldoze: 8 };
const ROUTE_TYPE = { path: T.PATH, shared: T.SHARED, cycleway: T.CYCLEWAY };
// Surfaces people on foot arrive on when they reach a crossing.
const WALKABLE_ROUTE = new Uint8Array(16);
WALKABLE_ROUTE[T.PATH] = WALKABLE_ROUTE[T.SHARED] = WALKABLE_ROUTE[T.PLAZA] = WALKABLE_ROUTE[T.GATE] = 1;
const ROUTE_TOOL = { [T.PATH]: 'path', [T.SHARED]: 'shared', [T.CYCLEWAY]: 'cycleway', [T.CROSSING]: 'crossing' };

// 16-neighbourhood (orthogonal, diagonal, knight moves) so shortest routes
// across open lawn come out close to straight lines instead of 8-way zigzags.
const NB = [];
for (let dy = -2; dy <= 2; dy++) {
  for (let dx = -2; dx <= 2; dx++) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (!ax && !ay) continue;
    if (Math.max(ax, ay) === 2 && Math.min(ax, ay) !== 1) continue;
    const kind = ax + ay === 1 ? 0 : ax === 1 && ay === 1 ? 1 : 2;
    let m1x, m1y, m2x, m2y;
    if (kind === 1) { m1x = dx; m1y = 0; m2x = 0; m2y = dy; }
    else {
      m1x = Math.sign(dx) * Math.floor(ax / 2); m1y = Math.sign(dy) * Math.floor(ay / 2);
      m2x = Math.sign(dx) * Math.ceil(ax / 2); m2y = Math.sign(dy) * Math.ceil(ay / 2);
    }
    NB.push({ dx, dy, len: Math.hypot(dx, dy), kind, m1x, m1y, m2x, m2y });
  }
}

const P_DOG = Object.fromEntries(Object.entries(PERSONAS).map(([k, v]) => [k, !!v.dog]));

const DIRS = 20;
const CS = new Float32Array(DIRS), SN = new Float32Array(DIRS);
for (let k = 0; k < DIRS; k++) { CS[k] = Math.cos((k / DIRS) * Math.PI * 2); SN[k] = Math.sin((k / DIRS) * Math.PI * 2); }

class Heap {
  constructor(cap) { this.k = new Float64Array(cap); this.v = new Int32Array(cap); this.n = 0; }
  clear() { this.n = 0; }
  push(key, val) {
    if (this.n >= this.k.length) {
      const k = new Float64Array(this.k.length * 2); k.set(this.k); this.k = k;
      const v = new Int32Array(this.v.length * 2); v.set(this.v); this.v = v;
    }
    let i = this.n++;
    const K = this.k, V = this.v;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= key) break;
      K[i] = K[p]; V[i] = V[p]; i = p;
    }
    K[i] = key; V[i] = val;
  }
  pop() {
    const K = this.k, V = this.v;
    const top = V[0]; this.topKey = K[0];
    const key = K[--this.n], val = V[this.n];
    let i = 0;
    const n = this.n;
    while (true) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && K[c + 1] < K[c]) c++;
      if (K[c] >= key) break;
      K[i] = K[c]; V[i] = V[c]; i = c;
    }
    K[i] = key; V[i] = val;
    return top;
  }
}

// Cost-to-reach-the-sources field over the grid.
// Flat neighbour tables for the hot loop.
const NBN = NB.length;
const NB_DX = Int32Array.from(NB, (n) => n.dx), NB_DY = Int32Array.from(NB, (n) => n.dy);
const NB_OFF = Int32Array.from(NB, (n) => n.dy * W + n.dx);
const NB_M1 = Int32Array.from(NB, (n) => n.m1y * W + n.m1x), NB_M2 = Int32Array.from(NB, (n) => n.m2y * W + n.m2x);
const NB_K = Int32Array.from(NB, (n) => n.kind);
// Pre-scaled lengths: orth/diag use the mean of 2 costs, knight moves the mean of 4.
const NB_L = Float64Array.from(NB, (n) => (n.kind === 2 ? n.len * 0.25 : n.len * 0.5));

export function dijkstra(cost, sources, out, heap) {
  out.fill(Infinity);
  heap.clear();
  for (const s of sources) { out[s] = 0; heap.push(0, s); }
  while (heap.n) {
    const i = heap.pop();
    const d = heap.topKey;
    if (d > out[i]) continue;
    const x = i % W, y = (i / W) | 0, ci = cost[i];
    for (let k = 0; k < NBN; k++) {
      const nx = x + NB_DX[k], ny = y + NB_DY[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = i + NB_OFF[k], cj = cost[j];
      if (cj === Infinity) continue;
      let c;
      const kind = NB_K[k];
      if (kind === 0) c = NB_L[k] * (ci + cj);
      else {
        const ca = cost[i + NB_M1[k]], cb = cost[i + NB_M2[k]];
        if (ca === Infinity || cb === Infinity) continue;
        c = kind === 1 ? NB_L[k] * (ci + cj) : NB_L[k] * (ci + cj + ca + cb);
      }
      // Round to float32 so the heap key matches what's stored in `out`.
      const nd = Math.fround(d + c);
      if (nd < out[j]) { out[j] = nd; heap.push(nd, j); }
    }
  }
  return out;
}

function sampleField(f, x, y) {
  const gx = x - 0.5, gy = y - 0.5;
  let x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = gx - x0, fy = gy - y0;
  const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  const a = f[y0 * W + x0], b = f[y0 * W + x1], c = f[y1 * W + x0], d = f[y1 * W + x1];
  if (a === Infinity || b === Infinity || c === Infinity || d === Infinity) return f[(y | 0) * W + (x | 0)];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Footfall over the day: morning and evening peaks, a lunch bump.
const rawCurve = (h) => 0.3 + 1.5 * gauss(h, 8.1, 1) + 0.8 * gauss(h, 12.6, 0.9) + 1.3 * gauss(h, 17.4, 1.2);
const CURVE_NORM = (() => { let s = 0; for (let i = 0; i < 300; i++) s += rawCurve(DAY_START + (i / 300) * DAY_HOURS); return s / 300; })();
export const dayCurve = (h) => rawCurve(h) / CURVE_NORM;

// Expected number of cyclist trips per day for a level (spawn rate x cyclist share, over the day).
export function cyclistsPerDay(level) {
  let bikes = 0, all = 0;
  for (let k = 0; k < 300; k++) {
    const h = DAY_START + ((k + 0.5) / 300) * DAY_HOURS, c = dayCurve(h);
    let tot = 0, bike = 0;
    for (const [p, m] of Object.entries(level.mix)) { const w = m * PERSONAS[p].pref(h); tot += w; if (PERSONAS[p].bike) bike += w; }
    bikes += c * (bike / tot); all += c;
  }
  return Math.round((level.tripsPerDay * bikes) / all);
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function freshDay() {
  return { trips: 0, walked: 0, onGrass: 0, onPath: 0, satSum: 0, ratioSum: 0, hops: 0, flowersLost: 0, hedgeBreaches: 0, gaveUp: 0, bikeTrips: 0, bikeSat: 0, conflicts: 0, noParking: 0, parked: 0 };
}

// ---------------------------------------------------------------------------
export class Sim {
  constructor(level, seed = 1) {
    this.level = level;
    this.rng = mulberry32(seed);
    this.type = new Uint8Array(N);
    this.wear = new Float32Array(N);
    this.health = new Float32Array(N);
    this.owned = new Uint8Array(N);     // 1 = built by the player (refundable)
    this.heat = new Float32Array(N);    // recent footfall (decays), for the heatmap
    this.bikeHeat = new Float32Array(N); // recent cycling traffic (decays)
    this.signPen = new Float32Array(N);
    this.gateOf = new Int16Array(N);    // gate index + 1, 0 = none
    this.buildings = []; this.trees = []; this.gates = []; this.signs = []; this.labels = []; this.racks = []; this.crossings = [];
    this.walkers = [];
    this.events = [];
    this.t = 0; this.day = 1; this.tick = 0;
    this.spawnAcc = 0; this.regrowAcc = 0;
    this.budget = level.budget; this.spent = 0;
    this.version = 0;                   // bumps whenever the static layout changes
    this.today = freshDay(); this.days = [];
    this.totals = { hops: 0, flowersLost: 0, hedgeBreaches: 0, trips: 0, paved: 0, fenced: 0, signs: 0, pavedTrails: false, conflicts: 0, cycleway: 0, shared: 0, crossing: 0, racks: 0 };
    this.nextId = 1; this.subNo = 1; this.recentSubs = [];
    this.inspected = false;

    buildLevel(this, level);
    this.initialGreen = this.countGreen();
    this.profiles = [...new Set(Object.keys(level.mix).map((p) => PERSONAS[p].profile))];
    this.costs = {}; this.costTick = {};
    this.fields = this.gates.map(() => ({}));
    this.queue = [];
    for (let g = 0; g < this.gates.length; g++) for (const p of this.profiles) this.queue.push([g, p]);
    this.heap = new Heap(N * 4);
    this.refreshFields(Infinity);
  }

  // ---------- geometry helpers ----------
  inside(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  idx(x, y) { return y * W + x; }
  clock() { return (this.day - 1) * DAY_SECONDS + this.t; }
  hour() { return DAY_START + (this.t / DAY_SECONDS) * DAY_HOURS; }

  countGreen() {
    let n = 0;
    for (let i = 0; i < N; i++) { const t = this.type[i]; if (t === T.GRASS || t === T.FLOWERS || t === T.HEDGE) n++; }
    return n;
  }

  // ---------- routing ----------
  computeCost(p) {
    if (this.costTick[p] === this.tick && this.costs[p]) return this.costs[p];
    const P = PROFILES[p];
    const c = this.costs[p] || (this.costs[p] = new Float32Array(N));
    const { type, wear, health, signPen } = this;
    for (let i = 0; i < N; i++) {
      let v;
      switch (type[i]) {
        case T.GRASS: v = (1 - 0.4 * wear[i]) * P.grass + signPen[i] * P.sign; break;
        case T.PATH: v = P.path; break;
        case T.SHARED: v = P.shared; break;
        case T.CYCLEWAY: v = P.cycleway; break;
        case T.CROSSING: v = Math.min(P.path, P.cycleway + 0.1); break;
        case T.PLAZA: v = P.plaza; break;
        case T.GATE: v = Math.min(P.path, P.shared, P.cycleway); break;
        case T.FLOWERS: v = health[i] > 0.2 ? P.flowers : (1 - 0.4 * wear[i]) * P.grass; break;
        case T.HEDGE: v = health[i] > 0.15 ? P.hedge : (1 - 0.4 * wear[i]) * P.grass; break;
        case T.FENCE: v = P.fence; break;
        default: v = Infinity;
      }
      c[i] = v < 0.3 ? 0.3 : v;
    }
    this.costTick[p] = this.tick;
    return c;
  }

  field(g, p) {
    let f = this.fields[g][p];
    if (!f) { f = this.fields[g][p] = new Float32Array(N); this.recompute(g, p); }
    return f;
  }

  recompute(g, p) {
    const f = this.fields[g][p] || (this.fields[g][p] = new Float32Array(N));
    dijkstra(this.computeCost(p), this.gates[g].cells, f, this.heap);
  }

  // Refresh up to `max` routing fields, round-robin.
  refreshFields(max) {
    const n = Math.min(max, this.queue.length);
    for (let k = 0; k < n; k++) {
      const item = this.queue.shift();
      this.recompute(item[0], item[1]);
      this.queue.push(item);
    }
  }
  refreshAll() { this.tick++; this.refreshFields(this.queue.length); }

  // ---------- spawning ----------
  pickPersona(h) {
    return pickWeighted(this.rng, Object.entries(this.level.mix).map(([k, w]) => [k, w * PERSONAS[k].pref(h)]));
  }

  pickGate(persona, h, exclude) {
    const entries = [];
    this.gates.forEach((g, i) => {
      if (i === exclude) return;
      let w = g.weight * (g.attract?.[persona] ?? 1);
      if (g.peaks) for (const pk of g.peaks) w *= 1 + 2.5 * gauss(h, pk, 0.6);
      if (w > 0) entries.push([i, w]);
    });
    return entries.length ? pickWeighted(this.rng, entries) : -1;
  }

  spawn(persona, forced) {
    if (this.walkers.length >= MAX_WALKERS) return null;
    const P = PERSONAS[persona];
    const h = this.hour();
    const origin = forced?.origin ?? this.pickGate(persona, h, -1);
    const dest = forced?.dest ?? this.pickGate(persona, h, origin);
    if (origin < 0 || dest < 0) return null;
    const cells = this.gates[origin].cells;
    const c = cells[Math.floor(this.rng() * cells.length)];
    const f = this.field(dest, P.profile);
    if (f[c] === Infinity) return null;
    const x = (c % W) + 0.2 + this.rng() * 0.6, y = ((c / W) | 0) + 0.2 + this.rng() * 0.6;
    const [a0, a1] = P.ages;
    const w = {
      id: this.nextId++, persona, prof: P.profile, x, y, sx: x, sy: y, hx: 0, hy: 0,
      speed: P.speed * (0.85 + this.rng() * 0.3), wobble: P.wobble, phase: this.rng() * 6.28, wf: 0.6 + this.rng() * 0.8,
      origin, dest, walked: 0, onGrass: 0, onPath: 0, hops: 0, trampled: 0, mudWalked: 0, sawSign: false,
      age: Math.round(a0 + this.rng() * (a1 - a0)), t: 0, best: f[c], stall: 0, cell: c, z: 0, sayCd: 0,
      dogA: this.rng() * 6.28, dogX: x, dogY: y, onCycleway: 0, onFootpath: 0, conflicts: 0, conflictCd: 0, bike: !!P.bike,
    };
    this.walkers.push(w);
    if (this.rng() < 0.05) this.say(w, 'spawn', 1);
    return w;
  }

  // ---------- main loop ----------
  step(dt) {
    this.tick++;
    this.t += dt;
    const h = this.hour();
    this.spawnAcc += (this.level.tripsPerDay / DAY_SECONDS) * dayCurve(h) * dt;
    while (this.spawnAcc >= 1) { this.spawnAcc -= 1; this.spawn(this.pickPersona(h)); }

    let j = 0;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (this.stepWalker(w, dt)) this.walkers[j++] = w;
    }
    this.walkers.length = j;

    this.regrowAcc += dt;
    if (this.regrowAcc >= 1) {
      const f = 1 - REGROW * this.regrowAcc, hf = 1 - this.regrowAcc / (2.5 * DAY_SECONDS);
      const wear = this.wear, heat = this.heat;
      const bh = this.bikeHeat;
      for (let i = 0; i < N; i++) { wear[i] *= f; heat[i] *= hf; bh[i] *= hf; }
      this.regrowAcc = 0;
      const now = this.clock();
      for (const r of this.racks) if (r.parked.length) r.parked = r.parked.filter((t) => t > now);
    }

    if (this.t >= DAY_SECONDS) this.endDay();
  }

  endDay() {
    this.t -= DAY_SECONDS;
    this.days.push(this.today);
    this.today = freshDay();
    this.day++;
    this.events.push({ kind: 'day', day: this.day });
    if (this.day > INSPECTION_DAY && !this.inspected) {
      this.inspected = true;
      this.events.push({ kind: 'inspection' });
    }
  }

  stepWalker(w, dt) {
    w.t += dt;
    const f = this.field(w.dest, w.prof);
    const cost = this.costs[w.prof] || this.computeCost(w.prof);
    const ci = (w.y | 0) * W + (w.x | 0);
    const here = f[ci];
    if (this.gateOf[ci] === w.dest + 1 || here < 0.9) { this.arrive(w); return false; }
    if (here < w.best - 0.5) { w.best = here; w.stall = 0; }
    else if ((w.stall += dt) > 25) { this.giveUp(w); return false; }

    // Look around in a circle and head for the point with the lowest remaining cost.
    const R = 1.5;
    let bestS = Infinity, bx = 0, by = 0;
    const c0 = cost[ci];
    for (let k = 0; k < DIRS; k++) {
      const dx = CS[k], dy = SN[k];
      const sx = w.x + dx * R, sy = w.y + dy * R;
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
      const cs = cost[(sy | 0) * W + (sx | 0)];
      if (cs === Infinity) continue;
      const mx = w.x + dx * R * 0.5, my = w.y + dy * R * 0.5;
      const cm = cost[(my | 0) * W + (mx | 0)];
      if (cm === Infinity) continue;
      const v = sampleField(f, sx, sy);
      if (v === Infinity) continue;
      const s = v + R * (c0 + 2 * cm + cs) * 0.25;
      if (s < bestS) { bestS = s; bx = dx; by = dy; }
    }
    if (bestS === Infinity) { w.stall += dt; return true; }

    if (w.wobble) {
      const a = Math.sin(w.t * w.wf + w.phase) * w.wobble;
      const ca = Math.cos(a), sa = Math.sin(a);
      const rx = bx * ca - by * sa; by = bx * sa + by * ca; bx = rx;
    }
    const k = 1 - Math.exp(-dt * 7);
    w.hx += (bx - w.hx) * k; w.hy += (by - w.hy) * k;
    const hl = Math.hypot(w.hx, w.hy) || 1;
    w.hx /= hl; w.hy /= hl;

    const sp = w.bike ? w.speed * BIKE_SPEED[this.type[ci]] * (w.conflictCd > 1.5 ? 0.45 : 1) : w.speed;
    let nx = w.x + w.hx * sp * dt, ny = w.y + w.hy * sp * dt;
    if (!this.passable(nx, ny, cost)) {
      // Slide along whatever we bumped into.
      const tx = w.x + w.hx * sp * dt, ty = w.y + w.hy * sp * dt;
      if (this.passable(tx, w.y, cost)) { nx = tx; ny = w.y; }
      else if (this.passable(w.x, ty, cost)) { nx = w.x; ny = ty; }
      else {
        nx = w.x + bx * sp * dt; ny = w.y + by * sp * dt;
        if (!this.passable(nx, ny, cost)) { w.stall += dt; return true; }
        w.hx = bx; w.hy = by;
      }
    }
    w.x = nx; w.y = ny;
    const d = sp * dt;
    w.walked += d;
    const ni = (ny | 0) * W + (nx | 0);
    const t = this.type[ni];
    if (IS_PAVED[t]) {
      w.onPath += d; this.today.onPath += d;
      if (t === T.CYCLEWAY) w.onCycleway += d; else if (t === T.PATH) w.onFootpath += d;
    }
    else { w.onGrass += d; this.today.onGrass += d; if (this.wear[ni] > 0.6) w.mudWalked += d; }
    this.today.walked += d;
    if (t === T.GRASS || (t === T.FLOWERS && this.health[ni] <= 0.2) || (t === T.HEDGE && this.health[ni] <= 0.15)) {
      this.trample(ni, d * (PERSONAS[w.persona].bike ? 1.3 : 1));
      if (PERSONAS[w.persona].dog) this.trample(ni, d * 0.4); // the dog counts too
    }
    this.heat[ni] += d;
    if (w.bike) { this.bikeHeat[ni] += d; this.checkConflicts(w, ni, t); }
    if (w.conflictCd > 0) w.conflictCd -= dt;
    if (ni !== w.cell) { this.enterCell(w, ni, t); w.cell = ni; }
    if (w.z > 0) w.z = Math.max(0, w.z - dt * 2.5);
    w.sayCd -= dt;
    if (P_DOG[w.persona]) this.stepDog(w, dt);
    return true;
  }

  // The dog ambles around its owner on a 2 m lead: a slowly drifting target point,
  // approached smoothly, so it sniffs about instead of orbiting.
  stepDog(w, dt) {
    w.dogA += (this.rng() - 0.5) * dt * 1.6;
    const tx = w.x + w.hx * 0.9 + Math.cos(w.dogA) * 1.2, ty = w.y + w.hy * 0.9 + Math.sin(w.dogA) * 1.2;
    const k = 1 - Math.exp(-dt * 1.8);
    w.dogX += (tx - w.dogX) * k; w.dogY += (ty - w.dogY) * k;
    const dx = w.dogX - w.x, dy = w.dogY - w.y, L = Math.hypot(dx, dy);
    if (L > 2) { w.dogX = w.x + (dx / L) * 2; w.dogY = w.y + (dy / L) * 2; }
  }

  // Near-misses between a cyclist and people on foot.
  checkConflicts(c, ci, t) {
    if (c.conflictCd > 0 || !(t === T.SHARED || t === T.CYCLEWAY || t === T.PATH)) return;  // at a zebra crossing, bikes give way
    for (const p of this.walkers) {
      if (p.bike) continue;
      const dx = p.x - c.x, dy = p.y - c.y;
      if (dx * dx + dy * dy > 1.6 || dx * c.hx + dy * c.hy < 0) continue;
      const pt = this.type[(p.y | 0) * W + (p.x | 0)];
      if (t === T.CYCLEWAY ? pt !== T.CYCLEWAY : !IS_PAVED[pt]) continue;
      // A shared path is designed for mixing: most meetings there are polite passes.
      if (t === T.SHARED && this.rng() > 0.35) { c.conflictCd = 2; return; }
      c.conflictCd = 3; c.conflicts++; p.conflicts++;
      this.today.conflicts++; this.totals.conflicts++;
      if (t === T.CYCLEWAY && pt === T.CYCLEWAY) {
        this.forceSay(c, pick(this.rng, ["It's a CYCLEWAY!", 'Bike lane, mate!', 'Ding ding! DING DING!']));
        this.forceSay(p, pick(this.rng, ['Sorry!', 'Oh, is this for bikes?', 'It looked like a path...']));
      } else if (t === T.PATH) {
        this.forceSay(p, pick(this.rng, ['Get off the footpath!', 'This is a FOOTPATH.', 'Footpaths are for feet!']));
      } else {
        this.forceSay(c, pick(this.rng, ['Ding ding!', 'On your right!', 'Passing!']));
        if (this.rng() < 0.4) this.forceSay(p, pick(this.rng, ['Woah!', 'Nearly had me there.', 'Slow down!']));
      }
      if (t === T.CYCLEWAY && !this.warnedCrossing) {
        this.warnedCrossing = true;
        this.toast('warn', 'Crossing the cycleway', 'Someone on foot stepped onto the cycleway and nearly got hit. Paint a zebra crossing where paths meet the cycleway.');
      }
      if (this.totals.conflicts === 1 && t !== T.CYCLEWAY) this.toast('warn', 'First near-miss', t === T.PATH
        ? 'A cyclist rode through people on a footpath. Cyclists need their own route.'
        : 'A cyclist and a pedestrian nearly collided. Busy routes may need a separate cycleway.');
      return;
    }
  }

  forceSay(w, text) {
    if (w.sayCd > 4) return;
    w.sayCd = 10;
    this.events.push({ kind: 'say', id: w.id, text });
  }

  passable(x, y, cost) {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    return cost[(y | 0) * W + (x | 0)] !== Infinity;
  }

  trample(i, d) {
    const wear = this.wear, type = this.type;
    wear[i] += WEAR_C * d * (1 - wear[i]);
    const x = i % W, y = (i / W) | 0;
    if (x > 0 && type[i - 1] === T.GRASS) wear[i - 1] += WEAR_N * d * (1 - wear[i - 1]);
    if (x < W - 1 && type[i + 1] === T.GRASS) wear[i + 1] += WEAR_N * d * (1 - wear[i + 1]);
    if (y > 0 && type[i - W] === T.GRASS) wear[i - W] += WEAR_N * d * (1 - wear[i - W]);
    if (y < H - 1 && type[i + W] === T.GRASS) wear[i + W] += WEAR_N * d * (1 - wear[i + W]);
  }

  nearPaved(i, r) {
    const x = i % W, y = (i / W) | 0;
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++)
        if (IS_ROUTE[this.type[yy * W + xx]]) return true;
    return false;
  }

  enterCell(w, i, t) {
    const P = PERSONAS[w.persona];
    if (t === T.FENCE) {
      w.hops++; this.today.hops++; this.totals.hops++; w.z = 1;
      this.say(w, 'hop', 0.45);
      if (this.totals.hops === 100) this.toast('achievement', 'Parkour Park', '100 fence hops. The Council is considering an Olympic bid.');
    } else if (t === T.HEDGE && this.health[i] > 0.15) {
      this.health[i] -= 0.1;
      this.say(w, 'hedge', 0.3);
      if (this.health[i] <= 0.15) {
        this.today.hedgeBreaches++; this.totals.hedgeBreaches++; this.version++;
        if (this.totals.hedgeBreaches === 1) this.toast('warn', 'Hedge breached', 'Someone has made a hole in your hedge. Hedges are merely a suggestion.');
      }
    } else if (t === T.FLOWERS && this.health[i] > 0.2) {
      this.health[i] -= 0.12; w.trampled++;
      this.say(w, 'flowers', 0.3);
      if (this.health[i] <= 0.2) {
        this.today.flowersLost++; this.totals.flowersLost++; this.version++;
        if (this.totals.flowersLost === 1) this.toast('warn', 'Petunia down', 'The first flowerbed has been trampled. It will not be the last.');
        if (this.totals.flowersLost === 25) this.toast('achievement', 'Petunia Massacre', '25 square metres of flowerbed, gone.');
      }
    } else if (t === T.GRASS) {
      if (this.signPen[i] > 0 && !w.sawSign) {
        w.sawSign = true;
        if (w.prof === 'rebel' || w.prof === 'rushed') this.say(w, 'sign', 0.5);
      }
      if (this.rng() < 0.03) {
        if (P.profile === 'careful' && this.wear[i] > 0.6) this.say(w, 'mud', 0.6);
        else if (this.nearPaved(i, 3)) this.say(w, 'grass', 0.5);
        else this.say(w, 'grass', 0.2);
      }
    } else if (IS_ROUTE[t] && this.rng() < 0.012) {
      const g = this.gates[w.dest];
      const ratioSoFar = w.walked / Math.max(4, Math.hypot(w.x - w.sx, w.y - w.sy));
      const ctx = ratioSoFar > 1.4 && w.walked > 25 ? 'detour'
        : t === T.CYCLEWAY ? 'cycleway' : w.bike && t === T.PATH ? 'footpath' : w.bike && t === T.SHARED ? 'shared' : 'path';
      this.say(w, ctx, 0.6);
      void g;
    }
  }

  say(w, ctx, p) {
    if (w.sayCd > 0 || this.rng() > p) return;
    const text = sayLine(this.rng, w.persona, ctx);
    if (!text) return;
    w.sayCd = 14;
    this.events.push({ kind: 'say', id: w.id, text });
  }

  toast(tone, title, body) { this.events.push({ kind: 'toast', tone, title, body }); }

  arrive(w) {
    const g = this.gates[w.dest];
    const straight = Math.max(4, Math.hypot(g.cx - w.sx, g.cy - w.sy));
    const ratio = w.walked / straight;
    const grassFrac = w.onGrass / Math.max(1, w.walked);
    const P = PERSONAS[w.persona];
    let s = 1;
    s -= clamp((ratio - 1.05) / P.detourTol, 0, 1) * 0.6;
    s -= grassFrac * P.grassHate;
    s -= Math.min(0.3, w.hops * 0.15 * P.hopHate);
    s -= Math.min(0.4, (w.mudWalked / Math.max(1, w.walked)) * P.mudHate);
    s -= Math.min(0.35, w.conflicts * 0.15);
    let parking = null;
    if (w.bike && !g.cycle) {
      parking = this.parkBike(w.dest);
      if (parking === 'ok') s += 0.18;
      else if (parking === 'full') s -= 0.04;
      else { s -= 0.14; this.today.noParking++; }
      const line = { ok: ['Locked up. Lovely.', 'Bike parking right by the door!'], full: ['Rack full. Locking to a bin.', 'Every hoop taken...'], none: ['Where do I lock my bike?!', 'No bike parking. Tree it is.', 'Not even a hoop?'] }[parking];
      if (this.rng() < 0.25) this.events.push({ kind: 'say', x: w.x, y: w.y, text: pick(this.rng, line) });
    }
    s = clamp(s, 0, 1);
    const D = this.today;
    D.trips++; D.satSum += s; D.ratioSum += Math.min(ratio, 3);
    if (w.bike) { D.bikeTrips++; D.bikeSat += s; }
    this.totals.trips++;
    if (this.rng() < 0.07) {
      const trip = {
        persona: w.persona, ratio, grassFrac, hops: w.hops, trampled: w.trampled, sawSign: w.sawSign, age: w.age, mud: w.mudWalked > 10,
        parking, conflicts: w.conflicts, cyclewayFrac: w.onCycleway / Math.max(1, w.walked), footpathFrac: w.onFootpath / Math.max(1, w.walked),
      };
      // Re-roll a few times so the feed doesn't repeat itself.
      let sub = submission(this.rng, trip, this.gates[w.origin].label, g.label);
      for (let k = 0; k < 4 && this.recentSubs.includes(sub.text); k++) sub = submission(this.rng, trip, this.gates[w.origin].label, g.label);
      if (this.recentSubs.includes(sub.text)) return;
      this.recentSubs.push(sub.text);
      if (this.recentSubs.length > 10) this.recentSubs.shift();
      this.events.push({
        kind: 'submission', no: this.subNo++, day: this.day, hour: this.hour(),
        who: `${P.label}, ${w.age}`, persona: w.persona, from: this.gates[w.origin].label, to: g.label, ...sub,
      });
    }
  }

  giveUp(w) {
    this.today.gaveUp++;
    this.today.trips++;
    this.today.satSum += 0;
    w.sayCd = 0;
    this.say(w, 'lost', 1);
  }

  // ---------- building ----------
  canBuild(tool, i) {
    const t = this.type[i];
    switch (tool) {
      case 'path': case 'shared': case 'cycleway':
        return t === T.GRASS || t === T.FLOWERS || t === T.HEDGE || t === T.FENCE || (IS_ROUTE[t] === 1 && t !== T.CROSSING && t !== ROUTE_TYPE[tool]);
      case 'fence': case 'hedge': case 'flowers': return t === T.GRASS || (IS_ROUTE[t] === 1 && this.owned[i] === 1);
      case 'turf': return t === T.GRASS && this.wear[i] > 0.08;
      case 'bulldoze': return (IS_ROUTE[t] === 1 && t !== T.CROSSING) || t === T.FENCE || t === T.HEDGE || t === T.FLOWERS;  // crossings come off whole
      default: return false;
    }
  }

  // Price of applying `tool` to a cell. Negative = refund.
  priceOf(tool, i) {
    if (tool === 'bulldoze') return this.owned[i] ? -Math.round(PRICES[this.ownedTool(i)] * 0.5) : PRICES.bulldoze;
    return PRICES[tool];
  }
  ownedTool(i) {
    return ROUTE_TOOL[this.type[i]] || { [T.FENCE]: 'fence', [T.HEDGE]: 'hedge', [T.FLOWERS]: 'flowers' }[this.type[i]] || 'path';
  }

  quote(tool, cells) {
    let total = 0, n = 0;
    for (const i of cells) if (this.canBuild(tool, i)) { total += this.priceOf(tool, i); n++; }
    return { total, n };
  }

  get remaining() { return this.budget - this.spent; }

  // Apply a tool to many cells. Stops when the money runs out.
  build(tool, cells, refresh = true) {
    let spent = 0, n = 0, short = false;
    for (const i of cells) {
      if (!this.canBuild(tool, i)) continue;
      const price = this.priceOf(tool, i);
      if (price > 0 && this.spent + price > this.budget) { short = true; break; }
      this.spent += price; spent += price; n++;
      switch (tool) {
        case 'path': case 'shared': case 'cycleway':
          this.type[i] = ROUTE_TYPE[tool]; this.owned[i] = 1; this.wear[i] = 0; this.totals.paved++;
          if (tool !== 'path') this.totals[tool]++;
          break;
        case 'fence': this.type[i] = T.FENCE; this.owned[i] = 1; this.totals.fenced++; break;
        case 'hedge': this.type[i] = T.HEDGE; this.owned[i] = 1; this.health[i] = 1; break;
        case 'flowers': this.type[i] = T.FLOWERS; this.owned[i] = 1; this.health[i] = 1; this.wear[i] = 0; break;
        case 'turf': this.wear[i] = 0; break;
        case 'bulldoze': this.type[i] = T.GRASS; this.owned[i] = 0; this.wear[i] = Math.max(this.wear[i], 0.55); break;
      }
    }
    if (n) { this.version++; if (refresh) this.refreshAll(); }
    return { spent, n, short };
  }

  placeSign(x, y) {
    const i = this.idx(x, y);
    if (this.type[i] !== T.GRASS) return { ok: false, reason: 'Signs go on grass.' };
    if (this.spent + PRICES.sign > this.budget) return { ok: false, reason: 'Over budget.' };
    if (this.signs.some((s) => Math.hypot(s.x - x, s.y - y) < 3)) return { ok: false, reason: 'There is already a sign here.' };
    this.signs.push({ x: x + 0.5, y: y + 0.5 });
    this.spent += PRICES.sign;
    this.totals.signs++;
    this.computeSigns();
    this.version++;
    this.refreshAll();
    return { ok: true };
  }

  // ---------- bike parking ----------
  // Nearest destination (non-cycle-route) entrance within reach of a point, or -1.
  destinationNear(x, y) {
    let best = -1, bd = RACK_REACH;
    this.gates.forEach((g, i) => {
      if (g.cycle) return;
      const d = Math.hypot(g.cx - x, g.cy - y);
      if (d <= bd) { bd = d; best = i; }
    });
    return best;
  }

  placeRack(x, y) {
    const i = this.idx(x, y), t = this.type[i];
    if (!(t === T.GRASS || IS_PAVED[t]) || t === T.CROSSING) return { ok: false, reason: 'Bike racks go on lawn or paving.' };
    const g = this.destinationNear(x + 0.5, y + 0.5);
    if (g < 0) return { ok: false, reason: `Put bike parking within ${RACK_REACH} m of a destination entrance.` };
    if (this.racks.some((r) => Math.hypot(r.x - x - 0.5, r.y - y - 0.5) < 2.2)) return { ok: false, reason: 'There is already a rack here.' };
    if (this.spent + PRICES.parking > this.budget) return { ok: false, reason: 'Over budget.' };
    this.racks.push({ x: x + 0.5, y: y + 0.5, gate: g, parked: [] });
    this.spent += PRICES.parking;
    this.totals.racks++;
    this.version++;
    return { ok: true, gate: this.gates[g].label };
  }

  removeRackNear(x, y) {
    const k = this.racks.findIndex((r) => Math.hypot(r.x - x, r.y - y) < 1.6);
    if (k < 0) return false;
    this.racks.splice(k, 1);
    this.spent -= Math.round(PRICES.parking * 0.5);
    this.version++;
    return true;
  }

  // A cyclist arriving at entrance g looks for a free hoop: 'ok', 'full' or 'none'.
  parkBike(g) {
    const racks = this.racks.filter((r) => r.gate === g);
    if (!racks.length) return 'none';
    const free = racks.find((r) => r.parked.length < RACK_CAP);
    if (!free) return 'full';
    // Most bikes stay an hour or two; some all day (commuters at the station).
    free.parked.push(this.clock() + 30 + this.rng() * (this.rng() < 0.3 ? DAY_SECONDS * 0.6 : 90));
    this.today.parked++;
    return 'ok';
  }

  // ---------- zebra crossings ----------
  // Work out a crossing for a click at (x, y): find the cycleway there, read its direction and
  // width, and lay a 2.5 m wide zebra straight across it. Footpaths that stop short on either
  // side are joined up to the crossing with a short stretch of footpath.
  planCrossing(x, y) {
    const { type } = this;
    let best = -1, bd = 2.2;
    for (let yy = Math.max(0, Math.floor(y - 3)); yy <= Math.min(H - 1, Math.floor(y + 3)); yy++)
      for (let xx = Math.max(0, Math.floor(x - 3)); xx <= Math.min(W - 1, Math.floor(x + 3)); xx++) {
        if (type[yy * W + xx] !== T.CYCLEWAY) continue;
        const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y);
        if (d < bd) { bd = d; best = yy * W + xx; }
      }
    if (best < 0) return { ok: false, reason: 'Click on a cycleway to paint a zebra crossing across it.' };
    const bx = (best % W) + 0.5, by = ((best / W) | 0) + 0.5;
    if (this.crossings.some((c) => Math.hypot(c.cx - bx, c.cy - by) < 3.5)) return { ok: false, reason: 'There is already a crossing here.' };

    // Direction of the cycleway: principal axis of nearby cycleway cells.
    let n = 0, mx = 0, my = 0;
    const pts = [];
    for (let yy = Math.max(0, Math.floor(by - 4)); yy <= Math.min(H - 1, Math.floor(by + 4)); yy++)
      for (let xx = Math.max(0, Math.floor(bx - 4)); xx <= Math.min(W - 1, Math.floor(bx + 4)); xx++) {
        const t = type[yy * W + xx];
        if ((t === T.CYCLEWAY || t === T.CROSSING) && Math.hypot(xx + 0.5 - bx, yy + 0.5 - by) <= 4) { pts.push([xx + 0.5, yy + 0.5]); mx += xx + 0.5; my += yy + 0.5; n++; }
      }
    mx /= n; my /= n;
    let sxx = 0, syy = 0, sxy = 0;
    for (const [px, py] of pts) { sxx += (px - mx) ** 2; syy += (py - my) ** 2; sxy += (px - mx) * (py - my); }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;

    // Centre on the cycleway's centreline at the click, then measure its width along the normal.
    const along = (x - mx) * ux + (y - my) * uy;
    let cx = mx + ux * along, cy = my + uy * along;
    const isCyc = (px, py) => { const t = type[(py | 0) * W + (px | 0)]; return px >= 0 && py >= 0 && px < W && py < H && (t === T.CYCLEWAY || t === T.CROSSING); };
    const reach = (sgn) => { let d = 0; while (d < 6 && isCyc(cx + nx * sgn * (d + 0.25), cy + ny * sgn * (d + 0.25))) d += 0.25; return d; };
    let a = reach(-1), b = reach(1);
    const shift = (b - a) / 2;                 // re-centre if the click was off-centre
    cx += nx * shift; cy += ny * shift; a = b = (a + b) / 2;
    const half = 1.25;                         // 2.5 m wide crossing
    const inRect = (px, py, lo, hi, h) => {
      const du = (px - cx) * ux + (py - cy) * uy, dn = (px - cx) * nx + (py - cy) * ny;
      return Math.abs(du) <= h && dn >= lo && dn <= hi;
    };
    const cells = [];
    for (let yy = Math.max(0, Math.floor(cy - 6)); yy <= Math.min(H - 1, Math.floor(cy + 6)); yy++)
      for (let xx = Math.max(0, Math.floor(cx - 6)); xx <= Math.min(W - 1, Math.floor(cx + 6)); xx++)
        if (type[yy * W + xx] === T.CYCLEWAY && inRect(xx + 0.5, yy + 0.5, -a - 0.3, b + 0.3, half)) cells.push(yy * W + xx);
    if (!cells.length) return { ok: false, reason: 'Click on a cycleway to paint a zebra crossing across it.' };

    // Join footpaths on each side (up to 5 m away) with a 2 m strip of footpath.
    const gap = [];
    const linked = [false, false];
    [-1, 1].forEach((sgn, k) => {
      const edge = sgn < 0 ? a : b;
      for (let d = 0.25; d <= 5; d += 0.25) {
        const px = cx + nx * sgn * (edge + d), py = cy + ny * sgn * (edge + d);
        if (px < 0 || py < 0 || px >= W || py >= H) break;
        const t = type[(py | 0) * W + (px | 0)];
        if (WALKABLE_ROUTE[t]) {
          linked[k] = true;
          const lo = sgn < 0 ? -(edge + d) : edge, hi = sgn < 0 ? -edge : edge + d;
          for (let yy = Math.max(0, Math.floor(cy - 8)); yy <= Math.min(H - 1, Math.floor(cy + 8)); yy++)
            for (let xx = Math.max(0, Math.floor(cx - 8)); xx <= Math.min(W - 1, Math.floor(cx + 8)); xx++) {
              const i = yy * W + xx;
              if (inRect(xx + 0.5, yy + 0.5, lo, hi, 1.0) && this.canBuild('path', i) && type[i] !== T.CYCLEWAY && !IS_ROUTE[type[i]]) gap.push(i);
            }
          break;
        }
        if (t === T.BUILDING || t === T.WATER || t === T.WALL) break;
      }
    });
    const cost = cells.length * PRICES.crossing + gap.length * PRICES.path;
    return { ok: true, cells, gap, cost, linked, rect: { cx, cy, ux, uy, a, b, half } };
  }

  placeCrossing(x, y) {
    const plan = this.planCrossing(x, y);
    if (!plan.ok) return plan;
    if (this.spent + plan.cost > this.budget) return { ok: false, reason: 'Over budget.' };
    for (const i of plan.cells) { this.type[i] = T.CROSSING; this.owned[i] = 1; }
    for (const i of plan.gap) { this.type[i] = T.PATH; this.owned[i] = 1; this.wear[i] = 0; this.totals.paved++; }
    this.spent += plan.cost;
    this.crossings.push({ ...plan.rect, cells: plan.cells });
    this.totals.crossing++;
    this.version++;
    this.refreshAll();
    return { ok: true, cost: plan.cost, linked: plan.linked, gap: plan.gap.length };
  }

  removeCrossingNear(x, y) {
    const k = this.crossings.findIndex((c) => Math.hypot(c.cx - x, c.cy - y) < 2);
    if (k < 0) return false;
    const c = this.crossings[k];
    for (const i of c.cells) if (this.type[i] === T.CROSSING) this.type[i] = T.CYCLEWAY;
    this.spent -= Math.round(c.cells.length * PRICES.crossing * 0.5);
    this.crossings.splice(k, 1);
    this.version++;
    this.refreshAll();
    return true;
  }

  removeSignNear(x, y) {
    const k = this.signs.findIndex((s) => Math.hypot(s.x - x, s.y - y) < 1.6);
    if (k < 0) return false;
    this.signs.splice(k, 1);
    this.spent -= Math.round(PRICES.sign * 0.5);
    this.computeSigns(); this.version++; this.refreshAll();
    return true;
  }

  computeSigns() {
    this.signPen.fill(0);
    for (const s of this.signs) {
      for (let y = Math.max(0, Math.floor(s.y - SIGN_R)); y <= Math.min(H - 1, Math.ceil(s.y + SIGN_R)); y++)
        for (let x = Math.max(0, Math.floor(s.x - SIGN_R)); x <= Math.min(W - 1, Math.ceil(s.x + SIGN_R)); x++)
          if (Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) <= SIGN_R) this.signPen[y * W + x] = 1;
    }
  }

  // Cells worn into trails, most worn first — the "pave the cowpaths" move.
  trailCells(threshold = 0.55) {
    const out = [];
    for (let i = 0; i < N; i++) if (this.type[i] === T.GRASS && this.wear[i] >= threshold) out.push(i);
    out.sort((a, b) => this.wear[b] - this.wear[a]);
    return out;
  }

  // Which surface a worn cell should become: shared where bikes are a real share of the traffic.
  suggestSurface(i) { return this.bikeHeat[i] > 0.2 * this.heat[i] ? 'shared' : 'path'; }

  // Plan for paving worn trails, most-worn first, each cell on its suggested surface.
  quoteTrails(threshold = 0.5) {
    let total = 0, afford = 0, shared = 0, left = this.remaining;
    const cells = this.trailCells(threshold);
    for (const i of cells) {
      const tool = this.suggestSurface(i), price = PRICES[tool];
      total += price;
      if (price <= left) { left -= price; afford++; if (tool === 'shared') shared++; }
    }
    return { n: cells.length, total, afford, shared };
  }

  paveTrails(threshold = 0.5) {
    let spent = 0, n = 0, short = false, shared = 0;
    for (const i of this.trailCells(threshold)) {
      const tool = this.suggestSurface(i);
      const r = this.build(tool, [i], false);
      if (r.short) { short = true; continue; }
      spent += r.spent; n += r.n; if (tool === 'shared') shared += r.n;
    }
    if (n) this.refreshAll();
    return { spent, n, short, shared };
  }

  drainEvents() { const e = this.events; this.events = []; return e; }
}

// ---------------------------------------------------------------------------
// Level construction helpers
// ---------------------------------------------------------------------------
function buildLevel(sim, level) {
  const set = (x, y, t) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    sim.type[i] = t;
    sim.health[i] = 1;
  };
  const api = {
    rect(t, x, y, w, h) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, t); },
    ellipse(t, cx, cy, rx, ry = rx) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
          if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) set(x, y, t);
    },
    ring(t, cx, cy, r0, r1) {
      for (let y = Math.floor(cy - r1); y <= Math.ceil(cy + r1); y++)
        for (let x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          if (d >= r0 && d <= r1) set(x, y, t);
        }
    },
    // A thick polyline. pts: [[x,y],...]
    line(t, pts, width = 2) {
      const r = width / 2;
      for (let k = 0; k < pts.length - 1; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
        const L = Math.hypot(x1 - x0, y1 - y0), steps = Math.ceil(L * 4) + 1;
        for (let s = 0; s <= steps; s++) {
          const px = x0 + ((x1 - x0) * s) / steps, py = y0 + ((y1 - y0) * s) / steps;
          for (let y = Math.floor(py - r); y <= Math.floor(py + r); y++)
            for (let x = Math.floor(px - r); x <= Math.floor(px + r); x++)
              if ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= r * r + 0.1) set(x, y, t);
        }
      }
    },
    building(x, y, w, h, label, color = '#c9b79c', roof = null) {
      api.rect(T.BUILDING, x, y, w, h);
      sim.buildings.push({ x, y, w, h, label, color, roof });
    },
    tree(x, y, r = 2.6) {
      set(Math.floor(x), Math.floor(y), T.TREE);
      sim.trees.push({ x, y, r, hue: Math.floor(sim.rng() * 3) });
    },
    gate(label, x, y, w, h, opts = {}) {
      const cells = [];
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
        set(xx, yy, T.GATE);
        cells.push(yy * W + xx);
      }
      const gi = sim.gates.length;
      for (const c of cells) sim.gateOf[c] = gi + 1;
      sim.gates.push({
        label, cells, cx: x + w / 2, cy: y + h / 2, weight: opts.weight ?? 1, attract: opts.attract, peaks: opts.peaks,
        icon: opts.icon ?? '•', labelAt: opts.labelAt, cycle: !!opts.cycle,
      });
    },
    label(x, y, text) { sim.labels.push({ x, y, text }); },
    sign(x, y) { sim.signs.push({ x: x + 0.5, y: y + 0.5 }); },
    rng: sim.rng,
  };
  // Default: lawn edged by a low wall.
  api.rect(T.WALL, 0, 0, W, 1); api.rect(T.WALL, 0, H - 1, W, 1);
  api.rect(T.WALL, 0, 0, 1, H); api.rect(T.WALL, W - 1, 0, 1, H);
  level.build(api, T);
  sim.computeSigns();
}
