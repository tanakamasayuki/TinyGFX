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
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
const context = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1360, height: 860 }, acceptDownloads: true });
// Google Fonts, played by two packages: Roboto has Latin only, and every other
// family is DotGothic16. Weights but 400 and 500 do not exist.
const woff = (family, subset, weight) => readFileSync(join(MODULES, `@fontsource/${family}/files/${family}-${subset}-${weight}-normal.woff2`));
const googleFont = (url) => {
  if (url.hostname === 'fonts.gstatic.com') return { body: woff(...url.pathname.slice(1).split('/')), contentType: 'font/woff2' };
  if (url.searchParams.has('text')) return { body: '', contentType: 'text/css' };  // the catalogue's cards
  const [, name, weight] = /^(.+):ital,wght@0,(\d+)$/.exec(url.searchParams.get('family'));
  const roboto = name === 'Roboto';
  if (weight !== '400' && !(roboto && weight === '500')) return { status: 400, body: '' };
  const face = (subset, range) => `@font-face { src: url(https://fonts.gstatic.com/${roboto ? 'roboto' : 'dotgothic16'}/${subset}/${weight}) format('woff2'); unicode-range: ${range}; }`;
  return { body: face('latin', 'U+0-FF') + (roboto ? '' : face('japanese', 'U+3000-9FFF, U+2103')), contentType: 'text/css' };
};
await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
  const from = new URL(route.request().url());
  if (/^fonts\./.test(from.hostname)) return route.fulfill({ ...googleFont(from), headers: { 'access-control-allow-origin': '*' } });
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
  await page.goto(url);
  await page.getByRole('tab', { name: 'パネル' }).waitFor();
  await shot('panel');

  // The panel alone, then with a font: no screen is ever needed.
  let h = await header();
  assert.equal(h.name, 'MyDisplay.h');
  assert(h.text.includes('static inline bool begin()') && !h.text.includes('FontCell'));
  await page.locator('[data-k=panel]').selectOption({ label: 'M5Stack Core / BASIC' });
  await settle();
  await tab('フォント');
  const stats = (text) => page.locator('[data-k=font-stats]').filter({ hasText: text }).waitFor();
  await page.locator('.face').filter({ hasText: 'Silkscreen' }).first().waitFor();
  await shot('catalogue');
  await page.locator('[data-k=face-query]').pressSequentially('robo');  // drawn again at every key
  await settle();
  assert.equal(await page.locator('[data-k=face-query]').inputValue(), 'robo');
  await page.locator('.face').filter({ hasText: /Roboto(等幅|Apache|OFL)/ }).first().click();
  await stats('95 文字');
  await page.locator('[data-k=font-weight]').selectOption({ label: '900' });  // not there: 400 is used, and said
  await page.getByText('ウェイト 900 は無い').waitFor();
  await stats('95 文字');
  assert.match(await page.locator('[data-k=font-weight] option:checked').textContent(), /^400/);

  // Characters by purpose, a set, a range; what is missing from another typeface.
  await page.getByRole('button', { name: '時計', exact: true }).click();
  await stats('15 文字');
  await page.locator('[data-k=set-hiragana]').check();
  await page.getByText('文字がありません').waitFor();
  await page.locator('[data-k=font-fallback]').selectOption({ label: 'Noto Sans JP' });
  await page.getByText('Noto Sans JP から補いました').waitFor();
  await shot('fonts');
  assert((await header()).text.includes('Typeface : Noto Sans JP'), 'the second typeface is not credited');
  await page.locator('[data-k=set-hiragana]').uncheck();
  await page.getByRole('button', { name: '英数字の画面' }).click();
  await page.locator('[data-k=font-fallback]').selectOption({ label: '補わない' });
  await page.locator('[data-k=font-ranges]').fill('41-43, zz, 1F600');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.locator('[data-k=font-ranges]').inputValue(), '41-43');
  await page.getByText('作成中').waitFor({ state: 'detached' });

  // A set that no CellFont holds is said to be too much, and does no harm.
  await page.locator('.split details').filter({ hasText: '書体を変える' }).locator('summary').click();
  await page.locator('.face').filter({ hasText: 'DotGothic16' }).last().click();
  await page.locator('[data-k=font-em]').fill('40');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^常用漢字/ }).click();
  await page.locator('[data-k=font-stats]').filter({ hasText: '大きすぎて' }).waitFor({ timeout: 90000 });
  assert(!(await header()).text.includes('namespace fonts'));
  await page.getByRole('button', { name: '画面で使う字だけ' }).click();
  await page.locator('.face').filter({ hasText: /Roboto(等幅|Apache|OFL)/ }).last().click();
  await page.locator('[data-k=font-em]').fill('16');
  await page.keyboard.press('Tab');
  await page.locator('[data-k=set-ascii]').check();
  await stats('95 文字');
  h = await header();
  assert(h.text.includes('pinMode(32, OUTPUT)') && h.text.includes('static const TinyGFXFontRef body') && !h.text.includes('namespace detail'));

  // A picture.
  await tab('画像');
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
  // Snapping to the grid and to the other items are apart.
  const drag = async (dx) => {
    const box = [Number(await page.locator('[data-k=item-x]').inputValue()), Number(await page.locator('[data-k=item-y]').inputValue())];
    await page.mouse.move(...p(box[0] + 5, box[1] + 5));
    await page.mouse.down();
    await page.mouse.move(...p(box[0] + 5 + dx, box[1] + 5), { steps: 6 });
    await page.mouse.up();
    await settle();
    return Number(await page.locator('[data-k=item-x]').inputValue());
  };
  await page.locator('[data-k=snap-items]').uncheck();
  assert.equal(await drag(13) % 8, 0, 'not on the grid');
  await page.locator('[data-k=snap-grid]').uncheck();
  const loose = await drag(5);
  assert.equal(loose % 8, 5, `still on the grid (x ${loose})`);
  await page.locator('[data-k=grid]').uncheck();
  await shot('no-grid');
  await page.locator('[data-k=grid]').check();
  await page.locator('[data-k=item-x]').fill(String(x));
  await page.keyboard.press('Tab');
  await page.locator('[data-k=item-sample]').fill('あ12');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.k), 'item-chars', 'the focus was lost');
  await page.getByText('件（「コード」に表示）').waitFor();  // Roboto has no kana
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
  for (const t of ['Panel', 'Fonts', 'Images', 'Screens', 'Code']) {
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
