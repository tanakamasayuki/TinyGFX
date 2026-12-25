// The "Fonts" tab: what is in the project on the left; on the right either
// what to add - ready-made choices, or a typeface from the catalogue - or the
// settings of the selected font. Changes apply at once: there is no dialog to
// confirm, and undo takes any of them back.
import { calledIn } from './sketch.js';
import { codesOf, makeName, neededCodes, rangesOf } from './model.js';
import { Surface, textWidth } from './raster.js';
import { addFontFile, canBuild, googleFonts, previewFont, tools } from './sources.js';
import { L, button, checkField, fold, guide, h, numField, paint, pickFile, selectField, textField } from './ui.js';

const { fontTool } = tools;
const ui = { font: 0, adding: false, query: '', kind: 'all', samples: new Map(), scope: '' };
const FONT_FILES = '.ttf,.otf,.woff,.woff2';

// ---- the typefaces ---------------------------------------------------------

const SCRIPTS = () => [['japanese', L('日本語', 'Japanese')], ['latin', L('欧文', 'Latin')], ['display', L('見出し・時計', 'Display, clocks')],
  ['cjk', L('中国語・韓国語', 'Chinese, Korean')], ['symbol', L('記号', 'Symbols')]];
const CARD_TEXT = { japanese: 'あア漢字 12:34', latin: 'Aa Bb 25.6°', display: 'Aa 12:34', cjk: '漢字 12', symbol: '← ▲ ℃ ☀' };

// The nearest weight a family has; the lighter of two as near, as the font tool does.
const nearest = (weights, w) => weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));

let catalogue = null;
export const typefaces = (app) => { loadCatalogue(app); return catalogue; };
function loadCatalogue(app) {
  if (catalogue) return;
  catalogue = [];
  googleFonts().then((l) => {
    catalogue = l;
    // The catalogue shows the real typefaces: only the few characters on the
    // cards are fetched, a request per script.
    const extra = PRESETS().map((p) => p.sample).join('');
    for (const [script] of SCRIPTS()) {
      const text = [...new Set(CARD_TEXT[script] + (script === 'symbol' ? '' : extra))].join('');
      document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?'
        + l.filter((f) => f.script === script).map((f) => `family=${encodeURIComponent(f.family)}`).join('&')
        + `&text=${encodeURIComponent(text)}&display=swap` }));
    }
    app.render();
  }, () => app.say(L('Google Fonts の一覧を読めませんでした', 'Could not read the Google Fonts list')));
}

const typefaceCard = (family, text, name, note, onclick, on = false) => h('button', { type: 'button', class: 'face', 'aria-pressed': String(on), onclick },
  h('span', { class: 'sample', style: `font-family:"${family}",system-ui` }, text), h('span', { class: 'name' }, name), h('span', { class: 'dim' }, note));

function catalogueView(app, selected, pick) {
  loadCatalogue(app);
  const kinds = [['all', L('すべて', 'All')], ...SCRIPTS(), ['pixel', L('ドット絵風', 'Pixel style')], ['mono', L('等幅', 'Fixed width')]];
  const q = ui.query.trim().toLowerCase();
  const shown = catalogue.filter((f) => (ui.kind === 'all' || f.script === ui.kind || (ui.kind === 'pixel' && f.pixel) || (ui.kind === 'mono' && f.mono))
    && `${f.family} ${f.by}`.toLowerCase().includes(q));
  return [
    h('div', { class: 'row chips' }, kinds.map(([id, label]) => button(label, () => { ui.kind = id; app.render(); }, { class: 'chip', 'aria-pressed': String(ui.kind === id) })),
      h('input', { type: 'search', 'data-k': 'face-query', value: ui.query, placeholder: L('書体名・作者で探す', 'Typeface or author'), 'aria-label': L('書体を名前で探す', 'Search typefaces by name'),
        oninput: (e) => { ui.query = e.target.value; app.render(); } })),
    SCRIPTS().map(([script, label]) => {
      const list = shown.filter((f) => f.script === script);
      return list.length > 0 && [h('h4', {}, label), h('div', { class: 'faces' }, list.map((f) => typefaceCard(f.family, CARD_TEXT[script], f.family,
        [f.pixel && L('ドット絵風', 'pixel'), f.mono && L('等幅', 'fixed'), f.license.id].filter(Boolean).join('・'), () => pick(f.family), f.family === selected)))];
    }),
    catalogue.length > 0 && !shown.length && h('p', { class: 'dim' }, L('見つかりません。', 'None found.')),
  ];
}

