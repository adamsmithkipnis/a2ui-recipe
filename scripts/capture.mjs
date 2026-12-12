// Renders each screen in headless Chromium and saves shots/<screen>.png. Screens with a
// scenario below are also driven like a user would, and their data model is checked afterward.
// Fails on any renderer error or failed check. Run `npm run build` first.
import {createRequire} from 'module'; import fs from 'fs';
import {serve} from './serve.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');

const scenarios = {
  async recipes(page, check) {
    await page.locator('#screen button').first().click();
    const {action} = (await page.evaluate('window.__actions'))[0];
    check(action.context.recipeId === 'spinach-feta-frittata', 'first card sends its recipe id');
  },
  async inventory(page, check) {
    await page.getByRole('checkbox', {name: /Eggs/}).uncheck();
    await page.getByRole('checkbox', {name: /Leftovers/}).check();
    await page.getByRole('textbox').fill('Butter');
    await page.getByRole('button', {name: 'Add'}).click();
    await page.waitForTimeout(200);
    const data = await page.evaluate('window.__lastData()');
    check(data.items.find(i => i.name === 'Eggs').included === false, 'unchecking Eggs writes included:false');
    check(data.unsure.find(i => i.name === 'Leftovers').included === true, 'checking Leftovers writes included:true');
    check(data.items.some(i => i.name === 'Butter'), 'Add appends Butter to /items');
    check(data.newItem === '', 'Add clears the text field');
    check(await page.getByRole('checkbox', {name: /Butter/}).isChecked(), 'Butter appears on screen, checked');
    await page.getByRole('button', {name: 'Find recipes'}).click();
    const last = (await page.evaluate('window.__actions')).at(-1);
    check(last.action.name === 'find_recipes' && last.dataModel?.surfaces?.inventory?.items?.length === 11,
      'Find recipes sends the edited inventory with the action');
  },
};

const srv = serve(0), port = srv.address().port;
const screens = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync('messages').map(f => f.replace(/\.json$/, ''));
fs.mkdirSync('shots', {recursive: true});
const browser = await chromium.launch(); let failed = 0;
for (const screen of screens) {
  const page = await browser.newPage({viewport: {width: 452, height: 900}, deviceScaleFactor: 2});
  const problems = [];
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => problems.push(String(e).slice(0, 200)));
  await page.goto(`http://localhost:${port}/?screen=${screen}`);
  await page.waitForFunction('window.__ready === true'); await page.waitForTimeout(400);
  await page.evaluate(`window.__lastData = () => JSON.parse(document.getElementById('data-model').textContent)['${screen}']`);
  await page.screenshot({path: `shots/${screen}.png`, fullPage: true});
  const results = [];
  if (scenarios[screen]) {
    try { await scenarios[screen](page, (ok, label) => results.push([ok, label])); }
    catch (e) { results.push([false, 'scenario threw: ' + String(e.message).split('\n')[0]]); }
    await page.evaluate(() => document.getElementById('debug').open = true);
    await page.screenshot({path: `shots/${screen}-after.png`, fullPage: true});
  }
  const bad = problems.length || results.some(([ok]) => !ok);
  if (bad) failed++;
  console.log(`${bad ? 'FAIL' : 'ok  '} ${screen}`);
  results.forEach(([ok, label]) => console.log(`     ${ok ? '✓' : '✗'} ${label}`));
  problems.forEach(p => console.log('     ! ' + p));
  await page.close();
}
await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
