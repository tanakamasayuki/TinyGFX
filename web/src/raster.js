// The preview: TinyGFX's drawing, in JavaScript.
//
// Every shape here is a port of src/TinyGFX/Gfx.h and FontCell.h, step for
// step, so the preview is what the panel shows rather than something like it.
// tests/builder_* compare the two pixel by pixel.

export class Surface {
  constructor(width, height, mono = false) {
    this.width = width;
    this.height = height;
    this.mono = mono;
    this.px = new Uint16Array(width * height);
  }

  fillRect(x, y, w, h, c) {
    if (w <= 0 || h <= 0) return;
    const color = this.mono ? (c ? 0xffff : 0) : c;
    const x1 = Math.min(x + w, this.width);
    const y1 = Math.min(y + h, this.height);
    x = Math.max(x, 0);
    if (x >= x1) return;
    for (let yy = Math.max(y, 0); yy < y1; ++yy) this.px.fill(color, yy * this.width + x, yy * this.width + x1);
  }
  pixel(x, y, c) { this.fillRect(x, y, 1, 1, c); }
  hline(x, y, w, c) { this.fillRect(x, y, w, 1, c); }
  vline(x, y, h, c) { this.fillRect(x, y, 1, h, c); }

  drawRect(x, y, w, h, c) {
    if (w <= 0 || h <= 0) return;
    this.hline(x, y, w, c);
    this.hline(x, y + h - 1, w, c);
    if (h > 2) {
      this.vline(x, y + 1, h - 2, c);
      this.vline(x + w - 1, y + 1, h - 2, c);
    }
  }

  drawLine(x0, y0, x1, y1, c) {
    if (y0 === y1) { this.hline(Math.min(x0, x1), y0, Math.abs(x1 - x0) + 1, c); return; }
    if (x0 === x1) { this.vline(x0, Math.min(y0, y1), Math.abs(y1 - y0) + 1, c); return; }
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      this.pixel(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  }

  /** The octant walk the circles and round corners share. */
  static arc(r, step) {
    let x = 0;
    let y = r;
    let d = 1 - r;
    while (x <= y) {
      step(x, y);
      if (d < 0) d += 2 * x + 3;
      else { d += 2 * (x - y) + 5; --y; }
      ++x;
    }
  }

  drawCircle(cx, cy, r, c) {
    if (r < 0) return;
    Surface.arc(r, (x, y) => {
      for (const [a, b] of [[x, y], [y, x]]) {
        this.pixel(cx + a, cy + b, c); this.pixel(cx - a, cy + b, c);
        this.pixel(cx + a, cy - b, c); this.pixel(cx - a, cy - b, c);
      }
    });
  }
  fillCircle(cx, cy, r, c) {
    if (r < 0) return;
    Surface.arc(r, (x, y) => {
      for (const [a, b] of [[x, y], [y, x]]) {
        this.hline(cx - a, cy + b, 2 * a + 1, c);
        this.hline(cx - a, cy - b, 2 * a + 1, c);
      }
    });
  }

  drawRoundRect(x, y, w, h, r, c) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, (Math.min(w, h) - 1) >> 1);
    if (r <= 0) { this.drawRect(x, y, w, h, c); return; }
    const x1 = x + w - 1;
    const y1 = y + h - 1;
    this.hline(x + r, y, w - 2 * r, c);
    this.hline(x + r, y1, w - 2 * r, c);
    this.vline(x, y + r, h - 2 * r, c);
    this.vline(x1, y + r, h - 2 * r, c);
    Surface.arc(r, (p, q) => {
      for (const [a, b] of [[p, q], [q, p]]) {
        this.pixel(x1 - r + a, y1 - r + b, c); this.pixel(x + r - a, y1 - r + b, c);
        this.pixel(x1 - r + a, y + r - b, c); this.pixel(x + r - a, y + r - b, c);
      }
    });
  }
  fillRoundRect(x, y, w, h, r, c) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, (Math.min(w, h) - 1) >> 1);
    if (r <= 0) { this.fillRect(x, y, w, h, c); return; }
    const x1 = x + w - 1;
    this.fillRect(x + r, y, w - 2 * r, h, c);
    Surface.arc(r, (p, q) => {
      for (const [a, b] of [[p, q], [q, p]]) {
        this.vline(x + r - b, y + r - a, h - 2 * (r - a), c);
        this.vline(x1 - r + b, y + r - a, h - 2 * (r - a), c);
      }
    });
  }

  /** `bg` undefined draws the glyphs only. Returns the width drawn. */
  drawText(font, text, x, y, size, fg, bg) {
    const x0 = x;
    const base = y + font.ascent * size;
    for (const ch of text) {
      const g = font.glyph(ch.codePointAt(0));
      if (!g) continue;
      if (bg !== undefined) this.fillRect(x, y, g.xAdvance * size, font.lineHeight * size, bg);
      const { width, height, stride, data } = g.bitmap;
      for (let r = 0; r < height; ++r) {
        for (let c = 0; c < width; ++c) {
          if ((data[r * stride + (c >> 3)] >> (7 - (c & 7))) & 1) {
            this.fillRect(x + (g.xOffset + c) * size, base + (g.yOffset + r) * size, size, size, fg);
          }
        }
      }
      x += g.xAdvance * size;
    }
    return x - x0;
  }

  /** `image`: { width, height, px: Uint16Array, on: Uint8Array }. */
  drawImage(image, x, y) {
    for (let r = 0; r < image.height; ++r) {
      for (let c = 0; c < image.width; ++c) {
        const i = r * image.width + c;
        if (image.on[i]) this.pixel(x + c, y + r, image.px[i]);
      }
    }
  }

  /** RGBA for a canvas, or RGB for a PPM file as the tests write it. */
  toBytes(channels = 4) {
    const out = new Uint8ClampedArray(this.px.length * channels).fill(255);
    for (let i = 0; i < this.px.length; ++i) {
      const c = this.px[i];
      const lo = channels === 4;  // a screen wants full white, the PPMs are unexpanded
      const r = (c >> 8) & 0xf8;
      const g = (c >> 3) & 0xfc;
      const b = (c << 3) & 0xf8;
      out[i * channels] = lo ? r | (r >> 5) : r;
      out[i * channels + 1] = lo ? g | (g >> 6) : g;
      out[i * channels + 2] = lo ? b | (b >> 5) : b;
    }
    return out;
  }
}

