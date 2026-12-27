// The page: tabs, files, and what connects them.
import { FILE_SUFFIX, cloneProject, makeName, neededCodes, newProject, normalize } from './model.js';
import { compile, compileFonts, compileImages } from './compile.js';
import { inFolder, makeFiles } from './sketch.js';
import { canWriteFolder, folderName, forgetFolder, saveFolder } from './folder.js';
import { zip } from './zip.js';
import { check } from './check.js';
import { Store } from './store.js';
import { fileBytes } from './files.js';
import { startView } from './start.js';
import { panelView, resetPanel } from './panel.js';
import { fontsView, resetFonts, showFont, typefaces } from './fonts.js';
import { addFiles, addImages, imagesView } from './images.js';
import { buildFont, canBuild, tools } from './sources.js';
import { makingCard } from './making.js';
import { aiView, editorView, resetChat, showItem } from './editor.js';
import { LANGUAGES } from './lang.js';
import { L, ask, button, canOverwrite, checkField, docLink, download, forgetPlaces, guide, h, lang, pickProject, placeOf, saveFile, setLang } from './ui.js';

const { fontTool } = tools;
const store = new Store(() => refresh());
const app = { get project() { return store.project; }, get sketchName() { return sketchName(); }, ctx: { fonts: new Map(), empty: new Map(), images: new Map() },
  edit: (f, key) => store.edit(f, key), render: () => render(), say: (t) => say(t), attempt: (w) => attempt(w), copy: (...a) => copy(...a),
  save: (...a) => write(...a), tryOut: (change) => tryOut(change), previewing: null, converting: false, busy: (text) => busy(text),
  problems: () => problems(), goTo: (w) => goTo(w),
  tell: (text) => { message = text; renderStatus(); }, go: (t) => go(t), next: (t) => next(t), openSample: (name) => openSample(name), };
const LAST_TAB = 'tinygfx-builder.tab';
let tab = 'start';
function go(to) {
  tab = to;
  try { localStorage.setItem(LAST_TAB, to); } catch { /* private mode */ }
  render();
  document.getElementById('view').scrollTop = 0;
}
let message = '';
let doing = '';
/** What the page is busy with, in plain sight on every tab. */
function renderBusy() {
  const text = doing || (app.converting ? L('画像を変換しています…', 'Converting the pictures…') : '');
  const box = document.getElementById('busy');
  box.hidden = !text;
  if (box.lastChild.textContent !== text) box.lastChild.textContent = text;
}
/** Say what is being done, or '' when it is over. Wait for it: then it is on the screen before the work begins. */
function busy(text) {
  doing = text;
  renderBusy();
  return new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); setTimeout(done, 100); });  // no frames come while the page is hidden
}
const say = (text) => { message = text; render(); };
/** Run something the user started; a failure is told, not swallowed. */
const attempt = (work) => async (...a) => { try { return await work(...a); } catch (e) { console.error(e); say(L('失敗しました: {0}', 'Failed: {0}', e.message)); } };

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
let work = null;  // the last refresh, until it is through
function refresh() {
  const mine = ++turn;
  const now = compileNow(mine).finally(() => { if (work === now) work = null; });
  work = now;
  return now.then(() => ensureFonts());
}
/** The fonts at once; pictures may take a while, and the last ones stand in for them. */
async function compileNow(mine) {
  try {
    const images = compileImages(store.project, tools.encode);
    app.converting = !(images instanceof Map);
    app.ctx = { ...compileFonts(store.project, tools.fontTool), images: app.converting ? app.ctx.images : images };
    if (!app.converting) return;
    renderBusy();
    render();
    const made = await images;
    if (mine === turn) Object.assign(app, { ctx: { ...app.ctx, images: made }, converting: false });
  } catch (e) {
    if (mine !== turn) return;
    console.error(e);
    app.converting = false;
    message = L('変換できませんでした: {0}', 'Could not convert: {0}', e.message);
  } finally {
    renderBusy();
    render();
  }
}
/** Wait until the pictures of what is shown are converted: they go into the sketch. */
const ready = async () => { while (work) await work; };

// ---- files -----------------------------------------------------------------

