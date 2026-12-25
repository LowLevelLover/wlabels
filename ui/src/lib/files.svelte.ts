// New, open, save, print, the list file and the question about unsaved changes.

import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readList, readPicture, type Picture } from './backend';
import { editor } from './editor.svelte';
import { list } from './list.svelte';
import { texts } from './texts';

export type Answer = 'save' | 'discard' | 'cancel';

/** A field that is being typed in takes its value, and its undo step ends. */
export function leaveField() {
  (document.activeElement as HTMLElement | null)?.blur();
}

const labelFiles = () => [{ name: texts.files.labelFiles, extensions: ['json'] }];
/** What the list can be written to. An Excel file is never written. */
const CSV_ENDINGS = ['csv', 'tsv', 'txt'];
const listFiles = () => [
  { name: texts.files.lists, extensions: [...CSV_ENDINGS, 'xlsx', 'xlsm', 'xls', 'ods'] },
];

class Files {
  /** A file action or a print is running. Then no other one starts. */
  busy = $state(false);
  /** A message for the user, shown until it is closed. */
  error = $state<string>();
  printDialogOpen = $state(false);
  /** Set while the settings of a column are open. No `name` for a new column. */
  column = $state<{ name?: string }>();
  /** Set while the question about unsaved changes is open. */
  answer = $state<(answer: Answer) => void>();
  /** What that question is about. */
  question = $state('');

  get dialogOpen(): boolean {
    return (
      this.printDialogOpen ||
      this.column !== undefined ||
      this.answer !== undefined ||
      this.error !== undefined
    );
  }

  /** Runs one action at a time and shows the message if it fails. */
  async run(action: () => Promise<void>) {
    if (this.busy) return;
    leaveField();
    this.busy = true;
    try {
      await action();
    } catch (message) {
      this.error = String(message);
    } finally {
      this.busy = false;
    }
  }

