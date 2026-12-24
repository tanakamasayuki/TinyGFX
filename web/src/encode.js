// Pictures -> TinyGFX image data. This is slow - about half a second for one
// that fills a 320x240 panel - so the page runs it in encode-worker.js; Node
// calls it directly.
import { unpackPixels } from './pixels.js';

/** Stands for the picture's C name in `source`: another name needs no encoding. */
export const NAME = 'tgfxPicture';

const written = new Map();  // settings and pixels -> what came of them, by format
const keep = (map, key, value, most) => {
  map.set(key, value);
  if (map.size > most) map.delete(map.keys().next().value);
  return value;
};

/**
 * `pictures` are a project's images. Returns, in the same order,
 * { width, height, px, on, ops, format, bytes, source }.
 */
export async function encodePictures(imageTool, { mono, pictures }) {
  if (!pictures.length) return [];
  const inputs = [];
  for (const [i, m] of pictures.entries()) {
    const image = imageTool.createImage(m.width, m.height, await unpackPixels(m.data, m.width, m.height));
    if (mono) toLit(imageTool, image, m);
    inputs.push({ key: String(i), image, monochrome: mono, alphaThreshold: 128,
      ...(mono ? { allowedFormats: ['bitmap1h', 'bitmap1v'] } : {}) });
  }
  // Together, not one by one: a decoder is paid for once per format.
  return imageTool.optimizeTinyImageSet(inputs).images.map((r) => {
    const m = pictures[Number(r.key)];
    const key = JSON.stringify([r.format, mono, m.width, m.height, m.threshold, m.invert, m.dither, m.data]);
    return written.get(key) ?? keep(written, key, write(imageTool, r), 40);
  });
}

/**
 * Only the lit pixels, in white; the rest clear. A 1-bit picture draws nothing
 * else, and the optimizer looks at neither threshold nor dither when it is
 * given two colours or fewer - a black logo would come out black on black.
 */
function toLit(imageTool, image, m) {
  const bits = imageTool.encodeImage(image, 'bitmap1-msb', { threshold: m.threshold, invert: m.invert, dither: m.dither });
  const { pixels } = imageTool.decodeEncodedImage(bits);
  for (let i = 0; i < pixels.length; i += 4) {
    const lit = pixels[i] >= 128 && image.pixels[i + 3] >= 128;
    image.pixels.set(lit ? [255, 255, 255, 255] : [0, 0, 0, 0], i);
  }
}

function write(imageTool, r) {
  const { source } = imageTool.emitCSource(r.encoded, 'tinygfx', { name: NAME, fragment: true });
  const ref = /\nstatic const TinyGFXImageRef \w+ = \{&\w+, &(\w+)\};\n/.exec(source);
  if (!ref) throw new Error('the image tool wrote a picture this tool cannot read');
  const shown = imageTool.decodeEncodedImage(r.encoded, { target: 'tinygfx' });
  const n = shown.width * shown.height;
  const px = new Uint16Array(n);
  const on = new Uint8Array(n);
  for (let i = 0, k = 0; i < n; ++i, k += 4) {
    px[i] = ((shown.pixels[k] & 0xf8) << 8) | ((shown.pixels[k + 1] & 0xfc) << 3) | (shown.pixels[k + 2] >> 3);
    on[i] = shown.pixels[k + 3] ? 1 : 0;
  }
  return { width: shown.width, height: shown.height, px, on, ops: ref[1], format: r.format, bytes: r.bytes,
    source: `${source.replace(ref[0], '\n').trim()}\n` };
}
