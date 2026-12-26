import { gauss, pick } from './rng.js';

// Who walks through the park, how they feel about grass, and what they mutter.
// profile    → which cost model they use for routing (see PROFILES in sim.js)
// detourTol  → how much extra distance (as a fraction) before they get grumpy
// grassHate  → how much walking on grass/mud ruins their day
export const PERSONAS = {
  commuter: {
    label: 'Commuter', color: '#2f5fd0', profile: 'rushed', speed: 1.75, wobble: 0.03,
    detourTol: 0.3, grassHate: 0.05, hopHate: 0, mudHate: 0.6, ages: [24, 58],
    pref: (h) => 0.15 + 2.2 * (gauss(h, 8, 0.9) + gauss(h, 17.4, 1.1)),
  },
  retiree: {
    label: 'Retiree', color: '#9b5fc9', profile: 'careful', speed: 0.95, wobble: 0.05,
    detourTol: 1.2, grassHate: 0.55, hopHate: 1, mudHate: 0.9, ages: [66, 91],
    pref: (h) => 0.1 + 1.2 * gauss(h, 11, 2.2),
  },
  jogger: {
    label: 'Jogger', color: '#ff7a1a', profile: 'normal', speed: 2.9, wobble: 0.02,
    detourTol: 0.9, grassHate: 0, hopHate: 0, mudHate: 0.15, ages: [19, 55],
    pref: (h) => 0.15 + 1.6 * (gauss(h, 6.8, 0.8) + gauss(h, 18.8, 1.2)),
  },
  dogwalker: {
    label: 'Dog walker', color: '#8a5a32', profile: 'normal', speed: 1.1, wobble: 0.55, dog: true,
    detourTol: 1.6, grassHate: 0, hopHate: 0.5, mudHate: 0.25, ages: [21, 77],
    pref: (h) => 0.3 + 1.2 * (gauss(h, 7.4, 1) + gauss(h, 18.4, 1.3)),
  },
  student: {
    label: 'Student', color: '#159f92', profile: 'rushed', speed: 1.3, wobble: 0.3,
    detourTol: 0.5, grassHate: 0.05, hopHate: 0, mudHate: 0.35, ages: [17, 26],
    pref: (h) => 0.25 + gauss(h, 9.5, 1.2) + gauss(h, 12.5, 1) + gauss(h, 15.5, 1.3),
  },
  teen: {
    label: 'Teenager', color: '#e0245e', profile: 'rebel', speed: 1.45, wobble: 0.12,
    detourTol: 0.4, grassHate: 0, hopHate: 0, mudHate: 0, ages: [13, 17],
    pref: (h) => 0.1 + 1.6 * gauss(h, 15.4, 0.9) + 0.8 * gauss(h, 20, 1.2),
  },
  cyclist: {
    label: 'Cyclist', color: '#e5b400', profile: 'cycle', speed: 4.3, wobble: 0.01, bike: true,
    detourTol: 0.5, grassHate: 0.65, hopHate: 1, mudHate: 0.7, ages: [16, 70],
    pref: (h) => 0.3 + 1.4 * (gauss(h, 8, 1) + gauss(h, 17.5, 1.1)),
  },
  parent: {
    label: 'Parent with pram', color: '#e27fae', profile: 'wheels', speed: 1.0, wobble: 0.04, pram: true,
    detourTol: 0.9, grassHate: 0.6, hopHate: 1, mudHate: 0.7, ages: [26, 44],
    pref: (h) => 0.2 + gauss(h, 10, 1.4) + 1.2 * gauss(h, 15, 0.8),
  },
};