/** Put another project in place of this one. */
const open = (project) => { store.replace(project); forgetPlaces(); forgetFolder(); saved = looking = null; failed.clear(); building.clear(); showItem(0, -1); resetFonts(); resetPanel(); resetChat(); message = ''; };
/** Before that: ask, if this one holds work that is in no file. False to stay with it. */
async function mayLeave() {
  if (!store.dirty) return true;
  const answer = await ask(L('「{0}」は、まだ保存していません', '"{0}" is not saved yet', store.project.name),
    L('別のプロジェクトを開くと、今の内容と入れ替わります。', 'Opening another project takes its place.'),
    [['', L('やめる', 'Cancel')], ['drop', L('保存しないで開く', 'Open without saving')], ['save', L('保存してから開く', 'Save, then open'), true]]);
  return answer === 'drop' || (answer === 'save' && !!await save());
}
const projectFile = () => `${store.project.name}${FILE_SUFFIX}`;
const openFile = attempt(async () => { if (!await mayLeave()) return; const f = await pickProject(); if (f) { open(normalize(JSON.parse(await f.file.text()))); f.bind(projectFile()); go(store.project.screens.length ? 'screens' : 'panel'); } });
const openSample = attempt(async (name) => {
  if (!await mayLeave()) return;
  const project = normalize(JSON.parse(await (await fetch(`samples/${name}${FILE_SUFFIX}`)).text()));
  open(project);
  go(project.screens.length ? 'screens' : 'fonts');
  say(L('見本「{0}」を開きました（↶ で前のプロジェクトに戻ります）', 'Opened the example "{0}" (↶ goes back to the project before)', name));
});
const startNew = attempt(async () => { if (await mayLeave()) { open(newProject()); go('panel'); } });
const write = attempt(async (name, data, type, elsewhere) => {
  if (!await saveFile(name, data, type, elsewhere)) return false;
  say(L('{0} を保存しました', 'Saved {0}', placeOf(name) ?? name));
  return true;
});
async function save(elsewhere) {
  const { state } = store;
  const done = await write(projectFile(), `${JSON.stringify(store.project)}
`, 'application/json', elsewhere === true);
  if (done && state === store.state) store.markSaved();
  return done;
}
const sketchFile = () => `${store.project.name}.ino`;
/** What the sketch is saved as: one file, or a folder. */
const sketchName = () => (inFolder(store.project) ? `${store.project.name}/` : sketchFile());
let saved = null;  // what became of the files in the folder
const exportSketch = attempt(async (elsewhere) => {
  if (store.project.panel.undecided) { go('panel'); say(L('先にパネルを選びます', 'Choose the panel first')); return; }
  await ready();
  const { name } = store.project;
  const files = makeFiles(store.project, app.ctx);
  if (!inFolder(store.project)) await write(files[0].name, files[0].text, 'text/plain', elsewhere === true);
  else if (!canWriteFolder()) { download(`${name}.zip`, zip(name, files)); say(L('{0} を保存しました', 'Saved {0}', `${name}.zip`)); }
  else {
    const done = await saveFolder(name, files, elsewhere === true);
    if (!done) return;
    saved = done;
    say(done.written.length ? L('{0} に書き込みました: {1}', 'Written to {0}: {1}', folderName(), done.written.join(', ')) : L('{0} は、前と同じです', 'Nothing has changed in {0}', folderName()));
    if (done.kept.length || done.missing.length) go('code'); else render();
  }
});

// ---- the code --------------------------------------------------------------

