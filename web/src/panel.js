// The "Panel" tab: which panel it is, and what it is wired to.
import { BOARDS, BUS_TYPES, busOf, inWhole, newProject, normalize, panelDefaults, surfaceOf } from './model.js';
import { PANELS } from './panels.js';
import { pictureOf } from './editor.js';
import { L, button, checkField, docLink, fold, guide, h, numField, paint, panelNote, selectField, textField } from './ui.js';

const ui = { choosing: false, kind: 'all', query: '' };
/** Another project: show its panel, not the list. */
export const resetPanel = () => { Object.assign(ui, { choosing: false, kind: 'all', query: '' }); };

const entryOf = (id) => PANELS.find((x) => x.id === id);
export const boardOf = (p) => BOARDS.find((b) => b.panel.id === p.id && b.panel.bus.dc === p.bus?.dc && b.panel.bus.cs === p.bus?.cs);
const inches = (e) => (e.inch ? L('{0} インチ', '{0} inch', e.inch) : '');
const kindOf = (e) => (e.mono ? L('モノクロ', 'Monochrome') : L('カラー', 'Colour'));
const variantOf = (e) => (e.id.split('_')[2] ? ` ${e.id.split('_')[2]}` : '');

/** The panel in use, in a few words. */
export function panelName(p) {
  if (p.undecided) return L('まだ選んでいません', 'not chosen yet');
  const e = entryOf(p.id);
  return boardOf(p)?.label ?? (e ? `${e.driver} ${e.width}×${e.height}${variantOf(e)}` : L('自分で用意', 'Set up by the sketch'));
}

/** The ways of drawing, by their name in `panel.send`. */
export const sendName = (id) => ({ direct: L('直接描画', 'Direct drawing'), display: L('全画面バッファ', 'Whole-screen buffer'),
  epaper: L('電子ペーパー（全画面バッファ）', 'E-paper: whole-screen buffer'), render: L('帯バッファ', 'Band buffer') })[id];

/** The module as it looks, `k` pixels to the inch, so that sizes can be compared at a glance. */
export function drawing(e, k, { rotation = 0, board = false, canvas = null, most = 999 } = {}) {
  const [w, h2] = rotation & 1 ? [e.height, e.width] : [e.width, e.height];
  const long = e.round ? w : Math.hypot(w, h2);
  const scale = Math.min(k * (parseFloat(e.inch) || long / 150) / long, most / Math.max(w, h2));
  const glass = h('span', { class: `glass ${e.mono ? 'mono' : 'color'}${e.round ? ' round' : ''}`, style: `width:${Math.round(w * scale)}px;height:${Math.round(h2 * scale)}px` });
  if (canvas) { canvas.style.cssText = 'width:100%;height:100%'; glass.append(canvas); }
  return h('span', { class: `module ${board ? 'board' : e.mono ? 'blue' : 'green'}${e.round ? ' round' : ''} turn${rotation}`, 'aria-hidden': 'true' }, glass);
}