// Things people say out loud, by situation.
const LINES = {
  commuter: {
    spawn: ['Late. Late. Late.', 'Train in 4 minutes.', '*speed-walking intensifies*', 'Coffee. Then train. Then coffee.'],
    grass: ['The shortest path is a straight line.', 'Pythagoras agrees with me.', 'Your path is a suggestion.',
      'Geometry > aesthetics.', "I don't have time for curves.", 'Cutting the corner. Obviously.'],
    path: ['Oh nice, the path goes the right way.', 'Someone actually thought about this.'],
    detour: ['Why does this path go via Hamilton?', 'Who designed this, a snake?', 'I can SEE where I want to go.'],
    hop: ['Fence? What fence?', 'Saved nine seconds.', 'Parkour, baby.'],
    flowers: ['Sorry, petunias.', "Didn't see them. Didn't look."],
    sign: ['Signs don\'t apply to people in a hurry.'],
    hedge: ['Through the hedge it is.'],
  },
  retiree: {
    grass: ['Well, I never. No path!', 'My hip does not like this lawn.', "In my day there'd be a path here."],
    path: ['Lovely bit of paving, this.', 'Ooh, nice and level.', "I'm writing to the Council. To say thanks."],
    sign: ['Quite right. Keep off the grass.', 'Good sign. Very legible.'],
    cycleway: ['Is this for bikes? It is very red.', 'I shall walk on the edge.'],
    detour: ["I'll take the long way. I've got all day.", 'The scenic route. How nice.'],
    mud: ['These are my good shoes!'],
  },
  jogger: {
    spawn: ['Five more k.', "In the zone. Don't talk to me."],
    grass: ['Soft surface! Good for the knees.', 'Strava says go straight.'],
    cycleway: ['Cycleway? Running counts.'],
    path: ['Personal best incoming!', 'On your left!'],
    hop: ['Hurdles! Love it.'],
  },
  dogwalker: {
    grass: ['Biscuit, NO.', "He's friendly! He's friendly!", 'Drop it. DROP IT.', 'Who\'s a good boy? Not you, right now.'],
    path: ['Heel, Biscuit. Heel.', 'Good boy. Stay on the path.'],
    flowers: ['Biscuit is in the petunias again.', '...I didn\'t see anything.'],
    hedge: ['Biscuit found a gap!'],
  },
  student: {
    spawn: ['Running late for my 9am. It\'s 11.'],
    grass: ['*on phone*', 'wait where am I', 'lol', '*on phone* ...oh, grass'],
    path: ['*on phone* ...oh, a path'],
    hop: ['Lowkey a shortcut.'],
    flowers: ['oops'],
  },
  teen: {
    grass: ['Paths are for squares.', 'lol no', 'Make me.'],
    sign: ['"Keep off the grass"? Ok boomer.', 'Signs are just vibes.', 'Bet.'],
    hop: ['Fence: 0. Me: 1.', 'Too easy.'],
    flowers: ['Flowers were mid anyway.'],
    hedge: ['New shortcut unlocked.'],
  },
  cyclist: {
    spawn: ['Ding ding!'],
    grass: ['Where\'s the cycleway?!', 'My tyres did NOT consent to this.', 'Is this a gravel ride now?'],
    path: ['Smooth as.'],
    detour: ['This network has gaps.', 'Missing link. As usual.'],
    hop: ['Lifting the bike over. Again.'],
    footpath: ['Footpath again. Sorry, sorry!', 'No cycleway, so... footpath.', 'Excuse me. Sorry. Excuse me.'],
    cycleway: ['Proper cycleway! Love it.', 'Now THIS is infrastructure.', 'Wheee!', 'Separated! From people! Bliss.'],
    shared: ['Shared path! Ding ding!', 'Bit busy, but it goes the right way.'],
  },
  parent: {
    grass: ['Do you know how hard it is to push a pram on grass?', 'Bumpy bumpy bumpy...', 'This lawn is not pram-rated.'],
    path: ['Smooth! Bless whoever built this.', "Baby's asleep. Don't change anything."],
    hop: ['Lifting a pram over a fence. Great. Love that.'],
  },
};

const GIVE_UP = ['Gave up. Calling an Uber.', 'I live here now.', 'This park is a labyrinth.', 'Nope.'];

export function sayLine(rng, persona, ctx) {
  if (ctx === 'lost') return pick(rng, GIVE_UP);
  const bank = LINES[persona]?.[ctx];
  return bank && bank.length ? pick(rng, bank) : null;
}

