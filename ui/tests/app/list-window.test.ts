// The list in the window: opening, changing cells, saving, the row on the
// label and the rows to look at.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { App, Key, sleep, waitFor } from './driver';
import { copyList, csv, LISTS, listLabel, PRODUCTS, writeSample, type Product } from './list';
import { button, DIALOG, dialogGone, icon, texts } from './ui';

const { column, files, list, pager, topBar, unsaved } = texts;

let app: App;
beforeEach(async () => {
  app = await App.start();
});
afterEach(() => app.close());

const inList = (name: string) => `//section[@data-list]//button[normalize-space()="${name}"]`;
const cellAt = (column: string, row: number) =>
  `[data-list] [role="cell"][aria-label="${list.cell(column, row)}"]`;
const input = (column: string, row: number) =>
  `[data-list] input[aria-label="${list.cell(column, row)}"]`;
const textOf = (selector: string) =>
  app.run((css: string) => document.querySelector(css)?.textContent?.trim(), selector);
const cell = (column: string, row: number) => textOf(cellAt(column, row));
const colour = (row: number) =>
  app.run(
    (css: string) => document.querySelector(css)?.getAttribute('data-colour') ?? '',
    `[data-row="${row}"] [data-colour], [data-row="${row}"] [role="rowheader"]`,
  );
const marked = async () => (await app.count(`[title="${topBar.unsaved}"]`)) === 1;
const notSaved = async () => (await textOf('[data-list]'))!.includes(list.notSaved);

async function openLabel(path: string) {
  await app.answerDialog('open', path);
  await app.click(icon(topBar.open));
}

/** Opens the sample label and its list. */
async function openSample(products: Product[] = PRODUCTS, more: object = {}) {
  const paths = writeSample(app, products, more);
  await openLabel(paths.label);
  await showList(products.length);
  return paths;
}

async function showList(rows: number) {
  await app.click(`button[title="${topBar.listHint}"]`);
  await app.see(list.rows(rows));
}

/** Types a new value into a cell and leaves it with `key`. */
async function change(column: string, row: number, value: string, key: string = Key.Enter) {
  await app.click(cellAt(column, row));
  await app.fill(input(column, row), value);
  await app.press(key);
}

const save = () => app.click(inList(list.save));

test('the list of the label is shown, with a row for each product', async () => {
  await openSample();
  expect(await cell('name', 2)).toBe(PRODUCTS[1].name);
  expect(await cell('barcode', 3)).toBe(PRODUCTS[2].barcode);
  // The file's values, not the formatted ones.
  expect(await cell('price', 1)).toBe('1250000');
  await app.see('products.csv');
  expect([await marked(), await notSaved()]).toEqual([false, false]);
});

test('the pager and Page Up and Down go through the rows', async () => {
  await openSample();
  const on = async () => (await textOf('[data-pager]'))!.replace(/\s+/g, ' ');
  expect(await on()).toContain(`${pager.row} 1 ${pager.of} 3`);
  await app.click(`[data-pager] ${icon(pager.next)}`);
  expect(await on()).toContain(`${pager.row} 2 ${pager.of} 3`);
  await app.press('\uE00F'); // Page Down
  await app.press('\uE00F');
  expect(await on()).toContain(`${pager.row} 3 ${pager.of} 3`);
  await app.press('\uE00E'); // Page Up
  expect(await on()).toContain(`${pager.row} 2 ${pager.of} 3`);
  await app.click('[data-row="1"] [role="rowheader"]');
  expect(await on()).toContain(`${pager.row} 1 ${pager.of} 3`);
});

test('Enter goes down, Tab to the side, Escape takes back, and each stay is one undo step', async () => {
  const { list: file } = await openSample();
  const before = readFileSync(file);
  await app.click(cellAt('price', 1));
  await app.fill(input('price', 1), '111');
  await app.press(Key.Enter);
  await app.type(input('price', 2), '222');
  await app.press(Key.Tab);
  await app.fill(input('barcode', 2), 'wrong');
  await app.press(Key.Escape);
  expect([await cell('price', 1), await cell('price', 2), await cell('barcode', 2)]).toEqual([
    '111',
    '222',
    PRODUCTS[1].barcode,
  ]);
  // Changing the list does not make the label unsaved, and saves no file.
  expect([await marked(), await notSaved()]).toEqual([false, true]);
  expect(readFileSync(file).equals(before)).toBe(true);

  await app.press(Key.Ctrl, 'z');
  expect([await cell('price', 1), await cell('price', 2)]).toEqual(['111', '780000']);
  await app.press(Key.Ctrl, 'z');
  expect(await cell('price', 1)).toBe('1250000');
  expect(await notSaved()).toBe(false);
  await app.press(Key.Ctrl, Key.Shift, 'z');
  expect(await cell('price', 1)).toBe('111');
});

