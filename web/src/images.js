// The "Images" tab: pictures to put in the sketch, shrunk to what the panel needs.
import { calledIn } from './sketch.js';
import { makeName, surfaceOf } from './model.js';
import { unpackPixels } from './pixels.js';
import { Surface } from './raster.js';
import { LARGEST_FILE, bytesOf, fileBytes, fileName, isSecret, packBytes, textIn } from './files.js';
import { hasOriginal, keepOriginal, originalOf, readImage, resized } from './sources.js';
import { L, button, checkField, guide, h, numField, paint, pickFile, pickFiles, selectField, textField } from './ui.js';

/** The largest size of `w` x `h2` that fits the screen; never larger than it is. */
function fitted(project, w, h2, part = 1) {
  const { width: W, height: H } = surfaceOf(project);
  const k = Math.min(1, W * part / w, H * part / h2);
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h2 * k))];
}

/** Whether a picture is more than black and white: then a threshold alone would leave little of it. */
async function shaded({ data, width, height }) {
  const px = await unpackPixels(data, width, height);
  let seen = 0;
  let between = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const light = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    ++seen;
    if (light > 48 && light < 208) ++between;
  }
  return between > seen / 5;
}

let reading = [];  // the names of the files being read

/** Add picture files. One that cannot be read does not stop the others. */
export async function addImages(app, files) {
  const added = [];
  const bad = [];
  reading = files.map((f) => f.name);
  app.tell('');
  app.render();
  for (const [i, file] of files.entries()) {
    await app.busy(L('画像を読み込んでいます… {0} / {1}', 'Reading pictures… {0} / {1}', i + 1, files.length));
    try {
      const original = await readImage(file);
      const id = makeName(file.name.replace(/\.[^.]*$/, ''), 'image', [...app.project.images, ...added].map((m) => m.id));
      keepOriginal(id, original);
      const made = await resized(id, ...fitted(app.project, original.width, original.height));
      added.push({ id, name: file.name, dither: await shaded(made) ? 'floyd-steinberg' : 'none', threshold: 128, invert: false, ...made });
    } catch (e) { console.warn(e); bad.push(file.name); }
  }
  reading = [];
  app.busy('');
  app.render();
  app.tell(bad.length ? L('画像として読めませんでした: {0}', 'Not readable as pictures: {0}', bad.join(', ')) : '');
  if (added.length) app.edit((p) => { p.images.push(...added); });
}