// ---- the characters --------------------------------------------------------

const SET_NAMES = () => ({
  digits: L('数字', 'Digits'), ascii: L('英数字と記号', 'ASCII'), latinExt: L('欧文の記号とアクセント', 'Latin accents and signs'), greek: L('ギリシャ文字', 'Greek'), cyrillic: L('キリル文字', 'Cyrillic'),
  hiragana: L('ひらがな', 'Hiragana'), katakana: L('カタカナ', 'Katakana'), katakanaHalf: L('半角カナ', 'Half-width katakana'), jaPunct: L('、。「」など', 'Japanese punctuation'),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`hanJaG${n}`, L('小{0}まで', 'Grade {0}', n)])),
  hanJa1: L('常用漢字', 'Jōyō'), hanJa2: L('＋人名用', '+ Jinmeiyō'), hanJa3: L('＋JIS 第 1 水準', '+ JIS level 1'), hanJa4: L('＋JIS 第 2 水準', '+ JIS level 2'),
  hanCn1: L('GB 2312 一級', 'GB 2312 level 1'), hanCn2: L('＋二級', '+ level 2'), hanTw1: L('Big5 常用', 'Big5 common'), hanTw2: L('＋次常用', '+ less common'),
  hanKo1: L('教育用漢字', 'Educational hanja'), hanKo2: '+ KS X 1001', hanAll: L('漢字すべて', 'All ideographs'), hangulKs: L('KS X 1001 常用', 'KS X 1001'), hangulAll: L('全音節', 'All syllables'),
  symUnits: L('単位（℃ など）', 'Units (℃ …)'), symMath: L('数学', 'Maths'), symArrows: L('矢印', 'Arrows'), symShapes: L('図形', 'Shapes'), symCurrency: L('通貨', 'Currency'),
  symEnclosed: L('丸数字など', 'Enclosed numbers'), symMisc: L('その他の記号', 'Other symbols') });
const AXIS_NAMES = () => ({ latin: L('欧文', 'Latin and European'), kana: L('かな', 'Kana'), han: L('漢字', 'Kanji and hanzi'), hangul: L('ハングル', 'Hangul'), symbols: L('記号', 'Symbols') });
const LANG_NAMES = () => ({ ja: L('日本語', 'Japanese'), cn: L('中国語（簡体）', 'Chinese (simplified)'), tw: L('中国語（繁体）', 'Chinese (traditional)'), ko: L('韓国語', 'Korean'), all: L('全部', 'Everything'), hangul: L('音節', 'Syllables') });
const TEMPLATE_NAMES = () => ({ clock: L('時計', 'Clock'), clockJa: L('日付と時計', 'Date and clock (Japanese)'), sensor: L('センサーの値', 'Sensor values'), latinUi: L('英数字の画面', 'Latin UI'),
  japaneseUi: L('日本語の画面', 'Japanese UI'), japaneseFull: L('日本語（多め）', 'Japanese, full'), chineseUi: L('中国語（簡体）', 'Chinese (simplified)'), chineseTwUi: L('中国語（繁体）', 'Chinese (traditional)'),
  koreanUi: L('韓国語', 'Korean'), multilingual: L('多言語', 'Multilingual') });

