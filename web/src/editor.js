// The "Screens" tab: a list, the panel at a whole-number zoom, and the settings
// of what is selected. Everything ends up as fixed coordinates.
import { ITEM_TYPES, NAMED, itemNamesTaken, makeName, newItem, screenNamesTaken, surfaceOf } from './model.js';
import { Surface, drawScreen } from './raster.js';
import { boxOf } from './check.js';
import { L, button, checkField, colorField, h, numField, paint, selectField, textField } from './ui.js';

const ui = { screen: 0, item: -1, zoom: 0 };

/** How the editor behaves: the browser's, not the project's. */
const PREFS = 'tinygfx-builder.editor';
const prefs = { grid: true, step: 8, snapGrid: true, snapItems: true };
try {
  const saved = JSON.parse(localStorage.getItem(PREFS)) ?? {};
  for (const k of ['grid', 'snapGrid', 'snapItems']) if (typeof saved[k] === 'boolean') prefs[k] = saved[k];
  if ([2, 4, 8, 16, 32].includes(saved.step)) prefs.step = saved.step;
} catch { /* the defaults */ }

const typeName = (t) => ({ rect: L('矩形', 'Rectangle'), circle: L('円', 'Circle'), line: L('線', 'Line'), text: L('文字', 'Text'),
  value: L('値の文字', 'Value'), image: L('画像', 'Image'), area: L('予約', 'Reserved') }[t]);
const alignOptions = () => [['left', L('左', 'Left')], ['center', L('中央', 'Centre')], ['right', L('右', 'Right')]];
const itemLabel = (it) => `${typeName(it.type)}${it.id ? ` ${it.id}` : it.type === 'text' ? ` ${it.text}` : it.type === 'image' ? ` ${it.image ?? '—'}` : ''}`;

const move = (it, dx, dy) => {
  const o = { ...it, x: it.x + dx, y: it.y + dy };
  if ('x2' in it) { o.x2 += dx; o.y2 += dy; }
  return o;
};

/** Where the resize handle sits, and what dragging it changes. */
function handleOf(it, box) {
  switch (it.type) {
    case 'rect': case 'area': return { x: box.x + box.w, y: box.y + box.h, drag: (x, y) => ({ ...it, w: Math.max(1, x - it.x), h: Math.max(1, y - it.y) }) };
    case 'value': return { x: box.x + box.w, y: box.y + box.h, drag: (x) => ({ ...it, w: Math.max(1, x - it.x) }) };
    case 'circle': return { x: it.x + it.r + 1, y: it.y, drag: (x) => ({ ...it, r: Math.max(0, x - it.x) }) };
    case 'line': return { x: it.x2, y: it.y2, drag: (x, y) => ({ ...it, x2: x, y2: y }) };
    default: return null;
  }
}

/** Shift a box so that an edge or its middle meets one of the others'. */
function magnet(box, others, W, H, reach) {
  const best = (lo, size, lines) => {
    let hit = null;
    for (const at of [lo, lo + size, lo + size / 2]) {
      for (const l of lines) if (Math.abs(l - at) <= reach && (!hit || Math.abs(l - at) < Math.abs(hit.by))) hit = { by: l - at, line: l };
    }
    return hit;
  };
  const xs = [0, W / 2, W];
  const ys = [0, H / 2, H];
  for (const o of others) { xs.push(o.x, o.x + o.w); ys.push(o.y, o.y + o.h); }
  return { x: best(box.x, box.w, xs), y: best(box.y, box.h, ys) };
}

