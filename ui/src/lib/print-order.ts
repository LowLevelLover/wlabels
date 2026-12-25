// Which rows are printed, and in which order the labels come out. Rows count
// from 0 here; the user counts from 1.

import { parseNumber } from './components/settings/fields';

export type Which = 'all' | 'current' | 'ticked' | 'typed';
export type Parity = 'all' | 'odd' | 'even';

/** What the user chose for a print. */
export type Choices = {
  which: Which;
  /** The rows typed by hand, such as "1-5, 8". */
  typed: string;
  parity: Parity;
  /** The copies of each row come from a column, or are the same for all. */
  source: 'column' | 'fixed';
  column: string;
  /** The number typed for all rows. */
  fixed: string;
  /** 1 1 2 2, not 1 2 1 2. */
  together: boolean;
  lastFirst: boolean;
};

/** A whole number of 0 or more, also in Persian digits. Not set for anything
    else, so that "1,000" is never taken as 1. */
export function wholeNumber(text: string): number | undefined {
  return /^\s*\p{Nd}+\s*$/u.test(text) ? parseNumber(text) : undefined;
}

/** The rows that a text like "1-5, 8" names, in the order of the list and each
    once. Not set if the text is wrong or names a row that is not there. */
export function typedRows(text: string, count: number): number[] | undefined {
  const rows = new Set<number>();
  const parts = text.split(/[,،]/).filter((part) => part.trim() !== '');
  for (const part of parts) {
    const ends = part.split(/[-–]/).map(wholeNumber);
    const first = ends[0];
    const last = ends[ends.length - 1];
    if (ends.length > 2 || first === undefined || last === undefined) return;
    if (first < 1 || last < first || last > count) return;
    for (let number = first; number <= last; number++) rows.add(number - 1);
  }
  if (rows.size === 0) return;
  return [...rows].sort((a, b) => a - b);
}

/** The rows to print, in the order of the list. Not set if the typed rows are
    wrong. */
export function chosenRows(
  which: Which,
  parity: Parity,
  list: { count: number; current: number; ticked: Iterable<number>; typed: string },
): number[] | undefined {
  let rows: number[] | undefined;
  if (which === 'all') rows = Array.from({ length: list.count }, (_, row) => row);
  else if (which === 'current') rows = list.current < list.count ? [list.current] : [];
  else if (which === 'ticked') rows = [...list.ticked].sort((a, b) => a - b);
  else rows = typedRows(list.typed, list.count);

  // Odd and even go by the number that the user sees.
  if (parity === 'all') return rows;
  return rows?.filter((row) => (row + 1) % 2 === (parity === 'odd' ? 1 : 0));
}

/**
 * The labels in the order they come out. `together` gives 1 1 2 2; else it is
 * 1 2 1 2, one round after the other, where a row takes part as long as it has
 * copies left. A row with 0 copies gives no label.
 */
export function labelOrder(
  rows: number[],
  copiesOf: (row: number) => number,
  together: boolean,
  lastFirst: boolean,
): { row: number; copies: number }[] {
  let left = (lastFirst ? [...rows].reverse() : rows).filter((row) => copiesOf(row) > 0);
  if (together) return left.map((row) => ({ row, copies: copiesOf(row) }));

  const labels = [];
  for (let round = 1; left.length > 0; round++) {
    for (const row of left) labels.push({ row, copies: 1 });
    left = left.filter((row) => copiesOf(row) > round);
  }
  return labels;
}
