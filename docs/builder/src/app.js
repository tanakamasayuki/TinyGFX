// The page: tabs, files, and what connects them.
import { BOARDS, BUS_TYPES, FILE_SUFFIX, busOf, makeName, neededCodes, newProject, normalize, panelDefaults, surfaceOf } from './model.js';
import { PANELS } from './panels.js';
import { compile } from './compile.js';
import { exampleSketch, generate } from './generate.js';
import { Surface, drawScreen, textWidth } from './raster.js';
import { check } from './check.js';
import { Store } from './store.js';
import { addFontFile, buildFont, canBuild, googleFonts, hasOriginal, keepOriginal, readImage, resized, tools } from './sources.js';
import { editorView, showItem } from './editor.js';
import { L, button, checkField, download, h, lang, numField, paint, pickFile, selectField, setLang, textField } from './ui.js';

const { fontTool } = tools;
const store = new Store(() => refresh());
const app = { get project() { return store.project; }, ctx: { fonts: new Map(), empty: new Map(), images: new Map() },
  edit: (f, key) => store.edit(f, key), render: () => render() };
let tab = 'panel';
let message = '';
const say = (text) => { message = text; render(); };
/** Run something the user started; a failure is told, not swallowed. */
const attempt = (work) => async (...a) => { try { await work(...a); } catch (e) { console.error(e); say(L(`失敗しました: ${e.message}`, `Failed: ${e.message}`)); } };

// ---- keeping the glyphs in step with the screens ---------------------------

const failed = new Map();  // font id -> the request that failed, so it is not repeated forever
async function ensureFonts() {
  for (const f of store.project.fonts) {
    const codes = neededCodes(store.project, f.id, fontTool.resolveCharset);
    const have = new Set([...(f.data?.glyphs ?? []).map((g) => g.cp), ...f.missing]);
    if (codes.every((c) => have.has(c)) || !canBuild(f)) continue;
    const request = JSON.stringify([f.source, codes]);
    if (failed.get(f.id) === request) continue;
    message = L(`フォント ${f.id} を作っています…`, `Making font ${f.id}…`);
    renderStatus();
    try {
      const made = await buildFont(f, codes);
      const now = store.project.fonts.find((x) => x.id === f.id);
      if (now && JSON.stringify(now.source) === JSON.stringify(f.source)) store.patch(() => Object.assign(now, made));
      message = '';
    } catch (e) {
      console.error(e);
      failed.set(f.id, request);
      message = L(`フォント ${f.id} を作れませんでした: ${e.message}`, `Could not make font ${f.id}: ${e.message}`);
      renderStatus();
    }
    return;  // patch() came back here for the rest
  }
}

let turn = 0;
async function refresh() {
  const mine = ++turn;
  try {
    const ctx = await compile(store.project, tools);
    if (mine !== turn) return;
    app.ctx = ctx;
  } catch (e) {
    console.error(e);
    message = L(`変換できませんでした: ${e.message}`, `Could not convert: ${e.message}`);
  }
  render();
  await ensureFonts();
}

// ---- files -----------------------------------------------------------------

const open = (text) => { store.replace(normalize(JSON.parse(text))); failed.clear(); showItem(0, -1); message = ''; };
const openFile = attempt(async () => { const f = await pickFile('.json,application/json'); if (f) open(await f.text()); });
const openSample = attempt(async (name) => { open(await (await fetch(`samples/${name}${FILE_SUFFIX}`)).text()); });
const save = () => { download(`${store.project.name}${FILE_SUFFIX}`, `${JSON.stringify(store.project)}\n`, 'application/json'); say(L('プロジェクトを保存しました', 'Project saved')); };
const exportHeader = () => { download(`${store.project.name}.h`, generate(store.project, app.ctx)); say(L(`${store.project.name}.h を書き出しました`, `Exported ${store.project.name}.h`)); };

