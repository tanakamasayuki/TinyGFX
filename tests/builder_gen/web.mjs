// The page itself, in a real browser: node web.mjs <chrome> <out dir>
//
// The libraries come from node_modules instead of the CDN, and everything else
// outside the page is refused - so this also shows that a saved project needs
// no network.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const [chrome, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const SITE = fileURLToPath(new URL('../../web/', import.meta.url));
const MODULES = fileURLToPath(new URL('node_modules/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html');
  try {
    const body = readFileSync(join(SITE, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/builder/`;

const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1360, height: 860 }, acceptDownloads: true });
await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
  const m = /^https:\/\/cdn\.jsdelivr\.net\/npm\/([a-z-]+)@[\d.]+\/(.+)$/.exec(route.request().url());
  if (!m) return route.abort();
  try {
    return route.fulfill({ body: readFileSync(join(MODULES, m[1], m[2])), contentType: TYPES[extname(m[2])] ?? 'application/octet-stream',
      headers: { 'access-control-allow-origin': '*' } });
  } catch { return route.fulfill({ status: 404, body: '' }); }
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
const settle = () => page.waitForTimeout(150);
const downloaded = async (click) => {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), path: await d.path(), text: readFileSync(await d.path(), 'utf8') };
};
const header = () => downloaded(() => page.locator('#top button.primary').click());
const committed = (n) => readFileSync(new URL(`../common_libs/tgfx_builder/src/${n}.h`, import.meta.url), 'utf8');

try {
  await page.goto(url.replace('builder/', ''));  // the top of the site leads here
await page.waitForURL(url);
await page.goto(url);
  await page.getByRole('tab', { name: 'パネル' }).waitFor();
  await shot('panel');

  // The panel alone, then with a font: no screen is ever needed.
  let h = await header();
  assert.equal(h.name, 'MyDisplay.h');
  assert(h.text.includes('static inline bool begin()') && !h.text.includes('FontCell'));
  await page.locator('[data-k=board]').selectOption({ label: 'M5Stack Core / BASIC' });
  await settle();
  await tab('フォントと画像');
  await page.locator('[data-k=add-family]').selectOption({ label: 'FreeSans' });
  await settle();
  await page.getByRole('button', { name: '追加', exact: true }).click();
  await page.getByText('95 文字').waitFor();
  await shot('fonts');
  h = await header();
  assert(h.text.includes('pinMode(32, OUTPUT)') && h.text.includes('static const TinyGFXFontRef body') && !h.text.includes('namespace detail'));

  // A picture.
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '画像を選ぶ' }).click()]);
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 40, height: 20 });
    const g = c.getContext('2d');
    g.fillStyle = '#f00';
    g.fillRect(0, 0, 20, 20);
    return c.toDataURL('image/png').split(',')[1];
  });
  await chooser.setFiles({ name: 'my logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.getByText('images::my_logo').waitFor();

  // A screen: add, drag, type, undo.
  await tab('画面');
  await page.getByRole('button', { name: '画面を追加' }).click();
  await settle();
  await page.getByRole('button', { name: '＋ 画像' }).click();
  await settle();
  await page.getByRole('button', { name: '＋ 値の文字' }).click();
  await settle();
  assert.equal(await page.locator('[data-k=item-x]').inputValue(), '130');
  const stage = await page.locator('.holder').boundingBox();
  const zoom = stage.width / 320;
  const p = (x, y) => [stage.x + x * zoom, stage.y + y * zoom];
  await page.mouse.move(...p(138, 124));
  await page.mouse.down();
  await page.mouse.move(...p(90, 80), { steps: 5 });
  await page.mouse.move(...p(55, 57), { steps: 5 });
  await page.mouse.up();
  await settle();
  const x = Number(await page.locator('[data-k=item-x]').inputValue());
  assert(x < 60, `dragging did not move the item (x ${x})`);
  await page.locator('[data-k=item-sample]').fill('あ12');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.k), 'item-chars', 'the focus was lost');
  await page.getByText('件（「コード」に表示）').waitFor();  // FreeSans has no kana
  await page.locator('[data-k=item-id]').fill('class');
  await page.keyboard.press('Enter');
  await settle();
  assert.notEqual(await page.locator('[data-k=item-id]').inputValue(), 'class');
  await page.locator('.holder').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await settle();
  assert.equal(Number(await page.locator('[data-k=item-x]').inputValue()), x + 2);
  await page.keyboard.press('Control+z');  // one undo for the run of arrows
  await settle();
  assert.equal(Number(await page.locator('[data-k=item-x]').inputValue()), x);
  await shot('screen');

  // Saved, closed, opened again: the same header, from the file alone.
  h = await header();
  assert(h.text.includes('g.drawImage(&images::my_logo'));
  const saved = await downloaded(() => page.getByRole('button', { name: '保存' }).click());
  assert.equal(saved.name, 'MyDisplay.tinygfx.json');
  await page.getByRole('button', { name: '新規' }).click();
  await settle();
  assert.notEqual((await header()).text, h.text);
  const [open] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '開く' }).click()]);
  await open.setFiles(saved.path);
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('件'));
  assert.equal((await header()).text, h.text);

  // Reloading the page loses nothing.
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('件'));
  assert.equal((await header()).text, h.text);

  // The examples give, in the browser, the headers that are committed.
  for (const [n, label] of [['MinimalDisplay', '初期化とフォントだけ'], ['ColorDisplay', 'カラー'], ['MonoDisplay', 'モノクロ']]) {
    await page.getByLabel('見本を開く').selectOption({ label });
    await page.waitForFunction((v) => document.querySelector('#top .name').value === v, n);
    await settle();
    assert.equal((await header()).text, committed(n), `${n} differs from Node's`);
    if (n !== 'MinimalDisplay') { await tab('画面'); await settle(); await shot(n); }
  }
  await tab('コード');
  await settle();
  await shot('code');
  await page.getByLabel('Language').selectOption('en');
  await tab('Screens');
  await settle();
  await shot('english');

  // On a phone everything is still within the width.
  await page.setViewportSize({ width: 390, height: 800 });
  for (const t of ['Panel', 'Fonts and images', 'Screens', 'Code']) {
    await tab(t);
    await settle();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(over <= 0, `${t}: ${over}px too wide on a phone`);
  }
  assert.deepEqual(errors, []);
  console.log('ok');
} catch (e) {
  await shot('failed').catch(() => {});
  throw new Error(`${e.stack}\npage errors: ${errors.join('\n')}`);
} finally {
  await browser.close();
  server.close();
}
