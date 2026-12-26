// Changing things in the settings on the right, and undo.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { App, Key, sleep, waitFor } from './driver';
import { add, button, field, icon, LOCK, newLabel, number, object, saveAs, setNumber, texts } from './ui';

const { settings, topBar } = texts;

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());
beforeEach(() => newLabel(app));

const undo = () => app.click(icon(topBar.undo));
const redo = () => app.click(icon(topBar.redo));
const objects = () => app.count('[data-object]');
/** Where the selected object is, as the fields show it. */
const box = async () => [
  await number(app, settings.x),
  await number(app, settings.y),
  await number(app, settings.width),
  await number(app, settings.height),
];
const labelSize = async () => [
  await number(app, settings.width),
  await number(app, settings.height),
  await number(app, settings.gap),
];

describe('number fields', () => {
  test('a number counts on Enter or when the field is left, not on every key', async () => {
    await add(app, 'rectangle');
    const [x, y] = await box();
    const before = await app.rect(object('rectangle'));
    await app.fill(field(settings.x), '10');
    await sleep(200);
    expect(await app.rect(object('rectangle'))).toEqual(before);
    await app.press(Key.Enter);
    expect((await app.rect(object('rectangle'))).x).toBeLessThan(before.x);

    await app.fill(field(settings.y), '7');
    await app.press(Key.Tab);
    expect(await box()).toEqual([10, 7, 30, 15]);
    await undo();
    expect(await box()).toEqual([10, y, 30, 15]);
    await undo();
    expect(await box()).toEqual([x, y, 30, 15]);
  });

  test('a number counts when the user clicks elsewhere', async () => {
    await add(app, 'rectangle');
    const main = await app.rect('main');
    for (const [value, elsewhere] of [
      ['11', () => app.click(field(settings.y))],
      ['12', () => app.clickAt({ x: main.x + 10, y: main.y + 10 })],
    ] as const) {
      await app.clickAt(await app.center(object('rectangle')));
      await app.fill(field(settings.x), value);
      await elsewhere();
      await app.clickAt(await app.center(object('rectangle')));
      expect(await number(app, settings.x)).toBe(Number(value));
    }
  });

  test('a wrong number is corrected and Persian digits count', async () => {
    await add(app, 'rectangle');
    await setNumber(app, settings.x, '500');
    await setNumber(app, settings.y, '-5');
    expect(await box()).toEqual([70, 0, 30, 15]);
    await setNumber(app, settings.width, '0');
    await setNumber(app, settings.height, '9999');
    expect(await box()).toEqual([70, 0, 1, 60]);
    for (const nonsense of ['abc', '', '1e3', '--2']) {
      await setNumber(app, settings.width, nonsense);
      expect(await number(app, settings.width), nonsense).toBe(1);
    }
    await setNumber(app, settings.width, '۱۲٫۵');
    expect(await number(app, settings.width)).toBe(12.5);
    await setNumber(app, settings.width, '2,5');
    expect(await number(app, settings.width)).toBe(2.5);
  });

  test('with the lock, width and height follow each other, and the file remembers it', async () => {
    await add(app, 'rectangle');
    await app.click(LOCK);
    await setNumber(app, settings.width, '40');
    expect((await box()).slice(2)).toEqual([40, 20]);
    await setNumber(app, settings.height, '10');
    expect((await box()).slice(2)).toEqual([20, 10]);
    await undo();
    expect((await box()).slice(2)).toEqual([40, 20]);
    expect((await saveToFile()).objects[0]).toMatchObject({ lock_aspect: true });

    await app.click(LOCK);
    await setNumber(app, settings.width, '50');
    expect((await box()).slice(2)).toEqual([50, 20]);
    expect((await saveToFile()).objects[0]).not.toHaveProperty('lock_aspect');
  });

  test('a smaller label moves objects in and makes big ones smaller, as one step', async () => {
    await add(app, 'rectangle');
    await setNumber(app, settings.x, '60');
    await app.clickAt({ x: (await app.rect('main')).x + 10, y: (await app.rect('main')).y + 10 });
    await setNumber(app, settings.width, '20');
    expect(await labelSize()).toEqual([20, 60, 2]);
    await app.clickAt(await app.center(object('rectangle')));
    expect(await box()).toEqual([0, 22.5, 20, 15]);
    await undo();
    expect(await box()).toEqual([60, 22.5, 30, 15]);
  });

  test('the label stays printable', async () => {
    await setNumber(app, settings.width, '500');
    await setNumber(app, settings.height, '0');
    await setNumber(app, settings.gap, '-3');
    expect(await labelSize()).toEqual([108, 1, 0]);
  });
});