// ---- the panel tab ---------------------------------------------------------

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
    selectField(L('ボード', 'Board'), 'board', board?.id ?? '', [['', L('自分で配線', 'Wired by hand')], ...BOARDS.map((b) => [b.id, b.label])], (v) => {
      const b = BOARDS.find((x) => x.id === v);
      if (b) app.edit((q) => { q.panel = normalize({ ...newProject(), panel: b.panel }).panel; });
    }),
    selectField(L('パネル', 'Panel'), 'panel', p.id, [...PANELS.map((x) => [x.id, `${x.driver} ${x.width}×${x.height}${x.id.split('_')[2] ? ` ${x.id.split('_')[2]}` : ''}${x.mono ? L('（モノクロ）', ' (mono)') : ''}`]),
      ['custom', L('使わない（lcd は自分で用意）', 'None (I set up lcd myself)')]], (v) => app.edit((q) => {
      const { width, height, mono } = surfaceOf(q);
      q.panel = v === 'custom' ? { id: 'custom', width, height, mono } : normalize({ ...newProject(), panel: panelDefaults(v) }).panel;
    }), { class: '' }),
    e && selectField(L('向き', 'Rotation'), 'rotation', p.rotation, [0, 1, 2, 3].map((r) => [r, `${r} — ${r & 1 ? `${e.height}×${e.width}` : `${e.width}×${e.height}`}`]), (v) => set({ rotation: v })),
    !e && [numField(L('幅', 'Width'), 'c-w', p.width, (v) => set({ width: v }), { min: 1, max: 2048 }), numField(L('高さ', 'Height'), 'c-h', p.height, (v) => set({ height: v }), { min: 1, max: 2048 }),
      checkField(L('モノクロ', 'Monochrome'), 'c-mono', p.mono, (v) => set({ mono: v }))]),
  e ? h('p', { class: 'dim', style: 'margin:8px 0 0' }, e.note) : h('p', { class: 'dim', style: 'margin:8px 0 0' }, L('ヘッダには、フォントと画面だけが出ます。', 'The header will hold only the fonts and the screens.')));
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
    e.mono && selectField(L('バッファ', 'Buffer'), 'pages', p.bufferPages, [[0, L(`画面全体（${e.width * e.height / 8} B）`, `Whole screen (${e.width * e.height / 8} B)`)], ...[1, 2, 4].filter((n) => n < e.height / 8).map((n) => [n, L(`${n} ページ（${e.width * n} B）`, `${n} page${n > 1 ? 's' : ''} (${e.width * n} B)`)])], (v) => set({ bufferPages: v }))),
  b.begin !== undefined && h('p', { style: 'margin:10px 0 0' }, checkField(L(`${b.type === 'spi' ? 'SPI' : 'Wire'} もここで開始する（ほかの機器のために自分で開始しているなら切る）`, `Start ${b.type === 'spi' ? 'SPI' : 'Wire'} here (turn off if the sketch already does, for something else)`), 'bus-begin', b.begin, (v) => setBus({ begin: v }))),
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

// ---- fonts and images ------------------------------------------------------

const bundled = (() => {
  const families = new Map();
  for (const e of fontTool.fontCatalog) {
    // The size is the number at the end, before any style: efontJA_16_b, FreeSans9pt7b.
    const m = /^(.*?)_?(\d+)(pt7b|_bi|_b|_i)?$/.exec(e.name);
    const style = { _b: ' Bold', _i: ' Italic', _bi: ' Bold Italic' }[m?.[3]] ?? '';
    const family = (m && /^(lgfxJapan|efont|Free|DejaVu|Orbitron|Roboto)/.test(e.name) ? m[1] : L('その他', 'Others')) + style;
    if (!families.has(family)) families.set(family, []);
    families.get(family).push(e);
  }
  return families;
});
const adding = { kind: 'bundled', family: 'lgfxJapanGothic', name: 'lgfxJapanGothic_16', google: 'Noto Sans JP', weight: 400, em: 16 };
let catalogue = null;

const SETS = () => [['digits', L('数字', 'Digits')], ['ascii', L('英数字と記号', 'ASCII')], ['hiragana', L('ひらがな', 'Hiragana')], ['katakana', L('カタカナ', 'Katakana')],
  ['jaPunct', L('、。「」など', 'Japanese punctuation')], ['symUnits', L('単位の記号', 'Units')], ['symArrows', L('矢印', 'Arrows')], ['latinExt', L('欧文の拡張', 'Latin extended')],
  ['hanJa1', L('JIS 第一水準の漢字', 'Kanji, JIS level 1')]].filter(([id]) => fontTool.ALL_SET_IDS.includes(id));

