// The parts of the window, as the tests find them.
import { texts } from '../../src/lib/texts';
import type { ObjectType } from '../../src/lib/label';
import { App, sleep, waitFor, type Point } from './driver';

export { texts };

export const button = (name: string) => `//button[normalize-space()="${name}"]`;
export const icon = (name: string) => `[aria-label="${name}"]`;
export const field = (name: string) =>
  `//label[span[normalize-space()="${name}"]]//*[self::input or self::textarea]`;
export const object = (type: ObjectType) => `[data-object="${type}"]`;
/** The switch that locks the aspect ratio of the selected object. */
export const LOCK = `//label[contains(., "${texts.settings.lockAspect}")]//button[@role="switch"]`;
export const DIALOG = '[role="dialog"]';

export const add = (app: App, type: ObjectType) => app.click(icon(texts.addBar(type)));

export const dialogGone = (app: App) =>
  waitFor(async () => (await app.count(DIALOG)) === 0, 'the dialog to close');

/** Starts a new, empty label. Unsaved changes are given up. */
export async function newLabel(app: App) {
  await app.click(icon(texts.topBar.new));
  if (await app.count(DIALOG)) {
    await app.click(button(texts.unsaved.discard));
    await dialogGone(app);
  }
  await waitFor(async () => (await app.count('[data-object]')) === 0, 'an empty label');
}

/** A value of one of the number fields, such as `texts.settings.x`. */
export const number = async (app: App, name: string) => Number(await app.value(field(name)));

/** Types a number into a field and presses Enter. */
export async function setNumber(app: App, name: string, value: string) {
  await app.fill(field(name), value);
  await app.press('\uE007');
}

/** Saves the label to `path` through the "Save as" button. */
export async function saveAs(app: App, path: string) {
  await app.answerDialog('save', path);
  await app.click(icon(texts.topBar.saveAs));
  await app.see(path.split('/').pop()!);
}

/**
 * The middle of an object, once the label stands still. When a list opens, the
 * label is still being fitted while the rows are already there, and a press at
 * the first place would miss.
 */
export async function centerWhenStill(app: App, selector: string): Promise<Point> {
  let at = await app.center(selector);
  await waitFor(async () => {
    const before = at;
    await sleep(300);
    at = await app.center(selector);
    return at.x === before.x && at.y === before.y;
  }, 'the label to stand still');
  return at;
}
