// Plain calculations with the boxes on the label.

import {
  MAX_ACROSS_MM,
  MAX_ALONG_MM,
  type Box,
  type Label,
  type LabelObject,
  type Rotation,
} from './label';

/** The smallest side of an object. A line may be thinner. */
const SMALLEST_MM = 1;
const THINNEST_LINE_MM = 0.1;

export function smallestSide(object: LabelObject): number {
  return object.type === 'line' ? THINNEST_LINE_MM : SMALLEST_MM;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Rounds to 0.001 mm, so that no long tail of digits gets into the label file. */
function tidy(mm: number): number {
  return Math.round(mm * 1000) / 1000;
}

/** Rounds to 0.1 mm. */
export function round(mm: number): number {
  return Math.round(mm * 10) / 10;
}

/**
 * How far the boxes can really move together, when they should move by
 * `dx` and `dy` and must all stay inside the label.
 */
export function limitMove(boxes: Box[], dx: number, dy: number, label: Label): [number, number] {
  const all = around(boxes);
  return [
    clamp(dx, -all.x_mm, label.width_mm - all.x_mm - all.width_mm),
    clamp(dy, -all.y_mm, label.height_mm - all.y_mm - all.height_mm),
  ];
}

/** The smallest box around all the boxes. */
export function around(boxes: Box[]): Box {
  const x_mm = Math.min(...boxes.map((box) => box.x_mm));
  const y_mm = Math.min(...boxes.map((box) => box.y_mm));
  return {
    x_mm,
    y_mm,
    width_mm: Math.max(...boxes.map((box) => box.x_mm + box.width_mm)) - x_mm,
    height_mm: Math.max(...boxes.map((box) => box.y_mm + box.height_mm)) - y_mm,
  };
}

/** Whether the box lies completely in the outer box. */
export function contains(outer: Box, box: Box): boolean {
  return (
    box.x_mm >= outer.x_mm &&
    box.y_mm >= outer.y_mm &&
    box.x_mm + box.width_mm <= outer.x_mm + outer.width_mm &&
    box.y_mm + box.height_mm <= outer.y_mm + outer.height_mm
  );
}

/** Lines to snap to: `x` are upright lines, `y` are flat ones. */
export type Lines = { x: number[]; y: number[] };

/** What a box snaps to: the lines, and how near it must come to one. */
export type Snapping = { lines: Lines; reach: number };

/** The start, the middle and the end of one side of a box. */
function points(start: number, size: number): number[] {
  return [start, start + size / 2, start + size];
}

/** The edges and centre lines of the label and of the boxes. */
export function linesOf(boxes: Box[], label: Label): Lines {
  return {
    x: [{ x_mm: 0, width_mm: label.width_mm }, ...boxes].flatMap((box) =>
      points(box.x_mm, box.width_mm),
    ),
    y: [{ y_mm: 0, height_mm: label.height_mm }, ...boxes].flatMap((box) =>
      points(box.y_mm, box.height_mm),
    ),
  };
}

/**
 * How far to shift so that one of the points lies on the nearest line within
 * reach. Without such a line: so that the first point is on a whole 0.1 mm.
 */
function snap(points: number[], lines: number[], reach: number): number {
  let best: number | undefined;
  for (const point of points) {
    for (const line of lines) {
      const shift = line - point;
      if (Math.abs(shift) <= reach && (best === undefined || Math.abs(shift) < Math.abs(best))) {
        best = shift;
      }
    }
  }
  return best ?? round(points[0]) - points[0];
}

/** The lines that the points lie on: they are shown as guides. One line for
    each point, so never more than three. */
function touched(points: number[], lines: number[]): number[] {
  const under = points
    .map((point) => lines.find((line) => Math.abs(point - line) < 0.001))
    .filter((line) => line !== undefined);
  // Many objects can share a line. It is one guide.
  return [...new Set(under)];
}

/** How far a box moves when the pointer moves by `dx` and `dy`. */
export function snapMove(
  box: Box,
  dx: number,
  dy: number,
  { lines, reach }: Snapping,
  label: Label,
): { dx: number; dy: number; guides: Lines } {
  const snappedX = dx + snap(points(box.x_mm + dx, box.width_mm), lines.x, reach);
  const snappedY = dy + snap(points(box.y_mm + dy, box.height_mm), lines.y, reach);
  const [x, y] = limitMove([box], snappedX, snappedY, label);
  return {
    dx: x,
    dy: y,
    guides: {
      x: touched(points(box.x_mm + x, box.width_mm), lines.x),
      y: touched(points(box.y_mm + y, box.height_mm), lines.y),
    },
  };
}

/** Which sides a resize handle moves: -1 the left or top one, 1 the right or bottom one. */
export type Handle = { x: -1 | 0 | 1; y: -1 | 0 | 1 };

/** The box after its handle was moved by `dx` and `dy`. */
export function resize(
  box: Box,
  handle: Handle,
  dx: number,
  dy: number,
  { lines, reach }: Snapping,
  smallest: number,
  label: Label,
): { box: Box; guides: Lines } {
  const move = (edge: number, by: number, lines: number[], min: number, max: number) =>
    clamp(edge + by + snap([edge + by], lines, reach), min, max);

  let left = box.x_mm;
  let right = left + box.width_mm;
  let top = box.y_mm;
  let bottom = top + box.height_mm;
  if (handle.x < 0) left = move(left, dx, lines.x, 0, right - smallest);
  if (handle.x > 0) right = move(right, dx, lines.x, left + smallest, label.width_mm);
  if (handle.y < 0) top = move(top, dy, lines.y, 0, bottom - smallest);
  if (handle.y > 0) bottom = move(bottom, dy, lines.y, top + smallest, label.height_mm);

  return {
    box: { x_mm: left, y_mm: top, width_mm: right - left, height_mm: bottom - top },
    guides: {
      x: handle.x ? touched([handle.x < 0 ? left : right], lines.x) : [],
      y: handle.y ? touched([handle.y < 0 ? top : bottom], lines.y) : [],
    },
  };
}

export type Side = 'start' | 'centre' | 'end' | 'top' | 'middle' | 'bottom';

/**
 * Moves the boxes to one side. A single box is aligned to the label, several
 * to the box around them. `start` is the left side.
 */
export function align(boxes: Box[], side: Side, label: Label): void {
  const whole = { x_mm: 0, y_mm: 0, width_mm: label.width_mm, height_mm: label.height_mm };
  const target = boxes.length === 1 ? whole : around(boxes);
  const { x_mm: left, y_mm: top } = target;
  const right = left + target.width_mm;
  const bottom = top + target.height_mm;

  for (const box of boxes) {
    if (side === 'start') box.x_mm = left;
    if (side === 'centre') box.x_mm = (left + right - box.width_mm) / 2;
    if (side === 'end') box.x_mm = right - box.width_mm;
    if (side === 'top') box.y_mm = top;
    if (side === 'middle') box.y_mm = (top + bottom - box.height_mm) / 2;
    if (side === 'bottom') box.y_mm = bottom - box.height_mm;
  }
}

/** Turns the box a quarter around its centre: width and height change places. */
export function turn(box: Box): void {
  const { x_mm, y_mm, width_mm, height_mm } = box;
  box.x_mm = x_mm + (width_mm - height_mm) / 2;
  box.y_mm = y_mm + (height_mm - width_mm) / 2;
  box.width_mm = height_mm;
  box.height_mm = width_mm;
}

/** Adds to the rotation of an object or of a label. The label file leaves out 0. */
export function addRotation(thing: { rotation?: Rotation }, degrees: Rotation): void {
  const rotation = (((thing.rotation ?? 0) + degrees) % 360) as Rotation;
  if (rotation === 0) delete thing.rotation;
  else thing.rotation = rotation;
}

/** Whether the label lies on its side on the roll: its width runs along the roll. */
export function isSideways(label: Label): boolean {
  return label.rotation === 90 || label.rotation === 270;
}

/**
 * Turns the label with everything on it a quarter clockwise, like a sheet of
 * paper. On the roll it stays as it was, so the print is the same.
 */
export function turnLabel(label: Label): void {
  const { width_mm: oldWidth, height_mm: oldHeight } = label;
  label.width_mm = oldHeight;
  label.height_mm = oldWidth;
  addRotation(label, 270);
  for (const object of label.objects) {
    const { x_mm, y_mm, width_mm, height_mm } = object;
    object.x_mm = oldHeight - y_mm - height_mm;
    object.y_mm = x_mm;
    object.width_mm = height_mm;
    object.height_mm = width_mm;
    addRotation(object, 90);
  }
}

/**
 * Corrects the label: its size stays printable and every object stays inside
 * it. An object that is too big is made smaller.
 */
export function keepInside(label: Label): void {
  const sideways = isSideways(label);
  label.width_mm = clamp(label.width_mm, SMALLEST_MM, sideways ? MAX_ALONG_MM : MAX_ACROSS_MM);
  label.height_mm = clamp(label.height_mm, SMALLEST_MM, sideways ? MAX_ACROSS_MM : MAX_ALONG_MM);
  label.gap_mm = Math.max(label.gap_mm, 0);
  for (const object of label.objects) {
    const smallest = smallestSide(object);
    object.width_mm = tidy(clamp(object.width_mm, smallest, label.width_mm));
    object.height_mm = tidy(clamp(object.height_mm, smallest, label.height_mm));
    object.x_mm = tidy(clamp(object.x_mm, 0, label.width_mm - object.width_mm));
    object.y_mm = tidy(clamp(object.y_mm, 0, label.height_mm - object.height_mm));
  }
}
