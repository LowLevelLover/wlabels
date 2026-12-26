// The movements of the window, as a user without "reduce motion" sees them. What
// has changed must hold at once: only the picture of it comes after.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { App, Key, ROOT, sleep, waitFor } from './driver';
import { manyProducts, writeSample } from './list';
import { button, DIALOG, icon, number, object, texts } from './ui';

const { settings, topBar, pager } = texts;
const EXAMPLE = join(ROOT, 'examples/all-objects.json');
/** A movement is 90 % done this long after its start, in milliseconds. */
const QUICK = 260;

let app: App;
beforeAll(async () => {
  app = await App.start({ motion: true });
  await prepare(app);
});
afterAll(() => app?.close());

/** Longer than every movement. */
const settle = () => sleep(1000);

/** Puts into the page what the functions that run there share. */
const prepare = (to: App) =>
  to.run(() => {
    const page = window as any;
    page.errors = [];
    addEventListener('error', (event) => page.errors.push(String(event.message)));
    addEventListener('unhandledrejection', (event) => page.errors.push(String(event.reason)));
    /** The sheet holds the roll, the roll the label. The last layer of the label
        is for what lies over it only while it moves. */
    page.parts = () => {
      const label = document.querySelector<HTMLElement>('[data-label]')!;
      const roll = label.parentElement!;
      return { label, roll, sheet: roll.parentElement!, passing: label.lastElementChild! };
    };
    page.middle = (element: Element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    page.angle = () => {
      const { a, b } = new DOMMatrix(getComputedStyle(page.parts().sheet).transform);
      return (Math.atan2(b, a) * 180) / Math.PI;
    };
    page.press = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('button')]
        .find((button) => [button.ariaLabel, button.textContent!.trim()].includes(name))!
        .click();
    page.frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    /** From one label on the roll to the next, in pixels. */
    page.step = () => {
      const { label, roll } = page.parts();
      const places = [...roll.children]
        .filter((e: any) => e !== label && e.classList.contains('bg-neighbour'))
        .map((e: any) =>
          Math.abs(e.offsetLeft - label.offsetLeft) + Math.abs(e.offsetTop - label.offsetTop),
        );
      return Math.min(...places);
    };
  });

async function open(path: string, seen: string, on = app) {
  await on.answerDialog('open', path);
  await on.click(icon(topBar.open));
  if (await on.count(DIALOG)) await on.click(button(texts.unsaved.discard));
  await waitFor(() => on.count(seen), 'the label');
  await settle();
}

const rectangle = {
  type: 'rectangle',
  x_mm: 15,
  y_mm: 15,
  width_mm: 30,
  height_mm: 15,
  line_mm: 0.5,
  filled: true,
  corner_mm: 0,
};
const words = {
  type: 'text',
  x_mm: 5,
  y_mm: 35,
  width_mm: 90,
  height_mm: 15,
  text: '{name}',
  font: 'Dastkhat',
  size_pt: 24,
  weight: 400,
  vertical_align: 'middle',
};

type Frame = {
  /** Of the label: its middle, its size as if it were not turned, its angle. */
  x: number;
  y: number;
  width: number;
  angle: number;
  /** Of the first object: its middle. */
  object: { x: number; y: number };
  /** Labels with something on them. */
  labels: number;
  /** Canvases in the last layer of the label: the old label and the blurs. */
  layer: number;
  /** Of the label, as the style sheet says it. */
  shadow: string;
  /** Animations in the window that take time. */
  animations: number;
  /** The sheet or the roll is in the last moment of its movement. */
  ending: boolean;
};

/**
 * Clicks a button and looks at every frame until all stands still. With `again`
 * the button is clicked once more after so many milliseconds.
 */
