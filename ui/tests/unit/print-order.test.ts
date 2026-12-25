// Which rows are printed and in which order. Rows count from 0 in the code and
// from 1 for the user.
import { describe, expect, test } from 'vitest';
import { chosenRows, labelOrder, typedRows, wholeNumber } from '$lib/print-order';

test('a whole number is digits and nothing else', () => {
  expect(['0', '3', ' 12 ', '۱۲', '٤'].map(wholeNumber)).toEqual([0, 3, 12, 12, 4]);
  for (const wrong of ['', ' ', '1,000', '1.5', '۱٫۵', '-1', '+1', '1e3', '1 2', 'x', '0x1']) {
    expect(wholeNumber(wrong), wrong).toBeUndefined();
  }
});

describe('typed rows', () => {
  test.each([
    ['1-5, 8', [0, 1, 2, 3, 4, 7]],
    ['۱-۵، ۸', [0, 1, 2, 3, 4, 7]],
    ['8,1-3', [0, 1, 2, 7]],
    // Each row once, in the order of the list.
    ['3, 3, 1-3, 2', [0, 1, 2]],
    ['4-4', [3]],
    ['1–3', [0, 1, 2]],
    [' 2 - 4 ', [1, 2, 3]],
    ['2,', [1]],
  ])('%s', (text, rows) => {
    expect(typedRows(text, 8)).toEqual(rows);
  });

  test.each(['', ' ', ',', '0', '9', '1-9', '0-2', '5-3', '1-', '-3', '1-2-3', 'a', '1.5', '1;2',
    '1 2', '2, x', '1-99999999999999999999', '99999999999999999999'])(
    '"%s" is refused as a whole',
    (text) => {
      expect(typedRows(text, 8)).toBeUndefined();
    },
  );
});

describe('the chosen rows', () => {
  const list = { count: 6, current: 3, ticked: new Set([4, 0, 3]), typed: '6,2-3' };

  test.each([
    ['all', 'all', [0, 1, 2, 3, 4, 5]],
    ['current', 'all', [3]],
    ['ticked', 'all', [0, 3, 4]],
    ['typed', 'all', [1, 2, 5]],
    // Odd and even are the numbers that the user sees.
    ['all', 'odd', [0, 2, 4]],
    ['all', 'even', [1, 3, 5]],
    ['ticked', 'even', [3]],
    ['typed', 'odd', [2]],
    ['current', 'odd', []],
  ] as const)('%s, %s', (which, parity, rows) => {
    expect(chosenRows(which, parity, list)).toEqual(rows);
  });

  test('nothing is chosen from wrong typing or an empty list', () => {
    expect(chosenRows('typed', 'even', { ...list, typed: '7' })).toBeUndefined();
    const empty = { count: 0, current: 0, ticked: [], typed: '' };
    for (const which of ['all', 'current', 'ticked'] as const) {
      expect(chosenRows(which, 'all', empty), which).toEqual([]);
    }
  });
});

describe('the order of the labels', () => {
  const copies = [2, 1, 0, 3];
  const order = (together: boolean, lastFirst: boolean) =>
    labelOrder([0, 1, 2, 3], (row) => copies[row], together, lastFirst).map(
      ({ row, copies }) => `${row}x${copies}`,
    );

  test('1 1 2 2', () => {
    expect(order(true, false)).toEqual(['0x2', '1x1', '3x3']);
    expect(order(true, true)).toEqual(['3x3', '1x1', '0x2']);
  });

  test('1 2 1 2 goes round while a row has copies left', () => {
    expect(order(false, false)).toEqual(['0x1', '1x1', '3x1', '0x1', '3x1', '3x1']);
    expect(order(false, true)).toEqual(['3x1', '1x1', '0x1', '3x1', '0x1', '3x1']);
  });

  test('the rows are left as they were, and no copies means no label', () => {
    const rows = [0, 1, 2];
    labelOrder(rows, () => 1, true, true);
    expect(rows).toEqual([0, 1, 2]);
    for (const together of [true, false]) {
      expect(labelOrder(rows, () => 0, together, false)).toEqual([]);
      expect(labelOrder([], () => 1, together, false)).toEqual([]);
    }
  });
});
