// The page: tabs, files, and what connects them.
import { BOARDS, BUS_TYPES, FILE_SUFFIX, busOf, cloneProject, makeName, neededCodes, newProject, normalize, panelDefaults, surfaceOf } from './model.js';
import { PANELS } from './panels.js';
import { compile } from './compile.js';
import { exampleSketch, generate } from './generate.js';
import { Surface } from './raster.js';
import { check } from './check.js';
import { Store } from './store.js';
import { fontsView, resetFonts, typefaces } from './fonts.js';
import { buildFont, canBuild, hasOriginal, keepOriginal, originalOf, readImage, resized, tools } from './sources.js';
import { editorView, showItem } from './editor.js';
import { LANGUAGES } from './lang.js';
import { L, button, canOverwrite, checkField, download, forgetPlaces, h, lang, numField, paint, panelNote, pickFiles, pickProject, placeOf, saveFile, selectField, setLang, textField } from './ui.js';

const { fontTool } = tools;
const store = new Store(() => refresh());
const app = { get project() { return store.project; }, ctx: { fonts: new Map(), empty: new Map(), images: new Map() },
  edit: (f, key) => store.edit(f, key), render: () => render(), say: (t) => say(t), attempt: (w) => attempt(w), copy: (...a) => copy(...a),
  save: (...a) => write(...a), tryOut: (change) => tryOut(change), previewing: null };
let tab = 'panel';
let message = '';
const say = (text) => { message = text; render(); };
/** Run something the user started; a failure is told, not swallowed. */
const attempt = (work) => async (...a) => { try { await work(...a); } catch (e) { console.error(e); say(L('失敗しました: {0}', 'Failed: {0}', e.message)); } };

/** To the clipboard; where that is not allowed, `name` is downloaded instead. */
const copy = attempt(async (text, name) => {
  try { await navigator.clipboard.writeText(text); } catch {
    download(name, text);
    say(L('クリップボードが使えないので、{0} をダウンロードしました', 'The clipboard is not available; downloaded {0} instead', name));
    return;
  }
  say(L('コピーしました', 'Copied'));
});

// ---- keeping the glyphs in step with the screens ---------------------------

const failed = new Map();  // font id -> the request that failed, so it is not repeated forever
const building = new Map();  // font id -> the request being made
const requestOf = (f) => JSON.stringify([f.source, f.attribution.sourceHash, neededCodes(store.project, f.id, fontTool.resolveCharset)]);
async function ensureFonts() {
  for (const f of store.project.fonts) {
    const codes = neededCodes(store.project, f.id, fontTool.resolveCharset);
    const have = new Set([...(f.data?.glyphs ?? []).map((g) => g.cp), ...f.missing]);
    if (codes.every((c) => have.has(c)) || !canBuild(f)) { building.delete(f.id); continue; }
    const request = requestOf(f);
    const asked = { ...f };  // the project may move on while this is made
    if (failed.get(f.id) === request || building.get(f.id) === request) continue;
    building.set(f.id, request);
    const current = () => building.get(f.id) === request;
    const tell = (text) => { message = text; renderStatus(); };
    try {
      await app.previewing;  // what the user is looking at comes first
      if (!current()) continue;
      tell(L('フォント {0} を作っています…', 'Making font {0}…', f.id));
      const made = await buildFont(asked, codes, ({ done, total }) => {
        if (!current()) throw new Superseded();
        if (total > 300) tell(L('フォント {0} を作っています… {1} / {2}', 'Making font {0}… {1} / {2}', f.id, done.toLocaleString(), total.toLocaleString()));
      });
      const now = store.project.fonts.find((x) => x.id === asked.id);
      if (!current() || !now || requestOf(now) !== request) continue;
      message = '';
      building.delete(f.id);
      store.patch(() => Object.assign(now, made));
    } catch (e) {
      if (e instanceof Superseded) continue;
      console.error(e);
      building.delete(f.id);
      failed.set(f.id, request);
      tell(L('フォント {0} を作れませんでした: {1}', 'Could not make font {0}: {1}', f.id, e.message));
    }
  }
}
class Superseded extends Error {}

