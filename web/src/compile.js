// Project -> what gets drawn and written: each font packed as a CellFont, each
// picture encoded for TinyGFX. What does the work is passed in, so this runs the
// same in a browser and in Node.
import { neededCodes, surfaceOf } from './model.js';
import { NAME } from './encode.js';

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
    // What reading it takes: a list of its characters, a width for each.
    sparse: chain.some((x) => !x.contiguous), records: chain.some((x) => !x.fixed),
    source: `${source.trim()}\n`,
    // Where the text sits comes from the packed font, not from the typeface.
    lineHeight: chain[0].yAdvance, ascent: -chain[0].yOffset,
    glyph: (c) => font.glyphs.get(c) ?? font.glyphs.get(0xfffd),
  };
}

const encoded = [];  // the last few sets of pictures and what they became, the newest first
const settings = (m) => [m.width, m.height, m.dither, m.threshold, m.invert, m.data];
const same = (a, b) => a.mono === b.mono && a.pictures.length === b.pictures.length
  && a.pictures.every((m, i) => settings(m).every((v, k) => v === settings(b.pictures[i])[k]));

/**
 * The pictures: a Map when they are at hand, or a promise of one. `encode` does
 * the slow part; see encodePictures(). Names are put in here, so that changing
 * one encodes nothing again.
 */
export function compileImages(project, encode) {
  const job = { mono: surfaceOf(project).mono, pictures: project.images };
  const named = (made) => new Map(made.map((m, i) => {
    const { id } = project.images[i];
    return [id, { ...m, source: m.source.replaceAll(NAME, symbolOf(project, id)) }];
  }));
  if (!job.pictures.length) return new Map();
  let entry = encoded.find((e) => same(e.job, job));
  if (!entry) {
    entry = { job: { mono: job.mono, pictures: job.pictures.map((m) => ({ ...m })) }, made: null };
    entry.work = encode(entry.job).then((made) => { entry.made = made; return made; });
    entry.work.catch(() => encoded.splice(encoded.indexOf(entry), 1));
    encoded.unshift(entry);
    encoded.length = Math.min(encoded.length, 6);
  }
  return entry.made ? named(entry.made) : entry.work.then(named);
}

/** { fonts, empty }: maps from id to what drawScreen() and generate() use. */
export function compileFonts(project, fontTool) {
  const fonts = new Map();
  const empty = new Map();
  for (const f of project.fonts) {
    const c = compileFont(project, f, fontTool);
    (c.empty ? empty : fonts).set(f.id, c);
  }
  return { fonts, empty };
}

/** All of it: { fonts, empty, images }. */
export async function compile(project, { fontTool, encode }) {
  return { ...compileFonts(project, fontTool), images: await compileImages(project, encode) };
}