function imageCard(app, m, i) {
  const { project } = app;
  const c = app.ctx.images.get(m.id);
  const { mono } = surfaceOf(project);
  const change = (patch) => app.edit((p) => { Object.assign(p.images[i], patch); });
  const resize = app.attempt(async (w, h2) => change(await resized(m.id, w, h2)));
  const users = project.screens.filter((x) => x.items.some((it) => it.image === m.id)).map((x) => x.id);
  const rename = (v) => app.edit((p) => {
    const id = makeName(v, 'image', p.images.filter((x, k) => k !== i).map((x) => x.id));
    if (hasOriginal(m.id)) keepOriginal(id, originalOf(m.id));
    for (const x of p.screens) for (const it of x.items) if (it.image === m.id) it.image = id;
    p.images[i].id = id;
  });
  const again = app.attempt(async () => {
    const file = await pickFile('image/*');
    if (!file) return;
    await app.busy(L('画像を読み込んでいます… {0} / {1}', 'Reading pictures… {0} / {1}', 1, 1));
    try {
      const original = await readImage(file);
      keepOriginal(m.id, original);
      const w = Math.min(m.width, original.width);
      change({ name: file.name, ...await resized(m.id, w, Math.max(1, Math.round(w * original.height / original.width))) });
    } finally { app.busy(''); }
  });
  const o = originalOf(m.id);
  const strip = h('div', { class: app.converting ? 'strip busy' : 'strip' });
  const shownAt = (w) => `width:${w * (w <= 64 ? 3 : 1)}px`;
  if (c) {
    const s = new Surface(c.width, c.height);
    if (!mono) s.fillRect(0, 0, c.width, c.height, 0x2104);  // so that clear parts can be told
    s.drawImage(c, 0, 0);
    strip.append(paint(h('canvas', { style: shownAt(c.width) }), s));
  } else if (o) {  // as it was read, until it is converted
    const canvas = h('canvas', { width: m.width, height: m.height, style: shownAt(m.width) });
    canvas.getContext('2d').drawImage(o.image, 0, 0, m.width, m.height);
    strip.append(canvas);
  }
  if (app.converting) strip.append(h('span', { class: 'spin' }));
  const sizes = o ? [[1, L('画面に合わせる', 'Fit the screen')], [0.5, L('半分', 'Half')], [0.25, L('1/4', 'Quarter')]].map(([part, text]) => [text, ...fitted(project, o.width, o.height, part)]).filter(([, w], i, all) => !i || w !== all[i - 1][1]) : [];
  return h('section', { class: 'card' },
    h('div', { class: 'row' }, h('h3', {}, calledIn('image', m.id)), h('span', { class: 'dim' }, m.name), h('span', { class: 'grow' }),
      h('strong', { 'data-k': `m${i}-stats` }, app.converting ? L('変換しています…', 'Converting…') : c ? `${m.width}×${m.height}・${c.bytes.toLocaleString()} B` : ''),
      button(L('削除', 'Delete'), () => app.edit((p) => { p.images.splice(i, 1); for (const s of p.screens) for (const it of s.items) if (it.image === m.id) it.image = null; }))),
    strip,
    !app.converting && c?.bytes > 30000 && h('p', { class: 'warn', style: 'margin:8px 0 0' }, L('大きな画像です。ESP32 などなら入りますが、メモリの少ないマイコンには入りません。小さくするか、色の少ない絵にすると縮みます。', 'This is a large picture. It fits an ESP32 and the like, but not a microcontroller with little memory. A smaller size, or a picture with few colours, takes less.')),
    h('div', { class: 'fields', style: 'margin-top:10px' },
      textField(L('名前（コードでの名前）', 'Name (in the code)'), `m${i}-id`, m.id, rename),
      o && [numField(L('幅（縦横比は保つ）', 'Width (keeps the shape)'), `m${i}-w`, m.width, (v) => resize(v, Math.max(1, Math.round(v * o.height / o.width))), { min: 1, max: 1024 }),
        h('div', { class: 'row' }, sizes.map(([text, w, h2]) => button(text, () => resize(w, h2), { title: `${w}×${h2}`, 'aria-pressed': String(w === m.width) })))],
      mono && [selectField(L('白黒にする方法', 'To black and white'), `m${i}-d`, m.dither, [['none', L('境目で分ける', 'Threshold')], ['floyd-steinberg', L('誤差拡散', 'Error diffusion')], ['bayer4', L('網点', 'Ordered')]], (v) => change({ dither: v })),
        numField(L('境目（1〜255）', 'Threshold (1–255)'), `m${i}-t`, m.threshold, (v) => change({ threshold: v }), { min: 1, max: 255 }), checkField(L('白黒を逆にする', 'Invert'), `m${i}-i`, m.invert, (v) => change({ invert: v }))]),
    h('p', { class: 'dim', style: 'margin:8px 0 0' }, users.length ? L('使っている画面: {0}', 'Used on: {0}', users.join(', ')) : L('どの画面にも置いていません（スケッチからは使えます）', 'Not on any screen (the sketch can still use it)')),
    !o && h('p', { class: 'dim', style: 'margin:0' }, L('大きさを変えるには、元の画像が要ります。', 'Changing the size needs the original picture.'), ' ', button(L('画像を選び直す', 'Choose the picture again'), again)));
}

/** Add files of any other kind, as they are. */
export async function addFiles(app, files) {
  const added = [];
  const bad = [];
  for (const [i, file] of files.entries()) {
    await app.busy(L('ファイルを読み込んでいます… {0} / {1}', 'Reading files… {0} / {1}', i + 1, files.length));
    try {
      if (file.size > LARGEST_FILE) { bad.push(L('{0}（4 MB まで）', '{0} (4 MB at most)', file.name)); continue; }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!bytes.length) { bad.push(L('{0}（空のファイル）', '{0} (empty)', file.name)); continue; }
      const o = { id: fileName(file.name.replace(/\.[^.]*$/, ''), [...app.project.files, ...added]), name: file.name.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120), size: bytes.length, data: packBytes(bytes) };
      if (textIn(bytes) !== null) o.text = true;
      added.push(o);
    } catch (e) { console.warn(e); bad.push(file.name); }
  }
  app.busy('');
  app.tell(bad.length ? L('入れられませんでした: {0}', 'Not added: {0}', bad.join(', ')) : '');
  if (added.length) app.edit((p) => { p.files.push(...added); });
}

