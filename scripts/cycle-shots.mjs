// Visual check of cycling infrastructure: node scripts/cycle-shots.mjs
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(process.env.URL || 'http://localhost:5173/');
await page.waitForTimeout(600);
await page.click('#level-station');
await page.click('#brief-go');
await page.waitForTimeout(400);
const box = await page.locator('#view').boundingBox();
const at = (cx, cy) => [box.x + (cx / 96) * box.width, box.y + (cy / 64) * box.height];
async function drag(key, pts) {
  await page.keyboard.press(key);
  let [x, y] = at(...pts[0]); await page.mouse.move(x, y); await page.mouse.down();
  for (const p of pts.slice(1)) { [x, y] = at(...p); await page.mouse.move(x, y, { steps: 8 }); }
  await page.mouse.up();
}
// cycleway W → E across the forecourt, via the station doors
await drag('4', [[1.5, 46], [30, 30]]);
await drag('4', [[30, 30], [47, 14.5]]);
await drag('4', [[47, 14.5], [70, 30]]);
await drag('4', [[70, 30], [94.5, 51]]);
// shared path from bus stop A to the fountain plaza
await drag('3', [[12, 58], [40, 40]]);
// footpath from Park & Ride towards the fountain, stopping short of the cycleway, and one beyond it
await drag('2', [[1.5, 27], [22, 30.5]]);
await drag('2', [[27, 38], [40, 40]]);
// narrowest brush: shared paths / cycleways must still come out 2 m wide
await page.click('#brush-1');
await drag('4', [[60, 40], [75, 40]]);
const w = await page.evaluate(() => { const s = window.desireLines.sim; let rows = new Set(); for (let y = 35; y < 46; y++) if (s.type[y * 96 + 67] === 12) rows.add(y); return rows.size; });
console.log('cycleway drawn with 1 m brush is', w, 'm wide');
await page.click('#brush-2');
// one click on the cycleway between the two footpath ends
await page.keyboard.press('5');
{ const [x, y] = at(24.5, 34.2); await page.mouse.move(x, y); await page.waitForTimeout(100); await page.screenshot({ path: 'shots/cycle-0b-crossing-hover.png' }); await page.mouse.click(x, y); }
console.log('crossings', await page.evaluate(() => window.desireLines.sim.crossings.length), await page.textContent('#hint'));
// bike racks by the station doors and the café
await page.keyboard.press('6');
for (const [cx, cy] of [[42, 15], [55, 15], [80, 30]]) { const [x, y] = at(cx, cy); await page.mouse.click(x, y); }
await page.screenshot({ path: 'shots/cycle-0-parking-tool.png' });
await page.keyboard.press('1');
await page.evaluate(() => window.desireLines.setSpeed(16));
await page.waitForTimeout(8000);
await page.evaluate(() => window.desireLines.setSpeed(1));
await page.waitForTimeout(1200);
await page.screenshot({ path: 'shots/cycle-1.png' });
await page.keyboard.press('h'); await page.keyboard.press('h');
await page.waitForTimeout(600);
await page.screenshot({ path: 'shots/cycle-2-heat.png' });
console.log(await page.evaluate(() => { const s = window.desireLines.sim; const d = s.days[s.days.length - 1]; return { day: s.day, spent: s.spent, racks: s.racks.map(r => r.parked.length), crossings: s.totals.crossing, bikeSat: d && (d.bikeSat / d.bikeTrips).toFixed(2), conflicts: d?.conflicts }; }));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