const film = (name: string, { again = 0, ms = 1100, on = app } = {}): Promise<Frame[]> =>
  on.run(
    async (name: string, again: number, ms: number) => {
      const page = window as any;
      const look = () => {
        const { label, sheet, passing } = page.parts();
        const { a, b } = new DOMMatrix(getComputedStyle(sheet).transform);
        const object = label.querySelector('[data-object]');
        return {
          ...page.middle(label),
          width: label.offsetWidth * Math.hypot(a, b),
          angle: page.angle(),
          object: object ? page.middle(object) : { x: 0, y: 0 },
          // A blur is bigger than the label and so has a place of its own.
          labels:
            [...label.parentElement.children].filter((e: any) => e.querySelector('canvas')).length +
            [...passing.children].filter((e: any) => !e.style.left).length,
          layer: passing.children.length,
          shadow: getComputedStyle(label).boxShadow,
          animations: document
            .querySelector('main')!
            .getAnimations({ subtree: true })
            .filter((one) => Number(one.effect!.getComputedTiming().duration) > 0).length,
          ending: [sheet, page.parts().roll]
            .flatMap((part: Element) => part.getAnimations())
            .some((one) => Number(one.currentTime) > Number(one.effect!.getTiming().duration) - 20),
        };
      };
      const frames = [look()];
      page.press(name);
      const start = performance.now();
      while (performance.now() < start + ms) {
        await page.frame();
        if (again && performance.now() - start >= again) {
          again = 0;
          page.press(name);
        }
        frames.push(look());
      }
      // In the last moment of a movement WebKit sometimes gives the page a place
      // near its start, which the screen never shows. Those frames are left out.
      return frames.filter((frame) => !frame.ending);
    },
    name,
    again,
    ms,
  ) as Promise<Frame[]>;

/** That there is a movement, and that it has no jump: no step from one frame to
    the next is more than this part of the way. `whole` is the way of the movement
    where it is known: the first frame that is seen may already be far along. */
function expectSmooth(values: number[], whole?: number) {
  const way = whole ?? Math.abs(values.at(-1)! - values[0]);
  const steps = values.slice(1).map((value, i) => Math.abs(value - values[i]));
  expect(way).toBeGreaterThan(5);
  expect(Math.max(...steps) / way).toBeLessThan(0.35);
  expect(steps.filter((step) => step > 0.1).length, 'frames that move').toBeGreaterThan(5);
}

/** That the label has its shadow at rest, and none in the frames that move. */
function expectShadow(frames: Frame[], moving: Frame[]) {
  const rest = frames[0].shadow;
  expect(rest).not.toBe('none');
  expect(moving.length).toBeGreaterThan(3);
  expect([...new Set(moving.map((frame) => frame.shadow))]).toEqual(['none']);
  expect(frames.at(-1)!.shadow).toBe(rest);
}

/** The part of a row change in which the label comes to its place: from where it
    is furthest away. */
function arrival(frames: Frame[]) {
  const rest = frames.at(-1)!.y;
  const far = frames.map((frame) => Math.abs(frame.y - rest));
  return frames.slice(far.indexOf(Math.max(...far)));
}

/** That no error was thrown in the window. */
const errors = () => app.run(() => (window as any).errors as string[]);

/** What is left of a movement: nothing, when all stands still. */
const leftOver = () =>
  app.run(() => {
    const { sheet, roll, passing } = (window as any).parts();
    return {
      sheet: getComputedStyle(sheet).transform,
      roll: getComputedStyle(roll).transform,
      layer: passing.children.length,
    };
  });
const NOTHING = { sheet: 'none', roll: 'none', layer: 0 };

test('the label turns clockwise from where it was, and back with undo', async () => {
  await open(EXAMPLE, object('qr'));
  const turned = await film(settings.turnLabel);
  const [before, ...frames] = turned;
  // In the first frame the new label is still turned back, the way it came. How
  // far depends on when that frame comes: the start itself is checked below.
  expect(before.angle).toBe(0);
  expect(frames[0].angle).toBeLessThan(-5);
  expectSmooth(frames.map((frame) => frame.angle), 90);
  expectShadow(turned, frames.filter((frame) => Math.abs(frame.angle) > 1));
  for (const { x, y } of frames) {
    expect(Math.hypot(x - before.x, y - before.y), 'the middle stays').toBeLessThan(2);
  }
  // The objects go with it: seen from the middle, the first one has the same
  // distance all the time, as big as the label is seen then.
  const distance = (f: Frame, long: number) =>
    Math.hypot(f.object.x - f.x, f.object.y - f.y) / (f.width * long);
  for (const frame of frames) {
    expect(distance(frame, 100 / 60)).toBeCloseTo(distance(before, 1), 1);
  }
  expect(frames.at(-1)!.angle).toBe(0);

  const back = await film(topBar.undo);
  expect(back[1].angle).toBeGreaterThan(5);
  expect(back.at(-1)).toMatchObject({ angle: 0, width: before.width });
});

