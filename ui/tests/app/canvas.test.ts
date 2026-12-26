// The mouse on the label: move, snap, resize and select.
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { ObjectType } from '../../src/lib/label';
import { App, Key, ROOT, sleep, waitFor, type Point } from './driver';
import { add, field, icon, LOCK, newLabel, number, object, setNumber, texts } from './ui';

const { settings, topBar } = texts;

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());
beforeEach(async () => {
  // A test that failed may have left the mouse pressed.
  await app.release();
  await newLabel(app);
});

const undo = () => app.click(icon(topBar.undo));
const redo = () => app.click(icon(topBar.redo));
const SELECTED = '[data-label] [aria-pressed="true"]';
const selected = () => app.count(SELECTED);

/** How many guide lines can be seen: fully opaque, and as long as the label. */
const guides = () =>
  app.run(
    () =>
      [...document.querySelectorAll('[data-guide]')].filter((guide) => {
        const { width, height } = guide.getBoundingClientRect();
        return getComputedStyle(guide).opacity === '1' && Math.max(width, height) > 100;
      }).length,
  );

/** The label on the screen and how many pixels one of its millimetres is. */
async function label() {
  const box = await app.rect('[data-label]');
  const width = await app.run(() => {
    const element = document.querySelector<HTMLElement>('[data-label]')!;
    return parseFloat(element.style.width);
  });
  return { ...box, scale: width / 100 };
}

/** The point of the screen that is at these millimetres of the label. */
async function at(x: number, y: number): Promise<Point> {
  const { x: left, y: top, scale } = await label();
  return { x: left + x * scale, y: top + y * scale };
}

/** Adds an object with this box, in millimetres. */
async function place(type: ObjectType, x: number, y: number, width = 20, height = 10) {
  await add(app, type);
  await setNumber(app, settings.width, `${width}`);
  await setNumber(app, settings.height, `${height}`);
  await setNumber(app, settings.x, `${x}`);
  await setNumber(app, settings.y, `${y}`);
}

/** The box of the single selected object, as the fields show it. */
const box = async () => [
  await number(app, settings.x),
  await number(app, settings.y),
  await number(app, settings.width),
  await number(app, settings.height),
];

/** Drags from one place of the label to another, both in millimetres. */
async function drag(from: [number, number], to: [number, number], ...held: string[]) {
  await app.drag(await at(...from), await at(...to), ...held);
}

