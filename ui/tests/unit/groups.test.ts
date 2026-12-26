// Groups: what belongs together, and what is done with it as one.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  alignSelected,
  canGroup,
  canUngroup,
  deleteSelected,
  duplicateSelected,
  groupSelected,
  moveSelected,
  ungroupSelected,
} from '$lib/actions';
import * as backend from '$lib/backend';
import { editor } from '$lib/editor.svelte';
import { emptyLabel, newObject } from '$lib/label';

vi.mock('$lib/backend', () => ({ openLabel: vi.fn(), saveLabel: vi.fn() }));

/** The ids of three objects of 10 x 10 mm, at 10, 30 and 60 mm from the left. */
let a: number, b: number, c: number;

beforeEach(() => {
  editor.newLabel();
  [a, b, c] = [
    [10, 10],
    [30, 20],
    [60, 40],
  ].map(([x_mm, y_mm]) => {
    const object = newObject('rectangle', editor.label);
    editor.add({ ...object, x_mm, y_mm, width_mm: 10, height_mm: 10 });
    return object.id;
  });
  editor.select([]);
});

const objects = () => editor.label.objects;
const places = () => objects().map(({ x_mm, y_mm }) => [x_mm, y_mm]);
const groups = () => objects().map((object) => object.group);
const group = (...ids: number[]) => {
  editor.select(ids);
  groupSelected();
};

describe('making and ending a group', () => {
  test('it is one step, and the objects stay selected', () => {
    group(a, b);
    expect(groups()).toEqual([1, 1, undefined]);
    expect(editor.selected).toEqual([a, b]);
    editor.undo();
    expect(groups()).toEqual([undefined, undefined, undefined]);
    editor.redo();
    ungroupSelected();
    expect(groups()).toEqual([undefined, undefined, undefined]);
    expect(editor.selected).toEqual([a, b]);
  });

  test('only for more than one, and not for what is a group already', () => {
    const can = () => [canGroup(), canUngroup()];
    expect(can()).toEqual([false, false]);
    editor.select([a]);
    expect(can()).toEqual([false, false]);
    editor.select([a, b]);
    expect(can()).toEqual([true, false]);
    groupSelected();
    expect(can()).toEqual([false, true]);
    editor.select([a, b, c]);
    expect(can()).toEqual([true, true]);
  });

  test('a group in another group becomes part of it', () => {
    group(a, b);
    group(a, b, c);
    expect(new Set(groups()).size).toBe(1);
    editor.select([c]);
    ungroupSelected();
    expect(groups()).toEqual([undefined, undefined, undefined]);
  });

  test('ungroup leaves other groups alone', () => {
    duplicateFirst();
    editor.selectWhole(a);
    ungroupSelected();
    expect(groups()).toEqual([undefined, undefined, undefined, 2, 2]);
  });

  test('a group of which one object is left is no group', () => {
    group(a, b);
    editor.select([b]);
    deleteSelected();
    expect(groups()).toEqual([undefined, undefined]);
    editor.undo();
    expect(groups()).toEqual([1, 1, undefined]);
  });

  test('nor is one in a file, and opening it changes nothing', async () => {
    const lonely = { ...newObject('qr', emptyLabel()), group: 7 };
    vi.mocked(backend.openLabel).mockResolvedValue({ ...emptyLabel(), objects: [lonely] });
    await editor.open('/a.json');
    expect([groups(), editor.unsaved, editor.canUndo]).toEqual([[undefined], false, false]);
  });
});

/** Makes a group of `a` and `b`, and a copy of it. */
function duplicateFirst() {
  group(a, b);
  duplicateSelected();
}

describe('as one', () => {
  test('one object selects all, and Shift adds or takes out all', () => {
    group(a, b);
    editor.selectWhole(b);
    expect(editor.selected).toEqual([a, b]);
    editor.select([c]);
    editor.toggle(b);
    expect(new Set(editor.selected)).toEqual(new Set([a, b, c]));
    editor.toggle(a);
    expect(editor.selected).toEqual([c]);
    // One object inside the group is selected: the others come to it.
    editor.select([a]);
    editor.toggle(b);
    expect(editor.selected).toEqual([a, b]);
  });

  test('it stops at the edge as one', () => {
    group(a, b);
    moveSelected(500, 0);
    expect(places()).toEqual([
      [70, 10],
      [90, 20],
      [60, 40],
    ]);
  });

  test('a group alone is aligned to the label', () => {
    group(a, b);
    alignSelected('end');
    alignSelected('bottom');
    expect(places().slice(0, 2)).toEqual([
      [70, 40],
      [90, 50],
    ]);
  });

  test('with others, it is aligned like one box', () => {
    group(a, b);
    editor.select([a, b, c]);
    alignSelected('start');
    expect(places()).toEqual([
      [10, 10],
      [30, 20],
      [10, 40],
    ]);
    alignSelected('middle');
    // All reaches from 10 to 50 mm, the group is 20 mm high.
    expect(places().map(([, y]) => y)).toEqual([20, 30, 25]);
  });

  test('the copy of a group is another group', () => {
    duplicateFirst();
    expect(groups()).toEqual([1, 1, undefined, 2, 2]);
    expect(editor.selected).toEqual(objects().slice(3).map((object) => object.id));
  });

  test('copies of two groups are two groups', () => {
    duplicateFirst();
    editor.select(objects().map((object) => object.id));
    duplicateSelected();
    expect(groups()).toEqual([1, 1, undefined, 2, 2, 3, 3, undefined, 4, 4]);
  });

  test('the copy of one object inside a group belongs to that group', () => {
    group(a, b);
    editor.select([a]);
    duplicateSelected();
    expect(groups()).toEqual([1, 1, undefined, 1]);
  });
});
