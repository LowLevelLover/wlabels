// What the fields of the settings share.

import { editor } from '$lib/editor.svelte';
import type { LabelObject } from '$lib/label';
import { texts } from '$lib/texts';

/** Changes fields of one object, so that undo knows about it. */
export function changeObject(object: LabelObject, values: Partial<LabelObject>) {
  editor.change(() => Object.assign(object, values));
}

/** The number as a field shows it, with at most 2 decimals. */
export function showNumber(number: number): string {
  return texts.number(Math.round(number * 100) / 100);
}

/** Buttons for the left, the middle and the right, so that the one for the left
    also is on the left when the window begins on the right. */
export function leftToRight<Item>(items: Item[]): Item[] {
  return texts.direction === 'rtl' ? items.reverse() : items;
}

/** Reads "2.5", "2,5" or "۲٫۵". Not set if the text is no number. */
export function parseNumber(text: string): number | undefined {
  const latin = text
    .trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - '۰'.charCodeAt(0)))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - '٠'.charCodeAt(0)))
    .replace(/[,٫]/, '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(latin) ? Number(latin) : undefined;
}
