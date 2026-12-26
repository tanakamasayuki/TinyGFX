// TinyGFXBuilder without its page: the modules the page runs, driven by Node.
//
//   node builder.mjs samples [--check] [name]  sample projects, and the sketches the tests run
//   node builder.mjs preview <project> <jobs.json>    its screens as images: [[screen, values, out.ppm], ...]
//   node builder.mjs all <name>             a sketch with every screen in use, and the RAM the page tells: { files, ram }
//   node builder.mjs files <project>        a project's sketch, as the page gives it: [{ name, text, own }]
//   node builder.mjs sketch <project>       the same in one piece, to stdout
//   node builder.mjs unit                   the rules that need no compiler
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as fontTool from 'lgfx-font-tool';
import * as imageTool from 'gfx-image-tool';

const ROOT = new URL('../../', import.meta.url);
const SRC = new URL('web/src/', ROOT);
const [model, { compile }, { cString, makeFiles, untouched }, raster, { packPixels }, { check }, ai, { encodePictures }, files] = await Promise.all(
  ['model.js', 'compile.js', 'sketch.js', 'raster.js', 'pixels.js', 'check.js', 'ai.js', 'encode.js', 'files.js'].map((f) => import(new URL(f, SRC))));
const [{ inUse, ramOf }, { PANELS: KNOWN }] = await Promise.all(['ram.js', 'panels.js'].map((f) => import(new URL(f, SRC))));
const deps = { fontTool, encode: (job) => encodePictures(imageTool, job) };
const RULES = readFileSync(new URL('web/AI_SCREENS.md', ROOT), 'utf8');

const read = (path) => model.normalize(JSON.parse(readFileSync(path, 'utf8')));
const filesOf = async (project) => makeFiles(project, await compile(project, deps));
/** The files as the compiler sees them: each in the place where it is first included. */
function joined(files) {
  const had = new Set();
  const read = (f) => f.text.replace(/^#pragma once\n/m, '').replace(/^#include "(.+)"\n/gm, (_, name) => {
    if (had.has(name)) return '';
    had.add(name);
    return read(files.find((x) => x.name === name));
  });
  return read(files[0]);
}
const sketchOf = async (project) => joined(await filesOf(project));

async function preview(project, screenId, values) {
  const { width, height, mono } = model.surfaceOf(project);
  const s = new raster.Surface(width, height, mono);
  const ctx = await compile(project, deps);
  for (const id of screenId.split('+')) raster.drawScreen(s, project.screens.find((x) => x.id === id), ctx, values);  // 'Main+Dialog': the one over the other
  return s;
}

// ---- the samples -----------------------------------------------------------

async function font(project, id, name, em, chars = '', threshold = 128) {
  const f = { id, source: { kind: 'google', name, em, threshold, weight: 400 }, sets: [], chars, missing: [], data: null,
    attribution: { typeface: name, origin: `Google Fonts: ${name}` } };
  project.fonts.push(f);
  return f;
}
/** Put the glyphs in, once the screens say which ones are needed: from `had`, the project as it was, or from Google Fonts. */
async function fill(project, had) {
  const { defaultCacheDir, resolveSource } = await import('./node_modules/lgfx-font-tool/bin/sources.js');
  for (const f of project.fonts) {
    const old = had?.fonts.find((x) => x.id === f.id && JSON.stringify(x.source) === JSON.stringify(model.normalizeFont(f, { fonts: [] }).source));
    const codes = model.neededCodes(project, f.id, fontTool.resolveCharset);
    if (old && codes.every((c) => old.missing.includes(c) || old.data.glyphs.some((g) => g.cp === c))) {
      Object.assign(f, { data: old.data, missing: old.missing, attribution: old.attribution });
      continue;
    }
    const made = await resolveSource({ google: f.source.name, em: f.source.em, threshold: f.source.threshold,
      codepoints: codes, cache: defaultCacheDir(), offline: false });
    f.data = fontTool.serializeFont(made.font);
    f.missing = made.missing;
    const { sourceHash, ...attribution } = made.attribution;  // the page does not have the whole file to hash
    f.attribution = attribution;
  }
  return model.normalize(JSON.parse(JSON.stringify(project)));
}
const project = (name, panel) => ({ ...model.newProject(), name, panel });
const text = (t, x, y, o = {}) => ({ type: 'text', text: t, x, y, align: 'left', font: 'body', size: 1, color: 0xffff, ...o });
const value = (id, x, y, w, sample, chars, o = {}) =>
  ({ type: 'value', id, x, y, w, sample, chars, align: 'right', font: 'body', size: 1, color: 0xffff, bg: 0, ...o });
const area = (id, x, y, w, h) => ({ type: 'area', id, x, y, w, h });

/** A picture drawn by arithmetic: a disc with a clear outside and a ramp inside. */
async function disc(id, n, colors) {
  const rgba = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; ++i) {
    const [dx, dy] = [(i % n) * 2 + 1 - n, Math.floor(i / n) * 2 + 1 - n];
    if (dx * dx + dy * dy <= n * n) rgba.set([...colors[Math.floor((i % n) * colors.length / n)], 255], i * 4);
  }
  return { id, name: `${id}.png`, width: n, height: n, dither: 'none', threshold: 128, invert: false, data: await packPixels(rgba) };
}

