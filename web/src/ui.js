// The few pieces every tab is built from. Text always goes in as text, never as
// HTML: a project may have been written by someone else.
import { COLUMNS, LANGUAGES, PANEL_NOTES, TEXTS } from './lang.js';
import { fromHex, toHex } from './model.js';

/** One of the page's languages, for a tag such as "zh-TW" or "fr-CA". */
export function languageFor(tag) {
  const t = String(tag).toLowerCase();
  if (t.startsWith('zh')) return /\b(tw|hk|mo|hant)\b/.test(t) ? 'zh-Hant' : 'zh-Hans';
  return LANGUAGES.find(([id]) => id === t.split('-')[0])?.[0] ?? 'en';
}
export let lang = (() => {
  try {
    const kept = localStorage.getItem('tinygfx-builder.lang');
    return LANGUAGES.some(([id]) => id === kept) ? kept : languageFor(navigator.language);
  } catch { return 'en'; }
})();
export function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem('tinygfx-builder.lang', l); } catch { /* private mode */ }
}
/** The text for the current language, with {0}, {1} ... filled in. */
export function L(ja, en, ...values) {
  const text = lang === 'ja' ? ja : lang === 'en' ? en : TEXTS[en]?.[COLUMNS.indexOf(lang)] ?? en;
  return values.length ? text.replace(/\{(\d)\}/g, (_, i) => values[i]) : text;
}
export const panelNote = (e) => PANEL_NOTES[e.id][{ ja: 0, en: 1 }[lang] ?? 2 + COLUMNS.indexOf(lang)];

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const field = (label, input, cls = '') => h('label', { class: `field ${cls}` }, h('span', {}, label), input);

/** `k` keeps the focus on the same field when the page is drawn again. */
export const textField = (label, k, value, set, o = {}) => field(label,
  h(o.rows ? 'textarea' : 'input', { 'data-k': k, value: value ?? '', rows: o.rows, placeholder: o.placeholder, spellcheck: 'false',
    onchange: (e) => set(e.target.value) }), o.class);

/** An empty box means null when `o.empty` is set. */
export const numField = (label, k, value, set, o = {}) => field(label,
  h('input', { type: 'number', 'data-k': k, value: value ?? '', min: String(o.min ?? -32768), max: String(o.max ?? 32767), step: String(o.step ?? 1),
    placeholder: o.empty,
    onchange: (e) => {
      const n = Math.round(Number(e.target.value));
      if (e.target.value === '' && o.empty !== undefined) set(null);
      else if (e.target.value === '' || !Number.isFinite(n)) e.target.value = value ?? '';
      else set(Math.min(o.max ?? 32767, Math.max(o.min ?? -32768, n)));
    } }), o.class);

/** Options are [value, text] or [value, text, group]; a group's options come together. */
export const selectField = (label, k, value, options, set, o = {}) => field(label,
  h('select', { 'data-k': k, onchange: (e) => set(options[e.target.selectedIndex][0]) },
    grouped(options).map(([group, list]) => {
      const items = list.map(([v, text]) => h('option', { selected: v === value }, text));
      return group ? h('optgroup', { label: group }, items) : items;
    })), o.class);
function grouped(options) {
  const out = [];
  for (const o of options) {
    if (!out.length || out.at(-1)[0] !== o[2]) out.push([o[2], []]);
    out.at(-1)[1].push(o);
  }
  return out;
}

export const checkField = (label, k, value, set, o = {}) => h('label', { class: `check ${o.class ?? ''}` },
  h('input', { type: 'checkbox', 'data-k': k, checked: !!value, onchange: (e) => set(e.target.checked) }), label);

