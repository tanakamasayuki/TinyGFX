// "How it is made", on the Code tab: what the sketch is to be like, each choice
// with what it is for and what it costs. The sizes were measured on a CH32V003
// and an Arduino Uno with web/samples (docs/builder/CONCEPT.ja.md).
import { PANELS } from './panels.js';
import { inBands, inWhole, surfaceOf } from './model.js';
import { boardOf, sendName } from './panel.js';
import { ROOM, ramOf } from './ram.js';
import { calledIn, fillsOf, inFolder } from './sketch.js';
import { L, button, checkField, h, selectField } from './ui.js';

/** Bytes. A buffer of 76,800 linked for an ESP32 and 115,200 did not (2026-12-26); an ESP32-S3 took 153,600. */
const PLAIN_ESP32 = 100000;

export function makingCard(app, files) {
  const { project } = app;
  const { panel: p, code } = project;
  const e = PANELS.find((x) => x.id === p.id);
  const { width, height, mono } = surfaceOf(project);
  const set = (o) => app.edit((q) => Object.assign(q.code, o));
  const rows = (n) => app.edit((q) => { q.panel.bandRows = n; });
  const ram = (n) => (n * (mono ? e.width / 8 : width * 2)).toLocaleString();
  const say = (...c) => h('p', { class: 'dim' }, c);
  const fills = fillsOf(p, mono);

  /**
   * One of several ways, chosen by a click anywhere on it. `facts` are [what, how it is here],
   * `calls` [what is to be done, the lines that do it], the same in each so that they can be compared.
   */
  const way = (group, id, on, title, choose, { lead, flow, facts = [], calls = [] }) => {
    const pick = () => { if (!on) choose(); };
    return h('div', { class: on ? 'on' : '', onclick: (ev) => { if (ev.target.tagName !== 'INPUT' && !String(getSelection())) pick(); } },
      h('div', { class: 'row' }, h('input', { type: 'radio', name: `way-${group}`, 'data-k': `way-${id}`, 'aria-label': title, checked: on, onchange: pick }), h('h3', {}, title)),
      flow, h('p', {}, lead),
      facts.length > 0 && h('dl', {}, facts.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      calls.map(([k, v]) => [h('div', { class: 'does' }, k), h('pre', {}, v)]));
  };
  const ways = (label, ...all) => h('div', { class: 'ways making', role: 'radiogroup', 'aria-label': label }, all);

  const bands = inBands(p) && !inWhole(p);
  const classes = code.form === 'class';
  const draw = calledIn('draw', project.screens[0]?.id ?? 'Main');
  const value = project.screens[0]?.items.find((it) => it.type === 'value' && !it.hidden)?.id ?? 'temp';
  const high = mono ? e?.height : height;
  const times = bands && e ? Math.ceil(high / p.bandRows) : 0;

  /** Where what is drawn goes: `by` is 'direct', 'whole' or 'bands'. */
  const flow = (by) => h('div', { class: `flow ${by}`, 'aria-hidden': 'true' }, h('code', {}, `${draw}()`), h('i', {}, '→'),
    by !== 'direct' && [h('span', { class: 'memory' }, h('b', {}), h('small', {}, 'RAM')), h('i', {}, '→')],
    h('span', { class: 'shown' }, h('b', {}), h('small', {}, L('画面', 'Display'))), by === 'bands' && h('small', { class: 'again' }, `↻ ${times ? `×${times}` : ''}`));
  const RAM = 'RAM', FLICKER = L('ちらつき', 'Flicker'), GOOD = L('向いているもの', 'Good for');
  const none = L('ちらつきません。描いている途中は見えません。', 'None. What is still being drawn is not seen.');
  const manner = {
    direct: { flow: flow('direct'), lead: L('描いたものが、描いた順にそのまま画面へ出ます。バッファは使いません。', 'What is drawn goes to the display at once, in the order it is drawn. There is no buffer.'),
      facts: [[RAM, L('バッファの分は 0 B。プログラムもいちばん小さくなります。', '0 B for a buffer. The program is the smallest, too.')],
        [FLICKER, L('全体を描き直すと、いったん消えてから描かれるのが見えます。文字だけを背景の色ごと上書きすれば、ちらつきません。', 'Drawing the whole screen again is seen: it is cleared first. Text written over the old one with the colour behind it does not flicker.')],
        [GOOD, L('まずはこれ。背景はそのままで、数字や文字だけが変わる画面。', 'Start with this one. Screens where only numbers and texts change.')]] },
    whole: { flow: flow('whole'), lead: L('画面と同じ大きさのバッファ（RAM）に全部描き、描き上がったものを送ります。{0} は 1 回だけ呼ばれます。', 'Everything is drawn in a buffer (RAM) as large as the screen, and sent when it is finished. {0} is called once.', `${draw}()`),
      facts: [[RAM, e ? L('{0} B（画面全体の分）', '{0} B, for the whole screen', ram(high)) : L('画面全体の分', 'For the whole screen')], [FLICKER, none],
        [GOOD, L('RAM に余裕があるとき。重なった絵やアニメーションもきれいに動きます。', 'When there is RAM to spare. Overlapping things and animation look right.')]] },
    bands: { flow: flow('bands'), lead: L('画面を横長の帯に分けます。帯 1 本分の小さなバッファに描いて送ることを、上から下まで繰り返します。そのたびに {0} が呼ばれるので、中では描くだけにします。', 'The screen is divided into bands. One band is drawn in a small buffer and sent, again and again from top to bottom. {0} is called for each of them, so only draw in it.', `${draw}()`),
      facts: [[RAM, e ? L('{0} B（{1} 行の分）', '{0} B, for {1} rows', ram(bands ? p.bandRows : mono ? 8 : 1), bands ? p.bandRows : mono ? 8 : 1) : L('帯 1 本の分', 'For one band')], [FLICKER, none],
        [GOOD, L('RAM が少ないけれど、重なった絵や画面全体を描き直したいとき。同じ絵を何度も描くので、全画面のバッファより時間がかかります。', 'Little RAM, but overlapping things or whole screens to draw again. The same is drawn several times over, so it takes longer than a buffer for the whole screen.')]] },
  };
  manner.epaper = { ...manner.whole, lead: L('全画面のバッファに描いてから送ります。画面を出すときは全面を更新し、値を変えたときは点滅の少ない部分更新を使います。', 'Everything is drawn in a buffer for the whole screen, then sent. A screen is shown with a full refresh, and a value that changes with a fast one.'),
    facts: [manner.whole.facts[0], [L('対応するパネル', 'Panels'), 'SSD1681, SSD1677, JD79653A, IT8951']] };
  /** The same for a panel that the user sets up; `models` are the ones it goes with. */
  const own = (id, by, models) => way('drawing', id, p.send === id, sendName(id), () => app.edit((q) => { q.panel.send = id; }),
    { ...manner[by], facts: models ? [...manner[by].facts, [L('対応するパネル', 'Panels'), models]] : manner[by].facts });

  // What the lines are for this way of drawing: a screen shown, and a value changed on it.
  const how = e ? (mono ? (bands ? 'render' : 'mono') : inBands(p) ? 'canvas' : 'direct') : p.send;
  const over = 'lcd.setFont(&…);\nlcd.setTextColor(…, …);\nlcd.drawString(text, x, y, w);';
  const [shows, changes] = {
    direct: [`${draw}(lcd);`, over],
    canvas: [`canvas.render(lcd, ${draw});`, `canvas.render(lcd, ${draw}, x, y, w, h);`],
    render: [`panel.render(lcd, ${draw});`, `panel.render(lcd, ${draw}, x, y, w, h);`],
    mono: [`${draw}(lcd);\npanel.display();`, `panel.render(lcd, ${draw}, x, y, w, h);`],
    display: [`${draw}(lcd);\npanel.display();`, `${over}\npanel.display();`],
    epaper: [`${draw}(lcd);\npanel.display();`, `${over}\npanel.displayFast();`],
  }[how];
  const SHOW = L('画面を出す', 'To show the screen'), CHANGE = L('値を書き換える', 'To change a value'), MADE = L('できるもの', 'What you get'), LATER = L('あとで直すと', 'Changing it later');
  const first = project.screens[0]?.id ?? 'Main';
  const cls = `${first[0].toUpperCase()}${first.slice(1)}${/screen$/i.test(first) ? '' : 'Screen'}`;
  const object = cls[0].toLowerCase() + cls.slice(1);

  // A board of its own pins, or pins given to SPI or I2C, is neither of the two.
  const small = e && !boardOf(p) && !(['spi', 'i2c'].includes(p.bus.type) && (p.bus.sck ?? p.bus.sda) != null) && ramOf(project, { mono }, e, files);
  const tooMuch = small && Math.max(small.ch32v003, small.uno) > ROOM;
  const choices = e && [...new Set([...(mono ? [8, 16, 32] : [1, 2, 4, 8, 16, 32, Math.ceil(height / 3)]), p.bandRows])].filter((n) => n && n < high).sort((x, y) => x - y);
  const count = e && bands && selectField(L('帯 1 本の行数', 'Rows in a band'), 'band', p.bandRows,
    choices.map((n) => [n, L('{0} 行 — RAM {1} B、{2} 回に分けて', '{0} — RAM {1} B, {2} times over', n, ram(n), Math.ceil(high / n))]), rows);

  return h('section', { class: 'card' }, h('h2', {}, L('作り方', 'How it is made')),
    say(L('変えると、下のスケッチがすぐに変わります。迷ったら、このままで大丈夫です。', 'The sketch below changes at once. When in doubt, leave it as it is.')),
    h('h3', {}, L('描き方', 'Drawing')),
    say(L('描いたものを、どうやって画面に出すかです。そのまま出す「直接描画」と、いったん RAM のバッファに描いてから送る方法があります。バッファは 1 枚で、全画面の分を持つ「全画面バッファ」か、帯 1 本分を上から順に使い回す「帯バッファ」を選べます。', 'How what is drawn gets to the display. "Direct drawing" sends it as it is. The other two draw in a buffer in RAM first, and then send that. There is one buffer: for the whole screen, or for one band and used again for the next.')),
    say(e && mono ? L('このパネルは縦 8 ドットをまとめて書き込むので、バッファが必要です。直接描画は選べません。', 'This panel takes 8 dots, one above the other, at a time. That needs a buffer, so direct drawing is not offered.')
      : e ? L('どれを選んでも、{0} の中身は同じです。変わるのは呼び方だけなので、あとから変えられます。', 'What is inside {0} is the same for all of them. Only how it is called differs, so you can change your mind later.', `${draw}()`)
        : L('自分で用意する panel に合わせて選びます。', 'Choose what suits the panel you set up yourself.')),
    e ? [ways(L('描き方', 'Drawing'),
      !mono && way('drawing', 'direct', !inBands(p), sendName('direct'), () => rows(0), manner.direct),
      way('drawing', 'whole', inWhole(p), sendName('display'), () => rows(mono ? 0 : height), manner.whole),
      way('drawing', 'bands', bands, sendName('render'), () => rows(mono ? 8 : 1), manner.bands)),
    !mono && say(L('バッファを使うと、プログラムは 0.7〜1.5 KB 大きくなります。', 'With a buffer the program grows by 0.7 to 1.5 KB.')),
    count && [count, say(L('行が多いほど繰り返しが減って速くなり、その分 RAM を使います。', 'More rows mean fewer rounds, which is faster, and take more RAM.'))],
    !mono && inWhole(p) && width * height * 2 > PLAIN_ESP32 && h('p', { class: 'warn' }, L('このバッファは、無印の ESP32 には大きすぎて入りません（約 100 KB まで）。ESP32-S3 などの RAM が多いマイコンを使うか、帯に分割してください。3 分割くらいの大きな帯なら、繰り返しも少なくて済みます。', 'This buffer is too large for the original ESP32, which has room for about 100 KB. Use one with more RAM, such as an ESP32-S3, or divide it into bands: with large ones, three or so, there is little to repeat.')),
      small && h('p', { class: 'dim', 'data-k': 'ram' }, L('RAM の目安: CH32V003 で約 {0} B、Arduino Uno で約 {1} B。どちらも 2,048 B のうち、{2} B までに収めます。自分で足す変数のぶんは別です。', 'RAM, roughly: {0} B on a CH32V003, {1} B on an Arduino Uno. Both have 2,048 B; keep within {2} B. What you add yourself comes on top.', small.ch32v003.toLocaleString(), small.uno.toLocaleString(), ROOM.toLocaleString()),
        tooMuch && h('strong', {}, bands ? L('このままでは、この 2 つには多すぎます。行数を減らしてください。ESP32 などでは問題ありません。', 'That is too much for these two: use fewer rows. An ESP32 or the like has no trouble with it.') : L('このままでは、この 2 つには多すぎます。帯に分割すると減ります。', 'That is too much for these two: bands take less.')))]
      : ways(L('描き方', 'Drawing'), !mono && own('direct', 'direct', L('ST7789 など、描いたものがすぐに出るもの', 'ST7789 and others that show things as they are drawn')),
        own('display', 'whole', L('SSD1306、CO5300 など', 'SSD1306, CO5300 and others')), own('epaper', 'epaper'),
        own('render', 'bands', 'SSD1306, IT8951, CO5300')),
    project.screens.length > 0 && [h('h3', {}, L('書き方', 'Form')),
      say(L('画面 1 枚を、どんな形のコードにするかです。出る絵は同じで、値が変わったときに誰が描き直すかが違います。', 'What a screen becomes in the code. The picture is the same; the difference is who draws a value again when it changes.')),
      ways(L('書き方', 'Form'),
        way('form', 'plain', !classes, L('画面ごとの関数', 'A function for each screen'), () => set({ form: 'plain' }), {
          lead: L('画面を描くだけの関数です。値は覚えません。どこを、いつ描き直すかは、自分で書きます。', 'A function that draws the screen and nothing else. It remembers no values. What to draw again, and when, is for you to write.'),
          facts: [[L('描き方を変えると', 'Another way of drawing'), L('値を書き換える行も、合わせて直します。', 'The lines that change a value have to follow.')],
            [L('大きさ', 'Size'), L('いちばん小さく、短いコードです。', 'The smallest and shortest.')],
            [GOOD, L('変わる値が少ない画面。TinyGFX の描画関数を見ながら、自由に書き換えたいとき。', 'Few values that change, or when you want to change the TinyGFX calls as you like.')]],
          calls: [[MADE, `void ${draw}(TinyGFX& g) { … }`], [SHOW, shows], [CHANGE, changes]] }),
        way('form', 'class', classes, L('画面ごとのクラス', 'A class for each screen'), () => set({ form: 'class' }), {
          lead: L('画面と、そこに出ている値を一緒に覚えておくクラスです。値を渡すと、変わったときだけ、その場所を描き直します。', 'A class that holds the screen together with the values on it. Give it a value, and it draws that place again, but only if the value has changed.'),
          facts: [[L('描き方を変えると', 'Another way of drawing'), L('呼ぶ側は何も変わりません。描き方に合わせた処理は、クラスの中に入っています。', 'Nothing changes where it is called. What the way of drawing needs is inside the class.')],
            [L('大きさ', 'Size'), L('見本では、関数で同じことを書くより最大 170 B 大きくなります。値を覚える RAM も使います。', 'In the examples, up to 170 B more than the same written with functions, and some RAM for the values.')],
            [GOOD, L('変わる値が多い画面や、画面を何枚も切り替えるとき。戻ってきた画面には、今の値が出ます。', 'Many values that change, or several screens. One you come back to shows the values as they are now.')]],
          calls: [[MADE, `class ${cls} {\n  void show();\n  void ${value}(const char* text);\n  … };`], [SHOW, `${object}.show();`], [CHANGE, `${object}.${value}(text);`]] }))],
    h('h3', {}, L('ファイルの分け方', 'Files')),
    say(L('書き方とは別に選べます。クラスなら、どう分けても大きさはほとんど同じです。関数は、分けると見本で最大 0.3 KB 大きくなり、変わる文字の分の RAM も使います。', 'This goes with either form. A class takes about the same flash either way. A function for each screen takes up to 0.3 KB more in the examples once divided, and RAM for the texts that change.')),
    ways(L('ファイルの分け方', 'Files'),
      way('files', 'one', !inFolder(project), L('.ino だけ', 'The .ino alone'), () => set({ files: 'one' }), {
        lead: L('1 つのファイルに全部入ります。コピーして貼るだけで使えます。', 'Everything is in one file: copy it, paste it, and it runs.'),
        facts: [[LATER, L('出したあとで画面を直したら、変わった所を自分で写します。', 'When a screen changes later, you copy over what is different.')]],
        calls: [[MADE, `${project.name}.ino`]] }),
      way('files', 'two', code.files === 'two', L('1 つだけ分ける', 'One file beside it'), () => set({ files: 'two' }), {
        lead: L('.ino はあなたが書くファイル、Screens.h はツールが書くファイルです。', 'The .ino is what you write, Screens.h is what this page writes.'),
        facts: [[LATER, L('画面を直して保存し直しても、.ino はそのまま残ります。', 'When a screen changes, save again: the .ino stays as it is.')]],
        calls: [[MADE, `${project.name}.ino\nScreens.h`]] }),
      way('files', 'each', code.files === 'each', L('画面ごとに分ける', 'A file for each screen'), () => set({ files: 'each' }), {
        lead: L('画面が何枚もあるときや、Git で差分を見るときに向いています。', 'Good for several screens, and for looking at the differences in Git.'),
        facts: [[LATER, L('.ino はそのまま残り、直した画面のファイルだけが変わります。', 'The .ino stays as it is, and only the file of the screen you changed is different.')]],
        calls: [[MADE, `${project.name}.ino\nScreens.h\n${cls}.h …\nDisplay.h\nDisplayData.h`]] })),
    h('h3', {}, L('スケッチに入れるもの', 'What goes into the sketch')),
    h('div', { class: 'making' },
      project.screens.length > 0 && [selectField(L('loop() の書き換え例', 'Examples in loop()'), 'code-example', code.example, [['first', L('1 つだけ', 'One')], ['all', L('最初の画面の、変わるもの全部', 'All that changes on the first screen')], ['none', L('なし', 'None')]], (v) => set({ example: v })),
        say(L('変わる値と「予約」の場所を書き直す行を、コメントで入れます。// を外して使います。', 'Lines that draw a value or a "Reserved" place again, as comments. Remove the // to use them.'))],
      checkField(L('print() を使えるようにする', 'Make print() available'), 'code-print', code.print, (v) => set({ print: v })),
      say(L('lcd.print(25) や printf() で書けます。位置は setCursor() で決め、左揃えだけです。約 0.5 KB 大きくなり、数を書くと、さらに整数で約 0.5 KB、小数で約 0.8 KB 増えます。', 'Write with lcd.print(25) or printf(). setCursor() says where, and text is always aligned left. It takes about 0.5 KB; printing a number takes about 0.5 KB more, or 0.8 KB with decimals.')),
      checkField(L('使っていない処理を省いて、小さくする', 'Leave out what is not used, for a smaller program'), 'code-trim', code.trim, (v) => set({ trim: v })),
      say(L('文字の拡大や背景色など、この画面で使っていないものを #define で外します。100〜160 B ほど小さくなります。あとから使うときは、その行を消します。', 'Takes out what these screens do not use, such as magnified text or a colour behind it, by a #define for each. Saves about 100 to 160 B. To use one later, delete its line.')),
      fills && [selectField(L('塗りつぶし', 'Fills'), 'code-fill', fills === 'mono' ? (code.fill === 'small' ? 'small' : '') : code.fill === 'fast' ? 'fast' : '', [['', L('標準', 'Standard')], fills === 'mono' ? ['small', L('小さいプログラム', 'Smaller program')] : ['fast', L('速く', 'Faster')]], (v) => set({ fill: v })),
        say({ mono: L('「小さいプログラム」は、1 画素ずつ塗ります。遅くなりますが、CH32V003 で約 200 B、Arduino Uno で約 570 B 小さくなります。', '"Smaller program" fills pixel by pixel: slower, but about 200 B smaller on a CH32V003 and 570 B on an Arduino Uno.'),
          bands: L('「速く」は、帯の中をまとめて塗ります。約 200 B 大きくなります。小さいマイコン（AVR、CH32V003）だけに効き、ほかでは初めから速いほうです。', '"Faster" fills a band in larger steps, for about 200 B more. It matters on small ones (AVR, CH32V003); others do so anyway.'),
          spi: L('「速く」は、32 画素ずつまとめて送ります。まとめて送ると速いマイコンに向きます。ESP32 では、初めから速いほうです。スタックを 64 B 使います。', '"Faster" sends 32 pixels at a time. Good where sending in blocks is faster. An ESP32 does so anyway. Takes 64 B of stack.') }[fills])]));
}
