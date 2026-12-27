// The page itself, in a real browser: node web.mjs <chrome> <out dir>
//
// Nothing outside the page can be reached (page.mjs), so this also shows that a
// saved project needs no network. SLOW=6 makes the browser that many times slower, as on a busy CI machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, refused, settled, url } from './page.mjs';

const [chrome, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { context, close } = await open(chrome, { acceptDownloads: true });
await context.grantPermissions(['clipboard-read', 'clipboard-write']);
const page = await context.newPage();
if (process.env.SLOW) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) });
// Saved files come as downloads here; the pickers have a test of their own below.
await page.addInitScript(() => { delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
const settle = () => settled(page);
const downloaded = async (click) => {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), path: await d.path(), text: readFileSync(await d.path(), 'utf8') };
};
const sketch = () => downloaded(() => page.locator('#top button.primary').click());
const filesInNode = (n, o = {}) => JSON.parse(execFileSync('node', ['builder.mjs', 'files', `../../web/samples/${n}.tinygfx.json`, JSON.stringify(o)], { cwd: new URL('.', import.meta.url), encoding: 'utf8' }));
/** What a ZIP without compression holds: [[name, text], ...]. That others can read it too is seen in Python. */
function unzip(path) {
  const [b, all] = [readFileSync(path), []];
  for (let at = 0; b.readUInt32LE(at) === 0x04034b50;) {
    const [size, name] = [b.readUInt32LE(at + 18), at + 30];
    const data = name + b.readUInt16LE(at + 26);
    all.push([b.toString('utf8', name, data), b.toString('utf8', data, at = data + size)]);
  }
  return all;
}
/** The same sketch from the page, in a ZIP, and from Node. */
async function sameFolder(n, o) {
  const { name, path } = await sketch();
  assert.equal(name, `${n}.zip`);
  copyFileSync(path, join(out, name));
  assert.deepEqual(unzip(path), filesInNode(n, o).map((f) => [`${n}/${f.name}`, f.text]), `${n} differs from Node's`);
}
const inNode = (n) => execFileSync('node', ['builder.mjs', 'sketch', `../../web/samples/${n}.tinygfx.json`], { cwd: new URL('.', import.meta.url), encoding: 'utf8' });

