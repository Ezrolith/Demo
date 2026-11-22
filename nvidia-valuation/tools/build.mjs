// Build: inline styles, scripts and the dated data snapshot into one HTML file.
//   dist/nvidia-valuation.html  full standalone document (open directly, works offline except web fonts)
//   dist/artifact.html          same page without the document skeleton (for publishing as an Artifact)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8');
const history = JSON.parse(rd('data/history.json'));
const snapshot = JSON.parse(rd('data/snapshot.json'));
const prices = JSON.parse(rd('data/prices.json'));

// Drop fields the app never reads, to keep the page light.
const KEEP = new Set(['fy', 'q', 'label', 'start', 'end', 'weeks', 'rev', 'cogs', 'gp', 'rd', 'sga', 'opex', 'other_opex', 'other_opex_label', 'opinc', 'nonop', 'eqgain', 'eqgain_note', 'other_nonop', 'pretax', 'tax', 'ni', 'eps', 'epsb', 'shd', 'shb', 'cfo', 'capex', 'princ', 'fcf', 'sbc', 'da', 'buyback', 'div', 'd_ar', 'd_inv', 'd_ap', 'd_prep', 'd_accr', 'dtax', 'ar', 'inv', 'cash', 'mktdebt', 'mkteq', 'nonmkt', 'debt_total', 'equity', 'ap', 'plat', 'seg', 'oneoffs', 'src']);
const slim = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => KEEP.has(k)).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v]));
const data = { history: { quarters: history.quarters.map(slim), years: history.years.map(slim) }, snapshot, prices: { weekly: prices.weekly } };
const json = JSON.stringify(data).replace(/</g, '\\u003c');

let page = rd('src/shell.html')
  .replace('/*STYLES*/', () => rd('src/styles.css'))
  .replace('/*DATA*/', () => json)
  .replace('/*ENGINE*/', () => rd('src/engine.js'))
  .replace('/*CHARTS*/', () => rd('src/charts.js'))
  .replace('/*APP*/', () => rd('src/app.js'))
  .replace('/*ASOF*/', snapshot.asof);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/artifact.html'), page);
const full = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);color-scheme:light}[hidden]{display:none!important}img{max-width:100%}</style>
${page.split('<header')[0]}</head>
<body>
<header${page.split('<header').slice(1).join('<header')}
</body>
</html>
`;
writeFileSync(join(root, 'dist/nvidia-valuation.html'), full);
console.log('built dist/nvidia-valuation.html', (full.length / 1024).toFixed(0) + 'KB', '· data', (json.length / 1024).toFixed(0) + 'KB');