const addFont = attempt(async () => {
  let source;
  let attribution = {};
  if (adding.kind === 'bundled') source = { kind: 'bundled', name: adding.name };
  else if (adding.kind === 'google') source = { kind: 'google', name: adding.google, weight: adding.weight, em: adding.em, threshold: 128 };
  else {
    const file = await pickFile('.ttf,.otf,.woff,.woff2');
    if (!file) return;
    attribution = { typeface: file.name, origin: file.name, sourceHash: await addFontFile(file) };
    source = { kind: 'file', name: file.name, em: adding.em, threshold: 128 };
  }
  app.edit((p) => {
    const id = makeName(p.fonts.length ? 'font' : 'body', 'font', p.fonts.map((f) => f.id));
    p.fonts.push({ id, source, sets: p.screens.length ? [] : ['ascii'], chars: '', attribution, missing: [], data: null });
    for (const s of p.screens) for (const it of s.items) if ('font' in it && !it.font) it.font = id;
  });
});

function fontCard(f, i) {
  const c = app.ctx.fonts.get(f.id);
  const change = (patch) => app.edit((p) => { Object.assign(p.fonts[i], patch); });
  // Another source or size makes every glyph again.
  const again = (patch) => change({ source: { ...f.source, ...patch }, data: null, missing: [] });
  const strip = h('div', { class: 'strip' });
  if (c) {
    const sample = String.fromCharCode(...c.needed.filter((x) => c.glyph(x)).slice(0, 120));
    const s = new Surface(Math.min(4000, Math.max(1, textWidth(c, sample, 1))), c.lineHeight);
    s.drawText(c, sample, 0, 0, 1, 0xffff);
    const k = c.lineHeight < 28 ? 2 : 1;
    const canvas = paint(h('canvas'), s);
    canvas.style.width = `${s.width * k}px`;
    strip.append(canvas);
  }
  const lost = f.source.kind === 'file' && !canBuild(f);
  return h('section', { class: 'card' },
    h('div', { class: 'row' }, h('h3', {}, `fonts::${f.id}`), h('span', { class: 'dim' }, `${f.source.name}${f.source.em ? ` ${f.source.em}px` : ''}`), h('span', { class: 'grow' }),
      h('strong', {}, c ? L(`${c.count} 文字・${c.bytes.toLocaleString()} B・高さ ${c.lineHeight}`, `${c.count} glyphs · ${c.bytes.toLocaleString()} B · ${c.lineHeight} high`) : L('まだ空です', 'empty')),
      button(L('削除', 'Delete'), () => app.edit((p) => { p.fonts.splice(i, 1); for (const s of p.screens) for (const it of s.items) if (it.font === f.id) it.font = p.fonts[0]?.id ?? null; }))),
    strip,
    h('div', { class: 'fields', style: 'margin-top:10px' },
      textField(L('名前', 'Name'), `f${i}-id`, f.id, (v) => app.edit((p) => {
        const id = makeName(v, 'font', p.fonts.filter((x, k) => k !== i).map((x) => x.id));
        for (const s of p.screens) for (const it of s.items) if (it.font === f.id) it.font = id;
        p.fonts[i].id = id;
      })),
      f.source.kind === 'bundled' ? selectField(L('大きさ', 'Size'), `f${i}-size`, f.source.name, ([...bundled().values()].find((l) => l.some((e) => e.name === f.source.name)) ?? []).map((e) => [e.name, `${e.name}（${e.lineHeight}）`]), (v) => again({ name: v }))
        : [numField(L('大きさ（px）', 'Size (px)'), `f${i}-em`, f.source.em, (v) => again({ em: v }), { min: 6, max: 200 }),
          numField(L('太さの調整（1〜255、小さいほど太い）', 'Threshold (1–255, lower is bolder)'), `f${i}-th`, f.source.threshold, (v) => again({ threshold: v }), { min: 1, max: 255 })],
      f.source.kind === 'google' && numField(L('ウェイト', 'Weight'), `f${i}-w`, f.source.weight, (v) => again({ weight: v }), { min: 100, max: 900, step: 100 }),
      textField(L('直接描画でも使う文字（画面で使う字は自動で入る）', 'Characters for your own drawing (those on the screens go in by themselves)'), `f${i}-chars`, f.chars, (v) => change({ chars: [...new Set(v)].join('') }), { class: 'wide', rows: '2' }),
      h('div', { class: 'row wide' }, SETS().map(([id, label]) => checkField(label, `f${i}-${id}`, f.sets.includes(id), (on) => change({ sets: on ? [...f.sets, id] : f.sets.filter((x) => x !== id) }))))),
    lost && h('p', { class: 'warn', style: 'margin-top:8px' }, L('入っている文字はそのまま使えます。文字を増やすときや大きさを変えるときは、元のファイルが要ります。 ', 'The glyphs already here keep working. To add some or change the size, the original file is needed. '),
      button(L('ファイルを選ぶ', 'Choose the file'), attempt(async () => {
        const file = await pickFile('.ttf,.otf,.woff,.woff2');
        if (!file) return;
        const sourceHash = await addFontFile(file);
        app.edit((p) => { const x = p.fonts[i]; if (sourceHash !== x.attribution.sourceHash) { x.data = null; x.missing = []; } x.attribution = { ...x.attribution, typeface: file.name, origin: file.name, sourceHash }; x.source.name = file.name; });
      }))),
    f.attribution.license ? h('p', { class: 'dim', style: 'margin:8px 0 0' }, L(`ライセンス: ${f.attribution.license}（ヘッダにも書かれます）`, `Licence: ${f.attribution.license} (also written in the header)`))
      : f.source.kind === 'file' && h('p', { class: 'warn', style: 'margin:8px 0 0' }, L('このフォントを製品やファイルに埋め込んで配ってよいか、ライセンスを確かめてください。', 'Check that this font’s licence lets you embed it and pass it on.')));
}