/** What the project would be with other screens and fonts: glyphs made, nothing changed yet. */
async function tryOut({ screens, fonts }) {
  const project = { ...cloneProject({ ...store.project, fonts }), screens };
  for (const f of project.fonts) {
    const codes = neededCodes(project, f.id, fontTool.resolveCharset);
    const have = new Set([...(f.data?.glyphs ?? []).map((g) => g.cp), ...f.missing]);
    if (codes.every((c) => have.has(c)) || !canBuild(f)) continue;
    try { Object.assign(f, await buildFont(f, codes)); } catch (e) { console.error(e); }  // no network: tried again once it is in
  }
  const ctx = await compile(project, tools);
  return { project, ctx, warnings: warnings(project, ctx) };
}

let turn = 0;
let compiling = 0;
async function refresh() {
  const mine = ++turn;
  ++compiling;
  try {
    const ctx = await compile(store.project, tools);
    if (mine !== turn) return;
    app.ctx = ctx;
  } catch (e) {
    console.error(e);
    message = L('変換できませんでした: {0}', 'Could not convert: {0}', e.message);
  } finally {
    --compiling;
  }
  render();
  await ensureFonts();
}

// ---- files -----------------------------------------------------------------

const open = (text) => { store.replace(normalize(JSON.parse(text))); forgetPlaces(); failed.clear(); building.clear(); showItem(0, -1); resetFonts(); message = ''; };
const projectFile = () => `${store.project.name}${FILE_SUFFIX}`;
const openFile = attempt(async () => { const f = await pickProject(); if (f) { open(await f.file.text()); f.bind(projectFile()); } });
const openSample = attempt(async (name) => { open(await (await fetch(`samples/${name}${FILE_SUFFIX}`)).text()); });
const write = attempt(async (name, data, type, elsewhere) => {
  if (await saveFile(name, data, type, elsewhere)) say(L('{0} を保存しました', 'Saved {0}', placeOf(name) ?? name));
});
const save = (elsewhere) => write(projectFile(), `${JSON.stringify(store.project)}\n`, 'application/json', elsewhere === true);
const exportHeader = (elsewhere) => write(`${store.project.name}.h`, generate(store.project, app.ctx), 'text/plain', elsewhere === true);

// ---- the panel tab ---------------------------------------------------------

const panelName = (x) => `${x.driver} ${x.width}×${x.height}${x.id.split('_')[2] ? ` ${x.id.split('_')[2]}` : ''}`;