describe('moving', () => {
  test('a move, and undo and redo of it, draw nothing again', async () => {
    const draws = await app.countCalls('draw_object');
    const after = async () => (await sleep(300), draws());
    await place('rectangle', 10, 10, 30, 15);
    await place('qr', 60, 30, 15, 15);
    const before = await after();
    await drag([67, 37], [50, 20]);
    await undo();
    await redo();
    expect(await after()).toBe(before);
  });

  test('the fields change when the mouse is let go, and a drag is one step', async () => {
    await place('rectangle', 10, 10);
    await app.hold(await at(20, 15), await at(40.04, 33.33), Key.Alt);
    expect(await box()).toEqual([10, 10, 20, 10]);
    await app.release();
    const [x, y] = await box();
    // Without snapping, positions are whole tenths of a millimetre.
    expect(Math.abs(x - 30)).toBeLessThan(0.3);
    expect(Math.abs(y - 28.3)).toBeLessThan(0.3);
    expect([Math.round(x * 10) / 10, Math.round(y * 10) / 10]).toEqual([x, y]);
    await undo();
    await app.clickAt(await at(20, 15));
    expect(await box()).toEqual([10, 10, 20, 10]);
    await redo();
    expect(await box()).toEqual([x, y, 20, 10]);
  });

  test('a drag stops at the edges of the label', async () => {
    await place('rectangle', 10, 10);
    const { x, y } = await label();
    await app.drag(await at(20, 15), { x: x - 40, y: y - 40 });
    expect(await box()).toEqual([0, 0, 20, 10]);
    await app.drag(await at(10, 5), await at(115, 70));
    expect(await box()).toEqual([80, 50, 20, 10]);
  });

  test.each([
    ['the left edge of the label', 0.4, 20, [0, 20]],
    ['the middle of the label', 39.6, 25.4, [40, 25]],
    ['the right and bottom edge', 79.6, 49.6, [80, 50]],
    ['the left edge of another object', 59.6, 20, [60, 20]],
    ['the right edge of another object', 64.6, 20, [65, 20]],
    ['the centre line of another object', 62.6, 20, [62.5, 20]],
  ])('near %s it snaps to it, but not with Alt', async (_what, x, y, snapped) => {
    // The other object: left edge 60, centre 72.5, right edge 85.
    await place('rectangle', 60, 3, 25, 4);
    await place('rectangle', 10, 10);
    await app.hold(await at(20, 15), await at(x + 10, y + 5));
    expect(await guides()).toBeGreaterThan(0);
    await app.release();
    expect(await guides()).toBe(0);
    expect((await box()).slice(0, 2)).toEqual(snapped);

    await undo();
    await app.clickAt(await at(20, 15));
    await drag([20, 15], [x + 10, y + 5], Key.Alt);
    const [freeX, freeY] = await box();
    expect(Math.hypot(freeX - x, freeY - y)).toBeLessThan(0.3);
  });

  test('zoomed in and scrolled, a drag moves by the same millimetres', async () => {
    await place('rectangle', 45, 25, 10, 10);
    for (let i = 0; i < 2; i++) await app.press(Key.Ctrl, '+');
    await app.ctrlWheel(await at(50, 30), -300);
    await sleep(100);
    await drag([50, 30], [55, 33], Key.Alt);
    const [x, y] = await box();
    expect(Math.abs(x - 50) + Math.abs(y - 28)).toBeLessThan(0.3);
    await app.press(Key.Ctrl, '0');
  });

  test('dragging an object that is not selected moves only that one', async () => {
    await place('rectangle', 10, 10);
    await place('qr', 50, 30, 10, 10);
    await drag([20, 15], [30, 15], Key.Alt);
    expect(await selected()).toBe(1);
    expect((await box()).slice(0, 2)).toEqual([20, 10]);
    await app.clickAt(await at(55, 35));
    expect((await box()).slice(0, 2)).toEqual([50, 30]);
  });

  test('5 screen pixels from a line are out of reach', async () => {
    await place('rectangle', 10, 10);
    await drag([20, 15], [10.8, 25]);
    expect((await box())[0]).toBeCloseTo(0.8, 0);
    expect((await box())[0]).toBeGreaterThan(0.5);
  });

  test('a dragged object and a pulled corner stay under the pointer on a full label', async () => {
    await app.answerDialog('open', join(ROOT, 'examples/all-objects.json'));
    await app.click(icon(topBar.open));
    await waitFor(async () => (await app.count(object('qr'))) === 1, 'the label');

    /**
     * Moves in steps of 1 px. Gives the longest step of what `shown` finds, and
     * how far it ever was from where the pointer's way would put it.
     */
    async function follow(shown: string, from: Point, way: Point) {
      const pointer = (step: number) => ({ x: from.x + step * way.x, y: from.y + step * way.y });
      // A first move that is long enough to be a drag.
      await app.hold(from, pointer(8));
      const places = [await app.center(shown)];
      for (let step = 9; step <= 70; step++) {
        await app.moveTo(pointer(step));
        places.push(await app.center(shown));
      }
      await app.release();
      let [longest, away] = [0, 0];
      for (let i = 1; i < places.length; i++) {
        for (const side of ['x', 'y'] as const) {
          longest = Math.max(longest, Math.abs(places[i][side] - places[i - 1][side]));
          away = Math.max(away, Math.abs(places[i][side] - places[0][side] - i * way[side]));
        }
      }
      return { longest, away };
    }

    const qr = await app.center(object('qr'));
    const moved = await follow(`${object('qr')}:not(.invisible)`, qr, { x: 1, y: -1 });
    const corner = await app.center('[data-handle="se"]');
    const resized = await follow('[data-handle="se"]', corner, { x: 1, y: 1 });
    expect(moved.away).toBeLessThanOrEqual(1);
    expect(moved.longest).toBeLessThanOrEqual(1.5);
    expect(resized.away).toBeLessThanOrEqual(1);
    // 2 px: the size is rounded to 0.1 mm and then to whole printer dots.
    expect(resized.longest).toBeLessThanOrEqual(2);
  });

  test('during a drag, no element is added to or removed from the label', async () => {
    // Doing that, for example for a guide line, makes the window slow.
    await place('rectangle', 60, 35);
    await place('rectangle', 10, 10);
    await app.hold(await at(20, 15), await at(24, 17));
    await app.run(() => {
      const seen = { changes: 0 };
      Object.assign(window, { seen });
      new MutationObserver((records) => (seen.changes += records.length)).observe(
        document.querySelector('[data-label]')!,
        { childList: true, subtree: true },
      );
    });
    // Past the lines of the other rectangle and of the label.
    const shown = [];
    for (let x = 30; x <= 80; x += 2.5) {
      await app.moveTo(await at(x, x / 2));
      shown.push(await guides());
    }
    const changes = await app.run(() => (window as any).seen.changes);
    await app.release();
    // Guides came and went on the way.
    expect(Math.min(...shown)).toBeLessThan(Math.max(...shown));
    expect(changes).toBe(0);
  });

  test('Escape during a drag puts the object back and adds no step', async () => {
    await place('rectangle', 10, 10);
    await app.hold(await at(20, 15), await at(50, 40));
    await app.press(Key.Delete);
    await app.press(Key.Escape);
    await app.release();
    expect(await box()).toEqual([10, 10, 20, 10]);
    expect(await selected()).toBe(1);
    await undo();
    // The step before the drag was setting Y.
    await app.clickAt(await at(20, 25));
    expect(await box()).not.toEqual([10, 10, 20, 10]);
  });

  test('several objects move together, keep their places and undo as one', async () => {
    await place('rectangle', 10, 10);
    await place('qr', 40, 30, 10, 10);
    await app.clickAt(await at(20, 15), 1, Key.Shift);
    expect(await selected()).toBe(2);
    const places = async () => [
      await app.rect(object('rectangle')),
      await app.rect(object('qr')),
    ];
    const before = await places();
    // Further than the right edge allows.
    await drag([45, 35], [130, 35], Key.Alt);
    const after = await places();
    const moved = after[0].x - before[0].x;
    expect(after[1].x - before[1].x).toBeCloseTo(moved, -0.5);
    const { x, width } = await label();
    expect(after[1].x + after[1].width).toBeCloseTo(x + width, -0.5);
    await undo();
    expect(await places()).toEqual(before);
  });
});