function gallery(app, p, choose) {
  const now = !p.undecided && boardOf(p);
  const words = ui.query.toLowerCase().replaceAll('×', 'x').split(/\s+/).filter(Boolean);
  const card = (id, e, board) => {
    const name = board ? board.label : `${e.driver}${variantOf(e)}`;
    const note = board ? L('ピンの番号も一緒に入ります。', 'The pin numbers are filled in, too.') : panelNote(e);
    const facts = `${board ? `${e.width}×${e.height}・` : ''}${kindOf(e)}・${!board && e.mono ? 'I2C / SPI' : 'SPI'}`;
    const kinds = ['all', e.mono ? 'mono' : 'color', ...(board ? ['board'] : [])];
    const text = `${name} ${e.id} ${e.width}x${e.height} ${e.inch ?? ''} ${inches(e)} ${facts} ${note} ${board ? 'esp32' : ''} ${e.mono ? 'oled' : 'tft lcd'}`.toLowerCase();
    if (!kinds.includes(ui.kind) || !words.every((x) => text.includes(x))) return null;
    return h('button', { type: 'button', class: 'panel', 'data-k': `panel-${id}`, 'aria-pressed': String(board ? now === board : !p.undecided && !now && p.id === e.id), onclick: () => choose(id) },
      h('span', { class: 'bench' }, drawing(e, 52, { board: !!board, most: 104 })),
      h('strong', {}, board ? name : `${e.driver} ${e.width}×${e.height}`, !board && variantOf(e) && h('small', {}, variantOf(e))), h('span', {}, inches(e) || '—'), h('span', { class: 'dim' }, facts), h('span', { class: 'dim' }, note));
  };
  const group = (title, lead, cards, cls = '') => {
    const shown = cards.filter(Boolean);
    return shown.length > 0 && [h('h3', { style: 'margin-top:14px' }, title), h('p', { class: 'dim' }, lead), h('div', { class: `panels ${cls}` }, shown)];
  };
  const groups = [
    group(L('ボード', 'Boards'), L('パネルが付いているボードです。配線の設定は要りません。', 'Boards with a panel on them. There is no wiring to set.'), BOARDS.map((b) => card(`board:${b.id}`, entryOf(b.panel.id), b)), 'boards'),
    group(L('カラー液晶', 'Colour LCDs'), L('絵の大きさは、実物の大きさの比になっています。', 'The drawings are to scale with each other.'), PANELS.filter((e) => !e.mono).map((e) => card(e.id, e))),
    group(L('モノクロ OLED', 'Monochrome OLEDs'), L('4 ピンのものは I2C、7 ピンのものは SPI です。', 'One with 4 pins is I2C, one with 7 is SPI.'), PANELS.filter((e) => e.mono).map((e) => card(e.id, e)))].filter(Boolean);
  const chip = (id, text) => button(text, () => { ui.kind = id; app.render(); }, { class: 'chip', 'aria-pressed': String(ui.kind === id), 'data-k': `kind-${id}` });
  return h('section', { class: 'card' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, L('パネルを選ぶ', 'Choose the panel')), !p.undecided && button(L('閉じる', 'Close'), () => { ui.choosing = false; app.render(); })),
    h('div', { class: 'row chips' }, chip('all', L('すべて', 'All')), chip('board', L('ボード', 'Boards')), chip('color', L('カラー', 'Colour')), chip('mono', L('モノクロ', 'Monochrome')),
      h('input', { type: 'search', 'data-k': 'panel-query', value: ui.query, placeholder: L('1.3、240x240、ST7789 など', '1.3, 240x240, ST7789 …'), 'aria-label': L('パネルを探す', 'Search the panels'), oninput: (e) => { ui.query = e.target.value; app.render(); } })),
    fold('panel-which', L('どれなのか、わからないとき', 'Not sure which one it is?'), h('ul', {},
      h('li', {}, L('商品のページか基板の裏に、ドライバの名前（ST7789、SSD1306 など）と画素数があります。両方が合うものを選びます。', 'The shop’s page or the back of the board names the driver (ST7789, SSD1306 …) and the resolution. Choose the one where both match.')),
      h('li', {}, L('白や青の文字だけが出る 0.96 インチは、ほとんどが SSD1306 128×64 です。1.3 インチは、SSD1306 と書いてあっても SH1106 のことがよくあります。', 'A 0.96 inch one with white or blue text is nearly always SSD1306 128×64. A 1.3 inch one is often SH1106, even when it says SSD1306.')),
      h('li', {}, L('名前と画素数が同じものが 2 つあるときは、まず名前に何も付いていないほうを選び、絵がおかしければ、もう片方にします。', 'Where two have the same name and resolution, start with the one that has nothing after its name, and take the other if the picture is wrong.')),
      h('li', {}, L('一覧に無いときは、同じドライバで画素数の近いものでは正しく映りません。「使わない」を選び、lcd はスケッチで用意します。', 'If yours is not here, one with the same driver and a similar size will not do. Choose "None" and set up lcd in the sketch.'))), { class: 'plain' }),
    groups, !groups.length && h('p', { class: 'dim' }, L('見つかりません。', 'Nothing found.')),
    h('h3', { style: 'margin-top:14px' }, L('その他', 'Other')),
    h('p', { class: 'dim' }, L('一覧に無いパネル、電子ペーパー、AMOLED はこちらです。大きさと描き方を選び、lcd はスケッチに自分で書きます。', 'For a panel that is not in the list, e-paper and AMOLED. Choose its size and how it is drawn, and write lcd into the sketch yourself.')),
    button(L('使わない（lcd は自分で用意）', 'None (I set up lcd myself)'), () => choose('custom'), { 'data-k': 'panel-custom', 'aria-pressed': String(p.id === 'custom') }));
}

