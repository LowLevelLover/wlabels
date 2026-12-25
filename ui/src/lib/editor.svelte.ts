// The state of the window: the label, the selection, the file and undo.

import { openLabel, saveLabel } from './backend';
import { keepInside } from './geometry';
import { emptyLabel, type Label, type LabelObject } from './label';

/** The label at one moment. Every state of the label has its own version. */
type State = { label: Label; version: number };

class Editor {
  /** Change it only inside `change`, so that undo knows about it. */
  label = $state<Label>(emptyLabel());
  /** The ids of the selected objects. */
  selected = $state<number[]>([]);
  /** The file of the label. Not set for a new label. */
  path = $state<string>();
  /** Why an object cannot be drawn, by its id. */
  errors = $state<Record<number, string>>({});
  /** Set to put the cursor in the text field, with the text selected. */
  focusText = $state(false);

  #past = $state.raw<State[]>([]);
  #future = $state.raw<State[]>([]);
  #version = $state(0);
  #savedVersion = $state(0);
  #newestVersion = 0;
  /** Between `begin` and `end`, all changes are one undo step. */
  #inStep = false;
  #stepChanged = false;

  get selectedObjects(): LabelObject[] {
    return this.label.objects.filter((object) => this.selected.includes(object.id));
  }

  get unsaved(): boolean {
    return this.#version !== this.#savedVersion;
  }

  get canUndo(): boolean {
    return this.#past.length > 0;
  }

  get canRedo(): boolean {
    return this.#future.length > 0;
  }

  /** Starts a step of many changes, such as a drag or a stay in a text field. */
  begin() {
    this.end();
    this.#inStep = true;
  }

  /** Changes the label. Objects that would leave the label are kept inside. */
  change(edit: (label: Label) => void) {
    const alone = !this.#inStep;
    if (alone) this.begin();
    if (!this.#stepChanged) {
      this.#past = [...this.#past, this.#now()];
      this.#version = ++this.#newestVersion;
      this.#stepChanged = true;
    }
    edit(this.label);
    keepInside(this.label);
    if (alone) this.end();
  }

  /** Ends the step. A step that changed nothing in the end is forgotten. */
  end() {
    if (this.#stepChanged) {
      const before = this.#past[this.#past.length - 1];
      if (JSON.stringify(before.label) === JSON.stringify(this.label)) {
        this.#past = this.#past.slice(0, -1);
        this.#version = before.version;
      } else {
        this.#future = [];
      }
    }
    this.#inStep = false;
    this.#stepChanged = false;
  }

  undo() {
    this.end();
    const state = this.#past.at(-1);
    if (!state) return;
    this.#past = this.#past.slice(0, -1);
    this.#future = [...this.#future, this.#now()];
    this.#show(state);
  }

  redo() {
    this.end();
    const state = this.#future.at(-1);
    if (!state) return;
    this.#future = this.#future.slice(0, -1);
    this.#past = [...this.#past, this.#now()];
    this.#show(state);
  }

  select(ids: number[]) {
    this.selected = ids;
  }

  /** Adds the object to the selection, or removes it. */
  toggle(id: number) {
    this.selected = this.selected.includes(id)
      ? this.selected.filter((selected) => selected !== id)
      : [...this.selected, id];
  }

  /** Puts a new object on the label and selects it. */
  add(object: LabelObject) {
    this.change((label) => label.objects.push(object));
    this.select([object.id]);
  }

  newLabel() {
    this.#load(emptyLabel(), undefined);
  }

  /** Fails with a message for the user; then the old label stays. */
  async open(path: string) {
    this.#load(await openLabel(path), path);
  }

  /** Fails with a message for the user. */
  async save(path: string) {
    this.end();
    // The label can change while it is being saved.
    const version = this.#version;
    await saveLabel(path, this.label);
    this.path = path;
    this.#savedVersion = version;
  }

  #load(label: Label, path: string | undefined) {
    this.end();
    this.label = label;
    this.path = path;
    this.selected = [];
    this.errors = {};
    this.#past = [];
    this.#future = [];
    this.#version = ++this.#newestVersion;
    this.#savedVersion = this.#version;
  }

  #now(): State {
    return { label: $state.snapshot(this.label), version: this.#version };
  }

  #show(state: State) {
    this.label = state.label;
    this.#version = state.version;
    this.selected = this.selected.filter((id) => this.label.objects.some((o) => o.id === id));
  }
}

export const editor = new Editor();
