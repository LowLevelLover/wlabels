// Printing a list from the print window: which labels reach the printer, how
// many and in which order, and when nothing may reach it. `lp` is the fake one:
// see the driver.
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { App, Key, sleep, waitFor } from './driver';
import { copyList, csv, dotsOf, listLabel, LISTS, manyProducts, parseJob } from './list';
import { PRODUCTS, rowsOf, writeSample, type Product } from './list';
import { button, DIALOG, dialogGone, icon, texts } from './ui';

const { files, list, pager, print, topBar } = texts;
const CHANGED = 'The list has changed. Look again, then print.';

let app: App;
beforeEach(async () => {
  app = await App.start();
});
afterEach(() => app.close());

/** Eight products; rows 4 and 8 are wanted 2 and 3 times. */
const EIGHT: Product[] = manyProducts(8).map((product, i) => ({
  ...product,
  copies: ['1', '1', '1', '2', '1', '1', '1', '3'][i],
}));

let paths: ReturnType<typeof writeSample>;

async function open(products: Product[] = PRODUCTS) {
  paths = writeSample(app, products);
  await app.answerDialog('open', paths.label);
  await app.click(icon(topBar.open));
  await app.see('products.json');
}

const showList = async () => {
  await app.click(`button[title="${topBar.listHint}"]`);
  await waitFor(() => app.count('[data-list] [data-row]'), 'the rows of the list');
};

const SUBMIT = '[role="dialog"] button[type="submit"]';
const submit = () =>
  app.run((css: string) => {
    const found = document.querySelector<HTMLButtonElement>(css);
    return found && { off: found.disabled, text: found.textContent!.trim() };
  }, SUBMIT);
const enabled = (timeout = 10_000) =>
  waitFor(async () => (await submit())?.off === false, 'Print to be on', timeout);
const dialogs = () =>
  app.run(() =>
    [...document.querySelectorAll<HTMLElement>('[role="dialog"]')]
      .map((dialog) => dialog.innerText)
      .join('\n'),
  );
const dialogSays = (text: string) =>
  waitFor(async () => (await dialogs()).includes(text), `a dialog with "${text}"`);

const askPrint = () => app.click(button(topBar.print));
async function openPrint() {
  await askPrint();
  await waitFor(() => app.count(SUBMIT), 'the print window');
}

/** Clicks a radio button or a checkbox by the text beside it. */
const tick = (text: string) =>
  app.click(`//div[@role="dialog"]//label[contains(normalize-space(.), "${text}")]`);
const choose = (name: string) =>
  app.click(`//div[@role="dialog"]//button[normalize-space()="${name}"]`);
const typeRows = (rows: string) => app.fill(`${DIALOG} input${icon(print.typed)}`, rows);

const forget = () => rmSync(join(app.folder, 'args'), { force: true });

/** Presses Print and gives the labels that came out as `[row, copies]`. */
async function send(products: Product[]) {
  forget();
  await app.click(SUBMIT);
  await dialogGone(app);
  return rowsOf(app, app.printed()!.bytes, products);
}

/** Pressing Print, however, must not reach lp. */
async function nothingIsSent() {
  if (await app.count(SUBMIT)) {
    await app.run((css: string) => document.querySelector<HTMLButtonElement>(css)!.click(), SUBMIT);
    await app.press(Key.Enter);
  }
  await sleep(700);
  expect(app.printed()).toBeUndefined();
}

/** The cards of the print window as `row:colour`. */
const cards = () =>
  app.run(() =>
    [...document.querySelectorAll('[data-card]')].map(
      (card) => `${card.getAttribute('data-card')}:${card.getAttribute('data-colour') ?? ''}`,
    ),
  );

const once = (...rows: number[]) => rows.map((row) => [row, 1]);
const ALL = [[1, 1], [2, 1], [3, 1], [4, 2], [5, 1], [6, 1], [7, 1], [8, 3]];