/** What goes where, as on a wiring diagram. */
function wires(p, e) {
  const b = p.bus;
  const at = (pin, name) => (Number.isInteger(pin) && pin >= 0 ? `GPIO ${pin}` : name ? L('ボードの {0}', 'the board’s {0}', name) : null);
  const rows = [['VCC', 'red', '3.3V'], ['GND', 'black', 'GND'],
    ...(b.type.endsWith('spi') ? [['SCK / SCL / CLK', 'orange', at(b.sck, 'SCK')], ['MOSI / SDA / DIN', 'gold', at(b.mosi, 'MOSI')], ['DC / RS / A0', 'green', at(b.dc)], ['CS', 'blue', at(b.cs)]]
      : [['SCL', 'orange', at(b.scl, 'SCL')], ['SDA', 'gold', at(b.sda, 'SDA')]]),
    ['RST / RES', 'purple', at(p.rst)], ...(e.mono ? [] : [['BL / LED', 'gray', at(p.backlight?.pin) ?? '3.3V']])];
  return h('table', { class: 'wires' }, h('thead', {}, h('tr', {}, h('th', {}, L('パネル', 'Panel')), h('th', {}), h('th', {}, L('マイコン', 'Microcontroller')))),
    h('tbody', {}, rows.map(([from, color, to]) => h('tr', {}, h('td', {}, from), h('td', {}, to ? h('span', { class: 'wire', style: `background:${color}` }) : ''), h('td', { class: to ? '' : 'dim' }, to ?? L('つながない', 'not connected'))))));
}

