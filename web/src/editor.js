// The "Screens" tab: a list, the panel at a whole-number zoom, and the settings
// of what is selected. Everything ends up as fixed coordinates.
import { ITEM_TYPES, NAMED, itemNamesTaken, makeName, newItem, screenNamesTaken, surfaceOf, toHex } from './model.js';
import { Surface, drawScreen } from './raster.js';
import { boxOf } from './check.js';
import { ALL, NEW, aiPrompt, readReply } from './ai.js';
import { L, button, checkField, colorField, fold, guide, h, numField, paint, selectField, textField } from './ui.js';

const ui = { screen: 0, item: -1, zoom: 0, room: null, clip: null, wish: '', sent: false, follow: false, target: ALL, reply: '', trial: null, trying: null };

let measure = null;  // watches how much room there is for the panel

/** How the editor behaves: the browser's, not the project's. */
const PREFS = 'tinygfx-builder.editor';
const prefs = { grid: true, step: 8, snapGrid: true, snapItems: true };
try {
  const saved = JSON.parse(localStorage.getItem(PREFS)) ?? {};
  for (const k of ['grid', 'snapGrid', 'snapItems']) if (typeof saved[k] === 'boolean') prefs[k] = saved[k];
  if ([2, 4, 8, 16, 32].includes(saved.step)) prefs.step = saved.step;
} catch { /* the defaults */ }

const typeName = (t) => ({ rect: L('矩形', 'Rectangle'), circle: L('円', 'Circle'), line: L('線', 'Line'), text: L('文字', 'Text'),
  value: L('値の文字', 'Value'), image: L('画像', 'Image'), area: L('予約', 'Reserved') }[t]);
const alignOptions = () => [['left', L('左', 'Left')], ['center', L('中央', 'Centre')], ['right', L('右', 'Right')]];
/** What tells an item from the others in the list: its name, its text or its size. */
const detail = (it) => it.id ?? { text: it.text, image: it.image ?? '—', rect: `${it.w}×${it.h}`, circle: `r ${it.r}`, line: `${it.x},${it.y} – ${it.x2},${it.y2}` }[it.type] ?? '';
const itemLabel = (it) => `${typeName(it.type)} ${detail(it)}`;

const move = (it, dx, dy) => {
  const o = { ...it, x: it.x + dx, y: it.y + dy };
  if ('x2' in it) { o.x2 += dx; o.y2 += dy; }
  return o;
};

/** Where the resize handle sits, and what dragging it changes. */
function handleOf(it, box) {
  switch (it.type) {
    case 'rect': case 'area': return { x: box.x + box.w, y: box.y + box.h, drag: (x, y) => ({ ...it, w: Math.max(1, x - it.x), h: Math.max(1, y - it.y) }) };
    case 'value': return { x: box.x + box.w, y: box.y + box.h, drag: (x) => ({ ...it, w: Math.max(1, x - it.x) }) };
    case 'circle': return { x: it.x + it.r + 1, y: it.y, drag: (x) => ({ ...it, r: Math.max(0, x - it.x) }) };
    case 'line': return { x: it.x2, y: it.y2, drag: (x, y) => ({ ...it, x2: x, y2: y }) };
    default: return null;
  }
}

/** Shift a box so that an edge or its middle meets one of the others'. */
function magnet(box, others, W, H, reach) {
  const best = (lo, size, lines) => {
    let hit = null;
    for (const at of [lo, lo + size, lo + size / 2]) {
      for (const l of lines) if (Math.abs(l - at) <= reach && (!hit || Math.abs(l - at) < Math.abs(hit.by))) hit = { by: l - at, line: l };
    }
    return hit;
  };
  const xs = [0, W / 2, W];
  const ys = [0, H / 2, H];
  for (const o of others) { xs.push(o.x, o.x + o.w); ys.push(o.y, o.y + o.h); }
  return { x: best(box.x, box.w, xs), y: best(box.y, box.h, ys) };
}

// ---- with an AI -------------------------------------------------------------

/** A screen as a picture; one without a background on a checkerboard. */
export function pictureOf(project, screen, ctx) {
  const { width: W, height: H, mono } = surfaceOf(project);
  const s = new Surface(W, H, mono);
  if (screen.background === null) checkerboard(s);
  drawScreen(s, screen, ctx);
  return s;
}
function checkerboard(s) {
  if (s.mono) return;
  for (let y = 0; y < s.height; y += 8) for (let x = 0; x < s.width; x += 8) s.fillRect(x, y, 8, 8, (x + y) & 8 ? 0x2104 : 0x3186);
}

/** With another project, begin another chat. */
export const resetChat = () => { ui.sent = false; ui.follow = false; };

let rules = null;  // AI_SCREENS.md, once it is here
let fetching = false;
function loadRules(app) {
  if (rules !== null || fetching) return;
  fetching = true;
  fetch('AI_SCREENS.md').then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then((t) => { rules = t; app.render(); }, (e) => { fetching = false; console.warn(e); });
}

/** Examples to begin with; the second part is what the request is then about. */
const WISHES = () => [
  [L('今の画面を、見やすく整えて', 'Tidy up the screens, so that they are easier to read')],
  [L('温度を大きく、湿度をその下に。下半分はグラフ用に空けて', 'Temperature large, humidity below it. Keep the lower half free for a graph')],
  [L('時計の画面。時刻を中央に大きく、日付と曜日を上に小さく', 'A clock: the time large in the middle, the date and weekday small at the top')],
  [L('設定の画面を足して。ボタンを 3 つ並べて、タッチで選べるように', 'Add a settings screen with three buttons to touch'), NEW],
  [L('「接続が切れました」と出す小さなダイアログを足して', 'Add a small dialog that says "Connection lost"'), NEW]];

