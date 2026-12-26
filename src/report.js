import { N, T } from './sim.js';

const pct = (v) => `${Math.round(v * 100)}%`;

// Share of lawn that is visibly worn (dirt or trodden bare).
export function wornShare(sim) {
  let grass = 0, worn = 0;
  for (let i = 0; i < N; i++) {
    if (sim.type[i] !== T.GRASS) continue;
    grass++;
    if (sim.wear[i] >= 0.4) worn++;
  }
  return grass ? worn / grass : 0;
}

// Lawn condition as the Committee sees it: a few scars across the middle of a lawn
// ruin it far out of proportion to their area, and paving over it doesn't count as lawn.
export function lawnHealth(sim) {
  const green = sim.countGreen() / Math.max(1, sim.initialGreen);
  return Math.max(0, 1 - wornShare(sim) * 2.6) * Math.min(1, green / 0.8);
}

export function recentDays(sim, n = 7) {
  const days = sim.days.slice(-n);
  if (!days.length || sim.today.trips > 40) days.push(sim.today);
  const agg = { trips: 0, walked: 0, onGrass: 0, onPath: 0, satSum: 0, hops: 0, flowersLost: 0, hedgeBreaches: 0, gaveUp: 0, bikeTrips: 0, bikeSat: 0, conflicts: 0, noParking: 0, parked: 0 };
  for (const d of days) for (const k in agg) agg[k] += d[k];
  return agg;
}

