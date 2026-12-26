// Project -> a sketch, the whole of what the page gives. A start and nothing
// more: plain TinyGFX calls, one for each item and in the order of the screen,
// for the user to change. It is not read back, so it needs no names to hold on to.
//
// It is one file, or a folder: then the .ino is the user's and is written once,
// and what is drawn is beside it, in one file or in one for each screen, that can
// be written again. In either, a screen is a function or a class.
import { PANELS } from './panels.js';
import { codesOf, inBands, inWhole, isName, makeName, shownOnly, surfaceOf } from './model.js';
import { boxOf } from './check.js';
import { Surface, anchorOf, drawItem, textTop } from './raster.js';
import { symbolOf } from './compile.js';
import { fileSource } from './files.js';

/** What a font, a picture or a file is called in the sketch, unless two would meet: fontBody. */
export const calledIn = (kind, id) => kind + id[0].toUpperCase() + id.slice(1);
const hex4 = (c) => `0x${c.toString(16).toUpperCase().padStart(4, '0')}`;
/** A C string literal. Text stays readable; what would end the literal does not. */
export const cString = (s) => `"${s.replace(/[\\"]/g, '\\$&').replace(/\?(?=\?)/g, '?\\')}"`;
/** A note as a comment: nothing in it may join the next line to it. */
const inComment = (s) => s.replace(/\?\?\//g, '?? /').replace(/[\\\s]+$/, '');
const heading = (t) => `\n// ---- ${t} ${'-'.repeat(Math.max(4, 70 - t.length))}\n\n`;

const BUS = {
  spi: { header: 'BusSPI', cls: 'TinyGFXBusSPI' },
  softspi: { header: 'BusSoftSPI', cls: 'TinyGFXBusSoftSPI' },
  i2c: { header: 'BusI2C', cls: 'TinyGFXBusI2C' },
  softi2c: { header: 'BusSoftI2C', cls: 'TinyGFXBusSoftI2C' },
};

function busLine(b) {
  const addr = `0x${(b.address ?? 0).toString(16).toUpperCase()}`;
  const args = {
    spi: () => `SPI, /*dc*/ ${b.dc}, /*cs*/ ${b.cs}, /*freq*/ ${b.freq}UL`,
    softspi: () => `/*sck*/ ${b.sck}, /*mosi*/ ${b.mosi}, /*dc*/ ${b.dc}, /*cs*/ ${b.cs}`,
    i2c: () => `Wire, /*address*/ ${addr}`,
    softi2c: () => `/*sda*/ ${b.sda}, /*scl*/ ${b.scl}, /*address*/ ${addr}`,
  }[b.type]();
  return `${BUS[b.type].cls} bus(${args});\n`;
}

function busBegin(b) {
  const given = (...v) => v.every((x) => Number.isInteger(x) && x >= 0);
  if (b.type === 'spi') {
    return given(b.sck, b.mosi)
      ? `  SPI.begin(/*sck*/ ${b.sck}, /*miso*/ ${b.miso ?? -1}, /*mosi*/ ${b.mosi});\n` : '  SPI.begin();\n';
  }
  if (b.type === 'i2c') {
    return (given(b.sda, b.scl) ? `  Wire.begin(/*sda*/ ${b.sda}, /*scl*/ ${b.scl});\n` : '  Wire.begin();\n')
      + (b.clock ? `  Wire.setClock(${b.clock}UL);\n` : '');
  }
  return '';
}

/** The one line each fixed shape becomes. */
function shape(it) {
  const c = hex4(it.color);
  const kind = it.fill ? 'fill' : 'draw';
  if (it.type === 'circle') return `g.${kind}Circle(${it.x}, ${it.y}, ${it.r}, ${c});`;
  if (it.type === 'line') {
    if (it.y === it.y2) return `g.drawFastHLine(${Math.min(it.x, it.x2)}, ${it.y}, ${Math.abs(it.x2 - it.x) + 1}, ${c});`;
    if (it.x === it.x2) return `g.drawFastVLine(${it.x}, ${Math.min(it.y, it.y2)}, ${Math.abs(it.y2 - it.y) + 1}, ${c});`;
    return `g.drawLine(${it.x}, ${it.y}, ${it.x2}, ${it.y2}, ${c});`;
  }
  return it.r > 0 ? `g.${kind}RoundRect(${it.x}, ${it.y}, ${it.w}, ${it.h}, ${it.r}, ${c});`
    : `g.${kind}Rect(${it.x}, ${it.y}, ${it.w}, ${it.h}, ${c});`;
}

/**
 * The values whose box shows, as the screen behind it is of another colour. Only
 * these are drawn with a width: it costs up to 256 bytes. What is behind a screen
 * without a background is not known, so the same is drawn over two colours.
 */
function boxesIn(screen, { width, height, mono }, ctx) {
  const shown = new Set();
  if (!screen.items.some((it) => it.type === 'value' && it.bg != null)) return shown;
  const under = [0, 0xffff].map((c) => { const s = new Surface(width, height, mono); s.fillRect(0, 0, width, height, screen.background ?? c); return s; });
  for (const it of screen.items) {
    const f = it.type === 'value' && it.bg != null && ctx.fonts.get(it.font);
    if (f) {
      const box = new Surface(width, height, mono);
      box.fillRect(it.x, textTop(f, it), it.w, f.lineHeight * it.size, 0xffff);
      const color = mono ? (it.bg ? 0xffff : 0) : it.bg;
      if (box.px.some((on, i) => on && under.some((s) => s.px[i] !== color))) shown.add(it);
    }
    for (const s of under) drawItem(s, it, ctx);
  }
  return shown;
}

/**
 * The values that can be written over by themselves, straight on the panel, each
 * with the colour to do it on: nothing lies over them, and what is behind them is
 * of one colour or is hidden by their own. Again seen by drawing it all twice.
 */
function flatIn(screen, { width, height, mono }, ctx) {
  const flat = new Map();
  const two = (a, b) => [a, b].map((c) => { const s = new Surface(width, height, mono); s.fillRect(0, 0, width, height, c); return s; });
  const under = two(screen.background ?? 0, screen.background ?? 0xffff);
  const near = (a, b) => a.x < b.x + b.w + 8 && b.x < a.x + a.w + 8 && a.y < b.y + b.h + 8 && b.y < a.y + a.h + 8;
  screen.items.forEach((it, at) => {
    if (it.type !== 'value' || !ctx.fonts.has(it.font)) { for (const s of under) drawItem(s, it, ctx); return; }
    const box = boxOf(it, ctx);
    const mask = new Surface(width, height);
    mask.fillRect(box.x, box.y, box.w, box.h, 1);
    const inside = [...mask.px.keys()].filter((i) => mask.px[i]);
    const touches = (o) => {
      if (o.type === 'area' || !near(box, boxOf(o, ctx))) return false;
      const over = two(0, 0xffff);
      for (const s of over) { drawItem(s, o, ctx); if (o.type === 'value') { const b = boxOf(o, ctx); s.fillRect(b.x, b.y, b.w, b.h, 0); } }
      return inside.some((i) => over[0].px[i] === over[1].px[i]);
    };
    const color = it.bg ?? (inside.length ? under[0].px[inside[0]] : screen.background ?? 0);
    if ((it.bg != null || inside.every((i) => under.every((s) => s.px[i] === color))) && !screen.items.slice(at + 1).some(touches)) flat.set(it, color);
    under.forEach((s, k) => { drawItem(s, it, ctx); s.fillRect(box.x, box.y, box.w, box.h, k ? 0xffff : 0); });  // it may show anything
  });
  return flat;
}

/**
 * The lines that draw a screen. `held` tells of a value in a class: what holds
 * its text, and the function that draws it, if it has one of its own.
 */
function drawLines(screen, { ctx, names, sized, boxes, held = new Map() }, pad) {
  let s = screen.background === null ? '' : `${pad}g.fillScreen(${hex4(screen.background)});\n`;
  let set = {};
  const once = (call, args) => { if (set[call] !== args) s += `${pad}g.${call}(${set[call] = args});\n`; };
  for (const it of screen.items) {
    const about = inComment([it.id, it.note].filter(Boolean).join(': '));
    const line = (code) => { s += `${pad}${code}${about ? `  // ${about}` : ''}\n`; };
    const own = held.get(it);
    if (it.type === 'area') {
      const at = names.get(it);
      const yours = names.get(`area ${at}`);  // in a class, a function of the user's
      s += yours ? `${pad}if (${yours}) ${yours}(g);\n` : `${pad}// ${about}: left free for your own drawing (${at}X, ${at}Y, ${at}W, ${at}H)\n`;
      if (yours) set = {};
    } else if (it.type === 'image') {
      if (names.has(`image ${it.image}`)) line(`g.drawImage(&${names.get(`image ${it.image}`)}, ${it.x}, ${it.y});`);
    } else if (own?.on !== undefined) {
      s += `${pad}${own.draw}(g);${it.note ? `  // ${inComment(it.note)}` : ''}\n`;
      set = {};
    } else if (it.type === 'text' || it.type === 'value') {
      const f = ctx.fonts.get(it.font);
      const text = own ? own.text : cString(it.type === 'text' ? it.text : it.sample);
      if (!f || text === '""') continue;
      once('setFont', `&${names.get(`font ${it.font}`)}`);
      if (sized) once('setTextSize', `${it.size}`);
      once('setTextColor', hex4(it.color) + (it.bg == null ? '' : `, ${hex4(it.bg)}`));
      line(`g.${textCall(it, f, text, boxes.has(it))};`);
    } else line(shape(it));
  }
  return s;
}
const textCall = (it, f, text, wide) => `draw${{ left: '', center: 'Center', right: 'Right' }[it.align]}String(${text}, ${anchorOf(it)}, ${textTop(f, it)}${wide ? `, ${it.w}` : ''})`;

/** The function that writes a value over the old one, on the colour behind it. */
const valueFunction = (it, v, { ctx, names, sized, gfx }, pad) => `${pad}void ${v.draw}(${gfx}& g) {\n${pad}  g.setFont(&${names.get(`font ${it.font}`)});\n${
  sized ? `${pad}  g.setTextSize(${it.size});\n` : ''}${pad}  g.setTextColor(${hex4(it.color)}, ${hex4(v.on)});\n${pad}  g.${textCall(it, ctx.fonts.get(it.font), v.text, true)};\n${pad}}\n`;
/** What holds a value's text. */
const valueText = (it, v) => `char ${v.text}[${roomFor(it)}] = ${cString(it.sample)};`;
const placeOf = (at, x, y, w, h) => `const int16_t ${at}X = ${x}, ${at}Y = ${y}, ${at}W = ${w}, ${at}H = ${h};\n`;

/**
 * One function that draws a screen. In a file that is written again nothing is to
 * be changed by hand: there the text of a value is a variable, and how to draw it
 * alone is there too, as a function or as its place.
 */
function screenFunction(screen, name, o) {
  let s = '';
  for (const [it, v] of o.held) {
    if (!screen.items.includes(it)) continue;
    s += `// The text of ${v.name}, up to ${roomFor(it) - 1} bytes.${it.note ? ` ${inComment(it.note)}` : ''}\n${valueText(it, v)}\n${
      v.on === undefined ? placeOf(v.name, it.x, textTop(o.ctx.fonts.get(it.font), it), it.w, o.ctx.fonts.get(it.font).lineHeight * it.size) : valueFunction(it, v, o, '')}\n`;
  }
  return `${s}${screen.note ? `// ${inComment(screen.note)}\n` : ''}${
    screen.background === null ? '// Goes over what is on the display.\n' : ''}void ${name}(${o.gfx}& g) {\n${drawLines(screen, o, '  ')}}\n`;
}

/** What the classes below share. `keeps`: whether there is a value at all. */
const shared = (keeps) => `
// The screen that is on the display.
const void* shown = nullptr;
${keeps ? `
// Takes over a text, as much of it as there is room for. False when it is the same as before.
bool keep(char* to, const char* from, uint16_t room) {
  bool changed = false;
  while (--room) {
    if (*to != *from) changed = true;
    *to++ = *from;
    if (!*from++) break;
  }
  return changed;
}
` : ''}`;
/** Room for the longest text of a value, and a little more. */
const roomFor = (it) => ((new TextEncoder().encode(it.sample).length >> 3) + 1) << 3;

/**
 * One class for a screen: show(), and for each value a function of its name.
 * `by` draws in bands; without it, it goes straight to the panel, or into a buffer
 * of the whole screen that `send` then sends, and `again` after a change to a part.
 */
function screenClass(screen, { cls, object, below }, o) {
  const { ctx, held, gfx, by, send, again: resend } = o;
  const over = below ? `${below}.draw(g); ` : '';
  let s = `${screen.note ? `// ${inComment(screen.note)}\n` : ''}${below ? `// Goes over ${below}.\n` : screen.background === null ? '// Goes over what is on the display.\n' : ''}class ${cls} {\n public:\n`;
  s += by ? '  void show() { shown = this; redraw(0, 0, lcd.width(), lcd.height()); }\n' : `  void show() { shown = this; draw(lcd);${send} }\n`;
  const values = [...held].filter(([it]) => screen.items.includes(it));
  for (const [it, v] of values) {
    const f = ctx.fonts.get(it.font);
    const again = v.on !== undefined ? ` && shown == this) ${resend ? `{ ${v.draw}(lcd);${resend} }` : `${v.draw}(lcd);`}` : `) redraw(${it.x}, ${textTop(f, it)}, ${it.w}, ${f.lineHeight * it.size});`;
    s += `  void ${v.name}(const char* text) {${it.note ? `  // ${inComment(it.note)}` : ''}\n    if (keep(${v.text}, text, sizeof(${v.text}))${again}\n  }\n`;
  }
  s += `\n  // Draws a part again, if this screen is on the display.\n  void redraw(int16_t x, int16_t y, int16_t w, int16_t h) {\n    if (shown != this) return;\n`;
  s += by ? `    ${by}.render(lcd, [this](${gfx}& g) { ${over}draw(g); }, x, y, w, h);\n`
    : `    lcd.setClipRect(x, y, w, h);\n${below ? `    ${below}.draw(lcd);\n` : ''}    draw(lcd);\n    lcd.clearClipRect();\n${resend ? `   ${resend}\n` : ''}`;
  s += `  }\n\n  void draw(${gfx}& g) {\n${drawLines(screen, o, '    ')}  }\n`;
  if (values.length) s += '\n private:\n';
  for (const [it, v] of values) {
    if (v.on !== undefined) s += valueFunction(it, v, o, '  ');
  }
  for (const [it, v] of values) s += `  ${valueText(it, v)}\n`;
  return `${s}};\n${cls} ${object};\n`;
}

/** The bus and the panel, as globals. */
function panelGlobals(p, e, width, gfx) {
  const cls = `TinyGFXPanel${e.id}`;
  const rows = p.bandRows;
  const pages = rows >> 3;  // of a monochrome panel
  const note = rows ? `  // ${!e.mono && inWhole(p) ? 'the whole screen' : `${rows} of the rows at a time`}` : '';
  return (e.mono ? `uint8_t buffer[${rows ? `${e.width} * ${pages}` : `${cls}::kBufferBytes`}];${note}\n` : rows ? `uint16_t buffer[${width} * ${rows}];${note}\n` : '')
    + busLine(p.bus)
    + (e.mono ? `${cls} panel(bus, buffer${rows ? `, /*bufferPages*/ ${pages}` : ''});\n`
      : `${cls} panel(bus, /*rst*/ ${p.rst});\n${rows ? `TinyGFXTileCanvas canvas(panel, buffer, ${width} * ${rows});\n` : ''}`)
    + `${gfx} lcd(panel);\n`;
}

/** What setup() does before anything is drawn. */
function panelStart(p, e) {
  let s = '';
  for (const pin of p.deselect) s += `  pinMode(${pin}, OUTPUT);  // on the same bus: not selected\n  digitalWrite(${pin}, HIGH);\n`;
  // These describe the glass and have to be in place before the panel starts.
  if (p.offset) s += `  panel.setOffset(${p.offset.join(', ')});\n`;
  if (p.columnOffset !== undefined) s += `  panel.setColumnOffset(${p.columnOffset});\n`;
  if (p.bgr !== undefined) s += `  panel.setRgbOrder(${p.bgr});\n`;
  if (p.mirror) s += `  panel.setMirror(${p.mirror.join(', ')});\n`;
  if (e.mono && p.rst >= 0) {
    s += `  pinMode(${p.rst}, OUTPUT);  // reset\n  digitalWrite(${p.rst}, LOW);\n  delay(10);\n  digitalWrite(${p.rst}, HIGH);\n  delay(10);\n`;
  }
  s += `${busBegin(p.bus)}  lcd.begin();\n`;
  if (p.rotation) s += `  lcd.setRotation(${p.rotation});\n`;
  // And these are commands: before begin() they would be lost or overwritten.
  if (p.invert !== undefined) s += `  panel.invertDisplay(${p.invert});\n`;
  if (p.contrast !== undefined) s += `  panel.setContrast(${p.contrast});\n`;
  return s;
}

/** Which of the settings below mean something for this project: 'mono', 'bands' or 'spi', or none. */
export const fillsOf = (p, mono) => (p.id === 'custom' ? '' : mono ? 'mono' : p.bandRows ? 'bands' : p.bus.type === 'spi' ? 'spi' : '');

/** What TinyGFX is to be built with. Of what can be left out, only what this sketch is sure not to use. */
function settings({ panel: p, code, screens }, mono, ctx) {
  let s = '';
  const say = (name, value, why) => { s += `#define TINYGFX_${name} ${value}  // ${why}\n`; };
  const known = p.id !== 'custom';
  if (known && mono) say('MONO_BUFFER_PAGES', p.bandRows >> 3, `${p.bandRows ? 'the same as the panel below is given' : '0: the whole screen, as below'}; for less code`);
  const fills = fillsOf(p, mono);
  if (fills === 'mono' && code.fill === 'small') say('MONO_FAST_FILL', 0, 'fills are slower, for less code');
  if (fills === 'bands' && code.fill === 'fast') say('TILE_FAST_FILL', 1, 'fills are faster, for a little more code');
  if (fills === 'spi' && code.fill === 'fast') say('FILL_CHUNK', 32, 'fills are sent 32 pixels at a time; 64 bytes of stack');
  const fonts = [...ctx.fonts.values()];
  if (!code.trim || !fonts.length) return s;
  const items = screens.flatMap((x) => x.items.filter((it) => ctx.fonts.has(it.font)));
  if (fonts.every((f) => f.needed.every((c) => c < 0x80))) say('FONT_UTF8', 0, 'not used here: characters other than ASCII');
  if (screens.length) {
    if (!items.some((it) => it.size > 1)) say('FONT_SCALE', 0, 'not used here: setTextSize()');
    // Straight to the panel, a value that changes is written over the old one on a colour.
    if (!items.some((it) => it.bg != null || (it.type === 'value' && !inBands(p) && !(mono && known && code.form === 'plain' && code.files === 'one')))) say('FONT_BG', 0, 'not used here: a colour behind the text');
  }
  // With these two, a font that does need it would show wrong letters.
  if (!fonts.some((f) => f.sparse)) say('FONT_SPARSE', 0, 'no font here lists its characters; take this out when you add a font');
  if (!fonts.some((f) => f.records)) say('FONT_RECORDS', 0, 'every font here is of one width; take this out when you add a font');
  return s;
}

/** Whether the sketch is made of several files. */
export const inFolder = ({ code }) => code.files !== 'one';

// The last line of a file that may be written again tells whether it was changed by hand.
const SIGNED = /\n\/\/ TinyGFXBuilder ([0-9a-f]{8})\s*$/;
function sum(text) {  // FNV-1a
  let n = 0x811c9dc5;
  for (const c of new TextEncoder().encode(text)) n = Math.imul(n ^ c, 0x01000193) >>> 0;
  return n.toString(16).padStart(8, '0');
}
const signed = (text) => `${text}\n// TinyGFXBuilder ${sum(text)}\n`;
/** Whether a file is as it was written here, whatever it was written from. */
export function untouched(text) {
  const t = text.replace(/\r\n/g, '\n');
  const at = SIGNED.exec(t);
  return !!at && sum(t.slice(0, at.index)) === at[1];
}

/**
 * The files of the sketch, the .ino first: [{ name, text, own }]. `own` ones are
 * the user's once they are there. `ctx` is compile()'s result for the same project.
 */
export function makeFiles(whole, ctx) {
  const project = shownOnly(whole);
  const { name: n, panel: p, screens } = project;
  const e = PANELS.find((x) => x.id === p.id);  // none: the user's own display
  const { width, height, mono } = surfaceOf(project);

  // Everything is global here, so no two may meet.
  const names = new Map();
  const taken = ['bus', 'panel', 'lcd', 'buffer', 'canvas', 'setup', 'loop'];
  const name = (kind, id) => {
    const made = makeName(calledIn(kind, id), kind, taken);
    taken.push(made, `${made}Size`);
    names.set(`${kind} ${id}`, made);
    return made;
  };
  const classes = project.code.form === 'class' && screens.length > 0;
  const split = inFolder(project);  // the .ino is the user's, and nothing else is
  const each = project.code.files === 'each';
  if (classes) taken.push('shown', 'keep');
  if (split) taken.push('startDisplay', 'backlightOn');
  if (!classes) for (const x of screens) name('draw', x.id);
  for (const id of ctx.fonts.keys()) name('font', id);
  for (const id of ctx.images.keys()) name('image', id);
  for (const f of project.files) name('file', f.id);
  const areas = screens.flatMap((x) => x.items.filter((it) => it.type === 'area'));
  for (const it of areas) {  // graphX, graphY, graphW, graphH
    const parts = (made) => ['X', 'Y', 'W', 'H'].map((x) => made + x);
    let made = it.id;
    for (let i = 2; parts(made).some((x) => taken.includes(x)); ++i) made = `${it.id}${i}`;
    taken.push(...parts(made));
    names.set(it, made);
    if (split) names.set(`area ${made}`, name('draw', made));
  }
  const gfx = project.code.print ? 'TinyGFXPrint' : 'TinyGFX';
  const bands = inBands(p);
  // Drawn into a buffer of the whole screen: what then sends it, and what does after a change to a part.
  const send = e ? (mono && !bands ? 'panel.display();' : '') : ['display', 'epaper'].includes(p.send) ? 'panel.display();' : '';
  const resend = p.send === 'epaper' ? 'panel.displayFast();' : send;
  const surface = { width, height, mono };
  const objects = new Map();  // screen -> its class, what it is called, and the one it goes over
  const held = new Map();  // value -> what it is called, what holds its text, and what draws it
  if (classes || each) {  // what a class is called is also the name of its file
    for (const x of screens) {
      const plain = /screen$/i.test(x.id) ? x.id : `${x.id}Screen`;
      let id = plain;
      const both = () => [id[0].toUpperCase() + id.slice(1), id[0].toLowerCase() + id.slice(1)];
      // To some systems Main.h and main.h are one.
      const met = () => [...objects.values()].some((o) => o.cls.toLowerCase() === id.toLowerCase());
      for (let i = 2; met() || both().some((n) => taken.includes(n) || !isName(n)); ++i) id = `${plain}_${i}`;
      const [cls, object] = both();
      objects.set(x, { cls, object, below: x.background === null && x !== screens[0] ? objects.get(screens[0]).object : null });
      if (classes) taken.push(cls, object);
    }
  }
  if (classes || split) {
    for (const x of screens) {
      const scope = classes ? [...taken, 'show', 'draw', 'redraw', 'text', 'g', 'x', 'y', 'w', 'h'] : taken;
      const flat = !bands ? flatIn(x, surface, ctx) : new Map();
      for (const it of x.items) {
        if (it.type !== 'value' || !ctx.fonts.has(it.font)) continue;
        let made;
        const all = () => [`${made}Text`, `draw${made[0].toUpperCase()}${made.slice(1)}`, ...(classes ? [made] : ['X', 'Y', 'W', 'H'].map((c) => made + c))];
        for (let i = 1; !made || all().some((n) => scope.includes(n)); ++i) made = makeName(i > 1 ? `${it.id}${i}` : it.id, 'value');
        scope.push(...all());
        held.set(it, { name: made, text: all()[0], draw: all()[1], on: flat.get(it) });
      }
    }
  }

  const own = `// Your own display goes here, by these names:\n//   TinyGFXPanel... panel(bus, ...);\n//   ${gfx} lcd(panel);\n`;
  let head = `${settings(project, mono, ctx)}#include <TinyGFX.h>\n`;
  if (e) head += `#include <TinyGFX/${BUS[p.bus.type].header}.h>\n#include <TinyGFX/panels/${e.id}.h>\n`;
  if (e && p.bandRows && !mono) head += '#include <TinyGFX/TileCanvas.h>\n';
  if (ctx.fonts.size) head += '#include <TinyGFX/FontCell.h>\n';
  if (ctx.images.size) head += '#include <TinyGFX/Image.h>\n';
  if (project.code.print) head += '#include <TinyGFX/Print.h>\n';

  let tables = '';
  let known = '';
  for (const [id, f] of ctx.fonts) {
    known += `extern const TinyGFXFontRef ${names.get(`font ${id}`)};\n`;
    tables += `${f.source}\nconst TinyGFXFontRef ${names.get(`font ${id}`)} = {&${symbolOf(project, id)}, &tinygfxFontCellOps};\n\n`;
  }
  for (const [id, m] of ctx.images) {
    known += `extern const TinyGFXImageRef ${names.get(`image ${id}`)};\n`;
    tables += `${m.source}\nconst TinyGFXImageRef ${names.get(`image ${id}`)} = {&${symbolOf(project, id)}, &${m.ops}};\n\n`;
  }
  for (const f of project.files) {
    const id = names.get(`file ${f.id}`);
    const from = f.name ? `// ${inComment(f.name)}` : '';
    const size = `const size_t ${id}Size = ${f.size};\n`;
    known += `extern const ${f.text ? 'char' : 'uint8_t'} ${id}[];${from && `  ${from}`}\n${size}`;
    tables += `${each ? `${from && `${from}\n`}${size}` : ''}${fileSource(f, id)}\n`;
  }
  const place = (it) => placeOf(names.get(it), it.x, it.y, it.w, it.h);

  const sized = screens.some((x) => x.items.some((it) => it.size > 1));
  const by = e && !mono ? 'canvas' : 'panel';
  const drawn = (x) => {
    const o = { ctx, names, sized, gfx, boxes: boxesIn(x, surface, ctx), held, by: bands ? by : '', send: send && ` ${send}`, again: resend && ` ${resend}` };
    return classes ? screenClass(x, objects.get(x), o) : screenFunction(x, names.get(`draw ${x.id}`), o);
  };
  const [first] = screens;
  // Last: what the panel holds at power-on is never seen.
  const light = e && p.backlight ? `  pinMode(${p.backlight.pin}, OUTPUT);${split ? '' : '  // backlight'}\n  digitalWrite(${p.backlight.pin}, ${p.backlight.on ? 'HIGH' : 'LOW'});\n` : '';
  const declared = known && `\n// The data of these is at the end of this file.\n${known}`;
  const data = tables && `${heading('data')}${tables.trimEnd()}\n`;
  const common = classes ? shared(held.size > 0) : '';

  if (!split) {
    const s = `// ${n}, ${width}x${height} - made with TinyGFXBuilder. It is yours now: change what you like.\n${head}\n${e ? panelGlobals(p, e, width, gfx) : own}${declared}${common}${
      areas.length ? `\n// Places left free for your own drawing.\n${areas.map(place).join('')}` : ''}${screens.map((x) => `\n${drawn(x)}`).join('')}\nvoid setup() {\n${
      e ? panelStart(p, e) : '  lcd.begin();  // SPI.begin() or Wire.begin() first, if it is on one of them\n'}${show()}${light}}\n\n${loop()}${data}`;
    return [{ name: `${n}.ino`, own: true, text: s }];
  }

  const files = [];
  const put = (name, text, mine = false) => files.push({ name, own: mine, text: mine ? text : signed(text) });
  const again = 'made with TinyGFXBuilder and written again by it. Your own code goes into the .ino.';
  const fileOf = (x) => `${objects.get(x).cls}.h`;
  const areasOf = (x) => x.items.filter((it) => it.type === 'area');
  const about = (x) => (classes ? objects.get(x).object : `the screen "${x.id}"`);

  put(`${n}.ino`, `// ${n}, ${width}x${height} - made with TinyGFXBuilder. This file is yours: it is never written over.\n#include "Screens.h"\n${
    screens.flatMap((x) => areasOf(x).map((it) => {
      const at = names.get(it);
      return `\n// Your own drawing on ${about(x)}, at ${at}X, ${at}Y, ${at}W, ${at}H.\nvoid ${names.get(`area ${at}`)}(${gfx}& g) {\n  // g.drawRect(${at}X, ${at}Y, ${at}W, ${at}H, 0xFFFF);\n}\n`;
    })).join('')}\nvoid setup() {\n  startDisplay();\n${show()}${light && '  backlightOn();  // last: what the panel holds at power-on is never seen\n'}}\n\n${loop()}`, true);

  const display = `${e ? '' : '#include "OwnDisplay.h"\n'}${e ? `\n${panelGlobals(p, e, width, gfx)}\n// Call this first in setup().\ninline void startDisplay() {\n${panelStart(p, e)}}\n${light && `\ninline void backlightOn() {\n${light}}\n`}` : ''}`;
  const screenPart = (x) => `${areasOf(x).length ? `\n// Places left free for your own drawing. Write the function in the .ino, and it is called whenever the place is drawn.\n${
    areasOf(x).map((it) => `${place(it)}void ${names.get(`area ${names.get(it)}`)}(${gfx}& g) __attribute__((weak));\n`).join('')}` : ''}\n${drawn(x)}`;
  // The .ino includes this one file: a screen more, or another way to divide them, changes nothing there.
  if (each) {
    put('Screens.h', `// All of the screens, ${again}\n#pragma once\n#include "Display.h"\n${screens.map((x) => `#include "${fileOf(x)}"\n`).join('')}`);
    for (const x of screens) put(fileOf(x), `// The screen "${x.id}", ${again}\n#pragma once\n#include "Display.h"\n${classes && objects.get(x).below ? `#include "${fileOf(first)}"\n` : ''}${screenPart(x)}`);
    put('Display.h', `// The display, ${width}x${height}${classes ? ', and what the screens share' : ''}, ${again}\n#pragma once\n${head}${tables && '#include "DisplayData.h"\n'}${display}${common}`);
  } else put('Screens.h', `// The display, ${width}x${height}, and its screens, ${again}\n#pragma once\n${head}${display}${declared}${common}${screens.map(screenPart).join('')}${data}`);
  if (!e) put('OwnDisplay.h', `// This file is yours: it is never written over.\n#pragma once\n\n${own}\nvoid startDisplay() {\n  lcd.begin();  // SPI.begin() or Wire.begin() first, if it is on one of them\n}\n`, true);
  if (each && tables) put('DisplayData.h', `// The fonts, pictures and files of the screens, ${again}\n#pragma once\n\n${tables.trimEnd()}\n`);
  return files;

  /** What setup() shows: the first screen, with the others beside it as comments, or something to see. */
  function show() {
    const black = first?.background === null && !bands ? '  lcd.fillScreen(0x0000);\n' : '';
    if (classes) return `${black}${screens.map((x) => `  ${x === first ? '' : '// '}${objects.get(x).object}.show();\n`).join('')}`;
    // In bands the drawing is a function that is called several times over.
    const sent = send && `  ${send}\n`;
    if (first) {
      const nameOf = (x) => names.get(`draw ${x.id}`);
      // What goes over another screen has to be drawn together with it: a buffer does not know what is on the display.
      const call = (x) => (!bands ? `${nameOf(x)}(lcd);`
        : `${by}.render(lcd, ${x.background === null && x !== first ? `[](${gfx}& g) { ${nameOf(first)}(g); ${nameOf(x)}(g); }` : nameOf(x)});`);
      return `${black}  ${call(first)}\n${screens.slice(1).map((x) => `  // ${call(x)}\n`).join('')}${sent}`;
    }
    const [font] = ctx.fonts;
    // What was typed in for the font, or else the first of all it has.
    const typed = font ? codesOf(project.fonts.find((f) => f.id === font[0]).chars) : [];
    const text = font ? String.fromCodePoint(...(typed.length ? typed : font[1].needed).filter((c) => !font[1].absent.includes(c)).slice(0, 8)) : '';
    const body = (g, pad) => (font ? `${pad}${g}.setFont(&${names.get(`font ${font[0]}`)});\n${pad}${g}.setTextColor(0xFFFF);\n${pad}${g}.drawString(${cString(text)}, 8, 8);\n`
      : `${pad}${g}.drawRect(0, 0, ${g}.width(), ${g}.height(), 0xFFFF);\n`);
    return bands ? `  ${by}.render(lcd, [](${gfx}& g) {\n${body('g', '    ')}  });\n` : `  lcd.fillScreen(0x0000);\n${body('lcd', '  ')}${sent}`;
  }

  /** How to show a change: by the first value there is, or by everything that may change. */
  function loop() {
    let s = '';
    if (first && (classes || first.background !== null) && project.code.example !== 'none') {
      const may = [...first.items.filter((it) => it.type === 'value' && ctx.fonts.has(it.font) && it.sample), ...first.items.filter((it) => it.type === 'area')];
      s = may.slice(0, project.code.example === 'all' ? may.length : 1).map((it) => change(it)).join('\n');
    }
    return `void loop() {\n${s}}\n`;
  }
  function change(it) {
    const at = names.get(it);
    const font = ctx.fonts.get(it.font);
    if (classes) {
      const { object } = objects.get(first);
      return at ? `  // When ${it.id} has changed, draw that part again:\n  // ${object}.redraw(${at}X, ${at}Y, ${at}W, ${at}H);\n`
        : `  // When ${it.id} has changed:\n  // ${object}.${held.get(it).name}(${cString(it.sample)});  // up to ${roomFor(it) - 1} bytes\n`;
    }
    if (split) {
      const v = held.get(it);
      const where = ['X', 'Y', 'W', 'H'].map((x) => (at ?? v.name) + x).join(', ');
      const draw = names.get(`draw ${first.id}`);
      const lines = [v && `snprintf(${v.text}, sizeof(${v.text}), ${cString(it.sample.replace(/%/g, '%%'))});  // up to ${roomFor(it) - 1} bytes`,
        ...(v?.on !== undefined ? [`${v.draw}(lcd);`] : (e && mono) || bands ? [`${by}.render(lcd, ${draw}, ${where});`] : [`lcd.setClipRect(${where});`, `${draw}(lcd);`, 'lcd.clearClipRect();']),
        (!e || v?.on !== undefined) && resend].filter(Boolean);
      return `  // When ${it.id} has changed, draw that part again:\n${lines.map((x) => `  // ${x}\n`).join('')}`;
    }
    if ((e && mono) || bands) {
      return `  // When ${it.id} has changed, draw that part again:\n  // ${by}.render(lcd, ${names.get(`draw ${first.id}`)}, ${
        at ? `${at}X, ${at}Y, ${at}W, ${at}H` : `${it.x}, ${textTop(font, it)}, ${it.w}, ${font.lineHeight * it.size}`});\n`;
    }
    const sent = resend && `  // ${resend}\n`;
    if (at) return `  // When ${it.id} has changed, clear it and draw it again:\n  // lcd.fillRect(${at}X, ${at}Y, ${at}W, ${at}H, ${hex4(first.background)});\n${sent}`;
    // Straight to the panel: letters on a colour go over the old ones without clearing first.
    return `  // When ${it.id} has changed, write it over the old one, on the colour behind it:\n  // lcd.setFont(&${names.get(`font ${it.font}`)});\n`
      + `${sized ? `  // lcd.setTextSize(${it.size});\n` : ''}  // lcd.setTextColor(${hex4(it.color)}, ${hex4(it.bg ?? first.background)});\n`
      + `  // lcd.draw${{ left: '', center: 'Center', right: 'Right' }[it.align]}String(${cString(it.sample)}, ${anchorOf(it)}, ${textTop(font, it)}, ${it.w});  // ${it.w} wide: a shorter one leaves nothing behind\n${sent}`;
  }
}