export function panelView(app) {
  const { project } = app;
  const p = project.panel;
  const e = entryOf(p.id);
  const set = (patch) => app.edit((q) => { Object.assign(q.panel, patch); q.panel = normalize({ ...q, fonts: [], images: [], files: [], screens: [] }).panel; });
  const setBus = (patch) => set({ bus: { ...p.bus, ...patch } });
  const board = boardOf(p);
  const pin = (label, k, o = {}) => numField(label, `bus-${k}`, p.bus[k], (v) => setBus({ [k]: v }), { min: -1, max: 255, ...o });
  const unset = L('（パネルの既定）', '(panel default)');
  const tri = (label, k, yes, no) => selectField(label, `panel-${k}`, p[k], [[undefined, unset], [true, yes], [false, no]],
    (v) => app.edit((q) => { if (v === undefined) delete q.panel[k]; else q.panel[k] = v; }));
  const none = L('なし', 'none');
  const boardPins = L('ボードの既定', "board's own");

  const choose = (id) => {
    app.edit((q) => {
      const { width, height, mono, round } = surfaceOf(q);
      const preset = BOARDS.find((x) => `board:${x.id}` === id)?.panel;
      q.panel = normalize({ ...newProject(), panel: id === 'custom' ? { id, width, height, mono, round } : preset ?? panelDefaults(id) }).panel;
    });
    ui.choosing = false;
    document.getElementById('view').scrollTop = 0;
  };
  const screen = project.screens[0];
  const now = h('section', { class: 'card now' },
    e && h('div', { class: 'bench' }, drawing(e, 130, { rotation: p.rotation, board: !!board, most: 200, canvas: screen && paint(h('canvas'), pictureOf(project, screen, app.ctx)) })),
    h('div', { class: 'grow' }, h('p', { class: 'dim', style: 'margin:0' }, L('今のパネル', 'The panel now')), h('h2', { 'data-k': 'panel-name' }, panelName(p)),
      e && h('p', {}, [inches(e), `${e.width}×${e.height}`, kindOf(e), board && e.driver].filter(Boolean).join('・')),
      h('p', { class: 'dim' }, e ? panelNote(e) : L('スケッチには、フォントと画面だけが出ます。', 'The sketch will hold only the fonts and the screens.')),
      h('div', { class: 'fields' },
        e && selectField(L('向き', 'Rotation'), 'rotation', p.rotation, [0, 1, 2, 3].map((r) => [r, `${r} — ${r & 1 ? `${e.height}×${e.width}` : `${e.width}×${e.height}`}`]), (v) => set({ rotation: v, ...(!e.mono && inWhole(p) && { bandRows: 32767 }) })),
        !e && [numField(L('幅', 'Width'), 'c-w', p.width, (v) => set({ width: v }), { min: 1, max: 2048 }), numField(L('高さ', 'Height'), 'c-h', p.height, (v) => set({ height: v }), { min: 1, max: 2048 }),
          checkField(L('モノクロ', 'Monochrome'), 'c-mono', p.mono, (v) => set({ mono: v, send: ['epaper', 'render'].includes(p.send) ? p.send : undefined })),
          p.width === p.height && checkField(L('丸い', 'Round'), 'c-round', p.round, (v) => set({ round: v })),
          selectField(L('描き方', 'Drawing'), 'c-send', p.send, ['direct', 'display', 'epaper', 'render'].filter((id) => id !== 'direct' || !p.mono).map((id) => [id, sendName(id)]), (v) => set({ send: v }))]),
      !e && h('p', { class: 'dim', style: 'margin:12px 0 0' }, L('電子ペーパー（SSD1681、SSD1677、JD79653A、IT8951）と AMOLED（CO5300）の lcd の書き方: ', 'How to write lcd for e-paper (SSD1681, SSD1677, JD79653A, IT8951) and AMOLED (CO5300): '), docLink('BUILDER', L('説明の例 13', 'example 13 of the guide'), 'own-panel')),
      !ui.choosing && h('p', { style: 'margin:12px 0 0' }, button(L('ほかのパネルを選ぶ', 'Choose another panel'), () => { ui.choosing = true; app.render(); }, { 'data-k': 'panel-change' }))));

  const help = guide('panel', L('使い方', 'How to'), L('使うパネルと、つないだピンを決めます。', 'Say which panel you use, and which pins it is on.'), [
    L('下の一覧から、持っているパネルかボードを選びます。大きさや名前で絞り込めます。', 'Choose your panel or board from the list below. Search by size or name.'),
    L('「配線」に、パネルの各ピンをつないだマイコンのピン番号を入れます。その下か横の表が、つなぎ方です。', 'Under "Wiring", enter the microcontroller pin each panel pin goes to. The table there shows the wiring.'),
    L('「向き」で、縦長と横長を選びます。画面を並べる前に決めておくと、やり直しがありません。', 'Choose upright or sideways under "Rotation". Decide before laying out screens, and nothing has to be moved later.')],
  h('p', { class: 'dim' }, L('絵がずれる、色が違う、裏返しになるとき: ', 'Picture shifted, wrong colours, mirrored: '), docLink('PANEL_TUNING', L('映りの直し方', 'how to put it right'))));
  if (p.undecided) return h('div', { class: 'page' }, help, gallery(app, p, choose));
  if (!e) return h('div', { class: 'page' }, help, now, ui.choosing && gallery(app, p, choose), app.next('fonts'));

  const b = p.bus;
  const wiring = h('section', { class: 'card' }, h('h2', {}, L('配線', 'Wiring')),
    h('p', { class: 'dim' }, board ? L('ボードの中でつながっているので、このままで使えます。', 'These are connected inside the board; leave them as they are.')
      : L('はじめに入っている番号は例です。つないだとおりに直します。−1 は「つながっていない」です。', 'The numbers to begin with are examples: change them to what you connected. −1 means "not connected".')),
    h('div', { class: 'wiring' }, h('div', { class: 'fields' },
      selectField(L('接続', 'Connection'), 'bus', b.type, BUS_TYPES[e.mono ? 'mono' : 'color'].map((t) => [t, { spi: 'SPI', softspi: L('ピン（ソフトウェア SPI）', 'Pins (software SPI)'), i2c: 'I2C', softi2c: L('ピン（ソフトウェア I2C）', 'Pins (software I2C)') }[t]]), (v) => set({ bus: busOf(v, b) }), { class: 'wide' }),
      h('p', { class: 'dim wide', style: 'margin:0' }, b.type.startsWith('soft') ? L('どのピンでも使えますが、遅くなります。ボードの SPI / I2C のピンにつないだときは、そちらを選びます。', 'Works on any pins, but slowly. If it is on the board’s own SPI / I2C pins, choose that instead.')
        : L('ボードで決まっている SPI / I2C のピンを使います。速く描けます。', 'Uses the SPI / I2C pins the board sets aside. This is the fast way.')),
      b.type === 'softspi' && [pin('SCK', 'sck', { min: 0 }), pin('MOSI / SDA', 'mosi', { min: 0 })],
      b.type.endsWith('spi') && [pin('DC', 'dc', { min: 0 }), pin('CS', 'cs')],
      b.type === 'softi2c' && [pin('SDA', 'sda', { min: 0 }), pin('SCL', 'scl', { min: 0 })],
      b.type.endsWith('i2c') && selectField(L('アドレス', 'Address'), 'bus-address', b.address, [0x3c, 0x3d, ...([0x3c, 0x3d].includes(b.address) ? [] : [b.address])].map((a) => [a, `0x${a.toString(16).toUpperCase()}`]), (v) => setBus({ address: v })),
      numField('RST', 'rst', p.rst, (v) => set({ rst: v }), { min: -1, max: 255 }),
      b.type === 'spi' && numField(L('クロック（MHz）', 'Clock (MHz)'), 'bus-freq', b.freq / 1e6, (v) => setBus({ freq: v * 1e6 }), { min: 1, max: 80 }),
      numField(L('バックライト', 'Backlight'), 'bl', p.backlight?.pin, (v) => set({ backlight: v === null || v < 0 ? null : { pin: v, on: p.backlight?.on ?? 1 } }), { min: -1, max: 255, empty: none }),
      p.backlight && selectField(L('点灯', 'Lit when'), 'bl-on', p.backlight.on, [[1, 'HIGH'], [0, 'LOW']], (v) => set({ backlight: { ...p.backlight, on: v } }))),
    !board && wires(p, e)),
    fold('panel-details', L('映りがおかしいとき・細かい設定', 'When the picture is wrong, and other settings'), [h('div', { class: 'fields' },
      tri(L('色の反転', 'Inversion'), 'invert', L('反転する', 'On'), L('反転しない', 'Off')),
      !e.mono && [tri(L('色の並び（赤と青が逆のとき）', 'Colour order (red and blue swapped)'), 'bgr', 'BGR', 'RGB'),
        selectField(L('鏡像', 'Mirror'), 'mirror', p.mirror ? `${+p.mirror[0]}${+p.mirror[1]}` : '', [['', unset], ['00', L('なし', 'None')], ['10', L('左右', 'Left-right')], ['01', L('上下', 'Up-down')], ['11', L('両方', 'Both')]], (v) => set({ mirror: v ? [v[0] === '1', v[1] === '1'] : null })),
        numField(L('ずれ x（回転 0）', 'Offset x (rotation 0)'), 'off-x', p.offset?.[0], (v) => set({ offset: v === null ? null : [v, p.offset?.[1] ?? 0] }), { empty: unset }),
        numField(L('ずれ y（回転 0）', 'Offset y (rotation 0)'), 'off-y', p.offset?.[1], (v) => set({ offset: v === null ? null : [p.offset?.[0] ?? 0, v] }), { empty: unset })],
      e.mono && [numField(L('横のずれ', 'Column offset'), 'col-off', p.columnOffset, (v) => set({ columnOffset: v }), { min: 0, max: 255, empty: unset }),
        numField(L('明るさ（0〜255）', 'Contrast (0–255)'), 'contrast', p.contrast, (v) => set({ contrast: v }), { min: 0, max: 255, empty: unset })],
      b.type === 'spi' && [pin(L('SCK（ESP32 など）', 'SCK (ESP32 etc.)'), 'sck', { empty: boardPins }), pin('MISO', 'miso', { empty: none }), pin('MOSI', 'mosi', { empty: boardPins })],
      b.type === 'i2c' && [pin(L('SDA（ESP32 など）', 'SDA (ESP32 etc.)'), 'sda', { empty: boardPins }), pin('SCL', 'scl', { empty: boardPins }), numField(L('クロック（kHz）', 'Clock (kHz)'), 'bus-clock', b.clock && b.clock / 1000, (v) => setBus({ clock: v === null ? null : v * 1000 }), { min: 10, max: 5000, empty: boardPins })],
      textField(L('黙らせる CS（同じバスの SD など）', 'Other CS pins to hold high (an SD card)'), 'deselect', p.deselect.join(', '), (v) => set({ deselect: v.split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isInteger) })))]));
  return h('div', { class: 'page' }, help, now, ui.choosing ? gallery(app, p, choose) : wiring, app.next('fonts'));
}