function panelView() {
  const p = store.project.panel;
  const e = PANELS.find((x) => x.id === p.id);
  const set = (patch) => app.edit((q) => { Object.assign(q.panel, patch); q.panel = normalize({ ...q, fonts: [], images: [], screens: [] }).panel; });
  const setBus = (patch) => set({ bus: { ...p.bus, ...patch } });
  const board = BOARDS.find((b) => b.panel.id === p.id && b.panel.bus.dc === p.bus?.dc && b.panel.bus.cs === p.bus?.cs);
  const pin = (label, k, o = {}) => numField(label, `bus-${k}`, p.bus[k], (v) => setBus({ [k]: v }), { min: -1, max: 255, ...o });
  const unset = L('（パネルの既定）', '(panel default)');
  const tri = (label, k, yes, no) => selectField(label, `panel-${k}`, p[k], [[undefined, unset], [true, yes], [false, no]],
    (v) => app.edit((q) => { if (v === undefined) delete q.panel[k]; else q.panel[k] = v; }));
  const none = L('なし', 'none');
  const boardPins = L('ボードの既定', "board's own");

  const choose = h('section', { class: 'card' }, h('h2', {}, L('パネル', 'Panel')), h('div', { class: 'fields' },
    selectField(L('パネル', 'Panel'), 'panel', board ? `board:${board.id}` : p.id, [
      ...BOARDS.map((x) => [`board:${x.id}`, x.label, L('ボード（ピンも決まる）', 'Boards (pins included)')]),
      ...PANELS.filter((x) => !x.mono).map((x) => [x.id, panelName(x), L('カラー', 'Colour')]),
      ...PANELS.filter((x) => x.mono).map((x) => [x.id, panelName(x), L('モノクロ', 'Monochrome')]),
      ['custom', L('使わない（lcd は自分で用意）', 'None (I set up lcd myself)'), L('その他', 'Other')]], (v) => app.edit((q) => {
      const { width, height, mono } = surfaceOf(q);
      const preset = BOARDS.find((x) => `board:${x.id}` === v)?.panel;
      q.panel = v === 'custom' ? { id: 'custom', width, height, mono } : normalize({ ...newProject(), panel: preset ?? panelDefaults(v) }).panel;
    })),
    e && selectField(L('向き', 'Rotation'), 'rotation', p.rotation, [0, 1, 2, 3].map((r) => [r, `${r} — ${r & 1 ? `${e.height}×${e.width}` : `${e.width}×${e.height}`}`]), (v) => set({ rotation: v })),
    !e && [numField(L('幅', 'Width'), 'c-w', p.width, (v) => set({ width: v }), { min: 1, max: 2048 }), numField(L('高さ', 'Height'), 'c-h', p.height, (v) => set({ height: v }), { min: 1, max: 2048 }),
      checkField(L('モノクロ', 'Monochrome'), 'c-mono', p.mono, (v) => set({ mono: v }))]),
  e ? h('p', { class: 'dim', style: 'margin:8px 0 0' }, panelNote(e)) : h('p', { class: 'dim', style: 'margin:8px 0 0' }, L('ヘッダには、フォントと画面だけが出ます。', 'The header will hold only the fonts and the screens.')));
  if (!e) return h('div', { class: 'page' }, choose);

  const b = p.bus;
  const wiring = h('section', { class: 'card' }, h('h2', {}, L('配線', 'Wiring')), h('p', { class: 'dim' }, L('−1 は「つながっていない」です。', '−1 means "not connected".')), h('div', { class: 'fields' },
    selectField(L('接続', 'Connection'), 'bus', b.type, BUS_TYPES[e.mono ? 'mono' : 'color'].map((t) => [t, { spi: 'SPI', softspi: L('ピン（ソフトウェア SPI）', 'Pins (software SPI)'), i2c: 'I2C', softi2c: L('ピン（ソフトウェア I2C）', 'Pins (software I2C)') }[t]]), (v) => set({ bus: busOf(v, b) })),
    b.type === 'softspi' && [pin('SCK', 'sck', { min: 0 }), pin('MOSI / SDA', 'mosi', { min: 0 })],
    b.type.endsWith('spi') && [pin('DC', 'dc', { min: 0 }), pin('CS', 'cs')],
    b.type === 'softi2c' && [pin('SDA', 'sda', { min: 0 }), pin('SCL', 'scl', { min: 0 })],
    b.type.endsWith('i2c') && selectField(L('アドレス', 'Address'), 'bus-address', b.address, [0x3c, 0x3d, ...([0x3c, 0x3d].includes(b.address) ? [] : [b.address])].map((a) => [a, `0x${a.toString(16).toUpperCase()}`]), (v) => setBus({ address: v })),
    numField('RST', 'rst', p.rst, (v) => set({ rst: v }), { min: -1, max: 255 }),
    b.type === 'spi' && numField(L('クロック（MHz）', 'Clock (MHz)'), 'bus-freq', b.freq / 1e6, (v) => setBus({ freq: v * 1e6 }), { min: 1, max: 80 }),
    numField(L('バックライト', 'Backlight'), 'bl', p.backlight?.pin, (v) => set({ backlight: v === null || v < 0 ? null : { pin: v, on: p.backlight?.on ?? 1 } }), { min: -1, max: 255, empty: none }),
    p.backlight && selectField(L('点灯', 'Lit when'), 'bl-on', p.backlight.on, [[1, 'HIGH'], [0, 'LOW']], (v) => set({ backlight: { ...p.backlight, on: v } })),
    e.mono && selectField(L('バッファ', 'Buffer'), 'pages', p.bufferPages, [[0, L('画面全体（{0} B）', 'Whole screen ({0} B)', e.width * e.height / 8)], ...[1, 2, 4].filter((n) => n < e.height / 8).map((n) => [n, L('{0} ページ（{1} B）', '{0} page(s) ({1} B)', n, e.width * n)])], (v) => set({ bufferPages: v }))),
  b.begin !== undefined && h('p', { style: 'margin:10px 0 0' }, checkField(L('{0} もここで開始する（ほかの機器のために自分で開始しているなら切る）', 'Start {0} here (turn off if the sketch already does, for something else)', b.type === 'spi' ? 'SPI' : 'Wire'), 'bus-begin', b.begin, (v) => setBus({ begin: v }))),
  h('details', { open: advanced, ontoggle: (ev) => { advanced = ev.target.open; } }, h('summary', {}, L('映りがおかしいとき・細かい設定', 'When the picture is wrong, and other settings')), h('div', { class: 'fields' },
    tri(L('色の反転', 'Inversion'), 'invert', L('反転する', 'On'), L('反転しない', 'Off')),
    !e.mono && [tri(L('色の並び（赤と青が逆のとき）', 'Colour order (red and blue swapped)'), 'bgr', 'BGR', 'RGB'),
      selectField(L('鏡像', 'Mirror'), 'mirror', p.mirror ? `${+p.mirror[0]}${+p.mirror[1]}` : '', [['', unset], ['00', L('なし', 'None')], ['10', L('左右', 'Left-right')], ['01', L('上下', 'Up-down')], ['11', L('両方', 'Both')]], (v) => set({ mirror: v ? [v[0] === '1', v[1] === '1'] : null })),
      numField(L('ずれ x（回転 0）', 'Offset x (rotation 0)'), 'off-x', p.offset?.[0], (v) => set({ offset: v === null ? null : [v, p.offset?.[1] ?? 0] }), { empty: unset }),
      numField(L('ずれ y（回転 0）', 'Offset y (rotation 0)'), 'off-y', p.offset?.[1], (v) => set({ offset: v === null ? null : [p.offset?.[0] ?? 0, v] }), { empty: unset })],
    e.mono && [numField(L('横のずれ', 'Column offset'), 'col-off', p.columnOffset, (v) => set({ columnOffset: v }), { min: 0, max: 255, empty: unset }),
      numField(L('明るさ（0〜255）', 'Contrast (0–255)'), 'contrast', p.contrast, (v) => set({ contrast: v }), { min: 0, max: 255, empty: unset })],
    b.type === 'spi' && b.begin && [pin(L('SCK（ESP32 など）', 'SCK (ESP32 etc.)'), 'sck', { empty: boardPins }), pin('MISO', 'miso', { empty: none }), pin('MOSI', 'mosi', { empty: boardPins })],
    b.type === 'i2c' && b.begin && [pin(L('SDA（ESP32 など）', 'SDA (ESP32 etc.)'), 'sda', { empty: boardPins }), pin('SCL', 'scl', { empty: boardPins }), numField(L('クロック（kHz）', 'Clock (kHz)'), 'bus-clock', b.clock && b.clock / 1000, (v) => setBus({ clock: v === null ? null : v * 1000 }), { min: 10, max: 5000, empty: boardPins })],
    textField(L('黙らせる CS（同じバスの SD など）', 'Other CS pins to hold high (an SD card)'), 'deselect', p.deselect.join(', '), (v) => set({ deselect: v.split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isInteger) }))),
  h('p', { style: 'margin:8px 0 0' }, checkField(L('begin() で画面を黒くする', 'begin() clears the screen'), 'clear', p.clear !== false, (v) => set({ clear: v })))));
  return h('div', { class: 'page' }, choose, wiring);
}
let advanced = false;

