// The movements of the window, as a user without "reduce motion" sees them. What
// has changed must hold at once: only the picture of it comes after.
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { App, Key, ROOT, sleep, waitFor } from './driver';
import { manyProducts, writeSample } from './list';
import { button, DIALOG, icon, number, object, texts } from './ui';

const { settings, topBar, pager } = texts;

let app: App;
beforeAll(async () => {
  app = await App.start({ motion: true });
});
afterAll(() => app?.close());

/** Longer than every movement. */
const settle = () => sleep(1000);

async function open(path: string, seen: string) {
  await app.answerDialog('open', path);
  await app.click(icon(topBar.open));
  if (await app.count(DIALOG)) await app.click(button(texts.unsaved.discard));
  await waitFor(() => app.count(seen), 'the label');
  await settle();
}

type Frame = {
  /** Of the label: its middle, its size as if it were not turned, its angle. */
  x: number;
  y: number;
  width: number;
  angle: number;
  /** Of the first object: its middle. */
  object: { x: number; y: number };
  /** Labels with something on them. */
  labels: number;
};

/** Clicks a button and looks at every frame until all stands still. */
const film = (name: string): Promise<Frame[]> =>
  app.run(async (name: string) => {
    const middle = (element: Element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const look = () => {
      const label = document.querySelector<HTMLElement>('[data-label]')!;
      const sheet = label.parentElement!.parentElement!;
      const { a, b } = new DOMMatrix(getComputedStyle(sheet).transform);
      return {
        ...middle(label),
        width: label.offsetWidth * Math.hypot(a, b),
        angle: (Math.atan2(b, a) * 180) / Math.PI,
        object: middle(label.querySelector('[data-object]')!),
        labels: [...label.parentElement!.children].filter((e) => e.querySelector('canvas')).length,
      };
    };
    const frames = [look()];
    [...document.querySelectorAll<HTMLElement>('button')]
      .find((button) => [button.ariaLabel, button.textContent!.trim()].includes(name))!
      .click();
    const end = performance.now() + 1100;
    while (performance.now() < end) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      frames.push(look());
    }
    return frames;
  }, name);

/** That there is a movement, and that it has no jump: no step from one frame to
    the next is more than this part of the way. */
function expectSmooth(values: number[], longestStep = 0.35) {
  const way = Math.abs(values.at(-1)! - values[0]);
  const steps = values.slice(1).map((value, i) => Math.abs(value - values[i]));
  expect(way).toBeGreaterThan(5);
  expect(Math.max(...steps) / way).toBeLessThan(longestStep);
  expect(steps.filter((step) => step > 0.1).length, 'frames that move').toBeGreaterThan(5);
}

test('the label turns clockwise from where it was, and back with undo', async () => {
  await open(join(ROOT, 'examples/all-objects.json'), object('qr'));
  const turned = await film(settings.turnLabel);
  const [before, ...frames] = turned;
  // In the first frames the new label still lies nearly as the old one did.
  expect(before.angle).toBe(0);
  expect(frames[0].angle).toBeLessThan(-60);
  expectSmooth(frames.map((frame) => frame.angle));
  for (const { x, y } of frames) {
    expect(Math.hypot(x - before.x, y - before.y), 'the middle stays').toBeLessThan(2);
  }
  // The objects go with it: seen from the middle, the first one has the same
  // distance all the time, as big as the label is seen then.
  const distance = (f: Frame, long: number) =>
    Math.hypot(f.object.x - f.x, f.object.y - f.y) / (f.width * long);
  for (const frame of frames) {
    expect(distance(frame, 100 / 60)).toBeCloseTo(distance(before, 1), 1);
  }
  expect(frames.at(-1)!.angle).toBe(0);

  const back = await film(topBar.undo);
  expect(back[1].angle).toBeGreaterThan(60);
  expect(back.at(-1)).toMatchObject({ angle: 0, width: before.width });
});

test('the label has turned before the movement ends', async () => {
  const width = await number(app, settings.width);
  await app.click(button(settings.turnLabel));
  await app.click(button(settings.turnLabel));
  await app.click(button(settings.turnLabel));
  expect(await number(app, settings.height)).toBe(width);
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  expect(await number(app, settings.width)).toBe(width);
});

