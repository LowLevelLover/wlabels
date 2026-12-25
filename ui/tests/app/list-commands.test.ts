// The commands for lists, in the real app: what is read, what may be written,
// and what reaches the printer. `lp` is the fake one: see the driver.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { App, PRINTERS } from './driver';
import { commandBytes, copyList, csv, LISTS, manyProducts, parseJob } from './list';
import { PRODUCTS, rowsOf, typedLabel, writeSample, type Product } from './list';

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(app.folder, 'commands-'));
  rmSync(join(app.folder, 'args'), { force: true });
});
const file = (name: string) => join(folder, name);

const readList = (path: string, sheet?: string) => app.invoke<any>('read_list', { path, sheet });
const saveList = (path: string, table: unknown, old?: unknown) =>
  app.invoke('save_list', { path, table, old });
const printLabels = (label: unknown, values: unknown, labels: object[], printer = PRINTERS[0]) =>
  app.invoke('print_labels', { label, values, labels, printer });

/** The label of the design with a list of these products, and its values. */
async function prepared(products: Product[] = PRODUCTS, more: object = {}) {
  const paths = writeSample(app, products, more);
  const label = await app.invoke<any>('open_label', { path: paths.label });
  const { table } = await readList(label.list.file);
  const values = await app.invoke<any>('calculate', {
    table,
    columns: label.columns,
    today: new Date().toLocaleDateString('sv'),
  });
  return { ...paths, label, table, values };
}

const each = (rows: number[], copies = 1) => rows.map((row) => ({ row, copies }));

describe('the list of a label file', () => {
  const listOf = (path: string) => JSON.parse(readFileSync(path, 'utf8')).list;
  const labelWith = (list: object) => ({
    width_mm: 50,
    height_mm: 30,
    gap_mm: 2,
    list,
    objects: [],
  });
  const save = (path: string, list: object) =>
    app.invoke('save_label', { path, label: labelWith(list) });
  const open = async (path: string) => (await app.invoke<any>('open_label', { path })).list;

  test.each([
    ['in the folder of the label', 'a.csv', 'a.csv'],
    ['below it', 'lists/a.csv', 'lists/a.csv'],
  ])('%s is written without the folder and read with it', async (_name, list, written) => {
    mkdirSync(file('lists'));
    await save(file('label.json'), { file: file(list), sheet: 'S' });
    expect(listOf(file('label.json'))).toEqual({ file: written, sheet: 'S' });
    expect(await open(file('label.json'))).toEqual({ file: file(list), sheet: 'S' });
  });

  test('outside the folder of the label it keeps the full path', async () => {
    mkdirSync(file('labels'));
    for (const list of [file('a.csv'), file('labels-old/a.csv')]) {
      await save(file('labels/label.json'), { file: list });
      expect(listOf(file('labels/label.json'))).toEqual({ file: list });
      expect(await open(file('labels/label.json'))).toEqual({ file: list });
    }
  });
});

describe('printing rows', () => {
  test('every row has its own values, in the order and number that were asked', async () => {
    const { label, values } = await prepared();
    await printLabels(label, values, [
      { row: 2, copies: 2 },
      { row: 0, copies: 1 },
      { row: 2, copies: 1 },
      { row: 1, copies: 3 },
    ]);
    const sent = app.printed()!;
    expect(sent.args).toBe(`-d\n${PRINTERS[0]}\n-o\nraw\n`);
    expect(rowsOf(app, sent.bytes, PRODUCTS)).toEqual([
      [3, 2],
      [1, 1],
      [3, 1],
      [2, 3],
    ]);
  });

  test('the job starts once, and one label is the same bytes as the command sends', async () => {
    const { label, values } = await prepared();
    await printLabels(label, values, each([0, 1, 2]));
    const job = app.printed()!.bytes;
    const alone = PRODUCTS.map((product) => commandBytes(app, typedLabel(product)));
    const { start } = parseJob(alone[0]);
    // Each job of one label is the start and its label.
    const expected = Buffer.concat([
      Buffer.from(start, 'latin1'),
      ...alone.map((bytes) => bytes.subarray(start.length)),
    ]);
    expect(job.equals(expected)).toBe(true);

    await printLabels(label, values, each([1]));
    expect(app.printed()!.bytes.equals(alone[1])).toBe(true);
  });

  test.each([
    ['11 digits', { barcode: '20000000000' }, 'needs'],
    ['12 digits', { barcode: '200000000002' }, ''],
    ['a wrong last digit', { barcode: '2000000000023' }, ''],
    ['no barcode', { barcode: '' }, ''],
    ['a price that is no number', { price: 'soon' as never }, ''],
    ['an error from Excel', { weight: '#N/A' }, ''],
    ['a name that does not fit at all', { name: 'ب'.repeat(3000) }, ''],
  ])('one row with %s sends nothing and names the row', async (_name, wrong, part) => {
    const products = [PRODUCTS[0], { ...PRODUCTS[1], ...wrong }, PRODUCTS[2]];
    const { label, values } = await prepared(products);
    await expect(printLabels(label, values, each([0, 1, 2]))).rejects.toThrow(
      new RegExp(`Row 2: .*${part}`),
    );
    expect(app.printed()).toBeUndefined();
    // The other rows can be printed.
    await printLabels(label, values, each([0, 2]));
    expect(rowsOf(app, app.printed()!.bytes, PRODUCTS)).toEqual([
      [1, 1],
      [3, 1],
    ]);
  });

  test('a name that the list does not have sends nothing', async () => {
    const { label, values } = await prepared();
    label.objects[1].text = '{prise}';
    await expect(printLabels(label, values, each([0]))).rejects.toThrow(/Row 1: .*prise/);
    expect(app.printed()).toBeUndefined();
  });

  test('wrong wishes do not reach lp', async () => {
    const { label, values } = await prepared();
    for (const [labels, printer] of [
      [[], PRINTERS[0]],
      [[{ row: 0, copies: 0 }], PRINTERS[0]],
      [[{ row: 3, copies: 1 }], PRINTERS[0]],
      [[{ row: -1, copies: 1 }], PRINTERS[0]],
      [[{ row: 0, copies: 1.5 }], PRINTERS[0]],
      [each([0, 1], 5000), PRINTERS[0]],
      [[{ row: 0, copies: 4294967295 }, { row: 1, copies: 2 }], PRINTERS[0]],
      [each([0]), '  '],
    ] as const) {
      await expect(printLabels(label, values, [...labels], printer), JSON.stringify(labels))
        .rejects.toThrow();
    }
    expect(app.printed()).toBeUndefined();
  });

  test('9999 labels are the most of one job', async () => {
    const { label, values } = await prepared();
    await printLabels(label, values, [
      { row: 0, copies: 5000 },
      { row: 1, copies: 4999 },
    ]);
    expect(parseJob(app.printed()!.bytes).labels.map((l) => l.copies)).toEqual([5000, 4999]);
  });

  test('200 rows are one job with 200 different labels', async () => {
    const products = manyProducts(200);
    const { label, values } = await prepared(products);
    await printLabels(label, values, each(products.map((_, i) => i)));
    const { labels } = parseJob(app.printed()!.bytes);
    expect(labels.length).toBe(200);
    expect(new Set(labels.map((l) => l.dots.toString('base64'))).size).toBe(200);
  }, 60_000);
});

