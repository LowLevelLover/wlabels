// Undo, redo and "not saved" for the list.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as backend from '$lib/backend';
import type { Table } from '$lib/backend';
import { editor } from '$lib/editor.svelte';
import { files } from '$lib/files.svelte';
import { emptyLabel, newObject } from '$lib/label';
import { texts } from '$lib/texts';

vi.mock('$lib/backend', () => ({
  openLabel: vi.fn(),
  saveLabel: vi.fn(),
  readList: vi.fn(),
  saveList: vi.fn(),
}));

const table = (...prices: string[]): Table => ({
  names: ['name', 'price'],
  rows: prices.map((price, i) => [`p${i + 1}`, price]),
});
const read = (of: Table) => ({ table: of, sheets: [] });
const prices = () => editor.table.rows.map((row) => row[1]);

/** As the window changes a cell: the other rows stay the same arrays. */
function setPrice(row: number, price: string) {
  const { names, rows } = editor.table;
  editor.changeTable({ names, rows: rows.map((old, i) => (i === row ? [old[0], price] : old)) });
}

beforeEach(() => {
  vi.resetAllMocks();
  editor.newLabel();
});

/** A label with a list of these prices, as after opening it. */
async function openWith(...values: string[]) {
  vi.mocked(backend.openLabel).mockResolvedValue({ ...emptyLabel(), list: { file: '/l/a.csv' } });
  vi.mocked(backend.readList).mockResolvedValue(read(table(...values)));
  await editor.open('/l/label.json');
}

test('a label without a list has one row and no columns', () => {
  expect(editor.table).toEqual({ names: [], rows: [[]] });
  expect(editor.listUnsaved).toBe(false);
});

test('a change of the list is one step of undo and does not make the label unsaved', async () => {
  await openWith('10', '20');
  const first = editor.table;
  setPrice(0, '11');
  expect([prices(), editor.listUnsaved, editor.unsaved]).toEqual([['11', '20'], true, false]);
  // The old table and the rows that did not change are left as they were.
  expect(first.rows[0][1]).toBe('10');
  expect(editor.table.rows[1]).toBe(first.rows[1]);

  editor.undo();
  expect([prices(), editor.listUnsaved, editor.canUndo]).toEqual([['10', '20'], false, false]);
  editor.redo();
  expect([prices(), editor.listUnsaved]).toEqual([['11', '20'], true]);
});

test('one stay in a cell is one step, and no change is none', async () => {
  await openWith('10');
  editor.begin();
  for (const typed of ['1', '12', '120']) setPrice(0, typed);
  editor.end();
  editor.undo();
  expect([prices(), editor.canUndo]).toEqual([['10'], false]);
  editor.redo();

  // Typed and taken back with Escape: nothing to undo, and redo stays.
  editor.undo();
  editor.begin();
  setPrice(0, '999');
  setPrice(0, '10');
  editor.end();
  expect([editor.canUndo, editor.canRedo, editor.listUnsaved]).toEqual([false, true, false]);
});

describe('the file is read again and holds other prices', () => {
  test('undo never brings the old prices back', async () => {
    await openWith('10', '20');
    setPrice(0, '11');
    editor.add(newObject('qr', editor.label));
    setPrice(1, '21');
    editor.add(newObject('qr', editor.label));
    editor.undo();

    const newer = table('100', '200');
    expect(editor.readAgain(read(newer))).toBe(true);
    expect([prices(), editor.listUnsaved]).toEqual([['100', '200'], false]);

    let steps = 0;
    while (editor.canRedo) {
      editor.redo();
      steps += 1;
      expect(prices()).toEqual(['100', '200']);
    }
    while (editor.canUndo) {
      editor.undo();
      expect(prices()).toEqual(['100', '200']);
      expect(editor.listUnsaved).toBe(false);
    }
    // The two steps of the label are still there, those of the list are gone.
    expect([steps, editor.label.objects.length]).toEqual([1, 0]);
    let redone = 0;
    while (editor.canRedo) {
      editor.redo();
      redone += 1;
    }
    expect([redone, editor.label.objects.length]).toEqual([2, 2]);
  });

  test('a file that is the same keeps the undo steps', async () => {
    await openWith('10');
    setPrice(0, '11');
    editor.undo();
    expect(editor.readAgain(read(table('10')))).toBe(false);
    expect(editor.canRedo).toBe(true);
  });

  test('changes that were not saved are given up', async () => {
    await openWith('10');
    setPrice(0, '11');
    expect(editor.readAgain(read(table('10')))).toBe(true);
    expect([prices(), editor.listUnsaved, editor.canUndo]).toEqual([['10'], false, false]);
  });
});

describe('another list', () => {
  test('undo never puts the rows or the file of the old list back', async () => {
    await openWith('10');
    setPrice(0, '11');
    editor.add(newObject('qr', editor.label));

    editor.useList({ file: '/l/b.csv' }, read(table('7', '8')));
    expect([prices(), editor.label.list, editor.unsaved, editor.listUnsaved]).toEqual([
      ['7', '8'],
      { file: '/l/b.csv' },
      true,
      false,
    ]);
    while (editor.canUndo) {
      editor.undo();
      expect([prices(), editor.label.list, editor.unsaved]).toEqual([
        ['7', '8'],
        { file: '/l/b.csv' },
        true,
      ]);
    }
  });

  test('the list can be taken away, and undo does not bring it back', async () => {
    await openWith('10');
    setPrice(0, '11');
    editor.add(newObject('qr', editor.label));
    editor.useList(undefined);
    const none = { names: [], rows: [[]] };
    expect([editor.table, editor.label.list, editor.unsaved]).toEqual([none, undefined, true]);
    while (editor.canUndo) {
      editor.undo();
      expect([editor.table, editor.label.list]).toEqual([none, undefined]);
    }
    while (editor.canRedo) {
      editor.redo();
      expect([editor.table, editor.label.list]).toEqual([none, undefined]);
    }
  });

  test('a new label has no list', async () => {
    await openWith('10');
    editor.newLabel();
    expect([editor.table.rows, editor.label.list, editor.listUnsaved]).toEqual([
      [[]],
      undefined,
      false,
    ]);
  });
});

