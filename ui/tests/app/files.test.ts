// New, open, save, the question about unsaved changes and closing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { App, ROOT, sleep, waitFor } from './driver';
import { add, button, DIALOG, dialogGone, icon, saveAs, setNumber, texts } from './ui';

const { files, settings, topBar, unsaved } = texts;
const EXAMPLE = join(ROOT, 'examples/test-label.json');

let app: App;
beforeEach(async () => {
  app = await App.start();
});
afterEach(() => app.close());

const file = (name: string) => join(app.folder, name);
const objects = () => app.count('[data-object]');
const marked = async () => (await app.count(`[title="${topBar.unsaved}"]`)) === 1;
const saved = (name: string) => JSON.parse(readFileSync(file(name), 'utf8')).objects.length;
const asked = async () => (await app.dialogsAsked()).length;

async function open(path: string) {
  await app.answerDialog('open', path);
  await app.click(icon(topBar.open));
}

test('save, save again without a question, save as, and open', async () => {
  await app.see(topBar.untitled);
  expect(await marked()).toBe(false);
  await add(app, 'qr');
  expect(await marked()).toBe(true);

  await app.answerDialog('save', file('one.json'));
  await app.click(icon(topBar.save));
  await app.see('one.json');
  await waitFor(async () => !(await marked()), 'saved');
  expect(saved('one.json')).toBe(1);

  await add(app, 'line');
  await app.click(icon(topBar.save));
  await waitFor(async () => !(await marked()), 'saved');
  expect([saved('one.json'), await asked()]).toEqual([2, 1]);

  await saveAs(app, file('two.json'));
  expect((await app.dialogsAsked())[1].args.options.defaultPath).toBe(file('one.json'));
  expect(saved('two.json')).toBe(2);

  await app.click(icon(topBar.new));
  await app.see(topBar.untitled);
  expect(await objects()).toBe(0);
  await open(file('two.json'));
  await app.see('two.json');
  expect(await objects()).toBe(2);
  expect(await marked()).toBe(false);
});

test('a number still being typed is saved', async () => {
  await add(app, 'qr');
  await app.fill('aside input', 'typed');
  await app.answerDialog('save', file('typed.json'));
  await app.click(icon(topBar.save));
  await app.see('typed.json');
  expect(JSON.parse(readFileSync(file('typed.json'), 'utf8')).objects[0].data).toBe('typed');
});

test('the old example opens and draws', async () => {
  await open(EXAMPLE);
  await app.see('test-label.json');
  expect(await objects()).toBe(5);
  await sleep(500);
  expect(await app.text()).not.toContain('This ');
});

test('a file that cannot be opened shows why and keeps the label', async () => {
  writeFileSync(file('broken.json'), 'not a label');
  await add(app, 'qr');
  await saveAs(app, file('good.json'));
  await open(file('broken.json'));
  await app.see(files.problem);
  await app.see('not valid');
  await app.click(button(files.ok));
  await dialogGone(app);
  await app.see('good.json');
  expect(await objects()).toBe(1);
});

describe('the question about unsaved changes', () => {
  test.each([
    ['New', () => app.click(icon(topBar.new))],
    ['Open', () => open(EXAMPLE)],
  ])('%s: Cancel and Escape keep the label', async (_name, act) => {
    await add(app, 'qr');
    await act();
    await app.see(unsaved.title);
    await app.click(button(unsaved.cancel));
    await dialogGone(app);
    await app.click(icon(topBar.new));
    await app.see(unsaved.title);
    await app.press('\uE00C');
    await dialogGone(app);
    expect([await objects(), await marked()]).toEqual([1, true]);
  });

  test("Don't save gives the changes up", async () => {
    await add(app, 'qr');
    await open(EXAMPLE);
    await app.click(button(unsaved.discard));
    await app.see('test-label.json');
    expect(await objects()).toBe(5);
    expect(await marked()).toBe(false);
  });

  test('Save saves first', async () => {
    await add(app, 'qr');
    await app.click(icon(topBar.new));
    await app.answerDialog('save', file('first.json'));
    await app.click(button(unsaved.save));
    await dialogGone(app);
    // The new label comes after the save has ended.
    await waitFor(async () => (await objects()) === 0, 'the new label');
    await app.see(topBar.untitled);
    expect(saved('first.json')).toBe(1);
  });

  test('Save, then Cancel in the file window, closes nothing', async () => {
    await add(app, 'qr');
    await app.click(icon(topBar.new));
    await app.answerDialog('save', null);
    await app.click(button(unsaved.save));
    await waitFor(async () => (await asked()) === 1, 'the file window');
    await sleep(300);
    expect([await objects(), await marked(), await app.count(DIALOG)]).toEqual([1, true, 0]);
  });

  test('a failed save closes nothing and shows why', async () => {
    await add(app, 'qr');
    await app.click(icon(topBar.new));
    await app.answerDialog('save', '/no-such-folder/a.json');
    await app.click(button(unsaved.save));
    await app.see('Could not save /no-such-folder/a.json');
    await app.click(button(files.ok));
    await dialogGone(app);
    expect([await objects(), await marked()]).toEqual([1, true]);
  });

  test('is not asked after undo back to the saved label', async () => {
    await add(app, 'qr');
    await saveAs(app, file('same.json'));
    await setNumber(app, settings.x, '3');
    expect(await marked()).toBe(true);
    await app.click(icon(topBar.undo));
    expect(await marked()).toBe(false);
    await app.click(icon(topBar.new));
    await app.see(topBar.untitled);
    expect(await app.count(DIALOG)).toBe(0);
  });
});

describe('closing the window', () => {
  // A hidden screen has no close button, so this sends what the system sends.
  const close = () =>
    app.run(() => {
      const tauri = (window as any).__TAURI_INTERNALS__;
      setTimeout(() =>
        tauri.invoke('plugin:event|emit_to', {
          target: { kind: 'AnyLabel', label: 'main' },
          event: 'tauri://close-requested',
        }),
      );
    });
  const closed = () =>
    waitFor(
      () =>
        app.text().then(
          () => false,
          () => true,
        ),
      'the window to close',
    );

  test('with no changes it just closes', async () => {
    await close();
    await closed();
  });

  test('with changes it asks, and Cancel keeps the window', async () => {
    await add(app, 'qr');
    await close();
    await app.see(unsaved.title);
    await app.click(button(unsaved.cancel));
    await dialogGone(app);
    await sleep(500);
    expect(await objects()).toBe(1);
    await close();
    // The window can be gone before the click is answered.
    await app.click(button(unsaved.discard)).catch(() => {});
    await closed();
  });

  test('Save saves and closes', async () => {
    await add(app, 'qr');
    await close();
    await app.answerDialog('save', file('closing.json'));
    await app.click(button(unsaved.save)).catch(() => {});
    await closed();
    expect(saved('closing.json')).toBe(1);
  });

  test('a failed save keeps the window open', async () => {
    mkdirSync(file('taken.json'));
    await add(app, 'qr');
    await close();
    await app.answerDialog('save', file('taken.json'));
    await app.click(button(unsaved.save));
    await app.see('Could not save');
    await sleep(500);
    expect([await objects(), existsSync(file('taken.json'))]).toEqual([1, true]);
  });
});
