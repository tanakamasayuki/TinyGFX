// Laying out screens with an AI chat: one text to paste there, and reading
// what comes back. The text explains itself, so nothing else has to be handed
// over; this tool sends nothing anywhere.
import { EMBED, fromHex, normalizeFont, normalizeScreen, readableScreens, recolor, surfaceOf } from './model.js';
import { check } from './check.js';
import { textWidth } from './raster.js';

const problem = (w) => `- ${w.screen} / ${w.name}: ${{
  noFont: 'has no font', noImage: 'has no image', offScreen: 'reaches off the screen',
  overflow: `the sample is ${w.need} px wide, its box only ${w.have} px` }[w.code]}`;

/**
 * What to paste into the chat. `wish` is the user's own words, `catalogue` the
 * typefaces fonts can be made from (googleFonts()).
 */
export function aiPrompt(project, ctx, wish, catalogue = []) {
  const { width, height, mono } = surfaceOf(project);
  const fonts = project.fonts.map((f) => {
    const c = ctx.fonts.get(f.id);
    const wide = (ch) => (c?.glyph(ch.codePointAt(0)) ? textWidth(c, ch, 1) : undefined);
    return { id: f.id, typeface: f.source.name, size: f.source.em, lineHeight: c?.lineHeight ?? Math.round(f.source.em * 1.3), widthOf0: wide('0'), widthOfA: wide('A'), widthOfあ: wide('あ') };
  });
  const images = project.images.map((m) => ({ id: m.id, w: m.width, h: m.height }));
  const problems = check(project, ctx).filter((w) => w.screen).map(problem);
  const list = (all) => (all.length ? all.map((x) => JSON.stringify(x)).join('\n') : '(none)');
  const scripts = [...new Set(catalogue.map((f) => f.script))];
  return `Lay out screens for a small display on a microcontroller: ${width}x${height} pixels, ${mono ? 'monochrome (use only #ffffff = lit and #000000 = off)' : 'colour'}.

# Request
${wish.trim() || 'Improve the layout of the screens below.'}

# Reply
Reply with one JSON code block, in this form:
{"screens":[{"id":"Main","background":"#000000","items":[ ... ]}]}
Include only the screens you change or add, each one complete. A screen with an id that exists is replaced; a new id adds a screen. "background": null leaves what is on the display, for a dialog drawn over another screen.

# Items
Drawn in order, the last on top. Coordinates are whole pixels; 0,0 is the top left; keep everything on the screen. Colours are "#rrggbb".
{"type":"rect","x":0,"y":0,"w":60,"h":30,"r":0,"fill":true,"color":"#ffffff"}   r: corner radius
{"type":"circle","x":30,"y":30,"r":15,"fill":false,"color":"#ffffff"}   x,y: the centre
{"type":"line","x":0,"y":0,"x2":60,"y2":0,"color":"#ffffff"}
{"type":"text","text":"Label","x":0,"y":0,"align":"left","font":"FONT","size":1,"color":"#ffffff"}   text that never changes, one line; x is its left, centre or right, by align (left, center, right)
{"type":"value","id":"temp","x":0,"y":0,"w":60,"align":"right","font":"FONT","size":1,"color":"#ffffff","bg":"#000000","sample":"-12.5","chars":"0123456789.-"}   text the program changes: x and w are its box, as high as the font; bg is the one colour behind it; sample is the longest value; chars is every character it may show
{"type":"image","image":"IMAGE","x":0,"y":0}
{"type":"area","id":"graph","x":0,"y":0,"w":80,"h":40}   a place the program draws in itself (graphs, gauges, bars); draws nothing

- y is the top of a text or value. Add "valign":"middle" or "bottom" to make it the middle or the bottom instead.
- Any item or screen may have "note":"...", a remark for people. Keep the notes that exist. "hidden":true leaves an item out.
- "own":true on a rect, circle, line, text or image leaves it out of the screen until the program calls for it (an alarm, a mark that comes and goes). "box":true gives the program its place, for a touch. Both need an "id", like a value's.
- There are no other types and no other fields. Text does not wrap and is not cut off.
- "size" is a whole-number magnification: text is lineHeight * size pixels high. A larger font looks better than a magnified one.
- The ids are names in C++ code: letters, digits and _, unique in the screen. Keep the ids that exist: the program uses them.
- Values and "own" items are drawn after everything else, so put nothing over them.
- Use only images listed here${catalogue.length ? ', and fonts listed here or added as below' : ' and fonts listed here'}.

# Fonts (pixels at size 1)
${list(fonts)}
${catalogue.length ? `
To add a font, put it beside "screens" and use its id in the items: "fonts":[{"id":"big","typeface":"Roboto","size":40,"weight":700}]
size is in pixels, 8 to 96; a line is about 1.3 times as high and a digit about 0.6 times as wide. weight is 100 to 900; "italic":true is possible. Each font takes program memory, so add few. The typefaces:
${scripts.map((s) => `${s}: ${catalogue.filter((f) => f.script === s).map((f) => f.family + (f.mono ? ' (fixed width)' : f.pixel ? ' (pixel style)' : '')).join(', ')}`).join('\n')}
` : ''}
# Images
${list(images)}

# Screens now
${JSON.stringify(readableScreens(project))}
${problems.length ? `\n# Problems found in them\n${problems.join('\n')}\n` : ''}`;
}

