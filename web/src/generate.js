// Project -> the header, and a sketch that uses it.
//
// The same project always gives the same text: no dates, no versions of this
// tool, nothing that would make a diff out of nothing.
import { PANELS } from './panels.js';
import { EMBED, hasFunction, readableScreens, shownOnly, surfaceOf } from './model.js';
import { textLeft, textTop } from './raster.js';
import { boxOf } from './check.js';
import { symbolOf } from './compile.js';

const hex4 = (c) => `0x${c.toString(16).toUpperCase().padStart(4, '0')}`;
/** A C string literal. Text stays readable; what would end the literal does not. */
export const cString = (s) => `"${s.replace(/[\\"]/g, '\\$&').replace(/\?(?=\?)/g, '?\\')}"`;
/** A note as a comment: nothing in it may join the next line to it. */
const remark = (note, pad = '') => (note ? `${pad}/// ${note.replace(/\?\?\//g, '?? /').replace(/[\\\s]+$/, '')}\n` : '');
const heading = (t) => `\n// ---- ${t} ${'-'.repeat(Math.max(4, 70 - t.length))}\n\n`;

const BUS = {
  spi: { header: 'BusSPI', cls: 'TinyGFXBusSPI', label: 'hardware SPI' },
  softspi: { header: 'BusSoftSPI', cls: 'TinyGFXBusSoftSPI', label: 'pins (software SPI)' },
  i2c: { header: 'BusI2C', cls: 'TinyGFXBusI2C', label: 'I2C' },
  softi2c: { header: 'BusSoftI2C', cls: 'TinyGFXBusSoftI2C', label: 'pins (software I2C)' },
};

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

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
  if (!b.begin) return '';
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

function panelSection(p, e) {
  const cls = `TinyGFXPanel${e.id}`;
  let s = '';
  if (e.mono) {
    const n = p.bufferPages;
    s += n ? `static uint8_t buffer[${e.width} * ${n}];  // ${plural(n, 'page')} (8 rows each) of ${e.height / 8}\n`
      : `static uint8_t buffer[${cls}::kBufferBytes];  // the whole screen\n`;
    s += busLine(p.bus);
    s += `${cls} panel(bus, buffer${n ? `, /*bufferPages*/ ${n}` : ''});\n`;
  } else {
    s += busLine(p.bus);
    s += `${cls} panel(bus, /*rst*/ ${p.rst});\n`;
  }
  s += 'TinyGFX lcd(panel);\n\n';

  const starts = p.bus.begin ? 'Starts the bus and the panel.' : 'Starts the panel. Start the bus first.';
  s += `/// ${starts}${p.clear ? ' The screen is black when it returns.' : ''}\n`;
  if (p.bus.type.startsWith('soft')) s = s.replace('Starts the panel. Start the bus first.', 'Starts the panel.');
  s += 'static inline bool begin() {\n';
  p.deselect.forEach((pin, i) => {
    s += `  pinMode(${pin}, OUTPUT);${i ? '' : '  // shares the bus: keep it deselected'}\n  digitalWrite(${pin}, HIGH);\n`;
  });
  // These describe the glass and have to be in place before the panel starts.
  if (p.offset) s += `  panel.setOffset(${p.offset.join(', ')});\n`;
  if (p.columnOffset !== undefined) s += `  panel.setColumnOffset(${p.columnOffset});\n`;
  if (p.bgr !== undefined) s += `  panel.setRgbOrder(${p.bgr});\n`;
  if (p.mirror) s += `  panel.setMirror(${p.mirror.join(', ')});\n`;
  // An OLED's reset pin is not the driver's job; most modules reset themselves.
  if (e.mono && p.rst >= 0) {
    s += `  pinMode(${p.rst}, OUTPUT);  // reset\n  digitalWrite(${p.rst}, LOW);\n  delay(10);\n`
      + `  digitalWrite(${p.rst}, HIGH);\n  delay(10);\n`;
  }
  s += busBegin(p.bus);
  s += '  if (!lcd.begin()) return false;\n';
  if (p.rotation) s += `  lcd.setRotation(${p.rotation});\n`;
  // And these are commands: before begin() they would be lost or overwritten.
  if (p.invert !== undefined) s += `  panel.invertDisplay(${p.invert});\n`;
  if (p.contrast !== undefined) s += `  panel.setContrast(${p.contrast});\n`;
  if (p.clear) s += e.mono ? '  panel.render(lcd, [](TinyGFX&) {});\n' : '  lcd.fillScreen(0x0000);\n';
  if (p.backlight) {
    s += `  pinMode(${p.backlight.pin}, OUTPUT);  // backlight, last: what the panel holds at power-on is never seen\n`
      + `  digitalWrite(${p.backlight.pin}, ${p.backlight.on ? 'HIGH' : 'LOW'});\n`;
  }
  return `${s}  return true;\n}\n`;
}