describe('text fields', () => {
  test('a new text has its words selected; one stay in the field is one step', async () => {
    await add(app, 'text');
    await waitFor(() => app.run(() => document.activeElement?.tagName === 'TEXTAREA'), 'focus');
    // Typing replaces the selected words.
    await app.type('textarea', 'سلام دنیا');
    expect(await app.value('textarea')).toBe('سلام دنیا');
    await undo();
    expect(await app.value('textarea')).toBe(texts.newText);
    expect(await objects()).toBe(1);
    await redo();
    expect(await app.value('textarea')).toBe('سلام دنیا');
    await undo();
    await undo();
    expect(await objects()).toBe(0);
  });

  test('a second new text gets the typing, and a double click selects the words', async () => {
    await add(app, 'text');
    await app.type('textarea', 'first');
    await add(app, 'text');
    await waitFor(() => app.run(() => document.activeElement?.tagName === 'TEXTAREA'), 'focus');
    await app.type('textarea', 'second');
    expect(await app.value('textarea')).toBe('second');
    await setNumber(app, settings.y, '2');
    await app.clickAt(await app.center('[data-object="text"][aria-pressed="false"]'));
    expect(await app.value('textarea')).toBe('first');

    await app.clickAt(await app.center('[data-object="text"][aria-pressed="true"]'), 2);
    await waitFor(() => app.run(() => document.activeElement?.tagName === 'TEXTAREA'), 'focus');
    await app.type('textarea', 'changed');
    expect(await app.value('textarea')).toBe('changed');
  });

  test.each(['code128', 'qr', 'ean13'] as const)(
    'typing the data of a %s is one step',
    async (type) => {
      await add(app, type);
      const before = await app.value(field(settings.data));
      await app.fill(field(settings.data), '4006381333931');
      await app.press(Key.Tab);
      await undo();
      expect(await app.value(field(settings.data))).toBe(before);
      await undo();
      expect(await objects()).toBe(0);
    },
  );
});

describe('the buttons of the settings, with the cursor still in the text', () => {
  async function typedText() {
    await add(app, 'text');
    await waitFor(() => app.run(() => document.activeElement?.tagName === 'TEXTAREA'), 'focus');
    await app.type('textarea', 'typed');
  }
  const dragText = async () => {
    const from = await app.center('[data-object="text"][aria-pressed="true"]');
    await app.drag(from, { x: from.x + 100, y: from.y + 80 });
  };
  const place = () => app.rect('[data-object="text"][aria-pressed="true"]');

  test('duplicate, drag and undo are each their own step', async () => {
    await typedText();
    await app.click(icon(settings.duplicate));
    expect(await objects()).toBe(2);
    const copy = await place();
    await dragText();
    expect((await place()).x).toBeGreaterThan(copy.x + 50);
    await undo();
    expect(await place()).toEqual(copy);
    await undo();
    expect(await objects()).toBe(1);
    // Still the typed words: the typing is a step before the copy.
    await app.clickAt(await app.center(object('text')));
    expect(await app.value('textarea')).toBe('typed');
    await undo();
    expect(await app.value('textarea')).toBe(texts.newText);
  });

  test('delete and undo bring the typed text back', async () => {
    await typedText();
    await app.click(icon(settings.delete));
    expect(await objects()).toBe(0);
    await undo();
    await app.clickAt(await app.center(object('text')));
    expect(await app.value('textarea')).toBe('typed');
    const before = await place();
    await dragText();
    await undo();
    expect(await place()).toEqual(before);
    await undo();
    expect(await app.value('textarea')).toBe(texts.newText);
  });
});

