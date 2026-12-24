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
    this.past = [];  // [project, state]
    this.future = [];
    this.state = 0;  // a number for every state the project has been in
    this.states = 0;
    this.saved = new Set([0]);  // the states that are in a file, or came from one
    this.onchange = onchange;
  }

  /** Whether opening something else would leave work that is in no file. */
  get dirty() { return !this.saved.has(this.state); }
  markSaved() { this.saved.add(this.state); this.keep(); }

  /** Change the project. `key` folds a run of the same change into one undo. */
  edit(change, key = null) {
    if (!key || key !== this.lastKey) {
      this.past.push([cloneProject(this.project), this.state]);
      if (this.past.length > 100) this.past.shift();
    }
    this.lastKey = key;
    this.future = [];
    this.state = ++this.states;
    change(this.project);
    this.changed();
  }

  /** Fill in something derived - glyphs, say. Not a step of its own to undo. */
  patch(change) {
    change(this.project);
    this.changed();
  }

  /** Another project: one from a file, or a new one. Undo brings the old one back. */
  replace(project) {
    this.past.push([this.project, this.state]);
    this.future = [];
    this.lastKey = null;
    this.state = ++this.states;
    this.saved.add(this.state);
    this.project = project;
    this.changed();
  }

  undo() { this.travel(this.past, this.future); }
  redo() { this.travel(this.future, this.past); }
  travel(from, to) {
    if (!from.length) return;
    to.push([this.project, this.state]);
    [this.project, this.state] = from.pop();
    this.lastKey = null;
    this.changed();
  }

  changed() {
    this.onchange();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keep(), 400);
  }

  async keep() {
    try {
      const kv = await table('readwrite');
      kv.put(this.dirty, 'dirty');
      await request(kv.put(JSON.stringify(this.project), 'project'));
    } catch { /* no storage: saving to a file still works */ }
  }
  /** What was being worked on last time. False when there is nothing. */
  async restore() {
    try {
      const kv = await table('readonly');
      const [text, dirty] = await Promise.all([request(kv.get('project')), request(kv.get('dirty'))]);
      if (!text) return false;
      this.project = normalize(JSON.parse(text));
      if (dirty !== false) this.state = ++this.states;
      return true;
    } catch { return false; }
  }
}
