// A long list must not make the window slow: typing on the label, dragging, and
// opening and scrolling the list. The numbers are printed for people to read.
import { afterEach, expect, test } from 'vitest';
import { App, sleep, waitFor, type Point } from './driver';
import { manyProducts, writeSample } from './list';
import { icon, object, texts } from './ui';

const { list, print, topBar } = texts;

let app: App;
afterEach(() => app.close());

/** Opens the label with a list of this many products and shows the list. Gives
    how long that took, in milliseconds. */
async function open(rows: number, more: object = {}) {
  app = await App.start();
  const paths = writeSample(app, manyProducts(rows), more);
  await app.answerDialog('open', paths.label);
  await app.click(`button[title="${topBar.listHint}"]`);
  const start = Date.now();
  await app.click(icon(topBar.open));
  await waitFor(() => app.count('[data-list] [data-row]'), 'the rows', 30_000);
  return Date.now() - start;
}

/** From the input event to the drawn picture and one frame, 20 times. */
const typing = (app: App, pause: number) =>
  app.run(async (pause: number) => {
    const area = document.querySelector('textarea')!;
    area.focus();
    let drawn: (() => void) | undefined;
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: any, ...args: any[]) {
      (original as any).apply(this, args);
      drawn?.();
    } as any;
    const times: number[] = [];
    let value = '';
    for (let i = 0; i < 20; i++) {
      value += i % 5 === 4 ? ' ' : 'a';
      const done = new Promise<void>((resolve) => (drawn = resolve));
      const start = performance.now();
      area.value = value;
      area.dispatchEvent(new Event('input', { bubbles: true }));
      await done;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      times.push(Math.round(performance.now() - start));
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
    CanvasRenderingContext2D.prototype.drawImage = original;
    times.sort((a, b) => a - b);
    return { median: times[10], worst: times[19] };
  }, pause);

/** Selects the text object with the name of the product. */
async function selectName() {
  await app.clickAt(await app.center(object('text')));
  await waitFor(() => app.count('textarea'), 'the text field');
}

test('1000 rows: typing on the label stays fast, also while the rows are checked', async () => {
  await open(1000);
  await selectName();
  // A short pause lets no check start, a long one starts it between two keys.
  for (const pause of [60, 450]) {
    const times = await typing(app, pause);
    console.log(`typing with 1000 rows, pause ${pause} ms:`, times);
    expect(times.median, `pause ${pause}`).toBeLessThan(50);
  }
}, 90_000);

test('1000 rows: a drag adds, removes and draws nothing, also while rows are checked', async () => {
  await open(1000);
  // The label is still being fitted when the rows are there: a press at the
  // first place would miss. So wait until it stands still.
  let from = await app.center(object('ean13'));
  await waitFor(async () => {
    const before = from;
    await sleep(300);
    from = await app.center(object('ean13'));
    return from.x === before.x && from.y === before.y;
  }, 'the label to stand still');
  const to = (step: number): Point => ({ x: from.x + step, y: from.y - step });
  const calls = [];
  for (const command of ['draw_object', 'calculate', 'check_rows']) {
    calls.push(await app.countCalls(command));
  }
  await app.hold(from, to(8));
  // The check of the 1000 rows is still running now, or about to start.
  await app.run(() => {
    const seen = { changes: [] as string[], gaps: [] as number[] };
    Object.assign(window, { seen });
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          seen.changes.push(`${node.nodeName} in ${(record.target as Element).outerHTML.slice(0, 80)}`);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    let last = performance.now();
    const tick = (now: number) => {
      seen.gaps.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const before = [];
  for (const count of calls) before.push(await count());
  const places = [await app.center(`${object('ean13')}:not(.invisible)`)];
  for (let step = 9; step <= 70; step++) {
    await app.moveTo(to(step));
    places.push(await app.center(`${object('ean13')}:not(.invisible)`));
  }
  const after = [];
  for (const count of calls) after.push(await count());
  const { changes, gaps } = await app.run(() => (window as any).seen);
  await app.release();

  gaps.sort((a: number, b: number) => a - b);
  let longest = 0;
  for (let i = 1; i < places.length; i++) {
    longest = Math.max(longest, Math.abs(places[i].x - places[i - 1].x));
  }
  console.log('drag with 1000 rows:', {
    frames: gaps.length,
    medianGap: gaps[gaps.length >> 1],
    longestGap: gaps.at(-1),
    longestStep: longest,
  });
  // Without this, a press beside the object would pass as a smooth drag.
  expect(places.at(-1)!.x - places[0].x, 'the object moved').toBeGreaterThan(50);
  expect(changes).toEqual([]);
  expect(after, 'draw_object, calculate, check_rows').toEqual(before);
  expect(longest).toBeLessThanOrEqual(2);
  expect(gaps[gaps.length >> 1]).toBeLessThan(40);
}, 90_000);

test('10000 rows open and scroll well, and only the rows in view exist', async () => {
  const opened = await open(10_000);
  console.log('10000 rows opened in', opened, 'ms');
  expect(opened).toBeLessThan(5000);
  await app.see(list.rows(10_000));
  expect(await app.count('[data-list] [data-row]')).toBeLessThan(60);

  const scroll = await app.run(async () => {
    let box = document.querySelector('[data-list] [data-row]')!.parentElement!;
    while (box.scrollHeight <= box.clientHeight || getComputedStyle(box).overflowY !== 'auto') {
      box = box.parentElement!;
    }
    const times: number[] = [];
    const rows: number[] = [];
    for (let i = 1; i <= 20; i++) {
      const start = performance.now();
      box.scrollTop = (box.scrollHeight * i) / 20;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      times.push(Math.round(performance.now() - start));
      rows.push(document.querySelectorAll('[data-list] [data-row]').length);
    }
    times.sort((a, b) => a - b);
    const last = [...document.querySelectorAll('[data-list] [data-row]')].map((row) =>
      Number(row.getAttribute('data-row')),
    );
    return { median: times[10], worst: times[19], most: Math.max(...rows), last: Math.max(...last) };
  });
  console.log('scrolling 10000 rows:', scroll);
  expect(scroll.median).toBeLessThan(100);
  expect(scroll.most).toBeLessThan(60);
  expect(scroll.last).toBe(10_000);

  // The print window opens at once and makes only the cards in view.
  const start = Date.now();
  await app.click(`//button[normalize-space()="${topBar.print}"]`);
  await waitFor(() => app.count('[data-card]'), 'the cards', 30_000);
  console.log('print window with 10000 rows after', Date.now() - start, 'ms');
  await sleep(1000);
  expect(await app.count('[data-card]')).toBeLessThan(40);
  await app.see(print.all(10_000));
}, 120_000);
