// Laying out screens with an AI chat: one text to paste there, and reading
// what comes back. The rules are written down in web/AI_SCREENS.md and nowhere
// else; this tool sends nothing anywhere.
import { fromHex, normalizeFont, normalizeScreen, onPaper, readableScreens, recolor, surfaceOf } from './model.js';
import { check } from './check.js';
import { textWidth } from './raster.js';

const problem = (w) => `- ${w.screen} / ${w.name}: ${{
  noFont: 'has no font', noImage: 'has no image', offScreen: 'reaches off the screen', corner: 'reaches into a corner the round panel does not show',
  overflow: `the sample is ${w.need} px wide, its box only ${w.have} px`, digits: `shows a number, but its chars lack ${w.chars}` }[w.code]}`;

/** What a request is about: every screen, or a new one; otherwise the id of one. No id looks like these. */
export const ALL = '*';
export const NEW = '+';

/**
 * What to paste into the chat. `wish` is the user's own words, `catalogue` the
 * typefaces fonts can be made from (googleFonts()). `rules` is the text of
 * web/AI_SCREENS.md, or null to go on in a chat that was given it before: then
 * neither the rules nor the typefaces are repeated. Not its address: many a
 * chat cannot open pages.
 */
export function aiPrompt(project, ctx, wish, catalogue, rules, target = ALL) {
  const one = project.screens.find((s) => s.id === target);
  const others = project.screens.filter((s) => s !== one).map((s) => s.id);
  const task = !project.screens.length ? 'Make one or more new screens; there are none yet.'
    : target === NEW ? `Add a new screen, with an id that is not taken (${others.join(', ')}). Leave those that exist as they are, and out of the reply; they show the style to keep to.`
      : one ? `Change only the screen "${one.id}", and reply with that screen alone.${others.length ? ` The project also has ${others.join(', ')}; leave them out.` : ''}`
        : 'This is about all the screens below. Reply with those you change.';
  const { width, height, mono, round } = surfaceOf(project);
  const paper = onPaper(project.panel);
  const fonts = project.fonts.map((f) => {
    const c = ctx.fonts.get(f.id);
    const wide = (ch) => (c?.glyph(ch.codePointAt(0)) ? textWidth(c, ch, 1) : undefined);
    return { id: f.id, typeface: f.source.name, size: f.source.em, lineHeight: c?.lineHeight ?? Math.round(f.source.em * 1.3), widthOf0: wide('0'), widthOfA: wide('A'), widthOfあ: wide('あ') };
  });
  const images = project.images.map((m) => ({ id: m.id, w: m.width, h: m.height }));
  const problems = check(project, ctx).filter((w) => w.screen && (!one || w.screen === one.id)).map(problem);
  const list = (all) => (all.length ? all.map((x) => JSON.stringify(x)).join('\n') : '(none)');
  const scripts = [...new Set(catalogue.map((f) => f.script))];
  return `Lay out screens for a small display on a microcontroller: ${width}x${height} pixels, ${mono ? (paper ? 'black and white e-paper (use only #ffffff = paper and #000000 = ink, on a white background)' : 'monochrome (use only #ffffff = lit and #000000 = off)') : paper ? 'e-paper that shows sixteen greys (dark on a white background)' : 'colour'}. Reply with one JSON code block, as the rules say.${round ? ' The panel is round: only the circle that fits in the screen can be seen, so keep text and values inside it.' : ''}

# Request
${task}
${wish.trim() || (target === NEW || !project.screens.length ? 'Make something that suits the display.' : 'Improve the layout.')}

# Rules
${rules === null ? `The rules for the JSON, and the typefaces that fonts can be added from, were given earlier in this conversation and still hold. What follows here is the present state, and replaces what was said of it before. If you do not have the rules, say so and stop; do not guess.`
    : `${rules.trim().replace(/^# .*\n+/, '').replace(/^## /gm, '### ')}`}

# Fonts (pixels at size 1)
${list(fonts)}
${rules !== null && catalogue.length ? `
Typefaces that fonts can be added from:
${scripts.map((s) => `${s}: ${catalogue.filter((f) => f.script === s).map((f) => f.family + (f.mono ? ' (fixed width)' : f.pixel ? ' (pixel style)' : '')).join(', ')}`).join('\n')}
` : ''}
# Images
${list(images)}

# Screens now
${JSON.stringify(readableScreens(one ? { ...project, screens: [one] } : project))}
${problems.length ? `\n# Problems found in them\n${problems.join('\n')}\n` : ''}`;
}

/** The JSON in a reply - with or without a code block and words around it. */
function jsonIn(text) {
  const blocks = [...text.matchAll(/```[^\n`]*\n([\s\S]*?)```/g)].map((m) => m[1]).reverse();
  for (const s of [...blocks, text, text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)]) {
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
 *   lost              named items that are gone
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
    for (const it of old?.items ?? []) if (it.id && !it.hidden && !names.has(it.id)) out.lost.push(`${screen.id} / ${it.id}`);
  }
  return out;
}