test('Ctrl+S saves only the label, Save list only the list', async () => {
  const { list: file, label } = await openSample();
  const listBefore = readFileSync(file);
  const written = readFileSync(label, 'utf8');
  await change('price', 1, '999');
  await app.press(Key.Escape);
  await app.press(Key.Ctrl, 's');
  await waitFor(() => readFileSync(label, 'utf8') !== written, 'the label to be saved');
  const labelBefore = readFileSync(label, 'utf8');
  expect(readFileSync(file).equals(listBefore)).toBe(true);
  expect(await notSaved()).toBe(true);

  await save();
  await waitFor(async () => !(await notSaved()), 'the list to be saved');
  expect(readFileSync(file, 'utf8')).toContain('999,2000000000015');
  expect(readFileSync(label, 'utf8')).toBe(labelBefore);
});

test('a list that another program changed is not overwritten', async () => {
  const { list: file } = await openSample();
  await change('price', 1, '111');
  await app.press(Key.Escape);
  const others = csv([{ ...PRODUCTS[0], price: 5 }]);
  writeFileSync(file, others);
  await save();
  await app.see('changed by another program');
  expect(readFileSync(file, 'utf8')).toBe(others);
  await app.click(button(files.ok));
  await dialogGone(app);
  // The own changes are still there.
  expect([await cell('price', 1), await notSaved()]).toEqual(['111', true]);
});

test('Read again shows the new file, and asks first if there are own changes', async () => {
  const { list: file } = await openSample();
  writeFileSync(file, csv([{ ...PRODUCTS[0], price: 5 }]));
  await app.click(inList(list.readAgain));
  await app.see(list.rows(1));
  expect(await cell('price', 1)).toBe('5');
  // The old price does not come back.
  await app.press(Key.Ctrl, 'z');
  expect(await cell('price', 1)).toBe('5');

  await change('price', 1, '7');
  await app.press(Key.Escape);
  await app.click(inList(list.readAgain));
  await app.see(unsaved.listBody);
  await app.click(button(unsaved.cancel));
  await dialogGone(app);
  expect(await cell('price', 1)).toBe('7');
  await app.click(inList(list.readAgain));
  await app.click(button(unsaved.discard));
  await dialogGone(app);
  await waitFor(async () => (await cell('price', 1)) === '5', 'the value of the file');
  expect(await notSaved()).toBe(false);
});

test.each([
  ['Save', unsaved.save, true],
  ["Don't save", unsaved.discard, false],
])('a new label with changes in the list asks: %s', async (_name, answer, written) => {
  const { list: file } = await openSample();
  await change('price', 1, '111');
  await app.press(Key.Escape);
  await app.click(icon(topBar.new));
  await app.see(unsaved.listBody);
  await app.click(button(answer));
  await dialogGone(app);
  await app.see(topBar.untitled);
  expect(readFileSync(file, 'utf8').includes(',111,')).toBe(written);
});

test('the question names the label and the list, and Save saves both', async () => {
  const { list: file, label } = await openSample();
  await change('price', 1, '111');
  await app.press(Key.Escape);
  await app.click(icon(texts.addBar('line')));
  await app.click(icon(topBar.new));
  await app.see(unsaved.bothBody);
  await app.click(button(unsaved.cancel));
  await dialogGone(app);
  expect(await marked()).toBe(true);
  await app.click(icon(topBar.new));
  await app.click(button(unsaved.save));
  await app.see(topBar.untitled);
  expect(readFileSync(file, 'utf8')).toContain(',111,');
  expect(JSON.parse(readFileSync(label, 'utf8')).objects.length).toBe(8);
});

describe('a list with wrong quotes is refused', () => {
  const broken = readFileSync(join(LISTS, 'unclosed-quote.csv'));
  const refused = async () => {
    await app.see('the quotes (") on line 2 are wrong');
    await app.click(button(files.ok));
    await dialogGone(app);
  };
  /** The list of before is still there, with its values. */
  const stays = async () => {
    await app.see(list.rows(3));
    expect(await cell('price', 1)).toBe(String(PRODUCTS[0].price));
  };

  test('when it is read again, or chosen as another list', async () => {
    const { folder, list: file } = await openSample();
    await app.answerDialog('open', copyList(folder, 'unclosed-quote.csv'));
    await app.click(inList(list.change));
    await refused();
    await stays();
    await app.see('products.csv');

    writeFileSync(file, broken);
    await app.click(inList(list.readAgain));
    await refused();
    await stays();
  });

  test('when its label is opened: the label opens without rows', async () => {
    const { list: file, label } = writeSample(app);
    writeFileSync(file, broken);
    await openLabel(label);
    await refused();
    await app.see('products.json');
    await app.see(list.rows(0));
  });
});

test('a label whose list is gone opens, and the message names the file', async () => {
  const { list: file, label } = writeSample(app);
  rmSync(file);
  await openLabel(label);
  await app.see(file);
  await app.click(button(files.ok));
  await dialogGone(app);
  await app.see('products.json');
  expect(await app.count('[data-object]')).toBe(7);
});