/** The JSON in a reply - with or without a code block and words around it - or in a header that carries its screens. */
function jsonIn(text) {
  const line = text.split('\n').find((l) => l.startsWith(EMBED));
  const blocks = [...text.matchAll(/```[^\n`]*\n([\s\S]*?)```/g)].map((m) => m[1]).reverse();
  for (const s of [...(line ? [line.slice(EMBED.length)] : []), ...blocks, text, text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)]) {
    try {
      const v = JSON.parse(s);
      const list = Array.isArray(v?.screens) ? v.screens : Array.isArray(v?.items) ? [v] : [];
      const screens = list.filter((x) => x && Array.isArray(x.items));
      const fonts = Array.isArray(v?.fonts) ? v.fonts.filter((f) => f && typeof f === 'object') : [];
      if (screens.length || fonts.length) return { screens, fonts };
    } catch { /* the next one */ }
  }
  return null;
}

/**
 * What a reply makes of the project, which is not touched. Null when it holds
 * nothing usable. Otherwise
 *   screens, fonts    the new lists
 *   changed           [{ index, id, added, items }], the screens that are new or replaced
 *   newFonts          the ids of fonts that were added
 *   lost              names that are gone; a sketch may use them
 *   skipped           how many items could not be read
 *   unknown           typefaces that are not in the catalogue
 */
export function readReply(project, text, catalogue = []) {
  const reply = jsonIn(text);
  if (!reply) return null;
  const next = { ...project, fonts: [...project.fonts], screens: [...project.screens] };
  const out = { screens: next.screens, fonts: next.fonts, changed: [], newFonts: [], lost: [], skipped: 0, unknown: [] };

  const renamed = new Map();  // an id that had to change to be usable
  for (const f of reply.fonts) {
    if (project.fonts.some((x) => x.id === f.id)) continue;  // its own list, sent back
    const face = catalogue.find((c) => c.family.toLowerCase() === String(f.typeface).trim().toLowerCase());
    if (!face) { out.unknown.push(String(f.typeface).slice(0, 60)); continue; }
    const font = normalizeFont({ id: f.id, source: { kind: 'google', name: face.family, em: f.size, weight: f.weight, italic: f.italic } }, next);
    next.fonts.push(font);
    renamed.set(f.id, font.id);
    out.newFonts.push(font.id);
  }

  for (const r of reply.screens) {
    const old = next.screens.find((s) => s.id === r.id);
    const items = r.items.map((it) => (it && typeof it === 'object' ? { ...recolor(it, fromHex), ...(renamed.has(it.font) ? { font: renamed.get(it.font) } : {}) } : it));
    const screen = normalizeScreen({ id: r.id, note: r.note ?? old?.note, background: r.background === undefined ? old?.background : fromHex(r.background), items }, next, old);
    const index = old ? next.screens.indexOf(old) : next.screens.length;
    next.screens[index] = screen;
    out.changed.push({ index, id: screen.id, added: !old, items: screen.items.length });
    out.skipped += items.length - screen.items.length;
    const names = new Set(screen.items.filter((it) => !it.hidden).map((it) => it.id));
    for (const it of old?.items ?? []) if (it.id && !it.hidden && !names.has(it.id)) out.lost.push(`${screen.id}::${it.id}`);
  }
  return out;
}