function fileCard(app, f, i) {
  const { name } = app.project;
  const bytes = bytesOf(f.data);
  const text = textIn(bytes);
  const change = (patch) => app.edit((p) => { Object.assign(p.files[i], patch); });
  return h('div', { class: 'file', 'data-k': `f${i}` },
    h('div', { class: 'row' }, h('h3', {}, calledIn('file', f.id)), h('span', { class: 'dim' }, f.name), h('span', { class: 'grow' }),
      h('strong', { 'data-k': `f${i}-stats` }, `${fileBytes(f).toLocaleString()} B`),
      button(L('削除', 'Delete'), () => app.edit((p) => { p.files.splice(i, 1); }))),
    h('pre', { class: 'peek' }, text === null ? Array.from(bytes.subarray(0, 32), (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (bytes.length > 32 ? ' …' : '') : text.slice(0, 240) + (text.length > 240 ? '…' : '')),
    isSecret(bytes) && h('p', { class: 'warn', style: 'margin:8px 0 0' }, L('秘密鍵が入っています。スケッチにもプログラムにもそのまま残るので、人に渡したり公開したりしないでください。', 'This holds a private key. It stays readable in the sketch and in the program: do not pass them on or publish them.')),
    bytes.length > 30000 && h('p', { class: 'warn', style: 'margin:8px 0 0' }, L('大きなファイルです。ESP32 などなら入りますが、メモリの少ないマイコンには入りません。', 'This is a large file. It fits an ESP32 and the like, but not a microcontroller with little memory.')),
    h('div', { class: 'fields', style: 'margin-top:8px' },
      textField(L('名前（コードでの名前）', 'Name (in the code)'), `f${i}-id`, f.id, (v) => change({ id: fileName(v, app.project.files.filter((x, k) => k !== i)) })),
      text !== null && checkField(L('文字列として使う（末尾に 0 を付ける）', 'Use as a string (a 0 is put at the end)'), `f${i}-text`, !!f.text, (v) => change({ text: v || undefined })),
      button(L('ファイルを差し替える', 'Replace the file'), app.attempt(async () => {
        const file = await pickFile('');
        if (!file) return;
        if (!file.size || file.size > LARGEST_FILE) { app.say(L('入れられませんでした: {0}', 'Not added: {0}', file.name)); return; }
        const now = new Uint8Array(await file.arrayBuffer());
        change({ name: file.name.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120), size: now.length, data: packBytes(now), text: (f.text && textIn(now) !== null) || undefined });
      }))),
    h('p', { class: 'mono', style: 'margin:8px 0 0' }, `${calledIn('file', f.id)}, ${calledIn('file', f.id)}Size`));
}

const filesCard = (app) => h('section', { class: 'card' }, h('h2', {}, L('ほかのファイル', 'Other files')),
  h('p', { class: 'dim' }, L('効果音、Web ページ、設定、証明書など、どんなファイルでもそのまま入ります。スケッチからは、配列と大きさ（バイト数）で使います。中身は変換しません。', 'A sound, a web page, settings, a certificate: any file goes in as it is. The sketch uses it as an array and its size in bytes. Nothing is converted.')),
  h('p', { class: 'dim' }, L('パスワードや秘密鍵は入れないでください。スケッチを見た人が読めます。', 'Put no passwords or private keys in: whoever has the sketch can read them.')),
  button(L('ファイルを選ぶ', 'Choose files'), app.attempt(async () => addFiles(app, await pickFiles(''))), { 'data-k': 'add-files' }),
  app.project.files.map((f, i) => fileCard(app, f, i)));

export const imagesView = (app) => h('div', { class: 'page' },
  guide('images', L('使い方', 'How to'), L('アイコンや写真をスケッチに入れます。要らなければ飛ばせます。', 'Puts icons and photos in the sketch. Skip it if you need none.'), [
    L('画像を選ぶと、画面に収まる大きさに縮めて入ります。大きな写真でもそのまま選べます。', 'Choose pictures: they are shrunk to fit the screen. Large photos are fine as they are.'),
    L('使う大きさにします。小さいほど、プログラムも小さくなります。', 'Set the size you need. The smaller, the less memory the program takes.'),
    L('「画面」で「＋ 画像」を押して置きます。スケッチから直接描くこともできます。', 'Place it under "Screens" with "＋ Image", or draw it from the sketch.'),
    L('音や Web ページなど、画像でないファイルは、下の「ほかのファイル」から入れます。', 'What is not a picture, such as a sound or a web page, goes in under "Other files" below.')]),
  h('section', { class: 'card' }, h('h2', {}, L('画像を追加', 'Add a picture')),
    h('p', { class: 'dim' }, L('PNG、JPEG、WebP、SVG など。透明な所は描かれません。いくつかまとめて選んでも、このページに落としてもかまいません。', 'PNG, JPEG, WebP, SVG and so on. Transparent parts are not drawn. Pick several at once, or drop them on this page.')),
    button(L('画像を選ぶ', 'Choose pictures'), app.attempt(async () => addImages(app, await pickFiles('image/*'))), { class: 'primary' })),
  app.project.images.map((m, i) => imageCard(app, m, i)),
  reading.map((name) => h('section', { class: 'card', 'data-k': 'reading' }, h('div', { class: 'row' }, h('span', { class: 'spin' }), h('strong', {}, name), h('span', { class: 'dim' }, L('読み込んでいます…', 'Reading…'))))),
  filesCard(app), app.next('screens'));
