// The keys of the window, and the zoom.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { App, Key, sleep, waitFor, type Point } from './driver';
import { add, DIALOG, field, icon, newLabel, number, saveAs, setNumber, texts } from './ui';

const { settings, topBar } = texts;

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());
beforeEach(() => newLabel(app));

const OBJECTS = '[data-label] [data-object]';
const count = () => app.count(OBJECTS);
const selected = () => app.count('[data-label] [aria-pressed="true"]');
const zoom = () => app.run(() => parseFloat(document.querySelector<HTMLElement>('[data-label]')!.style.width));

/** Takes the cursor out of any field; the selection stays. */
const blur = () => app.run(() => (document.activeElement as HTMLElement | null)?.blur());

const position = async () => [await number(app, settings.x), await number(app, settings.y)];

/** A rectangle at 10, 10 with the cursor in no field. */
async function rectangle() {
  await add(app, 'rectangle');
  await setNumber(app, settings.x, '10');
  await setNumber(app, settings.y, '10');
  await blur();
}

describe('on the objects', () => {
  test('arrows move by 0.5 mm, with Shift by 5 mm, and stop at the edge', async () => {
    await rectangle();
    await app.press(Key.Right);
    await app.press(Key.Down);
    await app.press(Key.Down);
    expect(await position()).toEqual([10.5, 11]);
    await app.press(Key.Shift, Key.Right);
    await app.press(Key.Shift, Key.Down);
    await app.press(Key.Left);
    await app.press(Key.Up);
    expect(await position()).toEqual([15, 15.5]);
    for (let i = 0; i < 4; i++) await app.press(Key.Shift, Key.Left);
    expect(await position()).toEqual([0, 15.5]);
  });

  test.each([
    ['Delete', Key.Delete],
    ['Backspace', Key.Backspace],
  ])('%s removes the selected objects, and undo brings them back', async (_name, key) => {
    await rectangle();
    await add(app, 'qr');
    await app.press(Key.Ctrl, 'a');
    await app.press(key);
    expect(await count()).toBe(0);
    await app.press(Key.Ctrl, 'z');
    expect(await count()).toBe(2);
  });

  test('Ctrl+D duplicates, Ctrl+A selects all and Escape none', async () => {
    await rectangle();
    await app.press(Key.Ctrl, 'd');
    expect([await count(), await selected()]).toEqual([2, 1]);
    expect(await position()).toEqual([12, 12]);
    await app.press(Key.Ctrl, 'a');
    expect(await selected()).toBe(2);
    await app.press(Key.Escape);
    expect(await selected()).toBe(0);
    // Without a selection these do nothing.
    await app.press(Key.Delete);
    await app.press(Key.Ctrl, 'd');
    await app.press(Key.Right);
    expect(await count()).toBe(2);
  });

  test('Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo', async () => {
    await rectangle();
    await app.press(Key.Right);
    await app.press(Key.Ctrl, 'z');
    expect(await position()).toEqual([10, 10]);
    await app.press(Key.Ctrl, Key.Shift, 'Z');
    expect(await position()).toEqual([10.5, 10]);
    await app.press(Key.Ctrl, 'z');
    await app.press(Key.Ctrl, 'y');
    expect(await position()).toEqual([10.5, 10]);
  });

  test('everything can be undone and redone, step by step', async () => {
    const picture = () => app.run(() =>
      [...document.querySelectorAll<HTMLElement>('[data-label] [data-object]')].map((element) => [
        element.dataset.object,
        element.style.translate,
        element.style.width,
        element.style.height,
      ]));
    const states = [await picture()];
    const step = async (action: () => Promise<unknown>) => {
      await action();
      await sleep(50);
      states.push(await picture());
      await blur();
    };
    await step(() => add(app, 'text'));
    await step(() => add(app, 'code128'));
    await step(() => app.press(Key.Shift, Key.Up));
    // Each press of an arrow is its own step.
    await step(() => app.press(Key.Left));
    await step(() => app.press(Key.Left));
    await step(() => app.press(Key.Ctrl, 'd'));
    await step(() => app.click(icon(settings.rotate)));
    await step(() => setNumber(app, settings.width, '33'));
    await step(async () => {
      await app.press(Key.Ctrl, 'a');
      await app.click(icon(settings.alignStart));
    });
    await step(() => app.press(Key.Delete));

    for (let i = states.length - 2; i >= 0; i--) {
      await app.press(Key.Ctrl, 'z');
      await sleep(50);
      expect(await picture(), `after undo to step ${i}`).toEqual(states[i]);
    }
    await app.press(Key.Ctrl, 'z');
    for (let i = 1; i < states.length; i++) {
      await app.press(Key.Ctrl, 'y');
      await sleep(50);
      expect(await picture(), `after redo to step ${i}`).toEqual(states[i]);
    }
  });

  test('in a field, the keys belong to the field', async () => {
    await add(app, 'text');
    // The cursor is in the text field, with the text selected.
    const text = () => app.value(field(settings.text));
    await app.type(field(settings.text), 'abc');
    await app.press(Key.Left);
    await app.press(Key.Backspace);
    expect(await text()).toBe('ac');
    await app.press(Key.Ctrl, 'a');
    await app.press(Key.Delete);
    expect(await text()).toBe('');
    await app.press(Key.Ctrl, 'd');
    await app.press(Key.Escape);
    // Undo and redo of the label would remove the new text object.
    await app.press(Key.Ctrl, 'z');
    await app.press(Key.Ctrl, 'y');
    await app.press(Key.Up);
    expect([await count(), await selected()]).toEqual([1, 1]);
    expect(await position()).toEqual([30, 25]);
  });

  test('the shortcuts work with a Persian keyboard layout', async () => {
    // WebDriver cannot switch layouts, so the page makes the events.
    const persian = (key: string, code: string, shiftKey = false) =>
      app.run(
        (key: string, code: string, shiftKey: boolean) => {
          const keys = { key, code, shiftKey, ctrlKey: true, bubbles: true, cancelable: true };
          document.body.dispatchEvent(new KeyboardEvent('keydown', keys));
        },
        key,
        code,
        shiftKey,
      );
    await rectangle();
    await persian('ی', 'KeyD');
    expect(await count()).toBe(2);
    await persian('ش', 'KeyA');
    expect(await selected()).toBe(2);
    await persian('ظ', 'KeyZ');
    expect(await count()).toBe(1);
    await persian('ة', 'KeyZ', true);
    expect(await count()).toBe(2);
    await persian('ظ', 'KeyZ');
    await persian('غ', 'KeyY');
    expect(await count()).toBe(2);

    const path = join(app.folder, 'persian.json');
    await app.answerDialog('save', path);
    await persian('س', 'KeyS');
    await waitFor(async () => existsSync(path), 'the file');
    // Until the save has ended, the window takes no other file action.
    await app.see('persian.json');
    await persian('د', 'KeyN');
    await waitFor(async () => (await count()) === 0, 'an empty label');
    await app.answerDialog('open', path);
    await persian('خ', 'KeyO');
    await waitFor(async () => (await count()) === 2, 'the file to open');

    const fit = await zoom();
    await app.press(Key.Ctrl, '+');
    await persian('۰', 'Digit0');
    expect(await zoom()).toBe(fit);
    await persian('ح', 'KeyP');
    await waitFor(async () => (await app.count(DIALOG)) === 1, 'the print dialog');
    await app.press(Key.Escape);
  });

  test('Enter leaves a number field, so an arrow then moves the object', async () => {
    await add(app, 'rectangle');
    await setNumber(app, settings.x, '10');
    await app.press(Key.Right);
    expect((await position())[0]).toBe(10.5);
  });

  test('choosing a font leaves the list, so Ctrl+Z then undoes the font', async () => {
    await add(app, 'text');
    await blur();
    const font = () => app.value(`input${icon(settings.font)}`);
    const pickOtherThan = async (present: string) => {
      await app.click(`input${icon(settings.font)}`);
      await app.click(`//*[@role="option"][normalize-space()!="${present}"]`);
      await waitFor(async () => (await font()) !== present, 'the other font');
      expect(await app.count('[role="option"]')).toBe(0);
      return font();
    };
    const before = await font();
    const chosen = await pickOtherThan(before);
    await app.press(Key.Ctrl, 'z');
    expect([await font(), await count()]).toEqual([before, 1]);
    await app.press(Key.Ctrl, 'y');
    expect(await font()).toBe(chosen);
    // A second pick works too, and is a step of its own.
    await pickOtherThan(chosen);
    await app.press(Key.Ctrl, 'z');
    expect(await font()).toBe(chosen);
    // Picking the present font once more leaves the list as well.
    const [x, y] = await position();
    await app.click(`input${icon(settings.font)}`);
    await app.click(`//*[@role="option"][normalize-space()="${chosen}"]`);
    await app.press(Key.Right);
    expect([await font(), await position()]).toEqual([chosen, [x + 0.5, y]]);

    // A search is gone when the list is opened again, after any choice from it.
    const input = `input${icon(settings.font)}`;
    const options = () => app.count('[role="option"]');
    await app.click(input);
    const all = await options();
    await app.press(Key.Escape);
    // First another font than the present one, then the present one once more.
    for (const name of [before, before]) {
      await app.click(input);
      await app.type(input, name);
      expect(await options()).toBeLessThan(all);
      await app.click(`//*[@role="option"][normalize-space()="${name}"]`);
      await app.click(input);
      expect([await app.value(input), await options()]).toEqual(['', all]);
      await app.press(Key.Escape);
    }
  });

  test('keys do nothing to the label while a dialog is open', async () => {
    await rectangle();
    await app.press(Key.Ctrl, 'p');
    await waitFor(async () => (await app.count(DIALOG)) === 1, 'the print dialog');
    await app.press(Key.Delete);
    await app.press(Key.Ctrl, 'd');
    await app.press(Key.Ctrl, 'z');
    await app.press(Key.Escape);
    await waitFor(async () => (await app.count(DIALOG)) === 0, 'the dialog to close');
    expect([await count(), await selected()]).toEqual([1, 1]);
    expect(await position()).toEqual([10, 10]);
  });
});