const addImage = attempt(async () => {
  const file = await pickFile('image/*');
  if (!file) return;
  const image = await readImage(file);
  const { width: W, height: H } = surfaceOf(store.project);
  const id = makeName(file.name.replace(/\.[^.]*$/, ''), 'image', store.project.images.map((m) => m.id));
  keepOriginal(id, image);
  const k = Math.min(1, W / image.width, H / image.height);
  const made = await resized(id, Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)));
  app.edit((p) => { p.images.push({ id, name: file.name, dither: 'none', threshold: 128, invert: false, ...made }); });
});

function imageCard(m, i) {
  const c = app.ctx.images.get(m.id);
  const { mono } = surfaceOf(store.project);
  const change = (patch) => app.edit((p) => { Object.assign(p.images[i], patch); });
  const resize = attempt(async (w, h2) => change(await resized(m.id, w, h2)));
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
      hasOriginal(m.id) && [numField(L('幅（縦横比は保つ）', 'Width (keeps the shape)'), `m${i}-w`, m.width, (v) => resize(v, Math.max(1, Math.round(v * m.height / m.width))), { min: 1, max: 1024 })],
      mono && [selectField(L('白黒にする方法', 'To black and white'), `m${i}-d`, m.dither, [['none', L('境目で分ける', 'Threshold')], ['floyd-steinberg', L('誤差拡散', 'Error diffusion')], ['bayer4', L('網点', 'Ordered')]], (v) => change({ dither: v })),
        numField(L('境目（1〜255）', 'Threshold (1–255)'), `m${i}-t`, m.threshold, (v) => change({ threshold: v }), { min: 1, max: 255 }), checkField(L('白黒を逆にする', 'Invert'), `m${i}-i`, m.invert, (v) => change({ invert: v }))]),
    !hasOriginal(m.id) && h('p', { class: 'dim', style: 'margin:0' }, L('大きさを変えるときは、元の画像を追加し直します。', 'To change the size, add the original picture again.')));
}