// ---- fonts, and images ------------------------------------------------------

const addImages = attempt(async (files) => {
  const { width: W, height: H } = surfaceOf(store.project);
  const added = [];
  for (const file of files) {
    const image = await readImage(file);
    const id = makeName(file.name.replace(/\.[^.]*$/, ''), 'image', [...store.project.images, ...added].map((m) => m.id));
    keepOriginal(id, image);
    const k = Math.min(1, W / image.width, H / image.height);
    const made = await resized(id, Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)));
    added.push({ id, name: file.name, dither: 'none', threshold: 128, invert: false, ...made });
  }
  if (added.length) app.edit((p) => { p.images.push(...added); });
});

function imageCard(m, i) {
  const c = app.ctx.images.get(m.id);
  const { mono } = surfaceOf(store.project);
  const change = (patch) => app.edit((p) => { Object.assign(p.images[i], patch); });
  const resize = attempt(async (w, h2) => change(await resized(m.id, w, h2)));
  const users = store.project.screens.filter((x) => x.items.some((it) => it.image === m.id)).map((x) => x.id);
  const rename = (v) => app.edit((p) => {
    const id = makeName(v, 'image', p.images.filter((x, k) => k !== i).map((x) => x.id));
    if (hasOriginal(m.id)) keepOriginal(id, originalOf(m.id));
    for (const x of p.screens) for (const it of x.items) if (it.image === m.id) it.image = id;
    p.images[i].id = id;
  });
  const strip = h('div', { class: 'strip' });
  if (c) {
    const s = new Surface(c.width, c.height);
    s.fillRect(0, 0, c.width, c.height, 0x2104);
    s.drawImage(c, 0, 0);
    strip.append(paint(h('canvas', { style: `width:${c.width * (c.width <= 64 ? 3 : 1)}px` }), s));
  }
  return h('section', { class: 'card' },
    h('div', { class: 'row' }, h('h3', {}, `images::${m.id}`), h('span', { class: 'dim' }, m.name), h('span', { class: 'grow' }), h('strong', {}, c ? `${m.width}×${m.height}・${c.bytes.toLocaleString()} B` : ''),
      button(L('削除', 'Delete'), () => app.edit((p) => { p.images.splice(i, 1); for (const s of p.screens) for (const it of s.items) if (it.image === m.id) it.image = null; }))),
    strip,
    h('div', { class: 'fields', style: 'margin-top:10px' },
      textField(L('名前（コードでの名前）', 'Name (in the code)'), `m${i}-id`, m.id, rename),
      hasOriginal(m.id) && [numField(L('幅（縦横比は保つ）', 'Width (keeps the shape)'), `m${i}-w`, m.width, (v) => resize(v, Math.max(1, Math.round(v * m.height / m.width))), { min: 1, max: 1024 })],
      mono && [selectField(L('白黒にする方法', 'To black and white'), `m${i}-d`, m.dither, [['none', L('境目で分ける', 'Threshold')], ['floyd-steinberg', L('誤差拡散', 'Error diffusion')], ['bayer4', L('網点', 'Ordered')]], (v) => change({ dither: v })),
        numField(L('境目（1〜255）', 'Threshold (1–255)'), `m${i}-t`, m.threshold, (v) => change({ threshold: v }), { min: 1, max: 255 }), checkField(L('白黒を逆にする', 'Invert'), `m${i}-i`, m.invert, (v) => change({ invert: v }))]),
    h('p', { class: 'dim', style: 'margin:8px 0 0' }, users.length ? L('使っている画面: {0}', 'Used on: {0}', users.join(', ')) : L('どの画面にも置いていません（スケッチからは使えます）', 'Not on any screen (the sketch can still use it)')),
    !hasOriginal(m.id) && h('p', { class: 'dim', style: 'margin:0' }, L('大きさを変えるときは、元の画像を追加し直します。', 'To change the size, add the original picture again.')));
}

