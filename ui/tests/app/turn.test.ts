// Turning the whole label, and the way of the roll that is shown behind it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Label } from '../../src/lib/label';
import { App, Key, PRINTERS, ROOT, waitFor } from './driver';
import { add, button, icon, newLabel, number, object, saveAs, setNumber, texts } from './ui';

const { settings, topBar } = texts;
const EXAMPLE = join(ROOT, 'examples/all-objects.json');

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());
beforeEach(async () => {
  await app.release();
  await newLabel(app);
});

async function open(path: string) {
  await app.answerDialog('open', path);
  await app.click(icon(topBar.open));
  await waitFor(async () => (await app.count(object('qr'))) === 1, 'the label');
}

/** Saves under a new name and reads the file. */
let saved = 0;
async function save(): Promise<Label & { path: string }> {
  const path = join(app.folder, `turn-${++saved}.json`);
  await saveAs(app, path);
  return { ...JSON.parse(readFileSync(path, 'utf8')), path };
}
const content = ({ path: _, ...label }: Label & { path: string }) => label;

const turn = () => app.click(button(settings.turnLabel));

test('one turn swaps the sides, undo takes it back, and four turns change nothing', async () => {
  await open(EXAMPLE);
  const before = content(await save());

  await turn();
  const turned = await save();
  expect([turned.width_mm, turned.height_mm, turned.rotation]).toEqual([60, 100, 270]);
  await app.click(icon(topBar.undo));
  expect(content(await save())).toEqual(before);
  await app.click(icon(topBar.redo));
  expect(content(await save())).toEqual(content(turned));

  // Save and open keep the turn.
  await newLabel(app);
  await open(turned.path);
  expect(content(await save())).toEqual(content(turned));

  for (let i = 0; i < 3; i++) await turn();
  expect(content(await save())).toEqual(before);
});

/** The printer on the paper, as seen on the screen. */
function printer() {
  return app.run(() => {
    const words = document.querySelector('[data-printer]')!;
    /** Where the element's own "to the right" goes on the screen. */
    const heading = (element: Element) => {
      let point = new DOMPoint(1, 0);
      for (let e: Element | null = element; e; e = e.parentElement) {
        const { transform } = getComputedStyle(e);
        if (transform === 'none') continue;
        const matrix = new DOMMatrix(transform);
        matrix.e = matrix.f = 0;
        point = matrix.transformPoint(point);
      }
      const names: Record<string, string> = {
        '1,0': 'right',
        '0,1': 'down',
        '-1,0': 'left',
        '0,-1': 'up',
      };
      return names[`${Math.round(point.x) + 0},${Math.round(point.y) + 0}`];
    };
    const picture = words.querySelector('svg')!;
    const box = words.getBoundingClientRect();
    const device = picture.getBoundingClientRect();
    // From the printer to the middle of the words: the way the label goes.
    const x = box.x + box.width / 2 - (device.x + device.width / 2);
    const y = box.y + box.height / 2 - (device.y + device.height / 2);
    const view = document.querySelector('main')!.getBoundingClientRect();
    const label = document.querySelector('[data-label]')!.getBoundingClientRect();
    const overlaps = (other: DOMRect) =>
      box.left < other.right &&
      box.right > other.left &&
      box.top < other.bottom &&
      box.bottom > other.top;
    return {
      labelComesOut: heading(picture),
      wordsFollow: Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up',
      words: heading(words),
      seen:
        box.left >= view.left &&
        box.right <= view.right &&
        box.top >= view.top &&
        box.bottom <= view.bottom,
      onTheLabel: overlaps(label),
      text: words.textContent!.trim(),
    };
  });
}

