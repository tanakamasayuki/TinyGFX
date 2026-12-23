// The project being edited: one current state, undo, and the copy kept in the
// browser so that closing the tab loses nothing.
import { cloneProject, newProject, normalize } from './model.js';

const DB = 'tinygfx-builder';
const request = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function table(mode) {
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  return (await request(open)).transaction('kv', mode).objectStore('kv');
}

export class Store {
  constructor(onchange) {
    this.project = newProject();
    this.past = [];
    this.future = [];
    this.onchange = onchange;
  }

  /** Change the project. `key` folds a run of the same change into one undo. */
  edit(change, key = null) {
    if (!key || key !== this.lastKey) {
      this.past.push(cloneProject(this.project));
      if (this.past.length > 100) this.past.shift();
    }
    this.lastKey = key;
    this.future = [];
    change(this.project);
    this.changed();
  }

  /** Fill in something derived - glyphs, say. Not a step of its own to undo. */
  patch(change) {
    change(this.project);
    this.changed();
  }

  replace(project) {
    this.past.push(this.project);
    this.future = [];
    this.lastKey = null;
    this.project = project;
    this.changed();
  }

  undo() { this.travel(this.past, this.future); }
  redo() { this.travel(this.future, this.past); }
  travel(from, to) {
    if (!from.length) return;
    to.push(this.project);
    this.project = from.pop();
    this.lastKey = null;
    this.changed();
  }

  changed() {
    this.onchange();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keep(), 400);
  }

  async keep() {
    try { await request((await table('readwrite')).put(JSON.stringify(this.project), 'project')); } catch { /* no storage: saving to a file still works */ }
  }
  async restore() {
    try {
      const text = await request((await table('readonly')).get('project'));
      if (text) this.project = normalize(JSON.parse(text));
    } catch { /* start fresh */ }
  }
}
