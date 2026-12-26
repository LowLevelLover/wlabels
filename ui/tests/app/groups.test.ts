// Groups with the mouse, the buttons and the keys.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { ObjectType } from '../../src/lib/label';
import { App, Key, sleep, waitFor, type Point } from './driver';
import { add, icon, newLabel, number, object, saveAs, setNumber, texts } from './ui';

const { settings, topBar } = texts;

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());

const FRAME = '[data-group]';
const selected = () => app.count('[data-label] [aria-pressed="true"]');
const isDisabled = (name: string) =>
  app.run((css: string) => document.querySelector<HTMLButtonElement>(css)!.disabled, icon(name));

/** The point of the screen that is at these millimetres of the label. */
async function at(x: number, y: number): Promise<Point> {
  const { x: left, y: top } = await app.rect('[data-label]');
  const width = await app.run(() =>
    parseFloat(document.querySelector<HTMLElement>('[data-label]')!.style.width),
  );
  return { x: left + (x * width) / 100, y: top + (y * width) / 100 };
}

async function place(type: ObjectType, x: number, y: number) {
  await add(app, type);
  await setNumber(app, settings.width, '10');
  await setNumber(app, settings.height, '10');
  await setNumber(app, settings.x, `${x}`);
  await setNumber(app, settings.y, `${y}`);
}

const RECTANGLE = [15, 15] as const;
const TEXT = [35, 25] as const;
const QR = [75, 45] as const;
const click = async (place: readonly [number, number], ...held: string[]) =>
  app.clickAt(await at(...place), 1, ...held);
const position = async () => [await number(app, settings.x), await number(app, settings.y)];

// A rectangle and a text in one group, and a QR code. Nothing is selected.
beforeEach(async () => {
  await app.release();
  await newLabel(app);
  await place('rectangle', 10, 10);
  await place('text', 30, 20);
  await place('qr', 70, 40);
  await click(RECTANGLE);
  await click(TEXT, Key.Shift);
  await app.click(icon(settings.makeGroup));
  await app.see(settings.group(2));
  await click([90, 5]);
  expect(await selected()).toBe(0);
});

test('a click selects the group, in one frame and without handles', async () => {
  await click(RECTANGLE);
  expect([await selected(), await app.count(FRAME)]).toEqual([2, 1]);
  expect(await app.count('[data-handle]')).toBe(0);
  await app.see(settings.group(2));
  const [frame, first, second] = [
    await app.rect(FRAME),
    await app.rect(object('rectangle')),
    await app.rect(object('text')),
  ];
  expect(Math.abs(frame.x - first.x)).toBeLessThan(1.5);
  expect(Math.abs(frame.x + frame.width - second.x - second.width)).toBeLessThan(1.5);
  expect(Math.abs(frame.y + frame.height - second.y - second.height)).toBeLessThan(1.5);

  await click(QR);
  expect([await selected(), await app.count(FRAME)]).toEqual([1, 0]);
  // With the QR code, a click on the group selects just the group.
  await click(RECTANGLE, Key.Shift);
  expect(await selected()).toBe(3);
  await app.see(settings.several(3));
  await click(TEXT);
  expect(await selected()).toBe(2);
});

test('dragging one object moves the group with its frame, as one step', async () => {
  const places = async () => [
    await app.rect(object('rectangle')),
    await app.rect(object('text')),
    await app.rect(object('qr')),
  ];
  const before = await places();
  await app.hold(await at(...TEXT), await at(TEXT[0] + 20, TEXT[1] + 10), Key.Alt);
  const [held] = await places();
  const frame = await app.rect(FRAME);
  await app.release();
  const after = await places();
  const moved = after.map((rect, i) => rect.x - before[i].x);
  expect(moved[0]).toBeGreaterThan(30);
  expect(Math.abs(moved[1] - moved[0])).toBeLessThan(1.5);
  expect(moved[2]).toBe(0);
  // The original waits in its old place, but the frame goes along.
  expect(held.x).toBe(before[0].x);
  expect(Math.abs(frame.x - after[0].x)).toBeLessThan(1.5);
  await app.click(icon(topBar.undo));
  expect(await places()).toEqual(before);
});

test('a double click selects one object in the group, which then moves alone', async () => {
  await app.clickAt(await at(...RECTANGLE), 2);
  expect([await selected(), await app.count(FRAME)]).toEqual([1, 0]);
  expect(await app.count('[data-handle]')).toBeGreaterThan(0);
  expect(await position()).toEqual([10, 10]);
  // A click on it, or a drag, stays inside the group.
  await sleep(600);
  await click(RECTANGLE);
  expect(await selected()).toBe(1);
  await app.drag(await at(...RECTANGLE), await at(15, 35), Key.Alt);
  expect(await selected()).toBe(1);
  expect((await position())[1]).toBeGreaterThan(25);
  await click([90, 5]);
  await click(TEXT);
  expect(await selected()).toBe(2);
});

test('a double click on a text in a group puts the cursor in its field', async () => {
  await app.clickAt(await at(...TEXT), 2);
  await waitFor(
    () => app.run(() => document.activeElement instanceof HTMLTextAreaElement),
    'the cursor in the text field',
  );
  expect(await selected()).toBe(1);
});

test('a selection rectangle must hold the whole group', async () => {
  await app.drag(await at(5, 5), await at(25, 25));
  expect(await selected()).toBe(0);
  await app.drag(await at(5, 5), await at(45, 35));
  expect(await selected()).toBe(2);
});

test('the keys group and ungroup, and the buttons say what is possible', async () => {
  const disabled = async () => [
    await isDisabled(settings.makeGroup),
    await isDisabled(settings.ungroup),
  ];
  await click(TEXT);
  expect(await disabled()).toEqual([true, false]);
  await app.press(Key.Ctrl, Key.Shift, 'g');
  expect(await disabled()).toEqual([false, true]);
  await app.see(settings.several(2));
  await app.press(Key.Ctrl, 'a');
  await app.press(Key.Ctrl, 'g');
  await app.see(settings.group(3));
  await click([90, 5]);
  await click(QR);
  expect(await selected()).toBe(3);
  await app.press(Key.Delete);
  expect(await app.count('[data-label] [data-object]')).toBe(0);
});

test('grouping draws no picture again', async () => {
  await click(RECTANGLE);
  await sleep(300);
  const draws = await app.countCalls('draw_object');
  await app.press(Key.Ctrl, Key.Shift, 'g');
  await app.press(Key.Ctrl, 'g');
  await app.see(settings.group(2));
  await sleep(300);
  expect(await draws()).toBe(0);
});

test('a group is saved and opened again', async () => {
  const path = join(app.folder, 'group.json');
  await saveAs(app, path);
  const { objects } = JSON.parse(readFileSync(path, 'utf8'));
  expect(objects.map((object: { group?: number }) => object.group)).toEqual([1, 1, undefined]);
  await newLabel(app);
  await app.answerDialog('open', path);
  await app.click(icon(topBar.open));
  await waitFor(async () => (await app.count(object('qr'))) === 1, 'the label');
  await click(TEXT);
  expect(await selected()).toBe(2);
});