test('every movement starts where it was and is 90 % done after 260 ms', async () => {
  await open(writeSample(app, manyProducts(5)).label, object('ean13'));
  const step = await app.run(() => (window as any).step() as number);
  /**
   * Clicks a button, stops the clock of the movement that starts, and reads where
   * `part` is seen at its start and 260 ms later: no late frame changes that.
   * `from` is how far the start is from the end.
   */
  const check = async (
    name: string,
    part: 'sheet' | 'roll',
    value: 'y' | 'scale' | 'degrees',
    from: number,
  ) => {
    const [start, later] = await app.run(
      async (name: string, part: string, after: number) => {
        const page = window as any;
        const element = page.parts()[part];
        page.press(name);
        for (let i = 0; i < 60 && !element.getAnimations().length; i++) await page.frame();
        const [animation] = element.getAnimations();
        animation.pause();
        const seen = [0, after].map((time) => {
          animation.currentTime = time;
          const { a, b, f } = new DOMMatrix(getComputedStyle(element).transform);
          return { y: f, scale: Math.hypot(a, b), degrees: (Math.atan2(b, a) * 180) / Math.PI };
        });
        animation.finish();
        return seen;
      },
      name,
      part,
      QUICK,
    );
    const end = value === 'scale' ? 1 : 0;
    expect(start[value] - end, `${name}: the start`).toBeCloseTo(from, value === 'scale' ? 2 : 0);
    expect(Math.abs(later[value] - end), `${name}: after 260 ms`).toBeLessThan(Math.abs(from) / 10);
    await settle();
  };
  await check(settings.turnLabel, 'sheet', 'degrees', -90);
  await check(topBar.undo, 'sheet', 'degrees', 90);
  await check(pager.next, 'roll', 'y', step);
  await check(pager.previous, 'roll', 'y', -step);
  await check(topBar.zoomIn, 'sheet', 'scale', 1 / 1.25 - 1);
  await app.press(Key.Ctrl, '0');
  await settle();
  await open(EXAMPLE, object('qr'));
});

test('the label has turned before the movement ends', async () => {
  const width = await number(app, settings.width);
  await app.click(button(settings.turnLabel));
  await app.click(button(settings.turnLabel));
  await app.click(button(settings.turnLabel));
  expect(await number(app, settings.height)).toBe(width);
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  expect(await number(app, settings.width)).toBe(width);
});

