// The few pieces every tab is built from. Text always goes in as text, never as
// HTML: a project may have been written by someone else.

export let lang = (() => {
  try { return localStorage.getItem('tinygfx-builder.lang') || (navigator.language.startsWith('ja') ? 'ja' : 'en'); } catch { return 'en'; }
})();
export function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem('tinygfx-builder.lang', l); } catch { /* private mode */ }
}
/** The text for the current language. */
export const L = (ja, en) => (lang === 'ja' ? ja : en);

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

const to8 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31].map(Math.round);
export const cssColor = (c) => `#${to8(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const from8 = (s) => {
  const n = parseInt(s.slice(1), 16);
  return ((n >> 8) & 0xf800) | ((n >> 5) & 0x07e0) | ((n >> 3) & 0x1f);
};

/** RGB565: picked, or typed as 0xF800. On a monochrome panel, only on or off. */
export function colorField(label, k, value, mono, set) {
  if (mono) return selectField(label, k, value ? 0xffff : 0, [[0xffff, L('白（点灯）', 'White (lit)')], [0, L('黒（消灯）', 'Black (off)')]], set);
  return h('div', { class: 'field' }, h('span', {}, label), h('div', { class: 'color' },
    h('input', { type: 'color', 'data-k': `${k}-pick`, 'aria-label': label, value: cssColor(value), onchange: (e) => set(from8(e.target.value)) }),
    h('input', { 'data-k': k, 'aria-label': `${label} RGB565`, class: 'mono', value: `0x${value.toString(16).toUpperCase().padStart(4, '0')}`,
      onchange: (e) => {
        const m = /^(?:0x)?([0-9a-f]{1,4})$/i.exec(e.target.value.trim());
        if (m) set(parseInt(m[1], 16)); else e.target.value = `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
      } })));
}

export const button = (label, onclick, o = {}) => h('button', { type: 'button', onclick, ...o }, label);

export function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, onchange: () => resolve(input.files[0] ?? null), oncancel: () => resolve(null) });
    input.click();
  });
}

export function paint(canvas, surface) {
  canvas.width = surface.width;
  canvas.height = surface.height;
  canvas.getContext('2d').putImageData(new ImageData(surface.toBytes(4), surface.width, surface.height), 0, 0);
  return canvas;
}
