// Where glyphs and pictures come from. This is the only module that goes to the
// network; what it brings back is stored in the project.
import * as fontTool from 'lgfx-font-tool';
import * as imageTool from 'gfx-image-tool';
import { packPixels } from './pixels.js';

/**
 * Font files and pictures the user picked, for as long as the page is open.
 * They are not saved: the project keeps only the glyphs and the pixels in use.
 */
const files = new Map();  // sha256 -> bytes
const originals = new Map();  // image id -> GfxImage
const google = new Map();  // family/weight -> what is loaded so far

export async function addFontFile(file) {
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  files.set(hash, bytes);
  return hash;
}

/** Whether glyphs can be made again without asking for a file. */
export const canBuild = (f) => f.source.kind !== 'file' || files.has(f.attribution.sourceHash);

export const googleFonts = async () => (await import('lgfx-font-tool/googlefonts')).FONTS;

/** A Google Fonts family, with the parts of it that hold `codes` loaded. Null when it holds none. */
async function loadGoogle(name, weight, codes) {
  const { findFont, loadGoogleFont } = await import('lgfx-font-tool/googlefonts');
  const entry = findFont(name);
  if (!entry) throw new Error(`unknown Google Fonts family: ${name}`);
  // Not every family has every weight, and the list does not say which it has.
  for (const w of weight === 400 ? [400] : [weight, 400]) {
    const key = `${name}/${w}`;
    try {
      const loaded = await loadGoogleFont(name, codes, { weight: w, into: google.get(key) ?? null });
      google.set(key, loaded);
      return { family: loaded.family, weight: w, credit: { typeface: name, author: entry.by, license: entry.license.name, licenseUrl: entry.license.url,
        origin: `Google Fonts: ${name}` } };
    } catch (e) {
      if (/covers none/.test(e.message)) return null;
      if (w === 400 || !/HTTP 400/.test(e.message)) throw e;
    }
  }
}

/**
 * The glyphs of `codes`, from the font's source and, for what it lacks, from
 * the typefaces chosen to fill in. Returns what to store in the project:
 * { data, missing, attribution } and, when the weight had to change, `source`.
 */
export async function buildFont(f, codes, onProgress) {
  const { kind, name, em, threshold, fallback } = f.source;
  if (!codes.length) return { data: null, missing: [], attribution: f.attribution };
  const common = { em, bpp: 1, threshold, familyName: name, codepoints: codes, onProgress };
  let from = null;
  let font = null;
  let missing = codes;
  let attribution = f.attribution;
  let source;
  if (kind === 'google') {
    const g = await loadGoogle(name, f.source.weight, codes);
    attribution = (g ?? await loadGoogle(name, 400, [0x20]))?.credit ?? { typeface: name, origin: `Google Fonts: ${name}` };
    if (g) from = { family: g.family, style: { weight: g.weight } };
    if (g && g.weight !== f.source.weight) source = { ...f.source, weight: g.weight };
  } else {
    const bytes = files.get(f.attribution.sourceHash);
    if (!bytes) throw new Error('the font file has to be chosen again');
    from = { source: bytes.slice(0) };
  }
  if (from) ({ font, missing } = await fontTool.generateFont({ ...common, ...from }));
  const { fallbacks: _, ...own } = attribution;
  const fallbacks = [];
  if (missing.length && fallback) {
    const { FALLBACK_CHAIN } = await import('lgfx-font-tool/googlefonts');
    const others = [];
    for (const other of fallback === 'auto' ? FALLBACK_CHAIN : [fallback]) {
      const g = other === name ? null : await loadGoogle(other, f.source.weight ?? 400, missing);
      if (g) others.push(g);
    }
    if (others.length) {
      // The tool joins the typefaces and works the line height out again.
      const [first, ...rest] = [...(from ? [from] : []), ...others.map((g) => ({ family: g.family }))];
      const made = await fontTool.generateFont({ ...common, ...first, fallbacks: rest });
      ({ font, missing } = made);
      const skipped = from ? 0 : 1;
      if (skipped) fallbacks.push({ ...others[0].credit, filled: font.glyphs.size - made.filled.reduce((n, x) => n + x.codepoints.length, 0) });
      for (const x of made.filled) if (x.codepoints.length) fallbacks.push({ ...others[x.index + skipped].credit, filled: x.codepoints.length });
    }
  }
  return { data: font?.glyphs.size ? fontTool.serializeFont(font) : null, missing, attribution: { ...own, ...(fallbacks.length ? { fallbacks } : {}) },
    ...(source ? { source } : {}) };
}

/** Just the preview's few characters, ready to draw - well before the whole font is. */
export async function previewFont(f, codes) {
  const { data } = await buildFont(f, codes);
  if (!data) return null;
  const font = fontTool.deserializeFont(data);
  return { lineHeight: font.lineHeight, ascent: font.ascent, glyph: (c) => font.glyphs.get(c) };
}

export async function readImage(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width * bitmap.height > 32e6) throw new Error('the picture is too large');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.drawImage(bitmap, 0, 0);
    return imageTool.createImage(bitmap.width, bitmap.height, c.getImageData(0, 0, bitmap.width, bitmap.height).data);
  } finally {
    bitmap.close();
  }
}
export const keepOriginal = (id, image) => originals.set(id, image);
export const hasOriginal = (id) => originals.has(id);

/** The original at another size, ready to store. */
export async function resized(id, width, height) {
  const o = originals.get(id);
  const image = width === o.width && height === o.height ? o : imageTool.resizeImage(o, width, height, 'bilinear');
  return { width, height, data: await packPixels(image.pixels) };
}

export const tools = { fontTool, imageTool };
