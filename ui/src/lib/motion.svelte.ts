// How things move in the window: with springs, as in the apps of Apple.
//
// The state always changes at once. Only what is seen lags behind and then
// springs to where it already is, so a movement never holds up a click, a key,
// Undo or a print, and it can be interrupted at any moment.
//
// With "reduce motion" in the settings of the system, nothing moves.

import { animate, motionValue, spring } from 'motion';
import type { Attachment } from 'svelte/attachments';
import { prefersReducedMotion } from 'svelte/motion';
import { editor } from './editor.svelte';
import { live } from './gestures.svelte';
import type { Box, Rotation } from './label';
import { view } from './view.svelte';

/** `visualDuration` is in seconds. A `bounce` of 0 never goes too far. */
type SpringOptions = { visualDuration: number; bounce: number };
/** For what is big: the label, the roll and the list. */
const SMOOTH: SpringOptions = { visualDuration: 0.4, bounce: 0 };
/** For what is small: objects, buttons and dialogs. */
const SNAPPY: SpringOptions = { visualDuration: 0.25, bounce: 0.15 };

/** The spring as the browser wants it. The duration is in milliseconds. */
function timing({ visualDuration, bounce }: SpringOptions) {
  const [duration, ...easing] = spring(visualDuration, bounce).toString().split(' ');
  return { duration: parseFloat(duration), easing: easing.join(' ') };
}
export const smooth = timing(SMOOTH);
export const snappy = timing(SNAPPY);

// The same springs for the style sheet: see `app.css`.
for (const [name, { duration, easing }] of Object.entries({ smooth, snappy })) {
  document.documentElement.style.setProperty(`--${name}`, easing);
  document.documentElement.style.setProperty(`--${name}-time`, `${duration}ms`);
}

/** The user wants no movement. */
export const still = () => prefersReducedMotion.current;

/** A spring for the transitions of Svelte. */
export function springTransition(options = SMOOTH) {
  if (still()) return { duration: 0 };
  const { duration } = timing(options);
  const { next } = spring({ keyframes: [0, 1], ...options });
  return { duration, easing: (part: number) => next(part * duration).value };
}

/** What glides: an object, or the frame of a group with the id of one object in it. */
type Gliding = Box & { id: number; rotation?: Rotation };

/**
 * Lets an object glide to its new place and size instead of jumping there. It
 * does not when the label turns or gets another size, as then everything moves
 * as one, or while the pointer moves it.
 *
 * Every step adds the way that is left to the place where the object is. So
 * steps that follow each other fast add up to one even movement.
 */
export function glide(get: () => Gliding | undefined): Attachment<HTMLElement> {
  type Shown = { x: number; y: number; width: number; height: number; rotation: number };
  let before: (Shown & { label: string }) | undefined;

  return (element) => {
    $effect(() => {
      const object = get();
      if (!object) return;
      // A dragged object is seen where the pointer has it, and glides from there.
      const lifted = live.lifted.includes(object.id);
      const { rotation, width_mm, height_mm } = editor.label;
      const from = before;
      const to = (before = {
        x: object.x_mm + (lifted ? live.offset.x : 0),
        y: object.y_mm + (lifted ? live.offset.y : 0),
        width: object.width_mm,
        height: object.height_mm,
        rotation: object.rotation ?? 0,
        label: `${rotation} ${width_mm} ${height_mm}`,
      });
      if (!from || from.label !== to.label || live.pressed || still()) return;

      // The shorter way round: -180 to 179 degrees.
      const turn = ((to.rotation - from.rotation + 540) % 360) - 180;
      const lying = turn % 180 !== 0;
      const width = lying ? from.height : from.width;
      const height = lying ? from.width : from.height;
      const x = from.x + (from.width - width) / 2 - to.x;
      const y = from.y + (from.height - height) / 2 - to.y;
      const wider = width - to.width;
      const higher = height - to.height;

      const way: Keyframe[] = [{}, {}];
      if (x || y) {
        way[0].translate = `${x * view.scale}px ${y * view.scale}px`;
        way[1].translate = '0px 0px';
      }
      if (wider || higher) {
        way[0].width = `${wider * view.scale}px`;
        way[0].height = `${higher * view.scale}px`;
        way[1].width = way[1].height = '0px';
      }
      if (turn) {
        way[0].rotate = `${-turn}deg`;
        way[1].rotate = '0deg';
      }
      if (Object.keys(way[0]).length === 0) return;
      element.animate(way, { ...snappy, composite: 'add' });
    });
  };
}

/** For the list: it comes up from below and pushes the label up, or lies over it. */
export function rise(element: HTMLElement) {
  const over = getComputedStyle(element).position === 'absolute';
  const height = element.offsetHeight;
  return {
    ...springTransition(),
    css: (_: number, left: number) =>
      over ? `translate: 0 ${left * 100}%` : `margin-bottom: ${-left * height}px`,
  };
}