describe('file, print and zoom, also from a field', () => {
  test('Ctrl+S, Ctrl+Shift+S, Ctrl+O and Ctrl+N', async () => {
    const [first, second] = ['keys.json', 'keys-as.json'].map((name) => join(app.folder, name));
    const saved = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
    await add(app, 'text');
    await app.type(field(settings.text), 'typed');
    await app.answerDialog('save', first);
    await app.press(Key.Ctrl, 's');
    await waitFor(async () => existsSync(first), 'the file');
    expect(saved(first).objects[0].text).toBe('typed');

    await app.answerDialog('save', second);
    await app.press(Key.Ctrl, Key.Shift, 'S');
    await waitFor(async () => existsSync(second), 'the second file');

    await app.press(Key.Ctrl, 'n');
    await waitFor(async () => (await count()) === 0, 'an empty label');
    await app.answerDialog('open', first);
    await app.press(Key.Ctrl, 'o');
    await waitFor(async () => (await count()) === 1, 'the file to open');
  });

  test('Ctrl+P opens the print dialog from a field', async () => {
    await add(app, 'text');
    await app.press(Key.Ctrl, 'p');
    await waitFor(async () => (await app.count(DIALOG)) === 1, 'the print dialog');
    await app.press(Key.Escape);
  });

  test('Ctrl+plus, Ctrl+minus and Ctrl+0 zoom, also from a field', async () => {
    await add(app, 'text');
    const fit = await zoom();
    await app.press(Key.Ctrl, '+');
    expect((await zoom()) / fit).toBeCloseTo(1.25, 1);
    await app.press(Key.Ctrl, '=');
    expect((await zoom()) / fit).toBeCloseTo(1.5625, 1);
    await app.press(Key.Ctrl, '-');
    expect((await zoom()) / fit).toBeCloseTo(1.25, 1);
    await app.press(Key.Ctrl, '0');
    expect(await zoom()).toBe(fit);
  });

  test('Ctrl+wheel zooms towards the pointer; the wheel alone does not', async () => {
    const label = () => app.rect('[data-label]');
    const before = await label();
    // A point near a corner of the label.
    const at: Point = { x: Math.round(before.x + before.width * 0.8), y: Math.round(before.y + before.height * 0.7) };
    await app.wheel(at, -300);
    await sleep(100);
    expect((await label()).width).toBe(before.width);
    // The label gets bigger than the canvas, which then scrolls.
    for (let i = 0; i < 2; i++) expect(await app.ctrlWheel(at, -300)).toBe(true);
    await sleep(100);
    const after = await label();
    const factor = after.width / before.width;
    expect(factor).toBeGreaterThan(2);
    // The point under the pointer has not moved.
    expect(Math.abs(after.x + (at.x - before.x) * factor - at.x)).toBeLessThan(3);
    expect(Math.abs(after.y + (at.y - before.y) * factor - at.y)).toBeLessThan(3);
    for (let i = 0; i < 2; i++) await app.ctrlWheel(at, 300);
    await sleep(100);
    expect((await label()).width).toBeCloseTo(before.width, 0);
  });
});