describe('resizing', () => {
  const handle = (name: string) => `[data-handle="${name}"]`;
  async function pull(name: string, dx: number, dy: number, ...held: string[]) {
    const from = await app.center(handle(name));
    const { scale } = await label();
    await app.drag(from, { x: from.x + dx * scale, y: from.y + dy * scale }, ...held);
  }

  test.each([
    ['nw', [25, 16, 45, 24]],
    ['n', [30, 16, 40, 24]],
    ['ne', [30, 16, 35, 24]],
    ['e', [30, 20, 35, 20]],
    ['se', [30, 20, 35, 16]],
    ['s', [30, 20, 40, 16]],
    ['sw', [25, 20, 45, 16]],
    ['w', [25, 20, 45, 20]],
  ])('the handle %s moves its sides only, as one step', async (name, wanted) => {
    await place('rectangle', 30, 20, 40, 20);
    expect(await app.count('[data-handle]')).toBe(8);
    await pull(name, -5, -4, Key.Alt);
    const got = await box();
    wanted.forEach((value, i) => expect(Math.abs(got[i] - value), `${got}`).toBeLessThan(0.3));
    await undo();
    await app.clickAt(await at(50, 30));
    expect(await box()).toEqual([30, 20, 40, 20]);
  });

  test('a resize stops at the edge of the label and at 1 mm', async () => {
    await place('rectangle', 30, 20, 40, 20);
    await pull('se', 40, 30);
    expect(await box()).toEqual([30, 20, 70, 40]);
    await pull('se', -90, -55);
    expect(await box()).toEqual([30, 20, 1, 1]);
  });

  test('a locked object keeps its shape at the corners and sides, as one step', async () => {
    await place('rectangle', 30, 20, 40, 20);
    await app.click(LOCK);
    for (const [name, dx, dy, wanted] of [
      ['se', 10, 5, [30, 20, 50, 25]],
      ['nw', 10, 5, [40, 25, 30, 15]],
      ['e', 10, 0, [30, 17.5, 50, 25]],
      ['s', 0, 5, [25, 20, 50, 25]],
    ] as const) {
      await pull(name, dx, dy, Key.Alt);
      const got = await box();
      wanted.forEach((value, i) => expect(Math.abs(got[i] - value), `${name} ${got}`).toBeLessThan(0.4));
      expect(got[2] / got[3], name).toBeCloseTo(2, 2);
      await undo();
      await app.clickAt(await at(50, 30));
      expect(await box(), name).toEqual([30, 20, 40, 20]);
    }
    await pull('se', 40, 30);
    expect(await box()).toEqual([30, 20, 70, 35]);
  });

  test('a pulled side lands on a near line only at release, and not with Alt', async () => {
    await place('rectangle', 30, 20, 40, 20);
    await pull('e', 29.6, 0, Key.Alt);
    expect((await box())[2]).toBeCloseTo(69.6, 1);
    await undo();
    await app.clickAt(await at(50, 30));

    const from = await app.center(handle('e'));
    const { scale } = await label();
    await app.hold(from, { x: from.x + 29.6 * scale, y: from.y });
    expect(await guides()).toBeGreaterThan(0);
    // Still where the pointer is.
    expect((await box())[2]).toBeLessThan(69.9);
    await app.release();
    expect(await box()).toEqual([30, 20, 70, 20]);
  });

  test('Escape during a resize brings the size back and adds no step', async () => {
    await place('rectangle', 30, 20, 40, 20);
    await pull('e', 29.6, 0);
    const from = await app.center(handle('s'));
    await app.hold(from, { x: from.x, y: from.y + 60 });
    await app.press(Key.Escape);
    await app.release();
    expect(await box()).toEqual([30, 20, 70, 20]);
    // The step before is the first resize, not the one that was given up.
    await undo();
    await app.clickAt(await at(50, 30));
    expect(await box()).toEqual([30, 20, 40, 20]);
  });

  test('the picture is drawn again for the new size', async () => {
    await place('rectangle', 30, 20, 40, 20);
    const dots = () =>
      app.run(() => document.querySelector<HTMLCanvasElement>('[data-object] canvas')!.width);
    await pull('e', 10, 0);
    const [, , width] = await box();
    await waitFor(async () => (await dots()) === Math.round((width * 300) / 25.4), 'the picture');
  });

  test('a small label has a small picture, because the window tears a big one', async () => {
    await place('ellipse', 30, 20, 40, 20);
    const dots = () =>
      app.run(() => document.querySelector<HTMLCanvasElement>('[data-object] canvas')!.width);
    /** Dots of the picture for each pixel of the screen. */
    const dotsPerPixel = async () =>
      (await dots()) / ((await app.rect(object('ellipse'))).width * (await app.run(() => devicePixelRatio)));
    const middle = await at(50, 30);
    for (let i = 0; i < 2; i++) await app.ctrlWheel(middle, 300);
    await waitFor(async () => {
      const now = await dotsPerPixel();
      return now >= 0.95 && now <= 2.05;
    }, 'the small picture');
    expect(await dots()).toBeLessThan(200);
    await app.press(Key.Ctrl, '0');
    await waitFor(async () => (await dots()) === 472, 'the whole picture');
  });

  test.each([
    ['a flat line', 40, 0.5, 'e', 'w', [30, 10, 50, 0.5]],
    ['an upright line', 0.5, 40, 's', 'n', [30, 10, 0.5, 45]],
  ])('%s has a handle at each end, which changes only its length', async (_what, w, h, end, other, longer) => {
    await place('line', 30, 10, w, h);
    expect(await app.count('[data-handle]')).toBe(2);
    expect(await app.count(handle(other))).toBe(1);
    await pull(end, w > h ? 10 : 5, 5, Key.Alt);
    const got = await box();
    longer.forEach((value, i) => expect(Math.abs(got[i] - value), `${got}`).toBeLessThan(0.3));
  });

  test('a line can be 0.1 mm thick', async () => {
    await add(app, 'line');
    await setNumber(app, settings.height, '0.1');
    expect(await number(app, settings.height)).toBe(0.1);
    expect(await app.count('[data-handle]')).toBe(2);
  });

  test.each([
    ['a thin line', 'line', 40, 0.5],
    ['a narrow upright line', 'line', 0.5, 40],
    ['a small square', 'rectangle', 2, 2],
  ] as const)('%s that is selected still moves when dragged by its middle', async (_what, type, w, h) => {
    await place(type, 30, 10, w, h);
    await drag([30 + w / 2, 10 + h / 2], [40 + w / 2, 15 + h / 2], Key.Alt);
    const [x, y, width, height] = await box();
    expect([width, height]).toEqual([w, h]);
    expect(Math.abs(x - 40) + Math.abs(y - 15)).toBeLessThan(0.6);
  });

  test('only a single object has handles', async () => {
    await place('rectangle', 10, 10);
    await place('rectangle', 50, 30);
    // Out of the field, where Ctrl+A would select the text.
    await app.clickAt(await at(90, 55));
    await app.press(Key.Ctrl, 'a');
    expect(await selected()).toBe(2);
    expect(await app.count('[data-handle]')).toBe(0);
  });
});

