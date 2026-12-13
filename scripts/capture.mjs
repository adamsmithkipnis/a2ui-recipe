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
const app = page.locator('#screen');
const check = (ok, label) => results.push([!!ok, label]);
const idle = () => page.waitForFunction(() => document.getElementById('screen').getAttribute('aria-busy') === 'false');
const shot = name => page.screenshot({path: `shots/${name}.png`, fullPage: true});
const tap = async name => { await app.getByRole('button', {name}).first().click(); await idle(); };
const surfaceIds = () => page.evaluate(() => [...new Set(window.__exchanges.flatMap(x => x.messages.map(m => m.createSurface?.surfaceId).filter(Boolean)))]);

try {
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction('window.__ready === true'); await idle();
  check(await app.getByText("Here's what I found").isVisible(), 'start: agent sends the inventory screen');
  check(!(await app.getByRole('checkbox', {name: /Leftovers/}).isChecked()), 'start: very unsure items arrive unchecked');
  await shot('1-inventory');

  check(await app.getByRole('button', {name: 'Add'}).isDisabled(), 'checks: Add is disabled while the field is empty');
  await app.getByRole('checkbox', {name: /Eggs/}).uncheck();
  await app.getByRole('textbox').fill('Butter');
  await tap('Add');
  check(await app.getByRole('checkbox', {name: /Butter/}).isChecked(), 'add_item: agent patches /items and Butter appears');

  await tap('Find recipes');
  const sent = (await page.evaluate('window.__exchanges')).at(-1);
  check(sent.dataModel.surfaces['inventory-1'].items.find(i => i.name === 'Eggs').included === false,
    'find_recipes: the edited inventory travels with the action');
  const titles = await page.locator('#screen h3').allTextContents();
  check(titles.length === 2 && !titles.some(t => /frittata|fried rice/i.test(t)),
    `find_recipes: egg recipes drop out without eggs (got: ${titles.join(' / ')})`);
  check(!(await app.getByText("Here's what I found").count()), 'find_recipes: inventory surface is deleted');
  await shot('2-recipes');

  await tap('Cook this');
  check(await app.getByRole('heading', {name: /Lemon garlic chicken/}).isVisible(), 'select_recipe: detail screen for the tapped card');
  check(await app.getByText(/Roast until the chicken/).first().isVisible(), 'select_recipe: steps render');
  await shot('3-recipe-detail');

  // Cooking mode: one surface for the whole recipe, patched step by step.
  await tap('Start cooking');
  check(await app.getByText('Step 1 of 5').isVisible(), 'start_cooking: step 1 of 5');
  check(await app.getByRole('button', {name: 'Back', exact: true}).isDisabled(), 'checks: Back is disabled on step 1');
  await page.evaluate(() => { document.querySelector('#screen h2').closest('.a2ui-text').dataset.marker = 'same-node'; });
  await tap('Next step');
  const ex = (await page.evaluate('window.__exchanges')).at(-1);
  check(ex.messages.every(m => m.updateDataModel), `next_step: agent sends only data patches (${ex.messages.map(m => m.updateDataModel?.path).join(', ')})`);
  check(await app.getByText('Step 2 of 5').isVisible() && await app.getByText(/Toss the chicken/).first().isVisible(), 'next_step: step 2 shows');
  check(await page.evaluate(() => document.querySelector('#screen h2')?.closest('.a2ui-text')?.dataset.marker === 'same-node'), 'next_step: the Text component updates in place (same DOM node)');
  check(await app.getByRole('button', {name: 'Back', exact: true}).isEnabled(), 'checks: Back enables once step > 1');
  await tap('Next step'); await tap('Next step');
  check(await app.getByText('Timer: 30–35 min').isVisible(), 'step 4 shows a timer hint parsed from the text');
  await shot('4-cooking');
  await tap('Back');
  check(await app.getByText('Step 3 of 5').isVisible(), 'prev_step: goes back one step');
  await tap('Next step'); await tap('Next step');
  check(await app.getByRole('button', {name: 'Done'}).isVisible(), 'last step: Next becomes Done');
  await tap('Done');
  check(await app.getByText('Enjoy your meal').isVisible(), 'Done: finished screen');
  await tap('Back to recipes');
  check((await page.locator('#screen h3').count()) === 2, 'back_to_recipes: same two recipes come back');
  await tap('Edit my list');
  check(!(await app.getByRole('checkbox', {name: /Eggs/}).isChecked())
    && await app.getByRole('checkbox', {name: /Butter/}).isChecked(), 'edit_inventory: earlier edits are kept');
  await app.getByRole('checkbox', {name: /Eggs/}).check();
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

// Replay mode: the recipe list layout comes from saved model responses, one per visit.
process.env.UI_SOURCE = 'replay';
const rp = await browser.newPage({viewport: {width: 452, height: 900}, deviceScaleFactor: 2});
rp.on('console', m => { if (m.type() === 'error') problems.push(m.text().slice(0, 200)); });
const rapp = rp.locator('#screen');
const ridle = () => rp.waitForFunction(() => document.getElementById('screen').getAttribute('aria-busy') === 'false');
const rtap = async name => { await rapp.getByRole('button', {name, exact: true}).first().click(); await ridle(); };
const lastNotes = () => rp.evaluate(() => window.__exchanges.at(-1).notes.join('\n'));
try {
  await rp.goto(`http://localhost:${port}/?debug`); await rp.waitForFunction('window.__ready === true'); await ridle();
  await rtap('Find recipes');
  check(/Generated layout \(replay a-compact/.test(await lastNotes()), 'replay: first visit uses a-compact.json');
  check(await rapp.getByText('Dinner ideas').isVisible() && (await rapp.getByRole('button', {name: 'Cook', exact: true}).count()) === 4,
    'replay: compact layout renders a Cook button per recipe');
  await rp.screenshot({path: 'shots/5a-generated-compact.png', fullPage: true});
  await rtap('Cook');
  check(await rapp.getByRole('button', {name: 'Start cooking'}).isVisible(), 'replay: generated button sends a working select_recipe');
  await rtap('← All recipes');
  check(/b-why-first/.test(await lastNotes()) && await rapp.getByText('Good fits for your kitchen').isVisible(), 'replay: second visit uses b-why-first.json');
  await rp.screenshot({path: 'shots/5b-generated-why-first.png', fullPage: true});
  await rtap('See recipe'); await rtap('← All recipes');
  const notes = await lastNotes();
  check(/Rejected generated layout \(replay c-has-mistakes/.test(notes), 'replay: third visit rejects c-has-mistakes.json');
  for (const want of ['Unknown component "Chip"', 'missing child "badge"', 'action "cook_now"', '"rating"', "received 'h2'"])
    check(notes.includes(want), `validator catches: ${want}`);
  check(await rapp.getByText('What you can make tonight').isVisible(), 'replay: falls back to the template after rejecting');
  await rp.screenshot({path: 'shots/5c-rejected-fallback.png', fullPage: true});
} catch (e) { results.push([false, 'replay flow threw: ' + String(e.message).split('\n')[0]]); }
delete process.env.UI_SOURCE;

await browser.close(); srv.close();
results.forEach(([ok, label]) => console.log(`${ok ? '✓' : '✗'} ${label}`));
problems.forEach(p => console.log('! ' + p));
process.exit(problems.length || results.some(([ok]) => !ok) ? 1 : 0);
