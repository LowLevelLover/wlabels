// Adding every kind of object, and what the window shows of it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { ObjectType } from '../../src/lib/label';
import { App, CLI, ROOT, sleep, waitFor } from './driver';
import { add, button, field, newLabel, object, saveAs, texts } from './ui';

const TYPES: ObjectType[] = [
  'text',
  'code128',
  'qr',
  'ean13',
  'rectangle',
  'ellipse',
  'line',
  'image',
];

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());
beforeEach(() => newLabel(app));

/** Adds an object of every type, and runs `check` after each. The picture comes from a file. */
async function addEveryType(check = async (_type: ObjectType) => {}) {
  for (const type of TYPES) {
    if (type === 'image') {
      await app.answerDialog('open', join(ROOT, 'app/icons/128x128.png'));
    }
    await add(app, type);
    await waitFor(async () => (await app.count(object(type))) === 1, `the new ${type}`);
    await check(type);
  }
}

test('every kind of object can be added, is selected and is drawn without an error', async () => {
  await addEveryType(async (type) => {
    await waitFor(
      () =>
        app.run((css: string) => {
          const canvas = document.querySelector<HTMLCanvasElement>(`${css} canvas`);
          const data = canvas?.width
            ? canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
            : [];
          return data.some((value, i) => i % 4 === 3 && value > 0);
        }, object(type)),
      `a picture of the new ${type}`,
    );
    expect(await app.run(() => document.querySelector('[aria-pressed="true"]')?.ariaLabel)).toBe(
      texts.objectNames[type],
    );
    expect(await app.text()).not.toContain(`This `);
  });
});

test('what the window shows is exactly what is printed', async () => {
  await addEveryType();
  await app.click(button(texts.settings.smooth));
  // Spread the objects out, so that no picture hides a mistake in another.
  for (const [i, type] of TYPES.entries()) {
    await app.clickAt(await app.center(object(type)));
    await app.fill(field(texts.settings.x), `${(i % 3) * 30 + 2.3}`);
    await app.fill(field(texts.settings.y), `${Math.floor(i / 3) * 18 + 1.7}`);
    await app.press('\uE007');
  }
  // Sizes that the user has pulled and turned are drawn again.
  for (const type of ['text', 'qr', 'ellipse', 'ean13', 'image'] as const) {
    await app.clickAt(await app.center(object(type)));
    const corner = await app.center('[data-handle="se"]');
    await app.drag(corner, { x: corner.x - 21, y: corner.y - 13 });
  }
  await app.clickAt(await app.center(object('code128')));
  await app.click(`[aria-label="${texts.settings.rotate}"]`);
  const path = join(app.folder, 'shown.json');
  await saveAs(app, path);
  const preview = join(app.folder, 'preview.png');
  execFileSync(CLI, ['preview', path, preview]);
  await sleep(500);

  const label = JSON.parse(readFileSync(path, 'utf8'));
  // The pictures on the screen, put together at the places of the file, must
  // be the picture that the `wlabels` command makes of the file.
  const different = await app.run(
    async (objects: { type: string; x_mm: number; y_mm: number }[], png: number[]) => {
      const picture = await createImageBitmap(new Blob([new Uint8Array(png)]));
      const sheet = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
      sheet.drawImage(picture, 0, 0);
      const printed = sheet.getImageData(0, 0, picture.width, picture.height).data;
      sheet.clearRect(0, 0, picture.width, picture.height);
      for (const { type, x_mm, y_mm } of objects) {
        const canvas = document.querySelector<HTMLCanvasElement>(`[data-object="${type}"] canvas`)!;
        const dots = (mm: number) => Math.round((mm * 300) / 25.4);
        sheet.drawImage(canvas, dots(x_mm), dots(y_mm));
      }
      const shown = sheet.getImageData(0, 0, picture.width, picture.height).data;
      let count = 0;
      for (let i = 0; i < printed.length; i += 4) {
        // A dot that is at least half opaque is black on paper.
        const black = shown[i + 3] >= 128 && shown[i] === 0;
        if (black !== (printed[i] === 0)) count += 1;
      }
      return count;
    },
    label.objects,
    [...readFileSync(preview)],
  );
  expect(label.objects.map((o: { type: string }) => o.type)).toEqual(TYPES);
  expect(label.objects.at(-1).style).toBe('smooth');
  expect(different).toBe(0);
});

test('the sliders of a picture change it at once, and one pull is one undo step', async () => {
  const { dots, lightness, detail, large, x } = texts.settings;
  const slider = (name: string) => `[role="slider"][aria-label="${name}"]`;
  const at = async (name: string) =>
    Number(await app.run((css: string) => document.querySelector(css)?.ariaValueNow, slider(name)));
  /** How many dots of the picture are black. */
  const black = () =>
    app.run(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-object="image"] canvas')!;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      return data.filter((value, i) => i % 4 === 3 && value >= 128).length;
    });
  await app.answerDialog('open', join(ROOT, 'app/icons/128x128.png'));
  await add(app, 'image');
  expect(await app.count(slider(detail))).toBe(0);
  await app.click(button(dots));
  await waitFor(async () => (await black()) > 0, 'the picture');
  await sleep(300);
  const before = await black();

  const thumb = await app.center(slider(lightness));
  await app.drag(thumb, { x: thumb.x + 40, y: thumb.y });
  const lighter = await at(lightness);
  expect(lighter).toBeGreaterThan(10);
  await waitFor(async () => (await black()) < before * 0.97, 'a lighter picture');
  await app.press('\uE009', 'z');
  expect(await at(lightness)).toBe(0);
  await waitFor(async () => (await black()) === before, 'the first picture');

  // The arrow keys belong to the slider then, and not to the object.
  const place = await app.value(field(x));
  await app.clickAt(await app.center(slider(detail)));
  await app.press('\uE014');
  await app.press('\uE014');
  expect(await at(detail)).toBe(60);
  expect(await app.value(field(x))).toBe(place);

  await app.click(button(large));
  const path = join(app.folder, 'dots.json');
  await saveAs(app, path);
  const [image] = JSON.parse(readFileSync(path, 'utf8')).objects;
  expect(image).toMatchObject({ style: 'dots', lightness: 0, detail: 60, dot_size: 'large' });
});

test('an object that cannot be drawn shows why, on the label and in the settings', async () => {
  await add(app, 'code128');
  await app.fill(field(texts.settings.data), '');
  const message = texts.objectError('code128', 'has no data.');
  await waitFor(
    async () => (await app.text()).split(message).length === 3,
    'the message two times',
  );
  await app.type(field(texts.settings.data), 'سلام');
  await app.see('This Code 128 has characters that Code 128 cannot hold.');
  await app.fill(field(texts.settings.data), 'ABC-1');
  await waitFor(async () => !(await app.text()).includes('This '), 'the message to go');

  // Deleting a broken object takes its message with it.
  await app.fill(field(texts.settings.data), '');
  await app.see(message);
  await app.click(`[aria-label="${texts.settings.delete}"]`);
  await waitFor(async () => !(await app.text()).includes('This '), 'the message to go');
  await app.click(button(texts.topBar.print));
  await app.see(texts.print.printer);
  expect(await app.text()).not.toContain(texts.print.fixFirst);
  await app.press('\uE00C');
});