function assetsView() {
  if (adding.kind === 'google' && !catalogue) {
    catalogue = [];
    googleFonts().then((l) => { catalogue = l; render(); }, () => say(L('Google Fonts の一覧を読めませんでした', 'Could not read the Google Fonts list')));
  }
  const families = bundled();
  const redraw = (patch) => { Object.assign(adding, patch); render(); };
  const family = families.has(adding.family) ? adding.family : [...families.keys()][0];
  return h('div', { class: 'page' },
    h('section', { class: 'card' }, h('h2', {}, L('フォントを追加', 'Add a font')),
      h('p', { class: 'dim' }, L('使う文字だけがプロジェクトに入ります。小さな画面には、くっきり出るビットマップのフォントが向いています。', 'Only the characters in use go into the project. On small screens the bitmap fonts look sharpest.')),
      h('div', { class: 'fields' },
        selectField(L('種類', 'From'), 'add-kind', adding.kind, [['bundled', L('ビットマップ', 'Bitmap fonts')], ['google', 'Google Fonts'], ['file', L('手元のファイル', 'A file of mine')]], (v) => redraw({ kind: v })),
        adding.kind === 'bundled' && [selectField(L('書体', 'Typeface'), 'add-family', family, [...families.keys()].map((x) => [x, x]), (v) => redraw({ family: v, name: (families.get(v).find((e) => e.lineHeight >= 16) ?? families.get(v)[0]).name })),
          selectField(L('大きさ', 'Size'), 'add-name', adding.name, families.get(family).map((e) => [e.name, `${e.name}（${e.lineHeight}）`]), (v) => redraw({ name: v }))],
        adding.kind === 'google' && [selectField(L('書体', 'Typeface'), 'add-google', adding.google, (catalogue ?? []).map((e) => [e.family, e.family]), (v) => redraw({ google: v })),
          numField(L('ウェイト', 'Weight'), 'add-weight', adding.weight, (v) => redraw({ weight: v }), { min: 100, max: 900, step: 100 })],
        adding.kind !== 'bundled' && numField(L('大きさ（px）', 'Size (px)'), 'add-em', adding.em, (v) => redraw({ em: v }), { min: 6, max: 200 }),
        button(L('追加', 'Add'), addFont, { class: 'primary' }))),
    store.project.fonts.map(fontCard),
    h('section', { class: 'card' }, h('h2', {}, L('画像を追加', 'Add a picture')),
      h('p', { class: 'dim' }, L('画面に収まる大きさに縮めて入れます。透明な所は描かれません。', 'It is shrunk to fit the screen. Transparent parts are not drawn.')), button(L('画像を選ぶ', 'Choose a picture'), addImage, { class: 'primary' })),
    store.project.images.map(imageCard));
}

// ---- the code --------------------------------------------------------------

/** Long tables of numbers say nothing to a reader; fold them on the page only. */
const folded = (text) => text.replace(/(= \{\n)((?: {2}(?:0x[0-9a-fA-F]+,? ?|\{ \d+, \d+, \d+ \},?)+\n){4,})/g, (_, a, b) => `${a}  … ${b.split('\n').length - 1} ${L('行', 'lines')}\n`);

function codeView() {
  const n = store.project.name;
  const header = generate(store.project, app.ctx);
  const sketch = exampleSketch(store.project, app.ctx);
  const copy = (text) => attempt(async () => { await navigator.clipboard.writeText(text); say(L('コピーしました', 'Copied')); });
  const warns = warnings();
  return h('div', { class: 'page' },
    warns.length > 0 && h('section', { class: 'card' }, h('h2', {}, L('確かめてください', 'Worth checking')), h('ul', { class: 'warns' }, warns.map((w) => h('li', {}, w)))),
    h('section', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:8px' }, h('h2', {}, `${n}.h`), h('span', { class: 'grow' }), button(L('コピー', 'Copy'), copy(header)), button(L('ダウンロード', 'Download'), exportHeader, { class: 'primary' })),
      h('p', { class: 'dim' }, L('スケッチのフォルダに置きます。長い数値の表は、ここでは省いて表示しています。', 'Put it in the sketch folder. Long tables of numbers are folded here.')), h('pre', {}, folded(header))),
    h('section', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:8px' }, h('h2', {}, L('スケッチの例', 'Example sketch')), h('span', { class: 'grow' }), button(L('コピー', 'Copy'), copy(sketch))), h('pre', {}, sketch)));
}

function warnings() {
  const at = (w) => `${w.screen} / ${w.name}`;
  return check(store.project, app.ctx).map((w) => ({
    pin: () => L(`ピン ${w.pin} を 2 か所で使っています（${w.a} と ${w.b}）`, `Pin ${w.pin} is used twice (${w.a} and ${w.b})`),
    fontUnused: () => L(`フォント ${w.font} には文字がありません。使う文字を選ぶまで、ヘッダには出ません`, `Font ${w.font} has no characters; it stays out of the header until you choose some`),
    glyphs: () => L(`フォント ${w.font} に無い文字があります（${w.count} 文字）: ${w.chars}`, `Font ${w.font} lacks ${w.count} character(s): ${w.chars}`),
    noFont: () => L(`${at(w)}: フォントがありません`, `${at(w)}: no font`),
    noImage: () => L(`${at(w)}: 画像がありません`, `${at(w)}: no picture`),
    offScreen: () => L(`${at(w)}: 画面からはみ出しています`, `${at(w)}: reaches off the screen`),
    overflow: () => L(`${at(w)}: 例の値が枠より長いです（${w.need} / ${w.have} px）`, `${at(w)}: the example is wider than its box (${w.need} / ${w.have} px)`),
  }[w.code]()));
}

// ---- the frame around the tabs ---------------------------------------------

const TABS = { panel: [() => L('パネル', 'Panel'), panelView], assets: [() => L('フォントと画像', 'Fonts and images'), assetsView],
  screens: [() => L('画面', 'Screens'), () => editorView(app)], code: [() => L('コード', 'Code'), codeView] };

function renderTop() {
  const p = store.project;
  document.getElementById('top').replaceChildren(
    h('h1', {}, 'TinyGFXBuilder'),
    h('input', { class: 'name', 'data-k': 'name', 'aria-label': L('プロジェクトの名前', 'Project name'), value: p.name, onchange: (e) => app.edit((q) => { q.name = makeName(e.target.value, 'MyDisplay'); }) }),
    h('nav', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([id, [label]]) => h('button', { type: 'button', role: 'tab', 'data-k': `tab-${id}`, 'aria-selected': String(id === tab), onclick: () => { tab = id; render(); } }, label()))),
    h('span', { class: 'grow' }),
    button('↶', () => store.undo(), { title: L('元に戻す', 'Undo'), disabled: !store.past.length, 'data-k': 'undo' }), button('↷', () => store.redo(), { title: L('やり直す', 'Redo'), disabled: !store.future.length, 'data-k': 'redo' }),
    button(L('新規', 'New'), () => { store.replace(newProject()); tab = 'panel'; render(); }), button(L('開く', 'Open'), openFile),
    h('select', { 'aria-label': L('見本を開く', 'Open an example'), onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) openSample(v); } },
      h('option', { value: '' }, L('見本', 'Examples')), [['MinimalDisplay', L('初期化とフォントだけ', 'Setup and a font only')], ['ColorDisplay', L('カラー', 'Colour')], ['MonoDisplay', L('モノクロ', 'Monochrome')]].map(([v, t]) => h('option', { value: v }, t))),
    button(L('保存', 'Save'), save), button(`${p.name}.h`, exportHeader, { class: 'primary', title: L('ヘッダをダウンロード', 'Download the header') }),
    h('select', { 'aria-label': 'Language', onchange: (e) => { setLang(e.target.value); render(); } }, [['ja', '日本語'], ['en', 'English']].map(([v, t]) => h('option', { value: v, selected: v === lang }, t))));
}

