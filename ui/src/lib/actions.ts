// What can be done with the selected objects, by a button or by a key.

import { editor } from './editor.svelte';
import { addRotation, align, around, limitMove, turn, turnLabel, type Side } from './geometry';
import { freeGroup, units } from './groups';
import { newId, type LabelObject } from './label';

/** How far a copy lies from its original. */
const COPY_OFFSET_MM = 2;

function shift(objects: LabelObject[], dx: number, dy: number) {
  for (const object of objects) {
    object.x_mm += dx;
    object.y_mm += dy;
  }
}

/** Moves the selected objects as one, but not out of the label. */
export function moveSelected(dx: number, dy: number) {
  if (editor.selected.length === 0) return;
  const [x, y] = limitMove(editor.selectedObjects, dx, dy, editor.label);
  editor.change(() => shift(editor.selectedObjects, x, y));
}

/** Aligns the selected objects. A group is aligned as one box. */
export function alignSelected(side: Side) {
  if (editor.selected.length === 0) return;
  editor.change((label) => {
    const selected = editor.selectedUnits;
    const boxes = selected.map(around);
    align(boxes, side, label);
    for (const [i, unit] of selected.entries()) {
      const before = around(unit);
      shift(unit, boxes[i].x_mm - before.x_mm, boxes[i].y_mm - before.y_mm);
    }
  });
}

export function canGroup(): boolean {
  return editor.selectedUnits.length > 1;
}

/** Makes one group of all that is selected. Groups in it are not kept. */
export function groupSelected() {
  if (!canGroup()) return;
  editor.change((label) => {
    const group = freeGroup(label.objects);
    for (const object of editor.selectedObjects) object.group = group;
  });
}

export function canUngroup(): boolean {
  return editor.selectedObjects.some((object) => object.group !== undefined);
}

/** Takes the selected groups apart. Their objects stay selected. */
export function ungroupSelected() {
  if (!canUngroup()) return;
  const groups = new Set(editor.selectedObjects.map((object) => object.group));
  editor.change((label) => {
    for (const object of label.objects) if (groups.has(object.group)) delete object.group;
  });
}

/** Turns the selected object by 90 degrees clockwise. Only for a single one. */
export function rotateSelected() {
  if (editor.selected.length !== 1) return;
  editor.change(() => {
    const [object] = editor.selectedObjects;
    addRotation(object, 90);
    turn(object);
  });
}

/** Turns the whole label by 90 degrees clockwise, with everything on it. */
export function rotateLabel() {
  editor.change(turnLabel);
}

/** Puts a copy of each selected object next to it and selects the copies. */
export function duplicateSelected() {
  if (editor.selected.length === 0) return;
  const originals = editor.selectedObjects;
  // The copies keep their places among each other, also at the edge of the label.
  const [dx, dy] = limitMove(originals, COPY_OFFSET_MM, COPY_OFFSET_MM, editor.label);
  // A shallow copy is enough: every field of an object is a plain value.
  const copies = originals.map((object) => ({
    ...object,
    id: newId(),
    x_mm: object.x_mm + dx,
    y_mm: object.y_mm + dy,
  }));
  // The copy of a group is a group of its own. The copy of a single object that
  // was selected inside a group stays in that group.
  for (const unit of units(copies)) {
    if (unit.length === 1) continue;
    const group = freeGroup([...editor.label.objects, ...copies]);
    for (const copy of unit) copy.group = group;
  }
  editor.change((label) => label.objects.push(...copies));
  editor.select(copies.map((copy) => copy.id));
}

export function deleteSelected() {
  if (editor.selected.length === 0) return;
  editor.change((label) => {
    label.objects = label.objects.filter((object) => !editor.selected.includes(object.id));
  });
  editor.select([]);
}
