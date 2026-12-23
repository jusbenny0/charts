import { chromium } from '@playwright/test';
import fs from 'fs';
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const kinds = {
  text: i => 'Label ' + i, yearText: i => String(1961 + i), year: i => 1961 + i,
  small: i => i, mixed: i => i % 2 ? 1961 + i : 'Y' + (1961 + i), mixedLen: i => i % 2 ? 1961 + i : 'Longer label ' + i,
  nul: i => i === 3 ? null : 'Label ' + i, undef: i => i === 3 ? undefined : 'Label ' + i, emptyStr: () => '',
  negDec: i => -1.25 * i, bool: i => i % 2 === 0, dateObj: i => new Date(Date.UTC(2026, 0, 1 + i)), dateStr: i => '2026-01-' + String(i % 28 + 1).padStart(2, '0')
};
const b = await chromium.launch(); const out = {};
for (const v of ['base', 'fixed']) {
  out[v] = {};
  const page = await b.newPage({ viewport: { width: 1000, height: 700 } });
  let errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8991/kontrola/' + v + '.html');
  const run = async (key, opts, upd) => {
    errs = [];
    const r = await page.evaluate(async ([o, u]) => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const read = () => ({ t: [...document.querySelectorAll('#chart .x.axis text')].map(e => e.textContent), lines: document.querySelectorAll('#chart .x.axis line').length });
      try { window.renderChart(o); await wait(15); if (u) { window.chart.update(u); await wait(700); } return read(); } catch (e) { return { err: e.message }; }
    }, [opts, upd]);
    if (errs.length) r.pageerr = [...new Set(errs)];
    out[v][key] = r;
  };
  const data = (k, n) => ({ labels: seq(n, kinds[k]), datasets: [{ values: seq(n, i => i) }] });
  for (const k of Object.keys(kinds)) for (const type of ['line', 'bar']) for (const s of [0, 1]) for (const n of [5, 20, 60, 150])
    await run([k, type, 's' + s, n].join('/'), { type, axisOptions: { xIsSeries: s }, data: data(k, n) });
  for (const type of ['line', 'bar']) for (const s of [0, 1]) await run(['empty', type, 's' + s].join('/'), { type, axisOptions: { xIsSeries: s }, data: { labels: [], datasets: [{ values: [] }] } });
  for (const k of ['text', 'year', 'nul', 'mixed']) for (const n of [5, 60]) await run(['rot', k, n].join('/'), { type: 'line', axisOptions: { xAxisLabelRotation: 45 }, data: data(k, n) });
  for (const k of ['year', 'dateStr']) await run(['time', k].join('/'), { type: 'line', axisOptions: { xAxisType: 'time' }, data: data(k, 20) });
  for (const [a, c] of [['text', 'year'], ['year', 'text'], ['yearText', 'yearText'], ['text', 'nul']]) for (const type of ['line', 'bar']) await run(['update', a, c, type].join('/'), { type, data: data(a, 60) }, data(c, 60));
  // example from the PR text, default options
  errs = [];
  for (const [name, f] of [['numbers', i => 1961 + i], ['strings', i => String(1961 + i)]]) {
    await run('example/' + name, { type: 'line', animate: 1, height: 240, data: { labels: seq(60, f), datasets: [{ values: seq(60, i => i) }] } });
    await page.waitForTimeout(1200);
    await page.locator('#chart').screenshot({ path: `kontrola-out/${v}-${name}.png` });
  }
}
await b.close();
fs.writeFileSync('kontrola-out/matrix.json', JSON.stringify(out));
const diff = Object.keys(out.base).filter(k => JSON.stringify(out.base[k]) !== JSON.stringify(out.fixed[k]));
console.log('cases', Object.keys(out.base).length, 'changed', diff.length);