describe('the buttons of the settings', () => {
  test('rotate, duplicate and delete, and undo of each', async () => {
    await add(app, 'rectangle');
    await app.click(icon(settings.rotate));
    expect(await box()).toEqual([42.5, 15, 15, 30]);
    await app.click(icon(settings.duplicate));
    expect(await objects()).toBe(2);
    expect(await box()).toEqual([44.5, 17, 15, 30]);
    await app.click(icon(settings.delete));
    expect(await objects()).toBe(1);
    await undo();
    expect(await objects()).toBe(2);
    await undo();
    expect(await objects()).toBe(1);
    await undo();
    await app.clickAt(await app.center(object('rectangle')));
    expect(await box()).toEqual([35, 22.5, 30, 15]);
  });

  async function rectangle(x: string, y: string, width: string, height: string) {
    await add(app, 'rectangle');
    await setNumber(app, settings.width, width);
    await setNumber(app, settings.height, height);
    await setNumber(app, settings.x, x);
    await setNumber(app, settings.y, y);
  }

  test('four turns of one object bring it back exactly', async () => {
    await rectangle('10.1', '20.3', '33.3', '12.2');
    for (let turn = 0; turn < 4; turn++) await app.click(icon(settings.rotate));
    expect(await box()).toEqual([10.1, 20.3, 33.3, 12.2]);
  });

  test.each([
    ['at the edge', ['0', '0', '40', '10'], [15, 0, 10, 40]],
    ['wider than the label is high', ['20', '50', '80', '10'], [55, 0, 10, 60]],
  ])('an object %s stays on the label when turned', async (_what, [x, y, w, h], turned) => {
    await rectangle(x, y, w, h);
    await app.click(icon(settings.rotate));
    expect(await box()).toEqual(turned);
  });

  test('align one object to the label', async () => {
    await add(app, 'rectangle');
    for (const [button, x, y] of [
      [settings.alignStart, 0, 22.5],
      [settings.alignTop, 0, 0],
      [settings.alignEnd, 70, 0],
      [settings.alignBottom, 70, 45],
      [settings.alignCentre, 35, 45],
      [settings.alignMiddle, 35, 22.5],
    ] as const) {
      await app.click(icon(button));
      expect((await box()).slice(0, 2), button).toEqual([x, y]);
    }
  });

  test('several objects are aligned and deleted together and cannot be rotated', async () => {
    await add(app, 'rectangle');
    await setNumber(app, settings.x, '5');
    await setNumber(app, settings.y, '5');
    await add(app, 'qr');
    await app.clickAt(await app.center(object('rectangle')), 1, Key.Shift);
    await app.see(settings.several(2));
    expect(await app.run((css: string) => document.querySelector<HTMLButtonElement>(css)!.disabled, icon(settings.rotate))).toBe(true);
    await app.click(icon(settings.alignStart));
    const [a, b] = [await app.rect(object('rectangle')), await app.rect(object('qr'))];
    expect(a.x).toBeCloseTo(b.x, 0);
    await app.click(icon(settings.delete));
    expect(await objects()).toBe(0);
    await undo();
    expect(await objects()).toBe(2);
  });
});

test('every setting of a text reaches the label file', async () => {
  await add(app, 'text');
  await app.press(Key.Tab);
  await app.click(icon(settings.font));
  await app.type(`input${icon(settings.font)}`, 'Dastkhat Bar');
  await app.click('[role="option"][data-value="Dastkhat Bar"]');
  await setNumber(app, settings.size, '20');
  await app.click(button(settings.bold));
  await app.click(icon(settings.right));
  await app.click(icon(settings.top));
  const saved = await saveToFile();
  expect(saved.objects[0]).toMatchObject({
    font: 'Dastkhat Bar',
    size_pt: 20,
    weight: 700,
    align: 'right',
    vertical_align: 'top',
  });
  await app.click(button(settings.automatic));
  await app.click(icon(topBar.save));
  await waitFor(async () => (await app.count(`[title="${topBar.unsaved}"]`)) === 0, 'saved');
  expect((await saveToFile()).objects[0]).not.toHaveProperty('align');
});

test('switches and choices of the other objects reach the label file', async () => {
  await add(app, 'ellipse');
  await app.click('[role="switch"]');
  await setNumber(app, settings.line, '2');
  await add(app, 'rectangle');
  await setNumber(app, settings.corner, '3');
  await add(app, 'ean13');
  await app.click('[role="switch"]');
  const [ellipse, rectangle, ean13] = (await saveToFile()).objects;
  expect(ellipse).toMatchObject({ filled: true, line_mm: 2 });
  expect(rectangle).toMatchObject({ filled: false, corner_mm: 3 });
  expect(ean13).toMatchObject({ show_text: false });
});

async function saveToFile() {
  const path = `${app.folder}/settings-${Math.random().toString(36).slice(2)}.json`;
  await saveAs(app, path);
  return JSON.parse(readFileSync(path, 'utf8'));
}