// The Parks Committee's day-30 inspection.
export function inspect(sim) {
  const R = recentDays(sim);
  const happiness = R.trips ? R.satSum / R.trips : 0;
  const bikeHappy = R.bikeTrips ? R.bikeSat / R.bikeTrips : happiness;
  const pathUse = R.onPath + R.onGrass > 0 ? R.onPath / (R.onPath + R.onGrass) : 0;
  const worn = wornShare(sim);
  const healthy = 1 - worn;
  const green = sim.countGreen() / Math.max(1, sim.initialGreen);
  const lawn = lawnHealth(sim);
  const sandbox = !!sim.level.sandbox;
  const budgetLeft = sandbox ? 0 : Math.max(0, sim.remaining / sim.budget);
  // Budget management: keeping 15% in reserve earns full marks; hoarding more earns nothing extra.
  const budgetScore = Math.min(1, budgetLeft / 0.15);
  const incidents = sim.totals.flowersLost + sim.totals.hedgeBreaches * 2;

  const wHappy = 0.33, wBike = 0.15, wLawn = 0.28, wPath = 0.14, wBudget = sandbox ? 0 : 0.1;
  const raw = (wHappy * happiness + wBike * bikeHappy + wLawn * lawn + wPath * pathUse + wBudget * budgetScore) / (wHappy + wBike + wLawn + wPath + wBudget);
  const score = Math.max(0, Math.min(100, Math.round(raw * 100 - Math.min(8, incidents * 0.25))));
  const grade = score >= 87 ? 'A+' : score >= 78 ? 'A' : score >= 68 ? 'B' : score >= 58 ? 'C' : score >= 48 ? 'D' : 'F';

  const headline = {
    'A+': 'The Committee is moved. A small brass plaque is being commissioned in your honour.',
    A: 'Exemplary. The Mayor walked across it without noticing, which is the highest praise a path can get.',
    B: 'Solid work. Some muddy patches, but nobody has written to the newspaper.',
    C: 'Adequate, in the way most council projects are adequate.',
    D: 'The Committee has questions. Many questions. Some of them are shouted.',
    F: 'The park has been unofficially renamed "The Bog". There is a Facebook group.',
  }[grade];

  const notes = [];
  const grassM = Math.round(R.onGrass), pathM = Math.round(R.onPath);
  if (worn > 0.12) notes.push(`${pct(worn)} of the lawn has been worn to dirt. Locals now refer to it as "the trail network".`);
  else if (worn < 0.03) notes.push('The lawn is nearly unmarked. The groundskeeper wept with joy.');
  if (pathUse < 0.5) notes.push(`Your paths are mostly decorative: people walked ${grassM.toLocaleString()} m on grass and ${pathM.toLocaleString()} m on paving over the last week.`);
  else if (pathUse > 0.85) notes.push(`${pct(pathUse)} of all walking happened on paving. The paths go where people go.`);
  if (happiness < 0.65) notes.push(`Public satisfaction is ${pct(happiness)}. Complaints come mostly from people with prams, bikes and hips.`);
  else if (happiness > 0.85) notes.push(`Public satisfaction is ${pct(happiness)}. Even the retirees are happy, which has never happened before.`);
  const perDay = R.conflicts / Math.max(1, Math.min(7, sim.days.length || 1));
  if (bikeHappy < 0.55) notes.push(`Cyclist satisfaction is ${pct(bikeHappy)}. They want a connected route between the cycle entrances, not grass and footpaths.`);
  else if (bikeHappy > 0.82) notes.push(`Cyclist satisfaction is ${pct(bikeHappy)}. The local cycling advocacy group has sent a cake.`);
  if (perDay > 15) notes.push(`About ${Math.round(perDay)} near-misses a day between cyclists and pedestrians. Separate them where it's busy.`);
  else if (sim.totals.cycleway > 30 && perDay < 4) notes.push('Bikes and feet barely meet. The separated cycleway is doing its job.');
  if (R.noParking > 10) notes.push(`${R.noParking} cyclists found nowhere to lock their bike at their destination this week. Bike racks by the entrances would help.`);
  else if (sim.totals.racks >= 2 && R.parked > 20) notes.push(`${R.parked} bikes parked in your racks this week. Lamp posts across the park breathe a sigh of relief.`);
  if (green < 0.75) notes.push(`You paved ${pct(1 - green)} of the green space. The Committee asked for a park, not a car park.`);
  if (sim.totals.hops > 40) notes.push(`${sim.totals.hops} fence hops recorded. Your fence is now a popular fitness attraction.`);
  if (sim.totals.flowersLost > 0) notes.push(`${sim.totals.flowersLost} m² of flowerbed trampled. The petunias did not die in vain. Actually, they did.`);
  if (sim.totals.hedgeBreaches > 0) notes.push(`${sim.totals.hedgeBreaches} holes forced through hedges. Every one is now a well-worn shortcut.`);
  if (sim.totals.signs > 2) notes.push(`${sim.totals.signs} "Keep off the grass" signs installed. Teenagers have reportedly started walking toward them on purpose.`);
  if (!sandbox && budgetLeft > 0.6 && score >= 68) notes.push(`Came in ${pct(budgetLeft)} under budget. Finance is suspicious.`);
  if (!sandbox && budgetLeft < 0.03) notes.push('Every last dollar spent. Finance would like a word.');
  if (sim.totals.pavedTrails) notes.push('You watched where people walked and paved it. The textbook move, and the Committee noticed.');

  return {
    score, grade, headline, notes,
    metrics: [
      { key: 'happiness', label: 'Public satisfaction', value: happiness, weight: wHappy },
      { key: 'bike', label: 'Cyclist satisfaction', value: bikeHappy, weight: wBike },
      { key: 'lawn', label: 'Lawn condition', value: lawn, weight: wLawn },
      { key: 'path', label: 'Paths actually used', value: pathUse, weight: wPath },
      ...(sandbox ? [] : [{ key: 'budget', label: 'Budget management', value: budgetScore, weight: wBudget }]),
    ],
    achievements: achievements(sim, { healthy, pathUse, happiness, grade }),
  };
}

export function achievements(sim, m) {
  const a = [];
  const t = sim.totals;
  if (t.pavedTrails) a.push(['Pave the Cowpaths', 'Paved the trails people had already worn in.']);
  if (t.hops >= 100) a.push(['Parkour Park', '100+ fence hops.']);
  if (t.flowersLost >= 25) a.push(['Petunia Massacre', '25 m² of flowers trampled.']);
  if (m.healthy < 0.75) a.push(['The Mud Years', 'A quarter of the lawn is dirt.']);
  if (t.paved === 0 && t.fenced === 0 && !sim.level.sandbox) a.push(['Laissez-faire', 'Built nothing at all. Bold.']);
  if (t.racks >= 4) a.push(['Lock It In', 'Installed four or more bike racks.']);
  if (t.crossing >= 6) a.push(['Zebra Herder', 'Painted zebra crossings across your cycleways.']);
  if (t.cycleway >= 80) a.push(['Separated', 'Built 80 m² or more of cycleway.']);
  if (t.signs >= 5) a.push(['Sign Language', 'Installed five or more "Keep off the grass" signs.']);
  if (m.grade === 'A+') a.push(['Desire Fulfilled', 'Scored an A+.']);
  return a;
}