const SAMPLES = {
  async MinimalDisplay() {
    const p = project('MinimalDisplay', structuredClone(model.BOARDS.find((b) => b.id === 'm5stack-core').panel));
    await font(p, 'body', 'Roboto', 24, 'Hello, 0123456789');
    return p;
  },
  async ColorDisplay() {
    const p = project('ColorDisplay', model.panelDefaults('ST7789_240x240'));
    await font(p, 'body', 'Noto Sans JP', 16, '', 100);
    await font(p, 'big', 'Roboto', 40);
    p.screens.push({ id: 'Main', background: 0, items: [
      { type: 'rect', x: 0, y: 0, w: 240, h: 28, r: 0, fill: true, color: 0x1945 },
      { type: 'rect', x: 8, y: 36, w: 224, h: 96, r: 6, fill: false, color: 0x4a69 },
      { type: 'line', x: 16, y: 100, x2: 223, y2: 100, color: 0x4a69 },
      text('室内モニター', 8, 6), text('温度', 20, 44), text('℃', 204, 74), text('湿度', 20, 108),
      value('battery', 180, 6, 52, '100%', '0123456789%', { color: 0x9f35, bg: 0x1945 }),
      value('temp', 68, 50, 132, '-12.5', '0123456789.-', { font: 'big' }),
      value('humidity', 68, 108, 132, '45.6%', '0123456789.%', { align: 'center', color: 0x07ff }),
      area('graph', 8, 140, 224, 92),
    ] });
    return p;
  },
  async MonoDisplay() {
    const p = project('MonoDisplay', { ...model.panelDefaults('SSD1306_128x64'), bandRows: 8 });
    await font(p, 'body', 'DotGothic16', 16, '', 176);
    p.screens.push({ id: 'Main', background: 0, items: [
      { type: 'line', x: 0, y: 16, x2: 127, y2: 16, color: 0xffff },
      text('室温', 0, 0), text('℃', 112, 0),
      value('temp', 64, 0, 48, '-12.5', '0123456789.-'),
      area('graph', 0, 20, 128, 44),
    ] });
    return p;
  },
  // Every kind of item in every variation, on a rotated panel. Not a layout
  // anyone would want; it is what the preview and the sketch are held to.
  async EveryDisplay() {
    const p = project('EveryDisplay', { ...model.panelDefaults('ST7789_240x320'), rotation: 1 });
    await font(p, 'body', 'Noto Sans JP', 16, '', 100);
    await font(p, 'sans', 'Montserrat', 18);
    p.images.push(await disc('ball', 24, [[255, 0, 0], [255, 160, 0], [255, 255, 0]]), await disc('dot', 9, [[0, 255, 255]]),
      await disc('ramp', 32, Array.from({ length: 32 }, (_, i) => [i * 8, 255 - i * 8, (i * 40) & 255])));
    p.screens.push({ id: 'Shapes', background: 0x0008, items: [
      { type: 'rect', x: 4, y: 4, w: 50, h: 30, r: 0, fill: false, color: 0xf800 },
      { type: 'rect', x: 60, y: 4, w: 50, h: 30, r: 9, fill: true, color: 0x07e0 },
      { type: 'rect', x: 116, y: 4, w: 51, h: 31, r: 40, fill: false, color: 0xffe0 },
      { type: 'rect', x: 173, y: 4, w: 7, h: 2, r: 3, fill: false, color: 0xffff },
      { type: 'circle', x: 30, y: 70, r: 22, fill: false, color: 0x07ff },
      { type: 'circle', x: 84, y: 70, r: 21, fill: true, color: 0xf81f },
      { type: 'circle', x: 130, y: 70, r: 0, fill: true, color: 0xffff },
      { type: 'line', x: 150, y: 50, x2: 250, y2: 90, color: 0xffff },
      { type: 'line', x: 250, y: 50, x2: 230, y2: 118, color: 0x001f },
      { type: 'line', x: 300, y: 118, x2: 300, y2: 50, color: 0xfd20 },
      { type: 'line', x: 310, y: 45, x2: 260, y2: 45, color: 0xfd20 },
      { type: 'rect', x: 290, y: -10, w: 60, h: 40, r: 8, fill: true, color: 0x8410 },
      { type: 'image', image: 'ball', x: 4, y: 100 }, { type: 'image', image: 'dot', x: 40, y: 100 },
      { type: 'image', image: 'ramp', x: 60, y: 100 }, { type: 'image', image: 'ramp', x: 304, y: 220 },
    ] });
    p.screens.push({ id: 'Texts', background: 0x2104, items: [
      text('左 \\ "quote" ??=', 0, 0), text('まんなか', 160, 30, { align: 'center', size: 2, color: 0xffe0 }),
      text('みぎ Wiji', 319, 70, { align: 'right', color: 0x07ff }),
      text('Quick, jumpy', 160, 100, { align: 'center', font: 'sans' }), text('AV.', 319, 130, { align: 'right', font: 'sans', size: 3 }),
      value('left', 0, 180, 100, '12:34', '0123456789:', { align: 'left', bg: null }),
      value('middle', 110, 180, 101, 'jy 7', '0123456789 jy', { align: 'center', font: 'sans', bg: 0xf800 }),
      value('right', 220, 180, 100, '99', '0123456789', { size: 2, bg: 0x07e0, color: 0 }),
      value('narrow', 100, 215, 20, 'wide', '', { align: 'center', bg: 0x8000 }),
    ] });
    // Without a background, with text placed by its middle and its bottom, and with a value that something lies on.
    p.screens.push({ id: 'Dialog', background: null, note: 'Drawn over another screen', items: [
      { type: 'rect', x: 40, y: 60, w: 240, h: 120, r: 8, fill: true, color: 0x4208 },
      text('まんなか', 160, 90, { align: 'center', valign: 'middle' }), text('した Wiji', 270, 179, { align: 'right', valign: 'bottom', font: 'sans' }),
      value('count', 60, 121, 80, '42', '0123456789', { valign: 'middle', size: 3, bg: 0x4208, note: 'seconds left' }),
      { ...text('かくす', 60, 60), hidden: true },
      { type: 'line', x: 60, y: 121, x2: 140, y2: 121, color: 0xf800 }, { type: 'circle', x: 250, y: 90, r: 12, fill: true, color: 0xf800 },
      text('警報', 190, 110, { color: 0xf800 }), { type: 'rect', x: 170, y: 140, w: 60, h: 24, r: 4, fill: false, color: 0xffff },
    ] });
    return p;
  },
  // Pictures on a monochrome panel, in every way of getting there. It has no
  // panel of its own, so that a sketch can hold it beside MonoDisplay.
  async EveryMono() {
    const p = project('EveryMono', { id: 'custom', width: 128, height: 64, mono: true });
    const ramp = Array.from({ length: 31 }, (_, i) => [i * 8, i * 8, i * 8]);
    p.images.push(await disc('split', 31, ramp), { ...await disc('spread', 31, ramp), dither: 'floyd-steinberg' }, { ...await disc('dots', 31, ramp), dither: 'bayer4' },
      { ...await disc('turned', 17, ramp), invert: true, threshold: 60 });
    p.screens.push({ id: 'Main', background: 0, items: [
      { type: 'rect', x: 0, y: 32, w: 128, h: 32, r: 0, fill: true, color: 0xffff },
      ...['split', 'spread', 'dots', 'turned'].flatMap((image, i) => [{ type: 'image', image, x: i * 32, y: 0 }, { type: 'image', image, x: i * 32 + 5, y: 33 }]),
      { type: 'image', image: 'spread', x: 120, y: -9 },
    ] });
    return p;
  },
  // Several screens and a dialog, each a class: examples/BuilderScreens is made from it.
  async RoomScreens() {
    const p = { ...project('RoomScreens', { ...model.panelDefaults('SSD1306_128x64'), bandRows: 8 }), code: { form: 'class', files: 'each' } };
    await font(p, 'body', 'DotGothic16', 16, '', 176);
    await font(p, 'big', 'VT323', 48);
    p.screens.push({ id: 'Main', background: 0, items: [
      text('Room', 0, 0), value('humidity', 72, 0, 56, '100%', '0123456789%'), { type: 'line', x: 0, y: 16, x2: 127, y2: 16, color: 0xffff },
      value('temp', 0, 25, 108, '-12.5', '0123456789.-', { font: 'big' }), text('C', 127, 37, { align: 'right' }),
    ] });
    p.screens.push({ id: 'Records', background: 0, items: [
      text('Since power-on', 0, 0), { type: 'line', x: 0, y: 16, x2: 127, y2: 16, color: 0xffff },
      text('Highest', 0, 22), value('highest', 72, 22, 56, '-12.5', '0123456789.-'),
      text('Lowest', 0, 42), value('lowest', 72, 42, 56, '-12.5', '0123456789.-'),
    ] });
    p.screens.push({ id: 'Alert', background: null, items: [
      { type: 'rect', x: 12, y: 6, w: 104, h: 52, r: 5, fill: true, color: 0xffff },
      text('Too hot', 64, 9, { align: 'center', color: 0 }), value('over', 20, 31, 88, '88.8', '0123456789.', { align: 'center', font: 'middle', color: 0, bg: 0xffff }),
    ] });
    await font(p, 'middle', 'VT323', 32);
    return p;
  },
  // For looking at on real panels (tests/manual/builder_m5stack and builder_oled).
  async CheckColor() {
    const p = project('CheckColor', structuredClone(model.BOARDS.find((b) => b.id === 'm5stack-core').panel));
    await font(p, 'body', 'Roboto', 18);
    await font(p, 'big', 'Roboto', 48);
    p.images.push(await disc('ball', 72, Array.from({ length: 24 }, (_, i) => [255 - i * 6, 60 + i * 6, i * 10])));
    p.screens.push({ id: 'Main', background: 0, items: [
      { type: 'rect', x: 0, y: 0, w: 320, h: 28, r: 0, fill: true, color: 0x1945 },
      value('way', 8, 5, 210, 'whole screen, straight', 'abcdefghijklmnopqrstuvwxyz ,', { align: 'left', bg: 0x1945 }),
      value('time', 222, 5, 90, '999.9 ms', '0123456789. ms', { color: 0xffe0, bg: 0x1945 }),
      { type: 'rect', x: 8, y: 36, w: 210, h: 92, r: 8, fill: false, color: 0x4a69 },
      text('Temperature', 18, 42), text('Humidity', 18, 104), value('temp', 50, 63, 158, '-12.5', '0123456789.-', { font: 'big' }),
      value('humidity', 110, 104, 98, '100.0%', '0123456789.%', { color: 0x07ff }),
      { type: 'image', image: 'ball', x: 236, y: 44 }, value('onBall', 240, 70, 64, '-12.5', '0123456789.-', { align: 'center', bg: null }),
      { type: 'rect', x: 7, y: 135, w: 306, h: 98, r: 0, fill: false, color: 0x4a69 }, area('graph', 8, 136, 304, 96),
    ] });
    p.screens.push({ id: 'Alert', background: null, items: [
      { type: 'rect', x: 60, y: 60, w: 200, h: 110, r: 10, fill: true, color: 0xa000 }, { type: 'rect', x: 60, y: 60, w: 200, h: 110, r: 10, fill: false, color: 0xffff },
      text('Closing in', 160, 72, { align: 'center' }), value('seconds', 120, 100, 80, '10', '0123456789', { align: 'center', font: 'big', bg: 0xa000 }),
    ] });
    return p;
  },
  async CheckOled() {
    const p = project('CheckOled', { ...model.panelDefaults('SSD1306_128x64'), bandRows: 8 });
    await font(p, 'body', 'Silkscreen', 8);
    await font(p, 'big', 'VT323', 32);
    p.screens.push({ id: 'Main', background: 0, items: [
      value('way', 0, 0, 84, 'all, whole', 'abcdefghijklmnopqrstuvwxyz ,', { align: 'left' }), value('time', 84, 0, 44, '999.9', '0123456789.'),
      { type: 'line', x: 0, y: 11, x2: 127, y2: 11, color: 0xffff },
      value('temp', 0, 15, 76, '-12.5', '0123456789.-', { font: 'big' }), { type: 'rect', x: 86, y: 14, w: 42, h: 24, r: 4, fill: true, color: 0xffff },
      value('inverse', 90, 20, 34, '-12.5', '0123456789.-', { align: 'center', color: 0, bg: 0xffff }), area('graph', 0, 42, 128, 22),
    ] });
    p.screens.push({ id: 'Alert', background: null, items: [
      { type: 'rect', x: 24, y: 8, w: 80, h: 48, r: 6, fill: true, color: 0 }, { type: 'rect', x: 24, y: 8, w: 80, h: 48, r: 6, fill: false, color: 0xffff },
      value('seconds', 44, 16, 40, '10', '0123456789', { align: 'center', font: 'big' }),
    ] });
    return p;
  },
};
/** Settings the samples do not touch, to be compiled on real cores. */
const committed = (name) => read(new URL(`${name}${model.FILE_SUFFIX}`, PROJECTS));
/** Several screens, with texts that a C string or printf() would stumble over, and a dialog. */
const several = (project) => {
  const font = project.fonts[0].id;
  const value = (id, sample, y) => ({ type: 'value', id, sample, x: 0, y, w: 100, font, color: 0xffff, bg: 0, chars: '0123456789' });
  return { ...project, screens: [
    { id: 'Clock', background: 0, items: [value('time', '23:59', 0), value('date', '12月24日(木)', 9), value('seconds', '08:05:09', 18), value('text', 'a "%s" b', 27)] },
    { id: 'Setup', background: 0, items: [{ type: 'rect', x: 1, y: 1, w: 9, h: 9, r: 0, fill: true, color: 0xffff }, { type: 'area', id: 'graph', x: 20, y: 1, w: 9, h: 9 }] },
    { id: 'Alert', background: null, items: [value('shown', '-12.5', 0), value('v', '100%', 9), value('all', '0.05 V', 18), value('lcd', '-40', 27)] }] };
};
const fileOf = (id, content, o = {}) => { const bytes = Uint8Array.from(Buffer.from(content)); return { id, name: `${id}.x`, size: bytes.length, data: files.packBytes(bytes), ...o }; };
/** Every byte there is, and a text with all that a C string stumbles over. */
const RAW = Uint8Array.from({ length: 515 }, (_, i) => i & 255);
const TEXT = `\ufeff<p class="a">室温 25℃ 😀</p>\r\n\t\\0 ??/ ???) \u007f\u202e1\n\n${'長い行 '.repeat(90)}\n%d "\\`;
const VARIANTS = {
  files: async () => ({ ...model.newProject(), files: [fileOf('raw', RAW), fileOf('page', TEXT, { text: true })], code: { files: 'two' } }),
  several: async () => several(committed('ColorDisplay')),
  pages: async () => { const p = several(committed('MonoDisplay')); return { ...p, panel: { ...p.panel, bandRows: 8 } }; },
  bands: async () => { const p = several(committed('ColorDisplay')); return { ...p, panel: { ...p.panel, bandRows: 1, rotation: 1 } }; },
  color: async () => committed('ColorDisplay'),
  classcolor: async () => ({ ...several(committed('ColorDisplay')), code: { form: 'class', files: 'two', print: true, trim: true, example: 'all' } }),
  whole: async () => { const p = several(committed('ColorDisplay')); return { ...p, panel: { ...p.panel, bandRows: 240 } }; },
  classbands: async () => { const p = several(committed('ColorDisplay')); return { ...p, code: { form: 'class', files: 'one' }, panel: { ...p.panel, bandRows: 1 } }; },
  classmono: async () => { const p = committed('MonoDisplay'); return { ...p, code: { form: 'class', files: 'each' }, panel: { ...p.panel, bandRows: 0 } }; },
  classpages: async () => ({ ...several(committed('MonoDisplay')), code: { form: 'class', files: 'each' } }),
  // Every setting of "How it is made" at once: with print(), and without what is not used.
  setcolor: async () => ({ ...committed('ColorDisplay'), code: { files: 'each', print: true, trim: true, fill: 'fast', example: 'all' }, panel: { ...model.panelDefaults('ST7789_240x240'), bus: { type: 'spi', dc: 3, cs: 4, freq: 24e6 } } }),
  setbands: async () => { const p = several(committed('ColorDisplay')); return { ...p, code: { print: true, trim: true, fill: 'fast', example: 'all' }, panel: { ...p.panel, bandRows: 1 } }; },
  setmono: async () => ({ ...committed('MonoDisplay'), code: { files: 'two', print: true, trim: true, fill: 'small', example: 'all' } }),
  mono: async () => committed('MonoDisplay'),
  minimal: async () => committed('MinimalDisplay'),
  base: async () => model.newProject(),
  every: async () => committed('EveryDisplay'),
  tuned: async () => ({ ...committed('ColorDisplay'), code: { files: 'two' }, panel: { ...model.panelDefaults('ST7735_128x160'), rotation: 3, invert: true, bgr: false,
    mirror: [true, false], offset: [2, 1], backlight: { pin: 9, on: 0 }, deselect: [7, 8] } }),
  oled: async () => ({ ...committed('MonoDisplay'), panel: { ...model.panelDefaults('SH1106_128x64'), rst: 7, contrast: 80, invert: false,
    columnOffset: 2, rotation: 2, bus: { type: 'softi2c', sda: 3, scl: 4, address: 0x3d } } }),
  spioled: async () => ({ ...committed('MonoDisplay'), screens: [], panel: { ...model.panelDefaults('SSD1306_128x32'), bandRows: 8,
    bus: { type: 'spi', dc: 3, cs: 4 } } }),
  esp32spi: async () => ({ ...committed('ColorDisplay'), panel: { ...model.panelDefaults('ILI9341_240x320'),
    bus: { type: 'spi', dc: 27, cs: 14, freq: 40000000, sck: 18, miso: 19, mosi: 23 } } }),
  esp32i2c: async () => ({ ...committed('MonoDisplay'), panel: { ...model.panelDefaults('SSD1306_128x64'),
    bus: { type: 'i2c', address: 0x3c, sda: 21, scl: 22, clock: 400000 } } }),
};
const PROJECTS = new URL('web/samples/', ROOT);
/** The sketches that tests/builder_color and builder_mono run whole, bus and all. */
const RUN = {
  'builder_color/ColorDisplay.h': (p) => (p.name === 'ColorDisplay' ? p : null),
  'builder_color/ColorBands.h': (p) => (p.name === 'ColorDisplay' ? { ...p, panel: { ...p.panel, bandRows: 7 } } : null),
  'manual/builder_m5stack/Straight.h': (p) => (p.name === 'CheckColor' ? { ...p, code: { ...p.code, form: 'class', files: 'each' } } : null),
  'manual/builder_m5stack/Bands.h': (p) => (p.name === 'CheckColor' ? { ...p, code: { ...p.code, form: 'class', files: 'each' }, panel: { ...p.panel, bandRows: 8 } } : null),
  'manual/builder_oled/Whole.h': (p) => (p.name === 'CheckOled' ? { ...p, code: { ...p.code, form: 'class', files: 'each' }, panel: { ...p.panel, bandRows: 0 } } : null),
  'manual/builder_oled/Bands.h': (p) => (p.name === 'CheckOled' ? { ...p, code: { ...p.code, form: 'class', files: 'each' } } : null),
  'builder_mono/MonoDisplay.h': (p) => (p.name === 'MonoDisplay' ? p : null),
  'builder_mono/MonoClass.h': (p) => (p.name === 'MonoDisplay' ? { ...p, code: { ...p.code, form: 'class', files: 'each' } } : null),
};

