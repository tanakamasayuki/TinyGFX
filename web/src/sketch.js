// Project -> one sketch, the whole of what the page gives. A start and nothing
// more: plain TinyGFX calls, one for each item and in the order of the screen,
// for the user to change. It is not read back, so it needs no names to hold on to.
import { PANELS } from './panels.js';
import { codesOf, makeName, shownOnly, surfaceOf } from './model.js';
import { anchorOf, textTop } from './raster.js';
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

/** One function that draws a screen. */
function screenFunction(screen, name, ctx, names, sized) {
  const over = screen.background === null;
  let s = `${screen.note ? `// ${inComment(screen.note)}\n` : ''}${over ? '// Goes over what is on the display.\n' : ''}void ${name}(TinyGFX& g) {\n`;
  if (!over) s += `  g.fillScreen(${hex4(screen.background)});\n`;
  const set = {};
  const once = (call, args) => { if (set[call] !== args) s += `  g.${call}(${set[call] = args});\n`; };
  for (const it of screen.items) {
    const about = inComment([it.id, it.note].filter(Boolean).join(': '));
    const line = (code) => { s += `  ${code}${about ? `  // ${about}` : ''}\n`; };
    if (it.type === 'area') {
      s += `  // ${about}: x ${it.x}, y ${it.y}, ${it.w} x ${it.h}, left free for your own drawing\n`;
    } else if (it.type === 'image') {
      if (names.has(`image ${it.image}`)) line(`g.drawImage(&${names.get(`image ${it.image}`)}, ${it.x}, ${it.y});`);
    } else if (it.type === 'text' || it.type === 'value') {
      const f = ctx.fonts.get(it.font);
      const text = it.type === 'text' ? it.text : it.sample;
      if (!f || !text) continue;
      once('setFont', `&${names.get(`font ${it.font}`)}`);
      if (sized) once('setTextSize', `${it.size}`);
      once('setTextColor', hex4(it.color) + (it.bg == null ? '' : `, ${hex4(it.bg)}`));
      line(`g.draw${{ left: '', center: 'Center', right: 'Right' }[it.align]}String(${cString(text)}, ${anchorOf(it)}, ${textTop(f, it)});`);
    } else line(shape(it));
  }
  return `${s}}\n`;
}

/** The bus and the panel, as globals. */
function panelGlobals(p, e, width) {
  const cls = `TinyGFXPanel${e.id}`;
  const rows = p.bandRows;
  const pages = rows >> 3;  // of a monochrome panel
  const note = rows ? `  // ${rows} of the rows at a time` : '';
  return (e.mono ? `uint8_t buffer[${rows ? `${e.width} * ${pages}` : `${cls}::kBufferBytes`}];${note}\n` : rows ? `uint16_t buffer[${width} * ${rows}];${note}\n` : '')
    + busLine(p.bus)
    + (e.mono ? `${cls} panel(bus, buffer${rows ? `, /*bufferPages*/ ${pages}` : ''});\n`
      : `${cls} panel(bus, /*rst*/ ${p.rst});\n${rows ? `TinyGFXTileCanvas canvas(panel, buffer, ${width} * ${rows});\n` : ''}`)
    + 'TinyGFX lcd(panel);\n';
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

/** The sketch. `ctx` is compile()'s result for the same project. */
export function makeSketch(whole, ctx) {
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
  for (const x of screens) name('draw', x.id);
  for (const id of ctx.fonts.keys()) name('font', id);
  for (const id of ctx.images.keys()) name('image', id);
  for (const f of project.files) name('file', f.id);

  let s = `// ${n}, ${width}x${height} - made with TinyGFXBuilder. It is yours now: change what you like.\n#include <TinyGFX.h>\n`;
  if (e && mono) s += `#define TINYGFX_MONO_BUFFER_PAGES ${p.bandRows >> 3}  // ${p.bandRows ? 'the same as the panel below is given' : '0: the whole screen, as below'}; for less code\n`;
  if (e) s += `#include <TinyGFX/${BUS[p.bus.type].header}.h>\n#include <TinyGFX/panels/${e.id}.h>\n`;
  if (e && p.bandRows && !mono) s += '#include <TinyGFX/TileCanvas.h>\n';
  if (ctx.fonts.size) s += '#include <TinyGFX/FontCell.h>\n';
  if (ctx.images.size) s += '#include <TinyGFX/Image.h>\n';
  s += e ? `\n${panelGlobals(p, e, width)}` : '\n// Your own display goes here, by these names:\n//   TinyGFXPanel... panel(bus, ...);\n//   TinyGFX lcd(panel);\n';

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
    known += `extern const ${f.text ? 'char' : 'uint8_t'} ${id}[];${f.name ? `  // ${inComment(f.name)}` : ''}\nconst size_t ${id}Size = ${f.size};\n`;
    tables += `${fileSource(f, id)}\n`;
  }
  if (known) s += `\n// The data of these is at the end of this file.\n${known}`;

  const sized = screens.some((x) => x.items.some((it) => it.size > 1));
  for (const x of screens) s += `\n${screenFunction(x, names.get(`draw ${x.id}`), ctx, names, sized)}`;

  s += `\nvoid setup() {\n${e ? panelStart(p, e) : '  lcd.begin();  // SPI.begin() or Wire.begin() first, if it is on one of them\n'}`;
  // In bands the drawing is a function that is called several times over.
  const bands = !!e && p.bandRows > 0;
  const by = mono ? 'panel' : 'canvas';
  const send = mono && !bands ? '  panel.display();\n' : '';
  if (screens.length) {
    const [first] = screens;
    const nameOf = (x) => names.get(`draw ${x.id}`);
    // What goes over another screen has to be drawn together with it: a buffer does not know what is on the display.
    const call = (x) => (!bands ? `${nameOf(x)}(lcd);`
      : `${by}.render(lcd, ${x.background === null && x !== first ? `[](TinyGFX& g) { ${nameOf(first)}(g); ${nameOf(x)}(g); }` : nameOf(x)});`);
    if (first.background === null && !bands) s += '  lcd.fillScreen(0x0000);\n';
    s += `  ${call(first)}\n${screens.slice(1).map((x) => `  // ${call(x)}\n`).join('')}${send}`;
  } else {
    const [first] = ctx.fonts;
    // Something to see: what was typed in for the font, or else the first of all it has.
    const typed = first ? codesOf(project.fonts.find((f) => f.id === first[0]).chars) : [];
    const text = first ? String.fromCodePoint(...(typed.length ? typed : first[1].needed).filter((c) => !first[1].absent.includes(c)).slice(0, 8)) : '';
    const body = (g, pad) => (first ? `${pad}${g}.setFont(&${names.get(`font ${first[0]}`)});\n${pad}${g}.setTextColor(0xFFFF);\n${pad}${g}.drawString(${cString(text)}, 8, 8);\n`
      : `${pad}${g}.drawRect(0, 0, ${g}.width(), ${g}.height(), 0xFFFF);\n`);
    s += bands ? `  ${by}.render(lcd, [](TinyGFX& g) {\n${body('g', '    ')}  });\n` : `  lcd.fillScreen(0x0000);\n${body('lcd', '  ')}${send}`;
  }
  // Last: what the panel holds at power-on is never seen.
  if (e && p.backlight) s += `  pinMode(${p.backlight.pin}, OUTPUT);  // backlight\n  digitalWrite(${p.backlight.pin}, ${p.backlight.on ? 'HIGH' : 'LOW'});\n`;
  // How to show a change, by the first value there is.
  const [first] = screens;
  const value = e && first && first.background !== null && first.items.find((it) => it.type === 'value' && ctx.fonts.has(it.font));
  const font = value && ctx.fonts.get(value.font);
  s += '}\n\nvoid loop() {\n';
  if (value && (mono || bands)) {
    s += `  // When ${value.id} has changed, draw that part again:\n  // ${by}.render(lcd, ${names.get(`draw ${first.id}`)}, ${value.x}, ${textTop(font, value)}, ${value.w}, ${font.lineHeight * value.size});\n`;
  } else if (value) {
    // Straight to the panel: letters on a colour go over the old ones without clearing first.
    s += `  // When ${value.id} has changed, write it over the old one, on the colour behind it:\n  // lcd.setFont(&${names.get(`font ${value.font}`)});\n`
      + `${sized ? `  // lcd.setTextSize(${value.size});\n` : ''}  // lcd.setTextColor(${hex4(value.color)}, ${hex4(value.bg ?? first.background)});\n`
      + `  // lcd.draw${{ left: '', center: 'Center', right: 'Right' }[value.align]}String(${cString(value.sample)}, ${anchorOf(value)}, ${textTop(font, value)}, ${value.w});  // ${value.w} wide: a shorter one leaves nothing behind\n`;
  }
  s += '}\n';
  return tables ? `${s}${heading('data')}${tables.trimEnd()}\n` : s;
}
