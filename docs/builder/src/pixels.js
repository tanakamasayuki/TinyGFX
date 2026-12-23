// A picture inside a project: RGBA pixels, deflated, in base64.

const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const through = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export const packPixels = async (rgba) => toBase64(await through(rgba, new CompressionStream('deflate')));

export async function unpackPixels(data, width, height) {
  const px = await through(fromBase64(data), new DecompressionStream('deflate'));
  if (px.length !== width * height * 4) throw new Error('the picture data does not match its size');
  return px;
}