function charactersView(app, f, change) {
  const names = SET_NAMES();
  // What the texts and values on the screens bring in, whatever is chosen here.
  const placed = neededCodes({ ...app.project, fonts: [{ ...f, sets: [], chars: '', ranges: '' }] }, f.id, fontTool.resolveCharset);
  const has = new Set(placed);
  const within = (id) => !f.sets.includes(id) && fontTool.countOf(id) > 0 && fontTool.countOf(id) <= has.size && fontTool.resolveCharset({ sets: [id], customRanges: '' }).every((c) => has.has(c));
  const count = (id) => h('small', { class: 'dim' }, ` ${fontTool.countOf(id).toLocaleString()}`, within(id) && h('span', { class: 'state', 'data-k': `placed-${id}` }, ` ✓ ${L('画面から入っています', 'in, from the screens')}`));
  const toggle = (id, on) => change({ sets: fontTool.toggleSet(f.sets, id, on) });
  const chip = (label, on, onclick, o = {}) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), onclick, ...o }, label);
  const same = (t) => t.text === f.chars && t.sets.length === f.sets.length && t.sets.every((s) => f.sets.includes(s));
  return [
    h('div', { class: 'note' }, h('p', {}, h('strong', {}, L('画面から自動で入る文字', 'From the screens, by themselves')), h('span', { class: 'dim' }, ` ${placed.length.toLocaleString()}`)),
      placed.length ? [h('p', { class: 'mono', 'data-k': 'font-placed' }, String.fromCharCode(...placed.slice(0, 300)), placed.length > 300 && ' …'),
        h('p', { class: 'dim' }, L('置いた文字と、「値の文字」の「使う文字」です。例に出ていない数字も入ります。', 'The texts you placed, and all the characters a "Value" may show - also those not in its example.'))]
        : h('p', { class: 'dim' }, L('このフォントは、まだ画面で使っていません。', 'No screen uses this font yet.'))),
    h('h3', { style: 'margin:12px 0 6px' }, L('ほかに足す文字', 'Characters to add')),
    h('div', { class: 'row chips' }, h('span', { class: 'dim' }, L('用途', 'For')),
      fontTool.TEMPLATES.map((t) => chip(TEMPLATE_NAMES()[t.id] ?? t.id, same(t), () => { ui.samples.set(f.id, t.sample); change({ sets: [...t.sets], chars: t.text, ranges: '' }); },
        { title: L('今の選択を置き換えます', 'Replaces the current choice') })),
      chip(L('画面で使う字だけ', 'Only what the screens use'), !f.sets.length && !f.chars && !f.ranges, () => change({ sets: [], chars: '', ranges: '' }))),
    fontTool.AXES.map((axis) => h('div', { class: 'axis' }, h('h4', {}, AXIS_NAMES()[axis.id]), axis.kind === 'multi'
      ? h('div', { class: 'row' }, axis.sets.map((id) => checkField([names[id], count(id)], `set-${id}`, f.sets.includes(id), (on) => toggle(id, on))))
      : axis.languages.map((l) => h('div', { class: 'row chips' }, axis.languages.length > 1 && h('span', { class: 'lang dim' }, LANG_NAMES()[l.id]),
        chip(L('なし', 'None'), !l.tiers.some((id) => f.sets.includes(id)), () => change({ sets: f.sets.filter((s) => !l.tiers.includes(s)) })),
        l.tiers.map((id) => chip([names[id], count(id)], f.sets.includes(id), () => toggle(id, true))))))),
    h('div', { class: 'fields', style: 'margin-top:8px' },
      textField(L('ほかに使う文字（文章を貼り付けてもよい）', 'Other characters (you can paste whole sentences)'), 'font-chars', f.chars, (v) => change({ chars: [...new Set(v.replace(/[\r\n\t]/g, ''))].join('') }), { class: 'wide', rows: '2' }),
      textField(L('コードの範囲（例: 2190-21FF, 2603）', 'Code ranges (e.g. 2190-21FF, 2603)'), 'font-ranges', f.ranges, (v) => change({ ranges: rangesOf(v) }), { class: 'wide' })),
  ];
}

// ---- adding ----------------------------------------------------------------

const countIn = (p) => new Set([...fontTool.resolveCharset({ sets: p.sets, customRanges: '' }), ...codesOf(p.chars ?? '')]).size;