test('the printer shows the way out, readable, seen and beside the label', async () => {
  await open(EXAMPLE);
  for (const way of ['up', 'right', 'down', 'left', 'up']) {
    // Fitted to the window, and smaller.
    for (let zoom = 0; zoom < 2; zoom++) {
      const shown = await printer();
      expect(shown).toMatchObject({
        labelComesOut: way,
        wordsFollow: way,
        seen: true,
        onTheLabel: false,
      });
      expect(shown.words, 'the words stand on their head').not.toBe('left');
      expect(shown.text).toBe(texts.canvas.outOfPrinter);
      for (let i = 0; i < 4; i++) await app.press(Key.Ctrl, '-');
    }
    await app.press(Key.Ctrl, '0');
    await turn();
  }
});

/** How many black dots of one print have no black dot of the other within 2 dots. */
function farDots(one: Buffer, other: Buffer): number {
  const read = (bytes: Buffer) => {
    const found = /BITMAP 0,0,(\d+),(\d+),1,/.exec(bytes.toString('latin1'))!;
    const [perRow, rows] = [Number(found[1]), Number(found[2])];
    const at = found.index + found[0].length;
    const black = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < perRow * 8 && y < rows &&
      !(bytes[at + y * perRow + (x >> 3)] & (0x80 >> (x & 7)));
    return { header: bytes.subarray(0, at).toString(), width: perRow * 8, rows, black };
  };
  const [a, b] = [read(one), read(other)];
  expect(b.header).toBe(a.header);
  let far = 0;
  for (const [from, to] of [[a, b], [b, a]]) {
    for (let y = 0; y < from.rows; y++) {
      for (let x = 0; x < from.width; x++) {
        if (!from.black(x, y) || to.black(x, y)) continue;
        let near = false;
        for (let dy = -2; dy <= 2 && !near; dy++) {
          for (let dx = -2; dx <= 2 && !near; dx++) near = to.black(x + dx, y + dy);
        }
        if (!near) far++;
      }
    }
  }
  return far;
}

test('a turned label prints the same as before, after any number of turns', async () => {
  await open(EXAMPLE);
  const printed = async () => {
    const { path: _, ...label } = await save();
    // A label without a list is a list with one row and no columns.
    const values = { names: [], rows: [[]] };
    const labels = [{ row: 0, copies: 1 }];
    await app.invoke('print_labels', { label, values, labels, printer: PRINTERS[0] });
    return app.printed()!.bytes;
  };
  const before = await printed();
  for (let turns = 1; turns <= 3; turns++) {
    await turn();
    expect(farDots(before, await printed()), `after ${turns} turns`).toBe(0);
  }
});

describe('on a turned label', () => {
  test('the label is shown upright, and dragging and resizing move by millimetres', async () => {
    await add(app, 'rectangle');
    for (const [name, value] of [
      [settings.width, '20'],
      [settings.height, '10'],
      [settings.x, '10'],
      [settings.y, '10'],
    ]) {
      await setNumber(app, name, value);
    }
    const empty = await app.rect('[data-label]');
    await app.clickAt({ x: empty.x - 30, y: empty.y + 30 });
    await turn();

    const label = await app.rect('[data-label]');
    const scale = label.width / 60;
    expect(label.height / scale).toBeCloseTo(100, 0);
    const box = async () => [
      await number(app, settings.x),
      await number(app, settings.y),
      await number(app, settings.width),
      await number(app, settings.height),
    ];
    const by = async (selector: string, x: number, y: number) => {
      const from = await app.center(selector);
      await app.drag(from, { x: from.x + x * scale, y: from.y + y * scale }, Key.Alt);
    };
    const near = async (wanted: number[]) => {
      const got = await box();
      wanted.forEach((value, i) => expect(Math.abs(got[i] - value), `${got}`).toBeLessThan(0.3));
    };

    await by(object('rectangle'), 5, 30);
    await near([45, 40, 10, 20]);
    await by('[data-handle="s"]', 0, 10);
    await near([45, 40, 10, 30]);
    // It stops at the new edges.
    await by(object('rectangle'), 10, 35);
    await near([50, 70, 10, 30]);
  });
});