const imagesView = () => h('div', { class: 'page' },
  h('section', { class: 'card' }, h('h2', {}, L('画像を追加', 'Add a picture')),
    h('p', { class: 'dim' }, L('画面に収まる大きさに縮めて入れます。透明な所は描かれません。いくつかまとめて選んでも、このページに画像を落としてもかまいません。', 'They are shrunk to fit the screen. Transparent parts are not drawn. Pick several at once, or drop them on this page.')), button(L('画像を選ぶ', 'Choose pictures'), async () => addImages(await pickFiles('image/*')), { class: 'primary' })),
  store.project.images.map(imageCard));

// ---- the code --------------------------------------------------------------

/** Long tables of numbers say nothing to a reader; fold them on the page only. */
const folded = (text) => text.replace(/(= \{\n)((?: {2}(?:0x[0-9a-fA-F]+,? ?|\{ \d+, \d+, \d+ \},?)+\n){4,})/g, (_, a, b) => `${a}  … ${b.split('\n').length - 1} ${L('行', 'lines')}\n`);

function codeView() {
  const n = store.project.name;
  const header = generate(store.project, app.ctx);
  const sketch = exampleSketch(store.project, app.ctx);
  const warns = warnings();
  return h('div', { class: 'page' },
    warns.length > 0 && h('section', { class: 'card' }, h('h2', {}, L('確かめてください', 'Worth checking')), h('ul', { class: 'warns' }, warns.map((w) => h('li', {}, w)))),
    codeCard(`${n}.h`, header, folded(header), exportHeader, [
      h('p', { class: 'dim' }, L('スケッチのフォルダに置きます。長い数値の表は、ここでは省いて表示しています。', 'Put it in the sketch folder. Long tables of numbers are folded here.')),
      store.project.screens.length > 0 && h('p', {}, checkField(L('画面の配置をコメントで残す（プログラムの大きさは変わりません。ヘッダだけから画面を戻せます）', 'Keep the screen layouts as a comment (the program does not grow; the screens can be brought back from the header alone)'), 'embed', store.project.embed,
        (v) => app.edit((p) => { if (v) p.embed = true; else delete p.embed; })))]),
    codeCard(`${n}_example.ino`, sketch, sketch, (elsewhere) => write(`${n}_example.ino`, sketch, 'text/plain', elsewhere === true), h('p', { class: 'dim' }, L('使い方の例です。', 'An example of how it is used.'))));
}

/** One file: copy it, save it where it was saved before, or somewhere else. */
const codeCard = (name, text, shown, saveIt, notes) => h('section', { class: 'card' },
  h('div', { class: 'row', style: 'margin-bottom:8px' }, h('h2', {}, name), placeOf(name) && h('span', { class: 'dim' }, L('→ {0} に上書き', '→ writes over {0}', placeOf(name))), h('span', { class: 'grow' }),
    button(L('コピー', 'Copy'), () => copy(text, name)), canOverwrite() && button(L('別の場所に保存', 'Save elsewhere'), () => saveIt(true)), button(L('保存', 'Save'), () => saveIt(), { class: 'primary' })),
  notes, h('pre', {}, shown));

function warnings(project = store.project, ctx = app.ctx) {
  const at = (w) => `${w.screen} / ${w.name}`;
  return check(project, ctx).map((w) => ({
    pin: () => L('ピン {0} を 2 か所で使っています（{1} と {2}）', 'Pin {0} is used twice ({1} and {2})', w.pin, w.a, w.b),
    fontUnused: () => L('フォント {0} には文字がありません。使う文字を選ぶまで、ヘッダには出ません', 'Font {0} has no characters; it stays out of the header until you choose some', w.font),
    glyphs: () => L('フォント {0} に無い文字があります（{1} 文字）: {2}', 'Font {0} lacks {1} character(s): {2}', w.font, w.count, w.chars),
    blank: () => L('フォント {0} に、細くて見えない文字があります（{1} 文字）: {2}', 'In font {0}, {1} character(s) are too thin to show: {2}', w.font, w.count, w.chars),
    tooBig: () => L('フォント {0} は、文字が大きすぎて出力できません。小さくしてください', 'Font {0} is too large to export. Use a smaller size', w.font),
    noFont: () => L('{0}: フォントがありません', '{0}: no font', at(w)),
    noImage: () => L('{0}: 画像がありません', '{0}: no picture', at(w)),
    offScreen: () => L('{0}: 画面からはみ出しています', '{0}: reaches off the screen', at(w)),
    overflow: () => L('{0}: 例の値が枠より長いです（{1} / {2} px）', '{0}: the example is wider than its box ({1} / {2} px)', at(w), w.need, w.have),
  }[w.code]()));
}

// ---- the frame around the tabs ---------------------------------------------

const TABS = { panel: [() => L('パネル', 'Panel'), panelView], fonts: [() => L('フォント', 'Fonts'), () => fontsView(app)], images: [() => L('画像', 'Images'), imagesView],
  screens: [() => L('画面', 'Screens'), () => editorView(app, typefaces(app))], code: [() => L('コード', 'Code'), codeView] };

function renderTop() {
  const p = store.project;
  document.getElementById('top').replaceChildren(
    h('h1', {}, 'TinyGFXBuilder'),
    h('input', { class: 'name', 'data-k': 'name', 'aria-label': L('プロジェクトの名前', 'Project name'), value: p.name, onchange: (e) => app.edit((q) => { q.name = makeName(e.target.value, 'MyDisplay'); }) }),
    h('nav', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([id, [label]]) => h('button', { type: 'button', role: 'tab', 'data-k': `tab-${id}`, 'aria-selected': String(id === tab), onclick: () => { tab = id; render(); } }, label()))),
    h('span', { class: 'grow' }),
    button('↶', () => store.undo(), { title: L('元に戻す', 'Undo'), disabled: !store.past.length, 'data-k': 'undo' }), button('↷', () => store.redo(), { title: L('やり直す', 'Redo'), disabled: !store.future.length, 'data-k': 'redo' }),
    button(L('新規', 'New'), () => { store.replace(newProject()); forgetPlaces(); resetFonts(); tab = 'panel'; render(); }), button(L('開く', 'Open'), openFile),
    h('select', { 'aria-label': L('見本を開く', 'Open an example'), onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) openSample(v); } },
      h('option', { value: '' }, L('見本', 'Examples')), [['MinimalDisplay', L('初期化とフォントだけ', 'Setup and a font only')], ['ColorDisplay', L('カラー', 'Colour')], ['MonoDisplay', L('モノクロ', 'Monochrome')]].map(([v, t]) => h('option', { value: v }, t))),
    button(L('保存', 'Save'), () => save(), { title: L('プロジェクトを保存（Ctrl+S。Shift も押すと別の場所に）', 'Save the project (Ctrl+S; with Shift, somewhere else)') }), button(`${p.name}.h`, () => exportHeader(), { class: 'primary', title: L('ヘッダを書き出す', 'Export the header') }),
    h('select', { 'aria-label': 'Language', onchange: (e) => { setLang(e.target.value); say(''); } }, LANGUAGES.map(([v, t]) => h('option', { value: v, selected: v === lang }, t))));
}