test('the settings of a column are part of undo, the file of the list is not', async () => {
  await openWith('10');
  const columns = () => editor.label.columns ?? {};
  editor.change((label) => (label.columns = { price: { show: 'number', thousands: true } }));
  expect(editor.unsaved).toBe(true);
  editor.undo();
  expect([columns(), editor.unsaved]).toEqual([{}, false]);
  editor.redo();
  expect(columns()).toEqual({ price: { show: 'number', thousands: true } });

  editor.useList({ file: '/l/b.csv' }, read(table('7')));
  editor.undo();
  expect([columns(), editor.label.list, prices()]).toEqual([{}, { file: '/l/b.csv' }, ['7']]);
});

describe('saving the list', () => {
  test('over its own file, the table that was read goes along', async () => {
    await openWith('10');
    setPrice(0, '11');
    vi.mocked(backend.readList).mockResolvedValue(read(table('11')));
    await editor.writeList('/l/a.csv');
    expect(backend.saveList).toHaveBeenCalledWith('/l/a.csv', table('11'), table('10'));
    expect([editor.listUnsaved, editor.unsaved]).toEqual([false, false]);

    // The next save compares with what was saved now.
    setPrice(0, '12');
    vi.mocked(backend.readList).mockResolvedValue(read(table('12')));
    await editor.writeList('/l/a.csv');
    expect(backend.saveList).toHaveBeenLastCalledWith('/l/a.csv', table('12'), table('11'));
  });

  test('to a new file, that file is the list from then on', async () => {
    await openWith('10');
    setPrice(0, '11');
    vi.mocked(backend.readList).mockResolvedValue(read(table('11')));
    await editor.writeList('/l/new.csv');
    expect(backend.saveList).toHaveBeenCalledWith('/l/new.csv', table('11'), undefined);
    expect([editor.label.list, editor.listUnsaved, editor.unsaved]).toEqual([
      { file: '/l/new.csv' },
      false,
      true,
    ]);
  });

  test('a failed save keeps the changes, the file and the old table', async () => {
    await openWith('10');
    setPrice(0, '11');
    vi.mocked(backend.saveList).mockRejectedValue('The list was changed by another program.');
    await expect(editor.writeList('/l/a.csv')).rejects.toContain('another program');
    expect([prices(), editor.listUnsaved, editor.label.list]).toEqual([
      ['11'],
      true,
      { file: '/l/a.csv' },
    ]);
    // The old table is still the one that the file is compared with.
    await expect(editor.writeList('/l/a.csv')).rejects.toBeTruthy();
    expect(backend.saveList).toHaveBeenLastCalledWith('/l/a.csv', table('11'), table('10'));
  });

  test('a change while saving stays unsaved', async () => {
    await openWith('10');
    setPrice(0, '11');
    let done = () => {};
    vi.mocked(backend.saveList).mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    vi.mocked(backend.readList).mockResolvedValue(read(table('11')));
    const saving = editor.writeList('/l/a.csv');
    setPrice(0, '12');
    done();
    await saving;
    expect([prices(), editor.listUnsaved]).toEqual([['12'], true]);
  });

  test('saving the label leaves the list unsaved', async () => {
    await openWith('10');
    setPrice(0, '11');
    await editor.save('/l/label.json');
    expect(editor.listUnsaved).toBe(true);
    expect(backend.saveList).not.toHaveBeenCalled();
  });
});

test('a label whose list cannot be read is opened, with no rows', async () => {
  vi.mocked(backend.openLabel).mockResolvedValue({ ...emptyLabel(), list: { file: '/l/gone.csv' } });
  vi.mocked(backend.readList).mockRejectedValue('Could not read /l/gone.csv: not found');
  expect(await editor.open('/l/label.json')).toBe(
    texts.list.missing('/l/gone.csv', 'Could not read /l/gone.csv: not found'),
  );
  expect([editor.path, editor.table.rows, editor.label.list]).toEqual([
    '/l/label.json',
    [],
    { file: '/l/gone.csv' },
  ]);
  expect([editor.unsaved, editor.listUnsaved]).toEqual([false, false]);
});

// What protects from old prices on paper. `true` of `listUnchanged` prints.
describe('the file of the list is read before a print', () => {
  beforeEach(() => (files.error = undefined));

  test.each([
    ['the same file', '10', false, true, undefined, '10'],
    ['the same file, with own changes', '10', true, true, undefined, '99'],
    ['another price', '11', false, false, texts.list.changed, '11'],
    ['another price, with own changes', '11', true, false, texts.list.changedUnsaved, '99'],
  ])('%s', async (_, inFile, own, mayPrint, message, shown) => {
    await openWith('10');
    if (own) setPrice(0, '99');
    vi.mocked(backend.readList).mockResolvedValue(read(table(inFile)));
    expect(await files.listUnchanged()).toBe(mayPrint);
    expect([files.error, prices()]).toEqual([message, [shown]]);
  });

  test('a file that cannot be read stops the print', async () => {
    await openWith('10');
    vi.mocked(backend.readList).mockRejectedValue('not found');
    expect(await files.listUnchanged()).toBe(false);
    expect(files.error).toBe(texts.list.unreadable('/l/a.csv', 'not found'));
  });
});
