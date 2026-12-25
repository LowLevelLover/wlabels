// New, open, save, print and the question about unsaved changes.

import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readPicture, type Picture } from './backend';
import { editor } from './editor.svelte';
import { texts } from './texts';

export type Answer = 'save' | 'discard' | 'cancel';

/** A field that is being typed in takes its value, and its undo step ends. */
export function leaveField() {
  (document.activeElement as HTMLElement | null)?.blur();
}

const labelFiles = () => [{ name: texts.files.labelFiles, extensions: ['json'] }];

class Files {
  /** A file action or a print is running. Then no other one starts. */
  busy = $state(false);
  /** A message for the user, shown until it is closed. */
  error = $state<string>();
  printDialogOpen = $state(false);
  /** Set while the question about unsaved changes is open. */
  answer = $state<(answer: Answer) => void>();

  get dialogOpen(): boolean {
    return this.printDialogOpen || this.answer !== undefined || this.error !== undefined;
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
      if (await this.#mayDropLabel()) editor.newLabel();
    });
  }

  openLabel() {
    return this.run(async () => {
      if (!(await this.#mayDropLabel())) return;
      const path = await open({ filters: labelFiles() });
      if (path) await editor.open(path);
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

  askPrint() {
    if (this.busy) return;
    leaveField();
    this.printDialogOpen = true;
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
        mayClose = await this.#mayDropLabel();
      });
      if (!mayClose) event.preventDefault();
    });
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

  /** True when nothing is unsaved, or the user has saved it or given it up. */
  async #mayDropLabel(): Promise<boolean> {
    if (!editor.unsaved) return true;
    const answer = await new Promise<Answer>((resolve) => (this.answer = resolve));
    this.answer = undefined;
    if (answer === 'save') return this.#saveTo(editor.path);
    return answer === 'discard';
  }
}

export const files = new Files();