describe('an Excel file', () => {
  async function openExcel(name: string) {
    const { folder, label } = writeSample(app);
    const excel = copyList(folder, name);
    writeFileSync(label, JSON.stringify(listLabel(name)));
    await openLabel(label);
    await showList(3);
    return { folder, excel, label };
  }

  test.each(['products.xlsx', 'products.xls', 'products.ods'])(
    '%s is not written: the list becomes a new CSV file',
    async (name) => {
      const { folder, excel, label } = await openExcel(name);
      await change('price', 1, '111');
      await app.press(Key.Escape);
      const copy = join(folder, 'copy.csv');
      // Cancel saves nothing.
      await app.answerDialog('save', null);
      await save();
      await sleep(300);
      expect([existsSync(copy), await notSaved()]).toEqual([false, true]);

      await app.answerDialog('save', copy);
      await save();
      await app.see('copy.csv');
      expect(readFileSync(copy, 'utf8')).toContain('111,2000000000015');
      // From now on the CSV file is the list.
      await change('price', 1, '222');
      await app.press(Key.Escape);
      await save();
      await waitFor(async () => !(await notSaved()), 'saved in place');
      expect(readFileSync(copy, 'utf8')).toContain('222,2000000000015');
      await app.press(Key.Ctrl, 's');
      await waitFor(
        () => JSON.parse(readFileSync(label, 'utf8')).list.file === 'copy.csv',
        'the label with the new list',
      );
      expect(readFileSync(excel).equals(readFileSync(join(LISTS, name)))).toBe(true);
    },
  );

  test.each(['products.xlsx', 'products.xls', 'products.ods'])(
    '%s stays byte for byte after column settings, Read again and a print',
    async (name) => {
      const { excel, label } = await openExcel(name);
      await app.click(`[data-list] [role="columnheader"] ${icon(list.settings('price'))}`);
      await app.click(`//div[@role="dialog"]//button[normalize-space()="123"]`);
      await app.click(`//div[@role="dialog"]//button[normalize-space()="${column.done}"]`);
      await dialogGone(app);
      await app.press(Key.Ctrl, 's');
      await waitFor(
        () => !JSON.parse(readFileSync(label, 'utf8')).columns.price.persian_digits,
        'the label with the new column settings',
      );
      await app.click(inList(list.readAgain));
      await app.click(button(topBar.print));
      const submit = '[role="dialog"] button[type="submit"]';
      await waitFor(
        () =>
          app.run(
            (css: string) => document.querySelector<HTMLButtonElement>(css)?.disabled === false,
            submit,
          ),
        'Print to be on',
      );
      await app.click(submit);
      await dialogGone(app);
      expect(app.printed()).toBeDefined();
      expect(readFileSync(excel).equals(readFileSync(join(LISTS, name)))).toBe(true);
    },
  );

  test('another sheet can be chosen, and the file stays as it is', async () => {
    const { excel } = await openExcel('products.xlsx');
    await app.click(`[data-list] ${icon(list.sheet)}`);
    await app.click(`[role="option"][data-value="Second sheet"]`);
    await app.see(list.rows(2));
    expect([await cell('name', 1), await cell('price', 2)]).toEqual(['other', '6']);
    expect(readFileSync(excel).equals(readFileSync(join(LISTS, 'products.xlsx')))).toBe(true);
    expect(await marked()).toBe(true);
  });
});

test('rows that cannot be printed are red, rows to look at are yellow', async () => {
  const long = 'زعفران سرگل ممتاز صادراتی قائنات در جعبه خاتم کاری اصفهان';
  await openSample([
    PRODUCTS[0],
    { ...PRODUCTS[1], barcode: '20000000000' },
    { ...PRODUCTS[2], name: long },
  ]);
  await waitFor(async () => (await colour(2)) === 'red', 'the red row');
  await waitFor(async () => (await colour(3)) === 'yellow', 'the yellow row');
  expect(await colour(1)).toBe('');
  const title = await app.run(
    (css: string) => document.querySelector(css)?.getAttribute('title') ?? '',
    cellAt('barcode', 2),
  );
  expect(title).not.toBe('');
  await app.click(`[data-pager] ${icon(pager.red(1))}`);
  expect((await textOf('[data-pager]'))!.replace(/\s+/g, ' ')).toContain(`2 ${pager.of} 3`);
  await app.click(`[data-pager] ${icon(pager.yellow(1))}`);
  expect((await textOf('[data-pager]'))!.replace(/\s+/g, ' ')).toContain(`3 ${pager.of} 3`);

  // Fixed, the row is white again.
  await change('barcode', 2, PRODUCTS[1].barcode);
  await app.press(Key.Escape);
  await waitFor(async () => (await colour(2)) === '', 'the row to be fine');
  expect(await app.count(`[data-pager] ${icon(pager.red(1))}`)).toBe(0);
  expect(await app.count(DIALOG)).toBe(0);
});
