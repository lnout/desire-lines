// Each level is a commission from the Parks Committee.
// Coordinates are metres on a 96 × 64 grid. Gates are added last so nothing paints over them.

const ellipsePts = (cx, cy, rx, ry, n = 48) =>
  Array.from({ length: n + 1 }, (_, k) => [cx + rx * Math.cos((k / n) * Math.PI * 2), cy + ry * Math.sin((k / n) * Math.PI * 2)]);

// A cycle route arriving at the park boundary. Mostly cyclists use it.
const CYCLE = { cycle: true, weight: 0.12, attract: { cyclist: 40, jogger: 3 } };

export const LEVELS = [
  {
    id: 'pocket',
    name: 'Pocket Park',
    subtitle: 'A humble lawn between a dairy and a bus stop',
    brief: [
      'The Committee has acquired a rectangle of grass. Residents cut across it to the dairy, the bus stop and the apartments.',
      'Lay paths so people use them and the lawn survives to day 30. Budget is tight. Watching before you build is free.',
    ],
    budget: 30000,
    tripsPerDay: 170,
    mix: { commuter: 3, retiree: 2, dogwalker: 2, student: 1, jogger: 1, parent: 1, teen: 1, cyclist: 1.6 },
    build(b, T) {
      b.building(62, 53, 16, 10, 'Dairy', '#e7c873');
      for (const [x, y] of [[30, 20], [52, 13], [72, 31], [38, 46], [82, 46], [17, 28], [60, 40], [44, 30], [86, 22], [9, 54]]) b.tree(x, y);
      b.gate('Main St', 8, 0, 5, 1, { weight: 1.2 });
      b.gate('Bus stop', 0, 38, 1, 5, { weight: 1.4, attract: { commuter: 2.5, student: 1.5 }, peaks: [8, 17.4] });
      b.gate('Apartments', 95, 10, 1, 5, { weight: 1.3 });
      b.gate('Dairy', 67, 52, 4, 1, { weight: 1.1, attract: { teen: 2, student: 1.5 } });
      b.gate('Lane', 20, 63, 4, 1, { weight: 0.7 });
      b.gate('Cycle route W', 0, 17, 1, 4, CYCLE);
      b.gate('Cycle route E', 95, 47, 1, 4, CYCLE);
    },
  },
  {
    id: 'station',
    name: 'Station Forecourt',
    subtitle: 'Home of the award-winning Serpentine Promenade',
    brief: [
      'The forecourt has an award-winning "Serpentine Promenade", designed to encourage mindful movement. In practice it encourages mud.',
      'Thousands of commuters dash between the station, the buses, the café and the Park & Ride. You can bulldoze the Promenade, but the architect will hear about it.',
    ],
    budget: 30000,
    tripsPerDay: 300,
    mix: { commuter: 6, student: 2, cyclist: 3, retiree: 1, parent: 1, teen: 1, jogger: 0.5 },
    build(b, T) {
      b.building(18, 1, 60, 11, 'Train Station', '#c07a5a');
      b.building(84, 26, 11, 15, 'Café', '#d9a066');
      b.rect(T.PLAZA, 1, 59, 94, 4);
      b.label(48, 61, 'BUS INTERCHANGE');
      b.ring(T.PLAZA, 48, 36, 5, 8.5);
      b.ellipse(T.WATER, 48, 36, 5.2);
      // The award-winning path: a lazy sine from the station doors to the buses.
      const pts = [];
      for (let y = 13; y <= 59; y++) pts.push([48 + 22 * Math.sin(((y - 13) / 46) * Math.PI * 2.5), y]);
      b.line(T.PATH, pts, 2);
      b.label(22, 23, 'Serpentine Promenade (award-winning)');
      for (let y = 18; y <= 54; y += 9) { b.tree(5, y); b.tree(80, y + 4); }
      for (const [x, y] of [[30, 48], [66, 46], [62, 22], [34, 18]]) b.tree(x, y);
      b.gate('Station', 43, 12, 10, 1, { weight: 3, attract: { commuter: 2, cyclist: 1.5 } });
      b.gate('Bus stop A', 8, 63, 8, 1, { weight: 1.5, attract: { student: 1.5 } });
      b.gate('Bus stop B', 76, 63, 8, 1, { weight: 1.5 });
      b.gate('Café', 83, 31, 1, 5, { weight: 0.9, attract: { retiree: 3, parent: 2, commuter: 0.6 } });
      b.gate('Park & Ride', 0, 24, 1, 7, { weight: 1.2, attract: { commuter: 1.6, cyclist: 0.3 } });
      b.gate('Cycleway W', 0, 44, 1, 4, CYCLE);
      b.gate('Cycleway E', 95, 49, 1, 4, CYCLE);
    },
  },
  {
    id: 'quad',
    name: 'University Quad',
    subtitle: 'A perfect square path. Flowerbeds on every diagonal.',
    brief: [
      'The Quad was laid out in 1926 with a perimeter path. Nobody has walked the perimeter since 1927.',
      'The Vice-Chancellor has just planted flowerbeds right across the diagonals. Twelve hundred students have a 9am lecture.',
    ],
    budget: 32000,
    tripsPerDay: 320,
    mix: { student: 7, teen: 1, retiree: 1, jogger: 1, cyclist: 2.2, commuter: 1 },
    build(b, T) {
      b.building(30, 1, 36, 10, 'Library', '#a9b6c2');
      b.building(86, 16, 9, 32, 'Lecture Theatre', '#c9a27e');
      b.building(1, 18, 9, 26, 'Student Union', '#b9a0c9');
      b.building(40, 54, 16, 9, 'Café', '#d9a066');
      b.line(T.PATH, [[16, 16], [80, 16], [80, 48], [16, 48], [16, 16]], 2);
      b.line(T.PATH, [[48, 12], [48, 16]], 2);
      b.line(T.PATH, [[11, 30], [16, 30]], 2);
      b.line(T.PATH, [[85, 32], [80, 32]], 2);
      b.line(T.PATH, [[48, 53], [48, 48]], 2);
      b.line(T.PATH, [[17, 62], [17, 48]], 2);
      b.line(T.PATH, [[77, 62], [77, 48]], 2);
      for (const [x, y] of [[31, 25], [65, 25], [31, 40], [65, 40]]) b.ellipse(T.FLOWERS, x, y, 6.5, 3.2);
      b.ring(T.PLAZA, 48, 32, 2, 4);
      b.building(47, 31, 2, 2, '', '#8d939a', 'statue');
      b.label(48, 37.5, 'The Founder');
      for (const [x, y] of [[22, 22], [74, 22], [22, 42], [74, 42], [6, 52], [90, 56], [26, 58], [68, 58], [88, 8], [8, 8]]) b.tree(x, y, 2.3);
      b.gate('Library', 45, 11, 6, 1, { weight: 1.5 });
      b.gate('Lecture Theatre', 85, 29, 1, 6, { weight: 1.7, peaks: [9, 11, 14] });
      b.gate('Student Union', 10, 27, 1, 6, { weight: 1.2, attract: { teen: 2 } });
      b.gate('Café', 45, 53, 6, 1, { weight: 1, peaks: [12.5], attract: { retiree: 2 } });
      b.gate('Halls', 14, 63, 6, 1, { weight: 1.4, peaks: [8.5, 21] });
      b.gate('Bus stop', 74, 63, 6, 1, { weight: 1.2, attract: { commuter: 3 }, peaks: [8.3, 17] });
      b.gate('Cycle route W', 0, 49, 1, 4, CYCLE);
      b.gate('Cycle route E', 95, 52, 1, 4, CYCLE);
    },
  },
  {
    id: 'reserve',
    name: 'Neighbourhood Reserve',
    subtitle: 'Duck pond, playground, dogs. So many dogs.',
    brief: [
      'A much-loved reserve with a duck pond, a fenced playground, public toilets and a school gate that floods with families twice a day.',
      'The loop path around the pond is lovely. It just doesn\'t go anywhere anyone needs to go.',
    ],
    budget: 30000,
    tripsPerDay: 230,
    mix: { dogwalker: 4, parent: 3, retiree: 2, teen: 2, jogger: 2, student: 1, commuter: 1, cyclist: 1.8 },
    build(b, T) {
      b.ellipse(T.WATER, 34, 30, 12, 8);
      b.line(T.PATH, ellipsePts(34, 30, 16.5, 12), 2);
      b.label(34, 30, 'Duck Pond');
      b.rect(T.PLAZA, 60, 18, 15, 12);
      // Playground fence with a gate on each side.
      b.line(T.FENCE, [[59.5, 22], [59.5, 17.5], [64.5, 17.5]], 1);
      b.line(T.FENCE, [[69.5, 17.5], [75.5, 17.5], [75.5, 21.5]], 1);
      b.line(T.FENCE, [[75.5, 25.5], [75.5, 30.5], [70, 30.5]], 1);
      b.line(T.FENCE, [[65, 30.5], [59.5, 30.5], [59.5, 26]], 1);
      b.building(80, 40, 6, 5, 'Toilets', '#9fb4a8');
      for (const [x, y] of [[12, 10], [20, 50], [52, 10], [52, 48], [88, 30], [70, 54], [84, 56], [10, 36], [44, 52], [64, 40], [28, 10], [90, 6]]) b.tree(x, y, 2.8);
      b.gate('Playground', 65, 22, 5, 3, { weight: 1.3, attract: { parent: 4, teen: 0.3, commuter: 0.1, cyclist: 0 } });
      b.gate('Toilets', 82, 45, 2, 1, { weight: 0.5 });
      b.gate('School', 50, 63, 6, 1, { weight: 1.1, peaks: [8.3, 15.1], attract: { parent: 2.5, teen: 2.5, student: 0.4 } });
      b.gate('Elm St', 20, 0, 5, 1, { weight: 1 });
      b.gate('Oak Ave', 0, 46, 1, 5, { weight: 1 });
      b.gate('Bus stop', 95, 10, 1, 5, { weight: 1, attract: { commuter: 3 } });
      b.gate('Dairy', 8, 63, 5, 1, { weight: 0.8, attract: { teen: 2 } });
      b.gate('Cycleway W', 0, 8, 1, 4, CYCLE);
      b.gate('Cycleway E', 95, 52, 1, 4, CYCLE);
    },
  },
  {
    id: 'sandbox',
    name: 'Sandbox',
    subtitle: 'Unlimited budget. No architect. No mercy.',
    brief: ['An empty lawn, six entrances and a blank cheque. Try a fortress of fences, a maze of hedges, or just do nothing and see what happens.'],
    budget: 10_000_000,
    sandbox: true,
    tripsPerDay: 260,
    mix: { commuter: 2, retiree: 1, jogger: 1, dogwalker: 1, student: 1, teen: 1, cyclist: 1.6, parent: 1 },
    build(b) {
      for (const [x, y] of [[48, 32], [24, 20], [72, 44]]) b.tree(x, y, 3);
      b.gate('North', 46, 0, 5, 1);
      b.gate('South', 46, 63, 5, 1);
      b.gate('West', 0, 29, 1, 5);
      b.gate('East', 95, 29, 1, 5);
      b.gate('NE corner', 88, 0, 5, 1, { weight: 0.8 });
      b.gate('SW corner', 0, 56, 1, 5, { weight: 0.8 });
      b.gate('Cycle route W', 0, 12, 1, 4, CYCLE);
      b.gate('Cycle route E', 95, 46, 1, 4, CYCLE);
    },
  },
];