/** For what floats low over the label. */
export function float(_: HTMLElement) {
  return {
    ...springTransition(),
    css: (there: number, left: number) => `translate: 0 ${left * 3}rem; opacity: ${there}`,
  };
}

/** Lets an element that is new come up. */
export function comeUp(element: Element, from = 0.8) {
  if (still()) return;
  element.animate({ scale: [from, 1] }, snappy);
  element.animate({ opacity: [0, 1] }, { duration: 150, easing: 'ease-out' });
}

/** Lets an element fade that only stands for one that is already gone. */
export function fadeAway(ghost: HTMLElement, to = 0.9) {
  ghost.inert = true;
  ghost
    .animate(
      { opacity: [1, 0], scale: [1, to] },
      // `forwards`, so that it is not seen again before it is removed.
      { duration: 160, easing: 'ease-out', fill: 'forwards' },
    )
    .finished.finally(() => ghost.remove());
}

/**
 * For a dialog, which is gone the moment it is closed: its picture stays a
 * little longer and fades.
 */
export const fadeWhenClosed: Attachment<HTMLElement> = (element) => {
  // An element that is put back begins at the top again.
  const scrolled = new Map<Element, number>();
  const remember = ({ target }: Event) => {
    scrolled.set(target as Element, (target as Element).scrollTop);
  };
  element.addEventListener('scroll', remember, true);

  return () => {
    element.removeEventListener('scroll', remember, true);
    if (still()) return;
    // After Svelte has taken it off the page, and before that is seen.
    queueMicrotask(() => {
      element.removeAttribute('role');
      element.style.animation = 'none';
      // Under a dialog that opens now.
      document.body.prepend(element);
      for (const [part, top] of scrolled) part.scrollTop = top;
      fadeAway(element, 0.96);
    });
  };
};

/**
 * The label with its roll, as one sheet that turns and zooms. The label takes
 * its new place at once; `from` puts the sheet back to where it was seen, and
 * from there it springs to the new place.
 */
export class Sheet {
  /** How far the sheet is seen from its place: pixels, part of its size, degrees. */
  #x = motionValue(0);
  #y = motionValue(0);
  #bigger = motionValue(0);
  #turned = motionValue(0);
  #all = [this.#x, this.#y, this.#bigger, this.#turned];
  #element?: HTMLElement;

  attach: Attachment<HTMLElement> = (element) => {
    this.#element = element;
    const stop = this.#all.map((value) => value.on('change', () => this.#show()));
    return () => {
      this.stop();
      for (const off of stop) off();
      this.#element = undefined;
    };
  };

  /**
   * The sheet was seen `x` and `y` pixels from its new place, `scale` times as
   * big and turned by `degrees`. A movement that still runs goes on from where
   * it is, with its speed.
   */
  from({ x = 0, y = 0, scale = 1, degrees = 0 }) {
    if (still()) return;
    const now = this.#all.map((value) => value.get());
    // The size is a part of the new size now, and so is its speed.
    const speed = this.#all.map((value) => value.getVelocity());
    speed[2] *= scale;
    const start = [now[0] + x, now[1] + y, (1 + now[2]) * scale - 1, now[3] + degrees];
    this.#all.forEach((value, i) => {
      value.jump(start[i]);
      animate(value, 0, {
        type: 'spring',
        ...SMOOTH,
        velocity: speed[i],
        // So small that the end is not seen as a jump.
        restDelta: i === 2 ? 0.0002 : 0.05,
        restSpeed: i === 2 ? 0.002 : 0.5,
      });
    });
    this.#show();
  }

  /** Puts the sheet where it belongs, at once. */
  stop() {
    for (const value of this.#all) value.jump(0);
    this.#show();
  }

  #show() {
    if (!this.#element) return;
    const [x, y, bigger, turned] = this.#all.map((value) => value.get());
    const rests = !x && !y && !bigger && !turned;
    this.#element.style.transform = rests
      ? ''
      : `translate(${x}px, ${y}px) scale(${1 + bigger}) rotate(${turned}deg)`;
  }
}

/** The pictures of the objects that the app is drawing now. */
let drawing = 0;
let whenDrawn: (() => void)[] = [];

/** Call it when a picture is asked for, and what it gives back when it is there. */
export function startDrawing(): () => void {
  drawing += 1;
  return () => {
    drawing -= 1;
    if (drawing === 0) for (const tell of whenDrawn.splice(0)) tell();
  };
}

/** Waits for all pictures of the objects, but not long. */
export function pictures(): Promise<void> {
  if (drawing === 0) return Promise.resolve();
  return new Promise((resolve) => {
    whenDrawn.push(resolve);
    setTimeout(resolve, 200);
  });
}
