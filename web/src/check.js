// What is worth telling the user before they build. Codes and values only;
// the wording belongs to the page.
import { surfaceOf } from './model.js';
import { textLeft, textTop, textWidth } from './raster.js';

/** The box an item covers, for selecting it and for finding what is off-screen. */
export function boxOf(it, ctx) {
  const top = (f) => textTop(f ?? { lineHeight: 12 }, it);
  switch (it.type) {
    case 'circle': return { x: it.x - it.r, y: it.y - it.r, w: 2 * it.r + 1, h: 2 * it.r + 1 };
    case 'line': return { x: Math.min(it.x, it.x2), y: Math.min(it.y, it.y2), w: Math.abs(it.x2 - it.x) + 1, h: Math.abs(it.y2 - it.y) + 1 };
    case 'text': {
      const f = ctx.fonts.get(it.font);
      const w = f ? textWidth(f, it.text, it.size) : 40;
      const x = f ? textLeft(f, it.text, it.x, it.align, it.size) : it.x - (it.align === 'left' ? 0 : it.align === 'right' ? 40 : 20);
      return { x, y: top(f), w: Math.max(w, 1), h: (f?.lineHeight ?? 12) * it.size };
    }
    case 'value': return { x: it.x, y: top(ctx.fonts.get(it.font)), w: it.w, h: (ctx.fonts.get(it.font)?.lineHeight ?? 12) * it.size };
    case 'image': {
      const m = ctx.images.get(it.image);
      return { x: it.x, y: it.y, w: m?.width ?? 16, h: m?.height ?? 16 };
    }
    default: return { x: it.x, y: it.y, w: it.w, h: it.h };
  }
}

/** Whether a box reaches into the corners that a round panel does not have. */
const inCorner = (b, W, H) => [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].some(([x, y]) => Math.hypot(x - W / 2, y - H / 2) > Math.min(W, H) / 2 + 1);

export function check(project, ctx) {
  const out = [];
  const { width: W, height: H, round } = surfaceOf(project);
  const p = project.panel;

  if (p.id !== 'custom' && !p.undecided) {
    const pins = new Map();
    const use = (what, pin) => {
      if (!Number.isInteger(pin) || pin < 0) return;
      if (pins.has(pin)) out.push({ code: 'pin', pin, a: pins.get(pin), b: what });
      else pins.set(pin, what);
    };
    for (const k of ['sck', 'mosi', 'miso', 'dc', 'cs', 'sda', 'scl']) use(k, p.bus[k]);
    use('rst', p.rst);
    use('backlight', p.backlight?.pin);
    p.deselect.forEach((x) => use('deselect', x));
  }

  for (const f of project.fonts) {
    const c = ctx.fonts.get(f.id) ?? ctx.empty.get(f.id);
    if (c.tooBig) out.push({ code: 'tooBig', font: f.id });
    else if (!c.needed.length) out.push({ code: 'fontUnused', font: f.id });
    else {
      for (const [code, list] of [['glyphs', c.lacking ?? c.absent], ['blank', c.blank ?? []]]) if (list.length) out.push({ code, font: f.id, chars: String.fromCharCode(...list.slice(0, 40)), count: list.length });
    }
  }

  for (const s of project.screens) {
    s.items.forEach((it, index) => {
      if (it.hidden) return;
      const at = { screen: s.id, index, name: it.id ?? it.text ?? it.type };
      if ((it.type === 'text' || it.type === 'value') && !it.font) out.push({ code: 'noFont', ...at });
      if (it.type === 'image' && !it.image) out.push({ code: 'noImage', ...at });
      const b = boxOf(it, ctx);
      if (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > H) out.push({ code: 'offScreen', ...at });
      else if (round && (it.type === 'text' || it.type === 'value') && inCorner(b, W, H)) out.push({ code: 'corner', ...at });
      if (it.type === 'value') {
        const f = ctx.fonts.get(it.font);
        const w = f ? textWidth(f, it.sample, it.size) : 0;
        if (w > it.w) out.push({ code: 'overflow', ...at, need: w, have: it.w });
        // A number that moves on would lose the digits its example does not have.
        const gone = f && /\d/.test(it.sample) ? [...'0123456789'].filter((d) => !f.needed.includes(d.charCodeAt(0))) : [];
        if (gone.length) out.push({ code: 'digits', ...at, chars: gone.join('') });
      }
    });
  }
  return out;
}
