// Interaction test: draws, inspects, paves, and fast-forwards to the inspection.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(process.env.URL || 'http://localhost:5173/');
await page.waitForTimeout(800);
await page.click('#level-pocket');
await page.click('#brief-go');
await page.waitForTimeout(500);
const box = await page.locator('#view').boundingBox();
const at = (cx, cy) => [box.x + (cx / 96) * box.width, box.y + (cy / 64) * box.height];

// draw a path from Main St (10,1) to the Dairy door (68,52)
await page.keyboard.press('2');
let [x, y] = at(10.5, 2); await page.mouse.move(x, y); await page.mouse.down();
for (let k = 1; k <= 10; k++) { const [mx, my] = at(10.5 + 5.8 * k, 2 + 5 * k); await page.mouse.move(mx, my); }
await page.screenshot({ path: 'shots/play-1-drag.png' });
await page.mouse.up();
const after = await page.evaluate(() => ({ spent: window.desireLines.sim.spent, paved: window.desireLines.sim.totals.paved }));
console.log('after draw', after);

// fence
await page.keyboard.press('7');
[x, y] = at(30, 40); await page.mouse.move(x, y); await page.mouse.down();
[x, y] = at(50, 34); await page.mouse.move(x, y, { steps: 5 }); await page.mouse.up();

// hover a walker in Look mode
await page.keyboard.press('1');
await page.evaluate(() => window.desireLines.setSpeed(4));
await page.waitForTimeout(4000);
const w = await page.evaluate(() => { const w = window.desireLines.sim.walkers[0]; return w && { x: w.x, y: w.y }; });
if (w) { [x, y] = at(w.x, w.y); await page.mouse.move(x, y); await page.waitForTimeout(60); await page.screenshot({ path: 'shots/play-2-hover.png' }); }

// frame rate at 48x
await page.evaluate(() => window.desireLines.setSpeed(48));
const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res(n / 3); }; requestAnimationFrame(f); }));
console.log('fps at 48x', fps.toFixed(0), 'day', await page.evaluate(() => window.desireLines.sim.day));

// pave trails
await page.evaluate(() => window.desireLines.setSpeed(0));
await page.click('#pave-btn');
await page.waitForTimeout(200);
console.log('pave prompt:', await page.textContent('#pave-text'));
await page.screenshot({ path: 'shots/play-3-pave.png' });
await page.click('#pave-yes');
console.log('after pave', await page.evaluate(() => ({ spent: window.desireLines.sim.spent, pavedTrails: window.desireLines.sim.totals.pavedTrails })));

// heatmap on, fast forward to the inspection
await page.keyboard.press('h');
await page.evaluate(() => window.desireLines.setSpeed(48));
const t0 = Date.now();
await page.waitForSelector('#report:not([hidden])', { timeout: 180000 });
console.log('inspection after', ((Date.now() - t0) / 1000).toFixed(0), 's; grade', await page.textContent('#report-grade'));
await page.screenshot({ path: 'shots/play-4-report.png' });
await page.click('#report-keep');
await page.waitForTimeout(800);
await page.screenshot({ path: 'shots/play-5-heat.png' });
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
