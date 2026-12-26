// The project: what is saved, its defaults, and the rules for names.
//
// A project file is JSON and complete in itself: glyphs and pictures are inside
// it, so the same sketch comes out with no network and no original files.
// docs/builder/CONCEPT.ja.md is the policy behind the shape.
import { bytesOf, fileName, textIn } from './files.js';
import { PANELS } from './panels.js';

export const FORMAT = 'tinygfx-builder';
export const VERSION = 1;
export const FILE_SUFFIX = '.tinygfx.json';

/** What a panel is wired to when nothing is known about the board. */
const GENERIC = { sck: 5, mosi: 6, dc: 3, cs: 4, rst: 2, sda: 21, scl: 22 };

/**
 * Boards whose pins are filled in. **Only ones confirmed on hardware** - a
 * guessed pin costs its reader an evening.
 */
export const BOARDS = [
  {
    id: 'm5stack-core',
    label: 'M5Stack Core / BASIC',
    panel: {
      id: 'ILI9342_320x240', rotation: 0, rst: 33,
      bus: { type: 'spi', begin: true, dc: 27, cs: 14, freq: 24000000 },
      backlight: { pin: 32, on: 1 }, deselect: [4], bandRows: 0,
    },
  },
];

export const BUS_TYPES = { color: ['spi', 'softspi'], mono: ['i2c', 'softi2c', 'spi', 'softspi'] };

const defaultBus = (mono) => (mono
  ? { type: 'i2c', begin: true, address: 0x3c }
  : { type: 'softspi', sck: GENERIC.sck, mosi: GENERIC.mosi, dc: GENERIC.dc, cs: GENERIC.cs });

/** Fill in the pins a bus type needs, keeping the ones already chosen. */
export function busOf(type, old = {}) {
  const pick = (k, d) => (Number.isInteger(old[k]) ? old[k] : d);
  switch (type) {
    case 'spi':
      return { type, dc: pick('dc', GENERIC.dc), cs: pick('cs', GENERIC.cs),
        freq: pick('freq', 24000000), sck: null, miso: null, mosi: null };  // null: SPI.begin() with the board's own pins
    case 'softspi':
      return { type, sck: pick('sck', GENERIC.sck), mosi: pick('mosi', GENERIC.mosi),
        dc: pick('dc', GENERIC.dc), cs: pick('cs', GENERIC.cs) };
    case 'i2c':
      return { type, address: pick('address', 0x3c), sda: null, scl: null,
        clock: pick('clock', null) };
    case 'softi2c':
      return { type, sda: pick('sda', GENERIC.sda), scl: pick('scl', GENERIC.scl), address: pick('address', 0x3c) };
    default:
      throw new Error(`unknown bus: ${type}`);
  }
}

/** The panel settings for a catalogue entry, on the default bus. */
export function panelDefaults(id) {
  const p = PANELS.find((e) => e.id === id);
  if (!p) throw new Error(`unknown panel: ${id}`);
  const bus = defaultBus(p.mono);
  return { id, rotation: 0, rst: p.mono ? -1 : GENERIC.rst, bus: busOf(bus.type, bus), backlight: null,
    deselect: [], bandRows: 0 };
}

/** Its panel is a stand-in, and says so (`undecided`), until the user has chosen one. */
export function newProject() {
  return { format: FORMAT, version: VERSION, name: 'MyDisplay', panel: { ...panelDefaults('ST7789_240x240'), undecided: true },
    code: normalizeCode(), fonts: [], images: [], files: [], screens: [] };
}

/** Whether the drawing functions are called once for each band. */
export const inBands = (p) => (p.id === 'custom' ? p.send === 'render' : p.bandRows > 0);

/** Whether a buffer holds the whole screen. A colour panel's is a single band that is as high as the screen. */
export const inWhole = (p) => {
  const e = PANELS.find((x) => x.id === p.id);
  return e ? (e.mono ? !p.bandRows : p.bandRows >= (p.rotation & 1 ? e.width : e.height)) : ['display', 'epaper'].includes(p.send);
};

/** E-paper: ink on white, where any other panel is light on black. */
export const onPaper = (p) => p.id === 'custom' && p.send === 'epaper';

