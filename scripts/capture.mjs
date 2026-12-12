// Starts the app and mock agent, then walks through the whole flow in headless Chromium like a
// user would: confirm the inventory, find recipes, open one, go back, edit the list.
// Saves a screenshot per step to shots/ and fails on any renderer error or failed check.
// Run `npm run build` first.
import {createRequire} from 'module'; import fs from 'fs';
import {start} from '../server/index.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');

process.env.MOCK_DELAY = '0';
const srv = start(0), port = srv.address().port;
fs.mkdirSync('shots', {recursive: true});
const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 452, height: 900}, deviceScaleFactor: 2});
const problems = [], results = [];
page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text().slice(0, 200)); });
page.on('pageerror', e => problems.push(String(e).slice(0, 200)));
const check = (ok, label) => results.push([!!ok, label]);
const idle = () => page.waitForFunction(() => document.getElementById('screen').getAttribute('aria-busy') === 'false');
const shot = name => page.screenshot({path: `shots/${name}.png`, fullPage: true});
const tap = async name => { await page.getByRole('button', {name}).first().click(); await idle(); };
const surfaceIds = () => page.evaluate(() => [...new Set(window.__exchanges.flatMap(x => x.messages.map(m => m.createSurface?.surfaceId).filter(Boolean)))]);

try {
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction('window.__ready === true'); await idle();
  check(await page.getByText("Here's what I found").isVisible(), 'start: agent sends the inventory screen');
  check(!(await page.getByRole('checkbox', {name: /Leftovers/}).isChecked()), 'start: very unsure items arrive unchecked');
  await shot('1-inventory');

  await page.getByRole('checkbox', {name: /Eggs/}).uncheck();
  await page.getByRole('textbox').fill('Butter');
  await tap('Add');
  check(await page.getByRole('checkbox', {name: /Butter/}).isChecked(), 'add_item: agent patches /items and Butter appears');

  await tap('Find recipes');
  const sent = (await page.evaluate('window.__exchanges')).at(-1);
  check(sent.dataModel.surfaces['inventory-1'].items.find(i => i.name === 'Eggs').included === false,
    'find_recipes: the edited inventory travels with the action');
  const titles = await page.locator('#screen h3').allTextContents();
  check(titles.length === 2 && !titles.some(t => /frittata|fried rice/i.test(t)),
    `find_recipes: egg recipes drop out without eggs (got: ${titles.join(' / ')})`);
  check(!(await page.getByText("Here's what I found").count()), 'find_recipes: inventory surface is deleted');
  await shot('2-recipes');

  await tap('Cook this');
  check(await page.getByRole('heading', {name: /Lemon garlic chicken/}).isVisible(), 'select_recipe: detail screen for the tapped card');
  check(await page.getByText(/Roast until the chicken/).first().isVisible(), 'select_recipe: steps render');
  await shot('3-recipe-detail');

  await tap('← All recipes');
  check((await page.locator('#screen h3').count()) === 2, 'back_to_recipes: same two recipes come back');
  await tap('Edit my list');
  check(!(await page.getByRole('checkbox', {name: /Eggs/}).isChecked())
    && await page.getByRole('checkbox', {name: /Butter/}).isChecked(), 'edit_inventory: earlier edits are kept');
  await page.getByRole('checkbox', {name: /Eggs/}).check();
  await tap('Find recipes');
  check((await page.locator('#screen h3').count()) === 4, 'with eggs back, all four recipes appear');

  const ids = await surfaceIds();
  check(new Set(ids).size === ids.length, `every screen gets a new surface id (${ids.join(', ')})`);
} catch (e) {
  results.push([false, 'flow threw: ' + String(e.message).split('\n')[0]]);
  await shot('error');
}

// The same first screen in dark mode, to catch colors that only work in one theme.
const dark = await browser.newPage({viewport: {width: 452, height: 900}, deviceScaleFactor: 2, colorScheme: 'dark'});
await dark.goto(`http://localhost:${port}/`); await dark.waitForFunction('window.__ready === true');
await dark.screenshot({path: 'shots/1-inventory-dark.png', fullPage: true});
const contrast = await dark.evaluate(() => {
  const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const bgOf = el => { for (; el; el = el.parentElement) { const b = getComputedStyle(el).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(b)) return b; } return 'rgb(255,255,255)'; };
  const el = [...document.querySelectorAll('#screen h3')].find(h => /Double-check/.test(h.textContent));
  const [a, b] = [lum(getComputedStyle(el).color), lum(bgOf(el))];
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
});
check(contrast >= 4.5, `dark mode: card heading contrast ${contrast.toFixed(1)}:1 (needs 4.5)`);

await browser.close(); srv.close();
results.forEach(([ok, label]) => console.log(`${ok ? '✓' : '✗'} ${label}`));
problems.forEach(p => console.log('! ' + p));
process.exit(problems.length || results.some(([ok]) => !ok) ? 1 : 0);
