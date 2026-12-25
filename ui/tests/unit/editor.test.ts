// Undo, redo and "are there unsaved changes?".
import { beforeEach, describe, expect, test, vi } from 'vitest';
import * as backend from '$lib/backend';
import { editor } from '$lib/editor.svelte';
import { emptyLabel, newObject } from '$lib/label';

vi.mock('$lib/backend', () => ({ openLabel: vi.fn(), saveLabel: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  editor.newLabel();
});

const add = () => editor.add(newObject('qr', editor.label));
const count = () => editor.label.objects.length;
const x = () => editor.label.objects[0].x_mm;
const moveTo = (mm: number) => editor.change((label) => (label.objects[0].x_mm = mm));

test('a new label has nothing to undo and nothing to save', () => {
  expect([editor.canUndo, editor.canRedo, editor.unsaved, editor.path]).toEqual([
    false,
    false,
    false,
    undefined,
  ]);
  editor.undo();
  editor.redo();
  expect([count(), editor.unsaved]).toEqual([0, false]);
});

test('undo takes a change back and redo brings it again', () => {
  add();
  expect(editor.selected).toEqual([editor.label.objects[0].id]);
  moveTo(3);
  expect([x(), editor.unsaved]).toEqual([3, true]);

  editor.undo();
  expect(x()).not.toBe(3);
  editor.undo();
  expect([count(), editor.selected, editor.unsaved]).toEqual([0, [], false]);
  editor.redo();
  editor.redo();
  expect([x(), editor.unsaved, editor.canRedo]).toEqual([3, true, false]);
});

test('many changes between begin and end are one step', () => {
  add();
  const before = x();
  editor.begin();
  for (const mm of [1, 2, 3, 4]) moveTo(mm);
  editor.end();
  editor.undo();
  expect(x()).toBe(before);
  editor.redo();
  expect(x()).toBe(4);
});

test('a step that ends where it began is forgotten and keeps redo', () => {
  add();
  const before = x();
  moveTo(5);
  editor.undo();
  editor.begin();
  moveTo(7);
  moveTo(before);
  editor.end();
  expect(editor.canRedo).toBe(true);
  editor.undo();
  expect(count()).toBe(0);
  expect(editor.canUndo).toBe(false);
});

test('a new change after undo ends redo', () => {
  add();
  moveTo(5);
  editor.undo();
  moveTo(9);
  expect(editor.canRedo).toBe(false);
});

test('undo in the middle of a step ends the step first', () => {
  add();
  const before = x();
  editor.begin();
  moveTo(8);
  editor.undo();
  expect(x()).toBe(before);
  moveTo(2);
  editor.undo();
  expect(x()).toBe(before);
});

test('changes keep objects inside the label, in the same step', () => {
  add();
  const before = { ...editor.label.objects[0] };
  editor.change((label) => (label.width_mm = 10));
  expect(editor.label.objects[0]).toMatchObject({ x_mm: 0, width_mm: 10 });
  editor.undo();
  expect(editor.label.objects[0]).toEqual(before);
});

test('selecting is not a change', () => {
  add();
  const id = editor.label.objects[0].id;
  editor.undo();
  editor.redo();
  editor.select([]);
  editor.toggle(id);
  editor.toggle(id);
  expect([editor.selected, editor.canRedo]).toEqual([[], false]);
});

describe('saving', () => {
  test('saved means no unsaved changes, also after undo and redo back to it', async () => {
    add();
    await editor.save('/a.json');
    expect(backend.saveLabel).toHaveBeenCalledWith('/a.json', editor.label);
    expect([editor.unsaved, editor.path]).toEqual([false, '/a.json']);
    moveTo(3);
    expect(editor.unsaved).toBe(true);
    editor.undo();
    expect(editor.unsaved).toBe(false);
    editor.undo();
    expect(editor.unsaved).toBe(true);
    editor.redo();
    expect(editor.unsaved).toBe(false);
  });

  test('a failed save keeps the changes unsaved and the path unchanged', async () => {
    add();
    vi.mocked(backend.saveLabel).mockRejectedValue('Could not save /a.json: full');
    await expect(editor.save('/a.json')).rejects.toContain('Could not save');
    expect([editor.unsaved, editor.path]).toEqual([true, undefined]);
  });

  test('a change while saving stays unsaved', async () => {
    add();
    let done = () => {};
    vi.mocked(backend.saveLabel).mockReturnValue(new Promise((resolve) => (done = resolve)));
    const saving = editor.save('/a.json');
    moveTo(3);
    done();
    await saving;
    expect(editor.unsaved).toBe(true);
  });
});

describe('opening', () => {
  test('shows the file with nothing to undo', async () => {
    add();
    const label = { ...emptyLabel(), width_mm: 42 };
    vi.mocked(backend.openLabel).mockResolvedValue(label);
    await editor.open('/b.json');
    expect([editor.label.width_mm, editor.path, count()]).toEqual([42, '/b.json', 0]);
    expect([editor.unsaved, editor.canUndo, editor.canRedo, editor.selected]).toEqual([
      false,
      false,
      false,
      [],
    ]);
  });

  test('a file that cannot be opened leaves the label as it was', async () => {
    add();
    vi.mocked(backend.openLabel).mockRejectedValue('The label file is not valid');
    await expect(editor.open('/b.json')).rejects.toContain('not valid');
    expect([count(), editor.unsaved, editor.path]).toEqual([1, true, undefined]);
  });
});
