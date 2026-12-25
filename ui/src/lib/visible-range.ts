// Long lists show only what can be seen.

/**
 * The first of `count` rows of one height that is to be shown, and the one
 * after the last: those in view, and `extra` more before and after them.
 */
export function visibleRange(
  scrolled: number,
  height: number,
  rowHeight: number,
  count: number,
  extra: number,
): { first: number; end: number } {
  const end = Math.min(count, Math.ceil((scrolled + height) / rowHeight) + extra);
  const first = Math.min(Math.max(0, Math.floor(scrolled / rowHeight) - extra), end);
  return { first, end };
}