test('every choice sends the number of labels on the button, in the right order', async () => {
  await open(EIGHT);
  await showList();
  for (const row of [5, 2, 3]) await app.click(`[data-list] ${icon(list.tick(row))}`);
  for (let i = 0; i < 3; i++) await app.press('\uE00F'); // Page Down: row 4.

  const choices: [string, () => Promise<unknown>, number[][]][] = [
    ['all', async () => {}, ALL],
    ['the one on the label', () => tick(print.current(4)), [[4, 2]]],
    ['ticked', () => tick(print.ticked(3)), once(2, 3, 5)],
    ['typed', () => typeRows('۸، 1-3'), [...once(1, 2, 3), [8, 3]]],
    ['odd', () => choose(print.odd), once(1, 3, 5, 7)],
    ['even', () => choose(print.even), [[2, 1], [4, 2], [6, 1], [8, 3]]],
    [
      'ticked and odd',
      async () => {
        await tick(print.ticked(3));
        await choose(print.odd);
      },
      once(3, 5),
    ],
    [
      'always 2',
      () => app.fill(`${DIALOG} input${icon(print.copies)}`, '2'),
      EIGHT.map((_, i) => [i + 1, 2]),
    ],
    ['1 2 1 2', () => choose(print.rounds), once(1, 2, 3, 4, 5, 6, 7, 8, 4, 8, 8)],
    ['last row first', () => tick(print.lastFirst), [...ALL].reverse()],
    [
      'last row first, 1 2 1 2',
      async () => {
        await choose(print.rounds);
        await tick(print.lastFirst);
      },
      once(8, 7, 6, 5, 4, 3, 2, 1, 8, 4, 8),
    ],
  ];
  for (const [name, set, expected] of choices) {
    await openPrint();
    await enabled();
    await set();
    const total = expected.reduce((sum, [, copies]) => sum + copies, 0);
    await waitFor(
      async () => (await submit())?.text === print.printLabels(total),
      `${name}: the button to say ${total} labels, it says ${(await submit())?.text}`,
    );
    await enabled();
    expect(await send(EIGHT), name).toEqual(expected);
  }
}, 120_000);

test('wrong typed rows and no ticked rows turn Print off', async () => {
  await open(EIGHT);
  await openPrint();
  await enabled();
  await tick(print.ticked(0));
  expect(await submit()).toEqual({ off: true, text: print.print });
  for (const wrong of ['', '9', '0', '3-1', '1,x']) {
    await typeRows(wrong);
    expect((await submit())!.off, wrong).toBe(true);
    await app.see(print.wrongRows(8));
  }
  await nothingIsSent();
});

test('the column copies decides how often each row is printed', async () => {
  const products = PRODUCTS.map((product, i) => ({ ...product, copies: ['0', '۲', '1'][i] }));
  await open(products);
  await openPrint();
  await enabled();
  expect((await submit())!.text).toBe(print.printLabels(3));
  expect(await send(products)).toEqual([[2, 2], [3, 1]]);
});

test.each(['', '1.5', 'two', '-1', '1,000'])(
  'a copies cell with "%s" prints nothing',
  async (copies) => {
    // With a comma the cell has to be in quotes.
    const cell = copies.includes(',') ? `"${copies}"` : copies;
    const products = [PRODUCTS[0], { ...PRODUCTS[1], copies: cell }];
    await open(products);
    await openPrint();
    await app.see(print.badCopies(2));
    expect((await submit())!.off).toBe(true);
    await nothingIsSent();
  },
);

test('more than 9999 labels in one job are refused', async () => {
  const products = PRODUCTS.map((product) => ({ ...product, copies: '3334' }));
  await open(products);
  await openPrint();
  await app.see(print.tooMany);
  expect((await submit())!.off).toBe(true);
  await nothingIsSent();
});

test('a red row with 0 copies is not printed, has no card and stops nothing', async () => {
  const products = PRODUCTS.map((product, i) =>
    i === 1 ? { ...product, barcode: '20000000000', copies: '0' } : { ...product, copies: '1' },
  );
  await open(products);
  await openPrint();
  await enabled();
  expect((await submit())!.text).toBe(print.printLabels(2));
  expect(await cards()).toEqual(['1:', '3:']);
  expect(await send(products)).toEqual(once(1, 3));
});

