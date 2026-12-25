// The page of TinyGFXBuilder in a real browser, for web.mjs and pictures.mjs.
//
// The libraries come from node_modules instead of the CDN, and everything else
// outside the page is refused - so what runs here needs no network.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const SITE = fileURLToPath(new URL('../../web/', import.meta.url));
const MODULES = fileURLToPath(new URL('node_modules/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/markdown' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html');
  try {
    const body = readFileSync(join(SITE, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
export const url = `http://127.0.0.1:${server.address().port}/`;

// Google Fonts, played by two packages: Roboto has Latin only, and every other
// family is DotGothic16. The page asks only for styles the font tool lists.
export const refused = [];
const woff = (family, subset, weight) => readFileSync(join(MODULES, `@fontsource/${family}/files/${family}-${subset}-${weight}-normal.woff2`));
const googleFont = (url) => {
  if (url.hostname === 'fonts.gstatic.com') return { body: woff(...url.pathname.slice(1).split('/')), contentType: 'font/woff2' };
  if (url.searchParams.has('text')) return { body: '', contentType: 'text/css' };  // the catalogue's cards
  const [, name, italic, weight] = /^(.+):ital,wght@([01]),(\d+)$/.exec(url.searchParams.get('family'));
  const roboto = name === 'Roboto';
  const single = ['DotGothic16', 'VT323', 'Silkscreen'].includes(name);
  if ((italic === '1' && !roboto) || (single && weight !== '400')) { refused.push(`${name} ${italic} ${weight}`); return { status: 400, body: '' }; }
  const face = (subset, range) => `@font-face { src: url(https://fonts.gstatic.com/${roboto ? 'roboto' : 'dotgothic16'}/${subset}/${roboto && weight !== '400' ? 500 : 400}) format('woff2'); unicode-range: ${range}; }`;
  return { body: face('latin', 'U+0-FF') + (roboto ? '' : face('japanese', 'U+3000-9FFF, U+2103')), contentType: 'text/css' };
};

/** A browser with nothing but the page in reach. */
export async function open(chrome, options) {
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1360, height: 860 }, ...options });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const from = new URL(route.request().url());
    if (/^fonts\./.test(from.hostname)) {
      const answer = googleFont(from);  // a refusal comes without CORS headers, as from Google
      return route.fulfill({ ...answer, headers: answer.status ? {} : { 'access-control-allow-origin': '*' } });
    }
    const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/([a-z-]+)@[\d.]+\/(.+)$/.exec(route.request().url());
    if (!m) return route.abort();
    try {
      return route.fulfill({ body: readFileSync(join(MODULES, m[1], m[2])), contentType: TYPES[extname(m[2])] ?? 'application/octet-stream',
        headers: { 'access-control-allow-origin': '*' } });
    } catch { return route.fulfill({ status: 404, body: '' }); }
  });
  return { context, close: async () => { await browser.close(); server.close(); } };
}

/** Until the page shows what was done, however slow the machine is. */
export async function settled(page) {
  await page.waitForTimeout(100);
  await page.waitForFunction(() => import('./src/app.js').then((m) => m.settled()));
  await page.waitForTimeout(50);
}
