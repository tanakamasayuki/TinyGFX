// The first tab: what this is, the way through it, and the examples.
import { FILE_SUFFIX, normalize } from './model.js';
import { compile } from './compile.js';
import { pictureOf } from './editor.js';
import { drawing, panelName } from './panel.js';
import { PANELS } from './panels.js';
import { Surface } from './raster.js';
import { tools } from './sources.js';
import { L, button, docLink, h, paint } from './ui.js';

const SAMPLES = () => [
  ['ColorDisplay', L('カラーの画面', 'A colour screen'), L('温度と湿度、電池の残り、グラフの場所。いちばん参考になる例です。', 'Temperature, humidity, battery and room for a graph. The best one to learn from.')],
  ['MonoDisplay', L('小さな OLED の画面', 'A small OLED screen'), L('128×64 のモノクロに、大きな値と日本語の見出し。', 'A large value and Japanese labels on a 128×64 monochrome panel.')],
  ['RoomScreens', L('何枚かの画面とダイアログ', 'Several screens and a dialog'), L('OLED に画面 2 枚と警告のダイアログ。画面ごとのクラスで書き出します。', 'Two screens on an OLED and a warning over them. Comes out as a class for each screen.')],
  ['MinimalDisplay', L('初期化とフォントだけ', 'Setup and a font only'), L('画面は作らず、スケッチから直接描くとき。いちばん小さな形です。', 'No screen: the sketch draws by itself. The smallest there is.')]];

const loaded = new Map();  // name -> a promise of the example, compiled
function load(name) {
  if (!loaded.has(name)) {
    loaded.set(name, (async () => {
      const project = normalize(JSON.parse(await (await fetch(`samples/${name}${FILE_SUFFIX}`)).text()));
      return { project, ctx: await compile(project, tools) };
    })());
    loaded.get(name).catch(() => loaded.delete(name));
  }
  return loaded.get(name);
}

function sampleCard(app, [name, title, text]) {
  const picture = h('span', { class: 'bench' });
  const facts = h('span', { class: 'dim' });
  load(name).then(({ project, ctx }) => {
    let s;
    if (project.screens.length) s = pictureOf(project, project.screens[0], ctx);
    else {
      s = new Surface(160, 120);
      s.drawText(ctx.fonts.values().next().value, 'Hello', 8, 8, 1, 0xffff);
    }
    picture.append(paint(h('canvas', { style: s.width < 200 ? 'width:160px' : 'width:130px;image-rendering:auto' }), s));
    facts.textContent = panelName(project.panel);
  }, (e) => { console.warn(e); });
  return h('div', { class: 'sample-card' }, picture, h('strong', {}, title), facts, h('span', { class: 'dim grow' }, text),
    button(L('この見本を開く', 'Open this example'), () => app.openSample(name), { 'data-k': `sample-${name}` }));
}

/** The first example on its panel: what comes out of all this. */
function shown() {
  const place = h('div', { class: 'bench' });
  load('ColorDisplay').then(({ project, ctx }) => {
    const e = PANELS.find((x) => x.id === project.panel.id);
    place.append(drawing(e, 130, { canvas: paint(h('canvas'), pictureOf(project, project.screens[0], ctx)) }));
  }, () => place.remove());
  return place;
}