/** Copy a request into any AI chat, and paste its answer - which is shown before anything changes. */
export function aiView(app, catalogue) {
  const { project, ctx } = app;
  loadRules(app);
  const { width: W, height: H, mono } = surfaceOf(project);
  const target = ui.target === NEW || project.screens.some((s) => s.id === ui.target) ? ui.target : ALL;
  const { follow } = ui;  // the chat has the rules already
  const prompt = () => aiPrompt(project, ctx, ui.wish, catalogue ?? [], follow ? null : rules ?? '', target);
  const shown = h('pre', { style: 'max-height:36vh' });
  const size = h('span', { class: 'dim', 'data-k': 'ai-size' });
  const update = () => { const text = prompt(); shown.textContent = text; size.textContent = L('約 {0} 文字', 'about {0} characters', (Math.round(text.length / 100) * 100).toLocaleString()); };
  update();
  const area = (k, label, rows, placeholder, after) => h('textarea', { 'data-k': `ai-${k}`, 'aria-label': label, rows: String(rows), placeholder, value: ui[k],
    oninput: (e) => { ui[k] = e.target.value; after(); } });

  const result = h('div', { 'data-k': 'ai-result', 'aria-live': 'polite' });
  const now = () => JSON.stringify([ui.reply, project.name, project.panel, project.screens, project.images.map((m) => m.id), project.fonts.map((f) => [f.id, f.source, f.sets, f.chars, f.ranges]), catalogue?.length]);
  const show = () => result.replaceChildren(...(ui.trial?.key === now() ? outcome(ui.trial) : ui.reply.trim() ? [h('p', { class: 'dim' }, L('確かめています…', 'Checking…'))] : []));
  const attemptReply = async () => {
    const key = now();
    show();
    if (!ui.reply.trim() || ui.trial?.key === key || ui.trying === key) return;
    ui.trying = key;
    let trial = { key, reply: null };
    try {
      const reply = readReply(project, ui.reply, catalogue ?? []);
      if (reply) trial = { key, reply, ...await app.tryOut(reply) };
    } catch (e) { console.error(e); trial.error = e.message; }
    if (ui.trying !== key) return;  // something else was pasted meanwhile
    ui.trying = null;
    ui.trial = trial;
    if (trial.reply && ui.sent && !ui.follow) { ui.follow = true; app.render(); }  // it knows the rules, as it shows
    if (result.isConnected) show(); else app.render();
  };

  const outcome = ({ reply, error, project: next, ctx: nextCtx, warnings }) => {
    if (error) return [h('p', { class: 'warn' }, L('読み込めませんでした: {0}', 'Could not be read: {0}', error))];
    if (!reply) return [h('p', { class: 'warn' }, L('画面のデータ（JSON）が見つかりません。返事を全部貼り付けてください。', 'No screen data (JSON) in it. Paste the whole reply.'))];
    const wide = `width:${W * Math.max(1, Math.floor(300 / W))}px`;
    const figure = (p, screen, c, text) => h('figure', {}, h('figcaption', {}, text), paint(h('canvas', { style: wide }), pictureOf(p, screen, c)));
    const added = reply.newFonts.map((id) => {
      const c = nextCtx.fonts.get(id);
      const chars = String.fromCharCode(...c?.needed ?? []).trim();
      return `${id} (${next.fonts.find((f) => f.id === id).source.name}, ${(c?.bytes ?? 0).toLocaleString()} B) ${chars.length > 60 ? `${chars.slice(0, 60)}…` : chars}`;
    });
    const beside = reply.changed.filter((c) => (target === NEW ? !c.added : target !== ALL && c.id !== target)).map((c) => c.id);
    const remarks = [
      beside.length && L('頼んだ画面のほかに、変わる画面: {0}', 'Also changed, though not asked for: {0}', beside.join(', ')),
      ...added.map((x) => L('フォントを足します: {0}', 'Adds fonts: {0}', x)),
      reply.lost.length && L('なくなる部品: {0}', 'Items that go away: {0}', reply.lost.join(', ')),
      reply.unknown.length && L('使えない書体: {0}', 'Typefaces that are not available: {0}', reply.unknown.join(', ')),
      reply.skipped && L('読めない部品が {0} 個あり、取り込みません', '{0} item(s) cannot be read and are left out', reply.skipped),
      ...warnings].filter(Boolean);
    return [
      reply.changed.map(({ index, id, added, items }) => h('div', { style: 'margin-top:10px' },
        h('h3', {}, `${id} — ${added ? L('追加', 'new') : L('置き換え', 'replaced')}・${L('部品 {0} 個', '{0} items', items)}`),
        h('div', { class: 'try' }, !added && project.screens[index] && figure(project, project.screens[index], ctx, L('今', 'Now')), figure(next, next.screens[index], nextCtx, L('取り込んだあと', 'After'))))),
      remarks.length > 0 && h('ul', { class: 'warns', style: 'margin:10px 0' }, remarks.map((x) => h('li', {}, x))),
      h('p', { style: 'margin:10px 0 0' }, button(L('取り込む', 'Take it in'), () => {
        app.edit((p) => { p.screens = next.screens; p.fonts = next.fonts; });
        Object.assign(ui, { screen: reply.changed[0]?.index ?? ui.screen, target: target === NEW ? reply.changed[0]?.id ?? ALL : target, item: -1, reply: '', trial: null });
        app.go('screens');
        app.say(L('取り込みました（↶ で戻せます）', 'Taken in (↶ undoes it)'));
      }, { class: 'primary', 'data-k': 'ai-take' }), ' ', warnings.length > 0 && h('span', { class: 'dim' }, L('気になる所は、取り込んでからもう一度コピーすると、AI に伝わります。', 'Take it in and copy again: the AI is told of these.')))].flat();
  };
  let wait = 0;
  attemptReply();

  return h('div', { class: 'page' },
    guide('ai', L('使い方', 'How to'), L('画面を並べるのを、いつも使っている AI のチャットに任せます。', 'Leave the arranging to the AI chat you use anyway.'), [
      L('ほしい画面を、ふだんの言葉で書きます。細かい決まりは知らなくてかまいません。', 'Say in your own words what you want. There are no rules you need to know.'),
      L('「コピー」を押し、ChatGPT、Claude、Gemini などのチャットに貼り付けて送ります。', 'Press "Copy", then paste it into ChatGPT, Claude, Gemini or another chat, and send it.'),
      L('返事を全部コピーして、下の「AI の返事」に貼ります。今の画面と並べて見せるので、よければ取り込みます。', 'Copy the whole reply and paste it below. It is shown next to the screens you have; take it in if you like it.'),
      L('気に入らなければ、同じチャットで続けて直してもらい、新しい返事を貼り直します。ルールを読み直さないので、早く済みます。', 'If not, go on in the same chat, and paste the new reply. The rules need not be read again there.')],
    h('p', { class: 'dim' }, L('このツールからは何も送信しません。AI に渡るのは、自分で貼り付けた文だけです。', 'This tool sends nothing itself. The AI gets only what you paste.'))),
    h('section', { class: 'card' }, h('h2', {}, L('1. 頼みたいことを書く', '1. Say what you want')),
      project.screens.length > 0 && [h('p', { class: 'dim', style: 'margin:4px 0' }, L('どの画面のことですか', 'Which screen is it about?')),
        h('div', { class: 'row targets' }, [[ALL, L('すべての画面', 'All the screens')], ...project.screens.map((s) => [s.id, s.id, s]), [NEW, L('新しい画面を足す', 'Add a new screen')]].map(([id, text, s]) =>
          h('button', { type: 'button', 'data-k': `target-${id}`, 'aria-pressed': String(id === target), onclick: () => { ui.target = id; app.render(); } },
            s && paint(h('canvas', { style: `height:44px;width:${Math.round(44 * W / H)}px;image-rendering:auto` }), pictureOf(project, s, ctx)), text)))],
      area('wish', L('頼みたいこと', 'What you want'), 4, L('例: 温度を大きく、湿度を小さく。下半分はグラフ用に空ける', 'e.g. Temperature large, humidity small; keep the lower half free for a graph'), update),
      h('p', { class: 'dim', style: 'margin:8px 0 4px' }, L('例を押すと入ります。直して使えます。', 'Press an example to put it in, and change it as you like.')),
      h('div', { class: 'row' }, WISHES().map(([w, about]) => button(w, () => { if (about) ui.target = about; ui.wish = ui.wish.trim() ? `${ui.wish.trim()}\n${w}` : w; app.render(); }, { class: 'chip wrap' })))),
    h('section', { class: 'card' }, h('h2', {}, L('2. コピーして、チャットに貼る', '2. Copy it into the chat')),
      h('div', { class: 'row targets' }, [[false, L('新しいチャットに貼る（ルールを入れる）', 'Into a new chat (with the rules)')], [true, L('同じチャットの続きに貼る（ルールは省く）', 'On in the same chat (without the rules)')]].map(([on, text]) =>
        button(text, () => { ui.follow = on; app.render(); }, { 'data-k': on ? 'ai-follow' : 'ai-first', 'aria-pressed': String(on === follow) }))),
      h('p', { class: 'dim' }, L('ルールを渡すのは、チャットごとに最初の 1 回だけです。返事を貼ると、次からは「続き」に切り替わります。', 'A chat needs the rules only once, at the beginning. When you have pasted a reply, this changes to "On in the same chat" by itself.')),
      h('p', {}, L('頼みたいことに、AI に要る次のものを足してコピーします。', 'Your request is copied together with what the AI needs:')),
      h('ul', { class: 'has' }, h('li', {}, follow ? L('書き方のルールと書体の一覧は、最初に渡したので省きます', 'the rules and the list of typefaces are left out: the chat has them from the first time') : L('書き方のルール全文と、完成した例', 'the rules in full, with a finished example')),
        h('li', {}, L('パネルの大きさと色（{0}×{1}、{2}）', 'the size and colours of the panel ({0}×{1}, {2})', W, H, mono ? L('モノクロ', 'Monochrome') : L('カラー', 'Colour'))),
        h('li', {}, follow ? L('フォント {0} 個の寸法', 'the measures of the fonts ({0})', project.fonts.length) : L('フォント {0} 個の寸法と、足せる書体の一覧', 'the measures of the fonts ({0}), and the typefaces that can be added', project.fonts.length)),
        h('li', {}, L('画像 {0} 個の名前と大きさ', 'the names and sizes of the pictures ({0})', project.images.length)),
        project.screens.length > 0 && h('li', {}, L('今の画面（{0}）と、見つかっている問題', 'the screens as they are ({0}), and the problems found in them', target === ALL || target === NEW ? project.screens.map((s) => s.id).join(', ') : target))),
      h('div', { class: 'row' }, button(L('コピー', 'Copy'), () => { if (!follow) ui.sent = true; app.copy(prompt(), `${project.name}_ai.txt`); }, { class: 'primary big', 'data-k': 'ai-copy', disabled: !follow && rules === null }), size),
      h('p', { class: 'dim', style: 'margin:10px 0 0' }, L('ルールの文書: ', 'The rules: '), h('a', { href: 'AI_SCREENS.md', target: '_blank' }, 'AI_SCREENS.md')),
      fold('ai-text', L('コピーされる内容', 'What is copied'), shown)),
    h('section', { class: 'card' }, h('h2', {}, L('3. AI の返事を貼り付ける', '3. Paste the reply')),
      area('reply', L('AI の返事', 'The reply'), 5, L('前後に文章が付いたままでかまいません', 'Words around the data do no harm'), () => { clearTimeout(wait); wait = setTimeout(attemptReply, 250); }), result));
}

