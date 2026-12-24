// Project -> a sketch to start from. It is meant to be read and kept: a pair of
// functions for each screen - all of it, and only what has changed - with
// numbers made into text the way that works on the smallest boards, too.
import { shownOnly, surfaceOf } from './model.js';
import { cString, inComment } from './generate.js';

const bytes = (s) => new TextEncoder().encode(s).length;
const literal = (s) => s.replace(/%/g, '%%');

/**
 * The lines that put a value into `out`, a char array. What the example in the
 * builder looks like decides: a time of day runs, a number wanders about below
 * the example, other numbers show how they are put into words.
 */
function reading(it, ctx, out) {
  const s = it.sample;
  const print = (format, ...args) => `snprintf(${out}, sizeof ${out}, ${cString(format)}${args.map((a) => `, ${a}`).join('')});`;
  const font = ctx.fonts.get(it.font);
  const digits = [...'0123456789'].every((d) => font.needed.includes(d.charCodeAt(0)) && !font.absent.includes(d.charCodeAt(0)));

  const time = /^(\d\d):(\d\d)(?::(\d\d))?$/.exec(s);
  if (digits && time && +time[1] < 24 && +time[2] < 60) {
    const [, hour, minute, second] = time;
    return [`v = ${+hour * 3600 + +minute * 60 + +(second ?? 0)}L + millis() / 1000;  // for your clock: seconds since midnight`,
      print(`%02ld:%02ld${second ? ':%02ld' : ''}`, 'v / 3600 % 24', 'v / 60 % 60', ...(second ? ['v % 60'] : []))];
  }
  const number = /^([^\d-]*)(-?)(\d{1,8})(?:\.(\d{1,3}))?(\D*)$/.exec(s);
  if (digits && number && number[3].length + (number[4]?.length ?? 0) < 10) {
    const [, before, minus, whole, part, after] = number;
    const most = Number(whole + (part ?? ''));
    const unit = part ? 10 ** part.length : 1;
    const long = most > 32000 ? 'L' : '';
    const v = `v = random(${minus ? `-${most}${long}` : 0}, ${most + 1}${long});  // for your reading`;
    const rest = part?.length > 1 ? `%0${part.length}ld` : '%ld';
    if (!part) return [v, print(`${literal(before)}%ld${literal(after)}`, 'v')];
    return [`${v}, in ${{ 10: 'tenths', 100: 'hundredths', 1000: 'thousandths' }[unit]}: lround(reading * ${unit})`,
      minus ? print(`${literal(before)}%s%ld.${rest}${literal(after)}`, 'v < 0 ? "-" : ""', `labs(v) / ${unit}`, `labs(v) % ${unit}`)
        : print(`${literal(before)}%ld.${rest}${literal(after)}`, `v / ${unit}`, `v % ${unit}`)];
  }
  const runs = s.match(/\d+/g) ?? [];
  if (runs.length > 1 && runs.every((r) => r.length < 5)) {
    const format = literal(s).replace(/\d+/g, (r) => (r[0] === '0' && r.length > 1 ? `%0${r.length}d` : '%d'));
    return [`${print(format, ...runs.map(Number))}  // for your own numbers`];
  }
  return [`${print('%s', cString(s))}  // for your own text`];
}

