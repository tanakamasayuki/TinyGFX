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

/**
 * The glyphs of `codes`, from the font's source.
 * Returns { data, missing, attribution }: what to store in the project.
 */
export async function buildFont(f, codes) {
  const { kind, name, em, threshold, weight } = f.source;
  if (!codes.length) return { data: null, missing: [], attribution: f.attribution };
  if (kind === 'bundled') {
    const all = await fontTool.loadFont(name);
    const font = fontTool.subset(all, codes);
    return { data: font.glyphs.size ? fontTool.serializeFont(font) : null, missing: codes.filter((c) => !font.glyphs.has(c)),
      attribution: { typeface: name, license: all.meta.license, origin: `bundled:${name}` } };
  }
  let made;
  let attribution;
  const common = { em, codepoints: codes, bpp: 1, threshold, familyName: name };
  if (kind === 'google') {
    const { findFont, loadGoogleFont } = await import('lgfx-font-tool/googlefonts');
    const entry = findFont(name);
    if (!entry) throw new Error(`unknown Google Fonts family: ${name}`);
    const key = `${name}/${weight}`;
    const loaded = await loadGoogleFont(name, codes, { weight, into: google.get(key) ?? null });
    google.set(key, loaded);
    made = await fontTool.generateFont({ ...common, family: loaded.family, style: { weight } });
    attribution = { typeface: name, author: entry.by, license: entry.license.name, licenseUrl: entry.license.url,
      origin: `Google Fonts: ${name}` };
  } else {
    const bytes = files.get(f.attribution.sourceHash);
    if (!bytes) throw new Error('the font file has to be chosen again');
    made = await fontTool.generateFont({ ...common, source: bytes.slice(0) });
    attribution = f.attribution;
  }
  return { data: made.font.glyphs.size ? fontTool.serializeFont(made.font) : null, missing: made.missing, attribution };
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