/** An example of the library: all of it but the .ino is as the page gives it. */
const EXAMPLE = { RoomScreens: 'examples/BuilderScreens/' };

async function samples(checkOnly, only) {
  let stale = 0;
  const put = (url, body) => {
    if (existsSync(url) && readFileSync(url, 'utf8') === body) return;
    ++stale;
    console.log(`${checkOnly ? 'out of date' : 'wrote'}: ${fileURLToPath(url)}`);
    if (!checkOnly) writeFileSync(url, body);
  };
  for (const [name, make] of Object.entries(SAMPLES)) {
    if (only && name !== only) continue;
    const url = new URL(`${name}${model.FILE_SUFFIX}`, PROJECTS);
    // --check reads the committed project: what must not move is the sketch.
    const p = checkOnly ? read(url) : await fill(await make(), existsSync(url) ? read(url) : null);
    if (!checkOnly) put(url, `${JSON.stringify(p, null, 1)}\n`);
    for (const [path, of] of Object.entries(RUN)) if (of(p)) put(new URL(`tests/${path}`, ROOT), await sketchOf(of(p)));
    if (EXAMPLE[name]) for (const f of await filesOf(p)) if (!f.own) put(new URL(EXAMPLE[name] + f.name, ROOT), f.text);
  }
  if (checkOnly && stale) process.exitCode = 1;
}

