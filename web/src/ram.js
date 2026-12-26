// About how much RAM a sketch takes on the two small ones, where it is what runs
// out first. The numbers are from 183 builds of 100 sketches with settings and
// screens at random (2026-12-25): 9 in 10 came within 8 B, all within 20 B.
// Those for bands are from TinyGFXBands since (2026-12-27).
// tests/builder_size holds them to real builds. Flash is not told: what the
// compiler folds together moves it by up to 700 B, which no such sum follows.
const COST = {
  //           the bus and the core with it                             mono  bands  text  print  strings are in RAM
  ch32v003: { spi: 136, softspi: 84, i2c: 222, softi2c: 90, mono: 16, bands: 45, text: 7, print: 20, strings: 0 },
  uno: { spi: 125, softspi: 114, i2c: 330, softi2c: 116, mono: 32, bands: 52, text: 14, print: 22, strings: 1 },
};
/** Both have 2,048 B. A CH32V003 keeps 512 of it for the stack, and from there on the Arduino IDE warns for an Uno. */
export const ROOM = 1536;

/** A file with every line in use that setup() and loop() hold as a comment: all screens, all examples. */
export function inUse(text) {
  const from = text.indexOf('\nvoid setup() {');
  if (from < 0) return text;
  const data = text.indexOf('\n// ---- data');
  const to = data < 0 ? text.length : data;
  return text.slice(0, from) + text.slice(from, to).replace(/^  \/\/ ((?:\w+\.\w+|draw\w+)\(.*;)/gm, '  $1') + text.slice(to);
}

/** { ch32v003, uno } in bytes, with every screen in use; `files` is what makeFiles() gives, { mono } from surfaceOf(project). */
export function ramOf({ panel: p, code }, { mono }, e, files) {
  const text = files.filter((f) => f.name !== 'DisplayData.h').map((f) => inUse(f.text).split('\n// ---- data')[0]).join('').replace(/^#.*$|\/\/.*$/gm, '');
  const buffer = mono ? e.width * (p.bandRows || e.height) / 8 : (p.rotation & 1 ? e.height : e.width) * p.bandRows * 2;
  const kept = [...text.matchAll(/\bchar \w+\[(\d+)\] =/g)].reduce((a, m) => a + Number(m[1]), 0);
  // What an array begins with is in the array, not a string beside it.
  const strings = [...new Set([...text.replace(/\] = "(?:[^"\\]|\\.)*"/g, ']').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]))].reduce((a, s) => a + new TextEncoder().encode(s).length + 1, 0);
  return Object.fromEntries(Object.entries(COST).map(([board, c]) => [board, Math.round(buffer + c[p.bus.type] + (mono ? c.mono : p.bandRows ? c.bands : 0)
    + (/\.draw(Center|Right)?String\(/.test(text) ? c.text : 0) + (code.print ? c.print : 0) + kept + c.strings * strings)]));
}