/** RGB565: picked, or typed as 0xF800. On a monochrome panel, only on or off; with 'paper' for `mono`, paper or ink. */
export function colorField(label, k, value, mono, set) {
  if (mono) {
    return selectField(label, k, value ? 0xffff : 0, mono === 'paper' ? [[0xffff, L('白（紙）', 'White (paper)')], [0, L('黒（インク）', 'Black (ink)')]]
      : [[0xffff, L('白（点灯）', 'White (lit)')], [0, L('黒（消灯）', 'Black (off)')]], set);
  }
  return h('div', { class: 'field' }, h('span', {}, label), h('div', { class: 'color' },
    h('input', { type: 'color', 'data-k': `${k}-pick`, 'aria-label': label, value: toHex(value), onchange: (e) => set(fromHex(e.target.value)) }),
    h('input', { 'data-k': k, 'aria-label': `${label} RGB565`, class: 'mono', value: `0x${value.toString(16).toUpperCase().padStart(4, '0')}`,
      onchange: (e) => {
        const m = /^(?:0x)?([0-9a-f]{1,4})$/i.exec(e.target.value.trim());
        if (m) set(parseInt(m[1], 16)); else e.target.value = `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
      } })));
}

export const button = (label, onclick, o = {}) => h('button', { type: 'button', onclick, ...o }, label);

// ---- how to use it ---------------------------------------------------------

const READ = 'tinygfx-builder.read';
let read = new Set();
try { read = new Set(JSON.parse(localStorage.getItem(READ)) ?? []); } catch { /* nothing read yet */ }

const phone = matchMedia('(max-width: 600px)');
const unfolded = new Set();  // on a phone, where the instructions would fill the screen

/** A part that can be folded away. It is open at first, or closed with `shut`, and then stays as it was left. */
export const fold = (id, summary, body, { shut = false, ...o } = {}) => h('details', { 'data-k': `fold-${id}`, open: read.has(id) === shut, ontoggle: (e) => {
  if (e.target.open) unfolded.add(id); else unfolded.delete(id);
  if ((e.target.open === shut) === read.has(id)) return;
  if (e.target.open === shut) read.add(id); else read.delete(id);
  try { localStorage.setItem(READ, JSON.stringify([...read])); } catch { /* private mode */ }
}, ...o }, h('summary', {}, summary), body);

/** What a tab is for, and how to go about it. Folded on a phone, until it is opened. */
export const guide = (id, title, lead, steps, ...more) => fold(id, [h('strong', {}, title), h('span', { class: 'dim' }, lead)],
  [h('ol', {}, steps.map((s) => h('li', {}, s))), more], { class: 'guide', 'data-k': `guide-${id}`, ...(phone.matches && { open: unfolded.has(id) }) });

const REPO = 'https://github.com/tanakamasayuki/TinyGFX/blob/main/docs/';
/** A page of the documentation: in Japanese, or in English for everyone else. */
export const docLink = (name, text, at) => h('a', { href: `${REPO}${name}${lang === 'ja' ? '.ja' : ''}.md${at ? `#${at}` : ''}`, target: '_blank', rel: 'noopener' }, text);

/** Ask something in a dialog. Resolves to the value of the button pressed; null when it is called off. */
export function ask(title, text, choices) {
  return new Promise((resolve) => {
    const box = h('dialog', { class: 'ask', onclose: () => { box.remove(); resolve(box.returnValue || null); } },
      h('h2', {}, title), h('p', {}, text),
      h('div', { class: 'row' }, h('span', { class: 'grow' }), choices.map(([value, label, main]) => button(label, () => box.close(value), { class: main ? 'primary' : '', 'data-k': `ask-${value || 'no'}` }))));
    document.body.append(box);
    box.showModal();
  });
}

// ---- files -----------------------------------------------------------------

const places = new Map();  // file name -> where it was saved last (or opened from)
/** Another project is open: its files must not land on this one's. */
export const forgetPlaces = () => places.clear();
export const placeOf = (name) => places.get(name)?.name ?? null;
export const canOverwrite = () => 'showSaveFilePicker' in window;

export function download(name, data, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Save a file. Where the browser can (Chrome, Edge), the place is asked for
 * once - or again, with `elsewhere` - and written over from then on; in other
 * browsers it is a download. False when the user called it off.
 */
export async function saveFile(name, data, type, elsewhere = false) {
  if (!canOverwrite()) { download(name, data, type); return true; }
  try {
    const file = (!elsewhere && places.get(name)) || await window.showSaveFilePicker({ suggestedName: name });
    if (file.requestPermission && await file.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error(L('書き込みが許可されていません', 'writing is not allowed'));
    const out = await file.createWritable();
    await out.write(data);
    await out.close();
    places.set(name, file);
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return false;
    places.delete(name);  // moved, or no longer allowed: ask next time
    throw e;
  }
}

/** The files the user picks; none when it is called off. */
export function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, onchange: () => resolve([...input.files]), oncancel: () => resolve([]) });
    input.click();
  });
}
export const pickFile = async (accept) => (await pickFiles(accept, false))[0] ?? null;

/** A project to open. `bind(name)` makes later saves of that name go back to the same file. */
export async function pickProject() {
  if (!window.showOpenFilePicker || !canOverwrite()) {
    const file = await pickFile('.json,application/json');
    return file && { file, bind() {} };
  }
  try {
    const [handle] = await window.showOpenFilePicker({ types: [{ description: 'TinyGFXBuilder', accept: { 'application/json': ['.json'] } }] });
    return { file: await handle.getFile(), bind: (name) => places.set(name, handle) };
  } catch (e) {
    if (e.name === 'AbortError') return null;
    throw e;
  }
}

export function paint(canvas, surface) {
  canvas.width = surface.width;
  canvas.height = surface.height;
  canvas.getContext('2d').putImageData(new ImageData(surface.toBytes(4), surface.width, surface.height), 0, 0);
  return canvas;
}