try {
  await page.goto(url);
  await page.getByRole('tab', { name: 'はじめに', selected: true }).waitFor();
  await page.locator('.sample-card canvas').nth(2).waitFor();
  await shot('start');
  await page.locator('[data-k=go-panel]').click();
  await page.locator('[data-k=panel-query]').waitFor();
  await shot('panel');

  // The list of panels: narrowed down by words and by kind; the help stays closed once closed.
  const cards = page.locator('button.panel');
  const all = await cards.count();
  await page.locator('[data-k=panel-query]').pressSequentially('oled 1.3');
  await settle();
  assert.deepEqual(await cards.evaluateAll((l) => l.map((x) => x.dataset.k)), ['panel-SH1106_128x64']);
  await page.locator('[data-k=panel-query]').fill('');
  await page.locator('[data-k=kind-board]').click();
  await settle();
  assert.equal(await cards.count(), 1);
  await page.locator('[data-k=kind-all]').click();
  await settle();
  assert.equal(await cards.count(), all);
  await page.locator('[data-k=guide-panel] > summary').click();
  await page.locator('[data-k=kind-all]').click();
  await settle();
  assert.equal(await page.locator('[data-k=guide-panel]').evaluate((e) => e.open), false);

  // Nothing is chosen for the user: what depends on the panel waits for it, and so does the sketch.
  assert.equal(await page.locator('button.panel[aria-pressed=true]').count(), 0);
  for (const t of ['images', 'screens', 'ai', 'code']) {
    await page.locator(`[data-k=tab-${t}]`).click();
    await page.locator('[data-k=panel-first]').waitFor();
  }
  await page.locator('#top button.primary').click();
  await page.locator('#status').filter({ hasText: '先にパネルを選びます' }).waitFor();
  await page.locator('[data-k="panel-ST7789_240x240"]').click();
  await page.locator('[data-k=panel-name]').filter({ hasText: 'ST7789 240×240' }).waitFor();

  // Straight to the panel, or in bands: the size of the buffer goes with the width.
  await tab('コード');
  // Each question is closed at first, with the answer beside it, and stays open once opened.
  assert(!await page.locator('[data-k=way-direct]').isVisible());
  assert.equal(await page.locator('[data-k=fold-making-drawing] > summary').innerText(), '描き方直接描画');
  for (const id of ['drawing', 'files', 'in']) await page.locator(`[data-k=fold-making-${id}] > summary`).click();
  assert(await page.locator('[data-k=way-direct]').isChecked());
  assert.equal(await page.locator('[data-k=band]').count(), 0);
  // A click anywhere on a card chooses it; so do the arrow keys.
  const card = (id) => page.locator('.ways.making > div').filter({ has: page.locator(`[data-k=way-${id}]`) });
  await card('whole').locator('dl').click();
  await settle();
  assert((await sketch()).text.includes('uint16_t buffer[240 * 240];  // the whole screen'));
  assert.equal(await page.locator('[data-k=band]').count(), 0);
  await page.getByText('無印の ESP32 には大きすぎて').waitFor();
  await page.setViewportSize({ width: 1280, height: 1500 }); await shot('whole'); await page.setViewportSize({ width: 1360, height: 860 });
  await page.locator('[data-k=way-whole]').press('ArrowDown');
  await settle();
  assert(await page.locator('[data-k=way-bands]').isChecked());
  assert((await sketch()).text.includes('uint16_t buffer[240 * 1];'));
  await page.locator('[data-k=band]').selectOption({ label: '8 行 — RAM 3,840 B、30 回に分けて' });
  await settle();
  assert((await sketch()).text.includes('uint16_t buffer[240 * 8];'));
  await shot('making');
  await page.locator('[data-k=way-direct]').click();
  await settle();
  assert(!(await sketch()).text.includes('buffer['));
  await tab('パネル');

  // The panel alone, then with a font: no screen is ever needed.
  let h = await sketch();
  assert.equal(h.name, 'MyDisplay.ino');
  assert(h.text.includes('  lcd.begin();') && !h.text.includes('FontCell'));
  await page.locator('[data-k=panel-change]').click();
  await page.locator('[data-k="panel-SSD1306_128x64"]').click();
  await page.locator('.wires').getByText('ボードの SDA').waitFor();
  await shot('wiring');
  await page.locator('[data-k=panel-change]').click();
  await page.locator('[data-k="panel-board:m5stack-core"]').click();
  await page.locator('[data-k=panel-name]').filter({ hasText: 'M5Stack Core / BASIC' }).waitFor();
  await tab('フォント');
  const stats = (text) => page.locator('[data-k=font-stats]').filter({ hasText: text }).waitFor();
  await page.locator('.face').filter({ hasText: 'Silkscreen' }).first().waitFor();
  await shot('catalogue');
  await page.locator('[data-k=face-query]').pressSequentially('robo');  // drawn again at every key
  await settle();
  assert.equal(await page.locator('[data-k=face-query]').inputValue(), 'robo');
  await page.locator('.face').filter({ hasText: /Roboto(等幅|Apache|OFL)/ }).first().click();
  await stats('95 文字');
  await page.locator('[data-k=font-weight]').selectOption({ label: '900' });
  await stats('95 文字');

  // Characters by purpose, a set, a range; what is missing from another typeface.
  await page.getByRole('button', { name: '時計', exact: true }).click();
  await stats('15 文字');
  await page.locator('[data-k=set-hiragana]').check();
  await page.getByText('文字がありません').waitFor();
  await page.locator('[data-k=font-fallback]').selectOption({ label: 'Noto Sans JP' });
  await page.getByText('Noto Sans JP から補いました').waitFor();
  await shot('fonts');
  await page.locator('[data-k=map-scope]').selectOption({ label: 'ひらがな (86)' }).catch(async () => page.locator('[data-k=map-scope]').selectOption({ index: 6 }));
  await page.locator('.charmap').waitFor();
  await page.locator('[data-k=font-italic]').check();
  await stats('文字');
  await page.locator('[data-k=font-italic]').uncheck();
  await stats('文字');
  assert((await sketch()).text.includes('Typeface : Noto Sans JP'), 'the second typeface is not credited');
  await page.locator('[data-k=set-hiragana]').uncheck();
  await page.getByRole('button', { name: '英数字の画面' }).click();
  await page.locator('[data-k=font-fallback]').selectOption({ label: '補わない' });
  await page.locator('[data-k=font-ranges]').fill('41-43, zz, 1F600');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.locator('[data-k=font-ranges]').inputValue(), '41-43');
  await page.getByText('作成中').waitFor({ state: 'detached' });

  // Only the weights a typeface has are offered. A set that one CellFont cannot hold comes out in parts.
  // Everything is open to begin with; what was closed stays closed.
  assert.equal(await page.locator('.split details:not([open])').count(), 0);
  await page.locator('[data-k=fold-font-map] > summary').click();
  await page.locator('[data-k=font-ranges]').fill('41-44');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.locator('[data-k=fold-font-map]').evaluate((e) => e.open), false);
  await page.locator('.face').filter({ hasText: 'DotGothic16' }).last().click();
  await page.locator('[data-k=font-em]').fill('40');
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^常用漢字/ }).click();
  await page.locator('[data-k=font-stats]').filter({ hasText: /^[2-9],\d+ 文字/ }).waitFor({ timeout: 90000 });
  assert.deepEqual(await page.locator('[data-k=font-weight] option').allTextContents(), ['400 (標準)']);
  assert(/chain of \d/.test((await sketch()).text));
  await page.getByRole('button', { name: '画面で使う字だけ' }).click();
  await page.locator('.face').filter({ hasText: /Roboto(等幅|Apache|OFL)/ }).last().click();
  await page.locator('[data-k=font-em]').fill('16');
  await page.keyboard.press('Tab');
  await page.locator('[data-k=set-ascii]').check();
  await stats('95 文字');
  h = await sketch();
  assert(h.text.includes('pinMode(32, OUTPUT)') && h.text.includes('\nconst TinyGFXFontRef fontBody') && h.text.includes('TinyGFXPanelILI9342_320x240 panel(') && !h.text.includes('Bands.h'));

  // A picture.
  await tab('画像・ファイル');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '画像を選ぶ' }).click()]);
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 40, height: 20 });
    const g = c.getContext('2d');
    g.fillStyle = '#f00';
    g.fillRect(0, 0, 20, 20);
    return c.toDataURL('image/png').split(',')[1];
  });
  await chooser.setFiles({ name: 'my logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.getByText('imageMy_logo').waitFor();

  // Photos: shrunk to the panel, without holding up the page. Something that is no picture does not stop the rest.
  const photo = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 });
    const g = c.getContext('2d');
    for (let i = 0, s = 1; i < 3000; ++i) {
      const r = () => (s = s * 16807 % 2147483647) / 2147483647;
      g.fillStyle = `hsl(${r() * 360} 60% ${r() * 90}%)`;
      g.fillRect(r() * 4000, r() * 3000, r() * 500, r() * 500);
    }
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const files = [['a.jpg', photo], ['bad.png', btoa('no picture')], ['b.jpg', photo]].map(([name, data]) => {
    writeFileSync(join(out, name), Buffer.from(data, 'base64'));
    return join(out, name);
  });
  const [photos] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '画像を選ぶ' }).click()]);
  await page.evaluate(() => {
    window.stuck = 0;
    let last = performance.now();
    window.watch = setInterval(() => { const n = performance.now(); window.stuck = Math.max(window.stuck, n - last); last = n; }, 10);
  });
  await page.evaluate(() => {
    window.told = new Set();
    new MutationObserver(() => {
      const box = document.getElementById('busy');
      if (!box.hidden) window.told.add(box.textContent);
      if (document.querySelector('[data-k=reading] .spin')) window.told.add('card');
      if (document.querySelector('.strip.busy canvas + .spin')) window.told.add('strip');
    }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await photos.setFiles(files);
  await page.locator('[data-k=m2-stats]').filter({ hasText: '320×240・' }).waitFor({ timeout: 60000 });
  const stuck = await page.evaluate(() => { clearInterval(window.watch); return Math.round(window.stuck); });
  console.log(`two 12-megapixel photos: the page stood still for ${stuck} ms at most`);
  assert(stuck < 1500 * Number(process.env.SLOW ?? 1), `the page stood still for ${stuck} ms`);
  assert((await page.locator('#status').textContent()).includes('bad.png'));
  const told = await page.evaluate(() => [...window.told]);
  for (const x of ['画像を読み込んでいます… 1 / 3', '画像を読み込んでいます… 3 / 3', '画像を変換しています…', 'card', 'strip']) assert(told.includes(x), `${x} was not shown: ${told}`);
  assert(await page.locator('#busy').isHidden() && !await page.locator('.spin:visible').count(), 'still busy');
  await shot('images');
  // Another name needs no conversion; half the size is half the size.
  await page.locator('[data-k=m2-id]').fill('photo');
  await page.keyboard.press('Tab');
  await settle();
  assert((await sketch()).text.includes('myDisplay_photo'));
  await page.locator('.card').filter({ hasText: 'imagePhoto' }).getByRole('button', { name: '半分' }).click();
  await page.locator('[data-k=m2-stats]').filter({ hasText: '160×120・' }).waitFor();
  // The same photos on a monochrome panel: shades become dots.
  const choose = async (id) => { await tab('パネル'); await page.locator('[data-k=panel-change]').click(); await page.locator(`[data-k="panel-${id}"]`).click(); await settle(); };
  await choose('SH1106_128x64');
  await tab('画像・ファイル');
  await page.locator('[data-k=m2-stats]').filter({ hasText: / B$/ }).waitFor();
  assert.equal(await page.locator('[data-k=m2-d]').inputValue(), '誤差拡散');
  const share = await page.locator('.strip canvas').nth(2).evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] > 128; return n / (d.length / 4); });
  assert(share > 0.1 && share < 0.9, `the photo came out as one colour (${share})`);
  assert(!(await page.locator('#status').textContent()).includes('変換できませんでした'));
  await shot('mono-images');
  await choose('board:m5stack-core');
  await tab('画像・ファイル');
  await page.locator('[data-k=m2-stats]').filter({ hasText: / B$/ }).waitFor();
  for (const n of ['imagePhoto', 'imageA']) await page.locator('.card').filter({ hasText: n }).getByRole('button', { name: '削除' }).click();
  await settle();

  // Any other file: text as a string, the rest as bytes; an empty one is refused.
  const others = [['page.html', '<p>"室温"</p>\n'], ['beep.wav', Buffer.from([0, 255, 1])], ['nothing.bin', ''], ['key.pem', '-----BEGIN PRIVATE KEY-----\n']].map(([name, data]) => { writeFileSync(join(out, name), data); return join(out, name); });
  const [chosen] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-k=add-files]').click()]);
  await chosen.setFiles(others);
  await page.locator('[data-k=f2-stats]').waitFor();
  assert((await page.locator('#status').textContent()).includes('nothing.bin（空のファイル）'));
  assert.equal(await page.getByText('秘密鍵が入っています').count(), 1);
  await shot('files');
  let withFiles = (await sketch()).text;
  assert(withFiles.includes('"<p>\\"室温\\"</p>\\n";') && withFiles.includes('\nconst uint8_t fileBeep[] TINYGFX_FONT_PROGMEM = {\n  0x00, 0xFF, 0x01,\n}'), withFiles.slice(-1500));
  await tab('画像・ファイル');
  await page.locator('[data-k=f0-text]').uncheck();
  await page.locator('[data-k=f0-id]').fill('index');
  await page.keyboard.press('Tab');
  await settle();
  withFiles = (await sketch()).text;
  assert(withFiles.includes('\nconst uint8_t fileIndex[]') && withFiles.includes('fileIndexSize = 16;'), 'the file has not become bytes');
  await tab('画像・ファイル');
  for (let i = 0; i < 3; ++i) { await page.locator('[data-k=f0]').getByRole('button', { name: '削除' }).click(); await settle(); }
  assert(!(await sketch()).text.includes('const size_t'));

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
  assert(zoom >= 2, `there is room for more than ×${zoom}`);
  const p = (x, y) => [stage.x + x * zoom, stage.y + y * zoom];
  await page.mouse.move(...p(138, 124));
  await page.mouse.down();
  await page.mouse.move(...p(90, 80), { steps: 5 });
  await page.mouse.move(...p(55, 57), { steps: 5 });
  await page.mouse.up();
  await settle();
  const x = Number(await page.locator('[data-k=item-x]').inputValue());
  assert(x < 60, `dragging did not move the item (x ${x})`);
  const again = async () => { await page.evaluate(() => import('./src/app.js').then((m) => m.render())); await settle(); };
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
  // A drag goes on, whatever is drawn again meanwhile: a font may get ready in the middle of it.
  const y = Number(await page.locator('[data-k=item-y]').inputValue());
  await page.mouse.move(...p(loose + 5, y + 5));
  await page.mouse.down();
  await again();
  await page.mouse.move(...p(loose + 9, y + 5), { steps: 3 });
  await again();
  await page.mouse.move(...p(loose + 12, y + 5), { steps: 3 });
  await page.mouse.up();
  await settle();
  assert.equal(Number(await page.locator('[data-k=item-x]').inputValue()), loose + 7, 'the drag was cut off');
  await page.locator('[data-k=grid]').uncheck();
  await shot('no-grid');
  await page.locator('[data-k=grid]').check();
  await page.locator('[data-k=item-x]').fill(String(x));
  await page.keyboard.press('Tab');
  await page.locator('[data-k=item-sample]').fill('あ12');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.k), 'item-chars', 'the focus was lost');
  // Roboto has no kana: told at the bottom, with a way to where it is.
  await page.locator('[data-k=problems]').click();
  await settle();
  assert.equal(await page.getByRole('tab', { selected: true }).innerText(), 'フォント');
  await tab('画面');
  await settle();
  assert.equal(await page.locator('[data-k=item-sample]').inputValue(), 'あ12');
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
  // What is wrong with an item is told next to it, and leads back to it from the list.
  assert.equal(await page.locator('.editor aside').first().getByText('⚠').count(), 0);
  await page.locator('[data-k=item-x]').fill('300');
  await page.keyboard.press('Tab');
  await settle();
  await page.locator('.editor aside').last().getByText('画面からはみ出しています').waitFor();
  assert.equal(await page.locator('.editor aside').first().getByText('⚠').count(), 1);
  await page.locator('[data-k=problems]').click();  // two by now: the list
  await settle();
  await shot('problems');
  await page.locator('.warns li').filter({ hasText: 'はみ出して' }).getByRole('button').click();
  await settle();
  assert.equal(await page.locator('[data-k=item-x]').inputValue(), '300');
  await page.locator('[data-k=item-x]').fill(String(x));
  await page.keyboard.press('Tab');
  await settle();

  // Something being typed stays, whatever is drawn again meanwhile; so does what is selected.
  await page.locator('[data-k=item-x]').focus();
  await page.keyboard.press('Control+a');
  await again();
  await page.keyboard.type('4');
  await again();
  await page.keyboard.type('0');
  await again();
  assert.equal(await page.locator('[data-k=item-x]').inputValue(), '40');
  await page.keyboard.press('Tab');
  await settle();
  assert.equal(await page.locator('[data-k=item-x]').inputValue(), '40');
  await page.locator('[data-k=item-x]').fill(String(x));
  await page.keyboard.press('Tab');
  await settle();

  // A button pressed right after typing works at the speed of a hand, too.
  await page.locator('[data-k=item-note]').fill('typed');
  await page.locator('[data-k=grid]').click({ delay: 150 });
  await settle();
  assert.equal(await page.locator('[data-k=grid]').isChecked(), false, 'the click was lost');
  assert.equal(await page.locator('[data-k=item-note]').inputValue(), 'typed');
  await page.locator('[data-k=grid]').check();
  await page.locator('[data-k=item-note]').fill('');
  await page.keyboard.press('Tab');
  await settle();

  // Hidden, a middle for y, notes, sizes by key, and an item taken to another screen.
  await page.locator('[data-k=item-valign]').selectOption({ label: '中央' });
  await page.locator('[data-k=item-note]').fill('温度');
  await page.keyboard.press('Tab');
  await settle();
  const width = Number(await page.locator('[data-k=item-w]').inputValue());
  await page.locator('.holder').focus();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await page.keyboard.press('Control+c');
  await settle();
  assert.equal(Number(await page.locator('[data-k=item-w]').inputValue()), width + 8);
  assert(/ \/\/ \w+: 温度\n/.test((await sketch()).text));
  await page.locator('[data-k=item-hidden]').check();
  await settle();
  assert(!(await sketch()).text.includes(': 温度'), 'a hidden item is in the sketch');
  await page.locator('[data-k=item-hidden]').uncheck();
  await page.getByRole('button', { name: '＋', exact: true }).first().click();
  await settle();
  await page.locator('.holder').focus();
  await page.keyboard.press('Control+v');
  await settle();
  assert.equal(Number(await page.locator('[data-k=item-w]').inputValue()), width + 8);
  await page.locator('[data-k=screen-fill]').uncheck();
  await page.locator('[data-k=screen-up]').click();
  await settle();
  h = await sketch();
  assert(h.text.indexOf('void drawScreen(') < h.text.indexOf('void drawMain(') && h.text.split('g.fillScreen(').length === 2 && h.text.includes('  lcd.fillScreen(0x0000);\n  drawScreen(lcd);'), 'the order, or the screen without a background');
  const taken = await downloaded(() => page.getByRole('button', { name: 'PNG' }).click());
  assert(taken.name === 'Screen.png' && taken.text.includes('PNG'));
  await shot('dialog');
  await page.locator('.editor aside').first().getByRole('button', { name: '削除' }).click();
  await settle();

  // Asking an AI: a request goes out; its answer is shown before it is taken in, and one undo takes it back.
  const before = (await sketch()).text;
  await page.locator('[data-k=ai]').click();
  await page.getByRole('tab', { name: 'AI に頼む', selected: true }).waitFor();
  assert.equal(await page.locator('[data-k=target-Main]').getAttribute('aria-pressed'), 'true', 'the screen it was asked from is not chosen');
  await page.getByRole('button', { name: '設定の画面を足して' }).click();
  await page.locator('[data-k="target-+"][aria-pressed=true]').waitFor();
  await page.locator('[data-k=target-Main]').click();
  await page.locator('[data-k=ai-wish]').fill('');
  await page.getByRole('button', { name: '時計の画面' }).click();
  await settle();
  assert((await page.locator('[data-k=ai-wish]').inputValue()).startsWith('時計の画面'));
  await page.locator('[data-k=ai-wish]').fill('温度を大きく');
  await page.locator('[data-k=ai-copy]').click();
  await page.getByText('コピーしました').waitFor();
  const sent = await page.evaluate(() => navigator.clipboard.readText());
  for (const x of ['320x240', 'Change only the screen "Main"', '温度を大きく', '"id":"body"', 'my_logo', 'Orbitron', '### Before you reply, check']) assert(sent.includes(x), x);
  await page.locator('[data-k=ai-reply]').fill('できません');
  await page.getByText('JSON）が見つかりません').waitFor();
  assert.equal(await page.locator('[data-k=ai-take]').count(), 0);
  assert.equal(await page.locator('[data-k=ai-first]').getAttribute('aria-pressed'), 'true', 'a reply without screens does not show that the rules are known');
  await page.locator('[data-k=ai-reply]').fill('どうぞ\n```json\n' + JSON.stringify({
    fonts: [{ id: 'big', typeface: 'Orbitron', size: 40, weight: 400 }],
    screens: [{ id: 'Main', background: '#000080', items: [
      { type: 'text', text: '室温', x: 160, y: 20, align: 'center', font: 'big', size: 1, color: '#ffff00' },
      { type: 'value', id: 'temp', x: 280, y: 100, w: 100, font: 'big', color: '#ffffff', bg: '#000080', sample: '25.6', chars: '0123456789.' }] },
    { id: 'Setup', items: [] }] }) + '\n```');
  await page.locator('[data-k=ai-take]').waitFor();
  const outcome = await page.locator('[data-k=ai-result]').textContent();
  for (const x of ['Main — 置き換え', 'Setup — 追加', 'big (Orbitron', ' B) .0123456789', 'はみ出しています', 'なくなる部品: Main / value_class', '変わる画面: Setup']) assert(outcome.includes(x), `${x} is not in: ${outcome}`);
  assert.equal(await page.locator('.try canvas').count(), 3);
  // The chat has the rules now: the next request leaves them out.
  await page.locator('[data-k=ai-reply]').blur();
  await page.locator('[data-k=ai-follow][aria-pressed=true]').waitFor();
  await page.locator('[data-k=ai-copy]').click();
  await page.waitForFunction((n) => navigator.clipboard.readText().then((t) => t.length < n / 3 && t.includes('given earlier in this conversation') && t.includes('温度を大きく')), sent.length);
  await shot('ai');
  assert.equal((await sketch()).text, before, 'changed before it was taken in');
  await page.locator('[data-k=ai-take]').click();
  await page.getByText('取り込みました').waitFor();
  h = await sketch();
  assert(h.text.includes('g.fillScreen(0x0010)') && h.text.includes('TinyGFXFontRef fontBig') && h.text.includes('"室温"') && h.text.includes('void drawSetup('));
  // What the screens bring in is shown with the font, digits that are not in the example, too.
  await tab('フォント');
  await page.locator('.split aside button').filter({ hasText: 'big' }).click();
  await page.locator('[data-k=placed-digits]').waitFor();
  const placed = await page.locator('[data-k=font-placed]').textContent();
  assert(placed.includes('0123456789') && placed.includes('温'), placed);
  assert(!await page.locator('[data-k=set-digits]').isChecked());
  await shot('font-placed');
  await page.locator('[data-k=undo]').click();
  await settle();
  assert.equal((await sketch()).text, before);
  await tab('画像・ファイル');
  await page.locator('[data-k=m0-id]').fill('logo');
  await page.keyboard.press('Tab');
  await settle();
  assert((await sketch()).text.includes('g.drawImage(&imageLogo'));
  await page.locator('[data-k=undo]').click();
  await tab('画面');
  await settle();

  // Saved, closed, opened again: the same sketch, from the file alone.
  h = await sketch();
  assert(h.text.includes('g.drawImage(&imageMy_logo'));
  const saved = await downloaded(() => page.getByRole('button', { name: '保存', exact: true }).first().click());
  assert.equal(saved.name, 'MyDisplay.tinygfx.json');
  await page.getByRole('button', { name: '新規' }).click();  // saved: nothing to ask
  await settle();
  await page.locator('button.panel').first().waitFor();
  const [open] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '開く' }).click()]);
  await open.setFiles(saved.path);
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('件'));
  assert.equal((await sketch()).text, h.text);

  // Reloading the page loses nothing.
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('件'));
  assert.equal((await sketch()).text, h.text);

  // Where the browser can write files, the place is asked for once per project.
  await page.evaluate(() => {
    window.asked = [];
    window.written = [];
    window.showSaveFilePicker = async ({ suggestedName: n }) => {
      if (window.refuse) throw new DOMException('', 'AbortError');
      window.asked.push(n);
      return { name: n, requestPermission: async () => 'granted', createWritable: async () => ({ write: async (t) => { window.written.push([n, t.length]); }, close: async () => {} }) };
    };
  });
  const exportTo = async () => { await page.locator('#top button.primary').click(); await settle(); };
  await exportTo();
  await exportTo();
  await page.locator('#top').getByRole('button', { name: '保存', exact: true }).click();
  await settle();
  assert.deepEqual(await page.evaluate(() => [window.asked, window.written.length]), [['MyDisplay.ino', 'MyDisplay.tinygfx.json'], 3]);
  await tab('コード');
  await page.getByText('→ MyDisplay.ino に上書き').waitFor();
  await page.getByRole('button', { name: '別の場所に保存' }).last().click();
  await settle();
  assert.equal(await page.evaluate(() => window.asked.at(-1)), 'MyDisplay.ino');
  // With unsaved work, opening something else asks first. Saving is offered; calling it off changes nothing.
  await page.locator('[data-k=name]').fill('Unsaved');
  await page.keyboard.press('Tab');
  await settle();
  const ask = async (open, answer) => { await open.click(); await page.locator(`[data-k=ask-${answer}]`).click(); await page.locator('dialog').waitFor({ state: 'detached' }); await settle(); };
  await tab('はじめに');
  const example = page.locator('[data-k=sample-ColorDisplay]');
  await example.click();
  await page.locator('dialog').waitFor();
  await shot('ask');
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#top .name').inputValue(), 'Unsaved');
  await ask(example, 'no');
  assert.equal(await page.locator('#top .name').inputValue(), 'Unsaved');
  await ask(example, 'drop');
  await page.waitForFunction(() => document.querySelector('#top .name').value === 'ColorDisplay');
  await page.locator('[data-k=undo]').click();
  await settle();
  assert.equal(await page.locator('#top .name').inputValue(), 'Unsaved', 'the work is gone');
  await ask(page.getByRole('button', { name: '新規' }), 'save');
  assert.deepEqual(await page.evaluate(() => [window.asked.at(-1), window.written.length]), ['Unsaved.tinygfx.json', 5]);
  assert.equal(await page.locator('#top .name').inputValue(), 'MyDisplay');
  await page.locator('[data-k="panel-ST7789_240x240"]').click();
  await settle();
  await page.evaluate(() => { window.refuse = true; });
  await exportTo();  // asked again, and called off: nothing is written
  assert.equal(await page.evaluate(() => window.written.length), 5);
  await page.evaluate(() => { delete window.showSaveFilePicker; });

  /** Saving a class for each screen where the browser can write into a folder: the open project is ColorDisplay. */
  async function inFolder() {
    await page.evaluate(() => {
      const dir = (name) => ({ kind: 'directory', name, has: new Map(), async *values() { yield* this.has.values(); },
        async getDirectoryHandle(n) { if (!this.has.has(n)) this.has.set(n, dir(n)); return this.has.get(n); },
        async getFileHandle(n) { if (!this.has.has(n)) this.has.set(n, file(n)); return this.has.get(n); } });
      const file = (name, text = '') => ({ kind: 'file', name, text, async getFile() { return new File([this.text], name); },
        async createWritable() { return { write: async (t) => { this.text = t; window.wrote.push(name); }, close: async () => {} }; } });
      Object.assign(window, { wrote: [], asked: 0, disk: dir('Arduino'), aFile: file, showDirectoryPicker: async () => { ++window.asked; return window.disk; } });
    });
    const save = async () => { await page.locator('#top button.primary').click(); await settle(); return page.evaluate(() => window.wrote.splice(0)); };
    const byHand = (name, more) => page.evaluate(([n, t]) => { window.disk.has.get('ColorDisplay').has.get(n).text += t; }, [name, more]);
    const answer = async (a) => { await page.locator('#top button.primary').click(); await page.locator(`[data-k=ask-${a}]`).click(); await page.locator('dialog').waitFor({ state: 'detached' }); await settle(); return page.evaluate(() => window.wrote.splice(0)); };
    const move = async () => { await tab('画面'); await page.locator('.list').last().getByRole('button', { name: '値の文字 temp' }).click(); await page.locator('[data-k=item-y]').fill(String(Number(await page.locator('[data-k=item-y]').inputValue()) + 1)); await page.keyboard.press('Tab'); await settle(); };
    const all = ['ColorDisplay.ino', 'Screens.h', 'MainScreen.h', 'Display.h', 'DisplayData.h'];
    assert.deepEqual(await save(), all);
    assert.deepEqual(await page.evaluate(() => [...window.disk.has.get('ColorDisplay').has.values()].map((f) => [f.name, f.text])), filesInNode('ColorDisplay', { code: { form: 'class', files: 'each' } }).map((f) => [f.name, f.text]));
    assert.deepEqual(await save(), [], 'what has not changed is written again');
    // A changed layout is in the file of that screen; the .ino is the user's, from the first change by hand on.
    await byHand(all[0], '// mine\n');
    await move();
    assert.deepEqual(await save(), ['MainScreen.h']);
    // What was changed by hand is written over only when that is said.
    await byHand('MainScreen.h', '// mine too\n');
    assert.deepEqual(await answer('no'), []);
    assert.deepEqual(await answer('keep'), []);
    await page.getByText('手を入れたまま残したファイル: MainScreen.h').waitFor();
    await shot('kept');
    assert.deepEqual(await answer('over'), ['MainScreen.h']);
    assert.equal(await page.locator('.warns').count(), 0);
    assert.equal(await page.evaluate(() => window.asked), 1, 'the place is asked for once');
    // A folder with another sketch in it: its .ino is left alone, and told what to include.
    await page.evaluate(() => { window.disk = { ...window.disk, name: 'Mine', has: new Map([['Mine.ino', window.aFile('Mine.ino', 'void setup() {}')]]) }; });
    await page.getByRole('button', { name: '別の場所に保存' }).click();
    await settle();
    assert.deepEqual(await page.evaluate(() => window.wrote.splice(0)), all.slice(1));
    await page.getByText('Mine.ino に、この行を足します: #include "Screens.h"').waitFor();
    // With one file beside the .ino, the others are not used any more.
    await page.locator('[data-k=way-two]').click();
    await settle();
    assert.deepEqual(await save(), ['Screens.h']);
    await page.getByText('もう使わないファイル: MainScreen.h, Display.h, DisplayData.h').waitFor();
    await page.locator('[data-k=undo]').click();
    await page.locator('[data-k=undo]').click();
    await page.evaluate(() => { delete window.showDirectoryPicker; });
  }

  // The examples give, in the browser, the same as in Node.
  for (const n of ['MinimalDisplay', 'ColorDisplay', 'MonoDisplay', 'RoomScreens']) {
    await tab('はじめに');
    await page.locator(`[data-k=sample-${n}]`).click();
    if (n === 'MinimalDisplay') await page.locator('[data-k=ask-drop]').click();  // a panel was chosen above
    await page.waitForFunction((v) => document.querySelector('#top .name').value === v, n);
    await settle();
    if (n === 'RoomScreens') await sameFolder(n);
    else assert.equal((await sketch()).text, inNode(n), `${n} differs from Node's`);
    if (n === 'ColorDisplay') {  // the other form, and back
      const plain = (await sketch()).text;
      await tab('コード');
      await page.locator('[data-k=fold-making-form] > summary').click();
      // How the files are divided goes with a function for each screen and with a class.
      for (const [files, names] of [['two', ['ColorDisplay.ino', 'Screens.h']], ['each', ['ColorDisplay.ino', 'Screens.h', 'MainScreen.h', 'Display.h', 'DisplayData.h']]]) {
        await page.locator(`[data-k=way-${files}]`).click();
        await settle();
        await sameFolder(n, { code: { files } });
        assert.deepEqual(await page.locator('[data-k^=file-]').allInnerTexts(), names);
        assert(await page.locator(`[data-k=way-${files}]`).isChecked());
      }
      await shot('files');
      await page.locator('[data-k=way-one]').click();
      await page.locator('[data-k=way-class]').click();
      await settle();
      assert((await sketch()).text.includes('class MainScreen {'), 'a class in the .ino');
      await page.locator('[data-k=way-each]').click();
      await settle();
      await sameFolder(n, { code: { form: 'class', files: 'each' } });
      assert.deepEqual(await page.locator('[data-k^=file-]').allInnerTexts(), ['ColorDisplay.ino', 'Screens.h', 'MainScreen.h', 'Display.h', 'DisplayData.h']);
      assert((await page.locator('pre').last().innerText()).includes('  mainScreen.show();'));
      await page.locator('[data-k="file-MainScreen.h"]').click();
      await settle();
      assert((await page.locator('pre').last().innerText()).includes('class MainScreen {'));
      assert.equal((await downloaded(() => page.getByRole('button', { name: 'これだけ保存' }).click())).name, 'MainScreen.h');
      assert(await page.locator('[data-k=way-class]').isChecked());
      assert((await card('class').locator('pre').allInnerTexts()).includes('mainScreen.show();'));
      await shot('class');
      assert.match(await page.locator('[data-k=ram]').innerText(), /CH32V003.*\d+ B.*Uno.*\d+ B/);
      await inFolder();
      for (let i = 0; i < 5; ++i) { await page.locator('[data-k=undo]').click(); await settle(); }  // back to what was saved: all five choices
      assert.equal((await sketch()).text, plain);
      // A panel that is not in the list: how it is sent is chosen instead.
      await tab('パネル');
      await page.locator('[data-k=panel-change]').click();
      await page.locator('[data-k=panel-query]').fill('SSD1681');
      await page.getByText('一覧に無いパネル、電子ペーパー、AMOLED はこちらです。').waitFor();
      await page.locator('[data-k=panel-custom]').click();
      assert.equal(await page.locator('[data-k=c-send]').inputValue(), '直接描画');
      assert.equal(await page.locator('[data-k=c-round]').isChecked(), false);
      assert.match(await page.getByRole('link', { name: '説明の例 13' }).getAttribute('href'), /BUILDER\.ja\.md#own-panel$/);
      await tab('コード');
      const custom = { id: 'custom', width: 240, height: 240, mono: false };
      const inUseNow = (id) => page.locator(`[data-k=way-${id}]`).isChecked();
      assert(await inUseNow('direct'));
      await page.locator('[data-k=way-render]').click();
      await settle();
      assert(await inUseNow('render'));
      assert.equal((await sketch()).text, filesInNode(n, { panel: { ...custom, send: 'render' } })[0].text);
      await shot('own-panel');
      await page.locator('[data-k=way-epaper]').click();
      await tab('パネル');
      await page.locator('[data-k=c-mono]').check();
      assert.equal(await page.locator('[data-k=c-send]').inputValue(), '電子ペーパー（全画面バッファ）', 'e-paper may be of either kind');
      await shot('own-panel-setup');
      await tab('画面');
      await page.getByTitle('画面を追加').click();
      await settle();
      assert.equal(await page.locator('[data-k=screen-bg]').inputValue(), '白（紙）', 'paper is white');
      await page.locator('[data-k=undo]').click();
      await settle();
      await tab('パネル');
      await page.locator('[data-k=c-send]').selectOption({ label: '全画面バッファ' });
      await tab('コード');
      assert.equal(await page.locator('[data-k=way-direct]').count(), 0, 'nothing is drawn straight to one of these');
      assert(await inUseNow('display'));
      assert.equal((await sketch()).text, filesInNode(n, { panel: { ...custom, mono: true } })[0].text);
      for (let i = 0; i < 5; ++i) { await page.locator('[data-k=undo]').click(); await settle(); }  // the panel, three ways, and the kind
      assert.equal((await sketch()).text, plain);
    }
    if (n === 'MinimalDisplay') { await tab('コード'); assert.equal(await page.locator('[data-k=ram]').count(), 0, 'an M5Stack is neither of the two'); }
    if (n !== 'MinimalDisplay') { await tab('画面'); await settle(); await shot(n); }
    // Items without a name are told apart by their size and color.
    if (n === 'ColorDisplay') {
      const items = await page.locator('.list').last().locator('button').evaluateAll((l) => l.map((x) => `${x.textContent}|${x.querySelector('i')?.style.background ?? ''}`));
      assert(items[0].startsWith('矩形 240×28|rgb(') && items.some((x) => x.startsWith('値の文字 temp|rgb(')) && items.includes('予約 graph|'), JSON.stringify(items));
    }
  }
  await tab('コード');
  await settle();
  await shot('code');
  await page.getByLabel('Language').selectOption('en');
  await tab('Screens');
  await settle();
  await shot('english');

  // In every language, on a desk and on a phone, everything is within the width.
  for (const [width, height] of [[1360, 860], [390, 800]]) {
    await page.setViewportSize({ width, height });
    if (width < 1000) {  // opened on a phone, not a window made narrow
      await page.reload();
      await page.getByLabel('Language').waitFor();
      await settle();
    }
    for (const l of ['ja', 'en', 'zh-Hans', 'zh-Hant', 'ko', 'es', 'fr', 'de']) {
      await page.getByLabel('Language').selectOption(l);
      for (const t of ['start', 'panel', 'fonts', 'images', 'screens', 'ai', 'code']) {
        await page.locator(`[data-k=tab-${t}]`).click();
        await settle();
        if (t === 'panel') { await page.locator('[data-k=panel-change]').click(); await settle(); }
        const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth,
          ...[...document.querySelectorAll('#view, .editor aside, .split aside, .card')].map((x) => x.scrollWidth - x.clientWidth)));
        assert(over <= 0, `${l} ${t}: ${over}px too wide at ${width}`);
        if (t === 'panel') await page.locator('.card > .row').getByRole('button').first().click();
        if (l === 'de' || (l === 'ko' && width > 1000)) await shot(`${l}-${t}-${width}`);
      }
    }
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'de');
    // The instructions are open on a desk. On a phone they are folded, and stay open once opened.
    const guide = page.locator('[data-k=guide-code]');
    const isOpen = () => guide.evaluate((e) => e.open);
    if (width > 1000) { assert(await isOpen()); continue; }
    assert(!await isOpen());
    await guide.locator('summary').click();
    await page.locator('[data-k=tab-code]').click();
    await settle();
    assert(await isOpen());
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(refused, [], 'a style was asked for that does not exist');
  console.log('ok');
} catch (e) {
  await shot('failed').catch(() => {});
  console.error(await page.evaluate(() => ({ at: document.activeElement?.dataset.k, stage: JSON.stringify(document.querySelector('.holder')?.getBoundingClientRect()),
    fields: Object.fromEntries([...document.querySelectorAll('aside [data-k]')].map((x) => [x.dataset.k, x.type === 'checkbox' ? x.checked : x.value])), status: document.getElementById('status').textContent })).catch(() => 'the page is gone'));
  throw new Error(`${e.stack}\npage errors: ${errors.join('\n')}`);
} finally {
  await close();
}