/** Long tables of numbers say nothing to a reader; fold them on the page only. */
const folded = (text) => text.replace(/(= \{\n)((?: {2}(?:0x[0-9a-fA-F]+,? ?|\{ \d+, \d+, \d+ \},?)+\n){4,})/g, (_, a, b) => `${a}  … ${b.split('\n').length - 1} ${L('行', 'lines')}\n`)
  .replace(/(TINYGFX_FONT_PROGMEM =\n)((?: {4}"[^\n]*"\n){12,})/g, (_, a, b) => `${a}    … ${b.split('\n').length - 1} ${L('行', 'lines')}\n`);

function codeView() {
  const help = guide('code', L('使い方', 'How to'), L('そのまま動くスケッチが出ます。', 'A sketch that runs as it is.'), [
    L('変えたいときだけ、「作り方」の各行を開いて選びます。そのままでも動きます。', 'To change how it is made, open a line under "How it is made" and choose. It runs without changing anything.'),
    L('Arduino IDE で TinyGFX をインストールします。', 'Install TinyGFX in the Arduino IDE.'),
    L('{0} を保存して開き、書き込みます。まず映るかを確かめます。', 'Save {0}, open it and upload. First see that it shows.', sketchFile()),
    inFolder(store.project) ? L('{0} の loop() に、値を変える行を書きます。例がコメントで入っています。', 'In loop() of {0}, write the lines that change the values. Examples are there as comments.', sketchFile())
      : L('あとは自分のものとして書き換えます。変わる文字は、"…" を自分の変数に置き換えます。', 'From there it is yours to change. For text that changes, put your own variable in place of the "…".'),
    inFolder(store.project) ? L('画面を直したら、もう一度保存します。{0} はそのままで、画面のほうだけが変わります。', 'After a change to a screen, save again. {0} stays as it is; only the screens change.', sketchFile())
      : store.project.code.form === 'class' ? L('書き換えたスケッチを、ここへ読み戻すことはできません。画面を直したら、その画面のクラスだけを写し直します。', 'A changed sketch cannot be read back here. After a change to a screen, copy its class over again.')
        : L('書き換えたスケッチを、ここへ読み戻すことはできません。画面を直したら、draw…() の関数だけを写し直します。', 'A changed sketch cannot be read back here. After a change to a screen, copy its draw…() function over again.')],
  h('p', { class: 'dim' }, docLink('GUIDE_BEGINNER', L('何も映らないとき', 'When nothing shows'))));
  if (app.converting) return h('div', { class: 'page' }, help, h('section', { class: 'card' }, h('p', { class: 'dim', style: 'margin:0' }, L('画像を変換しています…', 'Converting the pictures…'))));
  const files = makeFiles(store.project, app.ctx);
  const warns = problems();
  return h('div', { class: 'page' }, help,
    warns.length > 0 && h('section', { class: 'card' }, h('h2', {}, L('確かめてください', 'Worth checking')), h('ul', { class: 'warns' }, warns.map((w) => h('li', {}, w.text, ' ', button(L('ここを開く', 'Go there'), () => goTo(w), { class: 'small' }))))),
    makingCard(app, files), codeCard(files));
}

let looking = null;  // the file that is shown
/** The sketch: look at it, copy it, save it where it was saved before, or somewhere else. */
function codeCard(files) {
  const many = files.length > 1;
  const f = files.find((x) => x.name === looking) ?? files[0];
  const place = many ? folderName() : placeOf(f.name);
  const zipped = many && !canWriteFolder();
  const about = many && saved && [
    saved.missing.length > 0 && L('{0} に、この行を足します: {1}', 'Add to {0}: {1}', saved.ino, saved.missing.map((x) => `#include "${x}"`).join(' ')),
    saved.kept.length > 0 && L('手を入れたまま残したファイル: {0}。新しいほうは、下でコピーできます。', 'Kept as you changed them: {0}. The new ones can be copied below.', saved.kept.join(', ')),
    saved.unused.length > 0 && L('もう使わないファイル: {0}。消してもかまいません。', 'No longer used: {0}. They can be deleted.', saved.unused.join(', '))].filter(Boolean);
  return h('section', { class: 'card' },
    h('div', { class: 'row', style: 'margin-bottom:8px' }, h('h2', {}, sketchName()), place && h('span', { class: 'dim' }, L('→ {0} に上書き', '→ writes over {0}', place)), h('span', { class: 'grow' }),
      !many && button(L('コピー', 'Copy'), () => copy(f.text, f.name)), (many ? canWriteFolder() : canOverwrite()) && button(L('別の場所に保存', 'Save elsewhere'), () => exportSketch(true)),
      button(zipped ? L('ZIP で保存', 'Save as a ZIP') : L('保存', 'Save'), () => exportSketch(), { class: 'primary' })),
    many && h('ul', { class: 'has' }, [L('あなたが書くのは {0} だけです。最初に 1 回作り、あとは触りません。ほかのファイルは、保存するたびに、変わったものだけを書き換えます。', 'You write in {0} only: it is made once and then left alone. Of the other files, those that have changed are written again each time you save.', files[0].name),
      L('書き方や描き方を変えたときは、{0} の呼び出しも、下の例に合わせて直します。', 'After choosing another form or way of drawing, change the calls in {0} to those shown below.', files[0].name),
      zipped ? L('2 回目からは、ZIP の中の {0} 以外を置き換えます。', 'From the second time on, replace all but {0} with what is in the ZIP.', files[0].name)
        : !place && L('保存先には、スケッチブックか、スケッチのフォルダーを選びます。スケッチブックなら、中に {0} フォルダーを作ります。', 'Save into your sketchbook, where the folder {0} is made, or into the folder of a sketch.', store.project.name)].filter(Boolean).map((t) => h('li', {}, t))),
    about?.length > 0 && h('ul', { class: 'warns', style: 'margin-bottom:10px' }, about.map((t) => h('li', {}, t))),
    h('p', { class: 'dim' }, L('TinyGFX の描画関数を並べただけのひな形です。長い数値の表は、ここでは省いて表示しています。', 'A start made of plain TinyGFX calls. Long tables of numbers are folded here.')),
    many && h('div', { class: 'row chips' }, files.map((x) => button(x.name, () => { looking = x.name; render(); }, { class: 'chip', 'data-k': `file-${x.name}`, 'aria-pressed': String(x === f) })), h('span', { class: 'grow' }),
      button(L('コピー', 'Copy'), () => copy(f.text, f.name)), zipped && button(L('これだけ保存', 'Save this one'), () => download(f.name, f.text))),
    h('pre', {}, folded(f.text)));
}

/** Open the place a problem is in. */
function goTo(w) {
  if (w.screen) showItem(store.project.screens.findIndex((s) => s.id === w.screen), w.index);
  else if (w.font) showFont(store.project.fonts.findIndex((f) => f.id === w.font));
  go(w.screen ? 'screens' : w.font ? 'fonts' : 'panel');
}

const warnings = (project, ctx) => problems(project, ctx).map((w) => w.text);
/** What check() found, each with its wording. */
function problems(project = store.project, ctx = app.ctx) {
  const at = (w) => `${w.screen} / ${w.name}`;
  return check(project, ctx).map((w) => ({ ...w, text: ({
    pin: () => L('ピン {0} を 2 か所で使っています（{1} と {2}）', 'Pin {0} is used twice ({1} and {2})', w.pin, w.a, w.b),
    fontUnused: () => L('フォント {0} には文字がありません。使う文字を選ぶまで、スケッチには出ません', 'Font {0} has no characters; it stays out of the sketch until you choose some', w.font),
    glyphs: () => L('フォント {0} に無い文字があります（{1} 文字）: {2}', 'Font {0} lacks {1} character(s): {2}', w.font, w.count, w.chars),
    blank: () => L('フォント {0} に、細くて見えない文字があります（{1} 文字）: {2}', 'In font {0}, {1} character(s) are too thin to show: {2}', w.font, w.count, w.chars),
    tooBig: () => L('フォント {0} は、文字が大きすぎて出力できません。小さくしてください', 'Font {0} is too large to export. Use a smaller size', w.font),
    noFont: () => L('{0}: フォントがありません', '{0}: no font', at(w)),
    noImage: () => L('{0}: 画像がありません', '{0}: no picture', at(w)),
    offScreen: () => L('{0}: 画面からはみ出しています', '{0}: reaches off the screen', at(w)),
    corner: () => L('{0}: 丸いパネルの、見えない隅にかかっています', '{0}: reaches into a corner that the round panel does not show', at(w)),
    digits: () => L('{0}: 数字を出しますが、「使う文字」に {1} がありません。その数字は表示されません', '{0}: shows a number, but "Characters it may show" lacks {1}; those will not appear', at(w), w.chars),
    overflow: () => L('{0}: 例の値が枠より長いです（{1} / {2} px）', '{0}: the example is wider than its box ({1} / {2} px)', at(w), w.need, w.have),
  }[w.code]()) }));
}

// ---- the frame around the tabs ---------------------------------------------

const TABS = { start: [() => L('はじめに', 'Start'), () => startView(app)], panel: [() => L('パネル', 'Panel'), () => panelView(app)],
  fonts: [() => L('フォント', 'Fonts'), () => fontsView(app)], images: [() => L('画像・ファイル', 'Images, files'), () => onPanel(() => imagesView(app))],
  screens: [() => L('画面', 'Screens'), () => onPanel(() => editorView(app))], ai: [() => L('AI に頼む', 'Ask an AI'), () => onPanel(() => aiView(app, typefaces(app)))], code: [() => L('コード', 'Code'), () => onPanel(codeView)] };
/** What depends on the size of the panel, and on its colours, waits until it is chosen. */
const onPanel = (view) => (!store.project.panel.undecided ? view() : h('div', { class: 'page' }, h('section', { class: 'card' },
  h('h2', {}, L('先にパネルを選びます', 'Choose the panel first')), h('p', { class: 'dim' }, L('画面の大きさと、カラーかモノクロかが、パネルで決まるためです。', 'It decides the size of the screen, and whether there is colour.')),
  button(L('パネルを選ぶ', 'Choose the panel'), () => go('panel'), { class: 'primary', 'data-k': 'panel-first' }))));
/** At the end of a tab: on to the next. */
const next = (to) => h('div', { class: 'row' }, h('span', { class: 'grow' }), button(L('次へ: {0} →', 'Next: {0} →', TABS[to][0]()), () => go(to), { 'data-k': 'next' }));

function renderTop() {
  const p = store.project;
  document.getElementById('top').replaceChildren(
    h('h1', {}, 'TinyGFXBuilder'),
    h('input', { class: 'name', 'data-k': 'name', 'aria-label': L('プロジェクトの名前', 'Project name'), value: p.name, onchange: (e) => app.edit((q) => { q.name = makeName(e.target.value, 'MyDisplay'); }) }),
    h('nav', { class: 'tabs', role: 'tablist' }, Object.entries(TABS).map(([id, [label]]) => h('button', { type: 'button', role: 'tab', 'data-k': `tab-${id}`, 'aria-selected': String(id === tab), class: id === 'ai' ? 'ai' : '', onclick: () => go(id) }, label()))),
    h('span', { class: 'grow' }),
    button('↶', () => store.undo(), { title: L('元に戻す', 'Undo'), disabled: !store.past.length, 'data-k': 'undo' }), button('↷', () => store.redo(), { title: L('やり直す', 'Redo'), disabled: !store.future.length, 'data-k': 'redo' }),
    button(L('新規', 'New'), startNew, { title: L('新しいプロジェクトを始める', 'Start a new project') }), button(L('開く…', 'Open…'), openFile, { title: L('保存したプロジェクト（{0}）を開く', 'Open a saved project ({0})', FILE_SUFFIX) }),
    button(L('保存', 'Save'), () => save(), { 'data-k': 'save', title: L('プロジェクトを保存（Ctrl+S。Shift も押すと別の場所に）', 'Save the project (Ctrl+S; with Shift, somewhere else)') }), button(sketchName(), () => exportSketch(), { class: 'primary', title: L('スケッチを書き出す', 'Export the sketch') }),
    h('select', { 'aria-label': 'Language', onchange: (e) => { setLang(e.target.value); renderBusy(); say(''); } }, LANGUAGES.map(([v, t]) => h('option', { value: v, selected: v === lang }, t))));
}

function renderStatus() {
  const sum = (m) => [...m.values()].reduce((a, x) => a + x.bytes, 0);
  const found = problems();
  document.getElementById('status').replaceChildren(
    L('フォント {0} B・画像 {1} B', 'Fonts {0} B · Images {1} B', sum(app.ctx.fonts).toLocaleString(), sum(app.ctx.images).toLocaleString()),
    store.project.files.length ? `・${L('ファイル {0} B', 'Files {0} B', store.project.files.reduce((a, f) => a + fileBytes(f), 0).toLocaleString())}` : '',
    found.length ? h('button', { type: 'button', class: 'warn', 'data-k': 'problems', title: L('「コード」に一覧があります', 'They are listed under "Code"'), onclick: () => (found.length === 1 ? goTo(found[0]) : go('code')) }, `⚠ ${L('確かめたい所 {0} 件', '{0} to check', found.length)}`) : '', message ? `　${message}` : '');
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
export const settled = () => !pending && !work;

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
  const f = files.find((x) => x.name.endsWith(FILE_SUFFIX));
  if (f) { if (await mayLeave()) { open(normalize(JSON.parse(await f.text()))); go('screens'); } return; }
  if (!files.length) return;
  go('images');
  if (store.project.panel.undecided) return;
  const isPicture = (x) => x.type.startsWith('image/');
  if (files.some(isPicture)) await addImages(app, files.filter(isPicture));
  if (!files.every(isPicture)) await addFiles(app, files.filter((x) => !isPicture(x)));
}));

setLang(lang);
if (await store.restore()) try { const last = localStorage.getItem(LAST_TAB); if (TABS[last]) tab = last; } catch { /* the first one */ }
await refresh();
