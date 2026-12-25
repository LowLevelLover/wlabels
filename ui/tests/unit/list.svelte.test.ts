// When the rows of the list are calculated and checked again, which decides how
// soon Print is on in the print window.
import { open } from '@tauri-apps/plugin-dialog';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as backend from '$lib/backend';
import type { Table, Values } from '$lib/backend';
import { editor } from '$lib/editor.svelte';
import { files } from '$lib/files.svelte';
import { emptyLabel } from '$lib/label';
import { list } from '$lib/list.svelte';

// The others, such as `today`, stay as they are.
vi.mock('$lib/backend', async (original) => ({
  ...(await original<typeof backend>()),
  openLabel: vi.fn(),
  readList: vi.fn(),
  calculate: vi.fn(),
  checkRows: vi.fn(),
}));

// The window of the system that asks for a file.
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));

const TABLE: Table = { names: ['price'], rows: [['10'], ['20']] };

const day = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
};

/** As the app does it, with a `today` column of the day of the call. */
const calculated = (table: Table): Values => ({
  names: [...table.names, 'today'],
  rows: table.rows.map((row) => [...row, day()].map((text) => ({ plain: text, shown: text }))),
});

/** Long enough for a check and for its results to show. */
const wait = () => vi.advanceTimersByTimeAsync(1000);

let stop: () => void;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 25, 23, 50));
  // `leaveField` asks for the field that has the focus.
  vi.stubGlobal('document', { activeElement: null });
  vi.mocked(backend.openLabel).mockResolvedValue({ ...emptyLabel(), list: { file: '/l/a.csv' } });
  vi.mocked(backend.readList).mockResolvedValue({ table: TABLE, sheets: [] });
  vi.mocked(backend.calculate).mockImplementation(async (table) => calculated(table));
  vi.mocked(backend.checkRows).mockImplementation(async (_, values, onrow) => {
    values.rows.forEach((_, row) => onrow(row, []));
  });
  files.error = undefined;
  files.printDialogOpen = false;
  list.reset();
  await editor.open('/l/label.json');
  stop = $effect.root(() => list.watch());
  await wait();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('opening the print window again calculates and checks only on another day', async () => {
  expect([list.checking, list.problems]).toEqual([false, [[], []]]);
  vi.mocked(backend.calculate).mockClear();
  vi.mocked(backend.checkRows).mockClear();

  await files.askPrint();
  expect([files.printDialogOpen, list.checking]).toEqual([true, false]);
  await wait();
  expect(backend.calculate).not.toHaveBeenCalled();
  expect(backend.checkRows).not.toHaveBeenCalled();

  files.printDialogOpen = false;
  vi.setSystemTime(new Date(2026, 11, 26, 0, 10));
  await files.askPrint();
  await wait();
  expect(vi.mocked(backend.calculate).mock.calls.map(([table]) => table.rows)).toEqual([
    TABLE.rows,
  ]);
  expect(list.values!.rows.map((row) => row[1].plain)).toEqual(['2026-12-26', '2026-12-26']);
  expect(backend.checkRows).toHaveBeenCalledOnce();
  expect(list.checking).toBe(false);
});

test('an older calculation that fails late says nothing and does not end the check', async () => {
  const calls: { fail: (message: string) => void; finish: () => void }[] = [];
  vi.mocked(backend.calculate).mockImplementation(
    (table) =>
      new Promise((resolve, reject) => {
        calls.push({ fail: reject, finish: () => resolve(calculated(table)) });
      }),
  );
  list.setCell(0, 0, '11');
  await wait();
  list.setCell(0, 0, '12');
  await wait();
  expect(calls.length).toBe(2);

  calls[0].fail('too old');
  await wait();
  expect.soft(files.error).toBeUndefined();
  // Print is off as long as this is true.
  expect.soft(list.checking).toBe(true);

  calls[1].finish();
  await wait();
  expect([list.checking, list.values!.rows[0][0].plain]).toEqual([false, '12']);
});

test('a calculation that fails keeps Print off until the next change', async () => {
  vi.mocked(backend.calculate).mockRejectedValueOnce('no');
  list.setCell(0, 0, '11');
  await wait();
  // Print is off as long as this is true.
  expect([files.error, list.checking]).toEqual(['no', true]);

  list.setCell(0, 0, '12');
  await wait();
  expect([list.checking, list.values!.rows[0][0].plain]).toEqual([false, '12']);
});

test('a label that is broken when it is opened again leaves everything, and Print on', async () => {
  vi.mocked(open).mockResolvedValue('/l/label.json');
  vi.mocked(backend.openLabel).mockRejectedValue('Could not read /l/label.json: broken');
  const label = editor.label;

  await files.openLabel();
  await wait();
  expect(files.error).toBe('Could not read /l/label.json: broken');
  expect(editor.label).toBe(label);
  // Print is off as long as this is true or a row has no result.
  expect([list.checking, list.problems]).toEqual([false, [[], []]]);
});