test('a turn is one movement of the browser, with an even easing', async () => {
  await settle();
  const animations = await app.run(async (name: string) => {
    const page = window as any;
    page.press(name);
    await page.frame();
    return (page.parts().sheet as Element).getAnimations().map((animation) => {
      const effect = animation.effect as KeyframeEffect;
      return {
        composite: effect.composite,
        duration: Number(effect.getTiming().duration),
        easing: effect.getTiming().easing!,
        properties: [...new Set(effect.getKeyframes().flatMap((key) => Object.keys(key)))].filter(
          (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
        ),
      };
    });
  }, settings.turnLabel);
  expect(animations).toHaveLength(1);
  const [{ composite, duration, easing, properties }] = animations;
  expect(composite).toBe('replace');
  expect(properties).toEqual(['transform']);

  // The points have no places, so they are spread evenly: one every 10 ms or
  // oftener.
  expect(easing.split(',').length).toBeGreaterThan(duration / 10);
  // The last one, as in `1.00 100%)`.
  expect(parseFloat(easing.split(',').at(-1)!)).toBeCloseTo(1, 3);
  await settle();
  await app.click(icon(topBar.undo));
  await settle();
});

test('a second turn goes on from where the label still is', async () => {
  const [before, after] = await app.run(async (name: string) => {
    const page = window as any;
    page.press(name);
    const start = performance.now();
    while (performance.now() < start + 100) await page.frame();
    const before = page.angle();
    page.press(name);
    await new Promise((resolve) => setTimeout(resolve));
    return [before, page.angle()];
  }, settings.turnLabel);
  expect(before, 'the first turn is on its way').toBeLessThan(-3);
  // The new label lies a quarter turn back from the one that was just seen.
  const off = ((after - (before - 90) + 540) % 360) - 180;
  expect(Math.abs(off), `seen at ${before}, then at ${after}`).toBeLessThan(10);
  await settle();
  expect(await leftOver()).toEqual(NOTHING);
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  await settle();
});

/** Of the canvases in the last layer of the label: what each is and where. */
const layer = (name: string, wanted: number) =>
  app.run(
    async (name: string, wanted: number) => {
      const page = window as any;
      page.press(name);
      for (let i = 0; i < 60; i++) {
        await page.frame();
        if (page.parts().passing.children.length >= wanted) break;
      }
      const { label, passing } = page.parts();
      // All places first: the roll moves on while pixels are read.
      const at = page.middle(label);
      const places = [...passing.children].map((canvas) => page.middle(canvas));
      return {
        step: page.step() as number,
        canvases: [...passing.children].map((canvas: any, i) => {
          const { x, y } = places[i];
          const alpha = (x: number, y: number) =>
            canvas.getContext('2d').getImageData(x, y, 1, 1).data[3] as number;
          return {
            tag: canvas.tagName as string,
            blur: canvas.style.left !== '',
            x: x - at.x,
            y: y - at.y,
            middle: alpha(canvas.width >> 1, canvas.height >> 1),
            corners: [alpha(0, 0), alpha(canvas.width - 1, canvas.height - 1)],
          };
        }),
      };
    },
    name,
    wanted,
  );

type Canvas = Awaited<ReturnType<typeof layer>>['canvases'][number];

function expectBlur({ tag, blur, middle, corners }: Canvas) {
  expect([tag, blur]).toEqual(['CANVAS', true]);
  expect(middle, 'the middle of a blur is solid').toBe(255);
  expect(corners, 'its corners are empty').toEqual([0, 0]);
}

test('a turn lays one blur over the label, and it goes again', async () => {
  const { canvases } = await layer(settings.turnLabel, 1);
  expect(canvases).toHaveLength(1);
  expectBlur(canvases[0]);
  expect(Math.hypot(canvases[0].x, canvases[0].y), 'it lies on the label').toBeLessThan(2);
  await settle();
  expect(await leftOver()).toEqual(NOTHING);
  await app.click(icon(topBar.undo));
  await settle();
});

test('the pictures of the objects have turned before the blur is made of them', async () => {
  await open(EXAMPLE, object('qr'));
  // Every picture of an object that is drawn into another one, into a box.
  const drawn = await app.run(async (name: string) => {
    const page = window as any;
    const real = CanvasRenderingContext2D.prototype.drawImage as any;
    const seen: number[] = [];
    CanvasRenderingContext2D.prototype.drawImage = function (this: any, ...args: any[]) {
      const [picture, , , width, height] = args;
      if (args.length === 5 && picture instanceof HTMLCanvasElement && picture.isConnected) {
        seen.push(picture.width / picture.height / (width / height));
      }
      return real.apply(this, args);
    } as any;
    page.press(name);
    await page.frame();
    CanvasRenderingContext2D.prototype.drawImage = real;
    return seen;
  }, settings.turnLabel);
  expect(drawn.length).toBe(await app.count('[data-label] [data-object]'));
  // As wide for its height as the box it goes into: nothing is squeezed.
  for (const shape of drawn) {
    expect(shape).toBeGreaterThan(0.8);
    expect(shape).toBeLessThan(1.25);
  }
  await settle();
  await app.click(icon(topBar.undo));
  await settle();
});

/**
 * Starts a movement, and presses on the first object while it still moves. Then
 * drags it 40 pixels to the right.
 */
async function expectGrabbed(name: string) {
  const { moving, atOnce, by } = await app.run(async (name: string) => {
    const page = window as any;
    page.press(name);
    const { label, roll, sheet, passing } = page.parts();
    const running = () => sheet.getAnimations().length + roll.getAnimations().length;
    const first = label.querySelector('[data-object]');
    // What the pointer finds there: what lies over the label must let it through.
    // At the start of a row change the object may still be outside the window.
    let object: Element | null | undefined;
    let at = { x: 0, y: 0 };
    for (let i = 0; i < 60 && !object; i++) {
      await page.frame();
      at = page.middle(first);
      object = running() ? document.elementFromPoint(at.x, at.y)?.closest('[data-object]') : null;
    }
    const event = (type: string, x: number) =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: at.y,
        // Without snapping.
        altKey: true,
      });
    const moving = running();
    object!.dispatchEvent(event('pointerdown', at.x));
    const atOnce = {
      sheet: getComputedStyle(sheet).transform,
      roll: getComputedStyle(roll).transform,
      layer: passing.children.length,
    };
    const from = page.middle(object);
    window.dispatchEvent(event('pointermove', at.x + 40));
    await page.frame();
    await page.frame();
    window.dispatchEvent(event('pointerup', at.x + 40));
    // The object glides to where it was let go.
    await new Promise((resolve) => setTimeout(resolve, 700));
    const to = page.middle(object);
    return { moving, atOnce, by: { x: to.x - from.x, y: to.y - from.y } };
  }, name);
  expect(moving, 'it was still moving when pressed').toBeGreaterThan(0);
  expect(atOnce).toEqual(NOTHING);
  expect(by.x).toBeCloseTo(40, -0.5);
  expect(by.y).toBeCloseTo(0, -0.5);
  await app.click(icon(topBar.undo));
  await settle();
}