/** Good starting points: a typeface at a size it looks right at, with the characters for the job. */
const PRESETS = () => [
  { id: 'body', name: L('小さな日本語', 'Small Japanese'), family: 'DotGothic16', em: 16, sets: ['ascii', 'hiragana', 'katakana', 'jaPunct', 'symUnits'], sample: '室温 25.6℃' },
  { id: 'body', name: L('日本語の画面', 'Japanese screen'), family: 'Noto Sans JP', em: 20, weight: 500, sets: ['ascii', 'hiragana', 'katakana', 'jaPunct', 'symUnits', 'hanJa1'], sample: '今日の天気 晴れ' },
  { id: 'value', name: L('センサーの大きな値', 'Large sensor values'), family: 'Roboto', em: 48, weight: 500, sets: ['digits'], chars: ':./%+- °C', sample: '25.6%' },
  { id: 'clock', name: L('時計', 'Clock'), family: 'Orbitron', em: 40, weight: 700, sets: ['digits'], chars: ':./- ', sample: '12:34' },
  { id: 'date', name: L('日付と時計', 'Date and clock (Japanese)'), family: 'M PLUS 1 Code', em: 28, weight: 500, sets: ['digits'], chars: ':./- 年月日時分秒曜月火水木金土日午前後', sample: '3月5日 12:34' },
  { id: 'label', name: L('英数字の画面', 'Latin screen'), family: 'Inter', em: 20, weight: 500, sets: ['ascii'], chars: '°', sample: 'Hello, 100%' },
  { id: 'euro', name: L('ヨーロッパの言語の画面', 'European screen'), family: 'Noto Sans', em: 20, weight: 500, sets: ['ascii', 'latinExt'], sample: 'Größe, été' },
  { id: 'body', name: L('中国語の画面（簡体）', 'Chinese screen (simplified)'), family: 'Noto Sans SC', em: 20, weight: 500, sets: ['ascii', 'hanCn1'], chars: '℃°，。', sample: '室温 25.6℃ 设置' },
  { id: 'body', name: L('中国語の画面（繁体）', 'Chinese screen (traditional)'), family: 'Noto Sans TC', em: 20, weight: 500, sets: ['ascii', 'hanTw1'], chars: '℃°，。', fallback: 'auto', sample: '室溫 25.6℃ 設定' },
  { id: 'body', name: L('韓国語の画面', 'Korean screen'), family: 'Noto Sans KR', em: 20, weight: 500, sets: ['ascii', 'hangulKs'], chars: '℃°', sample: '실내 온도 25.6℃' },
  { id: 'small', name: L('とても小さな英数字', 'Tiny Latin'), family: 'Silkscreen', em: 8, sets: ['ascii'], sample: 'BATT 100%' },
  { id: 'retro', name: L('レトロな端末風', 'Retro terminal'), family: 'VT323', em: 32, sets: ['ascii'], sample: 'READY> 12:34' },
];

function addView(app) {
  const add = (o, attribution = {}) => {
    app.edit((p) => {
      const id = makeName(o.id ?? (p.fonts.length ? 'font' : 'body'), 'font', p.fonts.map((f) => f.id));
      p.fonts.push({ id, source: { kind: o.kind ?? 'google', name: o.family, em: o.em ?? 16, threshold: 128, weight: o.weight ?? 400, fallback: o.fallback ?? '' },
        sets: o.sets ?? (p.screens.length ? [] : ['ascii']), chars: o.chars ?? '', ranges: '', attribution, missing: [], data: null });
      for (const s of p.screens) for (const it of s.items) if ('font' in it && !it.font) it.font = id;
      if (o.sample) ui.samples.set(id, o.sample);
      ui.font = p.fonts.length - 1;
      Object.assign(ui, { adding: false, query: '', kind: 'all' });
    });
    document.getElementById('view').scrollTop = 0;
  };
  return [
    h('section', { class: 'card' }, h('h2', {}, L('用途から選ぶ', 'Pick by purpose')),
      h('p', { class: 'dim' }, L('書体、大きさ、使う文字をまとめて決めます。あとから全部変えられます。', 'Sets the typeface, the size and the characters. Everything can be changed later.')),
      h('div', { class: 'faces' }, PRESETS().map((p) => typefaceCard(p.family, p.sample, p.name, [`${p.family} ${p.em}px `, h('span', { style: 'white-space:nowrap' }, L('{0} 文字', '{0} characters', countIn(p).toLocaleString()))], () => add(p))))),
    h('section', { class: 'card' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, L('書体から選ぶ', 'Pick a typeface')),
      button(L('手元のファイルを使う…', 'Use a file of mine…'), app.attempt(async () => {
        const file = await pickFile(FONT_FILES);
        if (file) add({ kind: 'file', family: file.name }, { typeface: file.name, origin: file.name, sourceHash: await addFontFile(file) });
      }))),
    catalogueView(app, null, (family) => add({ family }))),
  ];
}