test('an object can be dragged while the label still turns', async () => {
  await app.click(button(settings.turnLabel));
  await sleep(100);
  const label = await app.rect('[data-label]');
  // In the middle there is always something of the label.
  const middle = { x: label.x + label.width / 2, y: label.y + label.height / 2 };
  await app.hold(middle, { x: middle.x + 5, y: middle.y + 5 });
  const sheet = () =>
    app.run(() => document.querySelector('[data-label]')!.parentElement!.parentElement!.style.transform);
  expect(await sheet(), 'the label stands still under the pointer').toBe('');
  await app.press(Key.Escape);
  await app.release();
  await app.click(icon(topBar.undo));
  await settle();
});

test('zooming is one even movement', async () => {
  const frames = await film(topBar.zoomIn);
  expectSmooth(frames.map((frame) => frame.width));
  expect(frames.at(-1)!.width / frames[0].width).toBeCloseTo(1.25, 1);
  await app.press(Key.Ctrl, '0');
  await settle();
});

test('a moved object glides, a removed one leaves nothing behind', async () => {
  const first = '[data-label] [data-object]';
  const count = await app.count(first);
  await app.clickAt(await app.center(object('qr')));
  const from = await app.center(object('qr'));
  await app.click(icon(settings.alignEnd));
  await settle();
  const to = await app.center(object('qr'));
  expect(Math.abs(to.x - from.x)).toBeGreaterThan(50);
  // The handles have gone with it.
  const corner = await app.center('[data-handle="nw"]');
  const box = await app.rect(object('qr'));
  expect(Math.hypot(corner.x - box.x, corner.y - box.y)).toBeLessThan(2);

  await app.click(icon(settings.delete));
  expect(await app.count(first), 'it is gone at once').toBe(count - 1);
  await settle();
  const pictures = await app.count('[data-label] canvas');
  expect(pictures).toBe(count - 1);
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  await settle();
});

test('a closed dialog is gone at once, and its picture soon after', async () => {
  await app.click(button(topBar.print));
  await app.see(texts.print.title);
  await settle();
  await app.press(Key.Escape);
  expect(await app.count(DIALOG)).toBe(0);
  await waitFor(async () => (await app.count('[data-slot^="dialog"]')) === 0, 'no trace of it');
});

test('for another row the roll moves on by one label', async () => {
  await open(writeSample(app, manyProducts(20)).label, object('ean13'));
  const frames = await film(pager.next);
  const rest = frames[0].y;
  const furthest = Math.max(...frames.map((frame) => frame.y));
  // The new label comes from below, where the printer is, and lands in the middle.
  expect(furthest - rest).toBeGreaterThan(100);
  const slide = frames.slice(frames.findIndex((frame) => frame.y === furthest));
  expectSmooth(slide.map((frame) => frame.y));
  expect(frames.at(-1)!.y).toBeCloseTo(rest, 0);
  expect(slide[0].labels, 'the old label goes away beside it').toBe(2);
  expect(frames.at(-1)!.labels).toBe(1);

  const back = await film(pager.previous);
  expect(Math.min(...back.map((frame) => frame.y))).toBeLessThan(rest - 100);
});

test('a held key runs through the rows without a movement', async () => {
  for (let i = 0; i < 8; i++) await app.press(Key.PageDown);
  await app.see(`${pager.row} ${texts.number(9)}`);
  await settle();
  const frame = (await film(topBar.fit)).at(-1)!;
  expect(frame.labels).toBe(1);
});

test('the list comes up from below and pushes the label up', async () => {
  const before = await app.rect('main');
  const frames = await film(topBar.list);
  expectSmooth(frames.map((frame) => frame.y));
  const [main, list] = [await app.rect('main'), await app.rect('[data-list]')];
  expect(main.height).toBeCloseTo(before.height - list.height, 0);

  await app.click(`button[title="${topBar.listHint}"]`);
  await waitFor(async () => (await app.count('[data-list]')) === 0, 'the list to go');
  expect((await app.rect('main')).height).toBe(before.height);
});
