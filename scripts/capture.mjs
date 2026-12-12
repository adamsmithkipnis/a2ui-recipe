// Renders a screen in headless Chromium, saves shots/<screen>.png, taps the first button to
// check that an action comes back, and fails on any renderer error. Run `npm run build` first.
import {createRequire} from 'module'; import fs from 'fs';
import {serve} from './serve.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');
const srv = serve(0), port = srv.address().port;
const screens = process.argv.length > 2 ? process.argv.slice(2) : ['recipes'];
fs.mkdirSync('shots', {recursive: true});
const browser = await chromium.launch(); let failed = 0;
for (const screen of screens) {
  const page = await browser.newPage({viewport: {width: 452, height: 900}, deviceScaleFactor: 2});
  const problems = [];
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => problems.push(String(e).slice(0, 200)));
  await page.goto(`http://localhost:${port}/?screen=${screen}`);
  await page.waitForFunction('window.__ready === true'); await page.waitForTimeout(400);
  await page.screenshot({path: `shots/${screen}.png`, fullPage: true});
  const buttons = page.locator('#screen button');
  if (await buttons.count()) { await buttons.first().click(); await page.waitForTimeout(200); }
  const actions = await page.evaluate('window.__actions');
  if (problems.length) failed++;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${screen}  buttons=${await buttons.count()}  firstAction=${JSON.stringify(actions[0] ?? null)}`);
  problems.forEach(p => console.log('     ' + p));
  await page.close();
}
await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