/** The characters in the font, or those of one set; struck through when the font lacks them. */
function charmap(app, f, needed, absent) {
  const none = new Set(absent);
  const have = new Set(needed);
  const names = SET_NAMES();
  const shown = (ui.scope ? fontTool.resolveCharset({ sets: [ui.scope], customRanges: '' }) : needed).slice(0, 21000);
  const out = [];
  for (const c of shown) {  // runs, not a span per character: there can be twenty thousand
    const kind = none.has(c) ? 'gone' : have.has(c) ? '' : 'out';
    if (out.at(-1)?.kind !== kind) out.push({ kind, text: '' });
    out.at(-1).text += String.fromCodePoint(c);
  }
  return [h('div', { class: 'fields', style: 'margin-top:8px' }, selectField(L('見る範囲', 'Show'), 'map-scope', ui.scope,
    [['', L('このフォントの文字', 'This font')], ...Object.entries(names).filter(([id]) => fontTool.countOf(id)).map(([id, n]) => [id, `${n} (${fontTool.countOf(id).toLocaleString()})`])], (v) => { ui.scope = v; app.render(); })),
  h('p', { class: 'dim', style: 'margin:6px 0 0' }, L('取り消し線は書体に無い文字、薄い字はまだ選んでいない文字です。', 'Struck through: not in the typeface. Faint: not chosen.')),
  h('p', { class: 'charmap' }, out.map((r) => (r.kind ? h('span', { class: r.kind }, r.text) : r.text)))];
}

// ---- one font --------------------------------------------------------------