/** The width TinyGFX's textWidth() gives. A missing glyph advances nothing. */
export function textWidth(font, text, size) {
  let w = 0;
  for (const ch of text) w += (font.glyph(ch.codePointAt(0))?.xAdvance ?? 0) * size;
  return w;
}

/** The left edge of text placed at `x` with the given alignment. */
export function textLeft(font, text, x, align, size) {
  const w = textWidth(font, text, size);
  return align === 'left' ? x : align === 'right' ? x - w : x - Math.trunc(w / 2);
}

/** The top of text placed at `y` by its top, middle or bottom. */
export const textTop = (font, it) => {
  const h = font.lineHeight * it.size;
  return it.valign === 'middle' ? it.y - (h >> 1) : it.valign === 'bottom' ? it.y - h : it.y;
};

/** Draw one item. `values` replaces the samples; `ctx` is compile()'s result. */
export function drawItem(s, it, ctx, values = {}) {
  switch (it.type) {
    case 'rect':
      s[it.fill ? 'fillRoundRect' : 'drawRoundRect'](it.x, it.y, it.w, it.h, it.r, it.color);
      break;
    case 'circle':
      s[it.fill ? 'fillCircle' : 'drawCircle'](it.x, it.y, it.r, it.color);
      break;
    case 'line':
      s.drawLine(it.x, it.y, it.x2, it.y2, it.color);
      break;
    case 'text': {
      const f = ctx.fonts.get(it.font);
      if (f) s.drawText(f, it.text, textLeft(f, it.text, it.x, it.align, it.size), textTop(f, it), it.size, it.color);
      break;
    }
    case 'value': {
      const f = ctx.fonts.get(it.font);
      if (!f) break;
      const text = values[it.id] ?? it.sample;
      const h = f.lineHeight * it.size;
      const y = textTop(f, it);
      const rest = it.w - textWidth(f, text, it.size);
      const left = it.align === 'left' ? 0 : it.align === 'right' ? rest : Math.trunc(rest / 2);
      if (left > 0) s.fillRect(it.x, y, left, h, it.bg);
      s.drawText(f, text, it.x + left, y, it.size, it.color, it.bg);
      if (rest > left) s.fillRect(it.x + it.w - (rest - left), y, rest - left, h, it.bg);
      break;
    }
    case 'image': {
      const m = ctx.images.get(it.image);
      if (m) s.drawImage(m, it.x, it.y);
      break;
    }
    default:  // an area draws nothing
  }
}

/**
 * A whole screen, in the order the sketch gets it: draw(), then what has a
 * function of its own - the values, and the items drawn on call.
 * One without a background goes over what `s` already holds.
 */
export function drawScreen(s, screen, ctx, values) {
  if (screen.background !== null) s.fillRect(0, 0, s.width, s.height, screen.background);
  const items = screen.items.filter((it) => !it.hidden);
  const later = (it) => it.type === 'value' || it.own;
  for (const it of items) if (!later(it)) drawItem(s, it, ctx);
  for (const it of items) if (later(it)) drawItem(s, it, ctx, values);
}