/** Everything in the project, used the way a finished sketch would. */
export function exampleSketch(whole, ctx) {
  const project = shownOnly(whole);
  const n = project.name;
  const p = project.panel;
  const own = p.id !== 'custom';
  const { mono } = surfaceOf(project);
  const band = own && mono && p.bufferPages > 0;
  const panel = own ? `${n}::panel` : 'panel';
  const { screens } = project;
  const valuesOf = (scr) => scr.items.filter((i) => i.type === 'value' && ctx.fonts.has(i.font));
  const all = screens.flatMap(valuesOf);
  const live = screens.filter((x) => valuesOf(x).length);
  const indent = (lines, pad) => lines.map((l) => `${pad}${l}\n`).join('');

  let s = `// How to use ${n}.h, which TinyGFXBuilder has made.\n`;
  if (screens.length && !band) {
    s += '//\n//   show...()    draws a whole screen: once, when it is to appear.\n';
    if (all.length) s += '//   update...()  draws the values that have changed, and nothing else: as often as you like.\n';
  }
  if (all.length) {
    s += '//\n// The values are stand-ins, such as random numbers: put your clock and your sensors in\n// their place. They are whole numbers because printf() on small boards knows no others.\n';
  }
  s += `#include "${n}.h"\n`;
  if (project.files.length) {
    s += `\n// The files in the header, for whatever takes them:\n${project.files.map((f) => `//   ${n}::files::${f.id}, ${n}::files::${f.id}Size${f.name ? `  // ${inComment(f.name)}` : ''}\n`).join('')}${own ? '\n' : ''}`;
  }
  if (own) s += `using ${n}::lcd;\n`;
  else s += '\n// Your own display goes here, by these names:\n//   TinyGFXPanel... panel(bus, ...);\n//   TinyGFX lcd(panel);\n';

  if (all.length) {
    const most = Math.max(...all.map((i) => bytes(i.sample))) + 1;
    s += `\n// Room for the longest text of a value, in bytes: a letter like あ takes 3.\nstatic const size_t kText = ${Math.max(16, Math.ceil(most / 8) * 8)};\n`;
    if (!band) {
      s += `
/// Keep a new text. False when it is on the display already: then there is nothing to draw.
static bool changed(char* shown, const char* text) {
  if (strcmp(shown, text) == 0) return false;
  strcpy(shown, text);
  return true;
}
`;
    }
  }

  /** The calls for what is neither in draw() nor a value. */
  const extras = (scr, g) => scr.items.flatMap((it) => {
    const at = `${n}::${scr.id}::${it.id}`;
    return [
      ...(it.own ? [`${at}(${g});  // not part of draw(): call it only when it is to be seen`] : []),
      ...(it.type === 'area' ? ['{  // kept free: draw here what you like', `  const ${n}::Area a = ${at};`, `  ${g}.drawRect(a.x, a.y, a.w, a.h, ${mono ? 'TFT_WHITE' : 'TFT_DARKGREY'});`, '}'] : []),
      ...(it.box ? [`// if (${at}Box.contains(x, y)) ...  // a touch at x, y is on it`] : [])];
  });
  const members = (values) => values.map((v) => `${v.id}[kText]`).join(', ');
  const needsV = (values) => values.some((v) => reading(v, ctx, 'text').some((l) => l.startsWith('v = ')));

  for (const scr of screens) {
    const values = valuesOf(scr);
    s += `\n// ---- ${scr.id} ${'-'.repeat(Math.max(4, 70 - scr.id.length))}\n`;
    if (band) {
      s += `\n/// All of ${scr.id}, with its values as they are now.\nstatic void show${scr.id}() {\n`;
      if (values.length) {
        s += `  struct { char ${members(values)}; } now;\n${needsV(values) ? '  long v;\n' : ''}`;
        for (const v of values) s += `\n${indent(reading(v, ctx, `now.${v.id}`), '  ')}`;
        s += '\n';
      }
      s += `  // The buffer is smaller than the screen, so this part runs several times: only draw in it.\n  ${panel}.render(lcd, [&](TinyGFX& g) {\n`
        + `    ${n}::${scr.id}::draw(g);\n${indent([...extras(scr, 'g'), ...values.map((v) => `${n}::${scr.id}::${v.id}(g, now.${v.id});`)], '    ')}  });\n}\n`;
      continue;
    }
    if (values.length) {
      s += `\n/// The values of ${scr.id}: those that have changed, or all of them.\nstatic void update${scr.id}(bool all) {\n`
        + `  static struct { char ${members(values)}; } shown;  // what is on the display\n  char text[kText];\n${needsV(values) ? '  long v;\n' : ''}`;
      for (const v of values) {
        s += `\n${indent([...reading(v, ctx, 'text'), `if (changed(shown.${v.id}, text) || all) ${n}::${scr.id}::${v.id}(lcd, text);`], '  ')}`;
      }
      s += '}\n';
    }
    s += `\n/// All of ${scr.id}${scr.background === null ? ', over what is on the display: to close it, show the screen below again' : ''}.\nstatic void show${scr.id}() {\n`
      + `  ${n}::${scr.id}::draw(lcd);  // everything that does not change\n${indent(extras(scr, 'lcd'), '  ')}`
      + `${values.length ? `  update${scr.id}(true);  // and the values on top of it\n` : ''}}\n`;
  }

  // Several screens: one after the other, so that each of them is seen.
  const tour = screens.length > 1;
  const each = (list, call) => list.map((x) => `    case ${screens.indexOf(x)}: ${call(x)}; break;\n`).join('');
  if (tour) {
    s += `\n// ---- which screen is up ${'-'.repeat(48)}\n\nstatic uint8_t current = 0;\n\n`
      + `static void show(uint8_t n) {\n  current = n;\n  switch (n) {\n${each(screens, (x) => `show${x.id}()`)}  }\n}\n`;
    if (!band && live.length) s += `\nstatic void update() {\n  switch (current) {\n${each(live, (x) => `update${x.id}(false)`)}  }\n}\n`;
  }

  s += '\nvoid setup() {\n';
  if (own) {
    if (!p.bus.begin && (p.bus.type === 'spi' || p.bus.type === 'i2c')) s += `  ${p.bus.type === 'spi' ? 'SPI' : 'Wire'}.begin();\n`;
    s += `  ${n}::begin();\n`;
  } else s += '  // SPI.begin() or Wire.begin() first, if the display is on one of them.\n  lcd.begin();\n';
  const send = mono && !band ? `  ${panel}.display();  // from the buffer to the display\n` : '';

  if (!screens.length) {
    const id = [...ctx.fonts.keys()][0];
    const text = id ? String.fromCodePoint(...ctx.fonts.get(id).needed.filter((c) => !ctx.fonts.get(id).absent.includes(c)).slice(0, 8)) : '';
    const body = (g, pad) => (id ? `${pad}${g}.setFont(&${n}::fonts::${id});\n${pad}${g}.setTextColor(TFT_WHITE);\n`
      + `${pad}${g}.drawString(${cString(text)}, 8, 8);\n` : `${pad}${g}.drawRect(0, 0, ${g}.width(), ${g}.height(), TFT_WHITE);\n`);
    if (band) s += `  ${panel}.render(lcd, [&](TinyGFX& g) {\n${body('g', '    ')}  });\n`;
    else s += body('lcd', '  ') + send;
    return `${s}}\n\nvoid loop() {}\n`;
  }

  s += `  ${tour ? 'show(0)' : `show${screens[0].id}()`};\n${send}}\n\nvoid loop() {\n`;
  if (tour) {
    s += `  // The next screen every 5 seconds, to see them all. In your sketch, call show${screens[1].id}()\n  // or show(1) where it belongs: when a button is pressed, say.\n`
      + `  static uint32_t since = 0;\n  if (millis() - since >= 5000) {\n    since = millis();\n    show((uint8_t)((current + 1) % ${screens.length}));\n  }\n`;
  }
  if (all.length) s += band ? `  ${tour ? 'show(current)' : `show${screens[0].id}()`};\n` : `  ${tour ? 'update()' : `update${screens[0].id}(false)`};\n`;
  return `${s}${tour || all.length ? `${send}  delay(1000);\n` : ''}}\n`;
}