const previews = { key: '', font: null };  // the last quick preview
function settingsView(app, f, i) {
  const c = app.ctx.fonts.get(f.id);
  const change = (patch) => app.edit((p) => { Object.assign(p.fonts[i], patch); });
  // Another typeface or size makes every glyph again.
  const again = (patch) => app.edit((p) => { Object.assign(p.fonts[i], { source: { ...f.source, ...patch }, data: null, missing: [] }); });
  const section = (id, title, body, note) => fold(id, [h('strong', {}, title), h('span', { class: 'dim' }, note)], body, { class: 'card' });

  // The preview: the font itself once it is made; until then, just its text.
  const needed = neededCodes(app.project, f.id, fontTool.resolveCharset);
  const all = new Set(needed);
  const kept = ui.samples.get(f.id);
  const tried = [kept, 'こんにちは 25.6℃', 'Hello 25.6', '12:34'].find((s) => s && codesOf(s).every((x) => all.has(x)));
  const sample = kept || tried || String.fromCharCode(...needed.slice(0, 24)) || 'Hello';
  const strip = h('div', { class: 'strip' });
  const show = (font) => {
    const s = new Surface(Math.min(2000, Math.max(1, textWidth(font, sample, 1))), font.lineHeight);
    s.drawText(font, sample, 0, 0, 1, 0xffff);
    const k = font.lineHeight <= 20 ? 3 : font.lineHeight <= 48 ? 2 : 1;
    const canvas = paint(h('canvas'), s);
    canvas.style.width = `${s.width * k}px`;
    strip.replaceChildren(canvas);
  };
  strip.style.minHeight = `${f.source.em * (f.source.em <= 18 ? 3 : 2) + 12}px`;
  if (c) show(c);
  else if (canBuild(f)) {
    const key = JSON.stringify([f.source, f.attribution.sourceHash, sample]);
    if (previews.key === key && previews.font) show(previews.font);
    else if (previews.key !== key) {
      Object.assign(previews, { key, font: null });
      app.previewing = previewFont(f, codesOf(sample)).then((font) => { if (previews.key === key && font) { previews.font = font; show(font); } }, (e) => console.warn(e));
    }
  }

  const face = catalogue?.find((x) => x.family === f.source.name);
  const weights = (f.source.italic && face?.italics.length ? face.italics : face?.weights) ?? [f.source.weight];
  const absent = c?.absent ?? app.ctx.empty.get(f.id)?.absent ?? [];
  const lost = f.source.kind === 'file' && !canBuild(f);
  const filled = f.attribution.fallbacks ?? [];
  const chars = String.fromCharCode(...absent.slice(0, 60));
  return [
    h('section', { class: 'card' },
      h('div', { class: 'row' }, h('h2', {}, calledIn('font', f.id)), h('span', { class: 'dim' }, `${f.source.name} ${f.source.em}px`), h('span', { class: 'grow' }),
        h('strong', { 'data-k': 'font-stats' }, c ? L('{0} 文字・{1} B・高さ {2}', '{0} glyphs · {1} B · {2} high', c.count.toLocaleString(), c.bytes.toLocaleString(), c.lineHeight) : app.ctx.empty.get(f.id)?.tooBig ? h('span', { class: 'warn' }, L('文字が大きすぎて出力できません。小さくしてください', 'Too large to export: use a smaller size')) : needed.length ? L('作成中…', 'making…') : L('まだ文字がありません', 'no characters yet')),
        button(L('削除', 'Delete'), () => app.edit((p) => { p.fonts.splice(i, 1); for (const s of p.screens) for (const it of s.items) if (it.font === f.id) it.font = p.fonts[0]?.id ?? null; }))),
      strip,
      h('div', { class: 'fields', style: 'margin-top:8px' },
        textField(L('プレビューの文字', 'Preview text'), 'font-sample', sample, (v) => { ui.samples.set(f.id, v); app.render(); }),
        textField(L('名前（コードでの名前）', 'Name (in the code)'), 'font-id', f.id, (v) => app.edit((p) => {
          const id = makeName(v, 'font', p.fonts.filter((x, k) => k !== i).map((x) => x.id));
          for (const s of p.screens) for (const it of s.items) if (it.font === f.id) it.font = id;
          ui.samples.set(id, ui.samples.get(f.id));
          p.fonts[i].id = id;
        })),
        numField(L('大きさ（px）', 'Size (px)'), 'font-em', f.source.em, (v) => again({ em: v }), { min: 6, max: 200 }),
        f.source.kind === 'google' && selectField(L('ウェイト', 'Weight'), 'font-weight', nearest(weights, f.source.weight), weights.map((w) => [w, `${w}${w === 400 ? ` (${L('標準', 'regular')})` : w === 700 ? ` (${L('太字', 'bold')})` : ''}`]), (v) => again({ weight: v })),
        checkField(L('斜体', 'Italic'), 'font-italic', f.source.italic, (v) => again({ italic: v || undefined })),
        h('label', { class: 'field' }, h('span', {}, L('濃さ {0}（右ほど太い）', 'Ink {0} (right is bolder)', 256 - f.source.threshold)),
          h('input', { type: 'range', 'data-k': 'font-ink', min: '1', max: '255', value: String(256 - f.source.threshold), onchange: (e) => again({ threshold: 256 - Number(e.target.value) }) }))),
      absent.length > 0 && c && h('div', { class: 'note' }, h('p', { class: c.lacking.length ? 'warn' : 'dim' }, L('{0} 文字がありません: {1}{2}', '{0} characters are missing: {1}{2}', absent.length.toLocaleString(), chars, absent.length > 60 ? ' …' : '')),
        h('p', { class: 'dim' }, L('この書体にはありません。ほかの書体で補えます。', 'The typeface lacks them. They can be filled in from another typeface.'))),
      c?.blank.length > 0 && h('div', { class: 'note' }, h('p', { class: 'warn' }, L('{0} 文字が細くて見えません: {1}', '{0} characters are too thin to show: {1}', c.blank.length.toLocaleString(), String.fromCharCode(...c.blank.slice(0, 60)))),
        h('p', { class: 'dim' }, L('「濃さ」を上げるか、太いウェイトか大きな文字にしてください。', 'Raise the ink, or use a heavier weight or a larger size.'))),
      (absent.length > 0 || f.source.fallback) && selectField(L('無い文字を補う書体', 'Fill in what is missing from'), 'font-fallback', f.source.fallback ?? '',
        [['', L('補わない', 'Nothing')], ['auto', L('自動（順に探す）', 'Automatic (tries each in turn)')], ...catalogue?.filter((x) => x.family !== f.source.name).map((x) => [x.family, x.family]) ?? []], (v) => again({ fallback: v })),
      filled.map((x) => h('p', { class: 'dim', style: 'margin:6px 0 0' }, L('{0} 文字を {1} から補いました（{2}）', '{0} characters come from {1} ({2})', x.filled, x.typeface, x.license))),
      lost && h('p', { class: 'warn', style: 'margin-top:8px' }, L('入っている文字はそのまま使えます。文字を増やすときや大きさを変えるときは、元のファイルが要ります。', 'The glyphs already here keep working. To add some or change the size, the original file is needed.'), ' ',
        button(L('ファイルを選ぶ', 'Choose the file'), () => useFile())),
      f.attribution.license ? h('p', { class: 'dim', style: 'margin:8px 0 0' }, L('ライセンス: {0}（スケッチにも書かれます）', 'Licence: {0} (also written in the sketch)', f.attribution.license))
        : f.source.kind === 'file' && h('p', { class: 'warn', style: 'margin:8px 0 0' }, L('このフォントを製品やファイルに埋め込んで配ってよいか、ライセンスを確かめてください。', 'Check that this font’s licence lets you embed it and pass it on.'))),
    h('section', { class: 'card' }, h('h2', {}, L('使う文字', 'Characters')),
      h('p', { class: 'dim' }, L('画面の分は自動で入るので、選ばなくてかまいません。スケッチから直接描く文字だけを足します。', 'Those on the screens need no choosing. Add only what the sketch draws on its own.')), charactersView(app, f, change)),
    section('font-map', L('収録文字の一覧', 'All the characters'), charmap(app, f, needed, absent), ` ${(needed.length - absent.length).toLocaleString()}`),
    section('font-face', L('書体を変える', 'Change the typeface'), [h('p', { style: 'margin-top:8px' }, button(L('手元のファイルを使う…', 'Use a file of mine…'), () => useFile())),
      catalogueView(app, f.source.name, (family) => app.edit((p) => { Object.assign(p.fonts[i], { source: { ...f.source, kind: 'google', name: family, weight: f.source.weight ?? 400 }, attribution: {}, data: null, missing: [] }); }))], ` ${f.source.name}`),
  ];

  function useFile() {
    return app.attempt(async () => {
      const file = await pickFile(FONT_FILES);
      if (!file) return;
      const sourceHash = await addFontFile(file);
      app.edit((p) => {
        const x = p.fonts[i];
        if (sourceHash !== x.attribution.sourceHash) { x.data = null; x.missing = []; }
        x.attribution = { typeface: file.name, origin: file.name, sourceHash, ...(x.data && x.attribution.fallbacks ? { fallbacks: x.attribution.fallbacks } : {}) };
        x.source = { ...x.source, kind: 'file', name: file.name };
      });
    })();
  }
}