  newLabel() {
    return this.run(async () => {
      if (!(await this.#mayDropAll())) return;
      editor.newLabel();
      list.reset();
    });
  }

  openLabel() {
    return this.run(async () => {
      if (!(await this.#mayDropAll())) return;
      const path = await open({ filters: labelFiles() });
      if (!path) return;
      const listProblem = await editor.open(path);
      list.reset();
      if (listProblem) {
        // The label is open, but its list is missing: show where to choose it.
        list.open = true;
        this.error = listProblem;
      }
    });
  }

  save() {
    return this.run(async () => {
      await this.#saveTo(editor.path);
    });
  }

  saveAs() {
    return this.run(async () => {
      await this.#saveTo(undefined);
    });
  }

  /** Chooses a list file, the first one or another one. */
  changeList() {
    return this.run(async () => {
      if (!(await this.#mayDropList())) return;
      const file = await open({ filters: listFiles() });
      if (!file) return;
      const read = await readList(file);
      editor.useList({ file, sheet: read.sheet }, read);
      list.reset();
    });
  }

  chooseSheet(sheet: string) {
    return this.run(async () => {
      if (!(await this.#mayDropList())) return;
      const { file } = editor.label.list!;
      const read = await readList(file, sheet);
      editor.useList({ file, sheet }, read);
      list.reset();
    });
  }

  removeList() {
    return this.run(async () => {
      if (!(await this.#mayDropList())) return;
      editor.useList(undefined);
      list.reset();
    });
  }

  readListAgain() {
    return this.run(async () => {
      if (!(await this.#mayDropList())) return;
      const { file, sheet } = editor.label.list!;
      // Ticks are row numbers: in a changed file they can mean other products.
      if (editor.readAgain(await readList(file, sheet))) list.ticked.clear();
    });
  }

  saveList() {
    return this.run(async () => {
      await this.#writeList();
    });
  }

  /** Opens the print window, with the newest values of the list file. */
  askPrint() {
    return this.run(async () => {
      if (editor.label.list && (await this.#readForPrint()) === 'refused') return;
      // `{today}` may be from yesterday.
      list.refresh();
      this.printDialogOpen = true;
    });
  }

  /**
   * For the Print button. False if the list file does not hold what the window
   * shows: then nothing may be printed, and a message says why.
   */
  async listUnchanged(): Promise<boolean> {
    if (!editor.label.list) return true;
    const found = await this.#readForPrint();
    if (found === 'new') this.error = texts.list.changed;
    return found === 'same';
  }

  /** Asks for a picture file and gives it to `use`. A broken file is an error. */
  pickPicture(use: (picture: Picture) => void) {
    return this.run(async () => {
      const path = await open({
        filters: [{ name: texts.files.pictures, extensions: ['png', 'jpg', 'jpeg'] }],
      });
      if (path) use(await readPicture(path));
    });
  }

  /** Asks before the window closes. Returns how to stop asking. */
  watchClose() {
    return getCurrentWindow().onCloseRequested(async (event) => {
      let mayClose = false;
      await this.run(async () => {
        mayClose = await this.#mayDropAll();
      });
      if (!mayClose) event.preventDefault();
    });
  }

  /**
   * Reads the list file again before a print. 'new': it has changed, and the
   * window shows the new values now. 'refused': a message says what is wrong.
   */
  async #readForPrint(): Promise<'same' | 'new' | 'refused'> {
    const { file, sheet } = editor.label.list!;
    let read;
    try {
      read = await readList(file, sheet);
    } catch (message) {
      this.error = texts.list.unreadable(file, String(message));
      return 'refused';
    }
    if (!editor.changedOnDisk(read)) return 'same';
    if (editor.listUnsaved) {
      this.error = texts.list.changedUnsaved;
      return 'refused';
    }
    editor.readAgain(read);
    list.ticked.clear();
    return 'new';
  }

  /** Saves to `path`, or asks for one. False if the user cancels that. */
  async #saveTo(path: string | undefined): Promise<boolean> {
    path ??=
      (await save({
        defaultPath: editor.path ?? texts.files.newName,
        filters: labelFiles(),
      })) ?? undefined;
    if (!path) return false;
    await editor.save(path);
    return true;
  }

  /** Saves the list in place, or as a new CSV file. False if the user cancels. */
  async #writeList(): Promise<boolean> {
    let { file } = editor.label.list!;
    const ending = file.split('.').pop()!.toLowerCase();
    if (!CSV_ENDINGS.includes(ending)) {
      const chosen = await save({
        defaultPath: file.replace(/\.\w+$/, '.csv'),
        filters: [{ name: texts.files.lists, extensions: ['csv'] }],
      });
      if (!chosen) return false;
      file = chosen;
    }
    const rows = editor.table.rows.length;
    await editor.writeList(file);
    // Empty rows are gone, so the ticked row numbers have moved.
    if (editor.table.rows.length !== rows) list.ticked.clear();
    return true;
  }

  #ask(question: string): Promise<Answer> {
    this.question = question;
    return new Promise<Answer>((resolve) => {
      this.answer = (answer) => {
        this.answer = undefined;
        resolve(answer);
      };
    });
  }

  /** True when the list has no unsaved changes, or the user has saved or given them up. */
  async #mayDropList(): Promise<boolean> {
    if (!editor.listUnsaved) return true;
    const answer = await this.#ask(texts.unsaved.listBody);
    if (answer === 'save') return this.#writeList();
    return answer === 'discard';
  }

  /** The same for the label together with its list. */
  async #mayDropAll(): Promise<boolean> {
    const { unsaved, listUnsaved } = editor;
    if (!unsaved && !listUnsaved) return true;
    const { body, listBody, bothBody } = texts.unsaved;
    const answer = await this.#ask(unsaved && listUnsaved ? bothBody : unsaved ? body : listBody);
    if (answer !== 'save') return answer === 'discard';
    // The list first: if it gets a new name, the label has to remember that.
    if (listUnsaved && !(await this.#writeList())) return false;
    return !editor.unsaved || this.#saveTo(editor.path);
  }
}

export const files = new Files();