describe('selecting', () => {
  async function two() {
    await place('rectangle', 10, 10);
    await place('qr', 50, 30, 10, 10);
    await app.clickAt(await at(90, 55));
    expect(await selected()).toBe(0);
  }

  test('a rectangle selects what lies completely inside; Shift adds', async () => {
    await two();
    await app.hold(await at(5, 5), await at(55, 45));
    expect(await app.count('[data-band]')).toBe(1);
    await app.release();
    expect(await app.count('[data-band]')).toBe(0);
    // The QR code reaches to 60 mm, so it is only partly inside.
    expect(await selected()).toBe(1);

    await drag([65, 45], [45, 25], Key.Shift);
    expect(await selected()).toBe(2);
    await drag([95, 58], [70, 5]);
    expect(await selected()).toBe(0);
  });

  test('also from outside the label, and that adds no undo step', async () => {
    await two();
    const { x, y } = await label();
    await app.drag({ x: x - 30, y: y - 30 }, await at(99, 59));
    expect(await selected()).toBe(2);
    await undo();
    // The last step was setting a field of the QR code, not the selection.
    expect(await app.count('[data-label] [data-object]')).toBe(2);
  });

  test('Shift+drag of another object adds it and moves both', async () => {
    await two();
    await app.clickAt(await at(20, 15));
    await drag([55, 35], [65, 35], Key.Shift);
    expect(await selected()).toBe(2);
    await app.clickAt(await at(30, 15));
    expect((await box())[0]).toBe(20);
  });

  test('Escape during a rectangle keeps the selection as it was', async () => {
    await two();
    await app.clickAt(await at(55, 35));
    await app.hold(await at(5, 5), await at(35, 25), Key.Shift);
    await app.press(Key.Escape);
    await app.release();
    expect(await app.count('[data-band]')).toBe(0);
    expect(await selected()).toBe(1);
    expect(await app.value(field(settings.data))).toBe('wlabels');
  });

  test('nothing zooms while the mouse is held', async () => {
    await two();
    const before = await label();
    await app.hold(await at(20, 15), await at(40, 25));
    await app.ctrlWheel(await at(50, 30), -300);
    await app.release();
    expect((await label()).width).toBe(before.width);
  });

  test('a double click on a text puts the cursor in its text field', async () => {
    await add(app, 'text');
    await app.clickAt(await at(1, 1));
    expect(await selected()).toBe(0);
    await app.clickAt(await at(50, 30), 2);
    const inField = () =>
      app.run(() => {
        const element = document.activeElement as HTMLTextAreaElement;
        return element.value?.slice(element.selectionStart, element.selectionEnd);
      });
    await waitFor(async () => (await inField()) === 'Text', 'the text to be selected');
  });

  test('click, Shift+click and a click on one of several', async () => {
    await two();
    await app.clickAt(await at(20, 15));
    await app.clickAt(await at(55, 35), 1, Key.Shift);
    expect(await selected()).toBe(2);
    await app.clickAt(await at(55, 35), 1, Key.Shift);
    expect(await selected()).toBe(1);
    await app.clickAt(await at(55, 35), 1, Key.Shift);
    await app.clickAt(await at(55, 35));
    expect(await selected()).toBe(1);
    expect(await app.value(field(settings.data))).toBe('wlabels');
  });
});