export function fontsView(app) {
  const { fonts } = app.project;
  loadCatalogue(app);
  ui.font = Math.min(ui.font, fonts.length - 1);
  if (ui.font < 0) ui.font = 0;
  const adding = ui.adding || !fonts.length;
  return h('div', { class: 'wide-page' }, guide('fonts', L('使い方', 'How to'), L('文字を出すには、フォントが 1 つ以上要ります。', 'Showing text needs at least one font.'), [
    L('「用途から選ぶ」のカードを 1 つ押すのが早道です。書体も大きさも使う文字も決まります。', 'The quick way is a card under "Pick by purpose": it sets typeface, size and characters.'),
    L('大きさ、太さ、使う文字を直します。プレビューは、パネルに出るのと同じ画素です。', 'Adjust the size, the weight and the characters. The preview shows the very pixels of the panel.'),
    L('大きさ（B）を見ます。漢字をまとめて入れると大きくなるので、小さなマイコンでは使う字だけにします。', 'Watch the size in bytes. Whole sets of kanji are large; on a small microcontroller take only what you use.')]),
  h('div', { class: 'split' },
    h('aside', { class: 'card' }, h('h3', {}, L('フォント', 'Fonts')),
      h('ul', { class: 'list' }, fonts.map((f, i) => h('li', {}, h('button', { type: 'button', 'aria-current': !adding && i === ui.font ? 'true' : undefined, onclick: () => { ui.font = i; ui.adding = false; app.render(); } },
        f.id, h('small', {}, ` ${f.source.em}px ${app.ctx.fonts.has(f.id) ? `${app.ctx.fonts.get(f.id).bytes.toLocaleString()} B` : '…'}`))))),
      button(L('＋ フォントを追加', '＋ Add a font'), () => { ui.adding = true; app.render(); }, { class: adding ? '' : 'primary', disabled: adding })),
    h('div', { class: 'stack' }, adding ? addView(app) : settingsView(app, fonts[ui.font], ui.font))), app.next('images'));
}
export const resetFonts = () => { ui.font = 0; ui.adding = false; ui.samples.clear(); };
/** Show this font when the tab is opened. */
export const showFont = (i) => { ui.font = i; ui.adding = false; };
