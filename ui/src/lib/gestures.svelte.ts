// What the pointer does on the canvas: it drags objects, resizes one, or draws
// a selection rectangle. All positions are in millimetres on the label.
//
// A dragged or resized box follows the pointer freely. The guides show the
// lines that are near, and at release it lands on them.

import { moveSelected } from './actions';
import { editor } from './editor.svelte';
import {
  around,
  contains,
  linesOf,
  resize,
  resizeLocked,
  smallestSide,
  snapMove,
  type Handle,
  type Lines,
  type Snapping,
} from './geometry';
import { units } from './groups';
import type { Box, LabelObject } from './label';
import { view } from './view.svelte';

/** Edges this near to a line land on it, in screen pixels. */
const SNAP_PIXELS = 4;
/** A press that moves less than this is a click. */
const DRAG_START_PIXELS = 3;
const NO_LINES: Lines = { x: [], y: [] };
/** Snaps to nothing: what is shown while the pointer is down. */
const FREE: Snapping = { lines: NO_LINES, reach: 0 };

export type Gesture = {
  /** `dx` and `dy`: how far the pointer is from where it was pressed. */
  move(dx: number, dy: number, event: PointerEvent): void;
  finish(): void;
  cancel(): void;
};

/** What the canvas shows during a gesture. */
export const live = $state({
  /** The pointer is down on the label. Nothing of the list changes meanwhile. */
  pressed: false,
  /** The objects that are being dragged. The label is not changed until the end. */
  lifted: [] as number[],
  /** How far they have been dragged. */
  offset: { x: 0, y: 0 },
  /** The lines that the box will land on. */
  guides: NO_LINES,
  /** The selection rectangle. */
  band: undefined as Box | undefined,
});

function linesWithout(ids: number[]): Lines {
  const others = editor.label.objects.filter((object) => !ids.includes(object.id));
  return linesOf(others, editor.label);
}

/** What a box lands on at release. Alt switches that off. */
function snapping(lines: Lines, event: PointerEvent): Snapping {
  return { lines: event.altKey ? NO_LINES : lines, reach: SNAP_PIXELS / view.scale };
}

/** Drags the selected objects. `pressed` is the one under the pointer. */
export function moveGesture(pressed: number, addToSelection: boolean): Gesture {
  const ids = [...editor.selected];
  const start = around(editor.selectedObjects);
  const lines = linesWithout(ids);
  let moved = false;
  /** How far the objects go at release. */
  let landing = { x: 0, y: 0 };

  function end() {
    live.lifted = [];
    live.offset = { x: 0, y: 0 };
    live.guides = NO_LINES;
  }

  return {
    move(dx, dy, event) {
      if (!moved) {
        if (Math.hypot(dx, dy) * view.scale < DRAG_START_PIXELS) return;
        moved = true;
        live.lifted = ids;
      }
      const shown = snapMove(start, dx, dy, FREE, editor.label);
      const snapped = snapMove(start, dx, dy, snapping(lines, event), editor.label);
      live.offset = { x: shown.dx, y: shown.dy };
      live.guides = snapped.guides;
      landing = { x: snapped.dx, y: snapped.dy };
    },
    finish() {
      if (moved) moveSelected(landing.x, landing.y);
      // A click on one of several selected objects selects just that one, with
      // its group. An object that is selected alone inside its group stays so.
      else if (!addToSelection && ids.length > 1) editor.selectWhole(pressed);
      end();
    },
    cancel: end,
  };
}

/** Resizes one object. The whole resize is one undo step. */
export function resizeGesture(object: LabelObject, handle: Handle): Gesture {
  const { x_mm, y_mm, width_mm, height_mm } = object;
  const start = { x_mm, y_mm, width_mm, height_mm };
  const lines = linesWithout([object.id]);
  const set = (box: Box) => editor.change(() => Object.assign(object, box));
  /** The box that the object gets at release. */
  let landing: Box | undefined;
  editor.begin();

  function end() {
    editor.end();
    live.guides = NO_LINES;
  }

  return {
    move(dx, dy, event) {
      const change = object.lock_aspect ? resizeLocked : resize;
      const resized = (to: Snapping) =>
        change(start, handle, dx, dy, to, smallestSide(object), editor.label);
      set(resized(FREE).box);
      const snapped = resized(snapping(lines, event));
      live.guides = snapped.guides;
      landing = snapped.box;
    },
    finish() {
      if (landing) set(landing);
      end();
    },
    cancel() {
      set(start);
      end();
    },
  };
}

/**
 * Selects what lies in the rectangle from the point `x`, `y` to the pointer. A
 * group must lie in it as a whole. With `add`, the objects that were selected
 * before stay selected.
 */
export function bandGesture(x: number, y: number, add: boolean): Gesture {
  const before = add ? [...editor.selected] : [];
  editor.select(before);

  function finish() {
    live.band = undefined;
  }

  return {
    move(dx, dy) {
      const band = {
        x_mm: Math.min(x, x + dx),
        y_mm: Math.min(y, y + dy),
        width_mm: Math.abs(dx),
        height_mm: Math.abs(dy),
      };
      live.band = band;
      const inside = units(editor.label.objects)
        .filter((unit) => contains(band, around(unit)))
        .flat();
      editor.select([...new Set([...before, ...inside.map((object) => object.id)])]);
    },
    finish,
    cancel() {
      editor.select(before);
      finish();
    },
  };
}
