// How the label is shown: it fits the window, or it has a zoom.

import { DOTS_PER_MM, type Box } from './label';

/** Pixels per millimetre at 100 percent: the size a browser takes as real. */
const REAL_SCALE = 96 / 25.4;
/** How much one step of zoom changes the size. */
const ZOOM_STEP = 1.25;
const SMALLEST_PERCENT = 10;
const BIGGEST_PERCENT = 2000;
/** A zoom by less than this comes from fingers on a touchpad, which already
    move evenly. A notch of a mouse wheel is more. */
const SMALLEST_STEP = 1.08;

/** On a whole pixel of the screen, so that nothing is blurred. */
export function snapToPixel(pixels: number): number {
  return Math.round(pixels * window.devicePixelRatio) / window.devicePixelRatio;
}

/** Where a box of the label is on the screen: in whole printer dots, as printed. */
export function pixelBox(box: Box, scale: number) {
  const pixelsPerDot = scale / DOTS_PER_MM;
  const dots = (mm: number) => Math.round(mm * DOTS_PER_MM);
  return {
    x: snapToPixel(dots(box.x_mm) * pixelsPerDot),
    y: snapToPixel(dots(box.y_mm) * pixelsPerDot),
    width: Math.max(dots(box.width_mm), 1) * pixelsPerDot,
    height: Math.max(dots(box.height_mm), 1) * pixelsPerDot,
  };
}

/**
 * How often a picture of an object is made half as big before the window shows
 * it. The window skips dots when it makes a picture less than half as big, and
 * that tears thin lines.
 */
export function halvingsAt(scale: number): number {
  const dotsPerPixel = DOTS_PER_MM / (scale * window.devicePixelRatio);
  return Math.max(Math.floor(Math.log2(dotsPerPixel)), 0);
}

class View {
  /** Pixels per millimetre at which the label fits. The canvas sets it. */
  fitScale = $state(0);
  /** Counts the zooms in one step. The canvas makes each an even movement. */
  steps = $state(0);
  /** Pixels per millimetre, or not set to fit the window. */
  #zoom = $state<number>();

  get scale(): number {
    return this.#zoom ?? this.fitScale;
  }

  get percent(): number {
    return Math.round((this.scale / REAL_SCALE) * 100);
  }

  zoomIn() {
    this.zoomBy(ZOOM_STEP);
  }

  zoomOut() {
    this.zoomBy(1 / ZOOM_STEP);
  }

  fit() {
    this.steps += 1;
    this.#zoom = undefined;
  }

  zoomBy(factor: number) {
    if (Math.max(factor, 1 / factor) >= SMALLEST_STEP) this.steps += 1;
    const smallest = (REAL_SCALE * SMALLEST_PERCENT) / 100;
    const biggest = (REAL_SCALE * BIGGEST_PERCENT) / 100;
    this.#zoom = Math.min(Math.max(this.scale * factor, smallest), biggest);
  }
}

export const view = new View();
