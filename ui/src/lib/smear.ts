// The blur of a fast movement, as a camera sees it: the label smeared along its
// way. It is painted once and then only faded, so it costs nearly nothing.

import { DOTS_PER_MM, type Label } from './label';
import { pixelBox } from './view.svelte';

/** The longest side of a picture, in pixels. Only a very long label has more dots. */
const LONGEST = 4000;
/** The part of the way that is seen at once. */
const PART = 0.1;
/** So many copies look even. With fewer, a thin line is seen as many lines. */
const COPIES = 32;

/** The way of a movement: in widths and heights of the label, and in degrees. */
export type Way = { x?: number; y?: number; degrees?: number };

/** The whole label as one picture, as fine as the printer draws: the `pictures`
    of its objects are not finer. */
export function labelPicture(label: Label, corner_mm: number, pictures: HTMLCanvasElement[]) {
  /** Pixels of the picture per millimetre. */
  const scale = Math.min(DOTS_PER_MM, LONGEST / Math.max(label.width_mm, label.height_mm));
  const picture = document.createElement('canvas');
  picture.width = Math.round(label.width_mm * scale);
  picture.height = Math.round(label.height_mm * scale);
  const context = picture.getContext('2d')!;
  context.fillStyle = 'white';
  context.roundRect(0, 0, picture.width, picture.height, corner_mm * scale);
  context.fill();
  label.objects.forEach((object, i) => {
    // An object with an error has no picture.
    if (!pictures[i].width) return;
    const { x, y, width, height } = pixelBox(object, scale);
    context.drawImage(pictures[i], x, y, width, height);
  });
  return picture;
}

/** The picture smeared over a part of its way. It is put in the place of the
    label, and is a little bigger on all sides. */
export function smeared(picture: HTMLCanvasElement, { x = 0, y = 0, degrees = 0 }: Way) {
  const { width, height } = picture;
  const margin = PART * Math.hypot(width, height);
  const smear = document.createElement('canvas');
  // Half as fine is enough for a blur.
  smear.width = width / 2 + margin;
  smear.height = height / 2 + margin;
  smear.style.left = `${(-100 * margin) / width}%`;
  smear.style.top = `${(-100 * margin) / height}%`;
  smear.style.width = `${100 + (200 * margin) / width}%`;
  smear.style.height = `${100 + (200 * margin) / height}%`;

  const context = smear.getContext('2d')!;
  // All copies together are as strong as the picture.
  context.globalCompositeOperation = 'lighter';
  context.globalAlpha = 1 / COPIES;
  for (let i = 0; i < COPIES; i++) {
    // From half the part before the label to half of it after.
    const part = PART * (i / (COPIES - 1) - 0.5);
    context.setTransform(0.5, 0, 0, 0.5, smear.width / 2, smear.height / 2);
    context.translate(part * x * width, part * y * height);
    context.rotate((part * degrees * Math.PI) / 180);
    context.drawImage(picture, -width / 2, -height / 2);
  }
  return smear;
}