const AREA = `struct Area {
  int16_t x, y, w, h;
  /// Whether a point - a touch, say - is inside.
  constexpr bool contains(int16_t px, int16_t py) const {
    return px >= x && px < x + w && py >= y && py < y + h;
  }
};
`;

const VALUE = `namespace detail {
enum Align : uint8_t { kLeft, kCenter, kRight };

// Replace the text in a box w wide: the background left of it, the text on its
// own background, the background right of it. Nothing is erased first, so it
// does not flicker. Text wider than the box is not cut off.
static inline void value(TinyGFX& g, const char* s, int16_t x, int16_t y, int16_t w, Align align) {
  const int16_t h = g.fontHeight();
  const uint16_t bg = g.getTextBgColor();
  const int16_t rest = (int16_t)(w - g.textWidth(s));
  const int16_t left = (align == kLeft) ? 0 : (align == kRight) ? rest : (int16_t)(rest / 2);
  if (left > 0) g.fillRect(x, y, left, h, bg);
  g.drawString(s, (int16_t)(x + left), y);
  if (rest > left) g.fillRect((int16_t)(x + w - (rest - left)), y, (int16_t)(rest - left), h, bg);
}
}  // namespace detail
`;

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

/** The calls that draw fixed items; a font, size or colour is set only when it changes. */
function drawing(items, ctx) {
  let s = '';
  let font = null;
  let size = null;
  let color = null;
  for (const it of items) {
    if (it.type === 'text') {
      const f = ctx.fonts.get(it.font);
      if (!f || !it.text) continue;
      if (font !== it.font) s += `  g.setFont(&fonts::${font = it.font});\n`;
      if (size !== it.size) s += `  g.setTextSize(${size = it.size});\n`;
      if (color !== it.color) s += `  g.setTextColor(${hex4(color = it.color)});\n`;
      s += `  g.drawString(${cString(it.text)}, ${textLeft(f, it.text, it.x, it.align, it.size)}, ${textTop(f, it)});\n`;
    } else if (it.type === 'image') {
      if (ctx.images.has(it.image)) s += `  g.drawImage(&images::${it.image}, ${it.x}, ${it.y});\n`;
    } else if (it.type !== 'value' && it.type !== 'area') {
      s += `  ${shape(it)}\n`;
    }
  }
  return s;
}
const fn = (name, body) => `static inline void ${name}(TinyGFX&${body ? ' g' : ''}) {\n${body}}\n`;

function screenSection(screen, ctx) {
  const over = screen.background === null;
  let s = `\n${remark(screen.note)}namespace ${screen.id} {\n\n/// Everything that does not change${over ? ', over what is on the display' : ''}.\n`;
  s += fn('draw', (over ? '' : `  g.fillScreen(${hex4(screen.background)});\n`) + drawing(screen.items.filter((it) => !it.own), ctx));
  for (const it of screen.items) if (it.own) s += `\n/// Not part of draw(): call it when it is to be seen.\n${remark(it.note)}${fn(it.id, drawing([it], ctx))}`;
  for (const it of screen.items) {
    if (it.type === 'value' && ctx.fonts.has(it.font)) {
      const h = ctx.fonts.get(it.font).lineHeight * it.size;
      const align = { left: 'Left', center: 'Center', right: 'Right' }[it.align];
      s += `\n/// Replaces the text in a ${it.w}x${h} box, ${it.align === 'center' ? 'centred' : `${it.align}-aligned`}.\n${remark(it.note)}`
        + `static inline void ${it.id}(TinyGFX& g, const char* s) {\n`
        + `  g.setFont(&fonts::${it.font});\n  g.setTextSize(${it.size});\n`
        + `  g.setTextColor(${hex4(it.color)}, ${hex4(it.bg)});\n`
        + `  detail::value(g, s, ${it.x}, ${textTop(ctx.fonts.get(it.font), it)}, ${it.w}, detail::k${align});\n}\n`;
    }
  }
  const boxed = screen.items.filter((i) => i.box);
  if (boxed.length) s += '\n/// Where these are, for a touch or for drawing around them.\n';
  for (const it of boxed) {
    const b = boxOf(it, ctx);
    s += `static constexpr Area ${it.id}Box = {${b.x}, ${b.y}, ${b.w}, ${b.h}};\n`;
  }
  const areas = screen.items.filter((i) => i.type === 'area');
  if (areas.length) s += `\n/// Reserved for the sketch; nothing is drawn here.\n`;
  for (const a of areas) s += `${remark(a.note)}static constexpr Area ${a.id} = {${a.x}, ${a.y}, ${a.w}, ${a.h}};\n`;
  return `${s}\n}  // namespace ${screen.id}\n`;
}

