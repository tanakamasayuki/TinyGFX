// "How it is made", on the Code tab: what the sketch is to be like, each choice
// with what it is for and what it costs. The sizes were measured on a CH32V003
// and an Arduino Uno with web/samples (docs/builder/CONCEPT.ja.md).
import { PANELS } from './panels.js';
import { inBands, surfaceOf } from './model.js';
import { boardOf } from './panel.js';
import { ROOM, ramOf } from './ram.js';
import { calledIn, fillsOf, inFolder } from './sketch.js';
import { L, button, checkField, h, selectField } from './ui.js';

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

  /** One way of drawing: what it does, what it is good for, what is then written. */
  const way = (id, on, title, choose, texts, lines, more) => h('div', { class: on ? 'on' : '' },
    h('div', { class: 'row' }, h('h3', {}, title), h('span', { class: 'grow' }),
      button(on ? L('使用中', 'In use') : L('これにする', 'Use this'), choose, { 'data-k': `way-${id}`, 'aria-pressed': String(on) })),
    h('ul', { class: 'has' }, texts.map((t) => h('li', {}, t))), lines && h('pre', {}, lines), more);
  /** The same for a panel that the user sets up. */
  const own = (id, title, texts, lines) => way(id, p.send === id, title, () => app.edit((q) => { q.panel.send = id; }), texts, calls(lines));
  const draw = calledIn('draw', project.screens[0]?.id ?? 'Main');
  const classes = code.form === 'class';
  const value = project.screens[0]?.items.find((it) => it.type === 'value' && !it.hidden)?.id ?? 'temp';
  const bands = inBands(p);
  const calls = (lines) => !classes && lines;  // a class is called the same in every way
  // A board of its own pins, or pins given to SPI or I2C, is neither of the two.
  const small = e && !boardOf(p) && !(['spi', 'i2c'].includes(p.bus.type) && (p.bus.sck ?? p.bus.sda) != null) && ramOf(project, { mono }, e, files);
  const over = small && Math.max(small.ch32v003, small.uno) > ROOM;
  const choices = e && [...new Set([...(mono ? [8, 16, 32] : [1, 2, 4, 8, 16, 32]), p.bandRows])].filter((n) => n && (!mono || n < e.height)).sort((x, y) => x - y);
  const count = e && bands && selectField(L('1 回に描く行数', 'Rows at a time'), 'band', p.bandRows,
    choices.map((n) => [n, L('{0} 行 — RAM {1} B、{2} 回に分けて', '{0} — RAM {1} B, {2} times over', n, ram(n), Math.ceil((mono ? e.height : height) / n))]), rows);

  return h('section', { class: 'card' }, h('h2', {}, L('作り方', 'How it is made')),
    say(L('変えると、下のスケッチがすぐに変わります。迷ったら、このままで大丈夫です。', 'The sketch below changes at once. When in doubt, leave it as it is.')),
    e && [h('h3', {}, L('描き方', 'Drawing')),
      h('div', { class: 'ways making' }, mono ? [
        way('whole', !bands, L('画面全体をためる', 'The whole screen in RAM'), () => bands && rows(0), [
          L('RAM を {0} B 使います。', 'Takes {0} B of RAM.', ram(e.height)),
          L('変わったところだけを送るので、速く描けます。ちらつきません。', 'Only what has changed is sent, so it is fast. Nothing flickers.'),
          L('描いたあと、display() で画面に送ります。', 'After drawing, display() sends it to the screen.')], calls(`${draw}(lcd);\npanel.display();`)),
        way('bands', bands, L('帯に分けて描く', 'In bands'), () => bands || rows(8), [
          L('RAM が 2 KB くらいのマイコン向けです。ちらつきません。', 'For a microcontroller with about 2 KB of RAM. Nothing flickers.'),
          L('描く関数が、帯の数だけ繰り返し呼ばれます。時間のかかる計算は、描く前に済ませます。', 'The drawing function is called once for every band. Do slow work before drawing, not in it.'),
          L('一部だけ描き直すときは、場所を付けます。', 'To draw only a part again, say where.')], calls(`panel.render(lcd, ${draw});\npanel.render(lcd, ${draw}, x, y, w, h);`), count)] : [
        way('direct', !bands, L('直接描く', 'Straight to the panel'), () => bands && rows(0), [
          L('バッファの RAM が要らず、プログラムもいちばん小さくなります。', 'Needs no RAM for a buffer, and makes the smallest program.'),
          L('変わった文字だけを、背景の色といっしょに上書きすれば、ちらつきません。', 'Write only the text that has changed, on the colour behind it, and nothing flickers.'),
          L('画面全体や重なった絵を描き直すと、消えてから描かれるのが見えます。', 'Drawing a whole screen again, or things that overlap, shows it being cleared first.')], calls(`${draw}(lcd);\nlcd.drawRightString(text, x, y, w);`)),
        way('bands', bands, L('帯に分けて描く', 'In bands'), () => bands || rows(1), [
          L('数行ずつ RAM に描いてから送ります。重なった絵も、画面全体の描き直しも、ちらつきません。', 'A few rows at a time are drawn in RAM and then sent. Overlapping things and whole screens can be drawn again without flicker.'),
          L('描く関数が、帯の数だけ繰り返し呼ばれます。時間のかかる計算は、描く前に済ませます。', 'The drawing function is called once for every band. Do slow work before drawing, not in it.'),
          L('行が多いほど速くなり、RAM を使います。プログラムは 0.7〜1.5 KB 大きくなります。', 'More rows are faster and take more RAM. The program grows by 0.7 to 1.5 KB.')], calls(`canvas.render(lcd, ${draw});\ncanvas.render(lcd, ${draw}, x, y, w, h);`), count)]),
      small && h('p', { class: 'dim', 'data-k': 'ram' }, L('RAM の目安: CH32V003 で約 {0} B、Arduino Uno で約 {1} B。どちらも 2,048 B のうち、{2} B までに収めます。自分で足す変数のぶんは別です。', 'RAM, roughly: {0} B on a CH32V003, {1} B on an Arduino Uno. Both have 2,048 B; keep within {2} B. What you add yourself comes on top.', small.ch32v003.toLocaleString(), small.uno.toLocaleString(), ROOM.toLocaleString()),
        over && h('strong', {}, bands ? L('このままでは、この 2 つには多すぎます。行数を減らしてください。ESP32 などでは問題ありません。', 'That is too much for these two: use fewer rows. An ESP32 or the like has no trouble with it.') : L('このままでは、この 2 つには多すぎます。帯に分けると減ります。ESP32 などでは問題ありません。', 'That is too much for these two: bands take less. An ESP32 or the like has no trouble with it.')))],
    !e && [h('h3', {}, L('描き方', 'Drawing')),
      say(L('自分で用意する panel に合わせて選びます。', 'Choose what suits the panel you set up yourself.')),
      h('div', { class: 'ways making' },
        !mono && own('direct', L('直接描く', 'Straight to the panel'), [
          L('描いたものがすぐに出るパネル用です。ST7789 など。', 'For a panel that shows things as they are drawn, such as an ST7789.')], `${draw}(lcd);`),
        own('display', L('画面全体をためる', 'The whole screen in RAM'), [
          L('画面全体のバッファを渡したパネル用です。SSD1306、CO5300 など。', 'For a panel that was given a buffer for the whole screen, such as an SSD1306 or a CO5300.'),
          L('描いたあと、display() で画面に送ります。', 'After drawing, display() sends it to the screen.')], `${draw}(lcd);\npanel.display();`),
        own('epaper', L('電子ペーパー', 'E-paper'), [
          L('画面全体のバッファを渡した電子ペーパー用です。SSD1681、SSD1677、JD79653A、IT8951。', 'For e-paper that was given a buffer for the whole screen: SSD1681, SSD1677, JD79653A, IT8951.'),
          L('画面を出すときは display() で全面を更新し、値を変えたときは displayFast() で点滅させずに書き直します。', 'A screen is shown with display(), which refreshes all of it. A value that changes is written with displayFast(), without a flash.')], `${draw}(lcd);\npanel.display();\npanel.displayFast();`),
        own('render', L('帯に分けて描く', 'In bands'), [
          L('場所を指定できる render() を持つパネル用です。SSD1306、IT8951、CO5300。', 'For a panel whose render() can do a part of the screen: SSD1306, IT8951, CO5300.'),
          L('描く関数が、帯の数だけ繰り返し呼ばれます。時間のかかる計算は、描く前に済ませます。', 'The drawing function is called once for every band. Do slow work before drawing, not in it.')], `panel.render(lcd, ${draw});\npanel.render(lcd, ${draw}, x, y, w, h);`))],
    project.screens.length > 0 && [h('h3', {}, L('書き方', 'Form')),
      h('div', { class: 'ways making' },
        way('plain', !classes, L('画面ごとの関数', 'A function for each screen'), () => set({ form: 'plain' }), [
          L('TinyGFX の描画関数を並べただけです。いちばん短く、どこでも自由に書き換えられます。', 'Plain TinyGFX calls and nothing else: the shortest, and easy to change anywhere.'),
          L('値を書き換える行は、自分で書きます。描き方を変えると、その行も変わります。', 'You write the lines that change a value. With another way of drawing, they change too.')], `${draw}(lcd);`),
        way('class', classes, L('画面ごとのクラス', 'A class for each screen'), () => set({ form: 'class' }), [
          L('値を変える 1 行は、どの描き方でも同じです。同じ値なら何も描きません。', 'One line changes a value, the same for every way of drawing. A value that has not changed is not drawn.'),
          L('値を覚えているので、ほかの画面から戻しても、今の値が出ます。', 'It remembers its values, so coming back from another screen shows them as they are now.'),
          L('手で書くより、見本で最大 170 B 大きくなります。', 'In the examples it takes up to 170 B more than writing it by hand.')],
        `mainScreen.show();\nmainScreen.${value}("…");`))],
    h('h3', {}, L('ファイルの分け方', 'Files')),
    say(L('書き方とは別に選べます。クラスなら、どう分けても大きさはほとんど同じです。関数は、分けると見本で最大 0.3 KB 大きくなり、変わる文字の分の RAM も使います。', 'This goes with either form. A class takes about the same flash either way. A function for each screen takes up to 0.3 KB more in the examples once divided, and RAM for the texts that change.')),
    h('div', { class: 'ways making' },
      way('one', !inFolder(project), L('.ino だけ', 'The .ino alone'), () => set({ files: 'one' }), [
        L('1 つのファイルに全部入ります。コピーして貼るだけで使えます。', 'Everything is in one file: copy it, paste it, and it runs.'),
        L('出したあとで画面を直したら、変わった所を自分で写します。', 'When a screen changes later, you copy over what is different.')], `${project.name}.ino`),
      way('two', code.files === 'two', L('1 つだけ分ける', 'One file beside it'), () => set({ files: 'two' }), [
        L('.ino はあなたが書くファイル、Screens.h はツールが書くファイルです。', 'The .ino is what you write, Screens.h is what this page writes.'),
        L('画面を直して保存し直しても、.ino はそのまま残ります。', 'When a screen changes, save again: the .ino stays as it is.')], `${project.name}.ino\nScreens.h`),
      way('each', code.files === 'each', L('画面ごとに分ける', 'A file for each screen'), () => set({ files: 'each' }), [
        L('.ino はそのまま残り、直した画面のファイルだけが変わります。', 'The .ino stays as it is, and only the file of the screen you changed is different.'),
        L('画面が何枚もあるときや、Git で差分を見るときに向いています。', 'Good for several screens, and for looking at the differences in Git.')],
      `${project.name}.ino\nScreens.h\nMainScreen.h …\nDisplay.h\nDisplayData.h`)),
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
          spi: L('「速く」は、32 画素ずつまとめて送ります。ESP32 のように、まとめて送ると速いマイコンに向きます。スタックを 64 B 使います。', '"Faster" sends 32 pixels at a time. Good where sending in blocks is faster, as on an ESP32. Takes 64 B of stack.') }[fills])]));
}