/** Make an item larger or smaller. */
const sized = (it, dx, dy) => {
  if ('x2' in it) return { ...it, x2: it.x2 + dx, y2: it.y2 + dy };
  if ('h' in it) return { ...it, w: Math.max(1, it.w + dx), h: Math.max(1, it.h + dy) };
  if ('w' in it) return { ...it, w: Math.max(1, it.w + dx) };
  return it.type === 'circle' ? { ...it, r: Math.max(0, it.r + dx + dy) } : it;
};

export function editorView(app) {
  const { project, ctx } = app;
  const askAi = button(L('AI に頼む', 'Ask an AI'), () => { ui.target = project.screens[ui.screen]?.id ?? ALL; app.go('ai'); }, { 'data-k': 'ai', class: 'ai' });
  const { width: W, height: H, mono, round } = surfaceOf(project);
  const help = guide('screens', L('使い方', 'How to'), L('文字や図形を、パネルと同じ画素で並べます。', 'Arrange text and shapes, pixel for pixel as on the panel.'), [
    L('上の「＋」のボタンで部品を足し、ドラッグで動かします。角の印で大きさが変わります。', 'Add items with the "＋" buttons and drag them into place. The mark at the corner changes the size.'),
    L('動いている間に変わる文字（温度、時刻など）は「値の文字」にします。スケッチでは、その 1 行の "…" を自分の変数に置き換えます。', 'For text that changes while running (a temperature, the time) use "Value". In the sketch, put your own variable in place of the "…" in its line.'),
    L('グラフのように自分で描く所は「予約」で空けておきます。', 'Where the sketch draws by itself, a graph say, keep the place free with "Reserved".'),
    L('色や文字、細かい位置は、部品を選ぶと直せます。はみ出しなどの問題がある部品には ⚠ が付きます。', 'Select an item to change its colour, its text or its exact place. A ⚠ marks an item with a problem, such as text that does not fit.')]);
  if (!project.screens.length) {
    return h('div', { class: 'page' }, help, h('section', { class: 'card' },
      h('h2', {}, L('画面はまだありません', 'No screens yet')),
      h('div', { class: 'ways' },
        h('div', {}, h('h3', {}, L('自分で並べる', 'Arrange it yourself')), h('p', { class: 'dim' }, L('空の画面を作り、文字や図形を置いていきます。', 'Begin with an empty screen, and put text and shapes on it.')),
          button(L('画面を追加', 'Add a screen'), () => app.edit((p) => { p.screens.push({ id: makeName('Main', 'Main', screenNamesTaken(p)), background: 0, items: [] }); ui.screen = 0; ui.item = -1; }), { class: 'primary' })),
        h('div', {}, h('h3', {}, L('AI に作ってもらう', 'Have an AI make it')), h('p', { class: 'dim' }, L('ほしい画面を言葉で書いて、チャットの返事を貼ります。フォントも選んでくれます。', 'Describe it, and paste the reply from a chat. It chooses the fonts, too.')), askAi),
        h('div', {}, h('h3', {}, L('作らない', 'Do without')), h('p', { class: 'dim' }, L('画面を作らなくても、パネルの初期化とフォントだけで使えます。', 'You do not need one: the panel setup and the fonts work on their own.')), button(L('コードへ進む', 'Go to the code'), () => app.go('code')))),
      !project.fonts.length && h('p', { class: 'dim', style: 'margin:12px 0 0' }, L('文字を置くには、先に「フォント」で 1 つ選びます。', 'To place text, choose a font under "Fonts" first.'))));
  }
  ui.screen = Math.min(ui.screen, project.screens.length - 1);
  const screen = project.screens[ui.screen];
  if (ui.item >= screen.items.length) ui.item = -1;
  const selected = screen.items[ui.item];
  const editItem = (patch, key = null) => app.edit((p) => { Object.assign(p.screens[ui.screen].items[ui.item], patch); }, key);
  const pick = (i) => { ui.item = i; app.render(); };

  const remove = () => app.edit((p) => { p.screens[ui.screen].items.splice(ui.item, 1); ui.item = -1; });
  const duplicate = () => app.edit((p) => {
    const s = p.screens[ui.screen];
    const o = move(s.items[ui.item], 8, 8);
    if (o.id) o.id = makeName(o.id, o.type, itemNamesTaken(s));
    s.items.push(o);
    ui.item = s.items.length - 1;
  });
  const paste = () => ui.clip && app.edit((p) => {
    const s = p.screens[ui.screen];
    const here = s.items.some((it) => it.x === ui.clip.x && it.y === ui.clip.y && it.type === ui.clip.type);
    const o = move(structuredClone(ui.clip), here ? 8 : 0, here ? 8 : 0);
    if (o.id) o.id = makeName(o.id, o.type, itemNamesTaken(s));
    if ('font' in o && !p.fonts.some((f) => f.id === o.font)) o.font = p.fonts[0]?.id ?? null;
    if ('image' in o && !p.images.some((m) => m.id === o.image)) o.image = null;
    s.items.push(o);
    ui.item = s.items.length - 1;
  });
  const reorder = (d) => app.edit((p) => {
    const list = p.screens[ui.screen].items;
    const [it] = list.splice(ui.item, 1);
    ui.item += d;
    list.splice(ui.item, 0, it);
  });

  // ---- the panel ----
  const fits = ([w, h2]) => Math.min(8, Math.max(1, Math.floor(Math.min(w / W, h2 / H))));
  const zoom = ui.zoom || fits(ui.room ?? [620, 480]);
  const picture = h('canvas', { style: `width:${W * zoom}px;height:${H * zoom}px` });
  const marks = h('canvas', { width: W * zoom, height: H * zoom });
  const holder = h('div', { class: 'holder', tabindex: '0', 'data-k': 'stage', 'aria-label': L('画面のプレビュー', 'Screen preview'), style: `width:${W * zoom}px;height:${H * zoom}px` }, picture, marks);
  const where = h('span', { class: 'where mono' });

  const draw = (draft = null, lines = null) => {
    const items = draft ? screen.items.map((it, i) => (i === ui.item ? draft : it)) : screen.items;
    const s = new Surface(W, H, mono);
    if (screen.background === null) checkerboard(s);
    // What is hidden is seen only while it is selected.
    drawScreen(s, { ...screen, items: items.map((it, i) => (i === ui.item ? { ...it, hidden: false } : it)) }, ctx);
    paint(picture, s);
    const c = marks.getContext('2d');
    c.clearRect(0, 0, marks.width, marks.height);
    if (prefs.grid && prefs.step * zoom >= 4) {
      c.fillStyle = '#8c8c8c60';
      for (let x = prefs.step; x < W; x += prefs.step) c.fillRect(x * zoom, 0, 1, marks.height);
      for (let y = prefs.step; y < H; y += prefs.step) c.fillRect(0, y * zoom, marks.width, 1);
    }
    const frame = (b, color, dash) => {
      c.setLineDash(dash);
      c.strokeStyle = color;
      c.strokeRect(b.x * zoom + 0.5, b.y * zoom + 0.5, b.w * zoom - 1, b.h * zoom - 1);
    };
    items.forEach((it) => {
      if (!NAMED.has(it.type) || it.hidden) return;
      const b = boxOf(it, ctx);
      frame(b, it.type === 'area' ? '#ff8c32' : '#32b4ff', [4, 3]);
      if (it.type === 'area') { c.fillStyle = '#ff8c32'; c.font = '12px system-ui'; c.fillText(it.id, b.x * zoom + 4, b.y * zoom + 14); }
    });
    if (round) {  // the corners there is no glass for
      c.fillStyle = '#80868bc8';
      c.beginPath();
      c.rect(0, 0, marks.width, marks.height);
      c.arc(marks.width / 2, marks.height / 2, Math.min(marks.width, marks.height) / 2, 0, 2 * Math.PI, true);
      c.fill();
    }
    const it = items[ui.item];
    if (it) {
      const b = boxOf(it, ctx);
      frame(b, '#ff3b8d', []);
      const hd = handleOf(it, b);
      if (hd) { c.fillStyle = '#ff3b8d'; c.fillRect(hd.x * zoom - 4, hd.y * zoom - 4, 8, 8); }
      where.textContent = `x ${b.x}  y ${b.y}  ${b.w}×${b.h}`;
    }
    if (lines) {
      c.setLineDash([]);
      c.strokeStyle = '#00d0a0';
      c.beginPath();
      if (lines.x) { c.moveTo(lines.x.line * zoom + 0.5, 0); c.lineTo(lines.x.line * zoom + 0.5, marks.height); }
      if (lines.y) { c.moveTo(0, lines.y.line * zoom + 0.5); c.lineTo(marks.width, lines.y.line * zoom + 0.5); }
      c.stroke();
    }
  };

  const at = (e) => { const r = holder.getBoundingClientRect(); return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom]; };
  const grid = (v, e) => (prefs.snapGrid && !e.altKey ? Math.round(v / prefs.step) * prefs.step : Math.round(v));
  let drag = null;
  holder.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const [x, y] = at(e);
    const current = screen.items[ui.item];
    const hd = current && handleOf(current, boxOf(current, ctx));
    if (hd && Math.abs(x - hd.x) * zoom <= 9 && Math.abs(y - hd.y) * zoom <= 9) {
      drag = { from: [x, y], it: current, handle: hd };
    } else {
      // The smallest box under the pointer: what sits inside a frame stays reachable.
      let hit = -1;
      let size = Infinity;
      screen.items.forEach((it, i) => {
        if (it.hidden && i !== ui.item) return;
        const b = boxOf(it, ctx);
        const slack = 3 / zoom;
        if (x < b.x - slack || y < b.y - slack || x >= b.x + b.w + slack || y >= b.y + b.h + slack) return;
        if (b.w * b.h <= size) { hit = i; size = b.w * b.h; }
      });
      ui.item = hit;
      if (hit < 0) { app.render(); return; }
      drag = { from: [x, y], it: screen.items[hit] };
      draw();
    }
    holder.setPointerCapture(e.pointerId);
    holder.focus({ preventScroll: true });
    e.preventDefault();
  });
  holder.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = at(e);
    if (!drag.draft && Math.hypot(x - drag.from[0], y - drag.from[1]) * zoom < 4) return;
    if (drag.handle) {
      drag.draft = drag.handle.drag(grid(x, e), grid(y, e));
      draw(drag.draft);
      return;
    }
    const b = boxOf(drag.it, ctx);
    let dx = grid(b.x + x - drag.from[0], e) - b.x;
    let dy = grid(b.y + y - drag.from[1], e) - b.y;
    let lines = null;
    if (prefs.snapItems && !e.altKey) {
      const free = { ...b, x: b.x + x - drag.from[0], y: b.y + y - drag.from[1] };
      lines = magnet(free, screen.items.filter((it) => it !== drag.it && !it.hidden).map((it) => boxOf(it, ctx)), W, H, Math.max(1, 5 / zoom));
      if (lines.x) dx = Math.round(free.x + lines.x.by) - b.x;
      if (lines.y) dy = Math.round(free.y + lines.y.by) - b.y;
    }
    drag.draft = move(drag.it, dx, dy);
    draw(drag.draft, lines);
  });
  const drop = () => {
    if (!drag) return;
    const { draft } = drag;
    drag = null;
    if (draft) editItem(draft); else app.render();
  };
  holder.addEventListener('pointerup', drop);
  holder.addEventListener('pointercancel', () => { drag = null; app.render(); });
  holder.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const command = e.ctrlKey || e.metaKey;
    const by = step?.map((v) => v * (e.shiftKey ? 8 : 1));
    if (e.key === 'Escape') pick(-1);
    else if (command && e.key === 'v' && ui.clip) paste();
    else if (!selected) return;
    else if (command && e.key === 'c') { ui.clip = structuredClone(selected); app.say(L('部品をコピーしました。ほかの画面にも貼り付けられます', 'Item copied; it can be pasted on another screen too')); }
    else if (step && command) editItem(sized(selected, ...by), `size-${ui.screen}-${ui.item}`);
    else if (step) editItem(move(selected, ...by), `nudge-${ui.screen}-${ui.item}`);
    else if (e.key === 'Delete' || e.key === 'Backspace') remove();
    else if (command && e.key === 'd') duplicate();
    else return;
    e.preventDefault();
  });
  holder.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;  // a plain wheel scrolls
    e.preventDefault();
    const z = Math.min(12, Math.max(1, zoom + (e.deltaY < 0 ? 1 : -1)));
    if (z !== zoom) { ui.zoom = z; app.render(); }
  }, { passive: false });
  draw();

  // ---- left: the screens and what is on this one ----
  const shift = (d) => app.edit((p) => { const [s] = p.screens.splice(ui.screen, 1); ui.screen += d; p.screens.splice(ui.screen, 0, s); });
  const wrong = app.problems().filter((w) => w.screen === screen.id);
  const about = (list, open) => list.length > 0 && h('ul', { class: 'warns' }, list.map((w) => h('li', {}, w.text.replace(/^[^:]+ \/ /, ''), open && [' ', button(L('ここを開く', 'Go there'), () => pick(w.index), { class: 'small' })])));
  const editScreen = (patch) => app.edit((p) => { Object.assign(p.screens[ui.screen], patch); });
  const left = h('aside', { class: 'card' },
    h('h3', {}, L('画面', 'Screens')),
    h('ul', { class: 'list' }, project.screens.map((s, i) => h('li', {},
      h('button', { type: 'button', 'aria-current': i === ui.screen ? 'true' : undefined, onclick: () => { ui.screen = i; ui.item = -1; app.render(); } }, s.id)))),
    h('div', { class: 'row' },
      button('＋', () => app.edit((p) => { p.screens.push({ id: makeName('Screen', 'Screen', screenNamesTaken(p)), background: 0, items: [] }); ui.screen = p.screens.length - 1; ui.item = -1; }), { title: L('画面を追加', 'Add a screen') }),
      button(L('複製', 'Duplicate'), () => app.edit((p) => { const s = structuredClone(p.screens[ui.screen]); s.id = makeName(s.id, 'Screen', screenNamesTaken(p)); p.screens.push(s); ui.screen = p.screens.length - 1; })),
      button(L('削除', 'Delete'), () => app.edit((p) => { p.screens.splice(ui.screen, 1); ui.item = -1; })),
      ),
    h('div', { class: 'row', style: 'margin-top:6px' },
      button('↑', () => shift(-1), { title: L('前へ', 'Earlier'), disabled: ui.screen === 0, 'data-k': 'screen-up' }), button('↓', () => shift(1), { title: L('後ろへ', 'Later'), disabled: ui.screen === project.screens.length - 1, 'data-k': 'screen-down' }), h('span', { class: 'grow' }), askAi),
    h('div', { class: 'fields', style: 'margin:10px 0' },
      textField(L('名前', 'Name'), 'screen-name', screen.id, (v) => app.edit((p) => { const s = p.screens[ui.screen]; s.id = makeName(v, 'Screen', screenNamesTaken(p, s)); }), { class: 'wide' }),
      h('div', { class: 'wide' }, checkField(L('背景を塗る', 'Fill the background'), 'screen-fill', screen.background !== null, (v) => editScreen({ background: v ? 0 : null }))),
      screen.background === null ? h('p', { class: 'dim wide', style: 'margin:0' }, L('今の表示の上に重ねて描きます（ダイアログなど）。閉じるときは、下の画面を描き直します。', 'Drawn over what is on the display (a dialog, say). To close it, draw the screen below again.'))
        : h('div', { class: 'wide' }, colorField(L('背景の色', 'Background'), 'screen-bg', screen.background, mono, (v) => editScreen({ background: v }))),
      textField(L('メモ（コードと AI にも伝わる）', 'Note (also in the code, and for the AI)'), 'screen-note', screen.note, (v) => editScreen({ note: v || undefined }), { class: 'wide' })),
    h('h3', {}, L('部品（下が手前）', 'Items (last is on top)')),
    h('ul', { class: 'list' }, screen.items.map((it, i) => h('li', {},
      h('button', { type: 'button', 'aria-current': i === ui.item ? 'true' : undefined, onclick: () => pick(i) }, wrong.some((w) => w.index === i) && h('span', { title: L('確かめたい所があります', 'Something to check') }, '⚠ '), !mono && 'color' in it && h('i', { class: 'swatch', style: `background:${toHex(it.color)}` }), itemLabel(it), it.hidden && h('small', {}, ` (${L('隠す', 'hidden')})`))))));

  // ---- the middle ----
  const setPref = (patch) => {
    Object.assign(prefs, patch);
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* private mode */ }
    app.render();
  };
  const add = (type) => app.edit((p) => { const s = p.screens[ui.screen]; s.items.push(newItem(type, p, s)); ui.item = s.items.length - 1; });
  // As large as fits, and again when the window or the help above changes.
  const room = h('div', { class: 'scroll' }, holder);
  measure?.disconnect();
  measure = new ResizeObserver(() => {
    const pad = 2 * parseFloat(getComputedStyle(room).paddingLeft);
    const now = [room.clientWidth - pad, room.clientHeight - pad];
    if (!room.isConnected || now[0] <= 0) return;
    ui.room = now;
    if (!ui.zoom && fits(now) !== zoom && !drag) app.render();
  });
  measure.observe(room);
  const stage = h('div', { class: 'stage' },
    h('div', { class: 'row' }, ITEM_TYPES.map((t) => button(`＋ ${typeName(t)}`, () => add(t), {
      disabled: ((t === 'text' || t === 'value') && !project.fonts.length) || (t === 'image' && !project.images.length),
      title: t === 'image' ? L('先に「画像」で画像を追加します', 'Add a picture under "Images" first')
        : t === 'text' || t === 'value' ? L('先に「フォント」でフォントを追加します', 'Add a font under "Fonts" first')
          : t === 'area' ? L('スケッチが直接描く場所。座標だけが出力されます', 'A place the sketch draws in; only its coordinates are written') : undefined }))),
    h('div', { class: 'view' }, room, where),
    h('div', { class: 'row', style: 'margin:8px 0 0' },
      button('−', () => { ui.zoom = Math.max(1, zoom - 1); app.render(); }, { 'aria-label': L('縮小', 'Zoom out') }), h('span', {}, `×${zoom}`),
      button('＋', () => { ui.zoom = Math.min(12, zoom + 1); app.render(); }, { 'aria-label': L('拡大', 'Zoom in') }),
      button(L('全体', 'Fit'), () => { ui.zoom = 0; app.render(); }, { title: L('収まる最大の大きさ（Ctrl + ホイールでも変えられます）', 'The largest that fits (Ctrl + wheel also zooms)'), 'aria-pressed': String(!ui.zoom) }),
      button('PNG', () => { const s = pictureOf(project, screen, ctx); paint(h('canvas'), s).toBlob((b) => app.save(`${screen.id}.png`, b, 'image/png')); }, { title: L('この画面を画像で保存', 'Save this screen as a picture') }),
      h('span', { class: 'tools' }, checkField(L('グリッドを表示', 'Show grid'), 'grid', prefs.grid, (v) => setPref({ grid: v })),
        h('select', { 'data-k': 'step', 'aria-label': L('グリッドの間隔', 'Grid step'), onchange: (e) => setPref({ step: Number(e.target.value) }) },
          [2, 4, 8, 16, 32].map((n) => h('option', { value: String(n), selected: n === prefs.step }, `${n}px`)))),
      h('span', { class: 'tools', title: L('Alt を押しながらドラッグすると、どちらにも吸着しません', 'Hold Alt while dragging to snap to neither') }, L('スナップ', 'Snap to'),
        checkField(L('グリッド', 'grid'), 'snap-grid', prefs.snapGrid, (v) => setPref({ snapGrid: v })),
        checkField(L('部品と画面の端・中央', 'items and screen'), 'snap-items', prefs.snapItems, (v) => setPref({ snapItems: v })))));

  // ---- right: the settings of the selected item ----
  const num = (label, k, o) => numField(label, `item-${k}`, selected[k], (v) => editItem({ [k]: v }), o);
  const place = (fx, fy) => () => {
    const b = boxOf(selected, ctx);
    editItem(move(selected, fx === null ? 0 : Math.trunc((W - b.w) * fx) - b.x, fy === null ? 0 : Math.trunc((H - b.h) * fy) - b.y));
  };
  const right = h('aside', { class: 'card' }, !selected
    ? [h('p', { class: 'dim' }, L('部品を選ぶと、ここで設定できます。', 'Select an item to change it here.')), about(wrong, true)]
    : [h('h3', {}, typeName(selected.type)), about(wrong.filter((w) => w.index === ui.item)),
      h('div', { class: 'fields' },
        selected.id && textField(L('名前（コードでの名前）', 'Name (in the code)'), 'item-id', selected.id,
          (v) => app.edit((p) => { const s = p.screens[ui.screen]; const it = s.items[ui.item]; it.id = makeName(v, it.type, itemNamesTaken(s, it)); }), { class: 'wide' }),
        'text' in selected && textField(L('文字', 'Text'), 'item-text', selected.text, (v) => editItem({ text: v }), { class: 'wide' }),
        'sample' in selected && textField(L('例（いちばん長い値）', 'Example (the longest value)'), 'item-sample', selected.sample, (v) => editItem({ sample: v }), { class: 'wide' }),
        'chars' in selected && textField(L('使う文字', 'Characters it may show'), 'item-chars', selected.chars, (v) => editItem({ chars: v }), { class: 'wide' }),
        'image' in selected && selectField(L('画像', 'Image'), 'item-image', selected.image, project.images.map((m) => [m.id, m.id]), (v) => editItem({ image: v }), { class: 'wide' }),
        num(selected.type === 'text' && selected.align !== 'left' ? L('x（揃える位置）', 'x (anchor)') : selected.type === 'circle' ? L('中心 x', 'Centre x') : 'x', 'x'),
        num(selected.type === 'circle' ? L('中心 y', 'Centre y') : 'y', 'y'),
        'x2' in selected && [num(L('終点 x', 'End x'), 'x2'), num(L('終点 y', 'End y'), 'y2')],
        'w' in selected && num(L('幅', 'Width'), 'w', { min: 1 }), 'h' in selected && num(L('高さ', 'Height'), 'h', { min: 1 }),
        'r' in selected && num(selected.type === 'rect' ? L('角の丸み', 'Corner radius') : L('半径', 'Radius'), 'r', { min: 0 }),
        'font' in selected && selectField(L('フォント', 'Font'), 'item-font', selected.font, [...(selected.font ? [] : [[null, '—']]), ...project.fonts.map((f) => [f.id, f.id])], (v) => editItem({ font: v })),
        'size' in selected && num(L('倍率', 'Scale'), 'size', { min: 1, max: 16 }),
        'align' in selected && selectField(L('揃え', 'Align'), 'item-align', selected.align, alignOptions(), (v) => {
          const b = boxOf(selected, ctx);  // the text stays where it is; only its anchor moves
          editItem(selected.type === 'text' ? { align: v, x: v === 'left' ? b.x : v === 'right' ? b.x + b.w : b.x + (b.w >> 1) } : { align: v });
        }),
        'font' in selected && selectField(L('y の基準', 'y is the'), 'item-valign', selected.valign ?? 'top', [['top', L('上端', 'top')], ['middle', L('中央', 'middle')], ['bottom', L('下端', 'bottom')]], (v) => {
          const b = boxOf(selected, ctx);
          editItem({ valign: v === 'top' ? undefined : v, y: v === 'top' ? b.y : v === 'middle' ? b.y + (b.h >> 1) : b.y + b.h });
        })),
      'color' in selected && h('div', { style: 'margin-top:8px' }, colorField(L('色', 'Colour'), 'item-color', selected.color, mono, (v) => editItem({ color: v }))),
      'bg' in selected && h('div', { style: 'margin-top:8px' }, checkField(L('文字の背景を塗る', 'Paint behind the text'), 'item-bg-on', selected.bg !== null, (v) => editItem({ bg: v ? screen.background ?? 0 : null })),
        selected.bg !== null && colorField(L('背景の色', 'Colour behind it'), 'item-bg', selected.bg, mono, (v) => editItem({ bg: v }))),
      'fill' in selected && h('p', { style: 'margin-top:8px' }, checkField(L('塗りつぶす', 'Filled'), 'item-fill', selected.fill, (v) => editItem({ fill: v }))),
      h('p', { style: 'margin-top:8px' }, checkField(L('隠す（出力しない）', 'Hide (left out of the sketch)'), 'item-hidden', selected.hidden, (v) => editItem({ hidden: v || undefined }))),
      textField(L('メモ', 'Note'), 'item-note', selected.note, (v) => editItem({ note: v || undefined })),
      h('h3', { style: 'margin-top:12px' }, L('画面に揃える', 'Align to the screen')),
      h('div', { class: 'row' }, button('⇤', place(0, null), { title: L('左端', 'Left') }), button('↔', place(0.5, null), { title: L('左右の中央', 'Centre across') }), button('⇥', place(1, null), { title: L('右端', 'Right') }),
        button('⤒', place(null, 0), { title: L('上端', 'Top') }), button('↕', place(null, 0.5), { title: L('上下の中央', 'Centre down') }), button('⤓', place(null, 1), { title: L('下端', 'Bottom') })),
      h('h3', { style: 'margin-top:12px' }, L('操作', 'Actions')),
      h('div', { class: 'row' }, button(L('奥へ', 'Backward'), () => reorder(-1), { disabled: ui.item === 0 }), button(L('手前へ', 'Forward'), () => reorder(1), { disabled: ui.item === screen.items.length - 1 }),
        button(L('複製', 'Duplicate'), duplicate), button(L('削除', 'Delete'), remove))]);

  return h('div', { class: 'full' }, help, h('div', { class: 'editor' }, left, stage, right));
}
export const showItem = (screen, item) => Object.assign(ui, { screen, item, reply: '', trial: null });
