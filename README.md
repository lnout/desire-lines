# Desire Lines

A park simulator about the paths people actually take.

You are the Parks Committee's path planner. Lay out paths, fences, hedges, flowerbeds
and "Keep off the grass" signs. Then open the park and watch commuters, retirees, dog walkers,
cyclists, parents with prams and teenagers wear their own desire lines into your lawn.
On day 30 the Committee inspects and grades you on public satisfaction, lawn condition,
whether your paths actually get used, and budget.

## Play

- **Single file:** open `dist/desire-lines.html` in a browser (no server needed).
- **From source:** `npm start`, then open http://localhost:5173.

### Controls

| Key | Action |
| --- | --- |
| `1`–`0`, `-`, `=` | Look, Footpath, Shared path, Cycleway, Zebra crossing, Bike parking, Fence, Hedge, Flowerbed, Sign, Re-turf, Bulldoze |
| Drag | Build (straight lines snap to 45°; hold Shift to stop snapping) |
| Click a person | Follow them and trace the route they choose |
| `Space` | Pause / resume |
| `H` | Heatmap: off → everyone → cyclists |

Tip: let people walk for a few days, then use **Pave worn trails** (trails cyclists use become shared path).

### Cycling

Each park has cycle-route entrances on its boundary (red labels). Cyclists ride slowly and grumpily on
grass and footpaths, happily on shared paths, and fastest on cycleways. Shared paths are cheaper than a
separate cycleway plus footpath, but busy ones produce near-misses; walkers also stray onto cycleways
when it saves them distance, and step onto them to cross. Click a cycleway to place a **zebra crossing**: it
reads the cycleway's direction and width, spans it, and joins up footpaths that stop short on either side.
Bikes give way there, so crossings stop near-misses. Shared paths and cycleways are always at least 2 m wide. **Bike parking** ($250, 8 bikes) goes within
7 m of a destination entrance; cyclists arriving with nowhere to lock up are unhappy, and full racks don't help
much either. Cyclist satisfaction is its own line in the inspection.

Fences are the cheapest thing to build ($5/m): a quick way to steer people, at the cost of hops and grumbling.

## How it works

- The lawn is a 96 × 64 m grid. Each kind of person has a cost model: how much they mind grass,
  mud, fences, hedges and flowerbeds compared with paving.
- For every entrance and cost model, a Dijkstra cost-to-go field (16-neighbourhood, so routes
  over open grass come out nearly straight) tells people which way to head. Fields refresh
  continuously as the ground changes.
- Every metre walked on grass tramples it a little; trampled ground becomes cheaper to walk on, so
  trails reinforce themselves. Untrodden dirt grows back over about two weeks.
- Fences get hopped when the detour is long enough. Hedges and flowerbeds wear out and become gaps.

## Develop

```
npm test               # simulation tests (node:test)
node scripts/build.mjs # bundle into dist/
node scripts/balance.mjs [level] [strategy]  # headless 30-day balance runs
node scripts/shots.mjs # screenshots via Edge (needs `npm start` running)
```
