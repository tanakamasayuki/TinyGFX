// Any other file in the header: a sound, a web page, a table. It goes in byte
// by byte, or, when it is text, as a string that can still be read there.
import { makeName } from './model.js';

export const LARGEST_FILE = 4 * 1024 * 1024;

export const bytesOf = (data) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
export function packBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** What the bytes say as text; null for what is no UTF-8, or would end a C string early. */
export function textIn(bytes) {
  if (bytes.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return null; }
}

/** A name next to those of the other files: each of them takes its name + "Size", too. */
export function fileName(want, others) {
  const taken = others.flatMap((f) => [f.id, `${f.id}Size`]);
  let id = makeName(want, 'file', taken);
  for (let i = 2; taken.includes(`${id}Size`); ++i) id = makeName(`${want}${i}`, 'file', taken);
  return id;
}

/** Whether a private key or the like is in it: a header is easily passed on. */
export const isSecret = (bytes) => /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(textIn(bytes) ?? '');

const octal = (c) => [...new TextEncoder().encode(c)].map((b) => `\\${b.toString(8).padStart(3, '0')}`).join('');
const ESCAPES = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' };
/** One line for one line of the text, and more than one for a long one. */
function literal(text) {
  const lines = [];
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const all = [...line];
    for (let i = 0; i < all.length; i += 110) {
      lines.push(`    "${all.slice(i, i + 110).join('')
        .replace(/[\\"\n\r\t]|[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) => ESCAPES[c] ?? octal(c)).replace(/\?(?=\?)/g, '?\\')}"`);
    }
  }
  return lines.join('\n');
}
function table(bytes) {
  const lines = [];
  for (let i = 0; i < bytes.length; i += 16) lines.push(`  ${Array.from(bytes.subarray(i, i + 16), (b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`).join(', ')},\n`);
  return lines.join('');
}

const written = new Map();  // data -> what became of it; this runs whenever the code is shown
/** The definition of one file, for inside `namespace files`. */
export function fileSource(f) {
  const key = `${f.text ? 't' : 'b'}${f.data}`;
  let body = written.get(key);
  if (!body) {
    const bytes = bytesOf(f.data);
    body = { size: bytes.length, code: f.text ? `=\n${literal(textIn(bytes))}` : `= {\n${table(bytes)}}` };
    written.set(key, body);
    if (written.size > 20) written.delete(written.keys().next().value);
  }
  return `static const ${f.text ? 'char' : 'uint8_t'} ${f.id}[] TINYGFX_FONT_PROGMEM ${body.code};\n`
    + `static constexpr size_t ${f.id}Size = ${body.size};\n`;
}
/** How many bytes it takes in the program. */
export const fileBytes = (f) => f.size + (f.text ? 1 : 0);
