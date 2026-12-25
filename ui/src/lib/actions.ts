// What can be done with the selected objects, by a button or by a key.

import { editor } from './editor.svelte';
import { addRotation, align, limitMove, turn, turnLabel, type Side } from './geometry';
import { newId } from './label';

/** How far a copy lies from its original. */
const COPY_OFFSET_MM = 2;

/** Moves the selected objects as one, but not out of the label. */
export function moveSelected(dx: number, dy: number) {
  if (editor.selected.length === 0) return;
  const [x, y] = limitMove(editor.selectedObjects, dx, dy, editor.label);
  editor.change(() => {
    for (const object of editor.selectedObjects) {
      object.x_mm += x;
      object.y_mm += y;
    }
  });
}

export function alignSelected(side: Side) {
  if (editor.selected.length === 0) return;
  editor.change((label) => align(editor.selectedObjects, side, label));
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