/** The size as drawn on (rotation applied), and whether it is monochrome. */
export function surfaceOf(project) {
  const p = project.panel;
  if (p.id === 'custom') return { width: p.width, height: p.height, mono: !!p.mono, round: !!p.round };
  const e = PANELS.find((x) => x.id === p.id);
  return p.rotation & 1
    ? { width: e.height, height: e.width, mono: e.mono, round: !!e.round }
    : { width: e.width, height: e.height, mono: e.mono, round: !!e.round };
}

// ---- colours -------------------------------------------------------------

const to8 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31].map(Math.round);
/** RGB565 -> "#rrggbb". */
export const toHex = (c) => c === null ? null : `#${to8(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
/** "#rrggbb" or "#rgb" -> RGB565. Anything else comes back as it is. */
export const fromHex = (s) => {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(s);
  if (!m) return s;
  const n = parseInt(m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1], 16);
  return ((n >> 8) & 0xf800) | ((n >> 5) & 0x07e0) | ((n >> 3) & 0x1f);
};

// ---- names ---------------------------------------------------------------

const CPP = new Set(('alignas alignof and and_eq asm auto bitand bitor bool break case catch char class compl const '
  + 'constexpr continue decltype default delete do double dynamic_cast else enum explicit export extern false float for '
  + 'friend goto if inline int long mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected '
  + 'public register reinterpret_cast return short signed sizeof static static_assert static_cast struct switch template '
  + 'this throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while xor xor_eq '
  // Macros and names Arduino cores define.
  + 'abs min max round radians degrees constrain bit lowByte highByte sq F PI HALF_PI TWO_PI HIGH LOW INPUT OUTPUT DEC HEX '
  + 'OCT BIN LSBFIRST MSBFIRST NULL SPI Wire Serial setup loop main TinyGFX std arduino byte word boolean').split(' '));

export const isName = (s) => typeof s === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(s)
  && !s.includes('__') && !CPP.has(s) && !/^[ABD]\d+$/.test(s);

/** Turn anything into a usable name that is not in `used`. */
export function makeName(want, fallback, used = []) {
  let base = String(want ?? '').replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^[_\d]+/, '')
    .slice(0, 32).replace(/_$/, '');
  if (!base) base = fallback;
  if (!isName(base)) base = `${fallback}_${base}`.replace(/_+/g, '_');
  const taken = new Set(used);
  let n = base;
  for (let i = 2; taken.has(n) || !isName(n); ++i) n = `${base}${i}`;
  return n;
}

export const screenNamesTaken = (project, except) =>
  project.screens.filter((s) => s !== except).map((s) => s.id);
export const itemNamesTaken = (screen, except) => screen.items.filter((i) => i !== except && i.id).map((i) => i.id);

export const newScreen = (project, name) =>
  ({ id: makeName(name, name, screenNamesTaken(project)), background: onPaper(project.panel) ? 0xffff : 0, items: [] });

// ---- items ---------------------------------------------------------------

export const ITEM_TYPES = ['rect', 'circle', 'line', 'text', 'value', 'image', 'area'];
export const NAMED = new Set(['value', 'area']);

export function newItem(type, project, screen) {
  const { width: W, height: H, mono } = surfaceOf(project);
  const cx = W >> 1;
  const cy = H >> 1;
  // One that shows on what it is put on: half as bright as white is where black begins to stand out.
  const back = screen.background ?? (onPaper(project.panel) ? 0xffff : 0);
  const fg = (back >> 11) + ((back >> 5) & 63) + (back & 31) >= 63 ? 0 : 0xffff;
  const font = project.fonts[0]?.id ?? null;
  switch (type) {
    case 'rect': return { type, x: cx - 30, y: cy - 15, w: 60, h: 30, r: 0, fill: false, color: fg };
    case 'circle': return { type, x: cx, y: cy, r: 15, fill: false, color: fg };
    case 'line': return { type, x: cx - 30, y: cy, x2: cx + 30, y2: cy, color: fg };
    case 'text': return { type, text: 'Text', x: cx, y: cy, align: 'center', font, size: 1, color: fg };
    case 'value': return { type, id: makeName('value', 'value', itemNamesTaken(screen)), x: cx - 30, y: cy, w: 60,
      align: 'right', font, size: 1, color: fg, bg: null, sample: '123', chars: '0123456789.-' };
    case 'image': return { type, image: project.images[0]?.id ?? null, x: cx - 8, y: cy - 8 };
    case 'area': return { type, id: makeName('area', 'area', itemNamesTaken(screen)), x: cx - (mono ? 20 : 40),
      y: cy - (mono ? 8 : 20), w: mono ? 40 : 80, h: mono ? 16 : 40 };
    default: throw new Error(`unknown item: ${type}`);
  }
}

// ---- the characters each font needs --------------------------------------

/** Code points of `text` that a font can carry: no controls, BMP only. */
export const codesOf = (text) => [...String(text ?? '')].map((c) => c.codePointAt(0))
  .filter((c) => c >= 0x20 && c !== 0x7f && c <= 0xffff && !(c >= 0xd800 && c < 0xe000));

/**
 * Every code point font `id` has to hold: what the screens write with it, plus
 * what was chosen for it by hand. Sorted, so the output does not depend on order.
 */
export function neededCodes(project, id, resolveCharset) {
  const f = project.fonts.find((x) => x.id === id);
  const set = new Set(codesOf(f.chars));
  for (const c of resolveCharset({ sets: f.sets ?? [], customRanges: f.ranges ?? '' })) if (c <= 0xffff) set.add(c);
  for (const s of project.screens) {
    for (const it of s.items) {
      if (it.font !== id || it.hidden) continue;
      if (it.type === 'text') codesOf(it.text).forEach((c) => set.add(c));
      if (it.type === 'value') codesOf(it.chars + it.sample).forEach((c) => set.add(c));
    }
  }
  return [...set].sort((a, b) => a - b);
}

// ---- reading a file back -------------------------------------------------

const int = (v, d, lo = -32768, hi = 32767) => {
  const n = Math.round(Number(v));
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n));
};
const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const oneLine = (v, max) => str(v, max).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ');
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const pin = (v, d) => int(v, d, -1, 255);
const color = (v, d) => int(v, d, 0, 0xffff);

/** Hex ranges within the BMP, "2190-21FF, 2603"; anything else is dropped. */
export const rangesOf = (v) => str(v, 2000).split(',').map((x) => /^\s*(?:U\+)?([0-9a-f]{1,4})(?:\s*-\s*(?:U\+)?([0-9a-f]{1,4}))?\s*$/i.exec(x)).filter(Boolean)
  .map((m) => (m[2] ? `${m[1]}-${m[2]}` : m[1]).toUpperCase()).join(', ');
const creditOf = (a) => Object.fromEntries(['typeface', 'author', 'license', 'licenseUrl', 'origin', 'sourceHash']
  .filter((k) => a?.[k]).map((k) => [k, oneLine(a[k], 300)]));

/**
 * How the sketch is written, beside `panel.bandRows`: a function for each screen,
 * or a class (`form`); all in the .ino, the screens in one file beside it, or in
 * one for each (`files`); with print(); without what it does not use; what matters
 * in a fill, speed or size ('' is TinyGFX's own choice); which examples of a
 * change stand in loop().
 */
function normalizeCode(c) {
  return { form: oneOf(c?.form, ['plain', 'class'], 'plain'),
    files: oneOf(c?.files, ['one', 'two', 'each'], c?.form === 'class' ? 'each' : 'one'),  // before there was a choice, a class had a file
    print: c?.print === true, trim: c?.trim === true, fill: oneOf(c?.fill, ['', 'small', 'fast'], ''), example: oneOf(c?.example, ['first', 'all', 'none'], 'first') };
}

function normalizePanel(p = {}) {
  if (p.id === 'custom') {
    const mono = !!p.mono;
    // How what is drawn gets to a display of the user's own: at once, or by one of these of its panel.
    const width = int(p.width, 240, 1, 2048), height = int(p.height, 240, 1, 2048);
    return { id: 'custom', width, height, mono, ...(p.round === true && width === height ? { round: true } : {}),
      send: oneOf(p.send, mono ? ['display', 'epaper', 'render'] : ['direct', 'display', 'epaper', 'render'], mono ? 'display' : 'direct') };
  }
  const e = PANELS.find((x) => x.id === p.id);
  if (!e) throw new Error(`unknown panel: ${String(p.id).slice(0, 60)}`);
  const d = panelDefaults(p.id);
  const b = p.bus ?? {};
  const type = oneOf(b.type, BUS_TYPES[e.mono ? 'mono' : 'color'], d.bus.type);
  const base = busOf(type, b);
  const bus = { type };
  for (const k of Object.keys(base)) {
    if (k === 'type') continue;
    if (k === 'address') bus.address = int(b.address, base.address, 0, 0x7f);
    else if (k === 'freq') bus.freq = int(b.freq, base.freq, 100000, 80000000);
    else if (k === 'clock') bus.clock = b.clock == null ? null : int(b.clock, 400000, 10000, 5000000);
    else bus[k] = b[k] == null ? base[k] : pin(b[k], base[k]);
  }
  const out = {
    id: p.id, rotation: int(p.rotation, 0, 0, 3), bus,
    rst: pin(p.rst, d.rst),
    backlight: p.backlight && int(p.backlight.pin, -1) >= 0
      ? { pin: pin(p.backlight.pin, 0), on: p.backlight.on ? 1 : 0 } : null,
    deselect: (Array.isArray(p.deselect) ? p.deselect : []).map((x) => pin(x, -1)).filter((x) => x >= 0).slice(0, 8),
  };
  // Rows drawn at a time. 0: straight to the panel, or for a monochrome one a buffer for the whole screen.
  // Of a colour panel, all the rows it is drawn on make a buffer for the whole screen.
  out.bandRows = int(p.bandRows, 0, 0, e.mono || !(out.rotation & 1) ? e.height : e.width);
  if (e.mono) out.bandRows = out.bandRows < e.height ? out.bandRows & ~7 : 0;  // its memory is 8 rows to a byte
  if (p.undecided === true) out.undecided = true;
  if (typeof p.invert === 'boolean') out.invert = p.invert;
  if (e.mono) {
    if (p.columnOffset != null) out.columnOffset = int(p.columnOffset, 0, 0, 255);
    if (p.contrast != null) out.contrast = int(p.contrast, 0xcf, 0, 255);
  } else {
    if (typeof p.bgr === 'boolean') out.bgr = p.bgr;
    if (Array.isArray(p.mirror)) out.mirror = [!!p.mirror[0], !!p.mirror[1]];
    if (Array.isArray(p.offset)) out.offset = [int(p.offset[0], 0), int(p.offset[1], 0)];
  }
  return out;
}

function normalizeItem(it, project, screen) {
  if (!it || !ITEM_TYPES.includes(it.type)) return null;
  const d = newItem(it.type, project, screen);
  const o = { type: it.type };
  for (const k of ['x', 'y', 'x2', 'y2']) if (k in d) o[k] = int(it[k], d[k]);
  for (const k of ['w', 'h']) if (k in d) o[k] = int(it[k], d[k], 1);
  if ('r' in d) o.r = int(it.r, d.r, 0);
  if ('fill' in d) o.fill = !!it.fill;
  if ('color' in d) o.color = color(it.color, d.color);
  if ('text' in d) o.text = oneLine(it.text);
  if ('align' in d) o.align = oneOf(it.align, ['left', 'center', 'right'], d.align);
  if ('font' in d) o.font = project.fonts.some((f) => f.id === it.font) ? it.font : null;
  if ('size' in d) o.size = int(it.size, 1, 1, 16);
  if ('bg' in d) o.bg = it.bg === null ? null : color(it.bg, d.bg ?? 0);  // null: only the letters are drawn
  if ('sample' in d) o.sample = oneLine(it.sample);
  if ('chars' in d) o.chars = oneLine(it.chars, 4000);
  // Said only when they are not the usual: hidden, a note, text placed by its middle or bottom.
  if (it.hidden === true) o.hidden = true;
  if (oneLine(it.note)) o.note = oneLine(it.note);
  if ('font' in d && ['middle', 'bottom'].includes(it.valign)) o.valign = it.valign;
  if ('id' in d) o.id = makeName(it.id, it.type, itemNamesTaken(screen));
  if ('image' in d) o.image = project.images.some((f) => f.id === it.image) ? it.image : null;
  return o;
}

/** One font, for a project that holds the others. */
export function normalizeFont(f, project) {
  const id = makeName(f.id, 'font', project.fonts.map((x) => x.id));
  const s = f.source ?? {};
  const source = { kind: oneOf(s.kind, ['google', 'file'], 'file'), name: oneLine(s.name, 120),
    em: int(s.em, 16, 6, 200), threshold: int(s.threshold, 128, 1, 255) };
  if (source.kind === 'google') source.weight = int(s.weight, 400, 100, 900);
  if (f.source?.italic === true) source.italic = true;
  source.fallback = oneLine(s.fallback, 120);  // '', 'auto' or a family, for what the typeface lacks
  const attribution = creditOf(f.attribution);
  const others = Array.isArray(f.attribution?.fallbacks) ? f.attribution.fallbacks : [];
  if (others.length) attribution.fallbacks = others.slice(0, 40).map((a) => ({ ...creditOf(a), filled: int(a?.filled, 0, 0) }));
  return { id, source, sets: (f.sets ?? []).filter((x) => /^[A-Za-z0-9]+$/.test(x)), chars: oneLine(f.chars, 20000),
    ranges: rangesOf(f.ranges),
    attribution, missing: (f.missing ?? []).map(Number).filter(Number.isInteger), data: f.data ?? null };
}

/** One screen, for a project whose fonts and images are in place. `except`: the one it replaces. */
export function normalizeScreen(s, project, except) {
  const screen = { id: makeName(s.id, 'Screen', screenNamesTaken(project, except)), background: s.background === null ? null : color(s.background, 0), items: [] };
  if (oneLine(s.note)) screen.note = oneLine(s.note);
  for (const it of s.items ?? []) {
    const o = normalizeItem(it, project, screen);
    if (o) screen.items.push(o);
  }
  return screen;
}

/**
 * Turn a parsed file into a project, or throw. **Everything that reaches the
 * sketch goes through here** - a project may come from someone else, and its
 * names and numbers end up in code.
 */
export function normalize(raw) {
  if (!raw || raw.format !== FORMAT) throw new Error('not a TinyGFXBuilder project');
  if (!(raw.version >= 1 && raw.version <= VERSION)) throw new Error(`project version ${Number(raw.version)} is newer than this tool`);
  const project = { format: FORMAT, version: VERSION, name: makeName(raw.name, 'MyDisplay'),
    panel: normalizePanel(raw.panel), code: normalizeCode(raw.code), fonts: [], images: [], files: [], screens: [] };
  for (const f of raw.fonts ?? []) project.fonts.push(normalizeFont(f, project));
  for (const m of raw.images ?? []) {
    const id = makeName(m.id, 'image', project.images.map((x) => x.id));
    project.images.push({ id, name: oneLine(m.name, 120), width: int(m.width, 1, 1, 2048), height: int(m.height, 1, 1, 2048),
      dither: oneOf(m.dither, ['none', 'floyd-steinberg', 'bayer4'], 'none'), threshold: int(m.threshold, 128, 1, 255),
      invert: !!m.invert, data: str(m.data, 64e6) });
  }
  for (const f of raw.files ?? []) {
    const data = str(f.data, 64e6);
    const bytes = bytesOf(data);
    if (!bytes.length) continue;
    const o = { id: fileName(f.id, project.files), name: oneLine(f.name, 120), size: bytes.length, data };
    if (f.text === true && textIn(bytes) !== null) o.text = true;
    project.files.push(o);
  }
  for (const s of raw.screens ?? []) project.screens.push(normalizeScreen(s, project));
  return project;
}

/** The screens as people and AIs write them: colours as "#rrggbb". */
export const readableScreens = (p) => ({ screens: p.screens.map((s) => ({ ...recolor(s, toHex), items: s.items.map((it) => recolor(it, toHex)) })) });
export const recolor = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, ['color', 'bg', 'background'].includes(k) ? f(v) : v]));

/** The project as it is written out: without what is hidden. */
export const shownOnly = (p) => ({ ...p, screens: p.screens.map((s) => ({ ...s, items: s.items.filter((it) => !it.hidden) })) });

/** A deep copy that shares the glyph data, which nothing changes in place. */
export function cloneProject(p) {
  return { ...structuredClone({ ...p, fonts: [], images: [], files: [] }), images: p.images.map((m) => ({ ...m })), files: p.files.map((f) => ({ ...f })),
    fonts: p.fonts.map(({ data, ...f }) => ({ ...structuredClone(f), data })) };
}
