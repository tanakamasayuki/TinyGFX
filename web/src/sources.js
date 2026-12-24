// Where glyphs and pictures come from. This is the only module that goes to the
// network; what it brings back is stored in the project.
import * as fontTool from 'lgfx-font-tool';
import * as imageTool from 'gfx-image-tool';
import { encodePictures } from './encode.js';
import { packPixels } from './pixels.js';

/**
 * Font files and pictures the user picked, for as long as the page is open.
 * They are not saved: the project keeps only the glyphs and the pixels in use.
 */
const files = new Map();  // sha256 -> bytes
const originals = new Map();  // image id -> { image, width, height }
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

/**
 * A Google Fonts family, with the parts of it that hold `codes` loaded. Null
 * when it holds none. The weight is the nearest the family has; without an
 * italic, the upright one comes and the browser slants it.
 */
async function loadGoogle(name, weight, codes, italic = false) {
  const { findFont, loadGoogleFont, nearestWeight } = await import('lgfx-font-tool/googlefonts');
  const entry = findFont(name);
  if (!entry) throw new Error(`unknown Google Fonts family: ${name}`);
  const slanted = italic && entry.italics.length > 0;
  const w = nearestWeight(slanted ? entry.italics : entry.weights, weight);
  const key = `${name}/${w}${slanted ? '/italic' : ''}`;
  try {
    const loaded = await loadGoogleFont(name, codes, { weight: w, italic: slanted, into: google.get(key) ?? null });
    google.set(key, loaded);
    return { family: loaded.family, weight: w, credit: { typeface: name, author: entry.by, license: entry.license.name, licenseUrl: entry.license.url,
      origin: `Google Fonts: ${name}` } };
  } catch (e) {
    if (e.code === 'NOT_COVERED') return null;
    throw e;
  }
}

/**
 * The glyphs of `codes`, from the font's source and, for what it lacks, from
 * the typefaces chosen to fill in. Returns what to store in the project.
 */
export async function buildFont(f, codes, onProgress) {
  const { kind, name, em, threshold, fallback } = f.source;
  if (!codes.length) return { data: null, missing: [], attribution: f.attribution };
  const common = { em, bpp: 1, threshold, familyName: name, codepoints: codes, onProgress };
  let from = null;
  let font = null;
  let missing = codes;
  let attribution = f.attribution;
  if (kind === 'google') {
    const g = await loadGoogle(name, f.source.weight, codes, f.source.italic);
    attribution = (g ?? await loadGoogle(name, 400, [0x20]))?.credit ?? { typeface: name, origin: `Google Fonts: ${name}` };
    if (g) from = { family: g.family, style: { weight: g.weight, italic: !!f.source.italic } };
  } else {
    const bytes = files.get(f.attribution.sourceHash);
    if (!bytes) throw new Error('the font file has to be chosen again');
    from = { source: bytes.slice(0), ...(f.source.italic ? { style: { italic: true } } : {}) };
  }
  if (from) ({ font, missing } = await fontTool.generateFont({ ...common, ...from }));
  const { fallbacks: _, ...own } = attribution;
  const fallbacks = [];
  if (missing.length && fallback) {
    const { FALLBACK_CHAIN } = await import('lgfx-font-tool/googlefonts');
    const others = [];
    for (const other of fallback === 'auto' ? FALLBACK_CHAIN : [fallback]) {
      const g = other === name ? null : await loadGoogle(other, f.source.weight ?? 400, missing, f.source.italic);
      if (g) others.push(g);
    }
    if (others.length) {
      // The tool joins the typefaces and works the line height out again.
      const [first, ...rest] = [...(from ? [from] : []), ...others.map((g) => ({ family: g.family, style: { weight: g.weight, italic: !!f.source.italic } }))];
      const made = await fontTool.generateFont({ ...common, ...first, fallbacks: rest });
      ({ font, missing } = made);
      const skipped = from ? 0 : 1;
      if (skipped) fallbacks.push({ ...others[0].credit, filled: font.glyphs.size - made.filled.reduce((n, x) => n + x.codepoints.length, 0) });
      for (const x of made.filled) if (x.codepoints.length) fallbacks.push({ ...others[x.index + skipped].credit, filled: x.codepoints.length });
    }
  }
  return { data: font?.glyphs.size ? fontTool.serializeFont(font) : null, missing, attribution: { ...own, ...(fallbacks.length ? { fallbacks } : {}) } };
}

/** Just the preview's few characters, ready to draw - well before the whole font is. */
export async function previewFont(f, codes) {
  const { data } = await buildFont(f, codes);
  if (!data) return null;
  const font = fontTool.deserializeFont(data);
  return { lineHeight: font.lineHeight, ascent: font.ascent, glyph: (c) => font.glyphs.get(c) };
}

// ---- pictures --------------------------------------------------------------

const LARGEST = 1024;  // pixels across or down: more than any panel has
const drawn = (source, width, height, smooth) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const c = canvas.getContext('2d');
  c.imageSmoothingEnabled = smooth;
  c.imageSmoothingQuality = 'high';
  c.drawImage(source, 0, 0, width, height);
  return canvas;
};

/**
 * Open a picture file: { image, width, height }. A photo is spread out once,
 * away from this thread, and only a small copy of it stays.
 */
export async function readImage(blob) {
  let source;
  try { source = await createImageBitmap(blob); } catch {
    source = new Image();  // a drawing (SVG); it may come without a size of its own
    source.src = URL.createObjectURL(blob);
    try { await source.decode(); } finally { URL.revokeObjectURL(source.src); }
  }
  const [w, h] = [source.naturalWidth ?? source.width, source.naturalHeight ?? source.height].map((n) => n || 256);
  const k = Math.min(1, LARGEST / Math.max(w, h));
  const [width, height] = [w, h].map((n) => Math.max(1, Math.round(n * k)));
  const image = drawn(source, width, height, k < 1);
  source.close?.();
  return { image, width, height };
}
export const keepOriginal = (id, picture) => originals.set(id, picture);
export const originalOf = (id) => originals.get(id);
export const hasOriginal = (id) => originals.has(id);

/** The original at another size, ready to store. */
export async function resized(id, width, height) {
  const { image, width: w, height: h } = originals.get(id);
  const canvas = width === w && height === h ? image : drawn(image, width, height, true);
  return { width, height, data: await packPixels(canvas.getContext('2d').getImageData(0, 0, width, height).data) };
}

let worker = null;
let asked = 0;
const waiting = new Map();  // number -> { ok, no }
/** encodePictures() in a worker, or on the page where there can be none. */
async function encode(job) {
  if (worker === null) {
    try {
      worker = new Worker(new URL('./encode-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: { id, made, error } }) => {
        const w = waiting.get(id);
        waiting.delete(id);
        if (error === undefined) w.ok(made); else w.no(new Error(error));
      };
      worker.onerror = (e) => {
        console.warn('no worker for the pictures', e.message);
        worker = false;
        for (const w of waiting.values()) w.ok(encodePictures(imageTool, w.job));
        waiting.clear();
      };
    } catch { worker = false; }
  }
  if (!worker) return encodePictures(imageTool, job);
  return new Promise((ok, no) => {
    waiting.set(++asked, { ok, no, job });
    worker.postMessage({ id: asked, library: import.meta.resolve('gfx-image-tool'), job });
  });
}

export const tools = { fontTool, encode };