describe('writing a list', () => {
  const table = { names: ['name', 'price'], rows: [['a', '1']] };
  const newer = { names: ['name', 'price'], rows: [['a', '2']] };

  test.each(['a.xlsx', 'a.xlsm', 'a.xls', 'a.ods', 'a.json', 'a', 'A.XLSX', 'a.csv.xlsx'])(
    '%s is never written',
    async (name) => {
      writeFileSync(file(name), 'mine');
      await expect(saveList(file(name), table)).rejects.toThrow('.csv');
      expect(readFileSync(file(name), 'utf8')).toBe('mine');
      expect(existsSync(file(`${name}.wlabels-tmp`))).toBe(false);
    },
  );

  test('an Excel file is not written through a link with the name of a CSV file', async () => {
    const excel = copyList(folder, 'products.xlsx');
    symlinkSync(excel, file('looks.csv'));
    const before = readFileSync(excel);
    const { table: read } = await readList(excel);
    for (const old of [undefined, read]) {
      await expect(saveList(file('looks.csv'), newer, old)).rejects.toThrow();
    }
    expect(readFileSync(excel).equals(before)).toBe(true);
  });

  test.each(['products.xlsx', 'products.xls', 'products.ods'])(
    '%s stays byte for byte when it is read and saved as a CSV file',
    async (name) => {
      const excel = copyList(folder, name);
      const read = await readList(excel);
      await readList(excel, 'Second sheet');
      await saveList(file('copy.csv'), read.table);
      expect(readFileSync(excel).equals(readFileSync(join(LISTS, name)))).toBe(true);
      expect((await readList(file('copy.csv'))).table).toEqual(read.table);
    },
  );

  test('a file that changed since it was read is not overwritten', async () => {
    writeFileSync(file('a.csv'), 'name;price\r\na;1\r\n');
    const { table: read } = await readList(file('a.csv'));
    const others = 'name;price\r\na;1\r\nb;9\r\n';
    writeFileSync(file('a.csv'), others);
    await expect(saveList(file('a.csv'), newer, read)).rejects.toThrow('changed');
    expect(readFileSync(file('a.csv'), 'utf8')).toBe(others);

    // A file that cannot be read by now is not overwritten either.
    const unreadable = readFileSync(join(LISTS, 'cp1256.csv'));
    writeFileSync(file('a.csv'), unreadable);
    await expect(saveList(file('a.csv'), newer, read)).rejects.toThrow();
    expect(readFileSync(file('a.csv')).equals(unreadable)).toBe(true);
  });

  test('an unchanged file is written in place with its separator', async () => {
    writeFileSync(file('a.csv'), 'name;price\r\na;1\r\n');
    const { table: read } = await readList(file('a.csv'));
    await saveList(file('a.csv'), newer, read);
    expect(readFileSync(file('a.csv'), 'utf8')).toMatch(/^name;price\r?\na;2\r?\n$/);
    expect(existsSync(file('a.csv.wlabels-tmp'))).toBe(false);
  });

  test('a new file has a BOM and commas, and a failed write leaves the old one', async () => {
    await saveList(file('new.csv'), table);
    expect(readFileSync(file('new.csv'), 'utf8')).toMatch(/^\uFEFFname,price\r?\na,1\r?\n$/);
    mkdirSync(file('new.csv.wlabels-tmp'));
    await expect(saveList(file('new.csv'), newer)).rejects.toThrow('Could not save');
    expect(readFileSync(file('new.csv'), 'utf8')).toContain('a,1');
  });

  test('a link to a CSV file stays a link', async () => {
    writeFileSync(file('real.csv'), csv(PRODUCTS));
    symlinkSync(file('real.csv'), file('link.csv'));
    await saveList(file('link.csv'), table);
    copyFileSync(file('real.csv'), file('copy.csv'));
    expect((await readList(file('copy.csv'))).table).toEqual(table);
    expect((await readList(file('link.csv'))).table).toEqual(table);
  });
});
