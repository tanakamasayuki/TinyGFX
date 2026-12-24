// "How it is made", on the Code tab: what the sketch is to be like, each choice
// with what it is for and what it costs. The sizes were measured on a CH32V003
// and an Arduino Uno with web/samples (docs/builder/CONCEPT.ja.md).
import { PANELS } from './panels.js';
import { surfaceOf } from './model.js';
import { calledIn, fillsOf } from './sketch.js';
import { L, button, checkField, h, selectField } from './ui.js';

export function makingCard(app) {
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
    h('ul', { class: 'has' }, texts.map((t) => h('li', {}, t))), h('pre', {}, lines), more);
  const draw = calledIn('draw', project.screens[0]?.id ?? 'Main');
  const bands = p.bandRows > 0;
  const choices = e && [...new Set([...(mono ? [8, 16, 32] : [1, 2, 4, 8, 16, 32]), p.bandRows])].filter((n) => n && (!mono || n < e.height)).sort((x, y) => x - y);
  const count = bands && selectField(L('1 回に描く行数', 'Rows at a time'), 'band', p.bandRows,
    choices.map((n) => [n, L('{0} 行 — RAM {1} B、{2} 回に分けて', '{0} — RAM {1} B, {2} times over', n, ram(n), Math.ceil((mono ? e.height : height) / n))]), rows);

  return h('section', { class: 'card' }, h('h2', {}, L('作り方', 'How it is made')),
    say(L('変えると、下のスケッチがすぐに変わります。迷ったら、このままで大丈夫です。', 'The sketch below changes at once. When in doubt, leave it as it is.')),
    e && [h('h3', {}, L('描き方', 'Drawing')),
      h('div', { class: 'ways making' }, mono ? [
        way('whole', !bands, L('画面全体をためる', 'The whole screen in RAM'), () => bands && rows(0), [
          L('RAM を {0} B 使います。', 'Takes {0} B of RAM.', ram(e.height)),
          L('変わったところだけを送るので、速く描けます。ちらつきません。', 'Only what has changed is sent, so it is fast. Nothing flickers.'),
          L('描いたあと、display() で画面に送ります。', 'After drawing, display() sends it to the screen.')], `${draw}(lcd);\npanel.display();`),
        way('bands', bands, L('帯に分けて描く', 'In bands'), () => bands || rows(8), [
          L('RAM が 2 KB くらいのマイコン向けです。ちらつきません。', 'For a microcontroller with about 2 KB of RAM. Nothing flickers.'),
          L('描く関数が、帯の数だけ繰り返し呼ばれます。時間のかかる計算は、描く前に済ませます。', 'The drawing function is called once for every band. Do slow work before drawing, not in it.'),
          L('一部だけ描き直すときは、場所を付けます。', 'To draw only a part again, say where.')], `panel.render(lcd, ${draw});\npanel.render(lcd, ${draw}, x, y, w, h);`, count)] : [
        way('direct', !bands, L('直接描く', 'Straight to the panel'), () => bands && rows(0), [
          L('バッファの RAM が要らず、プログラムもいちばん小さくなります。', 'Needs no RAM for a buffer, and makes the smallest program.'),
          L('変わった文字だけを、背景の色といっしょに上書きすれば、ちらつきません。', 'Write only the text that has changed, on the colour behind it, and nothing flickers.'),
          L('画面全体や重なった絵を描き直すと、消えてから描かれるのが見えます。', 'Drawing a whole screen again, or things that overlap, shows it being cleared first.')], `${draw}(lcd);\nlcd.drawRightString(text, x, y, w);`),
        way('bands', bands, L('帯に分けて描く', 'In bands'), () => bands || rows(1), [
          L('数行ずつ RAM に描いてから送ります。重なった絵も、画面全体の描き直しも、ちらつきません。', 'A few rows at a time are drawn in RAM and then sent. Overlapping things and whole screens can be drawn again without flicker.'),
          L('描く関数が、帯の数だけ繰り返し呼ばれます。時間のかかる計算は、描く前に済ませます。', 'The drawing function is called once for every band. Do slow work before drawing, not in it.'),
          L('行が多いほど速くなり、RAM を使います。プログラムは 0.7〜1.5 KB 大きくなります。', 'More rows are faster and take more RAM. The program grows by 0.7 to 1.5 KB.')], `canvas.render(lcd, ${draw});\ncanvas.render(lcd, ${draw}, x, y, w, h);`, count)])],
    h('h3', {}, L('スケッチに入れるもの', 'What goes into the sketch')),
    h('div', { class: 'making' },
      e && project.screens.length > 0 && [selectField(L('loop() の書き換え例', 'Examples in loop()'), 'code-example', code.example, [['first', L('1 つだけ', 'One')], ['all', L('最初の画面の、変わるもの全部', 'All that changes on the first screen')], ['none', L('なし', 'None')]], (v) => set({ example: v })),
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