const isBand = (p) => p.bufferPages > 0;

/** The few lines at the top that show how the header is used. */
function usage(project, ctx) {
  const n = project.name;
  const p = project.panel;
  const own = p.id !== 'custom';
  const { mono } = surfaceOf(project);
  const lcd = own ? `${n}::lcd` : 'lcd';
  const scr = project.screens[0];
  const val = scr?.items.find((i) => i.type === 'value' && ctx.fonts.has(i.font));
  const L = own ? [`${n}::begin();`] : [];
  if (scr) {
    const draw = (g, pad) => [`${pad}${n}::${scr.id}::draw(${g});`,
      ...(val ? [`${pad}${n}::${scr.id}::${val.id}(${g}, ${cString(val.sample)});`] : [])];
    if (own && mono && isBand(p)) L.push(`${n}::panel.render(${lcd}, [&](TinyGFX& g) {`, ...draw('g', '  '), '});');
    else L.push(...draw(lcd, ''), ...(own && mono ? [`${n}::panel.display();`] : []));
  } else if (ctx.fonts.size) {
    const id = [...ctx.fonts.keys()][0];
    L.push(`${lcd}.setFont(&${n}::fonts::${id});`, `${lcd}.drawString("...", 8, 8);`);
  }
  return L.map((l) => `//   ${l}\n`).join('');
}

/** The header. `ctx` is compile()'s result for the same project. */
export function generate(whole, ctx) {
  const project = shownOnly(whole);
  const n = project.name;
  const p = project.panel;
  const own = p.id !== 'custom';
  const e = PANELS.find((x) => x.id === p.id);
  const has = (t) => project.screens.some((s) => s.items.some((i) => i.type === t && (t !== 'value' || ctx.fonts.has(i.font))));
  const { width, height, mono } = surfaceOf(project);

  const contents = [plural(ctx.fonts.size, 'font'), ...(ctx.images.size ? [plural(ctx.images.size, 'image')] : []),
    plural(project.screens.length, 'screen')].join(', ');
  let s = `// ${n} - generated by TinyGFXBuilder\n//\n`;
  s += own ? `// ${e.driver} ${width}x${height} on ${BUS[p.bus.type].label}; ${contents}.\n`
    : `// For a ${width}x${height} ${mono ? 'monochrome' : 'colour'} display the sketch sets up; ${contents}.\n`;
  s += `//\n${usage(project, ctx)}`;
  if (project.screens.length) {
    s += '//\n// The screen functions set the font, the text size and the text colour of what\n'
      + '// they draw on, and leave them set.\n';
  }
  if (own) {
    s += '//\n// Include this from one file only: it defines the display itself. In another\n'
      + `// file, reach the same display with\n//\n//   namespace ${n} { extern TinyGFX lcd; }\n`;
  }
  s += '#pragma once\n#include <TinyGFX.h>\n';
  if (own) s += `#include <TinyGFX/${BUS[p.bus.type].header}.h>\n#include <TinyGFX/panels/${e.id}.h>\n`;
  if (ctx.fonts.size) s += '#include <TinyGFX/FontCell.h>\n';
  if (ctx.images.size) s += '#include <TinyGFX/Image.h>\n';
  if ([...ctx.fonts.values()].some((f) => f.links > 1)) s += '\n#if !TINYGFX_FONT_CHAIN\n#error "A font here is in more than one part: leave TINYGFX_FONT_CHAIN at 1"\n#endif\n';

  if (ctx.fonts.size) s += heading('fonts') + [...ctx.fonts.values()].map((f) => f.source).join('\n');
  if (ctx.images.size) s += heading('images') + [...ctx.images.values()].map((m) => m.source).join('\n');

  s += `\nnamespace ${n} {\n`;
  if (ctx.fonts.size) {
    s += '\nnamespace fonts {\n';
    for (const id of ctx.fonts.keys()) s += `static const TinyGFXFontRef ${id} = {&${symbolOf(project, id)}, &tinygfxFontCellOps};\n`;
    s += '}  // namespace fonts\n';
  }
  if (ctx.images.size) {
    s += '\nnamespace images {\n';
    for (const [id, m] of ctx.images) s += `static const TinyGFXImageRef ${id} = {&${symbolOf(project, id)}, &${m.ops}};\n`;
    s += '}  // namespace images\n';
  }
  if (own) s += heading('panel') + panelSection(p, e);
  if (project.screens.length) {
    const shared = [...(has('area') || project.screens.some((x) => x.items.some((i) => i.box)) ? [AREA] : []), ...(has('value') ? [VALUE] : [])].join('\n');
    s += heading('screens').replace(/\n$/, shared ? '\n' : '') + shared;
    for (const scr of project.screens) s += screenSection(scr, ctx);
  }
  s += `\n}  // namespace ${n}\n`;
  // For tools, and for getting the screens back: paste the header where an AI's reply goes.
  if (project.embed && whole.screens.length) s += `\n${EMBED}${JSON.stringify(readableScreens(whole))}\n`;
  return s;
}