test('a press on an object while the label turns stops everything, and it drags', async () => {
  const path = join(app.folder, 'grab.json');
  const label = { width_mm: 100, height_mm: 60, gap_mm: 2, objects: [rectangle] };
  writeFileSync(path, JSON.stringify(label));
  await open(path, object('rectangle'));
  await expectGrabbed(settings.turnLabel);
  await app.click(icon(topBar.undo));
  await settle();
});

test('a press on an object while the row changes stops everything, and it drags', async () => {
  const { label } = writeSample(app, manyProducts(5), { objects: [rectangle, words] });
  await open(label, object('rectangle'));
  await expectGrabbed(pager.next);
});

test('zooming is one even movement, without a blur', async () => {
  const frames = await film(topBar.zoomIn);
  const [, ...after] = frames;
  expectSmooth(frames.map((frame) => frame.width));
  expectShadow(frames, after.filter((frame) => Math.abs(frame.width - after.at(-1)!.width) > 1));
  expect(frames.at(-1)!.width / frames[0].width).toBeCloseTo(1.25, 1);
  expect(Math.max(...frames.map((frame) => frame.layer))).toBe(0);
  await app.press(Key.Ctrl, '0');
  await settle();
});

test('a moved object glides, a removed one leaves nothing behind', async () => {
  await open(EXAMPLE, object('qr'));
  const first = '[data-label] [data-object]';
  const count = await app.count(first);
  await app.clickAt(await app.center(object('qr')));
  const from = await app.center(object('qr'));
  await app.click(icon(settings.alignEnd));
  await settle();
  const to = await app.center(object('qr'));
  expect(Math.abs(to.x - from.x)).toBeGreaterThan(50);
  // The handles have gone with it.
  const corner = await app.center('[data-handle="nw"]');
  const box = await app.rect(object('qr'));
  expect(Math.hypot(corner.x - box.x, corner.y - box.y)).toBeLessThan(2);

  await app.click(icon(settings.delete));
  expect(await app.count(first), 'it is gone at once').toBe(count - 1);
  await settle();
  const pictures = await app.count('[data-label] canvas');
  expect(pictures).toBe(count - 1);
  await app.click(icon(topBar.undo));
  await app.click(icon(topBar.undo));
  await settle();
});

test('a closed dialog is gone at once, and its picture soon after', async () => {
  await app.click(button(topBar.print));
  await app.see(texts.print.title);
  await settle();
  await app.press(Key.Escape);
  expect(await app.count(DIALOG)).toBe(0);
  await waitFor(async () => (await app.count('[data-slot^="dialog"]')) === 0, 'no trace of it');
});

test('for another row the roll moves on by one label', async () => {
  await open(writeSample(app, manyProducts(20)).label, object('ean13'));
  const frames = await film(pager.next);
  const rest = frames[0].y;
  const furthest = Math.max(...frames.map((frame) => frame.y));
  // The new label comes from below, where the printer is, and lands in the middle.
  expect(furthest - rest).toBeGreaterThan(100);
  const slide = arrival(frames);
  const step = await app.run(() => (window as any).step() as number);
  expectSmooth(slide.map((frame) => frame.y), step);
  expect(frames.at(-1)!.y).toBeCloseTo(rest, 0);
  expect(slide[0].labels, 'the old label goes away beside it').toBe(2);
  expectShadow(frames, slide.filter((frame) => Math.abs(frame.y - rest) > 2));
  expect(frames.at(-1)).toMatchObject({ labels: 1, layer: 0 });

  const back = await film(pager.previous);
  expect(Math.min(...back.map((frame) => frame.y))).toBeLessThan(rest - 100);
  const home = arrival(back);
  expectSmooth(home.map((frame) => frame.y), step);
  expect(back.at(-1)!.y).toBeCloseTo(rest, 0);
  expect(home[0].labels).toBe(2);
  expect(back.at(-1)).toMatchObject({ labels: 1, layer: 0 });
});

