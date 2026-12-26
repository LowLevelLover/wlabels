// The theme, zoom, the font list and a wrong picture.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { App, ROOT, sleep, waitFor } from './driver';
import { add, button, dialogGone, icon, newLabel, number, object, setNumber, texts } from './ui';

const { files, settings, topBar } = texts;

let app: App;
beforeAll(async () => {
  app = await App.start();
});
afterAll(() => app?.close());
beforeEach(() => newLabel(app));

const dark = () => app.run(() => document.documentElement.classList.contains('dark'));
const labelWidth = async () => (await app.rect('[data-label]')).width;

test('the theme button switches light and dark, and the choice is remembered', async () => {
  const before = await dark();
  await app.click(icon(before ? topBar.lightTheme : topBar.darkTheme));
  expect(await dark()).toBe(!before);
  await app.run(() => location.reload());
  await sleep(500);
  await waitFor(() => app.count('[data-label]'), 'the window again');
  expect(await dark()).toBe(!before);
});

test('zoom buttons make the label bigger and smaller, and fit brings it back', async () => {
  const fitted = await labelWidth();
  await app.click(icon(topBar.zoomIn));
  expect(await labelWidth()).toBeCloseTo(fitted * 1.25, -0.5);
  await app.click(icon(topBar.fit));
  await app.click(icon(topBar.zoomOut));
  expect(await labelWidth()).toBeCloseTo(fitted / 1.25, -0.5);
  for (let i = 0; i < 25; i++) await app.click(icon(topBar.zoomIn));
  await app.see('2000%');
  for (let i = 0; i < 30; i++) await app.click(icon(topBar.zoomOut));
  await app.see('10%');
  await app.click(icon(topBar.fit));
  expect(await labelWidth()).toBe(fitted);
});

test('the font list can be searched', async () => {
  await add(app, 'text');
  await app.press('\uE004');
  await app.click(icon(settings.font));
  await app.type(`input${icon(settings.font)}`, 'no font is called so');
  await app.see(settings.noFont);
  await app.press('\uE00C');
  expect(await app.value(`input${icon(settings.font)}`)).toBe('Dastkhat');
});

test('a picture that cannot be read says why and adds nothing', async () => {
  const path = join(app.folder, 'wrong.png');
  writeFileSync(path, 'this is no picture');
  await app.answerDialog('open', path);
  await add(app, 'image');
  await app.see('wrong.png has a picture that is not a PNG or JPEG file.');
  await app.click(button(files.ok));
  await dialogGone(app);
  expect(await app.count('[data-object]')).toBe(0);

  await app.answerDialog('open', null);
  await add(app, 'image');
  await sleep(300);
  expect(await app.count('[data-object], [role="dialog"]')).toBe(0);
});

test('a picture keeps its shape, and can be replaced and made of dots', async () => {
  await app.answerDialog('open', join(ROOT, 'app/icons/128x128.png'));
  await add(app, 'image');
  await waitFor(() => app.count(object('image')), 'the picture');
  const box = await app.rect(object('image'));
  expect(box.width).toBeCloseTo(box.height, 0);
  // 30 mm, in the middle of the 100 x 60 mm label.
  const fields = [settings.x, settings.y, settings.width, settings.height];
  const place = [];
  for (const field of fields) place.push(await number(app, field));
  expect(place).toEqual([35, 15, 30, 30]);

  const draws = await app.countCalls('draw_object');
  await app.click(button(settings.dots));
  await waitFor(async () => (await draws()) === 1, 'a new picture');
  await app.answerDialog('open', join(ROOT, 'app/icons/32x32.png'));
  await app.click(button(settings.replacePicture));
  await waitFor(async () => (await draws()) === 2, 'the replaced picture');
  // A new picture is locked, so the height follows the width.
  await setNumber(app, settings.width, '20');
  expect(await number(app, settings.height)).toBe(20);
});