function renderStatus() {
  const sum = (m) => [...m.values()].reduce((a, x) => a + x.bytes, 0);
  const n = warnings().length;
  document.getElementById('status').replaceChildren(
    L(`フォント ${sum(app.ctx.fonts).toLocaleString()} B・画像 ${sum(app.ctx.images).toLocaleString()} B`, `Fonts ${sum(app.ctx.fonts).toLocaleString()} B · Images ${sum(app.ctx.images).toLocaleString()} B`),
    n ? h('span', { class: 'warn' }, L(`　⚠ ${n} 件（「コード」に表示）`, `  ⚠ ${n} (see Code)`)) : '', message ? `　${message}` : '');
}

let pending = false;
/** Redraw soon - after the browser has moved the focus the change came from. */
function render() {
  if (pending) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    const k = document.activeElement?.getAttribute?.('data-k');
    const view = document.getElementById('view');
    const scroll = [view.scrollTop, ...[...view.querySelectorAll('aside, .scroll')].map((e) => [e.scrollTop, e.scrollLeft])];
    renderTop();
    view.replaceChildren(TABS[tab][1]());
    renderStatus();
    view.scrollTop = scroll.shift();
    [...view.querySelectorAll('aside, .scroll')].forEach((e, i) => { if (scroll[i]) [e.scrollTop, e.scrollLeft] = scroll[i]; });
    if (k) document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
  });
}

addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'checkbox';
  const k = e.key.toLowerCase();
  if (k === 's') { document.activeElement?.blur?.(); save(); }
  else if (typing) return;
  else if (k === 'z') { if (e.shiftKey) store.redo(); else store.undo(); }
  else if (k === 'y') store.redo();
  else return;
  e.preventDefault();
});
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', attempt(async (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files[0];
  if (f?.name.endsWith('.json')) open(await f.text());
}));

setLang(lang);
await store.restore();
await refresh();