/** That the old label and its blur lie one label away along `axis`, on the side
    `side` (-1 or 1), and the blur of the new label on the label. */
function expectRowLayer(
  { step, canvases }: Awaited<ReturnType<typeof layer>>,
  axis: 'x' | 'y',
  side?: number,
) {
  expect(canvases).toHaveLength(3);
  const old = canvases.filter((canvas) => !canvas.blur);
  const blurs = canvases.filter((canvas) => canvas.blur);
  expect([old.length, blurs.length]).toEqual([1, 2]);
  blurs.forEach(expectBlur);
  const other = axis === 'x' ? 'y' : 'x';
  side ??= Math.sign(old[0][axis]);
  for (const canvas of canvases) expect(Math.abs(canvas[other])).toBeLessThan(2);
  expect(Math.abs(old[0][axis] - side * step)).toBeLessThan(2);
  const places = blurs.map((canvas) => canvas[axis]).sort((a, b) => a * side - b * side);
  expect(Math.abs(places[0]), 'the blur of the new label').toBeLessThan(2);
  expect(Math.abs(places[1] - side * step), 'the blur of the old label').toBeLessThan(2);
}

test('a row change lays the old label and two blurs over the label', async () => {
  // The old label goes back into the printer, which is below.
  expectRowLayer(await layer(pager.next, 3), 'y', -1);
  await settle();
  expect(await leftOver()).toEqual(NOTHING);
  expectRowLayer(await layer(pager.previous, 3), 'y', 1);
  await settle();
  expect(await leftOver()).toEqual(NOTHING);

  // On a turned label the roll runs across.
  await app.click(button(settings.turnLabel));
  await settle();
  expectRowLayer(await layer(pager.next, 3), 'x');
  await settle();
  expect(await leftOver()).toEqual(NOTHING);
  await app.click(icon(topBar.undo));
  await app.click(icon(pager.previous));
  await settle();
});

test('two rows soon after each other: the roll never jumps', async () => {
  await open(writeSample(app, manyProducts(20)).label, object('ean13'));
  const size = await app.run(() => {
    const page = window as any;
    return { label: page.parts().label.offsetHeight as number, step: page.step() as number };
  });
  const frames = await film(pager.next, { again: 250, ms: 1400 });
  await app.see(`${pager.row} ${texts.number(3)}`);
  // The empty labels of the roll are all alike, so a move by a whole label, when
  // the roll takes its new place, is not seen.
  const seen = frames.slice(1).map((frame, i) => {
    const by = frame.y - frames[i].y;
    return by - Math.round(by / size.step) * size.step;
  });
  expect(Math.max(...seen.map(Math.abs)) / size.label).toBeLessThan(0.35);
  expect(seen.filter((by) => Math.abs(by) > 0.1).length, 'frames that move').toBeGreaterThan(10);
  expect(frames.at(-1)!.y).toBeCloseTo(frames[0].y, 0);
  expect(frames.at(-1)).toMatchObject({ labels: 1, layer: 0 });
});

test('a held key runs through the rows without a movement', async () => {
  await open(writeSample(app, manyProducts(20)).label, object('ean13'));
  await app.run(() => {
    const page = window as any;
    const held = (page.held = { keys: [] as number[], frames: [] as any[] });
    addEventListener(
      'keydown',
      (event) => event.key === 'PageDown' && held.keys.push(performance.now()),
      { capture: true },
    );
    const look = () => {
      const { label, roll, passing } = page.parts();
      held.frames.push({
        at: performance.now(),
        y: page.middle(label).y,
        moving: roll.getAnimations().length,
        layer: passing.children.length,
      });
      if (held.frames.length < 200) requestAnimationFrame(look);
    };
    look();
  });
  for (let i = 0; i < 8; i++) await app.press(Key.PageDown);
  await app.see(`${pager.row} ${texts.number(9)}`);
  await settle();
  const { keys, frames } = await app.run(() => (window as any).held);
  expect(keys).toHaveLength(8);
  const gaps = keys.slice(1).map((at: number, i: number) => at - keys[i]);
  expect(Math.max(...gaps), 'the keys came as when one is held').toBeLessThan(150);
  // From the second row on.
  const after = frames.filter((frame: any) => frame.at > keys[1]);
  expect(after.length).toBeGreaterThan(5);
  for (const frame of after) {
    expect(frame).toMatchObject({ y: frames[0].y, moving: 0, layer: 0 });
  }
});

