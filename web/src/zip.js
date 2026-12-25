// A ZIP without compression, for the browsers that cannot write into a folder.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; ++i) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = (bytes) => { let c = ~0; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** The files, [{ name, text }], in one folder. */
export function zip(folder, files, now = new Date()) {
  const utf8 = (t) => new TextEncoder().encode(t);
  const record = (...fields) => {  // [bytes, value] ..., little-endian
    const v = new DataView(new ArrayBuffer(fields.reduce((a, [n]) => a + n, 0)));
    let at = 0;
    for (const [n, x] of fields) { if (n === 4) v.setUint32(at, x, true); else v.setUint16(at, x, true); at += n; }
    return new Uint8Array(v.buffer);
  };
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const [parts, list] = [[], []];
  let at = 0;
  for (const f of files) {
    const [name, data] = [utf8(`${folder}/${f.name}`), utf8(f.text)];
    const about = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    parts.push(record([4, 0x04034b50], ...about), name, data);
    list.push(record([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), name);
    at += 30 + name.length + data.length;
  }
  const size = list.reduce((a, x) => a + x.length, 0);
  return new Blob([...parts, ...list, record([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0])], { type: 'application/zip' });
}
