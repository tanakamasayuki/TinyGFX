// A sketch of several files, written into its folder (Chrome, Edge). What is the
// user's is made once and then left alone; of the rest, only what has changed is
// written, and nothing changed by hand without asking.
import { untouched } from './sketch.js';
import { L, ask } from './ui.js';

export const canWriteFolder = () => 'showDirectoryPicker' in window;
const isIno = (name) => /\.ino$/i.test(name);
const lines = (text) => text?.replace(/\r\n/g, '\n');

let folder = null;  // where the sketch was saved last
let ino = null;     // the .ino as it was written there, until the page is closed
/** Another project is open: its files must not land on this one's. */
export function forgetFolder() { folder = ino = null; }
export const folderName = () => folder?.name ?? null;

/** The sketch folder that is meant: the one that was picked, or a new one inside it. */
async function inside(picked, name) {
  if (picked.name === name) return picked;
  for await (const x of picked.values()) if (x.kind === 'file' && isIno(x.name)) return picked;
  return picked.getDirectoryHandle(name, { create: true });
}

/**
 * Save makeFiles()' files. The place is asked for once, or again with `elsewhere`.
 * Null when the user called it off, or else the names of what was written, what
 * was kept as the user changed it, what `ino` there does not include yet, and
 * what was written here once and is not used any more.
 */
export async function saveFolder(name, files, elsewhere = false) {
  try {
    const to = (!elsewhere && folder) || await inside(await window.showDirectoryPicker({ id: 'sketch', mode: 'readwrite' }), name);
    if (to.requestPermission && await to.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error(L('書き込みが許可されていません', 'writing is not allowed'));
    if (to !== folder) ino = null;
    const there = new Map();
    for await (const x of to.values()) if (x.kind === 'file' && /\.(ino|h)$/i.test(x.name)) there.set(x.name, lines(await (await x.getFile()).text()));

    // The .ino is written where there is none, and again for as long as it is as it was written here.
    const [main] = files;
    const used = [...main.text.matchAll(/^#include "(.+)"$/gm)].map((m) => m[1]);
    const had = there.get(main.name);
    const other = had !== undefined && !used.some((x) => had.includes(`"${x}"`));  // from before it was made of files, or another sketch
    const makeIno = had === undefined ? ![...there.keys()].some(isIno) : other || had === ino;
    let todo = files.filter((f) => (f === main ? makeIno : !f.own || !there.has(f.name)) && there.get(f.name) !== f.text);
    const kept = todo.filter((f) => there.has(f.name) && (f === main ? had !== ino : !untouched(there.get(f.name))));
    if (kept.length) {
      const answer = await ask(L('上書きしてよいですか？', 'Write over these?'),
        L('{0} は、このページが書いたままではありません。上書きすると、今の内容は消えます。', 'Not as this page wrote them: {0}. Writing over them loses what they hold now.', kept.map((f) => f.name).join(', ')),
        [['', L('やめる', 'Cancel')], ['over', L('上書きする', 'Write over')], ['keep', L('残して、ほかを保存', 'Keep, save the others'), true]]);
      if (!answer) return null;
      if (answer === 'keep') todo = todo.filter((f) => !kept.includes(f)); else kept.length = 0;
    }
    for (const f of todo) {
      const out = await (await to.getFileHandle(f.name, { create: true })).createWritable();
      await out.write(f.text);
      await out.close();
      if (f === main) ino = f.text;
      there.set(f.name, f.text);
    }
    folder = to;
    return { ino: there.has(main.name) ? main.name : [...there.keys()].find(isIno), written: todo.map((f) => f.name), kept: kept.map((f) => f.name), missing: used.filter((x) => ![...there.values()].some((t) => t.includes(`"${x}"`))),
      unused: [...there].filter(([n, t]) => !isIno(n) && !files.some((f) => f.name === n) && untouched(t)).map(([n]) => n) };
  } catch (e) {
    if (e.name === 'AbortError') return null;
    folder = null;  // moved, or no longer allowed: ask next time
    throw e;
  }
}