test('an object with an error does not stop the movements', async () => {
  // Too few digits for a barcode.
  const broken = { type: 'ean13', x_mm: 50, y_mm: 5, width_mm: 43, height_mm: 19, data: '12' };
  const objects = [words, { ...broken, show_text: true }];
  const { label } = writeSample(app, manyProducts(5), { objects });
  await open(label, object('ean13'));
  const width = await app.run(
    () => document.querySelector<HTMLCanvasElement>('[data-object="ean13"] canvas')!.width,
  );
  expect(width, 'it has no picture').toBe(0);

  const turned = await film(settings.turnLabel);
  expectSmooth(turned.slice(1).map((frame) => frame.angle), 90);
  expect(turned[1].layer, 'the blur is there').toBe(1);
  expect(await leftOver()).toEqual(NOTHING);
  await app.click(icon(topBar.undo));
  await settle();

  const frames = await film(pager.next);
  const slide = arrival(frames);
  expectSmooth(slide.map((frame) => frame.y), await app.run(() => (window as any).step() as number));
  expect(slide[0].layer).toBe(3);
  expect(frames.at(-1)!.y).toBeCloseTo(frames[0].y, 0);
  expect(await leftOver()).toEqual(NOTHING);
  expect(await errors()).toEqual([]);
});

test('a very long label turns and changes its row as any other', async () => {
  const more = { height_mm: 2000, objects: [rectangle, words] };
  await open(writeSample(app, manyProducts(5), more).label, object('rectangle'));

  const frames = await film(pager.next, { ms: 1500 });
  const slide = arrival(frames);
  const [far, rest] = [slide[0].y, slide.at(-1)!.y];
  const between = slide.filter((frame) => (frame.y - far) * (frame.y - rest) < -1);
  expect(between.length, 'it moves').toBeGreaterThan(2);
  expect(slide[0].layer).toBe(3);
  expect(frames.at(-1)!.y).toBeCloseTo(frames[0].y, 0);
  expect(await leftOver()).toEqual(NOTHING);

  const { canvases } = await layer(settings.turnLabel, 1);
  expect(canvases).toHaveLength(1);
  expectBlur(canvases[0]);
  await settle();
  expect(await number(app, settings.width)).toBe(2000);
  expect(await leftOver()).toEqual(NOTHING);
  expect(await errors()).toEqual([]);
  await app.click(icon(topBar.undo));
  await settle();
});

test('the list comes up from below and pushes the label up', async () => {
  await open(writeSample(app, manyProducts(20)).label, object('ean13'));
  const before = await app.rect('main');
  const frames = await film(topBar.list);
  expectSmooth(frames.map((frame) => frame.y));
  const [main, list] = [await app.rect('main'), await app.rect('[data-list]')];
  expect(main.height).toBeCloseTo(before.height - list.height, 0);

  await app.click(`button[title="${topBar.listHint}"]`);
  await waitFor(async () => (await app.count('[data-list]')) === 0, 'the list to go');
  expect((await app.rect('main')).height).toBe(before.height);
});

describe('with "reduce motion"', () => {
  let calm: App;
  beforeAll(async () => {
    calm = await App.start();
    await prepare(calm);
  });
  afterAll(() => calm?.close());

  test('a turn and another row are there at once, with no blur', async () => {
    await open(writeSample(calm, manyProducts(5)).label, object('ean13'), calm);
    for (const name of [settings.turnLabel, pager.next]) {
      const [before, ...frames] = await film(name, { ms: 500, on: calm });
      const { x, y, width } = frames.at(-1)!;
      // It always has its shadow.
      const { shadow } = before;
      expect(shadow).not.toBe('none');
      for (const frame of frames) {
        expect(frame).toMatchObject({ x, y, width, shadow, angle: 0, layer: 0, animations: 0 });
      }
    }
    await calm.see(`${pager.row} ${texts.number(2)}`);
  });
});