/** A sketch to start from: everything in the project, used once. */
export function exampleSketch(whole, ctx) {
  const project = shownOnly(whole);
  const n = project.name;
  const p = project.panel;
  const own = p.id !== 'custom';
  const { mono } = surfaceOf(project);
  const band = own && mono && isBand(p);
  const scr = project.screens[0];
  let s = `#include "${n}.h"\n`;
  if (!own) return `${s}\n// Set up the display yourself, then draw on it:\n${usage(project, ctx).replace(/^\/\/ {3}/gm, '//   ')}`;
  s += `using ${n}::lcd;\n\nvoid setup() {\n`;
  if (!p.bus.begin && (p.bus.type === 'spi' || p.bus.type === 'i2c')) s += `  ${p.bus.type === 'spi' ? 'SPI' : 'Wire'}.begin();\n`;
  s += `  ${n}::begin();\n`;
  const values = scr?.items.filter((i) => hasFunction(i) && (i.own || ctx.fonts.has(i.font))) ?? [];
  const calls = (g, pad) => values.map((v) => `${pad}${n}::${scr.id}::${v.id}(${g}${v.own ? '' : `, ${cString(v.sample)}`});\n`).join('');
  if (scr && !band) {
    s += `  ${n}::${scr.id}::draw(lcd);\n}\n\nvoid loop() {\n  // Draw each one again when it changes.\n${calls('lcd', '  ')}`;
    if (mono) s += `  ${n}::panel.display();\n`;
    return `${s}  delay(1000);\n}\n`;
  }
  if (scr) {
    return `${s}}\n\nvoid loop() {\n  ${n}::panel.render(lcd, [&](TinyGFX& g) {\n    ${n}::${scr.id}::draw(g);\n${calls('g', '    ')}`
      + '  });\n  delay(1000);\n}\n';
  }
  const id = [...ctx.fonts.keys()][0];
  const text = id ? String.fromCharCode(...ctx.fonts.get(id).needed.filter((c) => ctx.fonts.get(id).glyph(c)).slice(0, 8)) : '';
  const body = (g, pad) => (id ? `${pad}${g}.setFont(&${n}::fonts::${id});\n${pad}${g}.setTextColor(TFT_WHITE);\n`
    + `${pad}${g}.drawString(${cString(text)}, 8, 8);\n` : `${pad}${g}.drawRect(0, 0, ${g}.width(), ${g}.height(), TFT_WHITE);\n`);
  if (band) s += `  ${n}::panel.render(lcd, [&](TinyGFX& g) {\n${body('g', '    ')}  });\n`;
  else s += body('lcd', '  ') + (mono ? `  ${n}::panel.display();\n` : '');
  return `${s}}\n\nvoid loop() {}\n`;
}
