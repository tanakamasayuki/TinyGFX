// The pictures of the page in docs/BUILDER.md: node pictures.mjs <chrome> <out dir>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, settled, url } from './page.mjs';

const [chrome, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { context, close } = await open(chrome, { viewport: { width: 1360, height: 820 } });
try {
  for (const lang of ['en', 'ja']) {
    const page = await context.newPage();
    const click = async (k) => { await page.locator(`[data-k="${k}"]`).first().click(); await settled(page); };
    const shot = (name) => page.screenshot({ path: join(out, `${name}.${lang}.png`) });
    await page.goto(url);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('.sample-card canvas').nth(2).waitFor();
    await page.getByLabel('Language').selectOption(lang);
    await settled(page);

    // The instructions of each tab are folded: the text around the pictures says it.
    await click('sample-ColorDisplay');
    await click('tab-panel');
    await page.locator('[data-k=guide-panel] > summary').click();
    await settled(page);
    await shot('panel');
    await click('tab-screens');
    await page.locator('[data-k=guide-screens] > summary').click();
    await settled(page);
    await page.locator('.list button', { hasText: 'temp' }).first().click();
    await settled(page);
    await shot('screens');
    // The files of a sketch with a class for each screen.
    await click('tab-start');
    await click('sample-RoomScreens');
    await click('tab-code');
    await click('file-MainScreen.h');
    await page.locator('.card').last().evaluate((x) => { x.style.width = '1000px'; x.querySelector('pre').style.maxHeight = '330px'; });
    await page.locator('.card').last().screenshot({ path: join(out, `files.${lang}.png`) });
    await page.close();
  }
  console.log('ok');
} finally { await close(); }
