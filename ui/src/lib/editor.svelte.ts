// The state of the window: the label, the list, the selection, the file and undo.

import { openLabel, readList, saveLabel, saveList, type Table } from './backend';
import { keepInside } from './geometry';
import { dropSingleGroups, units, withGroup } from './groups';
import { emptyLabel, type Label, type LabelObject, type ListFile } from './label';
import { texts } from './texts';

/** A list that was read from its file. */
type ReadList = Awaited<ReturnType<typeof readList>>;

/** The label and the list at one moment. Every state of the label has its own version. */
type State = { label: Label; table: Table; version: number };

/** A label without a list is a list with one row and no columns. */
const NO_LIST: Table = { names: [], rows: [[]] };
/** The table of a list that could not be read. */
const NOT_READ: Table = { names: [], rows: [] };

/** Rows that did not change are the same array, so comparing is fast. */
function sameTable(one: Table, other: Table): boolean {
  const sameCells = (a: string[], b: string[]) =>
    a === b || (a.length === b.length && a.every((cell, i) => cell === b[i]));
  return (
    sameCells(one.names, other.names) &&
    one.rows.length === other.rows.length &&
    one.rows.every((row, i) => sameCells(row, other.rows[i]))
  );
}

class Editor {
  /** Change it only inside `change`, so that undo knows about it. */
  label = $state<Label>(emptyLabel());
  /** The list. Never changed in place: `changeTable` takes a new one. */
  table = $state.raw<Table>(NO_LIST);
  /** The sheets of the list, if it is an Excel file. */
  sheets = $state.raw<string[]>([]);
  /** The ids of the selected objects. */
  selected = $state<number[]>([]);
  /** The file of the label. Not set for a new label. */
  path = $state<string>();
  /** Why an object cannot be drawn, by its id. */
  errors = $state<Record<number, string>>({});
  /** Counts the labels that were opened or begun, so another one can be told
      from a change of the same one. */
  opened = $state(0);
  /** Set to put the cursor in the text field, with the text selected. */
  focusText = $state(false);

  /** The table as it was read or saved. */
  #savedTable = $state.raw<Table>(NO_LIST);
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

  /** What is selected, by what acts as one: whole groups and single objects. */
  get selectedUnits(): LabelObject[][] {
    return units(this.selectedObjects);
  }

  get unsaved(): boolean {
    return this.#version !== this.#savedVersion;
  }

  get listUnsaved(): boolean {
    return this.table !== this.#savedTable;
  }