// Formal written feedback, generated from how a trip actually went.
export function submission(rng, trip, fromLabel, toLabel) {
  const P = PERSONAS[trip.persona];
  const { ratio, grassFrac, hops, trampled, persona, sawSign, mud } = trip;
  const opts = [];
  const add = (w, text, stars) => opts.push({ w, text, stars });

  if (grassFrac < 0.15 && ratio < 1.15) {
    add(3, 'Thank you for putting the path where I was already going to walk.', 5);
    add(2, `Path goes straight from the ${fromLabel} to the ${toLabel}. Five stars. Would walk again.`, 5);
    if (P.profile === 'wheels') add(4, 'Smooth, direct, no grass. Is this what other countries feel like?', 5);
  }
  if (grassFrac < 0.15 && ratio > 1.35) {
    add(4, `The path from the ${fromLabel} to the ${toLabel} took me on a scenic tour I did not request.`, 2);
    if (P.profile === 'rushed') add(3, "I followed your path. I missed my train. I hope it was worth it.", 1);
  }
  if (grassFrac > 0.5) {
    if (P.profile === 'careful') add(5, `There is no path between the ${fromLabel} and the ${toLabel}. I am ${trip.age}.`, 1);
    if (P.profile === 'rushed') add(4, `I have walked across your lawn 400 times. I will do it 400 more. Build the path.`, 3);
    if (P.profile === 'wheels') add(5, P.pram
      ? 'Pushed a pram across your lawn. The baby is now an off-road enthusiast.'
      : 'Please consider cyclists. Some of us have skinny tyres and big dreams.', 1);
    if (mud) add(4, "It's not a lawn any more, it's a mudslide. Just pave it.", 2);
    if (persona === 'dogwalker') add(3, 'Nice open grass. Biscuit approves. 10/10 sniffs.', 5);
    if (persona === 'teen') add(2, 'paths r for squares', 4);
  }
  if (hops > 0) {
    add(4, 'Why is there a fence across the only route anyone actually uses?', 2);
    if (persona === 'jogger' || persona === 'teen') add(3, 'Love the new fence. Great for hurdles. Please add more.', 5);
    if (P.profile === 'wheels') add(5, 'I had to lift my bike over your fence. My back has filed its own submission.', 1);
  }
  if (trip.conflicts > 0) {
    if (P.profile === 'cycle') add(5, 'Spent my whole ride dinging my bell at pedestrians. Please give bikes their own space.', 2);
    else add(5, 'Nearly flattened by a cyclist. Lovely park otherwise.', 2);
  }
  if (P.profile === 'cycle' && trip.cyclewayFrac > 0.6 && grassFrac < 0.1) add(6, 'A continuous, separated cycleway through a park. I wept. Five stars.', 5);
  if (P.profile === 'cycle' && trip.footpathFrac > 0.4) add(5, `Had to ride the footpath from the ${fromLabel} to the ${toLabel}. Nobody enjoyed it, least of all me.`, 2);
  if (trip.parking === 'none') add(5, `No bike parking at the ${toLabel}. My bike is now locked to a sapling.`, 1);
  if (trip.parking === 'full') add(4, `The bike rack at the ${toLabel} was full. Great sign, terrible capacity.`, 2);
  if (trip.parking === 'ok') add(3, `Bike parking right at the ${toLabel}. Small thing, big difference.`, 5);
  if (trampled > 0) add(4, 'Lovely flowerbed. Shame it was planted on the desire line.', 3);
  if (sawSign && P.profile === 'rebel') add(4, 'I saw the sign. It opened up my eyes. I still walked on the grass.', 4);
  if (sawSign && P.profile === 'careful') add(3, 'Thank you for the "Keep off the grass" sign. Now please give me something else to walk on.', 3);

  // Background noise of any public consultation
  add(0.2, 'Can we get a bench?', 3);
  add(0.15, 'Nice park. Needs more dogs.', 4);
  add(0.12, 'Please name the pond after my cat, Mr Whiskers.', 3);
  add(0.12, 'I am opposed to this park, and also to the previous park.', 1);
  add(0.1, 'Could you make it less windy?', 2);
  add(0.1, 'Where is the nearest flat white?', 3);

  let total = 0;
  for (const o of opts) total += o.w;
  let r = rng() * total;
  for (const o of opts) {
    r -= o.w;
    if (r <= 0) return o;
  }
  return opts[opts.length - 1];
}
