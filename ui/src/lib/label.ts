// The types of the label file, and new objects.

import { texts } from './texts';

/** The longest sides the printer can print: across the roll and along it. */
export const MAX_ACROSS_MM = 108;
export const MAX_ALONG_MM = 2286;

/** How finely the printer draws: 300 dots per inch. */
export const DOTS_PER_MM = 300 / 25.4;

export type Box = { x_mm: number; y_mm: number; width_mm: number; height_mm: number };

/** Degrees clockwise. Not set means 0. */
export type Rotation = 0 | 90 | 180 | 270;

/** The box of an object, as seen on the label. Only the content turns inside it. */
type Area = Box & { rotation?: Rotation };

export type TextObject = Area & {
  type: 'text';
  text: string;
  font: string;
  size_pt: number;
  weight: number;
  /** Not set: follows the text direction, so Persian goes right. */
  align?: 'left' | 'center' | 'right';
  vertical_align: 'top' | 'middle' | 'bottom';
};
export type Code128Object = Area & { type: 'code128'; data: string; show_text: boolean };
export type QrObject = Area & { type: 'qr'; data: string };
export type Ean13Object = Area & { type: 'ean13'; data: string; show_text: boolean };
export type RectangleObject = Area & {
  type: 'rectangle';
  line_mm: number;
  filled: boolean;
  corner_mm: number;
};
export type EllipseObject = Area & { type: 'ellipse'; line_mm: number; filled: boolean };
export type LineObject = Area & { type: 'line' };
export type ImageObject = Area & { type: 'image'; data: string; style: 'sharp' | 'dots' };

/** An object as the label file holds it. */
export type FileObject =
  | TextObject
  | Code128Object
  | QrObject
  | Ean13Object
  | RectangleObject
  | EllipseObject
  | LineObject
  | ImageObject;

export type ObjectType = FileObject['type'];

/** An object in the window. The `id` tells the objects apart and is not saved. */
export type LabelObject = FileObject & { id: number };

type Size = {
  width_mm: number;
  height_mm: number;
  gap_mm: number;
  /** How far the label is turned when it is put on the roll. */
  rotation?: Rotation;
};
export type FileLabel = Size & { objects: FileObject[] };
export type Label = Size & { objects: LabelObject[] };

let lastId = 0;

export function newId(): number {
  lastId += 1;
  return lastId;
}

export function emptyLabel(): Label {
  return { width_mm: 100, height_mm: 60, gap_mm: 2, objects: [] };
}

/** A new object with good starting values, in the middle of the label. */
export function newObject(type: ObjectType, label: Label): LabelObject {
  const box = (width: number, height: number): Box => {
    const width_mm = Math.min(width, label.width_mm);
    const height_mm = Math.min(height, label.height_mm);
    return {
      x_mm: Math.round((label.width_mm - width_mm) * 5) / 10,
      y_mm: Math.round((label.height_mm - height_mm) * 5) / 10,
      width_mm,
      height_mm,
    };
  };
  const id = newId();

  switch (type) {
    case 'text':
      return {
        id,
        type,
        ...box(40, 10),
        text: texts.newText,
        font: 'Dastkhat',
        size_pt: 14,
        weight: 400,
        vertical_align: 'middle',
      };
    case 'code128':
      return { id, type, ...box(50, 15), data: '12345678', show_text: true };
    case 'qr':
      return { id, type, ...box(15, 15), data: 'wlabels' };
    case 'ean13':
      return { id, type, ...box(40, 20), data: '400638133393', show_text: true };
    case 'rectangle':
      return { id, type, ...box(30, 15), line_mm: 0.5, filled: false, corner_mm: 0 };
    case 'ellipse':
      return { id, type, ...box(20, 15), line_mm: 0.5, filled: false };
    case 'line':
      return { id, type, ...box(40, 0.5) };
    case 'image':
      return { id, type, ...box(20, 20), data: '', style: 'sharp' };
  }
}