export function editorView(app) {
  const { project, ctx } = app;
  const { width: W, height: H, mono } = surfaceOf(project);
  if (!project.screens.length) {
    return h('div', { class: 'page' }, h('section', { class: 'card' },
      h('h2', {}, L('画面はまだありません', 'No screens yet')),
      h('p', { class: 'dim' }, L('画面を作らなくても、パネルの初期化とフォントだけで使えます。', 'You do not need one: the panel setup and the fonts work on their own.')),
      button(L('画面を追加', 'Add a screen'), () => app.edit((p) => { p.screens.push({ id: makeName('Main', 'Main', screenNamesTaken(p)), background: 0, items: [] }); ui.screen = 0; ui.item = -1; }), { class: 'primary' })));
  }
  ui.screen = Math.min(ui.screen, project.screens.length - 1);
  const screen = project.screens[ui.screen];
  if (ui.item >= screen.items.length) ui.item = -1;
  const selected = screen.items[ui.item];
  const editItem = (patch, key = null) => app.edit((p) => { Object.assign(p.screens[ui.screen].items[ui.item], patch); }, key);
  const pick = (i) => { ui.item = i; app.render(); };

  const remove = () => app.edit((p) => { p.screens[ui.screen].items.splice(ui.item, 1); ui.item = -1; });
  const duplicate = () => app.edit((p) => {
    const s = p.screens[ui.screen];
    const o = move(s.items[ui.item], 8, 8);
    if (o.id) o.id = makeName(o.id, o.type, itemNamesTaken(s));
    s.items.push(o);
    ui.item = s.items.length - 1;
  });
  const reorder = (d) => app.edit((p) => {
    const list = p.screens[ui.screen].items;
    const [it] = list.splice(ui.item, 1);
    ui.item += d;
    list.splice(ui.item, 0, it);
  });

  // ---- the panel ----
  const zoom = ui.zoom || Math.max(1, Math.min(6, Math.floor(Math.min(620 / W, 520 / H))));
  const picture = h('canvas', { style: `width:${W * zoom}px;height:${H * zoom}px` });
  const marks = h('canvas', { width: W * zoom, height: H * zoom });
  const holder = h('div', { class: 'holder', tabindex: '0', 'data-k': 'stage', 'aria-label': L('画面のプレビュー', 'Screen preview'), style: `width:${W * zoom}px;height:${H * zoom}px` }, picture, marks);
  const where = h('span', { class: 'dim mono' });

  const draw = (draft = null, lines = null) => {
    const items = draft ? screen.items.map((it, i) => (i === ui.item ? draft : it)) : screen.items;
    const s = new Surface(W, H, mono);
    drawScreen(s, { ...screen, items }, ctx);
    paint(picture, s);
    const c = marks.getContext('2d');
    c.clearRect(0, 0, marks.width, marks.height);
    if (prefs.grid && prefs.step * zoom >= 4) {
      c.fillStyle = '#8c8c8c60';
      for (let x = prefs.step; x < W; x += prefs.step) c.fillRect(x * zoom, 0, 1, marks.height);
      for (let y = prefs.step; y < H; y += prefs.step) c.fillRect(0, y * zoom, marks.width, 1);
    }
    const frame = (b, color, dash) => {
      c.setLineDash(dash);
      c.strokeStyle = color;
      c.strokeRect(b.x * zoom + 0.5, b.y * zoom + 0.5, b.w * zoom - 1, b.h * zoom - 1);
    };
    items.forEach((it) => {
      if (!NAMED.has(it.type)) return;
      const b = boxOf(it, ctx);
      frame(b, it.type === 'area' ? '#ff8c32' : '#32b4ff', [4, 3]);
      if (it.type === 'area') { c.fillStyle = '#ff8c32'; c.font = '12px system-ui'; c.fillText(it.id, b.x * zoom + 4, b.y * zoom + 14); }
    });
    const it = items[ui.item];
    if (it) {
      const b = boxOf(it, ctx);
      frame(b, '#ff3b8d', []);
      const hd = handleOf(it, b);
      if (hd) { c.fillStyle = '#ff3b8d'; c.fillRect(hd.x * zoom - 4, hd.y * zoom - 4, 8, 8); }
      where.textContent = `x ${b.x}  y ${b.y}  ${b.w}×${b.h}`;
    }
    if (lines) {
      c.setLineDash([]);
      c.strokeStyle = '#00d0a0';
      c.beginPath();
      if (lines.x) { c.moveTo(lines.x.line * zoom + 0.5, 0); c.lineTo(lines.x.line * zoom + 0.5, marks.height); }
      if (lines.y) { c.moveTo(0, lines.y.line * zoom + 0.5); c.lineTo(marks.width, lines.y.line * zoom + 0.5); }
      c.stroke();
    }
  };

  const at = (e) => { const r = holder.getBoundingClientRect(); return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom]; };
  const grid = (v, e) => (prefs.snapGrid && !e.altKey ? Math.round(v / prefs.step) * prefs.step : Math.round(v));
  let drag = null;
  holder.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const [x, y] = at(e);
    const current = screen.items[ui.item];
    const hd = current && handleOf(current, boxOf(current, ctx));
    if (hd && Math.abs(x - hd.x) * zoom <= 9 && Math.abs(y - hd.y) * zoom <= 9) {
      drag = { from: [x, y], it: current, handle: hd };
    } else {
      // The smallest box under the pointer: what sits inside a frame stays reachable.
      let hit = -1;
      let size = Infinity;
      screen.items.forEach((it, i) => {
        const b = boxOf(it, ctx);
        const slack = 3 / zoom;
        if (x < b.x - slack || y < b.y - slack || x >= b.x + b.w + slack || y >= b.y + b.h + slack) return;
        if (b.w * b.h <= size) { hit = i; size = b.w * b.h; }
      });
      ui.item = hit;
      if (hit < 0) { app.render(); return; }
      drag = { from: [x, y], it: screen.items[hit] };
      draw();
    }
    holder.setPointerCapture(e.pointerId);
    holder.focus({ preventScroll: true });
    e.preventDefault();
  });
  holder.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = at(e);
    if (!drag.draft && Math.hypot(x - drag.from[0], y - drag.from[1]) * zoom < 4) return;
    if (drag.handle) {
      drag.draft = drag.handle.drag(grid(x, e), grid(y, e));
      draw(drag.draft);
      return;
    }
    const b = boxOf(drag.it, ctx);
    let dx = grid(b.x + x - drag.from[0], e) - b.x;
    let dy = grid(b.y + y - drag.from[1], e) - b.y;
    let lines = null;
    if (prefs.snapItems && !e.altKey) {
      const free = { ...b, x: b.x + x - drag.from[0], y: b.y + y - drag.from[1] };
      lines = magnet(free, screen.items.filter((it) => it !== drag.it).map((it) => boxOf(it, ctx)), W, H, Math.max(1, 5 / zoom));
      if (lines.x) dx = Math.round(free.x + lines.x.by) - b.x;
      if (lines.y) dy = Math.round(free.y + lines.y.by) - b.y;
    }
    drag.draft = move(drag.it, dx, dy);
    draw(drag.draft, lines);
  });
  const drop = () => {
    if (!drag) return;
    const { draft } = drag;
    drag = null;
    if (draft) editItem(draft); else app.render();
  };
  holder.addEventListener('pointerup', drop);
  holder.addEventListener('pointercancel', () => { drag = null; app.render(); });
  holder.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Escape') pick(-1);
    else if (!selected) return;
    else if (step) editItem(move(selected, ...step.map((v) => v * (e.shiftKey ? 8 : 1))), `nudge-${ui.screen}-${ui.item}`);
    else if (e.key === 'Delete' || e.key === 'Backspace') remove();
    else if ((e.ctrlKey || e.metaKey) && e.key === 'd') duplicate();
    else return;
    e.preventDefault();
  });
  draw();

  // ---- left: the screens and what is on this one ----
  const editScreen = (patch) => app.edit((p) => { Object.assign(p.screens[ui.screen], patch); });
  const left = h('aside', { class: 'card' },
    h('h3', {}, L('画面', 'Screens')),
    h('ul', { class: 'list' }, project.screens.map((s, i) => h('li', {},
      h('button', { type: 'button', 'aria-current': i === ui.screen ? 'true' : undefined, onclick: () => { ui.screen = i; ui.item = -1; app.render(); } }, s.id)))),
    h('div', { class: 'row' },
      button('＋', () => app.edit((p) => { p.screens.push({ id: makeName('Screen', 'Screen', screenNamesTaken(p)), background: 0, items: [] }); ui.screen = p.screens.length - 1; ui.item = -1; }), { title: L('画面を追加', 'Add a screen') }),
      button(L('複製', 'Duplicate'), () => app.edit((p) => { const s = structuredClone(p.screens[ui.screen]); s.id = makeName(s.id, 'Screen', screenNamesTaken(p)); p.screens.push(s); ui.screen = p.screens.length - 1; })),
      button(L('削除', 'Delete'), () => app.edit((p) => { p.screens.splice(ui.screen, 1); ui.item = -1; }))),
    h('div', { class: 'fields', style: 'margin:10px 0' },
      textField(L('名前', 'Name'), 'screen-name', screen.id, (v) => app.edit((p) => { const s = p.screens[ui.screen]; s.id = makeName(v, 'Screen', screenNamesTaken(p, s)); }), { class: 'wide' }),
      h('div', { class: 'wide' }, colorField(L('背景', 'Background'), 'screen-bg', screen.background, mono, (v) => editScreen({ background: v })))),
    h('h3', {}, L('部品（下が手前）', 'Items (last is on top)')),
    h('ul', { class: 'list' }, screen.items.map((it, i) => h('li', {},
      h('button', { type: 'button', 'aria-current': i === ui.item ? 'true' : undefined, onclick: () => pick(i) }, itemLabel(it))))),
    h('p', { class: 'dim' }, L('値の文字は、ほかの部品を全部描いたあとに描かれます。', 'Values are drawn after everything else.')));

  // ---- the middle ----
  const setPref = (patch) => {
    Object.assign(prefs, patch);
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* private mode */ }
    app.render();
  };
  const add = (type) => app.edit((p) => { const s = p.screens[ui.screen]; s.items.push(newItem(type, p, s)); ui.item = s.items.length - 1; });
  const stage = h('div', { class: 'stage' },
    h('div', { class: 'row' }, ITEM_TYPES.map((t) => button(`＋ ${typeName(t)}`, () => add(t), {
      disabled: ((t === 'text' || t === 'value') && !project.fonts.length) || (t === 'image' && !project.images.length),
      title: t === 'image' ? L('先に「画像」で画像を追加します', 'Add a picture under "Images" first')
        : t === 'text' || t === 'value' ? L('先に「フォント」でフォントを追加します', 'Add a font under "Fonts" first')
          : t === 'area' ? L('スケッチが直接描く場所。座標だけが出力されます', 'A place the sketch draws in; only its coordinates are written') : undefined }))),
    h('div', { class: 'scroll' }, holder),
    h('div', { class: 'row', style: 'margin:8px 0 0' },
      button('−', () => { ui.zoom = Math.max(1, zoom - 1); app.render(); }, { 'aria-label': L('縮小', 'Zoom out') }), h('span', {}, `×${zoom}`),
      button('＋', () => { ui.zoom = Math.min(12, zoom + 1); app.render(); }, { 'aria-label': L('拡大', 'Zoom in') }),
      h('span', { class: 'tools' }, checkField(L('グリッドを表示', 'Show grid'), 'grid', prefs.grid, (v) => setPref({ grid: v })),
        h('select', { 'data-k': 'step', 'aria-label': L('グリッドの間隔', 'Grid step'), onchange: (e) => setPref({ step: Number(e.target.value) }) },
          [2, 4, 8, 16, 32].map((n) => h('option', { value: String(n), selected: n === prefs.step }, `${n}px`)))),
      h('span', { class: 'tools', title: L('Alt を押しながらドラッグすると、どちらにも吸着しません', 'Hold Alt while dragging to snap to neither') }, L('スナップ', 'Snap to'),
        checkField(L('グリッド', 'grid'), 'snap-grid', prefs.snapGrid, (v) => setPref({ snapGrid: v })),
        checkField(L('部品と画面の端・中央', 'items and screen'), 'snap-items', prefs.snapItems, (v) => setPref({ snapItems: v }))),
      h('span', { class: 'grow' }), where));

  // ---- right: the settings of the selected item ----
  const num = (label, k, o) => numField(label, `item-${k}`, selected[k], (v) => editItem({ [k]: v }), o);
  const place = (fx, fy) => () => {
    const b = boxOf(selected, ctx);
    editItem(move(selected, fx === null ? 0 : Math.trunc((W - b.w) * fx) - b.x, fy === null ? 0 : Math.trunc((H - b.h) * fy) - b.y));
  };
  const right = h('aside', { class: 'card' }, !selected
    ? h('p', { class: 'dim' }, L('部品を選ぶと、ここで設定できます。', 'Select an item to change it here.'))
    : [h('h3', {}, typeName(selected.type)),
      h('div', { class: 'fields' },
        'id' in selected && textField(L('名前（コードでの名前）', 'Name (in the code)'), 'item-id', selected.id,
          (v) => app.edit((p) => { const s = p.screens[ui.screen]; const it = s.items[ui.item]; it.id = makeName(v, it.type, itemNamesTaken(s, it)); }), { class: 'wide' }),
        'text' in selected && textField(L('文字', 'Text'), 'item-text', selected.text, (v) => editItem({ text: v }), { class: 'wide' }),
        'sample' in selected && textField(L('例（いちばん長い値）', 'Example (the longest value)'), 'item-sample', selected.sample, (v) => editItem({ sample: v }), { class: 'wide' }),
        'chars' in selected && textField(L('使う文字', 'Characters it may show'), 'item-chars', selected.chars, (v) => editItem({ chars: v }), { class: 'wide' }),
        'image' in selected && selectField(L('画像', 'Image'), 'item-image', selected.image, project.images.map((m) => [m.id, m.id]), (v) => editItem({ image: v }), { class: 'wide' }),
        num(selected.type === 'text' && selected.align !== 'left' ? L('x（揃える位置）', 'x (anchor)') : selected.type === 'circle' ? L('中心 x', 'Centre x') : 'x', 'x'),
        num(selected.type === 'circle' ? L('中心 y', 'Centre y') : 'y', 'y'),
        'x2' in selected && [num(L('終点 x', 'End x'), 'x2'), num(L('終点 y', 'End y'), 'y2')],
        'w' in selected && num(L('幅', 'Width'), 'w', { min: 1 }), 'h' in selected && num(L('高さ', 'Height'), 'h', { min: 1 }),
        'r' in selected && num(selected.type === 'rect' ? L('角の丸み', 'Corner radius') : L('半径', 'Radius'), 'r', { min: 0 }),
        'font' in selected && selectField(L('フォント', 'Font'), 'item-font', selected.font, [...(selected.font ? [] : [[null, '—']]), ...project.fonts.map((f) => [f.id, f.id])], (v) => editItem({ font: v })),
        'size' in selected && num(L('倍率', 'Scale'), 'size', { min: 1, max: 16 }),
        'align' in selected && selectField(L('揃え', 'Align'), 'item-align', selected.align, alignOptions(), (v) => {
          const b = boxOf(selected, ctx);  // the text stays where it is; only its anchor moves
          editItem(selected.type === 'text' ? { align: v, x: v === 'left' ? b.x : v === 'right' ? b.x + b.w : b.x + (b.w >> 1) } : { align: v });
        })),
      'color' in selected && h('div', { style: 'margin-top:8px' }, colorField(L('色', 'Colour'), 'item-color', selected.color, mono, (v) => editItem({ color: v }))),
      'bg' in selected && h('div', { style: 'margin-top:8px' }, colorField(L('文字の背景', 'Behind the text'), 'item-bg', selected.bg, mono, (v) => editItem({ bg: v }))),
      'fill' in selected && h('p', { style: 'margin-top:8px' }, checkField(L('塗りつぶす', 'Filled'), 'item-fill', selected.fill, (v) => editItem({ fill: v }))),
      h('h3', { style: 'margin-top:12px' }, L('画面に揃える', 'Align to the screen')),
      h('div', { class: 'row' }, button('⇤', place(0, null), { title: L('左端', 'Left') }), button('↔', place(0.5, null), { title: L('左右の中央', 'Centre across') }), button('⇥', place(1, null), { title: L('右端', 'Right') }),
        button('⤒', place(null, 0), { title: L('上端', 'Top') }), button('↕', place(null, 0.5), { title: L('上下の中央', 'Centre down') }), button('⤓', place(null, 1), { title: L('下端', 'Bottom') })),
      h('h3', { style: 'margin-top:12px' }, L('操作', 'Actions')),
      h('div', { class: 'row' }, button(L('奥へ', 'Back'), () => reorder(-1), { disabled: ui.item === 0 }), button(L('手前へ', 'Forward'), () => reorder(1), { disabled: ui.item === screen.items.length - 1 }),
        button(L('複製', 'Duplicate'), duplicate), button(L('削除', 'Delete'), remove))]);

  return h('div', { class: 'editor' }, left, stage, right);
}
export const showItem = (screen, item) => { ui.screen = screen; ui.item = item; };
