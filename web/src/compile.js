// Project -> what gets drawn and written: each font packed as a CellFont, each
// picture encoded for TinyGFX. The two libraries are passed in, so this runs
// the same in a browser and in Node.
import { neededCodes, surfaceOf } from './model.js';
import { unpackPixels } from './pixels.js';

const lowerFirst = (s) => s[0].toLowerCase() + s.slice(1);

/** The C name of a font's or a picture's data. Global, so the project is in it. */
export const symbolOf = (project, id) => `${lowerFirst(project.name)}_${id}`;

const deserialized = new WeakMap();  // glyph data is never changed in place
function glyphsOf(fontTool, data) {
  if (!deserialized.has(data)) deserialized.set(data, fontTool.deserializeFont(data));
  return deserialized.get(data);
}

const packed = new WeakMap();  // glyph data -> { key, result } of its last packing
function compileFont(project, f, fontTool) {
  const needed = neededCodes(project, f.id, fontTool.resolveCharset);
  if (!f.data) return { empty: true, needed, absent: needed };
  const key = JSON.stringify([symbolOf(project, f.id), needed, f.attribution]);
  if (packed.get(f.data)?.key !== key) packed.set(f.data, { key, result: packFont(project, f, needed, fontTool) });
  return packed.get(f.data).result;
}

// Characters that are meant to have no pixels.
const INKLESS = /^[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\u2800]$/u;

function packFont(project, f, needed, fontTool) {
  const font = fontTool.subset(glyphsOf(fontTool, f.data), needed);
  const absent = needed.filter((c) => !font.glyphs.has(c));
  if (font.glyphs.size === 0) return { empty: true, needed, absent };
  // What a screen or the user names has to be there; of a whole set, some rare ones may not be.
  const named = new Set(neededCodes({ ...project, fonts: [{ ...f, sets: [], ranges: '' }] }, f.id, fontTool.resolveCharset));
  // In the typeface, but too thin for a single pixel at this size.
  const blank = needed.filter((c) => font.glyphs.get(c)?.bitmap.data.every((x) => !x) && !INKLESS.test(String.fromCharCode(c)));
  let chain, bytes, source;
  try {
    ({ chain, bytes } = fontTool.packCellFont(font));
    source = fontTool.encodeCSource(font, { format: 'cellfont', symbolName: symbolOf(project, f.id), attribution: f.attribution, pragmaOnce: false });
  } catch (e) {
    if (e.code !== 'ENCODE_CONSTRAINT') throw e;
    return { empty: true, tooBig: true, needed, absent };  // a glyph larger than a CellFont can say
  }
  return {
    needed, absent, blank, bytes, lacking: absent.filter((c) => named.has(c)), count: font.glyphs.size, links: chain.length,
    source: `${source.trim()}\n`,
    // Where the text sits comes from the packed font, not from the typeface.
    lineHeight: chain[0].yAdvance, ascent: -chain[0].yOffset,
    glyph: (c) => font.glyphs.get(c) ?? font.glyphs.get(0xfffd),
  };
}

let encoded = null;  // the last set of pictures and what it became
async function compileImages(project, imageTool) {
  const key = JSON.stringify([project.name, surfaceOf(project).mono, project.images]);
  if (encoded?.key !== key) encoded = { key, result: await encodeImages(project, imageTool) };
  return encoded.result;
}

async function encodeImages(project, imageTool) {
  const out = new Map();
  if (!project.images.length) return out;
  const { mono } = surfaceOf(project);
  const inputs = [];
  for (const m of project.images) {
    const rgba = await unpackPixels(m.data, m.width, m.height);
    const image = imageTool.createImage(m.width, m.height, rgba);
    const inverted = mono && m.invert;
    inputs.push({ key: m.id, image, monochrome: mono, threshold: m.threshold, alphaThreshold: 128,
      invert: inverted, dither: mono ? m.dither : 'none',
      ...(mono ? { allowedFormats: ['bitmap1-msb', 'bitmap1-vertical'] } : {}) });
  }
  // Together, not one by one: a decoder is paid for once per format.
  const best = imageTool.optimizeTinyImageSet(inputs);
  for (const r of best.images) {
    const name = symbolOf(project, r.key);
    const { source } = imageTool.emitCSource(r.encoded, 'tinygfx', { name, fragment: true });
    const ref = /\nstatic const TinyGFXImageRef \w+ = \{&\w+, &(\w+)\};\n/.exec(source);
    if (!ref) throw new Error('the image tool wrote a picture this tool cannot read');
    const shown = imageTool.decodeEncodedImage(r.encoded, { target: 'tinygfx' });
    const n = shown.width * shown.height;
    const px = new Uint16Array(n);
    const on = new Uint8Array(n);
    for (let i = 0; i < n; ++i) {
      const [R, G, B, A] = shown.pixels.subarray(i * 4, i * 4 + 4);
      px[i] = ((R & 0xf8) << 8) | ((G & 0xfc) << 3) | (B >> 3);
      on[i] = A ? 1 : 0;
    }
    out.set(r.key, { width: shown.width, height: shown.height, px, on, ops: ref[1], format: r.format, bytes: r.bytes,
      source: `${source.replace(ref[0], '\n').trim()}\n` });
  }
  return out;
}

/** { fonts, images }: maps from id to what drawScreen() and generate() use. */
export async function compile(project, { fontTool, imageTool }) {
  const fonts = new Map();
  const empty = new Map();
  for (const f of project.fonts) {
    const c = compileFont(project, f, fontTool);
    (c.empty ? empty : fonts).set(f.id, c);
  }
  return { fonts, empty, images: await compileImages(project, imageTool) };
}
