// Headless capture of the look-dev shots. Usage: node scripts/capture.mjs [baseUrl] [outDir]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm/lib/node_modules/playwright-core');

const base = process.argv[2] ?? 'http://127.0.0.1:4177/';
const outDir = process.argv[3] ?? '/data/workspace/etch/qa-artifacts';
const shots = [
  { q: '?shot=1', file: 'die-zero-lookdev-1-valley.png' },
  { q: '?shot=2', file: 'die-zero-lookdev-2-clock-action.png' },
];

const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  headless: true,
  env: { ...process.env, INSTABOX_HEADLESS: '1' },
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
let errors = 0;
const failed = [];
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: 1376, height: 768 }, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      console.log(`[${s.q}] console.${m.type()}: ${m.text()}`);
      if (m.type() === 'error') errors++;
    }
  });
  page.on('pageerror', (e) => {
    console.log(`[${s.q}] pageerror: ${e.message}`);
    errors++;
  });
  page.on('requestfailed', (r) => {
    console.log(`[${s.q}] requestfailed: ${r.url()}`);
    failed.push(r.url());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) {
      console.log(`[${s.q}] HTTP ${r.status()}: ${r.url()}`);
      failed.push(r.url());
    }
  });
  const t = Date.now();
  await page.goto(base + s.q, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__READY === true, null, { timeout: 180000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/${s.file}`, type: 'png' });
  console.log(`captured ${s.file} in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  await page.close();
}
await browser.close();
console.log(`console/page errors: ${errors}; failed requests: ${failed.length}`);
process.exit(errors || failed.length ? 1 : 0);