  /** Another number for every other state of the label. */
  get version(): number {
    return this.#version;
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
    this.#step(() => {
      this.#version = ++this.#newestVersion;
      edit(this.label);
      keepInside(this.label);
      dropSingleGroups(this.label);
    });
  }

  /** Takes a new table. The label does not become unsaved. */
  changeTable(table: Table) {
    this.#step(() => (this.table = table));
  }

  #step(edit: () => void) {
    const alone = !this.#inStep;
    if (alone) this.begin();
    if (!this.#stepChanged) {
      this.#past = [...this.#past, this.#now()];
      this.#stepChanged = true;
    }
    edit();
    if (alone) this.end();
  }

  /** Ends the step. A step that changed nothing in the end is forgotten. */
  end() {
    if (this.#stepChanged) {
      const before = this.#past[this.#past.length - 1];
      const sameLabel = JSON.stringify(before.label) === JSON.stringify(this.label);
      if (sameLabel) this.#version = before.version;
      if (sameTable(before.table, this.table)) this.table = before.table;
      if (sameLabel && this.table === before.table) this.#past = this.#past.slice(0, -1);
      else this.#future = [];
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

  /** Selects the object with its group. */
  selectWhole(id: number) {
    this.select(withGroup(this.label, id));
  }

  /** Adds the object with its group to the selection, or removes them. */
  toggle(id: number) {
    const ids = withGroup(this.label, id);
    this.selected = this.selected.includes(id)
      ? this.selected.filter((selected) => !ids.includes(selected))
      : [...new Set([...this.selected, ...ids])];
  }

  /** Puts a new object on the label and selects it. */
  add(object: LabelObject) {
    this.change((label) => label.objects.push(object));
    this.select([object.id]);
  }

  newLabel() {
    this.#load(emptyLabel(), undefined);
  }

  /**
   * Fails with a message for the user if the label cannot be read: then the old
   * one stays. If only its list cannot be read, the label is opened all the same,
   * and the message about the list is returned.
   */
  async open(path: string): Promise<string | undefined> {
    const label = await openLabel(path);
    let read: ReadList | undefined;
    let problem: string | undefined;
    if (label.list) {
      try {
        read = await readList(label.list.file, label.list.sheet);
      } catch (message) {
        problem = texts.list.missing(label.list.file, String(message));
      }
    }
    this.#load(label, path, read);
    return problem;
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

  /**
   * Takes another list, or none. Which file is the list is not part of undo,
   * so that undo never puts the rows of one file into another.
   */
  useList(file: ListFile | undefined, read?: ReadList) {
    this.end();
    this.#setListFile(file);
    this.sheets = read?.sheets ?? [];
    this.#replaceTable(read?.table ?? NO_LIST);
  }

  /** True if the file holds another table than the one that was read or saved. */
  changedOnDisk(read: ReadList): boolean {
    return !sameTable(read.table, this.#savedTable);
  }

  /** The same file was read again. True if the table is another one now. */
  readAgain(read: ReadList): boolean {
    this.end();
    this.sheets = read.sheets;
    if (!this.listUnsaved && sameTable(read.table, this.table)) return false;
    this.#replaceTable(read.table);
    return true;
  }

  /**
   * Writes the list to `file`, which becomes the list of the label. Over its own
   * file it fails if another program has changed that. Fails with a message.
   */
  async writeList(file: string) {
    this.end();
    // The table can change while it is being saved.
    const before = this.table;
    // Empty rows are not read back, so they are not written.
    const rows = before.rows.filter((row) => row.some((cell) => cell.trim() !== ''));
    const table = rows.length === before.rows.length ? before : { names: before.names, rows };
    const own = file === this.label.list?.file;
    await saveList(file, table, own ? this.#savedTable : undefined);
    if (!own) {
      this.#setListFile({ file });
      this.sheets = [];
    }
    this.#savedTable = table;
    if (this.table === before && table !== before) this.changeTable(table);
    // In case the file is read back differently from how it was written.
    const read = await readList(file);
    if (!sameTable(read.table, table)) this.#replaceTable(read.table);
  }

  /** The new table takes the place of the old one in all undo states too. */
  #replaceTable(table: Table) {
    this.table = table;
    this.#savedTable = table;
    // A step that only changed the old table would now change nothing.
    const replace = (states: State[]) =>
      states
        .map((state) => ({ ...state, table }))
        .filter((state, i, all) => state.version !== (all[i + 1]?.version ?? this.#version));
    this.#past = replace(this.#past);
    this.#future = replace(this.#future);
  }

  #setListFile(list: ListFile | undefined) {
    if (JSON.stringify(list) === JSON.stringify(this.label.list)) return;
    this.label.list = list;
    const replace = (states: State[]) =>
      states.map((state) => ({ ...state, label: { ...state.label, list } }));
    this.#past = replace(this.#past);
    this.#future = replace(this.#future);
    // No state of the label is the one in its file now.
    this.#savedVersion = -1;
  }

  #load(label: Label, path: string | undefined, read?: ReadList) {
    this.end();
    this.opened += 1;
    dropSingleGroups(label);
    this.label = label;
    this.path = path;
    this.selected = [];
    this.errors = {};
    this.table = read?.table ?? (label.list ? NOT_READ : NO_LIST);
    this.#savedTable = this.table;
    this.sheets = read?.sheets ?? [];
    this.#past = [];
    this.#future = [];
    this.#version = ++this.#newestVersion;
    this.#savedVersion = this.#version;
  }

  #now(): State {
    return { label: $state.snapshot(this.label), table: this.table, version: this.#version };
  }

  #show(state: State) {
    this.label = state.label;
    this.table = state.table;
    this.#version = state.version;
    this.selected = this.selected.filter((id) => this.label.objects.some((o) => o.id === id));
  }
}

export const editor = new Editor();