function renderStatus() {
  const sum = (m) => [...m.values()].reduce((a, x) => a + x.bytes, 0);
  const n = warnings().length;
  document.getElementById('status').replaceChildren(
    L('フォント {0} B・画像 {1} B', 'Fonts {0} B · Images {1} B', sum(app.ctx.fonts).toLocaleString(), sum(app.ctx.images).toLocaleString()),
    n ? h('span', { class: 'warn' }, `　⚠ ${L('{0} 件（「コード」に表示）', '{0} (see Code)', n)}`) : '', message ? `　${message}` : '');
}

let pending = false;
// Drawing again replaces the fields, so it waits while one holds something typed
// but not taken in yet: a font may get ready at any moment. A search field is
// taken in at every key and does not wait.
let typing = null;
let waiting = false;
document.addEventListener('input', (e) => { if (e.target.matches('input:not([type=search], [type=checkbox], [type=range]), textarea')) typing = e.target; }, true);
// Nor may it take away a button, or an item being dragged, between the press and the release.
let pressed = false;
const release = () => { if (pressed) { pressed = false; setTimeout(resume); } };
document.addEventListener('pointerdown', (e) => { pressed = !!e.target.closest('button, label, summary, a, input, .holder'); }, true);
for (const type of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(type, release, true);
const resume = () => { if (waiting) { waiting = false; render(); } };
for (const type of ['change', 'focusout']) document.addEventListener(type, () => { typing = null; resume(); }, true);

/** Whether what is shown is up to date. For the tests. */
export const settled = () => !pending && !compiling;

/** Redraw soon - after the browser has moved the focus the change came from. */
export function render() {
  if (pending) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    if (pressed || (typing?.isConnected && typing === document.activeElement)) { waiting = true; return; }
    const from = document.activeElement;
    const k = from?.getAttribute?.('data-k');
    const marked = from && 'selectionStart' in from ? [from.selectionStart, from.selectionEnd] : [];
    const whole = !!from?.value && getSelection().toString() === from.value;  // a number does not tell its selection
    const view = document.getElementById('view');
    const scroll = [view.scrollTop, ...[...view.querySelectorAll('aside, .scroll')].map((e) => [e.scrollTop, e.scrollLeft])];
    renderTop();
    view.replaceChildren(TABS[tab][1]());
    renderStatus();
    view.scrollTop = scroll.shift();
    [...view.querySelectorAll('aside, .scroll')].forEach((e, i) => { if (scroll[i]) [e.scrollTop, e.scrollLeft] = scroll[i]; });
    const to = k && document.querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (!to) return;
    to.focus({ preventScroll: true });
    if (marked[0] != null) to.setSelectionRange(...marked); else if (whole && to.select) to.select();
  });
}

addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'checkbox';
  const k = e.key.toLowerCase();
  if (k === 's') { document.activeElement?.blur?.(); save(e.shiftKey); }
  else if (typing) return;
  else if (k === 'z') { if (e.shiftKey) store.redo(); else store.undo(); }
  else if (k === 'y') store.redo();
  else return;
  e.preventDefault();
});
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', attempt(async (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  const f = files.find((x) => x.name.endsWith('.json'));
  if (f) { open(await f.text()); return; }
  const pictures = files.filter((x) => x.type.startsWith('image/'));
  if (pictures.length) { tab = 'images'; await addImages(pictures); }
}));

setLang(lang);
await store.restore();
await refresh();
