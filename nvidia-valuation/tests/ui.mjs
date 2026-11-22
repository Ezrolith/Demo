// UI smoke test: iPhone viewport, every section, interactions, no console errors, no sideways scroll.
// Run: node tests/ui.mjs   (screenshots go to tests/out/)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tests', 'out');
mkdirSync(out, { recursive: true });
const url = 'file://' + join(root, 'dist', 'nvidia-valuation.html');
let fail = 0, pass = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, detail); } };

const browser = await chromium.launch();
async function run(label, ctxOpts, shots) {
  console.log(`\n${label}`);
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text()) && !/ERR_(NAME|INTERNET|CONNECTION|TUNNEL|PROXY)/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(url + '#answer', { waitUntil: 'load' });
  await page.waitForSelector('#v-answer .scen');
  const views = ['answer', 'facts', 'earnings', 'holdings', 'value', 'scenarios', 'verdict', 'sources'];
  for (const v of views) {
    await page.evaluate((h) => { location.hash = '#' + h; }, v);
    await page.waitForTimeout(250);
    const vis = await page.$eval('#v-' + v, (el) => !el.hidden && el.innerText.trim().length > 200);
    check(`${v}: renders content`, vis);
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
    check(`${v}: no sideways page scroll (${ov.sw} ≤ ${ov.w})`, ov.sw <= ov.w + 1, ov);
    const nan = await page.$eval('#v-' + v, (el) => /NaN|undefined|Infinity/.test(el.innerText));
    check(`${v}: no NaN/undefined/Infinity in text`, !nan);
    if (shots) await page.screenshot({ path: join(out, `${label.replace(/\W+/g, '-')}-${v}.png`), fullPage: true });
  }
  // interaction: change a top input via its slider and check the base value and explanation change
  await page.evaluate(() => { location.hash = '#answer'; });
  await page.waitForTimeout(200);
  const before = await page.$$eval('#v-answer .scen .fv', (els) => els.map((e) => e.textContent));
  const slider = await page.$('#v-answer .ctls input[type="range"]');
  const key = await slider.getAttribute('data-key');
  await slider.evaluate((el) => { el.value = String(+el.value + (el.step ? +el.step * 4 : 1)); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(400);
  const after = await page.$$eval('#v-answer .scen .fv', (els) => els.map((e) => e.textContent));
  check(`answer: moving "${key}" changes the base-case value (${before[1]} → ${after[1]})`, before[1] !== after[1]);
  const why = await page.$eval('#why', (e) => e.innerText);
  check('answer: explanation updates after a change', /You changed/.test(why), why.slice(0, 120));
  // number box commits on change
  const nb = await page.$('#v-answer .ctls input[type="number"]');
  await nb.fill('20'); await nb.press('Enter'); await page.waitForTimeout(300);
  const after2 = await page.$$eval('#v-answer .scen .fv', (els) => els.map((e) => e.textContent));
  check('answer: typing a value and pressing Enter updates the result', after2[1] !== after[1]);
  // reset
  await page.click('[data-act="reset-all"]'); await page.waitForTimeout(300);
  const reset = await page.$$eval('#v-answer .scen .fv', (els) => els.map((e) => e.textContent));
  check('answer: reset restores starting values', reset[1] === before[1], [reset[1], before[1]]);
  // horizon
  await page.click('#v-answer [data-horizon="10"]'); await page.waitForTimeout(250);
  const h10 = await page.$eval('#v-answer', (e) => /over 10 years/.test(e.innerText));
  check('answer: holding period switch to 10 years', h10);
  // earnings view toggles
  await page.evaluate(() => { location.hash = '#earnings'; }); await page.waitForTimeout(250);
  for (const v of ['a', 't', 'q']) {
    await page.click(`[data-view="${v}"]`); await page.waitForTimeout(250);
    const bars = await page.$$eval('#ch-rev svg rect', (r) => r.length);
    check(`earnings: view ${v} draws revenue bars (${bars})`, bars > 8);
  }
  await page.check('#revsplit'); await page.waitForTimeout(250);
  check('earnings: Data Center split legend shows Hyperscale', await page.$eval('#ch-rev', (e) => /Hyperscale/.test(e.innerText)));
  await page.selectOption('#bridgesel', 'Q3 FY27'); await page.waitForTimeout(250);
  check('earnings: bridge period switch to Q3 FY27', await page.$eval('#wf-inc', (e) => /\$115\.8B/.test(e.innerText)));
  // value tab: switch scenario, edit exit P/E
  await page.evaluate(() => { location.hash = '#value'; }); await page.waitForTimeout(250);
  await page.click('#v-value [data-active="bull"]'); await page.waitForTimeout(250);
  check('value: bull case selected', await page.$eval('#v-value', (e) => /Bull-case assumptions/.test(e.innerText)));
  await page.click('#v-value [data-revr="0.12"]'); await page.waitForTimeout(250);
  check('value: reverse valuation at 12%', await page.$eval('#v-value', (e) => /at 12%…/.test(e.innerText)));
  // stress tests
  await page.evaluate(() => { location.hash = '#scenarios'; }); await page.waitForTimeout(250);
  await page.check('[data-stress-on="slowdown"]'); await page.waitForTimeout(250);
  await page.check('[data-stress-on="defaults"]'); await page.waitForTimeout(250);
  const comb = await page.$eval('#v-scenarios', (e) => (e.innerText.match(/Everything switched on together\s+\$([\d,.]+)/) || [])[1]);
  check('scenarios: combined stress value shown', !!comb, comb);
  check(`${label}: no console or page errors`, errors.length === 0, errors.join('\n'));
  await ctx.close();
}

await run('iPhone 14 light', { ...devices['iPhone 14'], colorScheme: 'light' }, true);
await run('iPhone 14 dark', { ...devices['iPhone 14'], colorScheme: 'dark' }, true);
await run('Desktop', { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' }, true);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