test('a red row prints nothing until it is not chosen, and its card says why', async () => {
  const products = EIGHT.map((product, i) =>
    i === 5
      ? { ...product, barcode: '20000000000' }
      : i === 3
        ? { ...product, name: 'زعفران سرگل ممتاز صادراتی قائنات در جعبه خاتم کاری اصفهان' }
        : product,
  );
  await open(products);
  await openPrint();
  await app.see(print.mustFix(print.rowNames([6])));
  expect((await submit())!.off).toBe(true);
  await nothingIsSent();

  expect(await cards()).toEqual(['1:', '2:', '3:', '4:yellow', '5:', '6:red', '7:', '8:']);
  await choose(print.filterProblems(2));
  expect(await cards()).toEqual(['4:yellow', '6:red']);

  await typeRows('1-5, 7');
  await enabled();
  expect((await submit())!.text).toBe(print.printLabels(7));
  expect(await send(products)).toEqual([[1, 1], [2, 1], [3, 1], [4, 2], [5, 1], [7, 1]]);

  // A click on a card shows that row on the label.
  await openPrint();
  await app.click('[data-card="6"]');
  await dialogGone(app);
  expect(
    await app.run(() => document.querySelector('[data-pager]')!.textContent!.replace(/\s+/g, ' ')),
  ).toContain(`6 ${pager.of} 8`);
});

test('with only rows without a problem chosen, all show although "With problems" was', async () => {
  const products = EIGHT.map((product, i) =>
    i === 5 ? { ...product, barcode: '20000000000' } : product,
  );
  await open(products);
  await openPrint();
  await choose(print.filterProblems(1));
  expect(await cards()).toEqual(['6:red']);
  await typeRows('1-3');
  await enabled();
  expect(await cards()).toEqual(['1:', '2:', '3:']);
  // Without a problem there are no signs and nothing to choose between.
  const shown = await dialogs();
  for (const gone of [print.filterProblems(0), print.mustBeFixed, print.pleaseLook]) {
    expect(shown).not.toContain(gone);
  }
  expect(await send(products)).toEqual(once(1, 2, 3));
});

test('Print stays off until every row of 1000 is checked, then all come out in order', async () => {
  const products = manyProducts(1000);
  await open(products);
  await openPrint();
  expect((await submit())!.off).toBe(true);
  await enabled(60_000);
  forget();
  await app.click(SUBMIT);
  await waitFor(() => existsSync(join(app.folder, 'args')) && app.printed(), 'the job', 60_000);
  await dialogGone(app);
  const { labels } = parseJob(app.printed()!.bytes);
  expect(labels.length).toBe(1000);
  expect(new Set(labels.map((label) => label.dots.toString('base64'))).size).toBe(1000);
  for (const row of [0, 1, 499, 998, 999]) {
    expect(labels[row].dots.equals(dotsOf(app, products[row])), `row ${row + 1}`).toBe(true);
  }
}, 150_000);

/** The list file as another program would write it: other prices. */
const NEWER = PRODUCTS.map((product) => ({ ...product, price: product.price + 5000 }));
const writeNewer = () => writeFileSync(paths.list, csv(NEWER));

/** Changes the price of row 1 in the window, without saving. */
async function changePrice(value: string) {
  await app.click(`[data-list] [role="cell"][aria-label="${list.cell('price', 1)}"]`);
  await app.fill(`[data-list] input[aria-label="${list.cell('price', 1)}"]`, value);
  await app.press(Key.Enter);
  await app.press(Key.Escape);
}
const OWN = [{ ...PRODUCTS[0], price: 111 }, PRODUCTS[1], PRODUCTS[2]];
const price = () =>
  app.run(
    (css: string) => document.querySelector(css)!.textContent!.trim(),
    `[data-list] [role="cell"][aria-label="${list.cell('price', 1)}"]`,
  );
/** Closes the message of something that did not work, if there is one. */
const closeMessage = async () => {
  if ((await dialogs()).includes(files.problem)) await app.click(button(files.ok));
};