// ---- the rules -------------------------------------------------------------

async function unit() {
  const sample = (n) => JSON.parse(readFileSync(new URL(`${n}${model.FILE_SUFFIX}`, PROJECTS), 'utf8'));

  // Names that would not compile, or would collide, never come out.
  for (const bad of ['class', 'SPI', 'A0', 'B1', 'a b', '9x', '_x', 'a__b', '', 'min']) {
    assert(!model.isName(bad), bad);
    assert(model.isName(model.makeName(bad, 'font')), bad);
  }
  assert.equal(model.makeName('temp', 'v', ['temp']), 'temp2');

  // A hostile file cannot put anything of its own into the sketch.
  const evil = sample('ColorDisplay');
  evil.name = 'X{};\n#include "/etc/passwd"';
  evil.panel.bus.dc = '3);system("x"';
  evil.panel.rotation = '1;';
  evil.fonts[0].attribution.license = 'x\n#error owned';
  evil.screens[0].id = 'draw(){}';
  evil.screens[0].items[3].text = 'a"); evil("\n\\';
  evil.screens[0].items[7].id = 'fonts';
  evil.screens[0].items[0].color = '0); evil(';
  const h = await sketchOf(model.normalize(evil));
  assert(!/^#error owned|^#include "/m.test(h) && !h.includes('system('));
  assert(h.includes('g.drawString("a\\"); evil(\\" \\\\", 8, 6);'), 'the text is escaped, not obeyed');
  assert.throws(() => model.normalize({ format: 'other' }));
  assert.throws(() => model.normalize({ format: model.FORMAT, version: 99 }));
  assert.equal(cString('??='), '"?\\?="');

  // Saving and opening changes nothing, and neither does doing it twice.
  for (const n of Object.keys(SAMPLES)) {
    const p = model.normalize(sample(n));
    assert.deepEqual(model.normalize(JSON.parse(JSON.stringify(p))), p, n);
    assert.equal(await sketchOf(model.cloneProject(p)), await sketchOf(p), n);
  }

  // What is not used is not written.
  const bare = await sketchOf(model.newProject());
  assert(!/FontCell|Image\.h|TileCanvas|extern|---- data/.test(bare));
  const color = model.normalize(sample('ColorDisplay'));
  const free = { ...color, panel: { id: 'custom', width: 240, height: 240, mono: false } };
  assert(!/TinyGFXBus|panels\/|^TinyGFX lcd/m.test(await sketchOf(free)), 'fonts and screens stand alone');
  // A panel of the user's own: how it is sent is a choice, and what does not fit it falls back.
  const ownPanel = async (send, o = {}) => sketchOf(model.normalize({ ...color, panel: { id: 'custom', width: 240, height: 240, mono: false, send, ...o.panel }, code: { ...color.code, ...o.code } }));
  assert.equal(await ownPanel('direct'), await sketchOf(free));
  assert.equal(await ownPanel('sideways'), await sketchOf(free));
  assert.equal(await ownPanel('direct', { panel: { mono: true } }), await ownPanel('display', { panel: { mono: true } }));
  assert(!/panel\.(display|render)|canvas/.test(await ownPanel('direct')));
  assert((await ownPanel('display')).includes('  drawMain(lcd);\n  panel.display();\n}') && (await ownPanel('display')).includes(';  // 52 wide: a shorter one leaves nothing behind\n  // panel.display();\n'));
  assert((await ownPanel('epaper')).includes('  drawMain(lcd);\n  panel.display();\n}') && (await ownPanel('epaper')).includes('leaves nothing behind\n  // panel.displayFast();\n'));
  assert((await ownPanel('render')).includes('  panel.render(lcd, drawMain);\n}') && (await ownPanel('render')).includes('  // panel.render(lcd, drawMain, 180, 6, 52, '));
  // On e-paper a new screen is white, and what is put on it black; anywhere else what shows on the background.
  for (const [send, mono, background] of [['epaper', true, 0xffff], ['epaper', false, 0xffff], ['display', true, 0], ['direct', false, 0]]) {
    const q = model.normalize({ ...color, panel: { id: 'custom', width: 200, height: 200, mono, send }, screens: [] });
    q.screens.push(model.newScreen(q, 'Main'));
    assert.equal(q.screens[0].background, background, send);
    assert.equal(model.newItem('text', q, q.screens[0]).color, 0xffff ^ background, send);
    assert.equal(model.newItem('text', q, { items: [], background: null }).color, 0xffff ^ background, `a dialog, ${send}`);
    assert.equal(model.newItem('rect', q, { items: [], background: 0xffe0 }).color, 0, 'on yellow');
    assert.equal(model.newItem('rect', q, { items: [], background: 0x001f }).color, 0xffff, 'on blue');
    assert.equal(ai.aiPrompt(q, await compile(q, deps), '', [], null).includes('e-paper'), send === 'epaper');
  }
  const ink = await ownPanel('epaper', { code: { form: 'class' } });
  assert(ink.includes('draw(lcd); panel.display(); }\n') && ink.includes('{ drawTemp(lcd); panel.displayFast(); }\n') && ink.includes('    lcd.clearClipRect();\n    panel.displayFast();\n'));
  assert((await ownPanel('render', { code: { form: 'class' } })).includes('    panel.render(lcd, [this](TinyGFX& g) { draw(g); }, x, y, w, h);\n'));

  // The order things are sent in: the glass before begin(), commands after.
  const tuned = model.normalize({ ...model.newProject(), panel: { ...model.panelDefaults('ST7789_240x240'), invert: false,
    bgr: true, mirror: [true, false], offset: [0, 80], rotation: 3, backlight: { pin: 9, on: 0 }, deselect: [7] } });
  const order = ['pinMode(7, OUTPUT)', 'setOffset(0, 80)', 'setRgbOrder(true)', 'setMirror(true, false)', 'lcd.begin()', 'setRotation(3)',
    'invertDisplay(false)', 'lcd.fillScreen', 'digitalWrite(9, LOW)'];
  for (const bandRows of [0, 4]) {
    const names = bandRows ? order.map((x) => x.replace('lcd.fillScreen', 'canvas.render(lcd')) : order;
    const made = await sketchOf({ ...tuned, panel: { ...tuned.panel, bandRows } });
    const at = names.map((x) => made.indexOf(x));
    assert(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), `${names[at.findIndex((x, i) => x < 0 || (i && x < at[i - 1]))]} is out of place`);
  }
  assert(/^  SPI.begin\(\);\n  lcd.begin\(\);\n  drawMain\(lcd\);\n  pinMode\(32, OUTPUT\);/m.test(await sketchOf({ ...color, panel: { ...model.panelDefaults('ILI9342_320x240'), bus: { type: 'spi', dc: 1, cs: 2, freq: 4e7 }, backlight: { pin: 32, on: 1 } } })), 'the bus, the panel, the first picture, the light');

  // Files: as they were, under names that do not meet, and text only where it is text.
  const given = model.normalize({ ...model.newProject(), files: [fileOf('a', RAW, { text: true }), fileOf('aSize', 'x', { name: 'x??/\\' }), fileOf('a', TEXT, { text: true }), fileOf('1 "', 'y'), { id: 'none', data: '' }] });
  assert.deepEqual(given.files.map((f) => [f.id, f.size, !!f.text]), [['a', 515, false], ['aSize2', 1, false], ['a2', Buffer.byteLength(TEXT), true], ['file', 1, false]].map((x, i) => (i === 3 ? [given.files[3].id, ...x.slice(1)] : x)));
  assert.equal(new Set(given.files.flatMap((f) => [f.id, `${f.id}Size`])).size, 8);
  assert.deepEqual(model.normalize(JSON.parse(JSON.stringify(given))), given);
  assert.deepEqual(model.cloneProject(given), given);
  const held = await sketchOf(given);
  assert.deepEqual([.../ fileA\[\] TINYGFX_FONT_PROGMEM = \{\n([^}]+)\}/.exec(held)[1].matchAll(/0x(..)/g)].map((m) => parseInt(m[1], 16)), [...RAW]);
  assert(held.includes('extern const char fileA2[];') && held.includes('const char fileA2[] TINYGFX_FONT_PROGMEM =') && held.includes('const size_t fileASize = 515;') && !/\?\?\/|\\$/m.test(held) && !held.includes('\u202e'), held);
  assert(files.isSecret(Buffer.from('-----BEGIN RSA PRIVATE KEY-----')) && !files.isSecret(Buffer.from('-----BEGIN CERTIFICATE-----')));

  // The page is told about what will go wrong.
  const p = model.normalize(sample('ColorDisplay'));
  p.panel.rst = p.panel.bus.dc;
  p.screens[0].items[8].sample = '-12345678.9';
  p.screens[0].items[3].text = '室内漢';
  p.screens[0].items[10].x = 200;
  const codes = check(p, await compile(p, deps)).map((w) => w.code);
  for (const c of ['pin', 'overflow', 'glyphs', 'offScreen']) assert(codes.includes(c), `${c} not reported: ${codes}`);
  assert.deepEqual(check(color, await compile(color, deps)), []);
  // A round panel has no corners: text there is told, and the AI knows of it. Shapes may run through them.
  const round = structuredClone(color);
  round.panel = { ...model.panelDefaults('GC9A01_240x240') };
  assert(model.surfaceOf(round).round && !model.surfaceOf(color).round);
  const ownRound = (w, h) => model.surfaceOf(model.normalize({ ...color, panel: { id: 'custom', width: w, height: h, round: true } })).round;
  assert(ownRound(468, 468) && !ownRound(468, 466), 'one of the user\'s own may be round, when it can be');
  const corners = check(round, await compile(round, deps));
  assert(corners.length > 0 && corners.every((w) => w.code === 'corner' && ['text', 'value'].includes(round.screens[0].items[w.index].type)), JSON.stringify(corners));
  assert(ai.aiPrompt(round, await compile(round, deps), '', [], null).includes('The panel is round') && !ai.aiPrompt(color, await compile(color, deps), '', [], null).includes('is round'));
  // A number whose font has not all the digits: told, and passed on to an AI. The others on that font may bring them in.
  const short = structuredClone(color);
  for (const it of short.screens[0].items) if (it.type === 'value') Object.assign(it, { font: 'big', chars: '', sample: '21.5' });
  short.fonts.find((x) => x.id === 'big').chars = '';
  const shortCtx = await compile(short, deps);
  assert(check(short, shortCtx).filter((x) => x.code === 'digits').every((x) => x.chars === '0346789') && check(short, shortCtx).some((x) => x.code === 'digits'), JSON.stringify(check(short, shortCtx)));
  assert(ai.aiPrompt(short, shortCtx, '', [], null).includes('shows a number, but its chars lack 0346789'));

  // The sketch: plain calls, in the order of the screen, and nothing that is only there to help.
  const plain = joined(makeFiles(color, await compile(color, deps)));
  assert(plain.includes('void drawMain(TinyGFX& g) {\n  g.fillScreen(0x0000);\n  g.fillRect(0, 0, 240, 28, 0x1945);'));
  assert(plain.includes('g.drawRightString("-12.5", 200, 50);  // temp') && plain.includes('const int16_t graphX = 8, graphY = 140, graphW = 224, graphH = 92;') && plain.includes('  // graph: left free for your own drawing (graphX, graphY, graphW, graphH)\n'));
  assert(/void setup\(\) \{\n  lcd.begin\(\);\n  drawMain\(lcd\);\n\}\n\nvoid loop\(\) \{\n  \/\/ When battery has changed, write it over the old one/.test(plain));
  assert(plain.includes('  // lcd.drawRightString("100%", 232, 6, 52);  // 52 wide'));
  assert(!/snprintf|millis|namespace|static inline|struct /.test(plain));

  // How it is written: only what is asked for, only where it means something, and what is left out is not needed.
  const written = async (p, code, panel = {}) => (await sketchOf(model.normalize({ ...p, code, panel: { ...p.panel, ...panel } })));
  const defines = (t) => Object.fromEntries([...t.slice(0, t.indexOf('#include')).matchAll(/^#define TINYGFX_(\w+) (\d+)  \/\/ \S/gm)].map((m) => [m[1], +m[2]]));
  const mono = model.normalize(sample('MonoDisplay'));
  const every = model.normalize(sample('EveryDisplay'));
  const spi = { bus: { type: 'spi', dc: 1, cs: 2, freq: 4e7 } };
  for (const [p, code, panel, want] of [
    [color, {}, {}, {}], [color, { fill: 'fast' }, {}, {}], [color, { fill: 'fast' }, spi, { FILL_CHUNK: 32 }], [color, { fill: 'small' }, spi, {}],
    [color, { fill: 'fast' }, { bandRows: 1 }, { TILE_FAST_FILL: 1 }], [mono, { fill: 'fast' }, {}, { MONO_BUFFER_PAGES: 1 }],
    [mono, { fill: 'small' }, { bandRows: 0 }, { MONO_BUFFER_PAGES: 0, MONO_FAST_FILL: 0 }], [color, { trim: true }, {}, { FONT_SCALE: 0 }],
    [mono, { trim: true }, {}, { MONO_BUFFER_PAGES: 1, FONT_SCALE: 0, FONT_RECORDS: 0 }], [every, { trim: true }, {}, {}],
    [{ ...color, panel: { id: 'custom', width: 240, height: 240, mono: false } }, { fill: 'fast' }, {}, {}]]) assert.deepEqual(defines(await written(p, code, panel)), want);
  // Digits alone, with nothing behind them: straight to the panel they are written over on a colour, in bands they are not.
  const digits = structuredClone(color);
  digits.screens[0].items = digits.screens[0].items.filter((i) => i.id === 'temp').map((i) => ({ ...i, bg: null }));
  for (const x of digits.fonts) Object.assign(x, { chars: '', sets: [], ranges: '' });
  digits.fonts = digits.fonts.filter((x) => x.id === 'big');
  assert.deepEqual([(await written(digits, { trim: true })).includes('FONT_BG 0'), (await written(digits, { trim: true }, { bandRows: 1 })).includes('FONT_BG 0')], [false, true]);
  assert.equal(defines(await written(digits, { trim: true })).FONT_UTF8, 0);
  const printing = await written(several(color), { print: true, example: 'none' }, { bandRows: 1 });
  assert(printing.includes('#include <TinyGFX/Print.h>') && printing.includes('TinyGFXPrint lcd(panel);') && !/\(TinyGFX& g\)/.test(printing) && /void loop\(\) \{\n\}/.test(printing));
  const whole = await written(color, { example: 'all' });
  for (const x of ['  // lcd.drawRightString("-12.5", 200, 50, 132);', '  // lcd.drawCenterString("45.6%", 134, 108, 132);', '  // lcd.fillRect(graphX, graphY, graphW, graphH, 0x0000);']) assert(whole.includes(x), x);
  assert((await written(color, { example: 'all' }, { bandRows: 4 })).includes('  // canvas.render(lcd, drawMain, graphX, graphY, graphW, graphH);'));
  // Places of the same name on two screens, and ones that would meet another name.
  const spots = structuredClone(color);
  spots.screens.push({ id: 'Two', background: 0, items: [area('graph', 1, 2, 3, 4), area('font', 5, 6, 7, 8)] });
  const placed = await written(spots, {});
  assert(placed.includes('const int16_t graph2X = 1,') && placed.includes('(graph2X, graph2Y, graph2W, graph2H)'));
  // A value is given its width where its box would show, and only there.
  const boxed = structuredClone(color);
  Object.assign(boxed.screens[0].items.find((i) => i.id === 'temp'), { bg: 0x1945 });
  const box = await written(boxed, {});
  assert(box.includes('g.drawRightString("-12.5", 200, 50, 132);') && box.includes('g.drawRightString("100%", 232, 6);'));
  assert.deepEqual(model.normalize({ ...color, code: { print: 1, fill: 'x); evil(', example: 9 } }).code, { form: 'plain', files: 'one', print: false, trim: false, fill: '', example: 'first' });
  // From before there was a choice: a class had a file, a function had none.
  assert.deepEqual([{ form: 'class' }, { form: 'plain' }, { form: 'class', files: 'one' }, { files: '../x' }].map((code) => model.normalize({ ...color, code }).code.files), ['each', 'one', 'one', 'one']);

  // A class for each screen: the same calls whatever the way of drawing, and names that meet nothing.
  const one = async (p, panel = {}, code = {}) => written(p, { form: 'class', ...code }, panel);
  const forms = await Promise.all([one(color), one(color, { bandRows: 4 }), one(mono), one(mono, { bandRows: 0 })]);
  for (const t of forms) assert(t.includes('\n  mainScreen.show();\n') && t.includes('  void temp(const char* text) {') && t.includes('char tempText[8] = "-12.5";') && !/void draw\w+\(TinyGFX& g\) \{\n\}/.test(t));
  assert(forms[0].includes('&& shown == this) drawTemp(lcd);') && forms[1].includes('canvas.render(lcd, [this]') && forms[2].includes('panel.render(lcd, [this]') && forms[3].includes('&& shown == this) { drawTemp(lcd); panel.display(); }'));
  assert(forms[0].includes('  // mainScreen.battery("100%");  // up to 7 bytes') && (await one(color, {}, { example: 'all' })).includes('  // mainScreen.redraw(graphX, graphY, graphW, graphH);'));
  // All in the .ino, in one file beside it, or in one for each: the compiler is given the same screens.
  for (const p of [color, several(color), mono]) {
    const bodies = await Promise.all(['one', 'two', 'each'].map(async (files) => (await one(p, {}, { files })).match(/^class [\s\S]+?\n\};\n\w+ \w+;/gm).join('\n').replace(/^ *(\/\/ graph:|if \(drawGraph).*\n/gm, '')));
    assert(bodies[0].length > 500 && bodies.every((b) => b === bodies[0]), p.name);
  }
  // In files: the .ino is the user's, and a change to one screen is in the file of that screen alone.
  const folder = async (change = () => {}, code = {}) => { const q = structuredClone(several(color)); q.code = { form: 'class', ...code }; change(q); return filesOf(model.normalize(q)); };
  const before = await folder();
  assert.deepEqual(before.map((f) => [f.name, f.own]), [['ColorDisplay.ino', true], ['Screens.h', false], ['ClockScreen.h', false], ['SetupScreen.h', false], ['AlertScreen.h', false], ['Display.h', false], ['DisplayData.h', false]]);
  const changed = async (change, code) => { const from = await folder(undefined, code); return (await folder(change, code)).filter((f, i) => f.text !== from[i].text).map((f) => f.name); };
  assert.deepEqual(await changed((q) => { q.screens[1].items[0].x += 3; }), ['SetupScreen.h']);
  assert.deepEqual(await changed((q) => { q.panel.rotation = 2; }), ['Display.h']);
  // With functions too, and in one file beside the .ino: nothing of the layout is in what the user writes.
  for (const form of ['plain', 'class']) for (const bandRows of [0, 1]) {
    const move = (y) => (q) => { q.panel.bandRows = bandRows; for (const it of q.screens[0].items) it.y += y; };
    const [a, b] = await Promise.all([0, 3].map((y) => folder(move(y), { form, files: 'two', example: 'all' })));
    assert.deepEqual([a.map((f) => f.name), a[0].text === b[0].text, a[1].text === b[1].text], [['ColorDisplay.ino', 'Screens.h'], true, false], `${form} ${bandRows}`);
    assert(/^\/\/ .+\n#include "Screens.h"\n/.test(a[0].text) && untouched(a[1].text) && !/\d{2}, \d/.test(a[0].text), a[0].text);
  }
  assert.deepEqual(await changed((q) => { q.screens[1].items[0].x += 3; }, { form: 'plain', files: 'each' }), ['SetupScreen.h']);
  assert.deepEqual(await changed((q) => { q.fonts[0].data.glyphs[5].yOffset -= 1; }), ['DisplayData.h']);
  for (const f of before) {
    if (f.own) continue;
    assert(untouched(f.text) && untouched(f.text.replace(/\n/g, '\r\n')) && f.text.startsWith('// ') && f.text.includes('\n#pragma once\n'), f.name);
    for (const by of [f.text.replace('made with', 'made by'), `${f.text}int a;\n`, f.text.slice(0, -10), '']) assert(!untouched(by), f.name);
  }
  assert(before[1].text.includes('#include "ClockScreen.h"\n#include "SetupScreen.h"\n') && before[0].text.includes('void drawGraph(TinyGFX& g) {\n') && before[4].text.includes('#include "ClockScreen.h"\n'));
  assert(before[3].text.includes('void drawGraph(TinyGFX& g) __attribute__((weak));') && before[3].text.includes('    if (drawGraph) drawGraph(g);\n'));
  const mine = await folder((q) => { q.panel = { id: 'custom', width: 240, height: 240, mono: false }; });
  assert(mine.some((f) => f.name === 'OwnDisplay.h' && f.own) && mine[0].text.includes('  startDisplay();\n'));
  const empty = await folder((q) => { q.screens = []; });
  assert(empty.map((f) => f.name).join() === 'ColorDisplay.ino,Screens.h,Display.h' && !/^class|mainScreen|keep\(/m.test(joined(empty)) && empty[0].text.includes('  startDisplay();\n  lcd.fillScreen(0x0000);\n'), 'without a screen there is no class');
  // A function for each screen, in files: a value is a variable, with what draws it again.
  const apart = async (p, panel = {}) => (await filesOf(model.normalize({ ...p, code: { files: 'two', example: 'all' }, panel: { ...p.panel, ...panel } }))).map((f) => f.text);
  let [top, beside] = await apart(color);
  assert(beside.includes('char tempText[8] = "-12.5";\nvoid drawTemp(TinyGFX& g) {\n') && beside.includes('  drawTemp(g);\n') && beside.includes('  if (drawGraph) drawGraph(g);\n') && !beside.includes('tempX'));
  assert(top.includes('  // snprintf(batteryText, sizeof(batteryText), "100%%");  // up to 7 bytes\n  // drawBattery(lcd);\n') && top.includes('  // lcd.setClipRect(graphX, graphY, graphW, graphH);\n  // drawMain(lcd);\n  // lcd.clearClipRect();\n') && top.includes('  startDisplay();\n  drawMain(lcd);\n}'));
  [top, beside] = await apart(color, { bandRows: 4 });
  assert(beside.includes('char tempText[8] = "-12.5";\nconst int16_t tempX = 68, tempY = 50, tempW = 132, tempH = ') && !beside.includes('drawTemp') && top.includes('  // canvas.render(lcd, drawMain, tempX, tempY, tempW, tempH);\n'));
  [top, beside] = await apart(mono, { bandRows: 0 });
  assert(top.includes('  // drawTemp(lcd);\n  // panel.display();\n') && top.includes('  // panel.render(lcd, drawMain, graphX, graphY, graphW, graphH);\n'));
  const odd = several(color);
  odd.screens.push({ ...odd.screens[0], id: 'clock' }, { ...odd.screens[1], id: 'ClockScreen' });
  for (const [i, id] of ['show', 'draw', 'redraw', 'keep', 'lcd', 'fontBody', 'clockScreen', 'delay', 'a', 'aText', 'drawA'].entries()) odd.screens[1].items.push({ ...odd.screens[0].items[0], id, y: i * 9 });
  const strange = await one(odd);
  const inside = /class SetupScreen \{[\s\S]+?\n\};/.exec(strange)[0];
  const members = [...inside.matchAll(/^  (?:void|char) (\w+)/gm)].map((m) => m[1]);
  assert.equal(new Set(members).size, members.length, `${members}`);
  for (const x of ['keep', 'lcd', 'fontBody', 'clockScreen']) assert(!members.includes(x), `${x} hides the one outside`);
  assert.equal(new Set(strange.match(/^class \w+/gm)).size, 5);
  assert.equal(new Set(strange.match(/^\w+Screen\w* \w+;/gm)).size, 5);
  // Written over by itself only when that is all there is to do: nothing on top, one colour behind.
  const busy = structuredClone(color);
  const [temp, battery] = ['temp', 'battery'].map((id) => busy.screens[0].items.find((i) => i.id === id));
  Object.assign(temp, { bg: null });
  battery.bg = null;
  busy.screens[0].items.push({ type: 'line', x: 70, y: 60, x2: 90, y2: 60, color: 0xffff });
  const over = await one(busy);
  const busyApart = (await apart(busy))[0];
  assert(busyApart.includes('  // lcd.setClipRect(tempX, tempY, tempW, tempH);\n  // drawMain(lcd);\n') && busyApart.includes('  // drawBattery(lcd);\n'));
  assert(/sizeof\(tempText\)\)\) redraw\(68, 50, 132, \d+\);/.test(over) && over.includes('&& shown == this) drawBattery(lcd);') && over.includes('g.setTextColor(0x9F35, 0x1945);'));

  const layered = structuredClone(color);
  layered.screens[0].items = [{ ...color.screens[0].items.find((i) => i.id === 'temp'), bg: null }, color.screens[0].items[0]];
  const inOrder = joined(makeFiles(model.normalize(layered), await compile(layered, deps)));
  assert(inOrder.indexOf('drawRightString') < inOrder.indexOf('fillRect') && inOrder.includes('g.setTextColor(0xFFFF);'), 'what lies on top of a value stays there');
  const many = model.normalize(several(color));
  const more = joined(makeFiles(many, await compile(many, deps)));
  assert(more.includes('  drawClock(lcd);\n  // drawSetup(lcd);\n  // drawAlert(lcd);\n') && more.includes('"a \\"%s\\" b"'));
  // Names that differ only in their first letter do not meet, and a hostile file stays inside its strings.
  const twins = structuredClone(color);
  twins.screens.push({ ...twins.screens[0], id: 'main2' }, { ...twins.screens[0], id: 'Main2' });
  const twin = joined(makeFiles(twins, await compile(twins, deps)));
  assert.equal(new Set(twin.match(/^void \w+/gm)).size, 5);
  const hostile = model.normalize(evil);
  assert(!/^#error owned|^#include "/m.test(joined(makeFiles(hostile, await compile(hostile, deps)))));

  // Fonts: too thin is told apart from missing, and what a CellFont cannot say is refused, not written wrongly.
  const f = structuredClone(color);
  const glyph = f.fonts[0].data.glyphs.find((g) => g.cp === '℃'.charCodeAt(0));
  glyph.data = btoa('\0'.repeat(atob(glyph.data).length));
  let [w] = check(f, await compile(f, deps));
  assert.deepEqual([w.code, w.chars], ['blank', '℃']);
  f.fonts[0].data = structuredClone(f.fonts[0].data);  // data is never changed in place
  f.fonts[0].data.glyphs.find((g) => g.data && g.height).yOffset = -200;
  w = check(f, await compile(f, deps)).find((x) => x.code === 'tooBig');
  assert.equal(w?.font, f.fonts[0].id);

  // Through an AI and back: what is sent can be taken in unchanged.
  for (const n of Object.keys(SAMPLES)) {
    const q = model.normalize(sample(n));
    const sent = ai.aiPrompt(q, await compile(q, deps), 'x', [], RULES);
    const now = /# Screens now\n(.+)\n/.exec(sent)[1];
    if (!q.screens.length) { assert.equal(now, '{"screens":[]}'); continue; }
    const same = (text) => {
      const back = ai.readReply(q, text);
      assert.deepEqual([back.screens, back.lost, back.skipped, back.newFonts], [q.screens, [], 0, []], n);
    };
    same(`Here you are:\n\`\`\`json\n${now}\n\`\`\`\nEnjoy {it}.`);
    same(`Sure. ${now} Done.`);
  }
  const faces = [{ family: 'Roboto', script: 'latin', by: '' }, { family: 'Roboto Mono', script: 'latin', mono: true, by: '' }];
  const asked = ai.aiPrompt(p, await compile(p, deps), '', faces, RULES);
  assert(asked.includes('- Main / temp: the sample is ') && asked.includes('latin: Roboto, Roboto Mono (fixed width)'), 'problems and typefaces are passed on');
  assert(asked.includes('`sample` is the **longest**'), 'the rules are not in the text');
  const on = ai.aiPrompt(p, await compile(p, deps), '', faces, null);
  assert(on.includes('given earlier in this conversation') && on.includes('- Main / temp: the sample is ') && !on.includes('**longest**') && !on.includes('Roboto Mono'), 'going on in a chat repeats what it has');
  // A request about one screen carries that screen only; one for a new screen, all of them.
  const pair = { ...p, screens: [p.screens[0], { id: 'Setup', background: 0, items: [] }] };
  const pairCtx = await compile(pair, deps);
  const told = (target) => { const t = ai.aiPrompt(pair, pairCtx, '', [], null, target); return [/# Request\n(.+)/.exec(t)[1], JSON.parse(/# Screens now\n(.+)\n/.exec(t)[1]).screens.map((x) => x.id).join(), t.includes('# Problems')]; };
  assert.deepEqual(told('Setup'), ['Change only the screen "Setup", and reply with that screen alone. The project also has Main; leave them out.', 'Setup', false]);
  assert.deepEqual(told(ai.ALL).slice(1), ['Main,Setup', true]);
  assert(told(ai.NEW)[0].startsWith('Add a new screen') && told(ai.NEW)[1] === 'Main,Setup');
  // The rules name everything the tool can read, and their example is one it takes in without a remark.
  for (const x of [...model.ITEM_TYPES, 'align', 'valign', 'size', 'bg', 'sample', 'chars', 'note', 'hidden', 'background', 'typeface', 'weight', 'italic']) assert(new RegExp(`\\b${x}\\b`).test(RULES), `${x} is not in the rules`);
  const example = JSON.parse(/```json\n([\s\S]+?)```/.exec(RULES)[1]);
  const fresh = { ...model.newProject(), name: 'Example' };
  const taken = ai.readReply(fresh, RULES, faces);
  assert.deepEqual([taken.skipped, taken.unknown, taken.lost, taken.newFonts], [0, [], [], ['label', 'big']]);
  assert.deepEqual(model.readableScreens({ ...fresh, screens: taken.screens }).screens[0].items.map((i) => i.id), example.screens[0].items.map((i) => i.id));
  for (const [i, it] of example.screens[0].items.entries()) for (const k of Object.keys(it)) assert(k in taken.screens[0].items[i], `${it.type}.${k} in the example is not kept`);
  // As wide as Roboto is: the advice on widths holds, and nothing in the example reaches over.
  const rough = (em) => ({ lineHeight: Math.round(em * 1.3), ascent: em, needed: [...'0123456789'].map((d) => d.charCodeAt(0)), absent: [], lacking: [], blank: [], glyph: () => ({ xAdvance: Math.ceil(em * 0.6), width: 1, height: 1, xOffset: 0, yOffset: 0, bitmap: { data: [1] } }) });
  assert.deepEqual(check({ ...fresh, screens: taken.screens, fonts: taken.fonts }, { fonts: new Map(taken.fonts.map((x) => [x.id, rough(x.source.em)])), empty: new Map(), images: new Map() }).map((x) => [x.code, x.name]), []);

  const reply = ai.readReply(color, JSON.stringify({
    fonts: [{ id: 'big', typeface: 'Orbitron', size: 9 }, { id: 'class', typeface: 'roboto', size: 40.4, weight: 700, italic: true }, { id: 'x', typeface: 'Comic Sans' }],
    screens: [
      { id: 'Main', items: [{ type: 'rect', x: 1.6, y: 2, w: 3, h: 4, fill: true, color: '#f00' }, { type: 'button' }, null,
        { type: 'value', id: 'temp', font: 'nope', x: 0, y: 0, w: 9, bg: '#0000ff' }, { type: 'text', text: 'a', font: 'class', x: 0, y: 9, valign: 'bottom', note: 'n' }] },
      { id: 'x(){}', background: null, items: [] }] }), faces);
  assert.deepEqual(reply.screens[0].items[0], { type: 'rect', x: 2, y: 2, w: 3, h: 4, r: 0, fill: true, color: 0xf800 });
  assert.deepEqual([reply.screens[0].items[1].font, reply.screens[0].items[1].bg], [null, 0x001f]);
  assert.deepEqual([reply.changed.map((c) => [c.id, c.added]), reply.lost, reply.skipped, reply.unknown],
    [[['Main', false], ['x', true]], ['Main / battery', 'Main / humidity', 'Main / graph'], 2, ['Comic Sans']]);
  assert.equal(reply.screens[1].background, null);
  const [made] = reply.newFonts;
  assert(model.isName(made) && reply.screens[0].items[2].font === made, 'a font whose name had to change is still found');
  const { source } = reply.fonts.at(-1);
  assert.deepEqual([source.name, source.em, source.weight, source.italic], ['Roboto', 40, 700, true]);
  assert.deepEqual(color, model.normalize(sample('ColorDisplay')), 'the project itself is not touched');
  for (const bad of ['', 'no', '{"screens":[]}', '{"a":1}', '[1]', 'null']) assert.equal(ai.readReply(color, bad), null, bad);

  // On a monochrome panel a picture of two colours goes by its settings like any other; one with nothing lit is still a picture.
  const two = async (o) => {
    const rgba = new Uint8Array(8 * 2 * 4).map((_, i) => (i % 4 === 3 ? 255 : Math.floor(i / 4) % 8 < 3 ? 0 : 255));
    const pictures = [{ width: 8, height: 2, dither: 'none', threshold: 128, invert: false, data: await packPixels(rgba), ...o }];
    const [m] = await encodePictures(imageTool, { mono: true, pictures });
    assert([...m.px].every((c, i) => !m.on[i] || c === 0xffff), 'lit in something else than white');
    return [...m.on.slice(0, 8)].join('');
  };
  assert.deepEqual([await two(), await two({ invert: true }), await two({ data: await packPixels(new Uint8Array(64)) })], ['00011111', '11100000', '00000000']);

  // Undo, and what counts as saved.
  const { Store } = await import(new URL('store.js', SRC));
  const st = new Store(() => {});
  st.keep = async () => {};
  assert(!st.dirty);
  st.edit((q) => { q.name = 'One'; });
  assert(st.dirty);
  st.markSaved();
  st.edit((q) => { q.name = 'Two'; });
  st.replace(model.newProject());
  assert(!st.dirty && st.past.length === 3);
  st.undo();
  assert(st.dirty && st.project.name === 'Two', 'another project cannot be taken back');
  st.undo();
  assert(!st.dirty && st.project.name === 'One');
  clearTimeout(st.timer);

  // Hidden items stay in the project only; notes cannot get out of their comment;
  // a screen without a background does not clear; y may be the middle or the bottom.
  const extra = sample('ColorDisplay');
  Object.assign(extra.screens[0].items.find((i) => i.id === 'temp'), { hidden: true });
  Object.assign(extra.screens[0].items.find((i) => i.id === 'battery'), { note: 'evil \\\n#error', valign: 'bottom', y: 100 });
  Object.assign(extra.screens[0], { background: null, note: 'over ??/' });
  const e = model.normalize(extra);
  assert.deepEqual(model.normalize(JSON.parse(JSON.stringify(e))), e);
  const eh = await sketchOf(e);
  const f16 = (await compile(e, deps)).fonts.get('body').lineHeight;
  for (const x of ['// over ?? /\n// Goes over what is on the display.\n', `g.drawRightString("100%", 232, ${100 - f16}, 52);  // battery: evil \\ #error\n`]) assert(eh.includes(x), `${x} is not in\n${eh}`);
  for (const x of ['// temp', 'g.fillScreen', '??/']) assert(!eh.includes(x), x);
  assert(!/\\\n/.test(eh), 'a comment runs into the next line');

  // Names never meet, and only items that need one have one.
  const named = model.normalizeScreen({ id: 'S', items: [{ type: 'area', id: 'a' }, { type: 'value', id: 'a' }, { type: 'rect', id: 'not kept' }] }, model.newProject());
  assert.deepEqual(named.items.map((i) => i.id), ['a', 'a2', undefined]);

  // Every text of the page is there in every language, and fills in the same things.
  const { COLUMNS, PANEL_NOTES, TEXTS } = await import(new URL('lang.js', SRC));
  const { PANELS } = await import(new URL('panels.js', SRC));
  const holes = (t) => (t.match(/\{\d\}/g) ?? []).sort().join();
  const said = new Set();
  for (const f of readdirSync(SRC)) {
    const source = readFileSync(new URL(f, SRC), 'utf8');
    if (f === 'lang.js') continue;
    const calls = source.match(/\bL\(['"`]/g)?.length ?? 0;
    const texts = [...source.matchAll(/\bL\(('(?:[^'\\]|\\.)*'|"[^"]*"),\s*('(?:[^'\\]|\\.)*'|"[^"]*")/g)].map((m) => m.slice(1).map((x) => (0, eval)(x)));
    assert.equal(texts.length, calls, `${f}: a text is not two plain strings`);
    for (const [ja, en] of texts) {
      said.add(en);
      assert.equal(holes(ja), holes(en), en);
      assert.equal(TEXTS[en]?.length, COLUMNS.length, `not translated: ${en}`);
      for (const t of TEXTS[en]) assert(t && holes(t) === holes(en), `${en}: ${t}`);
    }
  }
  assert.deepEqual(Object.keys(TEXTS).filter((k) => !said.has(k)), [], 'translated, but not used');
  assert.deepEqual(Object.keys(PANEL_NOTES).sort(), PANELS.map((x) => x.id).sort());
  for (const n of Object.values(PANEL_NOTES)) assert.equal(n.length, 2 + COLUMNS.length);

  // The page and these tests load the same libraries.
  const page = readFileSync(new URL('web/index.html', ROOT), 'utf8');
  const { dependencies } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'));
  for (const lib of ['lgfx-font-tool', 'gfx-image-tool']) assert(page.includes(`${lib}@${dependencies[lib]}/`), `${lib} version differs`);
  console.log('ok');
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'samples') await samples(args.includes('--check'), args.find((x) => !x.startsWith('--')));
else if (cmd === 'sketch' || cmd === 'files') {  // with other settings: '{"code":{"trim":true},"panel":{"bandRows":1}}'
  const p = read(args[0]);
  for (const [k, v] of Object.entries(JSON.parse(args[1] ?? '{}'))) p[k] = { ...p[k], ...v };
  const made = await filesOf(model.normalize(p));
  process.stdout.write(cmd === 'files' ? JSON.stringify(made) : joined(made));
}
else if (cmd === 'all') {
  const p = model.normalize(await VARIANTS[args[0]]());
  const made = await filesOf(p);
  console.log(JSON.stringify({ files: made.map((f) => ({ ...f, text: inUse(f.text) })), ram: ramOf(p, model.surfaceOf(p), KNOWN.find((x) => x.id === p.panel.id), made) }));
}
else if (cmd === 'preview') {
  const project = read(args[0]);
  for (const [screen, values, out] of JSON.parse(readFileSync(args[1], 'utf8'))) {
    const s = await preview(project, screen, values);
    writeFileSync(out, Buffer.concat([Buffer.from(`P6\n${s.width} ${s.height}\n255\n`), Buffer.from(s.toBytes(3))]));
  }
} else if (cmd === 'unit') await unit();
else { console.error('samples [--check] | files | sketch | preview | all | unit'); process.exitCode = 2; }