export function startView(app) {
  const { project: p } = app;
  const { undecided } = p.panel;
  const count = (list) => (list.length ? list.map((x) => x.id).join(', ') : L('まだありません', 'none yet'));
  const step = (n, tab, title, text, state, o = {}) => h('li', {}, h('span', { class: 'num' }, n),
    h('div', { class: 'grow' }, h('strong', {}, title, o.optional && h('small', { class: 'dim' }, ` ${L('（無くてもよい）', '(optional)')}`)), h('div', { class: 'dim' }, text), state && h('div', { class: 'state' }, state)),
    button(o.label ?? L('開く', 'Open'), () => app.go(tab), { 'data-k': `go-${tab}`, class: o.main ? 'primary' : '' }));
  return h('div', { class: 'page' },
    h('section', { class: 'card hero' }, h('div', {}, h('h2', {}, L('小さな液晶や OLED の画面を、ブラウザで作る', 'Make screens for small LCDs and OLEDs in the browser')),
      h('p', {}, L('パネルの配線、フォント、画面の配置を決めると、そのまま動くスケッチが 1 つできます。中身は TinyGFX の描画関数だけなので、あとは自由に書き換えられます。', 'Set the wiring, the fonts and the layout of the screens, and get one sketch that runs as it is. It holds plain TinyGFX calls, so you can change it as you like.')),
      h('p', { class: 'dim', style: 'margin:0' }, L('インストールも登録も要りません。作ったものは、どこにも送信されません。', 'Nothing to install, no account. What you make is not sent anywhere.'), ' ', docLink('BUILDER', L('くわしい説明', 'The full guide')))), shown()),
    h('section', { class: 'card' }, h('h2', {}, L('進め方', 'The way through')),
      h('ol', { class: 'steps' },
        step('1', 'panel', L('パネル', 'Panel'), L('持っているパネルかボードを選び、つないだピンを入れます。', 'Choose your panel or board, and enter the pins it is on.'), panelName(p.panel), { main: undecided }),
        step('2', 'fonts', L('フォント', 'Fonts'), L('書体、大きさ、使う文字を選びます。使う文字だけが入るので小さくなります。', 'Choose the typeface, the size and the characters. Only what is used goes in, which keeps it small.'), count(p.fonts), { main: !undecided && !p.fonts.length }),
        step('3', 'images', L('画像・ファイル', 'Images, files'), L('アイコンや写真を入れます。音や Web ページなど、ほかのファイルも入ります。', 'Add icons and photos - and any other file, such as a sound or a web page.'), count([...p.images, ...p.files]), { optional: true }),
        step('4', 'screens', L('画面', 'Screens'), L('文字や図形をパネルの上に並べます。並べずに、スケッチから直接描いてもかまいません。', 'Arrange text and shapes on the panel. Or leave it, and draw from the sketch.'), count(p.screens), { optional: true, main: !undecided && p.fonts.length > 0 && !p.screens.length }),
        step('★', 'ai', L('AI に頼む', 'Ask an AI'), L('並べるのを、ChatGPT や Claude などに任せられます。言葉で頼んで、返事を貼るだけです。', 'Let ChatGPT, Claude or another do the arranging: ask in words, and paste the reply.'), null, { optional: true }),
        step('5', 'code', L('コード', 'Code'), L('スケッチを保存して、書き込みます。', 'Save the sketch, and upload it.'), `${p.name}.ino`, { main: !undecided && p.screens.length > 0 }))),
    h('section', { class: 'card' }, h('h2', {}, L('見本', 'Examples')), h('p', { class: 'dim' }, L('開いて、直しながら使い方を覚えられます。', 'Open one and change it to see how things work.')),
      h('div', { class: 'samples' }, SAMPLES().map((s) => sampleCard(app, s)))),
    h('section', { class: 'card' }, h('h2', {}, L('保存と続き', 'Saving, and going on later')), h('ul', { style: 'margin:0;padding-left:1.3em' },
      h('li', {}, L('作業中の内容は、このブラウザに自動で残ります。次に開くと続きから始まります。', 'Work in progress is kept in this browser, and is there again next time.')),
      h('li', {}, L('上の「保存」で、プロジェクトを 1 つのファイルにします。フォントも画像も入っています。スケッチと一緒に置いておくと安心です。', '"Save" at the top puts the project in one file, fonts and pictures included. Keep it with the sketch.')),
      h('li', {}, L('失敗しても、上の ↶ で戻せます。', 'Whatever goes wrong, ↶ at the top takes it back.')))));
}