describe('the file of the list at print time', () => {
  test('the same content, written again, keeps the ticks and prints', async () => {
    await open();
    await showList();
    await app.click(`[data-list] ${icon(list.tick(2))}`);
    writeFileSync(paths.list, readFileSync(paths.list));
    await openPrint();
    await enabled();
    await tick(print.ticked(1));
    expect(await send(PRODUCTS)).toEqual(once(2));
  });

  test('changed before the window opens: the new values are printed, ticks are gone', async () => {
    await open();
    await showList();
    await app.click(`[data-list] ${icon(list.tick(2))}`);
    writeNewer();
    await openPrint();
    await app.see(print.ticked(0));
    await enabled();
    expect(await send(NEWER)).toEqual(once(1, 2, 3));
    expect(await price()).toBe(String(NEWER[0].price));
  });

  test('changed while the window is open: Print sends nothing and shows the new values', async () => {
    await open();
    await showList();
    await app.click(`[data-list] ${icon(list.tick(1))}`);
    await openPrint();
    await enabled();
    writeNewer();
    await app.click(SUBMIT);
    await app.see(CHANGED);
    await sleep(500);
    expect(app.printed()).toBeUndefined();
    await closeMessage();
    await app.see(print.ticked(0));
    await enabled();
    expect(await send(NEWER)).toEqual(once(1, 2, 3));
  });

  test('with own changes and the same file, what is shown is printed', async () => {
    await open();
    await showList();
    await changePrice('111');
    const before = readFileSync(paths.list);
    await openPrint();
    await enabled();
    expect(await send(OWN)).toEqual(once(1, 2, 3));
    expect(readFileSync(paths.list).equals(before)).toBe(true);
  });

  test.each(['before the window opens', 'while the window is open'])(
    'with own changes and a changed file, %s: nothing is printed or changed',
    async (when) => {
      await open();
      await showList();
      await changePrice('111');
      if (when === 'while the window is open') {
        await openPrint();
        await enabled();
      }
      writeNewer();
      if (when === 'while the window is open') await app.click(SUBMIT);
      else await askPrint();
      await app.see('another program');
      expect(await dialogs()).toContain(list.readAgain);
      await sleep(500);
      expect(app.printed()).toBeUndefined();
      await closeMessage();
      await nothingIsSent();
      // Pressing again only says it again.
      await closeMessage();
      // Both the own change and the file are as they were.
      expect(readFileSync(paths.list, 'utf8')).toBe(csv(NEWER));
      await app.press(Key.Escape);
      await dialogGone(app);
      expect(await price()).toBe('111');
    },
  );

  test.each([
    ['gone', false],
    ['gone', true],
    ['not readable', false],
    ['not readable', true],
  ])('a file that is %s prints nothing (own changes: %s)', async (how, own) => {
    for (const when of ['before', 'while open']) {
      await open();
      await showList();
      if (own) await changePrice('111');
      if (when === 'while open') {
        await openPrint();
        await enabled();
      }
      if (how === 'gone') rmSync(paths.list);
      else copyFileSync(join(LISTS, 'cp1256.csv'), paths.list);
      if (when === 'while open') await app.click(SUBMIT);
      else await askPrint();
      await dialogSays(paths.list);
      await sleep(500);
      expect(app.printed(), when).toBeUndefined();
      await closeMessage();
      await nothingIsSent();
      await app.close();
      app = await App.start();
    }
  }, 60_000);

  test('Save list writes a missing file again, but never over another content', async () => {
    await open();
    await showList();
    await changePrice('111');
    const save = () => app.click(`//section[@data-list]//button[normalize-space()="${list.save}"]`);

    copyFileSync(join(LISTS, 'cp1256.csv'), paths.list);
    await save();
    await dialogSays(files.problem);
    expect(readFileSync(paths.list).equals(readFileSync(join(LISTS, 'cp1256.csv')))).toBe(true);
    await closeMessage();

    rmSync(paths.list);
    await save();
    await waitFor(() => existsSync(paths.list), 'the file to be written again');
    expect(readFileSync(paths.list, 'utf8')).toContain(',111,');
    await openPrint();
    await enabled();
    expect(await send(OWN)).toEqual(once(1, 2, 3));
  });

  test('an Excel file that changed is noticed too', async () => {
    paths = writeSample(app);
    const excel = copyList(paths.folder, 'products.xlsx');
    writeFileSync(paths.label, JSON.stringify(listLabel('products.xlsx')));
    await app.answerDialog('open', paths.label);
    await app.click(icon(topBar.open));
    await app.see('products.json');
    await openPrint();
    await enabled();
    copyFileSync(join(LISTS, 'types.xlsx'), excel);
    await app.click(SUBMIT);
    await app.see(CHANGED);
    await sleep(500);
    expect(app.printed()).toBeUndefined();
    await closeMessage();
    await nothingIsSent();
  });
});
